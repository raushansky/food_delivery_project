const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const http = require("node:http");
const {
    createPaymentVerificationHandler
} = require("../services/paymentVerificationService");
const { createSignature } = require("../utils/paymentUtils");

const KEY_SECRET = "integration-test-only-secret";
const ORDER_ID = "order_test_123";
const PAYMENT_ID = "pay_test_456";
const USER_ID = 17;

function createFixture({ rows, payment, failOnSplitInsert = false } = {}) {
    const storedPayment = payment || {
        id: 8,
        user_id: USER_ID,
        order_id: 23,
        gateway_order_id: ORDER_ID,
        payment_method: "Razorpay",
        amount: "100.00",
        currency: "INR",
        status: "Pending",
        gateway_payment_id: null,
        transaction_id: null
    };
    const matches = rows || [storedPayment];
    const calls = {
        dbQueries: 0,
        gatewayFetches: 0,
        paymentUpdates: 0,
        orderUpdates: 0,
        commits: 0,
        rollbacks: 0,
        splitInserts: 0
    };
    const splitRows = [];
    let transactionSnapshot;
    const connection = {
        async beginTransaction() {
            transactionSnapshot = {
                payment: { ...storedPayment },
                splitRows: splitRows.map((row) => ({ ...row }))
            };
        },
        async query(sql, values) {
            if (sql.includes("FROM payments") &&
                sql.includes("payments.gateway_order_id")) {
                return [[{ ...storedPayment }]];
            }
            if (sql.includes("FROM payments") && sql.includes("payments.id = ?")) {
                return [[{
                    ...storedPayment,
                    payment_status: storedPayment.status,
                    payment_amount: storedPayment.amount,
                    total_amount: "100.00",
                    delivery_fee: "0.00",
                    tax_amount: "0.00",
                    discount_amount: "0.00"
                }]];
            }
            if (sql.includes("FROM restaurant_suborders")) {
                return [[
                    {
                        id: 33,
                        parent_order_id: storedPayment.order_id,
                        restaurant_id: 6,
                        food_subtotal: "60.00",
                        commission_percentage: "5.00",
                        fixed_fee: "5.00",
                        commission_amount: "8.00",
                        restaurant_amount: "52.00",
                        discount_amount_paise: 0,
                        delivery_fee_paise: 0,
                        tax_amount_paise: 0,
                        refundable_amount_paise: 6000
                    },
                    {
                        id: 34,
                        parent_order_id: storedPayment.order_id,
                        restaurant_id: 7,
                        food_subtotal: "40.00",
                        commission_percentage: "5.00",
                        fixed_fee: "5.00",
                        commission_amount: "7.00",
                        restaurant_amount: "33.00",
                        discount_amount_paise: 0,
                        delivery_fee_paise: 0,
                        tax_amount_paise: 0,
                        refundable_amount_paise: 4000
                    }
                ]];
            }
            if (sql.includes("FROM payment_splits")) {
                return [splitRows.map((row) => ({ ...row }))];
            }
            if (sql.includes("INSERT INTO payment_splits")) {
                if (failOnSplitInsert) {
                    throw new Error("Injected payment split insert failure");
                }
                calls.splitInserts += 1;
                splitRows.push(...values[0].map((row) => ({
                    payment_id: row[0],
                    order_id: row[1],
                    restaurant_id: row[2],
                    restaurant_suborder_id: row[3],
                    gross_amount_paise: row[4],
                    commission_amount_paise: row[5],
                    net_amount_paise: row[6],
                    refund_adjustment_paise: row[7],
                    discount_amount_paise: row[8],
                    delivery_fee_paise: row[9],
                    tax_amount_paise: row[10]
                })));
                return [{ affectedRows: values[0].length }];
            }
            if (sql.startsWith("UPDATE payments")) {
                calls.paymentUpdates += 1;
                storedPayment.status = "Success";
                storedPayment.gateway_payment_id = values[0];
                storedPayment.transaction_id = values[1];
                return [{ affectedRows: 1 }];
            }
            if (sql.startsWith("UPDATE orders")) {
                calls.orderUpdates += 1;
                return [{ affectedRows: 1 }];
            }
            throw new Error(`Unexpected mocked connection query: ${sql}`);
        },
        async commit() {
            calls.commits += 1;
        },
        async rollback() {
            calls.rollbacks += 1;
            Object.assign(storedPayment, transactionSnapshot.payment);
            splitRows.splice(0, splitRows.length, ...transactionSnapshot.splitRows);
        },
        release() {}
    };
    const db = {
        async query() {
            calls.dbQueries += 1;
            return [matches];
        },
        async getConnection() {
            return connection;
        }
    };
    const razorpay = {
        payments: {
            async fetch(paymentId) {
                calls.gatewayFetches += 1;
                assert.equal(paymentId, PAYMENT_ID);
                return {
                    id: PAYMENT_ID,
                    order_id: ORDER_ID,
                    amount: 10000,
                    currency: "INR",
                    status: "captured",
                    captured: true,
                    created_at: 1790000000
                };
            }
        }
    };
    const handler = createPaymentVerificationHandler({
        db,
        razorpay,
        keySecret: KEY_SECRET,
        logger: { error() {} }
    });

    return { calls, handler, storedPayment, splitRows };
}

