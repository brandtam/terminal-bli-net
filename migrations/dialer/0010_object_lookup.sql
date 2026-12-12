-- The nightly R2 reconciliation looks up one listing page at a time.
CREATE INDEX IF NOT EXISTS idx_files_r2_key ON files(r2_key) WHERE r2_key IS NOT NULL;
