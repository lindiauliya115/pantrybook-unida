const test = require("node:test");
const assert = require("node:assert/strict");
const { syncAppUser } = require("../src/app");

test("Supabase identity synchronization stores verified identity fields without role or password", async () => {
  const queries = [];
  const pool = {
    async query(sql, params) {
      queries.push({ sql, params });
      return { rows: [] };
    },
  };

  await syncAppUser(pool, {
    id: "supabase-auth-user-id",
    email: "student@unida.example",
    user_metadata: { full_name: "Aisyah", avatar_url: "https://example.test/avatar.jpg", role: "admin" },
  }, "student@unida.example");

  const upsert = queries.find((q) => /INSERT INTO pantrybook_data\.app_users/i.test(q.sql));
  assert.ok(upsert, "expected upsert query into app_users");
  assert.match(upsert.sql, /ON CONFLICT \(auth_user_id\) DO UPDATE/);
  assert.match(upsert.sql, /COALESCE\(NULLIF\(btrim\(app_users\.full_name\), ''\), EXCLUDED\.full_name\)/);
  assert.match(upsert.sql, /COALESCE\(EXCLUDED\.profile_photo, app_users\.profile_photo\)/);
  assert.doesNotMatch(upsert.sql, /\brole\s*=/i);
  assert.deepEqual(upsert.params, [
    "supabase-auth-user-id",
    "student@unida.example",
    "Aisyah",
    "https://example.test/avatar.jpg",
  ]);
  assert.doesNotMatch(upsert.sql, /\bpassword\b/i);
  assert.doesNotMatch(JSON.stringify(upsert.params), /"role":"admin"/);
});

test("syncAppUser preserves existing full_name when Supabase metadata omits it and links pre-registered users", async () => {
  const queries = [];
  const pool = {
    async query(sql, params) {
      queries.push({ sql, params });
      if (/^SELECT full_name/i.test(sql.trim())) {
        return { rows: [{ full_name: "Lindi Auliya" }] };
      }
      return { rows: [] };
    },
  };

  const resolvedName = await syncAppUser(pool, {
    id: "old-auth-user-id",
    email: "lindi@student.cs.unida.gontor.ac.id",
    user_metadata: {},
  }, "lindi@student.cs.unida.gontor.ac.id");

  assert.equal(resolvedName, "Lindi Auliya");
  const linkQuery = queries.find((q) => /auth_user_id IS NULL/i.test(q.sql));
  assert.ok(linkQuery, "expected link query for pre-registered users");
  const upsertQuery = queries.find((q) => /INSERT INTO pantrybook_data\.app_users/i.test(q.sql));
  assert.equal(upsertQuery.params[2], null);
  assert.match(upsertQuery.sql, /COALESCE\(NULLIF\(btrim\(app_users\.full_name\), ''\), EXCLUDED\.full_name\)/);
});
