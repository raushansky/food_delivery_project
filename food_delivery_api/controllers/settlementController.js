const db = require("../config/db").promise();
const { createSettlementService } =
    require("../services/settlementService");

const settlementService = createSettlementService({ db });

function requireMockMode(res) {
    if (process.env.SETTLEMENT_MOCK_MODE === "true" &&
        process.env.NODE_ENV !== "production") {
        return true;
    }

    res.status(503).json({
        success: false,
        message: "Mock settlement mode is disabled; real transfers are not supported"
    });
    return false;
}

function sendError(res, error, operation) {
    if (!error.status || error.status >= 500) {
        console.error(`${operation} failed:`, error);
    }
    return res.status(error.status || 500).json({
        success: false,
        message: error.status && error.status < 500
            ? error.message
            : "Could not complete settlement request"
    });
}

async function getAdminBalances(req, res) {
    try {
        const balances = await settlementService.getBalances();
        return res.status(200).json({
            success: true,
            balances,
            transfers_enabled: false,
            transfer_provider: "mock"
        });
    } catch (error) {
        return sendError(res, error, "Admin settlement balances");
    }
}

async function getSettlementHistory(req, res) {
    try {
        const options = {};
        if (req.query.restaurant_id !== undefined) {
            options.restaurantId = req.query.restaurant_id;
        }
        if (req.query.status !== undefined) {
            options.status = req.query.status;
        }
        options.limit = req.query.limit;
        options.offset = req.query.offset;
        const settlements = await settlementService.getHistory(options);
        return res.status(200).json({
            success: true,
            settlements,
            transfers_enabled: false,
            transfer_provider: "mock"
        });
    } catch (error) {
        return sendError(res, error, "Admin settlement history");
    }
}

async function getSettlementEvents(req, res) {
    try {
        const events = await settlementService.getEvents({
            settlementId: req.params.settlementId
        });
        return res.status(200).json({ success: true, events });
    } catch (error) {
        return sendError(res, error, "Admin settlement events");
    }
}

async function createSettlements(req, res) {
    if (!requireMockMode(res)) {
        return undefined;
    }
    try {
        const body = req.body || {};
        const result = await settlementService.createSettlements({
            restaurantId: body.restaurant_id,
            idempotencyKey: req.get("Idempotency-Key"),
            simulateStatus: body.simulate_status
        });
        return res.status(201).json({
            success: true,
            ...result,
            transfers_enabled: false,
            transfer_provider: "mock"
        });
    } catch (error) {
        return sendError(res, error, "Create simulated settlements");
    }
}

async function reconcileSettlement(req, res) {
    if (!requireMockMode(res)) {
        return undefined;
    }
    try {
        const body = req.body || {};
        const result = await settlementService.reconcileSettlement({
            settlementId: req.params.settlementId,
            idempotencyKey: req.get("Idempotency-Key"),
            simulateStatus: body.simulate_status
        });
        return res.status(200).json({
            success: true,
            settlement: result,
            transfers_enabled: false,
            transfer_provider: "mock"
        });
    } catch (error) {
        return sendError(res, error, "Reconcile simulated settlement");
    }
}

async function reverseSettlement(req, res) {
    if (!requireMockMode(res)) {
        return undefined;
    }
    try {
        const result = await settlementService.reverseSettlement({
            settlementId: req.params.settlementId,
            idempotencyKey: req.get("Idempotency-Key")
        });
        return res.status(200).json({
            success: true,
            settlement: result,
            transfers_enabled: false,
            transfer_provider: "mock"
        });
    } catch (error) {
        return sendError(res, error, "Reverse simulated settlement");
    }
}

async function getCodReconciliation(req, res) {
    try {
        const reconciliation =
            await settlementService.getCodReconciliation();
        return res.status(200).json({
            success: true,
            reconciliation,
            cash_collection_is_confirmed_only: true
        });
    } catch (error) {
        return sendError(res, error, "COD reconciliation");
    }
}

async function getRestaurantSettlementBalances(req, res) {
    try {
        const balances = await settlementService.getBalances(
            req.authorizedRestaurantId
        );
        return res.status(200).json({
            success: true,
            balances: balances[0] || null,
            transfers_enabled: false,
            transfer_provider: "mock"
        });
    } catch (error) {
        return sendError(res, error, "Restaurant settlement balances");
    }
}

async function getRestaurantSettlementHistory(req, res) {
    try {
        const settlements = await settlementService.getHistory({
            restaurantId: req.authorizedRestaurantId,
            status: req.query.status,
            limit: req.query.limit,
            offset: req.query.offset
        });
        return res.status(200).json({
            success: true,
            settlements,
            transfers_enabled: false,
            transfer_provider: "mock"
        });
    } catch (error) {
        return sendError(res, error, "Restaurant settlement history");
    }
}

async function getRestaurantSettlementEvents(req, res) {
    try {
        const events = await settlementService.getEvents({
            settlementId: req.params.settlementId,
            restaurantId: req.authorizedRestaurantId
        });
        return res.status(200).json({ success: true, events });
    } catch (error) {
        return sendError(res, error, "Restaurant settlement events");
    }
}

module.exports = {
    getAdminBalances,
    getSettlementHistory,
    getSettlementEvents,
    createSettlements,
    reconcileSettlement,
    reverseSettlement,
    getCodReconciliation,
    getRestaurantSettlementBalances,
    getRestaurantSettlementHistory,
    getRestaurantSettlementEvents
};
