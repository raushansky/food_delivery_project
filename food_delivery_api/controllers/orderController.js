const db = require("../config/db").promise();
const restaurantSuborderModel = require("../models/restaurantSuborderModel");
const {
    syncParentOrderStatus,
    isForwardOrderStatusTransition,
    updateRestaurantSubordersAndParentStatus,
    createRazorpayRefundGateway,
    createRestaurantCancellationService
} = require("../services/restaurantCancellationService");
const {
    cancelParentOrderSuborders,
    getParentCancellationOutcome
} = require("../services/parentOrderCancellationService");
const { recordOrderStatusEvent } =
    require("../services/orderStatusEventService");
const { parsePositiveInteger } = require("../utils/inputValidation");

let restaurantCancellationService;

function getRestaurantCancellationService() {
    if (!restaurantCancellationService) {
        const { keyId, keySecret } = require("../config/razorpay");
        restaurantCancellationService = createRestaurantCancellationService({
            db,
            gateway: createRazorpayRefundGateway({ keyId, keySecret })
        });
    }
    return restaurantCancellationService;
}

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

    try {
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
        const restaurantSuborders = await restaurantSuborderModel.getByOrderId(orderId);

        return res.status(200).json({
            success: true,
            order: orders[0],
            items,
            restaurant_suborders: restaurantSuborders.map((suborder) => ({
                id: suborder.id,
                restaurant_id: suborder.restaurant_id,
                food_subtotal: suborder.food_subtotal,
                status: suborder.status
            }))
        });
    } catch (error) {
        console.error("Fetch order details failed:", error);
        return res.status(500).json({
            success: false,
            message: "Unable to fetch order details"
        });
    }
};

const getOrderTimeline = async (req, res) => {
    const userId = parsePositiveInteger(req.user && req.user.id);
    const orderId = parsePositiveInteger(req.params.id);
    if (!userId || !orderId) {
        return res.status(400).json({
            success: false,
            message: "A valid order ID is required"
        });
    }
    try {
        const [orders] = await db.query(
            "SELECT id FROM orders WHERE id = ? AND user_id = ?",
            [orderId, userId]
        );
        if (!orders.length) {
            return res.status(404).json({
                success: false,
                message: "Order not found"
            });
        }
        const [events] = await db.query(
            `SELECT events.id, events.scope, events.status,
                    events.restaurant_suborder_id, events.delivery_id,
                    events.actor_role, events.created_at,
                    restaurants.name AS restaurant_name
             FROM order_status_events AS events
             LEFT JOIN restaurant_suborders AS suborders
                ON suborders.id = events.restaurant_suborder_id
             LEFT JOIN restaurants
                ON restaurants.id = suborders.restaurant_id
             WHERE events.order_id = ?
             ORDER BY events.created_at ASC, events.id ASC`,
            [orderId]
        );
        return res.status(200).json({
            success: true,
            order_id: orderId,
            count: events.length,
            timeline: events
        });
    } catch (error) {
        console.error("Fetch order timeline failed:", error);
        return res.status(500).json({
            success: false,
            message: "Could not load order timeline"
        });
    }
};

const getOrderTracking = async (req, res) => {
    const orderId = parsePositiveInteger(req.params.id);
    if (!orderId) {
        return res.status(400).json({
            success: false,
            message: "A valid order ID is required"
        });
    }
    try {
        const [orders] = await db.query(
            `SELECT id, status
             FROM orders
             WHERE id = ? AND user_id = ?`,
            [orderId, req.user.id]
        );
        if (!orders.length) {
            return res.status(404).json({
                success: false,
                message: "Order not found"
            });
        }
        const [deliveries] = await db.query(
            `SELECT deliveries.id, deliveries.status,
                    deliveries.tracking_latitude,
                    deliveries.tracking_longitude,
                    deliveries.location_updated_at,
                    deliveries.location_is_simulated,
                    users.name AS delivery_person_name,
                    users.phone AS delivery_person_phone
             FROM deliveries
             INNER JOIN users ON users.id = deliveries.delivery_boy_id
             WHERE deliveries.order_id = ?
             ORDER BY deliveries.id DESC
             LIMIT 1`,
            [orderId]
        );
        const delivery = deliveries[0];
        const latitude = delivery && Number(delivery.tracking_latitude);
        const longitude = delivery && Number(delivery.tracking_longitude);
        const hasSimulatedLocation = delivery &&
            delivery.tracking_latitude !== null &&
            delivery.tracking_latitude !== undefined &&
            delivery.tracking_longitude !== null &&
            delivery.tracking_longitude !== undefined &&
            Number(delivery.location_is_simulated) === 1 &&
            Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 &&
            Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;
        return res.status(200).json({
            success: true,
            order_id: orderId,
            order_status: orders[0].status,
            delivery: delivery ? {
                id: delivery.id,
                status: delivery.status,
                delivery_person_name: delivery.delivery_person_name,
                delivery_person_phone: delivery.delivery_person_phone
            } : null,
            location: hasSimulatedLocation ? {
                latitude,
                longitude,
                updated_at: delivery.location_updated_at,
                simulated: true
            } : null
        });
    } catch (error) {
        console.error("Fetch delivery tracking failed:", error);
        return res.status(500).json({
            success: false,
            message: "Could not load delivery tracking"
        });
    }
};

