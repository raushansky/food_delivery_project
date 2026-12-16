const crypto = require("crypto");
const https = require("https");
const { moneyToPaise } = require("../utils/paymentUtils");
const {
    markSuborderCancelled,
    markSuborderRefunded
} = require("./paymentSplitService");
const { recordOrderStatusEvent } =
    require("./orderStatusEventService");

const RESERVED_REFUND_STATUSES = [
    "PROCESSING",
    "PENDING",
    "RECONCILIATION_REQUIRED",
    "PROCESSED"
];
const CANCELLABLE_SUBORDER_STATUSES = ["Pending", "Confirmed", "Preparing"];
const ORDER_STATUS_RANK = {
    Pending: 0,
    Confirmed: 1,
    Preparing: 2,
    "Out for Delivery": 3,
    Delivered: 4
};

function serviceError(message, status = 400) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function persistedPaise(value, fieldName) {
    const paise = Number(value);
    if (!Number.isSafeInteger(paise) || paise < 0) {
        throw serviceError(`Persisted ${fieldName} allocation is invalid`, 409);
    }
    return paise;
}

function isForwardOrderStatusTransition(currentStatus, nextStatus) {
    return Number.isInteger(ORDER_STATUS_RANK[currentStatus]) &&
        Number.isInteger(ORDER_STATUS_RANK[nextStatus]) &&
        ORDER_STATUS_RANK[nextStatus] >= ORDER_STATUS_RANK[currentStatus];
}

function getRefundAmounts(paymentAmountPaise, order, suborders) {
    if (!Number.isSafeInteger(paymentAmountPaise) || paymentAmountPaise <= 0 ||
        !Array.isArray(suborders) || suborders.length === 0) {
        throw serviceError("Order refund allocation is invalid", 409);
    }

    let subtotalSum = 0;
    let discountSum = 0;
    let deliveryFeeSum = 0;
    let taxSum = 0;
    let refundSum = 0;
    const allocations = new Map();

    for (const suborder of suborders) {
        if (suborder.discount_amount_paise === null ||
            suborder.delivery_fee_paise === null ||
            suborder.tax_amount_paise === null ||
            suborder.refundable_amount_paise === null) {
            throw serviceError(
                "Restaurant sub-order has no verified refund breakdown; manual reconciliation is required",
                409
            );
        }

        const subtotalPaise = moneyToPaise(suborder.food_subtotal);
        const discountPaise = persistedPaise(
            suborder.discount_amount_paise,
            "discount"
        );
        const deliveryFeePaise = persistedPaise(
            suborder.delivery_fee_paise,
            "delivery fee"
        );
        const taxPaise = persistedPaise(suborder.tax_amount_paise, "tax");
        const refundPaise = persistedPaise(
            suborder.refundable_amount_paise,
            "refund"
        );
        const expectedRefund = subtotalPaise - discountPaise +
            deliveryFeePaise + taxPaise;

        if (discountPaise > subtotalPaise ||
            !Number.isSafeInteger(expectedRefund) ||
            expectedRefund !== refundPaise) {
            throw serviceError(
                "Restaurant sub-order refund breakdown is inconsistent",
                409
            );
        }

        subtotalSum += subtotalPaise;
        discountSum += discountPaise;
        deliveryFeeSum += deliveryFeePaise;
        taxSum += taxPaise;
        refundSum += refundPaise;
        if (![subtotalSum, discountSum, deliveryFeeSum, taxSum, refundSum]
            .every(Number.isSafeInteger)) {
            throw serviceError(
                "Restaurant sub-order refund totals exceed safe integer paise",
                409
            );
        }
        allocations.set(Number(suborder.id), refundPaise);
    }

    if (!Number.isSafeInteger(refundSum) || refundSum !== paymentAmountPaise ||
        discountSum !== moneyToPaise(order.discount_amount) ||
        deliveryFeeSum !== moneyToPaise(order.delivery_fee) ||
        taxSum !== moneyToPaise(order.tax_amount) ||
        subtotalSum - discountSum + deliveryFeeSum + taxSum !==
            moneyToPaise(order.total_amount)) {
        throw serviceError(
            "Persisted restaurant refund breakdown does not match the parent order",
            409
        );
    }

    return allocations;
}

