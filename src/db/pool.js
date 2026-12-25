const fs = require("node:fs");
const path = require("node:path");
const { Pool } = require("pg");

const CA_CERTIFICATE_PATH = path.join(__dirname, "..", "..", "supabase-prod-ca.crt");
const SSL_PARAMETERS = [
  "sslmode",
  "sslrootcert",
  "sslcert",
  "sslkey",
  "sslpassword",
  "sslcrl",
];

function assertDatabaseSslEnabled(value) {
  if (value !== undefined && value.trim().toLowerCase() !== "true") {
    throw new Error("SUPABASE_DB_SSL must be true; verified TLS is required");
  }
}

function createDatabasePool(connectionString, options = {}) {
  let databaseUrl;
  try {
    databaseUrl = new URL(connectionString);
  } catch {
    throw new Error("SUPABASE_DB_URL must be a PostgreSQL connection URL");
  }

  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol)) {
    throw new Error("SUPABASE_DB_URL must use the postgres or postgresql protocol");
  }

  for (const parameter of [...databaseUrl.searchParams.keys()]) {
    if (SSL_PARAMETERS.includes(parameter.toLowerCase())) {
      databaseUrl.searchParams.delete(parameter);
    }
  }

  return new Pool({
    ...options,
    connectionString: databaseUrl.toString(),
    ssl: {
      ca: fs.readFileSync(CA_CERTIFICATE_PATH, "utf8"),
      rejectUnauthorized: true,
    },
  });
}

module.exports = { assertDatabaseSslEnabled, createDatabasePool };
