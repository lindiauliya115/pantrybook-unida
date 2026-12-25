const test = require("node:test");
const assert = require("node:assert/strict");
const { loadConfig } = require("../src/config");

const validEnvironment = {
  APP_BASE_URL: "http://localhost:3000",
  SUPABASE_URL: "https://project-ref.supabase.co",
  SUPABASE_ANON_KEY: "publishable-key",
  SUPABASE_DB_URL: "postgresql://postgres:password@localhost:5432/postgres",
  SESSION_SECRET: "a-session-secret-with-at-least-32-bytes",
};

test("configuration normalizes the base URL and defaults the port", () => {
  const config = loadConfig(validEnvironment);

  assert.equal(config.baseUrl, "http://localhost:3000");
  assert.equal(config.port, 3000);
});

test("configuration rejects a missing Supabase credential", () => {
  assert.throws(
    () => loadConfig({ ...validEnvironment, SUPABASE_ANON_KEY: "" }),
    /SUPABASE_ANON_KEY/,
  );
});

test("configuration does not allow PostgreSQL TLS verification to be disabled", () => {
  assert.throws(
    () => loadConfig({ ...validEnvironment, SUPABASE_DB_SSL: "false" }),
    /SUPABASE_DB_SSL must be true/,
  );
});

test("production requires HTTPS and a strong session secret", () => {
  assert.throws(
    () => loadConfig({ ...validEnvironment, NODE_ENV: "production" }),
    /must use HTTPS/,
  );
  assert.throws(
    () => loadConfig({ ...validEnvironment, SESSION_SECRET: "too-short" }),
    /at least 32 bytes/,
  );
});

test("Render external URL is accepted when an explicit base URL is absent", () => {
  const config = loadConfig({
    ...validEnvironment,
    APP_BASE_URL: "",
    NODE_ENV: "production",
    RENDER_EXTERNAL_URL: "https://pantrybook.example.onrender.com",
  });

  assert.equal(config.baseUrl, "https://pantrybook.example.onrender.com");
});

test("production requires HTTPS for Supabase endpoints", () => {
  assert.throws(
    () => loadConfig({
      ...validEnvironment,
      APP_BASE_URL: "https://pantrybook.example",
      NODE_ENV: "production",
      SUPABASE_URL: "http://project-ref.supabase.co",
    }),
    /SUPABASE_URL must use HTTPS/,
  );
});
