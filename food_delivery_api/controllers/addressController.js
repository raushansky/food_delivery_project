const db = require("../config/db").promise();
const { createCustomerAddressService } =
    require("../services/customerAddressService");

function createAddressController({
    database = db,
    logger = console
} = {}) {
    const addresses = createCustomerAddressService({ db: database });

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
            logger.error("Customer address request failed:", error);
            return res.status(500).json({
                success: false,
                message: "Could not process address request"
            });
        }
    }

    function addAddress(req, res) {
        return handle(res, async () => {
            const result = await addresses.add(req.user.id, req.body);
            return res.status(201).json({
                success: true,
                message: "Address added successfully",
                addressId: result.id,
                is_default: result.is_default
            });
        });
    }

    function getAddresses(req, res) {
        return handle(res, async () => {
            const rows = await addresses.list(req.user.id);
            return res.status(200).json({
                success: true,
                count: rows.length,
                addresses: rows
            });
        });
    }

    function getAddressById(req, res) {
        return handle(res, async () => {
            const address = await addresses.get(req.user.id, req.params.id);
            if (!address) {
                return res.status(404).json({
                    success: false,
                    message: "Address not found"
                });
            }
            return res.status(200).json({ success: true, address });
        });
    }

    function updateAddress(req, res) {
        return handle(res, async () => {
            const result = await addresses.update(
                req.user.id,
                req.params.id,
                req.body
            );
            return res.status(200).json({
                success: true,
                message: "Address updated successfully",
                is_default: result.is_default
            });
        });
    }

    function setDefaultAddress(req, res) {
        return handle(res, async () => {
            await addresses.setDefault(req.user.id, req.params.id);
            return res.status(200).json({
                success: true,
                message: "Default address updated successfully"
            });
        });
    }

    function deleteAddress(req, res) {
        return handle(res, async () => {
            await addresses.remove(req.user.id, req.params.id);
            return res.status(200).json({
                success: true,
                message: "Address deleted successfully"
            });
        });
    }

    return {
        addAddress,
        deleteAddress,
        getAddressById,
        getAddresses,
        setDefaultAddress,
        updateAddress
    };
}

const controller = createAddressController();
module.exports = {
    ...controller,
    createAddressController
};
