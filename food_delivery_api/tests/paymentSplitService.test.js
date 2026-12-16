const test = require("node:test");
const assert = require("node:assert/strict");
const {
    createPaymentSplits,
    markSuborderCancelled
} = require("../services/paymentSplitService");

function makeFixture({ paymentMethod = "Razorpay", paymentStatus } = {}) {
    const state = {
        payment: {
            payment_id: 41,
            order_id: 21,
            payment_method: paymentMethod,
            payment_amount: "303.01",
            payment_status: paymentStatus ||
                (paymentMethod === "COD" ? "Pending" : "Success"),
            gateway_payment_id:
                paymentMethod === "Razorpay" ? "pay_test_1" : null,
            currency: "INR",
            total_amount: "303.01",
            delivery_fee: "3.00",
            tax_amount: "3.02",
            discount_amount: "3.01"
        },
        suborders: [
            {
                id: 31,
                parent_order_id: 21,
                restaurant_id: 4,
                food_subtotal: "100.00",
                commission_percentage: "5.00",
                fixed_fee: "5.00",
                commission_amount: "10.00",
                restaurant_amount: "90.00",
                discount_amount_paise: 100,
                delivery_fee_paise: 100,
                tax_amount_paise: 101,
                refundable_amount_paise: 10101
            },
            {
                id: 32,
                parent_order_id: 21,
                restaurant_id: 5,
                food_subtotal: "200.00",
                commission_percentage: "5.00",
                fixed_fee: "5.00",
                commission_amount: "15.00",
                restaurant_amount: "185.00",
                discount_amount_paise: 201,
                delivery_fee_paise: 200,
                tax_amount_paise: 201,
                refundable_amount_paise: 20200
            }
        ],
        splits: [],
        insertCount: 0,
        failOnInsert: false
    };

    const connection = {
        async query(sql, params) {
            if (sql.includes("FROM payments") && sql.includes("payments.id = ?")) {
                return [[{ ...state.payment }], []];
            }
            if (sql.includes("FROM restaurant_suborders")) {
                return [state.suborders.map((row) => ({ ...row })), []];
            }
            if (sql.includes("FROM payment_splits")) {
                return [state.splits.map((row) => ({ ...row })), []];
            }
            if (sql.includes("INSERT INTO payment_splits")) {
                if (state.failOnInsert) {
                    throw new Error("Injected split insert failure");
                }
                state.insertCount += 1;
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
                    status: row[11],
                    recipient_type: row[12],
                    gross_amount: row[13],
                    commission_percentage: row[14],
                    fixed_fee: row[15],
                    commission_amount: row[16],
                    net_amount: row[17],
                    transfer_status: row[18]
                })));
                return [{ affectedRows: params[0].length }, []];
            }
            if (sql.includes("UPDATE payment_splits")) {
                const row = state.splits.find((split) =>
                    split.restaurant_suborder_id === params[0]
                );
                if (row && row.status === "AVAILABLE") {
                    row.refund_adjustment_paise = row.net_amount_paise;
                    row.status = "CANCELLED";
                }
                return [{ affectedRows: row ? 1 : 0 }, []];
            }
            throw new Error(`Unexpected query: ${sql}`);
        }
    };

    return { connection, state };
}

test("records paise split rows for every restaurant from commission snapshots", async () => {
    const { connection, state } = makeFixture();

    const result = await createPaymentSplits(connection, 41);

    assert.deepEqual(result, { alreadyProcessed: false, splitCount: 2 });
    assert.deepEqual(state.splits.map((split) => [
        split.restaurant_id,
        split.gross_amount_paise,
        split.commission_amount_paise,
        split.net_amount_paise,
        split.discount_amount_paise,
        split.delivery_fee_paise,
        split.tax_amount_paise
    ]), [
        [4, 10000, 1000, 9000, 100, 100, 101],
        [5, 20000, 1500, 18500, 201, 200, 201]
    ]);
    assert.equal(
        state.splits.reduce((sum, split) => sum + split.net_amount_paise, 0),
        27500
    );
    assert.deepEqual(state.splits.map((split) => [
        split.commission_percentage,
        split.fixed_fee,
        split.commission_amount,
        split.net_amount
    ]), [
        [5, "5.00", "10.00", "90.00"],
        [5, "5.00", "15.00", "185.00"]
    ]);
    assert.equal(state.splits.every((split) => split.status === "AVAILABLE"), true);
});

test("repeat split creation is idempotent and leaves cancellation adjustments intact", async () => {
    const { connection, state } = makeFixture();
    await createPaymentSplits(connection, 41);
    await markSuborderCancelled(connection, 31);

    const result = await createPaymentSplits(connection, 41);

    assert.deepEqual(result, { alreadyProcessed: true, splitCount: 2 });
    assert.equal(state.insertCount, 1);
    assert.equal(state.splits[0].refund_adjustment_paise, 9000);
    assert.equal(state.splits[0].status, "CANCELLED");
    assert.equal(state.splits[1].refund_adjustment_paise, 0);
});

test("does not create COD splits before cash collection is recorded", async () => {
    const { connection, state } = makeFixture({ paymentMethod: "COD" });

    await assert.rejects(
        createPaymentSplits(connection, 41),
        (error) => error.status === 409 &&
            /confirmed cash collection/.test(error.message)
    );
    assert.equal(state.splits.length, 0);
});

test("creates COD splits after confirmed collection", async () => {
    const { connection, state } = makeFixture({
        paymentMethod: "COD",
        paymentStatus: "Paid"
    });

    const result = await createPaymentSplits(connection, 41);

    assert.equal(result.splitCount, 2);
    assert.equal(state.splits.every((split) => split.status === "AVAILABLE"), true);
});

test("rejects a ledger whose paise allocations do not reconcile", async () => {
    const { connection, state } = makeFixture();
    state.suborders[1].tax_amount_paise += 1;

    await assert.rejects(
        createPaymentSplits(connection, 41),
        (error) => error.status === 409 &&
            /accounting does not reconcile/.test(error.message)
    );
    assert.equal(state.splits.length, 0);
});

test("rejects suborder snapshots that do not use the approved commission rate", async () => {
    const { connection, state } = makeFixture();
    state.suborders[0].fixed_fee = "4.99";

    await assert.rejects(
        createPaymentSplits(connection, 41),
        (error) => error.status === 409 &&
            /commission snapshot/.test(error.message)
    );
    assert.equal(state.splits.length, 0);
});

test("surfaces ledger insert failures for the caller transaction to roll back", async () => {
    const { connection, state } = makeFixture();
    state.failOnInsert = true;

    await assert.rejects(
        createPaymentSplits(connection, 41),
        /Injected split insert failure/
    );
    assert.equal(state.splits.length, 0);
});
