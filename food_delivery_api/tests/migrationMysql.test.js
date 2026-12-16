const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const mysql = require("mysql2/promise");

const migrationEnabled = process.env.MEALDASH_MYSQL_MIGRATION_TESTS === "1";
const databaseDirectory = path.join(__dirname, "..", "database");
const migrationOrder = [
    "razorpay_payment_migration.sql",
    "20261123_multirestaurant_order_commissions.sql",
    "20261123_restaurant_users.sql",
    "20261123_restaurant_order_refunds.sql",
    "20261127_authentication_features.sql",
    "20261128_social_otp_auth.sql",
    "20261204_payment_splits.sql",
    "20261205_restaurant_settlement_accounting.sql",
    "20261206_customer_module_completion.sql"
];

function migrationSql(fileName, databaseName) {
    return fs.readFileSync(path.join(databaseDirectory, fileName), "utf8")
        .split("u205680228_mealdash")
        .join(databaseName);
}

async function createScratchDatabase(connection) {
    const databaseName = `mealdash_migration_test_${crypto.randomUUID()
        .replace(/-/g, "")}`;
    await connection.query(
        `CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    return databaseName;
}

async function dropScratchDatabase(connection, databaseName) {
    if (databaseName) {
        await connection.query(`DROP DATABASE \`${databaseName}\``);
    }
}

async function applyMigrations(connection, databaseName, names = migrationOrder) {
    for (const fileName of names) {
        await connection.query(migrationSql(fileName, databaseName));
    }
}

async function applyBaseSchema(connection, databaseName) {
    await connection.query(migrationSql("database.sql", databaseName));
}

async function addExistingCompatibleColumns(connection, databaseName) {
    const db = `\`${databaseName}\``;
    await connection.query(
        `ALTER TABLE ${db}.orders
            ADD COLUMN delivery_fee DECIMAL(10,2) NOT NULL DEFAULT 0.00,
            ADD COLUMN discount_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
            ADD COLUMN tax_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00`
    );
    await connection.query(
        `ALTER TABLE ${db}.payments
            ADD COLUMN razorpay_order_id VARCHAR(255) NULL,
            ADD COLUMN gateway_order_id VARCHAR(255) NULL,
            ADD COLUMN gateway_payment_id VARCHAR(255) NULL,
            ADD COLUMN gateway VARCHAR(30) NULL,
            ADD COLUMN currency VARCHAR(10) NOT NULL DEFAULT 'INR',
            ADD COLUMN transaction_date DATETIME NULL,
            ADD COLUMN failure_reason TEXT NULL,
            ADD COLUMN checkout_idempotency_key
                VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL,
            ADD COLUMN gateway_order_creation_status VARCHAR(30) NULL`
    );
    await connection.query(
        `ALTER TABLE ${db}.order_items ADD COLUMN restaurant_id INT NULL`
    );
}

async function addLegacyFinancialTables(connection, databaseName) {
    const db = `\`${databaseName}\``;
    await connection.query(
        `CREATE TABLE ${db}.payment_splits (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            payment_id INT NOT NULL,
            restaurant_id INT NULL,
            recipient_type ENUM('RESTAURANT', 'PLATFORM') NOT NULL,
            gross_amount DECIMAL(10,2) NOT NULL,
            commission_percentage DECIMAL(5,2) NOT NULL,
            fixed_fee DECIMAL(10,2) NOT NULL,
            commission_amount DECIMAL(10,2) NOT NULL,
            net_amount DECIMAL(10,2) NOT NULL,
            transfer_status VARCHAR(30) NULL,
            gateway_transfer_id VARCHAR(255) NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            KEY idx_legacy_splits_payment (payment_id),
            KEY idx_legacy_splits_restaurant (restaurant_id)
        ) ENGINE=InnoDB`
    );
    await connection.query(
        `CREATE TABLE ${db}.refunds (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            payment_id INT NOT NULL,
            restaurant_id INT NOT NULL,
            refund_amount DECIMAL(10,2) NOT NULL,
            refund_status VARCHAR(30) NOT NULL,
            gateway_refund_id VARCHAR(255) NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB`
    );
    await connection.query(
        `CREATE TABLE ${db}.webhook_events (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            gateway VARCHAR(30) NOT NULL,
            gateway_event_id VARCHAR(150) NOT NULL,
            event_type VARCHAR(80) NOT NULL,
            processing_status VARCHAR(24) NOT NULL,
            received_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_legacy_webhook_event (gateway, gateway_event_id)
        ) ENGINE=InnoDB`
    );
    await connection.query(
        `CREATE TABLE ${db}.settlements (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            vendor_id INT NOT NULL,
            payment_split_id INT NOT NULL,
            amount DECIMAL(10,2) NOT NULL,
            gateway_transfer_id VARCHAR(255) NULL,
            settlement_status VARCHAR(30) NOT NULL,
            settled_at TIMESTAMP NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY unique_split (payment_split_id)
        ) ENGINE=InnoDB`
    );
}

