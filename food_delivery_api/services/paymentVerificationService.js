const {
    moneyToPaise,
    signatureMatches,
    createSignature,
    getUniqueRazorpayOrderMatch
} = require("../utils/paymentUtils");
const { createPaymentSplits } = require("./paymentSplitService");

function validationError(message, status = 400) {
    const error = new Error(message);
    error.status = status;
    return error;
}

async function findOwnedRazorpayOrder(db, orderId, userId) {
    const [rows] = await db.query(
        `SELECT payments.*, orders.payment_status AS order_payment_status,
                orders.status AS order_status
         FROM payments
         INNER JOIN orders ON orders.id = payments.order_id
         WHERE payments.gateway_order_id = ?
           AND payments.payment_method = 'Razorpay'`,
        [orderId]
    );

    const payment = getUniqueRazorpayOrderMatch(rows);
    return payment && Number(payment.user_id) === Number(userId)
        ? payment
        : null;
}

async function recordCapturedPayment(db, orderId, paymentId, gatewayPayment) {
    const connection = await db.getConnection();
    let transactionOpen = false;

    try {
        await connection.beginTransaction();
        transactionOpen = true;
        const [rows] = await connection.query(
            `SELECT payments.*, orders.payment_status AS order_payment_status
             FROM payments
             INNER JOIN orders ON orders.id = payments.order_id
             WHERE payments.gateway_order_id = ?
               AND payments.payment_method = 'Razorpay'
             FOR UPDATE`,
            [orderId]
        );

        const payment = getUniqueRazorpayOrderMatch(rows);
        if (!payment) {
            throw validationError("Razorpay order not found", 404);
        }

        if (payment.status === "Success") {
            if ((payment.gateway_payment_id || payment.transaction_id) === paymentId) {
                await connection.commit();
                transactionOpen = false;
                return { alreadyProcessed: true, orderId: payment.order_id };
            }
            throw validationError("This order was already paid with another payment", 409);
        }

        if (!["Pending", "Failed"].includes(payment.status)) {
            throw validationError("Payment cannot be confirmed in its current state", 409);
        }

        await connection.query(
            `UPDATE payments
             SET status = 'Success', gateway_payment_id = ?, transaction_id = ?,
                 transaction_date = ?,
                 failure_reason = NULL
             WHERE id = ? AND status IN ('Pending', 'Failed')`,
            [
                paymentId,
                paymentId,
                new Date(gatewayPayment.created_at * 1000),
                payment.id
            ]
        );
        await connection.query(
            "UPDATE orders SET payment_status = 'Paid' WHERE id = ?",
            [payment.order_id]
        );
        await createPaymentSplits(connection, payment.id);
        await connection.commit();
        transactionOpen = false;

        return { alreadyProcessed: false, orderId: payment.order_id };
    } catch (error) {
        if (transactionOpen) {
            await connection.rollback();
        }
        throw error;
    } finally {
        connection.release();
    }
}

function createPaymentVerificationHandler({ db, razorpay, keySecret, logger = console }) {
    return async function verifyRazorpayPayment(req, res) {
        const {
            razorpay_order_id: razorpayOrderId,
            razorpay_payment_id: razorpayPaymentId,
            razorpay_signature: razorpaySignature
        } = req.body || {};
        const userId = Number(req.user && req.user.id);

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
            const localPayment = await findOwnedRazorpayOrder(
                db,
                razorpayOrderId,
                userId
            );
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
                db,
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
            logger.error("Verify Razorpay payment failed:", error);
            return res.status(error.status || 500).json({
                success: false,
                message: error.status ? error.message : "Payment operation failed",
                ...(error.orderId ? { order_id: error.orderId } : {})
            });
        }
    };
}

module.exports = {
    createPaymentVerificationHandler,
    findOwnedRazorpayOrder
};