const getMyRefundHistory = async (req, res) => {
    const limit = req.query.limit === undefined ? 20 : Number(req.query.limit);
    const offset = req.query.offset === undefined ? 0 : Number(req.query.offset);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100 ||
        !Number.isInteger(offset) || offset < 0 || offset > 1000000) {
        return res.status(400).json({
            success: false,
            message: "limit must be 1 to 100 and offset must be non-negative"
        });
    }
    try {
        const [rows] = await db.query(
            `SELECT refunds.id, refunds.order_id,
                    refunds.restaurant_suborder_id, refunds.restaurant_id,
                    restaurants.name AS restaurant_name,
                    refunds.amount_paise, refunds.currency, refunds.status,
                    refunds.attempt_count, refunds.created_at, refunds.updated_at
             FROM refunds
             INNER JOIN orders ON orders.id = refunds.order_id
             LEFT JOIN restaurants
                ON restaurants.id = refunds.restaurant_id
             WHERE orders.user_id = ?
             ORDER BY refunds.id DESC
             LIMIT ? OFFSET ?`,
            [req.user.id, limit, offset]
        );
        const [countRows] = await db.query(
            `SELECT COUNT(*) AS total_count
             FROM refunds
             INNER JOIN orders ON orders.id = refunds.order_id
             WHERE orders.user_id = ?`,
            [req.user.id]
        );
        return res.status(200).json({
            success: true,
            count: rows.length,
            total_count: Number(countRows[0].total_count),
            refunds: rows
        });
    } catch (error) {
        console.error("Fetch customer refund history failed:", error);
        return res.status(500).json({
            success: false,
            message: "Could not load refund history"
        });
    }
};

const getMyRefundById = async (req, res) => {
    const refundId = parsePositiveInteger(req.params.refundId);
    if (!refundId) {
        return res.status(400).json({
            success: false,
            message: "A valid refund ID is required"
        });
    }
    try {
        const [rows] = await db.query(
            `SELECT refunds.id, refunds.order_id,
                    refunds.restaurant_suborder_id, refunds.restaurant_id,
                    restaurants.name AS restaurant_name,
                    refunds.amount_paise, refunds.currency, refunds.status,
                    refunds.attempt_count, refunds.created_at, refunds.updated_at
             FROM refunds
             INNER JOIN orders ON orders.id = refunds.order_id
             LEFT JOIN restaurants
                ON restaurants.id = refunds.restaurant_id
             WHERE refunds.id = ? AND orders.user_id = ?`,
            [refundId, req.user.id]
        );
        if (!rows.length) {
            return res.status(404).json({
                success: false,
                message: "Refund not found"
            });
        }
        return res.status(200).json({
            success: true,
            refund: rows[0]
        });
    } catch (error) {
        console.error("Fetch customer refund failed:", error);
        return res.status(500).json({
            success: false,
            message: "Could not load refund status"
        });
    }
};


