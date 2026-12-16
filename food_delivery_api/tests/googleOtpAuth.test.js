const test = require("node:test");
const assert = require("node:assert/strict");
const { createGoogleIdentityService } = require("../services/googleIdentityService");
const { createAuthController } = require("../controllers/authController");

function createResponse() {
    return {
        statusCode: null,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
}

test("Google verifier requires configured audiences and verified Google claims", async () => {
    let verificationOptions;
    const verifier = createGoogleIdentityService({
        getClientIds: () => "android-client, web-client",
        client: {
            async verifyIdToken(options) {
                verificationOptions = options;
                return {
                    getPayload: () => ({
                        sub: "google-subject",
                        email: "person@example.invalid",
                        email_verified: true,
                        iss: "https://accounts.google.com"
                    })
                };
            }
        }
    });

    const claims = await verifier.verifyIdToken("synthetic.google.id.token.for.tests");
    assert.equal(claims.sub, "google-subject");
    assert.deepEqual(verificationOptions, {
        idToken: "synthetic.google.id.token.for.tests",
        audience: ["android-client", "web-client"]
    });

    const unverified = createGoogleIdentityService({
        getClientIds: () => "web-client",
        client: {
            async verifyIdToken() {
                return {
                    getPayload: () => ({
                        sub: "unverified",
                        email: "person@example.invalid",
                        email_verified: false,
                        iss: "accounts.google.com"
                    })
                };
            }
        }
    });
    await assert.rejects(
        unverified.verifyIdToken("synthetic.google.id.token.for.tests"),
        {
            status: 401
        }
    );
    const unconfigured = createGoogleIdentityService({
        getClientIds: () => ""
    });
    await assert.rejects(
        unconfigured.verifyIdToken("synthetic.google.id.token.for.tests"),
        {
            status: 503
        }
    );
    const invalidSignature = createGoogleIdentityService({
        getClientIds: () => "web-client",
        client: {
            async verifyIdToken() {
                throw new Error("synthetic invalid token");
            }
        }
    });
    await assert.rejects(
        invalidSignature.verifyIdToken("synthetic.google.id.token.for.tests"),
        { status: 401 }
    );
});

test("Google Sign-In provisions a verified identity and returns a normal session", async () => {
    const statements = [];
    const controller = createAuthController({
        database: {
            async query(sql, values) {
                statements.push({ sql, values });
                if (sql.includes("WHERE google_subject = ?") ||
                    sql.includes("WHERE email = ?")) {
                    return [[], []];
                }
                if (sql.startsWith("INSERT INTO users")) {
                    return [{ insertId: 81 }, []];
                }
                return [{ affectedRows: 1 }, []];
            }
        },
        googleIdentityService: {
            async verifyIdToken(token) {
                assert.equal(token, "synthetic-google-id-token");
                return {
                    sub: "synthetic-google-subject",
                    email: "person@example.invalid",
                    email_verified: true,
                    given_name: "Synthetic",
                    family_name: "Person",
                    name: "Synthetic Person"
                };
            }
        },
        authService: {
            async createSession(user) {
                assert.equal(user.id, 81);
                return {
                    token: "synthetic-access-token",
                    refresh_token: "synthetic-refresh-token",
                    expires_in: 604800
                };
            }
        },
        logger: { error() {} }
    });
    const response = createResponse();

    await controller.signInWithGoogle({
        body: { id_token: "synthetic-google-id-token" }
    }, response);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.user.first_name, "Synthetic");
    assert.equal(response.body.user.email, "person@example.invalid");
    assert.equal(response.body.refresh_token, "synthetic-refresh-token");
    assert.ok(statements.some(({ sql }) =>
        sql.includes("INSERT INTO user_email_verifications")));
});

test("Google Sign-In rejects conflicting linked identities without creating another account", async () => {
    let insertCalled = false;
    const controller = createAuthController({
        database: {
            async query(sql) {
                if (sql.includes("WHERE google_subject = ?")) {
                    return [[{
                        id: 82,
                        email: "person@example.invalid",
                        google_subject: "different-subject",
                        name: "Existing",
                        role: "user"
                    }], []];
                }
                if (sql.startsWith("INSERT INTO users")) {
                    insertCalled = true;
                }
                return [{ affectedRows: 1 }, []];
            }
        },
        googleIdentityService: {
            async verifyIdToken() {
                return {
                    sub: "new-subject",
                    email: "person@example.invalid",
                    email_verified: true
                };
            }
        },
        authService: { async createSession() { throw new Error("must not sign in"); } },
        logger: { error() {} }
    });
    const response = createResponse();

    await controller.signInWithGoogle({ body: { id_token: "synthetic-token" } }, response);

    assert.equal(response.statusCode, 409);
    assert.equal(insertCalled, false);
});

test("Google Sign-In reuses an existing linked subject", async () => {
    let userInsertCalled = false;
    const controller = createAuthController({
        database: {
            async query(sql) {
                if (sql.includes("WHERE google_subject = ?")) {
                    return [[{
                        id: 83,
                        email: "person@example.invalid",
                        google_subject: "matching-subject",
                        name: "Existing Person",
                        role: "user"
                    }], []];
                }
                if (sql.startsWith("INSERT INTO users")) {
                    userInsertCalled = true;
                }
                return [{ affectedRows: 1 }, []];
            }
        },
        googleIdentityService: {
            async verifyIdToken() {
                return {
                    sub: "matching-subject",
                    email: "person@example.invalid",
                    email_verified: true
                };
            }
        },
        authService: {
            async createSession(user) {
                assert.equal(user.id, 83);
                return { token: "access", refresh_token: "refresh" };
            }
        },
        logger: { error() {} }
    });
    const response = createResponse();

    await controller.signInWithGoogle({ body: { id_token: "synthetic-token" } }, response);

    assert.equal(response.statusCode, 200);
    assert.equal(userInsertCalled, false);
});

test("OTP controller forwards the code request and creates a session for verified users", async () => {
    const sentPhoneNumbers = [];
    const controller = createAuthController({
        database: { async query() { return [[], []]; } },
        phoneOtpService: {
            async requestOtp(phone) {
                sentPhoneNumbers.push(phone);
                return { expires_in: 300 };
            },
            async verifyOtp(details) {
                assert.deepEqual(details, {
                    phone: "+15555550101",
                    code: "123456",
                    first_name: "Synthetic",
                    last_name: "Person"
                });
                return {
                    id: 91,
                    name: "Synthetic Person",
                    first_name: "Synthetic",
                    last_name: "Person",
                    email: null,
                    phone: "+15555550101",
                    role: "user"
                };
            }
        },
        authService: {
            async createSession(user) {
                assert.equal(user.phone, "+15555550101");
                return {
                    token: "synthetic-otp-access-token",
                    refresh_token: "synthetic-otp-refresh-token"
                };
            }
        },
        logger: { error() {} }
    });
    const requestResponse = createResponse();
    const verifyResponse = createResponse();

    await controller.requestPhoneOtp({
        body: { phone: "+15555550101" }
    }, requestResponse);
    await controller.verifyPhoneOtp({
        body: {
            phone: "+15555550101",
            code: "123456",
            first_name: "Synthetic",
            last_name: "Person"
        }
    }, verifyResponse);

    assert.deepEqual(sentPhoneNumbers, ["+15555550101"]);
    assert.equal(requestResponse.statusCode, 202);
    assert.equal(verifyResponse.statusCode, 200);
    assert.equal(verifyResponse.body.user.email, null);
});
