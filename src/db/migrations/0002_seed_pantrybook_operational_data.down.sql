DELETE FROM pantrybook_data.sop_checklist_templates t
WHERE EXISTS (
  SELECT 1
  FROM pantrybook_data.seed_migration_ownership o
  WHERE o.migration_id = '0002_seed_pantrybook_operational_data'
    AND o.entity_type = 'sop_template'
    AND o.entity_id = t.id
);

DELETE FROM pantrybook_data.stove_units s
WHERE EXISTS (
  SELECT 1
  FROM pantrybook_data.seed_migration_ownership o
  WHERE o.migration_id = '0002_seed_pantrybook_operational_data'
    AND o.entity_type = 'stove_unit'
    AND o.entity_id = s.id
);

DELETE FROM pantrybook_data.pantry_locations l
WHERE EXISTS (
  SELECT 1
  FROM pantrybook_data.seed_migration_ownership o
  WHERE o.migration_id = '0002_seed_pantrybook_operational_data'
    AND o.entity_type = 'pantry_location'
    AND o.entity_id = l.id
);

DROP TABLE pantrybook_data.seed_migration_ownership;
