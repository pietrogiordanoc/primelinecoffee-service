import { Edit2, ExternalLink, FilePlus, MapPin, Phone } from 'lucide-react';
import type { Company } from '@/types';
import type { ActiveSalespersonName } from '@/utils/companySalesFilter';
import { companySalespersonName } from '@/utils/companySalesFilter';
import { missingCompanyInformation } from '@/utils/companyCompleteness';
import CompanyInformationBadge from './CompanyInformationBadge';

interface Props{
 company:Company; staff:ActiveSalespersonName[]; branch?:boolean;
 onOpen:()=>void; onReport:()=>void; onEdit:()=>void;
}
const iconClass='inline-flex items-center justify-center w-8 h-8 rounded-md border border-gray-200 text-gray-600 hover:bg-primary-50 hover:text-primary-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 disabled:opacity-40 disabled:cursor-not-allowed';
export default function AdminCompanyCard({company,staff,branch,onOpen,onReport,onEdit}:Props){
 const name=branch?company.branch_name||company.name:company.name;
 const address=[company.address,company.city,company.state,company.postal_code].filter(Boolean).join(', ');
 return <article className={`min-w-0 rounded-lg border p-2.5 flex flex-col gap-1.5 ${branch?'border-emerald-100 bg-emerald-50/40':'bg-white border-gray-200 hover:border-primary-300'}`}>
  <button type="button" onClick={onOpen} aria-label={`Open ${name} details`} className="text-left min-w-0 rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600">
   <div className="flex items-start gap-1 justify-between">
    <span className="min-w-0 text-xs sm:text-sm font-semibold text-gray-900 truncate" title={name}>{branch?'↳ ':''}{name}</span>
    {!company.is_active&&<span className="shrink-0 rounded bg-red-50 px-1 text-[10px] font-medium text-red-700">Inactive</span>}
   </div>
   <div className="flex items-center gap-1.5 mt-1 flex-wrap">
    <span className="text-xs font-mono font-semibold text-indigo-600">{company.customer_code||company.external_ship_to||'—'}</span>
    {branch&&<span className="text-[10px] rounded bg-emerald-100 text-emerald-800 px-1">Branch</span>}
    <CompanyInformationBadge missing={missingCompanyInformation(company)}/>
   </div>
   <span className="flex items-start gap-1 mt-1.5 text-xs text-gray-600 min-w-0" title={address||'Address not available'}><MapPin className="w-3 h-3 shrink-0 mt-0.5"/><span className="truncate">{address||'Address not available'}</span></span>
   <span className="block text-xs text-gray-600 truncate mt-1" title={companySalespersonName(company,staff)}><span className="font-medium">Salesperson:</span> {companySalespersonName(company,staff)}</span>
  </button>
  <div className="flex items-center gap-1.5 justify-end border-t border-gray-100 pt-1.5">
   {company.contact_phone&&<span className="flex items-center gap-1 mr-auto min-w-0 text-[11px] text-gray-500" title={company.contact_phone}><Phone className="w-3 h-3 shrink-0"/><span className="truncate">{company.contact_phone}</span></span>}
   <button type="button" className={iconClass} onClick={onOpen} title="Open company" aria-label={`Open company ${name}`}><ExternalLink className="w-4 h-4"/></button>
   <button type="button" disabled={!company.is_active} className={iconClass+' text-primary-700'} onClick={onReport} title={company.is_active?'Create Report':'Inactive company'} aria-label={`Create Report for ${name}`}><FilePlus className="w-4 h-4"/></button>
   <button type="button" className={iconClass} onClick={onEdit} title="Edit company" aria-label={`Edit ${name}`}><Edit2 className="w-4 h-4"/></button>
  </div>
 </article>
}
