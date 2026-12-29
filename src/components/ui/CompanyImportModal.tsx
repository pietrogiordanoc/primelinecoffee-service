import { useEffect, useMemo, useState } from 'react';
import { Upload } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { companyAuthHeaders } from '@/utils/companyAuth';
import { checkCompanyDuplicates } from '@/utils/checkCompanyDuplicates';
import { useConfirm } from '@/contexts/ConfirmContext';
import Modal from './Modal';
import Button from './Button';
import Input from './Input';

export interface CompanyImportRecord {
  id?: number;
  source_row: number;
  name: string;
  address: string;
  city: string;
  external_ship_to: string;
  source_salesperson: string;
  reason?: string;
}

const normalize = (s?: string) => (s || '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
const location = (r: CompanyImportRecord) => [r.name,r.address,r.city].map(normalize).join('|');

export default function CompanyImportModal({isOpen,onClose,onSuccess}:{
  isOpen:boolean;onClose:()=>void;onSuccess:()=>void;
}) {
  const { confirm } = useConfirm();
  const [rows,setRows] = useState<CompanyImportRecord[]>([]);
  const [selected,setSelected] = useState<Set<number>>(new Set());
  const [mode,setMode] = useState<'review'|'file'>('review');
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [page,setPage] = useState(1);
  const [query,setQuery] = useState('');
  const [editing,setEditing] = useState<CompanyImportRecord|null>(null);
  const [existing,setExisting] = useState<CompanyImportRecord[]>([]);
  async function load() {
    setBusy(true);setMessage('');
    try {
      const current:CompanyImportRecord[]=[];
      for(let offset=0;;offset+=500) {
        const {data,error}=await supabase.from('companies').select('name,address,city,external_ship_to,source_salesperson').order('id').range(offset,offset+499);
        if(error) throw error;
        current.push(...(data||[]).map(row=>({...row,source_row:0})));
        if((data||[]).length<500) break;
      }
      setExisting(current);
      const {data,error}=await supabase.from('company_import_review').select('*').is('resolved_at',null).order('source_row');
      if(error) throw error;
      setRows(data || []);setSelected(new Set());setPage(1);
    } catch {setMessage('Unable to load company import data. No changes were made.');setRows([]);}
    finally {setBusy(false);}
  }
  useEffect(()=>{if(isOpen){setMode('review');setEditing(null);setQuery('');void load();}},[isOpen]);
  const allRows = useMemo(()=>{
    if(mode==='review') return rows;
    const counts=new Map<string,number>(), locations=new Map<string,number>();
    for(const r of rows) {
      const key=normalize(r.external_ship_to);
      if(key) counts.set(key,(counts.get(key)||0)+1);
      locations.set(location(r),(locations.get(location(r))||0)+1);
    }
    const codes=new Set(existing.map(r=>normalize(r.external_ship_to)).filter(Boolean));
    const places=new Set(existing.map(location));
    return rows.map(r=>({...r,reason:r.reason|| (r.name.length<2?'Company name required':!r.external_ship_to?'Ship To number required':(counts.get(normalize(r.external_ship_to))||0)>1?'Repeated Ship To number in file':(locations.get(location(r))||0)>1?'Repeated name and address in file':codes.has(normalize(r.external_ship_to))||places.has(location(r))?'Already exists or possible duplicate':undefined)}));
  },[rows,existing,mode]);
  const visible=allRows.filter(r=>[r.name,r.external_ship_to,r.address,r.city,r.source_salesperson].some(v=>normalize(v).includes(normalize(query))));
  async function parseFile(file:File) {
    setBusy(true);setRows([]);setSelected(new Set());setMessage('');setPage(1);setQuery('');
    try {
      if(file.size>5*1024*1024) throw Error('Maximum file size: 5 MB');
      const xlsx=await import('xlsx');
      const book=xlsx.read(await file.arrayBuffer(),{type:'array',raw:false});
      if(book.SheetNames.length!==1) throw Error('Upload a workbook with one sheet only.');
      const values=xlsx.utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[0]],{header:1,raw:false,defval:''});
      const header=(values.shift()||[]).map(normalize);
      const col=(...names:string[])=>header.findIndex(h=>names.includes(h));
      const columns={name:col('customer','company name','name','company'),external_ship_to:col('ship to number','external_ship_to','ship to'),address:col('bill to address 2','address'),city:col('city'),source_salesperson:col('salesperson name','source_salesperson','salesperson')};
      if(columns.name<0||columns.external_ship_to<0) throw Error('The Company/Customer and Ship To Number columns are required.');
      if(values.length>2000) throw Error('Import up to 2,000 rows at a time.');
      const seen=new Set<string>();
      const data:CompanyImportRecord[]=[];
      values.forEach((v,i)=>{
        const get=(k:number)=>k<0?'':String(v[k]||'').trim();
        const r={source_row:i+2,name:get(columns.name),external_ship_to:get(columns.external_ship_to),address:get(columns.address),city:get(columns.city),source_salesperson:get(columns.source_salesperson)};
        if(![r.name,r.external_ship_to,r.address,r.city,r.source_salesperson].some(Boolean))return;
        const key=JSON.stringify([r.external_ship_to,r.name,r.address,r.city,r.source_salesperson]);
        if(seen.has(key))return;
        seen.add(key);data.push(r);
      });
      // Re-read database before preview, not just the page's potentially stale list.
      const current:CompanyImportRecord[]=[];
      for(let offset=0;;offset+=500) {
        const {data,error}=await supabase.from('companies').select('name,address,city,external_ship_to,source_salesperson').order('id').range(offset,offset+499);
        if(error)throw error;
        current.push(...(data||[]).map(row=>({...row,source_row:0})));if((data||[]).length<500)break;
      }
      setExisting(current);setRows(data);setMode('file');setMessage('Preview only. Select the clean rows to import. Possible duplicates must be reviewed separately.');
    }catch(e){setMessage(e instanceof Error?e.message:'Unable to open the file.');}
    finally{setBusy(false);}
  }
  const eligible=allRows.filter(r=>!r.reason);
  async function importSelected(){
    const candidates=eligible.filter(r=>selected.has(r.source_row));
    if(!candidates.length||!await confirm({title:'Import companies',message:`Create ${candidates.length} new office/company records? Existing records will not be overwritten. Near matches will be skipped.`,confirmText:'Import',cancelText:'Cancel'}))return;
    setBusy(true);let success=0,skipped=0;const imported=new Set<number>();const blocked=new Map<number,string>();
    try {
      for(const row of candidates) {
        const {data:code,error:checkError}=await supabase.from('companies').select('id').ilike('external_ship_to',row.external_ship_to.replace(/[%_]/g,'\\$&')).limit(1);
        if(checkError)throw checkError;
        const matches=await checkCompanyDuplicates(row.name,row.city||undefined);
        if((code||[]).length||matches.length){skipped++;blocked.set(row.source_row,'Potential duplicate: use Add Company to review branches or existing company');continue;}
        const response=await fetch('/.netlify/functions/upsert-company',{method:'POST',headers:await companyAuthHeaders(),body:JSON.stringify({name:row.name,external_ship_to:row.external_ship_to,address:row.address,city:row.city,source_salesperson:row.source_salesperson,is_active:true})});
        if(!response.ok)throw Error('Save failed.');
        success++;imported.add(row.source_row);
      }
      setMessage(`${success} companies created; ${skipped} possible duplicates skipped. No existing records changed.`);
    } catch {setMessage(`Import stopped safely after ${success} companies; ${skipped} possible duplicates skipped. Check the list before trying again.`);}
    finally {
      setRows(previous=>previous.filter(r=>!imported.has(r.source_row)).map(r=>blocked.has(r.source_row)?{...r,reason:blocked.get(r.source_row)}:r));
      setSelected(new Set());setPage(1);setBusy(false);if(success)onSuccess();
    }
  }
  async function resolve(row:CompanyImportRecord,discard:boolean){
    if(!row.id)return;
    const accepted=await confirm({title:discard?'Archive source row':'Resolve source row',message:discard?'Keep this source row in the review history without creating a company?':`Create a separate company from row ${row.source_row}? Confirm the Ship To number and location are correct. Existing companies will not be overwritten.`,confirmText:discard?'Archive':'Create',cancelText:'Cancel'});
    if(!accepted)return;
    setBusy(true);setMessage('');
    try {
      if(!discard) {
        if(row.name.trim().length<2||!row.external_ship_to.trim()) throw Error('Name and Ship To number are required.');
        // Existing duplicate checker must be available; explicit review approval is required for near matches.
        const matches=await checkCompanyDuplicates(row.name,row.city);
        if(matches.length&&!await confirm({title:'Possible duplicate',message:`Found ${matches.length} similar companies. Create this as a separate company only if you have verified it is a distinct location. To add a branch to an existing company, use Add Company instead.`,confirmText:'Create separate company',cancelText:'Cancel'}))return;
      }
      const {error}=await supabase.rpc('coffee_resolve_company_import',{p_id:row.id,p_data:{name:row.name,address:row.address,city:row.city,external_ship_to:row.external_ship_to,source_salesperson:row.source_salesperson,is_active:true},p_discard:discard});
      if(error)throw error;
      setEditing(null);await load();onSuccess();setMessage(discard?'Source row archived.':'Company created from reviewed source row.');
    } catch {setMessage('Unable to resolve this row. Its Ship To number may already exist, or duplicate checking is unavailable. No existing company has been changed.');}
    finally {setBusy(false);}
  }
  const close=()=>{if(!busy){setRows([]);setEditing(null);onClose();}};
  return <Modal isOpen={isOpen} onClose={close} title="Company import" size="xl" showCloseButton={!busy}>
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={mode==='review'?'primary':'secondary'} disabled={busy} onClick={()=>{setMode('review');setEditing(null);void load();}}>Pending review</Button>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium hover:bg-gray-50"><Upload size={15}/> Import Excel / CSV<input type="file" accept=".xlsx,.xls,.csv" className="sr-only" disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f)void parseFile(f);e.target.value='';}}/></label>
      </div>
      {message&&<p role="status" className="rounded-lg bg-gray-100 p-3 text-sm">{message}</p>}
      <p className="text-sm text-gray-600">{mode==='review'?'Review source rows with conflicting identifiers. Correct the data, create a verified distinct company, or archive an invalid source row.':'Only new, selected rows may be created. No overwrite or deletion. Source salesperson is not a contact or staff assignment.'}</p>
      {editing?<div className="space-y-3 rounded-lg border p-4">
        <p className="text-sm font-semibold">Review row {editing.source_row}</p>
        <div className="grid gap-3 sm:grid-cols-2">{([['name','Company'],['external_ship_to','Ship To Number'],['address','Bill To Address / source address'],['city','City'],['source_salesperson','Source Salesperson']] as const).map(([field,label])=><Input key={field} label={label} value={editing[field]||''} onChange={e=>setEditing({...editing,[field]:e.target.value})}/>)}</div>
        <div className="flex justify-end gap-2"><Button variant="secondary" size="sm" disabled={busy} onClick={()=>setEditing(null)}>Cancel</Button><Button size="sm" loading={busy} onClick={()=>void resolve(editing,false)}>Create company</Button></div>
      </div>:<>
        <div className="flex items-center justify-between gap-2 flex-wrap"><Input placeholder="Search name, code, city…" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}}/><span className="text-xs text-gray-600">{visible.length} records {mode==='file'&&`· ${selected.size} selected`}</span></div>
        {mode==='file'&&<Button size="sm" variant="secondary" disabled={busy} onClick={()=>setSelected(new Set(eligible.map(r=>r.source_row)))}>Select all clean rows</Button>}
        <div className="overflow-x-auto"><table className="w-full text-xs text-left"><thead className="border-b bg-gray-50"><tr><th className="p-2">Row</th><th className="p-2">Ship To</th><th className="p-2">Company / address / city</th><th className="p-2">Salesperson</th><th className="p-2">Status</th></tr></thead><tbody className="divide-y">
          {visible.slice((page-1)*15,page*15).map(r=><tr key={r.source_row}>
            <td className="p-2">{mode==='file'&&<input aria-label={`Select row ${r.source_row}`} type="checkbox" disabled={busy||!!r.reason} checked={selected.has(r.source_row)} onChange={()=>setSelected(s=>{const next=new Set(s);next.has(r.source_row)?next.delete(r.source_row):next.add(r.source_row);return next;})}/>} {r.source_row}</td>
            <td className="p-2">{r.external_ship_to}</td><td className="p-2"><b>{r.name}</b><br/>{r.address} {r.city}</td><td className="p-2">{r.source_salesperson}</td>
            <td className="p-2">{r.reason?<span className="text-amber-700">{r.reason}</span>:<span className="text-green-700">Ready</span>}{mode==='review'&&<div className="flex gap-2 mt-1"><Button size="sm" variant="secondary" disabled={busy} onClick={()=>setEditing(r)}>Review</Button><Button size="sm" variant="ghost" disabled={busy} onClick={()=>void resolve(r,true)}>Archive</Button></div>}</td>
          </tr>)}
        </tbody></table></div>
        {!visible.length&&<p className="text-center text-gray-500 text-sm py-4">{busy?'Loading…':'No matching records.'}</p>}
        <div className="flex justify-center gap-3 items-center text-xs"><Button size="sm" variant="secondary" disabled={page<=1||busy} onClick={()=>setPage(p=>p-1)}>Previous</Button>Page {page} / {Math.max(1,Math.ceil(visible.length/15))}<Button size="sm" variant="secondary" disabled={page*15>=visible.length||busy} onClick={()=>setPage(p=>p+1)}>Next</Button></div>
      </>}
      <div className="flex justify-end gap-2 border-t pt-3"><Button size="sm" variant="secondary" onClick={close} disabled={busy}>Close</Button>{mode==='file'&&<Button size="sm" loading={busy} disabled={!selected.size} onClick={()=>void importSelected()}>Import selected</Button>}</div>
    </div>
  </Modal>;
}
