-- Server-assigned certificate control numbers (HN-<BRG>-<YEAR>-<NNNN>) must be unique.
-- The application assigns them under an advisory lock; this index is the database-level guarantee.
-- Only the new format is covered, so older browser-generated numbers (which may contain duplicates)
-- do not block the migration. Idempotent.
CREATE UNIQUE INDEX IF NOT EXISTS issued_certificates_assigned_control_number_key
  ON public.issued_certificates (control_number)
  WHERE control_number ~ '^HN-[A-Z]{3}-[0-9]{4}-[0-9]+$';
