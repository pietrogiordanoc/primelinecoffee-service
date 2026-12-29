-- Prime Line Coffee Service: CF103 parts catalog; no inventory quantities are tracked.
-- Safe to re-run. Historical report part snapshots remain unchanged.
BEGIN;
CREATE TABLE IF NOT EXISTS public.service_parts_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL CHECK (btrim(code) <> ''),
  description text NOT NULL CHECK (btrim(description) <> ''),
  normalized_code text GENERATED ALWAYS AS (lower(btrim(code))) STORED UNIQUE,
  search_text text GENERATED ALWAYS AS (code || ' ' || description) STORED,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.service_parts_catalog ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.service_parts_catalog FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.service_parts_catalog TO authenticated;
GRANT ALL ON public.service_parts_catalog TO service_role;
DROP POLICY IF EXISTS "Active staff read catalog" ON public.service_parts_catalog;
CREATE POLICY "Active staff read catalog" ON public.service_parts_catalog FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.is_active
  AND (u.role::text IN ('admin','super_admin') OR (u.role::text = 'technician' AND service_parts_catalog.is_active))));
DROP POLICY IF EXISTS "Admin insert catalog" ON public.service_parts_catalog;
CREATE POLICY "Admin insert catalog" ON public.service_parts_catalog FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.is_active AND u.role::text IN ('admin','super_admin')));
DROP POLICY IF EXISTS "Admin update catalog" ON public.service_parts_catalog;
CREATE POLICY "Admin update catalog" ON public.service_parts_catalog FOR UPDATE TO authenticated
USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.is_active AND u.role::text IN ('admin','super_admin')))
WITH CHECK (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.is_active AND u.role::text IN ('admin','super_admin')));
-- No DELETE permission: deactivate instead. Reports carry code + description snapshots.
-- Initial data is supplied by the administrator via private SQL or XLSX/CSV import.
COMMIT;

SELECT to_regclass('public.service_parts_catalog') IS NOT NULL AS parts_catalog_ready,
 count(*) AS total_catalog_parts, count(*) FILTER (WHERE is_active) AS active_catalog_parts
FROM public.service_parts_catalog;
