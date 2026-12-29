-- Minimal append-only staff access log. No passwords, tokens, raw IP addresses or
-- email addresses are stored. Failure identities are only matched staff targets.
BEGIN;
CREATE TABLE IF NOT EXISTS public.coffee_staff_access_log (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 event text NOT NULL CHECK(event IN ('sign_in','sign_in_failed','code_requested','code_request_failed','sign_out','session_expired')),
 method text NOT NULL CHECK(method IN ('password','email_code','session')),
 staff_id uuid,
 staff_name text,
 staff_role text,
 device text NOT NULL DEFAULT 'Unknown',
 browser text NOT NULL DEFAULT 'Unknown',
 city text,
 region text,
 country text,
 latitude numeric(5,2) CHECK(latitude BETWEEN -90 AND 90),
 longitude numeric(5,2) CHECK(longitude BETWEEN -180 AND 180),
 session_hash text CHECK(session_hash IS NULL OR session_hash ~ '^[0-9a-f]{64}$'),
 search_text text GENERATED ALWAYS AS (coalesce(staff_name,'Unknown')||' '||coalesce(staff_role,'')||' '||event||' '||method||' '||device||' '||browser||' '||coalesce(city,'')||' '||coalesce(region,'')||' '||coalesce(country,'')) STORED
);
CREATE INDEX IF NOT EXISTS coffee_staff_access_log_time ON public.coffee_staff_access_log(occurred_at DESC,id);
CREATE UNIQUE INDEX IF NOT EXISTS coffee_staff_access_log_session_event ON public.coffee_staff_access_log(session_hash,event) WHERE session_hash IS NOT NULL AND event IN ('sign_in','sign_out','session_expired');
ALTER TABLE public.coffee_staff_access_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coffee_staff_access_log FROM PUBLIC,anon,authenticated,service_role;
-- Do not expose the hashed session identity or stored search helper beyond query filtering.
GRANT SELECT(id,occurred_at,event,method,staff_id,staff_name,staff_role,device,browser,city,region,country,latitude,longitude,search_text) ON public.coffee_staff_access_log TO authenticated;
DROP POLICY IF EXISTS "Nontechnical staff read access log" ON public.coffee_staff_access_log;
CREATE POLICY "Nontechnical staff read access log" ON public.coffee_staff_access_log FOR SELECT TO authenticated
 USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id=auth.uid() AND u.is_active IS TRUE AND u.role::text IN ('super_admin','admin','sales_representative')));

CREATE TABLE IF NOT EXISTS public.coffee_access_rate (
 bucket text PRIMARY KEY, attempts integer NOT NULL CHECK(attempts>0), expires_at timestamptz NOT NULL
);
ALTER TABLE public.coffee_access_rate ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coffee_access_rate FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.coffee_access_allow(p_kind text,p_hash text,p_limit integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n integer; t timestamptz:=clock_timestamp();
BEGIN
 IF p_kind NOT IN ('password_ip','password_identity','access_failures') OR p_hash !~ '^[0-9a-f]{64}$' OR p_limit NOT BETWEEN 1 AND 120 THEN RETURN false; END IF;
 DELETE FROM public.coffee_access_rate WHERE expires_at<t-interval '1 hour';
 INSERT INTO public.coffee_access_rate AS r(bucket,attempts,expires_at) VALUES(p_kind||':'||p_hash,1,t+interval '1 hour')
 ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN r.expires_at<=t THEN 1 ELSE least(r.attempts+1,1000) END,
 expires_at=CASE WHEN r.expires_at<=t THEN t+interval '1 hour' ELSE r.expires_at END
 RETURNING attempts INTO n;
 RETURN n<=p_limit;
END $$;
REVOKE ALL ON FUNCTION public.coffee_access_allow(text,text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.coffee_access_allow(text,text,integer) TO service_role;

CREATE OR REPLACE FUNCTION public.coffee_record_access(p_event text,p_method text,p_staff_id uuid,p_device text,p_browser text,p_city text,p_region text,p_country text,p_latitude numeric,p_longitude numeric,p_session_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor record; sid uuid; n text; r text;
BEGIN
 IF p_event NOT IN ('sign_in','sign_in_failed','code_requested','code_request_failed','sign_out','session_expired')
 OR p_method NOT IN ('password','email_code','session') THEN RETURN false; END IF;
 IF p_device NOT IN ('Desktop','Mobile','Tablet','Unknown') OR p_browser NOT IN ('Chrome','Edge','Safari','Firefox','Opera','Samsung Internet','Other','Unknown') THEN RETURN false; END IF;
 IF p_staff_id IS NOT NULL THEN
  SELECT u.id,u.full_name,u.role::text AS role,u.is_active INTO actor FROM public.users u WHERE u.id=p_staff_id;
  IF FOUND THEN sid:=actor.id;n:=left(actor.full_name,150);r:=actor.role; END IF;
 END IF;
 IF p_event IN ('sign_in','sign_out','session_expired') AND sid IS NULL THEN RETURN false; END IF;
 IF p_event='session_expired' AND (p_session_hash IS NULL OR NOT EXISTS(
  SELECT 1 FROM public.coffee_staff_access_log l WHERE l.session_hash=p_session_hash AND l.staff_id=sid
  AND l.event='sign_in' AND l.method='email_code' AND l.occurred_at<=clock_timestamp()-interval '24 hours'
 )) THEN RETURN false; END IF;
 INSERT INTO public.coffee_staff_access_log(event,method,staff_id,staff_name,staff_role,device,browser,city,region,country,latitude,longitude,session_hash)
 VALUES(p_event,p_method,sid,n,r,p_device,p_browser,left(p_city,80),left(p_region,80),left(p_country,80),round(p_latitude,2),round(p_longitude,2),p_session_hash)
 ON CONFLICT DO NOTHING;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.coffee_record_access(text,text,uuid,text,text,text,text,text,numeric,numeric,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.coffee_record_access(text,text,uuid,text,text,text,text,text,numeric,numeric,text) TO service_role;
COMMIT;
SELECT to_regclass('public.coffee_staff_access_log') IS NOT NULL AS access_log_ready,
 to_regprocedure('public.coffee_record_access(text,text,uuid,text,text,text,text,text,numeric,numeric,text)') IS NOT NULL AS capture_ready,
 NOT has_table_privilege('authenticated','public.coffee_staff_access_log','INSERT,UPDATE,DELETE') AS direct_write_blocked;
