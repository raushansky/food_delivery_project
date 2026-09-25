const db = require("../config/db");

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
                    error: err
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
                error: err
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
                error: err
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

    const restaurantId = req.params.id;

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
                    error: err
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
                error: err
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
                    error: err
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
                error: err
            });
        }

        res.json({
            message: "Open restaurants fetched successfully",
            restaurants: result
        });
    });
};


module.exports = {
    addRestaurant,
    getRestaurants,
    getRestaurantById,
    updateRestaurant,
    deleteRestaurant,
    searchRestaurant,
    getOpenRestaurants
};