const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");

const {
    createNotification,
    getNotifications,
    getNotificationById,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    clearNotifications
} = require("../controllers/notificationController");


// Create Notification
router.post("/", authMiddleware, createNotification);

// Get My Notifications
router.get("/", authMiddleware, getNotifications);

// Get Notification By ID
router.get("/:id", authMiddleware, getNotificationById);

// Mark One Notification As Read
router.put("/:id/read", authMiddleware, markAsRead);

// Mark All Notifications As Read
router.put("/read-all", authMiddleware, markAllAsRead);

// Delete One Notification
router.delete("/:id", authMiddleware, deleteNotification);

// Delete All Notifications
router.delete("/", authMiddleware, clearNotifications);


module.exports = router;