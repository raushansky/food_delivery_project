const express = require("express");

const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");
const restaurantUserController = require("../controllers/restaurantUserController");
const settlementController = require("../controllers/settlementController");

const {
    getDashboard,
    getAllUsers,
    getUserById,
    updateUserRole,
    deleteUser,
    getAllOrders,
    updateOrderStatus,
    getFinancialSummary,
    getPaymentSplitSummary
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

router.get(
    "/financial-summary",
    authMiddleware,
    adminMiddleware,
    getFinancialSummary
);

router.get(
    "/payment-splits",
    authMiddleware,
    adminMiddleware,
    getPaymentSplitSummary
);

router.get(
    "/settlements/summary",
    authMiddleware,
    adminMiddleware,
    settlementController.getAdminBalances
);
router.get(
    "/settlements",
    authMiddleware,
    adminMiddleware,
    settlementController.getSettlementHistory
);
router.get(
    "/settlements/cod-reconciliation",
    authMiddleware,
    adminMiddleware,
    settlementController.getCodReconciliation
);
router.get(
    "/settlements/:settlementId/events",
    authMiddleware,
    adminMiddleware,
    settlementController.getSettlementEvents
);
router.post(
    "/settlements",
    authMiddleware,
    adminMiddleware,
    settlementController.createSettlements
);
router.post(
    "/settlements/:settlementId/reconcile",
    authMiddleware,
    adminMiddleware,
    settlementController.reconcileSettlement
);
router.post(
    "/settlements/:settlementId/reverse",
    authMiddleware,
    adminMiddleware,
    settlementController.reverseSettlement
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

router.post(
    "/restaurant-users",
    authMiddleware,
    adminMiddleware,
    restaurantUserController.createRestaurantUser
);

router.put(
    "/restaurant-users/:id",
    authMiddleware,
    adminMiddleware,
    restaurantUserController.updateRestaurantUser
);

router.delete(
    "/restaurant-users/:id",
    authMiddleware,
    adminMiddleware,
    restaurantUserController.deactivateRestaurantUser
);


module.exports = router;