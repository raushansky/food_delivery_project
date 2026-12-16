const crypto = require("node:crypto");
const Twilio = require("twilio");

function authError(status, message) {
    return Object.assign(new Error(message), { status });
}

function normalizePhone(phone) {
    if (typeof phone !== "string") {
        return null;
    }
    const normalized = phone.replace(/[\s()-]/g, "");
    return /^\+[1-9]\d{7,14}$/.test(normalized) ? normalized : null;
}

function createTwilioOtpService({ env = process.env, createClient = Twilio } = {}) {
    let client;
    return {
        async sendOtp({ to, code }) {
            if (!env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN ||
                !env.TWILIO_FROM_NUMBER) {
                throw authError(503, "OTP delivery is not configured");
            }
            if (!client) {
                client = createClient(env.TWILIO_ACCOUNT_SID, env.TWILIO_AUTH_TOKEN);
            }
            await client.messages.create({
                to,
                from: env.TWILIO_FROM_NUMBER,
                body: `Your MealDash verification code is ${code}. It expires in 5 minutes.`
            });
        }
    };
}

function createPhoneOtpService({
    db,
    sender,
    getOtpSecret = () => process.env.OTP_HASH_SECRET,
    randomInt = crypto.randomInt
} = {}) {
    if (!db || !sender) {
        throw new TypeError("Phone OTP service requires a database and sender");
    }

    function hashCode(phone, code) {
        const secret = getOtpSecret();
        if (typeof secret !== "string" || Buffer.byteLength(secret) < 32) {
            throw authError(503, "OTP verification is not configured");
        }
        return crypto.createHmac("sha256", secret)
            .update(`${phone}:${code}`)
            .digest("hex");
    }

    async function requestOtp(phoneValue) {
        const phone = normalizePhone(phoneValue);
        if (!phone) {
            throw authError(400, "A valid E.164 phone number is required");
        }
        const code = String(randomInt(100000, 1000000)).padStart(6, "0");
        const tokenHash = hashCode(phone, code);
        const connection = await db.getConnection();
        let started = false;
        try {
            await connection.beginTransaction();
            started = true;
            await connection.query(
                `INSERT INTO phone_otp_challenges
                    (phone, otp_hash, expires_at, attempts, send_count,
                     window_started_at, last_sent_at, consumed_at)
                 VALUES (?, '', UTC_TIMESTAMP(), 0, 0,
                         UTC_TIMESTAMP(), NULL, NULL)
                 ON DUPLICATE KEY UPDATE phone = VALUES(phone)`,
                [phone]
            );
            const [rows] = await connection.query(
                `SELECT send_count,
                        TIMESTAMPDIFF(SECOND, window_started_at, UTC_TIMESTAMP())
                            AS window_age_seconds,
                        TIMESTAMPDIFF(SECOND, last_sent_at, UTC_TIMESTAMP())
                            AS seconds_since_sent
                 FROM phone_otp_challenges
                 WHERE phone = ?
                 FOR UPDATE`,
                [phone]
            );
            const challenge = rows[0];
            const expiredWindow = Number(challenge.window_age_seconds) >= 3600;
            const sendCount = expiredWindow ? 0 : Number(challenge.send_count);
            if (challenge.seconds_since_sent !== null &&
                Number(challenge.seconds_since_sent) < 60) {
                throw authError(429, "Please wait before requesting another code");
            }
            if (sendCount >= 5) {
                throw authError(429, "OTP request limit reached; try again later");
            }
            await connection.query(
                `UPDATE phone_otp_challenges
                 SET otp_hash = ?,
                     expires_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 5 MINUTE),
                     attempts = 0,
                     send_count = ?,
                     window_started_at = IF(?,
                         UTC_TIMESTAMP(), window_started_at),
                     last_sent_at = UTC_TIMESTAMP(),
                     consumed_at = NULL
                 WHERE phone = ?`,
                [tokenHash, sendCount + 1, expiredWindow ? 1 : 0, phone]
            );
            await connection.commit();
            started = false;
        } catch (error) {
            if (started) {
                await connection.rollback();
            }
            throw error;
        } finally {
            connection.release();
        }
        try {
            await sender.sendOtp({ to: phone, code });
        } catch (error) {
            throw authError(503, "Could not deliver the verification code");
        }
        return { expires_in: 300 };
    }

    async function verifyOtp({ phone: phoneValue, code, first_name, last_name }) {
        const phone = normalizePhone(phoneValue);
        if (!phone || typeof code !== "string" || !/^\d{6}$/.test(code)) {
            throw authError(400, "A valid phone number and six-digit code are required");
        }
        const connection = await db.getConnection();
        let started = false;
        try {
            await connection.beginTransaction();
            started = true;
            const [challenges] = await connection.query(
                `SELECT otp_hash, attempts, consumed_at,
                        expires_at > UTC_TIMESTAMP() AS is_valid
                 FROM phone_otp_challenges
                 WHERE phone = ?
                 FOR UPDATE`,
                [phone]
            );
            const challenge = challenges[0];
            if (!challenge || challenge.consumed_at ||
                Number(challenge.is_valid) !== 1) {
                throw authError(401, "Invalid or expired verification code");
            }
            if (Number(challenge.attempts) >= 5) {
                throw authError(429, "Verification attempt limit reached");
            }
            const submitted = Buffer.from(hashCode(phone, code), "hex");
            const expected = Buffer.from(challenge.otp_hash, "hex");
            if (submitted.length !== expected.length ||
                !crypto.timingSafeEqual(submitted, expected)) {
                await connection.query(
                    `UPDATE phone_otp_challenges
                     SET attempts = attempts + 1
                     WHERE phone = ?`,
                    [phone]
                );
                await connection.commit();
                started = false;
                throw authError(401, "Invalid or expired verification code");
            }

            let [users] = await connection.query(
                `SELECT id, name, first_name, last_name, email, phone, role
                 FROM users
                 WHERE phone = ? AND account_deleted_at IS NULL
                 LIMIT 1 FOR UPDATE`,
                [phone]
            );
            if (users.length === 0) {
                const firstName = typeof first_name === "string"
                    ? first_name.trim()
                    : "";
                const lastName = typeof last_name === "string"
                    ? last_name.trim()
                    : "";
                if (!firstName || !lastName ||
                    firstName.length > 50 || lastName.length > 50) {
                    throw authError(
                        400,
                        "first_name and last_name are required for new users"
                    );
                }
                const name = `${firstName} ${lastName}`;
                const [result] = await connection.query(
                    `INSERT INTO users
                        (name, first_name, last_name, email, phone, password)
                     VALUES (?, ?, ?, NULL, ?, NULL)`,
                    [name, firstName, lastName, phone]
                );
                users = [{
                    id: result.insertId,
                    name,
                    first_name: firstName,
                    last_name: lastName,
                    email: null,
                    phone,
                    role: "user"
                }];
            }
            await connection.query(
                `UPDATE phone_otp_challenges
                 SET consumed_at = UTC_TIMESTAMP()
                 WHERE phone = ? AND consumed_at IS NULL`,
                [phone]
            );
            await connection.commit();
            started = false;
            return users[0];
        } catch (error) {
            if (started) {
                await connection.rollback();
            }
            throw error;
        } finally {
            connection.release();
        }
    }

    return { requestOtp, verifyOtp };
}

module.exports = {
    createPhoneOtpService,
    createTwilioOtpService,
    normalizePhone
};
