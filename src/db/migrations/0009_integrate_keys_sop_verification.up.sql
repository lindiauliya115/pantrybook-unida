ALTER TABLE pantrybook_data.bookings
  DROP CONSTRAINT IF EXISTS bookings_status_check;
ALTER TABLE pantrybook_data.bookings
  ADD CONSTRAINT bookings_status_check
  CHECK (status IN (
    'pending',
    'approved',
    'rejected',
    'cancelled',
    'awaiting_sop_review',
    'sop_correction',
    'awaiting_key_return',
    'completed'
  ));

ALTER TABLE pantrybook_data.booking_status_history
  DROP CONSTRAINT IF EXISTS booking_status_history_old_status_check,
  DROP CONSTRAINT IF EXISTS booking_status_history_new_status_check;
ALTER TABLE pantrybook_data.booking_status_history
  ADD CONSTRAINT booking_status_history_old_status_check
  CHECK (old_status IS NULL OR old_status IN (
    'pending',
    'approved',
    'rejected',
    'cancelled',
    'awaiting_sop_review',
    'sop_correction',
    'awaiting_key_return',
    'completed'
  )),
  ADD CONSTRAINT booking_status_history_new_status_check
  CHECK (new_status IN (
    'pending',
    'approved',
    'rejected',
    'cancelled',
    'awaiting_sop_review',
    'sop_correction',
    'awaiting_key_return',
    'completed'
  ));

CREATE TABLE pantrybook_data.pantry_keys (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  pantry_location_id bigint NOT NULL REFERENCES pantrybook_data.pantry_locations(id) ON DELETE RESTRICT,
  key_code text NOT NULL,
  status text NOT NULL DEFAULT 'available',
  notes text,
  created_by bigint REFERENCES pantrybook_data.app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pantry_location_id, key_code),
  CHECK (btrim(key_code) <> ''),
  CHECK (status IN ('available', 'maintenance', 'unavailable'))
);

CREATE INDEX idx_pantry_keys_location_status
  ON pantrybook_data.pantry_keys(pantry_location_id, status, id);

CREATE TABLE pantrybook_data.booking_key_allocations (
  booking_id bigint PRIMARY KEY REFERENCES pantrybook_data.bookings(id) ON DELETE RESTRICT,
  key_id bigint NOT NULL REFERENCES pantrybook_data.pantry_keys(id) ON DELETE RESTRICT,
  scheduled_start timestamp NOT NULL,
  scheduled_end timestamp NOT NULL,
  status text NOT NULL DEFAULT 'reserved',
  allocated_by bigint REFERENCES pantrybook_data.app_users(id) ON DELETE SET NULL,
  allocated_at timestamptz NOT NULL DEFAULT now(),
  handed_over_by bigint REFERENCES pantrybook_data.app_users(id) ON DELETE SET NULL,
  handed_over_at timestamptz,
  resolved_by bigint REFERENCES pantrybook_data.app_users(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  return_outcome text,
  notes text,
  CHECK (scheduled_end > scheduled_start),
  CHECK (status IN ('reserved', 'borrowed', 'return_pending', 'returned', 'released', 'damaged', 'lost')),
  CHECK (return_outcome IS NULL OR return_outcome IN ('returned', 'damaged', 'lost')),
  CHECK (
    (status IN ('reserved', 'released') AND handed_over_at IS NULL)
    OR status NOT IN ('reserved', 'released')
  ),
  CHECK (
    (status IN ('returned', 'damaged', 'lost', 'released') AND resolved_at IS NOT NULL)
    OR status NOT IN ('returned', 'damaged', 'lost', 'released')
  )
);

ALTER TABLE pantrybook_data.booking_key_allocations
  ADD CONSTRAINT booking_key_allocations_no_overlap
  EXCLUDE USING gist (
    key_id WITH =,
    tsrange(scheduled_start, scheduled_end, '[)') WITH &&
  )
  WHERE (status IN ('reserved', 'borrowed', 'return_pending'));

CREATE UNIQUE INDEX idx_one_physical_loan_per_key
  ON pantrybook_data.booking_key_allocations(key_id)
  WHERE status IN ('borrowed', 'return_pending');
CREATE INDEX idx_booking_key_allocations_status
  ON pantrybook_data.booking_key_allocations(status, scheduled_start);

ALTER TABLE pantrybook_data.key_handover_logs
  ADD COLUMN key_id bigint REFERENCES pantrybook_data.pantry_keys(id) ON DELETE RESTRICT,
  ADD COLUMN return_outcome text;
ALTER TABLE pantrybook_data.key_handover_logs
  ADD CONSTRAINT key_handover_logs_return_outcome_check
  CHECK (return_outcome IS NULL OR return_outcome IN ('returned', 'damaged', 'lost'));

CREATE TABLE pantrybook_data.booking_sop_submissions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id bigint NOT NULL REFERENCES pantrybook_data.bookings(id) ON DELETE RESTRICT,
  submission_no integer NOT NULL,
  submitted_by bigint NOT NULL REFERENCES pantrybook_data.app_users(id) ON DELETE RESTRICT,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  checklist_snapshot jsonb NOT NULL,
  review_status text NOT NULL DEFAULT 'pending',
  reviewed_by bigint REFERENCES pantrybook_data.app_users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  inspection_confirmed boolean NOT NULL DEFAULT false,
  review_note text,
  UNIQUE (booking_id, submission_no),
  CHECK (submission_no > 0),
  CHECK (jsonb_typeof(checklist_snapshot) = 'array'),
  CHECK (review_status IN ('pending', 'approved', 'needs_correction')),
  CHECK (
    (review_status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL)
    OR (review_status <> 'pending' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL
        AND inspection_confirmed = true)
  )
);

CREATE UNIQUE INDEX idx_one_pending_sop_submission_per_booking
  ON pantrybook_data.booking_sop_submissions(booking_id)
  WHERE review_status = 'pending';
CREATE INDEX idx_booking_sop_submissions_history
  ON pantrybook_data.booking_sop_submissions(booking_id, submission_no DESC);

ALTER TABLE pantrybook_data.user_notifications
  DROP CONSTRAINT IF EXISTS user_notifications_notification_type_check,
  DROP CONSTRAINT IF EXISTS user_notifications_booking_id_notification_type_key;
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
