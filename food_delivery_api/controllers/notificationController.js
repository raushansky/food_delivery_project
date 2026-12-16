const db = require("../config/db").promise();
const { createCustomerDeviceTokenService } =
    require("../services/customerDeviceTokenService");
const deviceTokens = createCustomerDeviceTokenService({ db });

function parsePageSize(value) {
    if (value === undefined) {
        return 20;
    }
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed >= 1 && parsed <= 100
        ? parsed
        : null;
}

function parsePositiveId(value) {
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}

// ================= CREATE NOTIFICATION =================
const createNotification = async (req, res) => {
    const { user_id, title, message, type } = req.body || {};
    const userId = parsePositiveId(user_id);

    if (!userId || typeof title !== "string" || !title.trim() ||
        title.trim().length > 255 || typeof message !== "string" ||
        !message.trim() || message.length > 10000 ||
        (type !== undefined &&
            (typeof type !== "string" || !type.trim() || type.length > 50))) {
        return res.status(400).json({
            success: false,
            message: "Valid user_id, title, message, and optional type are required"
        });
    }

    const [users] = await db.query(
        "SELECT id FROM users WHERE id = ?",
        [userId]
    );
    if (users.length === 0) {
        return res.status(404).json({
            success: false,
            message: "User not found"
        });
    }
    const [result] = await db.query(
        `INSERT INTO notifications
        (user_id, title, message, type, is_read)
        VALUES (?, ?, ?, ?, ?)`,
        [
            userId,
            title.trim(),
            message.trim(),
            type || "general",
            0
        ]
    );

    res.status(201).json({
        success: true,
        message: "Notification created successfully",
        notificationId: result.insertId
    });
};


// ================= GET MY NOTIFICATIONS =================
const getNotifications = async (req, res) => {
    const userId = req.user.id;
    const limit = parsePageSize(req.query.limit);
    const beforeId = req.query.before_id === undefined
        ? null
        : parsePositiveId(req.query.before_id);
    if (!limit || (req.query.before_id !== undefined && !beforeId) ||
        (req.query.unread_only !== undefined &&
            !["true", "false"].includes(req.query.unread_only))) {
        return res.status(400).json({
            success: false,
            message: "Invalid notification pagination or unread_only filter"
        });
    }
    const conditions = ["user_id = ?"];
    const values = [userId];
    if (beforeId) {
        conditions.push("id < ?");
        values.push(beforeId);
    }
    if (req.query.unread_only === "true") {
        conditions.push("is_read = FALSE");
    }
    const [notifications] = await db.query(
        `SELECT id, user_id, title, message, type, is_read, created_at
         FROM notifications
         WHERE ${conditions.join(" AND ")}
         ORDER BY id DESC
         LIMIT ?`,
        [...values, limit]
    );
    const [countRows] = await db.query(
        "SELECT COUNT(*) AS unread_count FROM notifications WHERE user_id = ? AND is_read = FALSE",
        [userId]
    );

    res.status(200).json({
        success: true,
        count: notifications.length,
        unread_count: countRows[0].unread_count,
        next_before_id: notifications.length === limit
            ? notifications[notifications.length - 1].id
            : null,
        notifications: notifications
    });
};

const getUnreadCount = async (req, res) => {
    const [rows] = await db.query(
        `SELECT COUNT(*) AS unread_count
         FROM notifications
         WHERE user_id = ? AND is_read = FALSE`,
        [req.user.id]
    );
    return res.status(200).json({
        success: true,
        unread_count: rows[0].unread_count
    });
};


// ================= GET SINGLE NOTIFICATION =================
const getNotificationById = async (req, res) => {
    const userId = req.user.id;
    const notificationId = req.params.id;

    const [notifications] = await db.query(
        `SELECT *
         FROM notifications
         WHERE id = ? AND user_id = ?`,
        [notificationId, userId]
    );

    if (notifications.length === 0) {
        return res.status(404).json({
            success: false,
            message: "Notification not found"
        });
    }

    res.status(200).json({
        success: true,
        notification: notifications[0]
    });
};


// ================= MARK AS READ =================
const markAsRead = async (req, res) => {
    const userId = req.user.id;
    const notificationId = req.params.id;

    const [result] = await db.query(
        `UPDATE notifications
         SET is_read = 1
         WHERE id = ? AND user_id = ?`,
        [notificationId, userId]
    );

    if (result.affectedRows === 0) {
        return res.status(404).json({
            success: false,
            message: "Notification not found"
        });
    }

    res.status(200).json({
        success: true,
        message: "Notification marked as read"
    });
};


// ================= MARK ALL AS READ =================
const markAllAsRead = async (req, res) => {
    const userId = req.user.id;

    await db.query(
        `UPDATE notifications
         SET is_read = 1
         WHERE user_id = ?`,
        [userId]
    );

    res.status(200).json({
        success: true,
        message: "All notifications marked as read"
    });
};


// ================= DELETE NOTIFICATION =================
const deleteNotification = async (req, res) => {
    const userId = req.user.id;
    const notificationId = req.params.id;

    const [result] = await db.query(
        `DELETE FROM notifications
         WHERE id = ? AND user_id = ?`,
        [notificationId, userId]
    );

    if (result.affectedRows === 0) {
        return res.status(404).json({
            success: false,
            message: "Notification not found"
        });
    }

    res.status(200).json({
        success: true,
        message: "Notification deleted successfully"
    });
};


// ================= CLEAR ALL NOTIFICATIONS =================
const clearNotifications = async (req, res) => {
    const userId = req.user.id;

    await db.query(
        `DELETE FROM notifications
         WHERE user_id = ?`,
        [userId]
    );

    res.status(200).json({
        success: true,
        message: "All notifications cleared"
    });
};

const registerDeviceToken = async (req, res) => {
    try {
        const result = await deviceTokens.register(
            req.user.id,
            req.body && req.body.token,
            req.body && req.body.platform
        );
        return res.status(200).json({
            success: true,
            message: "FCM device token registered",
            platform: result.platform
        });
    } catch (error) {
        if (error.status && error.status < 500) {
            return res.status(error.status).json({
                success: false,
                message: error.message
            });
        }
        console.error("FCM device token registration failed:", error);
        return res.status(500).json({
            success: false,
            message: "Could not register FCM device token"
        });
    }
};

const removeDeviceToken = async (req, res) => {
    try {
        const removed = await deviceTokens.remove(
            req.user.id,
            req.body && req.body.token
        );
        return res.status(200).json({
            success: true,
            message: removed
                ? "FCM device token removed"
                : "FCM device token was already removed"
        });
    } catch (error) {
        if (error.status && error.status < 500) {
            return res.status(error.status).json({
                success: false,
                message: error.message
            });
        }
        console.error("FCM device token removal failed:", error);
        return res.status(500).json({
            success: false,
            message: "Could not remove FCM device token"
        });
    }
};


// ================= EXPORT =================

module.exports = {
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
};