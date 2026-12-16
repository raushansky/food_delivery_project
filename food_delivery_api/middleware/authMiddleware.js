const jwt = require("jsonwebtoken");

function createAuthMiddleware({
    getSecret = () => process.env.JWT_SECRET,
    isUserActive = async () => true,
    logger = console
} = {}) {
    return (req, res, next) => {
        const authHeader = req.headers.authorization;

        if (typeof authHeader !== "string") {
            return res.status(401).json({
                message: "Authorization token is required"
            });
        }

        const bearerMatch = authHeader.match(/^Bearer\s+(\S+)$/i);
        if (!bearerMatch) {
            return res.status(401).json({
                message: "Authorization header must use the Bearer scheme"
            });
        }

        const secret = getSecret();
        if (!secret) {
            logger.error("JWT_SECRET is not configured");
            return res.status(500).json({
                message: "Authentication is not configured"
            });
        }

        jwt.verify(
            bearerMatch[1],
            secret,
            async (err, decoded) => {
                const userId = decoded && Number(decoded.id);
                if (err || !Number.isSafeInteger(userId) || userId <= 0 ||
                    typeof decoded.role !== "string") {
                    return res.status(401).json({
                        message: "Invalid or expired token"
                    });
                }

                let active;
                try {
                    active = await isUserActive(userId);
                } catch (error) {
                    logger.error("Could not verify account status", error);
                    return res.status(503).json({
                        message: "Authentication is temporarily unavailable"
                    });
                }
                if (!active) {
                    return res.status(401).json({
                        message: "Account is unavailable"
                    });
                }

                req.user = {
                    id: userId,
                    role: decoded.role
                };

                next();
            }
        );
    };
}

const authMiddleware = createAuthMiddleware({
    isUserActive: async (userId) => {
        const [rows] = await require("../config/db").promise().query(
            "SELECT id FROM users WHERE id = ? AND account_deleted_at IS NULL",
            [userId]
        );
        return rows.length === 1;
    }
});
module.exports = authMiddleware;
module.exports.createAuthMiddleware = createAuthMiddleware;