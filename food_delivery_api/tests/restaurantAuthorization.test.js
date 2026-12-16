const test = require("node:test");
const assert = require("node:assert/strict");
const {
    createRestaurantAuthorization
} = require("../middleware/restaurantAuthorization");
const adminMiddleware = require("../middleware/adminMiddleware");

function createResponse() {
    return {
        statusCode: null,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
}

function createAuthorizationHarness({ mappings = [], foods = [] } = {}) {
    const calls = [];
    const db = {
        async query(sql, params) {
            calls.push({ sql, params });
            if (sql.includes("FROM restaurant_users")) {
                const rows = mappings.filter((mapping) =>
                    mapping.user_id === params[0] &&
                    mapping.restaurant_id === params[1] &&
                    mapping.is_active
                );
                return [rows.map((row) => ({ access_role: row.access_role })), []];
            }
            if (sql.includes("FROM foods")) {
                const rows = foods.filter((food) => food.id === params[0]);
                return [rows.map((food) => ({ restaurant_id: food.restaurant_id })), []];
            }
            throw new Error(`Unexpected query: ${sql}`);
        }
    };
    const middleware = createRestaurantAuthorization({
        getDb: () => db,
        logger: { error() {} }
    });

    return { calls, middleware };
}

test("denies users without a restaurant mapping", async () => {
    const { middleware } = createAuthorizationHarness();
    const req = {
        user: { id: 8, role: "restaurant" },
        params: { restaurantId: "4" },
        body: {}
    };
    const res = createResponse();
    let nextCalls = 0;

    await middleware.requireRestaurantAccess(req, res, () => {
        nextCalls += 1;
    });

    assert.equal(res.statusCode, 403);
    assert.equal(nextCalls, 0);
});

test("denies cross-restaurant access even when the user owns another restaurant", async () => {
    const { middleware } = createAuthorizationHarness({
        mappings: [{
            user_id: 8,
            restaurant_id: 4,
            access_role: "OWNER",
            is_active: true
        }]
    });
    const req = {
        user: { id: 8, role: "restaurant" },
        params: { restaurantId: "5" },
        body: {}
    };
    const res = createResponse();
    let nextCalls = 0;

    await middleware.requireRestaurantAccess(req, res, () => {
        nextCalls += 1;
    });

    assert.equal(res.statusCode, 403);
    assert.equal(nextCalls, 0);
});

test("denies an inactive mapping", async () => {
    const { middleware } = createAuthorizationHarness({
        mappings: [{
            user_id: 8,
            restaurant_id: 4,
            access_role: "MANAGER",
            is_active: false
        }]
    });
    const req = {
        user: { id: 8, role: "restaurant" },
        params: { id: "4" },
        body: {}
    };
    const res = createResponse();
    let nextCalls = 0;

    await middleware.requireRestaurantAccess(req, res, () => {
        nextCalls += 1;
    });

    assert.equal(res.statusCode, 403);
    assert.equal(nextCalls, 0);
});

test("resolves food access from the stored restaurant, not a client-supplied ID", async () => {
    const { middleware } = createAuthorizationHarness({
        mappings: [{
            user_id: 8,
            restaurant_id: 4,
            access_role: "OWNER",
            is_active: true
        }],
        foods: [{ id: 30, restaurant_id: 5 }]
    });
    const req = {
        user: { id: 8, role: "restaurant" },
        params: { id: "30" },
        body: { restaurant_id: 4 }
    };
    const res = createResponse();
    let nextCalls = 0;

    await middleware.requireFoodRestaurantAccess(req, res, () => {
        nextCalls += 1;
    });

    assert.equal(res.statusCode, 403);
    assert.equal(nextCalls, 0);
});

test("restaurant access middleware scopes authorization queries to one mapping", async () => {
    const { calls, middleware } = createAuthorizationHarness({
        mappings: [{
            user_id: 8,
            restaurant_id: 4,
            access_role: "MANAGER",
            is_active: true
        }]
    });
    const req = {
        user: { id: 8, role: "restaurant" },
        params: { restaurantId: "4" },
        body: {}
    };
    const res = createResponse();
    let nextCalls = 0;

    await middleware.requireRestaurantAccess(req, res, () => {
        nextCalls += 1;
    });

    assert.equal(res.statusCode, null);
    assert.equal(nextCalls, 1);
    assert.equal(req.authorizedRestaurantId, 4);
    assert.equal(req.restaurantAccess.role, "MANAGER");
    assert.deepEqual(calls[0].params, [8, 4]);
    assert.match(calls[0].sql, /is_active = TRUE/);
});

test("admins retain access without requiring a restaurant mapping", async () => {
    const { calls, middleware } = createAuthorizationHarness();
    const req = {
        user: { id: 1, role: "admin" },
        params: { restaurantId: "4" },
        body: {}
    };
    const res = createResponse();
    let nextCalls = 0;

    await middleware.requireRestaurantAccess(req, res, () => {
        nextCalls += 1;
    });

    assert.equal(res.statusCode, null);
    assert.equal(nextCalls, 1);
    assert.equal(req.authorizedRestaurantId, 4);
    assert.equal(req.restaurantAccess.isAdmin, true);
    assert.equal(calls.length, 0);
});

test("only admins pass the admin-only mapping permission check", () => {
    const deniedResponse = createResponse();
    let deniedNextCalls = 0;
    adminMiddleware(
        { user: { id: 8, role: "restaurant" } },
        deniedResponse,
        () => {
            deniedNextCalls += 1;
        }
    );

    const allowedResponse = createResponse();
    let allowedNextCalls = 0;
    adminMiddleware(
        { user: { id: 1, role: "admin" } },
        allowedResponse,
        () => {
            allowedNextCalls += 1;
        }
    );

    assert.equal(deniedResponse.statusCode, 403);
    assert.equal(deniedNextCalls, 0);
    assert.equal(allowedResponse.statusCode, null);
    assert.equal(allowedNextCalls, 1);
});
