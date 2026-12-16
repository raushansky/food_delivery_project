const express = require("express");
const router = express.Router();
const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");
const settlementController = require("../controllers/settlementController");
const {
    requireRestaurantAccess
} = require("../middleware/restaurantAuthorization");
const customerBrowseController =
    require("../controllers/customerBrowseController");

const {
    addRestaurant,
    updateRestaurant,
    deleteRestaurant,
    getRestaurantEarnings
} = require("../controllers/restaurantController");


// Add Restaurant
router.post("/", authMiddleware, adminMiddleware, addRestaurant);

// Customer catalog read APIs.
router.get("/home", customerBrowseController.getHomeData);

// Get All Restaurants
router.get("/", customerBrowseController.listRestaurants);

// Search Restaurant
router.get("/search", customerBrowseController.searchRestaurants);

// Get Open Restaurants
router.get("/open", customerBrowseController.getOpenRestaurants);

router.get(
    "/:restaurantId/earnings",
    authMiddleware,
    requireRestaurantAccess,
    getRestaurantEarnings
);
router.get(
    "/:restaurantId/settlements",
    authMiddleware,
    requireRestaurantAccess,
    settlementController.getRestaurantSettlementHistory
);
router.get(
    "/:restaurantId/settlements/:settlementId/events",
    authMiddleware,
    requireRestaurantAccess,
    settlementController.getRestaurantSettlementEvents
);

// Get Restaurant By ID
router.get("/:id", customerBrowseController.getRestaurantById);

// Update Restaurant
router.put("/:id", authMiddleware, requireRestaurantAccess, updateRestaurant);

// Delete Restaurant
router.delete("/:id", authMiddleware, adminMiddleware, deleteRestaurant);


module.exports = router;