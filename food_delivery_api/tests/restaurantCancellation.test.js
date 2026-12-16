const test = require("node:test");
const assert = require("node:assert/strict");
const {
    createRestaurantCancellationService,
    createRazorpayRefundGateway,
    isForwardOrderStatusTransition,
    updateRestaurantSubordersAndParentStatus
} = require("../services/restaurantCancellationService");
const {
    createRestaurantAuthorization
} = require("../middleware/restaurantAuthorization");

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

class FakeDatabase {
    constructor() {
        this.state = {
            order: {
                id: 21,
                total_amount: "33.01",
                delivery_fee: "3.00",
                tax_amount: "3.02",
                discount_amount: "3.01",
                payment_method: "Razorpay",
                payment_status: "Paid",
                status: "Confirmed"
            },
            suborders: [
                {
                    id: 31,
                    parent_order_id: 21,
                    restaurant_id: 4,
                    food_subtotal: "10.00",
                    discount_amount_paise: 100,
                    delivery_fee_paise: 100,
                    tax_amount_paise: 101,
                    refundable_amount_paise: 1101,
                    status: "Confirmed"
                },
                {
                    id: 32,
                    parent_order_id: 21,
                    restaurant_id: 5,
                    food_subtotal: "20.00",
                    discount_amount_paise: 201,
                    delivery_fee_paise: 200,
                    tax_amount_paise: 201,
                    refundable_amount_paise: 2200,
                    status: "Preparing"
                }
            ],
            payment: {
                id: 41,
                payment_method: "Razorpay",
                amount: "33.01",
                status: "Success",
                gateway_payment_id: "pay_test_1",
                currency: "INR"
            },
            refunds: [],
            splits: [
                {
                    restaurant_suborder_id: 31,
                    net_amount_paise: 500,
                    refund_adjustment_paise: 0,
                    status: "AVAILABLE"
                },
                {
                    restaurant_suborder_id: 32,
                    net_amount_paise: 1000,
                    refund_adjustment_paise: 0,
                    status: "AVAILABLE"
                }
            ],
            attempts: [],
            nextRefundId: 1
        };
        this.workingState = null;
    }

    get currentState() {
        return this.workingState || this.state;
    }

