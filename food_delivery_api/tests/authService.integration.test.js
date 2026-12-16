const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mysql = require("mysql2/promise");
const { createAuthService } = require("../services/authService");

const migrationEnabled = process.env.MEALDASH_MYSQL_MIGRATION_TESTS === "1";
const databaseDirectory = path.join(__dirname, "..", "database");

function localSql(fileName, databaseName) {
    return fs.readFileSync(path.join(databaseDirectory, fileName), "utf8")
        .split("u205680228_mealdash")
        .join(databaseName);
}

function findLastMatching(items, predicate) {
    for (let index = items.length - 1; index >= 0; index -= 1) {
        if (predicate(items[index])) {
            return items[index];
        }
    }
    return undefined;
}

test("authentication services against disposable local MariaDB with mocked email", {
    skip: migrationEnabled
        ? false
        : "Set MEALDASH_MYSQL_MIGRATION_TESTS=1 for disposable local auth integration tests"
}, async (t) => {
    assert.equal(process.env.MEALDASH_MYSQL_TEST_HOST, "127.0.0.1");
    assert.ok(process.env.MEALDASH_MYSQL_TEST_USER);
    const port = Number(process.env.MEALDASH_MYSQL_TEST_PORT || "3306");
    const connection = await mysql.createConnection({
        host: "127.0.0.1",
        port,
        user: process.env.MEALDASH_MYSQL_TEST_USER,
        password: process.env.MEALDASH_MYSQL_TEST_PASSWORD || "",
        multipleStatements: true
    });
    const databaseName = `mealdash_auth_test_${crypto.randomUUID().replace(/-/g, "")}`;
    let pool;

    try {
        const [serverRows] = await connection.query(
            "SELECT @@hostname AS hostname, @@version_comment AS version_comment, VERSION() AS version"
        );
        assert.equal(
            String(serverRows[0].hostname).toLowerCase(),
            os.hostname().toLowerCase(),
            "Refusing to test against a MySQL server not hosted on this machine"
        );
        assert.match(`${serverRows[0].version_comment} ${serverRows[0].version}`,
            /mysql|mariadb/i);
        await connection.query(
            `CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
        );
        await connection.query(localSql("database.sql", databaseName));
        await connection.query(localSql(
            "20261127_authentication_features.sql",
            databaseName
        ));
        await connection.query(localSql(
            "20261128_social_otp_auth.sql",
            databaseName
        ));

        pool = mysql.createPool({
            host: "127.0.0.1",
            port,
            user: process.env.MEALDASH_MYSQL_TEST_USER,
            password: process.env.MEALDASH_MYSQL_TEST_PASSWORD || "",
            database: databaseName,
            connectionLimit: 4
        });

        const sentEmails = [];
        const emailService = {
            async sendPasswordResetEmail(message) {
                sentEmails.push({ purpose: "password_reset", ...message });
            },
            async sendEmailVerification(message) {
                sentEmails.push({ purpose: "email_verification", ...message });
            }
        };
        const authService = createAuthService({
            db: pool,
            emailService,
            getJwtSecret: () => "synthetic-jwt-secret-for-auth-integration-tests",
            logger: { error() {} }
        });
        const { createPhoneOtpService } = require("../services/phoneOtpService");
        const deliveredOtps = [];
        const phoneOtpService = createPhoneOtpService({
            db: pool,
            sender: {
                async sendOtp(message) {
                    deliveredOtps.push(message);
                }
            },
            getOtpSecret: () => "synthetic-otp-hmac-secret-for-integration-tests",
            randomInt: () => 123456
        });
        const oldPasswordHash = await bcrypt.hash("old-synthetic-password", 4);
        let nextPhone = 1000;

        async function createUser(email) {
            const [result] = await pool.query(
                `INSERT INTO users (name, email, phone, password)
                 VALUES (?, ?, ?, ?)`,
                ["Auth Test", email, `test-${nextPhone++}`, oldPasswordHash]
            );
            return {
                id: result.insertId,
                name: "Auth Test",
                email,
                role: "user"
            };
        }

        await t.test("password reset is hashed, expires, is single-use, and revokes sessions", async () => {
            const user = await createUser("reset-auth@example.invalid");
            const session = await authService.createSession(user);
            await authService.requestPasswordReset(user.email);
            const email = findLastMatching(sentEmails, (entry) =>
                entry.purpose === "password_reset");
            assert.ok(email);

            const [storedTokens] = await pool.query(
                `SELECT token_hash, expires_at, consumed_at,
                        expires_at > UTC_TIMESTAMP() AS is_valid
                 FROM auth_action_tokens
                 WHERE user_id = ? AND purpose = 'password_reset'`,
                [user.id]
            );
            assert.equal(storedTokens.length, 1);
            assert.equal(
                storedTokens[0].token_hash,
                crypto.createHash("sha256").update(email.token).digest("hex")
            );
            assert.notEqual(storedTokens[0].token_hash, email.token);
            assert.equal(Number(storedTokens[0].is_valid), 1);

            await authService.resetPassword(email.token, "new-synthetic-password");
            const [users] = await pool.query(
                "SELECT password FROM users WHERE id = ?",
                [user.id]
            );
            assert.equal(
                await bcrypt.compare("new-synthetic-password", users[0].password),
                true
            );
            await assert.rejects(
                authService.resetPassword(email.token, "another-synthetic-password"),
                { status: 400 }
            );
            const [activeSessions] = await pool.query(
                `SELECT token_hash FROM refresh_sessions
                 WHERE user_id = ? AND revoked_at IS NULL`,
                [user.id]
            );
            assert.equal(activeSessions.length, 0);
            await authService.revokeRefreshToken(session.refresh_token);
        });

        await t.test("expired reset tokens cannot change passwords", async () => {
            const user = await createUser("expired-reset@example.invalid");
            await authService.requestPasswordReset(user.email);
            const email = findLastMatching(sentEmails, (entry) =>
                entry.to === user.email && entry.purpose === "password_reset");
            const tokenHash = crypto.createHash("sha256")
                .update(email.token)
                .digest("hex");
            await pool.query(
                `UPDATE auth_action_tokens
                 SET expires_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE)
                 WHERE token_hash = ?`,
                [tokenHash]
            );

            await assert.rejects(
                authService.resetPassword(email.token, "new-synthetic-password"),
                { status: 400 }
            );
            const [users] = await pool.query(
                "SELECT password FROM users WHERE id = ?",
                [user.id]
            );
            assert.equal(users[0].password, oldPasswordHash);
        });

        await t.test("email verification is single-use and resend ignores verified users", async () => {
            const user = await createUser("verify-auth@example.invalid");
            const [unverifiedUsers] = await pool.query(
                `SELECT EXISTS(
                    SELECT 1 FROM user_email_verifications
                    WHERE user_id = users.id AND verified_at IS NOT NULL
                 ) AS email_verified
                 FROM users WHERE id = ?`,
                [user.id]
            );
            assert.equal(Number(unverifiedUsers[0].email_verified), 0);
            await authService.sendVerificationEmailForUser(user);
            const email = findLastMatching(sentEmails, (entry) =>
                entry.to === user.email &&
                entry.purpose === "email_verification");
            assert.ok(email);
            await authService.verifyEmail(email.token);

            const [verification] = await pool.query(
                `SELECT verified_at
                 FROM user_email_verifications
                 WHERE user_id = ?`,
                [user.id]
            );
            assert.ok(verification[0].verified_at);
            const [verifiedUsers] = await pool.query(
                `SELECT EXISTS(
                    SELECT 1 FROM user_email_verifications
                    WHERE user_id = users.id AND verified_at IS NOT NULL
                 ) AS email_verified
                 FROM users WHERE id = ?`,
                [user.id]
            );
            assert.equal(Number(verifiedUsers[0].email_verified), 1);
            await assert.rejects(authService.verifyEmail(email.token), { status: 400 });

            const emailCount = sentEmails.length;
            await authService.requestEmailVerification(user.email);
            assert.equal(sentEmails.length, emailCount);
        });

        await t.test("phone OTP is hashed, expires, limits attempts, and registers once", async () => {
            const phone = "+15555550101";
            await phoneOtpService.requestOtp(phone);
            assert.deepEqual(deliveredOtps[0], { to: phone, code: "123456" });
            await assert.rejects(
                phoneOtpService.requestOtp(phone),
                { status: 429 }
            );
            const [storedChallenge] = await pool.query(
                `SELECT otp_hash, attempts, consumed_at
                 FROM phone_otp_challenges WHERE phone = ?`,
                [phone]
            );
            const expectedHash = crypto.createHmac(
                "sha256",
                "synthetic-otp-hmac-secret-for-integration-tests"
            ).update(`${phone}:123456`).digest("hex");
            assert.equal(storedChallenge[0].otp_hash, expectedHash);

            const user = await phoneOtpService.verifyOtp({
                phone,
                code: "123456",
                first_name: "Synthetic",
                last_name: "Otp"
            });
            assert.equal(user.name, "Synthetic Otp");
            assert.equal(user.email, null);
            await assert.rejects(
                phoneOtpService.verifyOtp({ phone, code: "123456" }),
                { status: 401 }
            );

            const existingPhone = "+15555550104";
            const [existingUserResult] = await pool.query(
                `INSERT INTO users
                    (name, email, phone, password)
                 VALUES ('Existing Phone User', 'existing-phone@example.invalid',
                         ?, ?)`,
                [existingPhone, oldPasswordHash]
            );
            await phoneOtpService.requestOtp(existingPhone);
            const existingUser = await phoneOtpService.verifyOtp({
                phone: existingPhone,
                code: "123456"
            });
            assert.equal(existingUser.id, existingUserResult.insertId);
            const [existingPhoneCount] = await pool.query(
                "SELECT COUNT(*) AS user_count FROM users WHERE phone = ?",
                [existingPhone]
            );
            assert.equal(existingPhoneCount[0].user_count, 1);

            const limitedPhone = "+15555550102";
            await phoneOtpService.requestOtp(limitedPhone);
            for (let attempt = 0; attempt < 5; attempt += 1) {
                await assert.rejects(
                    phoneOtpService.verifyOtp({
                        phone: limitedPhone,
                        code: "654321",
                        first_name: "Synthetic",
                        last_name: "Otp"
                    }),
                    { status: 401 }
                );
            }
            await assert.rejects(
                phoneOtpService.verifyOtp({
                    phone: limitedPhone,
                    code: "654321",
                    first_name: "Synthetic",
                    last_name: "Otp"
                }),
                { status: 429 }
            );

            const expiredPhone = "+15555550103";
            await phoneOtpService.requestOtp(expiredPhone);
            await pool.query(
                `UPDATE phone_otp_challenges
                 SET expires_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE)
                 WHERE phone = ?`,
                [expiredPhone]
            );
            await assert.rejects(
                phoneOtpService.verifyOtp({
                    phone: expiredPhone,
                    code: "123456",
                    first_name: "Synthetic",
                    last_name: "Otp"
                }),
                { status: 401 }
            );
        });

        await t.test("expired email verification tokens cannot verify an account", async () => {
            const user = await createUser("expired-verify@example.invalid");
            await authService.sendVerificationEmailForUser(user);
            const email = findLastMatching(sentEmails, (entry) =>
                entry.to === user.email &&
                entry.purpose === "email_verification");
            const tokenHash = crypto.createHash("sha256")
                .update(email.token)
                .digest("hex");
            await pool.query(
                `UPDATE auth_action_tokens
                 SET expires_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE)
                 WHERE token_hash = ?`,
                [tokenHash]
            );

            await assert.rejects(authService.verifyEmail(email.token), { status: 400 });
            const [verification] = await pool.query(
                `SELECT verified_at FROM user_email_verifications WHERE user_id = ?`,
                [user.id]
            );
            assert.equal(verification[0].verified_at, null);
        });

        await t.test("refresh rotation detects reuse and revokes the token family", async () => {
            const user = await createUser("refresh-auth@example.invalid");
            const initial = await authService.createSession(user);
            const rotated = await authService.refreshSession(initial.refresh_token);
            assert.notEqual(rotated.refresh_token, initial.refresh_token);
            assert.equal(rotated.expires_in, 604800);
            const claims = jwt.verify(
                rotated.token,
                "synthetic-jwt-secret-for-auth-integration-tests"
            );
            assert.equal(claims.id, user.id);
            assert.equal(claims.exp - claims.iat, 604800);

            await assert.rejects(
                authService.refreshSession(initial.refresh_token),
                { status: 401 }
            );
            const [activeSessions] = await pool.query(
                `SELECT token_hash FROM refresh_sessions
                 WHERE user_id = ? AND revoked_at IS NULL`,
                [user.id]
            );
            assert.equal(activeSessions.length, 0);
            await assert.rejects(
                authService.refreshSession(rotated.refresh_token),
                { status: 401 }
            );
        });

        await t.test("concurrent rotation permits only one refresh and revokes reused family", async () => {
            const user = await createUser("concurrent-refresh@example.invalid");
            const session = await authService.createSession(user);
            const outcomes = await Promise.allSettled([
                authService.refreshSession(session.refresh_token),
                authService.refreshSession(session.refresh_token)
            ]);
            assert.equal(
                outcomes.filter((outcome) => outcome.status === "fulfilled").length,
                1
            );
            assert.equal(
                outcomes.filter((outcome) => outcome.status === "rejected").length,
                1
            );
            const [activeSessions] = await pool.query(
                `SELECT token_hash FROM refresh_sessions
                 WHERE user_id = ? AND revoked_at IS NULL`,
                [user.id]
            );
            assert.equal(activeSessions.length, 0);
        });

        await t.test("expired refresh tokens cannot be rotated", async () => {
            const user = await createUser("expired-refresh@example.invalid");
            const session = await authService.createSession(user);
            const tokenHash = crypto.createHash("sha256")
                .update(session.refresh_token)
                .digest("hex");
            await pool.query(
                `UPDATE refresh_sessions
                 SET expires_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE)
                 WHERE token_hash = ?`,
                [tokenHash]
            );

            await assert.rejects(
                authService.refreshSession(session.refresh_token),
                { status: 401 }
            );
        });

        await t.test("logout revokes a refresh token idempotently", async () => {
            const user = await createUser("logout-auth@example.invalid");
            const session = await authService.createSession(user);
            const rotated = await authService.refreshSession(session.refresh_token);
            await authService.revokeRefreshToken(session.refresh_token);
            await authService.revokeRefreshToken(session.refresh_token);
            await assert.rejects(
                authService.refreshSession(rotated.refresh_token),
                { status: 401 }
            );
        });

        await t.test("unknown accounts receive no reset or verification email", async () => {
            const emailCount = sentEmails.length;
            await authService.requestPasswordReset("missing-auth@example.invalid");
            await authService.requestEmailVerification("missing-auth@example.invalid");
            assert.equal(sentEmails.length, emailCount);
        });

        await t.test("email delivery failure is logged and reported to registration", async () => {
            const user = await createUser("mailer-failure@example.invalid");
            const loggedErrors = [];
            const failingMailer = createAuthService({
                db: pool,
                emailService: {
                    async sendEmailVerification() {
                        throw new Error("synthetic SMTP failure");
                    },
                    async sendPasswordResetEmail() {}
                },
                getJwtSecret: () => "synthetic-jwt-secret-for-auth-integration-tests",
                logger: {
                    error(...details) {
                        loggedErrors.push(details);
                    }
                }
            });

            const delivered = await failingMailer.sendVerificationEmailForUser(user);
            assert.equal(delivered, false);
            assert.equal(loggedErrors.length, 1);
        });
    } finally {
        if (pool) {
            await pool.end();
        }
        await connection.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);
        await connection.end();
    }
});
