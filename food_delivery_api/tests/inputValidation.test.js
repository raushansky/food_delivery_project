const test = require("node:test");
const assert = require("node:assert/strict");
const {
    parsePositiveInteger,
    parseRating
} = require("../utils/inputValidation");

test("positive integer parsing accepts integers and rejects unsafe quantities", () => {
    assert.equal(parsePositiveInteger(4), 4);
    assert.equal(parsePositiveInteger("12"), 12);
    assert.equal(parsePositiveInteger(0), null);
    assert.equal(parsePositiveInteger(-1), null);
    assert.equal(parsePositiveInteger(1.5), null);
    assert.equal(parsePositiveInteger("1e2"), null);
    assert.equal(parsePositiveInteger(Number.MAX_SAFE_INTEGER + 1), null);
});

test("rating parsing only accepts integer scores from one through five", () => {
    assert.equal(parseRating(1), 1);
    assert.equal(parseRating("5"), 5);
    assert.equal(parseRating(0), null);
    assert.equal(parseRating(6), null);
    assert.equal(parseRating(3.5), null);
    assert.equal(parseRating("3.0"), null);
});
