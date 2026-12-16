const test = require("node:test");
const assert = require("node:assert/strict");
const {
    createRazorpayWebhookService,
    createRazorpayWebhookHandler
} = require("../services/razorpayWebhookService");
const { createSignature } = require("../utils/paymentUtils");

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

class FakeWebhookDatabase {
    constructor() {
        this.failOn = null;
        this.duplicatePaymentRows = false;
        this.state = {
            events: [],
            payment: {
                id: 21,
                order_id: 43,
                gateway_order_id: "order_gateway_43",
                gateway_payment_id: null,
                transaction_id: null,
                amount: "100.00",
                currency: "INR",
                payment_method: "Razorpay",
                status: "Pending"
            },
            orderPaymentStatus: "Pending",
            paymentUpdateCount: 0,
            orderUpdateCount: 0,
            nextEventId: 1,
            refund: {
                id: 51,
                gateway_payment_id: "pay_refund_43",
                amount_paise: 2500,
                gateway_idempotency_key: "gateway-key-51",
                attempt_count: 1,
                status: "RECONCILIATION_REQUIRED",
                gateway_refund_id: null,
                processing_token: "refund-token"
            },
            refundAttempt: {
                id: "attempt-refund-51",
                refund_id: 51,
                attempt_number: 1,
                status: "RECONCILIATION_REQUIRED",
                gateway_refund_id: null,
                processing_token: "refund-token"
            },
            splits: [],
            refundSplits: [{
                restaurant_suborder_id: 33,
                net_amount_paise: 9000,
                refund_adjustment_paise: 0,
                status: "CANCELLED"
            }],
            suborders: [{
                id: 33,
                parent_order_id: 43,
                restaurant_id: 6,
                food_subtotal: "100.00",
                commission_percentage: "5.00",
                fixed_fee: "5.00",
                commission_amount: "10.00",
                restaurant_amount: "90.00",
                discount_amount_paise: 0,
                delivery_fee_paise: 0,
                tax_amount_paise: 0,
                refundable_amount_paise: 10000
            }]
        };
        this.transactionState = null;
    }

    get currentState() {
        return this.transactionState || this.state;
    }