function deriveParentOrderStatus(suborders) {
    if (suborders.length === 0) {
        throw serviceError("Order has no restaurant sub-orders", 409);
    }
    if (suborders.every((suborder) => suborder.status === "Cancelled")) {
        return "Cancelled";
    }

    const activeStatuses = suborders
        .filter((suborder) => suborder.status !== "Cancelled")
        .map((suborder) => suborder.status);
    if (activeStatuses.every((status) => status === "Delivered")) {
        return "Delivered";
    }
    if (activeStatuses.includes("Out for Delivery")) {
        return "Out for Delivery";
    }
    if (activeStatuses.includes("Preparing")) {
        return "Preparing";
    }
    if (activeStatuses.includes("Confirmed")) {
        return "Confirmed";
    }
    return "Pending";
}

async function syncParentOrderStatus(connection, orderId) {
    const [suborders] = await connection.query(
        `SELECT status
         FROM restaurant_suborders
         WHERE parent_order_id = ?
         FOR UPDATE`,
        [orderId]
    );
    const status = deriveParentOrderStatus(suborders);
    await connection.query(
        "UPDATE orders SET status = ? WHERE id = ?",
        [status, orderId]
    );
    return status;
}

async function updateRestaurantSubordersAndParentStatus(
    connection,
    orderId,
    status
) {
    const [suborders] = await connection.query(
        `SELECT id, status
         FROM restaurant_suborders
         WHERE parent_order_id = ?
         FOR UPDATE`,
        [orderId]
    );
    if (suborders.length === 0) {
        return false;
    }
    if (status === "Cancelled") {
        throw serviceError(
            "Restaurant sub-orders must use the cancellation and refund workflow",
            409
        );
    }
    if (suborders.every((suborder) => suborder.status === "Cancelled")) {
        throw serviceError("All restaurant sub-orders are already cancelled", 409);
    }
    if (suborders.some((suborder) =>
        suborder.status !== "Cancelled" &&
        !isForwardOrderStatusTransition(suborder.status, status)
    )) {
        throw serviceError("Restaurant order status cannot move backwards", 409);
    }

    await connection.query(
        `UPDATE restaurant_suborders
         SET status = ?
         WHERE parent_order_id = ? AND status <> 'Cancelled'`,
        [status, orderId]
    );
    await syncParentOrderStatus(connection, orderId);
    return true;
}

function createRazorpayRefundGateway({ keyId, keySecret, timeoutMs = 15000 }) {
    function assertTestMode() {
        if (typeof keyId !== "string" || !keyId.startsWith("rzp_test_")) {
            throw serviceError(
                "Restaurant refunds are enabled only with Razorpay test keys",
                503
            );
        }
        if (!keySecret) {
            throw serviceError("Razorpay test credentials are not configured", 503);
        }
    }

    function request(method, path, body, idempotencyKey) {
        assertTestMode();
        return new Promise((resolve, reject) => {
            const headers = {
                Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
                Accept: "application/json"
            };
            if (body) {
                headers["Content-Type"] = "application/json";
            }
            if (idempotencyKey) {
                headers["X-Refund-Idempotency"] = idempotencyKey;
            }

            const req = https.request({
                hostname: "api.razorpay.com",
                port: 443,
                method,
                path,
                headers
            }, (res) => {
                let responseText = "";
                res.setEncoding("utf8");
                res.on("data", (chunk) => {
                    responseText += chunk;
                });
                res.on("end", () => {
                    let response;
                    try {
                        response = responseText ? JSON.parse(responseText) : {};
                    } catch (error) {
                        error.statusCode = res.statusCode;
                        return reject(error);
                    }
                    if (res.statusCode < 200 || res.statusCode >= 300) {
                        const error = new Error(
                            response.error && response.error.description
                                ? response.error.description
                                : `Razorpay refund request failed with HTTP ${res.statusCode}`
                        );
                        error.statusCode = res.statusCode;
                        return reject(error);
                    }
                    return resolve(response);
                });
            });

            req.setTimeout(timeoutMs, () => {
                req.destroy(new Error("Razorpay refund request timed out"));
            });
            req.on("error", reject);
            if (body) {
                req.write(JSON.stringify(body));
            }
            req.end();
        });
    }

    return {
        assertTestMode,
        createRefund({
            paymentId,
            amountPaise,
            idempotencyKey,
            refundId,
            attemptId
        }) {
            return request(
                "POST",
                `/v1/payments/${encodeURIComponent(paymentId)}/refund`,
                {
                    amount: amountPaise,
                    speed: "normal",
                    notes: {
                        local_refund_id: String(refundId),
                        local_refund_attempt_id: attemptId
                    }
                },
                idempotencyKey
            );
        },
        fetchRefund({ paymentId, gatewayRefundId }) {
            return request(
                "GET",
                `/v1/payments/${encodeURIComponent(paymentId)}/refunds/${encodeURIComponent(gatewayRefundId)}`
            );
        }
    };
}

