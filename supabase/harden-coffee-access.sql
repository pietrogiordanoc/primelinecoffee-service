-- Must be applied BEFORE real company data is imported; no data is deleted or updated.
-- Existing staff remains unchanged. New unprovisioned auth accounts are inactive.
BEGIN;
CREATE OR REPLACE FUNCTION public.get_user_role(user_id uuid)
RETURNS public.user_role
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT u.role FROM public.users u WHERE u.id=user_id AND u.is_active IS TRUE AND (u.role <> 'technician' OR EXISTS (SELECT 1 FROM public.technicians t WHERE t.user_id=u.id AND t.is_active IS TRUE));
$$;
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO public.users(id,email,full_name,role,is_active)
 VALUES (NEW.id,NEW.email,COALESCE(NEW.raw_user_meta_data->>'full_name','User'),'technician',false);
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.coffee_protect_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NOT NULL AND public.get_user_role(auth.uid()) IS DISTINCT FROM 'super_admin'
  AND (NEW.id IS DISTINCT FROM OLD.id OR NEW.role IS DISTINCT FROM OLD.role OR NEW.is_active IS DISTINCT FROM OLD.is_active OR NEW.email IS DISTINCT FROM OLD.email) THEN
  RAISE EXCEPTION 'Profile security fields require a Super Admin' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS coffee_protect_profile ON public.users;
CREATE TRIGGER coffee_protect_profile BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.coffee_protect_profile();
-- Preserve current authenticated access, remove unconditional public policies and anonymous table access.
DROP POLICY IF EXISTS "Public can view service reports" ON public.service_reports;
DROP POLICY IF EXISTS "Public can view report photos" ON public.report_photos;
DROP POLICY IF EXISTS "Public can view companies" ON public.companies;
DROP POLICY IF EXISTS "Public can view forms" ON public.dynamic_forms;
DROP POLICY IF EXISTS "Public can view technicians" ON public.technicians;
DROP POLICY IF EXISTS "Public can view users" ON public.users;
REVOKE ALL ON public.service_reports, public.report_photos, public.companies, public.dynamic_forms, public.technicians, public.users, public.form_fields, public.technician_companies, public.activity_logs, public.email_logs, public.system_settings FROM PUBLIC, anon;
ALTER VIEW IF EXISTS public.report_summary SET (security_invoker=true);
ALTER VIEW IF EXISTS public.report_trash SET (security_invoker=true);
REVOKE ALL ON public.report_summary, public.report_trash FROM PUBLIC, anon;
-- Prevent unknown legacy permissive policies from admitting inactive/unprovisioned users.
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['service_reports','report_photos','companies','dynamic_forms','technicians','form_fields','technician_companies','activity_logs','email_logs','system_settings']
 LOOP
  EXECUTE format('DROP POLICY IF EXISTS coffee_active_staff ON public.%I',t);
  EXECUTE format('CREATE POLICY coffee_active_staff ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.get_user_role(auth.uid()) IS NOT NULL) WITH CHECK (public.get_user_role(auth.uid()) IS NOT NULL)',t);
 END LOOP;
END $$;
-- Keep active sales representatives available when filling forms; preserve enabled staff directory.
CREATE OR REPLACE FUNCTION public.coffee_staff_directory_enabled()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT COALESCE((SELECT technicians_can_view_staff FROM public.system_settings LIMIT 1),false)
$$;
REVOKE ALL ON FUNCTION public.coffee_staff_directory_enabled() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.coffee_staff_directory_enabled() TO authenticated;
DROP POLICY IF EXISTS coffee_users_active_guard ON public.users;
CREATE POLICY coffee_users_active_guard ON public.users AS RESTRICTIVE FOR SELECT TO authenticated
 USING (auth.uid()=id OR public.get_user_role(auth.uid()) IS NOT NULL);
DROP POLICY IF EXISTS coffee_active_staff_directory ON public.users;
CREATE POLICY coffee_active_staff_directory ON public.users FOR SELECT TO authenticated
 USING (is_active IS TRUE AND public.get_user_role(auth.uid())='technician' AND (role='sales_representative' OR public.coffee_staff_directory_enabled()));
