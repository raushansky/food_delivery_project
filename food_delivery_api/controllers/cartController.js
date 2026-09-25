const db = require("../config/db");

// ================= ADD TO CART =================
const addToCart = async (req, res) => {
    try {
        const userId = req.user.id;
        const { food_id, quantity } = req.body;

        if (!food_id) {
            return res.status(400).json({
                success: false,
                message: "Food ID is required"
            });
        }

        const qty = quantity || 1;

        // Check food exists
        const [foods] = await db.query(
            "SELECT * FROM foods WHERE id = ?",
            [food_id]
        );

        if (foods.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Food not found"
            });
        }

        // Check item already exists in cart
        const [existingCart] = await db.query(
            `SELECT * FROM cart
             WHERE user_id = ? AND food_id = ?`,
            [userId, food_id]
        );

        if (existingCart.length > 0) {

            const newQuantity =
                existingCart[0].quantity + qty;

            await db.query(
                `UPDATE cart
                 SET quantity = ?
                 WHERE user_id = ? AND food_id = ?`,
                [newQuantity, userId, food_id]
            );

            return res.status(200).json({
                success: true,
                message: "Cart quantity updated"
            });
        }

        // Add new item
        await db.query(
            `INSERT INTO cart
             (user_id, food_id, quantity)
             VALUES (?, ?, ?)`,
            [userId, food_id, qty]
        );

        res.status(201).json({
            success: true,
            message: "Food added to cart"
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= GET CART =================
const getCart = async (req, res) => {
    try {
        const userId = req.user.id;

        const [cart] = await db.query(
            `SELECT
                cart.id,
                cart.food_id,
                cart.quantity,
                foods.name,
                foods.price,
                foods.image,
                (foods.price * cart.quantity) AS item_total
             FROM cart
             INNER JOIN foods
             ON cart.food_id = foods.id
             WHERE cart.user_id = ?
             ORDER BY cart.id DESC`,
            [userId]
        );

        let totalAmount = 0;

        cart.forEach((item) => {
            totalAmount += Number(item.item_total);
        });

        res.status(200).json({
            success: true,
            count: cart.length,
            cart: cart,
            totalAmount: totalAmount
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= UPDATE QUANTITY =================
const updateCartQuantity = async (req, res) => {
    try {
        const userId = req.user.id;
        const cartId = req.params.id;
        const { quantity } = req.body;

        if (!quantity || quantity < 1) {
            return res.status(400).json({
                success: false,
                message: "Quantity must be at least 1"
            });
        }

        const [result] = await db.query(
            `UPDATE cart
             SET quantity = ?
             WHERE id = ? AND user_id = ?`,
            [quantity, cartId, userId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Cart item not found"
            });
        }

        res.status(200).json({
            success: true,
            message: "Cart quantity updated"
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= REMOVE FROM CART =================
const removeFromCart = async (req, res) => {
    try {
        const userId = req.user.id;
        const cartId = req.params.id;

        const [result] = await db.query(
            `DELETE FROM cart
             WHERE id = ? AND user_id = ?`,
            [cartId, userId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Cart item not found"
            });
        }

        res.status(200).json({
            success: true,
            message: "Item removed from cart"
        });

    } catch (error) {
        console.log(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
};


// ================= CLEAR CART =================
const clearCart = async (req, res) => {
    try {
        const userId = req.user.id;

        await db.query(
            `DELETE FROM cart
             WHERE user_id = ?`,
            [userId]
        );

        res.status(200).json({
            success: true,
            message: "Cart cleared successfully"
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
    addToCart,
    getCart,
    updateCartQuantity,
    removeFromCart,
    clearCart
};