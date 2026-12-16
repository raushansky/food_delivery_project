const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { isAuthToken, isResetPassword } = require("../utils/authValidation");

const PASSWORD_RESET_PURPOSE = "password_reset";
const EMAIL_VERIFICATION_PURPOSE = "email_verification";
const PASSWORD_RESET_TTL_MINUTES = 30;
const EMAIL_VERIFICATION_TTL_MINUTES = 24 * 60;
const REFRESH_TOKEN_TTL_DAYS = 30;
const ACCESS_TOKEN_TTL = "7d";
const ACCESS_TOKEN_EXPIRES_IN_SECONDS = 7 * 24 * 60 * 60;

function authError(status, message) {
    return Object.assign(new Error(message), { status });
}

function hashToken(token) {
    return crypto.createHash("sha256").update(token).digest("hex");
}

function createRawToken(randomBytes) {
    return randomBytes(32)
        .toString("base64")
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/g, "");
}

function createAuthService({
    db,
    emailService,
    getJwtSecret = () => process.env.JWT_SECRET,
    bcryptImpl = bcrypt,
    jwtImpl = jwt,
    randomBytes = crypto.randomBytes,
    randomUUID = crypto.randomUUID,
    logger = console
}) {
    if (!db || !emailService) {
        throw new TypeError("Auth service requires a database and email service");
    }

    async function inTransaction(work) {
        const connection = await db.getConnection();
        let transactionStarted = false;
        try {
            await connection.beginTransaction();
            transactionStarted = true;
            const result = await work(connection);
            await connection.commit();
            transactionStarted = false;
            return result;
        } catch (error) {
            if (transactionStarted) {
                try {
                    await connection.rollback();
                } catch (rollbackError) {
                    logger.error("Authentication transaction rollback failed", rollbackError);
                }
            }
            throw error;
        } finally {
            connection.release();
        }
    }

    function createAccessToken(user) {
        const secret = getJwtSecret();
        if (typeof secret !== "string" || secret.length < 32) {
            throw authError(500, "Authentication is not configured");
        }
        return jwtImpl.sign({
            id: user.id,
            email: user.email,
            role: user.role
        }, secret, { expiresIn: ACCESS_TOKEN_TTL });
    }

    async function deliverActionEmail(method, user, token) {
        try {
            await method({
                to: user.email,
                name: user.name,
                token
            });
            return true;
        } catch (error) {
            logger.error("Authentication email delivery failed", error);
            return false;
        }
    }

    async function issueActionToken(user, purpose, ttlMinutes, sendEmail) {
        const token = createRawToken(randomBytes);
        const tokenHash = hashToken(token);
        await inTransaction(async (connection) => {
            await connection.query(
                `DELETE FROM auth_action_tokens
                 WHERE user_id = ? AND purpose = ?`,
                [user.id, purpose]
            );
            await connection.query(
                `INSERT INTO auth_action_tokens
                    (token_hash, user_id, purpose, expires_at)
                 VALUES (?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE))`,
                [tokenHash, user.id, purpose, ttlMinutes]
            );
        });
        return deliverActionEmail(sendEmail, user, token);
    }

    async function sendVerificationEmailForUser(user) {
        await db.query(
            `INSERT INTO user_email_verifications (user_id, verified_at)
             VALUES (?, NULL)
             ON DUPLICATE KEY UPDATE user_id = user_email_verifications.user_id`,
            [user.id]
        );
        return issueActionToken(
            user,
            EMAIL_VERIFICATION_PURPOSE,
            EMAIL_VERIFICATION_TTL_MINUTES,
            emailService.sendEmailVerification.bind(emailService)
        );
    }

    async function requestPasswordReset(email) {
        const [users] = await db.query(
            `SELECT id, name, email FROM users
             WHERE email = ? AND account_deleted_at IS NULL
             LIMIT 1`,
            [email]
        );
        if (users.length === 0) {
            return;
        }
        await issueActionToken(
            users[0],
            PASSWORD_RESET_PURPOSE,
            PASSWORD_RESET_TTL_MINUTES,
            emailService.sendPasswordResetEmail.bind(emailService)
        );
    }

    async function requestEmailVerification(email) {
        const [users] = await db.query(
            `SELECT users.id, users.name, users.email,
                    user_email_verifications.verified_at
             FROM users
             LEFT JOIN user_email_verifications
               ON user_email_verifications.user_id = users.id
             WHERE users.email = ?
               AND users.account_deleted_at IS NULL
             LIMIT 1`,
            [email]
        );
        if (users.length === 0 || users[0].verified_at) {
            return;
        }
        await sendVerificationEmailForUser(users[0]);
    }

    async function consumeActionToken(connection, token, purpose) {
        const tokenHash = hashToken(token);
        const [tokens] = await connection.query(
            `SELECT user_id, consumed_at,
                    expires_at > UTC_TIMESTAMP() AS is_valid
             FROM auth_action_tokens
             WHERE token_hash = ? AND purpose = ?
             FOR UPDATE`,
            [tokenHash, purpose]
        );
        const record = tokens[0];
        if (!record || record.consumed_at || Number(record.is_valid) !== 1) {
            throw authError(400, "Invalid or expired token");
        }
        const [result] = await connection.query(
            `UPDATE auth_action_tokens
             SET consumed_at = UTC_TIMESTAMP()
             WHERE token_hash = ?
               AND purpose = ?
               AND consumed_at IS NULL
               AND expires_at > UTC_TIMESTAMP()`,
            [tokenHash, purpose]
        );
        if (result.affectedRows !== 1) {
            throw authError(400, "Invalid or expired token");
        }
        return record.user_id;
    }

    async function resetPassword(token, newPassword) {
        if (!isAuthToken(token) || !isResetPassword(newPassword)) {
            throw authError(400, "A valid token and password are required");
        }

        await inTransaction(async (connection) => {
            const userId = await consumeActionToken(
                connection,
                token,
                PASSWORD_RESET_PURPOSE
            );
            const passwordHash = await bcryptImpl.hash(newPassword, 12);
            await connection.query(
                "UPDATE users SET password = ? WHERE id = ?",
                [passwordHash, userId]
            );
            await connection.query(
                `UPDATE refresh_sessions
                 SET revoked_at = UTC_TIMESTAMP()
                 WHERE user_id = ? AND revoked_at IS NULL`,
                [userId]
            );
        });
    }

    async function verifyEmail(token) {
        if (!isAuthToken(token)) {
            throw authError(400, "Invalid or expired token");
        }

        await inTransaction(async (connection) => {
            const userId = await consumeActionToken(
                connection,
                token,
                EMAIL_VERIFICATION_PURPOSE
            );
            await connection.query(
                `INSERT INTO user_email_verifications (user_id, verified_at)
                 VALUES (?, UTC_TIMESTAMP())
                 ON DUPLICATE KEY UPDATE
                    verified_at = COALESCE(verified_at, UTC_TIMESTAMP())`,
                [userId]
            );
        });
    }

    async function createSession(user) {
        const refreshToken = createRawToken(randomBytes);
        const tokenHash = hashToken(refreshToken);
        const familyId = randomUUID();
        const accessToken = createAccessToken(user);
        await db.query(
            `INSERT INTO refresh_sessions
                (token_hash, family_id, user_id, expires_at)
             VALUES (?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY))`,
            [tokenHash, familyId, user.id, REFRESH_TOKEN_TTL_DAYS]
        );
        return {
            token: accessToken,
            refresh_token: refreshToken,
            expires_in: ACCESS_TOKEN_EXPIRES_IN_SECONDS
        };
    }

    async function refreshSession(refreshToken) {
        if (!isAuthToken(refreshToken)) {
            throw authError(401, "Invalid or expired refresh token");
        }

        const previousHash = hashToken(refreshToken);
        const nextToken = createRawToken(randomBytes);
        const nextHash = hashToken(nextToken);
        const outcome = await inTransaction(async (connection) => {
            const [sessions] = await connection.query(
                `SELECT refresh_sessions.user_id, refresh_sessions.family_id,
                        refresh_sessions.revoked_at,
                        refresh_sessions.expires_at > UTC_TIMESTAMP() AS is_valid,
                        users.email, users.role
                 FROM refresh_sessions
                 INNER JOIN users ON users.id = refresh_sessions.user_id
                 WHERE refresh_sessions.token_hash = ?
                   AND users.account_deleted_at IS NULL
                 FOR UPDATE`,
                [previousHash]
            );
            const session = sessions[0];
            if (!session) {
                return { error: "Invalid or expired refresh token" };
            }

            if (session.revoked_at) {
                await connection.query(
                    `UPDATE refresh_sessions
                     SET revoked_at = COALESCE(revoked_at, UTC_TIMESTAMP())
                     WHERE family_id = ? AND revoked_at IS NULL`,
                    [session.family_id]
                );
                return { error: "Refresh token reuse detected" };
            }

            if (Number(session.is_valid) !== 1) {
                await connection.query(
                    `UPDATE refresh_sessions
                     SET revoked_at = UTC_TIMESTAMP()
                     WHERE token_hash = ? AND revoked_at IS NULL`,
                    [previousHash]
                );
                return { error: "Invalid or expired refresh token" };
            }

            const accessToken = createAccessToken({
                id: session.user_id,
                email: session.email,
                role: session.role
            });
            const [revoked] = await connection.query(
                `UPDATE refresh_sessions
                 SET revoked_at = UTC_TIMESTAMP(), replaced_by = ?
                 WHERE token_hash = ? AND revoked_at IS NULL`,
                [nextHash, previousHash]
            );
            if (revoked.affectedRows !== 1) {
                return { error: "Invalid or expired refresh token" };
            }
            await connection.query(
                `INSERT INTO refresh_sessions
                    (token_hash, family_id, user_id, expires_at)
                 VALUES (?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY))`,
                [nextHash, session.family_id, session.user_id, REFRESH_TOKEN_TTL_DAYS]
            );
            return { token: accessToken, refresh_token: nextToken };
        });

        if (outcome.error) {
            throw authError(401, outcome.error);
        }
        return {
            ...outcome,
            expires_in: ACCESS_TOKEN_EXPIRES_IN_SECONDS
        };
    }

    async function revokeRefreshToken(refreshToken) {
        if (!isAuthToken(refreshToken)) {
            throw authError(400, "A valid refresh_token is required");
        }
        const tokenHash = hashToken(refreshToken);
        await inTransaction(async (connection) => {
            const [sessions] = await connection.query(
                `SELECT family_id
                 FROM refresh_sessions
                 WHERE token_hash = ?
                 FOR UPDATE`,
                [tokenHash]
            );
            if (sessions.length === 0) {
                return;
            }
            await connection.query(
                `UPDATE refresh_sessions
                 SET revoked_at = UTC_TIMESTAMP()
                 WHERE family_id = ? AND revoked_at IS NULL`,
                [sessions[0].family_id]
            );
        });
    }

    return {
        createSession,
        refreshSession,
        requestEmailVerification,
        requestPasswordReset,
        resetPassword,
        revokeRefreshToken,
        sendVerificationEmailForUser,
        verifyEmail
    };
}

module.exports = {
    createAuthService
};
