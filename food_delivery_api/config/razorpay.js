const Razorpay = require("razorpay");
const { createRazorpayClient } = require("./razorpayCredentials");

module.exports = createRazorpayClient(Razorpay);
