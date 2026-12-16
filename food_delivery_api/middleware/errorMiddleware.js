const errorMiddleware = (err, req, res, next) => {
    console.error(err);

    if (res.headersSent) {
        return next(err);
    }

    const requestedStatus = Number(
        err.code === "LIMIT_FILE_SIZE"
            ? 413
            : err.statusCode || err.status
    );
    const statusCode = Number.isInteger(requestedStatus) &&
        requestedStatus >= 400 && requestedStatus <= 599
        ? requestedStatus
        : 500;

    return res.status(statusCode).json({
        success: false,
        message: statusCode >= 500
            ? "Internal Server Error"
            : err.message || "Request failed"
    });
};


module.exports = errorMiddleware;