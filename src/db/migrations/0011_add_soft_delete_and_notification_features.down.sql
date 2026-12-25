DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pantrybook_data.app_users WHERE auth_user_id IS NULL) THEN
    RAISE EXCEPTION 'Cannot roll back migration 0010 while app_users contains pre-registered users without auth_user_id';
  END IF;
  IF EXISTS (SELECT 1 FROM pantrybook_data.user_notifications WHERE booking_id IS NULL) THEN
    RAISE EXCEPTION 'Cannot roll back migration 0010 while user_notifications contains non-booking notifications';
  END IF;
END
$$;

ALTER TABLE pantrybook_data.app_users
  ALTER COLUMN auth_user_id SET NOT NULL;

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
    'booking_completed'
  ));

ALTER TABLE pantrybook_data.user_notifications
  ALTER COLUMN booking_id SET NOT NULL;

DROP INDEX IF EXISTS pantrybook_data.idx_key_handover_logs_not_archived;
ALTER TABLE pantrybook_data.key_handover_logs
  DROP COLUMN IF EXISTS archived_by,
  DROP COLUMN IF EXISTS archived_at;

DROP INDEX IF EXISTS pantrybook_data.idx_bookings_active_not_deleted;
ALTER TABLE pantrybook_data.bookings
  DROP COLUMN IF EXISTS deleted_by,
  DROP COLUMN IF EXISTS deleted_at;
