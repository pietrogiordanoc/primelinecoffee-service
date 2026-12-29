// Run with PGlite: npm install --prefix /tmp/coffee-audit-db-test @electric-sql/pglite
// PGLITE_PATH=/tmp/coffee-audit-db-test/node_modules/@electric-sql/pglite/dist/index.js node --test tests/record-audit-db.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_PATH || '@electric-sql/pglite');
test('authenticated company/report audit, field diffs, roles and no self-written logs', async()=>{
 const db=new PGlite();
 const admin='a0000000-0000-0000-0000-000000000001';
 const tech='a0000000-0000-0000-0000-000000000002';
 const other='a0000000-0000-0000-0000-000000000003';
 const tid='b0000000-0000-0000-0000-000000000001';
 const rid='c0000000-0000-0000-0000-000000000001';
 try{
 await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated;
 CREATE SCHEMA auth;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 GRANT USAGE ON SCHEMA public,auth TO anon,authenticated;
 CREATE TABLE public.users (id uuid primary key, full_name text, role text, is_active boolean);
 CREATE TABLE public.technicians (id uuid primary key,user_id uuid,is_active boolean);
 CREATE TABLE public.companies (id uuid primary key default gen_random_uuid(),name text,address text,city text,state text,postal_code text,contact_name text,contact_email text,contact_phone text,notes text,is_active boolean default true,parent_company_id uuid,branch_name text,is_branch boolean default false,updated_at timestamptz default now());
 CREATE TABLE public.service_reports (id uuid primary key, technician_id uuid, report_code text, status text, form_data jsonb, signature_url text, updated_at timestamptz default now());
 CREATE TABLE public.report_amendments (id uuid primary key default gen_random_uuid(), original_report_id uuid,amendment_type text,reason text,amended_by uuid);
 CREATE TABLE public.report_photos (id uuid primary key default gen_random_uuid(),report_id uuid,file_url text,thumbnail_url text,file_name text);
 GRANT SELECT ON public.users,public.technicians,public.service_reports TO authenticated;
 GRANT INSERT,UPDATE ON public.service_reports,public.report_amendments,public.report_photos TO authenticated;
 INSERT INTO public.users VALUES ('${admin}','Admin A','super_admin',true),('${tech}','Tech B','technician',true),('${other}','Tech C','technician',true);
 INSERT INTO public.technicians VALUES ('${tid}','${tech}',true);
 `);
 await db.exec(await readFile(new URL('../supabase/add-record-audit-history.sql',import.meta.url),'utf8'));
 const auth=async id=>{await db.exec('RESET ROLE');await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('SET ROLE authenticated');};
 await auth(tech);
 const created=(await db.query("SELECT public.coffee_save_company($1::jsonb) AS id",[JSON.stringify({name:'Test Company',city:'Miami'})])).rows[0].id;
 await assert.rejects(db.query("SELECT public.coffee_save_company($1::jsonb)",[JSON.stringify({id:created,name:'Altered'})]),/Access denied/);
 await db.query("INSERT INTO public.service_reports VALUES ($1,$2,'TEST-01','draft',$3::jsonb,'https://sensitive.invalid',now())",[rid,tid,JSON.stringify({machine:'Model A',customerSignature:'SECRET_SIG',equipmentRecords:[{serial:'0001'}]})]);
 await db.query("UPDATE public.service_reports SET form_data=$1::jsonb,signature_url='https://new.invalid' WHERE id=$2",[JSON.stringify({machine:'Model B',customerSignature:'SECRET_SIG_2',equipmentRecords:[{serial:'0002'}]}),rid]);
 let own=(await db.query('SELECT * FROM public.record_audit_history ORDER BY id')).rows;
 assert.equal(own.length,2);assert.equal(own[0].actor_name,'Tech B');assert.equal(own[1].changes['form_data.machine'].before,'Model A');assert.equal(own[1].changes['form_data.machine'].after,'Model B');
 assert.equal(own[1].changes['form_data.equipmentRecords[0].serial'].after,'0002');
 assert.equal(JSON.stringify(own).includes('SECRET_SIG'),false);
 assert.equal(JSON.stringify(own).includes('https://'),false);
 await db.query('UPDATE public.service_reports SET updated_at=now() WHERE id=$1',[rid]);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM public.record_audit_history')).rows[0].n,2);
 await assert.rejects(db.query("INSERT INTO public.record_audit_history(entity_type,entity_id,entity_label,action) VALUES ('report',$1,'fake','created')",[rid]),/permission denied/);
 await auth(other);assert.equal((await db.query('SELECT count(*)::int AS n FROM public.record_audit_history')).rows[0].n,0);
 await auth(admin);
 await db.query('SELECT public.coffee_save_company($1::jsonb)',[JSON.stringify({id:created,name:'Test Company',city:'Doral'})]);
 const c=(await db.query("SELECT * FROM public.record_audit_history WHERE entity_type='company' ORDER BY id")).rows;
 assert.equal(c.length,2);assert.equal(c[0].actor_name,'Tech B');assert.equal(c[1].actor_name,'Admin A');assert.equal(c[1].changes.city.before,'Miami');assert.equal(c[1].changes.city.after,'Doral');
 await db.query('SELECT public.coffee_delete_company($1)',[created]);
 assert.equal((await db.query("SELECT action FROM public.record_audit_history WHERE entity_type='company' ORDER BY id DESC LIMIT 1")).rows[0].action,'deleted');
 await db.exec('RESET ROLE; SET ROLE anon');
 await assert.rejects(db.query('SELECT * FROM public.record_audit_history'),/permission denied/);
 await assert.rejects(db.query("SELECT public.coffee_save_company('{\"name\":\"fake\"}')"),/permission denied/);
 }finally{await db.close();}
});
