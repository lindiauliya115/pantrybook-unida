DROP TABLE IF EXISTS pantrybook_data.profile_corrections;

ALTER TABLE pantrybook_data.app_users
  DROP CONSTRAINT IF EXISTS app_users_status_check,
  DROP CONSTRAINT IF EXISTS app_users_role_check;

ALTER TABLE pantrybook_data.app_users
  DROP COLUMN IF EXISTS status,
  DROP COLUMN IF EXISTS role;