    async getConnection() {
        const database = this;
        return {
            async beginTransaction() {
                database.transactionState = clone(database.state);
            },
            async commit() {
                database.state = database.transactionState;
                database.transactionState = null;
            },
            async rollback() {
                database.transactionState = null;
            },
            release() {},
            async query(sql, params) {
                if (database.failOn && sql.includes(database.failOn)) {
                    throw new Error(`Injected failure at ${database.failOn}`);
                }

                const state = database.currentState;
                if (sql.includes("INSERT INTO webhook_events")) {
                    const eventId = params[0];
                    if (state.events.some((event) =>
                        event.gateway === "razorpay" &&
                        event.gateway_event_id === eventId
                    )) {
                        const error = new Error("Duplicate webhook event");
                        error.code = "ER_DUP_ENTRY";
                        throw error;
                    }
                    const id = state.nextEventId++;
                    state.events.push({
                        id,
                        gateway: "razorpay",
                        gateway_event_id: eventId,
                        event_type: params[1],
                        processing_status: "PROCESSING"
                    });
                    return [{ insertId: id }, []];
                }
                if (sql.includes("SELECT processing_status")) {
                    const event = state.events.find((row) =>
                        row.gateway_event_id === params[0]
                    );
                    return [event ? [{ processing_status: event.processing_status }] : [], []];
                }
                if (sql.includes("UPDATE webhook_events")) {
                    const hasStatusParameter = sql.includes("SET processing_status = ?");
                    const event = state.events.find((row) =>
                        row.id === (hasStatusParameter ? params[1] : params[0])
                    );
                    event.processing_status = hasStatusParameter
                        ? params[0]
                        : sql.includes("'IGNORED'") ? "IGNORED" : "PROCESSED";
                    return [{ affectedRows: event ? 1 : 0 }, []];
                }
                if (sql.includes("FROM refund_attempts")) {
                    if (state.refundAttempt.id !== params[0] ||
                        String(state.refund.id) !== params[1]) {
                        return [[], []];
                    }
                    return [[{
                        attempt_id: state.refundAttempt.id,
                        restaurant_suborder_id: 33,
                        attempt_number: state.refundAttempt.attempt_number,
                        attempt_gateway_refund_id:
                            state.refundAttempt.gateway_refund_id,
                        attempt_status: state.refundAttempt.status,
                        refund_id: state.refund.id,
                        attempt_count: state.refund.attempt_count,
                        gateway_idempotency_key:
                            state.refund.gateway_idempotency_key,
                        gateway_payment_id: state.refund.gateway_payment_id,
                        amount_paise: state.refund.amount_paise,
                        refund_status: state.refund.status
                    }], []];
                }
                if (sql.includes("UPDATE refund_attempts")) {
                    if (!["PROCESSING", "PENDING",
                        "RECONCILIATION_REQUIRED"].includes(
                        state.refundAttempt.status
                    )) {
                        return [{ affectedRows: split ? 1 : 0 }, []];
                    }
                    state.refundAttempt.status = params[0];
                    state.refundAttempt.gateway_refund_id = params[1];
                    state.refundAttempt.processing_token = null;
                    return [{ affectedRows: 1 }, []];
                }
                if (sql.includes("UPDATE refunds") &&
                    sql.includes("gateway_idempotency_key = ?")) {
                    if (!["PROCESSING", "PENDING",
                        "RECONCILIATION_REQUIRED"].includes(state.refund.status)) {
                        return [{ affectedRows: 0 }, []];
                    }
                    state.refund.status = params[0];
                    state.refund.gateway_refund_id = params[1];
                    state.refund.processing_token = null;
                    return [{ affectedRows: 1 }, []];
                }
                if (sql.includes("FROM payments") &&
                    sql.includes("payments.id = ?")) {
                    return [[{
                        ...state.payment,
                        payment_status: state.payment.status,
                        payment_amount: state.payment.amount,
                        total_amount: "100.00",
                        delivery_fee: "0.00",
                        tax_amount: "0.00",
                        discount_amount: "0.00"
                    }], []];
                }
                if (sql.includes("FROM restaurant_suborders")) {
                    return [clone(state.suborders), []];
                }
                if (sql.includes("FROM payment_splits")) {
                    return [clone(state.splits), []];
                }
                if (sql.includes("INSERT INTO payment_splits")) {
                    state.splits.push(...params[0].map((row) => ({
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
                        tax_amount_paise: row[10],
                        status: row[11]
                    })));
                    return [{ affectedRows: params[0].length }, []];
                }
                if (sql.includes("FROM payments")) {
                    const payment = state.payment.gateway_order_id === params[0]
                        ? { ...state.payment }
                        : null;
                    if (payment && database.duplicatePaymentRows) {
                        return [[payment, { ...payment, id: payment.id + 1 }], []];
                    }
                    return [payment ? [payment] : [], []];
                }
                if (sql.includes("UPDATE payments")) {
                    if (sql.includes("status = 'Success'")) {
                        state.payment.status = "Success";
                        state.payment.gateway_payment_id = params[0];
                        state.payment.transaction_id = params[1];
                    } else {
                        state.payment.status = "Failed";
                        state.payment.gateway_payment_id = null;
                        state.payment.transaction_id = params[0];
                    }
                    state.paymentUpdateCount += 1;
                    return [{ affectedRows: 1 }, []];
                }
                if (sql.includes("UPDATE orders")) {
                    state.orderPaymentStatus = sql.includes("payment_status = 'Paid'")
                        ? "Paid"
                        : "Failed";
                    state.orderUpdateCount += 1;
                    return [{ affectedRows: 1 }, []];
                }
                if (sql.includes("UPDATE payment_splits")) {
                    const split = state.refundSplits.find((item) =>
                        item.restaurant_suborder_id === params[0]
                    );
                    if (split && split.status === "CANCELLED") {
                        split.refund_adjustment_paise = split.net_amount_paise;
                        split.status = "REFUNDED";
                    }
                    return [{ affectedRows: 0 }, []];
                }
                throw new Error(`Unexpected query: ${sql}`);
            }
        };
    }

    async query() {
        throw new Error("Unexpected pool query");
    }
}

function capturedEvent(eventId) {
    return {
        eventId,
        eventType: "payment.captured",
        paymentEntity: {
            id: "pay_gateway_43",
            order_id: "order_gateway_43",
            amount: 10000,
            currency: "INR",
            status: "captured",
            created_at: 1700000000
        }
    };
}

function failedPaymentEvent(eventId) {
    return {
        eventId,
        eventType: "payment.failed",
        paymentEntity: {
            id: "pay_failed_43",
            order_id: "order_gateway_43",
            amount: 10000,
            currency: "INR",
            status: "failed",
            created_at: 1700000000,
            error_description: "Payment failed"
        }
    };
}

function processedRefundEvent(eventId) {
    return {
        eventId,
        eventType: "refund.processed",
        refundEntity: {
            id: "rfnd_51",
            payment_id: "pay_refund_43",
            amount: 2500,
            currency: "INR",
            status: "processed",
            notes: {
                local_refund_id: "51",
                local_refund_attempt_id: "attempt-refund-51"
            }
        }
    };
}

test("duplicate Razorpay event ID cannot apply payment updates twice", async () => {
    const db = new FakeWebhookDatabase();
    const service = createRazorpayWebhookService({ db });
    const event = capturedEvent("evt_capture_43");

    const first = await service.processEvent(event);
    const duplicate = await service.processEvent(event);

    assert.deepEqual(first, { processed: true });
    assert.equal(duplicate.duplicate, true);
    assert.equal(duplicate.processingStatus, "PROCESSED");
    assert.equal(db.state.events.length, 1);
    assert.equal(db.state.payment.status, "Success");
    assert.equal(db.state.paymentUpdateCount, 1);
    assert.equal(db.state.orderUpdateCount, 1);
    assert.equal(db.state.splits.length, 1);
});

