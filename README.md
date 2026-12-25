# PantryBook UNIDA

PantryBook uses Supabase Auth for Google OAuth and email/password sign-in, a Supabase PostgreSQL connection for server-side sessions, and server-enforced role checks. It is an Express application; do not open `index.html` directly from disk.

## Local setup

Requirements: Node.js 22 and a Supabase project.

1. Copy `.env.example` to `.env`.
2. Create a Supabase project and enable **Authentication → Providers → Google** and **Email**. Create or invite email/password accounts through the trusted Supabase account administration process; PantryBook does not provide public registration. Require confirmed email addresses.
3. Add `http://localhost:3000/auth/callback` to Supabase **Authentication → URL Configuration → Redirect URLs**. In Google Cloud Console, allow the Supabase callback `https://<project-ref>.supabase.co/auth/v1/callback`.
4. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_DB_URL` in `.env`. Use the session-pooler connection string from Supabase **Connect** for `SUPABASE_DB_URL`; keep the database password private. PostgreSQL TLS is always verified against `supabase-prod-ca.crt`; keep `SUPABASE_DB_SSL=true`.
5. Add verified Google account email addresses that should receive admin access to the server environment variable `ADMIN_EMAILS`, separated by commas (for example, `ADMIN_EMAILS=admin1@example.org,admin2@example.org`). Keep this setting private; do not commit real addresses or credentials. All other verified Google accounts receive the `mahasiswa` role. Changing or removing an address takes effect after restarting/redeploying the server; protected requests revalidate the role against the server configuration.
6. Generate a random `SESSION_SECRET` with `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"`.
7. Run `npm ci`, `npm test`, and `npm start`; open `http://localhost:3000`.

Google OAuth is handled by Supabase Auth with a PKCE authorization-code exchange. Email/password sign-in is submitted to an origin-checked, rate-limited Express endpoint and verified by Supabase Auth; the application does not store passwords. Supabase tokens and the PKCE verifier are stored in the server-side PostgreSQL session, not browser `localStorage`. The server validates the user with Supabase Auth on protected requests. Session cookies are HTTP-only, SameSite, secure in production, and rotated after login. Session rows live in a private PostgreSQL schema, outside Supabase's exposed API schema, with access revoked for `anon` and `authenticated`. The app does not use a Supabase service-role key.

## Database migrations

Operational database changes are managed separately from Express session storage. Migration metadata and operational tables belong in the private `pantrybook_data` schema; the existing `pantrybook_private.sessions` table is not managed by this migration runner.

Add a paired SQL file for each change under `src/db/migrations/`, using a unique ordered name such as `0001_create_pantry_locations.up.sql` and `0001_create_pantry_locations.down.sql`. Review both files before applying them. Migrations run in individual PostgreSQL transactions and are recorded in `pantrybook_data.schema_migrations`; no migrations run automatically during application startup.

With the database environment variables configured in `.env`, run `npm run db:migrate` to apply pending migrations or `npm run db:rollback` to reverse only the most recently applied migration. Rollback SQL is explicit and must be reviewed for data loss before use. The `0001` migration creates the operational tables and `0002` is an idempotent seed for the two locations, four stoves, and five SOP items. Migration `0007` adds an optional pantry-location reference to financial transactions; it does not rewrite or remove existing transaction records. Do not use a production database for migration tests. The HTTP server starts independently of PostgreSQL initialization; `/healthz` reports `503` until both the database and PostgreSQL session store are ready.

## Testing

Run `npm test` with Node.js 22 to execute the built-in `node:test` suite. Current tests cover authorization, configuration, Supabase auth/session behavior, and migration-file validation. As operational features are added, keep unit/business-rule tests separate from integration and HTTP/API tests; integration tests must use an isolated non-production database and environment. The test runner discovers `.test.js` files recursively, so existing test files do not need to be moved.

## Application modules

Domain-specific backend modules are intended to live under `src/modules/`, separate from authentication and shared server configuration. See [src/modules/README.md](src/modules/README.md) for the proposed module boundaries and route/service/repository pattern.

## Render deployment

`render.yaml` defines a Render Node web service and generates a session secret. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_DB_URL`, and `ADMIN_EMAILS` in the Render service environment. Use the Supabase session-pooler URL and keep `SUPABASE_DB_SSL=true`. Do not commit credentials or `.env`.

Set the Supabase **Site URL** to the Render host and add `https://<your-render-host>/auth/callback` to Supabase **Redirect URLs**. Add the Supabase Auth callback `https://<project-ref>.supabase.co/auth/v1/callback` as an authorized redirect URI in Google Cloud Console.

For CI/CD, push this folder to a GitHub repository with the default branch named `main`. Create a Render deploy hook and save its URL in GitHub Actions as the `RENDER_DEPLOY_HOOK` secret. Pull requests run tests and a production dependency audit. Pushes to `main` trigger Render deployment only after CI passes.

Render hosting may incur charges according to the selected plan. The project folder currently has no Git repository/remote; CI/CD will run after it is pushed to GitHub and provider settings are configured.

## Authorization routes

