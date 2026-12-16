const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

function loadController() {
    const controllerPath = require.resolve(
        "../controllers/settlementController"
    );
    delete require.cache[controllerPath];
    const originalLoad = Module._load;
    const mockPool = {
        async query() {
            return [[], []];
        },
        async getConnection() {
            throw new Error("Settlement operations must remain disabled");
        }
    };
    Module._load = function loadWithPoolMock(request, parent, isMain) {
        if (parent && parent.filename === controllerPath &&
            request === "../config/db") {
            return { promise: () => mockPool };
        }
        return originalLoad.call(this, request, parent, isMain);
    };

    try {
        return require(controllerPath);
    } finally {
        Module._load = originalLoad;
    }
}

function makeResponse() {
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

test("mock settlement mutations remain disabled in production", async (t) => {
    const previousNodeEnv = process.env.NODE_ENV;
    const previousMockMode = process.env.SETTLEMENT_MOCK_MODE;
    t.after(() => {
        if (previousNodeEnv === undefined) {
            delete process.env.NODE_ENV;
        } else {
            process.env.NODE_ENV = previousNodeEnv;
        }
        if (previousMockMode === undefined) {
            delete process.env.SETTLEMENT_MOCK_MODE;
        } else {
            process.env.SETTLEMENT_MOCK_MODE = previousMockMode;
        }
    });

    process.env.NODE_ENV = "production";
    process.env.SETTLEMENT_MOCK_MODE = "true";
    const controller = loadController();
    const operations = [
        controller.createSettlements,
        controller.reconcileSettlement,
        controller.reverseSettlement
    ];

    for (const operation of operations) {
        const res = makeResponse();
        await operation({
            body: {},
            params: { settlementId: "1" },
            get() {
                return "production-test-key";
            }
        }, res);

        assert.equal(res.statusCode, 503);
        assert.equal(res.body.success, false);
        assert.match(res.body.message, /real transfers are not supported/);
    }
});

test("mock settlement mutations require an explicit non-production opt-in", async (t) => {
    const previousNodeEnv = process.env.NODE_ENV;
    const previousMockMode = process.env.SETTLEMENT_MOCK_MODE;
    t.after(() => {
        if (previousNodeEnv === undefined) {
            delete process.env.NODE_ENV;
        } else {
            process.env.NODE_ENV = previousNodeEnv;
        }
        if (previousMockMode === undefined) {
            delete process.env.SETTLEMENT_MOCK_MODE;
        } else {
            process.env.SETTLEMENT_MOCK_MODE = previousMockMode;
        }
    });

    process.env.NODE_ENV = "test";
    delete process.env.SETTLEMENT_MOCK_MODE;
    const controller = loadController();
    const res = makeResponse();

    await controller.createSettlements({
        body: { restaurant_id: 1 },
        get() {
            return "settlement-test-key";
        }
    }, res);

    assert.equal(res.statusCode, 503);
    assert.equal(res.body.success, false);
});
