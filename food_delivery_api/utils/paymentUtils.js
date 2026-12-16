const crypto = require("crypto");

const MAX_DECIMAL_10_2_PAISE = 9999999999;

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

function validateDecimal10_2Paise(paise, label = "Amount") {
    if (!Number.isSafeInteger(paise) || paise < 0 || paise > MAX_DECIMAL_10_2_PAISE) {
        const error = new Error(`${label} exceeds the DECIMAL(10,2) database limit`);
        error.code = "AMOUNT_EXCEEDS_DECIMAL_LIMIT";
        error.status = 400;
        throw error;
    }

    return paise;
}

function paiseToRupees(paise) {
    return (paise / 100).toFixed(2);
}

function decimalToRational(value, label) {
    const match = String(value).trim().match(
        /^\+?(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:e([+-]?\d+))?$/i
    );
    if (!match) {
        throw new Error(`${label} must be a non-negative decimal number`);
    }

    const fraction = match[2] || match[3] || "";
    const exponent = Number(match[4] || 0);
    const scale = fraction.length - exponent;
    if (!Number.isSafeInteger(exponent) || Math.abs(scale) > 1000) {
        throw new Error(`${label} precision is too large`);
    }

    const whole = match[1] || "0";
    let numerator = BigInt(`${whole}${fraction}`);
    let denominator = 1n;
    if (scale > 0) {
        denominator = 10n ** BigInt(scale);
    } else if (scale < 0) {
        numerator *= 10n ** BigInt(-scale);
    }

    return { numerator, denominator };
}

function calculateTaxPaise(taxableSubtotalPaise, taxRatePercent) {
    if (!Number.isSafeInteger(taxableSubtotalPaise) ||
        taxableSubtotalPaise < 0) {
        throw new Error("Taxable subtotal must be a non-negative paise amount");
    }
    const rate = decimalToRational(taxRatePercent, "Tax rate");
    if (rate.numerator > 100n * rate.denominator) {
        throw new Error("Tax rate must be between 0 and 100 percent");
    }

    const numerator = BigInt(taxableSubtotalPaise) * rate.numerator;
    const denominator = 100n * rate.denominator;
    const roundedPaise = (2n * numerator + denominator) / (2n * denominator);
    if (roundedPaise > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new Error("Tax amount is too large");
    }
    return Number(roundedPaise);
}

function calculateOrderTotals(
    items,
    deliveryFeePaise,
    taxRatePercent,
    discountPaise = 0
) {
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
        validateDecimal10_2Paise(itemTotalPaise, "Order item total");

        return sum + itemTotalPaise;
    }, 0);

    validateDecimal10_2Paise(subtotalPaise, "Order subtotal");
    if (!Number.isSafeInteger(discountPaise) ||
        discountPaise < 0 ||
        discountPaise > subtotalPaise) {
        throw new Error("Discount must be a non-negative paise amount no greater than the subtotal");
    }
    const taxableSubtotalPaise = subtotalPaise - discountPaise;
    const taxPaise = calculateTaxPaise(taxableSubtotalPaise, taxRatePercent);
    const totalPaise = taxableSubtotalPaise + deliveryFeePaise + taxPaise;

    if (!Number.isSafeInteger(totalPaise) || totalPaise <= 0) {
        throw new Error("Calculated order total is invalid");
    }
    validateDecimal10_2Paise(deliveryFeePaise, "Delivery fee");
    validateDecimal10_2Paise(taxPaise, "Tax amount");
    validateDecimal10_2Paise(discountPaise, "Discount amount");
    validateDecimal10_2Paise(totalPaise, "Order total");

    return {
        subtotalPaise,
        discountPaise,
        taxableSubtotalPaise,
        deliveryFeePaise,
        taxPaise,
        totalPaise
    };
}

