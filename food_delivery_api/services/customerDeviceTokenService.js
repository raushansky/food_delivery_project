const crypto = require("node:crypto");

function tokenError(message, status = 400) {
    return Object.assign(new Error(message), { status });
}

function normalizeDeviceToken(token, platform) {
    if (typeof token !== "string" || token.length < 20 ||
        token.length > 4096 || token.trim() !== token ||
        /[\u0000-\u0020\u007f]/.test(token)) {
        throw tokenError("A valid FCM device token is required");
    }
    const normalizedPlatform = typeof platform === "string"
        ? platform.toLowerCase()
        : "";
    if (!["android", "ios", "web"].includes(normalizedPlatform)) {
        throw tokenError("platform must be android, ios, or web");
    }
    return {
        token,
        platform: normalizedPlatform,
        tokenHash: crypto.createHash("sha256").update(token).digest("hex")
    };
}

function createCustomerDeviceTokenService({ db }) {
    if (!db || typeof db.query !== "function") {
        throw new TypeError("Device token service requires a promise database");
    }

    async function register(userId, token, platform) {
        const ownerId = Number(userId);
        if (!Number.isSafeInteger(ownerId) || ownerId <= 0) {
            throw tokenError("A valid authenticated user is required", 401);
        }
        const normalized = normalizeDeviceToken(token, platform);
        await db.query(
            `INSERT INTO user_device_tokens
                (token_hash, user_id, device_token, platform)
             VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
                user_id = VALUES(user_id),
                device_token = VALUES(device_token),
                platform = VALUES(platform),
                updated_at = UTC_TIMESTAMP()`,
            [
                normalized.tokenHash,
                ownerId,
                normalized.token,
                normalized.platform
            ]
        );
        return { platform: normalized.platform };
    }

    async function remove(userId, token) {
        const ownerId = Number(userId);
        if (!Number.isSafeInteger(ownerId) || ownerId <= 0) {
            throw tokenError("A valid authenticated user is required", 401);
        }
        if (typeof token !== "string" || token.length < 20 ||
            token.length > 4096 || token.trim() !== token ||
            /[\u0000-\u0020\u007f]/.test(token)) {
            throw tokenError("A valid FCM device token is required");
        }
        const tokenHash = crypto.createHash("sha256")
            .update(token)
            .digest("hex");
        const [result] = await db.query(
            `DELETE FROM user_device_tokens
             WHERE token_hash = ? AND user_id = ?`,
            [tokenHash, ownerId]
        );
        return result.affectedRows > 0;
    }

    return { register, remove };
}

module.exports = {
    createCustomerDeviceTokenService,
    normalizeDeviceToken
};
