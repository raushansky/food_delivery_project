const db = require("../config/db");

// ================= GET MY ORDERS =================
const getMyOrders = async (req, res) => {
    const userId = req.user.id;

    const [orders] = await db.query(
        `SELECT
            orders.*,
            addresses.name AS address_name,
            addresses.phone AS address_phone,
            addresses.address,
            addresses.city,
            addresses.state,
            addresses.pincode
         FROM orders
         INNER JOIN addresses
         ON orders.address_id = addresses.id
         WHERE orders.user_id = ?
         ORDER BY orders.id DESC`,
        [userId]
    );

    res.status(200).json({
        success: true,
        count: orders.length,
        orders: orders
    });
};


// ================= GET ORDER BY ID =================
const getOrderById = async (req, res) => {
    const userId = req.user.id;
    const orderId = req.params.id;

    const [orders] = await db.query(
        `SELECT
            orders.*,
            addresses.name AS address_name,
            addresses.phone AS address_phone,
            addresses.address,
            addresses.city,
            addresses.state,
            addresses.pincode
         FROM orders
         INNER JOIN addresses
         ON orders.address_id = addresses.id
         WHERE orders.id = ? AND orders.user_id = ?`,
        [orderId, userId]
    );

    if (orders.length === 0) {
        return res.status(404).json({
            success: false,
            message: "Order not found"
        });
    }

    const [items] = await db.query(
        `SELECT
            order_items.*,
            foods.image
         FROM order_items
         LEFT JOIN foods
         ON order_items.food_id = foods.id
         WHERE order_items.order_id = ?`,
        [orderId]
    );

    res.status(200).json({
        success: true,
        order: orders[0],
        items: items
    });
};


// ================= CANCEL ORDER =================
const cancelOrder = async (req, res) => {
    const userId = req.user.id;
    const orderId = req.params.id;

    const [orders] = await db.query(
        `SELECT *
         FROM orders
         WHERE id = ? AND user_id = ?`,
        [orderId, userId]
    );

    if (orders.length === 0) {
        return res.status(404).json({
            success: false,
            message: "Order not found"
        });
    }

    if (
        orders[0].status === "Delivered" ||
        orders[0].status === "Cancelled"
    ) {
        return res.status(400).json({
            success: false,
            message: "Order cannot be cancelled"
        });
    }

    await db.query(
        `UPDATE orders
         SET status = 'Cancelled'
         WHERE id = ? AND user_id = ?`,
        [orderId, userId]
    );

    res.status(200).json({
        success: true,
        message: "Order cancelled successfully"
    });
};


// ================= UPDATE ORDER STATUS =================
const updateOrderStatus = async (req, res) => {
    const orderId = req.params.id;
    const { status } = req.body;

    if (!status) {
        return res.status(400).json({
            success: false,
            message: "Status is required"
        });
    }

    const allowedStatus = [
        "Pending",
        "Confirmed",
        "Preparing",
        "Out for Delivery",
        "Delivered",
        "Cancelled"
    ];

    if (!allowedStatus.includes(status)) {
        return res.status(400).json({
            success: false,
            message: "Invalid order status"
        });
    }

    const [result] = await db.query(
        `UPDATE orders
         SET status = ?
         WHERE id = ?`,
        [status, orderId]
    );

    if (result.affectedRows === 0) {
        return res.status(404).json({
            success: false,
            message: "Order not found"
        });
    }

    res.status(200).json({
        success: true,
        message: "Order status updated successfully"
    });
};


// ================= EXPORT =================

module.exports = {
    getMyOrders,
    getOrderById,
    cancelOrder,
    updateOrderStatus,
};