function calculateRestaurantSuborders(items, commissionPercentage, fixedFeePaise) {
    if (!Array.isArray(items) || items.length === 0) {
        throw new Error("At least one restaurant order item is required");
    }

    const percentageMatch = String(commissionPercentage).match(
        /^(\d+)(?:\.(\d{1,2}))?$/
    );
    if (!percentageMatch) {
        throw new Error("Commission percentage must have at most two decimal places");
    }

    const percentageBasisPoints =
        Number(percentageMatch[1]) * 100 +
        Number((percentageMatch[2] || "").padEnd(2, "0"));
    if (!Number.isSafeInteger(percentageBasisPoints) ||
        percentageBasisPoints < 0 ||
        percentageBasisPoints > 10000) {
        throw new Error("Commission percentage must be between 0 and 100");
    }

    if (!Number.isSafeInteger(fixedFeePaise) || fixedFeePaise < 0) {
        throw new Error("Fixed commission fee must be a non-negative paise amount");
    }

    const subordersByRestaurant = new Map();
    for (const item of items) {
        const restaurantId = Number(item.restaurant_id);
        const quantity = Number(item.quantity);

        if (!Number.isSafeInteger(restaurantId) || restaurantId <= 0) {
            throw new Error("Cart item has an invalid restaurant ID");
        }
        if (!Number.isSafeInteger(quantity) || quantity <= 0) {
            throw new Error("Cart item quantity must be a positive integer");
        }

        const itemTotalPaise = moneyToPaise(item.price) * quantity;
        if (!Number.isSafeInteger(itemTotalPaise)) {
            throw new Error("Restaurant subtotal is too large");
        }

        const suborder = subordersByRestaurant.get(restaurantId) || {
            restaurantId,
            subtotalPaise: 0
        };
        suborder.subtotalPaise += itemTotalPaise;
        if (!Number.isSafeInteger(suborder.subtotalPaise)) {
            throw new Error("Restaurant subtotal is too large");
        }
        validateDecimal10_2Paise(itemTotalPaise, "Order item total");
        validateDecimal10_2Paise(suborder.subtotalPaise, "Restaurant subtotal");
        subordersByRestaurant.set(restaurantId, suborder);
    }

    return Array.from(subordersByRestaurant.values()).map((suborder) => {
        const wholeBasisSubtotal = Math.floor(suborder.subtotalPaise / 10000);
        const remainderBasisSubtotal = suborder.subtotalPaise % 10000;
        const percentageCommissionPaise =
            wholeBasisSubtotal * percentageBasisPoints +
            Math.round(remainderBasisSubtotal * percentageBasisPoints / 10000);
        const commissionPaise = percentageCommissionPaise + fixedFeePaise;
        if (!Number.isSafeInteger(commissionPaise)) {
            throw new Error("Restaurant commission is too large");
        }
        validateDecimal10_2Paise(commissionPaise, "Restaurant commission");
        if (commissionPaise > suborder.subtotalPaise) {
            const error = new Error(
                `Commission exceeds subtotal for restaurant ${suborder.restaurantId}`
            );
            error.code = "COMMISSION_EXCEEDS_SUBTOTAL";
            error.status = 400;
            throw error;
        }

        return {
            restaurantId: suborder.restaurantId,
            subtotalPaise: suborder.subtotalPaise,
            commissionPercentage: percentageBasisPoints / 100,
            fixedFeePaise,
            commissionPaise,
            restaurantAmountPaise: suborder.subtotalPaise - commissionPaise
        };
    });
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

function getUniqueRazorpayOrderMatch(rows) {
    if (!Array.isArray(rows)) {
        throw new Error("Razorpay order lookup returned invalid rows");
    }
    if (rows.length > 1) {
        const error = new Error(
            "Razorpay order ID matches multiple payments; manual reconciliation is required"
        );
        error.status = 409;
        throw error;
    }
    return rows[0] || null;
}

module.exports = {
    moneyToPaise,
    validateDecimal10_2Paise,
    paiseToRupees,
    calculateOrderTotals,
    calculateTaxPaise,
    calculateRestaurantSuborders,
    signatureMatches,
    createSignature,
    getUniqueRazorpayOrderMatch
};