    async getConnection() {
        const database = this;
        return {
            async beginTransaction() {
                database.workingState = clone(database.state);
            },
            async commit() {
                database.state = database.workingState;
                database.workingState = null;
            },
            async rollback() {
                database.workingState = null;
            },
            release() {},
            async query(sql, params) {
                const state = database.currentState;
                if (sql.includes("FROM orders")) {
                    return [[state.order], []];
                }
                if (sql.includes("SELECT status") &&
                    sql.includes("FROM restaurant_suborders")) {
                    return [
                        state.suborders.map((suborder) => ({
                            status: suborder.status
                        })),
                        []
                    ];
                }
                if (sql.includes("FROM restaurant_suborders")) {
                    return [clone(state.suborders), []];
                }
                if (sql.includes("FROM refunds") &&
                    sql.includes("WHERE restaurant_suborder_id")) {
                    return [
                        state.refunds
                            .filter((refund) =>
                                refund.restaurant_suborder_id === params[0]
                            )
                            .map((refund) => ({
                                ...refund,
                                lease_active: refund.lease_active ? 1 : 0
                            })),
                        []
                    ];
                }
                if (sql.includes("FROM refund_attempts")) {
                    const attempts = sql.includes("attempt_number = ?")
                        ? state.attempts.filter((attempt) =>
                            attempt.refund_id === params[0] &&
                            attempt.attempt_number === Number(params[1])
                        )
                        : state.attempts.filter((attempt) =>
                            attempt.id === params[0]
                        );
                    return [attempts.map((attempt) => ({ ...attempt })), []];
                }
                if (sql.includes("FROM refunds") &&
                    sql.includes("SUM(amount_paise)")) {
                    const paymentId = params[0];
                    const excludedId = sql.includes("id <> ?") ? params[1] : null;
                    const statuses = params.slice(excludedId === null ? 1 : 2);
                    const reserved = state.refunds
                        .filter((refund) =>
                            refund.payment_id === paymentId &&
                            refund.id !== excludedId &&
                            statuses.includes(refund.status)
                        )
                        .reduce((sum, refund) => sum + refund.amount_paise, 0);
                    return [[{ reserved_paise: reserved }], []];
                }
                if (sql.includes("FROM payments")) {
                    if (sql.includes("SELECT amount FROM payments")) {
                        return [[{ amount: state.payment.amount }], []];
                    }
                    return [[state.payment], []];
                }
                if (sql.includes("INSERT INTO refunds")) {
                    const refund = {
                        id: state.nextRefundId++,
                        order_id: params[0],
                        restaurant_suborder_id: params[1],
                        restaurant_id: params[2],
                        payment_id: params[3],
                        gateway_payment_id: params[4],
                        amount_paise: params[5],
                        idempotency_key: params[6],
                        gateway_idempotency_key: params[7],
                        status: params[8],
                        gateway_refund_id: null,
                        attempt_count: 1,
                        processing_token: params[9],
                        lease_active: Boolean(params[9])
                    };
                    state.refunds.push(refund);
                    return [{ insertId: refund.id }, []];
                }
                if (sql.includes("INSERT INTO refund_attempts")) {
                    const attempt = {
                        id: params[0],
                        refund_id: Number(params[1]),
                        attempt_number: Number(sql.includes("VALUES (?, ?, 1") ? 1 : params[2]),
                        gateway_idempotency_key: sql.includes("VALUES (?, ?, 1")
                            ? params[2]
                            : params[3],
                        status: "PROCESSING",
                        processing_token: sql.includes("VALUES (?, ?, 1")
                            ? params[3]
                            : params[4],
                        gateway_refund_id: null,
                        lease_active: true
                    };
                    state.attempts.push(attempt);
                    return [{ insertId: 1, affectedRows: 1 }, []];
                }
                if (sql.includes("UPDATE restaurant_suborders")) {
                    const suborder = state.suborders.find((item) =>
                        item.id === params[0]
                    );
                    if (!suborder || !["Pending", "Confirmed", "Preparing"].includes(suborder.status)) {
                        return [{ affectedRows: 0 }, []];
                    }
                    suborder.status = "Cancelled";
                    return [{ affectedRows: 1 }, []];
                }
                if (sql.includes("UPDATE payment_splits")) {
                    const split = state.splits.find((item) =>
                        item.restaurant_suborder_id === params[0]
                    );
                    if (split && split.status === "AVAILABLE") {
                        split.refund_adjustment_paise = split.net_amount_paise;
                        split.status = "CANCELLED";
                    } else if (split && split.status === "CANCELLED" &&
                        sql.includes("status = 'REFUNDED'")) {
                        split.status = "REFUNDED";
                    }
                    return [{ affectedRows: split ? 1 : 0 }, []];
                }
                if (sql.includes("UPDATE orders")) {
                    state.order.status = params[0];
                    return [{ affectedRows: 1 }, []];
                }
                if (sql.includes("INSERT INTO order_status_events")) {
                    return [{ insertId: 1 }, []];
                }
                if (sql.includes("UPDATE refunds") &&
                    sql.includes("SET status = 'PROCESSING'")) {
                    const isRetryReservation = sql.includes("gateway_refund_id = NULL");
                    const refundId = isRetryReservation
                        ? params[3]
                        : params[1];
                    const refund = state.refunds.find((item) => item.id === refundId);
                    refund.status = "PROCESSING";
                    if (isRetryReservation) {
                        refund.gateway_idempotency_key = params[0];
                        refund.attempt_count = params[1];
                        refund.processing_token = params[2];
                        refund.lease_active = true;
                        refund.gateway_refund_id = null;
                    } else {
                        refund.processing_token = params[0];
                        refund.lease_active = true;
                    }
                    return [{ affectedRows: 1 }, []];
                }
                if (sql.includes("UPDATE refund_attempts")) {
                    const attempt = state.attempts.find((item) =>
                        item.id === params[1] || item.id === params[3]
                    );
                    if (sql.includes("SET status = 'PROCESSING'")) {
                        const attemptId = params[1];
                        const claimed = state.attempts.find((item) =>
                            item.id === attemptId
                        );
                        if (!claimed || ![
                            "PROCESSING",
                            "PENDING",
                            "RECONCILIATION_REQUIRED"
                        ].includes(claimed.status)) {
                            return [{ affectedRows: 0 }, []];
                        }
                        claimed.status = "PROCESSING";
                        claimed.processing_token = params[0];
                        claimed.lease_active = true;
                        return [{ affectedRows: 1 }, []];
                    } else {
                        const attemptId = params[3];
                        const processingToken = params[4];
                        const current = state.attempts.find((item) =>
                            item.id === attemptId
                        );
                        if (!current || current.processing_token !== processingToken ||
                            !["PROCESSING", "PENDING",
                                "RECONCILIATION_REQUIRED"].includes(current.status)) {
                            return [{ affectedRows: 0 }, []];
                        }
                        current.status = params[0];
                        current.gateway_refund_id =
                            params[1] || current.gateway_refund_id;
                        current.processing_token = null;
                        current.lease_active = false;
                    }
                    return [{ affectedRows: 1 }, []];
                }
                if (sql.includes("UPDATE refunds") &&
                    sql.includes("SET status = ?, gateway_refund_id")) {
                    const refund = state.refunds.find((item) => item.id === params[3]);
                    if (!refund || refund.processing_token !== params[6] ||
                        refund.attempt_count !== Number(params[4]) ||
                        refund.gateway_idempotency_key !== params[5] ||
                        !["PROCESSING", "PENDING",
                            "RECONCILIATION_REQUIRED"].includes(refund.status)) {
                        return [{ affectedRows: 0 }, []];
                    }
                    refund.status = params[0];
                    refund.gateway_refund_id = params[1] || refund.gateway_refund_id;
                    refund.failure_reason = params[2];
                    refund.processing_token = null;
                    refund.lease_active = false;
                    return [{ affectedRows: 1 }, []];
                }
                throw new Error(`Unexpected query: ${sql}`);
            }
        };
    }

