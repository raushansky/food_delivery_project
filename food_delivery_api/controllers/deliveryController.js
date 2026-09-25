const db = require("../config/db");

// ================= ASSIGN DELIVERY =================
const assignDelivery = async (req, res) => {
    try {
        const { order_id, delivery_boy_id } = req.body;

        if (!order_id || !delivery_boy_id) {
            return res.status(400).json({
                success: false,
                message: "Order ID and delivery boy ID are required"
            });
        }

        // Check order
        const [orders] = await db.query(
            "SELECT * FROM orders WHERE id = ?",
            [order_id]
        );

        if (orders.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Order not found"
            });
        }

        // Check delivery boy
        const [deliveryBoy] = await db.query(
            `SELECT id, name, phone, role
             FROM users
             WHERE id = ? AND role = 'delivery'`,
            [delivery_boy_id]
        );

        if (deliveryBoy.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Delivery boy not found"
            });
        }

        // Check already assigned
        const [existingDelivery] = await db.query(
            "SELECT * FROM deliveries WHERE order_id = ?",
            [order_id]
        );

        if (existingDelivery.length > 0) {
            return res.status(400).json({
                success: false,
                message: "Delivery already assigned"
            });
        }

        const [result] = await db.query(
            `INSERT INTO deliveries
             (order_id, delivery_boy_id, status)
             VALUES (?, ?, ?)`,
            [order_id, delivery_boy_id, "Assigned"]
        );

        res.status(201).json({
            success: true,
            message: "Delivery assigned successfully",
            deliveryId: result.insertId
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= GET ALL DELIVERIES =================
const getAllDeliveries = async (req, res) => {
    try {
        const [deliveries] = await db.query(
            `SELECT
                deliveries.id,
                deliveries.order_id,
                deliveries.delivery_boy_id,
                deliveries.status,
                deliveries.created_at,
                users.name AS delivery_boy_name,
                users.phone AS delivery_boy_phone
             FROM deliveries
             INNER JOIN users
             ON deliveries.delivery_boy_id = users.id
             ORDER BY deliveries.id DESC`
        );

        res.status(200).json({
            success: true,
            count: deliveries.length,
            deliveries: deliveries
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= GET MY DELIVERIES =================
const getMyDeliveries = async (req, res) => {
    try {
        const deliveryBoyId = req.user.id;

        const [deliveries] = await db.query(
            `SELECT
                deliveries.id,
                deliveries.order_id,
                deliveries.status,
                deliveries.created_at
             FROM deliveries
             WHERE deliveries.delivery_boy_id = ?
             ORDER BY deliveries.id DESC`,
            [deliveryBoyId]
        );

        res.status(200).json({
            success: true,
            count: deliveries.length,
            deliveries: deliveries
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= GET DELIVERY BY ID =================
const getDeliveryById = async (req, res) => {
    try {
        const deliveryId = req.params.id;

        const [deliveries] = await db.query(
            `SELECT
                deliveries.*,
                users.name AS delivery_boy_name,
                users.phone AS delivery_boy_phone
             FROM deliveries
             INNER JOIN users
             ON deliveries.delivery_boy_id = users.id
             WHERE deliveries.id = ?`,
            [deliveryId]
        );

        if (deliveries.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Delivery not found"
            });
        }

        res.status(200).json({
            success: true,
            delivery: deliveries[0]
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= UPDATE DELIVERY STATUS =================
const updateDeliveryStatus = async (req, res) => {
    try {
        const deliveryId = req.params.id;
        const { status } = req.body;

        if (!status) {
            return res.status(400).json({
                success: false,
                message: "Status is required"
            });
        }

        const allowedStatus = [
            "Assigned",
            "Picked Up",
            "On the Way",
            "Delivered",
            "Cancelled"
        ];

        if (!allowedStatus.includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid delivery status"
            });
        }

        const [result] = await db.query(
            `UPDATE deliveries
             SET status = ?
             WHERE id = ?`,
            [status, deliveryId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Delivery not found"
            });
        }

        res.status(200).json({
            success: true,
            message: "Delivery status updated successfully"
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= EXPORT =================

module.exports = {
    assignDelivery,
    getAllDeliveries,
    getMyDeliveries,
    getDeliveryById,
    updateDeliveryStatus
};