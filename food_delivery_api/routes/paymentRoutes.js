const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const {
    createRazorpayOrder,
    verifyRazorpayPayment,
    handlePaymentFailure,
    createCodOrder,
    getPaymentByOrderId,
    getMyPayments,
    collectCodPayment,
    handleRazorpayWebhook
} = require("../controllers/paymentController");

router.post("/webhook", handleRazorpayWebhook);
router.post("/create-order", authMiddleware, createRazorpayOrder);
router.post("/verify", authMiddleware, verifyRazorpayPayment);
router.post("/failure", authMiddleware, handlePaymentFailure);
router.post("/cod", authMiddleware, createCodOrder);
router.post("/:orderId/cod/collect", authMiddleware, collectCodPayment);
router.get("/", authMiddleware, getMyPayments);
router.get("/:orderId", authMiddleware, getPaymentByOrderId);

module.exports = router;
