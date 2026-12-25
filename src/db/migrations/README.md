# Database migrations

Keep operational data in the private `pantrybook_data` schema. Do not add or alter `pantrybook_private.sessions` here; that table belongs to `connect-pg-simple`.

Each migration must have a matching pair:

- `NNNN_descriptive_name.up.sql`
- `NNNN_descriptive_name.down.sql`

Use a unique, increasing four-digit sequence. The up file applies one schema change and the down file reverses that specific change. The runner applies each file inside its own transaction and records applied migration IDs in `pantrybook_data.schema_migrations`.

Review down migrations carefully: rollback is an explicit operation and may remove data if its SQL says so. Avoid PostgreSQL statements that cannot run inside a transaction, such as `CREATE INDEX CONCURRENTLY`.

The current operational migrations are:

- `0001_create_pantrybook_operational_tables`
- `0002_seed_pantrybook_operational_data`
- `0003_add_student_profile_fields`
- `0004_add_profile_photo_storage`
- `0005_add_internal_user_roles`
- `0006_add_campus_integration_metadata`
- `0007_add_financial_transaction_location`
- `0008_add_user_notifications`
