ALTER TABLE pantrybook_data.profile_corrections
  DROP CONSTRAINT IF EXISTS profile_corrections_status_check,
  ADD CONSTRAINT profile_corrections_status_check
  CHECK (status IN ('pending', 'approved', 'rejected', 'resolved'));

-- Add index for resolved corrections listing
CREATE INDEX IF NOT EXISTS idx_profile_corrections_resolved
  ON pantrybook_data.profile_corrections(user_id, status)
  WHERE status = 'resolved';
