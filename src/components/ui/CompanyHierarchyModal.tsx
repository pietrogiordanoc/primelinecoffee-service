import { useMemo, useRef, useState } from 'react';
import { Building2, GitBranch } from 'lucide-react';
import type { Company } from '@/types';
import { countBranches, eligibleMainCompanies, hierarchyChangeError, hierarchyHasChanged, type CompanyStructure, type HierarchyUpdate } from '@/utils/companyHierarchy';
import { supabase } from '@/lib/supabase';
import { useConfirm } from '@/contexts/ConfirmContext';
import Modal from './Modal';
import Button from './Button';
import Input from './Input';

export default function CompanyHierarchyModal({ company, companies, onClose, onSaved }: {
  company: Company; companies: Company[]; onClose: () => void; onSaved: (update:HierarchyUpdate)=>void;
}) {
  const { confirm } = useConfirm();
  const [structure,setStructure]=useState<CompanyStructure>(company.parent_company_id||company.is_branch?'branch':'main');
  const [parentId,setParentId]=useState(company.parent_company_id||'');
  const [name,setName]=useState(company.branch_name||'');
  const [query,setQuery]=useState('');
  const [busy,setBusy]=useState(false);
  const saving=useRef(false);
  const [error,setError]=useState('');
  const currentParent=companies.find(c=>c.id===company.parent_company_id);
  const eligible=useMemo(()=>eligibleMainCompanies(companies,company.id),[companies,company.id]);
  const filtered=useMemo(()=>eligibleMainCompanies(companies,company.id,query),[companies,company.id,query]);
  const selected=eligible.find(c=>c.id===parentId);
  const children=countBranches(companies,company.id);
  const issue=hierarchyChangeError(company,companies,structure,parentId,name);
  const changed=hierarchyHasChanged(company,structure,parentId,name);
  const chooseStructure=(value:CompanyStructure)=>{setStructure(value);setError('');};
  async function save(){
    if (saving.current||busy||issue||!changed)return;
    saving.current=true;
    const destination=structure==='branch'? `${selected?.name} (${selected?.customer_code}) · ${name.trim()}`:'Independent main company';
    setBusy(true);setError('');
    try {
      if(!await confirm({
        title:'Save company structure?',
        message:`Move ${company.name} (${company.customer_code}) to ${destination}? The company ID, name, address, salesperson and existing reports will be retained. No companies are merged or deleted.`,
        confirmText:'Save structure',cancelText:'Cancel'
      })) return;
      const {data,error}=await supabase.rpc('coffee_set_company_hierarchy',{
        p_company_id:company.id,
        p_parent_company_id:structure==='branch'?parentId:null,
        p_branch_name:structure==='branch'?name.trim():null,
        p_expected_parent_company_id:company.parent_company_id??null,
        p_expected_branch_name:company.branch_name??null,
        p_expected_is_branch:company.is_branch,
      });
      if(error)throw error;
      if(!data||data.id!==company.id||data.parent_company_id!==(structure==='branch'?parentId:null)||data.branch_name!==(structure==='branch'?name.trim():null)||data.is_branch!==(structure==='branch'))throw Error('The system did not confirm the change. Refresh the company before trying again.');
      onSaved(data as HierarchyUpdate);
    } catch(e) {
      const details=e as {code?:string;message?:string};
      setError(details.code==='PGRST202'?'Company structure management is not available until the database update is installed.':details.message||'Unable to save the company structure.');
    } finally {saving.current=false;setBusy(false);}
  }
  return <Modal isOpen onClose={()=>{if(!busy)onClose();}} title="Company Structure" size="md" showCloseButton={!busy}>
    <div className="space-y-4">
      <section className="rounded-lg border border-gray-200 bg-gray-50 p-3">
        <p className="font-semibold text-sm text-gray-900">{company.name}</p>
        <p className="text-xs text-gray-600">{company.customer_code}{company.city? ` · ${company.city}`:''}</p>
        <p className="mt-1 text-xs text-gray-700">Current: {company.parent_company_id? `Branch of ${currentParent?.name||'unavailable parent'}${company.branch_name?' · '+company.branch_name:''}`:'Main company'}{children>0? ` · ${children} ${children===1?'branch':'branches'}`:''}</p>
      </section>
      <fieldset className="grid gap-2 sm:grid-cols-2" disabled={busy}>
        <legend className="mb-1.5 text-sm font-medium text-gray-800">Set company as</legend>
        <label className={`flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm ${structure==='main'?'border-primary-500 bg-primary-50 text-primary-800':'border-gray-200'}`}>
          <input type="radio" name="company-structure" value="main" checked={structure==='main'} onChange={()=>chooseStructure('main')}/><Building2 size={17} aria-hidden="true"/>Main company
        </label>
        <label className={`flex items-center gap-2 rounded-lg border p-3 text-sm ${structure==='branch'?'border-primary-500 bg-primary-50 text-primary-800':'border-gray-200'} ${children?'opacity-60 cursor-not-allowed':'cursor-pointer'}`}>
          <input type="radio" name="company-structure" value="branch" checked={structure==='branch'} disabled={children>0} onChange={()=>chooseStructure('branch')}/><GitBranch size={17} aria-hidden="true"/>Branch
        </label>
      </fieldset>
      {children>0&&<p className="rounded-md bg-amber-50 p-3 text-xs text-amber-800">This company has {children} {children===1?'branch':'branches'}. Move these branches individually before converting this company to a branch. No locations will be moved automatically.</p>}
      {structure==='branch'&&<div className="space-y-3">
        <Input label="Search main companies" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Name, address, city or company code…" disabled={busy}/>
        <label className="block text-sm font-medium text-gray-700">Parent company <span className="text-red-500">*</span>
          <select aria-label="Parent company" value={parentId} disabled={busy} onChange={event=>{setParentId(event.target.value);setError('');}}
            className="mt-1 w-full min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-normal">
            <option value="">Select an active main company…</option>
            {parentId&&!filtered.some(c=>c.id===parentId)&&<option value={parentId} disabled={!selected}>{selected? `${selected.name} · ${selected.customer_code}`:'Current parent is unavailable; choose an active company'}</option>}
            {filtered.map(parent=><option key={parent.id} value={parent.id}>{parent.name} · {parent.customer_code}{parent.city?' · '+parent.city:''}</option>)}
          </select>
        </label>
        {selected&&<p className="text-xs text-gray-600">{[selected.address,selected.city].filter(Boolean).join(', ')}</p>}
        {!filtered.length&&<p className="text-xs text-gray-500">No matching active main companies.</p>}
        <Input label="Branch / Location Name" value={name} onChange={event=>{setName(event.target.value);setError('');}} maxLength={200} required disabled={busy} placeholder="Enter the location name"/>
      </div>}
      {error&&<p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <p className="text-xs text-gray-500">Only the grouping and branch name change. Every company retains its own record, address, code, salesperson and reports.</p>
      <div className="flex justify-end gap-2 border-t pt-3">
        <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button type="button" loading={busy} disabled={!!issue||!changed} onClick={()=>void save()}>Save structure</Button>
      </div>
    </div>
  </Modal>;
}
