-- Applies to existing Supabase installations; standalone Postgres has no storage schema.
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    UPDATE storage.buckets
      SET file_size_limit = 10485760,
          allowed_mime_types = ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/jpg']
      WHERE id = 'documentos';
  END IF;
END $$;
