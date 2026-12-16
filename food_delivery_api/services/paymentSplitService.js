const {
    moneyToPaise,
    paiseToRupees,
    calculateRestaurantSuborders
} = require("../utils/paymentUtils");

function splitError(message) {
    const error = new Error(message);
    error.status = 409;
    return error;
}

function persistedPaise(value, field) {
    const amount = Number(value);
    if (!Number.isSafeInteger(amount) || amount < 0) {
        throw splitError(`Restaurant sub-order ${field} is invalid`);
    }
    return amount;
}

function sameSplit(existing, expected) {
    return Number(existing.payment_id) === expected.paymentId &&
        Number(existing.order_id) === expected.orderId &&
        Number(existing.restaurant_id) === expected.restaurantId &&
        Number(existing.restaurant_suborder_id) === expected.suborderId &&
        Number(existing.gross_amount_paise) === expected.grossPaise &&
        Number(existing.commission_amount_paise) === expected.commissionPaise &&
        Number(existing.net_amount_paise) === expected.netPaise &&
        Number(existing.discount_amount_paise) === expected.discountPaise &&
        Number(existing.delivery_fee_paise) === expected.deliveryFeePaise &&
        Number(existing.tax_amount_paise) === expected.taxPaise;
}

async function createPaymentSplits(connection, paymentId) {
    const [paymentRows] = await connection.query(
        `SELECT payments.id AS payment_id, payments.order_id,
                payments.payment_method, payments.amount AS payment_amount,
                payments.status AS payment_status,
                payments.gateway_payment_id, payments.currency,
                orders.total_amount, orders.delivery_fee, orders.tax_amount,
                orders.discount_amount
         FROM payments
         INNER JOIN orders ON orders.id = payments.order_id
         WHERE payments.id = ?
         FOR UPDATE`,
        [paymentId]
    );
    if (paymentRows.length !== 1) {
        throw splitError("Payment split source is missing or ambiguous");
    }

    const payment = paymentRows[0];
    if (payment.payment_method === "Razorpay") {
        if (payment.payment_status !== "Success" ||
            !payment.gateway_payment_id ||
            payment.currency !== "INR") {
            throw splitError("Only a captured Razorpay payment can be split");
        }
    } else if (payment.payment_method === "COD") {
        if (payment.payment_status !== "Paid") {
            throw splitError("COD splits require confirmed cash collection");
        }
    } else {
        throw splitError("Unsupported payment method for restaurant splits");
    }

    const [suborders] = await connection.query(
        `SELECT id, parent_order_id, restaurant_id, food_subtotal,
                commission_percentage, fixed_fee, commission_amount,
                restaurant_amount,
                discount_amount_paise, delivery_fee_paise, tax_amount_paise,
                refundable_amount_paise
         FROM restaurant_suborders
         WHERE parent_order_id = ?
         ORDER BY restaurant_id
         FOR UPDATE`,
        [payment.order_id]
    );
    if (suborders.length === 0) {
        throw splitError("Payment order has no restaurant sub-orders");
    }

    const expectedSplits = suborders.map((suborder) => {
        const grossPaise = moneyToPaise(suborder.food_subtotal);
        const commissionPaise = moneyToPaise(suborder.commission_amount);
        const netPaise = moneyToPaise(suborder.restaurant_amount);
        const discountPaise = persistedPaise(
            suborder.discount_amount_paise,
            "discount"
        );
        const deliveryFeePaise = persistedPaise(
            suborder.delivery_fee_paise,
            "delivery fee"
        );
        const taxPaise = persistedPaise(suborder.tax_amount_paise, "tax");
        const refundablePaise = persistedPaise(
            suborder.refundable_amount_paise,
            "refund"
        );

        if (Number(suborder.parent_order_id) !== Number(payment.order_id) ||
            grossPaise !== commissionPaise + netPaise ||
            discountPaise > grossPaise ||
            refundablePaise !== grossPaise - discountPaise +
                deliveryFeePaise + taxPaise) {
            throw splitError("Restaurant sub-order accounting does not reconcile");
        }
        const commissionPercentage = Number(
            suborder.commission_percentage
        );
        const fixedFeePaise = moneyToPaise(suborder.fixed_fee);
        const calculatedCommission = calculateRestaurantSuborders(
            [{
                restaurant_id: suborder.restaurant_id,
                price: suborder.food_subtotal,
                quantity: 1
            }],
            commissionPercentage,
            fixedFeePaise
        )[0].commissionPaise;
        if (commissionPercentage !== 5 || fixedFeePaise !== 500 ||
            calculatedCommission !== commissionPaise) {
            throw splitError(
                "Restaurant sub-order commission snapshot does not match the approved rate"
            );
        }

        return {
            paymentId: Number(payment.payment_id),
            orderId: Number(payment.order_id),
            restaurantId: Number(suborder.restaurant_id),
            suborderId: Number(suborder.id),
            grossPaise,
            commissionPaise,
            netPaise,
            discountPaise,
            deliveryFeePaise,
            taxPaise,
            commissionPercentage,
            fixedFeePaise
        };
    });

    const totals = expectedSplits.reduce((sum, split) => ({
        grossPaise: sum.grossPaise + split.grossPaise,
        commissionPaise: sum.commissionPaise + split.commissionPaise,
        netPaise: sum.netPaise + split.netPaise,
        discountPaise: sum.discountPaise + split.discountPaise,
        deliveryFeePaise: sum.deliveryFeePaise + split.deliveryFeePaise,
        taxPaise: sum.taxPaise + split.taxPaise,
        refundablePaise: sum.refundablePaise + split.grossPaise -
            split.discountPaise + split.deliveryFeePaise + split.taxPaise
    }), {
        grossPaise: 0,
        commissionPaise: 0,
        netPaise: 0,
        discountPaise: 0,
        deliveryFeePaise: 0,
        taxPaise: 0,
        refundablePaise: 0
    });

    if (!Object.values(totals).every(Number.isSafeInteger) ||
        totals.grossPaise !== totals.commissionPaise + totals.netPaise ||
        totals.discountPaise !== moneyToPaise(payment.discount_amount) ||
        totals.deliveryFeePaise !== moneyToPaise(payment.delivery_fee) ||
        totals.taxPaise !== moneyToPaise(payment.tax_amount) ||
        totals.refundablePaise !== moneyToPaise(payment.total_amount) ||
        moneyToPaise(payment.payment_amount) !== totals.refundablePaise) {
        throw splitError("Payment split totals do not reconcile with the order");
    }

    const [existingRows] = await connection.query(
        `SELECT payment_id, order_id, restaurant_id,
                restaurant_suborder_id, gross_amount_paise,
                commission_amount_paise, net_amount_paise,
                discount_amount_paise, delivery_fee_paise, tax_amount_paise
         FROM payment_splits
         WHERE order_id = ?
         FOR UPDATE`,
        [payment.order_id]
    );
    if (existingRows.length > 0) {
        const matches = existingRows.length === expectedSplits.length &&
            expectedSplits.every((expected) => existingRows.some((existing) =>
                sameSplit(existing, expected)
            ));
        if (!matches) {
            throw splitError("Existing payment split ledger does not match the order");
        }
        return { alreadyProcessed: true, splitCount: existingRows.length };
    }

    const values = expectedSplits.map((split) => [
        split.paymentId,
        split.orderId,
        split.restaurantId,
        split.suborderId,
        split.grossPaise,
        split.commissionPaise,
        split.netPaise,
        0,
        split.discountPaise,
        split.deliveryFeePaise,
        split.taxPaise,
        "AVAILABLE",
        "RESTAURANT",
        paiseToRupees(split.grossPaise),
        split.commissionPercentage,
        paiseToRupees(split.fixedFeePaise),
        paiseToRupees(split.commissionPaise),
        paiseToRupees(split.netPaise),
        "PENDING"
    ]);
    await connection.query(
        `INSERT INTO payment_splits
            (payment_id, order_id, restaurant_id, restaurant_suborder_id,
             gross_amount_paise, commission_amount_paise, net_amount_paise,
             refund_adjustment_paise, discount_amount_paise,
             delivery_fee_paise, tax_amount_paise, status, recipient_type,
             gross_amount, commission_percentage, fixed_fee,
             commission_amount, net_amount, transfer_status)
         VALUES ?`,
        [values]
    );

    return { alreadyProcessed: false, splitCount: values.length };
}

async function markSuborderCancelled(connection, suborderId) {
    await connection.query(
        `UPDATE payment_splits
         SET refund_adjustment_paise = net_amount_paise, status = 'CANCELLED'
         WHERE restaurant_suborder_id = ? AND status = 'AVAILABLE'`,
        [suborderId]
    );
}

async function markSuborderRefunded(connection, suborderId) {
    await connection.query(
        `UPDATE payment_splits
         SET refund_adjustment_paise = net_amount_paise, status = 'REFUNDED'
         WHERE restaurant_suborder_id = ? AND status = 'CANCELLED'`,
        [suborderId]
    );
}

module.exports = {
    createPaymentSplits,
    markSuborderCancelled,
    markSuborderRefunded
};