async function postVerify(handler, body) {
    const app = express();
    app.use(express.json());
    app.post("/api/payments/verify", (req, res, next) => {
        req.user = { id: USER_ID };
        next();
    }, handler);

    const server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
        server.once("listening", resolve);
        server.once("error", reject);
    });

    try {
        const address = server.address();
        return await new Promise((resolve, reject) => {
            const request = http.request({
                hostname: "127.0.0.1",
                port: address.port,
                path: "/api/payments/verify",
                method: "POST",
                headers: { "content-type": "application/json" }
            }, (response) => {
                let responseBody = "";
                response.setEncoding("utf8");
                response.on("data", (chunk) => {
                    responseBody += chunk;
                });
                response.on("end", () => {
                    resolve({
                        status: response.statusCode,
                        body: JSON.parse(responseBody)
                    });
                });
            });
            request.once("error", reject);
            request.end(JSON.stringify(body));
        });
    } finally {
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
        });
    }
}

function verificationBody(signature) {
    return {
        razorpay_order_id: ORDER_ID,
        razorpay_payment_id: PAYMENT_ID,
        razorpay_signature: signature === undefined
            ? createSignature(`${ORDER_ID}|${PAYMENT_ID}`, KEY_SECRET)
            : signature
    };
}

test("payment verification endpoint records a valid captured payment and split", async () => {
    const fixture = createFixture();
    const response = await postVerify(fixture.handler, verificationBody());

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.order_id, 23);
    assert.equal(fixture.storedPayment.status, "Success");
    assert.equal(fixture.storedPayment.gateway_payment_id, PAYMENT_ID);
    assert.equal(fixture.calls.paymentUpdates, 1);
    assert.equal(fixture.calls.orderUpdates, 1);
    assert.equal(fixture.calls.splitInserts, 1);
    assert.deepEqual(fixture.splitRows.map((row) => [
        row.restaurant_id,
        row.gross_amount_paise,
        row.commission_amount_paise,
        row.net_amount_paise
    ]), [
        [6, 6000, 800, 5200],
        [7, 4000, 700, 3300]
    ]);
    assert.equal(fixture.calls.commits, 1);
    assert.equal(fixture.calls.rollbacks, 0);
});

test("payment split failure rolls the verified capture back atomically", async () => {
    const fixture = createFixture({ failOnSplitInsert: true });
    const response = await postVerify(fixture.handler, verificationBody());

    assert.equal(response.status, 500);
    assert.equal(fixture.storedPayment.status, "Pending");
    assert.equal(fixture.calls.rollbacks, 1);
    assert.equal(fixture.calls.commits, 0);
    assert.equal(fixture.calls.splitInserts, 0);
});

test("payment verification rejects an invalid signature before DB or provider access", async () => {
    const fixture = createFixture();
    const response = await postVerify(
        fixture.handler,
        verificationBody("invalid-test-signature")
    );

    assert.equal(response.status, 400);
    assert.match(response.body.message, /Invalid Razorpay payment signature/);
    assert.equal(fixture.calls.dbQueries, 0);
    assert.equal(fixture.calls.gatewayFetches, 0);
});

test("payment verification rejects duplicate Razorpay order ID matches", async () => {
    const first = createFixture().storedPayment;
    const second = { ...first, id: first.id + 1 };
    const fixture = createFixture({ rows: [first, second] });
    const response = await postVerify(fixture.handler, verificationBody());

    assert.equal(response.status, 409);
    assert.match(response.body.message, /matches multiple payments/);
    assert.equal(fixture.calls.gatewayFetches, 0);
    assert.equal(fixture.calls.paymentUpdates, 0);
});

test("payment verification returns not found without a local payment", async () => {
    const fixture = createFixture({ rows: [] });
    const response = await postVerify(fixture.handler, verificationBody());

    assert.equal(response.status, 404);
    assert.match(response.body.message, /not found for this user/);
    assert.equal(fixture.calls.gatewayFetches, 0);
});

test("payment verification is idempotent for an already-processed payment", async () => {
    const fixture = createFixture({
        payment: {
            id: 8,
            user_id: USER_ID,
            order_id: 23,
            gateway_order_id: ORDER_ID,
            payment_method: "Razorpay",
            amount: "100.00",
            currency: "INR",
            status: "Success",
            gateway_payment_id: PAYMENT_ID,
            transaction_id: PAYMENT_ID
        }
    });
    const response = await postVerify(fixture.handler, verificationBody());

    assert.equal(response.status, 200);
    assert.match(response.body.message, /already verified/);
    assert.equal(fixture.calls.paymentUpdates, 0);
    assert.equal(fixture.calls.orderUpdates, 0);
    assert.equal(fixture.calls.commits, 1);
});
