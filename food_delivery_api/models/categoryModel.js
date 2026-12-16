const db = require("../config/db").promise();


// Add Category
const addCategory = async (name, image) => {
    const [result] = await db.query(
        `INSERT INTO categories
        (name, image)
        VALUES (?, ?)`,
        [name, image]
    );

    return result;
};


// Get All Categories
const getCategories = async () => {
    const [rows] = await db.query(
        `SELECT *
         FROM categories
         ORDER BY id DESC`
    );

    return rows;
};


// Get Category By ID
const getCategoryById = async (id) => {
    const [rows] = await db.query(
        `SELECT *
         FROM categories
         WHERE id = ?`,
        [id]
    );

    return rows[0];
};


// Update Category
const updateCategory = async (id, name, image) => {
    const [result] = await db.query(
        `UPDATE categories
         SET name = ?,
             image = ?
         WHERE id = ?`,
        [name, image, id]
    );

    return result;
};


// Delete Category
const deleteCategory = async (id) => {
    const [result] = await db.query(
        `DELETE FROM categories
         WHERE id = ?`,
        [id]
    );

    return result;
};


module.exports = {
    addCategory,
    getCategories,
    getCategoryById,
    updateCategory,
    deleteCategory
};