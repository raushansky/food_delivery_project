const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const migrationPath = path.join(
    __dirname,
    "..",
    "database",
    "20261123_restaurant_order_refunds.sql"
);
const deploymentDocPath = path.join(
    __dirname,
    "..",
    "database",
    "MEALDASH_REFUND_DEPLOYMENT.md"
);

test("legacy gateway payment ID backfill is limited to successful Razorpay rows", () => {
    const migration = fs.readFileSync(migrationPath, "utf8");
    const backfill = migration.match(
        /UPDATE [`]u205680228_mealdash[`]\.[`]?payments[`]?[\s\S]*?;/i
    );

    assert.ok(backfill);
    assert.match(backfill[0], /payment_method\s*=\s*'Razorpay'/i);
    assert.match(backfill[0], /status\s*=\s*'Success'/i);
    assert.match(backfill[0], /gateway_payment_id\s*=\s*COALESCE/i);
});

test("deployment checklist documents failed-ID exclusion and commission approval", () => {
    const deploymentDoc = fs.readFileSync(deploymentDocPath, "utf8");

    assert.match(deploymentDoc, /failed Razorpay[\s\S]*deliberately\s+excluded/i);
    assert.match(deploymentDoc, /5%\s+plus a fixed ₹5\.00/i);
    assert.match(deploymentDoc, /Manual business approval is required/i);
});
