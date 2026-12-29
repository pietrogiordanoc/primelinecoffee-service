import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_PATH || '@electric-sql/pglite');

test('only active admins may restructure existing companies; original data and reports stay attached and changes are audited',async()=>{
 const db=new PGlite();
 const id=n=>'a0000000-0000-0000-0000-'+String(n).padStart(12,'0');
 const admin=id(1),superAdmin=id(2),tech=id(3),rep=id(4),inactive=id(5);
 const parentA=id(11),parentB=id(12),source=id(13),inactiveParent=id(14),sourceReport=id(15);
 try {
 await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated;
 CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 GRANT USAGE ON SCHEMA public,auth TO anon,authenticated;
 CREATE TABLE public.users (id uuid primary key, full_name text, role text, is_active boolean);
 CREATE TABLE public.technicians (id uuid primary key,user_id uuid,is_active boolean);
 CREATE TABLE public.companies (id uuid primary key default gen_random_uuid(),customer_code text unique,name text,address text,city text,state text,postal_code text,contact_name text,contact_email text,contact_phone text,notes text,is_active boolean default true,parent_company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,branch_name text,is_branch boolean default false,updated_at timestamptz default now());
 CREATE TABLE public.service_reports (id uuid primary key, company_id uuid references public.companies(id), technician_id uuid, report_code text, status text, form_data jsonb, signature_url text, updated_at timestamptz default now());
 CREATE TABLE public.report_amendments (id uuid primary key default gen_random_uuid(), original_report_id uuid,amendment_type text,reason text,amended_by uuid);
 CREATE TABLE public.report_photos (id uuid primary key default gen_random_uuid(),report_id uuid,file_url text,thumbnail_url text,file_name text);
 GRANT SELECT ON public.users,public.technicians,public.service_reports TO authenticated;
 GRANT SELECT, INSERT, UPDATE ON public.companies TO authenticated;
 INSERT INTO public.users VALUES ('${admin}','Synthetic Admin','admin',true),('${superAdmin}','Synthetic Super Admin','super_admin',true),('${tech}','Synthetic Tech','technician',true),('${rep}','Synthetic Salesperson','sales_representative',true),('${inactive}','Inactive Admin','admin',false);
 INSERT INTO public.companies(id,customer_code,name,address,is_active) VALUES
 ('${parentA}','A','Parent A','Address A',true),('${parentB}','B','Parent B','Address B',true),('${source}','SOURCE','Original Name','Original Address',true),('${inactiveParent}','OFF','Inactive parent','Address OFF',false);
 INSERT INTO public.service_reports(id,company_id,report_code,status,form_data) VALUES ('${sourceReport}','${source}','TEST-001','submitted','{}');
 `);
 await db.exec(await readFile(new URL('../supabase/add-record-audit-history.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/add-company-import.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/add-company-sales-representative.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/add-company-hierarchy-management.sql',import.meta.url),'utf8'));
 const auth=async who=>{await db.exec('RESET ROLE');await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[who]);await db.exec('SET ROLE authenticated');};
 const move=async(company,parent,name,oldParent=null,oldName=null,oldBranch=false)=>(await db.query('SELECT public.coffee_set_company_hierarchy($1,$2,$3,$4,$5,$6) AS result',[company,parent,name,oldParent,oldName,oldBranch])).rows[0].result;
 const save=async data=>(await db.query('SELECT public.coffee_save_company($1) AS id',[JSON.stringify(data)])).rows[0].id;

 for(const who of [tech,rep,inactive]){await auth(who);await assert.rejects(move(source,parentA,'Location'),/Only active administrators/);}
 await auth(tech);
 await assert.rejects(db.query('UPDATE public.companies SET parent_company_id=$1,branch_name=$2,is_branch=true WHERE id=$3',[parentA,'Unauthorized',source]),/Only active administrators/);
 const legacyBranch=await save({name:'Existing workflow branch',is_branch:true,parent_company_id:parentB,branch_name:'New branch from tech'});
 await auth(admin);
 await save({id:source,name:'Original Name',external_ship_to:'ORIGINAL-SHIP',source_salesperson:'Original Salesperson',sales_representative_id:rep});
 await assert.rejects(move(source,source,'Self'),/own parent/);
 await assert.rejects(move(source,inactiveParent,'Inactive'),/active main company/);
 await assert.rejects(move(source,parentA,''),/branch \/ location name/);
 await assert.rejects(move(parentB,parentA,'Cannot move parent with children'),/has branches/);
 const converted=await move(source,parentA,'First Location');
 assert.deepEqual(converted,{id:source,parent_company_id:parentA,branch_name:'First Location',is_branch:true});
 await assert.rejects(move(source,parentB,'Stale original'),/structure has changed/);
 await assert.rejects(move(parentA,source,'Cycle'),/active main company/);
 await assert.rejects(move(parentB,source,'Child of child'),/active main company/);
 await assert.rejects(db.query('UPDATE public.companies SET parent_company_id=$1,branch_name=$2,is_branch=true WHERE id=$3',[source,'Invalid direct move',parentA]),/active main company/);
 await auth(superAdmin);
 const moved=await move(source,parentB,'Second Location',parentA,'First Location',true);
 assert.equal(moved.parent_company_id,parentB);
 const independent=await move(source,null,null,parentB,'Second Location',true);
 assert.deepEqual(independent,{id:source,parent_company_id:null,branch_name:null,is_branch:false});
 await db.exec('RESET ROLE');
 const saved=(await db.query('SELECT * FROM public.companies WHERE id=$1',[source])).rows[0];
 assert.equal(saved.id,source);assert.equal(saved.customer_code,'SOURCE');assert.equal(saved.name,'Original Name');assert.equal(saved.address,'Original Address');
 assert.equal(saved.external_ship_to,'ORIGINAL-SHIP');assert.equal(saved.source_salesperson,'Original Salesperson');assert.equal(saved.sales_representative_id,rep);
 assert.equal((await db.query('SELECT company_id FROM public.service_reports WHERE id=$1',[sourceReport])).rows[0].company_id,source);
 assert.equal((await db.query('SELECT parent_company_id FROM public.companies WHERE id=$1',[legacyBranch])).rows[0].parent_company_id,parentB);
 const deltas=(await db.query("SELECT actor_id,changes FROM public.record_audit_history WHERE entity_id=$1 AND changes ? 'parent_company_id' ORDER BY id",[source])).rows;
 assert.equal(deltas.length,3); assert.equal(deltas[0].actor_id,admin); assert.equal(deltas[0].changes.parent_company_id.before,null); assert.equal(deltas[0].changes.parent_company_id.after,parentA);
 assert.equal(deltas[1].actor_id,superAdmin);assert.equal(deltas[1].changes.parent_company_id.before,parentA);assert.equal(deltas[1].changes.parent_company_id.after,parentB);
 assert.equal(deltas[2].changes.parent_company_id.after,null);
 await db.exec('SET ROLE anon'); await assert.rejects(move(source,parentA,'Anon'),/permission denied/);
 }finally {await db.close();}
});