function createRestaurantCancellationService({ db, gateway }) {
    async function updateRefundAttempt(refund, attempt, status, details = {}) {
        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            const [attemptResult] = await connection.query(
                `UPDATE refund_attempts
                 SET status = ?, gateway_refund_id =
                         COALESCE(?, gateway_refund_id),
                     failure_reason = ?, processing_token = NULL,
                     lease_expires_at = NULL
                 WHERE id = ? AND processing_token = ?
                   AND status IN ('PROCESSING', 'PENDING',
                                  'RECONCILIATION_REQUIRED')`,
                [
                    status,
                    details.gatewayRefundId || null,
                    details.failureReason || null,
                    attempt.id,
                    attempt.processing_token
                ]
            );
            if (attemptResult.affectedRows !== 1) {
                await connection.rollback();
                return false;
            }

            const [refundResult] = await connection.query(
                `UPDATE refunds
                 SET status = ?, gateway_refund_id =
                         COALESCE(?, gateway_refund_id),
                     failure_reason = ?, processing_token = NULL,
                     lease_expires_at = NULL
                 WHERE id = ? AND attempt_count = ?
                   AND gateway_idempotency_key = ?
                   AND processing_token = ?
                   AND status IN ('PROCESSING', 'PENDING',
                                  'RECONCILIATION_REQUIRED')`,
                [
                    status,
                    details.gatewayRefundId || null,
                    details.failureReason || null,
                    refund.id,
                    attempt.attempt_number,
                    attempt.gateway_idempotency_key,
                    attempt.processing_token
                ]
            );
            if (refundResult.affectedRows !== 1) {
                await connection.rollback();
                return false;
            }
            if (status === "PROCESSED") {
                await markSuborderRefunded(
                    connection,
                    refund.restaurant_suborder_id
                );
            }

            await connection.commit();
            return true;
        } catch (error) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Refund result transaction rollback failed:", rollbackError);
            }
            throw error;
        } finally {
            connection.release();
        }
    }

    async function readCurrentRefund(refundId) {
        const [rows] = await db.query(
            "SELECT id, amount_paise, status FROM refunds WHERE id = ?",
            [refundId]
        );
        return rows[0];
    }

    async function startCancellation({
        orderId,
        restaurantId,
        idempotencyKey,
        actorRole,
        actorUserId
    }) {
        const connection = await db.getConnection();
        let committed = false;

        try {
            await connection.beginTransaction();
            const [orders] = await connection.query(
                `SELECT id, total_amount, delivery_fee, tax_amount, discount_amount,
                        payment_method, payment_status, status
                 FROM orders
                 WHERE id = ?
                 FOR UPDATE`,
                [orderId]
            );
            if (orders.length === 0) {
                throw serviceError("Order not found", 404);
            }

            const [suborders] = await connection.query(
                `SELECT id, parent_order_id, restaurant_id, food_subtotal, status,
                        discount_amount_paise, delivery_fee_paise, tax_amount_paise,
                        refundable_amount_paise
                 FROM restaurant_suborders
                 WHERE parent_order_id = ?
                 ORDER BY restaurant_id
                 FOR UPDATE`,
                [orderId]
            );
            const suborder = suborders.find(
                (item) => Number(item.restaurant_id) === restaurantId
            );
            if (!suborder) {
                throw serviceError("Restaurant sub-order not found", 404);
            }

            const [existingRefunds] = await connection.query(
                `SELECT id, restaurant_suborder_id, payment_id,
                        gateway_payment_id, amount_paise,
                        idempotency_key, gateway_idempotency_key,
                        gateway_refund_id, status, attempt_count,
                        processing_token,
                        lease_expires_at > NOW() AS lease_active
                 FROM refunds
                 WHERE restaurant_suborder_id = ?
                 FOR UPDATE`,
                [suborder.id]
            );
            const existingRefund = existingRefunds[0];
            if (existingRefund) {
                if (existingRefund.idempotency_key !== idempotencyKey) {
                    throw serviceError(
                        "This restaurant sub-order already has a cancellation request",
                        409
                    );
                }

                if (["PROCESSED", "NOT_REQUIRED"].includes(existingRefund.status)) {
                    await connection.commit();
                    committed = true;
                    return {
                        refund: existingRefund,
                        alreadyProcessed: true,
                        shouldFetch: false
                    };
                }

                if (["PROCESSING", "PENDING"].includes(existingRefund.status) &&
                    Number(existingRefund.lease_active) === 1) {
                    await connection.commit();
                    committed = true;
                    return {
                        refund: existingRefund,
                        alreadyProcessed: false,
                        inFlight: true,
                        shouldFetch: false
                    };
                }

                let attempt;
                if (existingRefund.status === "FAILED") {
                    const [reservedRows] = await connection.query(
                        `SELECT COALESCE(SUM(amount_paise), 0) AS reserved_paise
                         FROM refunds
                         WHERE payment_id = ?
                           AND id <> ?
                           AND status IN (?, ?, ?, ?)`,
                        [
                            existingRefund.payment_id,
                            existingRefund.id,
                            ...RESERVED_REFUND_STATUSES
                        ]
                    );
                    const paymentRows = await connection.query(
                        "SELECT amount FROM payments WHERE id = ? FOR UPDATE",
                        [existingRefund.payment_id]
                    );
                    const paymentAmountPaise = moneyToPaise(paymentRows[0][0].amount);
                    const reservedPaise = Number(reservedRows[0].reserved_paise);
                    if (reservedPaise + Number(existingRefund.amount_paise) >
                        paymentAmountPaise) {
                        throw serviceError(
                            "The remaining refundable amount is insufficient for retry",
                            409
                        );
                    }

                    const attemptCount = Number(existingRefund.attempt_count) + 1;
                    const attemptId = crypto.randomUUID();
                    const gatewayIdempotencyKey = crypto.randomUUID();
                    const processingToken = crypto.randomUUID();
                    await connection.query(
                        `INSERT INTO refund_attempts
                            (id, refund_id, attempt_number,
                             gateway_idempotency_key, status, processing_token,
                             lease_expires_at)
                         VALUES (?, ?, ?, ?, 'PROCESSING', ?,
                                 DATE_ADD(NOW(), INTERVAL 60 SECOND))`,
                        [
                            attemptId,
                            existingRefund.id,
                            attemptCount,
                            gatewayIdempotencyKey,
                            processingToken
                        ]
                    );
                    await connection.query(
                        `UPDATE refunds
                         SET status = 'PROCESSING',
                             gateway_idempotency_key = ?,
                             gateway_refund_id = NULL,
                             attempt_count = ?, processing_token = ?,
                             lease_expires_at = DATE_ADD(NOW(), INTERVAL 60 SECOND),
                             failure_reason = NULL
                         WHERE id = ? AND status = 'FAILED'`,
                        [
                            gatewayIdempotencyKey,
                            attemptCount,
                            processingToken,
                            existingRefund.id
                        ]
                    );
                    attempt = {
                        id: attemptId,
                        attempt_number: attemptCount,
                        gateway_idempotency_key: gatewayIdempotencyKey,
                        gateway_refund_id: null,
                        status: "PROCESSING",
                        processing_token: processingToken
                    };
                } else {
                    const [attemptRows] = await connection.query(
                        `SELECT id, attempt_number, gateway_idempotency_key,
                                gateway_refund_id, status, processing_token
                         FROM refund_attempts
                         WHERE refund_id = ? AND attempt_number = ?
                         FOR UPDATE`,
                        [
                            existingRefund.id,
                            existingRefund.attempt_count
                        ]
                    );
                    if (attemptRows.length !== 1) {
                        throw serviceError(
                            "Refund attempt history is incomplete; manual reconciliation is required",
                            409
                        );
                    }

                    const processingToken = crypto.randomUUID();
                    const [claimResult] = await connection.query(
                        `UPDATE refund_attempts
                         SET status = 'PROCESSING', processing_token = ?,
                             lease_expires_at = DATE_ADD(NOW(), INTERVAL 60 SECOND)
                         WHERE id = ?
                           AND status IN ('PROCESSING', 'PENDING',
                                          'RECONCILIATION_REQUIRED')`,
                        [processingToken, attemptRows[0].id]
                    );
                    if (claimResult.affectedRows !== 1) {
                        await connection.commit();
                        committed = true;
                        return {
                            refund: existingRefund,
                            alreadyProcessed: false,
                            inFlight: true,
                            shouldFetch: false
                        };
                    }
                    await connection.query(
                        `UPDATE refunds
                         SET status = 'PROCESSING', processing_token = ?,
                             lease_expires_at = DATE_ADD(NOW(), INTERVAL 60 SECOND),
                             failure_reason = NULL
                         WHERE id = ? AND attempt_count = ?
                           AND gateway_idempotency_key = ?`,
                        [
                            processingToken,
                            existingRefund.id,
                            attemptRows[0].attempt_number,
                            attemptRows[0].gateway_idempotency_key
                        ]
                    );
                    attempt = {
                        ...attemptRows[0],
                        status: "PROCESSING",
                        processing_token: processingToken
                    };
                }

                await connection.commit();
                committed = true;
                return {
                    refund: {
                        ...existingRefund,
                        status: "PROCESSING",
                        gateway_idempotency_key: attempt.gateway_idempotency_key,
                        gateway_refund_id: attempt.gateway_refund_id,
                        processing_token: attempt.processing_token,
                        attempt_count: attempt.attempt_number
                    },
                    attempt,
                    alreadyProcessed: false,
                    shouldFetch: existingRefund.status !== "FAILED" &&
                        Boolean(attempt.gateway_refund_id)
                };
            }

            if (orders[0].status === "Delivered") {
                throw serviceError("A delivered order cannot be cancelled", 409);
            }
            if (!CANCELLABLE_SUBORDER_STATUSES.includes(suborder.status)) {
                throw serviceError("Restaurant sub-order cannot be cancelled", 409);
            }

            const [payments] = await connection.query(
                `SELECT id, payment_method, amount, status, gateway_payment_id,
                        currency
                 FROM payments
                 WHERE order_id = ?
                 ORDER BY id DESC
                 FOR UPDATE`,
                [orderId]
            );
            const razorpayPayments = payments.filter(
                (item) => item.payment_method === "Razorpay" &&
                    item.status === "Success"
            );
            const payment = orders[0].payment_method === "Razorpay"
                ? (razorpayPayments.length === 1 ? razorpayPayments[0] : null)
                : payments.find((item) => item.payment_method === "COD");
            if (!payment) {
                throw serviceError(
                    orders[0].payment_method === "Razorpay"
                        ? "Exactly one captured Razorpay payment is required"
                        : "Payment record not found",
                    409
                );
            }

            let refundAmountPaise = 0;
            let gatewayPaymentId = null;
            let refundStatus = "NOT_REQUIRED";
            let gatewayIdempotencyKey = null;
            let attemptId = null;
            let processingToken = null;

            if (payment.payment_method === "Razorpay") {
                if (payment.status !== "Success" || !payment.gateway_payment_id ||
                    payment.currency !== "INR") {
                    throw serviceError(
                        "Only captured Razorpay payments can be cancelled by a restaurant",
                        409
                    );
                }
                const paymentAmountPaise = moneyToPaise(payment.amount);
                if (paymentAmountPaise !== moneyToPaise(orders[0].total_amount)) {
                    throw serviceError(
                        "Payment amount does not match the parent order total",
                        409
                    );
                }
                const refundAllocations = getRefundAmounts(
                    paymentAmountPaise,
                    orders[0],
                    suborders
                );
                refundAmountPaise = refundAllocations.get(Number(suborder.id));
                if (!Number.isSafeInteger(refundAmountPaise) ||
                    refundAmountPaise < 0) {
                    throw serviceError("Restaurant refund allocation is invalid", 409);
                }
                if (refundAmountPaise > 0) {
                    gateway.assertTestMode();
                }
                const [reservedRows] = await connection.query(
                    `SELECT COALESCE(SUM(amount_paise), 0) AS reserved_paise
                     FROM refunds
                     WHERE payment_id = ?
                       AND status IN (?, ?, ?, ?)`,
                    [payment.id, ...RESERVED_REFUND_STATUSES]
                );
                const reservedPaise = Number(reservedRows[0].reserved_paise);
                if (!Number.isSafeInteger(reservedPaise) ||
                    reservedPaise + refundAmountPaise > paymentAmountPaise) {
                    throw serviceError(
                        "Refund amount exceeds the remaining refundable amount",
                        409
                    );
                }

                gatewayPaymentId = payment.gateway_payment_id;
                if (refundAmountPaise > 0) {
                    refundStatus = "PROCESSING";
                    gatewayIdempotencyKey = crypto.randomUUID();
                    attemptId = crypto.randomUUID();
                    processingToken = crypto.randomUUID();
                } else {
                    refundStatus = "NOT_REQUIRED";
                }
            } else if (payment.payment_method !== "COD") {
                throw serviceError("This payment method cannot be refunded", 409);
            }

            const [refundResult] = await connection.query(
                `INSERT INTO refunds
                    (order_id, restaurant_suborder_id, restaurant_id, payment_id,
                     gateway_payment_id, amount_paise, currency, idempotency_key,
                     gateway_idempotency_key, status, attempt_count,
                     processing_token, lease_expires_at)
                 VALUES (?, ?, ?, ?, ?, ?, 'INR', ?, ?, ?, 1, ?,
                         IF(? IS NULL, NULL, DATE_ADD(NOW(), INTERVAL 60 SECOND)))`,
                [
                    orderId,
                    suborder.id,
                    restaurantId,
                    payment.payment_method === "Razorpay" ? payment.id : null,
                    gatewayPaymentId,
                    refundAmountPaise,
                    idempotencyKey,
                    gatewayIdempotencyKey,
                    refundStatus,
                    processingToken,
                    processingToken
                ]
            );
            if (refundStatus === "PROCESSING") {
                await connection.query(
                    `INSERT INTO refund_attempts
                        (id, refund_id, attempt_number, gateway_idempotency_key,
                         status, processing_token, lease_expires_at)
                     VALUES (?, ?, 1, ?, 'PROCESSING', ?,
                             DATE_ADD(NOW(), INTERVAL 60 SECOND))`,
                    [
                        attemptId,
                        refundResult.insertId,
                        gatewayIdempotencyKey,
                        processingToken
                    ]
                );
            }

            const [cancelResult] = await connection.query(
                `UPDATE restaurant_suborders
                 SET status = 'Cancelled'
                 WHERE id = ? AND status IN ('Pending', 'Confirmed', 'Preparing')`,
                [suborder.id]
            );
            if (cancelResult.affectedRows !== 1) {
                throw serviceError("Restaurant sub-order cannot be cancelled", 409);
            }
            await markSuborderCancelled(connection, suborder.id);
            await recordOrderStatusEvent(connection, {
                orderId,
                restaurantSuborderId: suborder.id,
                scope: "RESTAURANT",
                status: "Cancelled",
                actorRole,
                actorUserId
            });
            const parentStatus = await syncParentOrderStatus(connection, orderId);
            if (parentStatus !== orders[0].status) {
                await recordOrderStatusEvent(connection, {
                    orderId,
                    status: parentStatus,
                    actorRole,
                    actorUserId
                });
            }
            await connection.commit();
            committed = true;

            return {
                refund: {
                    id: refundResult.insertId,
                    restaurant_suborder_id: suborder.id,
                    payment_id: payment.payment_method === "Razorpay"
                        ? payment.id
                        : null,
                    gateway_payment_id: gatewayPaymentId,
                    amount_paise: refundAmountPaise,
                    idempotency_key: idempotencyKey,
                    gateway_idempotency_key: gatewayIdempotencyKey,
                    gateway_refund_id: null,
                    status: refundStatus,
                    attempt_count: 1,
                    processing_token: processingToken
                },
                attempt: refundStatus === "PROCESSING"
                    ? {
                        id: attemptId,
                        attempt_number: 1,
                        gateway_idempotency_key: gatewayIdempotencyKey,
                        gateway_refund_id: null,
                        status: "PROCESSING",
                        processing_token: processingToken
                    }
                    : null,
                alreadyProcessed: false,
                shouldFetch: false
            };
        } catch (error) {
            if (!committed) {
                try {
                    await connection.rollback();
                } catch (rollbackError) {
                    console.error("Restaurant cancellation rollback failed:", rollbackError);
                }
            }
            throw error;
        } finally {
            connection.release();
        }
    }

    async function cancelRestaurantSuborder({
        orderId,
        restaurantId,
        idempotencyKey,
        actorRole = "system",
        actorUserId = null
    }) {
        if (!Number.isSafeInteger(orderId) || orderId <= 0 ||
            !Number.isSafeInteger(restaurantId) || restaurantId <= 0) {
            throw serviceError("Valid order and restaurant IDs are required");
        }
        if (typeof idempotencyKey !== "string" ||
            !/^[A-Za-z0-9._:-]{8,100}$/.test(idempotencyKey)) {
            throw serviceError("A valid Idempotency-Key header is required");
        }

        const operation = await startCancellation({
            orderId,
            restaurantId,
            idempotencyKey,
            actorRole,
            actorUserId
        });
        const { refund } = operation;

        if (["NOT_REQUIRED", "PROCESSED"].includes(refund.status)) {
            return {
                refundId: refund.id,
                refundAmountPaise: Number(refund.amount_paise),
                refundStatus: refund.status,
                alreadyProcessed: operation.alreadyProcessed
            };
        }

        if (operation.inFlight) {
            return {
                refundId: refund.id,
                refundAmountPaise: Number(refund.amount_paise),
                refundStatus: refund.status,
                alreadyProcessed: false,
                retryWithSameIdempotencyKey: true
            };
        }

        const { attempt } = operation;
        let gatewayRefund;
        try {
            if (operation.shouldFetch) {
                gatewayRefund = await gateway.fetchRefund({
                    paymentId: refund.gateway_payment_id,
                    gatewayRefundId: refund.gateway_refund_id
                });
            } else {
                gatewayRefund = await gateway.createRefund({
                    paymentId: refund.gateway_payment_id,
                    amountPaise: Number(refund.amount_paise),
                    idempotencyKey: attempt.gateway_idempotency_key,
                    refundId: refund.id,
                    attemptId: attempt.id
                });
            }
        } catch (error) {
            const definitiveFailure = !operation.shouldFetch &&
                Number(error.statusCode) >= 400 &&
                Number(error.statusCode) < 500 &&
                ![408, 409, 425, 429].includes(Number(error.statusCode));
            const status = definitiveFailure ? "FAILED" : "RECONCILIATION_REQUIRED";
            const updated = await updateRefundAttempt(refund, attempt, status, {
                failureReason: String(error.message || "Razorpay refund request failed").slice(0, 1000)
            });
            const currentRefund = updated
                ? null
                : await readCurrentRefund(refund.id);
            return {
                refundId: refund.id,
                refundAmountPaise: Number(
                    currentRefund ? currentRefund.amount_paise : refund.amount_paise
                ),
                refundStatus: currentRefund ? currentRefund.status : status,
                alreadyProcessed: false,
                retryWithSameIdempotencyKey: true
            };
        }

        if (!gatewayRefund || typeof gatewayRefund.id !== "string" ||
            gatewayRefund.payment_id !== refund.gateway_payment_id ||
            Number(gatewayRefund.amount) !== Number(refund.amount_paise) ||
            (gatewayRefund.currency && gatewayRefund.currency !== "INR")) {
            const updated = await updateRefundAttempt(
                refund,
                attempt,
                "RECONCILIATION_REQUIRED",
                {
                    gatewayRefundId: gatewayRefund && gatewayRefund.id,
                    failureReason: "Razorpay returned refund details that do not match the request"
                }
            );
            const currentRefund = updated ? null : await readCurrentRefund(refund.id);
            return {
                refundId: refund.id,
                refundAmountPaise: Number(
                    currentRefund ? currentRefund.amount_paise : refund.amount_paise
                ),
                refundStatus: currentRefund
                    ? currentRefund.status
                    : "RECONCILIATION_REQUIRED",
                alreadyProcessed: false,
                retryWithSameIdempotencyKey: true
            };
        }

        const statusByGateway = {
            processed: "PROCESSED",
            pending: "PENDING",
            failed: "FAILED"
        };
        const refundStatus = statusByGateway[gatewayRefund.status];
        if (!refundStatus) {
            const updated = await updateRefundAttempt(
                refund,
                attempt,
                "RECONCILIATION_REQUIRED",
                {
                    gatewayRefundId: gatewayRefund.id,
                    failureReason: "Razorpay returned an unknown refund status"
                }
            );
            const currentRefund = updated ? null : await readCurrentRefund(refund.id);
            return {
                refundId: refund.id,
                refundAmountPaise: Number(
                    currentRefund ? currentRefund.amount_paise : refund.amount_paise
                ),
                refundStatus: currentRefund
                    ? currentRefund.status
                    : "RECONCILIATION_REQUIRED",
                alreadyProcessed: false,
                retryWithSameIdempotencyKey: true
            };
        }

        const updated = await updateRefundAttempt(refund, attempt, refundStatus, {
            gatewayRefundId: gatewayRefund.id,
            failureReason: refundStatus === "FAILED"
                ? "Razorpay reported that the refund failed"
                : null
        });
        const currentRefund = updated ? null : await readCurrentRefund(refund.id);
        const finalStatus = currentRefund ? currentRefund.status : refundStatus;
        return {
            refundId: refund.id,
            refundAmountPaise: Number(
                currentRefund ? currentRefund.amount_paise : refund.amount_paise
            ),
            refundStatus: finalStatus,
            alreadyProcessed: false,
            retryWithSameIdempotencyKey: [
                "FAILED",
                "PENDING",
                "PROCESSING",
                "RECONCILIATION_REQUIRED"
            ].includes(finalStatus)
        };
    }

    return { cancelRestaurantSuborder };
}

module.exports = {
    deriveParentOrderStatus,
    isForwardOrderStatusTransition,
    syncParentOrderStatus,
    updateRestaurantSubordersAndParentStatus,
    createRazorpayRefundGateway,
    createRestaurantCancellationService
};
