ALTER TABLE pantrybook_data.app_users
  ADD COLUMN IF NOT EXISTS siakad_source text,
  ADD COLUMN IF NOT EXISTS siakad_sync_status text NOT NULL DEFAULT 'manual_pending',
  ADD COLUMN IF NOT EXISTS siakad_synced_at timestamptz,
  ADD COLUMN IF NOT EXISTS sikap_source text,
  ADD COLUMN IF NOT EXISTS sikap_sync_status text NOT NULL DEFAULT 'manual_pending',
  ADD COLUMN IF NOT EXISTS sikap_synced_at timestamptz;

ALTER TABLE pantrybook_data.app_users
  ADD CONSTRAINT app_users_siakad_sync_status_check
  CHECK (siakad_sync_status IN ('manual_pending', 'api_pending', 'synced', 'sync_failed')),
  ADD CONSTRAINT app_users_sikap_sync_status_check
  CHECK (sikap_sync_status IN ('manual_pending', 'api_pending', 'synced', 'sync_failed'));
