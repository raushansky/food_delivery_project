const test = require("node:test");
const assert = require("node:assert/strict");
const { createRazorpayClient } = require("../config/razorpayCredentials");

function createMockRazorpay() {
    const options = [];
    class MockRazorpay {
        constructor(configuration) {
            options.push(configuration);
        }
    }
    return { MockRazorpay, options };
}

for (const nodeEnv of ["development", "test"]) {
    test(`rejects live Razorpay keys in ${nodeEnv}`, () => {
        const { MockRazorpay, options } = createMockRazorpay();
        const env = {
            NODE_ENV: nodeEnv,
            RAZORPAY_KEY_ID: "rzp_live_mock_only",
            RAZORPAY_KEY_SECRET: "synthetic-secret-not-a-credential"
        };

        assert.throws(
            () => createRazorpayClient(MockRazorpay, env),
            /Razorpay test key IDs/
        );
        assert.equal(options.length, 0);
    });

    test(`accepts test-only Razorpay keys in ${nodeEnv}`, () => {
        const { MockRazorpay, options } = createMockRazorpay();
        const env = {
            NODE_ENV: nodeEnv,
            RAZORPAY_KEY_ID: "rzp_test_mock_only",
            RAZORPAY_KEY_SECRET: "synthetic-secret-not-a-credential"
        };

        const client = createRazorpayClient(MockRazorpay, env);

        assert.equal(client.keyId, env.RAZORPAY_KEY_ID);
        assert.equal(client.keySecret, env.RAZORPAY_KEY_SECRET);
        assert.deepEqual(options, [{
            key_id: env.RAZORPAY_KEY_ID,
            key_secret: env.RAZORPAY_KEY_SECRET
        }]);
    });
}

test("preserves live credentials in production", () => {
    const { MockRazorpay, options } = createMockRazorpay();
    const env = {
        NODE_ENV: "production",
        RAZORPAY_KEY_ID: "rzp_live_mock_only",
        RAZORPAY_KEY_SECRET: "synthetic-secret-not-a-credential"
    };

    const client = createRazorpayClient(MockRazorpay, env);

    assert.equal(client.keyId, env.RAZORPAY_KEY_ID);
    assert.equal(options.length, 1);
});

test("still rejects missing Razorpay credentials", () => {
    const { MockRazorpay, options } = createMockRazorpay();

    assert.throws(
        () => createRazorpayClient(MockRazorpay, { NODE_ENV: "test" }),
        /RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be configured/
    );
    assert.equal(options.length, 0);
});
