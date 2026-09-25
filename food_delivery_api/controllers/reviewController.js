const db = require("../config/db");

// Add Review
const addReview = (req, res) => {
    const userId = req.user.id;

    const {
        restaurant_id,
        food_id,
        rating,
        comment
    } = req.body;

    if (!rating) {
        return res.status(400).json({
            message: "rating is required"
        });
    }

    if (rating < 1 || rating > 5) {
        return res.status(400).json({
            message: "Rating must be between 1 and 5"
        });
    }

    if (!restaurant_id && !food_id) {
        return res.status(400).json({
            message: "restaurant_id or food_id is required"
        });
    }

    const sql = `
        INSERT INTO reviews
        (user_id, restaurant_id, food_id, rating, comment)
        VALUES (?, ?, ?, ?, ?)
    `;

    db.query(
        sql,
        [
            userId,
            restaurant_id || null,
            food_id || null,
            rating,
            comment || null
        ],
        (err, result) => {
            if (err) {
                return res.status(500).json({
                    message: "Review add failed",
                    error: err
                });
            }

            res.status(201).json({
                message: "Review added successfully",
                review_id: result.insertId
            });
        }
    );
};


// Get Restaurant Reviews
const getRestaurantReviews = (req, res) => {
    const restaurantId = req.params.restaurantId;

    const sql = `
        SELECT
            r.id,
            r.rating,
            r.comment,
            r.created_at,
            u.id AS user_id,
            u.name AS user_name
        FROM reviews r
        JOIN users u ON r.user_id = u.id
        WHERE r.restaurant_id = ?
        ORDER BY r.id DESC
    `;

    db.query(sql, [restaurantId], (err, result) => {
        if (err) {
            return res.status(500).json({
                message: "Failed to get reviews",
                error: err
            });
        }

        res.json({
            message: "Restaurant reviews fetched successfully",
            reviews: result
        });
    });
};


// Get Food Reviews
const getFoodReviews = (req, res) => {
    const foodId = req.params.foodId;

    const sql = `
        SELECT
            r.id,
            r.rating,
            r.comment,
            r.created_at,
            u.id AS user_id,
            u.name AS user_name
        FROM reviews r
        JOIN users u ON r.user_id = u.id
        WHERE r.food_id = ?
        ORDER BY r.id DESC
    `;

    db.query(sql, [foodId], (err, result) => {
        if (err) {
            return res.status(500).json({
                message: "Failed to get reviews",
                error: err
            });
        }

        res.json({
            message: "Food reviews fetched successfully",
            reviews: result
        });
    });
};


// Get My Reviews
const getMyReviews = (req, res) => {
    const userId = req.user.id;

    const sql = `
        SELECT *
        FROM reviews
        WHERE user_id = ?
        ORDER BY id DESC
    `;

    db.query(sql, [userId], (err, result) => {
        if (err) {
            return res.status(500).json({
                message: "Failed to get your reviews",
                error: err
            });
        }

        res.json({
            message: "Your reviews fetched successfully",
            reviews: result
        });
    });
};


// Update Review
const updateReview = (req, res) => {
    const userId = req.user.id;
    const reviewId = req.params.id;

    const {
        rating,
        comment
    } = req.body;

    if (!rating) {
        return res.status(400).json({
            message: "rating is required"
        });
    }

    if (rating < 1 || rating > 5) {
        return res.status(400).json({
            message: "Rating must be between 1 and 5"
        });
    }

    const sql = `
        UPDATE reviews
        SET rating = ?, comment = ?
        WHERE id = ? AND user_id = ?
    `;

    db.query(
        sql,
        [
            rating,
            comment || null,
            reviewId,
            userId
        ],
        (err, result) => {
            if (err) {
                return res.status(500).json({
                    message: "Review update failed",
                    error: err
                });
            }

            if (result.affectedRows === 0) {
                return res.status(404).json({
                    message: "Review not found"
                });
            }

            res.json({
                message: "Review updated successfully"
            });
        }
    );
};


// Delete Review
const deleteReview = (req, res) => {
    const userId = req.user.id;
    const reviewId = req.params.id;

    const sql = `
        DELETE FROM reviews
        WHERE id = ? AND user_id = ?
    `;

    db.query(
        sql,
        [reviewId, userId],
        (err, result) => {
            if (err) {
                return res.status(500).json({
                    message: "Review delete failed",
                    error: err
                });
            }

            if (result.affectedRows === 0) {
                return res.status(404).json({
                    message: "Review not found"
                });
            }

            res.json({
                message: "Review deleted successfully"
            });
        }
    );
};


// Get Restaurant Average Rating
const getRestaurantRating = (req, res) => {
    const restaurantId = req.params.restaurantId;

    const sql = `
        SELECT
            COUNT(*) AS total_reviews,
            ROUND(AVG(rating), 1) AS average_rating
        FROM reviews
        WHERE restaurant_id = ?
    `;

    db.query(sql, [restaurantId], (err, result) => {
        if (err) {
            return res.status(500).json({
                message: "Failed to get rating",
                error: err
            });
        }

        res.json({
            message: "Restaurant rating fetched successfully",
            rating: result[0]
        });
    });
};


module.exports = {
    addReview,
    getRestaurantReviews,
    getFoodReviews,
    getMyReviews,
    updateReview,
    deleteReview,
    getRestaurantRating
};