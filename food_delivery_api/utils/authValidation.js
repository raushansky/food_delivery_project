function normalizeEmail(value) {
    if (typeof value !== "string") {
        return null;
    }
    const email = value.trim().toLowerCase();
    if (email.length > 150 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return null;
    }
    return email;
}

function isAuthToken(value) {
    return typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
}

function isResetPassword(value) {
    return typeof value === "string" &&
        Buffer.byteLength(value.trim(), "utf8") >= 8 &&
        Buffer.byteLength(value, "utf8") <= 72;
}

module.exports = {
    isAuthToken,
    isResetPassword,
    normalizeEmail
};
