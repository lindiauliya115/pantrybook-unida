const test = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");

test("HTTP health endpoint remains available when database initialization fails", async (t) => {
  const app = createApp({
    config: {
      nodeEnv: "development",
      sessionSecret: "a-session-secret-with-at-least-32-bytes",
    },
    pool: {
      async query() {
        throw new Error("diagnostic database outage");
      },
    },
    supabaseForRequest: () => {
      throw new Error("Supabase should not be called by health checks");
    },
  });
  const server = app.listen(0);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await app.locals.closeSessionStore();
  });
  await new Promise((resolve) => server.once("listening", resolve));

  const response = await fetch(`http://localhost:${server.address().port}/healthz`);

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { status: "unavailable" });
});

test("guided booking page remains protected for unauthenticated visitors", async (t) => {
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

  const response = await fetch(`http://localhost:${server.address().port}/booking/new`);

  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Authentication required" });
});

test("student notification APIs reject unauthenticated requests", async (t) => {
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

  const baseUrl = `http://localhost:${server.address().port}`;
  for (const [url, method] of [
    ["/api/notifications", "GET"],
    ["/api/notifications/1/read", "POST"],
  ]) {
    const response = await fetch(`${baseUrl}${url}`, { method });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "Authentication required" });
  }
});