async function seedValidOrder(connection, databaseName) {
    const db = `\`${databaseName}\``;
    const [userResult] = await connection.query(
        `INSERT INTO ${db}.users (name, email, phone, password)
         VALUES ('Migration Test', 'migration-test@example.invalid', 'test-1001', 'x')`
    );
    const [addressResult] = await connection.query(
        `INSERT INTO ${db}.addresses
            (user_id, name, phone, address, city, state, pincode)
         VALUES (?, 'Migration Test', 'test-1001', 'local-only', 'Test', 'Test', '00000')`,
        [userResult.insertId]
    );
    const [restaurantResult] = await connection.query(
        `INSERT INTO ${db}.restaurants
            (name, address, city, phone)
         VALUES ('Migration Test', 'local-only', 'Test', 'test-1002')`
    );
    const [orderResult] = await connection.query(
        `INSERT INTO ${db}.orders (user_id, address_id, total_amount)
         VALUES (?, ?, 100.00)`,
        [userResult.insertId, addressResult.insertId]
    );

    return {
        userId: userResult.insertId,
        restaurantId: restaurantResult.insertId,
        orderId: orderResult.insertId
    };
}

async function assertBaseReferencesUseInnoDb(connection, databaseName) {
    const [tables] = await connection.query(
        `SELECT TABLE_NAME, ENGINE
         FROM information_schema.TABLES
         WHERE TABLE_SCHEMA = ?`,
        [databaseName]
    );
    for (const table of tables) {
        assert.equal(
            String(table.ENGINE).toLowerCase(),
            "innodb",
            `Expected ${table.TABLE_NAME} to use InnoDB`
        );
    }
}

