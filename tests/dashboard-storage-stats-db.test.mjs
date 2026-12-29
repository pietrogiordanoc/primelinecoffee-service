import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_PATH || '@electric-sql/pglite');
test('fresh start resets stale derived counts, aggregate operational reports and linked media completely',async()=>{
 const db=new PGlite();
 const superId='a0000000-0000-0000-0000-000000000001',admin='a0000000-0000-0000-0000-000000000002',tech='a0000000-0000-0000-0000-000000000003',other='a0000000-0000-0000-0000-000000000004';
 const c1='b0000000-0000-0000-0000-000000000001',c2='b0000000-0000-0000-0000-000000000002';
 const r1='c0000000-0000-0000-0000-000000000001',r2='c0000000-0000-0000-0000-000000000002',r3='c0000000-0000-0000-0000-000000000003',trash='c0000000-0000-0000-0000-000000000004';
 try{
 await db.exec(`
 CREATE ROLE anon;CREATE ROLE authenticated;CREATE SCHEMA auth;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 GRANT USAGE ON SCHEMA public,auth TO anon,authenticated;
 CREATE TABLE public.users(id uuid PRIMARY KEY,full_name text,role text,is_active boolean);
 CREATE FUNCTION public.get_user_role(uid uuid) RETURNS text LANGUAGE sql SECURITY DEFINER AS $$SELECT role FROM public.users WHERE id=uid AND is_active$$;
 CREATE TABLE public.technicians(id uuid PRIMARY KEY,user_id uuid,is_active boolean);
 CREATE TABLE public.companies(id uuid PRIMARY KEY,name text,is_active boolean);
 CREATE TABLE public.service_reports(id uuid PRIMARY KEY,technician_id uuid,company_id uuid,status text,form_data jsonb,service_type text,created_at timestamptz,submitted_at timestamptz,deleted_at timestamptz);
 CREATE TABLE public.report_photos(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),report_id uuid,file_size int,file_name text,mime_type text);
 CREATE TABLE public.technician_storage_stats(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),technician_id uuid UNIQUE,total_size_bytes bigint,photo_count int,video_count int,report_count int,avg_photos_per_report numeric(5,2),avg_videos_per_report numeric(5,2),avg_report_size_mb numeric(10,2),last_report_at timestamptz,updated_at timestamptz);
 CREATE TABLE public.storage_metrics(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),measured_at timestamptz DEFAULT now(),total_size_bytes bigint,photo_count int,video_count int,report_count int,created_at timestamptz DEFAULT now());
 INSERT INTO public.users VALUES ('${superId}','Super Admin','super_admin',true),('${admin}','Admin','admin',true),('${tech}','Synthetic Tech','technician',true),('${other}','Other Tech','technician',true);
 INSERT INTO public.technicians VALUES ('${tech}','${tech}',true),('${other}','${other}',true);
 INSERT INTO public.companies VALUES ('${c1}','Company 1',true),('${c2}','Company 2',true);
 INSERT INTO public.technician_storage_stats(technician_id,total_size_bytes,photo_count,video_count,report_count,last_report_at) VALUES ('${tech}',9000,27,5,23,now()-interval '1 day');
 INSERT INTO public.storage_metrics(measured_at,total_size_bytes,photo_count,video_count,report_count) VALUES(now()-interval '1 day',9000,27,5,23);
 `);
 await db.exec(await readFile(new URL('../supabase/fix-dashboard-storage-statistics.sql',import.meta.url),'utf8'));
 let rows=(await db.query('SELECT technician_id,report_count,photo_count,video_count,total_size_bytes,last_report_at,avg_photos_per_report,avg_videos_per_report,avg_report_size_mb FROM public.technician_storage_stats ORDER BY technician_id')).rows;
 assert.equal(rows.length,2);
 for(const row of rows){assert.equal(row.report_count,0);assert.equal(row.photo_count,0);assert.equal(row.video_count,0);assert.equal(Number(row.total_size_bytes),0);assert.equal(row.last_report_at,null);assert.equal(Number(row.avg_photos_per_report),0);assert.equal(Number(row.avg_videos_per_report),0);assert.equal(Number(row.avg_report_size_mb),0);}
 assert.equal((await db.query('SELECT count(*)::int AS n FROM public.storage_metrics')).rows[0].n,2);
 assert.equal((await db.query('SELECT total_size_bytes FROM public.storage_metrics ORDER BY measured_at DESC LIMIT 1')).rows[0].total_size_bytes,0);
 const auth=async id=>{await db.exec('RESET ROLE');await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('SET ROLE authenticated');};
 const dashboard=async()=>(await db.query('SELECT public.coffee_dashboard_statistics() AS result')).rows[0].result;
 const storage=async()=>(await db.query('SELECT public.coffee_storage_statistics() AS result')).rows[0].result;
 await db.exec('SET ROLE anon');await assert.rejects(dashboard(),/permission denied/);
 await auth(tech);await assert.rejects(dashboard(),/Access denied/);await assert.rejects(storage(),/Access denied/);
 await auth(admin);assert.equal((await dashboard()).stats.total_reports,0);await assert.rejects(storage(),/Access denied/);
 await auth(superId);const reset=await dashboard();assert.equal(reset.stats.total_companies,2);assert.equal(reset.stats.total_technicians,2);
 assert.equal(reset.technicians.every(t=>t.report_count===0&&t.photo_count===0&&t.video_count===0),true);
 await db.exec('RESET ROLE');
 await db.exec(`
 INSERT INTO public.service_reports VALUES
 ('${r1}','${tech}','${c1}','draft','{"serviceType":"Service"}',NULL,now(),NULL,NULL),
 ('${r2}','${tech}','${c1}','submitted','{"serviceType":"Installation"}',NULL,now(),now(),NULL),
 ('${r3}',NULL,'${c2}','completed','{}','Delivery',now(),now(),NULL),
 ('${trash}','${other}','${c2}','completed','{"serviceType":"Training"}',NULL,now(),now(),now());
 INSERT INTO public.report_photos(report_id,file_size,file_name,mime_type) VALUES
 ('${r1}',100,'image.mp4','image/png'),('${r2}',200,'video.jpg','video/mp4'),('${trash}',300,'archive.MOV',NULL);
 INSERT INTO public.service_reports SELECT gen_random_uuid(),'${tech}','${c1}','draft','{"serviceType":"Pick up"}',NULL,now(),NULL,NULL FROM generate_series(1,1100);
 `);
 await auth(superId);
 const live=await dashboard();
 assert.equal(live.stats.total_reports,1103);assert.equal(live.stats.pending_reports,1102);assert.equal(live.stats.completed_reports,1);
 assert.equal(live.stats.reports_this_month,1103);assert.equal(live.stats.reports_this_week,1103);
 assert.deepEqual(live.service_types,{other:1,pickup:1100,tuneup:0,service:1,delivery:1,training:0});
 assert.equal(live.technicians.find(t=>t.technician_id===tech).report_count,1102);
 assert.equal(live.technicians.find(t=>t.technician_id===tech).photo_count,1);
 assert.equal(live.technicians.find(t=>t.technician_id===tech).video_count,1);
 assert.equal(live.technicians.find(t=>t.technician_id===other).report_count,0);
 assert.equal(live.companies.find(c=>c.company_id===c1).report_count,1102);
 assert.equal(live.storage.photo_count,1);assert.equal(live.storage.video_count,2);assert.equal(live.storage.total_size_bytes,600);
 const linked=await storage();
 assert.equal(linked.metrics[0].total_size_bytes,600);
 assert.equal(linked.technicians.find(t=>t.technician_id===other).report_count,1); // Trash still takes linked storage
 await db.exec('RESET ROLE');
 await db.exec('DELETE FROM public.report_photos; DELETE FROM public.service_reports;');
 await auth(superId);const cleared=await storage();assert.equal(cleared.metrics[0].total_size_bytes,0);
 assert.ok(cleared.technicians.every(t=>t.report_count===0&&t.video_count===0&&t.photo_count===0));
 await db.exec('RESET ROLE');assert.equal((await db.query('SELECT count(*)::int AS n FROM public.users')).rows[0].n,4);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM public.companies')).rows[0].n,2);
 }finally{await db.close();}
});
