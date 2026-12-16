const crypto = require("crypto");
const { paiseToRupees } = require("../utils/paymentUtils");
const { createMockTransferProvider, transferStatuses } =
    require("./mockTransferProvider");

function serviceError(message, status = 400) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function validId(value, label) {
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id <= 0) {
        throw serviceError(`${label} must be a positive integer`);
    }
    return id;
}

function validIdempotencyKey(value) {
    if (typeof value !== "string" ||
        !/^[A-Za-z0-9._:-]{8,100}$/.test(value)) {
        throw serviceError("A valid Idempotency-Key header is required");
    }
    return value;
}

function operationKey(prefix, settlementId, idempotencyKey) {
    const digest = crypto.createHash("sha256")
        .update(idempotencyKey)
        .digest("hex")
        .slice(0, 32);
    return `${prefix}:${settlementId}:${digest}`;
}

function createSettlementService({
    db,
    transferProvider = createMockTransferProvider()
}) {
    if (!db || typeof db.getConnection !== "function" ||
        typeof db.query !== "function") {
        throw new Error("A MySQL-compatible database pool is required");
    }

    async function inTransaction(work) {
        const connection = await db.getConnection();
        let transactionOpen = false;
        try {
            await connection.beginTransaction();
            transactionOpen = true;
            const result = await work(connection);
            await connection.commit();
            transactionOpen = false;
            return result;
        } catch (error) {
            if (transactionOpen) {
                try {
                    await connection.rollback();
                } catch (rollbackError) {
                    error.rollbackError = rollbackError;
                }
            }
            throw error;
        } finally {
            connection.release();
        }
    }

    async function insertEvent(connection, {
        settlementId,
        eventType,
        previousStatus,
        status,
        amountPaise,
        attemptNumber,
        transferId,
        failureReason,
        idempotencyKey
    }) {
        await connection.query(
            `INSERT INTO settlement_events
                (settlement_id, event_type, previous_status,
                 settlement_status, amount_paise, attempt_number,
                 transfer_id, failure_reason, idempotency_key)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                settlementId,
                eventType,
                previousStatus,
                status,
                amountPaise,
                attemptNumber,
                transferId,
                failureReason,
                idempotencyKey
            ]
        );
    }

    async function createSettlements({
        restaurantId: rawRestaurantId,
        idempotencyKey: rawIdempotencyKey,
        simulateStatus = "PENDING"
    }) {
        const restaurantId = validId(rawRestaurantId, "restaurant_id");
        const idempotencyKey = validIdempotencyKey(rawIdempotencyKey);
        if (!transferStatuses.has(simulateStatus)) {
            throw serviceError("simulate_status must be PENDING, PROCESSING, SUCCESS, or FAILED");
        }

        return inTransaction(async (connection) => {
            const [candidates] = await connection.query(
                `SELECT splits.id AS payment_split_id,
                        splits.payment_id, splits.restaurant_id,
                        splits.restaurant_suborder_id,
                        splits.net_amount_paise,
                        splits.refund_adjustment_paise
                 FROM payment_splits AS splits
                 INNER JOIN restaurant_suborders AS suborders
                    ON suborders.id = splits.restaurant_suborder_id
                 INNER JOIN payments
                    ON payments.id = splits.payment_id
                 WHERE splits.restaurant_id = ?
                   AND splits.status = 'AVAILABLE'
                   AND suborders.status = 'Delivered'
                   AND splits.net_amount_paise >
                       splits.refund_adjustment_paise
                   AND (
                        (payments.payment_method = 'Razorpay'
                         AND payments.status = 'Success')
                     OR (payments.payment_method = 'COD'
                         AND payments.status = 'Paid')
                   )
                   AND NOT EXISTS (
                       SELECT 1
                       FROM settlements
                       WHERE settlements.payment_split_id = splits.id
                   )
                 ORDER BY splits.id
                 FOR UPDATE`,
                [restaurantId]
            );

            const settlements = [];
            for (const candidate of candidates) {
                const netAmountPaise = Number(candidate.net_amount_paise);
                const refundAdjustmentPaise = Number(
                    candidate.refund_adjustment_paise
                );
                const amountPaise =
                    netAmountPaise - refundAdjustmentPaise;
                if (!Number.isSafeInteger(netAmountPaise) ||
                    !Number.isSafeInteger(refundAdjustmentPaise) ||
                    !Number.isSafeInteger(amountPaise) ||
                    amountPaise <= 0) {
                    throw serviceError(
                        "A payment split has an invalid settlement balance",
                        409
                    );
                }

                const [insertResult] = await connection.query(
                    `INSERT INTO settlements
                        (vendor_id, payment_split_id, amount,
                         gateway_transfer_id, settlement_status, settled_at,
                         amount_paise, idempotency_key, provider,
                         mock_account_id, failure_reason, attempt_count,
                         is_simulated)
                     VALUES (?, ?, ?, NULL, 'PENDING', NULL, ?, ?, 'mock',
                             ?, NULL, 1, TRUE)`,
                    [
                        restaurantId,
                        candidate.payment_split_id,
                        paiseToRupees(amountPaise),
                        amountPaise,
                        operationKey(
                            "settlement",
                            candidate.payment_split_id,
                            idempotencyKey
                        ),
                        transferProvider.accountIdentifier(restaurantId)
                    ]
                );
                const settlementId = Number(insertResult.insertId);
                const mockAccountId =
                    transferProvider.accountIdentifier(restaurantId);
                const transfer = transferProvider.simulateTransfer({
                    settlementId,
                    amountPaise,
                    mockAccountId,
                    status: simulateStatus
                });

                await insertEvent(connection, {
                    settlementId,
                    eventType: "CREATED",
                    previousStatus: null,
                    status: "PENDING",
                    amountPaise,
                    attemptNumber: 1,
                    transferId: null,
                    failureReason: null,
                    idempotencyKey: `settlement-created:${settlementId}`
                });

                if (transfer.status === "PROCESSING" ||
                    transfer.status === "SUCCESS" ||
                    transfer.status === "FAILED") {
                    await insertEvent(connection, {
                        settlementId,
                        eventType: "TRANSFER_PROCESSING",
                        previousStatus: "PENDING",
                        status: "PROCESSING",
                        amountPaise,
                        attemptNumber: 1,
                        transferId: transfer.transferId,
                        failureReason: null,
                        idempotencyKey: `settlement-processing:${settlementId}`
                    });
                }

                if (transfer.status !== "PENDING" &&
                    transfer.status !== "PROCESSING") {
                    await insertEvent(connection, {
                        settlementId,
                        eventType: "TRANSFER_RESULT",
                        previousStatus: "PROCESSING",
                        status: transfer.status,
                        amountPaise,
                        attemptNumber: 1,
                        transferId: transfer.transferId,
                        failureReason: transfer.failureReason,
                        idempotencyKey:
                            `settlement-result:${settlementId}:${transfer.status}`
                    });
                }

                await connection.query(
                    `UPDATE settlements
                     SET gateway_transfer_id = ?,
                         settlement_status = ?,
                         settled_at = CASE WHEN ? = 'SUCCESS'
                             THEN CURRENT_TIMESTAMP ELSE NULL END,
                         failure_reason = ?,
                         updated_at = CURRENT_TIMESTAMP
                     WHERE id = ?`,
                    [
                        transfer.transferId,
                        transfer.status,
                        transfer.status,
                        transfer.failureReason,
                        settlementId
                    ]
                );
                await connection.query(
                    `UPDATE payment_splits
                     SET transfer_status = ?, gateway_transfer_id = ?,
                         updated_at = CURRENT_TIMESTAMP
                     WHERE id = ?`,
                    [
                        transfer.status,
                        transfer.transferId,
                        candidate.payment_split_id
                    ]
                );
                settlements.push({
                    id: settlementId,
                    payment_split_id: Number(candidate.payment_split_id),
                    restaurant_id: restaurantId,
                    amount_paise: amountPaise,
                    status: transfer.status,
                    simulated: true
                });
            }

            return {
                created_count: settlements.length,
                settlements
            };
        });
    }

    async function reconcileSettlement({
        settlementId: rawSettlementId,
        idempotencyKey: rawIdempotencyKey,
        simulateStatus
    }) {
        const settlementId = validId(rawSettlementId, "settlement_id");
        const idempotencyKey = validIdempotencyKey(rawIdempotencyKey);
        if (!transferStatuses.has(simulateStatus)) {
            throw serviceError("simulate_status must be PENDING, PROCESSING, SUCCESS, or FAILED");
        }

        return inTransaction(async (connection) => {
            const [rows] = await connection.query(
                `SELECT settlements.id, settlements.payment_split_id,
                        settlements.settlement_status,
                        settlements.amount_paise,
                        settlements.attempt_count,
                        settlements.is_simulated,
                        splits.restaurant_id, splits.status AS split_status,
                        splits.net_amount_paise,
                        splits.refund_adjustment_paise,
                        suborders.status AS suborder_status
                 FROM settlements
                 INNER JOIN payment_splits AS splits
                    ON splits.id = settlements.payment_split_id
                 INNER JOIN restaurant_suborders AS suborders
                    ON suborders.id = splits.restaurant_suborder_id
                 WHERE settlements.id = ?
                 FOR UPDATE`,
                [settlementId]
            );
            if (rows.length !== 1) {
                throw serviceError("Settlement not found", 404);
            }
            const settlement = rows[0];
            const eventKey = operationKey(
                "reconcile",
                settlementId,
                idempotencyKey
            );
            const [priorEvents] = await connection.query(
                `SELECT id
                 FROM settlement_events
                 WHERE idempotency_key = ?
                 LIMIT 1`,
                [eventKey]
            );
            if (priorEvents.length > 0) {
                return {
                    id: settlementId,
                    status: settlement.settlement_status,
                    already_processed: true
                };
            }
            if (!settlement.is_simulated) {
                throw serviceError("Only simulated settlements can be reconciled", 409);
            }
            if (!["PENDING", "PROCESSING", "FAILED"].includes(
                settlement.settlement_status
            )) {
                throw serviceError(
                    "Only pending, processing, or failed settlements can be reconciled",
                    409
                );
            }
            if (settlement.split_status !== "AVAILABLE" ||
                settlement.suborder_status !== "Delivered" ||
                Number(settlement.refund_adjustment_paise) >=
                    Number(settlement.net_amount_paise)) {
                throw serviceError(
                    "The restaurant sub-order is no longer eligible for settlement",
                    409
                );
            }

            const netAmountPaise = Number(settlement.net_amount_paise);
            const refundAdjustmentPaise = Number(
                settlement.refund_adjustment_paise
            );
            const amountPaise = netAmountPaise - refundAdjustmentPaise;
            if (!Number.isSafeInteger(netAmountPaise) ||
                !Number.isSafeInteger(refundAdjustmentPaise) ||
                !Number.isSafeInteger(amountPaise) ||
                amountPaise <= 0) {
                throw serviceError("Settlement amount is invalid", 409);
            }
            const attemptNumber = Number(settlement.attempt_count) + 1;
            const mockAccountId = transferProvider.accountIdentifier(
                Number(settlement.restaurant_id)
            );
            const transfer = transferProvider.simulateTransfer({
                settlementId,
                amountPaise,
                mockAccountId,
                status: simulateStatus
            });
            const eventIdempotencyKey = operationKey(
                "reconcile",
                settlementId,
                idempotencyKey
            );

            if (transfer.status === "PROCESSING" ||
                transfer.status === "SUCCESS" ||
                transfer.status === "FAILED") {
                await insertEvent(connection, {
                    settlementId,
                    eventType: "TRANSFER_PROCESSING",
                    previousStatus: settlement.settlement_status,
                    status: "PROCESSING",
                    amountPaise,
                    attemptNumber,
                    transferId: transfer.transferId,
                    failureReason: null,
                    idempotencyKey: transfer.status === "PROCESSING"
                        ? eventIdempotencyKey
                        : `${eventIdempotencyKey}:processing`
                });
            }

            if (transfer.status !== "PROCESSING") {
                await insertEvent(connection, {
                    settlementId,
                    eventType: "RECONCILED",
                    previousStatus: transfer.status === "PENDING"
                        ? settlement.settlement_status
                        : "PROCESSING",
                    status: transfer.status,
                    amountPaise,
                    attemptNumber,
                    transferId: transfer.transferId,
                    failureReason: transfer.failureReason,
                    idempotencyKey: eventIdempotencyKey
                });
            }
            await connection.query(
                `UPDATE settlements
                 SET amount = ?, amount_paise = ?,
                     gateway_transfer_id = ?, settlement_status = ?,
                     settled_at = CASE WHEN ? = 'SUCCESS'
                         THEN CURRENT_TIMESTAMP ELSE NULL END,
                     reversed_at = NULL, failure_reason = ?,
                     attempt_count = ?, updated_at = CURRENT_TIMESTAMP
                 WHERE id = ?`,
                [
                    paiseToRupees(amountPaise),
                    amountPaise,
                    transfer.transferId,
                    transfer.status,
                    transfer.status,
                    transfer.failureReason,
                    attemptNumber,
                    settlementId
                ]
            );
            await connection.query(
                `UPDATE payment_splits
                 SET transfer_status = ?, gateway_transfer_id = ?,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = ?`,
                [
                    transfer.status,
                    transfer.transferId,
                    settlement.payment_split_id
                ]
            );

            return {
                id: settlementId,
                status: transfer.status,
                amount_paise: amountPaise,
                already_processed: false,
                simulated: true
            };
        });
    }

    async function reverseSettlement({
        settlementId: rawSettlementId,
        idempotencyKey: rawIdempotencyKey
    }) {
        const settlementId = validId(rawSettlementId, "settlement_id");
        const idempotencyKey = validIdempotencyKey(rawIdempotencyKey);

        return inTransaction(async (connection) => {
            const [rows] = await connection.query(
                `SELECT settlements.id, settlements.payment_split_id,
                        settlements.settlement_status,
                        settlements.amount_paise,
                        settlements.attempt_count,
                        settlements.is_simulated
                 FROM settlements
                 WHERE settlements.id = ?
                 FOR UPDATE`,
                [settlementId]
            );
            if (rows.length !== 1) {
                throw serviceError("Settlement not found", 404);
            }
            const settlement = rows[0];
            const eventKey = operationKey(
                "reverse",
                settlementId,
                idempotencyKey
            );
            const [priorEvents] = await connection.query(
                `SELECT id FROM settlement_events
                 WHERE idempotency_key = ? LIMIT 1`,
                [eventKey]
            );
            if (priorEvents.length > 0) {
                return {
                    id: settlementId,
                    status: "REVERSED",
                    already_processed: true
                };
            }
            if (!settlement.is_simulated) {
                throw serviceError("Only simulated settlements can be reversed", 409);
            }
            if (settlement.settlement_status !== "SUCCESS") {
                throw serviceError("Only successful settlements can be reversed", 409);
            }

            await insertEvent(connection, {
                settlementId,
                eventType: "REVERSED",
                previousStatus: "SUCCESS",
                status: "REVERSED",
                amountPaise: Number(settlement.amount_paise),
                attemptNumber: Number(settlement.attempt_count),
                transferId: null,
                failureReason: null,
                idempotencyKey: eventKey
            });
            await connection.query(
                `UPDATE settlements
                 SET settlement_status = 'REVERSED',
                     reversed_at = CURRENT_TIMESTAMP,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = ?`,
                [settlementId]
            );
            await connection.query(
                `UPDATE payment_splits
                 SET transfer_status = 'REVERSED',
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = ?`,
                [settlement.payment_split_id]
            );

            return {
                id: settlementId,
                status: "REVERSED",
                already_processed: false,
                simulated: true
            };
        });
    }

    async function getBalances(restaurantId) {
        const values = [];
        let restaurantFilter = "";
        if (restaurantId !== undefined) {
            values.push(validId(restaurantId, "restaurant_id"));
            restaurantFilter = "WHERE restaurants.id = ?";
        }

        const [rows] = await db.query(
            `SELECT restaurants.id AS restaurant_id,
                    restaurants.name AS restaurant_name,
                    COUNT(DISTINCT CASE
                        WHEN splits.status = 'AVAILABLE'
                             AND suborders.status = 'Delivered'
                        THEN splits.restaurant_suborder_id
                        ELSE NULL
                    END) AS delivered_suborders,
                    COALESCE(SUM(splits.gross_amount_paise), 0)
                        AS gross_food_sales_paise,
                    COALESCE(SUM(splits.commission_amount_paise), 0)
                        AS commission_total_paise,
                    COALESCE(SUM(splits.refund_adjustment_paise), 0)
                        AS refund_adjustment_paise,
                    COALESCE(SUM(
                        CASE WHEN splits.status = 'AVAILABLE'
                                  AND suborders.status NOT IN ('Delivered', 'Cancelled')
                             THEN GREATEST(
                                 splits.net_amount_paise -
                                     splits.refund_adjustment_paise,
                                 0
                             )
                             ELSE 0
                        END
                    ), 0) AS pending_paise,
                    COALESCE(SUM(
                        CASE WHEN splits.status = 'AVAILABLE'
                                  AND suborders.status = 'Delivered'
                                  AND (
                                      (payments.payment_method = 'Razorpay'
                                       AND payments.status = 'Success')
                                   OR (payments.payment_method = 'COD'
                                       AND payments.status = 'Paid')
                                  )
                                  AND splits.refund_adjustment_paise <=
                                      splits.net_amount_paise
                                  AND (
                                      settlements.id IS NULL
                                      OR settlements.settlement_status IN
                                          ('FAILED', 'REVERSED')
                                  )
                             THEN splits.net_amount_paise -
                                  splits.refund_adjustment_paise
                             ELSE 0
                        END
                    ), 0) AS available_paise,
                    COALESCE(SUM(
                        CASE WHEN splits.status = 'AVAILABLE'
                                  AND suborders.status = 'Delivered'
                                  AND (
                                      (payments.payment_method = 'Razorpay'
                                       AND payments.status = 'Success')
                                   OR (payments.payment_method = 'COD'
                                       AND payments.status = 'Paid')
                                  )
                                  AND splits.refund_adjustment_paise <=
                                      splits.net_amount_paise
                                  AND (
                                      settlements.id IS NULL
                                      OR settlements.settlement_status IN
                                          ('FAILED', 'REVERSED')
                                  )
                             THEN splits.net_amount_paise -
                                  splits.refund_adjustment_paise
                             ELSE 0
                        END
                    ), 0) AS available_earnings_paise,
                    COALESCE(SUM(splits.refund_adjustment_paise), 0)
                        AS refunded_adjustment_paise,
                    COALESCE(SUM(splits.refund_adjustment_paise), 0)
                        AS refunded_paise,
                    COALESCE(SUM(
                        CASE WHEN settlements.is_simulated = TRUE
                                  AND settlements.settlement_status = 'SUCCESS'
                             THEN settlements.amount_paise
                             ELSE 0
                        END
                    ), 0) AS simulated_settled_paise,
                    COALESCE(SUM(
                        CASE WHEN settlements.settlement_status IN
                                      ('PENDING', 'PROCESSING')
                             THEN settlements.amount_paise
                             ELSE 0
                        END
                    ), 0) AS reserved_paise,
                    COALESCE(SUM(
                        CASE WHEN settlements.settlement_status = 'FAILED'
                             THEN settlements.amount_paise
                             ELSE 0
                        END
                    ), 0) AS failed_transfer_paise,
                    COALESCE(SUM(splits.delivery_fee_paise), 0)
                        AS delivery_fee_paise,
                    COALESCE(SUM(splits.tax_amount_paise), 0)
                        AS tax_amount_paise,
                    COALESCE(SUM(splits.discount_amount_paise), 0)
                        AS discount_amount_paise,
                    CAST(COALESCE(SUM(splits.gross_amount_paise), 0) / 100
                        AS DECIMAL(20,2)) AS gross_food_sales,
                    CAST(COALESCE(SUM(splits.commission_amount_paise), 0) / 100
                        AS DECIMAL(20,2)) AS commission_total,
                    CAST(COALESCE(SUM(
                        CASE WHEN splits.status = 'AVAILABLE'
                                  AND suborders.status = 'Delivered'
                                  AND (
                                      (payments.payment_method = 'Razorpay'
                                       AND payments.status = 'Success')
                                   OR (payments.payment_method = 'COD'
                                       AND payments.status = 'Paid')
                                  )
                                  AND splits.refund_adjustment_paise <=
                                      splits.net_amount_paise
                                  AND (
                                      settlements.id IS NULL
                                      OR settlements.settlement_status IN
                                          ('FAILED', 'REVERSED')
                                  )
                             THEN splits.net_amount_paise -
                                  splits.refund_adjustment_paise
                             ELSE 0
                        END
                    ), 0) / 100 AS DECIMAL(20,2))
                        AS estimated_restaurant_earnings
             FROM restaurants
             LEFT JOIN payment_splits AS splits
                ON splits.restaurant_id = restaurants.id
               AND splits.restaurant_suborder_id IS NOT NULL
             LEFT JOIN restaurant_suborders AS suborders
                ON suborders.id = splits.restaurant_suborder_id
             LEFT JOIN payments
                ON payments.id = splits.payment_id
             LEFT JOIN settlements
                ON settlements.payment_split_id = splits.id
             ${restaurantFilter}
             GROUP BY restaurants.id, restaurants.name
             ORDER BY restaurants.id`,
            values
        );
        return rows;
    }

    async function getCodReconciliation() {
        const [rows] = await db.query(
            `SELECT suborders.restaurant_id,
                    restaurants.name AS restaurant_name,
                    COALESCE(SUM(
                        CASE WHEN payments.payment_method = 'COD'
                                  AND (
                                      payments.status IS NULL
                                      OR payments.status <> 'Paid'
                                  )
                                  AND suborders.status = 'Delivered'
                             THEN suborders.refundable_amount_paise
                             ELSE 0
                        END
                    ), 0) AS uncollected_cash_due_paise,
                    COALESCE(SUM(
                        CASE WHEN payments.payment_method = 'COD'
                                  AND (
                                      payments.status IS NULL
                                      OR payments.status <> 'Paid'
                                  )
                                  AND suborders.status = 'Delivered'
                             THEN suborders.delivery_fee_paise
                             ELSE 0
                        END
                    ), 0) AS uncollected_delivery_fee_paise,
                    COALESCE(SUM(
                        CASE WHEN payments.payment_method = 'COD'
                                  AND (
                                      payments.status IS NULL
                                      OR payments.status <> 'Paid'
                                  )
                                  AND suborders.status = 'Delivered'
                             THEN suborders.tax_amount_paise
                             ELSE 0
                        END
                    ), 0) AS uncollected_tax_amount_paise,
                    COALESCE(SUM(
                        CASE WHEN payments.payment_method = 'COD'
                                  AND payments.status = 'Paid'
                                  AND suborders.status = 'Delivered'
                             THEN suborders.refundable_amount_paise
                             ELSE 0
                        END
                    ), 0) AS collected_cash_paise,
                    COALESCE(SUM(
                        CASE WHEN payments.payment_method = 'COD'
                                  AND payments.status = 'Paid'
                                  AND suborders.status = 'Delivered'
                             THEN suborders.delivery_fee_paise
                             ELSE 0
                        END
                    ), 0) AS collected_delivery_fee_paise,
                    COALESCE(SUM(
                        CASE WHEN payments.payment_method = 'COD'
                                  AND payments.status = 'Paid'
                                  AND suborders.status = 'Delivered'
                             THEN suborders.tax_amount_paise
                             ELSE 0
                        END
                    ), 0) AS collected_tax_amount_paise,
                    COALESCE(SUM(
                        CASE WHEN payments.payment_method = 'COD'
                                  AND payments.status = 'Paid'
                                  AND suborders.status = 'Delivered'
                             THEN suborders.discount_amount_paise
                             ELSE 0
                        END
                    ), 0) AS collected_discount_amount_paise,
                    COALESCE(SUM(
                        CASE WHEN payments.payment_method = 'COD'
                                  AND payments.status = 'Paid'
                                  AND splits.status = 'AVAILABLE'
                             THEN GREATEST(
                                 splits.net_amount_paise -
                                     splits.refund_adjustment_paise,
                                 0
                             )
                             ELSE 0
                        END
                    ), 0) AS collected_restaurant_earnings_paise,
                    COALESCE(SUM(
                        CASE WHEN payments.payment_method = 'COD'
                                  AND payments.status = 'Paid'
                             THEN splits.commission_amount_paise
                             ELSE 0
                        END
                    ), 0) AS collected_commission_paise
             FROM restaurant_suborders AS suborders
             INNER JOIN restaurants
                ON restaurants.id = suborders.restaurant_id
             INNER JOIN payments
                ON payments.order_id = suborders.parent_order_id
             LEFT JOIN payment_splits AS splits
                ON splits.restaurant_suborder_id = suborders.id
             GROUP BY suborders.restaurant_id, restaurants.name
             ORDER BY suborders.restaurant_id`
        );
        return rows;
    }

    async function getHistory({
        restaurantId,
        status,
        limit: rawLimit = 50,
        offset: rawOffset = 0
    } = {}) {
        const filters = [];
        const values = [];
        const limit = Number(rawLimit);
        const offset = Number(rawOffset);
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 200 ||
            !Number.isSafeInteger(offset) || offset < 0) {
            throw serviceError(
                "limit must be 1-200 and offset must be a non-negative integer"
            );
        }
        if (restaurantId !== undefined) {
            filters.push("settlements.vendor_id = ?");
            values.push(validId(restaurantId, "restaurant_id"));
        }
        if (status !== undefined) {
            const allowedStatuses = new Set([
                "PENDING",
                "PROCESSING",
                "SUCCESS",
                "FAILED",
                "REVERSED"
            ]);
            if (!allowedStatuses.has(status)) {
                throw serviceError("status is not a valid settlement status");
            }
            filters.push("settlements.settlement_status = ?");
            values.push(status);
        }
        const whereClause = filters.length > 0
            ? `WHERE ${filters.join(" AND ")}`
            : "";
        const [rows] = await db.query(
            `SELECT settlements.id, settlements.vendor_id AS restaurant_id,
                    settlements.payment_split_id, settlements.amount_paise,
                    settlements.settlement_status AS status,
                    settlements.provider, settlements.mock_account_id,
                    settlements.gateway_transfer_id AS transfer_id,
                    settlements.failure_reason, settlements.attempt_count,
                    settlements.is_simulated, settlements.settled_at,
                    settlements.reversed_at, settlements.created_at,
                    settlements.updated_at
             FROM settlements
             ${whereClause}
              ORDER BY settlements.created_at DESC, settlements.id DESC
              LIMIT ? OFFSET ?`,
             [...values, limit, offset]
        );
        return rows;
    }

    async function getEvents({ settlementId: rawSettlementId, restaurantId }) {
        const settlementId = validId(rawSettlementId, "settlement_id");
        const values = [settlementId];
        let restaurantFilter = "";
        if (restaurantId !== undefined) {
            restaurantFilter = "AND settlements.vendor_id = ?";
            values.push(validId(restaurantId, "restaurant_id"));
        }
        const [rows] = await db.query(
            `SELECT events.id, events.settlement_id, events.event_type,
                    events.previous_status, events.settlement_status AS status,
                    events.amount_paise, events.attempt_number,
                    events.transfer_id, events.failure_reason, events.created_at
             FROM settlement_events AS events
             INNER JOIN settlements
                ON settlements.id = events.settlement_id
             WHERE events.settlement_id = ?
             ${restaurantFilter}
             ORDER BY events.created_at, events.id`,
            values
        );
        return rows;
    }

    return {
        createSettlements,
        reconcileSettlement,
        reverseSettlement,
        getBalances,
        getCodReconciliation,
        getHistory,
        getEvents
    };
}

module.exports = {
    createSettlementService,
    serviceError
};
