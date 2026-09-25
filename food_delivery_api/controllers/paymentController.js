const db = require("../config/db");

// Create Payment
const createPayment = (req, res) => {
    const userId = req.user.id;

    const {
        order_id,
        payment_method,
        amount,
        transaction_id
    } = req.body;

    if (!order_id || !payment_method || !amount) {
        return res.status(400).json({
            message: "order_id, payment_method and amount are required"
        });
    }

    const sql = `
        INSERT INTO payments
        (user_id, order_id, payment_method, amount, transaction_id, status)
        VALUES (?, ?, ?, ?, ?, ?)
    `;

    db.query(
        sql,
        [
            userId,
            order_id,
            payment_method,
            amount,
            transaction_id || null,
            "Pending"
        ],
        (err, result) => {
            if (err) {
                return res.status(500).json({
                    message: "Payment create failed",
                    error: err
                });
            }

            res.status(201).json({
                message: "Payment created successfully",
                payment_id: result.insertId
            });
        }
    );
};


// Get My Payments
const getMyPayments = (req, res) => {
    const userId = req.user.id;

    const sql = `
        SELECT 
            p.*,
            o.total_amount,
            o.status AS order_status
        FROM payments p
        JOIN orders o ON p.order_id = o.id
        WHERE p.user_id = ?
        ORDER BY p.id DESC
    `;

    db.query(sql, [userId], (err, result) => {
        if (err) {
            return res.status(500).json({
                message: "Failed to get payments",
                error: err
            });
        }

        res.json({
            message: "Payments fetched successfully",
            payments: result
        });
    });
};


// Get Payment By ID
const getPaymentById = (req, res) => {
    const userId = req.user.id;
    const paymentId = req.params.id;

    const sql = `
        SELECT *
        FROM payments
        WHERE id = ? AND user_id = ?
    `;

    db.query(sql, [paymentId, userId], (err, result) => {
        if (err) {
            return res.status(500).json({
                message: "Failed to get payment",
                error: err
            });
        }

        if (result.length === 0) {
            return res.status(404).json({
                message: "Payment not found"
            });
        }

        res.json({
            message: "Payment fetched successfully",
            payment: result[0]
        });
    });
};


// Update Payment Status
const updatePaymentStatus = (req, res) => {
    const paymentId = req.params.id;
    const { status, transaction_id } = req.body;

    const allowedStatus = [
        "Pending",
        "Success",
        "Failed",
        "Refunded"
    ];

    if (!allowedStatus.includes(status)) {
        return res.status(400).json({
            message: "Invalid payment status"
        });
    }

    const sql = `
        UPDATE payments
        SET status = ?, transaction_id = COALESCE(?, transaction_id)
        WHERE id = ?
    `;

    db.query(
        sql,
        [status, transaction_id || null, paymentId],
        (err, result) => {
            if (err) {
                return res.status(500).json({
                    message: "Payment status update failed",
                    error: err
                });
            }

            if (result.affectedRows === 0) {
                return res.status(404).json({
                    message: "Payment not found"
                });
            }

            res.json({
                message: "Payment status updated successfully"
            });
        }
    );
};


// Refund Payment
const refundPayment = (req, res) => {
    const paymentId = req.params.id;

    const sql = `
        UPDATE payments
        SET status = 'Refunded'
        WHERE id = ?
    `;

    db.query(sql, [paymentId], (err, result) => {
        if (err) {
            return res.status(500).json({
                message: "Refund failed",
                error: err
            });
        }

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Payment not found"
            });
        }

        res.json({
            message: "Payment refunded successfully"
        });
    });
};


module.exports = {
    createPayment,
    getMyPayments,
    getPaymentById,
    updatePaymentStatus,
    refundPayment
};