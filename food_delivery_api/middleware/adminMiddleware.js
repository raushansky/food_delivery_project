const adminMiddleware = (req, res, next) => {

    // Check user login hai ya nahi
    if (!req.user) {
        return res.status(401).json({
            message: "User not authenticated"
        });
    }

    // Check admin role
    if (req.user.role !== "admin") {
        return res.status(403).json({
            message: "Access denied. Admin only."
        });
    }

    // Admin hai to next route par jao
    next();
};


module.exports = adminMiddleware;