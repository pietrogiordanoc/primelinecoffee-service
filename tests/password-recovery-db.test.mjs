import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_PATH || '@electric-sql/pglite');
test('private SQL lookup and durable independent email/IP rate limits',async()=>{
 const db=new PGlite(),id='a0000000-0000-0000-0000-000000000001',inactive='a0000000-0000-0000-0000-000000000002',tech='a0000000-0000-0000-0000-000000000003',other='a0000000-0000-0000-0000-000000000004';
 try{
 await db.exec(`
 CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
 CREATE TYPE public.user_role AS ENUM('technician','admin','super_admin','sales_representative');
 CREATE TABLE public.users(id uuid,email text,role public.user_role,is_active boolean);
 CREATE TABLE public.technicians(user_id uuid,is_active boolean);
 INSERT INTO public.users VALUES ('${id}','Staff@Example.invalid','super_admin',true),('${inactive}','disabled@example.invalid','admin',false),('${tech}','tech@example.invalid','technician',true),('${other}','disabledtech@example.invalid','technician',true);
 INSERT INTO public.technicians VALUES ('${tech}',true),('${other}',false);
 GRANT USAGE ON SCHEMA public TO anon,authenticated,service_role;
 `);
 await db.exec(await readFile(new URL('../supabase/add-password-recovery.sql',import.meta.url),'utf8'));
 for(const role of ['anon','authenticated']){
  await db.exec('RESET ROLE;SET ROLE '+role);
  await assert.rejects(db.query("SELECT * FROM public.coffee_recovery_staff('staff@example.invalid')"),/permission denied/);
  await assert.rejects(db.query("SELECT * FROM public.coffee_recovery_rate_limits"),/permission denied/);
  await assert.rejects(db.query("SELECT * FROM public.coffee_login_challenges"),/permission denied/);
  await assert.rejects(db.query("SELECT public.coffee_login_issue($1,$2,$3)",['a'.repeat(64),id,'b'.repeat(64)]),/permission denied/);
  await assert.rejects(db.query("SELECT public.coffee_recovery_allow('request',$1,$2)",['a'.repeat(64),'b'.repeat(64)]),/permission denied/);
 }
 await db.exec('RESET ROLE;SET ROLE service_role');
 assert.equal((await db.query("SELECT * FROM public.coffee_recovery_staff(' staff@EXAMPLE.invalid ')")).rows[0].id,id);
 assert.equal((await db.query("SELECT * FROM public.coffee_recovery_staff('tech@example.invalid')")).rows[0].id,tech);
 for(const email of ['disabled@example.invalid','disabledtech@example.invalid','missing@example.invalid','%@example.invalid']){
  assert.equal((await db.query('SELECT * FROM public.coffee_recovery_staff($1)',[email])).rows.length,0);
 }
 const limit=async(kind,key,ip)=>(await db.query('SELECT public.coffee_recovery_allow($1,$2,$3) AS allowed',[kind,key,ip])).rows[0].allowed;
 const a='a'.repeat(64),b='b'.repeat(64);
 for(let i=0;i<3;i++) assert.equal(await limit('request',a,b),true);
 assert.equal(await limit('request',a,'c'.repeat(64)),false); // email limit spans addresses
 assert.equal(await limit('reset',a,b),true); // separate reset limit
 for(let i=0;i<12;i++) assert.equal(await limit('request',(i+1).toString(16).padStart(64,'0'),b),true);
 assert.equal(await limit('request','d'.repeat(64),b),false); // IP quota spans addresses
 assert.equal(await limit('login_request',a,b),true);assert.equal(await limit('login_verify',a,b),true);
 const issue=async(key,account,code)=>(await db.query('SELECT public.coffee_login_issue($1,$2,$3) AS ok',[key,account,code])).rows[0].ok;
 const consume=async(key,account,code)=>(await db.query('SELECT public.coffee_login_consume($1,$2,$3) AS ok',[key,account,code])).rows[0].ok;
 assert.equal(await issue(a,inactive,b),false);
 assert.equal(await issue(a,other,b),false);
 assert.equal(await issue(a,id,b),true);
 assert.equal(await consume(a,id,'c'.repeat(64)),false);
 assert.equal(await consume(a,tech,b),false);
 assert.equal(await consume(a,id,b),true);
 assert.equal(await consume(a,id,b),false);
 assert.equal(await issue(a,id,'c'.repeat(64)),true);
 assert.equal(await consume(a,id,b),false);
 await db.exec('RESET ROLE');
 await db.exec("UPDATE public.coffee_login_challenges SET expires_at=now()-interval '1 minute'");
 await db.exec('SET ROLE service_role');
 assert.equal(await consume(a,id,'c'.repeat(64)),false);
 await db.exec('RESET ROLE');
 await db.exec("UPDATE public.coffee_recovery_rate_limits SET expires_at=now()-interval '2 hours'");
 await db.exec('SET ROLE service_role');assert.equal(await limit('request',a,b),true);
 }finally{await db.close();}
});