// ================= CANCEL ORDER =================
const cancelOrder = async (req, res) => {
    const userId = req.user.id;
    const orderId = Number(req.params.id);
    if (!Number.isSafeInteger(orderId) || orderId <= 0) {
        return res.status(400).json({
            success: false,
            message: "A valid order ID is required"
        });
    }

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

    if (orders[0].status === "Delivered") {
        return res.status(400).json({
            success: false,
            message: "Order cannot be cancelled"
        });
    }

    const [suborders] = await db.query(
        `SELECT restaurant_suborders.id, restaurant_suborders.restaurant_id,
                restaurant_suborders.status,
                refunds.idempotency_key AS refund_idempotency_key
         FROM restaurant_suborders
         LEFT JOIN refunds
           ON refunds.restaurant_suborder_id = restaurant_suborders.id
         WHERE restaurant_suborders.parent_order_id = ?
         ORDER BY restaurant_suborders.restaurant_id`,
        [orderId]
    );
    if (suborders.length > 0) {
        const blockedSuborder = suborders.find((suborder) =>
            suborder.status !== "Cancelled" &&
            !["Pending", "Confirmed", "Preparing"].includes(suborder.status)
        );
        if (blockedSuborder) {
            return res.status(409).json({
                success: false,
                message: "One or more restaurant sub-orders cannot be cancelled"
            });
        }

        const cancellationResults = await cancelParentOrderSuborders({
            orderId,
            suborders,
            cancellationService: getRestaurantCancellationService(),
            actorUserId: userId
        });
        const outcome = getParentCancellationOutcome(cancellationResults);
        return res.status(outcome.statusCode).json({
            success: outcome.success,
            message: outcome.message,
            cancellations: cancellationResults
        });
    }

    if (!["Pending", "Confirmed"].includes(orders[0].status) ||
        orders[0].payment_status !== "Pending") {
        return res.status(409).json({
            success: false,
            message: "This legacy order cannot be cancelled automatically; contact support"
        });
    }

    const connection = await db.getConnection();
    let started = false;
    try {
        await connection.beginTransaction();
        started = true;
        const [lockedOrders] = await connection.query(
            `SELECT id, status, payment_status
             FROM orders
             WHERE id = ? AND user_id = ?
             FOR UPDATE`,
            [orderId, userId]
        );
        if (!lockedOrders.length) {
            await connection.rollback();
            started = false;
            return res.status(404).json({
                success: false,
                message: "Order not found"
            });
        }
        if (!["Pending", "Confirmed"].includes(lockedOrders[0].status) ||
            lockedOrders[0].payment_status !== "Pending") {
            await connection.rollback();
            started = false;
            return res.status(409).json({
                success: false,
                message: "This order cannot be cancelled automatically"
            });
        }
        await connection.query(
            `UPDATE orders SET status = 'Cancelled'
             WHERE id = ? AND user_id = ?`,
            [orderId, userId]
        );
        await recordOrderStatusEvent(connection, {
            orderId,
            status: "Cancelled",
            actorRole: "customer",
            actorUserId: userId
        });
        await connection.commit();
        started = false;
    } catch (error) {
        if (started) {
            await connection.rollback();
        }
        console.error("Cancel legacy order failed:", error);
        return res.status(500).json({
            success: false,
            message: "Could not cancel order"
        });
    } finally {
        connection.release();
    }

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

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const [orders] = await connection.query(
            "SELECT id, status FROM orders WHERE id = ? FOR UPDATE",
            [orderId]
        );
        if (orders.length === 0) {
            await connection.rollback();
            return res.status(404).json({
                success: false,
                message: "Order not found"
            });
        }

        const [previousSuborders] = await connection.query(
            `SELECT id, status FROM restaurant_suborders
             WHERE parent_order_id = ? FOR UPDATE`,
            [orderId]
        );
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
            if (orders[0].status !== status) {
                await recordOrderStatusEvent(connection, {
                    orderId,
                    status,
                    actorRole: "admin",
                    actorUserId: req.user.id
                });
            }
        } else {
            const previousById = new Map(previousSuborders.map((suborder) => [
                Number(suborder.id),
                suborder.status
            ]));
            const [updatedSuborders] = await connection.query(
                `SELECT id, status FROM restaurant_suborders
                 WHERE parent_order_id = ? ORDER BY restaurant_id`,
                [orderId]
            );
            for (const suborder of updatedSuborders) {
                if (previousById.get(Number(suborder.id)) !== suborder.status) {
                    await recordOrderStatusEvent(connection, {
                        orderId,
                        restaurantSuborderId: suborder.id,
                        scope: "RESTAURANT",
                        status: suborder.status,
                        actorRole: "admin",
                        actorUserId: req.user.id
                    });
                }
            }
            const [updatedOrders] = await connection.query(
                "SELECT status FROM orders WHERE id = ?",
                [orderId]
            );
            if (updatedOrders[0] &&
                updatedOrders[0].status !== orders[0].status) {
                await recordOrderStatusEvent(connection, {
                    orderId,
                    status: updatedOrders[0].status,
                    actorRole: "admin",
                    actorUserId: req.user.id
                });
            }
        }
        await connection.commit();

        return res.status(200).json({
            success: true,
            message: "Order status updated successfully"
        });
    } catch (error) {
        try {
            await connection.rollback();
        } catch (rollbackError) {
            console.error("Order status rollback failed:", rollbackError);
        }
        console.error("Update order status failed:", error);
        return res.status(error.status || 500).json({
            success: false,
            message: error.status ? error.message : "Could not update order status"
        });
    } finally {
        connection.release();
    }
};

