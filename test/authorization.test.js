const test = require("node:test");
const assert = require("node:assert/strict");
const {
  ROLES,
  parseAdminEmails,
  requireAuth,
  requireRole,
  roleForEmail,
} = require("../src/authorization");

test("admin emails are trimmed and normalized case-insensitively", () => {
  const admins = parseAdminEmails(" Admin@Example.com, second@example.com , ");

  assert.equal(admins.size, 2);
  assert.equal(roleForEmail("ADMIN@example.com", admins), ROLES.ADMIN);
});

test("non-admin Google accounts receive the student role regardless of domain", () => {
  assert.equal(roleForEmail("user@another-domain.test", new Set()), ROLES.STUDENT);
});

test("authentication middleware rejects users without a session", () => {
  let statusCode;
  let responseBody;
  const response = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(body) {
      responseBody = body;
    },
  };

  requireAuth({ session: {} }, response, () => assert.fail("next must not be called"));

  assert.equal(statusCode, 401);
  assert.deepEqual(responseBody, { error: "Authentication required" });
});

test("role middleware distinguishes forbidden users from anonymous users", () => {
  let statusCode;
  const response = {
    status(code) {
      statusCode = code;
      return this;
    },
    json() {},
  };

  requireRole(ROLES.ADMIN)(
    { session: { user: { role: ROLES.STUDENT } } },
    response,
    () => assert.fail("next must not be called"),
  );

  assert.equal(statusCode, 403);
});

test("role middleware allows users with the required role", () => {
  let called = false;
  requireRole(ROLES.ADMIN)(
    { session: { user: { role: ROLES.ADMIN } } },
    {},
    () => { called = true; },
  );

  assert.equal(called, true);
});
