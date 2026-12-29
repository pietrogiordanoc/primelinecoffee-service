-- Append-only history for new company/report changes. Run after existing schema migration.
-- No backfill: the assigned technician is not proof of the historical creator.
BEGIN;
CREATE TABLE IF NOT EXISTS public.record_audit_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entity_type text NOT NULL CHECK (entity_type IN ('company','report')),
  entity_id uuid NOT NULL,
  entity_label text NOT NULL,
  action text NOT NULL CHECK (action IN ('created','updated','deleted','amended','attachment_added','attachment_removed','attachment_updated')),
  actor_id uuid,
  actor_name text,
  actor_role text,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  changes jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS record_audit_entity_idx
  ON public.record_audit_history(entity_type,entity_id,changed_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS record_audit_time_idx ON public.record_audit_history(changed_at DESC,id DESC);
ALTER TABLE public.record_audit_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.record_audit_history FROM anon, authenticated;
GRANT SELECT ON public.record_audit_history TO authenticated;
DROP POLICY IF EXISTS record_audit_admin_read ON public.record_audit_history;
CREATE POLICY record_audit_admin_read ON public.record_audit_history FOR SELECT TO authenticated
 USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id=auth.uid() AND u.is_active AND u.role::text IN ('admin','super_admin')));
DROP POLICY IF EXISTS record_audit_own_report_read ON public.record_audit_history;
CREATE POLICY record_audit_own_report_read ON public.record_audit_history FOR SELECT TO authenticated
 USING (entity_type='report' AND EXISTS (
   SELECT 1 FROM public.service_reports r JOIN public.technicians t ON t.id=r.technician_id
   JOIN public.users u ON u.id=t.user_id
   WHERE r.id=entity_id AND u.id=auth.uid() AND u.is_active AND t.is_active
 ));
