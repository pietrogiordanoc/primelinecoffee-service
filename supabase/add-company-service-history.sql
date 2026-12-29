-- Read-only technical service history per selected company/location.
-- No grants are expanded on service_reports or report_summary.
BEGIN;
CREATE OR REPLACE FUNCTION public.coffee_technical_report_data(p_data jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT coalesce((
   SELECT jsonb_object_agg(k,v) FROM jsonb_each(
     CASE WHEN jsonb_typeof(p_data)='object' THEN p_data ELSE '{}'::jsonb END
   ) x(k,v)
   WHERE (k IN ('serviceDate','serviceType','property','additionalNotes')
     OR k ~ '^(espresso|coffee)_[a-zA-Z0-9_]+$')
     AND jsonb_typeof(v) IN ('string','number','boolean','null')
     AND k !~* '(signature|email|phone|password|token|url|customer|contact)'
     AND length(v::text)<=4000
 ),'{}'::jsonb) || jsonb_build_object('equipmentRecords',coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'brand',e->>'brand','model',e->>'model','serial',e->>'serial',
      'problem',left(e->>'problem',4000),'work_performed',left(e->>'work_performed',4000),
      'parts_used',coalesce((SELECT jsonb_agg(jsonb_build_object('name',left(p->>'name',200),'quantity',p->>'quantity'))
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e->'parts_used')='array' THEN e->'parts_used' ELSE '[]'::jsonb END) p), '[]'::jsonb)
    )) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_data->'equipmentRecords')='array' THEN p_data->'equipmentRecords' ELSE '[]'::jsonb END) e
 ),'[]'::jsonb))
$$;
REVOKE ALL ON FUNCTION public.coffee_technical_report_data(jsonb) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.coffee_company_service_history(p_company_id uuid,p_search text DEFAULT '',p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE role_name text; q text:=left(lower(btrim(coalesce(p_search,''))),100); out_data jsonb;
BEGIN
 SELECT u.role::text INTO role_name FROM public.users u WHERE u.id=auth.uid() AND u.is_active;
 IF role_name IS NULL OR role_name NOT IN ('technician','admin','super_admin') OR
   (role_name='technician' AND NOT EXISTS(SELECT 1 FROM public.technicians t WHERE t.user_id=auth.uid() AND t.is_active))
 THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.companies c WHERE c.id=p_company_id AND (c.is_active OR role_name IN ('admin','super_admin')))
 THEN RAISE EXCEPTION 'Company unavailable' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.service_timestamp DESC,x.report_code DESC),'[]'::jsonb)
 INTO out_data FROM (
  SELECT coalesce(r.report_code,'') AS report_code,coalesce(r.submitted_at,r.created_at) AS service_timestamp,
   r.status::text AS status,f.name AS form_name,u.full_name AS technician_name,
   public.coffee_technical_report_data(r.form_data) AS technical_data
  FROM public.service_reports r JOIN public.dynamic_forms f ON f.id=r.form_id
  LEFT JOIN public.technicians t ON t.id=r.technician_id LEFT JOIN public.users u ON u.id=t.user_id
  WHERE r.company_id=p_company_id AND r.deleted_at IS NULL
    AND r.status::text IN ('submitted','reviewed','completed')
    AND (q='' OR strpos(lower(public.coffee_technical_report_data(r.form_data)::text),q)>0)
  ORDER BY coalesce(r.submitted_at,r.created_at) DESC,r.report_code DESC,r.id DESC
  LIMIT 11 OFFSET greatest(0,least(coalesce(p_offset,0),10000))
 ) x;
 RETURN out_data;
END $$;
REVOKE ALL ON FUNCTION public.coffee_company_service_history(uuid,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.coffee_company_service_history(uuid,text,integer) TO authenticated;
-- Personal History resolves the technician from auth.uid(), never from a client-supplied email.
CREATE OR REPLACE FUNCTION public.coffee_personal_service_history() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE role_name text;
BEGIN
 SELECT u.role::text INTO role_name FROM public.users u WHERE u.id=auth.uid() AND u.is_active;
 IF role_name IS NULL OR role_name NOT IN ('technician','admin','super_admin') THEN
   RAISE EXCEPTION 'Access denied' USING ERRCODE='42501';
 END IF;
 RETURN coalesce((
 SELECT jsonb_agg(to_jsonb(v) ORDER BY v.created_at DESC)
 FROM public.report_summary v JOIN public.service_reports r ON r.id=v.id
 JOIN public.technicians t ON t.id=r.technician_id
 WHERE t.user_id=auth.uid() AND t.is_active AND r.deleted_at IS NULL
 ),'[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.coffee_personal_service_history() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.coffee_personal_service_history() TO authenticated;
COMMIT;
