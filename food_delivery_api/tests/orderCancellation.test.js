const test = require("node:test");
const assert = require("node:assert/strict");
const {
    cancelParentOrderSuborders,
    getParentCancellationOutcome
} = require("../services/parentOrderCancellationService");

const suborders = [
    { id: 31, restaurant_id: 4, status: "Confirmed" },
    { id: 32, restaurant_id: 5, status: "Preparing" }
];

test("parent cancellation tracks each result and uses stable retry keys", async () => {
    const calls = [];
    let secondRestaurantAttempts = 0;
    const cancellationService = {
        async cancelRestaurantSuborder(request) {
            calls.push(request);
            if (request.restaurantId === 5 && secondRestaurantAttempts++ === 0) {
                const error = new Error("Refund record is not ready");
                error.status = 503;
                throw error;
            }
            return {
                refundId: request.restaurantId,
                refundAmountPaise: 1000,
                refundStatus: "PROCESSED",
                alreadyProcessed: calls.filter((call) =>
                    call.restaurantId === request.restaurantId
                ).length > 1
            };
        }
    };
    const options = {
        orderId: 21,
        suborders,
        cancellationService,
        logger: { error() {} }
    };

    const first = await cancelParentOrderSuborders(options);
    const firstOutcome = getParentCancellationOutcome(first);
    const retry = await cancelParentOrderSuborders(options);
    const retryOutcome = getParentCancellationOutcome(retry);

    assert.equal(first.length, 2);
    assert.equal(first[0].suborder_id, 31);
    assert.equal(first[0].refund_status, "PROCESSED");
    assert.equal(first[1].suborder_id, 32);
    assert.equal(first[1].refund_status, "ERROR");
    assert.equal(first[1].suborder_status, "UNKNOWN");
    assert.equal(first[1].retry_with_same_idempotency_key, true);
    assert.equal(firstOutcome.statusCode, 503);
    assert.equal(firstOutcome.success, false);

    assert.deepEqual(
        calls.map((call) => call.idempotencyKey),
        [
            "cancel-order-21-31",
            "cancel-order-21-32",
            "cancel-order-21-31",
            "cancel-order-21-32"
        ]
    );
    assert.equal(retry[0].already_processed, true);
    assert.equal(retry[1].refund_status, "PROCESSED");
    assert.equal(retryOutcome.statusCode, 200);
    assert.equal(retryOutcome.success, true);
});

test("already-cancelled suborders without refund records are surfaced for reconciliation", async () => {
    const results = await cancelParentOrderSuborders({
        orderId: 21,
        suborders: [{
            id: 33,
            restaurant_id: 6,
            status: "Cancelled",
            refund_idempotency_key: null
        }],
        cancellationService: {
            async cancelRestaurantSuborder() {
                throw new Error("Must not retry without a durable refund key");
            }
        },
        logger: { error() {} }
    });

    assert.equal(results.length, 1);
    assert.equal(results[0].refund_status, "MANUAL_RECONCILIATION_REQUIRED");
    assert.equal(results[0].retry_with_same_idempotency_key, false);
    assert.equal(getParentCancellationOutcome(results).statusCode, 503);
});
