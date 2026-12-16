const db = require("../config/db").promise();
const {
    updateRestaurantSubordersAndParentStatus
} = require("../services/restaurantCancellationService");
const { isValidDeliveryTransition } = require("../utils/deliveryStatusTransitions");
const { recordOrderStatusEvent } =
    require("../services/orderStatusEventService");

// ================= ASSIGN DELIVERY =================
const assignDelivery = async (req, res) => {
    try {
        if (req.user.role !== "admin") {
            return res.status(403).json({
                success: false,
                message: "Only an admin can assign deliveries"
            });
        }

        const { order_id, delivery_boy_id } = req.body || {};
        const orderId = Number(order_id);
        const deliveryBoyId = Number(delivery_boy_id);
        if (!Number.isSafeInteger(orderId) || orderId <= 0 ||
            !Number.isSafeInteger(deliveryBoyId) || deliveryBoyId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Order ID and delivery boy ID are required"
            });
        }

        const connection = await db.getConnection();
        let transactionStarted = false;
        let result;
        try {
            await connection.beginTransaction();
            transactionStarted = true;
            const [orders] = await connection.query(
                "SELECT id, status FROM orders WHERE id = ? FOR UPDATE",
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
            if (["Delivered", "Cancelled"].includes(orders[0].status)) {
                await connection.rollback();
                transactionStarted = false;
                return res.status(409).json({
                    success: false,
                    message: "A completed or cancelled order cannot be assigned"
                });
            }

            const [deliveryBoy] = await connection.query(
                `SELECT id, delivery_available FROM users
                 WHERE id = ? AND role = 'delivery'
                 FOR UPDATE`,
                [deliveryBoyId]
            );
            if (deliveryBoy.length === 0) {
                await connection.rollback();
                transactionStarted = false;
                return res.status(404).json({
                    success: false,
                    message: "Delivery boy not found"
                });
            }
            if (Number(deliveryBoy[0].delivery_available) !== 1) {
                await connection.rollback();
                transactionStarted = false;
                return res.status(409).json({
                    success: false,
                    message: "Delivery partner is not available"
                });
            }
            const [existingDelivery] = await connection.query(
                "SELECT id FROM deliveries WHERE order_id = ? LIMIT 1",
                [orderId]
            );
            if (existingDelivery.length > 0) {
                await connection.rollback();
                transactionStarted = false;
                return res.status(409).json({
                    success: false,
                    message: "Delivery already assigned"
                });
            }
            [result] = await connection.query(
                `INSERT INTO deliveries (order_id, delivery_boy_id, status)
                 VALUES (?, ?, 'Assigned')`,
                [orderId, deliveryBoyId]
            );
            await connection.query(
                "UPDATE users SET delivery_available = FALSE WHERE id = ?",
                [deliveryBoyId]
            );
            await connection.commit();
            transactionStarted = false;
        } finally {
            if (transactionStarted) {
                await connection.rollback();
            }
            connection.release();
        }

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

const getMyProfile = async (req, res) => {
    if (req.user.role !== "delivery") {
        return res.status(403).json({
            success: false,
            message: "Only delivery partners can view this profile"
        });
    }
    try {
        const [rows] = await db.query(
            `SELECT id, name, phone, role, delivery_available, created_at
             FROM users
             WHERE id = ? AND role = 'delivery'`,
            [req.user.id]
        );
        if (rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Delivery partner not found"
            });
        }
        return res.status(200).json({ success: true, profile: rows[0] });
    } catch (error) {
        console.error("Delivery profile lookup failed:", error);
        return res.status(500).json({
            success: false,
            message: "Could not load delivery profile"
        });
    }
};

