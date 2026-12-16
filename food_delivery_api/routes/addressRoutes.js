const express = require("express");

const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");

const {
    addAddress,
    getAddresses,
    getAddressById,
    updateAddress,
    deleteAddress,
    setDefaultAddress
} = require("../controllers/addressController");


// Add Address
router.post(
    "/",
    authMiddleware,
    addAddress
);


// Get My Addresses
router.get(
    "/",
    authMiddleware,
    getAddresses
);


// Get Address By ID
router.get(
    "/:id",
    authMiddleware,
    getAddressById
);


// Update Address
router.put(
    "/:id",
    authMiddleware,
    updateAddress
);

router.put(
    "/:id/default",
    authMiddleware,
    setDefaultAddress
);


// Delete Address
router.delete(
    "/:id",
    authMiddleware,
    deleteAddress
);


module.exports = router;