const db = require("../config/db");
const bcrypt = require("bcryptjs");


// Get My Profile
const getMyProfile = (req, res) => {
    const userId = req.user.id;

    const sql = `
        SELECT id, name, email, phone, role, created_at
        FROM users
        WHERE id = ?
    `;

    db.query(sql, [userId], (err, result) => {
        if (err) {
            return res.status(500).json({
                message: "Failed to get profile",
                error: err
            });
        }

        if (result.length === 0) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        res.json({
            message: "Profile fetched successfully",
            user: result[0]
        });
    });
};


// Update My Profile
const updateProfile = (req, res) => {
    const userId = req.user.id;

    const {
        name,
        phone
    } = req.body;

    if (!name || !phone) {
        return res.status(400).json({
            message: "name and phone are required"
        });
    }

    const sql = `
        UPDATE users
        SET name = ?, phone = ?
        WHERE id = ?
    `;

    db.query(
        sql,
        [name, phone, userId],
        (err, result) => {
            if (err) {
                return res.status(500).json({
                    message: "Profile update failed",
                    error: err
                });
            }

            res.json({
                message: "Profile updated successfully"
            });
        }
    );
};


// Change Password
const changePassword = (req, res) => {
    const userId = req.user.id;

    const {
        old_password,
        new_password
    } = req.body;

    if (!old_password || !new_password) {
        return res.status(400).json({
            message: "old_password and new_password are required"
        });
    }

    if (new_password.length < 6) {
        return res.status(400).json({
            message: "New password must be at least 6 characters"
        });
    }

    const sql = `
        SELECT password
        FROM users
        WHERE id = ?
    `;

    db.query(sql, [userId], (err, result) => {
        if (err) {
            return res.status(500).json({
                message: "Failed to get user",
                error: err
            });
        }

        if (result.length === 0) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        const oldPasswordMatch = bcrypt.compareSync(
            old_password,
            result[0].password
        );

        if (!oldPasswordMatch) {
            return res.status(400).json({
                message: "Old password is incorrect"
            });
        }

        const hashedPassword = bcrypt.hashSync(
            new_password,
            10
        );

        const updateSql = `
            UPDATE users
            SET password = ?
            WHERE id = ?
        `;

        db.query(
            updateSql,
            [hashedPassword, userId],
            (err, result) => {
                if (err) {
                    return res.status(500).json({
                        message: "Password update failed",
                        error: err
                    });
                }

                res.json({
                    message: "Password changed successfully"
                });
            }
        );
    });
};


// Get All Users
const getAllUsers = (req, res) => {

    const sql = `
        SELECT id, name, email, phone, role, created_at
        FROM users
        ORDER BY id DESC
    `;

    db.query(sql, (err, result) => {
        if (err) {
            return res.status(500).json({
                message: "Failed to get users",
                error: err
            });
        }

        res.json({
            message: "Users fetched successfully",
            users: result
        });
    });
};


// Get User By ID
const getUserById = (req, res) => {

    const userId = req.params.id;

    const sql = `
        SELECT id, name, email, phone, role, created_at
        FROM users
        WHERE id = ?
    `;

    db.query(sql, [userId], (err, result) => {
        if (err) {
            return res.status(500).json({
                message: "Failed to get user",
                error: err
            });
        }

        if (result.length === 0) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        res.json({
            message: "User fetched successfully",
            user: result[0]
        });
    });
};


// Delete My Account
const deleteMyAccount = (req, res) => {

    const userId = req.user.id;

    const sql = `
        DELETE FROM users
        WHERE id = ?
    `;

    db.query(sql, [userId], (err, result) => {
        if (err) {
            return res.status(500).json({
                message: "Account delete failed",
                error: err
            });
        }

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        res.json({
            message: "Account deleted successfully"
        });
    });
};


module.exports = {
    getMyProfile,
    updateProfile,
    changePassword,
    getAllUsers,
    getUserById,
    deleteMyAccount
};