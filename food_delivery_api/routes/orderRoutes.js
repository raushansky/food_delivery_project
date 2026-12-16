const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");
const asyncHandler = require("../middleware/asyncHandler");
const {
    requireRestaurantAccess
} = require("../middleware/restaurantAuthorization");

const {
    getMyOrders,
    getOrderById,
    getOrderTimeline,
    getOrderTracking,
    getMyRefundHistory,
    getMyRefundById,
    cancelOrder,
    updateOrderStatus,
    updateRestaurantSuborderStatus,
    cancelRestaurantSuborder
} = require("../controllers/orderController");


// Get My Orders
router.get("/", authMiddleware, asyncHandler(getMyOrders));

router.get("/refunds", authMiddleware, asyncHandler(getMyRefundHistory));
router.get("/refunds/:refundId", authMiddleware, asyncHandler(getMyRefundById));

// Get Order By ID
router.get("/:id", authMiddleware, asyncHandler(getOrderById));
router.get("/:id/timeline", authMiddleware, asyncHandler(getOrderTimeline));
router.get("/:id/tracking", authMiddleware, asyncHandler(getOrderTracking));

// Cancel Order
router.put("/:id/cancel", authMiddleware, asyncHandler(cancelOrder));

// Update Order Status
router.put("/:id/status", authMiddleware, adminMiddleware, asyncHandler(updateOrderStatus));

// Update only the restaurant's own sub-order status.
router.put(
    "/restaurant/:restaurantId/:id/status",
    authMiddleware,
    requireRestaurantAccess,
    asyncHandler(updateRestaurantSuborderStatus)
);

// Cancel only the authenticated restaurant's own sub-order.
router.put(
    "/restaurant/:restaurantId/:id/cancel",
    authMiddleware,
    requireRestaurantAccess,
    asyncHandler(cancelRestaurantSuborder)
);

module.exports = router;