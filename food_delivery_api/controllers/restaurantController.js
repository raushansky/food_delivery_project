const db = require("../config/db");
const { logDatabaseError } = require("../utils/response");
const { createSettlementService } =
    require("../services/settlementService");

const settlementService = createSettlementService({ db: db.promise() });

const getRestaurantEarnings = async (req, res) => {
    try {
        const rows = await settlementService.getBalances(
            req.authorizedRestaurantId
        );
        return res.status(200).json({
            success: true,
            earnings: rows[0] || null,
            settlement_operations_enabled: true,
            transfers_enabled: false,
            settlement_note: "Earnings include simulated settlement accounting only; no bank transfer is performed."
        });
    } catch (error) {
        console.error("Restaurant earnings report failed:", error);
        return res.status(500).json({
            success: false,
            message: "Could not load restaurant earnings"
        });
    }
};

// Add Restaurant
const addRestaurant = (req, res) => {
    const {
        name,
        description,
        cuisine,
        address,
        city,
        phone,
        image
    } = req.body;

    if (!name || !address || !city || !phone) {
        return res.status(400).json({
            message: "name, address, city and phone are required"
        });
    }

    const sql = `
        INSERT INTO restaurants
        (name, description, cuisine, address, city, phone, image)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `;

    db.query(
        sql,
        [
            name,
            description || null,
            cuisine || null,
            address,
            city,
            phone,
            image || null
        ],
        (err, result) => {
            if (err) {
                return res.status(500).json({
                    message: "Restaurant add failed",
                    error: logDatabaseError(err)
                });
            }

            res.status(201).json({
                message: "Restaurant added successfully",
                restaurant_id: result.insertId
            });
        }
    );
};


// Get All Restaurants
const getRestaurants = (req, res) => {

    const sql = `
        SELECT *
        FROM restaurants
        ORDER BY id DESC
    `;

    db.query(sql, (err, result) => {
        if (err) {
            return res.status(500).json({
                message: "Failed to get restaurants",
                error: logDatabaseError(err)
            });
        }

        res.json({
            message: "Restaurants fetched successfully",
            restaurants: result
        });
    });
};


// Get Restaurant By ID
const getRestaurantById = (req, res) => {

    const restaurantId = req.params.id;

    const sql = `
        SELECT *
        FROM restaurants
        WHERE id = ?
    `;

    db.query(sql, [restaurantId], (err, result) => {
        if (err) {
            return res.status(500).json({
                message: "Failed to get restaurant",
                error: logDatabaseError(err)
            });
        }

        if (result.length === 0) {
            return res.status(404).json({
                message: "Restaurant not found"
            });
        }

        res.json({
            message: "Restaurant fetched successfully",
            restaurant: result[0]
        });
    });
};


// Update Restaurant
const updateRestaurant = (req, res) => {

    const restaurantId = req.authorizedRestaurantId;

    const {
        name,
        description,
        cuisine,
        address,
        city,
        phone,
        image,
        is_open
    } = req.body;

    const sql = `
        UPDATE restaurants
        SET
            name = ?,
            description = ?,
            cuisine = ?,
            address = ?,
            city = ?,
            phone = ?,
            image = ?,
            is_open = ?
        WHERE id = ?
    `;

    db.query(
        sql,
        [
            name,
            description,
            cuisine,
            address,
            city,
            phone,
            image,
            is_open,
            restaurantId
        ],
        (err, result) => {
            if (err) {
                return res.status(500).json({
                    message: "Restaurant update failed",
                    error: logDatabaseError(err)
                });
            }

            if (result.affectedRows === 0) {
                return res.status(404).json({
                    message: "Restaurant not found"
                });
            }

            res.json({
                message: "Restaurant updated successfully"
            });
        }
    );
};


// Delete Restaurant
const deleteRestaurant = (req, res) => {

    const restaurantId = req.params.id;

    const sql = `
        DELETE FROM restaurants
        WHERE id = ?
    `;

    db.query(sql, [restaurantId], (err, result) => {
        if (err) {
            return res.status(500).json({
                message: "Restaurant delete failed",
                error: logDatabaseError(err)
            });
        }

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Restaurant not found"
            });
        }

        res.json({
            message: "Restaurant deleted successfully"
        });
    });
};


// Search Restaurant
const searchRestaurant = (req, res) => {

    const keyword = req.query.keyword;

    if (!keyword) {
        return res.status(400).json({
            message: "keyword is required"
        });
    }

    const search = `%${keyword}%`;

    const sql = `
        SELECT *
        FROM restaurants
        WHERE
            name LIKE ?
            OR cuisine LIKE ?
            OR city LIKE ?
    `;

    db.query(
        sql,
        [search, search, search],
        (err, result) => {
            if (err) {
                return res.status(500).json({
                    message: "Restaurant search failed",
                    error: logDatabaseError(err)
                });
            }

            res.json({
                message: "Restaurant search successful",
                restaurants: result
            });
        }
    );
};


// Get Open Restaurants
const getOpenRestaurants = (req, res) => {

    const sql = `
        SELECT *
        FROM restaurants
        WHERE is_open = TRUE
        ORDER BY id DESC
    `;

    db.query(sql, (err, result) => {
        if (err) {
            return res.status(500).json({
                message: "Failed to get open restaurants",
                error: logDatabaseError(err)
            });
        }

        res.json({
            message: "Open restaurants fetched successfully",
            restaurants: result
        });
    });
};


module.exports = {
    getRestaurantEarnings,
    addRestaurant,
    getRestaurants,
    getRestaurantById,
    updateRestaurant,
    deleteRestaurant,
    searchRestaurant,
    getOpenRestaurants
};