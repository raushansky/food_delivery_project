const express = require("express");

const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");

const {
    getDashboard,
    getAllUsers,
    getUserById,
    updateUserRole,
    deleteUser,
    getAllOrders,
    updateOrderStatus
} = require("../controllers/adminController");


// ==========================================
// ADMIN DASHBOARD
// ==========================================

router.get(
    "/dashboard",
    authMiddleware,
    adminMiddleware,
    getDashboard
);


// ==========================================
// USERS
// ==========================================

// Get All Users
router.get(
    "/users",
    authMiddleware,
    adminMiddleware,
    getAllUsers
);


// Get User By ID
router.get(
    "/users/:id",
    authMiddleware,
    adminMiddleware,
    getUserById
);


// Update User Role
router.put(
    "/users/:id/role",
    authMiddleware,
    adminMiddleware,
    updateUserRole
);


// Delete User
router.delete(
    "/users/:id",
    authMiddleware,
    adminMiddleware,
    deleteUser
);


// ==========================================
// ORDERS
// ==========================================

// Get All Orders
router.get(
    "/orders",
    authMiddleware,
    adminMiddleware,
    getAllOrders
);


// Update Order Status
router.put(
    "/orders/:id/status",
    authMiddleware,
    adminMiddleware,
    updateOrderStatus
);


module.exports = router;