-- Private recovery rate limits and active-account lookup; no staff or credentials are changed.
BEGIN;
CREATE TABLE IF NOT EXISTS public.coffee_recovery_rate_limits (
 resource text PRIMARY KEY, attempts integer NOT NULL CHECK(attempts>0),
 expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS coffee_recovery_rate_expiry ON public.coffee_recovery_rate_limits(expires_at);
ALTER TABLE public.coffee_recovery_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coffee_recovery_rate_limits FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.coffee_recovery_allow(p_kind text,p_identity_hash text,p_ip_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_id integer; v_ip integer; v_window interval; v_identity_limit integer; v_ip_limit integer; v_now timestamptz:=clock_timestamp();
BEGIN
 IF p_kind IS NULL OR p_kind NOT IN ('request','reset','login_request','login_verify')
  OR p_identity_hash IS NULL OR p_identity_hash !~ '^[0-9a-f]{64}$'
  OR p_ip_hash IS NULL OR p_ip_hash !~ '^[0-9a-f]{64}$' THEN
  RAISE EXCEPTION 'Invalid recovery rate request' USING ERRCODE='22023';
 END IF;
 v_window:=interval '1 hour';
 v_identity_limit:=CASE WHEN p_kind IN ('request','login_request') THEN 3 ELSE 6 END;
 v_ip_limit:=CASE WHEN p_kind IN ('request','login_request') THEN 15 ELSE 30 END;
 DELETE FROM public.coffee_recovery_rate_limits WHERE expires_at<v_now-interval '1 day';
 -- All invocations acquire identities in the same order. Attempts are capped to prevent overflow.
 INSERT INTO public.coffee_recovery_rate_limits AS limits(resource,attempts,expires_at)
 VALUES(p_kind||':ip:'||p_ip_hash,1,v_now+v_window)
 ON CONFLICT(resource) DO UPDATE SET attempts=CASE WHEN limits.expires_at<=v_now THEN 1 ELSE least(limits.attempts+1,1000) END,
 expires_at=CASE WHEN limits.expires_at<=v_now THEN v_now+v_window ELSE limits.expires_at END
 RETURNING attempts INTO v_ip;
 IF v_ip>v_ip_limit THEN RETURN false; END IF;
 INSERT INTO public.coffee_recovery_rate_limits AS limits(resource,attempts,expires_at)
 VALUES(p_kind||':identity:'||p_identity_hash,1,v_now+v_window)
 ON CONFLICT(resource) DO UPDATE SET attempts=CASE WHEN limits.expires_at<=v_now THEN 1 ELSE least(limits.attempts+1,1000) END,
 expires_at=CASE WHEN limits.expires_at<=v_now THEN v_now+v_window ELSE limits.expires_at END
 RETURNING attempts INTO v_id;
 RETURN v_id<=v_identity_limit;
END $$;
REVOKE ALL ON FUNCTION public.coffee_recovery_allow(text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.coffee_recovery_allow(text,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.coffee_recovery_staff(p_email text)
RETURNS TABLE(id uuid,email text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT u.id,u.email FROM public.users u
 WHERE lower(u.email)=lower(trim(p_email)) AND u.is_active IS TRUE
 AND u.role IN ('technician','admin','super_admin','sales_representative')
 AND (u.role<>'technician' OR EXISTS(SELECT 1 FROM public.technicians t WHERE t.user_id=u.id AND t.is_active IS TRUE))
$$;
REVOKE ALL ON FUNCTION public.coffee_recovery_staff(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.coffee_recovery_staff(text) TO service_role;
-- Login challenges are independent of recovery tokens. Only exact issued OTPs
-- may reach Supabase's OTP verification endpoint through the custom login route.
CREATE TABLE IF NOT EXISTS public.coffee_login_challenges(
 email_hash text PRIMARY KEY, account_id uuid NOT NULL, code_hash text NOT NULL,
 expires_at timestamptz NOT NULL, consumed_at timestamptz
);
CREATE INDEX IF NOT EXISTS coffee_login_challenges_expiry ON public.coffee_login_challenges(expires_at);
ALTER TABLE public.coffee_login_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coffee_login_challenges FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.coffee_login_issue(p_email_hash text,p_account_id uuid,p_code_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_email_hash IS NULL OR p_email_hash !~ '^[0-9a-f]{64}$' OR p_code_hash IS NULL OR p_code_hash !~ '^[0-9a-f]{64}$' OR p_account_id IS NULL THEN
  RAISE EXCEPTION 'Invalid login challenge' USING ERRCODE='22023';
 END IF;
 DELETE FROM public.coffee_login_challenges WHERE expires_at<clock_timestamp()-interval '1 day';
 IF NOT EXISTS(SELECT 1 FROM public.users u WHERE u.id=p_account_id AND u.is_active IS TRUE AND u.role IN ('technician','admin','super_admin','sales_representative')
  AND (u.role<>'technician' OR EXISTS(SELECT 1 FROM public.technicians t WHERE t.user_id=u.id AND t.is_active IS TRUE))) THEN RETURN false; END IF;
 INSERT INTO public.coffee_login_challenges(email_hash,account_id,code_hash,expires_at,consumed_at)
 VALUES(p_email_hash,p_account_id,p_code_hash,clock_timestamp()+interval '10 minutes',NULL)
 ON CONFLICT(email_hash) DO UPDATE SET account_id=EXCLUDED.account_id,code_hash=EXCLUDED.code_hash,expires_at=EXCLUDED.expires_at,consumed_at=NULL;
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION public.coffee_login_consume(p_email_hash text,p_account_id uuid,p_code_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 UPDATE public.coffee_login_challenges SET consumed_at=clock_timestamp()
 WHERE email_hash=p_email_hash AND account_id=p_account_id AND code_hash=p_code_hash AND consumed_at IS NULL AND expires_at>clock_timestamp();
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.coffee_login_issue(text,uuid,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.coffee_login_consume(text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.coffee_login_issue(text,uuid,text),public.coffee_login_consume(text,uuid,text) TO service_role;
COMMIT;
