
require("dotenv").config();

const { createClient } = require("@supabase/supabase-js");
const { createApp } = require("./app");
const { loadConfig } = require("./config");
const { createDatabasePool } = require("./db/pool");
const { createRequestSupabase } = require("./supabase-auth");

async function main() {
  let pool;
  let server;
  let app;

  try {
    const config = loadConfig();
    pool = createDatabasePool(config.supabaseDbUrl, {
      max: 5,
      connectionTimeoutMillis: 15000,
      idleTimeoutMillis: 30000,
    });
    pool.on("error", (error) => {
      console.error("Unexpected PostgreSQL pool error:", error.stack || error);
    });

    const supabaseForRequest = (req) =>
      createRequestSupabase(req, config, createClient);

    app = createApp({ config, pool, supabaseForRequest });
    server = app.listen(config.port);
    await new Promise((resolve, reject) => {
      const onListening = () => {
        server.off("error", onStartupError);
        resolve();
      };
      const onStartupError = (error) => {
        server.off("listening", onListening);
        reject(error);
      };
      server.once("listening", onListening);
      server.once("error", onStartupError);
    });
    server.on("error", (error) => {
      console.error("PantryBook HTTP server error:", error.stack || error);
    });
    console.log(`PantryBook UNIDA listening on port ${config.port}`);

    app.locals.ensureDatabaseReady().then(() => {
      console.log("PostgreSQL and session store are ready");
    }).catch((error) => {
      console.error("PostgreSQL/session initialization failed:", error.stack || error);
    });

    let shuttingDown = false;
    for (const signal of ["SIGINT", "SIGTERM"]) {
      process.once(signal, () => {
        if (shuttingDown) return;
        shuttingDown = true;
        server.close(async (error) => {
          if (error) console.error("HTTP server shutdown failed:", error.message);
          await app.locals.closeSessionStore();
          await pool.end();
        });
      });
    }
  } catch (error) {
    if (server?.listening) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (app) await app.locals.closeSessionStore();
    if (pool) await pool.end();
    throw error;
  }
}

main().catch((error) => {
  console.error("PantryBook failed to start:");
  console.error(error.stack || error);
  process.exitCode = 1;
});
