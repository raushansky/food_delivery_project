const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");

const {
    addToWishlist,
    getWishlist,
    getWishlistById,
    removeFromWishlist,
    removeFoodFromWishlist,
    clearWishlist
} = require("../controllers/wishlistController");


// Add Food To Wishlist
router.post("/", authMiddleware, addToWishlist);

// Get My Wishlist
router.get("/", authMiddleware, getWishlist);

// Get Wishlist Item By ID
router.get("/:id", authMiddleware, getWishlistById);

// Remove Wishlist Item By ID
router.delete("/:id", authMiddleware, removeFromWishlist);

// Remove Food From Wishlist
router.delete(
    "/food/:foodId",
    authMiddleware,
    removeFoodFromWishlist
);

// Clear Complete Wishlist
router.delete("/", authMiddleware, clearWishlist);


module.exports = router;