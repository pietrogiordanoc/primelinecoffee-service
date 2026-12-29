import { useState,useEffect } from 'react';
import { History, Search, ChevronDown, ChevronUp } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type ServiceEntry={report_code:string;service_timestamp:string;status:string;form_name:string;technician_name:string|null;technical_data:Record<string,unknown>};
const PAGE=10;
const label=(s:string)=>s.replace(/_/g,' ').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./,x=>x.toUpperCase());
const print=(v:unknown)=>v===null||v===undefined?'':String(v);
export default function CompanyServiceHistory({companyId}:{companyId:string}) {
 const [open,setOpen]=useState(false);
 const [search,setSearch]=useState('');
 const [query,setQuery]=useState('');
 const [page,setPage]=useState(0);
 const [entries,setEntries]=useState<ServiceEntry[]>([]);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState(false);
 const [more,setMore]=useState(false);
 const [expanded,setExpanded]=useState<number|null>(null);
 useEffect(()=>{setOpen(false);setSearch('');setQuery('');setPage(0);setEntries([]);setExpanded(null);},[companyId]);
 useEffect(()=>{
   if(!open)return;
   let canceled=false;
   setLoading(true);setError(false);setEntries([]);setExpanded(null);
   void (async()=>{
    try {
      const {data,error}=await supabase.rpc('coffee_company_service_history',{p_company_id:companyId,p_search:query,p_offset:page*PAGE});
      if(canceled)return;
      if(error||!Array.isArray(data))throw error||new Error('Invalid data');
      setEntries(data.slice(0,PAGE));setMore(data.length>PAGE);
    } catch { if(!canceled){setError(true);setMore(false);} }
    finally {if(!canceled)setLoading(false);}
   })();
   return ()=>{canceled=true;};
 },[open,companyId,query,page]);
 return <section className="p-3 border-b border-gray-200">
  <button type="button" aria-expanded={open} onClick={()=>setOpen(!open)} className="w-full flex items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white p-2 text-sm font-medium hover:bg-gray-50">
   <span className="flex items-center gap-2"><History className="w-4 h-4 text-primary-600"/> Previous service history</span>
   {open?<ChevronUp className="w-4 h-4"/>:<ChevronDown className="w-4 h-4"/>}
  </button>
  {open&&<div className="space-y-2 mt-3">
   <p className="text-xs text-gray-500">Completed and submitted service records for this location. Read-only technical details.</p>
   <form onSubmit={e=>{e.preventDefault();setPage(0);setQuery(search.trim());}} className="flex items-center gap-2">
    <input aria-label="Search by equipment serial, model or service" placeholder="Search serial, model or service…" value={search} onChange={e=>setSearch(e.target.value)} maxLength={100} className="min-w-0 flex-1 border rounded-md px-2 py-2 text-xs"/>
    <button type="submit" className="p-2 rounded border bg-gray-50" aria-label="Search previous services"><Search className="w-4 h-4"/></button>
   </form>
   {loading?<p className="text-xs text-gray-500">Loading service history…</p>:error?<p role="alert" className="text-xs text-amber-700">Service history is unavailable. You can still create a new report.</p>:entries.length===0?<p className="text-xs text-gray-500">No matching previous services.</p>:
   entries.map((entry,i)=>{
    const data=entry.technical_data||{};
    const equipment=Array.isArray(data.equipmentRecords)?data.equipmentRecords:[];
    return <article key={entry.report_code+entry.service_timestamp+i} className="rounded border bg-gray-50 p-2">
      <button type="button" aria-expanded={expanded===i} onClick={()=>setExpanded(expanded===i?null:i)} className="w-full text-left flex items-center justify-between gap-2">
       <div><p className="text-xs font-semibold">{entry.report_code||'Service report'} · {entry.form_name}</p><p className="text-xs text-gray-500">{new Date(entry.service_timestamp).toLocaleDateString('en-US')} · {entry.technician_name||'Staff'}</p><p className="text-xs text-gray-700">{print(data.serviceType)}</p></div>
       {expanded===i?<ChevronUp className="w-4 h-4"/>:<ChevronDown className="w-4 h-4"/>}
      </button>
      {expanded===i&&<div className="text-xs space-y-2 mt-2 border-t pt-2 break-words">
       {Object.entries(data).filter(([k,v])=>k!=='equipmentRecords'&&print(v)!=='').map(([k,v])=><p key={k}><strong>{label(k)}:</strong> {print(v)}</p>)}
       {equipment.map((eq:any,n:number)=><div key={n} className="border rounded p-2 bg-white"><p className="font-semibold">{[eq.brand,eq.model,eq.serial].filter(Boolean).join(' · ')||'Equipment'}</p>
         {eq.problem&&<p><strong>Problem:</strong> {eq.problem}</p>}{eq.work_performed&&<p><strong>Work performed:</strong> {eq.work_performed}</p>}
         {Array.isArray(eq.parts_used)&&eq.parts_used.length>0&&<div><strong>Parts used:</strong> {eq.parts_used.map((p:any)=>[p.name,p.quantity&&'× '+p.quantity].filter(Boolean).join(' ')).join(', ')}</div>}
       </div>)}
      </div>}
    </article>;
   })}
   {!loading&&!error&&(page>0||more)&&<div className="flex justify-between items-center text-xs"><button className="px-2 py-1 border rounded disabled:opacity-50" type="button" disabled={!page} onClick={()=>setPage(p=>p-1)}>Previous</button><span>Page {page+1}</span><button className="px-2 py-1 border rounded disabled:opacity-50" type="button" disabled={!more} onClick={()=>setPage(p=>p+1)}>Next</button></div>}
  </div>}
 </section>;
}
