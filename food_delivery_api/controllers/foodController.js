const db = require("../config/db").promise();

// ================= ADD FOOD =================
const addFood = async (req, res) => {
    try {
        const body = req.body || {};
        const restaurant_id = req.authorizedRestaurantId;
        const category_id = body.category_id ?? body.categoryId;
        const {
            name,
            description,
            price
        } = body;
        const is_available = body.is_available ?? body.isAvailable;
        const uploadedImage =
            req.files?.foodImage?.[0] || req.files?.image?.[0];
        const image = uploadedImage
            ? `/uploads/foods/${uploadedImage.filename}`
            : body.image;

        if (
            !restaurant_id ||
            !category_id ||
            !name ||
            price === undefined ||
            price === null ||
            price === ""
        ) {
            return res.status(400).json({
                success: false,
                message: "Restaurant, category, name and price are required"
            });
        }

        const [restaurant] = await db.query(
            "SELECT id FROM restaurants WHERE id = ?",
            [restaurant_id]
        );

        if (restaurant.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Restaurant not found"
            });
        }

        const [category] = await db.query(
            "SELECT id FROM categories WHERE id = ?",
            [category_id]
        );

        if (category.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Category not found"
            });
        }

        const [result] = await db.query(
            `INSERT INTO foods
            (
                restaurant_id,
                category_id,
                name,
                description,
                price,
                image,
                is_available
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                restaurant_id,
                category_id,
                name,
                description || null,
                price,
                image || null,
                is_available !== undefined ? is_available : 1
            ]
        );

        res.status(201).json({
            success: true,
            message: "Food added successfully",
            foodId: result.insertId
        });

    } catch (error) {
        console.error("Add food failed:", error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= GET ALL FOODS =================
const getFoods = async (req, res) => {
    try {
        const [foods] = await db.query(
            `SELECT
                foods.id,
                foods.restaurant_id,
                foods.category_id,
                foods.name,
                foods.description,
                foods.price,
                foods.image,
                foods.is_available,
                foods.created_at,
                restaurants.name AS restaurant_name,
                categories.name AS category_name
             FROM foods
             LEFT JOIN restaurants
             ON foods.restaurant_id = restaurants.id
             LEFT JOIN categories
             ON foods.category_id = categories.id
             ORDER BY foods.id DESC`
        );

        res.status(200).json({
            success: true,
            count: foods.length,
            foods: foods
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= GET FOOD BY ID =================
const getFoodById = async (req, res) => {
    try {
        const foodId = req.params.id;

        const [foods] = await db.query(
            `SELECT
                foods.*,
                restaurants.name AS restaurant_name,
                categories.name AS category_name
             FROM foods
             LEFT JOIN restaurants
             ON foods.restaurant_id = restaurants.id
             LEFT JOIN categories
             ON foods.category_id = categories.id
             WHERE foods.id = ?`,
            [foodId]
        );

        if (foods.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Food not found"
            });
        }

        res.status(200).json({
            success: true,
            food: foods[0]
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= GET FOODS BY RESTAURANT =================
const getFoodsByRestaurant = async (req, res) => {
    try {
        const restaurantId = req.params.restaurantId;

        const [foods] = await db.query(
            `SELECT
                foods.*,
                categories.name AS category_name
             FROM foods
             LEFT JOIN categories
             ON foods.category_id = categories.id
             WHERE foods.restaurant_id = ?
             ORDER BY foods.id DESC`,
            [restaurantId]
        );

        res.status(200).json({
            success: true,
            count: foods.length,
            foods: foods
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= GET FOODS BY CATEGORY =================
const getFoodsByCategory = async (req, res) => {
    try {
        const categoryId = req.params.categoryId;

        const [foods] = await db.query(
            `SELECT
                foods.*,
                restaurants.name AS restaurant_name,
                categories.name AS category_name
             FROM foods
             LEFT JOIN restaurants
             ON foods.restaurant_id = restaurants.id
             LEFT JOIN categories
             ON foods.category_id = categories.id
             WHERE foods.category_id = ?
             ORDER BY foods.id DESC`,
            [categoryId]
        );

        res.status(200).json({
            success: true,
            count: foods.length,
            foods: foods
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= UPDATE FOOD =================
const updateFood = async (req, res) => {
    try {
        const foodId = req.params.id;
        const body = req.body || {};

        const {
            name,
            description,
            price
        } = body;
        const restaurant_id = req.authorizedRestaurantId;
        const requestedRestaurantId = body.restaurant_id ?? body.restaurantId;
        const category_id = body.category_id ?? body.categoryId;
        const is_available = body.is_available ?? body.isAvailable;
        const uploadedImage =
            req.files?.foodImage?.[0] || req.files?.image?.[0];
        const image = uploadedImage
            ? `/uploads/foods/${uploadedImage.filename}`
            : body.image;

        if (
            requestedRestaurantId !== undefined &&
            Number(requestedRestaurantId) !== Number(restaurant_id)
        ) {
            return res.status(403).json({
                success: false,
                message: "Food cannot be moved to another restaurant"
            });
        }

        if (
            !restaurant_id ||
            !category_id ||
            !name ||
            price === undefined ||
            price === null ||
            price === ""
        ) {
            return res.status(400).json({
                success: false,
                message: "Restaurant, category, name and price are required"
            });
        }

        const [categories] = await db.query(
            "SELECT id FROM categories WHERE id = ?",
            [category_id]
        );
        if (categories.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Category not found"
            });
        }

        const [result] = await db.query(
            `UPDATE foods
             SET
                restaurant_id = ?,
                category_id = ?,
                name = ?,
                description = ?,
                price = ?,
                image = ?,
                is_available = ?
             WHERE id = ? AND restaurant_id = ?`,
            [
                restaurant_id,
                category_id,
                name,
                description || null,
                price,
                image || null,
                is_available !== undefined ? is_available : 1,
                foodId,
                restaurant_id
            ]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Food not found"
            });
        }

        res.status(200).json({
            success: true,
            message: "Food updated successfully"
        });

    } catch (error) {
        console.error("Update food failed:", error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= DELETE FOOD =================
const deleteFood = async (req, res) => {
    try {
        const foodId = req.params.id;
        const restaurantId = req.authorizedRestaurantId;

        const [result] = await db.query(
            `DELETE FROM foods
             WHERE id = ? AND restaurant_id = ?`,
            [foodId, restaurantId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Food not found"
            });
        }

        res.status(200).json({
            success: true,
            message: "Food deleted successfully"
        });

    } catch (error) {
        console.error("Delete food failed:", error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= SEARCH FOOD =================
const searchFood = async (req, res) => {
    try {
        const { keyword } = req.query;

        if (!keyword) {
            return res.status(400).json({
                success: false,
                message: "Search keyword is required"
            });
        }

        const searchValue = `%${keyword}%`;

        const [foods] = await db.query(
            `SELECT
                foods.*,
                restaurants.name AS restaurant_name,
                categories.name AS category_name
             FROM foods
             LEFT JOIN restaurants
             ON foods.restaurant_id = restaurants.id
             LEFT JOIN categories
             ON foods.category_id = categories.id
             WHERE foods.name LIKE ?
                OR foods.description LIKE ?
             ORDER BY foods.id DESC`,
            [searchValue, searchValue]
        );

        res.status(200).json({
            success: true,
            count: foods.length,
            foods: foods
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= EXPORT =================

module.exports = {
    addFood,
    getFoods,
    getFoodById,
    getFoodsByRestaurant,
    getFoodsByCategory,
    updateFood,
    deleteFood,
    searchFood
};