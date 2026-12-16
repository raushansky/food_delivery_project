const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");
const asyncHandler = require("../middleware/asyncHandler");
const errorMiddleware = require("../middleware/errorMiddleware");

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

function runMiddleware(middleware, req) {
    const res = createResponse();
    let nextError;
    let nextCalled = false;
    middleware(req, res, (error) => {
        nextCalled = true;
        nextError = error;
    });
    return {
        res,
        get nextCalled() {
            return nextCalled;
        },
        get nextError() {
            return nextError;
        },
        req
    };
}

test("auth requires a Bearer token and rejects malformed authorization headers", () => {
    const middleware = authMiddleware.createAuthMiddleware({
        getSecret: () => "synthetic-jwt-secret"
    });
    const missing = runMiddleware(middleware, { headers: {} });
    const malformed = runMiddleware(middleware, {
        headers: { authorization: "Basic token" }
    });

    assert.equal(missing.res.statusCode, 401);
    assert.equal(malformed.res.statusCode, 401);
    assert.equal(malformed.nextCalled, false);
});

test("auth verifies claims and attaches a normalized user identity", async () => {
    const secret = "synthetic-jwt-secret";
    const token = jwt.sign({ id: "42", role: "user" }, secret);
    const middleware = authMiddleware.createAuthMiddleware({
        getSecret: () => secret,
        isUserActive: async () => true
    });
    const result = runMiddleware(middleware, {
        headers: { authorization: `Bearer ${token}` }
    });

    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(result.nextCalled, true);
    assert.deepEqual(result.req.user, { id: 42, role: "user" });
});

test("auth rejects invalid identity claims and missing server configuration", () => {
    const secret = "synthetic-jwt-secret";
    const invalidIdentity = jwt.sign({ id: 0, role: "admin" }, secret);
    const invalidMiddleware = authMiddleware.createAuthMiddleware({
        getSecret: () => secret
    });
    const invalid = runMiddleware(invalidMiddleware, {
        headers: { authorization: `Bearer ${invalidIdentity}` }
    });
    const unconfigured = runMiddleware(
        authMiddleware.createAuthMiddleware({
            getSecret: () => "",
            logger: { error() {} }
        }),
        { headers: { authorization: "Bearer token" } }
    );

    assert.equal(invalid.res.statusCode, 401);
    assert.equal(unconfigured.res.statusCode, 500);
    assert.equal(unconfigured.res.body.message, "Authentication is not configured");
});

test("admin middleware distinguishes unauthenticated and non-admin callers", () => {
    const unauthenticated = runMiddleware(adminMiddleware, {});
    const user = runMiddleware(adminMiddleware, { user: { role: "user" } });
    const admin = runMiddleware(adminMiddleware, { user: { role: "admin" } });

    assert.equal(unauthenticated.res.statusCode, 401);
    assert.equal(user.res.statusCode, 403);
    assert.equal(admin.nextCalled, true);
});

test("async handler forwards rejected controller promises to Express", async () => {
    let forwarded;
    await asyncHandler(async () => {
        throw new Error("synthetic controller failure");
    })({}, {}, (error) => {
        forwarded = error;
    });

    assert.match(forwarded.message, /synthetic controller failure/);
});

test("error middleware masks internal details and honors client error statuses", () => {
    const previousError = console.error;
    console.error = () => {};
    try {
        const internal = createResponse();
        errorMiddleware(
            Object.assign(new Error("synthetic database detail"), { status: 500 }),
            {},
            internal,
            () => {}
        );
        const client = createResponse();
        errorMiddleware(
            Object.assign(new Error("Invalid request"), { status: 400 }),
            {},
            client,
            () => {}
        );

        assert.equal(internal.statusCode, 500);
        assert.equal(internal.body.message, "Internal Server Error");
        assert.equal(client.statusCode, 400);
        assert.equal(client.body.message, "Invalid request");
    } finally {
        console.error = previousError;
    }
});
