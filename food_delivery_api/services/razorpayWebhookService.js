const {
    moneyToPaise,
    createSignature,
    signatureMatches,
    getUniqueRazorpayOrderMatch
} = require("../utils/paymentUtils");
const {
    createPaymentSplits,
    markSuborderRefunded
} = require("./paymentSplitService");

function validationError(message, status = 400) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function createRazorpayWebhookService({ db }) {
    async function processRefundEvent(connection, eventType, refundEntity) {
        const notes = refundEntity && refundEntity.notes;
        const localRefundId = notes && notes.local_refund_id;
        const attemptId = notes && notes.local_refund_attempt_id;
        if (typeof localRefundId !== "string" ||
            typeof attemptId !== "string" ||
            typeof refundEntity.id !== "string" ||
            typeof refundEntity.payment_id !== "string" ||
            !Number.isSafeInteger(refundEntity.amount) ||
            refundEntity.amount <= 0 ||
            !["processed", "pending", "failed"].includes(refundEntity.status) ||
            (refundEntity.currency && refundEntity.currency !== "INR")) {
            throw validationError("Webhook refund details are incomplete", 400);
        }

        const expectedStatusByEvent = {
            "refund.created": "pending",
            "refund.processed": "processed",
            "refund.failed": "failed"
        };
        if (expectedStatusByEvent[eventType] !== refundEntity.status) {
            throw validationError(
                "Webhook event does not match the refund status",
                400
            );
        }

        const [rows] = await connection.query(
            `SELECT refund_attempts.id AS attempt_id,
                    refund_attempts.attempt_number,
                    refund_attempts.gateway_refund_id AS attempt_gateway_refund_id,
                    refund_attempts.status AS attempt_status,
                    refunds.id AS refund_id,
                    refunds.restaurant_suborder_id, refunds.attempt_count,
                    refunds.gateway_idempotency_key,
                    refunds.gateway_payment_id, refunds.amount_paise,
                    refunds.status AS refund_status
             FROM refund_attempts
             INNER JOIN refunds ON refunds.id = refund_attempts.refund_id
             WHERE refund_attempts.id = ? AND refunds.id = ?
             FOR UPDATE`,
            [attemptId, localRefundId]
        );
        if (rows.length === 0) {
            return { ignored: true, reason: "unmatched_refund" };
        }

        const row = rows[0];
        if (row.gateway_payment_id !== refundEntity.payment_id ||
            Number(row.amount_paise) !== refundEntity.amount) {
            throw validationError(
                "Webhook refund amount or payment does not match the refund record",
                400
            );
        }

        const activeStatuses = [
            "PROCESSING",
            "PENDING",
            "RECONCILIATION_REQUIRED"
        ];
        if (Number(row.attempt_number) !== Number(row.attempt_count) ||
            !activeStatuses.includes(row.attempt_status) ||
            !activeStatuses.includes(row.refund_status) ||
            (row.attempt_gateway_refund_id &&
                row.attempt_gateway_refund_id !== refundEntity.id)) {
            return { ignored: true, reason: "stale_refund_attempt" };
        }

        const statusByGateway = {
            processed: "PROCESSED",
            pending: "PENDING",
            failed: "FAILED"
        };
        const status = statusByGateway[refundEntity.status];
        const failureReason = status === "FAILED"
            ? "Razorpay reported that the refund failed"
            : null;
        const [attemptResult] = await connection.query(
            `UPDATE refund_attempts
             SET status = ?, gateway_refund_id = ?,
                 failure_reason = ?, processing_token = NULL,
                 lease_expires_at = NULL
             WHERE id = ? AND attempt_number = ?
               AND status IN ('PROCESSING', 'PENDING',
                              'RECONCILIATION_REQUIRED')`,
            [
                status,
                refundEntity.id,
                failureReason,
                row.attempt_id,
                row.attempt_number
            ]
        );
        if (attemptResult.affectedRows !== 1) {
            return { ignored: true, reason: "stale_refund_attempt" };
        }

        const [refundResult] = await connection.query(
            `UPDATE refunds
             SET status = ?, gateway_refund_id = ?,
                 failure_reason = ?, processing_token = NULL,
                 lease_expires_at = NULL
             WHERE id = ? AND attempt_count = ?
               AND gateway_idempotency_key = ?
               AND status IN ('PROCESSING', 'PENDING',
                              'RECONCILIATION_REQUIRED')`,
            [
                status,
                refundEntity.id,
                failureReason,
                row.refund_id,
                row.attempt_number,
                row.gateway_idempotency_key
            ]
        );
        if (refundResult.affectedRows !== 1) {
            throw validationError(
                "Refund changed while its webhook was being processed",
                409
            );
        }
        if (status === "PROCESSED") {
            await markSuborderRefunded(
                connection,
                row.restaurant_suborder_id
            );
        }

        return { processed: true };
    }

    async function processEvent({
        eventId,
        eventType,
        paymentEntity,
        refundEntity
    }) {
        const connection = await db.getConnection();
        let transactionOpen = false;

        try {
            await connection.beginTransaction();
            transactionOpen = true;

            let eventResult;
            try {
                [eventResult] = await connection.query(
                    `INSERT INTO webhook_events
                        (gateway, gateway_event_id, event_type, processing_status)
                     VALUES ('razorpay', ?, ?, 'PROCESSING')`,
                    [eventId, eventType]
                );
            } catch (error) {
                if (error.code !== "ER_DUP_ENTRY") {
                    throw error;
                }

                await connection.rollback();
                transactionOpen = false;
                const [events] = await connection.query(
                    `SELECT processing_status
                     FROM webhook_events
                     WHERE gateway = 'razorpay' AND gateway_event_id = ?`,
                    [eventId]
                );
                return {
                    duplicate: true,
                    processingStatus: events[0] && events[0].processing_status
                };
            }

            const isRefundEvent = [
                "refund.created",
                "refund.processed",
                "refund.failed"
            ].includes(eventType);
            if (!isRefundEvent &&
                !["payment.captured", "payment.failed"].includes(eventType)) {
                await connection.query(
                    `UPDATE webhook_events
                     SET processing_status = 'IGNORED'
                     WHERE id = ?`,
                    [eventResult.insertId]
                );
                await connection.commit();
                transactionOpen = false;
                return { ignored: true };
            }

            if (isRefundEvent) {
                const result = await processRefundEvent(
                    connection,
                    eventType,
                    refundEntity
                );
                await connection.query(
                    `UPDATE webhook_events
                     SET processing_status = ?
                     WHERE id = ?`,
                    [result.ignored ? "IGNORED" : "PROCESSED", eventResult.insertId]
                );
                await connection.commit();
                transactionOpen = false;
                return result;
            }

            const [rows] = await connection.query(
                `SELECT payments.*, orders.payment_status AS order_payment_status
                 FROM payments
                 INNER JOIN orders ON orders.id = payments.order_id
                 WHERE payments.gateway_order_id = ?
                   AND payments.payment_method = 'Razorpay'
                 FOR UPDATE`,
                [paymentEntity.order_id]
            );

            const payment = getUniqueRazorpayOrderMatch(rows);
            if (!payment) {
                throw validationError("Razorpay order not found", 404);
            }

            if (paymentEntity.amount !== moneyToPaise(payment.amount) ||
                paymentEntity.currency !== payment.currency) {
                throw validationError(
                    "Webhook amount or currency does not match the order",
                    400
                );
            }

            if (eventType === "payment.captured") {
                if (payment.status === "Success" &&
                    (payment.gateway_payment_id || payment.transaction_id) !== paymentEntity.id) {
                    throw validationError(
                        "Order was already paid with another payment",
                        409
                    );
                }

                if (payment.status !== "Success") {
                    await connection.query(
                        `UPDATE payments
                         SET status = 'Success', gateway_payment_id = ?,
                             transaction_id = ?, transaction_date = ?,
                             failure_reason = NULL
                         WHERE id = ? AND status IN ('Pending', 'Failed')`,
                        [
                            paymentEntity.id,
                            paymentEntity.id,
                            new Date(paymentEntity.created_at * 1000),
                            payment.id
                        ]
                    );
                    await connection.query(
                        "UPDATE orders SET payment_status = 'Paid' WHERE id = ?",
                        [payment.order_id]
                    );
                }
                await createPaymentSplits(connection, payment.id);
            } else if (payment.status !== "Success") {
                await connection.query(
                    `UPDATE payments
                     SET status = 'Failed', gateway_payment_id = NULL,
                         transaction_id = ?, transaction_date = ?,
                         failure_reason = ?
                     WHERE id = ? AND status <> 'Success'`,
                    [
                        paymentEntity.id,
                        new Date(paymentEntity.created_at * 1000),
                        paymentEntity.error_description ||
                            paymentEntity.error_reason ||
                            "Payment failed",
                        payment.id
                    ]
                );
                await connection.query(
                    `UPDATE orders
                     SET payment_status = 'Failed'
                     WHERE id = ? AND payment_status <> 'Paid'`,
                    [payment.order_id]
                );
            }

            await connection.query(
                `UPDATE webhook_events
                 SET processing_status = 'PROCESSED'
                 WHERE id = ?`,
                [eventResult.insertId]
            );
            await connection.commit();
            transactionOpen = false;
            return { processed: true };
        } catch (error) {
            if (transactionOpen) {
                try {
                    await connection.rollback();
                } catch (rollbackError) {
                    console.error("Razorpay webhook rollback failed:", rollbackError);
                }
            }
            throw error;
        } finally {
            connection.release();
        }
    }

    return { processEvent };
}

