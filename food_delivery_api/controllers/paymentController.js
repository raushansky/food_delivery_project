const db = require("../config/db").promise();
const { razorpay, keySecret } = require("../config/razorpay");
const {
    moneyToPaise,
    paiseToRupees,
    calculateOrderTotals,
    signatureMatches,
    createSignature
} = require("../utils/paymentUtils");

const DELIVERY_FEE_PAISE = moneyToPaise(process.env.DELIVERY_FEE_RUPEES || "40");
const TAX_RATE_PERCENT = Number(process.env.TAX_RATE_PERCENT || "1");

if (!Number.isFinite(DELIVERY_FEE_PAISE) || DELIVERY_FEE_PAISE < 0) {
    throw new Error("DELIVERY_FEE_RUPEES must be a non-negative amount with at most two decimal places");
}
if (!Number.isFinite(TAX_RATE_PERCENT) || TAX_RATE_PERCENT < 0 || TAX_RATE_PERCENT > 100) {
    throw new Error("TAX_RATE_PERCENT must be a number between 0 and 100");
}

function sendFailure(res, error, action, status = 500) {
    console.error(`${action} failed:`, error);
    return res.status(status).json({
        success: false,
        message: status === 500 ? "Payment operation failed" : error.message
    });
}

function validationError(message, status = 400) {
    const error = new Error(message);
    error.status = status;
    return error;
}

