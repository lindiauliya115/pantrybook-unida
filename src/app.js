const path = require("node:path");
const crypto = require("node:crypto");
const express = require("express");
const session = require("express-session");
const multer = require("multer");
const connectPgSimple = require("connect-pg-simple");
const { rateLimit } = require("express-rate-limit");
const helmet = require("helmet");
const {
  ROLES,
  parseAdminEmails,
  requireRole,
  roleForEmail,
} = require("./authorization");
const {
  COOKING_SESSIONS,
  SESSION_LOCATIONS,
  capacityForGroups,
  parseJakartaDate,
  sessionLabelForBooking,
  todayInJakarta,
} = require("./schedule");
const { registerFinancialTransactionRoutes } = require("./modules/financial-transactions/routes");
const { registerAdminReportRoutes } = require("./modules/reports/routes");
const {
  allocateKeyForBooking,
  KeyActionError,
  registerKeyHandoverRoutes,
} = require("./modules/key-handover/routes");
const { registerAdminDashboardRoutes } = require("./modules/admin-dashboard/routes");

const ROOT = path.resolve(__dirname, "..");
const SESSION_NAME = "pantrybook.sid";
const SESSION_MAX_AGE = 8 * 60 * 60 * 1000;
const PROFILE_PHOTO_MAX_SIZE = 5 * 1024 * 1024;
const profilePhotoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: PROFILE_PHOTO_MAX_SIZE, files: 1 },
  fileFilter(_req, file, callback) {
    const allowed = new Set(["image/jpeg", "image/png", "image/webp"]);
    if (!allowed.has(file.mimetype)) {
      callback(new multer.MulterError("LIMIT_UNEXPECTED_FILE", file.fieldname));
      return;
    }
    callback(null, true);
  },
});

function sessionOperation(sessionObject, operation) {
  return new Promise((resolve, reject) => {
    sessionObject[operation]((error) => error ? reject(error) : resolve());
  });
}

function hasSupportedImageSignature(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  const jpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const png = buffer.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]));
  const webp = buffer.subarray(0, 4).toString("ascii") === "RIFF"
    && buffer.subarray(8, 12).toString("ascii") === "WEBP";
  return jpeg || png || webp;
}

