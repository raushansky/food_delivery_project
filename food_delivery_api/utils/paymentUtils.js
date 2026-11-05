const crypto = require("crypto");

function moneyToPaise(value) {
    const text = String(value);
    const match = text.match(/^(\d+)(?:\.(\d{1,2}))?$/);

    if (!match) {
        throw new Error("Money amounts must be non-negative and have at most two decimal places");
    }

    const paise = Number(match[1]) * 100 + Number((match[2] || "").padEnd(2, "0"));
    if (!Number.isSafeInteger(paise)) {
        throw new Error("Money amount is too large");
    }

    return paise;
}

function paiseToRupees(paise) {
    return (paise / 100).toFixed(2);
}

function calculateOrderTotals(items, deliveryFeePaise, taxRatePercent) {
    const subtotalPaise = items.reduce((sum, item) => {
        const unitPricePaise = moneyToPaise(item.price);
        const quantity = Number(item.quantity);

        if (!Number.isSafeInteger(quantity) || quantity <= 0) {
            throw new Error("Cart item quantity must be a positive integer");
        }

        const itemTotalPaise = unitPricePaise * quantity;
        if (!Number.isSafeInteger(itemTotalPaise) || !Number.isSafeInteger(sum + itemTotalPaise)) {
            throw new Error("Cart total is too large");
        }

        return sum + itemTotalPaise;
    }, 0);

    const taxPaise = Math.round(subtotalPaise * taxRatePercent / 100);
    const totalPaise = subtotalPaise + deliveryFeePaise + taxPaise;

    if (!Number.isSafeInteger(totalPaise) || totalPaise <= 0) {
        throw new Error("Calculated order total is invalid");
    }

    return {
        subtotalPaise,
        deliveryFeePaise,
        taxPaise,
        totalPaise
    };
}

function signatureMatches(expected, actual) {
    if (typeof expected !== "string" || typeof actual !== "string" ||
        !/^[a-f0-9]{64}$/i.test(actual)) {
        return false;
    }

    const expectedBuffer = Buffer.from(expected, "hex");
    const actualBuffer = Buffer.from(actual, "hex");
    return expectedBuffer.length === actualBuffer.length &&
        crypto.timingSafeEqual(expectedBuffer, actualBuffer);
}

function createSignature(value, secret) {
    return crypto.createHmac("sha256", secret).update(value).digest("hex");
}

module.exports = {
    moneyToPaise,
    paiseToRupees,
    calculateOrderTotals,
    signatureMatches,
    createSignature
};
