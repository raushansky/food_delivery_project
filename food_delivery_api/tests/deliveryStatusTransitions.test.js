const test = require("node:test");
const assert = require("node:assert/strict");
const {
    isValidDeliveryTransition
} = require("../utils/deliveryStatusTransitions");

test("delivery status transitions follow the delivery lifecycle and are idempotent", () => {
    assert.equal(isValidDeliveryTransition("Assigned", "Picked Up"), true);
    assert.equal(isValidDeliveryTransition("Picked Up", "On the Way"), true);
    assert.equal(isValidDeliveryTransition("On the Way", "Delivered"), true);
    assert.equal(isValidDeliveryTransition("Assigned", "Delivered"), false);
    assert.equal(isValidDeliveryTransition("Delivered", "Cancelled"), false);
    assert.equal(isValidDeliveryTransition("Cancelled", "Picked Up"), false);
    assert.equal(isValidDeliveryTransition("On the Way", "On the Way"), true);
});
