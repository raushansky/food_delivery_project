const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");
const asyncHandler = require("../middleware/asyncHandler");

const {
    createNotification,
    getNotifications,
    getUnreadCount,
    getNotificationById,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    clearNotifications,
    registerDeviceToken,
    removeDeviceToken
} = require("../controllers/notificationController");

router.post(
    "/device-token",
    authMiddleware,
    asyncHandler(registerDeviceToken)
);
router.delete(
    "/device-token",
    authMiddleware,
    asyncHandler(removeDeviceToken)
);

// Create Notification
router.post("/", authMiddleware, adminMiddleware, asyncHandler(createNotification));

// Get My Notifications
router.get("/", authMiddleware, asyncHandler(getNotifications));

// Get unread count before the parameterized notification route.
router.get("/unread-count", authMiddleware, asyncHandler(getUnreadCount));

// Get Notification By ID
router.get("/:id", authMiddleware, asyncHandler(getNotificationById));

// Mark One Notification As Read
router.put("/:id/read", authMiddleware, asyncHandler(markAsRead));

// Mark All Notifications As Read
router.put("/read-all", authMiddleware, asyncHandler(markAllAsRead));

// Delete One Notification
router.delete("/:id", authMiddleware, asyncHandler(deleteNotification));

// Delete All Notifications
router.delete("/", authMiddleware, asyncHandler(clearNotifications));


module.exports = router;