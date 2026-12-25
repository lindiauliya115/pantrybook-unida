ALTER TABLE pantrybook_data.app_users
  ADD COLUMN IF NOT EXISTS role text,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'inactive';

ALTER TABLE pantrybook_data.app_users
  DROP CONSTRAINT IF EXISTS app_users_role_check,
  DROP CONSTRAINT IF EXISTS app_users_status_check;

ALTER TABLE pantrybook_data.app_users
  ADD CONSTRAINT app_users_role_check
  CHECK (role IS NULL OR role IN ('mahasiswa', 'admin')),
  ADD CONSTRAINT app_users_status_check
  CHECK (status IN ('active', 'inactive'));

CREATE TABLE IF NOT EXISTS pantrybook_data.profile_corrections (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES pantrybook_data.app_users(id) ON DELETE CASCADE,
  request_text text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  admin_note text,
  reviewed_by bigint REFERENCES pantrybook_data.app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  CHECK (btrim(request_text) <> ''),
  CHECK (status IN ('pending', 'approved', 'rejected'))
);

CREATE INDEX IF NOT EXISTS idx_app_users_email ON pantrybook_data.app_users(email);
CREATE INDEX IF NOT EXISTS idx_app_users_role_status ON pantrybook_data.app_users(role, status);
CREATE INDEX IF NOT EXISTS idx_profile_corrections_user ON pantrybook_data.profile_corrections(user_id, status);
