const express = require("express");
const router = express.Router();
const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");

const {
    addCategory,
    getCategories,
    getCategoryById,
    updateCategory,
    deleteCategory
} = require("../controllers/categoryController");


// Add Category
router.post("/", authMiddleware, adminMiddleware, addCategory);

// Get All Categories
router.get("/", getCategories);

// Get Category By ID
router.get("/:id", getCategoryById);

// Update Category
router.put("/:id", authMiddleware, adminMiddleware, updateCategory);

// Delete Category
router.delete("/:id", authMiddleware, adminMiddleware, deleteCategory);


module.exports = router;