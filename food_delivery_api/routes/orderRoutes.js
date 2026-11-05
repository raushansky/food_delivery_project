const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");

const {
    getMyOrders,
    getOrderById,
    cancelOrder,
    updateOrderStatus
} = require("../controllers/orderController");


// Get My Orders
router.get("/", authMiddleware, getMyOrders);

// Get Order By ID
router.get("/:id", authMiddleware, getOrderById);

// Cancel Order
router.put("/:id/cancel", authMiddleware, cancelOrder);

// Update Order Status
router.put("/:id/status", authMiddleware, updateOrderStatus);

module.exports = router;