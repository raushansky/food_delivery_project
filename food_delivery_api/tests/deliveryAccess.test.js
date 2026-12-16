const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

function loadDeliveryController(db) {
    const dbPath = require.resolve("../config/db");
    const controllerPath = require.resolve("../controllers/deliveryController");
    const previousDbModule = require.cache[dbPath];
    const previousControllerModule = require.cache[controllerPath];
    const mockDbModule = new Module(dbPath);
    mockDbModule.filename = dbPath;
    mockDbModule.loaded = true;
    mockDbModule.exports = db;
    require.cache[dbPath] = mockDbModule;
    delete require.cache[controllerPath];

    try {
        return require(controllerPath);
    } finally {
        if (previousDbModule) {
            require.cache[dbPath] = previousDbModule;
        } else {
            delete require.cache[dbPath];
        }
        if (previousControllerModule) {
            require.cache[controllerPath] = previousControllerModule;
        } else {
            delete require.cache[controllerPath];
        }
    }
}

function createResponse() {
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

test("delivery detail is scoped to the assigned delivery user", async () => {
    const queries = [];
    const db = {
        promise() {
            return {
                async query(sql, values) {
                    queries.push({ sql, values });
                    return [[{
                        id: 8,
                        order_id: 21,
                        delivery_boy_id: 14
                    }]];
                }
            };
        }
    };
    const { getDeliveryById } = loadDeliveryController(db);
    const req = {
        params: { id: "8" },
        user: { id: 14, role: "delivery" }
    };
    const res = createResponse();

    await getDeliveryById(req, res);

    assert.equal(res.statusCode, 200);
    assert.match(queries[0].sql, /deliveries\.delivery_boy_id = \?/);
    assert.deepEqual(queries[0].values, ["8", 14]);
});

test("non-delivery users cannot read deliveries", async () => {
    let queries = 0;
    const db = {
        promise() {
            return {
                async query() {
                    queries += 1;
                    return [[], []];
                }
            };
        }
    };
    const { getDeliveryById } = loadDeliveryController(db);
    const res = createResponse();

    await getDeliveryById(
        { params: { id: "8" }, user: { id: 14, role: "user" } },
        res
    );

    assert.equal(res.statusCode, 403);
    assert.equal(queries, 0);
});
