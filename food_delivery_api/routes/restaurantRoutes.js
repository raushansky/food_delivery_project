const express = require("express");
const router = express.Router();

const {
    addRestaurant,
    getRestaurants,
    getRestaurantById,
    updateRestaurant,
    deleteRestaurant,
    searchRestaurant,
    getOpenRestaurants
} = require("../controllers/restaurantController");


// Add Restaurant
router.post("/", addRestaurant);

// Get All Restaurants
router.get("/", getRestaurants);

// Search Restaurant
router.get("/search", searchRestaurant);

// Get Open Restaurants
router.get("/open", getOpenRestaurants);

// Get Restaurant By ID
router.get("/:id", getRestaurantById);

// Update Restaurant
router.put("/:id", updateRestaurant);

// Delete Restaurant
router.delete("/:id", deleteRestaurant);


module.exports = router;