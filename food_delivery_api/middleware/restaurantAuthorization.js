const fs = require("fs");

function createRestaurantAuthorization({
    getDb = () => require("../config/db").promise(),
    logger = console
} = {}) {
    function removeUploadedFiles(req) {
        const files = req.files
            ? Object.values(req.files).flat()
            : (req.file ? [req.file] : []);
        files.forEach((file) => {
            if (!file.path) {
                return;
            }
            fs.unlink(file.path, (error) => {
                if (error && error.code !== "ENOENT") {
                    logger.error("Could not remove unauthorized upload:", error);
                }
            });
        });
    }

    async function authorizeRestaurant(req, res, next, restaurantId) {
        const normalizedRestaurantId = Number(restaurantId);
        const userId = Number(req.user && req.user.id);

        if (!Number.isSafeInteger(normalizedRestaurantId) ||
            normalizedRestaurantId <= 0) {
            removeUploadedFiles(req);
            return res.status(400).json({
                success: false,
                message: "A valid restaurant ID is required"
            });
        }
        if (!Number.isSafeInteger(userId) || userId <= 0) {
            removeUploadedFiles(req);
            return res.status(401).json({
                success: false,
                message: "Authentication is required"
            });
        }

        if (req.user.role === "admin") {
            req.authorizedRestaurantId = normalizedRestaurantId;
            req.restaurantAccess = {
                restaurantId: normalizedRestaurantId,
                role: "ADMIN",
                isAdmin: true
            };
            return next();
        }

        try {
            const [rows] = await getDb().query(
                `SELECT access_role
                 FROM restaurant_users
                 WHERE user_id = ?
                   AND restaurant_id = ?
                   AND is_active = TRUE
                 LIMIT 1`,
                [userId, normalizedRestaurantId]
            );

            if (rows.length === 0) {
                removeUploadedFiles(req);
                return res.status(403).json({
                    success: false,
                    message: "You do not have active access to this restaurant"
                });
            }

            req.authorizedRestaurantId = normalizedRestaurantId;
            req.restaurantAccess = {
                restaurantId: normalizedRestaurantId,
                role: rows[0].access_role,
                isAdmin: false
            };
            return next();
        } catch (error) {
            removeUploadedFiles(req);
            logger.error("Restaurant authorization lookup failed:", error);
            return res.status(500).json({
                success: false,
                message: "Could not verify restaurant access"
            });
        }
    }

    async function requireRestaurantAccess(req, res, next) {
        const restaurantId = req.params.restaurantId ||
            req.params.id ||
            (req.body && (req.body.restaurant_id || req.body.restaurantId));

        return authorizeRestaurant(req, res, next, restaurantId);
    }

    async function requireFoodRestaurantAccess(req, res, next) {
        const foodId = Number(req.params.id);
        if (!Number.isSafeInteger(foodId) || foodId <= 0) {
            return res.status(400).json({
                success: false,
                message: "A valid food ID is required"
            });
        }

        try {
            const [rows] = await getDb().query(
                "SELECT restaurant_id FROM foods WHERE id = ?",
                [foodId]
            );
            if (rows.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: "Food not found"
                });
            }

            return authorizeRestaurant(
                req,
                res,
                next,
                rows[0].restaurant_id
            );
        } catch (error) {
            logger.error("Food restaurant lookup failed:", error);
            return res.status(500).json({
                success: false,
                message: "Could not verify food ownership"
            });
        }
    }

    return {
        requireRestaurantAccess,
        requireFoodRestaurantAccess
    };
}

const defaultAuthorization = createRestaurantAuthorization();

module.exports = {
    ...defaultAuthorization,
    createRestaurantAuthorization
};
