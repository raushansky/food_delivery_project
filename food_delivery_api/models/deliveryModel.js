const db = require("../config/db").promise();


// Assign Delivery Boy
const assignDelivery = async (orderId, deliveryBoyId) => {
    const [result] = await db.query(
        `INSERT INTO deliveries
        (order_id, delivery_boy_id)
        VALUES (?, ?)`,
        [orderId, deliveryBoyId]
    );

    return result;
};


// Get All Deliveries
const getAllDeliveries = async () => {
    const [rows] = await db.query(
        `SELECT
            deliveries.*,
            users.name AS delivery_boy_name,
            users.phone AS delivery_boy_phone
        FROM deliveries
        JOIN users ON deliveries.delivery_boy_id = users.id
        ORDER BY deliveries.id DESC`
    );

    return rows;
};


// Get My Deliveries
const getMyDeliveries = async (deliveryBoyId) => {
    const [rows] = await db.query(
        `SELECT
            deliveries.*,
            orders.user_id,
            orders.address_id,
            orders.total_amount,
            orders.payment_method,
            orders.payment_status,
            orders.status AS order_status
        FROM deliveries
        JOIN orders ON deliveries.order_id = orders.id
        WHERE deliveries.delivery_boy_id = ?
        ORDER BY deliveries.id DESC`,
        [deliveryBoyId]
    );

    return rows;
};


// Get Delivery By ID
const getDeliveryById = async (id) => {
    const [rows] = await db.query(
        `SELECT
            deliveries.*,
            users.name AS delivery_boy_name,
            users.phone AS delivery_boy_phone
        FROM deliveries
        JOIN users ON deliveries.delivery_boy_id = users.id
        WHERE deliveries.id = ?`,
        [id]
    );

    return rows[0];
};


// Check Existing Delivery
const getDeliveryByOrderId = async (orderId) => {
    const [rows] = await db.query(
        `SELECT *
         FROM deliveries
         WHERE order_id = ?`,
        [orderId]
    );

    return rows[0];
};


// Update Delivery Status
const updateDeliveryStatus = async (id, status) => {
    const [result] = await db.query(
        `UPDATE deliveries
         SET status = ?
         WHERE id = ?`,
        [status, id]
    );

    return result;
};


// Delete Delivery
const deleteDelivery = async (id) => {
    const [result] = await db.query(
        `DELETE FROM deliveries
         WHERE id = ?`,
        [id]
    );

    return result;
};


module.exports = {
    assignDelivery,
    getAllDeliveries,
    getMyDeliveries,
    getDeliveryById,
    getDeliveryByOrderId,
    updateDeliveryStatus,
    deleteDelivery
};