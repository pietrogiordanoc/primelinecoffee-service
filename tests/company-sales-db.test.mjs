// PGLITE_PATH=/tmp/coffee-audit-db-test/node_modules/@electric-sql/pglite/dist/index.js node --test tests/company-import-db.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_PATH || '@electric-sql/pglite');
test('company sales representative linkage is explicit, authorized, nullable and retains source',async()=>{
 const db=new PGlite();
 const admin='a0000000-0000-0000-0000-000000000001',tech='a0000000-0000-0000-0000-000000000002',rep='a0000000-0000-0000-0000-000000000003',inactive='a0000000-0000-0000-0000-000000000004';
 try {
 await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated;
 CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 GRANT USAGE ON SCHEMA public,auth TO anon,authenticated;
 CREATE TABLE public.users (id uuid primary key, full_name text, role text, is_active boolean);
 CREATE TABLE public.technicians (id uuid primary key,user_id uuid,is_active boolean);
 CREATE TABLE public.companies (id uuid primary key default gen_random_uuid(),name text,address text,city text,state text,postal_code text,contact_name text,contact_email text,contact_phone text,notes text,is_active boolean default true,parent_company_id uuid,branch_name text,is_branch boolean default false,updated_at timestamptz default now());
 CREATE TABLE public.service_reports (id uuid primary key, technician_id uuid, report_code text, status text, form_data jsonb, signature_url text, updated_at timestamptz default now());
 CREATE TABLE public.report_amendments (id uuid primary key default gen_random_uuid(), original_report_id uuid,amendment_type text,reason text,amended_by uuid);
 CREATE TABLE public.report_photos (id uuid primary key default gen_random_uuid(),report_id uuid,file_url text,thumbnail_url text,file_name text);
 GRANT SELECT ON public.users,public.technicians,public.service_reports TO authenticated;
 INSERT INTO public.users VALUES ('${admin}','Synthetic Admin','super_admin',true),('${tech}','Synthetic Tech','technician',true),('${rep}','Synthetic Salesperson','sales_representative',true),('${inactive}','Inactive Salesperson','sales_representative',false);
 `);
 await db.exec(await readFile(new URL('../supabase/add-record-audit-history.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/add-company-import.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/add-company-sales-representative.sql',import.meta.url),'utf8'));
 const auth=async id=>{await db.exec('RESET ROLE');await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('SET ROLE authenticated');};
 const save=async data=>(await db.query('SELECT public.coffee_save_company($1) AS id',[JSON.stringify(data)])).rows[0].id;
 await db.exec('GRANT INSERT,UPDATE,SELECT ON public.companies TO authenticated');
 await auth(tech);
 await assert.rejects(db.query('INSERT INTO public.companies(name,sales_representative_id) VALUES ($1,$2)',['Direct unauthorized',rep]),/Access denied/);
 await assert.rejects(save({name:'Unauthorized linkage',sales_representative_id:rep}),/Access denied/);
 await auth(admin);
 const company=await save({name:'Imported company',source_salesperson:'Original source'});
 await assert.rejects(db.query('UPDATE public.companies SET sales_representative_id=$1 WHERE id=$2',[tech,company]),/Select an active sales representative/);
 await assert.rejects(save({id:company,name:'Imported company',sales_representative_id:tech}),/Select an active sales representative/);
 await assert.rejects(save({id:company,name:'Imported company',sales_representative_id:inactive}),/Select an active sales representative/);
 await save({id:company,name:'Imported company',sales_representative_id:rep});
 await db.exec('RESET ROLE');
 let saved=(await db.query('SELECT * FROM public.companies WHERE id=$1',[company])).rows[0];
 assert.equal(saved.sales_representative_id,rep);
 assert.equal(saved.source_salesperson,'Original source');
 await db.query('UPDATE public.users SET is_active=false WHERE id=$1',[rep]);
 await auth(admin);
 await save({id:company,name:'Edited after staff disabled'});
 await db.exec('RESET ROLE');
 saved=(await db.query('SELECT * FROM public.companies WHERE id=$1',[company])).rows[0];
 assert.equal(saved.sales_representative_id,rep);
 const delta=(await db.query("SELECT changes FROM public.record_audit_history WHERE entity_id=$1 AND changes ? 'sales_representative_id'",[company])).rows;
 assert.equal(delta[0].changes.sales_representative_id.after,rep);
 await db.query('DELETE FROM public.users WHERE id=$1',[rep]);
 const retained=(await db.query('SELECT * FROM public.companies WHERE id=$1',[company])).rows[0];
 assert.equal(retained.sales_representative_id,null);
 assert.equal(retained.source_salesperson,'Original source');
 }finally {await db.close();}
});
