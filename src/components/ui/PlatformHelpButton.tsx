import {useState} from 'react';
import {HelpCircle, Search, X} from 'lucide-react';
import {useAuthStore} from '@/stores/authStore';
import Modal from './Modal';

type Topic={title:string;description:string;steps:string[];audience?:'service'|'admin'|'super'|'audit'};
const topics:Topic[]=[
 {title:'Sign in and stay connected',description:'Access VFS Ops with your authorized staff email.',steps:['Enter your staff email and choose Send Sign-in Code.','Enter the six-digit code from your email within ten minutes.','The email-code session lasts up to 24 hours. Closing the app does not sign you out; use Sign out on shared devices.','If the connection is interrupted, use Try again when displayed. Save your draft before reloading an active report.']},
 {title:'Find a company and create a report',audience:'service',description:'Select the correct company or branch before starting service.',steps:['Administrators open Companies; technicians open Home. Search by company, location, code or phone.','Open the correct company or branch. In Companies, the page-plus icon creates a report and the pencil edits company details.','Choose CF103 for a service report or CF105 for a quality control report.','Complete the applicable fields, equipment details and service information.']},
 {title:'Save drafts, signatures and send reports',audience:'service',description:'Keep work in progress without sending an incomplete report.',steps:['Use Save Draft to save your work and reopen it later in History or Reports.','Add photographs or videos if needed. Allow uploads to complete before sending.','Customer signature and printed name are optional. On mobile, choose Capture signature, rotate horizontally, sign, clear to retry, then choose Done. Close without saving leaves the previous signature unchanged.','Review the report and choose Send only when the information is ready for submission.']},
 {title:'History, shared reports and amendments',audience:'service',description:'Review previous service work and follow the correction history.',steps:['History shows your own reports in Technician Mode. Select a company to consult its previous service history in read-only mode.','An administrator can review Reports. Use the share link only with the intended recipient.','If a submitted report needs correction, use the amendment workflow when available. Public shared reports show applicable corrections and their dates.']},
 {title:'Companies and branches',audience:'admin',description:'Manage the directory without changing past service records.',steps:['Use the directory filters and opening, create-report and pencil icons. Info pending means the company needs missing information completed.','Use Import / Review to review imported company records. Link the confirmed salesperson from Coffee Staff; the original imported name is retained.','Open Company Structure for an existing company to select its correct main company or convert a branch back to a main company. Confirm the change explicitly. Existing report links, codes and contact data remain intact.','Use Activity log to inspect recorded creation and amendments.']},
 {title:'Parts catalog',audience:'admin',description:'Manage the reference list, not physical inventory.',steps:['Search the parts catalog by code or description. Add or edit entries and use Duplicate to create a related part with a new code.','Hide parts that should not be selectable for new reports. Existing reports retain their original part information.','Delete is available only for parts not used in reports.']},
 {title:'Technician Guide',audience:'service',description:'Find operational knowledge and equipment instructions.',steps:['Open Technician Guide from the menu (Guide on mobile). Search the published articles.','Administrators use Add article or the pencil to create and update content. Select Publish for technicians only when the information is ready.','This library is maintained by Coffee Service operations staff. Platform Help explains the software itself.']},
 {title:'Coffee Staff and access log',audience:'admin',description:'Manage users, roles and review access activity.',steps:['Coffee Staff lists the registered staff and their roles. Use filters, edit and the active status as appropriate.','Authorized non-technical staff can read Access Log. It shows recorded sign-in activity and approximate connection location, not GPS tracking.','Use Technician Mode to inspect the technician interface from an administrator session without signing out. Your identity and permissions remain unchanged.']},
 {title:'Access Log',audience:'audit',description:'Review recorded staff authentication events.',steps:['Use the event, role and date filters to locate an access event.','Device and browser are estimates; map locations are approximate and may be unavailable. A failed event may identify the targeted account, not a verified person.']},
 {title:'Customize the administrator menu',audience:'super',description:'Change the shared navigation order as Super Admin.',steps:['Choose Edit menu in the desktop administrator sidebar.','Drag the handles or use the up and down arrows.','Choose Save to apply the shared menu order. Cancel discards your edits. Other administrators cannot change it.']},
 {title:'About & Support',description:'Contact the Super Admin when you need help with VFS Ops.',steps:['Select Contact Super Admin in the footer. Enter a subject and describe the problem or question.','The request includes your registered staff identity and section; no ticket account is required.','After the email is accepted, the screen confirms your request was sent. The Super Admin can reply to your registered email.']},
];
const applies=(t:Topic,role?:string)=>!t.audience||
 (t.audience==='service'&&['admin','super_admin','technician'].includes(role||''))||
 (t.audience==='admin'&&['admin','super_admin'].includes(role||''))||
 (t.audience==='super'&&role==='super_admin')||
 (t.audience==='audit'&&role==='sales_representative');
export default function PlatformHelpButton(){
 const role=useAuthStore(s=>s.userProfile?.role);
 const [open,setOpen]=useState(false),[query,setQuery]=useState('');
 const needle=query.trim().toLowerCase();
 const visible=topics.filter(topic=>applies(topic,role)&&(!needle||[topic.title,topic.description,...topic.steps].join(' ').toLowerCase().includes(needle)));
 return <>
  <button type="button" onClick={()=>{setOpen(true);setQuery('')}} title="Platform Help" aria-label="Platform Help" className="shrink-0 flex items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:text-primary-700 px-2 py-1.5 text-xs font-medium">
   <HelpCircle className="w-5 h-5"/><span className="hidden sm:inline">Help</span>
  </button>
  <Modal isOpen={open} onClose={()=>setOpen(false)} title="VFS Ops — Platform Help" size="xl">
   <div className="space-y-3">
    <p className="text-sm text-gray-600">Learn how to use the platform. For coffee equipment and operational procedures, see Technician Guide.</p>
    <div className="relative">
     <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400"/>
     <input aria-label="Search platform help" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search platform help…" className="w-full border border-gray-300 rounded-lg py-2 pl-9 pr-9 text-sm"/>
     {query&&<button type="button" onClick={()=>setQuery('')} aria-label="Clear help search" className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-500"><X className="w-4 h-4"/></button>}
    </div>
    {!visible.length&&<p className="text-sm text-gray-500">No matching topics.</p>}
    {visible.map(topic=><details key={topic.title} className="border border-gray-200 rounded-lg bg-white" open={needle?true:undefined}>
      <summary className="cursor-pointer p-3 text-sm font-semibold text-gray-800"><span>{topic.title}</span><p className="text-xs font-normal text-gray-500 mt-1">{topic.description}</p></summary>
      <ol className="px-8 pb-4 list-decimal space-y-2 text-sm text-gray-700 leading-relaxed">{topic.steps.map(step=><li key={step}>{step}</li>)}</ol>
    </details>)}
   </div>
  </Modal>
 </>;
}
