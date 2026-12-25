CREATE TABLE pantrybook_data.user_notifications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES pantrybook_data.app_users(id) ON DELETE CASCADE,
  booking_id bigint NOT NULL REFERENCES pantrybook_data.bookings(id) ON DELETE CASCADE,
  notification_type text NOT NULL,
  title text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  UNIQUE (booking_id, notification_type),
  CHECK (notification_type IN ('booking_approved', 'booking_rejected')),
  CHECK (btrim(title) <> ''),
  CHECK (btrim(message) <> '')
);

CREATE INDEX idx_user_notifications_unread
  ON pantrybook_data.user_notifications(user_id, created_at DESC)
  WHERE read_at IS NULL;

INSERT INTO pantrybook_data.user_notifications
  (user_id, booking_id, notification_type, title, message, created_at)
SELECT b.user_id,
       b.id,
       CASE h.new_status
         WHEN 'approved' THEN 'booking_approved'
         ELSE 'booking_rejected'
       END,
       CASE h.new_status
         WHEN 'approved' THEN 'Pemesanan disetujui'
         ELSE 'Pemesanan ditolak'
       END,
       CASE h.new_status
         WHEN 'approved' THEN 'Pemesanan ' || b.booking_code || ' telah disetujui admin.'
         ELSE 'Pemesanan ' || b.booking_code || ' ditolak.'
              || CASE WHEN NULLIF(btrim(b.admin_note), '') IS NULL
                      THEN ''
                      ELSE ' Alasan: ' || b.admin_note
                 END
       END,
       h.created_at
FROM pantrybook_data.booking_status_history h
JOIN pantrybook_data.bookings b ON b.id = h.booking_id
WHERE h.old_status = 'pending'
  AND h.new_status IN ('approved', 'rejected')
ON CONFLICT (booking_id, notification_type) DO NOTHING;
