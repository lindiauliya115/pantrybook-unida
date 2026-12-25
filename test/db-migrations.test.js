const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { discoverMigrations } = require("../src/db/migrate");

function createMigrationDirectory(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pantrybook-migrations-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test("migration discovery sorts paired up/down files by sequence", (t) => {
  const directory = createMigrationDirectory(t);
  fs.writeFileSync(path.join(directory, "0002_add_stoves.up.sql"), "SELECT 2;");
  fs.writeFileSync(path.join(directory, "0002_add_stoves.down.sql"), "SELECT 0;");
  fs.writeFileSync(path.join(directory, "0001_add_locations.up.sql"), "SELECT 1;");
  fs.writeFileSync(path.join(directory, "0001_add_locations.down.sql"), "SELECT 0;");

  const migrations = discoverMigrations(directory);

  assert.deepEqual(migrations.map((migration) => migration.id), [
    "0001_add_locations",
    "0002_add_stoves",
  ]);
});

test("migration discovery rejects a missing rollback file", (t) => {
  const directory = createMigrationDirectory(t);
  fs.writeFileSync(path.join(directory, "0001_add_locations.up.sql"), "SELECT 1;");

  assert.throws(
    () => discoverMigrations(directory),
    /must have both \.up\.sql and \.down\.sql files/,
  );
});

test("migration discovery rejects duplicate sequence numbers", (t) => {
  const directory = createMigrationDirectory(t);
  fs.writeFileSync(path.join(directory, "0001_add_locations.up.sql"), "SELECT 1;");
  fs.writeFileSync(path.join(directory, "0001_add_locations.down.sql"), "SELECT 0;");
  fs.writeFileSync(path.join(directory, "0001_add_stoves.up.sql"), "SELECT 2;");
  fs.writeFileSync(path.join(directory, "0001_add_stoves.down.sql"), "SELECT 0;");

  assert.throws(() => discoverMigrations(directory), /Duplicate migration sequence: 0001/);
});

test("project migrations are paired and use a unique sequence", () => {
  const migrationsDirectory = path.join(__dirname, "..", "src", "db", "migrations");
  const migrations = discoverMigrations(migrationsDirectory);

  assert.equal(migrations.length, 11);
  assert.deepEqual(migrations.map((migration) => migration.id), [
    "0001_create_pantrybook_operational_tables",
    "0002_seed_pantrybook_operational_data",
    "0003_add_student_profile_fields",
    "0004_add_profile_photo_storage",
    "0005_add_internal_user_roles",
    "0006_add_campus_integration_metadata",
    "0007_add_financial_transaction_location",
    "0008_add_user_notifications",
    "0009_integrate_keys_sop_verification",
    "0010_add_resolved_correction_status",
    "0011_add_soft_delete_and_notification_features",
  ]);
});

test("key and SOP workflow migration adds real inventory, safe allocation, immutable submissions, and event notifications", () => {
  const migrationDirectory = path.join(__dirname, "..", "src", "db", "migrations");
  const up = fs.readFileSync(
    path.join(migrationDirectory, "0009_integrate_keys_sop_verification.up.sql"),
    "utf8",
  );
  const down = fs.readFileSync(
    path.join(migrationDirectory, "0009_integrate_keys_sop_verification.down.sql"),
    "utf8",
  );

  assert.match(up, /CREATE TABLE pantrybook_data\.pantry_keys/);
  assert.match(up, /CREATE TABLE pantrybook_data\.booking_key_allocations/);
  assert.match(up, /EXCLUDE USING gist/);
  assert.match(up, /idx_one_physical_loan_per_key/);
  assert.match(up, /CREATE TABLE pantrybook_data\.booking_sop_submissions/);
  assert.match(up, /checklist_snapshot jsonb NOT NULL/);
  assert.match(up, /inspection_confirmed boolean NOT NULL/);
  assert.match(up, /'awaiting_sop_review'.*'sop_correction'.*'awaiting_key_return'/s);
  assert.match(up, /'sop_submitted'.*'key_issue'/s);
  assert.match(down, /Cannot roll back key\/SOP workflow migration after workflow data has been recorded/);
});

test("notification migration stores unread booking decisions and backfills existing decisions", () => {
  const migrationDirectory = path.join(__dirname, "..", "src", "db", "migrations");
  const up = fs.readFileSync(
    path.join(migrationDirectory, "0008_add_user_notifications.up.sql"),
    "utf8",
  );
  const down = fs.readFileSync(
    path.join(migrationDirectory, "0008_add_user_notifications.down.sql"),
    "utf8",
  );

  assert.match(up, /CREATE TABLE pantrybook_data\.user_notifications/);
  assert.match(up, /read_at timestamptz/);
  assert.match(up, /UNIQUE \(booking_id, notification_type\)/);
  assert.match(up, /FROM pantrybook_data\.booking_status_history/);
  assert.match(up, /h\.old_status = 'pending'/);
  assert.match(up, /ON CONFLICT \(booking_id, notification_type\) DO NOTHING/);
  const keyWorkflow = fs.readFileSync(
    path.join(migrationDirectory, "0009_integrate_keys_sop_verification.up.sql"),
    "utf8",
  );
  const app = fs.readFileSync(path.join(__dirname, "..", "src", "app.js"), "utf8");
  assert.match(keyWorkflow, /DROP CONSTRAINT IF EXISTS user_notifications_booking_id_notification_type_key/);
  const approvalRoute = app.slice(
    app.indexOf('app.post("/api/admin/bookings/:id/status"'),
    app.indexOf("registerFinancialTransactionRoutes(app", app.indexOf('app.post("/api/admin/bookings/:id/status"')),
  );
  assert.doesNotMatch(approvalRoute, /ON CONFLICT\s*\(booking_id\s*,\s*notification_type\)/);
  assert.match(down, /DROP TABLE pantrybook_data\.user_notifications/);
});

test("finance location migration only adds optional pantry attribution", () => {
  const migrationDirectory = path.join(__dirname, "..", "src", "db", "migrations");
  const up = fs.readFileSync(
    path.join(migrationDirectory, "0007_add_financial_transaction_location.up.sql"),
    "utf8",
  );
  const down = fs.readFileSync(
    path.join(migrationDirectory, "0007_add_financial_transaction_location.down.sql"),
    "utf8",
  );

  assert.match(up, /ALTER TABLE pantrybook_data\.financial_transactions/);
  assert.match(up, /ADD COLUMN pantry_location_id bigint/);
  assert.match(up, /REFERENCES pantrybook_data\.pantry_locations\(id\) ON DELETE RESTRICT/);
  assert.doesNotMatch(up, /\bDELETE\s+(?:FROM|$)|\bDROP TABLE\b/i);
  assert.match(down, /DROP COLUMN pantry_location_id/);
  assert.doesNotMatch(down, /\bDELETE\s+(?:FROM|$)|\bDROP TABLE\b/i);
});

test("operational schema migration contains required tables and constraints", () => {
  const migrationPath = path.join(
    __dirname,
    "..",
    "src",
    "db",
    "migrations",
    "0001_create_pantrybook_operational_tables.up.sql",
  );
  const sql = fs.readFileSync(migrationPath, "utf8");

  for (const tableName of [
    "app_users",
    "pantry_locations",
    "stove_units",
    "bookings",
    "booking_status_history",
    "key_handover_logs",
    "sop_checklist_templates",
    "booking_sop_checks",
    "financial_transactions",
    "audit_logs",
  ]) {
    assert.match(sql, new RegExp(`CREATE TABLE pantrybook_data\\.${tableName}\\b`));
  }

  assert.match(sql, /UNIQUE \s*\(pantry_location_id, stove_number\)/);
  assert.match(sql, /CHECK \(end_time > start_time\)/);
  assert.match(sql, /CHECK \(amount > 0\)/);
  assert.match(sql, /CHECK \(transaction_type IN \('donation', 'expense'\)\)/);
  assert.match(sql, /pending.*approved.*rejected.*cancelled.*completed/s);
  assert.match(sql, /overlapping_location_count >= 2/);
  assert.match(sql, /b\.status IN \('pending', 'approved'\)/);
  assert.match(sql, /Asia\/Jakarta/);
  assert.match(sql, /EXCLUDE USING gist/);
  assert.match(sql, /CREATE EXTENSION IF NOT EXISTS btree_gist/);
  assert.match(sql, /TG_OP = 'INSERT'/);
  assert.match(sql, /NEW\.booking_date IS DISTINCT FROM OLD\.booking_date/);
});

test("seed migration is idempotent and defines only required seed records", () => {
  const migrationPath = path.join(
    __dirname,
    "..",
    "src",
    "db",
    "migrations",
    "0002_seed_pantrybook_operational_data.up.sql",
  );
  const sql = fs.readFileSync(migrationPath, "utf8");

  assert.match(sql, /CREATE TABLE IF NOT EXISTS pantrybook_data\.seed_migration_ownership/);
  assert.match(sql, /inserted_location_id IS NULL/);
  assert.match(sql, /NOT EXISTS \(/);
  assert.match(sql, /seed_migration_ownership/);
  assert.match(sql, /Asrama Siti Aminah/);
  assert.match(sql, /Asrama Uzbekistan/);
  assert.match(sql, /Kebersihan kompor setelah digunakan/);
  assert.match(sql, /Kebersihan meja dan area memasak/);
  assert.match(sql, /Peralatan dikembalikan ke tempat semula/);
  assert.match(sql, /Sampah dibuang pada tempatnya/);
  assert.match(sql, /Kondisi pantry dirapikan setelah digunakan/);
});

test("seed rollback deletes only migration-owned records", () => {
  const migrationPath = path.join(
    __dirname,
    "..",
    "src",
    "db",
    "migrations",
    "0002_seed_pantrybook_operational_data.down.sql",
  );
  const sql = fs.readFileSync(migrationPath, "utf8");

  assert.match(sql, /seed_migration_ownership/);
  assert.match(sql, /entity_type = 'sop_template'/);
  assert.match(sql, /entity_type = 'stove_unit'/);
  assert.match(sql, /entity_type = 'pantry_location'/);
  assert.doesNotMatch(sql, /WHERE name IN \('/);
  assert.doesNotMatch(sql, /WHERE title IN \('/);
});
