-- Shared administrator navigation order; only Super Admin may save changes.
BEGIN;
CREATE TABLE IF NOT EXISTS public.coffee_admin_menu_order (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 menu_order text[] NOT NULL DEFAULT '{}' CHECK (cardinality(menu_order)<=48 AND length(coalesce(array_to_string(menu_order,'|'),''))<=2048),
 updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.coffee_admin_menu_order(singleton) VALUES(true) ON CONFLICT DO NOTHING;
ALTER TABLE public.coffee_admin_menu_order ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coffee_admin_menu_order FROM PUBLIC,anon,authenticated;
GRANT SELECT,UPDATE(menu_order,updated_at) ON public.coffee_admin_menu_order TO authenticated;
GRANT ALL ON public.coffee_admin_menu_order TO service_role;
DROP POLICY IF EXISTS coffee_admin_menu_read ON public.coffee_admin_menu_order;
CREATE POLICY coffee_admin_menu_read ON public.coffee_admin_menu_order FOR SELECT TO authenticated
 USING(public.get_user_role(auth.uid()) IN ('admin','super_admin'));
DROP POLICY IF EXISTS coffee_admin_menu_save ON public.coffee_admin_menu_order;
CREATE POLICY coffee_admin_menu_save ON public.coffee_admin_menu_order FOR UPDATE TO authenticated
 USING(public.get_user_role(auth.uid())='super_admin')
 WITH CHECK(public.get_user_role(auth.uid())='super_admin');
COMMIT;
SELECT to_regclass('public.coffee_admin_menu_order') IS NOT NULL AS menu_order_ready,
 (SELECT relrowsecurity FROM pg_class WHERE oid='public.coffee_admin_menu_order'::regclass) AS menu_order_rls_ready,
 NOT has_table_privilege('anon','public.coffee_admin_menu_order','SELECT') AS menu_order_private;
