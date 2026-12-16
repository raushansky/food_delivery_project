async function cancelParentOrderSuborders({
    orderId,
    suborders,
    cancellationService,
    actorUserId,
    logger = console
}) {
    const results = [];

    for (const suborder of suborders) {
        const restaurantId = Number(suborder.restaurant_id);
        const baseResult = {
            suborder_id: suborder.id,
            restaurant_id: restaurantId,
            suborder_status: suborder.status
        };
        if (suborder.status === "Cancelled" &&
            !suborder.refund_idempotency_key) {
            results.push({
                ...baseResult,
                refund_status: "MANUAL_RECONCILIATION_REQUIRED",
                retry_with_same_idempotency_key: false,
                error: "Cancelled sub-order has no durable refund record"
            });
            continue;
        }

        const idempotencyKey = suborder.refund_idempotency_key ||
            `cancel-order-${orderId}-${suborder.id}`;
        try {
            const result = await cancellationService.cancelRestaurantSuborder({
                orderId,
                restaurantId,
                idempotencyKey,
                actorRole: "customer",
                actorUserId
            });
            results.push({
                ...baseResult,
                suborder_status: "Cancelled",
                refund_id: result.refundId,
                refund_amount_paise: result.refundAmountPaise,
                refund_status: result.refundStatus,
                already_processed: result.alreadyProcessed,
                retry_with_same_idempotency_key:
                    Boolean(result.retryWithSameIdempotencyKey)
            });
        } catch (error) {
            logger.error(
                `Cancel restaurant sub-order ${suborder.id} failed:`,
                error
            );
            results.push({
                ...baseResult,
                suborder_status: "UNKNOWN",
                refund_status: "ERROR",
                retry_with_same_idempotency_key:
                    !error.status || [408, 429, 500, 502, 503].includes(error.status),
                error: error.status
                    ? `${error.message}; refresh the order before retrying`
                    : "Cancellation request failed; refresh the order before retrying"
            });
        }
    }

    return results;
}

function getParentCancellationOutcome(results) {
    const hasFailure = results.some((result) =>
        result.refund_status === "FAILED"
    );
    const needsReconciliation = results.some((result) =>
        ["RECONCILIATION_REQUIRED", "MANUAL_RECONCILIATION_REQUIRED", "ERROR"]
            .includes(result.refund_status)
    );
    const isProcessing = results.some((result) =>
        ["PENDING", "PROCESSING"].includes(result.refund_status)
    );
    const completed = results.every((result) =>
        ["PROCESSED", "NOT_REQUIRED"].includes(result.refund_status)
    );

    return {
        statusCode: hasFailure ? 502 : needsReconciliation ? 503 :
            isProcessing ? 202 : 200,
        success: completed,
        message: hasFailure
            ? "Order was cancelled, but one or more refunds failed"
            : needsReconciliation
                ? "Order cancellation is incomplete; review the listed sub-orders"
                : isProcessing
                    ? "Order cancellation was recorded; one or more refunds are processing"
                    : "Order cancelled successfully"
    };
}

module.exports = {
    cancelParentOrderSuborders,
    getParentCancellationOutcome
};
