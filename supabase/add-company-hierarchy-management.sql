-- Manual, reversible company hierarchy changes. No records are reclassified by this migration.
-- Run after branch support and the company audit-history migration.
BEGIN;

-- Database-level validation protects existing admin REST writes and the
-- existing company creation RPC, not only the new hierarchy-management RPC.
CREATE OR REPLACE FUNCTION public.coffee_validate_company_hierarchy() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor_role text; parent_row public.companies%ROWTYPE;
BEGIN
  IF TG_OP='UPDATE' AND (NEW.parent_company_id,NEW.branch_name,NEW.is_branch)
      IS NOT DISTINCT FROM (OLD.parent_company_id,OLD.branch_name,OLD.is_branch) THEN
    RETURN NEW;
  END IF;

  -- Normal standalone inserts (including the existing SQL import) are unchanged.
  IF TG_OP='INSERT' AND NEW.parent_company_id IS NULL AND NEW.is_branch IS FALSE
     AND NEW.branch_name IS NULL THEN RETURN NEW; END IF;

  SELECT u.role::text INTO actor_role FROM public.users u
    WHERE u.id=auth.uid() AND u.is_active IS TRUE;
  IF TG_OP='UPDATE' AND (actor_role IS NULL OR actor_role NOT IN ('admin','super_admin')) THEN
    RAISE EXCEPTION 'Only active administrators can change an existing company structure' USING ERRCODE='42501';
  END IF;
  IF TG_OP='INSERT' AND (actor_role IS NULL OR actor_role NOT IN ('admin','super_admin','technician')) THEN
    RAISE EXCEPTION 'Access denied' USING ERRCODE='42501';
  END IF;

  -- Serialize hierarchy operations, including branch inserts made through the
  -- original creation workflow. This prevents a concurrent branch creation
  -- from racing a parent-to-branch conversion.
  PERFORM pg_advisory_xact_lock(17383,27105);

  IF NEW.parent_company_id IS NULL THEN
    IF NEW.is_branch IS DISTINCT FROM false OR NEW.branch_name IS NOT NULL THEN
      RAISE EXCEPTION 'A main company cannot have a branch name or parent' USING ERRCODE='22023';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.is_branch IS DISTINCT FROM true OR nullif(btrim(NEW.branch_name),'') IS NULL OR length(btrim(NEW.branch_name))>200 THEN
    RAISE EXCEPTION 'A branch requires a location name of 1–200 characters' USING ERRCODE='22023';
  END IF;
  IF NEW.parent_company_id=NEW.id THEN
    RAISE EXCEPTION 'A company cannot be its own parent' USING ERRCODE='22023';
  END IF;

  SELECT * INTO parent_row FROM public.companies WHERE id=NEW.parent_company_id FOR SHARE;
  IF NOT FOUND OR parent_row.is_active IS NOT TRUE OR parent_row.parent_company_id IS NOT NULL OR parent_row.is_branch IS NOT FALSE THEN
    RAISE EXCEPTION 'Select an existing active main company, not another branch' USING ERRCODE='22023';
  END IF;
  IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM public.companies c WHERE c.parent_company_id=NEW.id) THEN
    RAISE EXCEPTION 'This company has branches. Move them individually before changing its structure.' USING ERRCODE='22023';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.coffee_validate_company_hierarchy() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS coffee_validate_company_hierarchy ON public.companies;
CREATE TRIGGER coffee_validate_company_hierarchy
 BEFORE INSERT OR UPDATE OF parent_company_id,branch_name,is_branch ON public.companies
 FOR EACH ROW EXECUTE FUNCTION public.coffee_validate_company_hierarchy();

-- Explicit destination, expected original hierarchy and location name are
-- supplied by the administrator's confirmation. Only these three columns
-- change; the existing audit trigger records the actual before/after values.
CREATE OR REPLACE FUNCTION public.coffee_set_company_hierarchy(
 p_company_id uuid, p_parent_company_id uuid, p_branch_name text,
 p_expected_parent_company_id uuid, p_expected_branch_name text, p_expected_is_branch boolean
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c public.companies%ROWTYPE; next_name text:=nullif(btrim(p_branch_name),''); next_is_branch boolean:=p_parent_company_id IS NOT NULL;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.users u WHERE u.id=auth.uid() AND u.is_active IS TRUE AND u.role::text IN ('admin','super_admin')) THEN
   RAISE EXCEPTION 'Only active administrators can change company structure' USING ERRCODE='42501';
 END IF;
 -- Take the table write lock before the row/advisory locks. Legacy create/update
 -- operations cannot insert a child or change a parent during the transition.
 LOCK TABLE public.companies IN SHARE ROW EXCLUSIVE MODE;
 PERFORM pg_advisory_xact_lock(17383,27105);
 SELECT * INTO c FROM public.companies WHERE id=p_company_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Company not found' USING ERRCODE='22023'; END IF;
 IF (c.parent_company_id,c.branch_name,c.is_branch) IS DISTINCT FROM
    (p_expected_parent_company_id,p_expected_branch_name,p_expected_is_branch) THEN
   RAISE EXCEPTION 'Company structure has changed. Close, refresh, and review it again.' USING ERRCODE='40001';
 END IF;
 IF NOT next_is_branch AND next_name IS NOT NULL THEN
   RAISE EXCEPTION 'A main company cannot have a branch name' USING ERRCODE='22023';
 END IF;
 IF next_is_branch AND next_name IS NULL THEN RAISE EXCEPTION 'Enter a branch / location name' USING ERRCODE='22023'; END IF;
 IF (c.parent_company_id,c.branch_name,c.is_branch) IS NOT DISTINCT FROM
    (p_parent_company_id,next_name,next_is_branch) THEN
   RETURN jsonb_build_object('id',c.id,'parent_company_id',c.parent_company_id,'branch_name',c.branch_name,'is_branch',c.is_branch);
 END IF;

 UPDATE public.companies SET parent_company_id=p_parent_company_id,branch_name=next_name,is_branch=next_is_branch
 WHERE id=p_company_id RETURNING * INTO c;
 RETURN jsonb_build_object('id',c.id,'parent_company_id',c.parent_company_id,'branch_name',c.branch_name,'is_branch',c.is_branch);
END $$;
REVOKE ALL ON FUNCTION public.coffee_set_company_hierarchy(uuid,uuid,text,uuid,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.coffee_set_company_hierarchy(uuid,uuid,text,uuid,text,boolean) TO authenticated;
COMMIT;
