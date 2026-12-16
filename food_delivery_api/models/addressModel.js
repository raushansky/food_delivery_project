const db = require("../config/db").promise();


// Add Address
const addAddress = async (
    userId,
    name,
    phone,
    address,
    city,
    state,
    pincode,
    addressType
) => {
    const [result] = await db.query(
        `INSERT INTO addresses
        (user_id, name, phone, address, city, state, pincode, address_type)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            userId,
            name,
            phone,
            address,
            city,
            state,
            pincode,
            addressType
        ]
    );

    return result;
};


// Get All Addresses Of User
const getAddressesByUserId = async (userId) => {
    const [rows] = await db.query(
        `SELECT * FROM addresses
         WHERE user_id = ?
         ORDER BY id DESC`,
        [userId]
    );

    return rows;
};


// Get Address By ID
const getAddressById = async (id, userId) => {
    const [rows] = await db.query(
        `SELECT * FROM addresses
         WHERE id = ? AND user_id = ?`,
        [id, userId]
    );

    return rows[0];
};


// Update Address
const updateAddress = async (
    id,
    userId,
    name,
    phone,
    address,
    city,
    state,
    pincode,
    addressType
) => {
    const [result] = await db.query(
        `UPDATE addresses
         SET name = ?,
             phone = ?,
             address = ?,
             city = ?,
             state = ?,
             pincode = ?,
             address_type = ?
         WHERE id = ? AND user_id = ?`,
        [
            name,
            phone,
            address,
            city,
            state,
            pincode,
            addressType,
            id,
            userId
        ]
    );

    return result;
};


// Delete Address
const deleteAddress = async (id, userId) => {
    const [result] = await db.query(
        `DELETE FROM addresses
         WHERE id = ? AND user_id = ?`,
        [id, userId]
    );

    return result;
};


module.exports = {
    addAddress,
    getAddressesByUserId,
    getAddressById,
    updateAddress,
    deleteAddress
};