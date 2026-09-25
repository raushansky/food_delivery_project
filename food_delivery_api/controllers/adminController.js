const db = require("../config/db");

// ================= ADMIN DASHBOARD =================
const getDashboard = async (req, res) => {
    try {
        const [users] = await db.query(
            "SELECT COUNT(*) AS totalUsers FROM users"
        );

        const [restaurants] = await db.query(
            "SELECT COUNT(*) AS totalRestaurants FROM restaurants"
        );

        const [foods] = await db.query(
            "SELECT COUNT(*) AS totalFoods FROM foods"
        );

        const [orders] = await db.query(
            "SELECT COUNT(*) AS totalOrders FROM orders"
        );

        const [revenue] = await db.query(
            `SELECT COALESCE(SUM(total_amount), 0) AS totalRevenue
             FROM orders
             WHERE status = 'Delivered'`
        );

        res.status(200).json({
            success: true,
            dashboard: {
                totalUsers: users[0].totalUsers,
                totalRestaurants: restaurants[0].totalRestaurants,
                totalFoods: foods[0].totalFoods,
                totalOrders: orders[0].totalOrders,
                totalRevenue: revenue[0].totalRevenue
            }
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= GET ALL USERS =================
const getAllUsers = async (req, res) => {
    try {
        const [users] = await db.query(
            `SELECT id, name, email, phone, role, created_at
             FROM users
             ORDER BY id DESC`
        );

        res.status(200).json({
            success: true,
            count: users.length,
            users: users
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= GET SINGLE USER =================
const getUserById = async (req, res) => {
    try {
        const userId = req.params.id;

        const [users] = await db.query(
            `SELECT id, name, email, phone, role, created_at
             FROM users
             WHERE id = ?`,
            [userId]
        );

        if (users.length === 0) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        res.status(200).json({
            success: true,
            user: users[0]
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= UPDATE USER ROLE =================
const updateUserRole = async (req, res) => {
    try {
        const userId = req.params.id;
        const { role } = req.body;

        if (!role) {
            return res.status(400).json({
                success: false,
                message: "Role is required"
            });
        }

        const allowedRoles = ["user", "admin", "restaurant", "delivery"];

        if (!allowedRoles.includes(role)) {
            return res.status(400).json({
                success: false,
                message: "Invalid role"
            });
        }

        const [result] = await db.query(
            "UPDATE users SET role = ? WHERE id = ?",
            [role, userId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        res.status(200).json({
            success: true,
            message: "User role updated successfully"
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= DELETE USER =================
const deleteUser = async (req, res) => {
    try {
        const userId = req.params.id;

        const [result] = await db.query(
            "DELETE FROM users WHERE id = ?",
            [userId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        res.status(200).json({
            success: true,
            message: "User deleted successfully"
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= GET ALL ORDERS =================
const getAllOrders = async (req, res) => {
    try {
        const [orders] = await db.query(
            `SELECT *
             FROM orders
             ORDER BY id DESC`
        );

        res.status(200).json({
            success: true,
            count: orders.length,
            orders: orders
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= UPDATE ORDER STATUS =================
const updateOrderStatus = async (req, res) => {
    try {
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
            "UPDATE orders SET status = ? WHERE id = ?",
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
    getDashboard,
    getAllUsers,
    getUserById,
    updateUserRole,
    deleteUser,
    getAllOrders,
    updateOrderStatus
};