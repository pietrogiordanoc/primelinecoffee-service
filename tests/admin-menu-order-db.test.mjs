import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_PATH||'@electric-sql/pglite');
test('only super admins can manually save shared menu order; admins view; tech and anonymous denied',async()=>{
 const db=new PGlite();
 const superAdmin='a0000000-0000-0000-0000-000000000001',admin='a0000000-0000-0000-0000-000000000002',tech='a0000000-0000-0000-0000-000000000003',inactive='a0000000-0000-0000-0000-000000000004';
 try{
 await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
 CREATE SCHEMA auth;CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 CREATE TABLE public.users(id uuid primary key, role text, is_active boolean);
 CREATE FUNCTION public.get_user_role(user_id uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$ SELECT role FROM public.users WHERE id=user_id AND is_active $$;
 GRANT USAGE ON SCHEMA public,auth TO anon,authenticated;
 INSERT INTO public.users VALUES ('${superAdmin}','super_admin',true),('${admin}','admin',true),('${tech}','technician',true),('${inactive}','super_admin',false);`);
 const sql=await readFile(new URL('../supabase/create-admin-menu-order.sql',import.meta.url),'utf8');
 await db.exec(sql);
 const auth=async id=>{await db.exec('RESET ROLE');await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('SET ROLE authenticated');};
 await db.exec('SET ROLE anon');await assert.rejects(db.query('SELECT * FROM public.coffee_admin_menu_order'),/permission denied/);
 await auth(admin);assert.equal((await db.query('SELECT * FROM public.coffee_admin_menu_order')).rows.length,1);
 assert.equal((await db.query("UPDATE public.coffee_admin_menu_order SET menu_order=ARRAY['/admin/help'] RETURNING singleton")).rows.length,0);
 await auth(superAdmin);assert.equal((await db.query("UPDATE public.coffee_admin_menu_order SET menu_order=ARRAY['/admin/companies','/admin'] RETURNING singleton")).rows.length,1);
 await auth(admin);assert.deepEqual((await db.query('SELECT menu_order FROM public.coffee_admin_menu_order')).rows[0].menu_order,['/admin/companies','/admin']);
 await auth(tech);assert.equal((await db.query('SELECT * FROM public.coffee_admin_menu_order')).rows.length,0);
 await auth(inactive);assert.equal((await db.query('SELECT * FROM public.coffee_admin_menu_order')).rows.length,0);
 await db.exec('RESET ROLE');await db.exec(sql);assert.deepEqual((await db.query('SELECT menu_order FROM public.coffee_admin_menu_order')).rows[0].menu_order,['/admin/companies','/admin']);
 }finally{await db.close()}
});