    async query(sql, params) {
        if (sql.includes("SELECT id, amount_paise, status FROM refunds")) {
            const refund = this.state.refunds.find((item) => item.id === params[0]);
            return [[refund], []];
        }
        throw new Error(`Unexpected pool query: ${sql}`);
    }
}

function createHarness({ gatewayOverrides = {} } = {}) {
    const db = new FakeDatabase();
    const calls = [];
    const gateway = {
        assertTestMode() {},
        async createRefund(request) {
            calls.push(request);
            return {
                id: `rfnd_${calls.length}`,
                payment_id: request.paymentId,
                amount: request.amountPaise,
                status: "processed"
            };
        },
        async fetchRefund() {
            throw new Error("Unexpected refund reconciliation request");
        },
        ...gatewayOverrides
    };
    const service = createRestaurantCancellationService({ db, gateway });
    return { db, calls, service };
}

function cancellationRequest(restaurantId, idempotencyKey) {
    return {
        orderId: 21,
        restaurantId,
        idempotencyKey
    };
}

test("partial cancellation refunds the restaurant's integer-paise allocation", async () => {
    const { db, calls, service } = createHarness();

    const result = await service.cancelRestaurantSuborder(
        cancellationRequest(4, "cancel-partial-01")
    );

    assert.equal(result.refundAmountPaise, 1101);
    assert.equal(result.refundStatus, "PROCESSED");
    assert.equal(db.state.suborders[0].status, "Cancelled");
    assert.equal(db.state.splits[0].refund_adjustment_paise, 500);
    assert.equal(db.state.splits[0].status, "REFUNDED");
    assert.equal(db.state.splits[1].status, "AVAILABLE");
    assert.equal(db.state.order.status, "Preparing");
    assert.equal(calls.length, 1);
});

test("cancelling every restaurant sub-order refunds exactly the paid total", async () => {
    const { db, service } = createHarness();

    await service.cancelRestaurantSuborder(
        cancellationRequest(4, "cancel-full-001")
    );
    await service.cancelRestaurantSuborder(
        cancellationRequest(5, "cancel-full-002")
    );

    const totalRefunded = db.state.refunds.reduce(
        (sum, refund) => sum + refund.amount_paise,
        0
    );
    assert.equal(totalRefunded, 3301);
    assert.equal(db.state.order.status, "Cancelled");
});

test("a duplicate cancellation request returns the original refund without another gateway call", async () => {
    const { db, calls, service } = createHarness();
    const request = cancellationRequest(4, "cancel-duplicate-01");

    const first = await service.cancelRestaurantSuborder(request);
    const retry = await service.cancelRestaurantSuborder(request);

    assert.equal(retry.alreadyProcessed, true);
    assert.equal(retry.refundId, first.refundId);
    assert.equal(calls.length, 1);
    assert.equal(db.state.refunds.length, 1);
});

test("a refund is rejected when existing refunds consume the remaining refundable amount", async () => {
    const { db, calls, service } = createHarness();
    db.state.refunds.push({
        id: 88,
        payment_id: 41,
        restaurant_suborder_id: 32,
        amount_paise: 3000,
        status: "PROCESSED"
    });

    await assert.rejects(
        service.cancelRestaurantSuborder(
            cancellationRequest(4, "cancel-over-refund")
        ),
        (error) => error.status === 409
    );

    assert.equal(calls.length, 0);
    assert.equal(db.state.suborders[0].status, "Confirmed");
});

