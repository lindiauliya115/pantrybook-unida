ALTER TABLE pantrybook_data.app_users
  DROP CONSTRAINT IF EXISTS app_users_whatsapp_format,
  DROP CONSTRAINT IF EXISTS app_users_semester_range;

ALTER TABLE pantrybook_data.app_users
  DROP COLUMN IF EXISTS whatsapp_number,
  DROP COLUMN IF EXISTS campus_location,
  DROP COLUMN IF EXISTS room_number,
  DROP COLUMN IF EXISTS dormitory_name,
  DROP COLUMN IF EXISTS faculty,
  DROP COLUMN IF EXISTS semester,
  DROP COLUMN IF EXISTS program_study,
  DROP COLUMN IF EXISTS nim;
