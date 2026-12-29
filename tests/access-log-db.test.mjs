import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_PATH || '@electric-sql/pglite');
test('access log is append-only, private, role filtered, server generated, and deduplicated',async()=>{
 const db=new PGlite(),id=n=>'00000000-0000-0000-0000-00000000000'+n,hash='a'.repeat(64);
 try{
 await db.exec(`
 create role authenticated; create role anon; create role service_role;
 create schema auth;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
 grant usage on schema auth to authenticated, anon, service_role;
 create table public.users(id uuid,full_name text,role text,is_active boolean);
 grant select on public.users to authenticated;
 insert into public.users values ('${id(1)}','Test Admin','admin',true),('${id(2)}','Test Technician','technician',true),('${id(3)}','Test Sales','sales_representative',true),('${id(4)}','Inactive Admin','admin',false);
 `);
 const sql=await readFile(new URL('../supabase/add-staff-access-log.sql',import.meta.url),'utf8');
 await db.exec(sql);await db.exec(sql);
 const record=async(event,method,uid,sessionHash=null)=>db.query('select public.coffee_record_access($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) as logged',[event,method,uid,'Mobile','Safari','Test City','Test Region','Test Country',1.123,2.777,sessionHash]);
 await db.exec('set role service_role');
 assert.equal((await record('sign_in','email_code',id(2),hash)).rows[0].logged,true);
 assert.equal((await record('sign_in','email_code',id(2),hash)).rows[0].logged,false);
 assert.equal((await record('sign_in_failed','password',null)).rows[0].logged,true);
 assert.equal((await record('code_requested','email_code',id(2))).rows[0].logged,true);
 assert.equal((await record('session_expired','session',id(2),hash)).rows[0].logged,false);
 await assert.rejects(db.exec('select * from public.coffee_staff_access_log'),e=>e.code==='42501');
 assert.equal((await db.query("select public.coffee_access_allow('password_ip',$1,1) as ok",[hash])).rows[0].ok,true);
 assert.equal((await db.query("select public.coffee_access_allow('password_ip',$1,1) as ok",[hash])).rows[0].ok,false);
 await db.exec('reset role');await db.exec("update public.coffee_staff_access_log set occurred_at=now()-interval '25 hours' where event='sign_in'");await db.exec('set role service_role');
 assert.equal((await record('session_expired','session',id(2),hash)).rows[0].logged,true);
 const auth=async(user)=>db.exec(`reset role; set role authenticated; select set_config('app.uid','${user}',false)`);
 for(const user of [id(1),id(3)]){
  await auth(user);
  const result=await db.query('select event,staff_name,staff_role,latitude,longitude from public.coffee_staff_access_log order by event');
  assert.equal(result.rows.length,4);assert.equal(result.rows.find(r=>r.event==='sign_in').staff_name,'Test Technician');assert.equal(result.rows.find(r=>r.event==='sign_in_failed').staff_name,null);
  assert.equal(Number(result.rows[0].latitude),1.12);assert.equal(Number(result.rows[0].longitude),2.78);
  await assert.rejects(db.exec('select session_hash from public.coffee_staff_access_log'),e=>e.code==='42501');
  await assert.rejects(db.exec('delete from public.coffee_staff_access_log'),e=>e.code==='42501');
  await assert.rejects(record('sign_in','email_code',id(2),hash),e=>e.code==='42501');
 }
 for(const user of [id(2),id(4)]){await auth(user);assert.equal((await db.query('select event from public.coffee_staff_access_log')).rows.length,0);}
 await db.exec('reset role;set role anon');await assert.rejects(db.query('select event from public.coffee_staff_access_log'),e=>e.code==='42501');
 }finally{await db.close();}
});
