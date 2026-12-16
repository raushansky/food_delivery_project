const DELIVERY_NEXT_STATUSES = {
    "Assigned": ["Picked Up", "Cancelled"],
    "Picked Up": ["On the Way", "Cancelled"],
    "On the Way": ["Delivered", "Cancelled"],
    "Delivered": [],
    "Cancelled": []
};

function isValidDeliveryTransition(currentStatus, nextStatus) {
    return currentStatus === nextStatus ||
        Boolean(DELIVERY_NEXT_STATUSES[currentStatus] &&
            DELIVERY_NEXT_STATUSES[currentStatus].includes(nextStatus));
}

module.exports = { isValidDeliveryTransition };
