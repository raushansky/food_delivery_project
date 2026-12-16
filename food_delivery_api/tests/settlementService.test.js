const test = require("node:test");
const assert = require("node:assert/strict");
const { createSettlementService } =
    require("../services/settlementService");

function makeFixture({
    paymentMethod = "Razorpay",
    paymentStatus = "Success",
    failOnEvent = false
} = {}) {
    const state = {
        payments: [{
            id: 501,
            payment_method: paymentMethod,
            status: paymentStatus
        }],
        splits: [
            {
                id: 601,
                payment_id: 501,
                restaurant_id: 4,
                restaurant_suborder_id: 701,
                net_amount_paise: 9000,
                refund_adjustment_paise: 1000,
                status: "AVAILABLE",
                transfer_status: "PENDING"
            },
            {
                id: 602,
                payment_id: 501,
                restaurant_id: 5,
                restaurant_suborder_id: 702,
                net_amount_paise: 18500,
                refund_adjustment_paise: 0,
                status: "AVAILABLE",
                transfer_status: "PENDING"
            }
        ],
        suborders: [
            { id: 701, status: "Delivered" },
            { id: 702, status: "Delivered" }
        ],
        settlements: [],
        events: [],
        nextSettlementId: 1,
        failOnEvent,
        rollbackCount: 0
    };

    const connection = {
        snapshot: null,
        async beginTransaction() {
            this.snapshot = JSON.parse(JSON.stringify(state));
        },
        async commit() {
            this.snapshot = null;
        },
        async rollback() {
            const snapshot = this.snapshot;
            Object.keys(state).forEach((key) => delete state[key]);
            Object.assign(state, snapshot);
            state.rollbackCount += 1;
            this.snapshot = null;
        },
        release() {},
        async query(sql, params = []) {
            if (sql.includes("FROM payment_splits AS splits") &&
                sql.includes("NOT EXISTS")) {
                const restaurantId = Number(params[0]);
                return [state.splits.filter((split) => {
                    const payment = state.payments.find(
                        (candidate) => candidate.id === split.payment_id
                    );
                    const suborder = state.suborders.find(
                        (candidate) =>
                            candidate.id === split.restaurant_suborder_id
                    );
                    const paymentConfirmed = payment &&
                        ((payment.payment_method === "Razorpay" &&
                          payment.status === "Success") ||
                         (payment.payment_method === "COD" &&
                          payment.status === "Paid"));
                    return split.restaurant_id === restaurantId &&
                        split.status === "AVAILABLE" &&
                        suborder.status === "Delivered" &&
                        split.net_amount_paise >
                            split.refund_adjustment_paise &&
                        paymentConfirmed &&
                        !state.settlements.some((settlement) =>
                            settlement.payment_split_id === split.id
                        );
                }).map((split) => ({
                    payment_split_id: split.id,
                    payment_id: split.payment_id,
                    restaurant_id: split.restaurant_id,
                    restaurant_suborder_id: split.restaurant_suborder_id,
                    net_amount_paise: split.net_amount_paise,
                    refund_adjustment_paise: split.refund_adjustment_paise
                })), []];
            }
            if (sql.includes("INSERT INTO settlements")) {
                const settlement = {
                    id: state.nextSettlementId++,
                    vendor_id: params[0],
                    payment_split_id: params[1],
                    amount: params[2],
                    settlement_status: "PENDING",
                    amount_paise: params[3],
                    idempotency_key: params[4],
                    provider: "mock",
                    mock_account_id: params[5],
                    failure_reason: null,
                    attempt_count: 1,
                    is_simulated: true
                };
                state.settlements.push(settlement);
                return [{ insertId: settlement.id }, []];
            }
            if (sql.includes("INSERT INTO settlement_events")) {
                if (state.failOnEvent) {
                    throw new Error("Injected settlement event failure");
                }
                state.events.push({
                    id: state.events.length + 1,
                    settlement_id: params[0],
                    event_type: params[1],
                    previous_status: params[2],
                    settlement_status: params[3],
                    amount_paise: params[4],
                    attempt_number: params[5],
                    transfer_id: params[6],
                    failure_reason: params[7],
                    idempotency_key: params[8]
                });
                return [{ insertId: state.events.length }, []];
            }
            if (sql.includes("FROM settlement_events") &&
                sql.includes("idempotency_key")) {
                return [state.events.filter((event) =>
                    event.idempotency_key === params[0]
                ).map((event) => ({ id: event.id })), []];
            }
            if (sql.includes("FROM settlements") &&
                sql.includes("suborders.status AS suborder_status")) {
                const settlement = state.settlements.find(
                    (candidate) => candidate.id === Number(params[0])
                );
                if (!settlement) {
                    return [[], []];
                }
                const split = state.splits.find(
                    (candidate) =>
                        candidate.id === settlement.payment_split_id
                );
                const suborder = state.suborders.find(
                    (candidate) =>
                        candidate.id === split.restaurant_suborder_id
                );
                return [[{
                    id: settlement.id,
                    payment_split_id: settlement.payment_split_id,
                    settlement_status: settlement.settlement_status,
                    amount_paise: settlement.amount_paise,
                    attempt_count: settlement.attempt_count,
                    is_simulated: settlement.is_simulated,
                    restaurant_id: split.restaurant_id,
                    split_status: split.status,
                    net_amount_paise: split.net_amount_paise,
                    refund_adjustment_paise: split.refund_adjustment_paise,
                    suborder_status: suborder.status
                }], []];
            }
            if (sql.includes("FROM settlements") &&
                sql.includes("FOR UPDATE")) {
                const settlement = state.settlements.find(
                    (candidate) => candidate.id === Number(params[0])
                );
                return [settlement ? [{
                    id: settlement.id,
                    payment_split_id: settlement.payment_split_id,
                    settlement_status: settlement.settlement_status,
                    amount_paise: settlement.amount_paise,
                    attempt_count: settlement.attempt_count,
                    is_simulated: settlement.is_simulated
                }] : [], []];
            }
            if (sql.includes("UPDATE settlements")) {
                const settlementId = Number(params[params.length - 1]);
                const settlement = state.settlements.find(
                    (candidate) => candidate.id === settlementId
                );
                if (sql.includes("settlement_status = 'REVERSED'")) {
                    settlement.settlement_status = "REVERSED";
                } else if (params.length === 5) {
                    settlement.gateway_transfer_id = params[0];
                    settlement.settlement_status = params[1];
                    settlement.failure_reason = params[3];
                } else {
                    settlement.amount = params[0];
                    settlement.amount_paise = params[1];
                    settlement.gateway_transfer_id = params[2];
                    settlement.settlement_status = params[3];
                    settlement.failure_reason = params[5];
                    settlement.attempt_count = params[6];
                }
                return [{ affectedRows: 1 }, []];
            }
            if (sql.includes("UPDATE payment_splits")) {
                const splitId = params.length === 1
                    ? Number(params[0])
                    : Number(params[2]);
                const split = state.splits.find(
                    (candidate) => candidate.id === splitId
                );
                split.transfer_status = params.length === 1
                    ? "REVERSED"
                    : params[0];
                if (params.length > 1) {
                    split.gateway_transfer_id = params[1];
                }
                return [{ affectedRows: 1 }, []];
            }
            throw new Error(`Unexpected SQL in settlement test: ${sql}`);
        }
    };

    const db = {
        async getConnection() {
            return connection;
        },
        async query(sql, params) {
            if (sql.includes("FROM restaurants")) {
                return [[], []];
            }
            if (sql.includes("FROM restaurant_suborders AS suborders")) {
                return [[], []];
            }
            throw new Error(`Unexpected pool SQL in settlement test: ${sql}`);
        }
    };

    return {
        state,
        service: createSettlementService({ db })
    };
}

