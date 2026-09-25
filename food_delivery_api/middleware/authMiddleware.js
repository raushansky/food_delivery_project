const jwt = require("jsonwebtoken");

const authMiddleware = (req, res, next) => {

    // Authorization header check
    const authHeader = req.headers.authorization;

    if (!authHeader) {
        return res.status(401).json({
            message: "Authorization token is required"
        });
    }

    // Bearer token
    const token = authHeader.split(" ")[1];

    if (!token) {
        return res.status(401).json({
            message: "Invalid authorization token"
        });
    }

    // Verify token
    jwt.verify(
        token,
        process.env.JWT_SECRET,
        (err, decoded) => {

            if (err) {
                return res.status(401).json({
                    message: "Invalid or expired token"
                });
            }

            // User information
            req.user = {
                id: decoded.id,
                role: decoded.role
            };

            next();
        }
    );
};


module.exports = authMiddleware;