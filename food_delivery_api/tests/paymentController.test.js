const test = require("node:test");
const assert = require("node:assert/strict");
const {
    moneyToPaise,
    calculateOrderTotals,
    signatureMatches,
    createSignature
} = require("../utils/paymentUtils");

test("calculates cart, delivery fee, and tax exactly in paise", () => {
    const totals = calculateOrderTotals([
        { price: "300.00", quantity: 1 },
        { price: "400.00", quantity: 1 },
        { price: "500.00", quantity: 1 },
        { price: "80.00", quantity: 2 }
    ], 4000, 1);

    assert.deepEqual(totals, {
        subtotalPaise: 136000,
        deliveryFeePaise: 4000,
        taxPaise: 1360,
        totalPaise: 141360
    });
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

test("compares HMAC signatures safely and rejects a different signature", () => {
    const expected = createSignature("order_1|pay_1", "test_secret");

    assert.equal(signatureMatches(expected, expected), true);
    assert.equal(signatureMatches(expected, "0".repeat(64)), false);
    assert.equal(signatureMatches(expected, "not-a-signature"), false);
});
