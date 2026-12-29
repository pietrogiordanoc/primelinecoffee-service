import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_PATH || '@electric-sql/pglite');
test('exact published share exposes only its customer-facing amendment reasons and dates, never internal or unrelated data',async()=>{
 const db=new PGlite();
 const report='a0000000-0000-0000-0000-000000000001',other='a0000000-0000-0000-0000-000000000002',draft='a0000000-0000-0000-0000-000000000003',trash='a0000000-0000-0000-0000-000000000004',voided='a0000000-0000-0000-0000-000000000005',completed='a0000000-0000-0000-0000-000000000006';
 const company='b0000000-0000-0000-0000-000000000001',form='b0000000-0000-0000-0000-000000000002',tech='b0000000-0000-0000-0000-000000000003',author='b0000000-0000-0000-0000-000000000004';
 try{
 await db.exec(`
 CREATE ROLE anon;CREATE ROLE authenticated;
 CREATE TABLE public.users(id uuid PRIMARY KEY,full_name text,email text);
 CREATE TABLE public.technicians(id uuid PRIMARY KEY,user_id uuid);
 CREATE TABLE public.companies(id uuid PRIMARY KEY,name text,address text,city text,state text,contact_email text);
 CREATE TABLE public.dynamic_forms(id uuid PRIMARY KEY,name text);
 CREATE TABLE public.service_reports(id uuid PRIMARY KEY,report_code text,status text,submitted_at timestamptz,deleted_at timestamptz,signature_url text,notes text,form_data jsonb,form_id uuid,company_id uuid,technician_id uuid,sales_representative_id uuid);
 CREATE TABLE public.report_photos(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),report_id uuid,file_url text,thumbnail_url text,file_name text,mime_type text,order_index int);
 CREATE TABLE public.report_amendments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),original_report_id uuid,amendment_type text,reason text,amended_by uuid,amended_data jsonb,created_at timestamptz);
 CREATE TABLE public.admin_comments(report_id uuid,comment text);
 INSERT INTO public.users VALUES ('${tech}','Synthetic Technician','fixture-tech@example.invalid'),('${author}','INTERNAL AUTHOR SECRET','fixture-private@example.invalid');
 INSERT INTO public.technicians VALUES ('${tech}','${tech}');
 INSERT INTO public.companies VALUES ('${company}','Synthetic Company','Address','City','ST','PRIVATE CONTACT');
 INSERT INTO public.dynamic_forms VALUES ('${form}','CF103');
 INSERT INTO public.service_reports VALUES
 ('${report}','CF103-001','submitted',now(),NULL,NULL,'Original notes','{"serviceType":"Service","private":"OTHER SECRET"}','${form}','${company}','${tech}',NULL),
 ('${other}','CF103-002','reviewed',now(),NULL,NULL,NULL,'{}','${form}','${company}','${tech}',NULL),
 ('${draft}','CF103-003','draft',NULL,NULL,NULL,NULL,'{}','${form}','${company}','${tech}',NULL),
 ('${trash}','CF103-004','submitted',now(),now(),NULL,NULL,'{}','${form}','${company}','${tech}',NULL),
 ('${voided}','CF103-005','voided',now(),NULL,NULL,NULL,'{}','${form}','${company}','${tech}',NULL),
 ('${completed}','CF103-006','completed',now(),NULL,NULL,NULL,'{}','${form}','${company}','${tech}',NULL);
 INSERT INTO public.report_photos(report_id,file_url,file_name,mime_type,order_index) VALUES ('${report}','https://synthetic.invalid/one','one.jpg','image/jpeg',1),('${other}','https://synthetic.invalid/other','other.jpg','image/jpeg',1);
 INSERT INTO public.report_amendments(original_report_id,amendment_type,reason,amended_by,amended_data,created_at) VALUES
 ('${report}','update','First correction','${author}','{"private":"INTERNAL PAYLOAD SECRET"}','2026-12-01T10:00:00Z'),
 ('${report}','update','Second correction\\nSecond line','${author}','{"secret":"AMENDED DATA SECRET"}','2026-12-02T10:00:00Z'),
 ('${report}','void','Cancellation not reflected in published status','${author}','{}','2026-12-03T10:00:00Z'),
 ('${report}','update','   ','${author}','{}','2026-12-04T10:00:00Z'),
 ('${other}','update','OTHER REPORT CORRECTION','${author}','{}',now()),
 ('${draft}','update','DRAFT SECRET','${author}','{}',now()),
 ('${trash}','update','TRASH SECRET','${author}','{}',now()),
 ('${voided}','void','VOID SECRET','${author}','{}',now());
 INSERT INTO public.admin_comments VALUES ('${report}','INTERNAL COMMENT SECRET');
 GRANT USAGE ON SCHEMA public TO anon,authenticated;
 GRANT SELECT ON public.report_amendments TO anon,authenticated;
 `);
 const original=await readFile(new URL('../supabase/harden-coffee-access.sql',import.meta.url),'utf8');
 await db.exec(original.slice(original.indexOf('CREATE OR REPLACE FUNCTION public.coffee_shared_report(p_report_id uuid)'),original.lastIndexOf('COMMIT;')));
 const get=async id=>(await db.query('SELECT public.coffee_shared_report($1) AS r',[id])).rows[0].r;
 await db.exec('SET ROLE anon');const before=await get(report);assert.equal(before.photos.length,1);assert.equal(before.public_amendments,undefined);
 await db.exec('RESET ROLE');await db.exec(await readFile(new URL('../supabase/add-public-report-amendments.sql',import.meta.url),'utf8'));
 await db.exec('SET ROLE anon');
 for(const table of ['report_amendments','service_reports','admin_comments','users','report_photos'])await assert.rejects(db.query('SELECT * FROM public.'+table),/permission denied/);
 const after=await get(report);const {public_amendments,...preserved}=after;
 assert.deepEqual(preserved,before); // exact existing public gallery payload unchanged
 assert.equal(public_amendments.length,2);
 assert.equal(public_amendments[0].reason,'Second correction\\nSecond line');
 assert.equal(public_amendments[1].reason,'First correction');
 assert.match(public_amendments[0].created_at,/2026-12-02/);
 for(const amendment of public_amendments)assert.deepEqual(Object.keys(amendment).sort(),['created_at','reason']);
 const encoded=JSON.stringify(after);
 for(const secret of ['INTERNAL AUTHOR SECRET','fixture-private@example.invalid','PRIVATE CONTACT','INTERNAL PAYLOAD SECRET','AMENDED DATA SECRET','INTERNAL COMMENT SECRET','OTHER REPORT CORRECTION','DRAFT SECRET','TRASH SECRET','VOID SECRET','Cancellation not reflected'])assert.ok(!encoded.includes(secret),secret);
 assert.equal((await get(other)).public_amendments[0].reason,'OTHER REPORT CORRECTION');
 assert.deepEqual((await get(completed)).public_amendments,[]);
 for(const id of [draft,trash,voided,'c0000000-0000-0000-0000-000000000001'])assert.equal(await get(id),null);
 await db.exec('RESET ROLE;SET ROLE authenticated');
 assert.equal((await get(report)).public_amendments.length,2);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM public.report_amendments')).rows[0].n,8); // migration doesn't change authenticated access
 }finally{await db.close();}
});
