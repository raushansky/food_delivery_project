const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const {
    createCorsMiddleware,
    createCorsOptions,
    parseAllowedOrigins
} = require("../config/cors");
const {
    createAuthRateLimit
} = require("../middleware/authRateLimit");
const { createEmailService } = require("../services/emailService");
const { createAuthController } = require("../controllers/authController");
const authRouter = require("../routes/authRoutes");
const {
    isAuthToken,
    isResetPassword,
    normalizeEmail
} = require("../utils/authValidation");
const bcrypt = require("bcryptjs");

function createResponse() {
    return {
        statusCode: null,
        body: null,
        status(statusCode) {
            this.statusCode = statusCode;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
}

async function withLocalServer(app, action) {
    const server = app.listen(0, "127.0.0.1");
    try {
        await new Promise((resolve, reject) => {
            server.once("listening", resolve);
            server.once("error", reject);
        });
        const address = server.address();
        return await action(`http://127.0.0.1:${address.port}`);
    } finally {
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
        });
    }
}

test("auth input validation normalizes email and constrains action tokens/passwords", () => {
    assert.equal(normalizeEmail(" Person@Example.com "), "person@example.com");
    assert.equal(normalizeEmail("not-an-email"), null);
    assert.equal(isAuthToken("A".repeat(43)), true);
    assert.equal(isAuthToken("A".repeat(42)), false);
    assert.equal(isResetPassword("long-enough-password"), true);
    assert.equal(isResetPassword("short"), false);
    assert.equal(isResetPassword("x".repeat(73)), false);
});

test("auth router mounts the new endpoints without removing existing login/register routes", () => {
    const mountedRoutes = authRouter.stack
        .filter((layer) => layer.route)
        .map((layer) => ({
            path: layer.route.path,
            methods: Object.keys(layer.route.methods)
        }));
    const routeKeys = new Set(mountedRoutes.flatMap((route) =>
        route.methods.map((method) => `${method.toUpperCase()} ${route.path}`)
    ));

    for (const route of [
        "POST /register",
        "POST /login",
        "POST /google",
        "POST /otp/request",
        "POST /otp/resend",
        "POST /otp/verify",
        "POST /forgot-password",
        "POST /reset-password",
        "POST /verify-email",
        "POST /resend-verification",
        "POST /refresh",
        "POST /logout",
        "GET /profile"
    ]) {
        assert.ok(routeKeys.has(route), `Missing route ${route}`);
    }
});

test("CORS accepts only configured exact HTTP origins and rejects wildcards", async () => {
    assert.deepEqual(
        [...parseAllowedOrigins("https://app.example.test,http://localhost:5173")],
        ["https://app.example.test", "http://localhost:5173"]
    );
    assert.throws(() => parseAllowedOrigins("*"), /Wildcard/);
    assert.throws(() => parseAllowedOrigins("https://app.example.test/path"), /exact/);

    const options = createCorsOptions("https://app.example.test");
    const allowed = await new Promise((resolve, reject) => {
        options.origin("https://app.example.test", (error, value) =>
            error ? reject(error) : resolve(value)
        );
    });
    const denied = await new Promise((resolve, reject) => {
        options.origin("https://other.example.test", (error, value) =>
            error ? reject(error) : resolve(value)
        );
    });
    assert.equal(allowed, true);
    assert.equal(denied, false);
    const nonBrowser = await new Promise((resolve, reject) => {
        options.origin(undefined, (error, value) =>
            error ? reject(error) : resolve(value)
        );
    });
    assert.equal(nonBrowser, false);
    assert.equal(options.credentials, false);
});

test("CORS middleware omits allow-origin for unapproved browsers", async () => {
    const app = express();
    app.use(createCorsMiddleware("https://app.example.test"));
    app.get("/", (req, res) => res.status(200).end());

    await withLocalServer(app, async (baseUrl) => {
        const allowed = await fetch(baseUrl, {
            headers: { Origin: "https://app.example.test" }
        });
        const denied = await fetch(baseUrl, {
            headers: { Origin: "https://other.example.test" }
        });
        const preflight = await fetch(baseUrl, {
            method: "OPTIONS",
            headers: {
                Origin: "https://app.example.test",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "authorization,content-type"
            }
        });
        assert.equal(allowed.headers.get("access-control-allow-origin"),
            "https://app.example.test");
        assert.equal(denied.headers.get("access-control-allow-origin"), null);
        assert.equal(preflight.status, 204);
        assert.match(preflight.headers.get("access-control-allow-headers"),
            /authorization/i);
    });
});

test("auth email rate limiter returns 429 after the configured request count", async () => {
    const app = express();
    app.get("/", createAuthRateLimit({
        limit: 2,
        windowMs: 60_000,
        message: "Too many requests."
    }), (req, res) => res.status(200).json({ success: true }));

    await withLocalServer(app, async (baseUrl) => {
        assert.equal((await fetch(baseUrl)).status, 200);
        assert.equal((await fetch(baseUrl)).status, 200);
        const limited = await fetch(baseUrl);
        assert.equal(limited.status, 429);
        assert.equal((await limited.json()).message, "Too many requests.");
    });
});

