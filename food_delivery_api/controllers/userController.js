const fs = require("node:fs/promises");
const path = require("node:path");
const bcrypt = require("bcryptjs");
const db = require("../config/db").promise();
const { isResetPassword } = require("../utils/authValidation");

function userError(status, message) {
    return Object.assign(new Error(message), { status });
}

function validateProfile(body = {}) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const phone = typeof body.phone === "string" ? body.phone.trim() : "";
    if (!name || name.length > 100 ||
        !/^\+?[0-9][0-9()\-\s]{6,19}$/.test(phone)) {
        throw userError(400, "A valid name and phone number are required");
    }
    return { name, phone };
}

function profileImagePath(file) {
    return file ? `/uploads/users/${path.basename(file.filename)}` : null;
}

function createUserController({
    database = db,
    bcryptImpl = bcrypt,
    logger = console,
    unlinkFile = (filePath) => fs.unlink(filePath)
} = {}) {
    async function handle(res, work) {
        try {
            return await work();
        } catch (error) {
            if (error.status && error.status < 500) {
                return res.status(error.status).json({
                    success: false,
                    message: error.message
                });
            }
            logger.error("Customer account request failed:", error);
            return res.status(500).json({
                success: false,
                message: "Could not process account request"
            });
        }
    }

    async function getMyProfile(req, res) {
        return handle(res, async () => {
            const [rows] = await database.query(
                `SELECT id, name, first_name, last_name, email, phone, role,
                        profile_image, created_at
                 FROM users
                 WHERE id = ? AND account_deleted_at IS NULL`,
                [req.user.id]
            );
            if (!rows.length) {
                return res.status(404).json({
                    success: false,
                    message: "User not found"
                });
            }
            return res.status(200).json({
                success: true,
                message: "Profile fetched successfully",
                user: rows[0]
            });
        });
    }

    async function updateProfile(req, res) {
        return handle(res, async () => {
            const profile = validateProfile(req.body);
            try {
                await database.query(
                    `UPDATE users
                     SET name = ?, phone = ?
                     WHERE id = ? AND account_deleted_at IS NULL`,
                    [profile.name, profile.phone, req.user.id]
                );
            } catch (error) {
                if (error.code === "ER_DUP_ENTRY") {
                    throw userError(409, "Phone number is already in use");
                }
                throw error;
            }
            return res.status(200).json({
                success: true,
                message: "Profile updated successfully"
            });
        });
    }

    async function updateProfileImage(req, res) {
        const uploaded = req.file ||
            (req.files && (req.files.profileImage || req.files.avatar) &&
                (req.files.profileImage || req.files.avatar)[0]);
        if (!uploaded) {
            return res.status(400).json({
                success: false,
                message: "A profileImage file is required"
            });
        }
        return handle(res, async () => {
            const imagePath = profileImagePath(uploaded);
            try {
                const [rows] = await database.query(
                    `SELECT profile_image
                     FROM users
                     WHERE id = ? AND account_deleted_at IS NULL`,
                    [req.user.id]
                );
                if (!rows.length) {
                    throw userError(404, "User not found");
                }
                await database.query(
                    `UPDATE users SET profile_image = ?
                     WHERE id = ? AND account_deleted_at IS NULL`,
                    [imagePath, req.user.id]
                );
                const oldPath = rows[0].profile_image;
                if (oldPath && oldPath !== imagePath &&
                    oldPath.startsWith("/uploads/users/")) {
                    const oldFile = path.resolve(
                        __dirname,
                        "..",
                        oldPath.replace(/^\/uploads\//, "uploads/")
                    );
                    await unlinkFile(oldFile).catch((error) => {
                        if (error.code !== "ENOENT") {
                            logger.error("Could not remove previous profile image", error);
                        }
                    });
                }
                return res.status(200).json({
                    success: true,
                    message: "Profile image updated successfully",
                    profile_image: imagePath
                });
            } catch (error) {
                try {
                    await unlinkFile(uploaded.path);
                } catch (cleanupError) {
                    if (cleanupError.code !== "ENOENT") {
                        logger.error("Could not remove rejected profile image", cleanupError);
                    }
                }
                throw error;
            }
        });
    }

    async function changePassword(req, res) {
        return handle(res, async () => {
            const body = req.body || {};
            if (!isResetPassword(body.new_password)) {
                throw userError(
                    400,
                    "new_password must be between 8 and 72 UTF-8 bytes"
                );
            }
            const connection = await database.getConnection();
            let started = false;
            try {
                await connection.beginTransaction();
                started = true;
                const [rows] = await connection.query(
                    `SELECT password FROM users
                     WHERE id = ? AND account_deleted_at IS NULL
                     FOR UPDATE`,
                    [req.user.id]
                );
                if (!rows.length) {
                    throw userError(404, "User not found");
                }
                const currentPassword = rows[0].password;
                if (currentPassword) {
                    if (typeof body.old_password !== "string" ||
                        !await bcryptImpl.compare(body.old_password, currentPassword)) {
                        throw userError(400, "Old password is incorrect");
                    }
                }
                const passwordHash = await bcryptImpl.hash(body.new_password, 12);
                await connection.query(
                    "UPDATE users SET password = ? WHERE id = ?",
                    [passwordHash, req.user.id]
                );
                await connection.query(
                    `UPDATE refresh_sessions
                     SET revoked_at = UTC_TIMESTAMP()
                     WHERE user_id = ? AND revoked_at IS NULL`,
                    [req.user.id]
                );
                await connection.commit();
                started = false;
                return res.status(200).json({
                    success: true,
                    message: "Password changed successfully; sign in again"
                });
            } catch (error) {
                if (started) {
                    await connection.rollback();
                }
                throw error;
            } finally {
                connection.release();
            }
        });
    }

    async function deleteMyAccount(req, res) {
        return handle(res, async () => {
            const connection = await database.getConnection();
            let started = false;
            let profileImage;
            try {
                await connection.beginTransaction();
                started = true;
                const [users] = await connection.query(
                    `SELECT id, role, phone, profile_image, account_deleted_at
                     FROM users WHERE id = ? FOR UPDATE`,
                    [req.user.id]
                );
                if (!users.length) {
                    throw userError(404, "User not found");
                }
                if (users[0].role !== "user") {
                    throw userError(403, "Only customer accounts can be deleted here");
                }
                if (users[0].account_deleted_at) {
                    await connection.commit();
                    started = false;
                    return res.status(200).json({
                        success: true,
                        message: "Account deleted successfully"
                    });
                }
                profileImage = users[0].profile_image;
                await connection.query(
                    `UPDATE refresh_sessions
                     SET revoked_at = UTC_TIMESTAMP()
                     WHERE user_id = ? AND revoked_at IS NULL`,
                    [req.user.id]
                );
                await connection.query(
                    "DELETE FROM auth_action_tokens WHERE user_id = ?",
                    [req.user.id]
                );
                await connection.query(
                    "DELETE FROM user_email_verifications WHERE user_id = ?",
                    [req.user.id]
                );
                await connection.query(
                    "DELETE FROM phone_otp_challenges WHERE phone = ?",
                    [users[0].phone]
                );
                await connection.query(
                    "DELETE FROM user_device_tokens WHERE user_id = ?",
                    [req.user.id]
                );
                await connection.query("DELETE FROM cart WHERE user_id = ?", [
                    req.user.id
                ]);
                await connection.query("DELETE FROM wishlist WHERE user_id = ?", [
                    req.user.id
                ]);
                await connection.query(
                    "DELETE FROM notifications WHERE user_id = ?",
                    [req.user.id]
                );
                await connection.query("DELETE FROM reviews WHERE user_id = ?", [
                    req.user.id
                ]);
                await connection.query(
                    `UPDATE addresses
                     SET name = 'Deleted Customer',
                         phone = '0000000000',
                         address = '[removed]',
                         city = '[removed]',
                         state = '[removed]',
                         pincode = '00000',
                         is_default = 0
                     WHERE user_id = ?`,
                    [req.user.id]
                );
                await connection.query(
                    `UPDATE users
                     SET name = ?, first_name = NULL, last_name = NULL,
                         email = NULL, phone = NULL, password = NULL,
                         google_subject = NULL, profile_image = NULL,
                         account_deleted_at = UTC_TIMESTAMP()
                     WHERE id = ?`,
                    [`Deleted Customer ${req.user.id}`, req.user.id]
                );
                await connection.commit();
                started = false;
            } catch (error) {
                if (started) {
                    await connection.rollback();
                }
                throw error;
            } finally {
                connection.release();
            }
            if (profileImage && profileImage.startsWith("/uploads/users/")) {
                const filePath = path.resolve(
                    __dirname,
                    "..",
                    profileImage.replace(/^\/uploads\//, "uploads/")
                );
                await unlinkFile(filePath).catch((error) => {
                    if (error.code !== "ENOENT") {
                        logger.error("Could not remove deleted customer's profile image", error);
                    }
                });
            }
            return res.status(200).json({
                success: true,
                message: "Account deleted successfully"
            });
        });
    }

    async function getAllUsers(req, res) {
        return handle(res, async () => {
            const [users] = await database.query(
                `SELECT id, name, email, phone, role, created_at
                 FROM users ORDER BY id DESC`
            );
            return res.status(200).json({
                message: "Users fetched successfully",
                users
            });
        });
    }

    async function getUserById(req, res) {
        return handle(res, async () => {
            const [users] = await database.query(
                `SELECT id, name, email, phone, role, created_at
                 FROM users WHERE id = ?`,
                [req.params.id]
            );
            if (!users.length) {
                return res.status(404).json({
                    message: "User not found"
                });
            }
            return res.status(200).json({
                message: "User fetched successfully",
                user: users[0]
            });
        });
    }

    return {
        changePassword,
        deleteMyAccount,
        getAllUsers,
        getMyProfile,
        getUserById,
        updateProfile,
        updateProfileImage
    };
}

const controller = createUserController();
module.exports = {
    ...controller,
    createUserController
};
