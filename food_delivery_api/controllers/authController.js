const bcrypt = require("bcryptjs");
const emailService = require("../services/emailService");
const { createAuthService } = require("../services/authService");
const { createGoogleIdentityService } = require("../services/googleIdentityService");
const { createPhoneOtpService } = require("../services/phoneOtpService");
const { createTwilioOtpService } = require("../services/phoneOtpService");
const {
    isAuthToken,
    isResetPassword,
    normalizeEmail
} = require("../utils/authValidation");

function createAuthController({
    database,
    mailer = emailService,
    logger = console,
    authService,
    googleIdentityService,
    phoneOtpService
} = {}) {
    const resolvedDatabase = database || require("../config/db").promise();
    const resolvedAuthService = authService || createAuthService({
        db: resolvedDatabase,
        emailService: mailer,
        logger
    });
    const resolvedGoogleIdentityService = googleIdentityService ||
        createGoogleIdentityService();
    const resolvedPhoneOtpService = phoneOtpService ||
        createPhoneOtpService({
            db: resolvedDatabase,
            sender: createTwilioOtpService()
        });

    const registerUser = async (req, res) => {
        try {
            const body = req.body || {};
            const name = typeof body.name === "string" ? body.name.trim() : "";
            const email = normalizeEmail(body.email);
            const phone = typeof body.phone === "string" ? body.phone.trim() : "";
            const password = body.password;

            if (!name || name.length > 100 || !email ||
                !/^\+?[0-9][0-9()\-\s]{6,19}$/.test(phone) ||
                !isResetPassword(password)) {
                return res.status(400).json({
                    success: false,
                    message: "Valid name, email, phone, and an 8 to 72 byte password are required"
                });
            }

            const [existingEmails] = await resolvedDatabase.query(
                "SELECT id FROM users WHERE email = ? LIMIT 1",
                [email]
            );
            if (existingEmails.length > 0) {
                return res.status(400).json({
                    success: false,
                    message: "Email already exists"
                });
            }
            const [existingPhones] = await resolvedDatabase.query(
                "SELECT id FROM users WHERE phone = ? LIMIT 1",
                [phone]
            );
            if (existingPhones.length > 0) {
                return res.status(400).json({
                    success: false,
                    message: "Phone already exists"
                });
            }

            const hashedPassword = await bcrypt.hash(password, 10);
            const [result] = await resolvedDatabase.query(
                `INSERT INTO users (name, email, password, phone)
                 VALUES (?, ?, ?, ?)`,
                [name, email, hashedPassword, phone]
            );

            let verificationEmailSent = false;
            try {
                verificationEmailSent = await resolvedAuthService.sendVerificationEmailForUser({
                    id: result.insertId,
                    name,
                    email
                }) === true;
            } catch (verificationError) {
                logger.error("Could not start email verification", verificationError);
            }

            return res.status(201).json({
                success: true,
                message: "User registered successfully",
                userId: result.insertId,
                email_verification_sent: verificationEmailSent
            });
        } catch (error) {
            logger.error(error);
            if (error.code === "ER_DUP_ENTRY") {
                return res.status(409).json({
                    success: false,
                    message: "Email or phone is already registered"
                });
            }
            return res.status(500).json({
                success: false,
                message: "Server error"
            });
        }
    };

    const loginUser = async (req, res) => {
        try {
            const body = req.body || {};
            const email = normalizeEmail(body.email);
            const password = body.password;
            if (!email || typeof password !== "string" || password.length === 0) {
                return res.status(400).json({
                    success: false,
                    message: "Valid email and password are required"
                });
            }

            const [rows] = await resolvedDatabase.query(
                `SELECT users.*,
                        EXISTS(
                            SELECT 1
                            FROM user_email_verifications
                            WHERE user_id = users.id AND verified_at IS NOT NULL
                        ) AS email_verified
                 FROM users
                 WHERE users.email = ?
                   AND users.account_deleted_at IS NULL
                 LIMIT 1`,
                [email]
            );
            if (rows.length === 0 ||
                typeof rows[0].password !== "string" ||
                !await bcrypt.compare(password, rows[0].password)) {
                return res.status(401).json({
                    success: false,
                    message: "Invalid email or password"
                });
            }

            const user = rows[0];
            const session = await resolvedAuthService.createSession(user);
            return res.status(200).json({
                success: true,
                message: "Login successful",
                token: session.token,
                refresh_token: session.refresh_token,
                expires_in: session.expires_in,
                user: {
                    id: user.id,
                    name: user.name,
                    email: user.email,
                    phone: user.phone,
                    role: user.role,
                    profile_image: user.profile_image,
                    email_verified: Number(user.email_verified) === 1
                }
            });
        } catch (error) {
            logger.error(error);
            return res.status(error.status || 500).json({
                success: false,
                message: error.status ? error.message : "Server error"
            });
        }
    };

    const signInWithGoogle = async (req, res) => {
        const claims = await resolvedGoogleIdentityService.verifyIdToken(
            req.body && req.body.id_token
        );
        const email = normalizeEmail(claims.email);
        if (!email || claims.email_verified !== true ||
            typeof claims.sub !== "string" || !claims.sub) {
            return res.status(401).json({
                success: false,
                message: "Google account must have a verified email"
            });
        }

        const [subjectMatches] = await resolvedDatabase.query(
            `SELECT id, name, first_name, last_name, email, phone, role,
                    google_subject
             FROM users
             WHERE google_subject = ? AND account_deleted_at IS NULL
             LIMIT 1`,
            [claims.sub]
        );
        let user = subjectMatches[0];
        if (!user) {
            const [emailMatches] = await resolvedDatabase.query(
                `SELECT id, name, first_name, last_name, email, phone, role,
                        google_subject
                 FROM users
                 WHERE email = ? AND account_deleted_at IS NULL
                 LIMIT 1`,
                [email]
            );
            user = emailMatches[0];
        }
        if (user && user.google_subject &&
            user.google_subject !== claims.sub) {
            return res.status(409).json({
                success: false,
                message: "This email is linked to a different Google account"
            });
        }
        if (user) {
            if (normalizeEmail(user.email) !== email) {
                return res.status(409).json({
                    success: false,
                    message: "Google account does not match the linked account"
                });
            }
            if (!user.google_subject) {
                try {
                    const [linkResult] = await resolvedDatabase.query(
                        `UPDATE users SET google_subject = ?
                         WHERE id = ? AND google_subject IS NULL`,
                        [claims.sub, user.id]
                    );
                    if (linkResult.affectedRows === 0) {
                        const [linkedRows] = await resolvedDatabase.query(
                            `SELECT google_subject FROM users WHERE id = ?`,
                            [user.id]
                        );
                        if (!linkedRows[0] ||
                            linkedRows[0].google_subject !== claims.sub) {
                            return res.status(409).json({
                                success: false,
                                message: "This account was linked to a different Google identity"
                            });
                        }
                    }
                } catch (error) {
                    if (error.code === "ER_DUP_ENTRY") {
                        return res.status(409).json({
                            success: false,
                            message: "This Google account is already linked to another user"
                        });
                    }
                    throw error;
                }
                user.google_subject = claims.sub;
            }
        } else {
            const firstName = typeof claims.given_name === "string"
                ? claims.given_name.trim().slice(0, 50)
                : "";
            const lastName = typeof claims.family_name === "string"
                ? claims.family_name.trim().slice(0, 50)
                : "";
            const displayNameValue = typeof claims.name === "string"
                ? claims.name
                : `${firstName} ${lastName}`;
            const displayName = displayNameValue.trim().slice(0, 100);
            if (!displayName) {
                return res.status(401).json({
                    success: false,
                    message: "Google account does not contain a valid profile name"
                });
            }
            let result;
            try {
                [result] = await resolvedDatabase.query(
                    `INSERT INTO users
                        (name, first_name, last_name, email, phone, password,
                         google_subject)
                     VALUES (?, ?, ?, ?, NULL, NULL, ?)`,
                    [displayName, firstName || null, lastName || null, email, claims.sub]
                );
            } catch (error) {
                if (error.code === "ER_DUP_ENTRY") {
                    return res.status(409).json({
                        success: false,
                        message: "An account already exists for this Google identity"
                    });
                }
                throw error;
            }
            user = {
                id: result.insertId,
                name: displayName,
                first_name: firstName || null,
                last_name: lastName || null,
                email,
                phone: null,
                role: "user"
            };
        }

        await resolvedDatabase.query(
            `INSERT INTO user_email_verifications (user_id, verified_at)
             VALUES (?, UTC_TIMESTAMP())
             ON DUPLICATE KEY UPDATE
                verified_at = COALESCE(verified_at, UTC_TIMESTAMP())`,
            [user.id]
        );
        const session = await resolvedAuthService.createSession(user);
        return res.status(200).json({
            success: true,
            message: "Google Sign-In successful",
            ...session,
            user: {
                id: user.id,
                name: user.name,
                first_name: user.first_name,
                last_name: user.last_name,
                email: user.email,
                phone: user.phone,
                role: user.role
            }
        });
    };

    const requestPhoneOtp = async (req, res) => {
        const result = await resolvedPhoneOtpService.requestOtp(
            req.body && req.body.phone
        );
        return res.status(202).json({
            success: true,
            message: "If the phone number is eligible, a verification code was sent",
            ...result
        });
    };

    const verifyPhoneOtp = async (req, res) => {
        const body = req.body || {};
        const user = await resolvedPhoneOtpService.verifyOtp({
            phone: body.phone,
            code: body.code,
            first_name: body.first_name,
            last_name: body.last_name
        });
        const session = await resolvedAuthService.createSession(user);
        return res.status(200).json({
            success: true,
            message: "Phone verification successful",
            ...session,
            user: {
                id: user.id,
                name: user.name,
                first_name: user.first_name,
                last_name: user.last_name,
                email: user.email,
                phone: user.phone,
                role: user.role
            }
        });
    };

    const getProfile = async (req, res) => {
        try {
            const [rows] = await resolvedDatabase.query(
                `SELECT users.id, users.name, users.email, users.phone,
                        users.role, users.profile_image, users.created_at,
                        EXISTS(
                            SELECT 1
                            FROM user_email_verifications
                            WHERE user_id = users.id AND verified_at IS NOT NULL
                        ) AS email_verified
                 FROM users
                 WHERE users.id = ?
                   AND users.account_deleted_at IS NULL`,
                [req.user.id]
            );
            if (rows.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: "User not found"
                });
            }
            return res.status(200).json({
                success: true,
                user: rows[0]
            });
        } catch (error) {
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: "Server error"
            });
        }
    };

    const forgotPassword = async (req, res) => {
        const email = normalizeEmail(req.body && req.body.email);
        if (!email) {
            return res.status(400).json({
                success: false,
                message: "A valid email is required"
            });
        }
        await resolvedAuthService.requestPasswordReset(email);
        return res.status(202).json({
            success: true,
            message: "If an account exists, password reset instructions will be sent"
        });
    };

    const resetPassword = async (req, res) => {
        const body = req.body || {};
        if (!isAuthToken(body.token) || !isResetPassword(body.new_password)) {
            return res.status(400).json({
                success: false,
                message: "A valid token and password of 8 to 72 bytes are required"
            });
        }
        await resolvedAuthService.resetPassword(body.token, body.new_password);
        return res.status(200).json({
            success: true,
            message: "Password reset successfully"
        });
    };

    const verifyEmail = async (req, res) => {
        const token = req.body && req.body.token;
        if (!isAuthToken(token)) {
            return res.status(400).json({
                success: false,
                message: "A valid verification token is required"
            });
        }
        await resolvedAuthService.verifyEmail(token);
        return res.status(200).json({
            success: true,
            message: "Email verified successfully"
        });
    };

    const resendVerification = async (req, res) => {
        const email = normalizeEmail(req.body && req.body.email);
        if (!email) {
            return res.status(400).json({
                success: false,
                message: "A valid email is required"
            });
        }
        await resolvedAuthService.requestEmailVerification(email);
        return res.status(202).json({
            success: true,
            message: "If the account exists and is not verified, instructions will be sent"
        });
    };

    const refreshToken = async (req, res) => {
        const token = req.body && req.body.refresh_token;
        const session = await resolvedAuthService.refreshSession(token);
        return res.status(200).json({
            success: true,
            ...session
        });
    };

    const logout = async (req, res) => {
        const token = req.body && req.body.refresh_token;
        if (!isAuthToken(token)) {
            return res.status(400).json({
                success: false,
                message: "A valid refresh_token is required"
            });
        }
        await resolvedAuthService.revokeRefreshToken(token);
        return res.status(200).json({
            success: true,
            message: "Logged out successfully"
        });
    };

    return {
        forgotPassword,
        getProfile,
        loginUser,
        logout,
        refreshToken,
        registerUser,
        resendVerification,
        resetPassword,
        requestPhoneOtp,
        signInWithGoogle,
        verifyEmail,
        verifyPhoneOtp
    };
}

let defaultController;

function getDefaultController() {
    if (!defaultController) {
        defaultController = createAuthController();
    }
    return defaultController;
}

const controllerMethods = [
    "forgotPassword",
    "getProfile",
    "loginUser",
    "logout",
    "refreshToken",
    "registerUser",
    "resendVerification",
    "requestPhoneOtp",
    "resetPassword",
    "signInWithGoogle",
    "verifyPhoneOtp",
    "verifyEmail"
];

module.exports = {
    ...Object.fromEntries(controllerMethods.map((method) => [
        method,
        (...args) => getDefaultController()[method](...args)
    ])),
    createAuthController
};
