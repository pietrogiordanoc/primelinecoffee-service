import { useEffect, useState } from 'react';
import { History, ChevronDown, ChevronUp } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import Modal from './Modal';

type AuditKind='company'|'report';
type AuditEntry={
 id:number; entity_type:AuditKind; entity_id:string; entity_label:string;
 action:string; actor_name:string|null; actor_role:string|null; actor_id:string|null;
 changed_at:string; changes:Record<string,{before:unknown;after:unknown}>;
};
const PAGE=10;
const actionNames:Record<string,string>={created:'Created',updated:'Updated',deleted:'Deleted',amended:'Amendment',attachment_added:'Attachment added',attachment_removed:'Attachment removed',attachment_updated:'Attachment updated'};
const readable=(key:string)=>key.replace(/^form_data\./,'').replace(/_/g,' ').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./,s=>s.toUpperCase());
const display=(value:unknown)=>value===null||value===undefined?'—':typeof value==='object'?JSON.stringify(value):String(value);

export default function RecordAuditHistory({kind,entityId,compact=false}:{kind?:AuditKind;entityId?:string;compact?:boolean}) {
 const [open,setOpen]=useState(!compact);
 const [rows,setRows]=useState<AuditEntry[]>([]);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState(false);
 const [page,setPage]=useState(0);
 const [more,setMore]=useState(false);
 const [retry,setRetry]=useState(0);
 const [expanded,setExpanded]=useState<number|null>(null);
 useEffect(()=>{setPage(0);setExpanded(null);setRows([]);},[kind,entityId]);
 useEffect(()=>{
   if(!open)return;
   let canceled=false;
   setLoading(true);setError(false);setRows([]);
   let query=supabase.from('record_audit_history')
      .select('id,entity_type,entity_id,entity_label,action,actor_name,actor_role,actor_id,changed_at,changes')
      .order('changed_at',{ascending:false}).order('id',{ascending:false}).range(page*PAGE,page*PAGE+PAGE);
   if(kind)query=query.eq('entity_type',kind);
   if(entityId)query=query.eq('entity_id',entityId);
   void (async()=>{
    try {
      const {data,error}=await query;
      if(canceled)return;
      if(error)throw error;
      setMore((data||[]).length>PAGE);setRows((data||[]).slice(0,PAGE));
    } catch { if(!canceled){setError(true);setMore(false);} }
    finally {if(!canceled)setLoading(false);}
   })();
   return ()=>{canceled=true;};
 },[open,kind,entityId,page,retry]);
 return <section className="rounded-lg border border-gray-200 bg-white p-3 md:p-4">
  <button type="button" className="flex items-center justify-between gap-2 w-full text-left" aria-expanded={open} onClick={()=>setOpen(!open)}>
    <span className="flex items-center gap-2 text-sm font-semibold text-gray-900"><History className="h-4 w-4 text-primary-600"/> Activity history</span>
    {open?<ChevronUp className="h-4 w-4"/>:<ChevronDown className="h-4 w-4"/>}
  </button>
  {open&&<div className="mt-3 space-y-3">
    <p className="text-xs text-gray-500">Recorded from the secure audit log. Older records may predate it.</p>
    {loading?<p className="text-xs text-gray-500">Loading history…</p>:error?<div className="text-xs text-amber-700">History unavailable. <button type="button" className="underline" onClick={()=>setRetry(x=>x+1)}>Retry</button></div>:rows.length===0?<p className="text-xs text-gray-500">No recorded changes on this page.</p>:
      rows.map(row=><article key={row.id} className="border border-gray-200 rounded-md p-3 bg-gray-50">
        <div className="flex flex-wrap gap-2 justify-between text-xs">
          <strong>{actionNames[row.action]||row.action}{!entityId&&' · '+row.entity_label}</strong><time dateTime={row.changed_at}>{new Date(row.changed_at).toLocaleString('en-US')}</time>
        </div>
        <p className="text-xs text-gray-600 mt-1">By: {row.actor_name||(row.actor_id?'Authenticated user (name unavailable)':'System / unidentified')}{row.actor_role?' · '+row.actor_role.replace(/_/g,' '):''}</p>
        {Object.keys(row.changes||{}).length>0&&<><button type="button" aria-expanded={expanded===row.id} onClick={()=>setExpanded(expanded===row.id?null:row.id)} className="text-xs text-primary-700 underline mt-2">{expanded===row.id?'Hide changes':'View changes ('+Object.keys(row.changes).length+')'}</button>
          {expanded===row.id&&<dl className="mt-2 space-y-2">{Object.entries(row.changes).map(([field,change])=><div key={field} className="text-xs break-words border-t border-gray-200 pt-2"><dt className="font-semibold">{readable(field)}</dt><dd className="text-gray-500">Before: {display(change.before)}</dd><dd className="text-gray-800">After: {display(change.after)}</dd></div>)}</dl>}
        </>}
      </article>)}
    {!loading&&(page>0||more)&&<div className="flex items-center justify-between text-xs"><button className="rounded border px-3 py-1 disabled:opacity-50" type="button" disabled={page===0} onClick={()=>{setExpanded(null);setPage(p=>p-1);}}>Previous</button><span>Page {page+1}</span><button className="rounded border px-3 py-1 disabled:opacity-50" type="button" disabled={!more} onClick={()=>{setExpanded(null);setPage(p=>p+1);}}>Next</button></div>}
  </div>}
 </section>;
}
export function AuditHistoryButton({kind,toolbar=false}:{kind:AuditKind;toolbar?:boolean}) {
 const [open,setOpen]=useState(false);
 return <><button type="button" onClick={()=>setOpen(true)} className={toolbar?"inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 whitespace-nowrap":"inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"}><History className="h-4 w-4"/> Activity log</button>
 <Modal isOpen={open} onClose={()=>setOpen(false)} title={kind==='company'?'Company activity log':'Report activity log'} size="lg">
  {open&&<RecordAuditHistory kind={kind}/>}
 </Modal></>;
}
