const db = require("../config/db").promise();
const { parsePositiveInteger } = require("../utils/inputValidation");

const MAX_CART_QUANTITY = 2147483647;

function createCartController({ database = db, logger = console } = {}) {
    function sendFailure(res, error, operation) {
        logger.error(`${operation} failed:`, error);
        return res.status(error.status || 500).json({
            success: false,
            message: error.status ? error.message : "Could not process cart request"
        });
    }

    async function addToCart(req, res) {
        const userId = parsePositiveInteger(req.user && req.user.id);
        const body = req.body || {};
        const foodId = parsePositiveInteger(body.food_id);
        const quantity = body.quantity === undefined
            ? 1
            : parsePositiveInteger(body.quantity);
        if (!userId || !foodId || !quantity || quantity > MAX_CART_QUANTITY) {
            return res.status(400).json({
                success: false,
                message: "Valid food_id and positive integer quantity are required"
            });
        }

        let connection;
        let started = false;
        try {
            connection = await database.getConnection();
            await connection.beginTransaction();
            started = true;
            const [foods] = await connection.query(
                `SELECT foods.id, foods.is_available, restaurants.is_open
                 FROM foods
                 INNER JOIN restaurants ON restaurants.id = foods.restaurant_id
                 WHERE foods.id = ? FOR UPDATE`,
                [foodId]
            );
            if (!foods.length) {
                await connection.rollback();
                started = false;
                return res.status(404).json({
                    success: false,
                    message: "Food not found"
                });
            }
            if (Number(foods[0].is_available) !== 1 ||
                Number(foods[0].is_open) !== 1) {
                await connection.rollback();
                started = false;
                return res.status(409).json({
                    success: false,
                    message: "Food or restaurant is not currently available"
                });
            }
            const [items] = await connection.query(
                `SELECT id, quantity FROM cart
                 WHERE user_id = ? AND food_id = ? FOR UPDATE`,
                [userId, foodId]
            );
            if (items.length) {
                const nextQuantity = Number(items[0].quantity) + quantity;
                if (!Number.isSafeInteger(nextQuantity) ||
                    nextQuantity > MAX_CART_QUANTITY) {
                    await connection.rollback();
                    started = false;
                    return res.status(400).json({
                        success: false,
                        message: "Cart quantity is too large"
                    });
                }
                await connection.query(
                    "UPDATE cart SET quantity = ? WHERE id = ? AND user_id = ?",
                    [nextQuantity, items[0].id, userId]
                );
                await connection.commit();
                started = false;
                return res.status(200).json({
                    success: true,
                    message: "Cart quantity updated"
                });
            }

            await connection.query(
                "INSERT INTO cart (user_id, food_id, quantity) VALUES (?, ?, ?)",
                [userId, foodId, quantity]
            );
            await connection.commit();
            started = false;
            return res.status(201).json({
                success: true,
                message: "Food added to cart"
            });
        } catch (error) {
            if (started && connection) {
                await connection.rollback();
            }
            return sendFailure(res, error, "Add to cart");
        } finally {
            if (connection) {
                connection.release();
            }
        }
    }

    async function getCart(req, res) {
        try {
            const [cart] = await database.query(
                `SELECT cart.id, cart.food_id, cart.quantity,
                        foods.restaurant_id, foods.name, foods.price, foods.image,
                        foods.is_available, restaurants.name AS restaurant_name,
                        restaurants.is_open AS restaurant_is_open,
                        (foods.price * cart.quantity) AS item_total
                 FROM cart
                 INNER JOIN foods ON foods.id = cart.food_id
                 INNER JOIN restaurants
                    ON restaurants.id = foods.restaurant_id
                 WHERE cart.user_id = ?
                 ORDER BY restaurants.id ASC, cart.id DESC`,
                [req.user.id]
            );
            return res.status(200).json({
                success: true,
                count: cart.length,
                cart,
                totalAmount: cart.reduce(
                    (total, item) => total + Number(item.item_total),
                    0
                )
            });
        } catch (error) {
            return sendFailure(res, error, "Get cart");
        }
    }

    async function updateCartQuantity(req, res) {
        const userId = parsePositiveInteger(req.user && req.user.id);
        const cartId = parsePositiveInteger(req.params.id);
        const quantity = parsePositiveInteger(req.body && req.body.quantity);
        if (!userId || !cartId || !quantity || quantity > MAX_CART_QUANTITY) {
            return res.status(400).json({
                success: false,
                message: "A valid cart item and positive integer quantity are required"
            });
        }
        let connection;
        let started = false;
        try {
            connection = await database.getConnection();
            await connection.beginTransaction();
            started = true;
            const [items] = await connection.query(
                `SELECT cart.id, foods.is_available, restaurants.is_open
                 FROM cart
                 INNER JOIN foods ON foods.id = cart.food_id
                 INNER JOIN restaurants ON restaurants.id = foods.restaurant_id
                 WHERE cart.id = ? AND cart.user_id = ? FOR UPDATE`,
                [cartId, userId]
            );
            if (!items.length) {
                await connection.rollback();
                started = false;
                return res.status(404).json({
                    success: false,
                    message: "Cart item not found"
                });
            }
            if (Number(items[0].is_available) !== 1 ||
                Number(items[0].is_open) !== 1) {
                await connection.rollback();
                started = false;
                return res.status(409).json({
                    success: false,
                    message: "Food or restaurant is not currently available"
                });
            }
            await connection.query(
                "UPDATE cart SET quantity = ? WHERE id = ? AND user_id = ?",
                [quantity, cartId, userId]
            );
            await connection.commit();
            started = false;
            return res.status(200).json({
                success: true,
                message: "Cart quantity updated"
            });
        } catch (error) {
            if (started && connection) {
                await connection.rollback();
            }
            return sendFailure(res, error, "Update cart quantity");
        } finally {
            if (connection) {
                connection.release();
            }
        }
    }

    async function removeFromCart(req, res) {
        const cartId = parsePositiveInteger(req.params.id);
        if (!cartId) {
            return res.status(400).json({
                success: false,
                message: "A valid cart item ID is required"
            });
        }
        try {
            const [result] = await database.query(
                "DELETE FROM cart WHERE id = ? AND user_id = ?",
                [cartId, req.user.id]
            );
            if (!result.affectedRows) {
                return res.status(404).json({
                    success: false,
                    message: "Cart item not found"
                });
            }
            return res.status(200).json({
                success: true,
                message: "Item removed from cart"
            });
        } catch (error) {
            return sendFailure(res, error, "Remove from cart");
        }
    }

    async function clearCart(req, res) {
        try {
            await database.query("DELETE FROM cart WHERE user_id = ?", [
                req.user.id
            ]);
            return res.status(200).json({
                success: true,
                message: "Cart cleared successfully"
            });
        } catch (error) {
            return sendFailure(res, error, "Clear cart");
        }
    }

    return {
        addToCart,
        clearCart,
        getCart,
        removeFromCart,
        updateCartQuantity
    };
}

const controller = createCartController();
module.exports = {
    ...controller,
    createCartController
};