test("failed gateway refunds are durable and can be retried with a fresh gateway key", async () => {
    let attempts = 0;
    const { db, calls, service } = createHarness({
        gatewayOverrides: {
            async createRefund(request) {
                calls.push(request);
                attempts += 1;
                if (attempts === 1) {
                    const error = new Error("Gateway rejected refund");
                    error.statusCode = 400;
                    throw error;
                }
                return {
                    id: "rfnd_retry",
                    payment_id: request.paymentId,
                    amount: request.amountPaise,
                    status: "processed"
                };
            }
        }
    });
    const request = cancellationRequest(4, "cancel-retry-001");

    const failed = await service.cancelRestaurantSuborder(request);
    assert.equal(db.state.splits[0].refund_adjustment_paise, 500);
    assert.equal(db.state.splits[0].status, "CANCELLED");
    const retried = await service.cancelRestaurantSuborder(request);

    assert.equal(failed.refundStatus, "FAILED");
    assert.equal(retried.refundStatus, "PROCESSED");
    assert.notEqual(calls[0].idempotencyKey, calls[1].idempotencyKey);
    assert.equal(db.state.refunds[0].attempt_count, 2);
    assert.equal(db.state.splits[0].refund_adjustment_paise, 500);
    assert.equal(db.state.splits[0].status, "REFUNDED");
});

test("ambiguous gateway failures retry with the same gateway idempotency key", async () => {
    const keys = [];
    const { service } = createHarness({
        gatewayOverrides: {
            async createRefund(request) {
                keys.push(request.idempotencyKey);
                if (keys.length === 1) {
                    throw new Error("Connection timed out");
                }
                return {
                    id: "rfnd_reconciled",
                    payment_id: request.paymentId,
                    amount: request.amountPaise,
                    status: "processed"
                };
            }
        }
    });
    const request = cancellationRequest(4, "cancel-ambiguous-01");

    const first = await service.cancelRestaurantSuborder(request);
    const retry = await service.cancelRestaurantSuborder(request);

    assert.equal(first.refundStatus, "RECONCILIATION_REQUIRED");
    assert.equal(retry.refundStatus, "PROCESSED");
    assert.equal(keys[0], keys[1]);
});

test("pending gateway refunds are reconciled instead of resubmitted", async () => {
    let createCount = 0;
    let fetchCount = 0;
    const { service } = createHarness({
        gatewayOverrides: {
            async createRefund(request) {
                createCount += 1;
                return {
                    id: "rfnd_pending",
                    payment_id: request.paymentId,
                    amount: request.amountPaise,
                    status: "pending"
                };
            },
            async fetchRefund(request) {
                fetchCount += 1;
                assert.equal(request.gatewayRefundId, "rfnd_pending");
                return {
                    id: "rfnd_pending",
                    payment_id: request.paymentId,
                    amount: 1101,
                    status: "processed"
                };
            }
        }
    });
    const request = cancellationRequest(4, "cancel-pending-01");

    const first = await service.cancelRestaurantSuborder(request);
    const reconciled = await service.cancelRestaurantSuborder(request);

    assert.equal(first.refundStatus, "PENDING");
    assert.equal(first.retryWithSameIdempotencyKey, true);
    assert.equal(reconciled.refundStatus, "PROCESSED");
    assert.equal(createCount, 1);
    assert.equal(fetchCount, 1);
});

test("an active refund lease suppresses duplicate gateway calls", async () => {
    const { db, calls, service } = createHarness();
    db.state.refunds.push({
        id: 8,
        payment_id: 41,
        restaurant_suborder_id: 31,
        gateway_payment_id: "pay_test_1",
        amount_paise: 1101,
        idempotency_key: "cancel-inflight-01",
        gateway_idempotency_key: "gateway-key-1",
        status: "PROCESSING",
        attempt_count: 1,
        processing_token: "token-1",
        lease_active: true
    });
    db.state.attempts.push({
        id: "attempt-1",
        refund_id: 8,
        attempt_number: 1,
        gateway_idempotency_key: "gateway-key-1",
        status: "PROCESSING",
        processing_token: "token-1",
        lease_active: true,
        gateway_refund_id: null
    });

    const result = await service.cancelRestaurantSuborder(
        cancellationRequest(4, "cancel-inflight-01")
    );

    assert.equal(result.refundStatus, "PROCESSING");
    assert.equal(result.retryWithSameIdempotencyKey, true);
    assert.equal(calls.length, 0);
});

