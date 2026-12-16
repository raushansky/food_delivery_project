const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const controllerPath = require.resolve("../controllers/paymentController");

function loadController({ connection, db, createPaymentSplits }) {
    delete require.cache[controllerPath];
    const originalLoad = Module._load;
    Module._load = function loadWithCodMocks(request, parent, isMain) {
        if (parent && parent.filename === controllerPath) {
            if (request === "../config/db") {
                return { promise: () => db };
            }
            if (request === "../config/razorpay") {
                return { razorpay: {}, keySecret: "test-secret" };
            }
            if (request === "../services/checkoutService") {
                return { createCheckoutService: () => ({}) };
            }
            if (request === "../services/razorpayWebhookService") {
                return {
                    createRazorpayWebhookService: () => ({ processEvent: async () => ({}) }),
                    createRazorpayWebhookHandler: () => async () => {}
                };
            }
            if (request === "../services/paymentVerificationService") {
                return {
                    createPaymentVerificationHandler: () => async () => {},
                    findOwnedRazorpayOrder: async () => null
                };
            }
            if (request === "../services/paymentSplitService") {
                return { createPaymentSplits };
            }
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

function makeDatabase({ deliveryStatus = "Delivered" } = {}) {
    const state = {
        paymentStatus: "Pending",
        orderPaymentStatus: "Pending",
        connectionCount: 0,
        commits: 0,
        rollbacks: 0
    };
    const connection = {
        async beginTransaction() {},
        async query(sql) {
            if (sql.includes("FROM payments")) {
                return [[{
                    payment_id: 91,
                    payment_status: state.paymentStatus,
                    payment_method: "COD",
                    order_payment_status: state.orderPaymentStatus,
                    order_status: "Delivered",
                    delivery_boy_id: 7,
                    delivery_status: deliveryStatus
                }]];
            }
            if (sql.startsWith("UPDATE payments")) {
                state.paymentStatus = "Paid";
                return [{ affectedRows: 1 }];
            }
            if (sql.startsWith("UPDATE orders")) {
                state.orderPaymentStatus = "Paid";
                return [{ affectedRows: 1 }];
            }
            throw new Error(`Unexpected query: ${sql}`);
        },
        async commit() {
            state.commits += 1;
        },
        async rollback() {
            state.rollbacks += 1;
        },
        release() {}
    };
    const db = {
        async query() {
            throw new Error("Unexpected pool query");
        },
        async getConnection() {
            state.connectionCount += 1;
            return connection;
        }
    };
    return { connection, db, state };
}

test("records COD splits only after authenticated collection is committed", async () => {
    const database = makeDatabase();
    const splitCalls = [];
    const controller = loadController({
        ...database,
        createPaymentSplits: async (connection, paymentId) => {
            assert.equal(connection, database.connection);
            assert.equal(database.state.paymentStatus, "Paid");
            assert.equal(database.state.orderPaymentStatus, "Paid");
            splitCalls.push(paymentId);
        }
    });
    const res = makeResponse();

    await controller.collectCodPayment({
        params: { orderId: "21" },
        user: { id: 7, role: "admin" }
    }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.payment_status, "Paid");
    assert.deepEqual(splitCalls, [91]);
    assert.equal(database.state.commits, 1);
    assert.equal(database.state.rollbacks, 0);
});

test("does not allow an unassigned delivery user to confirm COD collection", async () => {
    const database = makeDatabase();
    const controller = loadController({
        ...database,
        createPaymentSplits: async () => {
            throw new Error("Unassigned user must not create splits");
        }
    });
    const res = makeResponse();

    const originalConsoleError = console.error;
    console.error = () => {};
    try {
        await controller.collectCodPayment({
            params: { orderId: "21" },
            user: { id: 99, role: "delivery" }
        }, res);
    } finally {
        console.error = originalConsoleError;
    }

    assert.equal(res.statusCode, 403);
    assert.equal(database.state.connectionCount, 1);
    assert.equal(database.state.rollbacks, 1);
    assert.equal(database.state.paymentStatus, "Pending");
});
