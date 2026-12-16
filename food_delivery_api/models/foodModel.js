const db = require("../config/db").promise();


// Add Food
const addFood = async (
    restaurantId,
    categoryId,
    name,
    description,
    price,
    image,
    isAvailable
) => {
    const [result] = await db.query(
        `INSERT INTO foods
        (restaurant_id, category_id, name, description, price, image, is_available)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
            restaurantId,
            categoryId,
            name,
            description,
            price,
            image,
            isAvailable
        ]
    );

    return result;
};


// Get All Foods
const getFoods = async () => {
    const [rows] = await db.query(
        `SELECT
            foods.*,
            restaurants.name AS restaurant_name,
            categories.name AS category_name
        FROM foods
        JOIN restaurants ON foods.restaurant_id = restaurants.id
        JOIN categories ON foods.category_id = categories.id
        ORDER BY foods.id DESC`
    );

    return rows;
};


// Get Food By ID
const getFoodById = async (id) => {
    const [rows] = await db.query(
        `SELECT
            foods.*,
            restaurants.name AS restaurant_name,
            categories.name AS category_name
        FROM foods
        JOIN restaurants ON foods.restaurant_id = restaurants.id
        JOIN categories ON foods.category_id = categories.id
        WHERE foods.id = ?`,
        [id]
    );

    return rows[0];
};


// Get Foods By Restaurant
const getFoodsByRestaurant = async (restaurantId) => {
    const [rows] = await db.query(
        `SELECT *
         FROM foods
         WHERE restaurant_id = ?
         ORDER BY id DESC`,
        [restaurantId]
    );

    return rows;
};


// Get Foods By Category
const getFoodsByCategory = async (categoryId) => {
    const [rows] = await db.query(
        `SELECT *
         FROM foods
         WHERE category_id = ?
         ORDER BY id DESC`,
        [categoryId]
    );

    return rows;
};


// Search Food
const searchFood = async (keyword) => {
    const [rows] = await db.query(
        `SELECT
            foods.*,
            restaurants.name AS restaurant_name,
            categories.name AS category_name
        FROM foods
        JOIN restaurants ON foods.restaurant_id = restaurants.id
        JOIN categories ON foods.category_id = categories.id
        WHERE foods.name LIKE ?
           OR foods.description LIKE ?
        ORDER BY foods.id DESC`,
        [`%${keyword}%`, `%${keyword}%`]
    );

    return rows;
};


// Update Food
const updateFood = async (
    id,
    restaurantId,
    categoryId,
    name,
    description,
    price,
    image,
    isAvailable
) => {
    const [result] = await db.query(
        `UPDATE foods
         SET restaurant_id = ?,
             category_id = ?,
             name = ?,
             description = ?,
             price = ?,
             image = ?,
             is_available = ?
         WHERE id = ?`,
        [
            restaurantId,
            categoryId,
            name,
            description,
            price,
            image,
            isAvailable,
            id
        ]
    );

    return result;
};


// Delete Food
const deleteFood = async (id) => {
    const [result] = await db.query(
        `DELETE FROM foods
         WHERE id = ?`,
        [id]
    );

    return result;
};


module.exports = {
    addFood,
    getFoods,
    getFoodById,
    getFoodsByRestaurant,
    getFoodsByCategory,
    searchFood,
    updateFood,
    deleteFood
};