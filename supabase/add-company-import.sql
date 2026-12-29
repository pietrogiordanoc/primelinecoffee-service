-- Source metadata is independent of the application's CUS-xxxx code.
BEGIN;
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS external_ship_to text,
 ADD COLUMN IF NOT EXISTS source_salesperson text;
CREATE UNIQUE INDEX IF NOT EXISTS companies_external_ship_to_unique ON public.companies(lower(btrim(external_ship_to))) WHERE nullif(btrim(external_ship_to),'') IS NOT NULL;
CREATE TABLE IF NOT EXISTS public.company_import_review (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 source_row integer NOT NULL,
 external_ship_to text NOT NULL,
 name text NOT NULL,
 address text,
 city text,
 source_salesperson text,
 reason text NOT NULL,
 resolved_at timestamptz,
 resolved_by uuid,
 company_id uuid
);
ALTER TABLE public.company_import_review ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.company_import_review FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.company_import_review TO authenticated;
DROP POLICY IF EXISTS company_import_review_admin_read ON public.company_import_review;
CREATE POLICY company_import_review_admin_read ON public.company_import_review FOR SELECT TO authenticated
 USING (EXISTS(SELECT 1 FROM public.users u WHERE u.id=auth.uid() AND u.is_active AND u.role::text IN ('admin','super_admin')));
CREATE OR REPLACE FUNCTION public.coffee_save_company(p_data jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE role_name text; company_id uuid; parent_id uuid; branch boolean; n text;
BEGIN
 SELECT u.role::text INTO role_name FROM public.users u WHERE u.id=auth.uid() AND u.is_active;
 IF role_name IS NULL OR role_name NOT IN ('admin','super_admin','technician') THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 n:=btrim(coalesce(p_data->>'name',''));
 IF length(n)<2 THEN RAISE EXCEPTION 'Company name is required' USING ERRCODE='22023'; END IF;
 company_id:=nullif(p_data->>'id','')::uuid;
 IF company_id IS NOT NULL THEN
   IF role_name NOT IN ('admin','super_admin') THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
   UPDATE public.companies SET name=n,address=CASE WHEN p_data ? 'address' THEN nullif(p_data->>'address','') ELSE address END,city=CASE WHEN p_data ? 'city' THEN nullif(p_data->>'city','') ELSE city END,
     state=CASE WHEN p_data ? 'state' THEN nullif(p_data->>'state','') ELSE state END,postal_code=CASE WHEN p_data ? 'postal_code' THEN nullif(p_data->>'postal_code','') ELSE postal_code END,
     contact_name=CASE WHEN p_data ? 'contact_name' THEN nullif(p_data->>'contact_name','') ELSE contact_name END,contact_email=CASE WHEN p_data ? 'contact_email' THEN nullif(p_data->>'contact_email','') ELSE contact_email END,
     contact_phone=CASE WHEN p_data ? 'contact_phone' THEN nullif(p_data->>'contact_phone','') ELSE contact_phone END,notes=CASE WHEN p_data ? 'notes' THEN nullif(p_data->>'notes','') ELSE notes END,
     is_active=coalesce((p_data->>'is_active')::boolean,is_active),
     external_ship_to=CASE WHEN p_data ? 'external_ship_to' THEN nullif(btrim(p_data->>'external_ship_to'),'') ELSE external_ship_to END,
     source_salesperson=CASE WHEN p_data ? 'source_salesperson' THEN nullif(btrim(p_data->>'source_salesperson'),'') ELSE source_salesperson END,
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
   INSERT INTO public.companies(name,address,city,state,postal_code,contact_name,contact_email,contact_phone,notes,is_active,parent_company_id,branch_name,is_branch,external_ship_to,source_salesperson)
    VALUES(n,nullif(p_data->>'address',''),nullif(p_data->>'city',''),nullif(p_data->>'state',''),
      nullif(p_data->>'postal_code',''),nullif(p_data->>'contact_name',''),nullif(p_data->>'contact_email',''),
      nullif(p_data->>'contact_phone',''),nullif(p_data->>'notes',''),CASE WHEN role_name='technician' THEN true ELSE coalesce((p_data->>'is_active')::boolean,true) END,
      parent_id,CASE WHEN branch THEN btrim(p_data->>'branch_name') ELSE NULL END,branch,
      CASE WHEN role_name IN ('admin','super_admin') THEN nullif(btrim(p_data->>'external_ship_to'),'') END,
      CASE WHEN role_name IN ('admin','super_admin') THEN nullif(btrim(p_data->>'source_salesperson'),'') END)
    RETURNING id INTO company_id;
 END IF;
 RETURN company_id;
END $$;
REVOKE ALL ON FUNCTION public.coffee_save_company(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.coffee_save_company(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.coffee_resolve_company_import(p_id bigint,p_data jsonb,p_discard boolean DEFAULT false) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result_company uuid; review_row public.company_import_review%ROWTYPE;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.users u WHERE u.id=auth.uid() AND u.is_active AND u.role::text IN ('admin','super_admin')) THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO review_row FROM public.company_import_review WHERE id=p_id AND resolved_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Review record not available'; END IF;
 IF NOT p_discard THEN
   IF p_data ? 'id' THEN RAISE EXCEPTION 'Import cannot overwrite companies'; END IF;
   result_company:=public.coffee_save_company(p_data);
 END IF;
 UPDATE public.company_import_review SET resolved_at=clock_timestamp(), resolved_by=auth.uid(), company_id=result_company WHERE id=p_id;
 RETURN result_company;
END $$;
REVOKE ALL ON FUNCTION public.coffee_resolve_company_import(bigint,jsonb,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.coffee_resolve_company_import(bigint,jsonb,boolean) TO authenticated;
COMMIT;
