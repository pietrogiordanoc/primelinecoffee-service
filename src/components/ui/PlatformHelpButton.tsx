import {useState} from 'react';
import {Search, X, ChevronRight} from 'lucide-react';
import {useLocation} from 'react-router-dom';
import {createPortal} from 'react-dom';
import {platformHelpContext} from '@/utils/platformHelpContext';
import {useAuthStore} from '@/stores/authStore';
import Modal from './Modal';
import {adminViewRole} from '@/utils/adminView';

type Topic={id:string;title:string;description:string;steps:string[];audience?:'service'|'admin'|'super'|'audit'};
const topics:Topic[]=[
 {id:'signin',title:'Sign in and stay connected',description:'Access VFS Ops with your authorized staff email.',steps:['Enter your staff email and choose Send Sign-in Code.','Enter the six-digit code from your email within ten minutes.','The email-code session lasts up to 24 hours. Closing the app does not sign you out; use Sign out on shared devices.','If the connection is interrupted, use Try again when displayed. Save your draft before reloading an active report.']},
 {id:'create',title:'Find a company and create a report',audience:'service',description:'Select the correct company or branch before starting service.',steps:['Administrators open Companies; technicians open Home. Search by company, location, code or phone.','Open the correct company or branch. In Companies, the page-plus icon creates a report and the pencil edits company details.','Choose CF103 for a service report or CF105 for a quality control report.','Complete the applicable fields, equipment details and service information.']},
 {id:'draft',title:'Save drafts, signatures and send reports',audience:'service',description:'Keep work in progress without sending an incomplete report.',steps:['Use Save Draft to save your work and reopen it later in History or Reports.','Add photographs or videos if needed. Allow uploads to complete before sending.','Customer signature and printed name are optional. On mobile, choose Capture signature, sign with your finger, clear to retry, then choose Done. Close without saving leaves the previous signature unchanged.','Review the report and choose Send only when the information is ready for submission.']},
 {id:'history',title:'History, shared reports and amendments',audience:'service',description:'Review previous service work and follow the correction history.',steps:['History shows your own reports in Technician Mode. Select a company to consult its previous service history in read-only mode.','An administrator can review Reports. Use the share link only with the intended recipient.','If a submitted report needs correction, use the amendment workflow when available. Public shared reports show applicable corrections and their dates.']},
 {id:'companies',title:'Companies and branches',audience:'admin',description:'Manage the directory without changing past service records.',steps:['Use the directory filters and opening, create-report and pencil icons. Info pending means the company needs missing information completed.','Use Import / Review to review imported company records. Link the confirmed salesperson from Coffee Staff; the original imported name is retained.','Open Company Structure for an existing company to select its correct main company or convert a branch back to a main company. Confirm the change explicitly. Existing report links, codes and contact data remain intact.','Use Activity log to inspect recorded creation and amendments.']},
 {id:'parts',title:'Parts catalog',audience:'admin',description:'Manage the reference list, not physical inventory.',steps:['Search the parts catalog by code or description. Add or edit entries and use Duplicate to create a related part with a new code.','Hide parts that should not be selectable for new reports. Existing reports retain their original part information.','Delete is available only for parts not used in reports.']},
 {id:'guide',title:'Technician Guide',audience:'service',description:'Find operational knowledge and equipment instructions.',steps:['Open Technician Guide from the menu (Guide on mobile). Search the published articles.','Administrators use Add article or the pencil to create and update content. Select Publish for technicians only when the information is ready.','This library is maintained by Coffee Service operations staff. Platform Help explains the software itself.']},
 {id:'coffee-staff',title:'Coffee Staff',audience:'admin',description:'Manage users, roles and review access activity.',steps:['Coffee Staff lists the registered staff and their roles. Use filters, edit and the active status as appropriate.','Authorized non-technical staff can read Access Log. It shows recorded sign-in activity and approximate connection location, not GPS tracking.','Use Technician Mode to inspect the technician interface from an administrator session without signing out. Your identity and permissions remain unchanged.']},
 {id:'access',title:'Access Log',audience:'audit',description:'Review recorded staff authentication events.',steps:['Use the event, role and date filters to locate an access event.','Device and browser are estimates; map locations are approximate and may be unavailable. A failed event may identify the targeted account, not a verified person.']},
 {id:'menu',title:'Customize the administrator menu',audience:'super',description:'Change the shared navigation order as Super Admin.',steps:['Choose Edit menu in the desktop administrator sidebar.','Drag the handles or use the up and down arrows.','Choose Save to apply the shared menu order. The first item becomes the administrator landing page at sign-in. Cancel discards your edits. Other administrators cannot change it.','Use View as Admin to inspect the regular administrator interface. Return to Super Admin restores your original view. Your authenticated identity does not change.']},
 {id:'dashboard',title:'Dashboard',audience:'admin',description:'Overview of technical service operations.',steps:['Review the current report counts and staff activity summaries.','Use Companies to begin a report or maintain the directory.','Open Reports to inspect service reports, and Storage to review attachments. Counts reflect the reports currently recorded by the system.']},
 {id:'forms',title:'Forms',audience:'super',description:'Review the reference for CF103 and CF105.',steps:['Open the form reference to understand each available service document.','CF103 is used for technical service reports. CF105 records quality-control checks.','To create a service, select the company in Companies and choose the form.']},
 {id:'trash',title:'Trash',audience:'admin',description:'Review removed reports before recovery or permanent deletion.',steps:['Use the list to locate deleted reports.','Choose Restore to return a report to the normal list when appropriate.','Delete Forever is irreversible. Confirm only after verifying that the record is no longer needed.']},
 {id:'storage',title:'Storage',audience:'admin',description:'Monitor report attachments and storage usage.',steps:['Review Report Attachment Storage and Storage Forecast.','Storage by Technician summarizes linked photos and videos.','Use System Settings to review storage limits and media quality settings. Do not remove attachments merely to lower the count without checking whether they are needed.']},
 {id:'settings',title:'System Settings',audience:'admin',description:'Configure application, notification and storage behavior.',steps:['Review Email Notifications and the sender information. Notification settings determine which recipients receive report and company alerts.','Use Company Information and Report Settings to maintain the application defaults.','Staff Access and Storage Settings control available functions and attachment limits. Save changes deliberately; these settings affect other staff.']},
 {id:'staff-directory',title:'Staff directory',audience:'service',description:'Find other Coffee Service staff when directory access is enabled.',steps:['Use Staff in Technician Mode to view available staff contacts.','Check the name and role before contacting a colleague.','The directory is only available as permitted by the application settings. Administrators maintain records in Coffee Staff.']},
 {id:'tech-mode',title:'Technician Mode',audience:'admin',description:'Open the technician workspace without changing accounts.',steps:['Choose Technician Mode from the administrative menu.','Your current signed-in identity remains unchanged. This is not a separate technician account.','Use Back to Admin to return without requesting a new sign-in code.']},
 {id:'support',title:'About & Support',description:'Contact the Super Admin when you need help with VFS Ops.',steps:['Open the floating Support button at the bottom right. Enter a subject and describe the problem or question.','Signed-in staff use their registered identity. Guests can enter their name and reply email without signing in.','After the email is accepted, the screen confirms your request was sent. The Super Admin can reply to your email.']},
];
const applies=(t:Topic,role?:string)=>!t.audience||
 (t.audience==='service'&&['admin','super_admin','technician'].includes(role||''))||
 (t.audience==='admin'&&['admin','super_admin'].includes(role||''))||
 (t.audience==='super'&&role==='super_admin')||
 (t.audience==='audit'&&['sales_representative','admin','super_admin'].includes(role||''));
