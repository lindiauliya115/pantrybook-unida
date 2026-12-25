function createSessionStorage(req) {
  return {
    async getItem(key) {
      return req.session?.supabaseAuth?.[key] ?? null;
    },
    async setItem(key, value) {
      if (!req.session) throw new Error("An Express session is required for Supabase auth");
      req.session.supabaseAuth = {
        ...req.session.supabaseAuth,
        [key]: value,
      };
    },
    async removeItem(key) {
      if (!req.session?.supabaseAuth) return;
      const { [key]: _removed, ...remaining } = req.session.supabaseAuth;
      if (Object.keys(remaining).length) {
        req.session.supabaseAuth = remaining;
      } else {
        delete req.session.supabaseAuth;
      }
    },
  };
}

function createRequestSupabase(req, config, createClient) {
  return createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      flowType: "pkce",
      persistSession: true,
      storage: createSessionStorage(req),
      storageKey: "pantrybook-supabase-auth",
    },
  });
}

module.exports = { createRequestSupabase, createSessionStorage };
