const db = require("../config/db").promise();


// Get User By Email
const getUserByEmail = async (email) => {
    const [rows] = await db.query(
        `SELECT *
         FROM users
         WHERE email = ?`,
        [email]
    );

    return rows[0];
};


// Get User By ID
const getUserById = async (id) => {
    const [rows] = await db.query(
        `SELECT
            id,
            name,
            email,
            phone,
            role,
            created_at
         FROM users
         WHERE id = ?`,
        [id]
    );

    return rows[0];
};


// Create User
const createUser = async (
    name,
    email,
    phone,
    password,
    role = "user"
) => {
    const [result] = await db.query(
        `INSERT INTO users
        (name, email, phone, password, role)
        VALUES (?, ?, ?, ?, ?)`,
        [
            name,
            email,
            phone,
            password,
            role
        ]
    );

    return result;
};


// Get My Profile
const getMyProfile = async (userId) => {
    const [rows] = await db.query(
        `SELECT
            id,
            name,
            email,
            phone,
            role,
            created_at
         FROM users
         WHERE id = ?`,
        [userId]
    );

    return rows[0];
};


// Update User Profile
const updateProfile = async (
    id,
    name,
    phone
) => {
    const [result] = await db.query(
        `UPDATE users
         SET name = ?,
             phone = ?
         WHERE id = ?`,
        [
            name,
            phone,
            id
        ]
    );

    return result;
};


// Update Password
const updatePassword = async (
    id,
    password
) => {
    const [result] = await db.query(
        `UPDATE users
         SET password = ?
         WHERE id = ?`,
        [
            password,
            id
        ]
    );

    return result;
};


// Get All Users
const getAllUsers = async () => {
    const [rows] = await db.query(
        `SELECT
            id,
            name,
            email,
            phone,
            role,
            created_at
         FROM users
         ORDER BY id DESC`
    );

    return rows;
};


// Update User Role
const updateUserRole = async (
    id,
    role
) => {
    const [result] = await db.query(
        `UPDATE users
         SET role = ?
         WHERE id = ?`,
        [
            role,
            id
        ]
    );

    return result;
};


// Delete User
const deleteUser = async (id) => {
    const [result] = await db.query(
        `DELETE FROM users
         WHERE id = ?`,
        [id]
    );

    return result;
};


// Check Email Exists
const emailExists = async (email) => {
    const [rows] = await db.query(
        `SELECT id
         FROM users
         WHERE email = ?`,
        [email]
    );

    return rows.length > 0;
};


module.exports = {
    getUserByEmail,
    getUserById,
    createUser,
    getMyProfile,
    updateProfile,
    updatePassword,
    getAllUsers,
    updateUserRole,
    deleteUser,
    emailExists
};