test("settles multi-restaurant captured splits once using remaining paise", async () => {
    const { state, service } = makeFixture();

    const first = await service.createSettlements({
        restaurantId: 4,
        idempotencyKey: "settlement-order-1",
        simulateStatus: "SUCCESS"
    });
    const second = await service.createSettlements({
        restaurantId: 5,
        idempotencyKey: "settlement-order-1",
        simulateStatus: "SUCCESS"
    });
    const duplicate = await service.createSettlements({
        restaurantId: 4,
        idempotencyKey: "settlement-order-1",
        simulateStatus: "SUCCESS"
    });

    assert.deepEqual(first.settlements.map((row) => row.amount_paise), [8000]);
    assert.deepEqual(second.settlements.map((row) => row.amount_paise), [18500]);
    assert.equal(duplicate.created_count, 0);
    assert.equal(state.settlements.length, 2);
    assert.ok(state.settlements.every((row) => row.is_simulated));
    assert.match(state.settlements[0].mock_account_id, /^test_restaurant_4$/);
    assert.match(state.settlements[0].gateway_transfer_id || "", /^mock_/);
});

test("COD earnings are ineligible until collection is confirmed", async () => {
    const { state, service } = makeFixture({
        paymentMethod: "COD",
        paymentStatus: "Pending"
    });

    const pending = await service.createSettlements({
        restaurantId: 4,
        idempotencyKey: "cod-settlement-1",
        simulateStatus: "SUCCESS"
    });
    assert.equal(pending.created_count, 0);
    assert.equal(state.settlements.length, 0);

    state.payments[0].status = "Paid";
    const collected = await service.createSettlements({
        restaurantId: 4,
        idempotencyKey: "cod-settlement-1",
        simulateStatus: "SUCCESS"
    });
    assert.equal(collected.created_count, 1);
    assert.equal(collected.settlements[0].amount_paise, 8000);
});