test("failed webhook transaction rolls back its event so a gateway retry can process it", async () => {
    const db = new FakeWebhookDatabase();
    const service = createRazorpayWebhookService({ db });
    const event = capturedEvent("evt_retry_43");

    db.failOn = "UPDATE orders";
    await assert.rejects(service.processEvent(event), /Injected failure/);
    assert.equal(db.state.events.length, 0);
    assert.equal(db.state.payment.status, "Pending");
    assert.equal(db.state.paymentUpdateCount, 0);
    assert.equal(db.state.splits.length, 0);

    db.failOn = null;
    const retried = await service.processEvent(event);
    assert.deepEqual(retried, { processed: true });
    assert.equal(db.state.events.length, 1);
    assert.equal(db.state.events[0].processing_status, "PROCESSED");
    assert.equal(db.state.paymentUpdateCount, 1);
    assert.equal(db.state.splits.length, 1);
});

test("payment webhook rejects duplicate gateway-order matches without updating either", async () => {
    const db = new FakeWebhookDatabase();
    db.duplicatePaymentRows = true;
    const service = createRazorpayWebhookService({ db });

    await assert.rejects(
        service.processEvent(capturedEvent("evt_ambiguous_order_43")),
        (error) => error.status === 409 &&
            /matches multiple payments/.test(error.message)
    );

    assert.equal(db.state.events.length, 0);
    assert.equal(db.state.payment.status, "Pending");
    assert.equal(db.state.paymentUpdateCount, 0);
});

test("failed payment webhook keeps failed transaction ID out of gateway_payment_id", async () => {
    const db = new FakeWebhookDatabase();
    const service = createRazorpayWebhookService({ db });

    await service.processEvent(failedPaymentEvent("evt_failed_43"));

    assert.equal(db.state.payment.status, "Failed");
    assert.equal(db.state.payment.transaction_id, "pay_failed_43");
    assert.equal(db.state.payment.gateway_payment_id, null);
});

test("refund webhook reconciles the matching current attempt idempotently", async () => {
    const db = new FakeWebhookDatabase();
    const service = createRazorpayWebhookService({ db });
    const event = processedRefundEvent("evt_refund_processed_51");

    const first = await service.processEvent(event);
    const duplicate = await service.processEvent(event);

    assert.deepEqual(first, { processed: true });
    assert.equal(duplicate.duplicate, true);
    assert.equal(db.state.refund.status, "PROCESSED");
    assert.equal(db.state.refund.gateway_refund_id, "rfnd_51");
    assert.equal(db.state.refundAttempt.status, "PROCESSED");
    assert.equal(db.state.events[0].processing_status, "PROCESSED");
    assert.equal(db.state.refundSplits[0].refund_adjustment_paise, 9000);
    assert.equal(db.state.refundSplits[0].status, "REFUNDED");
});

test("refund webhook ignores a stale attempt after a newer retry has started", async () => {
    const db = new FakeWebhookDatabase();
    db.state.refund.attempt_count = 2;
    db.state.refund.status = "PROCESSING";
    const service = createRazorpayWebhookService({ db });

    const result = await service.processEvent(
        processedRefundEvent("evt_refund_stale_51")
    );

    assert.deepEqual(result, {
        ignored: true,
        reason: "stale_refund_attempt"
    });
    assert.equal(db.state.refund.status, "PROCESSING");
    assert.equal(db.state.refundAttempt.status, "RECONCILIATION_REQUIRED");
    assert.equal(db.state.events[0].processing_status, "IGNORED");
});

test("refund webhook rejects mismatched amount and rolls back its event", async () => {
    const db = new FakeWebhookDatabase();
    const service = createRazorpayWebhookService({ db });
    const event = processedRefundEvent("evt_refund_mismatch_51");
    event.refundEntity.amount += 1;

    await assert.rejects(
        service.processEvent(event),
        (error) => error.status === 400
    );

    assert.equal(db.state.events.length, 0);
    assert.equal(db.state.refund.status, "RECONCILIATION_REQUIRED");
});

test("rejects an invalid webhook signature before invoking event processing", async () => {
    let processCalls = 0;
    const secret = "test_webhook_secret";
    const handler = createRazorpayWebhookHandler({
        processEvent: async () => {
            processCalls += 1;
            return { processed: true };
        },
        getWebhookSecret: () => secret,
        logger: { error() {} }
    });
    const rawBody = Buffer.from('{"event":"payment.captured"}');
    const req = {
        rawBody,
        body: { event: "payment.captured" },
        get(name) {
            if (name === "x-razorpay-signature") {
                return createSignature(rawBody, "wrong_secret");
            }
            if (name === "x-razorpay-event-id") {
                return "evt_invalid_signature";
            }
            return undefined;
        }
    };
    const res = {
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

    await handler(req, res);

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.message, "Invalid Razorpay webhook signature");
    assert.equal(processCalls, 0);
});
