const db = require("../config/db").promise();


// Add Food To Wishlist
const addToWishlist = async (
    userId,
    foodId
) => {
    const [result] = await db.query(
        `INSERT INTO wishlist
        (user_id, food_id)
        VALUES (?, ?)`,
        [
            userId,
            foodId
        ]
    );

    return result;
};


// Get User Wishlist
const getWishlistByUserId = async (userId) => {
    const [rows] = await db.query(
        `SELECT
            wishlist.id,
            wishlist.food_id,
            foods.name,
            foods.description,
            foods.price,
            foods.image,
            foods.is_available,
            restaurants.id AS restaurant_id,
            restaurants.name AS restaurant_name
        FROM wishlist
        JOIN foods
            ON wishlist.food_id = foods.id
        JOIN restaurants
            ON foods.restaurant_id = restaurants.id
        WHERE wishlist.user_id = ?
        ORDER BY wishlist.id DESC`,
        [userId]
    );

    return rows;
};


// Get Single Wishlist Item
const getWishlistById = async (
    id,
    userId
) => {
    const [rows] = await db.query(
        `SELECT
            wishlist.*,
            foods.name,
            foods.description,
            foods.price,
            foods.image
        FROM wishlist
        JOIN foods
            ON wishlist.food_id = foods.id
        WHERE wishlist.id = ?
        AND wishlist.user_id = ?`,
        [
            id,
            userId
        ]
    );

    return rows[0];
};


// Remove Wishlist Item By ID
const removeFromWishlist = async (
    id,
    userId
) => {
    const [result] = await db.query(
        `DELETE FROM wishlist
         WHERE id = ?
         AND user_id = ?`,
        [
            id,
            userId
        ]
    );

    return result;
};


// Remove Food From Wishlist
const removeFoodFromWishlist = async (
    foodId,
    userId
) => {
    const [result] = await db.query(
        `DELETE FROM wishlist
         WHERE food_id = ?
         AND user_id = ?`,
        [
            foodId,
            userId
        ]
    );

    return result;
};


// Clear Wishlist
const clearWishlist = async (userId) => {
    const [result] = await db.query(
        `DELETE FROM wishlist
         WHERE user_id = ?`,
        [userId]
    );

    return result;
};


// Check Food In Wishlist
const checkWishlist = async (
    userId,
    foodId
) => {
    const [rows] = await db.query(
        `SELECT *
         FROM wishlist
         WHERE user_id = ?
         AND food_id = ?`,
        [
            userId,
            foodId
        ]
    );

    return rows[0];
};


module.exports = {
    addToWishlist,
    getWishlistByUserId,
    getWishlistById,
    removeFromWishlist,
    removeFoodFromWishlist,
    clearWishlist,
    checkWishlist
};