export default function PlatformHelpButton(){
 const role=useAuthStore(s=>adminViewRole(s.userProfile?.role,s.viewAsAdmin));
 const {pathname}=useLocation();
 const [open,setOpen]=useState(false),[query,setQuery]=useState(''),[selected,setSelected]=useState('');
 const contextual=topics.find(topic=>topic.id===platformHelpContext(pathname)&&applies(topic,role));
 const needle=query.trim().toLowerCase();
 const visible=topics.filter(topic=>applies(topic,role)&&(!needle||[topic.title,topic.description,...topic.steps].join(' ').toLowerCase().includes(needle)));
 const active=visible.find(topic=>topic.id===selected)||visible[0];
 function show(){setQuery('');setSelected(contextual?.id||'signin');setOpen(true);}
 return <>
  <button type="button" onClick={show} title="Contextual Help" aria-label="Contextual Help" className="shrink-0 flex items-center justify-center w-7 h-7 rounded-full hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">
   {/* Solid blue speech bubble with high-contrast question mark. */}
   <svg viewBox="0 0 32 32" width="25" height="25" aria-hidden="true">
    <path d="M16 1.7C23.8 1.7 30.1 8 30.1 15.8S23.8 29.8 16 29.8c-1.6 0-3.1-.3-4.5-.8L5.1 31l-1-6.8A14 14 0 0 1 16 1.7Z" fill="#2667b1" stroke="#1b355e" strokeWidth="1.1" strokeLinejoin="round"/>
    <path d="M11 11.6a5.1 5.1 0 1 1 7.5 4.5c-1.8 1-2.4 2-2.4 3.9" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round"/><circle cx="16.1" cy="24" r="1.6" fill="#fff"/>
   </svg>
  </button>
  {open&&createPortal(<Modal isOpen onClose={()=>setOpen(false)} title="VFS Ops — Platform Help" size="wide">
   <div className="grid grid-cols-1 lg:grid-cols-[minmax(13rem,1fr)_minmax(0,2fr)] gap-5">
    <aside className="min-w-0 space-y-3">
     <div className="relative">
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400"/>
      <input aria-label="Search platform help" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search platform help…" className="w-full border border-gray-300 rounded-lg py-2 pl-9 pr-9 text-sm"/>
      {query&&<button type="button" onClick={()=>setQuery('')} aria-label="Clear help search" className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-500"><X className="w-4 h-4"/></button>}
     </div>
     <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">All topics</p>
     <nav aria-label="Platform help topics" className="space-y-0.5">
      {visible.map(topic=><button type="button" key={topic.id} onClick={()=>setSelected(topic.id)} aria-current={active?.id===topic.id?'true':undefined} className={`w-full flex items-center gap-2 text-left text-xs sm:text-sm rounded-lg px-2.5 py-2 ${active?.id===topic.id?'bg-blue-50 text-blue-800 font-semibold':'text-gray-700 hover:bg-gray-50'}`}><span className="flex-1">{topic.title}</span><ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true"/></button>)}
     </nav>
    </aside>
    <section className="min-w-0 lg:pl-5 lg:border-l border-gray-200" aria-label="Selected help topic">
     {active?<div className="space-y-4 rounded-lg border border-amber-200 bg-[#fffbe3] p-4 sm:p-5">
      {active.id===contextual?.id&&<span className="inline-flex items-center bg-blue-50 text-blue-800 rounded-full px-2.5 py-1 text-xs font-medium">Help for this screen</span>}
      <h3 className="text-xl font-semibold text-gray-900">{active.title}</h3>
      <p className="text-sm text-gray-600">{active.description}</p>
      <ol className="list-decimal pl-5 space-y-3 text-sm text-gray-700 leading-relaxed">{active.steps.map(step=><li key={step}>{step}</li>)}</ol>
      <p className="border-t border-amber-200 pt-3 text-xs text-gray-600">Platform Help explains VFS Ops. For coffee equipment and operational procedures, see Technician Guide.</p>
     </div>:<p className="text-sm text-gray-500">No matching topics.</p>}
    </section>
   </div>
  </Modal>,document.body)}
 </>;
}