async function buildOrderFromCart({
    userId,
    addressId,
    paymentMethod,
    razorpayOrder
}) {
    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const [addresses] = await connection.query(
            "SELECT id FROM addresses WHERE id = ? AND user_id = ? FOR UPDATE",
            [addressId, userId]
        );

        if (addresses.length === 0) {
            throw validationError("Address not found", 404);
        }

        const [cartItems] = await connection.query(
            `SELECT cart.food_id, cart.quantity, foods.name, foods.price, foods.is_available
             FROM cart
             INNER JOIN foods ON foods.id = cart.food_id
             WHERE cart.user_id = ?
             FOR UPDATE`,
            [userId]
        );

        if (cartItems.length === 0) {
            throw validationError("Cart is empty");
        }

        if (cartItems.some((item) => !item.is_available)) {
            throw validationError("One or more cart items are unavailable", 409);
        }

        const totals = calculateOrderTotals(cartItems, DELIVERY_FEE_PAISE, TAX_RATE_PERCENT);

        let gatewayOrder = null;
        if (paymentMethod === "Razorpay") {
            gatewayOrder = await razorpay.orders.create({
                amount: totals.totalPaise,
                currency: "INR",
                receipt: `meal_${userId}_${Date.now()}`,
                notes: {
                    user_id: String(userId)
                }
            });

            if (gatewayOrder.amount !== totals.totalPaise || gatewayOrder.currency !== "INR") {
                throw new Error("Razorpay returned an order with an unexpected amount or currency");
            }
        }

        const [orderResult] = await connection.query(
            `INSERT INTO orders
                (user_id, address_id, total_amount, delivery_fee, tax_amount,
                 payment_method, payment_status, status)
             VALUES (?, ?, ?, ?, ?, ?, 'Pending', 'Pending')`,
            [
                userId,
                addressId,
                paiseToRupees(totals.totalPaise),
                paiseToRupees(totals.deliveryFeePaise),
                paiseToRupees(totals.taxPaise),
                paymentMethod
            ]
        );
        const orderId = orderResult.insertId;

        for (const item of cartItems) {
            const pricePaise = moneyToPaise(item.price);
            const itemTotalPaise = pricePaise * Number(item.quantity);
            await connection.query(
                `INSERT INTO order_items
                    (order_id, food_id, food_name, price, quantity, total)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [
                    orderId,
                    item.food_id,
                    item.name,
                    paiseToRupees(pricePaise),
                    item.quantity,
                    paiseToRupees(itemTotalPaise)
                ]
            );
        }

        await connection.query(
            `INSERT INTO payments
                (user_id, order_id, payment_method, amount, status,
                 razorpay_order_id, currency)
             VALUES (?, ?, ?, ?, 'Pending', ?, 'INR')`,
            [
                userId,
                orderId,
                paymentMethod,
                paiseToRupees(totals.totalPaise),
                gatewayOrder ? gatewayOrder.id : null
            ]
        );

        await connection.query("DELETE FROM cart WHERE user_id = ?", [userId]);
        await connection.commit();

        return {
            orderId,
            gatewayOrder,
            ...totals
        };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

const createRazorpayOrder = async (req, res) => {
    const userId = Number(req.user.id);
    const addressId = Number(req.body.address_id);

    if (!Number.isSafeInteger(userId) || userId <= 0 ||
        !Number.isSafeInteger(addressId) || addressId <= 0) {
        return res.status(400).json({
            success: false,
            message: "A valid address_id is required"
        });
    }

    try {
        const order = await buildOrderFromCart({
            userId,
            addressId,
            paymentMethod: "Razorpay"
        });

        return res.status(201).json({
            success: true,
            message: "Razorpay order created",
            order_id: order.orderId,
            razorpay_order_id: order.gatewayOrder.id,
            key_id: process.env.RAZORPAY_KEY_ID,
            amount: order.totalPaise,
            currency: "INR",
            breakdown: {
                subtotal: paiseToRupees(order.subtotalPaise),
                delivery_fee: paiseToRupees(order.deliveryFeePaise),
                tax: paiseToRupees(order.taxPaise),
                total: paiseToRupees(order.totalPaise)
            }
        });
    } catch (error) {
        return sendFailure(res, error, "Create Razorpay order", error.status || 500);
    }
};

async function findOwnedRazorpayOrder(orderId, userId) {
    const [rows] = await db.query(
        `SELECT payments.*, orders.payment_status AS order_payment_status,
                orders.status AS order_status
         FROM payments
         INNER JOIN orders ON orders.id = payments.order_id
         WHERE payments.razorpay_order_id = ?
           AND payments.user_id = ?
           AND payments.payment_method = 'Razorpay'`,
        [orderId, userId]
    );

    return rows[0];
}

async function recordCapturedPayment(orderId, paymentId, gatewayPayment) {
    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();
        const [rows] = await connection.query(
            `SELECT payments.*, orders.payment_status AS order_payment_status
             FROM payments
             INNER JOIN orders ON orders.id = payments.order_id
             WHERE payments.razorpay_order_id = ?
             FOR UPDATE`,
            [orderId]
        );

        if (rows.length === 0) {
            throw validationError("Razorpay order not found", 404);
        }

        const payment = rows[0];
        if (payment.status === "Success") {
            if (payment.transaction_id === paymentId) {
                await connection.commit();
                return { alreadyProcessed: true, orderId: payment.order_id };
            }
            throw validationError("This order was already paid with another payment", 409);
        }

        if (!["Pending", "Failed"].includes(payment.status)) {
            throw validationError("Payment cannot be confirmed in its current state", 409);
        }

        await connection.query(
            `UPDATE payments
             SET status = 'Success', transaction_id = ?, transaction_date = ?,
                 failure_reason = NULL
             WHERE id = ? AND status IN ('Pending', 'Failed')`,
            [
                paymentId,
                new Date(gatewayPayment.created_at * 1000),
                payment.id
            ]
        );
        await connection.query(
            "UPDATE orders SET payment_status = 'Paid' WHERE id = ?",
            [payment.order_id]
        );
        await connection.commit();

        return { alreadyProcessed: false, orderId: payment.order_id };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

const verifyRazorpayPayment = async (req, res) => {
    const {
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: razorpayPaymentId,
        razorpay_signature: razorpaySignature
    } = req.body;
    const userId = Number(req.user.id);

    if (![razorpayOrderId, razorpayPaymentId, razorpaySignature].every(
        (value) => typeof value === "string" && value.length > 0
    )) {
        return res.status(400).json({
            success: false,
            message: "razorpay_order_id, razorpay_payment_id and razorpay_signature are required"
        });
    }

    const expectedSignature = createSignature(
        `${razorpayOrderId}|${razorpayPaymentId}`,
        keySecret
    );
    if (!signatureMatches(expectedSignature, razorpaySignature)) {
        return res.status(400).json({
            success: false,
            message: "Invalid Razorpay payment signature"
        });
    }

    try {
        const localPayment = await findOwnedRazorpayOrder(razorpayOrderId, userId);
        if (!localPayment) {
            return res.status(404).json({
                success: false,
                message: "Razorpay order not found for this user"
            });
        }

        const gatewayPayment = await razorpay.payments.fetch(razorpayPaymentId);
        if (gatewayPayment.order_id !== razorpayOrderId ||
            gatewayPayment.amount !== moneyToPaise(localPayment.amount) ||
            gatewayPayment.currency !== localPayment.currency) {
            return res.status(400).json({
                success: false,
                message: "Razorpay payment details do not match this order"
            });
        }

        if (gatewayPayment.status !== "captured" || !gatewayPayment.captured) {
            return res.status(409).json({
                success: false,
                message: "Payment is not captured yet"
            });
        }

        const result = await recordCapturedPayment(
            razorpayOrderId,
            razorpayPaymentId,
            gatewayPayment
        );

        return res.status(200).json({
            success: true,
            message: result.alreadyProcessed
                ? "Payment was already verified"
                : "Payment verified successfully",
            order_id: result.orderId,
            payment_id: razorpayPaymentId,
            payment_status: "Paid"
        });
    } catch (error) {
        return sendFailure(res, error, "Verify Razorpay payment", error.status || 500);
    }
};

const handlePaymentFailure = async (req, res) => {
    const { razorpay_order_id: razorpayOrderId, razorpay_payment_id: razorpayPaymentId } = req.body;
    const userId = Number(req.user.id);

    if (typeof razorpayOrderId !== "string" || typeof razorpayPaymentId !== "string") {
        return res.status(400).json({
            success: false,
            message: "razorpay_order_id and razorpay_payment_id are required"
        });
    }

    try {
        const localPayment = await findOwnedRazorpayOrder(razorpayOrderId, userId);
        if (!localPayment) {
            return res.status(404).json({
                success: false,
                message: "Razorpay order not found for this user"
            });
        }

        const gatewayPayment = await razorpay.payments.fetch(razorpayPaymentId);
        if (gatewayPayment.order_id !== razorpayOrderId ||
            gatewayPayment.amount !== moneyToPaise(localPayment.amount) ||
            gatewayPayment.currency !== localPayment.currency ||
            gatewayPayment.status !== "failed") {
            return res.status(400).json({
                success: false,
                message: "Razorpay has not confirmed a failed payment for this order"
            });
        }

        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            const [rows] = await connection.query(
                `SELECT payments.*, orders.payment_status AS order_payment_status
                 FROM payments
                 INNER JOIN orders ON orders.id = payments.order_id
                 WHERE payments.razorpay_order_id = ? AND payments.user_id = ?
                 FOR UPDATE`,
                [razorpayOrderId, userId]
            );

            if (!rows.length) {
                throw validationError("Razorpay order not found for this user", 404);
            }
            if (rows[0].status === "Success") {
                throw validationError("A successful payment cannot be marked failed", 409);
            }

            await connection.query(
                `UPDATE payments
                 SET status = 'Failed', transaction_id = ?, transaction_date = ?,
                     failure_reason = ?
                 WHERE id = ? AND status <> 'Success'`,
                [
                    razorpayPaymentId,
                    new Date(gatewayPayment.created_at * 1000),
                    gatewayPayment.error_description || gatewayPayment.error_reason || "Payment failed",
                    rows[0].id
                ]
            );
            await connection.query(
                "UPDATE orders SET payment_status = 'Failed' WHERE id = ? AND payment_status <> 'Paid'",
                [rows[0].order_id]
            );
            await connection.commit();

            return res.status(200).json({
                success: true,
                message: "Payment failure recorded",
                order_id: rows[0].order_id,
                payment_status: "Failed"
            });
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    } catch (error) {
        return sendFailure(res, error, "Record Razorpay payment failure", error.status || 500);
    }
};

const createCodOrder = async (req, res) => {
    const userId = Number(req.user.id);
    const addressId = Number(req.body.address_id);

    if (!Number.isSafeInteger(userId) || userId <= 0 ||
        !Number.isSafeInteger(addressId) || addressId <= 0) {
        return res.status(400).json({
            success: false,
            message: "A valid address_id is required"
        });
    }

    try {
        const order = await buildOrderFromCart({
            userId,
            addressId,
            paymentMethod: "COD"
        });

        return res.status(201).json({
            success: true,
            message: "Cash on Delivery order created",
            order_id: order.orderId,
            payment_method: "COD",
            payment_status: "Pending",
            breakdown: {
                subtotal: paiseToRupees(order.subtotalPaise),
                delivery_fee: paiseToRupees(order.deliveryFeePaise),
                tax: paiseToRupees(order.taxPaise),
                total: paiseToRupees(order.totalPaise)
            }
        });
    } catch (error) {
        return sendFailure(res, error, "Create COD order", error.status || 500);
    }
};

const getPaymentByOrderId = async (req, res) => {
    const userId = Number(req.user.id);
    const orderId = Number(req.params.orderId);

    if (!Number.isSafeInteger(orderId) || orderId <= 0) {
        return res.status(400).json({
            success: false,
            message: "A valid order ID is required"
        });
    }

    try {
        const [rows] = await db.query(
            `SELECT payments.id, payments.order_id, payments.user_id,
                    payments.payment_method, payments.amount, payments.currency,
                    payments.transaction_id, payments.razorpay_order_id,
                    payments.status, payments.transaction_date, payments.failure_reason,
                    payments.created_at,
                    orders.payment_status AS order_payment_status,
                    orders.status AS order_status
             FROM payments
             INNER JOIN orders ON orders.id = payments.order_id
             WHERE payments.order_id = ? AND payments.user_id = ?`,
            [orderId, userId]
        );

        if (rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Payment not found"
            });
        }

        const payment = rows[0];
        let gatewayPayment = null;

        if (payment.transaction_id && payment.payment_method === "Razorpay") {
            const fetched = await razorpay.payments.fetch(payment.transaction_id);
            gatewayPayment = {
                id: fetched.id,
                order_id: fetched.order_id,
                amount: fetched.amount,
                currency: fetched.currency,
                status: fetched.status,
                method: fetched.method,
                captured: fetched.captured
            };
        }

        return res.status(200).json({
            success: true,
            payment,
            gateway_payment: gatewayPayment
        });
    } catch (error) {
        return sendFailure(res, error, "Fetch payment details");
    }
};

const getMyPayments = async (req, res) => {
    try {
        const [payments] = await db.query(
            `SELECT payments.id, payments.order_id, payments.payment_method,
                    payments.amount, payments.currency, payments.transaction_id,
                    payments.razorpay_order_id, payments.status,
                    payments.transaction_date, payments.failure_reason, payments.created_at,
                    orders.status AS order_status
             FROM payments
             INNER JOIN orders ON orders.id = payments.order_id
             WHERE payments.user_id = ?
             ORDER BY payments.id DESC`,
            [req.user.id]
        );

        return res.status(200).json({
            success: true,
            count: payments.length,
            payments
        });
    } catch (error) {
        return sendFailure(res, error, "Fetch user payments");
    }
};

const collectCodPayment = async (req, res) => {
    const orderId = Number(req.params.orderId);
    const userId = Number(req.user.id);
    const role = req.user.role;

    if (!Number.isSafeInteger(orderId) || orderId <= 0) {
        return res.status(400).json({
            success: false,
            message: "A valid order ID is required"
        });
    }
    if (!["admin", "delivery"].includes(role)) {
        return res.status(403).json({
            success: false,
            message: "Only an admin or the assigned delivery person can confirm COD collection"
        });
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const [rows] = await connection.query(
            `SELECT payments.id AS payment_id, payments.status AS payment_status,
                    payments.payment_method, orders.payment_status AS order_payment_status,
                    orders.status AS order_status, deliveries.delivery_boy_id,
                    deliveries.status AS delivery_status
             FROM payments
             INNER JOIN orders ON orders.id = payments.order_id
             LEFT JOIN deliveries ON deliveries.order_id = orders.id
             WHERE orders.id = ?
             FOR UPDATE`,
            [orderId]
        );

        if (rows.length === 0) {
            throw validationError("Payment not found", 404);
        }

        const payment = rows[0];
        if (payment.payment_method !== "COD") {
            throw validationError("This order is not Cash on Delivery", 409);
        }
        if (role === "delivery" && Number(payment.delivery_boy_id) !== userId) {
            throw validationError("This order is not assigned to you", 403);
        }
        if (payment.delivery_status !== "Delivered" || payment.order_status !== "Delivered") {
            throw validationError("COD can be collected only after delivery is completed", 409);
        }

        if (payment.payment_status === "Paid") {
            await connection.commit();
            return res.status(200).json({
                success: true,
                message: "COD payment was already collected",
                order_id: orderId,
                payment_status: "Paid"
            });
        }

        if (payment.payment_status !== "Pending") {
            throw validationError("COD payment cannot be collected in its current state", 409);
        }

        await connection.query(
            "UPDATE payments SET status = 'Paid', transaction_date = NOW() WHERE id = ? AND status = 'Pending'",
            [payment.payment_id]
        );
        await connection.query(
            "UPDATE orders SET payment_status = 'Paid' WHERE id = ? AND payment_status = 'Pending'",
            [orderId]
        );
        await connection.commit();

        return res.status(200).json({
            success: true,
            message: "COD collection recorded",
            order_id: orderId,
            payment_status: "Paid"
        });
    } catch (error) {
        await connection.rollback();
        return sendFailure(res, error, "Record COD collection", error.status || 500);
    } finally {
        connection.release();
    }
};

const handleRazorpayWebhook = async (req, res) => {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!webhookSecret) {
        return res.status(503).json({
            success: false,
            message: "RAZORPAY_WEBHOOK_SECRET is not configured"
        });
    }

    const signature = req.get("x-razorpay-signature");
    if (!Buffer.isBuffer(req.rawBody) || typeof signature !== "string") {
        return res.status(400).json({
            success: false,
            message: "Webhook payload or signature is missing"
        });
    }

    const expectedSignature = createSignature(req.rawBody, webhookSecret);
    if (!signatureMatches(expectedSignature, signature)) {
        return res.status(400).json({
            success: false,
            message: "Invalid webhook signature"
        });
    }

    const event = req.body && req.body.event;
    if (!["payment.captured", "payment.failed"].includes(event)) {
        return res.status(200).json({ success: true, message: "Event ignored" });
    }

    const paymentEntity = req.body.payload &&
        req.body.payload.payment &&
        req.body.payload.payment.entity;
    if (!paymentEntity || !paymentEntity.order_id || !paymentEntity.id) {
        return res.status(400).json({
            success: false,
            message: "Webhook payment details are incomplete"
        });
    }
    if ((event === "payment.captured" && paymentEntity.status !== "captured") ||
        (event === "payment.failed" && paymentEntity.status !== "failed")) {
        return res.status(400).json({
            success: false,
            message: "Webhook event does not match the payment status"
        });
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const [rows] = await connection.query(
            `SELECT payments.*, orders.payment_status AS order_payment_status
             FROM payments
             INNER JOIN orders ON orders.id = payments.order_id
             WHERE payments.razorpay_order_id = ?
             FOR UPDATE`,
            [paymentEntity.order_id]
        );

        if (!rows.length) {
            throw validationError("Razorpay order not found", 404);
        }

        const payment = rows[0];
        if (paymentEntity.amount !== moneyToPaise(payment.amount) ||
            paymentEntity.currency !== payment.currency) {
            throw validationError("Webhook amount or currency does not match the order", 400);
        }

        if (event === "payment.captured") {
            if (payment.status === "Success" && payment.transaction_id === paymentEntity.id) {
                await connection.commit();
                return res.status(200).json({ success: true, message: "Event already processed" });
            }
            if (payment.status === "Success") {
                throw validationError("Order was already paid with another payment", 409);
            }

            await connection.query(
                `UPDATE payments
                 SET status = 'Success', transaction_id = ?, transaction_date = ?,
                     failure_reason = NULL
                 WHERE id = ? AND status IN ('Pending', 'Failed')`,
                [
                    paymentEntity.id,
                    new Date(paymentEntity.created_at * 1000),
                    payment.id
                ]
            );
            await connection.query(
                "UPDATE orders SET payment_status = 'Paid' WHERE id = ?",
                [payment.order_id]
            );
        } else if (payment.status !== "Success") {
            await connection.query(
                `UPDATE payments
                 SET status = 'Failed', transaction_id = ?, transaction_date = ?,
                     failure_reason = ?
                 WHERE id = ? AND status <> 'Success'`,
                [
                    paymentEntity.id,
                    new Date(paymentEntity.created_at * 1000),
                    paymentEntity.error_description || paymentEntity.error_reason || "Payment failed",
                    payment.id
                ]
            );
            await connection.query(
                "UPDATE orders SET payment_status = 'Failed' WHERE id = ? AND payment_status <> 'Paid'",
                [payment.order_id]
            );
        }

        await connection.commit();
        return res.status(200).json({ success: true, message: "Webhook processed" });
    } catch (error) {
        await connection.rollback();
        return sendFailure(res, error, "Process Razorpay webhook", error.status || 500);
    } finally {
        connection.release();
    }
};

module.exports = {
    createRazorpayOrder,
    verifyRazorpayPayment,
    handlePaymentFailure,
    createCodOrder,
    getPaymentByOrderId,
    getMyPayments,
    collectCodPayment,
    handleRazorpayWebhook,
};
