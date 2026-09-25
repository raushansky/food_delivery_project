const createNotificationData = (userId, title, message, type = "general") => {
    return {
        user_id: userId,
        title: title,
        message: message,
        type: type
    };
};

module.exports = createNotificationData;