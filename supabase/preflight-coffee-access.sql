-- Read-only preflight: metadata / booleans only. Does not read customer or report records.
SELECT c.relname AS relation, c.relrowsecurity AS rls_enabled,
 has_table_privilege('anon', c.oid, 'SELECT') AS anon_select_grant,
 EXISTS(SELECT 1 FROM pg_policies p WHERE p.schemaname='public' AND p.tablename=c.relname AND p.cmd IN ('SELECT','ALL') AND COALESCE(p.qual,'')='true' AND ('public'=ANY(p.roles) OR 'anon'=ANY(p.roles))) AS unconditional_public_policy,
 COALESCE('security_invoker=true'=ANY(c.reloptions),false) AS invoker_view
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relname IN ('users','companies','technicians','service_reports','report_photos','dynamic_forms','report_summary','report_trash','record_audit_history')
ORDER BY c.relname;
SELECT to_regprocedure('public.coffee_shared_report(uuid)') IS NOT NULL shared_report_ready,
 EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='coffee_protect_profile' AND NOT tgisinternal) profile_guard_ready,
 EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='handle_new_user' AND p.prosrc NOT LIKE '%raw_user_meta_data->>''role''%') signup_role_guard_ready;
SELECT id AS bucket, public AS public_object_urls FROM storage.buckets WHERE id IN ('service-photos','service-reports');
