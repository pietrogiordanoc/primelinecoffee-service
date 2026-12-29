-- Run AFTER add-public-report-amendments.sql. No data or table schema changes.
-- Extend only the exact published CF105 share projection with known quality-control fields.
-- Arbitrary nested values, author/audit/internal fields and other report types remain excluded.
BEGIN;
CREATE OR REPLACE FUNCTION public.coffee_cf105_share_fields(p_data jsonb,p_keys text[])
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT coalesce(jsonb_object_agg(k,v),'{}'::jsonb)
 FROM jsonb_each(CASE WHEN jsonb_typeof(p_data)='object' THEN p_data ELSE '{}'::jsonb END) AS e(k,v)
 WHERE k=ANY(p_keys) AND (
  jsonb_typeof(v) IN ('string','number','boolean')
  OR CASE WHEN (k='coffeeTypes' OR k IN ('espresso_coffeeTypes','coffee_coffeeTypes')) AND jsonb_typeof(v)='array'
    THEN NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v) AS a(item) WHERE jsonb_typeof(item)<>'string')
    ELSE false END)
$$;
CREATE OR REPLACE FUNCTION public.coffee_public_cf105_quality(p_data jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 WITH fields AS (SELECT ARRAY['location','coffeeTypes','machineModel','machineSerial','grinderModel','grinderSerial',
  'grindTimeSingle','grindTimeDouble','doseStatus','doseValue','waterTempStatus','waterTempValue',
  'pumpPressureStatus','pumpPressureValue','extractionTimeStatus','volumeStatus','filterDate','filterStatus']::text[] AS keys)
 SELECT public.coffee_cf105_share_fields(p_data,
   ARRAY(SELECT prefix||'_'||field FROM unnest(ARRAY['espresso','coffee']) AS p(prefix) CROSS JOIN unnest(fields.keys||ARRAY['grinderApplicable']) AS f(field)
    WHERE p_data->(prefix||'_grinderApplicable') IS DISTINCT FROM 'false'::jsonb OR field NOT IN ('grinderModel','grinderSerial','grindTimeSingle','grindTimeDouble')))
 || jsonb_strip_nulls(jsonb_build_object(
   'espresso',nullif(public.coffee_cf105_share_fields(p_data->'espresso',ARRAY(SELECT field FROM unnest(fields.keys) AS f(field)
     WHERE p_data->'espresso_grinderApplicable' IS DISTINCT FROM 'false'::jsonb OR field NOT IN ('grinderModel','grinderSerial','grindTimeSingle','grindTimeDouble'))),'{}'::jsonb),
   'coffee',nullif(public.coffee_cf105_share_fields(p_data->'coffee',ARRAY(SELECT field FROM unnest(fields.keys) AS f(field)
     WHERE p_data->'coffee_grinderApplicable' IS DISTINCT FROM 'false'::jsonb OR field NOT IN ('grinderModel','grinderSerial','grindTimeSingle','grindTimeDouble'))),'{}'::jsonb),
   'cf105Equipment',(SELECT jsonb_object_agg(section,content) FROM (
     SELECT section,public.coffee_cf105_share_fields(p_data->'cf105Equipment'->section,ARRAY['location','model','serial','check','observations']) AS content
     FROM unnest(ARRAY['iceTea','hotWater','coldBrew','afficionado']) AS s(section)
   ) extra WHERE content<>'{}'::jsonb)))
 FROM fields
$$;
REVOKE ALL ON FUNCTION public.coffee_cf105_share_fields(jsonb,text[]),public.coffee_public_cf105_quality(jsonb) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.coffee_shared_report(p_report_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object(
   'id',r.id,'report_code',r.report_code,'status',r.status,'submitted_at',r.submitted_at,
   'signature_url',r.signature_url,'notes',r.notes,
   'form_data',COALESCE((SELECT jsonb_object_agg(k,v) FROM jsonb_each(r.form_data) AS z(k,v)
     WHERE k IN ('technicianName','serviceDate','property','serviceType','customerName','summary','equipmentRecords','customerPrintName','customerSignature','additional_notes')),'{}'::jsonb)
   || CASE WHEN r.form_id='00000000-0000-0000-0000-000000000105'::uuid THEN public.coffee_public_cf105_quality(r.form_data) ELSE '{}'::jsonb END,
   'form',jsonb_build_object('name',f.name),
   'company',jsonb_build_object('name',c.name,'address',c.address,'city',c.city,'state',c.state),
   'technician',CASE WHEN u.id IS NULL THEN NULL ELSE jsonb_build_object('user',jsonb_build_object('full_name',u.full_name,'email',u.email)) END,
   'sales_representative',CASE WHEN s.id IS NULL THEN NULL ELSE jsonb_build_object('full_name',s.full_name,'email',s.email) END,
   'public_amendments',COALESCE((
     SELECT jsonb_agg(jsonb_build_object('reason',a.reason,'created_at',a.created_at) ORDER BY a.created_at DESC NULLS LAST,a.id)
     FROM public.report_amendments a
     WHERE a.original_report_id=r.id AND a.amendment_type='update' AND nullif(trim(a.reason),'') IS NOT NULL
   ),'[]'::jsonb),
   'photos',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',p.id,'file_url',p.file_url,'thumbnail_url',p.thumbnail_url,'file_name',p.file_name,'mime_type',p.mime_type) ORDER BY p.order_index,p.id) FROM public.report_photos p WHERE p.report_id=r.id),'[]'::jsonb))
 FROM public.service_reports r JOIN public.dynamic_forms f ON f.id=r.form_id
 JOIN public.companies c ON c.id=r.company_id LEFT JOIN public.technicians t ON t.id=r.technician_id LEFT JOIN public.users u ON u.id=t.user_id
 LEFT JOIN public.users s ON s.id=r.sales_representative_id
 WHERE r.id=p_report_id AND r.deleted_at IS NULL AND r.status IN ('submitted','reviewed','completed')
$$;
REVOKE ALL ON FUNCTION public.coffee_shared_report(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.coffee_shared_report(uuid) TO anon,authenticated;
COMMIT;