const updateRestaurantSuborderStatus = async (req, res) => {
    const orderId = Number(req.params.id);
    const restaurantId = Number(req.authorizedRestaurantId);
    const { status } = req.body || {};
    const allowedStatus = ["Confirmed", "Preparing"];

    if (!Number.isSafeInteger(orderId) || orderId <= 0) {
        return res.status(400).json({
            success: false,
            message: "A valid order ID is required"
        });
    }
    if (!allowedStatus.includes(status)) {
        return res.status(400).json({
            success: false,
            message: "Status must be Confirmed or Preparing"
        });
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const [orders] = await connection.query(
            "SELECT id, status FROM orders WHERE id = ? FOR UPDATE",
            [orderId]
        );
        if (orders.length === 0) {
            await connection.rollback();
            return res.status(404).json({
                success: false,
                message: "Order not found"
            });
        }

        const [suborders] = await connection.query(
            `SELECT id, status
             FROM restaurant_suborders
             WHERE parent_order_id = ? AND restaurant_id = ?
             FOR UPDATE`,
            [orderId, restaurantId]
        );
        if (suborders.length === 0) {
            await connection.rollback();
            return res.status(404).json({
                success: false,
                message: "Restaurant sub-order not found"
            });
        }
        if (suborders[0].status === "Cancelled") {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: "A cancelled restaurant sub-order cannot be reopened"
            });
        }
        if (suborders[0].status === status) {
            await connection.commit();
            return res.status(200).json({
                success: true,
                message: "Restaurant sub-order status is unchanged"
            });
        }
        if (!isForwardOrderStatusTransition(suborders[0].status, status)) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: "Restaurant order status cannot move backwards"
            });
        }

        await connection.query(
            `UPDATE restaurant_suborders
             SET status = ?
             WHERE id = ?`,
            [status, suborders[0].id]
        );
        await recordOrderStatusEvent(connection, {
            orderId,
            restaurantSuborderId: suborders[0].id,
            scope: "RESTAURANT",
            status,
            actorRole: req.user.role,
            actorUserId: req.user.id
        });
        const parentStatus = await syncParentOrderStatus(connection, orderId);
        if (parentStatus !== orders[0].status) {
            await recordOrderStatusEvent(connection, {
                orderId,
                status: parentStatus,
                actorRole: req.user.role,
                actorUserId: req.user.id
            });
        }
        await connection.commit();

        return res.status(200).json({
            success: true,
            message: "Restaurant sub-order status updated successfully"
        });
    } catch (error) {
        try {
            await connection.rollback();
        } catch (rollbackError) {
            console.error("Restaurant sub-order status rollback failed:", rollbackError);
        }
        console.error("Update restaurant sub-order status failed:", error);
        return res.status(500).json({
            success: false,
            message: "Could not update restaurant sub-order status"
        });
    } finally {
        connection.release();
    }
};

const cancelRestaurantSuborder = async (req, res) => {
    const orderId = Number(req.params.id);
    const restaurantId = Number(req.authorizedRestaurantId);
    const idempotencyKey = req.get("Idempotency-Key");

    try {
        const result = await getRestaurantCancellationService()
            .cancelRestaurantSuborder({
                orderId,
                restaurantId,
                idempotencyKey,
                actorRole: req.user.role === "admin" ? "admin" : "restaurant",
                actorUserId: req.user.id
            });

        const failed = result.refundStatus === "FAILED";
        const reconciliationRequired =
            result.refundStatus === "RECONCILIATION_REQUIRED";
        const statusCode = failed ? 502 : reconciliationRequired ? 503 :
            ["PENDING", "PROCESSING"].includes(result.refundStatus) ? 202 : 200;

        return res.status(statusCode).json({
            success: !failed && !reconciliationRequired,
            message: failed
                ? "Restaurant sub-order was cancelled, but the refund failed"
                : reconciliationRequired
                    ? "Restaurant sub-order was cancelled; refund reconciliation is required"
                    : "Restaurant sub-order cancelled successfully",
            order_id: orderId,
            restaurant_id: restaurantId,
            refund_id: result.refundId,
            refund_amount_paise: result.refundAmountPaise,
            refund_status: result.refundStatus,
            already_processed: result.alreadyProcessed,
            retry_with_same_idempotency_key:
                Boolean(result.retryWithSameIdempotencyKey)
        });
    } catch (error) {
        console.error("Cancel restaurant sub-order failed:", error);
        return res.status(error.status || 500).json({
            success: false,
            message: error.status ? error.message : "Could not cancel restaurant sub-order"
        });
    }
};


// ================= EXPORT =================

module.exports = {
    getMyOrders,
    getOrderById,
    getOrderTimeline,
    getOrderTracking,
    getMyRefundHistory,
    getMyRefundById,
    cancelOrder,
    updateOrderStatus,
    updateRestaurantSuborderStatus,
    cancelRestaurantSuborder,
    cancelParentOrderSuborders,
    getParentCancellationOutcome
};