const db = require("../config/db").promise();


// Create Order Item
const createOrderItem = async (
    orderId,
    foodId,
    foodName,
    price,
    quantity,
    total
) => {
    const [result] = await db.query(
        `INSERT INTO order_items
            (order_id, food_id, restaurant_id, food_name, price, quantity, total)
         SELECT ?, foods.id, foods.restaurant_id, ?, ?, ?, ?
         FROM foods
         WHERE foods.id = ?`,
        [
            orderId,
            foodName,
            price,
            quantity,
            total,
            foodId
        ]
    );

    if (result.affectedRows !== 1) {
        throw new Error("Food not found");
    }

    return result;
};


// Get Order Items
const getOrderItemsByOrderId = async (orderId) => {
    const [rows] = await db.query(
        `SELECT *
         FROM order_items
         WHERE order_id = ?
         ORDER BY id ASC`,
        [orderId]
    );

    return rows;
};


// Get Single Order Item
const getOrderItemById = async (id) => {
    const [rows] = await db.query(
        `SELECT *
         FROM order_items
         WHERE id = ?`,
        [id]
    );

    return rows[0];
};


// Update Order Item
const updateOrderItem = async (
    id,
    foodName,
    price,
    quantity,
    total
) => {
    const [result] = await db.query(
        `UPDATE order_items
         SET food_name = ?,
             price = ?,
             quantity = ?,
             total = ?
         WHERE id = ?`,
        [
            foodName,
            price,
            quantity,
            total,
            id
        ]
    );

    return result;
};


// Delete Order Item
const deleteOrderItem = async (id) => {
    const [result] = await db.query(
        `DELETE FROM order_items
         WHERE id = ?`,
        [id]
    );

    return result;
};


// Delete All Items Of An Order
const deleteOrderItemsByOrderId = async (orderId) => {
    const [result] = await db.query(
        `DELETE FROM order_items
         WHERE order_id = ?`,
        [orderId]
    );

    return result;
};


module.exports = {
    createOrderItem,
    getOrderItemsByOrderId,
    getOrderItemById,
    updateOrderItem,
    deleteOrderItem,
    deleteOrderItemsByOrderId
};