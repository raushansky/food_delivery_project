const db = require("../config/db").promise();


// Add Food To Cart
const addToCart = async (userId, foodId, quantity) => {
    const [result] = await db.query(
        `INSERT INTO cart
        (user_id, food_id, quantity)
        VALUES (?, ?, ?)
        ON DUPLICATE KEY UPDATE
        quantity = quantity + VALUES(quantity)`,
        [userId, foodId, quantity]
    );

    return result;
};


// Get User Cart
const getCartByUserId = async (userId) => {
    const [rows] = await db.query(
        `SELECT
            cart.id,
            cart.food_id,
            cart.quantity,
            foods.name,
            foods.description,
            foods.price,
            foods.image,
            foods.is_available,
            (foods.price * cart.quantity) AS item_total
        FROM cart
        JOIN foods ON cart.food_id = foods.id
        WHERE cart.user_id = ?
        ORDER BY cart.id DESC`,
        [userId]
    );

    return rows;
};


// Get Cart Item By ID
const getCartItemById = async (id, userId) => {
    const [rows] = await db.query(
        `SELECT *
         FROM cart
         WHERE id = ? AND user_id = ?`,
        [id, userId]
    );

    return rows[0];
};


// Update Cart Quantity
const updateCartQuantity = async (id, userId, quantity) => {
    const [result] = await db.query(
        `UPDATE cart
         SET quantity = ?
         WHERE id = ? AND user_id = ?`,
        [quantity, id, userId]
    );

    return result;
};


// Remove Cart Item
const removeFromCart = async (id, userId) => {
    const [result] = await db.query(
        `DELETE FROM cart
         WHERE id = ? AND user_id = ?`,
        [id, userId]
    );

    return result;
};


// Clear User Cart
const clearCart = async (userId) => {
    const [result] = await db.query(
        `DELETE FROM cart
         WHERE user_id = ?`,
        [userId]
    );

    return result;
};


module.exports = {
    addToCart,
    getCartByUserId,
    getCartItemById,
    updateCartQuantity,
    removeFromCart,
    clearCart
};