import { useEffect, useState } from 'react';
import { Edit2, FilePlus, MapPin, Phone, Mail, Trash2, GitBranch } from 'lucide-react';
import type { Company, DynamicForm } from '@/types';
import type { ActiveSalespersonName } from '@/utils/companySalesFilter';
import { supabase } from '@/lib/supabase';
import Modal from './Modal';
import Button from './Button';
import CompanySalespersonField from './CompanySalespersonField';
import CompanyServiceHistory from './CompanyServiceHistory';
import ServiceFormChoices from './ServiceFormChoices';

export default function AdminCompanyDialog({company,staff,mode,onClose,onReportMode,onReport,onEdit,onDelete,onHierarchy}:{
 company:Company;staff:ActiveSalespersonName[];mode:'details'|'report';onClose:()=>void;onReportMode:()=>void;onReport:(formId:string)=>void;onEdit:()=>void;onDelete:()=>void;onHierarchy?:()=>void;
}){
 const [forms,setForms]=useState<DynamicForm[]>([]);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState(false);
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
   if(mode!=='report'||!company.is_active)return;
   const controller=new AbortController();setLoading(true);setError(false);setForms([]);
   void(async()=>{try{
      const {data,error}=await supabase.from('dynamic_forms').select('id,name,category,is_active').eq('is_active',true).order('name').abortSignal(controller.signal);
      if(error)throw error;
      if(!controller.signal.aborted)setForms(data as DynamicForm[]||[]);
   }catch{if(!controller.signal.aborted)setError(true)}
   finally{if(!controller.signal.aborted)setLoading(false)}})();
   return()=>controller.abort();
 },[mode,company.id,company.is_active,revision]);
 const address=[company.address,company.city,company.state,company.postal_code].filter(Boolean).join(', ');
 return <Modal isOpen onClose={onClose} title={mode==='report'?'Create Report':'Company Details'} size="lg">
  <div className="space-y-3">
    <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 space-y-1">
     <h3 className="text-base font-semibold">{company.name}{company.branch_name?' · '+company.branch_name:''}</h3>
     <p className="text-xs font-mono font-medium text-indigo-600">{company.customer_code||company.external_ship_to||'—'}</p>
     <CompanySalespersonField company={company} staff={staff} compact/>
     {address&&<p className="flex items-start gap-1 text-sm text-gray-600"><MapPin className="w-4 h-4 shrink-0"/>{address}</p>}
     {company.contact_name&&<p className="text-sm text-gray-600">Contact: {company.contact_name}</p>}
     {company.contact_phone&&<a href={`tel:${company.contact_phone}`} className="flex items-center gap-1 text-sm text-primary-700"><Phone className="w-4 h-4"/>{company.contact_phone}</a>}
     {company.contact_email&&<a href={`mailto:${company.contact_email}`} className="flex items-center gap-1 text-sm text-primary-700 break-all"><Mail className="w-4 h-4 shrink-0"/>{company.contact_email}</a>}
     {!company.is_active&&<p className="text-xs text-red-700 font-medium">Inactive company</p>}
    </div>
    <CompanyServiceHistory key={company.id} companyId={company.id}/>
    {mode==='report'&&company.is_active?<div className="space-y-2">
      <h3 className="text-xs font-semibold uppercase text-gray-600">Select Service Type</h3>
      {loading?<p className="text-sm text-gray-500 py-4">Loading service types…</p>:error?<div role="alert" className="text-sm text-red-700">Unable to load forms. <button onClick={()=>setRevision(r=>r+1)} className="underline" type="button">Retry</button></div>:forms.length?<ServiceFormChoices forms={forms} onSelect={onReport}/>:<p className="text-sm text-gray-500">No service types available.</p>}
    </div>:<div className="flex flex-wrap gap-2">
     <Button onClick={onReportMode} disabled={!company.is_active}><FilePlus className="w-4 h-4 mr-1"/>Create Report</Button>
     <Button variant="secondary" onClick={onEdit}><Edit2 className="w-4 h-4 mr-1"/>Edit Company</Button>
     {onHierarchy&&<Button variant="secondary" onClick={onHierarchy}><GitBranch className="w-4 h-4 mr-1"/>Company Structure</Button>}
     <button type="button" onClick={onDelete} className="ml-auto flex items-center gap-1 text-sm text-red-700 px-2 py-2 rounded hover:bg-red-50"><Trash2 className="w-4 h-4"/>Delete</button>
    </div>}
  </div>
 </Modal>
}
