const db = require("../config/db").promise();


// Create Order
const createOrder = async (
    userId,
    addressId,
    totalAmount,
    paymentMethod
) => {
    const [result] = await db.query(
        `INSERT INTO orders
        (user_id, address_id, total_amount, payment_method)
        VALUES (?, ?, ?, ?)`,
        [
            userId,
            addressId,
            totalAmount,
            paymentMethod
        ]
    );

    return result;
};


// Get Orders Of User
const getOrdersByUserId = async (userId) => {
    const [rows] = await db.query(
        `SELECT
            orders.*,
            addresses.name AS address_name,
            addresses.phone AS address_phone,
            addresses.address,
            addresses.city,
            addresses.state,
            addresses.pincode
        FROM orders
        JOIN addresses
            ON orders.address_id = addresses.id
        WHERE orders.user_id = ?
        ORDER BY orders.id DESC`,
        [userId]
    );

    return rows;
};


// Get Single Order
const getOrderById = async (id, userId) => {
    const [rows] = await db.query(
        `SELECT
            orders.*,
            addresses.name AS address_name,
            addresses.phone AS address_phone,
            addresses.address,
            addresses.city,
            addresses.state,
            addresses.pincode
        FROM orders
        JOIN addresses
            ON orders.address_id = addresses.id
        WHERE orders.id = ?
        AND orders.user_id = ?`,
        [
            id,
            userId
        ]
    );

    return rows[0];
};


// Get Order By ID
const getOrderByIdOnly = async (id) => {
    const [rows] = await db.query(
        `SELECT *
         FROM orders
         WHERE id = ?`,
        [id]
    );

    return rows[0];
};


// Cancel Order
const cancelOrder = async (id, userId) => {
    const [result] = await db.query(
        `UPDATE orders
         SET status = 'Cancelled'
         WHERE id = ?
         AND user_id = ?
         AND status IN ('Pending', 'Confirmed')`,
        [
            id,
            userId
        ]
    );

    return result;
};


// Update Order Status
const updateOrderStatus = async (id, status) => {
    const [result] = await db.query(
        `UPDATE orders
         SET status = ?
         WHERE id = ?`,
        [
            status,
            id
        ]
    );

    return result;
};


// Update Payment Status
const updatePaymentStatus = async (id, paymentStatus) => {
    const [result] = await db.query(
        `UPDATE orders
         SET payment_status = ?
         WHERE id = ?`,
        [
            paymentStatus,
            id
        ]
    );

    return result;
};


// Get All Orders
const getAllOrders = async () => {
    const [rows] = await db.query(
        `SELECT
            orders.*,
            users.name AS user_name,
            users.email AS user_email,
            users.phone AS user_phone,
            addresses.address,
            addresses.city,
            addresses.state,
            addresses.pincode
        FROM orders
        JOIN users
            ON orders.user_id = users.id
        JOIN addresses
            ON orders.address_id = addresses.id
        ORDER BY orders.id DESC`
    );

    return rows;
};


module.exports = {
    createOrder,
    getOrdersByUserId,
    getOrderById,
    getOrderByIdOnly,
    cancelOrder,
    updateOrderStatus,
    updatePaymentStatus,
    getAllOrders
};