function asyncRoute(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

async function notifyConfiguredAdmins(client, config, bookingId, notificationType, title, message) {
  const adminEmails = [...parseAdminEmails(config.adminEmails)];
  if (!adminEmails.length) return;
  const admins = await client.query(
    `SELECT id FROM pantrybook_data.app_users
     WHERE lower(email) = ANY($1::text[])`,
    [adminEmails],
  );
  if (!admins.rows.length) return;
  for (const admin of admins.rows) {
    await client.query(
      `INSERT INTO pantrybook_data.user_notifications
         (user_id, booking_id, notification_type, title, message)
       VALUES ($1, $2, $3, $4, $5)`,
      [admin.id, bookingId ?? null, notificationType, title, message],
    );
  }
}

async function notifyUser(client, userId, bookingId, notificationType, title, message) {
  if (!userId) return;
  await client.query(
    `INSERT INTO pantrybook_data.user_notifications
       (user_id, booking_id, notification_type, title, message)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, bookingId ?? null, notificationType, title, message],
  );
}

function normalizeWhatsapp(raw) {
  const normalized = String(raw ?? "").trim();
  if (!normalized) return { value: null };
  const digits = normalized.replace(/\D/g, "");
  if (!/^(?:[0+])[0-9+ -]{7,18}[0-9]$/.test(normalized) && !/^[0-9]{10,15}$/.test(digits)) {
    return { error: "Format nomor WhatsApp tidak valid" };
  }
  if (digits.length < 10 || digits.length > 15) {
    return { error: "Nomor WhatsApp harus 10 sampai 15 digit" };
  }
  return { value: digits };
}

function profilePhotoUploadMiddleware(req, res, next) {
  profilePhotoUpload.single("photo")(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({ error: "Ukuran foto maksimal 5 MB" });
      }
      return res.status(400).json({ error: "Format atau ukuran foto tidak valid" });
    }
    return res.status(400).json({ error: "Foto tidak dapat diproses" });
  });
}

function createOwnProfilePhotoHandler(pool, supabaseForRequest, requireDatabaseReady) {
  return asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    if (!req.file) return res.status(400).json({ error: "Pilih foto terlebih dahulu" });
    if (req.file.size > PROFILE_PHOTO_MAX_SIZE) {
      return res.status(413).json({ error: "Ukuran foto maksimal 5 MB" });
    }
    const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
    if (!allowedTypes.has(req.file.mimetype) || !hasSupportedImageSignature(req.file.buffer)) {
      return res.status(400).json({ error: "Hanya gambar JPG, JPEG, PNG, atau WEBP yang diterima" });
    }

    const supabase = supabaseForRequest(req);
    const extension = req.file.mimetype === "image/png"
      ? "png"
      : req.file.mimetype === "image/webp" ? "webp" : "jpg";
    const pathInBucket = `${req.session.user.id}/${crypto.randomUUID()}.${extension}`;

    const existing = await pool.query(
      "SELECT profile_photo_path FROM pantrybook_data.app_users WHERE auth_user_id = $1",
      [req.session.user.id],
    );
    const previousPath = existing.rows[0]?.profile_photo_path || null;

    const { error: uploadError } = await supabase.storage
      .from("profile-photos")
      .upload(pathInBucket, req.file.buffer, {
        contentType: req.file.mimetype,
        cacheControl: "3600",
        upsert: false,
      });
    if (uploadError) {
      console.error("Profile photo upload failed:", uploadError.message);
      return res.status(502).json({ error: "Foto tidak dapat disimpan ke penyimpanan" });
    }

    const update = await pool.query(
      `UPDATE pantrybook_data.app_users
       SET profile_photo_path = $1, updated_at = now()
       WHERE auth_user_id = $2
       RETURNING profile_photo_path`,
      [pathInBucket, req.session.user.id],
    );
    if (!update.rows.length) {
      await supabase.storage.from("profile-photos").remove([pathInBucket]);
      return res.status(404).json({ error: "Profil tidak ditemukan" });
    }

    if (previousPath && previousPath !== pathInBucket) {
      await supabase.storage.from("profile-photos").remove([previousPath]);
    }
    const { data, error: signedUrlError } = await supabase.storage
      .from("profile-photos")
      .createSignedUrl(pathInBucket, 3600);
    if (signedUrlError) {
      return res.json({ profile_photo_path: pathInBucket });
    }
    return res.json({
      profile_photo_path: pathInBucket,
      profile_photo_url: data.signedUrl,
    });
  });
}

function createApp({ config, pool, supabaseForRequest }) {
  const app = express();
  const PgSessionStore = connectPgSimple(session);
  const sessionStore = new PgSessionStore({
    createTableIfMissing: true,
    pruneSessionInterval: 15 * 60,
    schemaName: "pantrybook_private",
    tableName: "sessions",
    ttl: SESSION_MAX_AGE / 1000,
    pool,
  });
  const sessionCookie = {
    httpOnly: true,
    maxAge: SESSION_MAX_AGE,
    path: "/",
    sameSite: "lax",
    secure: config.nodeEnv === "production",
  };

  if (config.nodeEnv === "production") app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        imgSrc: ["'self'", "data:", "https://*.googleusercontent.com", config.supabaseUrl],
        objectSrc: ["'none'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "https://fonts.googleapis.com"],
      },
    },
    referrerPolicy: { policy: "no-referrer" },
  }));
  app.use(express.json({ limit: "10kb" }));
  app.use(session({
    name: SESSION_NAME,
    secret: config.sessionSecret,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: sessionCookie,
  }));

  let databaseInitialization;
  const ensureDatabaseReady = () => {
    if (!databaseInitialization) {
      databaseInitialization = (async () => {
        await pool.query("CREATE SCHEMA IF NOT EXISTS pantrybook_private");
        await pool.query(
          "REVOKE ALL ON SCHEMA pantrybook_private FROM PUBLIC, anon, authenticated",
        );
        await pool.query(
          "REVOKE ALL ON ALL TABLES IN SCHEMA pantrybook_private FROM PUBLIC, anon, authenticated",
        );
        await pool.query(
          "ALTER DEFAULT PRIVILEGES IN SCHEMA pantrybook_private REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated",
        );
        await new Promise((resolve, reject) => {
          sessionStore.get("pantrybook-readiness-check", (error) => {
            if (error) reject(error);
            else resolve();
          });
        });
      })().catch((error) => {
        databaseInitialization = null;
        throw error;
      });
    }

    return databaseInitialization;
  };
  const requireDatabaseReady = async () => {
    try {
      await ensureDatabaseReady();
    } catch (cause) {
      const error = new Error("Database is unavailable");
      error.status = 503;
      error.cause = cause;
      throw error;
    }
  };
  app.locals.ensureDatabaseReady = ensureDatabaseReady;
  app.locals.closeSessionStore = () => sessionStore.close();

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use("/auth", authLimiter);

  app.get("/healthz", asyncRoute(async (_req, res) => {
    try {
      await ensureDatabaseReady();
      await pool.query("SELECT 1");
      return res.status(200).json({ status: "ok" });
    } catch (error) {
      console.error("Database health check failed:", error.message);
      return res.status(503).json({ status: "unavailable" });
    }
  }));

  app.get("/", asyncRoute(async (req, res) => {
    if (!req.session.user) return res.sendFile(path.join(ROOT, "index.html"));
    const user = await resolveCurrentUser(req, supabaseForRequest, config, pool);
    if (!user) {
      await sessionOperation(req.session, "destroy");
      res.clearCookie(SESSION_NAME, { path: "/", sameSite: "lax", secure: sessionCookie.secure });
      return res.sendFile(path.join(ROOT, "index.html"));
    }
    return res.redirect(user.role === ROLES.ADMIN ? "/admin" : "/dashboard");
  }));

  app.get("/daftar", asyncRoute(async (req, res) => {
    if (req.session.user) {
      const user = await resolveCurrentUser(req, supabaseForRequest, config, pool);
      if (user) return res.redirect(user.role === ROLES.ADMIN ? "/admin" : "/dashboard");
    }
    return res.sendFile(path.join(ROOT, "index.html"));
  }));

  app.get("/styles.css", (_req, res) => res.sendFile(path.join(ROOT, "styles.css")));
  app.use("/assets", express.static(path.join(ROOT, "assets"), { dotfiles: "deny", index: false, maxAge: "1d" }));
  app.get("/script.js", (_req, res) => res.sendFile(path.join(ROOT, "script.js")));
  app.get("/admin-dashboard.js", (_req, res) => res.sendFile(path.join(ROOT, "admin-dashboard.js")));

  app.get("/auth/google", asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const supabase = supabaseForRequest(req);
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: new URL("/auth/callback", config.baseUrl).toString(),
        skipBrowserRedirect: true,
        ...(req.query.switchAccount === "1" ? { queryParams: { prompt: "select_account" } } : {}),
      },
    });

    if (error || !data.url) {
      console.error("Supabase Google sign-in could not start:", {
        name: error?.name || "SupabaseAuthError",
        status: error?.status || "unknown",
      });
      return res.redirect(303, "/?error=auth_failed");
    }

    await sessionOperation(req.session, "save");
    return res.redirect(302, data.url);
  }));

  app.post("/auth/password", asyncRoute(async (req, res) => {
    const requestOrigin = req.get("origin");
    if (requestOrigin !== new URL(config.baseUrl).origin) {
      return res.status(403).json({ error: "Permintaan login tidak valid. Muat ulang halaman dan coba lagi." });
    }
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const isRegister = req.body?.action === "register";
    const fullName = typeof req.body?.full_name === "string" ? req.body.full_name.trim() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254
        || password.length < 1 || password.length > 1024) {
      return res.status(400).json({ error: "Masukkan alamat email dan password yang valid." });
    }
    if (isRegister && (fullName.length < 2 || fullName.length > 120)) {
      return res.status(400).json({ error: "Masukkan nama lengkap (2 sampai 120 karakter)." });
    }

    await requireDatabaseReady();
    const supabase = supabaseForRequest(req);
    const { data, error } = isRegister
      ? await supabase.auth.signUp({ email, password, options: { data: { full_name: fullName } } })
      : await supabase.auth.signInWithPassword({ email, password });
    if (isRegister && !error && data.user && !data.session) {
      if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return res.status(409).json({
          error: "Email ini sudah terhubung ke Google. Klik Lanjutkan dengan Google di bawah, lalu atur password PantryBook dari Profil Saya.",
        });
      }
      await pool.query(
        `INSERT INTO pantrybook_data.app_users (auth_user_id, email, full_name, role, status)
         VALUES ($1, $2, $3, 'mahasiswa', 'inactive')
         ON CONFLICT (auth_user_id) DO NOTHING`,
        [data.user.id, email, fullName],
      );
      return res.json({ message: "Pendaftaran tercatat di Pengelolaan Pengguna dengan status tidak aktif. Verifikasi email terlebih dahulu untuk masuk." });
    }
    if (error || !data.user || !data.session) {
      return res.status(401).json({ error: "Email atau password salah, atau akun belum dapat digunakan." });
    }
    const { data: verifiedData, error: verifyError } = await supabase.auth.getUser();
    const user = verifiedData.user;
    const verifiedEmail = user?.email?.trim().toLowerCase();
    if (verifyError || !user?.id || !verifiedEmail || !user.email_confirmed_at) {
      await supabase.auth.signOut({ scope: "local" });
      return res.status(401).json({ error: "Akun belum terverifikasi. Hubungi pengelola akun kampus." });
    }

    const supabaseAuthSession = req.session.supabaseAuth;
    await sessionOperation(req.session, "regenerate");
    req.session.supabaseAuth = supabaseAuthSession;
    const syncedName = await syncAppUser(pool, user, verifiedEmail);
    req.session.user = {
      id: user.id,
      email: verifiedEmail,
      name: syncedName || verifiedEmail,
      role: roleForEmail(verifiedEmail, parseAdminEmails(config.adminEmails)),
    };
    await sessionOperation(req.session, "save");
    return res.json({ redirectTo: req.session.user.role === ROLES.ADMIN ? "/admin" : "/dashboard" });
  }));

  app.post("/api/account/password", authenticate(supabaseForRequest, config, pool), asyncRoute(async (req, res) => {
    if (req.get("origin") !== new URL(config.baseUrl).origin) {
      return res.status(403).json({ error: "Permintaan tidak valid. Muat ulang halaman dan coba lagi." });
    }
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (password.length < 8 || password.length > 1024) {
      return res.status(400).json({ error: "Password harus berisi minimal 8 karakter." });
    }
    const supabase = supabaseForRequest(req);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      return res.status(400).json({ error: "Password belum berhasil disimpan. Sesi Google mungkin perlu diperbarui; keluar lalu masuk kembali dengan Google." });
    }
    return res.json({ message: "Password PantryBook berhasil disimpan. Sekarang kamu bisa masuk dengan email dan password ini." });
  }));

  app.get("/auth/callback", asyncRoute(async (req, res) => {
    if (req.query.error) return res.redirect(303, "/?error=access_denied");
    if (typeof req.query.code !== "string") {
      return res.redirect(303, "/?error=auth_failed");
    }

    try {
      const supabase = supabaseForRequest(req);
      const { data, error } = await supabase.auth.exchangeCodeForSession(req.query.code);
      if (error || !data.session) {
        console.error("Supabase OAuth code exchange failed:", {
          name: error?.name || "SupabaseAuthError",
          status: error?.status || "unknown",
        });
        return res.redirect(303, "/?error=auth_failed");
      }

      const { data: userData, error: userError } = await supabase.auth.getUser();
      const user = userData.user;
      const email = user?.email?.trim().toLowerCase();
      if (userError || !user?.id || !email || !user.email_confirmed_at) {
        return res.redirect(303, "/?error=account_not_verified");
      }

      const supabaseAuthSession = req.session.supabaseAuth;
      await sessionOperation(req.session, "regenerate");
      req.session.supabaseAuth = supabaseAuthSession;
      const syncedName = await syncAppUser(pool, user, email);
      req.session.user = {
        id: user.id,
        email,
        name: syncedName || email,
        role: roleForEmail(email, parseAdminEmails(config.adminEmails)),
      };
      await sessionOperation(req.session, "save");
      return res.redirect(303, req.session.user.role === ROLES.ADMIN ? "/admin" : "/dashboard");
    } catch (error) {
      console.error("Supabase OAuth callback failed:", {
        name: error.name,
        code: error.code || "unknown",
      });
      return res.redirect(303, "/?error=auth_failed");
    }
  }));

  app.post("/auth/logout", authenticate(supabaseForRequest, config, pool), (req, res, next) => {
    const requestOrigin = req.get("origin");
    if (requestOrigin !== new URL(config.baseUrl).origin) {
      return res.status(403).json({ error: "Invalid request origin" });
    }

    const supabase = supabaseForRequest(req);
    supabase.auth.signOut({ scope: "local" })
      .then(({ error: signOutError }) => {
        if (signOutError) {
          console.error("Supabase sign-out failed:", {
            name: signOutError.name,
            status: signOutError.status || "unknown",
          });
        }
        req.session.destroy((destroyError) => {
          if (destroyError) return next(destroyError);
          res.clearCookie(SESSION_NAME, { path: "/", sameSite: "lax", secure: sessionCookie.secure });
          return res.status(200).json({ providerSessionRevoked: !signOutError });
        });
      })
      .catch(next);
  });

  app.get("/api/me", authenticate(supabaseForRequest, config, pool), (req, res) => {
    res.json({ user: req.session.user });
  });

  app.get("/api/notifications", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.STUDENT), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const result = await pool.query(
      `SELECT n.id, n.notification_type, n.title, n.message, n.booking_id,
              n.created_at, n.read_at,
              (SELECT count(*)::int
               FROM pantrybook_data.user_notifications unread
               WHERE unread.user_id = au.id AND unread.read_at IS NULL) AS unread_count
       FROM pantrybook_data.app_users au
       LEFT JOIN pantrybook_data.user_notifications n ON n.user_id = au.id
       WHERE au.auth_user_id = $1
       ORDER BY n.created_at DESC NULLS LAST
       LIMIT 30`,
      [req.session.user.id],
    );
    return res.json({
      notifications: result.rows.filter((row) => row.id !== null).map((row) => ({
        id: row.id,
        type: row.notification_type,
        title: row.title,
        message: row.message,
        bookingId: row.booking_id,
        createdAt: row.created_at,
        readAt: row.read_at,
      })),
      unreadCount: Number(result.rows[0]?.unread_count || 0),
    });
  }));

  app.post("/api/notifications/read-all", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.STUDENT), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const result = await pool.query(
      `UPDATE pantrybook_data.user_notifications n
       SET read_at = COALESCE(read_at, now())
       FROM pantrybook_data.app_users au
       WHERE n.user_id = au.id AND au.auth_user_id = $1 AND n.read_at IS NULL`,
      [req.session.user.id],
    );
    return res.json({ updated: result.rowCount || 0 });
  }));

  app.post("/api/notifications/:id/read", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.STUDENT), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(Number(req.params.id))) {
      return res.status(400).json({ error: "ID notifikasi tidak valid" });
    }
    const result = await pool.query(
      `UPDATE pantrybook_data.user_notifications n
       SET read_at = COALESCE(read_at, now())
       FROM pantrybook_data.app_users au
       WHERE n.id = $1 AND n.user_id = au.id AND au.auth_user_id = $2
       RETURNING n.id`,
      [Number(req.params.id), req.session.user.id],
    );
    if (!result.rows.length) return res.status(404).json({ error: "Notifikasi tidak ditemukan" });
    return res.json({ read: true });
  }));

  app.delete("/api/notifications/:id", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.STUDENT), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(Number(req.params.id))) {
      return res.status(400).json({ error: "ID notifikasi tidak valid" });
    }
    const result = await pool.query(
      `DELETE FROM pantrybook_data.user_notifications n
       USING pantrybook_data.app_users au
       WHERE n.id = $1 AND n.user_id = au.id AND au.auth_user_id = $2
       RETURNING n.id`,
      [Number(req.params.id), req.session.user.id],
    );
    if (!result.rows.length) return res.status(404).json({ error: "Notifikasi tidak ditemukan" });
    return res.json({ deleted: true });
  }));

  app.delete("/api/notifications", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.STUDENT), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const result = await pool.query(
      `DELETE FROM pantrybook_data.user_notifications n
       USING pantrybook_data.app_users au
       WHERE n.user_id = au.id AND au.auth_user_id = $1`,
      [req.session.user.id],
    );
    return res.json({ deletedCount: result.rowCount || 0 });
  }));

  app.get("/api/admin/notifications", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const result = await pool.query(
      `SELECT n.id, n.notification_type, n.title, n.message, n.booking_id,
              n.created_at, n.read_at,
              (SELECT count(*)::int
               FROM pantrybook_data.user_notifications unread
               WHERE unread.user_id = au.id AND unread.read_at IS NULL) AS unread_count
       FROM pantrybook_data.app_users au
       LEFT JOIN pantrybook_data.user_notifications n ON n.user_id = au.id
       WHERE au.auth_user_id = $1
       ORDER BY n.created_at DESC NULLS LAST
       LIMIT 30`,
      [req.session.user.id],
    );
    return res.json({
      notifications: result.rows.filter((row) => row.id !== null).map((row) => ({
        id: row.id,
        type: row.notification_type,
        title: row.title,
        message: row.message,
        bookingId: row.booking_id,
        createdAt: row.created_at,
        readAt: row.read_at,
      })),
      unreadCount: Number(result.rows[0]?.unread_count || 0),
    });
  }));

  app.post("/api/admin/notifications/read-all", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const result = await pool.query(
      `UPDATE pantrybook_data.user_notifications n
       SET read_at = COALESCE(read_at, now())
       FROM pantrybook_data.app_users au
       WHERE n.user_id = au.id AND au.auth_user_id = $1 AND n.read_at IS NULL`,
      [req.session.user.id],
    );
    return res.json({ updated: result.rowCount || 0 });
  }));

  app.post("/api/admin/notifications/:id/read", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(Number(req.params.id))) {
      return res.status(400).json({ error: "ID notifikasi tidak valid" });
    }
    const result = await pool.query(
      `UPDATE pantrybook_data.user_notifications n
       SET read_at = COALESCE(read_at, now())
       FROM pantrybook_data.app_users au
       WHERE n.id = $1 AND n.user_id = au.id AND au.auth_user_id = $2
       RETURNING n.id`,
      [Number(req.params.id), req.session.user.id],
    );
    if (!result.rows.length) return res.status(404).json({ error: "Notifikasi tidak ditemukan" });
    return res.json({ read: true });
  }));

  app.delete("/api/admin/notifications/:id", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(Number(req.params.id))) {
      return res.status(400).json({ error: "ID notifikasi tidak valid" });
    }
    const result = await pool.query(
      `DELETE FROM pantrybook_data.user_notifications n
       USING pantrybook_data.app_users au
       WHERE n.id = $1 AND n.user_id = au.id AND au.auth_user_id = $2
       RETURNING n.id`,
      [Number(req.params.id), req.session.user.id],
    );
    if (!result.rows.length) return res.status(404).json({ error: "Notifikasi tidak ditemukan" });
    return res.json({ deleted: true });
  }));

  app.delete("/api/admin/notifications", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const result = await pool.query(
      `DELETE FROM pantrybook_data.user_notifications n
       USING pantrybook_data.app_users au
       WHERE n.user_id = au.id AND au.auth_user_id = $1`,
      [req.session.user.id],
    );
    return res.json({ deletedCount: result.rowCount || 0 });
  }));

  app.get("/api/student", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.STUDENT), (req, res) => {
    res.json({ user: req.session.user, role: ROLES.STUDENT });
  });

  app.get("/api/admin", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), (req, res) => {
    res.json({ user: req.session.user, role: ROLES.ADMIN });
  });

  app.get("/dashboard", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.STUDENT), (_req, res) => {
    res.sendFile(path.join(ROOT, "views", "dashboard.html"));
  });

  app.get("/booking/new", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.STUDENT), (_req, res) => {
    res.sendFile(path.join(ROOT, "views", "booking.html"));
  });

  app.get("/bookings", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.STUDENT), (_req, res) => {
    res.sendFile(path.join(ROOT, "views", "bookings.html"));
  });

  app.get("/api/bookings", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.STUDENT), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const appUser = await pool.query(
      "SELECT id FROM pantrybook_data.app_users WHERE auth_user_id = $1",
      [req.session.user.id],
    );
    if (!appUser.rows.length) return res.json({ bookings: [] });

    const appUserId = appUser.rows[0].id;
    const result = await pool.query(
      `SELECT b.id, b.booking_code, b.booking_date::text AS booking_date,
              b.start_time, b.end_time,
              b.group_name, b.group_member_count, b.status, b.admin_note,
              p.name AS pantry_name, p.address,
              s.stove_name, s.stove_number,
              COALESCE(kh.key_id, ka.key_id) AS key_id, key.key_code, kh.handover_time, kh.returned_time,
              kh.return_outcome, kh.notes AS key_notes,
              ka.status AS allocation_status,
              sop.id AS sop_submission_id, sop.submission_no, sop.submitted_at,
              sop.review_status AS sop_review_status, sop.reviewed_at,
              sop.review_note,
              COALESCE(
                json_agg(
                  json_build_object(
                    'id', t.id,
                    'title', t.title,
                    'description', t.description,
                    'sort_order', t.sort_order,
                    'is_completed', COALESCE(sc.is_completed, false)
                  ) ORDER BY t.sort_order, t.id
                ) FILTER (WHERE t.id IS NOT NULL),
                '[]'::json
              ) AS sop_checks
       FROM pantrybook_data.bookings b
       JOIN pantrybook_data.pantry_locations p ON p.id = b.pantry_location_id
       JOIN pantrybook_data.stove_units s
         ON s.id = b.stove_id AND s.pantry_location_id = b.pantry_location_id
       LEFT JOIN LATERAL (
         SELECT key_id, handover_time, returned_time, return_outcome, notes
         FROM pantrybook_data.key_handover_logs
         WHERE booking_id = b.id
         ORDER BY id DESC
         LIMIT 1
       ) kh ON true
       LEFT JOIN LATERAL (
         SELECT key_id, status FROM pantrybook_data.booking_key_allocations
         WHERE booking_id = b.id
         ORDER BY allocated_at DESC
         LIMIT 1
       ) ka ON true
       LEFT JOIN pantrybook_data.pantry_keys key ON key.id = COALESCE(kh.key_id, ka.key_id)
       LEFT JOIN LATERAL (
         SELECT id, submission_no, submitted_at, review_status, reviewed_at, review_note
         FROM pantrybook_data.booking_sop_submissions
         WHERE booking_id = b.id
         ORDER BY submission_no DESC
         LIMIT 1
       ) sop ON true
       LEFT JOIN pantrybook_data.sop_checklist_templates t ON t.is_active = true
       LEFT JOIN pantrybook_data.booking_sop_checks sc
         ON sc.booking_id = b.id AND sc.sop_template_id = t.id
       WHERE b.user_id = $1
         AND b.deleted_at IS NULL
       GROUP BY b.id, p.id, s.id, kh.key_id, ka.key_id, kh.handover_time, kh.returned_time,
                kh.return_outcome, kh.notes, key.key_code, ka.status,
                sop.id, sop.submission_no, sop.submitted_at, sop.review_status,
                sop.reviewed_at, sop.review_note
       ORDER BY b.booking_date DESC, b.start_time DESC, b.id DESC`,
      [appUserId],
    );

    return res.json({ bookings: result.rows });
  }));

  app.get("/api/booking-options", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.STUDENT), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const date = parseJakartaDate(req.query.date);
    if (!date) return res.status(400).json({ error: "Tanggal harus berformat YYYY-MM-DD dan valid" });

    const locationNames = {
      "siti-aminah": "Asrama Siti Aminah",
      uzbekistan: "Asrama Uzbekistan",
    };
    const result = await pool.query(
      `SELECT p.id AS location_id, p.name AS location_name,
              su.id AS stove_id, su.stove_name, su.stove_number,
              EXISTS (
                SELECT 1
                FROM pantrybook_data.bookings b
                WHERE b.pantry_location_id = p.id
                  AND b.stove_id = su.id
                  AND b.booking_date = $1::date
                  AND b.status IN ('pending', 'approved')
              ) AS is_busy
       FROM pantrybook_data.pantry_locations p
       JOIN pantrybook_data.stove_units su
         ON su.pantry_location_id = p.id
       WHERE p.is_active = true
         AND su.is_active = true
         AND p.name = ANY($2::text[])
       ORDER BY p.name, su.stove_number`,
      [date, Object.values(locationNames)],
    );

    const locations = new Map();
    for (const row of result.rows) {
      if (!locations.has(row.location_id)) {
        locations.set(row.location_id, {
          id: row.location_id,
          name: row.location_name,
          slug: row.location_name.includes("Siti Aminah") ? "siti-aminah" : "uzbekistan",
          stoves: [],
        });
      }
      locations.get(row.location_id).stoves.push({
        id: row.stove_id,
        name: row.stove_name,
        number: row.stove_number,
        available: !row.is_busy,
      });
    }
    return res.json({ date, locations: [...locations.values()] });
  }));

  app.post("/api/bookings", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.STUDENT), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const body = req.body || {};
    const date = parseJakartaDate(body.bookingDate);
    const todayInJakartaValue = todayInJakarta();
    if (!date) return res.status(400).json({ error: "Tanggal pemesanan harus berformat YYYY-MM-DD dan valid" });
    if (date <= todayInJakartaValue) {
      return res.status(400).json({ error: "Pemesanan hanya dapat diajukan minimal satu hari sebelum pemakaian" });
    }

    const locationMap = {
      "siti-aminah": "Asrama Siti Aminah",
      uzbekistan: "Asrama Uzbekistan",
    };
    const locationName = locationMap[String(body.location || "")];
    const stoveNumber = Number.parseInt(body.stoveNumber, 10);
    const startTime = String(body.startTime || "");
    const groupName = String(body.groupName || "").trim();
    const memberCount = Number.parseInt(body.memberCount, 10);
    const notes = String(body.notes || "").trim();
    const telegramId = String(body.telegramId || "").trim();
    const studyProgram = String(body.studyProgram || "").trim();
    const dormRoom = String(body.dormRoom || "").trim();

    if (!locationName) return res.status(400).json({ error: "Lokasi pantry tidak valid" });
    if (!Number.isInteger(stoveNumber) || stoveNumber < 1 || stoveNumber > 2) {
      return res.status(400).json({ error: "Kompor yang dipilih tidak valid" });
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)) {
      return res.status(400).json({ error: "Waktu mulai tidak valid" });
    }
    if (!/^([0][6]|[0][8]|10|12|14|16|18):00$/.test(startTime)) {
      return res.status(400).json({ error: "Pilih waktu mulai dari daftar sesi yang tersedia" });
    }
    if (groupName.length < 3 || groupName.length > 80) {
      return res.status(400).json({ error: "Nama kelompok harus 3 sampai 80 karakter" });
    }
    if (!Number.isInteger(memberCount) || memberCount < 1 || memberCount > 20) {
      return res.status(400).json({ error: "Jumlah anggota harus antara 1 sampai 20" });
    }
    if (!telegramId || telegramId.length > 80) {
      return res.status(400).json({ error: "ID Telegram wajib diisi" });
    }
    if (!studyProgram || !dormRoom) {
      return res.status(400).json({ error: "Program studi dan asal asrama wajib diisi" });
    }
    if (notes.length > 500) {
      return res.status(400).json({ error: "Catatan maksimal 500 karakter" });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const appUser = await client.query(
        "SELECT id FROM pantrybook_data.app_users WHERE auth_user_id = $1 FOR UPDATE",
        [req.session.user.id],
      );
      if (!appUser.rows.length) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Profil pengguna tidak ditemukan" });
      }

      const stove = await client.query(
        `SELECT su.id, su.pantry_location_id
         FROM pantrybook_data.pantry_locations p
         JOIN pantrybook_data.stove_units su ON su.pantry_location_id = p.id
         WHERE p.name = $1 AND p.is_active = true
           AND su.stove_number = $2 AND su.is_active = true
         FOR UPDATE`,
        [locationName, stoveNumber],
      );
      if (!stove.rows.length) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Lokasi atau kompor tidak lagi tersedia" });
      }

      await client.query(
        "SELECT pg_advisory_xact_lock(hashtextextended($1::text || ':' || $2::text, 0))",
        [stove.rows[0].pantry_location_id, date],
      );
      const busy = await client.query(
        `SELECT 1
         FROM pantrybook_data.bookings
         WHERE pantry_location_id = $1
           AND stove_id = $2
           AND booking_date = $3::date
           AND status IN ('pending', 'approved')
         LIMIT 1`,
        [stove.rows[0].pantry_location_id, stove.rows[0].id, date],
      );
      if (busy.rows.length) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Kompor yang dipilih sudah dipesan pada tanggal tersebut" });
      }

      const code = `PB-${date.replaceAll("-", "")}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      const purpose = [
        notes ? `Catatan: ${notes}` : null,
        `Telegram: ${telegramId}`,
        `Program studi: ${studyProgram}`,
        `Asrama/Kamar: ${dormRoom}`,
      ].filter(Boolean).join(" | ");

      const inserted = await client.query(
        `INSERT INTO pantrybook_data.bookings
          (booking_code, user_id, pantry_location_id, stove_id, booking_date,
           start_time, end_time, group_name, group_member_count, purpose, status)
         VALUES ($1, $2, $3, $4, $5::date, $6::time, '21:00'::time,
                 $7, $8, $9, 'pending')
         RETURNING id, booking_code, booking_date, start_time, end_time, status`,
        [
          code,
          appUser.rows[0].id,
          stove.rows[0].pantry_location_id,
          stove.rows[0].id,
          date,
          `${startTime}:00`,
          groupName,
          memberCount,
          purpose,
        ],
      );
      await client.query(
        `INSERT INTO pantrybook_data.audit_logs
          (user_id, action, entity_type, entity_id, description)
         VALUES ($1, 'booking_created', 'booking', $2, $3)`,
        [appUser.rows[0].id, String(inserted.rows[0].id), `Pemesanan ${inserted.rows[0].booking_code} dibuat oleh mahasiswa`],
      );
      await notifyConfiguredAdmins(
        client, config, inserted.rows[0].id, "booking_requested",
        "Permohonan pemesanan baru",
        `Pemesanan ${inserted.rows[0].booking_code} menunggu persetujuan admin.`,
      );
      await client.query("COMMIT");
      return res.status(201).json({ booking: inserted.rows[0] });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }));

  app.post("/api/bookings/:id/sop", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.STUDENT), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(Number(req.params.id))) {
      return res.status(400).json({ error: "ID pemesanan tidak valid" });
    }
    const bookingId = Number(req.params.id);
    const templateIds = Array.isArray(req.body?.templateIds) ? req.body.templateIds : [];
    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      return res.status(400).json({ error: "ID pemesanan tidak valid" });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const owned = await client.query(
        `SELECT b.id, b.status, au.id AS app_user_id
         FROM pantrybook_data.bookings b
         JOIN pantrybook_data.app_users au ON au.id = b.user_id
         WHERE b.id = $1 AND au.auth_user_id = $2
         FOR UPDATE`,
        [bookingId, req.session.user.id],
      );
      if (!owned.rows.length) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Pemesanan tidak ditemukan" });
      }
      if (!["approved", "sop_correction"].includes(owned.rows[0].status)) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "SOP hanya dapat diisi untuk pemesanan yang disetujui" });
      }
      const pendingSubmission = await client.query(
        `SELECT id FROM pantrybook_data.booking_sop_submissions
         WHERE booking_id = $1 AND review_status = 'pending'`,
        [bookingId],
      );
      if (pendingSubmission.rows.length) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Checklist sudah dikirim dan menunggu pemeriksaan admin" });
      }

      const validTemplates = await client.query(
        `SELECT id FROM pantrybook_data.sop_checklist_templates
         WHERE is_active = true AND id = ANY($1::bigint[])`,
        [templateIds.map((id) => Number.parseInt(id, 10)).filter(Number.isInteger)],
      );
      await client.query(
        `UPDATE pantrybook_data.booking_sop_checks
         SET is_completed = false, completed_at = NULL, updated_at = now()
         WHERE booking_id = $1`,
        [bookingId],
      );
      for (const template of validTemplates.rows) {
        await client.query(
          `INSERT INTO pantrybook_data.booking_sop_checks
             (booking_id, sop_template_id, is_completed, completed_by, completed_at)
           VALUES ($1, $2, true, $3, now())
           ON CONFLICT (booking_id, sop_template_id) DO UPDATE
           SET is_completed = true,
               completed_by = EXCLUDED.completed_by,
               completed_at = now(),
               updated_at = now()`,
          [bookingId, template.id, owned.rows[0].app_user_id],
        );
      }
      await client.query("COMMIT");
      return res.json({ saved: validTemplates.rows.length });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }));

  app.post("/api/bookings/:id/complete", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.STUDENT), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const bookingId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      return res.status(400).json({ error: "ID pemesanan tidak valid" });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const owned = await client.query(
        `SELECT b.id, b.status, b.booking_code, au.id AS app_user_id,
                (SELECT count(*) FROM pantrybook_data.booking_sop_checks sc
                  JOIN pantrybook_data.sop_checklist_templates t ON t.id = sc.sop_template_id
                 WHERE sc.booking_id = b.id AND sc.is_completed = true AND t.is_active = true) AS completed_sop,
                (SELECT count(*) FROM pantrybook_data.sop_checklist_templates WHERE is_active = true) AS total_sop
         FROM pantrybook_data.bookings b
         JOIN pantrybook_data.app_users au ON au.id = b.user_id
         WHERE b.id = $1 AND au.auth_user_id = $2
         FOR UPDATE`,
        [bookingId, req.session.user.id],
      );
      if (!owned.rows.length) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Pemesanan tidak ditemukan" });
      }
      if (!["approved", "sop_correction"].includes(owned.rows[0].status)) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Hanya pemesanan yang disetujui yang dapat dikonfirmasi" });
      }
      if (Number(owned.rows[0].completed_sop) !== Number(owned.rows[0].total_sop)) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Lengkapi seluruh checklist SOP terlebih dahulu" });
      }
      const borrowedKey = await client.query(
        `SELECT key_id FROM pantrybook_data.booking_key_allocations
         WHERE booking_id = $1 AND status = 'borrowed' FOR UPDATE`,
        [bookingId],
      );
      if (!borrowedKey.rows.length) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Konfirmasi selesai hanya dapat dikirim setelah kunci diserahkan admin" });
      }
      const snapshot = await client.query(
        `SELECT COALESCE(json_agg(json_build_object(
           'id', t.id, 'title', t.title, 'description', t.description,
           'completed', sc.is_completed, 'completed_at', sc.completed_at,
           'completed_by', sc.completed_by
         ) ORDER BY t.sort_order, t.id), '[]'::json) AS items
         FROM pantrybook_data.sop_checklist_templates t
         JOIN pantrybook_data.booking_sop_checks sc
           ON sc.sop_template_id = t.id AND sc.booking_id = $1 AND sc.is_completed = true
         WHERE t.is_active = true`,
        [bookingId],
      );
      const insertedSubmission = await client.query(
        `INSERT INTO pantrybook_data.booking_sop_submissions
           (booking_id, submission_no, submitted_by, checklist_snapshot)
         SELECT $1, COALESCE(MAX(submission_no), 0) + 1, $2, $3::jsonb
         FROM pantrybook_data.booking_sop_submissions WHERE booking_id = $1
         RETURNING id, submission_no, submitted_at`,
        [bookingId, owned.rows[0].app_user_id, JSON.stringify(snapshot.rows[0].items)],
      );
      const pendingReturn = await client.query(
        `UPDATE pantrybook_data.booking_key_allocations
         SET status = 'return_pending'
         WHERE booking_id = $1 AND status = 'borrowed'
         RETURNING key_id`,
        [bookingId],
      );
      if (!pendingReturn.rows.length) throw new Error("Alokasi kunci pinjaman tidak ditemukan saat pengajuan SOP");
      await client.query(
        `UPDATE pantrybook_data.bookings
         SET status = 'awaiting_sop_review', status_changed_by = $1, updated_at = now()
         WHERE id = $2`,
        [owned.rows[0].app_user_id, bookingId],
      );
      await client.query(
        `INSERT INTO pantrybook_data.audit_logs
           (user_id, action, entity_type, entity_id, description)
         VALUES ($1, 'sop.submitted', 'booking_sop_submission', $2, $3)`,
        [owned.rows[0].app_user_id, String(insertedSubmission.rows[0].id), `Mahasiswa mengirim checklist SOP booking ${owned.rows[0].booking_code}; menunggu pemeriksaan admin.`],
      );
      await notifyConfiguredAdmins(
        client, config, bookingId, "sop_submitted", "SOP menunggu verifikasi",
        `Mahasiswa mengirim checklist SOP untuk ${owned.rows[0].booking_code}.`,
      );
      await client.query("COMMIT");
      return res.json({ submitted: true, status: "awaiting_sop_review", submission: insertedSubmission.rows[0] });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }));

  app.get("/api/admin/sop-reviews", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), asyncRoute(async (_req, res) => {
    await requireDatabaseReady();
    const result = await pool.query(
      `SELECT b.id, b.booking_code, b.booking_date::text AS booking_date,
              b.start_time, b.end_time, b.group_name, b.status,
              p.name AS pantry_name, au.full_name AS student_name,
              sub.id AS submission_id, sub.submission_no, sub.submitted_at,
              sub.checklist_snapshot
       FROM pantrybook_data.bookings b
       JOIN pantrybook_data.booking_sop_submissions sub ON sub.booking_id = b.id AND sub.review_status = 'pending'
       JOIN pantrybook_data.app_users au ON au.id = b.user_id
       JOIN pantrybook_data.pantry_locations p ON p.id = b.pantry_location_id
       WHERE b.status = 'awaiting_sop_review' AND b.deleted_at IS NULL
       ORDER BY sub.submitted_at, b.id`,
    );
    return res.json({ reviews: result.rows });
  }));

  app.post("/api/admin/bookings/:id/sop-review", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(Number(req.params.id))) {
      return res.status(400).json({ error: "ID pemesanan tidak valid" });
    }
    const bookingId = Number(req.params.id);
    const decision = req.body?.decision;
    const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
    const inspected = req.body?.inspectionConfirmed === true;
    if (decision !== "approved") {
      return res.status(400).json({ error: "Keputusan verifikasi SOP tidak valid" });
    }
    if (!inspected) {
      return res.status(400).json({ error: "Centang konfirmasi pemeriksaan kondisi pantry secara langsung terlebih dahulu" });
    }
    if (note.length > 500) {
      return res.status(400).json({ error: "Catatan pemeriksaan maksimal 500 karakter" });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const admin = await client.query("SELECT id FROM pantrybook_data.app_users WHERE auth_user_id = $1", [req.session.user.id]);
      if (!admin.rows.length) { await client.query("ROLLBACK"); return res.status(403).json({ error: "Profil admin tidak ditemukan" }); }
      const booking = await client.query(
        `SELECT id, user_id, booking_code, status FROM pantrybook_data.bookings WHERE id = $1 FOR UPDATE`,
        [bookingId],
      );
      if (!booking.rows.length) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Pemesanan tidak ditemukan" }); }
      if (booking.rows[0].status !== "awaiting_sop_review") { await client.query("ROLLBACK"); return res.status(409).json({ error: "Pemesanan tidak sedang menunggu verifikasi SOP" }); }
      const submission = await client.query(
        `SELECT id FROM pantrybook_data.booking_sop_submissions
         WHERE booking_id = $1 AND review_status = 'pending' FOR UPDATE`, [bookingId],
      );
      if (!submission.rows.length) { await client.query("ROLLBACK"); return res.status(409).json({ error: "Pengajuan SOP sudah diperiksa" }); }
      await client.query(
        `UPDATE pantrybook_data.booking_sop_submissions
         SET review_status = 'approved', reviewed_by = $1, reviewed_at = now(), inspection_confirmed = true, review_note = $2
         WHERE id = $3`, [admin.rows[0].id, note || null, submission.rows[0].id],
      );
      const status = "awaiting_key_return";
      await client.query(
        `UPDATE pantrybook_data.bookings SET status = $1, status_changed_by = $2, admin_note = $3, updated_at = now() WHERE id = $4`,
        [status, admin.rows[0].id, note || null, bookingId],
      );
      const allocated = await client.query(
        `UPDATE pantrybook_data.booking_key_allocations SET status = 'return_pending'
         WHERE booking_id = $1 AND status IN ('borrowed', 'return_pending') RETURNING key_id`, [bookingId],
      );
      if (!allocated.rows.length) throw new Error("Kunci aktif tidak ditemukan saat persetujuan SOP");
      await client.query(
        `INSERT INTO pantrybook_data.user_notifications (user_id, booking_id, notification_type, title, message)
         VALUES ($1, $2, 'sop_approved', 'SOP disetujui', $3)`,
        [booking.rows[0].user_id, bookingId,
         `Checklist SOP ${booking.rows[0].booking_code} disetujui. Serahkan kunci kepada admin.`],
      );
      await client.query(
        `INSERT INTO pantrybook_data.audit_logs (user_id, action, entity_type, entity_id, description)
         VALUES ($1, 'sop.approved', 'booking_sop_submission', $2, $3)`,
        [admin.rows[0].id, String(submission.rows[0].id), `Admin menyetujui SOP booking ${booking.rows[0].booking_code}: ${note || "disetujui"}`],
      );
      await client.query("COMMIT");
      return res.json({ status });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  }));

  app.delete("/api/bookings/:id", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.STUDENT), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(Number(req.params.id))) {
      return res.status(400).json({ error: "ID pemesanan tidak valid" });
    }
    const bookingId = Number(req.params.id);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const owned = await client.query(
        `SELECT b.id, b.booking_code, b.status, b.deleted_at, au.id AS app_user_id
         FROM pantrybook_data.bookings b
         JOIN pantrybook_data.app_users au ON au.id = b.user_id
         WHERE b.id = $1 AND au.auth_user_id = $2
         FOR UPDATE OF b`,
        [bookingId, req.session.user.id],
      );
      if (!owned.rows.length || owned.rows[0].deleted_at) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Pemesanan tidak ditemukan" });
      }
      const booking = owned.rows[0];
      if (!["cancelled", "rejected"].includes(booking.status)) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Hanya pemesanan berstatus dibatalkan atau ditolak yang dapat dihapus dari riwayat." });
      }
      const keyHistory = await client.query(
        `SELECT
           (SELECT COUNT(*)::int FROM pantrybook_data.key_handover_logs WHERE booking_id = $1) AS logs,
           (SELECT COUNT(*)::int FROM pantrybook_data.booking_key_allocations WHERE booking_id = $1 AND status IN ('borrowed', 'return_pending')) AS active_keys`,
        [bookingId],
      );
      if (keyHistory.rows[0].logs > 0 || keyHistory.rows[0].active_keys > 0) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Pemesanan yang memiliki riwayat kunci tidak dapat dihapus." });
      }
      await client.query(
        `UPDATE pantrybook_data.bookings
         SET deleted_at = now(), deleted_by = $1, updated_at = now()
         WHERE id = $2`,
        [booking.app_user_id, bookingId],
      );
      await client.query(
        `INSERT INTO pantrybook_data.audit_logs (user_id, action, entity_type, entity_id, description)
         VALUES ($1, 'booking.student_deleted', 'booking', $2, $3)`,
        [booking.app_user_id, String(bookingId), `Mahasiswa menghapus riwayat pemesanan ${booking.booking_code} (${booking.status}).`],
      );
      await client.query("COMMIT");
      return res.json({ deleted: true, bookingCode: booking.booking_code });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }));

  app.post("/api/bookings/:id/cancel", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.STUDENT), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const bookingId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      return res.status(400).json({ error: "ID pemesanan tidak valid" });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const owned = await client.query(
        `SELECT b.id, b.status, au.id AS app_user_id
         FROM pantrybook_data.bookings b
         JOIN pantrybook_data.app_users au ON au.id = b.user_id
         WHERE b.id = $1 AND au.auth_user_id = $2
         FOR UPDATE`,
        [bookingId, req.session.user.id],
      );
      if (!owned.rows.length) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Pemesanan tidak ditemukan" });
      }
      if (!["pending", "approved"].includes(owned.rows[0].status)) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Pemesanan ini tidak dapat dibatalkan" });
      }
      await client.query(
        `UPDATE pantrybook_data.booking_key_allocations
         SET status = 'released', resolved_at = now(), resolved_by = $1,
             notes = 'Alokasi dilepas karena pemesanan dibatalkan mahasiswa'
         WHERE booking_id = $2 AND status = 'reserved'`,
        [owned.rows[0].app_user_id, bookingId],
      );
      await client.query(
        "UPDATE pantrybook_data.bookings SET status = 'cancelled', status_changed_by = $1, updated_at = now() WHERE id = $2",
        [owned.rows[0].app_user_id, bookingId],
      );
      await client.query("COMMIT");
      return res.json({ cancelled: true });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }));

  app.get("/profile", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.STUDENT), (_req, res) => {
    res.sendFile(path.join(ROOT, "views", "profile.html"));
  });

  app.get("/api/profile", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.STUDENT), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const result = await pool.query(
      `SELECT full_name, email, profile_photo, nim, program_study, semester,
              faculty, dormitory_name, room_number, campus_location, whatsapp_number,
              profile_photo_path, siakad_source, siakad_sync_status,
              siakad_synced_at, sikap_source, sikap_sync_status, sikap_synced_at
       FROM pantrybook_data.app_users
       WHERE auth_user_id = $1`,
      [req.session.user.id],
    );
    if (!result.rows.length) return res.status(404).json({ error: "Profil tidak ditemukan" });
    const profile = { ...result.rows[0] };
    if (profile.profile_photo_path) {
      const supabase = supabaseForRequest(req);
      const { data, error } = await supabase.storage
        .from("profile-photos")
        .createSignedUrl(profile.profile_photo_path, 3600);
      if (!error && data?.signedUrl) profile.profile_photo_url = data.signedUrl;
    }
    return res.json({ profile });
  }));

  app.put("/api/profile", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.STUDENT), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const hasWhatsapp = Object.prototype.hasOwnProperty.call(req.body || {}, "whatsapp_number");
    const hasFullName = Object.prototype.hasOwnProperty.call(req.body || {}, "full_name");
    if (!hasWhatsapp && !hasFullName) {
      return res.status(400).json({ error: "Nomor WhatsApp atau nama lengkap wajib diisi" });
    }

    const updates = [];
    const params = [];
    let nextFullName = null;
    let digits = null;

    if (hasFullName) {
      const candidateName = typeof req.body.full_name === "string" ? req.body.full_name.trim() : "";
      if (candidateName.length < 2 || candidateName.length > 120) {
        return res.status(400).json({ error: "Masukkan nama lengkap (2 sampai 120 karakter)" });
      }
      const existing = await pool.query(
        "SELECT full_name FROM pantrybook_data.app_users WHERE auth_user_id = $1",
        [req.session.user.id],
      );
      if (!existing.rows.length) return res.status(404).json({ error: "Profil tidak ditemukan" });
      if (existing.rows[0].full_name && existing.rows[0].full_name.trim()) {
        return res.status(403).json({ error: "Nama lengkap sudah terdaftar dan hanya dapat diubah oleh Admin PantryBook" });
      }
      nextFullName = candidateName;
      params.push(nextFullName);
      updates.push(`full_name = $${params.length}`);
    }

    if (hasWhatsapp) {
      const normalized = String(req.body.whatsapp_number ?? "").trim();
      digits = normalized.replace(/\D/g, "");
      if (!/^(?:[0+])[0-9+ -]{7,18}[0-9]$/.test(normalized) && !/^[0-9]{10,15}$/.test(digits)) {
        return res.status(400).json({ error: "Format nomor WhatsApp tidak valid" });
      }
      if (digits.length < 10 || digits.length > 15) {
        return res.status(400).json({ error: "Nomor WhatsApp harus 10 sampai 15 digit" });
      }
      params.push(digits);
      updates.push(`whatsapp_number = $${params.length}`);
    }

    params.push(req.session.user.id);
    const guardClause = nextFullName
      ? " AND btrim(COALESCE(full_name, '')) = ''"
      : "";
    const result = await pool.query(
      `UPDATE pantrybook_data.app_users
       SET ${updates.join(", ")}, updated_at = now()
       WHERE auth_user_id = $${params.length}${guardClause}
       RETURNING full_name, whatsapp_number`,
      params,
    );
    if (!result.rows.length) {
      if (nextFullName) {
        return res.status(403).json({ error: "Nama lengkap sudah terdaftar dan hanya dapat diubah oleh Admin PantryBook" });
      }
      return res.status(404).json({ error: "Profil tidak ditemukan" });
    }

    if (nextFullName) {
      try {
        const supabase = supabaseForRequest(req);
        await supabase.auth.updateUser({ data: { full_name: nextFullName } });
      } catch (error) {
        console.error("Supabase full_name metadata sync failed:", error.message);
      }
      req.session.user = { ...req.session.user, name: nextFullName };
      await sessionOperation(req.session, "save");
    }

    return res.json({ profile: result.rows[0] });
  }));

  app.post(
    "/api/profile/photo",
    authenticate(supabaseForRequest, config, pool),
    requireRole(ROLES.STUDENT),
    profilePhotoUploadMiddleware,
    createOwnProfilePhotoHandler(pool, supabaseForRequest, requireDatabaseReady),
  );

  app.post("/api/profile/corrections", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.STUDENT), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const requestText = String(req.body?.request_text || "").trim();
    if (requestText.length < 10 || requestText.length > 1000) {
      return res.status(400).json({ error: "Deskripsi koreksi harus 10 sampai 1000 karakter" });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const userRes = await client.query(
        `SELECT id, full_name, email FROM pantrybook_data.app_users WHERE auth_user_id = $1`,
        [req.session.user.id],
      );
      if (!userRes.rows.length) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Profil tidak ditemukan" });
      }
      const user = userRes.rows[0];
      const result = await client.query(
        `INSERT INTO pantrybook_data.profile_corrections (user_id, request_text)
         VALUES ($1, $2)
         RETURNING id, status, created_at`,
        [user.id, requestText],
      );
      await notifyConfiguredAdmins(
        client,
        config,
        null,
        "profile_correction_requested",
        "Pengajuan koreksi profil baru",
        `${user.full_name || user.email} mengajukan koreksi data profil.`,
      );
      await client.query("COMMIT");
      return res.status(201).json({ correction: result.rows[0] });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }));

  app.get("/api/admin/users", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), asyncRoute(async (_req, res) => {
    await requireDatabaseReady();
    const result = await pool.query(
      `SELECT id, auth_user_id, full_name, email, nim, program_study, semester,
              faculty, dormitory_name, room_number, campus_location, whatsapp_number,
              role, status, profile_photo_path, created_at, updated_at
       FROM pantrybook_data.app_users
       ORDER BY full_name NULLS LAST, email`,
    );
    return res.json({ users: result.rows });
  }));

  app.post("/api/admin/users", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const body = req.body || {};
    const email = String(body.email || "").trim().toLowerCase();
    const fullName = String(body.full_name || "").trim();
    const role = String(body.role || "");
    const status = String(body.status || "active");
    if (fullName.length < 2 || fullName.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Nama lengkap (2–120 karakter) dan email valid wajib diisi" });
    }
    if (!["mahasiswa", "admin"].includes(role)) {
      return res.status(400).json({ error: "Role harus mahasiswa atau admin" });
    }
    if (!["active", "inactive"].includes(status)) {
      return res.status(400).json({ error: "Status harus active atau inactive" });
    }
    if (body.semester !== undefined && body.semester !== null && body.semester !== "") {
      const semester = Number(body.semester);
      if (!Number.isInteger(semester) || semester < 1 || semester > 14) {
        return res.status(400).json({ error: "Semester harus angka 1 sampai 14" });
      }
    }
    const whatsappCheck = normalizeWhatsapp(body.whatsapp_number);
    if (whatsappCheck.error) return res.status(400).json({ error: whatsappCheck.error });

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const adminRes = await client.query("SELECT id FROM pantrybook_data.app_users WHERE auth_user_id = $1", [req.session.user.id]);
      const result = await client.query(
        `INSERT INTO pantrybook_data.app_users
         (email, full_name, nim, program_study, semester, faculty, dormitory_name,
          room_number, campus_location, whatsapp_number, role, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (email) DO NOTHING
         RETURNING id, auth_user_id, email, full_name, nim, program_study, semester,
                   faculty, dormitory_name, room_number, campus_location, whatsapp_number,
                   role, status, created_at, updated_at`,
        [
          email, fullName,
          body.nim ? String(body.nim).trim() : null,
          body.program_study ? String(body.program_study).trim() : null,
          body.semester === "" || body.semester == null ? null : Number(body.semester),
          body.faculty ? String(body.faculty).trim() : null,
          body.dormitory_name ? String(body.dormitory_name).trim() : null,
          body.room_number ? String(body.room_number).trim() : null,
          body.campus_location ? String(body.campus_location).trim() : null,
          whatsappCheck.value,
          role, status,
        ],
      );
      if (!result.rows.length) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Email sudah terdaftar" });
      }
      await client.query(
        `INSERT INTO pantrybook_data.audit_logs (user_id, action, entity_type, entity_id, description)
         VALUES ($1, 'user.created', 'app_user', $2, $3)`,
        [adminRes.rows[0]?.id || null, String(result.rows[0].id), `Pengguna ${email} ditambahkan oleh admin.`],
      );
      await client.query("COMMIT");
      return res.status(201).json({ user: result.rows[0] });
    } catch (error) {
      await client.query("ROLLBACK");
      if (error.code === "23505") return res.status(409).json({ error: "Email sudah terdaftar" });
      if (error.code === "23514") return res.status(400).json({ error: "Format data pengguna tidak valid" });
      throw error;
    } finally {
      client.release();
    }
  }));

  app.put("/api/admin/users/:id", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const userId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: "ID pengguna tidak valid" });
    }
    const body = req.body || {};
    if (Object.prototype.hasOwnProperty.call(body, "auth_user_id") ||
        Object.prototype.hasOwnProperty.call(body, "profile_photo")) {
      return res.status(400).json({ error: "Field identitas OAuth atau foto tidak dapat diedit melalui endpoint ini" });
    }
    if (body.full_name !== undefined && body.full_name !== null && body.full_name !== "") {
      const trimmedName = String(body.full_name).trim();
      if (trimmedName.length < 2 || trimmedName.length > 120) {
        return res.status(400).json({ error: "Nama lengkap harus 2 sampai 120 karakter" });
      }
    }
    if (body.role !== undefined && !["mahasiswa", "admin"].includes(body.role)) {
      return res.status(400).json({ error: "Role harus mahasiswa atau admin" });
    }
    if (body.status !== undefined && !["active", "inactive"].includes(body.status)) {
      return res.status(400).json({ error: "Status harus active atau inactive" });
    }
    if (body.email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(body.email).trim())) {
      return res.status(400).json({ error: "Email tidak valid" });
    }
    if (body.semester !== undefined && body.semester !== null && body.semester !== "") {
      const semester = Number(body.semester);
      if (!Number.isInteger(semester) || semester < 1 || semester > 14) {
        return res.status(400).json({ error: "Semester harus angka 1 sampai 14" });
      }
    }
    let normalizedWhatsapp;
    if (Object.prototype.hasOwnProperty.call(body, "whatsapp_number")) {
      const whatsappCheck = normalizeWhatsapp(body.whatsapp_number);
      if (whatsappCheck.error) return res.status(400).json({ error: whatsappCheck.error });
      normalizedWhatsapp = whatsappCheck.value;
    }

    const allowed = {
      full_name: "full_name", email: "email", nim: "nim", program_study: "program_study",
      semester: "semester", faculty: "faculty", dormitory_name: "dormitory_name",
      room_number: "room_number", campus_location: "campus_location",
      whatsapp_number: "whatsapp_number", role: "role", status: "status",
    };
    const fields = Object.keys(allowed).filter((key) => Object.prototype.hasOwnProperty.call(body, key));
    if (!fields.length) return res.status(400).json({ error: "Tidak ada field yang diperbarui" });

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const existing = await client.query(
        `SELECT id, auth_user_id, email, full_name, status FROM pantrybook_data.app_users WHERE id = $1 FOR UPDATE`,
        [userId],
      );
      if (!existing.rows.length) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Pengguna tidak ditemukan" });
      }
      const prev = existing.rows[0];
      if (Object.prototype.hasOwnProperty.call(body, "email")) {
        const nextEmail = String(body.email).trim().toLowerCase();
        if (prev.auth_user_id && nextEmail !== String(prev.email).toLowerCase()) {
          await client.query("ROLLBACK");
          return res.status(409).json({ error: "Email akun yang sudah terhubung dengan autentikasi tidak dapat diubah." });
        }
      }
      const adminRes = await client.query("SELECT id FROM pantrybook_data.app_users WHERE auth_user_id = $1", [req.session.user.id]);
      const assignments = fields.map((key, index) => `${allowed[key]} = $${index + 1}`);
      const params = fields.map((key) => {
        if (key === "email") return String(body[key]).trim().toLowerCase();
        if (key === "semester") return body[key] === "" || body[key] == null ? null : Number(body[key]);
        if (key === "whatsapp_number") return normalizedWhatsapp;
        const val = body[key] == null ? "" : String(body[key]).trim();
        return val === "" ? null : val;
      });
      const result = await client.query(
        `UPDATE pantrybook_data.app_users
         SET ${assignments.join(", ")}, updated_at = now()
         WHERE id = $${fields.length + 1}
         RETURNING id, auth_user_id, full_name, email, nim, program_study, semester,
                   faculty, dormitory_name, room_number, campus_location, whatsapp_number,
                   role, status, created_at, updated_at`,
        [...params, userId],
      );
      const updated = result.rows[0];
      const adminId = adminRes.rows[0]?.id || null;
      await client.query(
        `INSERT INTO pantrybook_data.audit_logs (user_id, action, entity_type, entity_id, description)
         VALUES ($1, 'user.updated', 'app_user', $2, $3)`,
        [adminId, String(userId), `Admin memperbarui data pengguna ${updated.email}: ${fields.join(", ")}.`],
      );
      const statusOnly = fields.length === 1 && fields[0] === "status";
      await notifyUser(
        client,
        userId,
        null,
        statusOnly ? "user_status_changed" : "user_profile_updated",
        statusOnly
          ? (updated.status === "active" ? "Akun diaktifkan" : "Akun dinonaktifkan")
          : "Data profil diperbarui admin",
        statusOnly
          ? `Status akun PantryBook kamu telah diubah menjadi ${updated.status === "active" ? "Aktif" : "Tidak Aktif"}.`
          : "Admin PantryBook telah memperbarui data profil kamu. Buka Profil Saya untuk melihat detail terbaru.",
      );
      await client.query("COMMIT");
      if (updated.auth_user_id === req.session.user.id && updated.full_name) {
        req.session.user = { ...req.session.user, name: updated.full_name };
        await sessionOperation(req.session, "save");
      }
      return res.json({ user: updated });
    } catch (error) {
      await client.query("ROLLBACK");
      if (error.code === "23505") return res.status(409).json({ error: "Email sudah digunakan pengguna lain" });
      if (error.code === "23514") return res.status(400).json({ error: "Format data pengguna tidak valid (periksa semester/WhatsApp)" });
      throw error;
    } finally {
      client.release();
    }
  }));

  app.delete("/api/admin/users/:id", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(Number(req.params.id))) {
      return res.status(400).json({ error: "ID pengguna tidak valid" });
    }
    const userId = Number(req.params.id);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const target = await client.query(
        `SELECT id, auth_user_id, email, full_name FROM pantrybook_data.app_users WHERE id = $1 FOR UPDATE`,
        [userId],
      );
      if (!target.rows.length) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Pengguna tidak ditemukan" });
      }
      if (target.rows[0].auth_user_id === req.session.user.id) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Tidak dapat menghapus akun admin yang sedang digunakan" });
      }
      const deps = await client.query(
        `SELECT
           (SELECT COUNT(*)::int FROM pantrybook_data.bookings WHERE user_id = $1) AS bookings,
           (SELECT COUNT(*)::int FROM pantrybook_data.financial_transactions WHERE recorded_by = $1) AS finances,
           (SELECT COUNT(*)::int FROM pantrybook_data.booking_sop_submissions WHERE submitted_by = $1) AS submissions,
           (SELECT COUNT(*)::int FROM pantrybook_data.key_handover_logs WHERE handed_over_by = $1 OR received_by = $1 OR return_received_by = $1) AS key_logs`,
        [userId],
      );
      const d = deps.rows[0];
      if (d.bookings > 0 || d.finances > 0 || d.submissions > 0 || d.key_logs > 0) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: "Akun memiliki riwayat pemesanan/transaksi/audit sehingga tidak boleh dihapus permanen. Gunakan tombol Nonaktifkan.",
        });
      }
      const adminRes = await client.query("SELECT id FROM pantrybook_data.app_users WHERE auth_user_id = $1", [req.session.user.id]);
      await client.query("DELETE FROM pantrybook_data.app_users WHERE id = $1", [userId]);
      await client.query(
        `INSERT INTO pantrybook_data.audit_logs (user_id, action, entity_type, entity_id, description)
         VALUES ($1, 'user.deleted', 'app_user', $2, $3)`,
        [adminRes.rows[0]?.id || null, String(userId), `Akun ${target.rows[0].email} dihapus oleh admin.`],
      );
      await client.query("COMMIT");
      return res.json({ deleted: true, email: target.rows[0].email });
    } catch (error) {
      await client.query("ROLLBACK");
      if (error.code === "23503") {
        return res.status(409).json({ error: "Akun masih terhubung dengan data lain. Gunakan Nonaktifkan." });
      }
      throw error;
    } finally {
      client.release();
    }
  }));

  app.get("/api/admin/corrections", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), asyncRoute(async (_req, res) => {
    await requireDatabaseReady();
    const result = await pool.query(
      `SELECT c.id, c.request_text, c.status, c.admin_note, c.created_at, c.reviewed_at,
              u.id AS user_id, u.full_name, u.email, u.nim, u.program_study, u.semester,
              u.faculty, u.dormitory_name, u.room_number, u.whatsapp_number
       FROM pantrybook_data.profile_corrections c
       JOIN pantrybook_data.app_users u ON u.id = c.user_id
       ORDER BY c.created_at DESC`,
    );
    return res.json({ corrections: result.rows });
  }));

  app.post("/api/admin/corrections/:id/review", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(Number(req.params.id))) {
      return res.status(400).json({ error: "ID pengajuan tidak valid" });
    }
    const correctionId = Number(req.params.id);
    const status = req.body?.status;
    const adminNote = typeof req.body?.admin_note === "string" ? req.body.admin_note.trim() : "";
    // "resolved" means admin has already fixed the student's data via Pengelolaan Pengguna;
    // no automatic profile updates should be applied for resolved corrections.
    if (!["approved", "rejected", "resolved"].includes(status)) {
      return res.status(400).json({ error: "Keputusan harus disetujui, ditolak, atau diselesaikan" });
    }
    if (status === "rejected" && (adminNote.length < 3 || adminNote.length > 500)) {
      return res.status(400).json({ error: "Alasan penolakan wajib diisi (3–500 karakter)" });
    }
    if (adminNote.length > 500) {
      return res.status(400).json({ error: "Catatan admin maksimal 500 karakter" });
    }

    const updates = req.body?.profile_updates && typeof req.body.profile_updates === "object"
      ? req.body.profile_updates
      : null;
    if (updates && status === "approved") {
      if (updates.semester !== undefined && updates.semester !== null && updates.semester !== "") {
        const sem = Number(updates.semester);
        if (!Number.isInteger(sem) || sem < 1 || sem > 14) {
          return res.status(400).json({ error: "Semester harus angka 1 sampai 14" });
        }
      }
      if (updates.whatsapp_number !== undefined && updates.whatsapp_number !== null && updates.whatsapp_number !== "") {
        const wa = normalizeWhatsapp(updates.whatsapp_number);
        if (wa.error) return res.status(400).json({ error: wa.error });
        updates.whatsapp_number = wa.value;
      }
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const adminRes = await client.query("SELECT id FROM pantrybook_data.app_users WHERE auth_user_id = $1", [req.session.user.id]);
      const adminId = adminRes.rows[0]?.id || null;
      const existing = await client.query(
        `SELECT c.id, c.user_id, c.status, u.email
         FROM pantrybook_data.profile_corrections c
         JOIN pantrybook_data.app_users u ON u.id = c.user_id
         WHERE c.id = $1 FOR UPDATE OF c`,
        [correctionId],
      );
      if (!existing.rows.length) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Pengajuan koreksi tidak ditemukan" });
      }
      if (existing.rows[0].status !== "pending") {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Pengajuan koreksi ini sudah diproses" });
      }

      const updatedCorrection = await client.query(
        `UPDATE pantrybook_data.profile_corrections
         SET status = $1, admin_note = $2, reviewed_by = $3, reviewed_at = now()
         WHERE id = $4
         RETURNING id, status, admin_note, reviewed_at`,
        [status, adminNote || null, adminId, correctionId],
      );

      let updatedUser = null;
      if (status === "approved" && updates) {
        const allowedFields = [
          "full_name", "nim", "program_study", "semester", "faculty",
          "dormitory_name", "room_number", "campus_location", "whatsapp_number",
        ];
        const fields = allowedFields.filter((key) => Object.prototype.hasOwnProperty.call(updates, key));
        if (fields.length) {
          const assignments = fields.map((key, idx) => `${key} = $${idx + 1}`);
          const params = fields.map((key) => {
            if (key === "semester") return updates[key] === "" || updates[key] == null ? null : Number(updates[key]);
            const v = updates[key] == null ? "" : String(updates[key]).trim();
            return v === "" ? null : v;
          });
          const userRes = await client.query(
            `UPDATE pantrybook_data.app_users
             SET ${assignments.join(", ")}, updated_at = now()
             WHERE id = $${fields.length + 1}
             RETURNING id, full_name, email, nim, program_study, semester, faculty,
                       dormitory_name, room_number, campus_location, whatsapp_number`,
            [...params, existing.rows[0].user_id],
          );
          updatedUser = userRes.rows[0] || null;
        }
      }

      await client.query(
        `INSERT INTO pantrybook_data.audit_logs (user_id, action, entity_type, entity_id, description)
         VALUES ($1, $2, 'profile_correction', $3, $4)`,
        [
          adminId,
          `profile_correction.${status}`,
          String(correctionId),
          `Admin ${status === "resolved" ? "menandai sudah diperbaiki" : status === "approved" ? "menyetujui" : "menolak"} koreksi profil ${existing.rows[0].email}.`,
        ],
      );
      await notifyUser(
        client,
        existing.rows[0].user_id,
        null,
        status === "approved"
          ? "profile_correction_approved"
          : status === "rejected"
            ? "profile_correction_rejected"
            : "profile_correction_resolved",
        status === "approved"
          ? "Koreksi profil disetujui"
          : status === "rejected"
            ? "Koreksi profil ditolak"
            : "Koreksi profil telah ditandai sudah diperbaiki",
        status === "approved"
          ? `Pengajuan koreksi profil kamu telah disetujui.${adminNote ? ` Catatan: ${adminNote}` : ""}`
          : status === "rejected"
            ? `Pengajuan koreksi profil kamu ditolak. Alasan: ${adminNote}`
            : `Koreksi profil telah ditandai sudah diperbaiki. Data mahasiswa sudah diperbaiki melalui pengelolaan pengguna.`,
      );
      await client.query("COMMIT");
      return res.json({ correction: updatedCorrection.rows[0], user: updatedUser });
    } catch (error) {
      await client.query("ROLLBACK");
      if (error.code === "23514") return res.status(400).json({ error: "Format data profil tidak valid" });
      throw error;
    } finally {
      client.release();
    }
  }));

  app.delete("/api/admin/corrections/:id", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(Number(req.params.id))) {
      return res.status(400).json({ error: "ID pengajuan tidak valid" });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const adminRes = await client.query("SELECT id FROM pantrybook_data.app_users WHERE auth_user_id = $1", [req.session.user.id]);
      const deleted = await client.query(
        `DELETE FROM pantrybook_data.profile_corrections WHERE id = $1 RETURNING id, user_id`,
        [Number(req.params.id)],
      );
      if (!deleted.rows.length) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Pengajuan koreksi tidak ditemukan" });
      }
      await client.query(
        `INSERT INTO pantrybook_data.audit_logs (user_id, action, entity_type, entity_id, description)
         VALUES ($1, 'profile_correction.deleted', 'profile_correction', $2, $3)`,
        [adminRes.rows[0]?.id || null, String(req.params.id), `Admin menghapus pengajuan koreksi profil #${req.params.id}.`],
      );
      await client.query("COMMIT");
      return res.json({ deleted: true });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }));

  app.get("/admin/bookings", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), (_req, res) => {
    res.sendFile(path.join(ROOT, "views", "admin-bookings.html"));
  });

  app.get("/api/admin/bookings", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const allowedStatuses = new Set(["pending", "approved", "rejected", "cancelled", "completed"]);
    const status = req.query.status === undefined || req.query.status === "" || req.query.status === "all"
      ? null
      : req.query.status;
    if (status !== null && (typeof status !== "string" || !allowedStatuses.has(status))) {
      return res.status(400).json({ error: "Filter status tidak valid" });
    }

    const search = req.query.search === undefined ? "" : req.query.search;
    if (typeof search !== "string" || search.length > 100) {
      return res.status(400).json({ error: "Kata pencarian maksimal 100 karakter" });
    }
    const parsePositiveInteger = (value, fallback, maximum) => {
      if (value === undefined) return fallback;
      if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
      const parsed = Number(value);
      return Number.isSafeInteger(parsed) && parsed <= maximum ? parsed : null;
    };
    const page = parsePositiveInteger(req.query.page, 1, 1000000);
    const pageSize = parsePositiveInteger(req.query.pageSize, 10, 50);
    if (page === null || pageSize === null) {
      return res.status(400).json({ error: "Nomor halaman atau ukuran halaman tidak valid" });
    }

    const filterValues = [status, search.trim()];
    const whereClause = `b.deleted_at IS NULL
       AND ($1::text IS NULL OR b.status = $1)
       AND ($2::text = ''
         OR strpos(lower(COALESCE(u.full_name, '')), lower($2)) > 0
         OR strpos(lower(b.booking_code), lower($2)) > 0)`;
    const [bookingsResult, countResult, summaryResult] = await Promise.all([
      pool.query(
        `SELECT b.id, b.booking_code, b.booking_date::text AS booking_date,
                b.start_time::text AS start_time, b.end_time::text AS end_time,
                b.status, b.group_name, b.group_member_count,
                u.full_name AS student_name, u.nim, u.semester,
                p.name AS pantry_name
         FROM pantrybook_data.bookings b
         JOIN pantrybook_data.app_users u ON u.id = b.user_id
         JOIN pantrybook_data.pantry_locations p ON p.id = b.pantry_location_id
         WHERE ${whereClause}
         ORDER BY b.created_at DESC, b.id DESC
         LIMIT $3 OFFSET $4`,
        [...filterValues, pageSize, (page - 1) * pageSize],
      ),
      pool.query(
        `SELECT COUNT(*)::int AS total
         FROM pantrybook_data.bookings b
         JOIN pantrybook_data.app_users u ON u.id = b.user_id
         WHERE ${whereClause}`,
        filterValues,
      ),
      pool.query(
        `SELECT (COUNT(*) FILTER (WHERE status = 'pending'))::int AS pending,
                (COUNT(*) FILTER (WHERE status = 'approved'))::int AS approved
         FROM pantrybook_data.bookings
         WHERE deleted_at IS NULL`,
      ),
    ]);

    const total = Number(countResult.rows[0].total);
    return res.json({
      bookings: bookingsResult.rows.map((booking) => ({
        ...booking,
        session_label: sessionLabelForBooking(booking.start_time, booking.end_time),
      })),
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
      summary: {
        pending: Number(summaryResult.rows[0].pending),
        approved: Number(summaryResult.rows[0].approved),
      },
    });
  }));

  app.get("/api/admin/bookings/:id", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(Number(req.params.id))) {
      return res.status(400).json({ error: "ID pemesanan tidak valid" });
    }
    const result = await pool.query(
      `SELECT b.id, b.booking_code, b.booking_date::text AS booking_date,
              b.start_time::text AS start_time, b.end_time::text AS end_time,
              b.status, b.group_name, b.group_member_count, b.purpose, b.admin_note,
              b.created_at, u.full_name AS student_name, u.nim, u.semester,
              u.program_study, u.dormitory_name, u.room_number,
              p.name AS pantry_name, p.address AS pantry_address,
              s.stove_name, s.stove_number,
              COALESCE(
                (SELECT json_agg(
                   json_build_object(
                     'old_status', h.old_status,
                     'new_status', h.new_status,
                     'note', h.note,
                     'created_at', h.created_at,
                     'changed_by_name', COALESCE(changed_by.full_name, 'Admin')
                   ) ORDER BY h.created_at, h.id
                 )
                 FROM pantrybook_data.booking_status_history h
                 LEFT JOIN pantrybook_data.app_users changed_by ON changed_by.id = h.changed_by
                 WHERE h.booking_id = b.id),
                '[]'::json
              ) AS status_history
       FROM pantrybook_data.bookings b
       JOIN pantrybook_data.app_users u ON u.id = b.user_id
       JOIN pantrybook_data.pantry_locations p ON p.id = b.pantry_location_id
       JOIN pantrybook_data.stove_units s
         ON s.id = b.stove_id AND s.pantry_location_id = b.pantry_location_id
       WHERE b.id = $1 AND b.deleted_at IS NULL`,
      [Number(req.params.id)],
    );
    if (!result.rows.length) return res.status(404).json({ error: "Pemesanan tidak ditemukan" });
    return res.json({
      booking: {
        ...result.rows[0],
        session_label: sessionLabelForBooking(result.rows[0].start_time, result.rows[0].end_time),
      },
    });
  }));

  app.post("/api/admin/bookings/:id/status", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(Number(req.params.id))) {
      return res.status(400).json({ error: "ID pemesanan tidak valid" });
    }
    const targetStatus = req.body?.status;
    if (targetStatus !== "approved" && targetStatus !== "rejected") {
      return res.status(400).json({ error: "Status hanya dapat diubah menjadi disetujui atau ditolak" });
    }
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (targetStatus === "rejected" && (reason.length < 5 || reason.length > 500)) {
      return res.status(400).json({ error: "Alasan penolakan wajib diisi (5–500 karakter)" });
    }

    const client = await pool.connect();
    let transactionStarted = false;
    const rejectTransaction = async (statusCode, errorMessage) => {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return res.status(statusCode).json({ error: errorMessage });
    };
    try {
      await client.query("BEGIN");
      transactionStarted = true;
      const adminResult = await client.query(
        "SELECT id FROM pantrybook_data.app_users WHERE auth_user_id = $1",
        [req.session.user.id],
      );
      if (!adminResult.rows.length) {
        return await rejectTransaction(403, "Profil admin tidak ditemukan");
      }

      const bookingResult = await client.query(
        `SELECT b.id, b.user_id, b.booking_code, b.status, b.pantry_location_id, b.stove_id,
                b.booking_date::text AS booking_date, b.start_time, b.end_time,
                b.end_time > b.start_time AS valid_time,
                p.is_active AS pantry_active, s.is_active AS stove_active
         FROM pantrybook_data.bookings b
         JOIN pantrybook_data.pantry_locations p ON p.id = b.pantry_location_id
         JOIN pantrybook_data.stove_units s
           ON s.id = b.stove_id AND s.pantry_location_id = b.pantry_location_id
         WHERE b.id = $1
         FOR UPDATE OF b`,
        [Number(req.params.id)],
      );
      if (!bookingResult.rows.length) {
        return await rejectTransaction(404, "Pemesanan tidak ditemukan");
      }
      const booking = bookingResult.rows[0];
      if (booking.status !== "pending") {
        return await rejectTransaction(409, "Pemesanan ini sudah diproses dan tidak dapat diubah kembali");
      }

      if (targetStatus === "approved") {
        if (!booking.valid_time) {
          return await rejectTransaction(409, "Rentang waktu pemesanan tidak valid");
        }
        const h1Check = await client.query(
          `SELECT $1::date >= ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date + 1) AS eligible`,
          [booking.booking_date],
        );
        if (!h1Check.rows[0].eligible) {
          return await rejectTransaction(409, "Pemesanan harus tetap memenuhi aturan penggunaan minimal H-1");
        }
        if (!booking.pantry_active || !booking.stove_active) {
          return await rejectTransaction(409, "Lokasi pantry atau kompor sudah tidak aktif");
        }

        await client.query(
          `SELECT pg_advisory_xact_lock(
             hashtextextended($1::text || ':' || $2::text, 0)
           )`,
          [booking.pantry_location_id, booking.booking_date],
        );
        const availability = await client.query(
          `SELECT EXISTS (
             SELECT 1
             FROM pantrybook_data.bookings other
             WHERE other.id <> $1
               AND other.status IN ('pending', 'approved')
               AND other.pantry_location_id = $2
               AND other.stove_id = $3
               AND other.booking_date = $4
               AND other.start_time < $6
               AND other.end_time > $5
           ) AS stove_conflict,
           (
             SELECT COUNT(*)::int
             FROM pantrybook_data.bookings other
             WHERE other.id <> $1
               AND other.status IN ('pending', 'approved')
               AND other.pantry_location_id = $2
               AND other.booking_date = $4
               AND other.start_time < $6
               AND other.end_time > $5
           ) AS location_overlap_count`,
          [
            booking.id,
            booking.pantry_location_id,
            booking.stove_id,
            booking.booking_date,
            booking.start_time,
            booking.end_time,
          ],
        );
        if (availability.rows[0].stove_conflict) {
          return await rejectTransaction(409, "Kompor sudah memiliki pemesanan aktif pada waktu tersebut");
        }
        if (availability.rows[0].location_overlap_count >= 2) {
          return await rejectTransaction(409, "Kapasitas dua kelompok pada lokasi tersebut sudah penuh");
        }
        try {
          const allocatedKey = await allocateKeyForBooking(client, booking, adminResult.rows[0].id);
          await client.query(
            `INSERT INTO pantrybook_data.audit_logs
               (user_id, action, entity_type, entity_id, description)
             VALUES ($1, 'key_inventory.allocated', 'booking', $2, $3)`,
            [adminResult.rows[0].id, String(booking.id), `Kunci ${allocatedKey.key_code} dialokasikan ke ${booking.booking_code}.`],
          );
          await client.query(
            `INSERT INTO pantrybook_data.user_notifications
               (user_id, booking_id, notification_type, title, message)
             VALUES ($1, $2, 'key_ready', 'Kunci siap diambil', $3)`,
            [booking.user_id, booking.id, `Kunci ${allocatedKey.key_code} sudah dialokasikan untuk ${booking.booking_code}.`],
          );
        } catch (error) {
          if (error instanceof KeyActionError) return await rejectTransaction(error.status, error.message);
          throw error;
        }
      }

      const updatedBooking = await client.query(
        `UPDATE pantrybook_data.bookings
         SET status = $1,
             status_changed_by = $2,
             admin_note = CASE WHEN $1 = 'rejected' THEN $3 ELSE admin_note END,
             updated_at = now()
         WHERE id = $4 AND status = 'pending'
         RETURNING id, booking_code, status, admin_note`,
        [targetStatus, adminResult.rows[0].id, targetStatus === "rejected" ? reason : null, Number(req.params.id)],
      );
      if (!updatedBooking.rows.length) {
        return await rejectTransaction(409, "Pemesanan telah diproses oleh admin lain");
      }
      const notificationMessage = targetStatus === "approved"
        ? `Pemesanan ${updatedBooking.rows[0].booking_code} telah disetujui admin.`
        : `Pemesanan ${updatedBooking.rows[0].booking_code} ditolak. Alasan: ${reason}`;
      await client.query(
        `INSERT INTO pantrybook_data.user_notifications
          (user_id, booking_id, notification_type, title, message)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          booking.user_id,
          booking.id,
          targetStatus === "approved" ? "booking_approved" : "booking_rejected",
          targetStatus === "approved" ? "Pemesanan disetujui" : "Pemesanan ditolak",
          notificationMessage,
        ],
      );
      await client.query("COMMIT");
      transactionStarted = false;
      return res.json({ booking: updatedBooking.rows[0] });
    } catch (error) {
      if (transactionStarted) {
        await client.query("ROLLBACK");
        transactionStarted = false;
      }
      if (targetStatus === "approved" && ["P0001", "23P01", "23514"].includes(error.code)) {
        return res.status(409).json({ error: "Jadwal atau kapasitas berubah; pemesanan tidak dapat disetujui" });
      }
      throw error;
    } finally {
      client.release();
    }
  }));

  app.delete("/api/admin/bookings/:id", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(Number(req.params.id))) {
      return res.status(400).json({ error: "ID pemesanan tidak valid" });
    }
    const bookingId = Number(req.params.id);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const adminRes = await client.query("SELECT id FROM pantrybook_data.app_users WHERE auth_user_id = $1", [req.session.user.id]);
      const adminId = adminRes.rows[0]?.id || null;
      const bookingRes = await client.query(
        `SELECT id, booking_code, status, deleted_at FROM pantrybook_data.bookings WHERE id = $1 FOR UPDATE`,
        [bookingId],
      );
      if (!bookingRes.rows.length || bookingRes.rows[0].deleted_at) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Pemesanan tidak ditemukan" });
      }
      const booking = bookingRes.rows[0];
      const activeKey = await client.query(
        `SELECT status FROM pantrybook_data.booking_key_allocations WHERE booking_id = $1 FOR UPDATE`,
        [bookingId],
      );
      if (activeKey.rows.length && ["borrowed", "return_pending"].includes(activeKey.rows[0].status)) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Pemesanan tidak dapat dihapus karena kunci masih dipinjam atau menunggu verifikasi pengembalian." });
      }
      if (activeKey.rows.length && activeKey.rows[0].status === "reserved") {
        await client.query(
          `UPDATE pantrybook_data.booking_key_allocations
           SET status = 'released', resolved_by = $1, resolved_at = now(), notes = 'Dilepas saat pemesanan dihapus admin'
           WHERE booking_id = $2 AND status = 'reserved'`,
          [adminId, bookingId],
        );
      }
      await client.query(
        `UPDATE pantrybook_data.bookings
         SET deleted_at = now(), deleted_by = $1, updated_at = now()
         WHERE id = $2`,
        [adminId, bookingId],
      );
      await client.query(
        `INSERT INTO pantrybook_data.audit_logs (user_id, action, entity_type, entity_id, description)
         VALUES ($1, 'booking.deleted', 'booking', $2, $3)`,
        [adminId, String(bookingId), `Pemesanan ${booking.booking_code} (status: ${booking.status}) diarsipkan/dihapus oleh admin.`],
      );
      await client.query("COMMIT");
      return res.json({ deleted: true, bookingCode: booking.booking_code });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }));

  registerFinancialTransactionRoutes(app, {
    pool,
    requireDatabaseReady,
    authenticateAdmin: authenticate(supabaseForRequest, config, pool),
    requireAdmin: requireRole(ROLES.ADMIN),
    viewPath: path.join(ROOT, "views", "admin-finance.html"),
  });

  registerAdminReportRoutes(app, {
    pool,
    requireDatabaseReady,
    authenticateAdmin: authenticate(supabaseForRequest, config, pool),
    requireAdmin: requireRole(ROLES.ADMIN),
    viewPath: path.join(ROOT, "views", "admin-reports.html"),
  });

  registerKeyHandoverRoutes(app, {
    pool,
    requireDatabaseReady,
    authenticateAdmin: authenticate(supabaseForRequest, config, pool),
    requireAdmin: requireRole(ROLES.ADMIN),
    viewPath: path.join(ROOT, "views", "admin-keys.html"),
  });

  registerAdminDashboardRoutes(app, {
    pool,
    requireDatabaseReady,
    authenticateAdmin: authenticate(supabaseForRequest, config, pool),
    requireAdmin: requireRole(ROLES.ADMIN),
    dashboardViewPath: path.join(ROOT, "views", "admin-dashboard.html"),
    operationalViewPath: path.join(ROOT, "views", "admin.html"),
  });

  app.get("/admin/profile", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), (_req, res) => {
    res.sendFile(path.join(ROOT, "views", "admin-profile.html"));
  });

  app.get("/admin/schedule", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), (_req, res) => {
    res.sendFile(path.join(ROOT, "views", "admin-schedule.html"));
  });

  app.get("/api/schedule", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.STUDENT), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const rangeRequested = req.query.from !== undefined || req.query.to !== undefined;
    const date = req.query.date === undefined && !rangeRequested ? todayInJakarta() : parseJakartaDate(req.query.date);
    let from = date;
    let to = date;
    if (rangeRequested) {
      from = parseJakartaDate(req.query.from);
      to = parseJakartaDate(req.query.to);
      if (!from || !to || from > to) {
        return res.status(400).json({ error: "Rentang tanggal harus valid dan berurutan" });
      }
      if ((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 > 30) {
        return res.status(400).json({ error: "Rentang kalender maksimal 31 hari" });
      }
    } else if (!date) {
      return res.status(400).json({ error: "Tanggal harus berformat YYYY-MM-DD dan valid" });
    }

    const result = await pool.query(
      `WITH dates AS (
         SELECT generate_series($1::date, $2::date, interval '1 day')::date AS booking_date
       ), cooking_sessions AS (
         SELECT *
         FROM jsonb_to_recordset($3::jsonb) AS session_config(
           code text, label text, start_time text, end_time text, sort_order integer
         )
       )
       SELECT d.booking_date::text AS schedule_date,
              p.id AS location_id, p.name AS location_name, p.is_active, p.address,
              (COUNT(DISTINCT su.id) FILTER (WHERE su.is_active))::int AS active_stove_count,
              (COUNT(DISTINCT su.id) FILTER (
                WHERE su.is_active AND NOT EXISTS (
                  SELECT 1 FROM pantrybook_data.bookings reserved
                  WHERE reserved.pantry_location_id = p.id
                    AND reserved.stove_id = su.id
                    AND reserved.booking_date = d.booking_date
                    AND reserved.status IN ('pending', 'approved')
                    AND reserved.deleted_at IS NULL
                )
              ))::int AS available_stove_count,
              cs.code AS session_code, cs.label AS session_label,
              cs.start_time, cs.end_time, cs.sort_order,
              (COUNT(DISTINCT lower(btrim(b.group_name)))
                FILTER (WHERE b.id IS NOT NULL))::int AS occupied_groups
       FROM dates d
       CROSS JOIN pantrybook_data.pantry_locations p
       CROSS JOIN cooking_sessions cs
       LEFT JOIN pantrybook_data.stove_units su
         ON su.pantry_location_id = p.id
       LEFT JOIN pantrybook_data.bookings b
         ON b.pantry_location_id = p.id
        AND b.booking_date = d.booking_date
        AND b.status IN ('pending', 'approved')
        AND b.deleted_at IS NULL
        AND b.start_time < cs.end_time::time
        AND b.end_time > cs.start_time::time
       WHERE p.name = ANY($4::text[])
       GROUP BY d.booking_date, p.id, cs.code, cs.label, cs.start_time, cs.end_time, cs.sort_order
       ORDER BY d.booking_date, p.name, cs.sort_order`,
      [
        from,
        to,
        JSON.stringify(COOKING_SESSIONS.map((session) => ({
          code: session.code,
          label: session.label,
          start_time: session.startTime,
          end_time: session.endTime,
          sort_order: session.sortOrder,
        }))),
        SESSION_LOCATIONS,
      ],
    );

    const days = new Map();
    for (const row of result.rows) {
      if (!days.has(row.schedule_date)) days.set(row.schedule_date, new Map());
      const locations = days.get(row.schedule_date);
      if (!locations.has(row.location_id)) {
        locations.set(row.location_id, {
          id: row.location_id,
          name: row.location_name,
          is_active: row.is_active,
          address: row.address,
          active_stove_count: Number(row.active_stove_count),
          available_stove_count: Number(row.available_stove_count),
          simultaneous_group_capacity: Math.min(2, Number(row.active_stove_count)),
          sessions: [],
        });
      }
      const location = locations.get(row.location_id);
      locations.get(row.location_id).sessions.push({
        code: row.session_code,
        label: row.session_label,
        start_time: row.start_time,
        end_time: row.end_time,
        ...capacityForGroups(row.occupied_groups, Math.min(2, Number(row.available_stove_count) + Number(row.occupied_groups))),
      });
    }
    const formatDay = (key, locations) => ({ date: key, locations: [...locations.values()] });
    if (!rangeRequested) return res.json({ date, locations: [...(days.get(date)?.values() || [])] });

    const calendarDays = [];
    for (let current = Date.parse(`${from}T00:00:00Z`); current <= Date.parse(`${to}T00:00:00Z`); current += 86_400_000) {
      const key = new Date(current).toISOString().slice(0, 10);
      calendarDays.push(formatDay(key, days.get(key) || new Map()));
    }
    return res.json({ from, to, days: calendarDays });
  }));

  app.get("/api/admin/schedule", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const date = req.query.date === undefined ? todayInJakarta() : parseJakartaDate(req.query.date);
    if (!date) return res.status(400).json({ error: "Tanggal harus berformat YYYY-MM-DD dan valid" });

    const result = await pool.query(
      `WITH cooking_sessions AS (
         SELECT *
         FROM jsonb_to_recordset($2::jsonb) AS session_config(
           code text, label text, start_time text, end_time text, sort_order integer
         )
       )
       SELECT p.id AS location_id, p.name AS location_name, p.is_active,
              (COUNT(DISTINCT su.id) FILTER (WHERE su.is_active))::int AS active_stove_count,
              cs.code AS session_code, cs.label AS session_label,
              cs.start_time, cs.end_time, cs.sort_order,
              (COUNT(DISTINCT lower(btrim(b.group_name)))
                FILTER (WHERE b.id IS NOT NULL))::int AS occupied_groups
       FROM pantrybook_data.pantry_locations p
       CROSS JOIN cooking_sessions cs
       LEFT JOIN pantrybook_data.stove_units su
         ON su.pantry_location_id = p.id
       LEFT JOIN pantrybook_data.bookings b
         ON b.pantry_location_id = p.id
        AND b.booking_date = $1::date
        AND b.status IN ('pending', 'approved')
        AND b.start_time < cs.end_time::time
        AND b.end_time > cs.start_time::time
       WHERE p.name = ANY($3::text[])
       GROUP BY p.id, cs.code, cs.label, cs.start_time, cs.end_time, cs.sort_order
       ORDER BY p.name, cs.sort_order`,
      [
        date,
        JSON.stringify(COOKING_SESSIONS.map((session) => ({
          code: session.code,
          label: session.label,
          start_time: session.startTime,
          end_time: session.endTime,
          sort_order: session.sortOrder,
        }))),
        SESSION_LOCATIONS,
      ],
    );

    const locations = new Map();
    for (const row of result.rows) {
      if (!locations.has(row.location_id)) {
        locations.set(row.location_id, {
          id: row.location_id,
          name: row.location_name,
          is_active: row.is_active,
          active_stove_count: Number(row.active_stove_count),
          simultaneous_group_capacity: 2,
          sessions: [],
        });
      }
      const capacity = capacityForGroups(row.occupied_groups);
      locations.get(row.location_id).sessions.push({
        code: row.session_code,
        label: row.session_label,
        start_time: row.start_time,
        end_time: row.end_time,
        ...capacity,
      });
    }

    return res.json({ date, locations: [...locations.values()] });
  }));

  app.get("/api/admin/profile", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const result = await pool.query(
      `SELECT whatsapp_number, profile_photo, profile_photo_path
       FROM pantrybook_data.app_users
       WHERE auth_user_id = $1`,
      [req.session.user.id],
    );
    if (!result.rows.length) return res.status(404).json({ error: "Profil admin tidak ditemukan" });
    const profile = {
      name: req.session.user.name,
      email: req.session.user.email,
      role: req.session.user.role,
      status: "active",
      whatsapp_number: result.rows[0].whatsapp_number,
      unit: null,
      profile_photo_url: result.rows[0].profile_photo || null,
    };
    if (result.rows[0].profile_photo_path) {
      const supabase = supabaseForRequest(req);
      const { data, error } = await supabase.storage
        .from("profile-photos")
        .createSignedUrl(result.rows[0].profile_photo_path, 3600);
      if (!error && data?.signedUrl) profile.profile_photo_url = data.signedUrl;
    }
    return res.json({ profile });
  }));

  app.put("/api/admin/profile", authenticate(supabaseForRequest, config, pool), requireRole(ROLES.ADMIN), asyncRoute(async (req, res) => {
    await requireDatabaseReady();
    const body = req.body || {};
    const keys = Object.keys(body);
    if (keys.some((key) => key !== "whatsapp_number") || !keys.includes("whatsapp_number")) {
      return res.status(400).json({ error: "Hanya nomor kontak operasional yang dapat diperbarui" });
    }
    const normalized = String(body.whatsapp_number).trim();
    const digits = normalized.replace(/\D/g, "");
    if ((!/^(?:[0+])[0-9+ -]{7,18}[0-9]$/.test(normalized) && !/^[0-9]{10,15}$/.test(digits)) ||
        digits.length < 10 || digits.length > 15) {
      return res.status(400).json({ error: "Nomor kontak harus valid dan terdiri dari 10 sampai 15 digit" });
    }
    const result = await pool.query(
      `UPDATE pantrybook_data.app_users
       SET whatsapp_number = $1, updated_at = now()
       WHERE auth_user_id = $2
       RETURNING whatsapp_number`,
      [digits, req.session.user.id],
    );
    if (!result.rows.length) return res.status(404).json({ error: "Profil admin tidak ditemukan" });
    return res.json({ profile: { whatsapp_number: result.rows[0].whatsapp_number } });
  }));

  app.post(
    "/api/admin/profile/photo",
    authenticate(supabaseForRequest, config, pool),
    requireRole(ROLES.ADMIN),
    profilePhotoUploadMiddleware,
    createOwnProfilePhotoHandler(pool, supabaseForRequest, requireDatabaseReady),
  );

  app.use((req, res) => {
  console.error(
    `[404 NOT FOUND] ${req.method} ${req.originalUrl}`
  );

  res.status(404).json({
    success: false,
    error: "Endpoint tidak ditemukan.",
    method: req.method,
    path: req.originalUrl
  });
});
  
app.use((error, req, res, next) => {
  console.error("\n========== REQUEST ERROR ==========");
  console.error("Method:", req.method);
  console.error("URL:", req.originalUrl);
  console.error("Code:", error.code || "—");
  console.error("Message:", error.message);
  if (error.detail) console.error("Detail:", error.detail);
  console.error("Stack:", error.stack || error);
  console.error("===================================\n");

  if (res.headersSent) return next(error);

  return res.status(error.status === 503 ? 503 : 500).json({
    error: error.status === 503
      ? "Service temporarily unavailable"
      : error.code === "42703"
        ? "Skema database belum diperbarui. Jalankan migrasi: node src/db/migrate.js up"
        : "Internal server error",
  });
});


  return app;
}

async function resolveCurrentUser(req, supabaseForRequest, config, pool) {
  if (!req.session.user) return null;

  const supabase = supabaseForRequest(req);
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw new Error("Supabase session could not be read");
  if (!sessionData.session) return null;

  const expiresAt = sessionData.session.expires_at;
  if (expiresAt && expiresAt <= Math.floor(Date.now() / 1000) + 60) {
    const { error: refreshError } = await supabase.auth.refreshSession();
    if (refreshError) {
      if (refreshError.status === 400 || refreshError.status === 401) return null;
      throw new Error("Supabase session could not be refreshed");
    }
  }

  const { data, error } = await supabase.auth.getUser();
  if (error) {
    if (error.status === 400 || error.status === 401) return null;
    throw new Error("Supabase user could not be verified");
  }

  const user = data.user;
  const email = user?.email?.trim().toLowerCase();
  if (!user?.id || user.id !== req.session.user.id || !email || !user.email_confirmed_at) {
    return null;
  }

  req.session.user = {
    id: user.id,
    email,
    name: req.session.user.name,
    role: req.session.user.role,
  };
  const syncedName = await syncAppUser(pool, user, email);
  req.session.user = {
    id: user.id,
    email,
    name: syncedName || email,
    role: roleForEmail(email, parseAdminEmails(config.adminEmails)),
  };
  return req.session.user;
}

async function syncAppUser(pool, user, email) {
  const rawFullName = user.user_metadata?.full_name
    || user.user_metadata?.name
    || null;
  const fullName = typeof rawFullName === "string" ? rawFullName.trim() || null : null;
  const rawProfilePhoto = user.user_metadata?.avatar_url
    || user.user_metadata?.picture
    || null;
  const profilePhoto = typeof rawProfilePhoto === "string" ? rawProfilePhoto.trim() || null : null;

  const linked = await pool.query(
    `UPDATE pantrybook_data.app_users
     SET auth_user_id = $1,
         email = $2,
         full_name = COALESCE(NULLIF(btrim(full_name), ''), $3),
         profile_photo = COALESCE(NULLIF(btrim(profile_photo), ''), $4),
         updated_at = now()
     WHERE lower(email) = lower($2) AND auth_user_id IS NULL
     RETURNING full_name`,
    [user.id, email, fullName, profilePhoto],
  );
  if (linked?.rows?.length) {
    return linked.rows[0].full_name || fullName || null;
  }

  await pool.query(
    `INSERT INTO pantrybook_data.app_users
      (auth_user_id, email, full_name, profile_photo)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (auth_user_id) DO UPDATE
     SET email = EXCLUDED.email,
         full_name = COALESCE(NULLIF(btrim(app_users.full_name), ''), EXCLUDED.full_name),
         profile_photo = COALESCE(EXCLUDED.profile_photo, app_users.profile_photo),
         updated_at = now()
     WHERE app_users.email IS DISTINCT FROM EXCLUDED.email
        OR (NULLIF(btrim(app_users.full_name), '') IS NULL AND EXCLUDED.full_name IS NOT NULL)
        OR (EXCLUDED.profile_photo IS NOT NULL AND app_users.profile_photo IS DISTINCT FROM EXCLUDED.profile_photo)`,
    [user.id, email, fullName, profilePhoto],
  );

  const existing = await pool.query(
    "SELECT full_name FROM pantrybook_data.app_users WHERE auth_user_id = $1",
    [user.id],
  );
  return existing?.rows?.[0]?.full_name || fullName || null;
}

function authenticate(supabaseForRequest, config, pool) {
  return asyncRoute(async (req, res, next) => {
    const user = await resolveCurrentUser(req, supabaseForRequest, config, pool);
    if (!user) {
      const acceptsHtml = (req.get("accept") || "")
        .split(",")
        .some((type) => type.trim().startsWith("text/html"));
      if (req.method === "GET" && !req.path.startsWith("/api/") && acceptsHtml) {
        return res.redirect("/");
      }
      return res.status(401).json({ error: "Authentication required" });
    }
    return next();
  });
}

module.exports = { authenticate, createApp, resolveCurrentUser, syncAppUser };
