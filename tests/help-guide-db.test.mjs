import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_PATH || '@electric-sql/pglite');
test('help articles are private; active tech sees published only; admin manages articles',async()=>{
 const db=new PGlite();
 const admin='a0000000-0000-0000-0000-000000000001',tech='a0000000-0000-0000-0000-000000000002',inactive='a0000000-0000-0000-0000-000000000003',superAdmin='a0000000-0000-0000-0000-000000000004';
 try{
 await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 CREATE TABLE public.users(id uuid PRIMARY KEY,role text,is_active boolean);
 CREATE FUNCTION public.get_user_role(user_id uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$SELECT role FROM public.users WHERE id=user_id AND is_active$$;
 GRANT USAGE ON SCHEMA public,auth TO authenticated,anon;
 INSERT INTO public.users VALUES ('${admin}','admin',true),('${tech}','technician',true),('${inactive}','technician',false),('${superAdmin}','super_admin',true);`);
 const sql=await readFile(new URL('../supabase/create-help-guide.sql',import.meta.url),'utf8');
 await db.exec(sql);await db.exec(sql);
 const auth=async id=>{await db.exec('RESET ROLE');await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('SET ROLE authenticated');};
 await db.exec('SET ROLE anon');await assert.rejects(db.query('SELECT * FROM public.coffee_help_articles'),/permission denied/);
 await auth(admin);
 const inserted=(await db.query("INSERT INTO coffee_help_articles(title,category,content) VALUES ('Draft guide','General','Internal draft') RETURNING id")).rows[0].id;
 assert.equal((await db.query('SELECT * FROM coffee_help_articles')).rows.length,4);
 await auth(tech);
 assert.equal((await db.query('SELECT * FROM coffee_help_articles')).rows.length,3);
 await assert.rejects(db.query("INSERT INTO coffee_help_articles(title,category,content) VALUES ('x','y','z')"),/row-level security/);
 assert.equal((await db.query("UPDATE coffee_help_articles SET content='tamper' RETURNING id")).rows.length,0);
 await auth(inactive);assert.equal((await db.query('SELECT * FROM coffee_help_articles')).rows.length,0);
 await auth(superAdmin);await db.query('UPDATE coffee_help_articles SET is_published=true WHERE id=$1',[inserted]);
 await auth(tech);assert.equal((await db.query('SELECT * FROM coffee_help_articles')).rows.length,4);
 await assert.rejects(db.query('DELETE FROM coffee_help_articles'),/permission denied/);
 await auth(admin);await db.query('UPDATE coffee_help_articles SET is_published=false WHERE id=$1',[inserted]);
 await auth(tech);assert.equal((await db.query('SELECT * FROM coffee_help_articles')).rows.length,3);
 }finally{await db.close()}
});
