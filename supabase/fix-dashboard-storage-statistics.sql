-- Refresh ONLY derived metrics. Staff, reports, companies, and Storage objects are untouched.
BEGIN;
CREATE OR REPLACE FUNCTION public.coffee_is_video(p_mime text,p_name text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE WHEN lower(coalesce(p_mime,'')) LIKE 'video/%' THEN true
 WHEN lower(coalesce(p_mime,'')) LIKE 'image/%' THEN false
 ELSE lower(coalesce(p_name,'')) ~ '\.(mp4|mov|webm|m4v|avi|mkv)$' END
$$;

-- Linked storage includes Trash attachments until the report/attachment is permanently deleted.
-- Unlinked object backups are not removed or counted as report attachments.
CREATE OR REPLACE FUNCTION public.coffee_linked_storage_metrics()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('total_size_bytes',coalesce(sum(p.file_size),0),
 'photo_count',count(*) FILTER(WHERE NOT public.coffee_is_video(p.mime_type,p.file_name)),
 'video_count',count(*) FILTER(WHERE public.coffee_is_video(p.mime_type,p.file_name)),
 'report_count',count(DISTINCT p.report_id)) FROM public.report_photos p
$$;
REVOKE ALL ON FUNCTION public.coffee_linked_storage_metrics() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.coffee_rebuild_technician_storage_stats()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 INSERT INTO public.technician_storage_stats(technician_id,total_size_bytes,photo_count,video_count,report_count,
 avg_photos_per_report,avg_videos_per_report,avg_report_size_mb,last_report_at,updated_at)
 SELECT t.id,coalesce(sum(p.file_size),0),
 count(p.id) FILTER(WHERE NOT public.coffee_is_video(p.mime_type,p.file_name)),
 count(p.id) FILTER(WHERE public.coffee_is_video(p.mime_type,p.file_name)),count(DISTINCT r.id),
 coalesce(round(count(p.id) FILTER(WHERE NOT public.coffee_is_video(p.mime_type,p.file_name))::numeric/nullif(count(DISTINCT r.id),0),2),0),
 coalesce(round(count(p.id) FILTER(WHERE public.coffee_is_video(p.mime_type,p.file_name))::numeric/nullif(count(DISTINCT r.id),0),2),0),
 coalesce(round(coalesce(sum(p.file_size),0)::numeric/(1048576*nullif(count(DISTINCT r.id),0)::numeric),2),0),
 max(r.submitted_at),now()
 FROM public.technicians t LEFT JOIN public.service_reports r ON r.technician_id=t.id
 LEFT JOIN public.report_photos p ON p.report_id=r.id GROUP BY t.id
 ON CONFLICT(technician_id) DO UPDATE SET total_size_bytes=excluded.total_size_bytes,photo_count=excluded.photo_count,
 video_count=excluded.video_count,report_count=excluded.report_count,avg_photos_per_report=excluded.avg_photos_per_report,
 avg_videos_per_report=excluded.avg_videos_per_report,avg_report_size_mb=excluded.avg_report_size_mb,
 last_report_at=excluded.last_report_at,updated_at=excluded.updated_at
$$;
REVOKE ALL ON FUNCTION public.coffee_rebuild_technician_storage_stats() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.coffee_add_storage_snapshot()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 INSERT INTO public.storage_metrics(total_size_bytes,photo_count,video_count,report_count)
 SELECT (m->>'total_size_bytes')::bigint,(m->>'photo_count')::int,(m->>'video_count')::int,(m->>'report_count')::int
 FROM (SELECT public.coffee_linked_storage_metrics() AS m) s
$$;
REVOKE ALL ON FUNCTION public.coffee_add_storage_snapshot() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.update_technician_storage_stats()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF public.get_user_role(auth.uid()) IS NULL OR public.get_user_role(auth.uid()) NOT IN ('admin','super_admin') THEN
  RAISE EXCEPTION 'Access denied' USING ERRCODE='42501';
 END IF;
 PERFORM public.coffee_rebuild_technician_storage_stats();
END $$;
CREATE OR REPLACE FUNCTION public.calculate_storage_metrics()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF public.get_user_role(auth.uid()) IS NULL OR public.get_user_role(auth.uid()) NOT IN ('admin','super_admin') THEN
  RAISE EXCEPTION 'Access denied' USING ERRCODE='42501';
 END IF;
 PERFORM public.coffee_add_storage_snapshot();
END $$;
REVOKE ALL ON FUNCTION public.update_technician_storage_stats(),public.calculate_storage_metrics() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.update_technician_storage_stats(),public.calculate_storage_metrics() TO authenticated;

-- Full database aggregates: report dashboards include drafts and exclude Trash, without browser row limits.
CREATE OR REPLACE FUNCTION public.coffee_dashboard_statistics()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 IF public.get_user_role(auth.uid()) IS NULL OR public.get_user_role(auth.uid()) NOT IN ('admin','super_admin') THEN
  RAISE EXCEPTION 'Access denied' USING ERRCODE='42501';
 END IF;
 WITH media AS (
  SELECT p.report_id,count(*) FILTER(WHERE NOT public.coffee_is_video(p.mime_type,p.file_name)) AS photo_count,
   count(*) FILTER(WHERE public.coffee_is_video(p.mime_type,p.file_name)) AS video_count,
   coalesce(sum(p.file_size),0) AS total_size_bytes
  FROM public.report_photos p GROUP BY p.report_id
 ), live AS (
  SELECT r.id,r.technician_id,r.company_id,r.status,r.created_at,
   lower(coalesce(nullif(trim(r.form_data->>'serviceType'),''),nullif(trim(to_jsonb(r)->>'service_type'),''),'other')) AS kind,
   coalesce(m.photo_count,0) AS photo_count,coalesce(m.video_count,0) AS video_count,coalesce(m.total_size_bytes,0) AS total_size_bytes
  FROM public.service_reports r LEFT JOIN media m ON m.report_id=r.id WHERE r.deleted_at IS NULL
 ), tech AS (
  SELECT t.id AS technician_id,u.full_name AS technician_name,count(l.id) AS report_count,
   coalesce(sum(l.photo_count),0) AS photo_count,coalesce(sum(l.video_count),0) AS video_count,coalesce(sum(l.total_size_bytes),0) AS total_size_bytes,
   jsonb_build_object('delivery',count(l.id) FILTER(WHERE l.kind='delivery'),'pickup',count(l.id) FILTER(WHERE l.kind IN ('pickup','pick up')),
    'service',count(l.id) FILTER(WHERE l.kind='service'),'tuneup',count(l.id) FILTER(WHERE l.kind IN ('tuneup','tune up')),
    'training',count(l.id) FILTER(WHERE l.kind='training'),'other',count(l.id) FILTER(WHERE l.kind NOT IN ('delivery','pickup','pick up','service','tuneup','tune up','training'))) AS service_types
  FROM public.technicians t JOIN public.users u ON u.id=t.user_id LEFT JOIN live l ON l.technician_id=t.id
  GROUP BY t.id,u.full_name,t.is_active HAVING t.is_active IS TRUE OR count(l.id)>0 ORDER BY report_count DESC,u.full_name,t.id LIMIT 10
 ), companies AS (
  SELECT c.id AS company_id,c.name AS company_name,count(l.id) AS report_count,
   coalesce(sum(l.photo_count),0) AS photo_count,coalesce(sum(l.video_count),0) AS video_count,
   jsonb_build_object('delivery',count(l.id) FILTER(WHERE l.kind='delivery'),'pickup',count(l.id) FILTER(WHERE l.kind IN ('pickup','pick up')),
    'service',count(l.id) FILTER(WHERE l.kind='service'),'tuneup',count(l.id) FILTER(WHERE l.kind IN ('tuneup','tune up')),
    'training',count(l.id) FILTER(WHERE l.kind='training'),'other',count(l.id) FILTER(WHERE l.kind NOT IN ('delivery','pickup','pick up','service','tuneup','tune up','training'))) AS service_types
  FROM public.companies c JOIN live l ON l.company_id=c.id GROUP BY c.id,c.name ORDER BY report_count DESC,c.name,c.id LIMIT 10
 )
 SELECT jsonb_build_object(
 'stats',(SELECT jsonb_build_object('total_reports',count(*),'pending_reports',count(*) FILTER(WHERE status::text IN ('draft','submitted')),
   'completed_reports',count(*) FILTER(WHERE status::text='completed'),'reports_this_month',count(*) FILTER(WHERE created_at>=date_trunc('month',now())),
   'reports_this_week',count(*) FILTER(WHERE created_at>=date_trunc('week',now())),
   'total_technicians',(SELECT count(*) FROM public.technicians WHERE is_active IS TRUE),
   'total_companies',(SELECT count(*) FROM public.companies WHERE is_active IS TRUE)) FROM live),
 'technicians',coalesce((SELECT jsonb_agg(to_jsonb(tech) ORDER BY report_count DESC,technician_name,technician_id) FROM tech),'[]'::jsonb),
 'companies',coalesce((SELECT jsonb_agg(to_jsonb(companies) ORDER BY report_count DESC,company_name,company_id) FROM companies),'[]'::jsonb),
 'service_types',(SELECT jsonb_build_object('delivery',count(*) FILTER(WHERE kind='delivery'),'pickup',count(*) FILTER(WHERE kind IN ('pickup','pick up')),
  'service',count(*) FILTER(WHERE kind='service'),'tuneup',count(*) FILTER(WHERE kind IN ('tuneup','tune up')),
  'training',count(*) FILTER(WHERE kind='training'),'other',count(*) FILTER(WHERE kind NOT IN ('delivery','pickup','pick up','service','tuneup','tune up','training'))) FROM live),
 'storage',public.coffee_linked_storage_metrics()) INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.coffee_dashboard_statistics() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.coffee_dashboard_statistics() TO authenticated;

-- Storage is still authorized only for Super Admin, consistent with existing table policies.
CREATE OR REPLACE FUNCTION public.coffee_storage_statistics()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 IF public.get_user_role(auth.uid()) IS DISTINCT FROM 'super_admin' THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 PERFORM public.coffee_add_storage_snapshot();
 PERFORM public.coffee_rebuild_technician_storage_stats();
 SELECT jsonb_build_object(
  'metrics',coalesce((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.measured_at DESC,m.id) FROM
    (SELECT * FROM public.storage_metrics ORDER BY measured_at DESC,id LIMIT 30) m),'[]'::jsonb),
  'technicians',coalesce((SELECT jsonb_agg(to_jsonb(s)||jsonb_build_object('technician_name',u.full_name) ORDER BY s.total_size_bytes DESC,u.full_name,s.technician_id)
    FROM public.technician_storage_stats s JOIN public.technicians t ON t.id=s.technician_id JOIN public.users u ON u.id=t.user_id),'[]'::jsonb)
 ) INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.coffee_storage_statistics() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.coffee_storage_statistics() TO authenticated;
-- Reset the derived counts now, including staff with zero reports. Preserve all earlier snapshots.
SELECT public.coffee_rebuild_technician_storage_stats();
SELECT public.coffee_add_storage_snapshot();
-- Aggregate-only confirmation for the operator (no customer or staff identities).
SELECT (SELECT count(*) FROM public.service_reports) AS source_reports,
 (SELECT coalesce(sum(report_count),0) FROM public.technician_storage_stats) AS technician_reports,
 (SELECT coalesce(sum(photo_count),0) FROM public.technician_storage_stats) AS technician_photos,
 (SELECT coalesce(sum(video_count),0) FROM public.technician_storage_stats) AS technician_videos,
 public.coffee_linked_storage_metrics() AS current_linked_storage;
COMMIT;
