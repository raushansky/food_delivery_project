const { rateLimit } = require("express-rate-limit");

function createAuthRateLimit({ limit, windowMs, message }) {
    return rateLimit({
        limit,
        windowMs,
        standardHeaders: true,
        legacyHeaders: false,
        handler(req, res) {
            return res.status(429).json({
                success: false,
                message
            });
        }
    });
}

const requestAuthEmailLimiter = createAuthRateLimit({
    limit: 5,
    windowMs: 15 * 60 * 1000,
    message: "Too many requests. Try again later."
});

const resetPasswordLimiter = createAuthRateLimit({
    limit: 10,
    windowMs: 15 * 60 * 1000,
    message: "Too many reset attempts. Try again later."
});

const refreshTokenLimiter = createAuthRateLimit({
    limit: 30,
    windowMs: 15 * 60 * 1000,
    message: "Too many refresh attempts. Try again later."
});

const loginAttemptLimiter = createAuthRateLimit({
    limit: 10,
    windowMs: 15 * 60 * 1000,
    message: "Too many login attempts. Try again later."
});

const registrationLimiter = createAuthRateLimit({
    limit: 10,
    windowMs: 60 * 60 * 1000,
    message: "Too many registration attempts. Try again later."
});

const phoneOtpRequestLimiter = createAuthRateLimit({
    limit: 5,
    windowMs: 15 * 60 * 1000,
    message: "Too many OTP requests. Try again later."
});

const phoneOtpVerifyLimiter = createAuthRateLimit({
    limit: 10,
    windowMs: 15 * 60 * 1000,
    message: "Too many OTP verification attempts. Try again later."
});

module.exports = {
    createAuthRateLimit,
    loginAttemptLimiter,
    phoneOtpRequestLimiter,
    phoneOtpVerifyLimiter,
    registrationLimiter,
    refreshTokenLimiter,
    requestAuthEmailLimiter,
    resetPasswordLimiter
};
