const express = require("express");
const router = express.Router();
const upload = require("../middleware/uploadMiddleware");
const authMiddleware = require("../middleware/authMiddleware");
const {
    requireRestaurantAccess,
    requireFoodRestaurantAccess
} = require("../middleware/restaurantAuthorization");

const {
    addFood,
    updateFood,
    deleteFood,
} = require("../controllers/foodController");
const customerBrowseController =
    require("../controllers/customerBrowseController");


// Add Food
router.post(
    "/",
    authMiddleware,
    upload.fields([
        { name: "foodImage", maxCount: 1 },
        { name: "image", maxCount: 1 }
    ]),
    upload.validateImageContent,
    requireRestaurantAccess,
    addFood
);

// Get All Foods
router.get("/", customerBrowseController.listFoods);

// Search Food
router.get("/search", customerBrowseController.searchFoods);

// Popular foods are based on completed restaurant sub-orders.
router.get("/popular", customerBrowseController.getPopularFoods);

// Get Foods By Restaurant
router.get("/restaurant/:restaurantId", customerBrowseController.getFoodsByRestaurant);

// Get Foods By Category
router.get("/category/:categoryId", customerBrowseController.getFoodsByCategory);

// Get Food By ID
router.get("/:id", customerBrowseController.getFoodById);

// Update Food
router.put(
    "/:id",
    authMiddleware,
    requireFoodRestaurantAccess,
    upload.fields([
        { name: "foodImage", maxCount: 1 },
        { name: "image", maxCount: 1 }
    ]),
    upload.validateImageContent,
    updateFood
);

// Delete Food
router.delete("/:id", authMiddleware, requireFoodRestaurantAccess, deleteFood);


module.exports = router;