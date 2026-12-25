ALTER TABLE pantrybook_data.app_users
  ADD COLUMN IF NOT EXISTS nim text,
  ADD COLUMN IF NOT EXISTS program_study text,
  ADD COLUMN IF NOT EXISTS semester integer,
  ADD COLUMN IF NOT EXISTS faculty text,
  ADD COLUMN IF NOT EXISTS dormitory_name text,
  ADD COLUMN IF NOT EXISTS room_number text,
  ADD COLUMN IF NOT EXISTS campus_location text,
  ADD COLUMN IF NOT EXISTS whatsapp_number text;

ALTER TABLE pantrybook_data.app_users
  ADD CONSTRAINT app_users_semester_range
  CHECK (semester IS NULL OR (semester >= 1 AND semester <= 14));

ALTER TABLE pantrybook_data.app_users
  ADD CONSTRAINT app_users_whatsapp_format
  CHECK (whatsapp_number IS NULL OR whatsapp_number ~ '^[0-9+][0-9+ -]{7,18}[0-9]$');
