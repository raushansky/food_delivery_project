const db = require("../config/db").promise();
const { createCustomerBrowseService } =
    require("../services/customerBrowseService");

function createCustomerBrowseController({
    database = db,
    logger = console
} = {}) {
    const browseService = createCustomerBrowseService({ db: database });

    async function run(res, operation) {
        try {
            return await operation();
        } catch (error) {
            logger.error("Customer browse request failed:", error);
            return res.status(error.status || 500).json({
                success: false,
                message: error.status ? error.message : "Could not load catalog"
            });
        }
    }

    function listFoods(req, res) {
        return run(res, async () => {
            const result = await browseService.listFoods({ query: req.query });
            return res.status(200).json({ success: true, ...result });
        });
    }

    function searchFoods(req, res) {
        return run(res, async () => {
            if (req.query.keyword === undefined && req.query.q === undefined) {
                return res.status(400).json({
                    success: false,
                    message: "Search keyword is required"
                });
            }
            const result = await browseService.listFoods({ query: req.query });
            return res.status(200).json({ success: true, ...result });
        });
    }

    function getFoodsByRestaurant(req, res) {
        return run(res, async () => {
            const result = await browseService.listFoods({
                query: req.query,
                restaurantId: req.params.restaurantId
            });
            return res.status(200).json({ success: true, ...result });
        });
    }

    function getFoodsByCategory(req, res) {
        return run(res, async () => {
            const result = await browseService.listFoods({
                query: req.query,
                categoryId: req.params.categoryId
            });
            return res.status(200).json({ success: true, ...result });
        });
    }

    function getPopularFoods(req, res) {
        return run(res, async () => {
            const result = await browseService.listFoods({
                query: { ...req.query, sort: req.query.sort || "popular" },
                popularOnly: true
            });
            return res.status(200).json({ success: true, ...result });
        });
    }

    function getFoodById(req, res) {
        return run(res, async () => {
            const food = await browseService.getFoodById(req.params.id);
            if (!food) {
                return res.status(404).json({
                    success: false,
                    message: "Food not found"
                });
            }
            return res.status(200).json({ success: true, food });
        });
    }

    function listRestaurants(req, res) {
        return run(res, async () => {
            const result = await browseService.listRestaurants({ query: req.query });
            return res.status(200).json({ message: "Restaurants fetched successfully", ...result });
        });
    }

    function searchRestaurants(req, res) {
        return run(res, async () => {
            if (req.query.keyword === undefined && req.query.q === undefined) {
                return res.status(400).json({
                    success: false,
                    message: "keyword is required"
                });
            }
            const result = await browseService.listRestaurants({ query: req.query });
            return res.status(200).json({ message: "Restaurant search successful", ...result });
        });
    }

    function getOpenRestaurants(req, res) {
        return run(res, async () => {
            const result = await browseService.listRestaurants({
                query: req.query,
                openOnly: true
            });
            return res.status(200).json({ message: "Open restaurants fetched successfully", ...result });
        });
    }

    function getRestaurantById(req, res) {
        return run(res, async () => {
            const [restaurants] = await database.query(
                `SELECT restaurants.*,
                        COALESCE(restaurant_ratings.average_rating, restaurants.rating, 0)
                            AS customer_rating,
                        COALESCE(restaurant_ratings.review_count, 0) AS review_count
                 FROM restaurants
                 LEFT JOIN (
                    SELECT restaurant_id, AVG(rating) AS average_rating,
                           COUNT(*) AS review_count
                    FROM reviews
                    WHERE is_verified_purchase = 1
                      AND restaurant_id IS NOT NULL
                    GROUP BY restaurant_id
                 ) AS restaurant_ratings
                    ON restaurant_ratings.restaurant_id = restaurants.id
                 WHERE restaurants.id = ?`,
                [req.params.id]
            );
            if (!restaurants.length) {
                return res.status(404).json({
                    success: false,
                    message: "Restaurant not found"
                });
            }
            return res.status(200).json({
                message: "Restaurant fetched successfully",
                restaurant: restaurants[0]
            });
        });
    }

    function getHomeData(req, res) {
        return run(res, async () => {
            const home = await browseService.getHomeData();
            return res.status(200).json({ success: true, ...home });
        });
    }

    return {
        getFoodById,
        getFoodsByCategory,
        getFoodsByRestaurant,
        getHomeData,
        getOpenRestaurants,
        getPopularFoods,
        getRestaurantById,
        listFoods,
        listRestaurants,
        searchFoods,
        searchRestaurants
    };
}

const controller = createCustomerBrowseController();
module.exports = {
    ...controller,
    createCustomerBrowseController
};
