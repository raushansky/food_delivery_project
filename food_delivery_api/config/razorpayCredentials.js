function createRazorpayClient(Razorpay, env = process.env) {
    const keyId = env.RAZORPAY_KEY_ID;
    const keySecret = env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
        throw new Error("RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be configured");
    }

    if (["development", "test"].includes(env.NODE_ENV) &&
        !keyId.startsWith("rzp_test_")) {
        throw new Error(
            "Razorpay test key IDs (rzp_test_) are required in development and test environments"
        );
    }

    return {
        razorpay: new Razorpay({
            key_id: keyId,
            key_secret: keySecret
        }),
        keyId,
        keySecret
    };
}

module.exports = { createRazorpayClient };
