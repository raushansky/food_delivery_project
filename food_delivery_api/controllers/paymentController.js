const db = require("../config/db").promise();
const { razorpay, keySecret } = require("../config/razorpay");
const { createCheckoutService } = require("../services/checkoutService");
const {
    createRazorpayWebhookService,
    createRazorpayWebhookHandler
} = require("../services/razorpayWebhookService");
const {
    moneyToPaise,
    paiseToRupees
} = require("../utils/paymentUtils");
const {
    createPaymentVerificationHandler,
    findOwnedRazorpayOrder
} = require("../services/paymentVerificationService");
const { createPaymentSplits } = require("../services/paymentSplitService");

const DELIVERY_FEE_PAISE = moneyToPaise(process.env.DELIVERY_FEE_RUPEES || "40");
const TAX_RATE_PERCENT = process.env.TAX_RATE_PERCENT || "1";
const TAX_RATE_NUMBER = Number(TAX_RATE_PERCENT);

if (!Number.isFinite(DELIVERY_FEE_PAISE) || DELIVERY_FEE_PAISE < 0) {
    throw new Error("DELIVERY_FEE_RUPEES must be a non-negative amount with at most two decimal places");
}
if (!Number.isFinite(TAX_RATE_NUMBER) ||
    TAX_RATE_NUMBER < 0 || TAX_RATE_NUMBER > 100) {
    throw new Error("TAX_RATE_PERCENT must be a number between 0 and 100");
}

const checkoutService = createCheckoutService({
    db,
    razorpay,
    deliveryFeePaise: DELIVERY_FEE_PAISE,
    taxRatePercent: TAX_RATE_PERCENT
});
const verifyRazorpayPayment = createPaymentVerificationHandler({
    db,
    razorpay,
    keySecret
});
const razorpayWebhookService = createRazorpayWebhookService({ db });
const handleRazorpayWebhook = createRazorpayWebhookHandler({
    processEvent: razorpayWebhookService.processEvent,
    getWebhookSecret: () => process.env.RAZORPAY_WEBHOOK_SECRET
});

function sendFailure(res, error, action, status = 500) {
    console.error(`${action} failed:`, error);
    const body = {
        success: false,
        message: status === 500 ? "Payment operation failed" : error.message
    };
    if (error.orderId) {
        body.order_id = error.orderId;
    }
    return res.status(status).json(body);
}

function getIdempotencyKey(req) {
    const key = req.get("Idempotency-Key");
    if (typeof key !== "string" || !/^[A-Za-z0-9._:-]{8,100}$/.test(key)) {
        return null;
    }
    return key;
}

function validationError(message, status = 400) {
    const error = new Error(message);
    error.status = status;
    return error;
}

const createRazorpayOrder = async (req, res) => {
    const userId = Number(req.user.id);
    const addressId = Number(req.body.address_id);
    const idempotencyKey = getIdempotencyKey(req);

    if (!Number.isSafeInteger(userId) || userId <= 0 ||
        !Number.isSafeInteger(addressId) || addressId <= 0) {
        return res.status(400).json({
            success: false,
            message: "A valid address_id is required"
        });
    }
    if (!idempotencyKey) {
        return res.status(400).json({
            success: false,
            message: "A valid Idempotency-Key header is required"
        });
    }

    try {
        const order = await checkoutService.createCheckout({
            userId,
            addressId,
            paymentMethod: "Razorpay",
            idempotencyKey
        });

        return res.status(order.alreadyProcessed ? 200 : 201).json({
            success: true,
            message: "Razorpay order created",
            order_id: order.orderId,
            razorpay_order_id: order.gatewayOrder.id,
            key_id: process.env.RAZORPAY_KEY_ID,
            amount: order.totalPaise,
            currency: "INR",
            breakdown: {
                subtotal: paiseToRupees(order.subtotalPaise),
                discount: paiseToRupees(order.discountPaise),
                delivery_fee: paiseToRupees(order.deliveryFeePaise),
                tax: paiseToRupees(order.taxPaise),
                total: paiseToRupees(order.totalPaise)
            },
            restaurant_suborders: order.restaurantSuborders
        });
    } catch (error) {
        return sendFailure(res, error, "Create Razorpay order", error.status || 500);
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
        const localPayment = await findOwnedRazorpayOrder(db, razorpayOrderId, userId);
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
                 WHERE payments.gateway_order_id = ?
                   AND payments.user_id = ?
                   AND payments.payment_method = 'Razorpay'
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
                 SET status = 'Failed', gateway_payment_id = NULL,
                     transaction_id = ?,
                     transaction_date = ?, failure_reason = ?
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
    const idempotencyKey = getIdempotencyKey(req);

    if (!Number.isSafeInteger(userId) || userId <= 0 ||
        !Number.isSafeInteger(addressId) || addressId <= 0) {
        return res.status(400).json({
            success: false,
            message: "A valid address_id is required"
        });
    }
    if (!idempotencyKey) {
        return res.status(400).json({
            success: false,
            message: "A valid Idempotency-Key header is required"
        });
    }

    try {
        const order = await checkoutService.createCheckout({
            userId,
            addressId,
            paymentMethod: "COD",
            idempotencyKey
        });

        return res.status(order.alreadyProcessed ? 200 : 201).json({
            success: true,
            message: "Cash on Delivery order created",
            order_id: order.orderId,
            payment_method: "COD",
            payment_status: "Pending",
            breakdown: {
                subtotal: paiseToRupees(order.subtotalPaise),
                discount: paiseToRupees(order.discountPaise),
                delivery_fee: paiseToRupees(order.deliveryFeePaise),
                tax: paiseToRupees(order.taxPaise),
                total: paiseToRupees(order.totalPaise)
            },
            restaurant_suborders: order.restaurantSuborders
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
                    payments.transaction_id, payments.gateway_payment_id,
                    payments.gateway_order_id AS razorpay_order_id,
                    payments.gateway_order_id,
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

        const gatewayPaymentId = payment.gateway_payment_id || payment.transaction_id;
        if (gatewayPaymentId && payment.payment_method === "Razorpay") {
            const fetched = await razorpay.payments.fetch(gatewayPaymentId);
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
                    payments.gateway_payment_id,
                    payments.gateway_order_id AS razorpay_order_id,
                    payments.gateway_order_id, payments.status,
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
        await createPaymentSplits(connection, payment.payment_id);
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
