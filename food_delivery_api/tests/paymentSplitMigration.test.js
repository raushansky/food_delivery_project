const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const migrationPath = path.join(
    __dirname,
    "..",
    "database",
    "20261204_payment_splits.sql"
);
const settlementMigrationPath = path.join(
    __dirname,
    "..",
    "database",
    "20261205_restaurant_settlement_accounting.sql"
);
const customerMigrationPath = path.join(
    __dirname,
    "..",
    "database",
    "20261206_customer_module_completion.sql"
);

test("payment split migration uses the existing MealDash schema and unique suborder keys", () => {
    const migration = fs.readFileSync(migrationPath, "utf8");

    assert.match(migration, /has not been executed/i);
    assert.match(migration, /USE `u205680228_mealdash`/);
    assert.match(migration, /CREATE TABLE IF NOT EXISTS [`]u205680228_mealdash[`]\.[`]payment_splits[`]/);
    for (const column of [
        "payment_id INT NOT NULL",
        "order_id INT NULL",
        "restaurant_id INT NULL",
        "restaurant_suborder_id INT NULL",
        "gross_amount_paise BIGINT UNSIGNED NOT NULL",
        "commission_amount_paise BIGINT UNSIGNED NOT NULL",
        "net_amount_paise BIGINT UNSIGNED NOT NULL",
        "refund_adjustment_paise BIGINT UNSIGNED NOT NULL",
        "recipient_type ENUM('RESTAURANT', 'PLATFORM')",
        "commission_percentage DECIMAL(5,2)",
        "transfer_status VARCHAR(30)",
        "created_at TIMESTAMP",
        "updated_at TIMESTAMP"
    ]) {
        assert.ok(migration.includes(column), `Missing migration column: ${column}`);
    }

    assert.match(migration, /UNIQUE KEY uq_payment_splits_suborder/);
    assert.match(migration, /UNIQUE KEY uq_payment_splits_payment_suborder/);
    for (const table of ["payments", "orders", "restaurants", "restaurant_suborders"]) {
        assert.match(
            migration,
            new RegExp(`REFERENCES \`u205680228_mealdash\`\.\`${table}\``)
        );
    }
});

test("settlement migration upgrades legacy ledgers idempotently and keeps transfers simulated", () => {
    const migration = fs.readFileSync(settlementMigrationPath, "utf8");

    assert.match(migration, /has not been executed/i);
    for (const column of [
        "restaurant_suborder_id",
        "gross_amount_paise",
        "commission_amount_paise",
        "net_amount_paise",
        "refund_adjustment_paise",
        "idempotency_key",
        "mock_account_id",
        "is_simulated",
        "reversed_at"
    ]) {
        assert.ok(migration.includes(column), `Missing migration field: ${column}`);
    }
    assert.match(migration, /SET splits\.order_id = payments\.order_id/);
    assert.match(migration, /status = 'LEGACY'/);
    assert.match(migration, /UNIQUE KEY uq_settlements_payment_split/);
    assert.match(migration, /CREATE TABLE IF NOT EXISTS .*settlement_events/s);
    assert.match(migration, /FOREIGN KEY \(settlement_id\)/);
});

test("customer migration is additive, repeatable, and constrains customer records", () => {
    const migration = fs.readFileSync(customerMigrationPath, "utf8");

    assert.match(migration, /USE `u205680228_mealdash`/);
    for (const column of [
        "profile_image",
        "account_deleted_at",
        "is_default",
        "default_user_id",
        "tracking_latitude",
        "tracking_longitude",
        "location_is_simulated",
        "is_verified_purchase",
        "restaurant_suborder_id",
        "review_target_id"
    ]) {
        assert.ok(migration.includes(column), `Missing customer migration field: ${column}`);
    }
    assert.match(migration, /uq_addresses_one_default/);
    assert.match(migration, /uq_reviews_verified_order_target/);
    assert.match(migration, /CREATE TABLE IF NOT EXISTS[\s\S]*`banners`/);
    assert.match(migration, /CREATE TABLE IF NOT EXISTS[\s\S]*`user_device_tokens`/);
    assert.match(migration, /CREATE TABLE IF NOT EXISTS[\s\S]*`order_status_events`/);
    assert.match(migration, /uq_order_status_events_event_key/);
    assert.match(migration, /INSERT IGNORE INTO[\s\S]*order_status_events/);
    assert.match(migration, /fk_reviews_restaurant_suborder/);
    assert.match(migration, /fk_order_status_events_delivery/);
});
