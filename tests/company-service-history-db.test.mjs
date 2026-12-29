import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_PATH || '@electric-sql/pglite');
test('technical history is read-only, scoped to selected location, and excludes private fields/draft/deleted reports',async()=>{
 const db=new PGlite();
 const tech='10000000-0000-0000-0000-000000000001', other='10000000-0000-0000-0000-000000000002', inactive='10000000-0000-0000-0000-000000000003', sales='10000000-0000-0000-0000-000000000004';
 const c1='20000000-0000-0000-0000-000000000001',c2='20000000-0000-0000-0000-000000000002',c3='20000000-0000-0000-0000-000000000003';
 const form='30000000-0000-0000-0000-000000000001', t1='40000000-0000-0000-0000-000000000001',t2='40000000-0000-0000-0000-000000000002';
 try {
 await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated;
 CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 GRANT USAGE ON SCHEMA public,auth TO anon,authenticated;
 CREATE TABLE public.users (id uuid primary key, full_name text, role text, is_active boolean);
 CREATE TABLE public.technicians(id uuid primary key,user_id uuid,is_active boolean);
 CREATE TABLE public.companies(id uuid primary key,is_active boolean);
 CREATE TABLE public.dynamic_forms(id uuid primary key,name text);
 CREATE TABLE public.service_reports(id uuid primary key default gen_random_uuid(),company_id uuid,form_id uuid,technician_id uuid,report_code text,status text,form_data jsonb,submitted_at timestamptz,created_at timestamptz default now(),deleted_at timestamptz);
 CREATE VIEW public.report_summary AS SELECT id,report_code,created_at FROM public.service_reports WHERE deleted_at IS NULL;
 INSERT INTO public.users VALUES ('${tech}','Tech A','technician',true),('${other}','Tech B','technician',true),('${inactive}','Former','technician',false),('${sales}','Sales','sales_rep',true);
 INSERT INTO public.technicians VALUES ('${t1}','${tech}',true),('${t2}','${other}',true);
 INSERT INTO public.companies VALUES ('${c1}',true),('${c2}',true),('${c3}',false);
 INSERT INTO public.dynamic_forms VALUES ('${form}','CF103');
 `);
 await db.exec(await readFile(new URL('../supabase/add-company-service-history.sql',import.meta.url),'utf8'));
 const data=JSON.stringify({serviceType:'Installation',property:'PLD',customerEmail:'PRIVATE_EMAIL',customerSignature:'SECRET_SIG',additionalNotes:'Clean filter',equipmentRecords:[{brand:'Test',serial:'SERIAL-99',work_performed:'Repaired pump',secret:'private',parts_used:[{name:'Gasket',quantity:1,secret:'other'}]}]});
 for(const [code,company,status,deleted] of [['R1',c1,'submitted',null],['R2',c1,'draft',null],['R3',c1,'voided',null],['R4',c1,'submitted','2026-01-02'],['R5',c2,'completed',null]])
   await db.query('INSERT INTO public.service_reports(company_id,form_id,technician_id,report_code,status,form_data,deleted_at) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7)',[company,form,t2,code,status,data,deleted]);
 const auth=async id=>{await db.exec('RESET ROLE');await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('SET ROLE authenticated');};
 const hist=async (id,q='')=>(await db.query("SELECT public.coffee_company_service_history($1,$2,0) AS history",[id,q])).rows[0].history;
 await auth(tech);
 assert.equal((await db.query('SELECT public.coffee_personal_service_history() AS history')).rows[0].history.length,0);
 let h=await hist(c1);
 assert.equal(h.length,1);assert.equal(h[0].report_code,'R1');assert.equal(h[0].technician_name,'Tech B');assert.equal(h[0].technical_data.equipmentRecords[0].serial,'SERIAL-99');
 assert.equal(h[0].technical_data.equipmentRecords[0].parts_used[0].name,'Gasket');
 assert.equal(JSON.stringify(h).includes('PRIVATE_EMAIL'),false);assert.equal(JSON.stringify(h).includes('SECRET_SIG'),false);assert.equal(JSON.stringify(h).includes('secret'),false);
 assert.equal((await hist(c2))[0].report_code,'R5');assert.equal((await hist(c1,'serial-99')).length,1);assert.equal((await hist(c1,'missing')).length,0);
 await assert.rejects(hist(c3),/Company unavailable/);
 await assert.rejects(db.query("UPDATE public.service_reports SET status='completed' WHERE report_code='R1'"),/permission denied/);
 await auth(other);assert.equal((await db.query('SELECT public.coffee_personal_service_history() AS history')).rows[0].history.length,4);
 await auth(inactive);await assert.rejects(hist(c1),/Access denied/);
 await auth(sales);await assert.rejects(hist(c1),/Access denied/);
 await db.exec('RESET ROLE; SET ROLE anon');await assert.rejects(hist(c1),/permission denied/);
 }finally{await db.close();}
});