test("a stale gateway response cannot overwrite a refund completed by another worker", async () => {
    let resolveGateway;
    const { db, service } = createHarness({
        gatewayOverrides: {
            createRefund() {
                return new Promise((resolve) => {
                    resolveGateway = resolve;
                });
            }
        }
    });
    const cancellation = service.cancelRestaurantSuborder(
        cancellationRequest(4, "cancel-stale-response-1")
    );
    await new Promise((resolve) => setImmediate(resolve));

    const refund = db.state.refunds[0];
    const attempt = db.state.attempts[0];
    refund.status = "PROCESSED";
    refund.gateway_refund_id = "rfnd_webhook";
    refund.processing_token = null;
    attempt.status = "PROCESSED";
    attempt.gateway_refund_id = "rfnd_webhook";
    attempt.processing_token = null;
    resolveGateway({
        id: "rfnd_stale",
        payment_id: refund.gateway_payment_id,
        amount: refund.amount_paise,
        status: "failed"
    });

    const result = await cancellation;

    assert.equal(result.refundStatus, "PROCESSED");
    assert.equal(db.state.refunds[0].gateway_refund_id, "rfnd_webhook");
    assert.equal(db.state.attempts[0].gateway_refund_id, "rfnd_webhook");
});

test("COD cancellation records no refund and never invokes the Razorpay gateway", async () => {
    const { db, calls, service } = createHarness();
    db.state.order.payment_method = "COD";
    db.state.payment.payment_method = "COD";
    db.state.payment.status = "Pending";
    db.state.payment.gateway_payment_id = null;

    const result = await service.cancelRestaurantSuborder(
        cancellationRequest(4, "cancel-cod-0001")
    );

    assert.equal(result.refundAmountPaise, 0);
    assert.equal(result.refundStatus, "NOT_REQUIRED");
    assert.equal(calls.length, 0);
});

test("partial refund fails closed when any restaurant financial snapshot is missing", async () => {
    const { db, calls, service } = createHarness();
    db.state.suborders[1].delivery_fee_paise = null;

    await assert.rejects(
        service.cancelRestaurantSuborder(
            cancellationRequest(4, "cancel-no-snapshot")
        ),
        (error) => error.status === 409
    );

    assert.equal(calls.length, 0);
    assert.equal(db.state.suborders[0].status, "Confirmed");
});

test("restaurant cannot cancel a sub-order after it reaches a prohibited stage", async () => {
    const { db, calls, service } = createHarness();
    db.state.suborders[0].status = "Out for Delivery";

    await assert.rejects(
        service.cancelRestaurantSuborder(
            cancellationRequest(4, "cancel-after-dispatch")
        ),
        (error) => error.status === 409
    );

    assert.equal(calls.length, 0);
    assert.equal(db.state.suborders[0].status, "Out for Delivery");
});

test("restaurant order status transitions cannot go backwards or reopen cancelled orders", async () => {
    assert.equal(isForwardOrderStatusTransition("Preparing", "Confirmed"), false);
    assert.equal(isForwardOrderStatusTransition("Out for Delivery", "Delivered"), true);
    assert.equal(isForwardOrderStatusTransition("Cancelled", "Confirmed"), false);

    const updates = [];
    const connection = {
        async query(sql) {
            if (sql.includes("FROM restaurant_suborders")) {
                return [[
                    { id: 31, status: "Out for Delivery" },
                    { id: 32, status: "Preparing" }
                ], []];
            }
            updates.push(sql);
            return [{ affectedRows: 1 }, []];
        }
    };

    await assert.rejects(
        updateRestaurantSubordersAndParentStatus(connection, 21, "Preparing"),
        (error) => error.status === 409
    );
    await assert.rejects(
        updateRestaurantSubordersAndParentStatus(connection, 21, "Cancelled"),
        (error) => error.status === 409
    );
    assert.equal(updates.length, 0);
});

test("the refund adapter refuses live Razorpay keys before making a request", () => {
    const gateway = createRazorpayRefundGateway({
        keyId: "rzp_live_never_call",
        keySecret: "unused"
    });

    assert.throws(
        () => gateway.assertTestMode(),
        (error) => error.status === 503
    );
});

test("restaurant users without active ownership cannot reach sub-order cancellation", async () => {
    const middleware = createRestaurantAuthorization({
        getDb: () => ({
            async query() {
                return [[], []];
            }
        }),
        logger: { error() {} }
    });
    const req = {
        user: { id: 12, role: "restaurant" },
        params: { restaurantId: "4", id: "21" },
        body: {}
    };
    const res = {
        statusCode: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
    let cancellationReached = false;

    await middleware.requireRestaurantAccess(req, res, () => {
        cancellationReached = true;
    });

    assert.equal(res.statusCode, 403);
    assert.equal(cancellationReached, false);
});
