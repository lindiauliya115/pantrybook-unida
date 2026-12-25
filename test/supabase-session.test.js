const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveCurrentUser } = require("../src/app");

function makeRequest(user) {
  return { session: { user: { id: user.id, role: "admin" } } };
}

test("authenticated identity and role are reloaded from Supabase, not user metadata", async () => {
  const verifiedUser = {
    id: "supabase-user-id",
    email: "student@unida.example",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    user_metadata: { full_name: "Aisyah", role: "admin" },
  };
  const req = makeRequest(verifiedUser);
  const supabaseForRequest = () => ({
    auth: {
      getSession: async () => ({ data: { session: { expires_at: Math.floor(Date.now() / 1000) + 3600 } }, error: null }),
      getUser: async () => ({ data: { user: verifiedUser }, error: null }),
    },
  });

  const pool = { async query() { return { rows: [{ full_name: "Aisyah", role: "mahasiswa" }] }; } };
  const user = await resolveCurrentUser(req, supabaseForRequest, { adminEmails: "" }, pool);

  assert.equal(user.role, "mahasiswa");
  assert.equal(user.name, "Aisyah");
});

test("expired Supabase access tokens are refreshed before resolving the user", async () => {
  const verifiedUser = {
    id: "supabase-user-id",
    email: "admin@example.test",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    user_metadata: {},
  };
  const req = makeRequest(verifiedUser);
  let refreshed = false;
  const supabaseForRequest = () => ({
    auth: {
      getSession: async () => ({ data: { session: { expires_at: Math.floor(Date.now() / 1000) + 20 } }, error: null }),
      refreshSession: async () => { refreshed = true; return { error: null }; },
      getUser: async () => ({ data: { user: verifiedUser }, error: null }),
    },
  });

  const pool = { async query() { return { rows: [{ full_name: "Admin", role: "admin" }] }; } };
  const user = await resolveCurrentUser(req, supabaseForRequest, { adminEmails: "ADMIN@example.test" }, pool);

  assert.equal(refreshed, true);
  assert.equal(user.role, "admin");
});
