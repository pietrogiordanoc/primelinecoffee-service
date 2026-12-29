-- Atomic save/submit for CF103 and CF105. No existing records are modified by this migration.
BEGIN;
CREATE TABLE IF NOT EXISTS public.coffee_report_save_receipts (
 report_id uuid PRIMARY KEY REFERENCES public.service_reports(id) ON DELETE CASCADE,
 request_id uuid NOT NULL, actor_id uuid NOT NULL, saved_status text NOT NULL, saved_updated_at timestamptz
);
ALTER TABLE public.coffee_report_save_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coffee_report_save_receipts FROM PUBLIC,anon,authenticated;
ALTER TABLE public.report_photos ADD COLUMN IF NOT EXISTS coffee_equipment_key text,
 ADD COLUMN IF NOT EXISTS coffee_duration_seconds numeric;

CREATE OR REPLACE FUNCTION public.coffee_save_report(
 p_report_id uuid, p_existing boolean, p_request_id uuid,
 p_expected_updated_at timestamptz, p_expected_photo_ids uuid[],
 p_form_id uuid, p_company_id uuid, p_sales_representative_id uuid,
 p_status text, p_form_data jsonb, p_signature_url text, p_photos jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 v_actor uuid:=auth.uid();
 v_role public.user_role;
 v_technician uuid;
 v_report public.service_reports%ROWTYPE;
 v_exists boolean;
 v_current_photo_ids uuid[];
 v_keep uuid[]:='{}';
 v_photo jsonb;
 v_photo_id uuid;
 v_index integer:=0;
BEGIN
 SELECT role INTO v_role FROM public.users WHERE id=v_actor AND is_active IS TRUE;
 IF v_role IS NULL OR v_role NOT IN ('technician','admin','super_admin') THEN
   RAISE EXCEPTION 'Access denied' USING ERRCODE='42501';
 END IF;
 SELECT id INTO v_technician FROM public.technicians WHERE user_id=v_actor AND is_active IS TRUE LIMIT 1;
 IF v_role='technician' AND v_technician IS NULL THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 IF p_report_id IS NULL OR p_request_id IS NULL OR p_existing IS NULL OR p_status NOT IN ('draft','submitted')
  OR p_status IS NULL OR jsonb_typeof(p_form_data) IS DISTINCT FROM 'object'
  OR jsonb_typeof(p_photos) IS DISTINCT FROM 'array' OR p_expected_photo_ids IS NULL THEN
  RAISE EXCEPTION 'Invalid report save request' USING ERRCODE='22023';
 END IF;

 -- Serialize retries for the same report UUID, including first creation.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_report_id::text,0));
 SELECT * INTO v_report FROM public.service_reports WHERE id=p_report_id FOR UPDATE;
 v_exists:=FOUND;
 IF v_exists THEN
  IF v_report.deleted_at IS NOT NULL OR (v_role='technician' AND v_report.technician_id IS DISTINCT FROM v_technician) THEN
   RAISE EXCEPTION 'Access denied' USING ERRCODE='42501';
  END IF;
  IF (p_form_id IS NOT NULL AND p_form_id IS DISTINCT FROM v_report.form_id)
   OR (p_company_id IS NOT NULL AND p_company_id IS DISTINCT FROM v_report.company_id) THEN
   RAISE EXCEPTION 'Cannot change a report company or form' USING ERRCODE='42501';
  END IF;
  IF v_report.status::text=p_status AND EXISTS(SELECT 1 FROM public.coffee_report_save_receipts
   WHERE report_id=p_report_id AND request_id=p_request_id AND actor_id=v_actor AND saved_status=p_status AND saved_updated_at IS NOT DISTINCT FROM v_report.updated_at) THEN
   RETURN jsonb_build_object('id',p_report_id,'submitted_now',false,'already_saved',true);
  END IF;
  IF NOT p_existing OR v_report.status::text <> 'draft' THEN
   RAISE EXCEPTION 'This report is no longer an editable draft' USING ERRCODE='42501';
  END IF;
  IF v_report.updated_at IS DISTINCT FROM p_expected_updated_at THEN
   RAISE EXCEPTION 'The draft changed in another session. Reopen it before saving.' USING ERRCODE='40001';
  END IF;
  SELECT COALESCE(array_agg(id ORDER BY id),'{}') INTO v_current_photo_ids FROM public.report_photos WHERE report_id=p_report_id;
  IF v_current_photo_ids IS DISTINCT FROM ARRAY(SELECT unnest(p_expected_photo_ids) ORDER BY 1) THEN
   RAISE EXCEPTION 'The draft attachments changed. Reopen the draft before saving.' USING ERRCODE='40001';
  END IF;
 ELSE
  IF p_existing THEN RAISE EXCEPTION 'Draft not found' USING ERRCODE='42501'; END IF;
  IF cardinality(p_expected_photo_ids)<>0 OR p_form_id IS NULL OR p_company_id IS NULL THEN
   RAISE EXCEPTION 'Invalid new report' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.dynamic_forms WHERE id=p_form_id AND is_active IS TRUE)
   OR NOT EXISTS(SELECT 1 FROM public.companies WHERE id=p_company_id AND is_active IS TRUE) THEN
   RAISE EXCEPTION 'Form or company unavailable' USING ERRCODE='22023';
  END IF;
  -- The existing report-code trigger increments per form. Serialize new reports for that form.
  PERFORM pg_advisory_xact_lock(hashtextextended('coffee-report-code:'||p_form_id::text,0));
  INSERT INTO public.service_reports(id,form_id,company_id,technician_id,sales_representative_id,status,form_data,signature_url,submitted_at)
   VALUES(p_report_id,p_form_id,p_company_id,v_technician,p_sales_representative_id,'draft',p_form_data,p_signature_url,NULL);
 END IF;

 -- Existing files must match the loaded snapshot. Keep IDs and original URLs. Insert only new files.
 FOR v_photo IN SELECT value FROM jsonb_array_elements(p_photos) LOOP
  IF jsonb_typeof(v_photo) IS DISTINCT FROM 'object' OR COALESCE(v_photo->>'file_url','') !~ '^https?://' OR COALESCE(v_photo->>'file_name','')='' THEN
   RAISE EXCEPTION 'Attachment is not fully uploaded' USING ERRCODE='22023';
  END IF;
  v_photo_id:=NULLIF(v_photo->>'existing_id','')::uuid;
  IF v_photo_id IS NOT NULL THEN
   IF NOT (v_photo_id=ANY(p_expected_photo_ids)) OR v_photo_id=ANY(v_keep)
    OR NOT EXISTS(SELECT 1 FROM public.report_photos WHERE id=v_photo_id AND report_id=p_report_id AND file_url=v_photo->>'file_url') THEN
    RAISE EXCEPTION 'Invalid existing attachment' USING ERRCODE='22023';
   END IF;
   UPDATE public.report_photos SET order_index=v_index,
    coffee_equipment_key=NULLIF(v_photo->>'equipment_key',''),
    coffee_duration_seconds=COALESCE(NULLIF(v_photo->>'duration','')::numeric,coffee_duration_seconds)
    WHERE id=v_photo_id AND report_id=p_report_id
    AND (order_index IS DISTINCT FROM v_index OR coffee_equipment_key IS DISTINCT FROM NULLIF(v_photo->>'equipment_key','')
      OR (NULLIF(v_photo->>'duration','') IS NOT NULL AND coffee_duration_seconds IS DISTINCT FROM NULLIF(v_photo->>'duration','')::numeric));
  ELSE
   INSERT INTO public.report_photos(report_id,file_url,thumbnail_url,file_name,file_size,mime_type,order_index,coffee_equipment_key,coffee_duration_seconds)
    VALUES(p_report_id,v_photo->>'file_url',NULLIF(v_photo->>'thumbnail_url',''),v_photo->>'file_name',NULLIF(v_photo->>'file_size','')::int,
      NULLIF(v_photo->>'mime_type',''),v_index,NULLIF(v_photo->>'equipment_key',''),NULLIF(v_photo->>'duration','')::numeric)
    RETURNING id INTO v_photo_id;
  END IF;
  v_keep:=array_append(v_keep,v_photo_id);
  v_index:=v_index+1;
 END LOOP;
 DELETE FROM public.report_photos WHERE report_id=p_report_id AND NOT(id=ANY(v_keep));
 -- Only the intended mutable fields, after media reconciliation succeeds.
 IF v_exists OR p_status='submitted' THEN
  UPDATE public.service_reports SET sales_representative_id=p_sales_representative_id,
   status=p_status::public.report_status,form_data=p_form_data,signature_url=p_signature_url,
   submitted_at=CASE WHEN p_status='submitted' THEN now() ELSE NULL END,
   updated_at=now()
   WHERE id=p_report_id;
 END IF;
 INSERT INTO public.coffee_report_save_receipts(report_id,request_id,actor_id,saved_status,saved_updated_at)
 SELECT p_report_id,p_request_id,v_actor,p_status,updated_at FROM public.service_reports WHERE id=p_report_id
 ON CONFLICT(report_id) DO UPDATE SET request_id=EXCLUDED.request_id,actor_id=EXCLUDED.actor_id,saved_status=EXCLUDED.saved_status,saved_updated_at=EXCLUDED.saved_updated_at;
 RETURN jsonb_build_object('id',p_report_id,'submitted_now',p_status='submitted','already_saved',false);
END $$;
REVOKE ALL ON FUNCTION public.coffee_save_report(uuid,boolean,uuid,timestamptz,uuid[],uuid,uuid,uuid,text,jsonb,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.coffee_save_report(uuid,boolean,uuid,timestamptz,uuid[],uuid,uuid,uuid,text,jsonb,text,jsonb) TO authenticated;
COMMIT;
