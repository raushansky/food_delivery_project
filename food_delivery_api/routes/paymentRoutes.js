const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");

const {
    createPayment,
    getMyPayments,
    getPaymentById,
    updatePaymentStatus,
    refundPayment
} = require("../controllers/paymentController");


// Create Payment
router.post("/", authMiddleware, createPayment);

// Get My Payments
router.get("/", authMiddleware, getMyPayments);

// Get Payment By ID
router.get("/:id", authMiddleware, getPaymentById);

// Update Payment Status
router.put("/:id/status", authMiddleware, updatePaymentStatus);

// Refund Payment
router.put("/:id/refund", authMiddleware, refundPayment);


module.exports = router;