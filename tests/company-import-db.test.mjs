// PGLITE_PATH=/tmp/coffee-audit-db-test/node_modules/@electric-sql/pglite/dist/index.js node --test tests/company-import-db.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_PATH || '@electric-sql/pglite');
test('company metadata and review require admin, preserve originals and reject duplicate code',async()=>{
 const db=new PGlite();
 const admin='a0000000-0000-0000-0000-000000000001',tech='a0000000-0000-0000-0000-000000000002';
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
 INSERT INTO public.users VALUES ('${admin}','Synthetic Admin','super_admin',true),('${tech}','Synthetic Tech','technician',true);
 `);
 await db.exec(await readFile(new URL('../supabase/add-record-audit-history.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/add-company-import.sql',import.meta.url),'utf8'));
 await db.exec("INSERT INTO public.company_import_review(source_row,external_ship_to,name,reason) VALUES (2,'0001','Synthetic A','Conflict'),(3,'0001','Synthetic B','Conflict')");
 const auth=async id=>{await db.exec('RESET ROLE');await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('SET ROLE authenticated');};
 await auth(tech);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM public.company_import_review')).rows[0].n,0);
 await assert.rejects(db.query("SELECT public.coffee_resolve_company_import(1,'{}',true)"),/Access denied/);
 await db.query('SELECT public.coffee_save_company($1)',[JSON.stringify({name:'Tech record',external_ship_to:'forbidden',source_salesperson:'forbidden'})]);
 await auth(admin);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM public.company_import_review')).rows[0].n,2);
 const company=(await db.query('SELECT public.coffee_resolve_company_import(1,$1,false) AS id',[JSON.stringify({name:'Synthetic A',external_ship_to:'0001',source_salesperson:'Source name'})])).rows[0].id;
 await assert.rejects(db.query('SELECT public.coffee_resolve_company_import(2,$1,false)',[JSON.stringify({name:'Synthetic B',external_ship_to:'0001'})]),/duplicate key/);
 await assert.rejects(db.query('SELECT public.coffee_resolve_company_import(2,$1,false)',[JSON.stringify({id:company,name:'Cannot overwrite'})]),/cannot overwrite/);
 await db.query("SELECT public.coffee_resolve_company_import(2,'{}',true)");
 await db.exec('RESET ROLE');
 const saved=(await db.query("SELECT * FROM public.companies WHERE id=$1",[company])).rows[0];
 assert.equal(saved.external_ship_to,'0001');assert.equal(saved.source_salesperson,'Source name');
 assert.equal((await db.query("SELECT count(*)::int AS n FROM public.companies WHERE external_ship_to='forbidden'")).rows[0].n,0);
 assert.equal((await db.query("SELECT count(*)::int AS n FROM public.company_import_review WHERE resolved_by IS NOT NULL")).rows[0].n,2);
 await db.exec('SET ROLE anon');
 await assert.rejects(db.query('SELECT * FROM public.company_import_review'),/permission denied/);
 }finally {await db.close();}
});