test("MealDash migrations against disposable local MySQL or MariaDB", {
    skip: migrationEnabled
        ? false
        : "Set MEALDASH_MYSQL_MIGRATION_TESTS=1 to opt into disposable local MySQL tests"
}, async (t) => {
    assert.equal(
        process.env.MEALDASH_MYSQL_TEST_HOST,
        "127.0.0.1",
        "Migration tests require MEALDASH_MYSQL_TEST_HOST=127.0.0.1"
    );
    assert.ok(
        process.env.MEALDASH_MYSQL_TEST_USER,
        "Set a local-only MEALDASH_MYSQL_TEST_USER"
    );
    const port = Number(process.env.MEALDASH_MYSQL_TEST_PORT || "3306");
    assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);

    const connection = await mysql.createConnection({
        host: "127.0.0.1",
        port,
        user: process.env.MEALDASH_MYSQL_TEST_USER,
        password: process.env.MEALDASH_MYSQL_TEST_PASSWORD || "",
        multipleStatements: true
    });
    const scratchDatabases = [];

    try {
        const [serverRows] = await connection.query(
            "SELECT @@hostname AS hostname, @@version_comment AS version_comment, VERSION() AS version"
        );
        assert.equal(
            String(serverRows[0].hostname).toLowerCase(),
            os.hostname().toLowerCase(),
            "Refusing to test against a MySQL server not hosted on this machine"
        );
        assert.match(
            `${serverRows[0].version_comment} ${serverRows[0].version}`,
            /mysql|mariadb/i,
            "The local server must identify as MySQL or MariaDB"
        );

        const compatibleDatabase = await createScratchDatabase(connection);
        scratchDatabases.push(compatibleDatabase);
        await applyBaseSchema(connection, compatibleDatabase);
        await addExistingCompatibleColumns(connection, compatibleDatabase);
        await applyMigrations(connection, compatibleDatabase);

        const legacyDatabase = await createScratchDatabase(connection);
        scratchDatabases.push(legacyDatabase);
        await applyBaseSchema(connection, legacyDatabase);
        await addLegacyFinancialTables(connection, legacyDatabase);
        const legacyFixtures = await seedValidOrder(
            connection,
            legacyDatabase
        );
        const legacyDb = `\`${legacyDatabase}\``;
        const [legacyPayment] = await connection.query(
            `INSERT INTO ${legacyDb}.payments
                (user_id, order_id, payment_method, amount, status)
             VALUES (?, ?, 'COD', 100.00, 'Paid')`,
            [legacyFixtures.userId, legacyFixtures.orderId]
        );
        const [legacySplit] = await connection.query(
            `INSERT INTO ${legacyDb}.payment_splits
                (payment_id, restaurant_id, recipient_type, gross_amount,
                 commission_percentage, fixed_fee, commission_amount,
                 net_amount, transfer_status)
             VALUES (?, ?, 'RESTAURANT', 100.00, 5.00, 5.00, 10.00,
                     90.00, 'PENDING')`,
            [legacyPayment.insertId, legacyFixtures.restaurantId]
        );
        await connection.query(
            `INSERT INTO ${legacyDb}.refunds
                (payment_id, restaurant_id, refund_amount, refund_status)
             VALUES (?, ?, 10.00, 'PROCESSED')`,
            [legacyPayment.insertId, legacyFixtures.restaurantId]
        );
        await connection.query(
            `INSERT INTO ${legacyDb}.settlements
                (vendor_id, payment_split_id, amount, settlement_status)
             VALUES (?, ?, 90.00, 'SUCCESS')`,
            [legacyFixtures.restaurantId, legacySplit.insertId]
        );
        await applyMigrations(connection, legacyDatabase);
        const [legacySplitData] = await connection.query(
            `SELECT order_id, restaurant_suborder_id, gross_amount_paise,
                    commission_amount_paise, net_amount_paise, status
             FROM ${legacyDb}.payment_splits
             WHERE id = ?`,
            [legacySplit.insertId]
        );
        assert.equal(Number(legacySplitData[0].order_id), legacyFixtures.orderId);
        assert.equal(legacySplitData[0].restaurant_suborder_id, null);
        assert.equal(Number(legacySplitData[0].gross_amount_paise), 10000);
        assert.equal(Number(legacySplitData[0].commission_amount_paise), 1000);
        assert.equal(Number(legacySplitData[0].net_amount_paise), 9000);
        assert.equal(legacySplitData[0].status, "LEGACY");
        const [legacyRefundData] = await connection.query(
            `SELECT order_id, amount_paise, status
             FROM ${legacyDb}.refunds
             WHERE payment_id = ?`,
            [legacyPayment.insertId]
        );
        assert.equal(Number(legacyRefundData[0].order_id), legacyFixtures.orderId);
        assert.equal(Number(legacyRefundData[0].amount_paise), 1000);
        assert.equal(legacyRefundData[0].status, "PROCESSED");
        const [legacySettlementData] = await connection.query(
            `SELECT amount_paise, provider, is_simulated
             FROM ${legacyDb}.settlements
             WHERE payment_split_id = ?`,
            [legacySplit.insertId]
        );
        assert.equal(Number(legacySettlementData[0].amount_paise), 9000);
        assert.equal(legacySettlementData[0].provider, "legacy");
        assert.equal(Number(legacySettlementData[0].is_simulated), 0);
        const [legacySplitColumns] = await connection.query(
            `SELECT COLUMN_NAME
             FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = ?
               AND TABLE_NAME = 'payment_splits'
               AND COLUMN_NAME IN (
                   'order_id', 'restaurant_suborder_id',
                   'gross_amount_paise', 'commission_amount_paise',
                   'net_amount_paise', 'refund_adjustment_paise', 'status')`,
            [legacyDatabase]
        );
        assert.equal(legacySplitColumns.length, 7);
        const [legacySettlementIndexes] = await connection.query(
            `SELECT INDEX_NAME, COLUMN_NAME, NON_UNIQUE
             FROM information_schema.STATISTICS
             WHERE TABLE_SCHEMA = ?
               AND TABLE_NAME = 'settlements'
               AND COLUMN_NAME IN ('payment_split_id', 'idempotency_key')`,
            [legacyDatabase]
        );
        assert.ok(legacySettlementIndexes.some((index) =>
            index.COLUMN_NAME === "payment_split_id" &&
            Number(index.NON_UNIQUE) === 0
        ));
        assert.ok(legacySettlementIndexes.some((index) =>
            index.COLUMN_NAME === "idempotency_key" &&
            Number(index.NON_UNIQUE) === 0
        ));

        const freshDatabase = await createScratchDatabase(connection);
        scratchDatabases.push(freshDatabase);
        await applyBaseSchema(connection, freshDatabase);
        await assertBaseReferencesUseInnoDb(connection, freshDatabase);
        await applyMigrations(connection, freshDatabase);
        await applyMigrations(connection, freshDatabase);

        const [requiredTables] = await connection.query(
            `SELECT TABLE_NAME
             FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = ?
               AND TABLE_NAME IN
                    ('restaurant_suborders', 'refunds', 'refund_attempts',
                       'webhook_events', 'restaurant_users', 'commissions',
                       'user_email_verifications', 'auth_action_tokens',
                       'refresh_sessions', 'phone_otp_challenges',
                       'payment_splits', 'settlements',
                       'settlement_events', 'banners', 'user_device_tokens',
                       'order_status_events')`,
            [freshDatabase]
        );
        assert.equal(requiredTables.length, 16);

        const [migrationColumns] = await connection.query(
            `SELECT TABLE_NAME, COLUMN_NAME
             FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = ?
               AND (
                    (TABLE_NAME = 'orders'
                     AND COLUMN_NAME IN ('delivery_fee', 'discount_amount', 'tax_amount'))
                 OR (TABLE_NAME = 'payments'
                     AND COLUMN_NAME IN (
                         'razorpay_order_id', 'gateway_order_id',
                         'gateway_payment_id', 'gateway', 'currency',
                         'transaction_date', 'failure_reason',
                         'checkout_idempotency_key',
                         'gateway_order_creation_status'))
                 OR (TABLE_NAME = 'order_items'
                     AND COLUMN_NAME = 'restaurant_id')
                 OR (TABLE_NAME = 'restaurant_suborders'
                     AND COLUMN_NAME IN (
                         'discount_amount_paise', 'delivery_fee_paise',
                         'tax_amount_paise', 'refundable_amount_paise'))
                 OR (TABLE_NAME = 'refunds'
                     AND COLUMN_NAME IN (
                         'processing_token', 'lease_expires_at',
                         'order_id', 'restaurant_suborder_id',
                         'amount_paise', 'idempotency_key', 'status'))
                 OR (TABLE_NAME = 'payment_splits'
                     AND COLUMN_NAME IN (
                         'payment_id', 'order_id', 'restaurant_id',
                         'restaurant_suborder_id', 'gross_amount_paise',
                         'commission_amount_paise', 'net_amount_paise',
                         'refund_adjustment_paise', 'discount_amount_paise',
                         'delivery_fee_paise', 'tax_amount_paise', 'status',
                         'created_at', 'updated_at'))
                 OR (TABLE_NAME = 'settlements'
                     AND COLUMN_NAME IN (
                         'amount_paise', 'idempotency_key', 'provider',
                         'mock_account_id', 'failure_reason', 'attempt_count',
                         'is_simulated', 'reversed_at', 'updated_at'))
                 OR (TABLE_NAME = 'user_email_verifications'
                     AND COLUMN_NAME = 'verified_at')
                 OR (TABLE_NAME = 'auth_action_tokens'
                     AND COLUMN_NAME IN (
                         'token_hash', 'purpose', 'expires_at', 'consumed_at'))
                 OR (TABLE_NAME = 'refresh_sessions'
                     AND COLUMN_NAME IN (
                         'token_hash', 'family_id', 'expires_at',
                         'revoked_at', 'replaced_by'))
                 OR (TABLE_NAME = 'users'
                     AND COLUMN_NAME IN (
                         'first_name', 'last_name', 'google_subject',
                         'delivery_available', 'profile_image',
                         'account_deleted_at'))
                 OR (TABLE_NAME = 'addresses'
                     AND COLUMN_NAME IN ('is_default', 'default_user_id'))
                 OR (TABLE_NAME = 'deliveries'
                     AND COLUMN_NAME IN (
                         'tracking_latitude', 'tracking_longitude',
                         'location_updated_at', 'location_is_simulated'))
                 OR (TABLE_NAME = 'reviews'
                     AND COLUMN_NAME IN (
                         'order_id', 'restaurant_suborder_id', 'order_item_id',
                         'is_verified_purchase', 'review_target_id'))
                 OR (TABLE_NAME = 'user_device_tokens'
                     AND COLUMN_NAME IN (
                         'token_hash', 'user_id', 'device_token', 'platform'))
                 OR (TABLE_NAME = 'order_status_events'
                     AND COLUMN_NAME IN (
                         'order_id', 'restaurant_suborder_id', 'delivery_id',
                         'scope', 'status', 'actor_role', 'actor_user_id',
                         'event_key', 'created_at'))
                 OR (TABLE_NAME = 'phone_otp_challenges'
                     AND COLUMN_NAME IN (
                         'otp_hash', 'expires_at', 'attempts', 'send_count',
                         'window_started_at', 'last_sent_at', 'consumed_at'))
               )`,
            [freshDatabase]
        );
        const actualColumns = new Set(migrationColumns.map((column) =>
            `${column.TABLE_NAME}.${column.COLUMN_NAME}`
        ));
        const expectedColumns = [
            "orders.delivery_fee",
            "orders.discount_amount",
            "orders.tax_amount",
            "payments.razorpay_order_id",
            "payments.gateway_order_id",
            "payments.gateway_payment_id",
            "payments.gateway",
            "payments.currency",
            "payments.transaction_date",
            "payments.failure_reason",
            "payments.checkout_idempotency_key",
            "payments.gateway_order_creation_status",
            "order_items.restaurant_id",
            "restaurant_suborders.discount_amount_paise",
            "restaurant_suborders.delivery_fee_paise",
            "restaurant_suborders.tax_amount_paise",
            "restaurant_suborders.refundable_amount_paise",
            "refunds.processing_token",
            "refunds.lease_expires_at",
            "refunds.order_id",
            "refunds.restaurant_suborder_id",
            "refunds.amount_paise",
            "refunds.idempotency_key",
            "refunds.status",
            "payment_splits.payment_id",
            "payment_splits.order_id",
            "payment_splits.restaurant_id",
            "payment_splits.restaurant_suborder_id",
            "payment_splits.gross_amount_paise",
            "payment_splits.commission_amount_paise",
            "payment_splits.net_amount_paise",
            "payment_splits.refund_adjustment_paise",
            "payment_splits.discount_amount_paise",
            "payment_splits.delivery_fee_paise",
            "payment_splits.tax_amount_paise",
            "payment_splits.status",
            "payment_splits.created_at",
            "payment_splits.updated_at",
            "settlements.amount_paise",
            "settlements.idempotency_key",
            "settlements.provider",
            "settlements.mock_account_id",
            "settlements.failure_reason",
            "settlements.attempt_count",
            "settlements.is_simulated",
            "settlements.reversed_at",
            "settlements.updated_at",
            "user_email_verifications.verified_at",
            "auth_action_tokens.token_hash",
            "auth_action_tokens.purpose",
            "auth_action_tokens.expires_at",
            "auth_action_tokens.consumed_at",
            "refresh_sessions.token_hash",
            "refresh_sessions.family_id",
            "refresh_sessions.expires_at",
            "refresh_sessions.revoked_at",
            "refresh_sessions.replaced_by",
            "users.first_name",
            "users.last_name",
            "users.google_subject",
            "users.delivery_available",
            "users.profile_image",
            "users.account_deleted_at",
            "addresses.is_default",
            "addresses.default_user_id",
            "deliveries.tracking_latitude",
            "deliveries.tracking_longitude",
            "deliveries.location_updated_at",
            "deliveries.location_is_simulated",
            "reviews.order_id",
            "reviews.restaurant_suborder_id",
            "reviews.order_item_id",
            "reviews.is_verified_purchase",
            "reviews.review_target_id",
            "user_device_tokens.token_hash",
            "user_device_tokens.user_id",
            "user_device_tokens.device_token",
            "user_device_tokens.platform",
            "order_status_events.order_id",
            "order_status_events.restaurant_suborder_id",
            "order_status_events.delivery_id",
            "order_status_events.scope",
            "order_status_events.status",
            "order_status_events.actor_role",
            "order_status_events.actor_user_id",
            "order_status_events.event_key",
            "order_status_events.created_at",
            "phone_otp_challenges.otp_hash",
            "phone_otp_challenges.expires_at",
            "phone_otp_challenges.attempts",
            "phone_otp_challenges.send_count",
            "phone_otp_challenges.window_started_at",
            "phone_otp_challenges.last_sent_at",
            "phone_otp_challenges.consumed_at"
        ];
        for (const column of expectedColumns) {
            assert.ok(actualColumns.has(column), `Missing migrated column ${column}`);
        }
        const [socialColumns] = await connection.query(
            `SELECT COLUMN_NAME, IS_NULLABLE
             FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = ?
               AND TABLE_NAME = 'users'
               AND COLUMN_NAME IN ('email', 'phone', 'password')`,
            [freshDatabase]
        );
        assert.equal(socialColumns.length, 3);
        assert.ok(socialColumns.every((column) => column.IS_NULLABLE === "YES"));
        const [googleSubjectIndex] = await connection.query(
            `SELECT NON_UNIQUE
             FROM information_schema.STATISTICS
             WHERE TABLE_SCHEMA = ?
               AND TABLE_NAME = 'users'
               AND INDEX_NAME = 'uq_users_google_subject'`,
            [freshDatabase]
        );
        assert.ok(googleSubjectIndex.length > 0);
        assert.ok(googleSubjectIndex.every((index) => Number(index.NON_UNIQUE) === 0));

        const [foreignKeys] = await connection.query(
            `SELECT TABLE_NAME, CONSTRAINT_NAME
             FROM information_schema.TABLE_CONSTRAINTS
             WHERE CONSTRAINT_SCHEMA = ?
               AND CONSTRAINT_TYPE = 'FOREIGN KEY'`,
            [freshDatabase]
        );
        const actualForeignKeys = new Set(foreignKeys.map((foreignKey) =>
            `${foreignKey.TABLE_NAME}.${foreignKey.CONSTRAINT_NAME}`
        ));
        const expectedForeignKeys = [
            "order_items.fk_order_items_restaurant",
            "restaurant_suborders.fk_restaurant_suborders_parent_order",
            "restaurant_suborders.fk_restaurant_suborders_restaurant",
            "restaurant_users.fk_restaurant_users_user",
            "restaurant_users.fk_restaurant_users_restaurant",
            "restaurant_users.fk_restaurant_users_created_by",
            "refunds.fk_refunds_order",
            "refunds.fk_refunds_restaurant_suborder",
            "refunds.fk_refunds_restaurant",
            "refunds.fk_refunds_payment",
            "payment_splits.fk_payment_splits_payment",
            "payment_splits.fk_payment_splits_order",
            "payment_splits.fk_payment_splits_restaurant",
            "payment_splits.fk_payment_splits_suborder",
            "settlements.fk_settlements_payment_split",
            "settlement_events.fk_settlement_events_settlement",
            "refund_attempts.fk_refund_attempts_refund",
            "user_email_verifications.fk_user_email_verifications_user",
            "auth_action_tokens.fk_auth_action_tokens_user",
            "refresh_sessions.fk_refresh_sessions_user",
            "user_device_tokens.fk_user_device_tokens_user",
            "reviews.fk_reviews_order",
            "reviews.fk_reviews_restaurant_suborder",
            "reviews.fk_reviews_order_item",
            "order_status_events.fk_order_status_events_order",
            "order_status_events.fk_order_status_events_suborder",
            "order_status_events.fk_order_status_events_delivery"
        ];
        for (const foreignKey of expectedForeignKeys) {
            assert.ok(
                actualForeignKeys.has(foreignKey),
                `Missing migrated foreign key ${foreignKey}`
            );
        }
        const [splitIndexes] = await connection.query(
            `SELECT INDEX_NAME, NON_UNIQUE
             FROM information_schema.STATISTICS
             WHERE TABLE_SCHEMA = ?
               AND TABLE_NAME = 'payment_splits'
               AND INDEX_NAME IN (
                    'uq_payment_splits_suborder',
                    'uq_payment_splits_payment_suborder')`,
            [freshDatabase]
        );
        assert.equal(splitIndexes.length, 2);
        assert.ok(splitIndexes.every((index) => Number(index.NON_UNIQUE) === 0));
        const [customerUniqueIndexes] = await connection.query(
            `SELECT TABLE_NAME, INDEX_NAME, NON_UNIQUE
             FROM information_schema.STATISTICS
             WHERE TABLE_SCHEMA = ?
               AND (
                    (TABLE_NAME = 'addresses'
                     AND INDEX_NAME = 'uq_addresses_one_default')
                 OR (TABLE_NAME = 'reviews'
                     AND INDEX_NAME = 'uq_reviews_verified_order_target')
               )`,
            [freshDatabase]
        );
        assert.equal(customerUniqueIndexes.length, 2);
        assert.ok(customerUniqueIndexes.every((index) =>
            Number(index.NON_UNIQUE) === 0
        ));

        const fixtures = await seedValidOrder(connection, freshDatabase);
        const db = `\`${freshDatabase}\``;
        await connection.query(
            `INSERT INTO ${db}.payments
                (user_id, order_id, payment_method, amount, gateway_order_id, status)
             VALUES
                (?, ?, 'Razorpay', 100.00, 'duplicate-order-id', 'Pending'),
                (?, ?, 'Razorpay', 100.00, 'duplicate-order-id', 'Pending')`,
            [
                fixtures.userId,
                fixtures.orderId,
                fixtures.userId,
                fixtures.orderId
            ]
        );
        await connection.query(
            `INSERT INTO ${db}.payments
                (user_id, order_id, payment_method, amount, checkout_idempotency_key)
             VALUES
                (?, ?, 'Razorpay', 100.00, NULL),
                (?, ?, 'Razorpay', 100.00, NULL)`,
            [
                fixtures.userId,
                fixtures.orderId,
                fixtures.userId,
                fixtures.orderId
            ]
        );
        await connection.query(
            `INSERT INTO ${db}.payments
                (user_id, order_id, payment_method, amount, checkout_idempotency_key)
             VALUES (?, ?, 'Razorpay', 100.00, 'unique-checkout-key')`,
            [fixtures.userId, fixtures.orderId]
        );
        await assert.rejects(
            connection.query(
                `INSERT INTO ${db}.payments
                    (user_id, order_id, payment_method, amount, checkout_idempotency_key)
                 VALUES (?, ?, 'Razorpay', 100.00, 'unique-checkout-key')`,
                [fixtures.userId, fixtures.orderId]
            ),
            (error) => error.code === "ER_DUP_ENTRY"
        );

        await assert.rejects(
            connection.query(
                `INSERT INTO ${db}.users
                    (id, name, email, phone, password)
                 VALUES (?, 'Duplicate ID', 'duplicate@example.invalid',
                         'duplicate-1001', 'x')`,
                [fixtures.userId]
            ),
            (error) => error.code === "ER_DUP_ENTRY"
        );
        await assert.rejects(
            connection.query(
                `INSERT INTO ${db}.restaurant_users
                    (user_id, restaurant_id, access_role)
                 VALUES (2147483647, ?, 'OWNER')`,
                [fixtures.restaurantId]
            ),
            (error) => error.code === "ER_NO_REFERENCED_ROW_2"
        );
        await assert.rejects(
            connection.query(
                `INSERT INTO ${db}.restaurant_suborders
                    (parent_order_id, restaurant_id, food_subtotal,
                     commission_percentage, fixed_fee, commission_amount,
                     restaurant_amount)
                 VALUES (2147483647, ?, 1.00, 0.00, 0.00, 0.00, 1.00)`,
                [fixtures.restaurantId]
            ),
            (error) => error.code === "ER_NO_REFERENCED_ROW_2"
        );
        const [suborderResult] = await connection.query(
            `INSERT INTO ${db}.restaurant_suborders
                (parent_order_id, restaurant_id, food_subtotal,
                 commission_percentage, fixed_fee, commission_amount,
                 restaurant_amount)
             VALUES (?, ?, 100.00, 5.00, 5.00, 10.00, 90.00)`,
            [fixtures.orderId, fixtures.restaurantId]
        );
        const [nullableSnapshots] = await connection.query(
            `SELECT discount_amount_paise, delivery_fee_paise,
                    tax_amount_paise, refundable_amount_paise
             FROM ${db}.restaurant_suborders WHERE id = ?`,
            [suborderResult.insertId]
        );
        assert.deepEqual(nullableSnapshots[0], {
            discount_amount_paise: null,
            delivery_fee_paise: null,
            tax_amount_paise: null,
            refundable_amount_paise: null
        });
        const [paymentResult] = await connection.query(
            `INSERT INTO ${db}.payments
                (user_id, order_id, payment_method, amount, status)
             VALUES (?, ?, 'COD', 100.00, 'Paid')`,
            [fixtures.userId, fixtures.orderId]
        );
        const splitValues = [
            paymentResult.insertId,
            fixtures.orderId,
            fixtures.restaurantId,
            suborderResult.insertId,
            10000,
            1000,
            9000,
            0,
            0,
            0,
            0,
            "AVAILABLE"
        ];
        await connection.query(
            `INSERT INTO ${db}.payment_splits
                (payment_id, order_id, restaurant_id, restaurant_suborder_id,
                 gross_amount_paise, commission_amount_paise, net_amount_paise,
                 refund_adjustment_paise, discount_amount_paise,
                 delivery_fee_paise, tax_amount_paise, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            splitValues
        );
        await assert.rejects(
            connection.query(
                `INSERT INTO ${db}.payment_splits
                    (payment_id, order_id, restaurant_id,
                     restaurant_suborder_id, gross_amount_paise,
                     commission_amount_paise, net_amount_paise, status)
                 VALUES (?, ?, ?, ?, 10000, 1000, 9000, 'AVAILABLE')`,
                [
                    paymentResult.insertId,
                    fixtures.orderId,
                    fixtures.restaurantId,
                    suborderResult.insertId
                ]
            ),
            (error) => error.code === "ER_DUP_ENTRY"
        );

        const failedDatabase = await createScratchDatabase(connection);
        scratchDatabases.push(failedDatabase);
        await applyBaseSchema(connection, failedDatabase);
        const failedFixtures = await seedValidOrder(connection, failedDatabase);
        const failedDb = `\`${failedDatabase}\``;
        await connection.query(
            `ALTER TABLE ${failedDb}.payments
             ADD COLUMN checkout_idempotency_key
                VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL`
        );
        await connection.query(
            `INSERT INTO ${failedDb}.payments
                (user_id, order_id, payment_method, amount, checkout_idempotency_key)
             VALUES
                (?, ?, 'Razorpay', 100.00, 'duplicate-key'),
                (?, ?, 'Razorpay', 100.00, 'duplicate-key')`,
            [
                failedFixtures.userId,
                failedFixtures.orderId,
                failedFixtures.userId,
                failedFixtures.orderId
            ]
        );
        await applyMigrations(connection, failedDatabase, [migrationOrder[0]]);
        await assert.rejects(
            connection.query(migrationSql(migrationOrder[1], failedDatabase)),
            (error) => error.code === "ER_DUP_ENTRY"
        );

        const [partialColumns] = await connection.query(
            `SELECT COLUMN_NAME
             FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = ?
               AND TABLE_NAME = 'orders'
               AND COLUMN_NAME IN ('delivery_fee', 'discount_amount', 'tax_amount')`,
            [failedDatabase]
        );
        assert.equal(
            partialColumns.length,
            3,
            "Earlier DDL should remain after the later unique-index failure"
        );
        const [failedIndex] = await connection.query(
            `SELECT INDEX_NAME
             FROM information_schema.STATISTICS
             WHERE TABLE_SCHEMA = ?
               AND TABLE_NAME = 'payments'
               AND INDEX_NAME = 'uq_payments_user_checkout_key'`,
            [failedDatabase]
        );
        assert.equal(failedIndex.length, 0);
        const [tablesAfterFailure] = await connection.query(
            `SELECT TABLE_NAME
             FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = ?
               AND TABLE_NAME IN ('restaurant_suborders', 'commissions')`,
            [failedDatabase]
        );
        assert.equal(
            tablesAfterFailure.length,
            0,
            "Statements after the failed unique-index DDL should not execute"
        );

        await t.test("all temporary databases are isolated and disposable", () => {
            assert.ok(scratchDatabases.length >= 2);
            assert.ok(scratchDatabases.every((name) =>
                /^mealdash_migration_test_[a-f0-9]{32}$/.test(name)
            ));
        });
    } finally {
        for (const databaseName of scratchDatabases.reverse()) {
            await dropScratchDatabase(connection, databaseName);
        }
        await connection.end();
    }
});
