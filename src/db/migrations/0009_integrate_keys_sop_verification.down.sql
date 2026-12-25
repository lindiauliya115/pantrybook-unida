DO $rollback$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pantrybook_data.bookings
    WHERE status IN ('awaiting_sop_review', 'sop_correction', 'awaiting_key_return')
  ) OR EXISTS (
    SELECT 1 FROM pantrybook_data.pantry_keys
  ) OR EXISTS (
    SELECT 1 FROM pantrybook_data.booking_key_allocations
  ) OR EXISTS (
    SELECT 1 FROM pantrybook_data.booking_sop_submissions
  ) OR EXISTS (
    SELECT 1
    FROM pantrybook_data.user_notifications
    WHERE notification_type NOT IN ('booking_approved', 'booking_rejected')
  ) OR EXISTS (
    SELECT 1
    FROM pantrybook_data.user_notifications
    GROUP BY booking_id, notification_type
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot roll back key/SOP workflow migration after workflow data has been recorded';
  END IF;
END;
$rollback$;

ALTER TABLE pantrybook_data.user_notifications
  DROP CONSTRAINT IF EXISTS user_notifications_notification_type_check;
ALTER TABLE pantrybook_data.user_notifications
  ADD CONSTRAINT user_notifications_notification_type_check
  CHECK (notification_type IN ('booking_approved', 'booking_rejected')),
  ADD CONSTRAINT user_notifications_booking_id_notification_type_key
  UNIQUE (booking_id, notification_type);

DROP INDEX IF EXISTS pantrybook_data.idx_booking_sop_submissions_history;
DROP INDEX IF EXISTS pantrybook_data.idx_one_pending_sop_submission_per_booking;
DROP TABLE IF EXISTS pantrybook_data.booking_sop_submissions;

ALTER TABLE pantrybook_data.key_handover_logs
  DROP CONSTRAINT IF EXISTS key_handover_logs_return_outcome_check,
  DROP COLUMN IF EXISTS return_outcome,
  DROP COLUMN IF EXISTS key_id;

DROP INDEX IF EXISTS pantrybook_data.idx_booking_key_allocations_status;
DROP INDEX IF EXISTS pantrybook_data.idx_one_physical_loan_per_key;
DROP TABLE IF EXISTS pantrybook_data.booking_key_allocations;
DROP INDEX IF EXISTS pantrybook_data.idx_pantry_keys_location_status;
DROP TABLE IF EXISTS pantrybook_data.pantry_keys;

ALTER TABLE pantrybook_data.booking_status_history
  DROP CONSTRAINT IF EXISTS booking_status_history_old_status_check,
  DROP CONSTRAINT IF EXISTS booking_status_history_new_status_check;
ALTER TABLE pantrybook_data.booking_status_history
  ADD CONSTRAINT booking_status_history_old_status_check
  CHECK (old_status IS NULL OR old_status IN ('pending', 'approved', 'rejected', 'cancelled', 'completed')),
  ADD CONSTRAINT booking_status_history_new_status_check
  CHECK (new_status IN ('pending', 'approved', 'rejected', 'cancelled', 'completed'));

ALTER TABLE pantrybook_data.bookings
  DROP CONSTRAINT IF EXISTS bookings_status_check;
ALTER TABLE pantrybook_data.bookings
  ADD CONSTRAINT bookings_status_check
  CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'completed'));
