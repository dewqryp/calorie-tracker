ALTER TABLE food_catalog
  ADD COLUMN source TEXT NOT NULL DEFAULT 'curated',
  ADD COLUMN external_id BIGINT;

CREATE UNIQUE INDEX food_catalog_source_external_id_idx
  ON food_catalog (source, external_id)
  WHERE external_id IS NOT NULL;

CREATE INDEX food_catalog_category_idx
  ON food_catalog (category);
