const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");

const {
    getMyProfile,
    updateProfile,
    changePassword,
    getAllUsers,
    getUserById,
    deleteMyAccount
} = require("../controllers/userController");


// Get My Profile
router.get(
    "/profile",
    authMiddleware,
    getMyProfile
);


// Update My Profile
router.put(
    "/profile",
    authMiddleware,
    updateProfile
);


// Change Password
router.put(
    "/change-password",
    authMiddleware,
    changePassword
);


// Get All Users
router.get(
    "/",
    authMiddleware,
    getAllUsers
);


// Get User By ID
router.get(
    "/:id",
    authMiddleware,
    getUserById
);


// Delete My Account
router.delete(
    "/account",
    authMiddleware,
    deleteMyAccount
);


module.exports = router;