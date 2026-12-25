ALTER TABLE pantrybook_data.bookings
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_by bigint REFERENCES pantrybook_data.app_users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_bookings_active_not_deleted
  ON pantrybook_data.bookings(booking_date, status)
  WHERE deleted_at IS NULL;

ALTER TABLE pantrybook_data.key_handover_logs
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_by bigint REFERENCES pantrybook_data.app_users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_key_handover_logs_not_archived
  ON pantrybook_data.key_handover_logs(booking_id, id DESC)
  WHERE archived_at IS NULL;

ALTER TABLE pantrybook_data.user_notifications
  ALTER COLUMN booking_id DROP NOT NULL;

ALTER TABLE pantrybook_data.user_notifications
  DROP CONSTRAINT IF EXISTS user_notifications_notification_type_check;

ALTER TABLE pantrybook_data.user_notifications
  ADD CONSTRAINT user_notifications_notification_type_check
  CHECK (notification_type IN (
    'booking_requested',
    'booking_approved',
    'booking_rejected',
    'key_ready',
    'key_handed_over',
    'sop_submitted',
    'sop_correction_requested',
    'sop_approved',
    'key_returned',
    'key_issue',
    'booking_completed',
    'profile_correction_requested',
    'profile_correction_approved',
    'profile_correction_rejected',
    'profile_correction_resolved',
    'user_profile_updated',
    'user_status_changed'
  ));

ALTER TABLE pantrybook_data.app_users
  ALTER COLUMN auth_user_id DROP NOT NULL;
