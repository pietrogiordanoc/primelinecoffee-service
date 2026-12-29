/** Legacy draft attachment recovery. Stable order, explicit IDs first, count fallback.
 * Unassignable media is retained on the first equipment rather than silently discarded.
 */
export function restoreEquipmentAttachments(records: any[], rows: any[]) {
  const seen = new Set<string>();
  const source = records.length ? records : [{}];
  const equipment = source.map((record, index) => {
    let id = String(record.id || 'legacy-' + (index + 1));
    while (seen.has(id)) id += '-' + (index + 1);
    seen.add(id);
    return { ...record, id, brand: record.brand || '', model: record.model || '',
      serial: record.serial || '', problem: record.problem || '', work_performed: record.work_performed || '',
      parts_used: Array.isArray(record.parts_used) ? record.parts_used : [],
      collapsed: Boolean(record.collapsed), files: [] as any[] };
  });
  const sorted = [...rows].sort((a,b) => (a.order_index ?? 0)-(b.order_index ?? 0) || String(a.uploaded_at||'').localeCompare(String(b.uploaded_at||'')) || String(a.id).localeCompare(String(b.id)));
  const remaining:any[]=[];
  for(const row of sorted) {
    const key=row.coffee_equipment_key || row.equipment_reference_id;
    const target=key && equipment.find(e=>e.id===String(key));
    if(target) target.files.push(restoreAttachment(row)); else remaining.push(row);
  }
  for(const [index,entry] of equipment.entries()) {
    const original=source[index];
    const count=original.fileCount ?? (Number(original.photoCount||0)+Number(original.videoCount||0));
    const need=Math.min(remaining.length,Math.max(0,Number(count)||0)-entry.files.length);
    if(need>0) entry.files.push(...remaining.splice(0,need).map(restoreAttachment));
  }
  equipment[0].files.push(...remaining.map(restoreAttachment));
  return equipment;
}
export function restoreAttachment(row:any) {
  return {id:row.id,file_url:row.file_url,thumbnail_url:row.thumbnail_url || row.file_url,
    file_name:row.file_name,file_size:row.file_size,mime_type:row.mime_type || '',
    type:row.mime_type?.startsWith('video/')?'video' as const:'photo' as const,
    duration:row.coffee_duration_seconds ?? row.duration ?? undefined};
}
export function restoreQuality<T extends Record<string,any>>(defaults:T, data:Record<string,any>, prefix:string):T {
  const result={...defaults,...(data[prefix]||{})};
  for(const key of Object.keys(defaults)) if(data[prefix+'_'+key]!==undefined) (result as any)[key]=data[prefix+'_'+key];
  return result;
}
export function mediaPayload(file:any, originalIds:string[], equipmentKey?:string) {
  return {existing_id:originalIds.includes(file.id)?file.id:null,file_url:file.file_url,
    thumbnail_url:file.thumbnail_url || file.file_url,file_name:file.file_name,
    file_size:file.file_size,mime_type:file.mime_type,equipment_key:equipmentKey||null,duration:file.duration??null};
}
export function ensureUploadsComplete(files:any[]) {
  if(files.some(f=>f.uploading || !f.file_url)) throw new Error('Wait until every file finishes uploading before saving.');
}
export type DraftSnapshot={updatedAt:string|null;photoIds:string[]};
export type PendingReportSave={key:string;args:Record<string,any>};
export async function makeReportSaveRequest(pending: {current:PendingReportSave|null}, args:Record<string,any>, signature:string, upload:()=>Promise<string|null>) {
  const {technicianLocalTime: _time,technicianTimeZone: _zone,...stableForm}=args.p_form_data;
  const key=JSON.stringify({...args,p_form_data:stableForm,signature});
  if(pending.current?.key===key) return pending.current.args;
  const signatureUrl=await upload();
  const request={...args,p_request_id:crypto.randomUUID(),p_signature_url:signatureUrl};
  pending.current={key,args:request};
  return request;
}