test("failed simulated transfers can be idempotently reconciled and reversed", async () => {
    const { state, service } = makeFixture();
    const created = await service.createSettlements({
        restaurantId: 4,
        idempotencyKey: "failed-transfer-1",
        simulateStatus: "FAILED"
    });
    const settlementId = created.settlements[0].id;

    const retry = await service.reconcileSettlement({
        settlementId,
        idempotencyKey: "retry-transfer-1",
        simulateStatus: "SUCCESS"
    });
    const duplicateRetry = await service.reconcileSettlement({
        settlementId,
        idempotencyKey: "retry-transfer-1",
        simulateStatus: "FAILED"
    });
    const reversed = await service.reverseSettlement({
        settlementId,
        idempotencyKey: "reverse-transfer-1"
    });

    assert.equal(retry.status, "SUCCESS");
    assert.equal(duplicateRetry.already_processed, true);
    assert.equal(state.settlements[0].attempt_count, 2);
    assert.equal(reversed.status, "REVERSED");
    assert.deepEqual(
        state.events.map((event) => event.settlement_status),
        ["PENDING", "PROCESSING", "FAILED", "PROCESSING", "SUCCESS", "REVERSED"]
    );
});

test("settlement failures roll back ledger and history writes", async () => {
    const { state, service } = makeFixture({ failOnEvent: true });

    await assert.rejects(
        service.createSettlements({
            restaurantId: 4,
            idempotencyKey: "rollback-test-1",
            simulateStatus: "SUCCESS"
        }),
        /Injected settlement event failure/
    );

    assert.equal(state.settlements.length, 0);
    assert.equal(state.events.length, 0);
    assert.equal(state.rollbackCount, 1);
});

test("settlement simulation rejects invalid identifiers, status, and keys", async () => {
    const { service } = makeFixture();

    await assert.rejects(
        service.createSettlements({
            restaurantId: 4,
            idempotencyKey: "bad",
            simulateStatus: "SUCCESS"
        }),
        (error) => error.status === 400
    );
    await assert.rejects(
        service.createSettlements({
            restaurantId: 4,
            idempotencyKey: "settlement-invalid-1",
            simulateStatus: "REVERSED"
        }),
        (error) => error.status === 400
    );
});
