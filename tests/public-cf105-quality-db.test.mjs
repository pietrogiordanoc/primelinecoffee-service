import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_PATH || '@electric-sql/pglite');
test('exact published CF105 share returns allowlisted quality sections, suppresses explicitly inapplicable grinder fields, preserves CF103 and amendments',async()=>{
 const db=new PGlite(),a='a0000000-0000-0000-0000-000000000001',b='a0000000-0000-0000-0000-000000000002',draft='a0000000-0000-0000-0000-000000000003',trash='a0000000-0000-0000-0000-000000000004',legacy='a0000000-0000-0000-0000-000000000005';
 const f105='00000000-0000-0000-0000-000000000105',f103='00000000-0000-0000-0000-000000000103',c='b0000000-0000-0000-0000-000000000001',tech='b0000000-0000-0000-0000-000000000002';
 const value={serviceType:'Service',espresso_grinderApplicable:false,espresso_grinderModel:'PRIVATE INAPPLICABLE GRINDER',espresso_grindTimeSingle:'PRIVATE GRIND TIME',espresso_coffeeTypes:['Fractional Pack'],espresso_machineModel:'Espresso Model',coffee_machineModel:'Batch Model',coffee_grinderApplicable:true,coffee_grinderModel:'Applicable grinder',espresso:{grinderSerial:'PRIVATE NESTED GRINDER',location:'Nested location',secret:'PRIVATE NESTED SECRET'},cf105Equipment:{iceTea:{location:'Counter',model:'Tea Model',serial:'T-01',check:'Pass',observations:'Tea checked',internal:'PRIVATE EXTRA SECRET'},hotWater:{model:'Hot Model'},coldBrew:{model:'Cold Model'},afficionado:{model:'A Model',check:'Adjusted'},unknown:{model:'PRIVATE UNKNOWN SECTION'}},internalSecret:'PRIVATE ROOT SECRET'};
 try{
 await db.exec(`
 CREATE ROLE anon;CREATE ROLE authenticated;
 CREATE TABLE public.users(id uuid PRIMARY KEY,full_name text,email text);
 CREATE TABLE public.technicians(id uuid PRIMARY KEY,user_id uuid);
 CREATE TABLE public.companies(id uuid PRIMARY KEY,name text,address text,city text,state text);
 CREATE TABLE public.dynamic_forms(id uuid PRIMARY KEY,name text);
 CREATE TABLE public.service_reports(id uuid PRIMARY KEY,report_code text,status text,submitted_at timestamptz,deleted_at timestamptz,signature_url text,notes text,form_data jsonb,form_id uuid,company_id uuid,technician_id uuid,sales_representative_id uuid);
 CREATE TABLE public.report_photos(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),report_id uuid,file_url text,thumbnail_url text,file_name text,mime_type text,order_index int);
 CREATE TABLE public.report_amendments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),original_report_id uuid,amendment_type text,reason text,amended_by uuid,amended_data jsonb,created_at timestamptz);
 INSERT INTO public.users VALUES ('${tech}','Synthetic Tech','fixture@example.invalid');
 INSERT INTO public.technicians VALUES ('${tech}','${tech}');
 INSERT INTO public.companies VALUES ('${c}','Company','Address','City','ST');
 INSERT INTO public.dynamic_forms VALUES ('${f105}','CF105 - Quality Control'),('${f103}','CF103');
 GRANT USAGE ON SCHEMA public TO anon,authenticated;
 `);
 const insert=async(id,status,form,data,deleted=false)=>db.query('INSERT INTO public.service_reports VALUES($1,$2,$3,now(),CASE WHEN $4::boolean THEN now() ELSE NULL END,NULL,NULL,$5::jsonb,$6,$7,$8,NULL)',[id,id,status,deleted,JSON.stringify(data),form,c,tech]);
 await insert(a,'submitted',f105,value);await insert(b,'submitted',f103,value);await insert(draft,'draft',f105,value);await insert(trash,'submitted',f105,value,true);await insert(legacy,'completed',f105,{espresso_grinderModel:'Legacy grinder',espresso_coffeeTypes:['Fractional Pack']});
 await db.query("INSERT INTO public.report_amendments(original_report_id,amendment_type,reason,created_at) VALUES($1,'update','Correction',now())",[a]);
 await db.exec(await readFile(new URL('../supabase/add-public-report-amendments.sql',import.meta.url),'utf8'));
 const get=async id=>(await db.query('SELECT public.coffee_shared_report($1) AS r',[id])).rows[0].r;
 await db.exec('SET ROLE anon');const before=await get(b);
 await db.exec('RESET ROLE');await db.exec(await readFile(new URL('../supabase/add-public-cf105-quality.sql',import.meta.url),'utf8'));
 await db.exec('SET ROLE anon');
 assert.deepEqual(await get(b),before); // CF103 public payload unchanged
 const share=await get(a),data=share.form_data;
 assert.equal(data.espresso_machineModel,'Espresso Model');assert.equal(data.coffee_grinderModel,'Applicable grinder');
 assert.equal(data.espresso_grinderApplicable,false);assert.equal(data.espresso_grinderModel,undefined);assert.equal(data.espresso.grinderSerial,undefined);
 assert.equal(data.cf105Equipment.iceTea.model,'Tea Model');assert.equal(data.cf105Equipment.hotWater.model,'Hot Model');assert.equal(data.cf105Equipment.coldBrew.model,'Cold Model');assert.equal(data.cf105Equipment.afficionado.model,'A Model');
 assert.equal(share.public_amendments[0].reason,'Correction');assert.ok(!JSON.stringify(share).includes('PRIVATE'));
 assert.equal((await get(legacy)).form_data.espresso_grinderModel,'Legacy grinder');
 assert.equal(await get(draft),null);assert.equal(await get(trash),null);
 await assert.rejects(db.query("SELECT public.coffee_public_cf105_quality('{}')"),/permission denied/);
 await assert.rejects(db.query('SELECT * FROM public.service_reports'),/permission denied/);
 }finally{await db.close();}
});
