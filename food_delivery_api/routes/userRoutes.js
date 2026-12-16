const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");
const upload = require("../middleware/uploadMiddleware");
const asyncHandler = require("../middleware/asyncHandler");

const {
    getMyProfile,
    updateProfile,
    changePassword,
    getAllUsers,
    getUserById,
    deleteMyAccount,
    updateProfileImage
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
    asyncHandler(updateProfile)
);

router.put(
    "/profile-image",
    authMiddleware,
    upload.single("profileImage"),
    upload.validateImageContent,
    asyncHandler(updateProfileImage)
);


// Change Password
router.put(
    "/change-password",
    authMiddleware,
    asyncHandler(changePassword)
);


// Get All Users
router.get(
    "/",
    authMiddleware,
    adminMiddleware,
    getAllUsers
);


// Get User By ID
router.get(
    "/:id",
    authMiddleware,
    adminMiddleware,
    getUserById
);


// Delete My Account
router.delete(
    "/account",
    authMiddleware,
    asyncHandler(deleteMyAccount)
);


module.exports = router;