- `GET /dashboard` and `GET /api/student` require the `mahasiswa` role.
- `GET /admin` and `GET /api/admin` require the `admin` role.
- `GET /admin/bookings` requires the `admin` role. Its APIs are `GET /api/admin/bookings?search=&status=&page=&pageSize=`, `GET /api/admin/bookings/:id`, and `POST /api/admin/bookings/:id/status` with `status` (`approved` or `rejected`) and a required rejection `reason`. Review decisions are transactionally applied; the existing database trigger records status history and schedule constraints revalidate approvals.
- `GET /admin/schedule` and `GET /api/admin/schedule` require the `admin` role. The API reads active pantry locations, active stove units, and pending/approved bookings from PostgreSQL; it counts distinct group names overlapping each configured session.
- `GET /admin/finance` and all `/api/admin/finance` routes require the `admin` role. `GET /api/admin/finance?period=today|week|month|custom&from=&to=&page=` reads transactions and summary data; weeks run Monday–Sunday in Asia/Jakarta, cash balance is lifetime inflow minus outflow, and the other summary cards follow the selected filter. `POST /api/admin/finance/transactions` records a positive-amount donation or expense and an audit log entry in one transaction. `GET /api/admin/finance/export.csv` downloads the selected period as UTF-8 CSV using Indonesian Excel delimiters. Financial records are not created automatically from bookings; infaq is voluntary and no student fee is assessed.
- `GET /admin/reports` and both `/api/admin/reports` routes require the `admin` role. `GET /api/admin/reports?period=month|previous-month|year|custom&from=&to=` aggregates bookings, SOP checklist completion, location distribution, and financial transactions from PostgreSQL; all dates use Asia/Jakarta. `month` covers the current calendar month, `previous-month` the complete prior month, and `year` January 1 through today; custom bounds are inclusive. A valid reservation is one current booking row with `approved` or `completed` status, counted once by booking date. Cancellations are reported separately; pending and rejected bookings are excluded. SOP completion requires every currently active checklist template to be marked complete for a `completed` booking. The closing cash balance includes all inflow and outflow transactions through the selected period's end date. `GET /api/admin/reports/export.csv` downloads the same report summary as UTF-8 CSV for Excel; PDF generation and automatic report archiving are not configured.
- `GET /admin/keys` and all `/api/admin/keys` routes require the `admin` role. `GET /api/admin/keys?date=&search=&locationId=&page=&pageSize=` lists approved/completed bookings on the selected Asia/Jakarta date plus keys that remain borrowed from earlier dates. Pickup has no booking-date or session-time restriction: it requires an approved booking with a reserved allocation and no prior handover log, then locks the booking, allocation, and the matching pantry key in one transaction. `POST /api/admin/keys/:bookingId/pickup` requires `{ "verified": true }`; `POST /api/admin/keys/:bookingId/return` requires all four boolean checklist fields (`key_received`, `stove_off`, `sink_clean`, and `trash_disposed`) set to `true`. Existing `key_handover_logs` fields store the student/admin identities, handover/return timestamps, condition, and JSON checklist/late-minute notes; `audit_logs` records each action in the same transaction. No migration is required. Late returns are measured from session end plus ten minutes and flagged for follow-up; no automatic fine is created.
- `GET /api/me` requires an authenticated Supabase session.
- `POST /auth/logout` requires an authenticated same-origin request.

Roles are assigned server-side from `ADMIN_EMAILS`; values supplied by the browser or Google user metadata are never used as roles. Academic and dormitory data must come from official SIAKAD/SIKAP APIs when available. Until those integrations exist, admin-managed values remain explicitly marked as pending/manual and are never presented as synchronized. The student-only `/booking/new` route presents a guided booking form, but confirmation is currently a frontend preview and does not create or modify a booking.

The admin schedule starts with four Asia/Jakarta cooking sessions configured in `src/schedule.js`; these are application configuration, not database records. The date filter accepts `YYYY-MM-DD`, defaults to the current date in Asia/Jakarta, and does not alter bookings. Capacity is shown as two simultaneous groups, while occupied groups are deduplicated by normalized group name; cancelled, rejected, and completed bookings are excluded.

Financial transactions use the existing `financial_transactions` table (`donation`/`expense`, amount, date, category, description, and admin recorder). The optional location reference is added by migration `0007` so older records remain valid and continue appearing with “Lokasi pantry tidak dicatat.” Corrections are append-only: record a balancing entry in the “Koreksi Transaksi” category and identify the original transaction in its description; the original row is not deleted. Receipt uploads and automatic reconciliation with the treasurer are not configured, so the UI does not claim either feature is available.

Reports use the existing bookings, pantry locations, SOP templates/checks, and financial transaction tables; no additional migration is needed. Booking status is read from the current `bookings.status` value instead of joining status history into aggregate counts, which would multiply booking rows. SOP checks are compared with templates active when the report runs; the database does not keep historical template versions, so older sessions can be marked incomplete if current templates have since changed. Report output is generated on demand and is not automatically printed, verified by the treasurer, or archived.

Key handover uses the existing `key_handover_logs` table and the API enforces a single pickup lifecycle per booking. Checklist results and late minutes are appended as structured JSON in its existing `notes` field because the schema has no dedicated checklist columns; the original pickup note is preserved. Pickup/return admin IDs are recorded in the existing identity columns and each action adds an `audit_logs` record. There is no configured fine amount or automated sanction process; overdue returns are only flagged for staff follow-up.

There is no public admin registration flow. To add or replace an administrator, update `ADMIN_EMAILS` in the server environment (local `.env` for development or the hosting provider's environment settings), then restart/redeploy the service. The Google account must use that verified email. Never grant admin access through browser fields, user metadata, or direct public registration.
