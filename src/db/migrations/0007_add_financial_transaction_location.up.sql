ALTER TABLE pantrybook_data.financial_transactions
  ADD COLUMN pantry_location_id bigint
  REFERENCES pantrybook_data.pantry_locations(id) ON DELETE RESTRICT;
