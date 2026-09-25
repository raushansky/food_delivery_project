const db = require("../config/db");

// ================= CREATE NOTIFICATION =================
const createNotification = async (req, res) => {
    const { user_id, title, message, type } = req.body;

    if (!user_id || !title || !message) {
        return res.status(400).json({
            success: false,
            message: "User ID, title and message are required"
        });
    }

    const [result] = await db.query(
        `INSERT INTO notifications
        (user_id, title, message, type, is_read)
        VALUES (?, ?, ?, ?, ?)`,
        [
            user_id,
            title,
            message,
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

    const [notifications] = await db.query(
        `SELECT *
         FROM notifications
         WHERE user_id = ?
         ORDER BY id DESC`,
        [userId]
    );

    res.status(200).json({
        success: true,
        count: notifications.length,
        notifications: notifications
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


// ================= EXPORT =================

module.exports = {
    createNotification,
    getNotifications,
    getNotificationById,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    clearNotifications
};