-- Recursively compare nested values. Never duplicate signatures, media URLs, auth tokens or huge binary data.
CREATE OR REPLACE FUNCTION public.coffee_audit_diff(a jsonb,b jsonb,prefix text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE k text; av jsonb; bv jsonb; path text; result jsonb:='{}'::jsonb;
BEGIN
  IF a IS NOT DISTINCT FROM b THEN RETURN result; END IF;
  IF jsonb_typeof(a)='object' AND jsonb_typeof(b)='object' THEN
    FOR k IN SELECT key FROM jsonb_object_keys(a||b) AS key LOOP
      IF k IN ('updated_at','technicianLocalTime','technicianTimeZone','amendment_count') THEN CONTINUE; END IF;
      av:=a->k; bv:=b->k; path:=CASE WHEN prefix='' THEN k ELSE prefix||'.'||k END;
      IF av IS DISTINCT FROM bv THEN
        IF k ~* '(signature|password|token|file_url|thumbnail_url|avatar_url)' THEN
          result:=result||jsonb_build_object(path,jsonb_build_object('before','[protected]','after','[changed]'));
        ELSE result:=result||public.coffee_audit_diff(av,bv,path);
        END IF;
      END IF;
    END LOOP;
  ELSIF jsonb_typeof(a)='array' AND jsonb_typeof(b)='array' AND jsonb_array_length(a)=jsonb_array_length(b) THEN
    FOR k IN SELECT generate_series(0,jsonb_array_length(a)-1)::text LOOP
      result:=result||public.coffee_audit_diff(a->(k::int),b->(k::int),prefix||'['||k||']');
    END LOOP;
  ELSE
    -- Changed arrays/objects may contain embedded signatures or files; show change without copying those payloads.
    IF jsonb_typeof(a) IN ('object','array') OR jsonb_typeof(b) IN ('object','array') THEN
      result:=jsonb_build_object(prefix,jsonb_build_object('before','[structured value]','after','[changed]'));
    ELSIF length(coalesce(a::text,''))>2000 OR length(coalesce(b::text,''))>2000 OR
          coalesce(a::text,'') ~* '(data:image/|https?://)' OR coalesce(b::text,'') ~* '(data:image/|https?://)' THEN
      result:=jsonb_build_object(prefix,jsonb_build_object('before','[long or protected value]','after','[changed]'));
    ELSE
      result:=jsonb_build_object(prefix,jsonb_build_object('before',a,'after',b));
    END IF;
  END IF;
  RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.coffee_capture_record_audit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE old_row jsonb; new_row jsonb; row_data jsonb; actor uuid:=auth.uid();
 actor_name text; actor_role text; kind text; entity uuid; label text; verb text; delta jsonb:='{}'::jsonb;
BEGIN
  IF TG_OP<>'INSERT' THEN old_row:=to_jsonb(OLD); END IF;
  IF TG_OP<>'DELETE' THEN new_row:=to_jsonb(NEW); END IF;
  row_data:=coalesce(new_row,old_row);
  IF actor IS NOT NULL THEN
    SELECT u.full_name,u.role::text INTO actor_name,actor_role FROM public.users u WHERE u.id=actor;
  END IF;
  IF TG_TABLE_NAME='companies' OR TG_TABLE_NAME='service_reports' THEN
    kind:=CASE WHEN TG_TABLE_NAME='companies' THEN 'company' ELSE 'report' END;
    entity:=(row_data->>'id')::uuid;
    label:=CASE WHEN kind='company' THEN coalesce(row_data->>'branch_name',row_data->>'name',entity::text)
                ELSE coalesce(row_data->>'report_code',entity::text) END;
    verb:=CASE TG_OP WHEN 'INSERT' THEN 'created' WHEN 'DELETE' THEN 'deleted' ELSE 'updated' END;
    IF TG_OP='UPDATE' THEN
      delta:=public.coffee_audit_diff(old_row,new_row);
      IF delta='{}'::jsonb THEN RETURN NEW; END IF;
    END IF;
  ELSIF TG_TABLE_NAME='report_amendments' THEN
    kind:='report';entity:=(row_data->>'original_report_id')::uuid;verb:='amended';
    SELECT coalesce(r.report_code,entity::text) INTO label FROM public.service_reports r WHERE r.id=entity;
    delta:=jsonb_build_object('amendment_type',jsonb_build_object('before',NULL,'after',row_data->'amendment_type'),
      'reason',jsonb_build_object('before',NULL,'after',left(coalesce(row_data->>'reason',''),2000)));
  ELSIF TG_TABLE_NAME='report_photos' THEN
    kind:='report';entity:=(row_data->>'report_id')::uuid;
    SELECT coalesce(r.report_code,entity::text) INTO label FROM public.service_reports r WHERE r.id=entity;
    verb:=CASE TG_OP WHEN 'INSERT' THEN 'attachment_added' WHEN 'DELETE' THEN 'attachment_removed' ELSE 'attachment_updated' END;
    delta:=public.coffee_audit_diff(
       coalesce(old_row,'{}'::jsonb)-'file_url'-'thumbnail_url',
       coalesce(new_row,'{}'::jsonb)-'file_url'-'thumbnail_url');
    IF TG_OP='UPDATE' AND (old_row->'file_url' IS DISTINCT FROM new_row->'file_url' OR old_row->'thumbnail_url' IS DISTINCT FROM new_row->'thumbnail_url') THEN
      delta:=delta||jsonb_build_object('attachment_content',jsonb_build_object('before','[protected]','after','[changed]'));
    END IF;
    IF delta='{}'::jsonb AND TG_OP='UPDATE' THEN RETURN NEW; END IF;
  ELSE RAISE EXCEPTION 'Unsupported audit source';
  END IF;
  INSERT INTO public.record_audit_history(entity_type,entity_id,entity_label,action,actor_id,actor_name,actor_role,changes)
    VALUES(kind,entity,coalesce(label,entity::text),verb,actor,actor_name,actor_role,delta);
  IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
REVOKE ALL ON FUNCTION public.coffee_capture_record_audit() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.coffee_audit_diff(jsonb,jsonb,text) FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS coffee_record_audit ON public.companies;
CREATE TRIGGER coffee_record_audit AFTER INSERT OR UPDATE OR DELETE ON public.companies
 FOR EACH ROW EXECUTE FUNCTION public.coffee_capture_record_audit();
DROP TRIGGER IF EXISTS coffee_record_audit ON public.service_reports;
CREATE TRIGGER coffee_record_audit AFTER INSERT OR UPDATE OR DELETE ON public.service_reports
 FOR EACH ROW EXECUTE FUNCTION public.coffee_capture_record_audit();
DROP TRIGGER IF EXISTS coffee_record_audit ON public.report_amendments;
CREATE TRIGGER coffee_record_audit AFTER INSERT ON public.report_amendments
 FOR EACH ROW EXECUTE FUNCTION public.coffee_capture_record_audit();
DROP TRIGGER IF EXISTS coffee_record_audit ON public.report_photos;
CREATE TRIGGER coffee_record_audit AFTER INSERT OR UPDATE OR DELETE ON public.report_photos
 FOR EACH ROW EXECUTE FUNCTION public.coffee_capture_record_audit();

-- Company CRUD uses authenticated identity even for technicians, formerly service-role-only.
CREATE OR REPLACE FUNCTION public.coffee_save_company(p_data jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE role_name text; company_id uuid; parent_id uuid; branch boolean; n text;
BEGIN
 SELECT u.role::text INTO role_name FROM public.users u WHERE u.id=auth.uid() AND u.is_active;
 IF role_name IS NULL OR role_name NOT IN ('admin','super_admin','technician') THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 n:=btrim(coalesce(p_data->>'name',''));
 IF length(n)<2 THEN RAISE EXCEPTION 'Company name is required' USING ERRCODE='22023'; END IF;
 company_id:=nullif(p_data->>'id','')::uuid;
 IF company_id IS NOT NULL THEN
   IF role_name NOT IN ('admin','super_admin') THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
   UPDATE public.companies SET name=n,address=CASE WHEN p_data ? 'address' THEN nullif(p_data->>'address','') ELSE address END,city=CASE WHEN p_data ? 'city' THEN nullif(p_data->>'city','') ELSE city END,
     state=CASE WHEN p_data ? 'state' THEN nullif(p_data->>'state','') ELSE state END,postal_code=CASE WHEN p_data ? 'postal_code' THEN nullif(p_data->>'postal_code','') ELSE postal_code END,
     contact_name=CASE WHEN p_data ? 'contact_name' THEN nullif(p_data->>'contact_name','') ELSE contact_name END,contact_email=CASE WHEN p_data ? 'contact_email' THEN nullif(p_data->>'contact_email','') ELSE contact_email END,
     contact_phone=CASE WHEN p_data ? 'contact_phone' THEN nullif(p_data->>'contact_phone','') ELSE contact_phone END,notes=CASE WHEN p_data ? 'notes' THEN nullif(p_data->>'notes','') ELSE notes END,
     is_active=coalesce((p_data->>'is_active')::boolean,is_active),
     branch_name=CASE WHEN is_branch AND p_data ? 'branch_name' THEN coalesce(nullif(btrim(p_data->>'branch_name'),''),branch_name) ELSE branch_name END
   WHERE id=company_id;
   IF NOT FOUND THEN RAISE EXCEPTION 'Company not found' USING ERRCODE='22023'; END IF;
 ELSE
   branch:=coalesce((p_data->>'is_branch')::boolean,false);
   parent_id:=nullif(p_data->>'parent_company_id','')::uuid;
   IF branch AND (parent_id IS NULL OR nullif(btrim(p_data->>'branch_name'),'') IS NULL OR
      NOT EXISTS(SELECT 1 FROM public.companies c WHERE c.id=parent_id AND c.is_active AND c.parent_company_id IS NULL))
     THEN RAISE EXCEPTION 'Valid parent company and branch name are required' USING ERRCODE='22023'; END IF;
   IF NOT branch AND parent_id IS NOT NULL THEN RAISE EXCEPTION 'Invalid parent company' USING ERRCODE='22023'; END IF;
   INSERT INTO public.companies(name,address,city,state,postal_code,contact_name,contact_email,contact_phone,notes,is_active,parent_company_id,branch_name,is_branch)
    VALUES(n,nullif(p_data->>'address',''),nullif(p_data->>'city',''),nullif(p_data->>'state',''),
      nullif(p_data->>'postal_code',''),nullif(p_data->>'contact_name',''),nullif(p_data->>'contact_email',''),
      nullif(p_data->>'contact_phone',''),nullif(p_data->>'notes',''),CASE WHEN role_name='technician' THEN true ELSE coalesce((p_data->>'is_active')::boolean,true) END,
      parent_id,CASE WHEN branch THEN btrim(p_data->>'branch_name') ELSE NULL END,branch)
    RETURNING id INTO company_id;
 END IF;
 RETURN company_id;
END $$;
REVOKE ALL ON FUNCTION public.coffee_save_company(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.coffee_save_company(jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.coffee_delete_company(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.users u WHERE u.id=auth.uid() AND u.is_active AND u.role::text IN ('super_admin','admin')) THEN
   RAISE EXCEPTION 'Access denied' USING ERRCODE='42501';
 END IF;
 DELETE FROM public.companies WHERE id=p_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Company not found' USING ERRCODE='22023'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.coffee_delete_company(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.coffee_delete_company(uuid) TO authenticated;
COMMIT;
