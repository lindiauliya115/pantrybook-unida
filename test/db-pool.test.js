const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createDatabasePool } = require("../src/db/pool");

test("database pools use the Supabase CA and ignore connection-string TLS overrides", async (t) => {
  const pool = createDatabasePool(
    "postgresql://user:password@localhost:5432/pantrybook?sslmode=require&SSLRootCert=untrusted&application_name=pantrybook-test",
    { max: 1 },
  );
  t.after(() => pool.end());

  const connectionUrl = new URL(pool.options.connectionString);
  const caPath = path.join(__dirname, "..", "supabase-prod-ca.crt");

  assert.equal(pool.options.ssl.rejectUnauthorized, true);
  assert.equal(pool.options.ssl.ca, fs.readFileSync(caPath, "utf8"));
  assert.equal(connectionUrl.searchParams.has("sslmode"), false);
  assert.equal(connectionUrl.searchParams.has("SSLRootCert"), false);
  assert.equal(connectionUrl.searchParams.get("application_name"), "pantrybook-test");
});
