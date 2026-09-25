const db = require("../config/db");

// ================= ADD ADDRESS =================
const addAddress = async (req, res) => {
    try {
        const userId = req.user.id;

        const {
            name,
            phone,
            address,
            city,
            state,
            pincode,
            address_type,
        } = req.body;

        if (!name || !phone || !address || !city || !state || !pincode) {
            return res.status(400).json({
                success: false,
                message: "All fields are required",
            });
        }

        const [result] = await db.promise().query(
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
                address_type || "Home",
            ]
        );

        return res.status(201).json({
            success: true,
            message: "Address added successfully",
            addressId: result.insertId,
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({
            success: false,
            message: "Server error",
        });
    }
};

// ================= GET MY ADDRESSES =================
const getAddresses = async (req, res) => {
    try {
        const userId = req.user.id;

        const [addresses] = await db.promise().query(
            `SELECT * FROM addresses
             WHERE user_id = ?
             ORDER BY id DESC`,
            [userId]
        );

        return res.status(200).json({
            success: true,
            count: addresses.length,
            addresses,
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({
            success: false,
            message: "Server error",
        });
    }
};

// ================= GET SINGLE ADDRESS =================
const getAddressById = async (req, res) => {
    try {
        const userId = req.user.id;
        const addressId = req.params.id;

        const [addresses] = await db.promise().query(
            `SELECT * FROM addresses
             WHERE id = ? AND user_id = ?`,
            [addressId, userId]
        );

        if (addresses.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Address not found",
            });
        }

        return res.status(200).json({
            success: true,
            address: addresses[0],
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({
            success: false,
            message: "Server error",
        });
    }
};

// ================= UPDATE ADDRESS =================
const updateAddress = async (req, res) => {
    try {
        const userId = req.user.id;
        const addressId = req.params.id;

        const {
            name,
            phone,
            address,
            city,
            state,
            pincode,
            address_type,
        } = req.body;

        if (!name || !phone || !address || !city || !state || !pincode) {
            return res.status(400).json({
                success: false,
                message: "All fields are required",
            });
        }

        const [result] = await db.promise().query(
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
                address_type || "Home",
                addressId,
                userId,
            ]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Address not found",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Address updated successfully",
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({
            success: false,
            message: "Server error",
        });
    }
};

// ================= DELETE ADDRESS =================
const deleteAddress = async (req, res) => {
    try {
        const userId = req.user.id;
        const addressId = req.params.id;

        const [result] = await db.promise().query(
            `DELETE FROM addresses
             WHERE id = ? AND user_id = ?`,
            [addressId, userId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Address not found",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Address deleted successfully",
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({
            success: false,
            message: "Server error",
        });
    }
};

// ================= EXPORT =================
module.exports = {
    addAddress,
    getAddresses,
    getAddressById,
    updateAddress,
    deleteAddress,
};