const test = require("node:test");
const assert = require("node:assert/strict");
const {
    moneyToPaise,
    calculateOrderTotals,
    calculateRestaurantSuborders,
    signatureMatches,
    createSignature,
    getUniqueRazorpayOrderMatch
} = require("../utils/paymentUtils");

test("Razorpay order lookup rejects duplicate payment matches", () => {
    const payment = { id: 8, user_id: 3 };

    assert.equal(getUniqueRazorpayOrderMatch([payment]), payment);
    assert.equal(getUniqueRazorpayOrderMatch([]), null);
    assert.throws(
        () => getUniqueRazorpayOrderMatch([payment, { ...payment, id: 9 }]),
        (error) => error.status === 409 &&
            /matches multiple payments/.test(error.message)
    );
});

test("calculates cart, delivery fee, and tax exactly in paise", () => {
    const totals = calculateOrderTotals([
        { price: "300.00", quantity: 1 },
        { price: "400.00", quantity: 1 },
        { price: "500.00", quantity: 1 },
        { price: "80.00", quantity: 2 }
    ], 4000, 1);

    assert.deepEqual(totals, {
        subtotalPaise: 136000,
        discountPaise: 0,
        taxableSubtotalPaise: 136000,
        deliveryFeePaise: 4000,
        taxPaise: 1360,
        totalPaise: 141360
    });
});

test("applies discounts before tax and keeps the billed total in paise", () => {
    const totals = calculateOrderTotals([
        { price: "100.00", quantity: 1 }
    ], 500, 10, 2500);

    assert.deepEqual(totals, {
        subtotalPaise: 10000,
        discountPaise: 2500,
        taxableSubtotalPaise: 7500,
        deliveryFeePaise: 500,
        taxPaise: 750,
        totalPaise: 8750
    });
});

test("rounds fractional tax rates with exact integer paise arithmetic", () => {
    const totals = calculateOrderTotals([
        { price: "250.00", quantity: 1 }
    ], 0, "0.29");

    assert.equal(totals.taxPaise, 73);
    assert.equal(totals.totalPaise, 25073);
});

test("rejects tax rates outside the supported non-negative range", () => {
    assert.throws(
        () => calculateOrderTotals([{ price: "1.00", quantity: 1 }], 0, "100.01"),
        /between 0 and 100 percent/
    );
});
test("converts decimal rupees to paise without floating point arithmetic", () => {
    assert.equal(moneyToPaise("0.10"), 10);
    assert.equal(moneyToPaise("40"), 4000);
    assert.throws(() => moneyToPaise("-1.00"), /non-negative/);
    assert.throws(() => moneyToPaise("1.234"), /two decimal places/);
});

test("rejects invalid cart quantities", () => {
    assert.throws(
        () => calculateOrderTotals([{ price: "100.00", quantity: 0 }]),
        /positive integer/
    );
});

test("calculates commission once per restaurant sub-order", () => {
    const suborders = calculateRestaurantSuborders([
        { restaurant_id: 1, price: "300.00", quantity: 1 },
        { restaurant_id: 1, price: "300.00", quantity: 1 },
        { restaurant_id: 2, price: "400.00", quantity: 1 }
    ], "5.00", 500);

    assert.deepEqual(suborders, [
        {
            restaurantId: 1,
            subtotalPaise: 60000,
            commissionPercentage: 5,
            fixedFeePaise: 500,
            commissionPaise: 3500,
            restaurantAmountPaise: 56500
        },
        {
            restaurantId: 2,
            subtotalPaise: 40000,
            commissionPercentage: 5,
            fixedFeePaise: 500,
            commissionPaise: 2500,
            restaurantAmountPaise: 37500
        }
    ]);
});

test("rounds percentage commission to the nearest paise once per restaurant", () => {
    const [suborder] = calculateRestaurantSuborders([
        { restaurant_id: 1, price: "0.10", quantity: 1 }
    ], "5.00", 0);

    assert.equal(suborder.commissionPaise, 1);
    assert.equal(suborder.restaurantAmountPaise, 9);
});

test("rejects a sub-order whose commission exceeds its subtotal", () => {
    assert.throws(
        () => calculateRestaurantSuborders([
            { restaurant_id: 1, price: "5.25", quantity: 1 }
        ], "5.00", 500),
        (error) => error.code === "COMMISSION_EXCEEDS_SUBTOTAL" &&
            error.status === 400
    );
});

test("accepts the DECIMAL(10,2) maximum and rejects amounts above it", () => {
    const [suborder] = calculateRestaurantSuborders([
        { restaurant_id: 1, price: "99999999.99", quantity: 1 }
    ], "100.00", 0);

    assert.equal(suborder.commissionPaise, 9999999999);
    assert.equal(suborder.restaurantAmountPaise, 0);
    assert.throws(
        () => calculateRestaurantSuborders([
            { restaurant_id: 1, price: "100000000.00", quantity: 1 }
        ], "0.00", 0),
        (error) => error.code === "AMOUNT_EXCEEDS_DECIMAL_LIMIT" &&
            error.status === 400
    );
});

test("rejects order totals outside DECIMAL(10,2) before persistence", () => {
    assert.throws(
        () => calculateOrderTotals([
            { price: "99999999.99", quantity: 1 }
        ], 1, 0),
        (error) => error.code === "AMOUNT_EXCEEDS_DECIMAL_LIMIT" &&
            error.status === 400
    );
});

test("compares HMAC signatures safely and rejects a different signature", () => {
    const expected = createSignature("order_1|pay_1", "test_secret");

    assert.equal(signatureMatches(expected, expected), true);
    assert.equal(signatureMatches(expected, "0".repeat(64)), false);
    assert.equal(signatureMatches(expected, "not-a-signature"), false);
});
