const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");

const {
    assignDelivery,
    getAllDeliveries,
    getMyDeliveries,
    getDeliveryById,
    updateDeliveryStatus
} = require("../controllers/deliveryController");


// Assign Delivery
router.post("/assign", authMiddleware, assignDelivery);

// Get All Deliveries
router.get("/", authMiddleware, getAllDeliveries);

// Get My Deliveries
router.get("/my", authMiddleware, getMyDeliveries);

// Get Delivery By ID
router.get("/:id", authMiddleware, getDeliveryById);

// Update Delivery Status
router.put("/:id/status", authMiddleware, updateDeliveryStatus);


module.exports = router;