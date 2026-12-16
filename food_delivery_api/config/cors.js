const cors = require("cors");

function parseAllowedOrigins(value = "") {
    if (typeof value !== "string") {
        throw new TypeError("CORS_ALLOWED_ORIGINS must be a comma-separated string");
    }

    const origins = value.split(",").map((origin) => origin.trim()).filter(Boolean);
    const normalizedOrigins = origins.map((origin) => {
        if (origin === "*") {
            throw new Error("Wildcard CORS origins are not allowed");
        }

        let parsed;
        try {
            parsed = new URL(origin);
        } catch {
            throw new Error(`Invalid CORS origin: ${origin}`);
        }

        if (!["http:", "https:"].includes(parsed.protocol) ||
            parsed.origin !== origin ||
            parsed.username ||
            parsed.password ||
            parsed.search ||
            parsed.hash) {
            throw new Error(`CORS entries must be exact HTTP(S) origins: ${origin}`);
        }
        return parsed.origin;
    });

    return new Set(normalizedOrigins);
}

function createCorsOptions(allowedOrigins = process.env.CORS_ALLOWED_ORIGINS || "") {
    const origins = parseAllowedOrigins(allowedOrigins);

    return {
        origin(origin, callback) {
            callback(null, Boolean(origin && origins.has(origin)));
        },
        methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allowedHeaders: ["Authorization", "Content-Type", "Idempotency-Key"],
        credentials: false,
        optionsSuccessStatus: 204
    };
}

function createCorsMiddleware(allowedOrigins = process.env.CORS_ALLOWED_ORIGINS || "") {
    return cors(createCorsOptions(allowedOrigins));
}

module.exports = {
    createCorsOptions,
    createCorsMiddleware,
    parseAllowedOrigins
};
