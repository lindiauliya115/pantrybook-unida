CREATE TABLE IF NOT EXISTS pantrybook_data.seed_migration_ownership (
  migration_id text NOT NULL,
  entity_type text NOT NULL,
  entity_id bigint NOT NULL,
  PRIMARY KEY (migration_id, entity_type, entity_id)
);

DO $seed$
DECLARE
  location_record record;
  template_record record;
  inserted_location_id bigint;
  inserted_stove_id bigint;
  inserted_template_id bigint;
BEGIN
  FOR location_record IN
    SELECT *
    FROM (
      VALUES
        ('Asrama Siti Aminah', 'Lokasi pantry Asrama Siti Aminah.'),
        ('Asrama Uzbekistan', 'Lokasi pantry Asrama Uzbekistan.')
    ) AS seed_locations(name, description)
  LOOP
    SELECT id INTO inserted_location_id
    FROM pantrybook_data.pantry_locations
    WHERE name = location_record.name;

    IF inserted_location_id IS NULL THEN
      INSERT INTO pantrybook_data.pantry_locations
        (name, description, address, is_active)
      VALUES (location_record.name, location_record.description, NULL, true)
      RETURNING id INTO inserted_location_id;

      INSERT INTO pantrybook_data.seed_migration_ownership
        (migration_id, entity_type, entity_id)
      VALUES ('0002_seed_pantrybook_operational_data', 'pantry_location', inserted_location_id);
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pantrybook_data.stove_units
      WHERE pantry_location_id = inserted_location_id AND stove_number = 1
    ) THEN
      INSERT INTO pantrybook_data.stove_units
        (pantry_location_id, stove_name, stove_number, is_active)
      VALUES (inserted_location_id, 'Kompor 1', 1, true)
      RETURNING id INTO inserted_stove_id;

      INSERT INTO pantrybook_data.seed_migration_ownership
        (migration_id, entity_type, entity_id)
      VALUES ('0002_seed_pantrybook_operational_data', 'stove_unit', inserted_stove_id);
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pantrybook_data.stove_units
      WHERE pantry_location_id = inserted_location_id AND stove_number = 2
    ) THEN
      INSERT INTO pantrybook_data.stove_units
        (pantry_location_id, stove_name, stove_number, is_active)
      VALUES (inserted_location_id, 'Kompor 2', 2, true)
      RETURNING id INTO inserted_stove_id;

      INSERT INTO pantrybook_data.seed_migration_ownership
        (migration_id, entity_type, entity_id)
      VALUES ('0002_seed_pantrybook_operational_data', 'stove_unit', inserted_stove_id);
    END IF;
  END LOOP;

  FOR template_record IN
    SELECT *
    FROM (
      VALUES
        ('Kebersihan kompor setelah digunakan', 'Pastikan kompor dibersihkan setelah sesi memasak selesai.', 1),
        ('Kebersihan meja dan area memasak', 'Bersihkan meja serta area memasak yang digunakan.', 2),
        ('Peralatan dikembalikan ke tempat semula', 'Pastikan seluruh peralatan telah dikembalikan ke tempat penyimpanan.', 3),
        ('Sampah dibuang pada tempatnya', 'Buang seluruh sampah pada tempat sampah yang tersedia.', 4),
        ('Kondisi pantry dirapikan setelah digunakan', 'Rapikan kembali kondisi pantry setelah selesai menggunakan fasilitas.', 5)
    ) AS seed_templates(title, description, sort_order)
  LOOP
    SELECT id INTO inserted_template_id
    FROM pantrybook_data.sop_checklist_templates
    WHERE title = template_record.title;

    IF inserted_template_id IS NULL THEN
      INSERT INTO pantrybook_data.sop_checklist_templates
        (title, description, is_active, sort_order)
      VALUES (template_record.title, template_record.description, true, template_record.sort_order)
      RETURNING id INTO inserted_template_id;

      INSERT INTO pantrybook_data.seed_migration_ownership
        (migration_id, entity_type, entity_id)
      VALUES ('0002_seed_pantrybook_operational_data', 'sop_template', inserted_template_id);
    END IF;
  END LOOP;
END;
$seed$;
