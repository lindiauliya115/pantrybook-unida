DROP TRIGGER IF EXISTS bookings_status_history ON pantrybook_data.bookings;
DROP FUNCTION IF EXISTS pantrybook_data.record_booking_status_change();
DROP TRIGGER IF EXISTS bookings_validate_schedule ON pantrybook_data.bookings;
DROP FUNCTION IF EXISTS pantrybook_data.validate_booking_schedule();

DROP TABLE IF EXISTS pantrybook_data.audit_logs;
DROP TABLE IF EXISTS pantrybook_data.financial_transactions;
DROP TABLE IF EXISTS pantrybook_data.booking_sop_checks;
DROP TABLE IF EXISTS pantrybook_data.sop_checklist_templates;
DROP TABLE IF EXISTS pantrybook_data.key_handover_logs;
DROP TABLE IF EXISTS pantrybook_data.booking_status_history;
DROP TABLE IF EXISTS pantrybook_data.bookings;
DROP TABLE IF EXISTS pantrybook_data.stove_units;
DROP TABLE IF EXISTS pantrybook_data.pantry_locations;
DROP TABLE IF EXISTS pantrybook_data.app_users;
