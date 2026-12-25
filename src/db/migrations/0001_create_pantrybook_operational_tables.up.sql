CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE pantrybook_data.app_users (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  auth_user_id text NOT NULL UNIQUE,
  email text NOT NULL UNIQUE,
  full_name text,
  profile_photo text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE pantrybook_data.pantry_locations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE,
  description text,
  address text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE pantrybook_data.stove_units (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  pantry_location_id bigint NOT NULL REFERENCES pantrybook_data.pantry_locations(id) ON DELETE RESTRICT,
  stove_name text NOT NULL,
  stove_number integer NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pantry_location_id, stove_number),
  UNIQUE (pantry_location_id, id),
  CHECK (stove_number > 0),
  CHECK (btrim(stove_name) <> '')
);

CREATE TABLE pantrybook_data.bookings (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_code text NOT NULL UNIQUE,
  user_id bigint NOT NULL REFERENCES pantrybook_data.app_users(id) ON DELETE RESTRICT,
  pantry_location_id bigint NOT NULL REFERENCES pantrybook_data.pantry_locations(id) ON DELETE RESTRICT,
  stove_id bigint NOT NULL,
  booking_date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  group_name text NOT NULL,
  group_member_count integer NOT NULL,
  purpose text,
  status text NOT NULL DEFAULT 'pending',
  admin_note text,
  status_changed_by bigint REFERENCES pantrybook_data.app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (pantry_location_id, stove_id)
    REFERENCES pantrybook_data.stove_units(pantry_location_id, id),
  CONSTRAINT bookings_no_stove_overlap
    EXCLUDE USING gist (
      stove_id WITH =,
      tsrange(
        (booking_date + start_time)::timestamp,
        (booking_date + end_time)::timestamp,
        '[)'
      ) WITH &&
    ) WHERE (status IN ('pending', 'approved')),
  CHECK (end_time > start_time),
  CHECK (group_member_count > 0),
  CHECK (btrim(group_name) <> ''),
  CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'completed'))
);

CREATE TABLE pantrybook_data.booking_status_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id bigint NOT NULL REFERENCES pantrybook_data.bookings(id) ON DELETE RESTRICT,
  old_status text,
  new_status text NOT NULL,
  changed_by bigint REFERENCES pantrybook_data.app_users(id) ON DELETE SET NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (old_status IS NULL OR old_status IN ('pending', 'approved', 'rejected', 'cancelled', 'completed')),
  CHECK (new_status IN ('pending', 'approved', 'rejected', 'cancelled', 'completed'))
);

CREATE TABLE pantrybook_data.key_handover_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id bigint NOT NULL REFERENCES pantrybook_data.bookings(id) ON DELETE RESTRICT,
  handed_over_by bigint REFERENCES pantrybook_data.app_users(id) ON DELETE SET NULL,
  received_by bigint REFERENCES pantrybook_data.app_users(id) ON DELETE SET NULL,
  handover_time timestamptz,
  returned_time timestamptz,
  return_received_by bigint REFERENCES pantrybook_data.app_users(id) ON DELETE SET NULL,
  condition_before text,
  condition_after text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (returned_time IS NULL OR handover_time IS NULL OR returned_time >= handover_time)
);

CREATE TABLE pantrybook_data.sop_checklist_templates (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title text NOT NULL UNIQUE,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (btrim(title) <> ''),
  CHECK (sort_order >= 0)
);

CREATE TABLE pantrybook_data.booking_sop_checks (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id bigint NOT NULL REFERENCES pantrybook_data.bookings(id) ON DELETE RESTRICT,
  sop_template_id bigint NOT NULL REFERENCES pantrybook_data.sop_checklist_templates(id) ON DELETE RESTRICT,
  is_completed boolean NOT NULL DEFAULT false,
  completed_by bigint REFERENCES pantrybook_data.app_users(id) ON DELETE SET NULL,
  completed_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, sop_template_id),
  CHECK ((is_completed AND completed_at IS NOT NULL) OR (NOT is_completed))
);

CREATE TABLE pantrybook_data.financial_transactions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  transaction_type text NOT NULL,
  amount numeric(14, 2) NOT NULL,
  transaction_date date NOT NULL DEFAULT current_date,
  description text,
  category text,
  recorded_by bigint NOT NULL REFERENCES pantrybook_data.app_users(id) ON DELETE RESTRICT,
  booking_id bigint REFERENCES pantrybook_data.bookings(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (transaction_type IN ('donation', 'expense')),
  CHECK (amount > 0)
);

CREATE TABLE pantrybook_data.audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint REFERENCES pantrybook_data.app_users(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (btrim(action) <> ''),
  CHECK (btrim(entity_type) <> '')
);

CREATE INDEX idx_stove_units_location_active
  ON pantrybook_data.stove_units(pantry_location_id, is_active);
