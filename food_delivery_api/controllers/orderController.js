const db = require("../config/db");

// ================= CREATE ORDER =================
const createOrder = async (req, res) => {
    const userId = req.user.id;

    const {
        address_id,
        payment_method
    } = req.body;

    if (!address_id) {
        return res.status(400).json({
            success: false,
            message: "Address ID is required"
        });
    }

    // Check address
    const [addresses] = await db.query(
        `SELECT *
         FROM addresses
         WHERE id = ? AND user_id = ?`,
        [address_id, userId]
    );

    if (addresses.length === 0) {
        return res.status(404).json({
            success: false,
            message: "Address not found"
        });
    }

    // Get cart
    const [cart] = await db.query(
        `SELECT
            cart.id,
            cart.food_id,
            cart.quantity,
            foods.name,
            foods.price,
            foods.restaurant_id,
            (foods.price * cart.quantity) AS item_total
         FROM cart
         INNER JOIN foods
         ON cart.food_id = foods.id
         WHERE cart.user_id = ?`,
        [userId]
    );

    if (cart.length === 0) {
        return res.status(400).json({
            success: false,
            message: "Cart is empty"
        });
    }

    // Calculate total
    let totalAmount = 0;

    cart.forEach((item) => {
        totalAmount += Number(item.item_total);
    });

    // Create order
    const [orderResult] = await db.query(
        `INSERT INTO orders
        (
            user_id,
            address_id,
            total_amount,
            payment_method,
            payment_status,
            status
        )
        VALUES (?, ?, ?, ?, ?, ?)`,
        [
            userId,
            address_id,
            totalAmount,
            payment_method || "COD",
            "Pending",
            "Pending"
        ]
    );

    const orderId = orderResult.insertId;

    // Add order items
    for (const item of cart) {
        await db.query(
            `INSERT INTO order_items
            (
                order_id,
                food_id,
                food_name,
                price,
                quantity,
                total
            )
            VALUES (?, ?, ?, ?, ?, ?)`,
            [
                orderId,
                item.food_id,
                item.name,
                item.price,
                item.quantity,
                item.item_total
            ]
        );
    }

    // Clear cart
    await db.query(
        `DELETE FROM cart
         WHERE user_id = ?`,
        [userId]
    );

    res.status(201).json({
        success: true,
        message: "Order placed successfully",
        orderId: orderId,
        totalAmount: totalAmount
    });
};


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


// ================= UPDATE PAYMENT STATUS =================
const updatePaymentStatus = async (req, res) => {
    const orderId = req.params.id;
    const { payment_status } = req.body;

    if (!payment_status) {
        return res.status(400).json({
            success: false,
            message: "Payment status is required"
        });
    }

    const allowedStatus = [
        "Pending",
        "Paid",
        "Failed",
        "Refunded"
    ];

    if (!allowedStatus.includes(payment_status)) {
        return res.status(400).json({
            success: false,
            message: "Invalid payment status"
        });
    }

    const [result] = await db.query(
        `UPDATE orders
         SET payment_status = ?
         WHERE id = ?`,
        [payment_status, orderId]
    );

    if (result.affectedRows === 0) {
        return res.status(404).json({
            success: false,
            message: "Order not found"
        });
    }

    res.status(200).json({
        success: true,
        message: "Payment status updated successfully"
    });
};


// ================= EXPORT =================

module.exports = {
    createOrder,
    getMyOrders,
    getOrderById,
    cancelOrder,
    updateOrderStatus,
    updatePaymentStatus
};