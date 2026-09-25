const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");

const {
    createOrder,
    getMyOrders,
    getOrderById,
    cancelOrder,
    updateOrderStatus,
    updatePaymentStatus
} = require("../controllers/orderController");


// Create Order
router.post("/", authMiddleware, createOrder);

// Get My Orders
router.get("/", authMiddleware, getMyOrders);

// Get Order By ID
router.get("/:id", authMiddleware, getOrderById);

// Cancel Order
router.put("/:id/cancel", authMiddleware, cancelOrder);

// Update Order Status
router.put("/:id/status", authMiddleware, updateOrderStatus);

// Update Payment Status
router.put("/:id/payment-status", authMiddleware, updatePaymentStatus);


module.exports = router;