CREATE INDEX idx_bookings_user ON pantrybook_data.bookings(user_id);
CREATE INDEX idx_bookings_location ON pantrybook_data.bookings(pantry_location_id);
CREATE INDEX idx_bookings_stove ON pantrybook_data.bookings(stove_id);
CREATE INDEX idx_bookings_date_status ON pantrybook_data.bookings(booking_date, status);
CREATE INDEX idx_bookings_schedule
  ON pantrybook_data.bookings(pantry_location_id, booking_date, stove_id, status);
CREATE INDEX idx_booking_status_history_booking
  ON pantrybook_data.booking_status_history(booking_id, created_at);
CREATE INDEX idx_key_handover_booking ON pantrybook_data.key_handover_logs(booking_id);
CREATE INDEX idx_booking_sop_booking ON pantrybook_data.booking_sop_checks(booking_id);
CREATE INDEX idx_financial_type_date
  ON pantrybook_data.financial_transactions(transaction_type, transaction_date);
CREATE INDEX idx_financial_recorded_by
  ON pantrybook_data.financial_transactions(recorded_by);
CREATE INDEX idx_audit_logs_user_created
  ON pantrybook_data.audit_logs(user_id, created_at);

CREATE OR REPLACE FUNCTION pantrybook_data.validate_booking_schedule()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  stove_active boolean;
  overlapping_location_count integer;
BEGIN
  IF TG_OP = 'INSERT'
    OR NEW.booking_date IS DISTINCT FROM OLD.booking_date
    OR NEW.start_time IS DISTINCT FROM OLD.start_time
    OR NEW.end_time IS DISTINCT FROM OLD.end_time
    OR NEW.pantry_location_id IS DISTINCT FROM OLD.pantry_location_id
    OR NEW.stove_id IS DISTINCT FROM OLD.stove_id
  THEN
    IF NEW.booking_date < (
      ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date + 1)
    ) THEN
      RAISE EXCEPTION 'Booking must be made at least one day before use';
    END IF;

    IF NEW.end_time <= NEW.start_time THEN
      RAISE EXCEPTION 'Booking end time must be greater than start time';
    END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pantrybook_data.stove_units su
    WHERE su.id = NEW.stove_id
      AND su.pantry_location_id = NEW.pantry_location_id
      AND su.is_active
  ) INTO stove_active;

  IF NOT stove_active THEN
    RAISE EXCEPTION 'The selected stove is invalid or inactive';
  END IF;

  IF NEW.status IN ('pending', 'approved') THEN
    PERFORM pg_advisory_xact_lock(
      hashtextextended(
        NEW.pantry_location_id::text || ':' || NEW.booking_date::text,
        0
      )
    );

    IF EXISTS (
      SELECT 1
      FROM pantrybook_data.bookings b
      WHERE b.id <> COALESCE(NEW.id, 0)
        AND b.status IN ('pending', 'approved')
        AND b.stove_id = NEW.stove_id
        AND b.pantry_location_id = NEW.pantry_location_id
        AND b.booking_date = NEW.booking_date
        AND b.start_time < NEW.end_time
        AND b.end_time > NEW.start_time
    ) THEN
      RAISE EXCEPTION 'The selected stove already has an overlapping booking';
    END IF;

    SELECT count(*)
    FROM pantrybook_data.bookings b
    WHERE b.id <> COALESCE(NEW.id, 0)
      AND b.status IN ('pending', 'approved')
      AND b.pantry_location_id = NEW.pantry_location_id
      AND b.booking_date = NEW.booking_date
      AND b.start_time < NEW.end_time
      AND b.end_time > NEW.start_time
    INTO overlapping_location_count;

    IF overlapping_location_count >= 2 THEN
      RAISE EXCEPTION 'The pantry location has reached two overlapping groups';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER bookings_validate_schedule
BEFORE INSERT OR UPDATE OF
  pantry_location_id, stove_id, booking_date, start_time, end_time, status
ON pantrybook_data.bookings
FOR EACH ROW
EXECUTE FUNCTION pantrybook_data.validate_booking_schedule();

CREATE OR REPLACE FUNCTION pantrybook_data.record_booking_status_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO pantrybook_data.booking_status_history
      (booking_id, old_status, new_status, changed_by)
    VALUES
      (NEW.id, NULL, NEW.status, NEW.status_changed_by);
  ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO pantrybook_data.booking_status_history
      (booking_id, old_status, new_status, changed_by)
    VALUES
      (NEW.id, OLD.status, NEW.status, NEW.status_changed_by);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER bookings_status_history
AFTER INSERT OR UPDATE OF status, status_changed_by
ON pantrybook_data.bookings
FOR EACH ROW
EXECUTE FUNCTION pantrybook_data.record_booking_status_change();
