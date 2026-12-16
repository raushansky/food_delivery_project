const { paiseToRupees } = require("../utils/paymentUtils");

let db;

function getDb() {
    if (!db) {
        db = require("../config/db").promise();
    }
    return db;
}

const createForOrder = async (connection, orderId, suborders) => {
    if (!Array.isArray(suborders) || suborders.length === 0) {
        throw new Error("At least one restaurant sub-order is required");
    }

    const values = suborders.map((suborder) => [
        orderId,
        suborder.restaurantId,
        paiseToRupees(suborder.subtotalPaise),
        suborder.commissionPercentage.toFixed(2),
        paiseToRupees(suborder.fixedFeePaise),
        paiseToRupees(suborder.commissionPaise),
        paiseToRupees(suborder.restaurantAmountPaise),
        suborder.discountPaise,
        suborder.deliveryFeePaise,
        suborder.taxPaise,
        suborder.refundableAmountPaise
    ]);

    const [result] = await connection.query(
        `INSERT INTO restaurant_suborders
            (parent_order_id, restaurant_id, food_subtotal, commission_percentage,
             fixed_fee, commission_amount, restaurant_amount,
             discount_amount_paise, delivery_fee_paise, tax_amount_paise,
             refundable_amount_paise)
         VALUES ?`,
        [values]
    );

    return result;
};

const getByOrderId = async (orderId) => {
    const [rows] = await getDb().query(
        `SELECT id, parent_order_id, restaurant_id, food_subtotal,
                commission_percentage, fixed_fee, commission_amount,
                restaurant_amount, discount_amount_paise, delivery_fee_paise,
                tax_amount_paise, refundable_amount_paise, status, created_at,
                updated_at
         FROM restaurant_suborders
         WHERE parent_order_id = ?
         ORDER BY restaurant_id`,
        [orderId]
    );

    return rows;
};

module.exports = {
    createForOrder,
    getByOrderId
};
