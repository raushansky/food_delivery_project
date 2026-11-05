const express = require("express");
const router = express.Router();
const upload = require("../middleware/uploadMiddleware");

const {
    addFood,
    getFoods,
    getFoodById,
    getFoodsByRestaurant,
    getFoodsByCategory,
    updateFood,
    deleteFood,
    searchFood
} = require("../controllers/foodController");


// Add Food
router.post(
    "/",
    upload.fields([
        { name: "foodImage", maxCount: 1 },
        { name: "image", maxCount: 1 }
    ]),
    addFood
);

// Get All Foods
router.get("/", getFoods);

// Search Food
router.get("/search", searchFood);

// Get Foods By Restaurant
router.get("/restaurant/:restaurantId", getFoodsByRestaurant);

// Get Foods By Category
router.get("/category/:categoryId", getFoodsByCategory);

// Get Food By ID
router.get("/:id", getFoodById);

// Update Food
router.put(
    "/:id",
    upload.fields([
        { name: "foodImage", maxCount: 1 },
        { name: "image", maxCount: 1 }
    ]),
    updateFood
);

// Delete Food
router.delete("/:id", deleteFood);


module.exports = router;