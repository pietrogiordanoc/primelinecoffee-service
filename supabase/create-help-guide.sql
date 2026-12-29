-- Coffee Service staff knowledge library. Safe to rerun.
BEGIN;
CREATE TABLE IF NOT EXISTS public.coffee_help_articles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  category text NOT NULL CHECK (length(btrim(category)) BETWEEN 1 AND 80),
  content text NOT NULL CHECK (length(btrim(content)) BETWEEN 1 AND 40000),
  is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  search_text text GENERATED ALWAYS AS (title || ' ' || category || ' ' || content) STORED
);
ALTER TABLE public.coffee_help_articles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coffee_help_articles FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.coffee_help_articles TO authenticated;
GRANT ALL ON public.coffee_help_articles TO service_role;
DROP POLICY IF EXISTS coffee_help_read ON public.coffee_help_articles;
CREATE POLICY coffee_help_read ON public.coffee_help_articles FOR SELECT TO authenticated
 USING (public.get_user_role(auth.uid()) IN ('admin','super_admin') OR
        (public.get_user_role(auth.uid()) = 'technician' AND is_published));
DROP POLICY IF EXISTS coffee_help_insert ON public.coffee_help_articles;
CREATE POLICY coffee_help_insert ON public.coffee_help_articles FOR INSERT TO authenticated
 WITH CHECK (public.get_user_role(auth.uid()) IN ('admin','super_admin'));
DROP POLICY IF EXISTS coffee_help_update ON public.coffee_help_articles;
CREATE POLICY coffee_help_update ON public.coffee_help_articles FOR UPDATE TO authenticated
 USING (public.get_user_role(auth.uid()) IN ('admin','super_admin'))
 WITH CHECK (public.get_user_role(auth.uid()) IN ('admin','super_admin'));
CREATE INDEX IF NOT EXISTS coffee_help_articles_updated_idx ON public.coffee_help_articles(updated_at DESC);
INSERT INTO public.coffee_help_articles(id,title,category,content,is_published) VALUES
 ('00000000-0000-0000-0000-000000000231','Sign in to Coffee Service','Getting started','Enter your authorized staff email and request a six-digit sign-in code. Check your inbox and enter the code. Your session lasts up to 24 hours. Use Sign out when you finish on a shared device.',true),
 ('00000000-0000-0000-0000-000000000232','Create and save a service report','Reports','Select the company or branch, then select CF103 or CF105. Complete the applicable fields. Use Save Draft to continue later from History. Review the report before sending it.',true),
 ('00000000-0000-0000-0000-000000000233','Capture a customer signature','Reports','A customer signature is optional. On a phone, choose Capture signature and rotate the phone horizontally. Sign in the large area, use Clear / Try again if necessary, then choose Done. Close without saving to keep the previous signature.',true)
 ON CONFLICT (id) DO NOTHING;
COMMIT;
SELECT to_regclass('public.coffee_help_articles') IS NOT NULL AS help_library_ready,
  NOT has_table_privilege('anon','public.coffee_help_articles','SELECT') AS help_private,
  (SELECT relrowsecurity FROM pg_class WHERE oid='public.coffee_help_articles'::regclass) AS help_rls_ready;
