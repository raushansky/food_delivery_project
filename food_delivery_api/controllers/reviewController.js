const db = require("../config/db").promise();
const { parsePositiveInteger, parseRating } =
    require("../utils/inputValidation");

function reviewError(message, status = 400) {
    return Object.assign(new Error(message), { status });
}

function parsePage(query = {}) {
    const limit = query.limit === undefined ? 20 : Number(query.limit);
    const page = query.page === undefined ? 1 : Number(query.page);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 ||
        !Number.isSafeInteger(page) || page < 1 || page > 1000000) {
        throw reviewError("page must be positive and limit must be 1 to 100");
    }
    return { limit, page, offset: (page - 1) * limit };
}

function validateComment(comment) {
    if (comment === undefined || comment === null) {
        return null;
    }
    if (typeof comment !== "string" || comment.length > 2000) {
        throw reviewError("comment must be a string no longer than 2000 characters");
    }
    return comment.trim() || null;
}

function createReviewController({ database = db, logger = console } = {}) {
    function sendFailure(res, error, operation) {
        if (error.status && error.status < 500) {
            return res.status(error.status).json({
                success: false,
                message: error.message
            });
        }
        logger.error(`${operation} failed:`, error);
        return res.status(500).json({
            success: false,
            message: "Could not process review request"
        });
    }

    async function addReview(req, res) {
        const body = req.body || {};
        const userId = parsePositiveInteger(req.user && req.user.id);
        const orderId = parsePositiveInteger(body.order_id);
        const restaurantId = body.restaurant_id === undefined ||
            body.restaurant_id === null
            ? null
            : parsePositiveInteger(body.restaurant_id);
        const foodId = body.food_id === undefined || body.food_id === null
            ? null
            : parsePositiveInteger(body.food_id);
        const rating = parseRating(body.rating);
        if (!userId || !orderId || !rating ||
            (body.restaurant_id !== undefined &&
                body.restaurant_id !== null && !restaurantId) ||
            (body.food_id !== undefined &&
                body.food_id !== null && !foodId) ||
            (!restaurantId && !foodId)) {
            return res.status(400).json({
                success: false,
                message: "A valid delivered order, target ID, and rating from 1 to 5 are required"
            });
        }
        let comment;
        try {
            comment = validateComment(body.comment);
        } catch (error) {
            return sendFailure(res, error, "Validate review");
        }
        let connection;
        let started = false;
        try {
            connection = await database.getConnection();
            await connection.beginTransaction();
            started = true;
            const filters = [
                "orders.id = ?",
                "orders.user_id = ?",
                "restaurant_suborders.status = 'Delivered'"
            ];
            const values = [orderId, userId];
            if (restaurantId) {
                filters.push("restaurant_suborders.restaurant_id = ?");
                values.push(restaurantId);
            }
            if (foodId) {
                filters.push("order_items.id IS NOT NULL");
            }
            const [eligible] = await connection.query(
                `SELECT restaurant_suborders.id AS restaurant_suborder_id,
                        restaurant_suborders.restaurant_id,
                        order_items.id AS order_item_id
                 FROM restaurant_suborders
                 INNER JOIN orders
                    ON orders.id = restaurant_suborders.parent_order_id
                 LEFT JOIN order_items
                    ON order_items.order_id = orders.id
                   AND order_items.restaurant_id = restaurant_suborders.restaurant_id
                   AND order_items.food_id = ?
                 WHERE ${filters.join(" AND ")}
                 ORDER BY restaurant_suborders.id
                 LIMIT 1
                 FOR UPDATE`,
                [foodId, ...values]
            );
            if (!eligible.length) {
                throw reviewError(
                    "Reviews are allowed only for a restaurant sub-order delivered to this customer",
                    403
                );
            }
            const verified = eligible[0];
            if (foodId && !verified.order_item_id) {
                throw reviewError("The food was not included in this delivered order", 403);
            }
            const [result] = await connection.query(
                `INSERT INTO reviews
                    (user_id, restaurant_id, food_id, rating, comment, order_id,
                     restaurant_suborder_id, order_item_id, is_verified_purchase)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
                [
                    userId,
                    restaurantId || verified.restaurant_id,
                    foodId,
                    rating,
                    comment,
                    orderId,
                    verified.restaurant_suborder_id,
                    foodId ? verified.order_item_id : null
                ]
            );
            await connection.commit();
            started = false;
            return res.status(201).json({
                success: true,
                message: "Verified purchase review added successfully",
                review_id: result.insertId,
                order_id: orderId
            });
        } catch (error) {
            if (started && connection) {
                await connection.rollback();
            }
            if (error.code === "ER_DUP_ENTRY") {
                return res.status(409).json({
                    success: false,
                    message: "A review for this order and target already exists"
                });
            }
            return sendFailure(res, error, "Add review");
        } finally {
            if (connection) {
                connection.release();
            }
        }
    }

    async function listReviews(req, res, column, rawId) {
        const id = parsePositiveInteger(rawId);
        if (!id) {
            return res.status(400).json({
                success: false,
                message: "A valid review target ID is required"
            });
        }
        let page;
        try {
            page = parsePage(req.query);
        } catch (error) {
            return sendFailure(res, error, "Validate review pagination");
        }
        try {
            const [reviews] = await database.query(
                `SELECT reviews.id, reviews.rating, reviews.comment,
                        reviews.created_at, users.id AS user_id,
                        users.name AS user_name
                 FROM reviews
                 INNER JOIN users ON users.id = reviews.user_id
                 WHERE reviews.is_verified_purchase = 1
                   AND reviews.${column} = ?
                 ORDER BY reviews.id DESC
                 LIMIT ? OFFSET ?`,
                [id, page.limit, page.offset]
            );
            const [counts] = await database.query(
                `SELECT COUNT(*) AS total_count,
                        ROUND(AVG(rating), 1) AS average_rating
                 FROM reviews
                 WHERE is_verified_purchase = 1 AND ${column} = ?`,
                [id]
            );
            return res.status(200).json({
                success: true,
                count: reviews.length,
                total_count: Number(counts[0].total_count),
                average_rating: counts[0].average_rating === null
                    ? null
                    : Number(counts[0].average_rating),
                reviews
            });
        } catch (error) {
            return sendFailure(res, error, "List reviews");
        }
    }

    function getRestaurantReviews(req, res) {
        return listReviews(req, res, "restaurant_id", req.params.restaurantId);
    }

    function getFoodReviews(req, res) {
        return listReviews(req, res, "food_id", req.params.foodId);
    }

    async function getMyReviews(req, res) {
        try {
            const [reviews] = await database.query(
                `SELECT reviews.id, reviews.restaurant_id, reviews.food_id,
                        reviews.order_id, reviews.rating, reviews.comment,
                        reviews.created_at, restaurants.name AS restaurant_name,
                        foods.name AS food_name
                 FROM reviews
                 LEFT JOIN restaurants
                    ON restaurants.id = reviews.restaurant_id
                 LEFT JOIN foods ON foods.id = reviews.food_id
                 WHERE reviews.user_id = ?
                   AND reviews.is_verified_purchase = 1
                 ORDER BY reviews.id DESC`,
                [req.user.id]
            );
            return res.status(200).json({
                success: true,
                count: reviews.length,
                reviews
            });
        } catch (error) {
            return sendFailure(res, error, "Get customer reviews");
        }
    }

    async function updateReview(req, res) {
        const reviewId = parsePositiveInteger(req.params.id);
        const rating = parseRating(req.body && req.body.rating);
        if (!reviewId || !rating) {
            return res.status(400).json({
                success: false,
                message: "A valid review ID and rating from 1 to 5 are required"
            });
        }
        let comment;
        try {
            comment = validateComment(req.body.comment);
        } catch (error) {
            return sendFailure(res, error, "Validate review");
        }
        try {
            const [result] = await database.query(
                `UPDATE reviews
                 SET rating = ?, comment = ?
                 WHERE id = ? AND user_id = ? AND is_verified_purchase = 1`,
                [rating, comment, reviewId, req.user.id]
            );
            if (!result.affectedRows) {
                return res.status(404).json({
                    success: false,
                    message: "Verified review not found"
                });
            }
            return res.status(200).json({
                success: true,
                message: "Review updated successfully"
            });
        } catch (error) {
            return sendFailure(res, error, "Update review");
        }
    }

    async function deleteReview(req, res) {
        const reviewId = parsePositiveInteger(req.params.id);
        if (!reviewId) {
            return res.status(400).json({
                success: false,
                message: "A valid review ID is required"
            });
        }
        try {
            const [result] = await database.query(
                `DELETE FROM reviews
                 WHERE id = ? AND user_id = ? AND is_verified_purchase = 1`,
                [reviewId, req.user.id]
            );
            if (!result.affectedRows) {
                return res.status(404).json({
                    success: false,
                    message: "Verified review not found"
                });
            }
            return res.status(200).json({
                success: true,
                message: "Review deleted successfully"
            });
        } catch (error) {
            return sendFailure(res, error, "Delete review");
        }
    }

    async function getRating(req, res, column, rawId) {
        const id = parsePositiveInteger(rawId);
        if (!id) {
            return res.status(400).json({
                success: false,
                message: "A valid review target ID is required"
            });
        }
        try {
            const [rows] = await database.query(
                `SELECT COUNT(*) AS total_reviews,
                        ROUND(AVG(rating), 1) AS average_rating
                 FROM reviews
                 WHERE is_verified_purchase = 1 AND ${column} = ?`,
                [id]
            );
            return res.status(200).json({
                success: true,
                rating: {
                    total_reviews: Number(rows[0].total_reviews),
                    average_rating: rows[0].average_rating === null
                        ? null
                        : Number(rows[0].average_rating)
                }
            });
        } catch (error) {
            return sendFailure(res, error, "Get review rating");
        }
    }

    function getRestaurantRating(req, res) {
        return getRating(req, res, "restaurant_id", req.params.restaurantId);
    }

    function getFoodRating(req, res) {
        return getRating(req, res, "food_id", req.params.foodId);
    }

    return {
        addReview,
        deleteReview,
        getFoodRating,
        getFoodReviews,
        getMyReviews,
        getRestaurantRating,
        getRestaurantReviews,
        updateReview
    };
}

const controller = createReviewController();
module.exports = {
    ...controller,
    createReviewController
};
