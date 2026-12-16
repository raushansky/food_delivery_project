const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const asyncHandler = require("../middleware/asyncHandler");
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

router.post("/webhook", asyncHandler(handleRazorpayWebhook));
router.post("/create-order", authMiddleware, asyncHandler(createRazorpayOrder));
router.post("/verify", authMiddleware, asyncHandler(verifyRazorpayPayment));
router.post("/failure", authMiddleware, asyncHandler(handlePaymentFailure));
router.post("/cod", authMiddleware, asyncHandler(createCodOrder));
router.post("/:orderId/cod/collect", authMiddleware, asyncHandler(collectCodPayment));
router.get("/", authMiddleware, asyncHandler(getMyPayments));
router.get("/:orderId", authMiddleware, asyncHandler(getPaymentByOrderId));

module.exports = router;
