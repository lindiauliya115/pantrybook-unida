DROP POLICY IF EXISTS "Users can delete own profile photos" ON storage.objects;
DROP POLICY IF EXISTS "Users can update own profile photos" ON storage.objects;
DROP POLICY IF EXISTS "Users can read own profile photos" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload own profile photos" ON storage.objects;

DELETE FROM storage.buckets WHERE id = 'profile-photos';

ALTER TABLE pantrybook_data.app_users
  DROP COLUMN IF EXISTS profile_photo_path;
