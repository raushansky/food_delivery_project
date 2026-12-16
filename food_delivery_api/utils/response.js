const successResponse = (res, message, data = null, statusCode = 200) => {
    return res.status(statusCode).json({
        success: true,
        message: message,
        data: data
    });
};


const errorResponse = (res, message, statusCode = 500) => {
    return res.status(statusCode).json({
        success: false,
        message: message
    });
};

const logDatabaseError = (error) => {
    console.error("Database operation failed:", error);
    return "Internal server error";
};

module.exports = {
    successResponse,
    errorResponse,
    logDatabaseError
};