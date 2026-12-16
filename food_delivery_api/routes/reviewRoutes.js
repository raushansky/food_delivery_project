const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const asyncHandler = require("../middleware/asyncHandler");

const {
    addReview,
    getRestaurantReviews,
    getFoodReviews,
    getMyReviews,
    updateReview,
    deleteReview,
    getRestaurantRating,
    getFoodRating
} = require("../controllers/reviewController");


// Add Review
router.post("/", authMiddleware, asyncHandler(addReview));

// Get Restaurant Reviews
router.get("/restaurant/:restaurantId", asyncHandler(getRestaurantReviews));

// Get Food Reviews
router.get("/food/:foodId", asyncHandler(getFoodReviews));

// Get My Reviews
router.get("/my", authMiddleware, asyncHandler(getMyReviews));

// Get Restaurant Rating
router.get(
    "/restaurant/:restaurantId/rating",
    asyncHandler(getRestaurantRating)
);

router.get("/food/:foodId/rating", asyncHandler(getFoodRating));

// Update Review
router.put("/:id", authMiddleware, asyncHandler(updateReview));

// Delete Review
router.delete("/:id", authMiddleware, asyncHandler(deleteReview));


module.exports = router;