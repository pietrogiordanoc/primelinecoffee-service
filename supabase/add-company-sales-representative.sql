-- Company-level staff linkage. Does not change the imported salesperson text or historical report assignments.
BEGIN;
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS sales_representative_id uuid REFERENCES public.users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS companies_sales_representative_idx ON public.companies(sales_representative_id);
-- Defense in depth: direct authenticated company writes cannot bypass staff eligibility.
CREATE OR REPLACE FUNCTION public.coffee_validate_company_sales_representative() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW.sales_representative_id IS NOT DISTINCT FROM OLD.sales_representative_id THEN RETURN NEW; END IF;
 -- A new unlinked company or the foreign key's automatic SET NULL is allowed.
 IF NEW.sales_representative_id IS NULL AND (TG_OP='INSERT' OR pg_trigger_depth()>1) THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.users u WHERE u.id=auth.uid() AND u.is_active AND u.role::text IN ('admin','super_admin')) THEN
   RAISE EXCEPTION 'Access denied' USING ERRCODE='42501';
 END IF;
 IF NEW.sales_representative_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.users u WHERE u.id=NEW.sales_representative_id AND u.is_active AND u.role::text='sales_representative') THEN
   RAISE EXCEPTION 'Select an active sales representative' USING ERRCODE='22023';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.coffee_validate_company_sales_representative() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS coffee_validate_company_sales_representative ON public.companies;
CREATE TRIGGER coffee_validate_company_sales_representative BEFORE INSERT OR UPDATE OF sales_representative_id ON public.companies FOR EACH ROW EXECUTE FUNCTION public.coffee_validate_company_sales_representative();
CREATE OR REPLACE FUNCTION public.coffee_save_company(p_data jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE role_name text; company_id uuid; parent_id uuid; branch boolean; n text; rep_id uuid;
BEGIN
 SELECT u.role::text INTO role_name FROM public.users u WHERE u.id=auth.uid() AND u.is_active;
 IF role_name IS NULL OR role_name NOT IN ('admin','super_admin','technician') THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 n:=btrim(coalesce(p_data->>'name',''));
 IF length(n)<2 THEN RAISE EXCEPTION 'Company name is required' USING ERRCODE='22023'; END IF;
 company_id:=nullif(p_data->>'id','')::uuid;
 IF p_data ? 'sales_representative_id' THEN
   IF role_name NOT IN ('admin','super_admin') THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
   rep_id:=nullif(p_data->>'sales_representative_id','')::uuid;
   IF rep_id IS NOT NULL AND NOT EXISTS (
     SELECT 1 FROM public.users u WHERE u.id=rep_id AND u.is_active IS TRUE AND u.role::text='sales_representative'
   ) THEN RAISE EXCEPTION 'Select an active sales representative' USING ERRCODE='22023'; END IF;
 END IF;
 IF company_id IS NOT NULL THEN
   IF role_name NOT IN ('admin','super_admin') THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
   UPDATE public.companies SET name=n,address=CASE WHEN p_data ? 'address' THEN nullif(p_data->>'address','') ELSE address END,city=CASE WHEN p_data ? 'city' THEN nullif(p_data->>'city','') ELSE city END,
     state=CASE WHEN p_data ? 'state' THEN nullif(p_data->>'state','') ELSE state END,postal_code=CASE WHEN p_data ? 'postal_code' THEN nullif(p_data->>'postal_code','') ELSE postal_code END,
     contact_name=CASE WHEN p_data ? 'contact_name' THEN nullif(p_data->>'contact_name','') ELSE contact_name END,contact_email=CASE WHEN p_data ? 'contact_email' THEN nullif(p_data->>'contact_email','') ELSE contact_email END,
     contact_phone=CASE WHEN p_data ? 'contact_phone' THEN nullif(p_data->>'contact_phone','') ELSE contact_phone END,notes=CASE WHEN p_data ? 'notes' THEN nullif(p_data->>'notes','') ELSE notes END,
     is_active=coalesce((p_data->>'is_active')::boolean,is_active),
     external_ship_to=CASE WHEN p_data ? 'external_ship_to' THEN nullif(btrim(p_data->>'external_ship_to'),'') ELSE external_ship_to END,
     source_salesperson=CASE WHEN p_data ? 'source_salesperson' THEN nullif(btrim(p_data->>'source_salesperson'),'') ELSE source_salesperson END,
     sales_representative_id=CASE WHEN p_data ? 'sales_representative_id' THEN rep_id ELSE sales_representative_id END,
     branch_name=CASE WHEN is_branch AND p_data ? 'branch_name' THEN coalesce(nullif(btrim(p_data->>'branch_name'),''),branch_name) ELSE branch_name END
   WHERE id=company_id;
   IF NOT FOUND THEN RAISE EXCEPTION 'Company not found' USING ERRCODE='22023'; END IF;
 ELSE
   branch:=coalesce((p_data->>'is_branch')::boolean,false);
   parent_id:=nullif(p_data->>'parent_company_id','')::uuid;
   IF branch AND (parent_id IS NULL OR nullif(btrim(p_data->>'branch_name'),'') IS NULL OR
      NOT EXISTS(SELECT 1 FROM public.companies c WHERE c.id=parent_id AND c.is_active AND c.parent_company_id IS NULL))
     THEN RAISE EXCEPTION 'Valid parent company and branch name are required' USING ERRCODE='22023'; END IF;
   IF NOT branch AND parent_id IS NOT NULL THEN RAISE EXCEPTION 'Invalid parent company' USING ERRCODE='22023'; END IF;
   INSERT INTO public.companies(name,address,city,state,postal_code,contact_name,contact_email,contact_phone,notes,is_active,parent_company_id,branch_name,is_branch,external_ship_to,source_salesperson,sales_representative_id)
    VALUES(n,nullif(p_data->>'address',''),nullif(p_data->>'city',''),nullif(p_data->>'state',''),
      nullif(p_data->>'postal_code',''),nullif(p_data->>'contact_name',''),nullif(p_data->>'contact_email',''),
      nullif(p_data->>'contact_phone',''),nullif(p_data->>'notes',''),CASE WHEN role_name='technician' THEN true ELSE coalesce((p_data->>'is_active')::boolean,true) END,
      parent_id,CASE WHEN branch THEN btrim(p_data->>'branch_name') ELSE NULL END,branch,
      CASE WHEN role_name IN ('admin','super_admin') THEN nullif(btrim(p_data->>'external_ship_to'),'') END,
      CASE WHEN role_name IN ('admin','super_admin') THEN nullif(btrim(p_data->>'source_salesperson'),'') END,rep_id)
    RETURNING id INTO company_id;
 END IF;
 RETURN company_id;
END $$;
REVOKE ALL ON FUNCTION public.coffee_save_company(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.coffee_save_company(jsonb) TO authenticated;
COMMIT;
