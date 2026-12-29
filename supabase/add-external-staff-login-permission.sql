-- Corporate email codes are automatic for existing active staff. Other domains
-- need an explicit Coffee Staff permission; password authentication is unchanged.
BEGIN;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS allow_external_email_login boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.coffee_staff_email_allowed(p_email text,p_allowed boolean)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT coalesce(lower(trim(p_email)) ~ '^[^@[:space:]]+@primelinedist\.com$',false) OR coalesce(p_allowed,false)
$$;
CREATE OR REPLACE FUNCTION public.coffee_guard_external_login_permission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 -- Only the verified staff-management service or database administrator can set this flag.
 -- A signed-in person cannot grant permission by updating their own profile or other rows directly.
 IF auth.uid() IS NOT NULL AND (
   (TG_OP='INSERT' AND NEW.allow_external_email_login IS TRUE)
   OR (TG_OP='UPDATE' AND (NEW.allow_external_email_login IS DISTINCT FROM OLD.allow_external_email_login
      OR (NEW.allow_external_email_login IS TRUE AND lower(trim(NEW.email)) IS DISTINCT FROM lower(trim(OLD.email)))))
 ) THEN RAISE EXCEPTION 'External email login permission requires staff administration' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS coffee_guard_external_login_permission ON public.users;
CREATE TRIGGER coffee_guard_external_login_permission BEFORE INSERT OR UPDATE ON public.users
 FOR EACH ROW EXECUTE FUNCTION public.coffee_guard_external_login_permission();
REVOKE ALL ON FUNCTION public.coffee_guard_external_login_permission() FROM PUBLIC,anon,authenticated;

-- Editing staff permissions is limited to authenticated Admin/Super Admin users.
-- The result contains only existing profile IDs and permission flags, no email addresses.
CREATE OR REPLACE FUNCTION public.coffee_staff_login_permissions()
RETURNS TABLE(user_id uuid,allow_external_email_login boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF public.get_user_role(auth.uid()) IS NULL OR public.get_user_role(auth.uid()) NOT IN ('admin','super_admin') THEN
  RAISE EXCEPTION 'Access denied' USING ERRCODE='42501';
 END IF;
 RETURN QUERY SELECT u.id,u.allow_external_email_login FROM public.users u;
END $$;
REVOKE ALL ON FUNCTION public.coffee_staff_login_permissions() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.coffee_staff_login_permissions() TO authenticated;

-- Existing service-only auth lookup is used for both sign-in and password recovery,
-- before issue and again before a session/password change is committed.
CREATE OR REPLACE FUNCTION public.coffee_recovery_staff(p_email text)
RETURNS TABLE(id uuid,email text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT u.id,u.email FROM public.users u
 WHERE lower(u.email)=lower(trim(p_email)) AND u.is_active IS TRUE
 AND u.role IN ('technician','admin','super_admin','sales_representative')
 AND public.coffee_staff_email_allowed(u.email,u.allow_external_email_login)
 AND (u.role<>'technician' OR EXISTS(SELECT 1 FROM public.technicians t WHERE t.user_id=u.id AND t.is_active IS TRUE))
$$;
REVOKE ALL ON FUNCTION public.coffee_recovery_staff(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.coffee_recovery_staff(text) TO service_role;

CREATE OR REPLACE FUNCTION public.coffee_login_issue(p_email_hash text,p_account_id uuid,p_code_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_email_hash IS NULL OR p_email_hash !~ '^[0-9a-f]{64}$' OR p_code_hash IS NULL OR p_code_hash !~ '^[0-9a-f]{64}$' OR p_account_id IS NULL THEN
  RAISE EXCEPTION 'Invalid login challenge' USING ERRCODE='22023';
 END IF;
 DELETE FROM public.coffee_login_challenges WHERE expires_at<clock_timestamp()-interval '1 day';
 IF NOT EXISTS(SELECT 1 FROM public.users u WHERE u.id=p_account_id AND u.is_active IS TRUE AND u.role IN ('technician','admin','super_admin','sales_representative')
  AND public.coffee_staff_email_allowed(u.email,u.allow_external_email_login)
  AND (u.role<>'technician' OR EXISTS(SELECT 1 FROM public.technicians t WHERE t.user_id=u.id AND t.is_active IS TRUE))) THEN RETURN false; END IF;
 INSERT INTO public.coffee_login_challenges(email_hash,account_id,code_hash,expires_at,consumed_at)
 VALUES(p_email_hash,p_account_id,p_code_hash,clock_timestamp()+interval '10 minutes',NULL)
 ON CONFLICT(email_hash) DO UPDATE SET account_id=EXCLUDED.account_id,code_hash=EXCLUDED.code_hash,expires_at=EXCLUDED.expires_at,consumed_at=NULL;
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION public.coffee_login_consume(p_email_hash text,p_account_id uuid,p_code_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 UPDATE public.coffee_login_challenges c SET consumed_at=clock_timestamp()
 WHERE c.email_hash=p_email_hash AND c.account_id=p_account_id AND c.code_hash=p_code_hash AND c.consumed_at IS NULL AND c.expires_at>clock_timestamp()
 AND EXISTS(SELECT 1 FROM public.users u WHERE u.id=p_account_id AND u.is_active IS TRUE AND u.role IN ('technician','admin','super_admin','sales_representative')
  AND public.coffee_staff_email_allowed(u.email,u.allow_external_email_login)
  AND (u.role<>'technician' OR EXISTS(SELECT 1 FROM public.technicians t WHERE t.user_id=u.id AND t.is_active IS TRUE)));
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.coffee_login_issue(text,uuid,text),public.coffee_login_consume(text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.coffee_login_issue(text,uuid,text),public.coffee_login_consume(text,uuid,text) TO service_role;
COMMIT;
