const { assertDatabaseSslEnabled } = require("./db/pool");

function loadConfig(env = process.env) {
  const required = [
    "SUPABASE_URL",
    "SUPABASE_ANON_KEY",
    "SUPABASE_DB_URL",
    "SESSION_SECRET",
  ];
  const missing = required.filter((key) => !env[key]?.trim());

  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  }

  if (Buffer.byteLength(env.SESSION_SECRET, "utf8") < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 bytes");
  }

  const baseUrl = env.APP_BASE_URL || env.RENDER_EXTERNAL_URL;
  if (!baseUrl) {
    throw new Error("Set APP_BASE_URL or use the Render-provided RENDER_EXTERNAL_URL");
  }

  let parsedBaseUrl;
  try {
    parsedBaseUrl = new URL(baseUrl);
  } catch {
    throw new Error("APP_BASE_URL must be an absolute URL");
  }

  const production = env.NODE_ENV === "production";
  if (production && parsedBaseUrl.protocol !== "https:") {
    throw new Error("APP_BASE_URL must use HTTPS in production");
  }

  let parsedSupabaseUrl;
  try {
    parsedSupabaseUrl = new URL(env.SUPABASE_URL);
  } catch {
    throw new Error("SUPABASE_URL must be an absolute URL");
  }

  if (production && parsedSupabaseUrl.protocol !== "https:") {
    throw new Error("SUPABASE_URL must use HTTPS in production");
  }

  let parsedDatabaseUrl;
  try {
    parsedDatabaseUrl = new URL(env.SUPABASE_DB_URL);
  } catch {
    throw new Error("SUPABASE_DB_URL must be a PostgreSQL connection URL");
  }

  if (!["postgres:", "postgresql:"].includes(parsedDatabaseUrl.protocol)) {
    throw new Error("SUPABASE_DB_URL must use the postgres or postgresql protocol");
  }
  assertDatabaseSslEnabled(env.SUPABASE_DB_SSL);

  return Object.freeze({
    adminEmails: env.ADMIN_EMAILS || "",
    baseUrl: parsedBaseUrl.origin,
    nodeEnv: env.NODE_ENV || "development",
    port: Number(env.PORT || 3000),
    sessionSecret: env.SESSION_SECRET,
    supabaseAnonKey: env.SUPABASE_ANON_KEY,
    supabaseDbUrl: env.SUPABASE_DB_URL,
    supabaseUrl: parsedSupabaseUrl.origin,
  });
}

module.exports = { loadConfig };
