-- Share only the correction text and date already intended for report viewers.
-- No internal comments, audit, author identity, amended_data or additional attachments.
-- Preserve the published report status allowlist; Trash, drafts and voided reports stay private.
BEGIN;
REVOKE ALL ON public.report_amendments FROM PUBLIC,anon;
CREATE OR REPLACE FUNCTION public.coffee_shared_report(p_report_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object(
   'id',r.id,'report_code',r.report_code,'status',r.status,'submitted_at',r.submitted_at,
   'signature_url',r.signature_url,'notes',r.notes,
   'form_data',COALESCE((SELECT jsonb_object_agg(k,v) FROM jsonb_each(r.form_data) AS z(k,v)
     WHERE k IN ('technicianName','serviceDate','property','serviceType','customerName','summary','equipmentRecords','customerPrintName','customerSignature','additional_notes')),'{}'::jsonb),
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
