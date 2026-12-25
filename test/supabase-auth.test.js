const test = require("node:test");
const assert = require("node:assert/strict");
const { createClient } = require("@supabase/supabase-js");
const { createRequestSupabase, createSessionStorage } = require("../src/supabase-auth");

test("Supabase auth storage keeps verifier and tokens in the server session", async () => {
  const req = { session: {} };
  const storage = createSessionStorage(req);

  await storage.setItem("pkce-verifier", "secret-verifier");
  assert.equal(await storage.getItem("pkce-verifier"), "secret-verifier");
  assert.equal(req.session.supabaseAuth["pkce-verifier"], "secret-verifier");

  await storage.removeItem("pkce-verifier");
  assert.equal(await storage.getItem("pkce-verifier"), null);
  assert.equal(req.session.supabaseAuth, undefined);
});

test("request clients use Supabase PKCE and disable background token refresh", () => {
  let captured;
  const req = { session: {} };
  const config = {
    supabaseUrl: "https://project-ref.supabase.co",
    supabaseAnonKey: "publishable-key",
  };
  const clientFactory = (...args) => {
    captured = args;
    return {};
  };

  createRequestSupabase(req, config, clientFactory);

  assert.equal(captured[0], config.supabaseUrl);
  assert.equal(captured[1], config.supabaseAnonKey);
  assert.equal(captured[2].auth.flowType, "pkce");
  assert.equal(captured[2].auth.autoRefreshToken, false);
  assert.equal(captured[2].auth.detectSessionInUrl, false);
});

test("Google OAuth uses Supabase PKCE and stores its verifier server-side", async () => {
  const req = { session: {} };
  const config = {
    supabaseUrl: "https://project-ref.supabase.co",
    supabaseAnonKey: "publishable-key",
  };
  const supabase = createRequestSupabase(req, config, createClient);
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: "http://localhost:3000/auth/callback",
      skipBrowserRedirect: true,
    },
  });

  assert.equal(error, null);
  assert.equal(new URL(data.url).searchParams.get("provider"), "google");
  assert.ok(Object.keys(req.session.supabaseAuth).some((key) => key.endsWith("-code-verifier")));
});
