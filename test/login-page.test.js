const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

test("login page keeps email for sign-in and shows full name first on /daftar", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const script = fs.readFileSync(path.join(root, "script.js"), "utf8");
  assert.match(html, /id="manualLoginForm"/);
  assert.match(html, /id="loginEmail"[^>]*type="email"[^>]*autocomplete="username"/);
  assert.match(html, /id="loginPassword"[^>]*type="password"[^>]*autocomplete="current-password"/);
  assert.match(html, /id="registerNameField"[^>]*hidden/);
  assert.match(html, /id="loginFullName"[^>]*name="full_name"[^>]*autocomplete="name"/);
  assert.ok(
    html.indexOf('id="registerNameField"') < html.indexOf('id="loginEmail"'),
    "register name field should appear before email field",
  );
  assert.match(html, /id="toggleLoginPassword"/);
  assert.match(html, /id="manualLoginSubmit"/);
  assert.match(html, /href="\/auth\/google"/);
  assert.match(html, /href="\/daftar"/);
  assert.match(script, /fetch\("\/auth\/password"/);
  assert.match(script, /passwordInput\.type = showing \? "text" : "password"/);
  assert.match(script, /login-spinner/);
  assert.match(script, /registerNameField\.hidden = false/);
  assert.match(script, /fullNameInput\.required = true/);
});

test("email/password login and registration are verified by Supabase server-side and use configured RBAC", () => {
  const app = fs.readFileSync(path.join(root, "src", "app.js"), "utf8");
  assert.match(app, /app\.post\("\/auth\/password"/);
  assert.match(app, /supabase\.auth\.signInWithPassword\(\{ email, password \}\)/);
  assert.match(app, /supabase\.auth\.signUp\(\{ email, password, options: \{ data: \{ full_name: fullName \} \} \}\)/);
  assert.match(app, /supabase\.auth\.getUser\(\)/);
  assert.match(app, /await sessionOperation\(req\.session, "regenerate"\)/);
  assert.match(app, /roleForEmail\(verifiedEmail, parseAdminEmails\(config\.adminEmails\)\)/);
  assert.match(app, /req\.session\.user\.role === ROLES\.ADMIN \? "\/admin" : "\/dashboard"/);
});
