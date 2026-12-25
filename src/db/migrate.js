const fs = require("node:fs");
const path = require("node:path");
const { assertDatabaseSslEnabled, createDatabasePool } = require("./pool");

const MIGRATIONS_DIR = path.join(__dirname, "migrations");
const MIGRATION_SCHEMA = "pantrybook_data";
const MIGRATION_TABLE = `${MIGRATION_SCHEMA}.schema_migrations`;
const MIGRATION_LOCK_ID = "731945028164";

function discoverMigrations(directory = MIGRATIONS_DIR) {
  const files = fs.readdirSync(directory);
  const migrations = new Map();

  for (const file of files) {
    if (!file.endsWith(".sql")) continue;
    const match = /^(\d{4}_[a-z][a-z0-9_]*)\.(up|down)\.sql$/.exec(file);
    if (!match) {
      throw new Error(`Invalid migration filename: ${file}`);
    }

    const [, id, direction] = match;
    const sql = fs.readFileSync(path.join(directory, file), "utf8");
    if (!sql.trim()) throw new Error(`Migration file is empty: ${file}`);

    const migration = migrations.get(id) || { id };
    if (migration[direction]) {
      throw new Error(`Duplicate ${direction} migration for ${id}`);
    }
    migration[direction] = sql;
    migrations.set(id, migration);
  }

  const ordered = [...migrations.values()].sort((left, right) => left.id.localeCompare(right.id));
  const sequences = new Set();
  for (const migration of ordered) {
    const sequence = migration.id.slice(0, 4);
    if (sequences.has(sequence)) {
      throw new Error(`Duplicate migration sequence: ${sequence}`);
    }
    sequences.add(sequence);
    if (!migration.up || !migration.down) {
      throw new Error(`Migration ${migration.id} must have both .up.sql and .down.sql files`);
    }
  }

  return ordered;
}

async function ensureMigrationTable(client) {
  await client.query(`CREATE SCHEMA IF NOT EXISTS ${MIGRATION_SCHEMA}`);
  await client.query(
    `REVOKE ALL ON SCHEMA ${MIGRATION_SCHEMA} FROM PUBLIC, anon, authenticated`,
  );
  await client.query(
    `REVOKE ALL ON ALL TABLES IN SCHEMA ${MIGRATION_SCHEMA} FROM PUBLIC, anon, authenticated`,
  );
  await client.query(
    `ALTER DEFAULT PRIVILEGES IN SCHEMA ${MIGRATION_SCHEMA} REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated`,
  );
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${MIGRATION_TABLE} (
      id text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
}

async function inTransaction(client, operation) {
  await client.query("BEGIN");
  try {
    const result = await operation();
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      throw new AggregateError(
        [error, rollbackError],
        "Database operation failed and its transaction could not be rolled back",
      );
    }
    throw error;
  }
}

async function withMigrationLock(pool, operation) {
  const client = await pool.connect();
  let lockAcquired = false;
  try {
    await client.query("SELECT pg_advisory_lock($1::bigint)", [MIGRATION_LOCK_ID]);
    lockAcquired = true;
    await ensureMigrationTable(client);
    return await operation(client);
  } finally {
    if (lockAcquired) {
      try {
        await client.query("SELECT pg_advisory_unlock($1::bigint)", [MIGRATION_LOCK_ID]);
      } finally {
        client.release();
      }
    } else {
      client.release();
    }
  }
}

async function migrate(pool, directory = MIGRATIONS_DIR) {
  const migrations = discoverMigrations(directory);
  return withMigrationLock(pool, async (client) => {
    const result = await client.query(`SELECT id FROM ${MIGRATION_TABLE}`);
    const applied = new Set(result.rows.map((row) => row.id));
    const known = new Set(migrations.map((migration) => migration.id));
    const missingFiles = [...applied].filter((id) => !known.has(id));
    if (missingFiles.length) {
      throw new Error(`Applied migrations are missing from disk: ${missingFiles.join(", ")}`);
    }

    const completed = [];
    for (const migration of migrations) {
      if (applied.has(migration.id)) continue;
      await inTransaction(client, async () => {
        await client.query(migration.up);
        await client.query(
          `INSERT INTO ${MIGRATION_TABLE} (id) VALUES ($1)`,
          [migration.id],
        );
      });
      completed.push(migration.id);
    }
    return completed;
  });
}

async function rollback(pool, directory = MIGRATIONS_DIR) {
  const migrations = discoverMigrations(directory);
  return withMigrationLock(pool, async (client) => {
    const result = await client.query(
      `SELECT id FROM ${MIGRATION_TABLE} ORDER BY id DESC LIMIT 1`,
    );
    const latest = result.rows[0]?.id;
    if (!latest) return null;

    const migration = migrations.find((candidate) => candidate.id === latest);
    if (!migration) {
      throw new Error(`Applied migration is missing from disk: ${latest}`);
    }

    await inTransaction(client, async () => {
      await client.query(migration.down);
      await client.query(`DELETE FROM ${MIGRATION_TABLE} WHERE id = $1`, [latest]);
    });
    return latest;
  });
}

function createPool(env) {
  if (!env.SUPABASE_DB_URL?.trim()) {
    throw new Error("Missing required environment variable: SUPABASE_DB_URL");
  }

  assertDatabaseSslEnabled(env.SUPABASE_DB_SSL);
  return createDatabasePool(env.SUPABASE_DB_URL, {
    connectionTimeoutMillis: 5000,
  });
}

async function main(args = process.argv.slice(2), env = process.env) {
  const [command, ...extraArgs] = args;
  if (extraArgs.length || !["up", "down"].includes(command)) {
    throw new Error("Usage: node src/db/migrate.js <up|down>");
  }

  const pool = createPool(env);
  try {
    if (command === "up") {
      const completed = await migrate(pool);
      console.log(completed.length
        ? `Applied migrations: ${completed.join(", ")}`
        : "No pending migrations.");
    } else {
      const reverted = await rollback(pool);
      console.log(reverted ? `Rolled back migration: ${reverted}` : "No migration to roll back.");
    }
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  require("dotenv").config();
  main().catch((error) => {
    console.error("Database migration failed:", error.message);
    process.exitCode = 1;
  });
}

module.exports = { discoverMigrations, migrate, rollback };
