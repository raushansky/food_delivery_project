const crypto = require("crypto");

const transferStatuses = new Set([
    "PENDING",
    "PROCESSING",
    "SUCCESS",
    "FAILED"
]);

function createMockTransferProvider() {
    function accountIdentifier(restaurantId) {
        return `test_restaurant_${restaurantId}`;
    }

    function simulateTransfer({
        settlementId,
        amountPaise,
        mockAccountId,
        status = "PENDING"
    }) {
        if (!Number.isSafeInteger(Number(settlementId)) ||
            Number(settlementId) <= 0 ||
            !Number.isSafeInteger(Number(amountPaise)) ||
            Number(amountPaise) <= 0 ||
            !/^test_restaurant_[1-9]\d*$/.test(mockAccountId) ||
            !transferStatuses.has(status)) {
            const error = new Error("Invalid mock transfer request");
            error.status = 400;
            throw error;
        }

        return {
            transferId: `mock_${settlementId}_${crypto.randomUUID()}`,
            accountId: mockAccountId,
            status,
            failureReason: status === "FAILED"
                ? "Simulated transfer failure"
                : null
        };
    }

    return {
        accountIdentifier,
        simulateTransfer
    };
}

module.exports = {
    createMockTransferProvider,
    transferStatuses
};
