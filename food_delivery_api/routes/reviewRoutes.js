const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");

const {
    addReview,
    getRestaurantReviews,
    getFoodReviews,
    getMyReviews,
    updateReview,
    deleteReview,
    getRestaurantRating
} = require("../controllers/reviewController");


// Add Review
router.post("/", authMiddleware, addReview);

// Get Restaurant Reviews
router.get("/restaurant/:restaurantId", getRestaurantReviews);

// Get Food Reviews
router.get("/food/:foodId", getFoodReviews);

// Get My Reviews
router.get("/my", authMiddleware, getMyReviews);

// Get Restaurant Rating
router.get(
    "/restaurant/:restaurantId/rating",
    getRestaurantRating
);

// Update Review
router.put("/:id", authMiddleware, updateReview);

// Delete Review
router.delete("/:id", authMiddleware, deleteReview);


module.exports = router;