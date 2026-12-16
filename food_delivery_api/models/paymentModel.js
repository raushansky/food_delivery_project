const db = require("../config/db").promise();


// Create Payment
const createPayment = async (
    userId,
    orderId,
    paymentMethod,
    amount,
    transactionId
) => {
    const [result] = await db.query(
        `INSERT INTO payments
        (user_id, order_id, payment_method, amount, transaction_id)
        VALUES (?, ?, ?, ?, ?)`,
        [
            userId,
            orderId,
            paymentMethod,
            amount,
            transactionId
        ]
    );

    return result;
};


// Get All Payments Of User
const getPaymentsByUserId = async (userId) => {
    const [rows] = await db.query(
        `SELECT
            payments.*,
            orders.total_amount,
            orders.status AS order_status
        FROM payments
        JOIN orders
            ON payments.order_id = orders.id
        WHERE payments.user_id = ?
        ORDER BY payments.id DESC`,
        [userId]
    );

    return rows;
};


// Get Single Payment
const getPaymentById = async (id, userId) => {
    const [rows] = await db.query(
        `SELECT
            payments.*,
            orders.total_amount,
            orders.status AS order_status
        FROM payments
        JOIN orders
            ON payments.order_id = orders.id
        WHERE payments.id = ?
        AND payments.user_id = ?`,
        [
            id,
            userId
        ]
    );

    return rows[0];
};


// Update Payment Status
const updatePaymentStatus = async (
    id,
    userId,
    status
) => {
    const [result] = await db.query(
        `UPDATE payments
         SET status = ?
         WHERE id = ?
         AND user_id = ?`,
        [
            status,
            id,
            userId
        ]
    );

    return result;
};


// Refund Payment
const refundPayment = async (
    id,
    userId
) => {
    const [result] = await db.query(
        `UPDATE payments
         SET status = 'Refunded'
         WHERE id = ?
         AND user_id = ?
         AND status = 'Success'`,
        [
            id,
            userId
        ]
    );

    return result;
};


// Get Payment By Order ID
const getPaymentByOrderId = async (
    orderId,
    userId
) => {
    const [rows] = await db.query(
        `SELECT *
         FROM payments
         WHERE order_id = ?
         AND user_id = ?`,
        [
            orderId,
            userId
        ]
    );

    return rows[0];
};


// Get All Payments
const getAllPayments = async () => {
    const [rows] = await db.query(
        `SELECT
            payments.*,
            users.name AS user_name,
            users.email AS user_email,
            orders.status AS order_status
        FROM payments
        JOIN users
            ON payments.user_id = users.id
        JOIN orders
            ON payments.order_id = orders.id
        ORDER BY payments.id DESC`
    );

    return rows;
};


module.exports = {
    createPayment,
    getPaymentsByUserId,
    getPaymentById,
    updatePaymentStatus,
    refundPayment,
    getPaymentByOrderId,
    getAllPayments
};