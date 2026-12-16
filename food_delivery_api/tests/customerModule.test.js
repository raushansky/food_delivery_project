const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const {
    createCustomerBrowseService
} = require("../services/customerBrowseService");
const {
    createCustomerAddressService
} = require("../services/customerAddressService");
const {
    createCustomerDeviceTokenService
} = require("../services/customerDeviceTokenService");
const { recordOrderStatusEvent } =
    require("../services/orderStatusEventService");
const { createReviewController } =
    require("../controllers/reviewController");
const { createCartController } =
    require("../controllers/cartController");
const { createUserController } =
    require("../controllers/userController");

function responseStub() {
    return {
        statusCode: null,
        body: null,
        status(statusCode) {
            this.statusCode = statusCode;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
}

test("customer food browse binds filters, validates price ranges, and paginates", async () => {
    const calls = [];
    const database = {
        async query(sql, values) {
            calls.push({ sql, values });
            return calls.length === 1
                ? [[{ total_count: 21 }], []]
                : [[{ id: 8 }], []];
        }
    };
    const browse = createCustomerBrowseService({ db: database });
    const result = await browse.listFoods({
        query: {
            category_id: "3",
            restaurant_id: "4",
            available: "true",
            min_price: "2.50",
            max_price: "25",
            keyword: " dosa ",
            sort: "price_asc",
            page: "2",
            limit: "10"
        }
    });

    assert.equal(result.total_count, 21);
    assert.equal(result.total_pages, 3);
    assert.equal(result.page, 2);
    assert.deepEqual(calls[0].values, [
        3, 4, 1, 2.5, 25, "%dosa%", "%dosa%", "%dosa%"
    ]);
    assert.deepEqual(calls[1].values.slice(-2), [10, 10]);
    assert.match(calls[1].sql, /ORDER BY foods\.price ASC/);

    await assert.rejects(
        browse.listFoods({ query: { min_price: "" } }),
        { status: 400 }
    );
    await assert.rejects(
        browse.listFoods({ query: { min_price: "10", max_price: "2" } }),
        { status: 400 }
    );
    assert.equal(calls.length, 2);
});

test("customer home composes banners, categories, popular food, and open restaurants", async () => {
    const database = {
        async query(sql) {
            if (sql.includes("FROM banners")) {
                return [[{ id: 1, title: "Test banner" }], []];
            }
            if (sql.includes("FROM categories")) {
                return [[{ id: 2, name: "Meals" }], []];
            }
            if (sql.includes("FROM foods") && sql.includes("COUNT(DISTINCT")) {
                return [[{ total_count: 1 }], []];
            }
            if (sql.includes("FROM foods")) {
                return [[{ id: 3, name: "Dosa" }], []];
            }
            if (sql.includes("SELECT COUNT(*) AS total_count") &&
                sql.includes("FROM restaurants")) {
                return [[{ total_count: 1 }], []];
            }
            if (sql.includes("FROM restaurants")) {
                return [[{ id: 4, name: "Open Restaurant" }], []];
            }
            throw new Error("Unexpected browse query");
        }
    };
    const home = await createCustomerBrowseService({ db: database })
        .getHomeData();
    assert.equal(home.banners[0].id, 1);
    assert.equal(home.categories[0].id, 2);
    assert.equal(home.popular_foods[0].id, 3);
    assert.equal(home.restaurants[0].id, 4);
});

test("customer address creation chooses first default and rolls back database failures", async () => {
    const statements = [];
    const connection = {
        async beginTransaction() {
            statements.push("begin");
        },
        async query(sql, values) {
            statements.push({ sql, values });
            if (sql.startsWith("SELECT id FROM users")) {
                return [[{ id: 7 }], []];
            }
            if (sql.startsWith("SELECT id FROM addresses")) {
                return [[], []];
            }
            if (sql.startsWith("UPDATE addresses")) {
                return [{ affectedRows: 0 }, []];
            }
            if (sql.startsWith("INSERT INTO addresses")) {
                return [{ insertId: 19 }, []];
            }
            throw new Error("Unexpected SQL");
        },
        async commit() {
            statements.push("commit");
        },
        async rollback() {
            statements.push("rollback");
        },
        release() {
            statements.push("release");
        }
    };
    const addresses = createCustomerAddressService({
        db: {
            async getConnection() {
                return connection;
            },
            async query() {
                throw new Error("Unexpected pool query");
            }
        }
    });
    const result = await addresses.add(7, {
        name: "Customer",
        phone: "+919999999999",
        address: "12 Example Road",
        city: "Pune",
        state: "Maharashtra",
        pincode: "411001"
    });
    assert.deepEqual(result, { id: 19, is_default: true });
    assert.ok(statements.includes("commit"));
    assert.ok(statements.includes("release"));

    const failedConnection = {
        ...connection,
        async query(sql, values) {
            if (sql.startsWith("SELECT id FROM users")) {
                return [[{ id: 7 }], []];
            }
            if (sql.startsWith("SELECT id FROM addresses")) {
                return [[], []];
            }
            throw new Error("insert failed");
        },
        async rollback() {
            statements.push("failure-rollback");
        }
    };
    const failingAddresses = createCustomerAddressService({
        db: {
            async getConnection() { return failedConnection; },
            async query() { throw new Error("Unexpected pool query"); }
        }
    });
    await assert.rejects(
        failingAddresses.add(7, {
            name: "Customer",
            phone: "+919999999999",
            address: "12 Example Road",
            city: "Pune",
            state: "Maharashtra",
            pincode: "411001"
        }),
        /insert failed/
    );
    assert.ok(statements.includes("failure-rollback"));
});

test("addresses referenced by prior orders cannot be edited or deleted", async () => {
    let rollbacks = 0;
    const connection = {
        async beginTransaction() {},
        async query(sql) {
            if (sql.startsWith("SELECT id FROM users")) {
                return [[{ id: 7 }], []];
            }
            if (sql.startsWith("SELECT id, is_default FROM addresses")) {
                return [[{ id: 12, is_default: 1 }], []];
            }
            if (sql.startsWith("SELECT id FROM addresses")) {
                return [[{ id: 12 }], []];
            }
            if (sql.startsWith("SELECT id FROM orders")) {
                return [[{ id: 99 }], []];
            }
            throw new Error("Mutation must not proceed");
        },
        async commit() {},
        async rollback() {
            rollbacks += 1;
        },
        release() {}
    };
    const addresses = createCustomerAddressService({
        db: {
            async getConnection() { return connection; },
            async query() { throw new Error("Unexpected pool query"); }
        }
    });
    const body = {
        name: "Customer",
        phone: "+919999999999",
        address: "12 Example Road",
        city: "Pune",
        state: "Maharashtra",
        pincode: "411001"
    };
    await assert.rejects(addresses.update(7, 12, body), { status: 409 });
    await assert.rejects(addresses.remove(7, 12), { status: 409 });
    assert.equal(rollbacks, 2);
});

test("FCM token registration is hashed and upserted; removal is owner-scoped", async () => {
    const token = "test_fcm_token_with_sufficient_length_123";
    const statements = [];
    const tokens = createCustomerDeviceTokenService({
        db: {
            async query(sql, values) {
                statements.push({ sql, values });
                return [{ affectedRows: 1 }, []];
            }
        }
    });
    assert.deepEqual(await tokens.register(7, token, "Android"), {
        platform: "android"
    });
    assert.match(statements[0].sql, /ON DUPLICATE KEY UPDATE/);
    assert.equal(
        statements[0].values[0],
        crypto.createHash("sha256").update(token).digest("hex")
    );
    assert.equal(statements[0].values[2], token);
    assert.equal(await tokens.remove(7, token), true);
    assert.match(statements[1].sql, /token_hash = \? AND user_id = \?/);
    assert.deepEqual(statements[1].values, [
        crypto.createHash("sha256").update(token).digest("hex"),
        7
    ]);
    await assert.rejects(tokens.register(7, "short", "android"), {
        status: 400
    });
});

test("profile image update stores only the generated upload path", async () => {
    const statements = [];
    const users = createUserController({
        database: {
            async query(sql, values) {
                statements.push({ sql, values });
                if (sql.startsWith("SELECT profile_image")) {
                    return [[{ profile_image: null }], []];
                }
                return [{ affectedRows: 1 }, []];
            }
        },
        logger: { error() {} },
        unlinkFile: async () => {}
    });
    const res = responseStub();
    await users.updateProfileImage({
        user: { id: 7 },
        file: {
            filename: "synthetic-avatar.webp",
            path: "C:\\temp\\synthetic-avatar.webp"
        }
    }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.profile_image, "/uploads/users/synthetic-avatar.webp");
    assert.deepEqual(statements[1].values, [
        "/uploads/users/synthetic-avatar.webp",
        7
    ]);
});

test("password changes revoke refresh sessions in one transaction", async () => {
    const statements = [];
    const connection = {
        async beginTransaction() {
            statements.push("begin");
        },
        async query(sql, values) {
            statements.push({ sql, values });
            if (sql.startsWith("SELECT password")) {
                return [[{ password: "old-hash" }], []];
            }
            return [{ affectedRows: 1 }, []];
        },
        async commit() {
            statements.push("commit");
        },
        async rollback() {
            statements.push("rollback");
        },
        release() {}
    };
    const users = createUserController({
        database: { async getConnection() { return connection; } },
        bcryptImpl: {
            async compare(password, hash) {
                return password === "old-password" && hash === "old-hash";
            },
            async hash(password) {
                return `hash:${password}`;
            }
        },
        logger: { error() {} }
    });
    const res = responseStub();
    await users.changePassword({
        user: { id: 7 },
        body: {
            old_password: "old-password",
            new_password: "new-password-123"
        }
    }, res);

    assert.equal(res.statusCode, 200);
    assert.ok(statements.some((statement) =>
        typeof statement === "object" &&
        statement.sql.includes("UPDATE refresh_sessions")
    ));
    assert.ok(statements.includes("commit"));
});

test("account deletion anonymizes the customer and revokes refresh sessions", async () => {
    const statements = [];
    const connection = {
        async beginTransaction() {
            statements.push("begin");
        },
        async query(sql, values) {
            statements.push({ sql, values });
            if (sql.startsWith("SELECT id, role, phone")) {
                return [[{
                    id: 7,
                    role: "user",
                    phone: "+919999999999",
                    profile_image: null,
                    account_deleted_at: null
                }], []];
            }
            return [{ affectedRows: 1 }, []];
        },
        async commit() {
            statements.push("commit");
        },
        async rollback() {
            statements.push("rollback");
        },
        release() {}
    };
    const users = createUserController({
        database: { async getConnection() { return connection; } },
        logger: { error() {} },
        unlinkFile: async () => {}
    });
    const res = responseStub();
    await users.deleteMyAccount({ user: { id: 7 } }, res);

    assert.equal(res.statusCode, 200);
    assert.ok(statements.some((statement) =>
        typeof statement === "object" &&
        statement.sql.includes("UPDATE refresh_sessions")
    ));
    assert.ok(statements.some((statement) =>
        typeof statement === "object" &&
        statement.sql.includes("account_deleted_at = UTC_TIMESTAMP()")
    ));
    assert.ok(statements.includes("commit"));
});

test("reviews require delivered orders and persist verified restaurant suborder linkage", async () => {
    const queries = [];
    const connection = {
        async beginTransaction() {},
        async query(sql, values) {
            queries.push({ sql, values });
            if (sql.startsWith("SELECT restaurant_suborders")) {
                return [[{
                    restaurant_suborder_id: 21,
                    restaurant_id: 8,
                    order_item_id: 45
                }], []];
            }
            return [{ insertId: 100 }, []];
        },
        async commit() {},
        async rollback() {},
        release() {}
    };
    const controller = createReviewController({
        database: { async getConnection() { return connection; } },
        logger: { error() {} }
    });
    const res = responseStub();
    await controller.addReview({
        user: { id: 7 },
        body: {
            order_id: 5,
            food_id: 45,
            rating: 5,
            comment: " Great "
        }
    }, res);

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.review_id, 100);
    assert.match(queries[0].sql, /restaurant_suborders\.status = 'Delivered'/);
    assert.deepEqual(queries[1].values, [
        7, 8, 45, 5, "Great", 5, 21, 45
    ]);

    const ineligibleConnection = {
        ...connection,
        async query(sql) {
            if (sql.startsWith("SELECT restaurant_suborders")) {
                return [[], []];
            }
            throw new Error("Review insert must not be reached");
        },
        async rollback() {}
    };
    const ineligibleController = createReviewController({
        database: { async getConnection() { return ineligibleConnection; } },
        logger: { error() {} }
    });
    const denied = responseStub();
    await ineligibleController.addReview({
        user: { id: 7 },
        body: { order_id: 5, restaurant_id: 8, rating: 4 }
    }, denied);
    assert.equal(denied.statusCode, 403);
});

test("duplicate verified review conflicts return 409 and roll back", async () => {
    let rolledBack = false;
    const connection = {
        async beginTransaction() {},
        async query(sql) {
            if (sql.startsWith("SELECT restaurant_suborders")) {
                return [[{
                    restaurant_suborder_id: 21,
                    restaurant_id: 8,
                    order_item_id: null
                }], []];
            }
            throw Object.assign(new Error("duplicate"), {
                code: "ER_DUP_ENTRY"
            });
        },
        async commit() {},
        async rollback() {
            rolledBack = true;
        },
        release() {}
    };
    const controller = createReviewController({
        database: { async getConnection() { return connection; } },
        logger: { error() {} }
    });
    const res = responseStub();
    await controller.addReview({
        user: { id: 7 },
        body: { order_id: 5, restaurant_id: 8, rating: 4 }
    }, res);
    assert.equal(res.statusCode, 409);
    assert.equal(rolledBack, true);
});

test("cart reports database connection failures as an API error", async () => {
    const errors = [];
    const cart = createCartController({
        database: {
            async getConnection() {
                throw new Error("database unavailable");
            }
        },
        logger: { error(...args) { errors.push(args); } }
    });
    const res = responseStub();
    await cart.addToCart({
        user: { id: 7 },
        body: { food_id: 12, quantity: 1 }
    }, res);
    assert.equal(res.statusCode, 500);
    assert.equal(res.body.success, false);
    assert.equal(errors.length, 1);
});

test("order status events persist transition scope and actor metadata", async () => {
    let captured;
    await recordOrderStatusEvent({
        async query(sql, values) {
            captured = { sql, values };
        }
    }, {
        orderId: 5,
        restaurantSuborderId: 21,
        scope: "RESTAURANT",
        status: "Delivered",
        actorRole: "delivery",
        actorUserId: 9
    });
    assert.match(captured.sql, /INSERT INTO order_status_events/);
    assert.deepEqual(captured.values, [
        5, 21, null, "RESTAURANT", "Delivered", "delivery", 9, null
    ]);
});
