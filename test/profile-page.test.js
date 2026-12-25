const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("student profile page contains locked campus fields and editable WhatsApp", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "views", "profile.html"), "utf8");
  const script = fs.readFileSync(path.join(__dirname, "..", "script.js"), "utf8");
  const migration = fs.readFileSync(
    path.join(__dirname, "..", "src", "db", "migrations", "0003_add_student_profile_fields.up.sql"),
    "utf8",
  );

  assert.match(html, /Profil Mahasiswa/);
  assert.match(html, /Data Akademik &amp; Penempatan Asrama/);
  assert.match(html, /Edit Profil/);
  assert.doesNotMatch(html, /Ubah Kata Sandi/);
  assert.match(html, /Nomor Kontak \/ WhatsApp/);
  assert.match(html, /Dikelola Admin PantryBook/);
  assert.match(html, /Ajukan Koreksi Data/);
  assert.match(script, /\/api\/profile/);
  assert.doesNotMatch(script, /data-change-password|Pengubahan kata sandi dilakukan melalui akun Google/);
  assert.match(migration, /whatsapp_number/);
  assert.match(migration, /nim/);
  assert.doesNotMatch(script, /UPDATE pantrybook_data\.app_users[\s\S]*full_name\s*=/);
});

test("profile photo flow validates browser and backend constraints", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "views", "profile.html"), "utf8");
  const script = fs.readFileSync(path.join(__dirname, "..", "script.js"), "utf8");
  const app = fs.readFileSync(path.join(__dirname, "..", "src", "app.js"), "utf8");
  const migration = fs.readFileSync(
    path.join(__dirname, "..", "src", "db", "migrations", "0004_add_profile_photo_storage.up.sql"),
    "utf8",
  );

  assert.match(html, /Pilih Foto/);
  assert.match(html, /Simpan Foto/);
  assert.match(script, /5 \* 1024 \* 1024/);
  assert.match(script, /\/api\/profile\/photo/);
  assert.match(app, /PROFILE_PHOTO_MAX_SIZE/);
  assert.match(app, /hasSupportedImageSignature/);
  assert.match(app, /profile-photos/);
  assert.match(migration, /profile-photos/);
  assert.match(migration, /5242880/);
});

test("profile route remains protected for unauthenticated visitors", async (t) => {
  const { createApp } = require("../src/app");
  const app = createApp({
    config: {
      nodeEnv: "development",
      sessionSecret: "a-session-secret-with-at-least-32-bytes",
    },
    pool: { async query() { return { rows: [] }; } },
    supabaseForRequest: () => {
      throw new Error("Supabase should not be called for anonymous requests");
    },
  });
  const server = app.listen(0);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await app.locals.closeSessionStore();
  });
  await new Promise((resolve) => server.once("listening", resolve));

  const response = await fetch(`http://localhost:${server.address().port}/profile`);

  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Authentication required" });
});

test("profile page supports one-time full name completion when missing", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "views", "profile.html"), "utf8");
  const script = fs.readFileSync(path.join(__dirname, "..", "script.js"), "utf8");
  const app = fs.readFileSync(path.join(__dirname, "..", "src", "app.js"), "utf8");

  assert.match(html, /id="profileFullNameField"[^>]*hidden/);
  assert.match(html, /id="profileFullName"[^>]*name="full_name"/);
  assert.match(script, /profileHasFullName/);
  assert.match(app, /AND btrim\(COALESCE\(full_name, ''\)\) = ''/);
  assert.match(app, /Nama lengkap sudah terdaftar dan hanya dapat diubah oleh Admin PantryBook/);
});
