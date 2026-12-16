const db = require("../config/db");
const { logDatabaseError } = require("../utils/response");
const { parsePositiveInteger } = require("../utils/inputValidation");

// Add Food To Wishlist
const addToWishlist = (req, res) => {
    const userId = req.user.id;
    const food_id = parsePositiveInteger(req.body && req.body.food_id);

    if (!food_id) {
        return res.status(400).json({
            message: "food_id is required"
        });
    }

    // Check food exists
    const foodSql = `
        SELECT id
        FROM foods
        WHERE id = ?
    `;

    db.query(foodSql, [food_id], (err, foodResult) => {
        if (err) {
            return res.status(500).json({
                message: "Failed to check food",
                error: logDatabaseError(err)
            });
        }

        if (foodResult.length === 0) {
            return res.status(404).json({
                message: "Food not found"
            });
        }

        // Check already in wishlist
        const checkSql = `
            SELECT id
            FROM wishlist
            WHERE user_id = ? AND food_id = ?
        `;

        db.query(
            checkSql,
            [userId, food_id],
            (err, result) => {
                if (err) {
                    return res.status(500).json({
                        message: "Failed to check wishlist",
                        error: logDatabaseError(err)
                    });
                }

                if (result.length > 0) {
                    return res.status(200).json({
                        success: true,
                        message: "Food is already in wishlist",
                        wishlist_id: result[0].id,
                        already_exists: true
                    });
                }

                const insertSql = `
                    INSERT INTO wishlist
                    (user_id, food_id)
                    VALUES (?, ?)
                    ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)
                `;

                db.query(
                    insertSql,
                    [userId, food_id],
                    (err, result) => {
                        if (err && err.code === "ER_DUP_ENTRY") {
                            return res.status(200).json({
                                success: true,
                                message: "Food is already in wishlist",
                                already_exists: true
                            });
                        }
                        if (err) {
                            return res.status(500).json({
                                message: "Failed to add wishlist",
                                error: logDatabaseError(err)
                            });
                        }

                        res.status(result.affectedRows === 1 ? 201 : 200).json({
                            success: true,
                            message: "Food added to wishlist",
                            wishlist_id: result.insertId,
                            already_exists: result.affectedRows !== 1
                        });
                    }
                );
            }
        );
    });
};


// Get My Wishlist
const getWishlist = (req, res) => {
    const userId = req.user.id;

    const sql = `
        SELECT
            w.id AS wishlist_id,
            f.id AS food_id,
            f.name,
            f.description,
            f.price,
            f.image,
            f.is_available,
            r.id AS restaurant_id,
            r.name AS restaurant_name
        FROM wishlist w
        JOIN foods f ON w.food_id = f.id
        JOIN restaurants r ON f.restaurant_id = r.id
        WHERE w.user_id = ?
        ORDER BY w.id DESC
    `;

    db.query(sql, [userId], (err, result) => {
        if (err) {
            return res.status(500).json({
                message: "Failed to get wishlist",
                error: logDatabaseError(err)
            });
        }

        res.json({
            message: "Wishlist fetched successfully",
            wishlist: result
        });
    });
};


// Get Wishlist Item By ID
const getWishlistById = (req, res) => {
    const userId = req.user.id;
    const wishlistId = req.params.id;

    const sql = `
        SELECT
            w.id AS wishlist_id,
            f.id AS food_id,
            f.name,
            f.description,
            f.price,
            f.image,
            f.is_available,
            r.id AS restaurant_id,
            r.name AS restaurant_name
        FROM wishlist w
        JOIN foods f ON w.food_id = f.id
        JOIN restaurants r ON f.restaurant_id = r.id
        WHERE w.id = ? AND w.user_id = ?
    `;

    db.query(
        sql,
        [wishlistId, userId],
        (err, result) => {
            if (err) {
                return res.status(500).json({
                    message: "Failed to get wishlist item",
                    error: logDatabaseError(err)
                });
            }

            if (result.length === 0) {
                return res.status(404).json({
                    message: "Wishlist item not found"
                });
            }

            res.json({
                message: "Wishlist item fetched successfully",
                wishlist: result[0]
            });
        }
    );
};


// Remove From Wishlist
const removeFromWishlist = (req, res) => {
    const userId = req.user.id;
    const wishlistId = req.params.id;

    const sql = `
        DELETE FROM wishlist
        WHERE id = ? AND user_id = ?
    `;

    db.query(
        sql,
        [wishlistId, userId],
        (err, result) => {
            if (err) {
                return res.status(500).json({
                    message: "Failed to remove wishlist item",
                    error: logDatabaseError(err)
                });
            }

            if (result.affectedRows === 0) {
                return res.status(404).json({
                    message: "Wishlist item not found"
                });
            }

            res.json({
                message: "Food removed from wishlist"
            });
        }
    );
};


// Remove Food By Food ID
const removeFoodFromWishlist = (req, res) => {
    const userId = req.user.id;
    const foodId = req.params.foodId;

    const sql = `
        DELETE FROM wishlist
        WHERE user_id = ? AND food_id = ?
    `;

    db.query(
        sql,
        [userId, foodId],
        (err, result) => {
            if (err) {
                return res.status(500).json({
                    message: "Failed to remove food",
                    error: logDatabaseError(err)
                });
            }

            if (result.affectedRows === 0) {
                return res.status(404).json({
                    message: "Food not found in wishlist"
                });
            }

            res.json({
                message: "Food removed from wishlist"
            });
        }
    );
};


// Clear Wishlist
const clearWishlist = (req, res) => {
    const userId = req.user.id;

    const sql = `
        DELETE FROM wishlist
        WHERE user_id = ?
    `;

    db.query(sql, [userId], (err, result) => {
        if (err) {
            return res.status(500).json({
                message: "Failed to clear wishlist",
                error: logDatabaseError(err)
            });
        }

        res.json({
            message: "Wishlist cleared successfully"
        });
    });
};


module.exports = {
    addToWishlist,
    getWishlist,
    getWishlistById,
    removeFromWishlist,
    removeFoodFromWishlist,
    clearWishlist
};