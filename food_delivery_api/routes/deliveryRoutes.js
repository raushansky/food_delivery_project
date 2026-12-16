const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");

const {
    assignDelivery,
    getAllDeliveries,
    getMyDeliveries,
    getMyProfile,
    updateAvailability,
    getDeliveryById,
    updateDeliveryStatus
} = require("../controllers/deliveryController");


// Assign Delivery
router.post("/assign", authMiddleware, assignDelivery);

// Get All Deliveries
router.get("/", authMiddleware, adminMiddleware, getAllDeliveries);

// Get My Deliveries
router.get("/my", authMiddleware, getMyDeliveries);

router.get("/profile", authMiddleware, getMyProfile);

router.put("/availability", authMiddleware, updateAvailability);

// Get Delivery By ID
router.get("/:id", authMiddleware, getDeliveryById);

// Update Delivery Status
router.put("/:id/status", authMiddleware, updateDeliveryStatus);


module.exports = router;