-- Allow permanent catalog deletion only when unused. Keep the existing table's
-- direct DELETE permission revoked; all deletions go through this checked RPC.
BEGIN;
CREATE OR REPLACE FUNCTION public.delete_unused_service_part(p_part_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target public.service_parts_catalog%ROWTYPE;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.is_active
      AND u.role::text IN ('admin', 'super_admin')
  ) THEN
    RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
  END IF;

  -- Serialize against report writes during the reference check. This includes
  -- drafts and trashed reports; no report is modified by this function.
  LOCK TABLE public.service_reports IN SHARE ROW EXCLUSIVE MODE;
  SELECT * INTO target FROM public.service_parts_catalog WHERE id = p_part_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  IF EXISTS (
    SELECT 1
    FROM public.service_reports r
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(r.form_data->'equipmentRecords') = 'array'
        THEN r.form_data->'equipmentRecords' ELSE '[]'::jsonb END
    ) equipment(value)
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(equipment.value->'parts_used') = 'array'
        THEN equipment.value->'parts_used' ELSE '[]'::jsonb END
    ) used(value)
    WHERE used.value->>'catalog_part_id' = target.id::text
      OR lower(btrim(used.value->>'code')) = lower(btrim(target.code))
      OR (used.value->>'catalog_part_id' IS NULL AND
          lower(btrim(used.value->>'name')) IN (lower(btrim(target.code)), lower(btrim(target.description))))
  ) THEN
    RAISE EXCEPTION 'This part is used in a report. Archive it instead to preserve history.'
      USING ERRCODE = '23503';
  END IF;

  DELETE FROM public.service_parts_catalog WHERE id = p_part_id;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.delete_unused_service_part(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_unused_service_part(uuid) TO authenticated;
COMMIT;

SELECT to_regprocedure('public.delete_unused_service_part(uuid)') IS NOT NULL AS safe_parts_delete_ready,
  NOT has_table_privilege('authenticated','public.service_parts_catalog','DELETE') AS direct_delete_blocked;
