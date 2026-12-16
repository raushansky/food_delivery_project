const db = require("../config/db").promise();


// Create Notification
const createNotification = async (
    userId,
    title,
    message,
    type
) => {
    const [result] = await db.query(
        `INSERT INTO notifications
        (user_id, title, message, type)
        VALUES (?, ?, ?, ?)`,
        [
            userId,
            title,
            message,
            type
        ]
    );

    return result;
};


// Get User Notifications
const getNotificationsByUserId = async (userId) => {
    const [rows] = await db.query(
        `SELECT *
         FROM notifications
         WHERE user_id = ?
         ORDER BY id DESC`,
        [userId]
    );

    return rows;
};


// Get Notification By ID
const getNotificationById = async (id, userId) => {
    const [rows] = await db.query(
        `SELECT *
         FROM notifications
         WHERE id = ? AND user_id = ?`,
        [id, userId]
    );

    return rows[0];
};


// Mark Notification As Read
const markAsRead = async (id, userId) => {
    const [result] = await db.query(
        `UPDATE notifications
         SET is_read = TRUE
         WHERE id = ? AND user_id = ?`,
        [id, userId]
    );

    return result;
};


// Mark All Notifications As Read
const markAllAsRead = async (userId) => {
    const [result] = await db.query(
        `UPDATE notifications
         SET is_read = TRUE
         WHERE user_id = ?`,
        [userId]
    );

    return result;
};


// Delete Notification
const deleteNotification = async (id, userId) => {
    const [result] = await db.query(
        `DELETE FROM notifications
         WHERE id = ? AND user_id = ?`,
        [id, userId]
    );

    return result;
};


// Clear All Notifications
const clearNotifications = async (userId) => {
    const [result] = await db.query(
        `DELETE FROM notifications
         WHERE user_id = ?`,
        [userId]
    );

    return result;
};


module.exports = {
    createNotification,
    getNotificationsByUserId,
    getNotificationById,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    clearNotifications
};