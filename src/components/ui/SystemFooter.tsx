import {Mail} from 'lucide-react';
import {useAuthStore} from '@/stores/authStore';
import {openSupportAssistant} from './SupportAssistant';

export default function SystemFooter({showContact=true,className=''}:{showContact?:boolean;className?:string}){
 const {user,userProfile}=useAuthStore();
 const canContact=showContact&&!!user&&!!userProfile&&userProfile.is_active;
 return <footer className={`text-center text-[11px] leading-relaxed text-gray-500 px-4 py-3 ${className}`} aria-label="About Coffee Service">
   <div className="flex flex-wrap justify-center items-center gap-x-1.5 gap-y-0.5">
    {canContact?<button type="button" onClick={openSupportAssistant} className="font-semibold tracking-wide text-gray-700 hover:text-primary-700 hover:underline">VFS Ops</button>:<span className="font-semibold tracking-wide text-gray-700">VFS Ops</span>}
    <span>· Vertical Field Service Operations Platform</span>
    <span className="whitespace-nowrap"> · © 2026 PRIME LINE</span>
   </div>
   {canContact&&<div className="flex flex-wrap justify-center items-center gap-x-2 gap-y-0.5 mt-0.5">
    <span>Designed &amp; developed by <a href="https://giordanotec.com/index.html" target="_blank" rel="noopener noreferrer" className="text-gray-700 hover:text-primary-700 hover:underline">Pietro Giordano</a></span>
    <button type="button" onClick={openSupportAssistant} className="inline-flex items-center gap-1 text-primary-700 hover:underline"><Mail className="w-3 h-3" aria-hidden="true"/>Contact Super Admin</button>
   </div>}
 </footer>
}
