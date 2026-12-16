const db = require("../config/db").promise();

// ================= ADD CATEGORY =================
const addCategory = async (req, res) => {
    try {
        const { name, image } = req.body;

        if (!name) {
            return res.status(400).json({
                success: false,
                message: "Category name is required"
            });
        }

        // Check category already exists
        const [existingCategory] = await db.query(
            "SELECT * FROM categories WHERE name = ?",
            [name]
        );

        if (existingCategory.length > 0) {
            return res.status(400).json({
                success: false,
                message: "Category already exists"
            });
        }

        const [result] = await db.query(
            `INSERT INTO categories (name, image)
             VALUES (?, ?)`,
            [name, image || null]
        );

        res.status(201).json({
            success: true,
            message: "Category added successfully",
            categoryId: result.insertId
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= GET ALL CATEGORIES =================
const getCategories = async (req, res) => {
    try {
        const [categories] = await db.query(
            `SELECT *
             FROM categories
             ORDER BY id DESC`
        );

        res.status(200).json({
            success: true,
            count: categories.length,
            categories: categories
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= GET CATEGORY BY ID =================
const getCategoryById = async (req, res) => {
    try {
        const categoryId = req.params.id;

        const [categories] = await db.query(
            `SELECT *
             FROM categories
             WHERE id = ?`,
            [categoryId]
        );

        if (categories.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Category not found"
            });
        }

        res.status(200).json({
            success: true,
            category: categories[0]
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= UPDATE CATEGORY =================
const updateCategory = async (req, res) => {
    try {
        const categoryId = req.params.id;
        const { name, image } = req.body;

        if (!name) {
            return res.status(400).json({
                success: false,
                message: "Category name is required"
            });
        }

        const [result] = await db.query(
            `UPDATE categories
             SET name = ?, image = ?
             WHERE id = ?`,
            [name, image || null, categoryId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Category not found"
            });
        }

        res.status(200).json({
            success: true,
            message: "Category updated successfully"
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= DELETE CATEGORY =================
const deleteCategory = async (req, res) => {
    try {
        const categoryId = req.params.id;

        const [result] = await db.query(
            `DELETE FROM categories
             WHERE id = ?`,
            [categoryId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Category not found"
            });
        }

        res.status(200).json({
            success: true,
            message: "Category deleted successfully"
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= EXPORT =================

module.exports = {
    addCategory,
    getCategories,
    getCategoryById,
    updateCategory,
    deleteCategory
};