-- Staff directory RPC is not public; existing authorization is retained.
CREATE OR REPLACE FUNCTION public.get_all_staff()
RETURNS TABLE (
  id UUID,
  user_id UUID,
  full_name TEXT,
  email TEXT,
  phone TEXT,
  role public.user_role,
  is_active BOOLEAN,
  can_view_all_reports BOOLEAN,
  created_at TIMESTAMPTZ
)
SECURITY DEFINER SET search_path=pg_catalog
AS $$
DECLARE
  user_role public.user_role;
  allow_technicians BOOLEAN;
BEGIN
  -- Get the current user's role
  SELECT public.get_user_role(auth.uid()) INTO user_role;

  -- Check if user is admin or super_admin
  IF user_role IN ('super_admin', 'admin') THEN
    -- Admins always have access
    NULL; -- Continue
  ELSIF user_role = 'technician' THEN
    -- Check if technicians are allowed to view staff
    SELECT technicians_can_view_staff INTO allow_technicians
    FROM public.system_settings
    LIMIT 1;

    IF NOT COALESCE(allow_technicians, false) THEN
      RAISE EXCEPTION 'Access denied. Technicians are not allowed to view staff directory.';
    END IF;
  ELSE
    -- Other roles have no access
    RAISE EXCEPTION 'Access denied. Admin or technician role required.';
  END IF;

  -- Return all users with their technician data if applicable
  RETURN QUERY
  SELECT
    COALESCE(t.id, u.id) as id,
    u.id as user_id,
    u.full_name,
    u.email,
    u.phone,
    u.role,
    COALESCE(t.is_active, u.is_active) as is_active,
    COALESCE(t.can_view_all_reports, false) as can_view_all_reports,
    u.created_at
  FROM public.users u
  LEFT JOIN public.technicians t ON t.user_id = u.id
  ORDER BY u.created_at DESC;
END;
$$ LANGUAGE plpgsql;


REVOKE EXECUTE ON FUNCTION public.get_all_staff() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_all_staff() TO authenticated;
-- Storage public object URLs continue working for existing public report links.
-- Restrict metadata listing for anonymous visitors (public URLs are NOT secret).
DROP POLICY IF EXISTS "Public can view signatures" ON storage.objects;
DROP POLICY IF EXISTS coffee_disable_anon_report_listing ON storage.objects;
CREATE POLICY coffee_disable_anon_report_listing ON storage.objects AS RESTRICTIVE FOR SELECT TO anon
 USING (bucket_id NOT IN ('service-reports','service-photos'));
DROP POLICY IF EXISTS coffee_disable_inactive_report_listing ON storage.objects;
CREATE POLICY coffee_disable_inactive_report_listing ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated
 USING (bucket_id NOT IN ('service-reports','service-photos') OR public.get_user_role(auth.uid()) IS NOT NULL);
-- Public gallery keeps established link behavior, exposing exactly one UUID and never drafts/deleted reports.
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
   'photos',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',p.id,'file_url',p.file_url,'thumbnail_url',p.thumbnail_url,'file_name',p.file_name,'mime_type',p.mime_type) ORDER BY p.order_index,p.id) FROM public.report_photos p WHERE p.report_id=r.id),'[]'::jsonb))
 FROM public.service_reports r JOIN public.dynamic_forms f ON f.id=r.form_id
 JOIN public.companies c ON c.id=r.company_id LEFT JOIN public.technicians t ON t.id=r.technician_id LEFT JOIN public.users u ON u.id=t.user_id
 LEFT JOIN public.users s ON s.id=r.sales_representative_id
 WHERE r.id=p_report_id AND r.deleted_at IS NULL AND r.status IN ('submitted','reviewed','completed')
$$;
REVOKE ALL ON FUNCTION public.coffee_shared_report(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.coffee_shared_report(uuid) TO anon,authenticated;
COMMIT;
