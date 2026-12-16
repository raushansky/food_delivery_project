const db = require("../config/db").promise();


// Add Review
const addReview = async (
    userId,
    restaurantId,
    foodId,
    rating,
    comment
) => {
    const [result] = await db.query(
        `INSERT INTO reviews
        (user_id, restaurant_id, food_id, rating, comment)
        VALUES (?, ?, ?, ?, ?)`,
        [
            userId,
            restaurantId,
            foodId,
            rating,
            comment
        ]
    );

    return result;
};


// Get Restaurant Reviews
const getRestaurantReviews = async (restaurantId) => {
    const [rows] = await db.query(
        `SELECT
            reviews.*,
            users.name AS user_name
        FROM reviews
        JOIN users
            ON reviews.user_id = users.id
        WHERE reviews.restaurant_id = ?
        ORDER BY reviews.id DESC`,
        [restaurantId]
    );

    return rows;
};


// Get Food Reviews
const getFoodReviews = async (foodId) => {
    const [rows] = await db.query(
        `SELECT
            reviews.*,
            users.name AS user_name
        FROM reviews
        JOIN users
            ON reviews.user_id = users.id
        WHERE reviews.food_id = ?
        ORDER BY reviews.id DESC`,
        [foodId]
    );

    return rows;
};


// Get My Reviews
const getMyReviews = async (userId) => {
    const [rows] = await db.query(
        `SELECT
            reviews.*,
            restaurants.name AS restaurant_name,
            foods.name AS food_name
        FROM reviews
        LEFT JOIN restaurants
            ON reviews.restaurant_id = restaurants.id
        LEFT JOIN foods
            ON reviews.food_id = foods.id
        WHERE reviews.user_id = ?
        ORDER BY reviews.id DESC`,
        [userId]
    );

    return rows;
};


// Get Review By ID
const getReviewById = async (id, userId) => {
    const [rows] = await db.query(
        `SELECT *
         FROM reviews
         WHERE id = ?
         AND user_id = ?`,
        [
            id,
            userId
        ]
    );

    return rows[0];
};


// Update Review
const updateReview = async (
    id,
    userId,
    rating,
    comment
) => {
    const [result] = await db.query(
        `UPDATE reviews
         SET rating = ?,
             comment = ?
         WHERE id = ?
         AND user_id = ?`,
        [
            rating,
            comment,
            id,
            userId
        ]
    );

    return result;
};


// Delete Review
const deleteReview = async (
    id,
    userId
) => {
    const [result] = await db.query(
        `DELETE FROM reviews
         WHERE id = ?
         AND user_id = ?`,
        [
            id,
            userId
        ]
    );

    return result;
};


// Get Restaurant Average Rating
const getRestaurantRating = async (restaurantId) => {
    const [rows] = await db.query(
        `SELECT
            COUNT(*) AS total_reviews,
            ROUND(AVG(rating), 1) AS average_rating
        FROM reviews
        WHERE restaurant_id = ?`,
        [restaurantId]
    );

    return rows[0];
};


module.exports = {
    addReview,
    getRestaurantReviews,
    getFoodReviews,
    getMyReviews,
    getReviewById,
    updateReview,
    deleteReview,
    getRestaurantRating
};