test("email service uses configured SMTP through an injected transport", async () => {
    const transports = [];
    const messages = [];
    const service = createEmailService({
        env: {
            SMTP_HOST: "smtp.test.invalid",
            SMTP_PORT: "2525",
            SMTP_SECURE: "false",
            SMTP_USER: "synthetic-user",
            SMTP_PASSWORD: "synthetic-password",
            EMAIL_FROM: "noreply@example.invalid",
            PASSWORD_RESET_URL: "mealdash://reset",
            ORDER_STATUS_URL: "mealdash://order"
        },
        createTransport(options) {
            transports.push(options);
            return {
                async sendMail(message) {
                    messages.push(message);
                }
            };
        }
    });

    await service.sendPasswordResetEmail({
        to: "person@example.invalid",
        name: "Synthetic User",
        token: "synthetic-token"
    });

    assert.deepEqual(transports, [{
        host: "smtp.test.invalid",
        port: 2525,
        secure: false,
        requireTLS: true,
        auth: {
            user: "synthetic-user",
            pass: "synthetic-password"
        }
    }]);
    assert.equal(messages[0].to, "person@example.invalid");
    assert.match(messages[0].text, /synthetic-token/);
    assert.match(messages[0].text, /mealdash:\/\/reset\?token=synthetic-token/);

    await service.sendOrderNotification({
        to: "person@example.invalid",
        name: "Synthetic User",
        orderId: 73,
        status: "Preparing"
    });
    assert.equal(messages[1].subject, "MealDash order 73 update");
    assert.match(messages[1].text, /status is now: Preparing/);
    assert.match(messages[1].text, /mealdash:\/\/order\?order_id=73/);
});

test("email service reports missing SMTP configuration without contacting a provider", async () => {
    let transportCreated = false;
    const service = createEmailService({
        env: {},
        createTransport() {
            transportCreated = true;
            throw new Error("transport must not be created");
        }
    });

    await assert.rejects(
        service.sendEmailVerification({
            to: "person@example.invalid",
            token: "synthetic-token"
        }),
        /SMTP_HOST/
    );
    assert.equal(transportCreated, false);
});

test("auth controller keeps enumeration-resistant forgot-password responses", async () => {
    const requested = [];
    const controller = createAuthController({
        database: { query: async () => [[], []] },
        authService: {
            async requestPasswordReset(email) {
                requested.push(email);
            }
        },
        logger: { error() {} }
    });
    const response = createResponse();

    await controller.forgotPassword(
        { body: { email: " Person@Example.com " } },
        response
    );

    assert.equal(response.statusCode, 202);
    assert.match(response.body.message, /If an account exists/);
    assert.deepEqual(requested, ["person@example.com"]);
});

test("auth controller rejects invalid email and reset inputs before service calls", async () => {
    let serviceCalls = 0;
    const controller = createAuthController({
        database: { query: async () => [[], []] },
        authService: {
            async requestPasswordReset() {
                serviceCalls += 1;
            },
            async resetPassword() {
                serviceCalls += 1;
            },
            async verifyEmail() {
                serviceCalls += 1;
            }
        },
        logger: { error() {} }
    });
    const invalidEmail = createResponse();
    const invalidReset = createResponse();
    const invalidVerification = createResponse();

    await controller.forgotPassword({ body: { email: "invalid" } }, invalidEmail);
    await controller.resetPassword({
        body: { token: "short", new_password: "tiny" }
    }, invalidReset);
    await controller.verifyEmail({ body: { token: "short" } }, invalidVerification);

    assert.equal(invalidEmail.statusCode, 400);
    assert.equal(invalidReset.statusCode, 400);
    assert.equal(invalidVerification.statusCode, 400);
    assert.equal(serviceCalls, 0);
});

test("existing login response retains token and user while adding refresh credentials", async () => {
    const passwordHash = await bcrypt.hash("valid-password", 4);
    const controller = createAuthController({
        database: {
            async query() {
                return [[{
                    id: 17,
                    name: "Synthetic User",
                    email: "person@example.invalid",
                    phone: "synthetic-phone",
                    role: "user",
                    password: passwordHash
                }]];
            }
        },
        authService: {
            async createSession() {
                return {
                    token: "existing-access-token",
                    refresh_token: "synthetic-refresh-token",
                    expires_in: 604800
                };
            }
        },
        logger: { error() {} }
    });
    const response = createResponse();

    await controller.loginUser({
        body: { email: "PERSON@example.invalid", password: "valid-password" }
    }, response);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.token, "existing-access-token");
    assert.equal(response.body.refresh_token, "synthetic-refresh-token");
    assert.equal(response.body.user.id, 17);
    assert.equal(response.body.user.email_verified, false);
});

test("register response stays compatible when verification delivery is attempted", async () => {
    let verificationUser;
    const controller = createAuthController({
        database: {
            async query(sql) {
                return sql.startsWith("INSERT")
                    ? [{ insertId: 29 }, []]
                    : [[], []];
            }
        },
        authService: {
            async sendVerificationEmailForUser(user) {
                verificationUser = user;
                return true;
            }
        },
        logger: { error() {} }
    });
    const response = createResponse();

    await controller.registerUser({
        body: {
            name: "New User",
            email: "NEW@example.invalid",
            phone: "+15555550101",
            password: "synthetic-password"
        }
    }, response);

    assert.equal(response.statusCode, 201);
    assert.equal(response.body.userId, 29);
    assert.equal(response.body.email_verification_sent, true);
    assert.equal(verificationUser.email, "new@example.invalid");
});
