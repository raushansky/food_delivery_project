const db = require("../config/db").promise();
const {
    updateRestaurantSubordersAndParentStatus
} = require("../services/restaurantCancellationService");

function validReportDate(value) {
    if (value === undefined) {
        return null;
    }
    if (typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ||
        new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) {
        return undefined;
    }
    return value;
}

const getFinancialSummary = async (req, res) => {
    const from = validReportDate(req.query.from);
    const to = validReportDate(req.query.to);
    if (from === undefined || to === undefined || (from && to && from > to)) {
        return res.status(400).json({
            success: false,
            message: "from and to must be valid dates in YYYY-MM-DD order"
        });
    }
    const dateFilter = `DATE(created_at) >= COALESCE(?, DATE_SUB(UTC_DATE(), INTERVAL 30 DAY))
                        AND DATE(created_at) <= COALESCE(?, UTC_DATE())`;
    try {
        const [commissionRows] = await db.query(
            `SELECT status,
                    COUNT(*) AS suborder_count,
                    COALESCE(SUM(food_subtotal), 0) AS gross_food_sales,
                    COALESCE(SUM(commission_amount), 0) AS commission_total,
                    COALESCE(SUM(restaurant_amount), 0) AS restaurant_amount
             FROM restaurant_suborders
             WHERE ${dateFilter}
             GROUP BY status
             ORDER BY status`,
            [from, to]
        );
        const [refundRows] = await db.query(
            `SELECT status, COUNT(*) AS refund_count,
                    COALESCE(SUM(amount_paise), 0) AS amount_paise
             FROM refunds
             WHERE ${dateFilter}
             GROUP BY status
             ORDER BY status`,
            [from, to]
        );
        const [paymentRows] = await db.query(
            `SELECT payment_method, status, COUNT(*) AS payment_count,
                    COALESCE(SUM(amount), 0) AS amount
             FROM payments
             WHERE ${dateFilter}
             GROUP BY payment_method, status
             ORDER BY payment_method, status`,
            [from, to]
        );
        return res.status(200).json({
            success: true,
            period: {
                from: from || null,
                to: to || null
            },
            commission_snapshots: commissionRows,
            refund_summary: refundRows,
            payment_summary: paymentRows,
            settlement_simulation_enabled: true,
            transfers_enabled: false,
            settlement_note: "This endpoint is read-only; any settlement operation uses the mock-only API."
        });
    } catch (error) {
        console.error("Admin financial summary failed:", error);
        return res.status(500).json({
            success: false,
            message: "Could not load financial summary"
        });
    }
};

const getPaymentSplitSummary = async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT splits.restaurant_id, restaurants.name AS restaurant_name,
                    splits.status, COUNT(*) AS split_count,
                    COALESCE(SUM(splits.gross_amount_paise), 0) AS gross_amount_paise,
                    COALESCE(SUM(splits.commission_amount_paise), 0) AS commission_amount_paise,
                    COALESCE(SUM(splits.net_amount_paise), 0) AS net_amount_paise,
                    COALESCE(SUM(splits.refund_adjustment_paise), 0) AS refund_adjustment_paise,
                    COALESCE(SUM(splits.discount_amount_paise), 0) AS discount_amount_paise,
                    COALESCE(SUM(splits.delivery_fee_paise), 0) AS delivery_fee_paise,
                    COALESCE(SUM(splits.tax_amount_paise), 0) AS tax_amount_paise,
                    COALESCE(SUM(
                        CASE WHEN splits.status = 'AVAILABLE'
                                  AND suborders.status = 'Delivered'
                                  AND splits.refund_adjustment_paise <=
                                      splits.net_amount_paise
                                  AND (
                                      settlements.id IS NULL
                                      OR settlements.settlement_status IN
                                          ('FAILED', 'REVERSED')
                                  )
                                  AND (
                                      (payments.payment_method = 'Razorpay'
                                       AND payments.status = 'Success')
                                   OR (payments.payment_method = 'COD'
                                       AND payments.status = 'Paid')
                                  )
                             THEN splits.net_amount_paise -
                                  splits.refund_adjustment_paise
                             ELSE 0
                        END
                    ), 0) AS available_earnings_paise
             FROM payment_splits AS splits
             INNER JOIN restaurants
                ON restaurants.id = splits.restaurant_id
             INNER JOIN restaurant_suborders AS suborders
                ON suborders.id = splits.restaurant_suborder_id
             INNER JOIN payments
                ON payments.id = splits.payment_id
             LEFT JOIN settlements
                ON settlements.payment_split_id = splits.id
             GROUP BY splits.restaurant_id, restaurants.name, splits.status
             ORDER BY splits.restaurant_id, splits.status`
        );
        return res.status(200).json({
            success: true,
            split_summary: rows,
            settlement_simulation_enabled: true,
            transfers_enabled: false,
            settlement_note: "This endpoint is read-only; any settlement operation uses the mock-only API."
        });
    } catch (error) {
        console.error("Admin payment split summary failed:", error);
        return res.status(500).json({
            success: false,
            message: "Could not load payment split summary"
        });
    }
};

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

        const connection = await db.getConnection();
        let transactionStarted = false;
        try {
            await connection.beginTransaction();
            transactionStarted = true;
            const [orders] = await connection.query(
                "SELECT id FROM orders WHERE id = ? FOR UPDATE",
                [orderId]
            );
            if (orders.length === 0) {
                await connection.rollback();
                transactionStarted = false;
                return res.status(404).json({
                    success: false,
                    message: "Order not found"
                });
            }

            const hasSuborders = await updateRestaurantSubordersAndParentStatus(
                connection,
                orderId,
                status
            );
            if (!hasSuborders) {
                await connection.query(
                    "UPDATE orders SET status = ? WHERE id = ?",
                    [status, orderId]
                );
            }
            await connection.commit();
            transactionStarted = false;
        } finally {
            if (transactionStarted) {
                try {
                    await connection.rollback();
                } catch (rollbackError) {
                    console.error("Admin order status rollback failed:", rollbackError);
                }
            }
            connection.release();
        }

        res.status(200).json({
            success: true,
            message: "Order status updated successfully"
        });
    } catch (error) {
        console.log(error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.status ? error.message : "Server error"
        });
    }
};


// ================= EXPORT =================

module.exports = {
    getFinancialSummary,
    getPaymentSplitSummary,
    getDashboard,
    getAllUsers,
    getUserById,
    updateUserRole,
    deleteUser,
    getAllOrders,
    updateOrderStatus
};