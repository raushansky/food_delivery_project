const { OAuth2Client } = require("google-auth-library");

function createGoogleIdentityService({
    client = new OAuth2Client(),
    getClientIds = () => process.env.GOOGLE_CLIENT_IDS
} = {}) {
    return {
        async verifyIdToken(idToken) {
            const audiences = String(getClientIds() || "")
                .split(",")
                .map((value) => value.trim())
                .filter(Boolean);
            if (audiences.length === 0) {
                throw Object.assign(
                    new Error("Google Sign-In is not configured"),
                    { status: 503 }
                );
            }
            if (typeof idToken !== "string" || idToken.length < 20 ||
                idToken.length > 8192) {
                throw Object.assign(new Error("A valid Google ID token is required"), {
                    status: 400
                });
            }

            let ticket;
            try {
                ticket = await client.verifyIdToken({
                    idToken,
                    audience: audiences
                });
            } catch (error) {
                if (error && [
                    "ECONNRESET",
                    "ETIMEDOUT",
                    "ENOTFOUND",
                    "EAI_AGAIN"
                ].includes(error.code)) {
                    throw Object.assign(
                        new Error("Google token verification is temporarily unavailable"),
                        { status: 503, cause: error }
                    );
                }
                throw Object.assign(new Error("Invalid Google ID token"), {
                    status: 401,
                    cause: error
                });
            }
            const claims = ticket.getPayload();
            if (!claims || typeof claims.sub !== "string" ||
                !claims.sub || typeof claims.email !== "string" ||
                claims.email_verified !== true ||
                !["accounts.google.com", "https://accounts.google.com"]
                    .includes(claims.iss)) {
                throw Object.assign(
                    new Error("Google account must have a verified email"),
                    { status: 401 }
                );
            }
            return claims;
        }
    };
}

module.exports = { createGoogleIdentityService };
