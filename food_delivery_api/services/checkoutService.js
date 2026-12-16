const {
    moneyToPaise,
    paiseToRupees,
    calculateOrderTotals,
    calculateRestaurantSuborders
} = require("../utils/paymentUtils");
const { allocatePaiseByWeight } = require("../utils/paiseAllocation");
const restaurantSuborderModel = require("../models/restaurantSuborderModel");
const { recordOrderStatusEvent } =
    require("./orderStatusEventService");

function validationError(message, status = 400) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function formatSuborders(suborders) {
    return suborders.map((suborder) => ({
        restaurant_id: suborder.restaurantId || suborder.restaurant_id,
        food_subtotal: suborder.subtotalPaise === undefined
            ? suborder.food_subtotal
            : paiseToRupees(suborder.subtotalPaise),
        status: suborder.status || "Pending"
    }));
}

function createCheckoutService({
    db,
    razorpay,
    deliveryFeePaise,
    taxRatePercent
}) {
    async function findExistingCheckout(connection, userId, idempotencyKey) {
        const [rows] = await connection.query(
            `SELECT payments.id AS payment_id, payments.order_id,
                    payments.payment_method, payments.amount, payments.currency,
                    payments.gateway_order_id, payments.gateway_order_creation_status,
                    orders.address_id, orders.total_amount, orders.delivery_fee,
                    orders.tax_amount, orders.discount_amount
             FROM payments
             INNER JOIN orders ON orders.id = payments.order_id
             WHERE payments.user_id = ?
               AND payments.checkout_idempotency_key = ?`,
            [userId, idempotencyKey]
        );

        return rows[0];
    }

    async function loadExistingResult(connection, payment, addressId, paymentMethod) {
        if (payment.payment_method !== paymentMethod ||
            Number(payment.address_id) !== addressId) {
            throw validationError(
                "Idempotency-Key was already used for a different checkout",
                409
            );
        }

        const [suborders] = await connection.query(
            `SELECT id, restaurant_id, food_subtotal, status
             FROM restaurant_suborders
             WHERE parent_order_id = ?
             ORDER BY restaurant_id`,
            [payment.order_id]
        );
        const totalPaise = moneyToPaise(payment.total_amount);
        const deliveryFeePaise = moneyToPaise(payment.delivery_fee);
        const taxPaise = moneyToPaise(payment.tax_amount);
        const discountPaise = moneyToPaise(payment.discount_amount);

        return {
            orderId: payment.order_id,
            gatewayOrder: payment.gateway_order_id
                ? { id: payment.gateway_order_id }
                : null,
            paymentId: payment.payment_id,
            gatewayOrderStatus: payment.gateway_order_creation_status,
            subtotalPaise: totalPaise - deliveryFeePaise - taxPaise + discountPaise,
            discountPaise,
            deliveryFeePaise,
            taxPaise,
            totalPaise,
            restaurantSuborders: formatSuborders(suborders),
            alreadyProcessed: true
        };
    }

    async function createCheckout({
        userId,
        addressId,
        paymentMethod,
        idempotencyKey,
        discountPaise = 0
    }) {
        const connection = await db.getConnection();
        let transactionOpen = false;
        let checkout;

        try {
            await connection.beginTransaction();
            transactionOpen = true;

            let existing = await findExistingCheckout(
                connection,
                userId,
                idempotencyKey
            );
            if (existing) {
                checkout = await loadExistingResult(
                    connection,
                    existing,
                    addressId,
                    paymentMethod
                );
                await connection.commit();
                transactionOpen = false;
            } else {
                const [addresses] = await connection.query(
                    "SELECT id FROM addresses WHERE id = ? AND user_id = ? FOR UPDATE",
                    [addressId, userId]
                );
                if (addresses.length === 0) {
                    throw validationError("Address not found", 404);
                }

                const [cartItems] = await connection.query(
                    `SELECT cart.food_id, cart.quantity, foods.restaurant_id,
                            foods.name, foods.price, foods.is_available,
                            restaurants.is_open AS restaurant_is_open
                     FROM cart
                     INNER JOIN foods ON foods.id = cart.food_id
                     INNER JOIN restaurants
                        ON restaurants.id = foods.restaurant_id
                     WHERE cart.user_id = ?
                     FOR UPDATE`,
                    [userId]
                );

                if (cartItems.length === 0) {
                    existing = await findExistingCheckout(
                        connection,
                        userId,
                        idempotencyKey
                    );
                    if (existing) {
                        checkout = await loadExistingResult(
                            connection,
                            existing,
                            addressId,
                            paymentMethod
                        );
                        await connection.commit();
                        transactionOpen = false;
                    } else {
                        throw validationError("Cart is empty");
                    }
                } else {
                    if (cartItems.some((item) =>
                        Number(item.is_available) !== 1 ||
                        (item.restaurant_is_open !== undefined &&
                            Number(item.restaurant_is_open) !== 1)
                    )) {
                        throw validationError(
                            "One or more cart items or restaurants are unavailable",
                            409
                        );
                    }

                    const totals = calculateOrderTotals(
                        cartItems,
                        deliveryFeePaise,
                        taxRatePercent,
                        discountPaise
                    );
                    const [commissionRows] = await connection.query(
                        `SELECT percentage, fixed_fee
                         FROM commissions
                         WHERE restaurant_id IS NULL AND is_active = TRUE
                         FOR UPDATE`
                    );

                    if (commissionRows.length !== 1) {
                        throw validationError(
                            commissionRows.length === 0
                                ? "Platform commission is not configured"
                                : "Multiple active platform commission settings are configured",
                            503
                        );
                    }
                    const fixedCommissionFeePaise = moneyToPaise(
                        commissionRows[0].fixed_fee
                    );
                    if (Number(commissionRows[0].percentage) !== 5 ||
                        fixedCommissionFeePaise !== 500) {
                        throw validationError(
                            "Platform commission must be configured as 5% plus ₹5 per restaurant",
                            503
                        );
                    }

                    const calculatedSuborders = calculateRestaurantSuborders(
                        cartItems,
                        commissionRows[0].percentage,
                        fixedCommissionFeePaise
                    );
                    const grossWeights = calculatedSuborders.map(
                        (suborder) => suborder.subtotalPaise
                    );
                    const discountAllocations = allocatePaiseByWeight(
                        totals.discountPaise,
                        grossWeights
                    );
                    const netWeights = grossWeights.map(
                        (gross, index) => gross - discountAllocations[index]
                    );
                    const taxableWeights = netWeights.some((weight) => weight > 0)
                        ? netWeights
                        : grossWeights;
                    const deliveryAllocations = allocatePaiseByWeight(
                        totals.deliveryFeePaise,
                        taxableWeights
                    );
                    const taxAllocations = allocatePaiseByWeight(
                        totals.taxPaise,
                        netWeights
                    );
                    const restaurantSuborders = calculatedSuborders.map(
                        (suborder, index) => ({
                            ...suborder,
                            discountPaise: discountAllocations[index],
                            deliveryFeePaise: deliveryAllocations[index],
                            taxPaise: taxAllocations[index],
                            refundableAmountPaise:
                                suborder.subtotalPaise -
                                discountAllocations[index] +
                                deliveryAllocations[index] +
                                taxAllocations[index]
                        })
                    );
                    const allocatedOrderTotal = restaurantSuborders.reduce(
                        (sum, suborder) => sum + suborder.refundableAmountPaise,
                        0
                    );
                    if (allocatedOrderTotal !== totals.totalPaise) {
                        throw validationError(
                            "Restaurant refund allocations do not match the order total",
                            409
                        );
                    }

                    const [orderResult] = await connection.query(
                        `INSERT INTO orders
                            (user_id, address_id, total_amount, delivery_fee,
                             tax_amount, discount_amount, payment_method,
                             payment_status, status)
                         VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending', 'Pending')`,
                        [
                            userId,
                            addressId,
                            paiseToRupees(totals.totalPaise),
                            paiseToRupees(totals.deliveryFeePaise),
                            paiseToRupees(totals.taxPaise),
                            paiseToRupees(totals.discountPaise),
                            paymentMethod
                        ]
                    );
                    const orderId = orderResult.insertId;
                    const itemValues = cartItems.map((item) => {
                        const pricePaise = moneyToPaise(item.price);
                        return [
                            orderId,
                            item.food_id,
                            item.restaurant_id,
                            item.name,
                            paiseToRupees(pricePaise),
                            item.quantity,
                            paiseToRupees(pricePaise * Number(item.quantity))
                        ];
                    });

                    await connection.query(
                        `INSERT INTO order_items
                            (order_id, food_id, restaurant_id, food_name,
                             price, quantity, total)
                         VALUES ?`,
                        [itemValues]
                    );
                    await restaurantSuborderModel.createForOrder(
                        connection,
                        orderId,
                        restaurantSuborders
                    );
                    await recordOrderStatusEvent(connection, {
                        orderId,
                        status: "Pending",
                        actorRole: "customer",
                        actorUserId: userId
                    });
                    const [createdSuborders] = await connection.query(
                        `SELECT id, status
                         FROM restaurant_suborders
                         WHERE parent_order_id = ?
                         ORDER BY restaurant_id`,
                        [orderId]
                    );
                    for (const suborder of createdSuborders) {
                        await recordOrderStatusEvent(connection, {
                            orderId,
                            restaurantSuborderId: suborder.id,
                            scope: "RESTAURANT",
                            status: suborder.status,
                            actorRole: "customer",
                            actorUserId: userId
                        });
                    }

                    const [paymentResult] = await connection.query(
                        `INSERT INTO payments
                            (user_id, order_id, payment_method, amount, status,
                             gateway, gateway_order_creation_status,
                             checkout_idempotency_key, currency)
                         VALUES (?, ?, ?, ?, 'Pending', ?, ?, ?, 'INR')`,
                        [
                            userId,
                            orderId,
                            paymentMethod,
                            paiseToRupees(totals.totalPaise),
                            paymentMethod === "Razorpay" ? "razorpay" : null,
                            paymentMethod === "Razorpay" ? "CREATING" : "NOT_REQUIRED",
                            idempotencyKey
                        ]
                    );

                    await connection.query(
                        "DELETE FROM cart WHERE user_id = ?",
                        [userId]
                    );
                    await connection.commit();
                    transactionOpen = false;

                    checkout = {
                        orderId,
                        paymentId: paymentResult.insertId,
                        gatewayOrder: null,
                        ...totals,
                        restaurantSuborders: formatSuborders(restaurantSuborders),
                        alreadyProcessed: false
                    };
                }
            }
        } catch (error) {
            if (transactionOpen) {
                try {
                    await connection.rollback();
                } catch (rollbackError) {
                    console.error("Checkout transaction rollback failed:", rollbackError);
                }
            }
            throw error;
        } finally {
            connection.release();
        }

        if (paymentMethod !== "Razorpay") {
            return checkout;
        }

        const receipt = `meal_${checkout.orderId}`;
        if (checkout.alreadyProcessed && checkout.gatewayOrder) {
            return checkout;
        }

        if (checkout.alreadyProcessed) {
            return recoverGatewayOrder(checkout, receipt);
        }

        let gatewayOrder;
        try {
            gatewayOrder = await razorpay.orders.create({
                amount: checkout.totalPaise,
                currency: "INR",
                receipt,
                notes: {
                    local_order_id: String(checkout.orderId),
                    user_id: String(userId)
                }
            });

            if (typeof gatewayOrder.id !== "string" ||
                gatewayOrder.amount !== checkout.totalPaise ||
                gatewayOrder.currency !== "INR") {
                throw new Error("Razorpay returned an unexpected amount or currency");
            }

            const [updateResult] = await db.query(
                `UPDATE payments
                 SET gateway_order_id = ?, gateway_order_creation_status = 'CREATED'
                 WHERE id = ? AND gateway_order_creation_status = 'CREATING'`,
                [gatewayOrder.id, checkout.paymentId]
            );
            if (updateResult.affectedRows !== 1) {
                const error = new Error(
                    "Razorpay order was created but could not be linked to the checkout"
                );
                error.status = 503;
                error.orderId = checkout.orderId;
                error.receipt = receipt;
                throw error;
            }

            checkout.gatewayOrder = gatewayOrder;
            return checkout;
        } catch (error) {
            if (!gatewayOrder) {
                try {
                    await db.query(
                        `UPDATE payments
                         SET gateway_order_creation_status = 'FAILED'
                         WHERE id = ? AND gateway_order_creation_status = 'CREATING'`,
                        [checkout.paymentId]
                    );
                } catch (persistError) {
                    console.error(
                        `Could not persist Razorpay order setup failure for local order ${checkout.orderId}:`,
                        persistError
                    );
                }
            }

            if (!error.status) {
                console.error(
                    `Razorpay order creation failed for local order ${checkout.orderId}:`,
                    error
                );
                error.status = 502;
                error.message = "Razorpay order setup failed; checkout is retained for reconciliation";
            }
            error.orderId = checkout.orderId;
            error.receipt = receipt;
            throw error;
        }
    }

    async function recoverGatewayOrder(checkout, receipt) {
        let response;
        let paymentRows;
        try {
            [response, paymentRows] = await Promise.all([
                razorpay.orders.all({ receipt, count: 100 }),
                db.query(
                    `SELECT gateway_order_id, gateway_order_creation_status
                     FROM payments
                     WHERE id = ?`,
                    [checkout.paymentId]
                )
            ]);
        } catch (error) {
            console.error(
                `Could not reconcile Razorpay order for local order ${checkout.orderId}:`,
                error
            );
            const recoveryError = validationError(
                "Razorpay checkout could not be reconciled; retry with the same Idempotency-Key",
                503
            );
            recoveryError.orderId = checkout.orderId;
            throw recoveryError;
        }
        const [payments] = paymentRows;
        const existingGatewayOrderId = payments[0] && payments[0].gateway_order_id;
        if (existingGatewayOrderId) {
            checkout.gatewayOrder = { id: existingGatewayOrderId };
            return checkout;
        }

        const gatewayOrder = (response.items || []).find((order) =>
            order.receipt === receipt &&
            order.amount === checkout.totalPaise &&
            order.currency === "INR" &&
            order.notes &&
            order.notes.local_order_id === String(checkout.orderId)
        );
        if (!gatewayOrder) {
            const error = validationError(
                "Razorpay checkout is still being prepared; retry with the same Idempotency-Key",
                checkout.gatewayOrderStatus === "FAILED" ? 503 : 409
            );
            error.orderId = checkout.orderId;
            throw error;
        }

        const [updateResult] = await db.query(
            `UPDATE payments
             SET gateway_order_id = ?, gateway_order_creation_status = 'CREATED'
             WHERE id = ? AND gateway_order_id IS NULL`,
            [gatewayOrder.id, checkout.paymentId]
        );
        if (updateResult.affectedRows !== 1) {
            const [rows] = await db.query(
                "SELECT gateway_order_id FROM payments WHERE id = ?",
                [checkout.paymentId]
            );
            if (!rows[0] || rows[0].gateway_order_id !== gatewayOrder.id) {
                const error = new Error(
                    "Recovered Razorpay order could not be linked to the checkout"
                );
                error.status = 503;
                error.orderId = checkout.orderId;
                error.receipt = receipt;
                throw error;
            }
        }

        checkout.gatewayOrder = gatewayOrder;
        return checkout;
    }

    return { createCheckout };
}

module.exports = {
    createCheckoutService
};
