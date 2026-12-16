async function recordOrderStatusEvent(connection, {
    orderId,
    status,
    scope = "ORDER",
    restaurantSuborderId = null,
    deliveryId = null,
    actorRole = "system",
    actorUserId = null,
    eventKey = null
}) {
    await connection.query(
        `INSERT INTO order_status_events
            (order_id, restaurant_suborder_id, delivery_id, scope, status,
             actor_role, actor_user_id, event_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            orderId,
            restaurantSuborderId,
            deliveryId,
            scope,
            status,
            actorRole,
            actorUserId,
            eventKey
        ]
    );
}

module.exports = { recordOrderStatusEvent };
