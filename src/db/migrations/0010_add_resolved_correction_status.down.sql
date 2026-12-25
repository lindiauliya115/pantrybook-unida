DROP INDEX IF EXISTS pantrybook_data.idx_profile_corrections_resolved;

ALTER TABLE pantrybook_data.profile_corrections
  DROP CONSTRAINT IF EXISTS profile_corrections_status_check,
  ADD CONSTRAINT profile_corrections_status_check
  CHECK (status IN ('pending', 'approved', 'rejected'));
