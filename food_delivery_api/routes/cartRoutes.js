const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");

const {
    addToCart,
    getCart,
    updateCartQuantity,
    removeFromCart,
    clearCart
} = require("../controllers/cartController");

// Add food to cart
router.post("/", authMiddleware, addToCart);

// Get my cart
router.get("/", authMiddleware, getCart);

// Update cart quantity
router.put("/:id", authMiddleware, updateCartQuantity);

// Remove item from cart
router.delete("/:id", authMiddleware, removeFromCart);

// Clear complete cart
router.delete("/", authMiddleware, clearCart);

module.exports = router;