const updateAvailability = async (req, res) => {
    if (req.user.role !== "delivery") {
        return res.status(403).json({
            success: false,
            message: "Only delivery partners can change availability"
        });
    }
    if (!req.body || typeof req.body.is_available !== "boolean") {
        return res.status(400).json({
            success: false,
            message: "is_available must be a boolean"
        });
    }
    let connection;
    let transactionStarted = false;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;
        const [users] = await connection.query(
            "SELECT id FROM users WHERE id = ? AND role = 'delivery' FOR UPDATE",
            [req.user.id]
        );
        if (users.length === 0) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(404).json({
                success: false,
                message: "Delivery partner not found"
            });
        }
        if (req.body.is_available) {
            const [activeDeliveries] = await connection.query(
                `SELECT COUNT(*) AS active_count
                 FROM deliveries
                 WHERE delivery_boy_id = ?
                   AND status IN ('Assigned', 'Picked Up', 'On the Way')`,
                [req.user.id]
            );
            if (Number(activeDeliveries[0].active_count) > 0) {
                await connection.rollback();
                transactionStarted = false;
                return res.status(409).json({
                    success: false,
                    message: "Availability cannot be enabled while a delivery is active"
                });
            }
        }
        await connection.query(
            "UPDATE users SET delivery_available = ? WHERE id = ?",
            [req.body.is_available, req.user.id]
        );
        await connection.commit();
        transactionStarted = false;
        return res.status(200).json({
            success: true,
            is_available: req.body.is_available
        });
    } catch (error) {
        console.error("Delivery availability update failed:", error);
        if (transactionStarted) {
            await connection.rollback();
        }
        return res.status(500).json({
            success: false,
            message: "Could not update delivery availability"
        });
    } finally {
        if (connection) {
            connection.release();
        }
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
        if (!["admin", "delivery"].includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: "Only delivery users can view assigned deliveries"
            });
        }

        if (req.user.role !== "delivery") {
            return res.status(403).json({
                success: false,
                message: "Only delivery partners can view their assigned deliveries"
            });
        }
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
        if (!["admin", "delivery"].includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: "Only delivery users or admins can view a delivery"
            });
        }

        const deliveryId = req.params.id;
        const isAdmin = req.user.role === "admin";
        const accessFilter = isAdmin
            ? "deliveries.id = ?"
            : "deliveries.id = ? AND deliveries.delivery_boy_id = ?";
        const queryValues = isAdmin
            ? [deliveryId]
            : [deliveryId, req.user.id];

        const [deliveries] = await db.query(
            `SELECT
                deliveries.*,
                users.name AS delivery_boy_name,
                users.phone AS delivery_boy_phone
             FROM deliveries
             INNER JOIN users
             ON deliveries.delivery_boy_id = users.id
             WHERE ${accessFilter}`,
            queryValues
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
    const promiseDb = db;
    let connection;
    let transactionStarted = false;

    try {
        connection = await promiseDb.getConnection();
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

        if (!["admin", "delivery"].includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: "Only an admin or delivery person can update delivery status"
            });
        }

        await connection.beginTransaction();
        transactionStarted = true;
        const [deliveries] = await connection.query(
            "SELECT id, order_id, delivery_boy_id, status FROM deliveries WHERE id = ? FOR UPDATE",
            [deliveryId]
        );

        if (deliveries.length === 0) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(404).json({
                success: false,
                message: "Delivery not found"
            });
        }

        const delivery = deliveries[0];
        if (req.user.role === "delivery" && Number(delivery.delivery_boy_id) !== Number(req.user.id)) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(403).json({
                success: false,
                message: "This delivery is not assigned to you"
            });
        }

        if (delivery.status === "Delivered" && status !== "Delivered") {
            await connection.rollback();
            transactionStarted = false;
            return res.status(409).json({
                success: false,
                message: "A completed delivery cannot be changed"
            });
        }

        if (!isValidDeliveryTransition(delivery.status, status)) {
            await connection.rollback();
            transactionStarted = false;
            return res.status(409).json({
                success: false,
                message: `Delivery cannot transition from ${delivery.status} to ${status}`
            });
        }
        if (status === delivery.status) {
            await connection.commit();
            transactionStarted = false;
            return res.status(200).json({
                success: true,
                message: "Delivery status is unchanged"
            });
        }

        let orderSnapshot = null;
        if (status === "Delivered") {
            const [orders] = await connection.query(
                "SELECT payment_method, payment_status, status FROM orders WHERE id = ? FOR UPDATE",
                [delivery.order_id]
            );
            if (orders.length === 0) {
                await connection.rollback();
                transactionStarted = false;
                return res.status(404).json({
                    success: false,
                    message: "Order not found"
                });
            }
            if (orders[0].payment_method === "Razorpay" && orders[0].payment_status !== "Paid") {
                await connection.rollback();
                transactionStarted = false;
                return res.status(409).json({
                    success: false,
                    message: "An online order must be paid before delivery can be completed"
                });
            }
            orderSnapshot = orders[0];
        }

        const [previousSuborders] = status === "Delivered"
            ? await connection.query(
                `SELECT id, status FROM restaurant_suborders
                 WHERE parent_order_id = ? FOR UPDATE`,
                [delivery.order_id]
            )
            : [[]];
        await connection.query(
            "UPDATE deliveries SET status = ? WHERE id = ?",
            [status, deliveryId]
        );
        await recordOrderStatusEvent(connection, {
            orderId: delivery.order_id,
            deliveryId: delivery.id,
            scope: "DELIVERY",
            status,
            actorRole: req.user.role,
            actorUserId: req.user.id
        });
        if (status === "Delivered") {
            const hasSuborders = await updateRestaurantSubordersAndParentStatus(
                connection,
                delivery.order_id,
                "Delivered"
            );
            if (hasSuborders) {
                for (const suborder of previousSuborders) {
                    if (suborder.status !== "Delivered" &&
                        suborder.status !== "Cancelled") {
                        await recordOrderStatusEvent(connection, {
                            orderId: delivery.order_id,
                            restaurantSuborderId: suborder.id,
                            scope: "RESTAURANT",
                            status: "Delivered",
                            actorRole: req.user.role,
                            actorUserId: req.user.id
                        });
                    }
                }
                const [updatedOrders] = await connection.query(
                    "SELECT status FROM orders WHERE id = ?",
                    [delivery.order_id]
                );
                if (updatedOrders[0] &&
                    updatedOrders[0].status !== orderSnapshot.status) {
                    await recordOrderStatusEvent(connection, {
                        orderId: delivery.order_id,
                        status: updatedOrders[0].status,
                        actorRole: req.user.role,
                        actorUserId: req.user.id
                    });
                }
            }
            if (!hasSuborders) {
                await connection.query(
                    "UPDATE orders SET status = 'Delivered' WHERE id = ?",
                    [delivery.order_id]
                );
                if (orderSnapshot.status !== "Delivered") {
                    await recordOrderStatusEvent(connection, {
                        orderId: delivery.order_id,
                        status: "Delivered",
                        actorRole: req.user.role,
                        actorUserId: req.user.id
                    });
                }
            }
        }

        await connection.commit();
        transactionStarted = false;
        res.status(200).json({
            success: true,
            message: "Delivery status updated successfully"
        });

    } catch (error) {
        if (transactionStarted) {
            await connection.rollback();
        }
        console.log(error);

        res.status(error.status || 500).json({
            success: false,
            message: error.status ? error.message : "Server error"
        });
    } finally {
        if (connection) {
            connection.release();
        }
    }
};


// ================= EXPORT =================

module.exports = {
    assignDelivery,
    getAllDeliveries,
    getMyDeliveries,
    getMyProfile,
    updateAvailability,
    getDeliveryById,
    updateDeliveryStatus
};