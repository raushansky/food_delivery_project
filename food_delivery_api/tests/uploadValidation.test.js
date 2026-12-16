const test = require("node:test");
const assert = require("node:assert/strict");
const {
    isSupportedImageHeader
} = require("../middleware/uploadMiddleware");

test("uploaded image headers accept JPEG, PNG, and WebP signatures only", () => {
    assert.equal(isSupportedImageHeader(Buffer.from([0xff, 0xd8, 0xff, 0x00])), true);
    assert.equal(
        isSupportedImageHeader(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
        true
    );
    assert.equal(
        isSupportedImageHeader(Buffer.from("RIFF0000WEBP", "ascii")),
        true
    );
    assert.equal(isSupportedImageHeader(Buffer.from("MZ executable")), false);
});