function createRazorpayWebhookHandler({
    processEvent,
    getWebhookSecret,
    logger = console
}) {
    return async (req, res) => {
        const webhookSecret = getWebhookSecret();
        if (!webhookSecret) {
            return res.status(503).json({
                success: false,
                message: "RAZORPAY_WEBHOOK_SECRET is not configured"
            });
        }

        const signature = req.get("x-razorpay-signature");
        if (!Buffer.isBuffer(req.rawBody) || typeof signature !== "string") {
            return res.status(400).json({
                success: false,
                message: "Webhook payload or signature is missing"
            });
        }

        const expectedSignature = createSignature(req.rawBody, webhookSecret);
        if (!signatureMatches(expectedSignature, signature)) {
            return res.status(400).json({
                success: false,
                message: "Invalid Razorpay webhook signature"
            });
        }

        const eventId = req.get("x-razorpay-event-id");
        if (typeof eventId !== "string" ||
            eventId.length === 0 ||
            eventId.length > 150) {
            return res.status(400).json({
                success: false,
                message: "A valid Razorpay event ID is required"
            });
        }

        const eventType = req.body && req.body.event;
        const paymentEntity = req.body &&
            req.body.payload &&
            req.body.payload.payment &&
            req.body.payload.payment.entity;
        const refundEntity = req.body &&
            req.body.payload &&
            req.body.payload.refund &&
            req.body.payload.refund.entity;
        const isRefundEvent = [
            "refund.created",
            "refund.processed",
            "refund.failed"
        ].includes(eventType);

        if (isRefundEvent) {
            if (!refundEntity ||
                typeof refundEntity.id !== "string" ||
                typeof refundEntity.payment_id !== "string" ||
                !Number.isSafeInteger(refundEntity.amount) ||
                typeof refundEntity.status !== "string" ||
                !refundEntity.notes ||
                typeof refundEntity.notes.local_refund_id !== "string" ||
                typeof refundEntity.notes.local_refund_attempt_id !== "string") {
                return res.status(400).json({
                    success: false,
                    message: "Webhook refund details are incomplete"
                });
            }
        } else if (["payment.captured", "payment.failed"].includes(eventType)) {
            if (!paymentEntity ||
                typeof paymentEntity.order_id !== "string" ||
                typeof paymentEntity.id !== "string" ||
                !Number.isSafeInteger(paymentEntity.amount) ||
                typeof paymentEntity.currency !== "string" ||
                !Number.isSafeInteger(paymentEntity.created_at)) {
                return res.status(400).json({
                    success: false,
                    message: "Webhook payment details are incomplete"
                });
            }
            if ((eventType === "payment.captured" &&
                    paymentEntity.status !== "captured") ||
                (eventType === "payment.failed" &&
                    paymentEntity.status !== "failed")) {
                return res.status(400).json({
                    success: false,
                    message: "Webhook event does not match the payment status"
                });
            }
        }

        try {
            const result = await processEvent({
                eventId,
                eventType: typeof eventType === "string" ? eventType : "unknown",
                paymentEntity,
                refundEntity
            });

            return res.status(200).json({
                success: true,
                message: result.duplicate
                    ? "Event already processed"
                    : result.ignored
                        ? "Event ignored"
                        : "Webhook processed"
            });
        } catch (error) {
            logger.error("Process Razorpay webhook failed:", error);
            return res.status(error.status || 500).json({
                success: false,
                message: error.status ? error.message : "Payment operation failed"
            });
        }
    };
}

module.exports = {
    createRazorpayWebhookService,
    createRazorpayWebhookHandler
};
