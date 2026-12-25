ALTER TABLE pantrybook_data.app_users
  DROP CONSTRAINT IF EXISTS app_users_sikap_sync_status_check,
  DROP CONSTRAINT IF EXISTS app_users_siakad_sync_status_check;

ALTER TABLE pantrybook_data.app_users
  DROP COLUMN IF EXISTS sikap_synced_at,
  DROP COLUMN IF EXISTS sikap_sync_status,
  DROP COLUMN IF EXISTS sikap_source,
  DROP COLUMN IF EXISTS siakad_synced_at,
  DROP COLUMN IF EXISTS siakad_sync_status,
  DROP COLUMN IF EXISTS siakad_source;
