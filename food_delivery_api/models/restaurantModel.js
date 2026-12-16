const db = require("../config/db").promise();


// Add Restaurant
const addRestaurant = async (
    name,
    description,
    cuisine,
    address,
    city,
    phone,
    image
) => {
    const [result] = await db.query(
        `INSERT INTO restaurants
        (name, description, cuisine, address, city, phone, image)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
            name,
            description,
            cuisine,
            address,
            city,
            phone,
            image
        ]
    );

    return result;
};


// Get All Restaurants
const getRestaurants = async () => {
    const [rows] = await db.query(
        `SELECT *
         FROM restaurants
         ORDER BY id DESC`
    );

    return rows;
};


// Get Restaurant By ID
const getRestaurantById = async (id) => {
    const [rows] = await db.query(
        `SELECT *
         FROM restaurants
         WHERE id = ?`,
        [id]
    );

    return rows[0];
};


// Update Restaurant
const updateRestaurant = async (
    id,
    name,
    description,
    cuisine,
    address,
    city,
    phone,
    image,
    rating,
    isOpen
) => {
    const [result] = await db.query(
        `UPDATE restaurants
         SET name = ?,
             description = ?,
             cuisine = ?,
             address = ?,
             city = ?,
             phone = ?,
             image = ?,
             rating = ?,
             is_open = ?
         WHERE id = ?`,
        [
            name,
            description,
            cuisine,
            address,
            city,
            phone,
            image,
            rating,
            isOpen,
            id
        ]
    );

    return result;
};


// Delete Restaurant
const deleteRestaurant = async (id) => {
    const [result] = await db.query(
        `DELETE FROM restaurants
         WHERE id = ?`,
        [id]
    );

    return result;
};


// Search Restaurant
const searchRestaurant = async (keyword) => {
    const [rows] = await db.query(
        `SELECT *
         FROM restaurants
         WHERE name LIKE ?
            OR cuisine LIKE ?
            OR description LIKE ?
            OR city LIKE ?
         ORDER BY id DESC`,
        [
            `%${keyword}%`,
            `%${keyword}%`,
            `%${keyword}%`,
            `%${keyword}%`
        ]
    );

    return rows;
};


// Get Open Restaurants
const getOpenRestaurants = async () => {
    const [rows] = await db.query(
        `SELECT *
         FROM restaurants
         WHERE is_open = TRUE
         ORDER BY rating DESC, id DESC`
    );

    return rows;
};


module.exports = {
    addRestaurant,
    getRestaurants,
    getRestaurantById,
    updateRestaurant,
    deleteRestaurant,
    searchRestaurant,
    getOpenRestaurants
};