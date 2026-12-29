import {useState} from 'react';
import {Mail, CheckCircle2} from 'lucide-react';
import {useAuthStore} from '@/stores/authStore';
import {staffAuthHeaders} from '@/lib/staffAuth';
import Modal from './Modal';
import Button from './Button';

export default function SystemFooter({showContact=true,className=''}:{showContact?:boolean;className?:string}){
 const {user,userProfile}=useAuthStore();
 const canContact=showContact&&!!user&&!!userProfile&&userProfile.is_active;
 const [open,setOpen]=useState(false);
 const [subject,setSubject]=useState('');
 const [message,setMessage]=useState('');
 const [sending,setSending]=useState(false);
 const [sent,setSent]=useState(false);
 const [error,setError]=useState('');
 const show=()=>{setSent(false);setError('');setOpen(true)};
 const close=()=>{if(!sending)setOpen(false)};
 async function send(event:React.FormEvent){
  event.preventDefault();if(!canContact||sending)return;
  if(!subject.trim()||message.trim().length<5){setError('Enter a subject and a message.');return;}
  setSending(true);setError('');
  try{
   const page='/'+window.location.pathname.split('/').filter(Boolean).slice(0,2).join('/');
   const response=await fetch('/.netlify/functions/contact-super-admin',{method:'POST',headers:await staffAuthHeaders(),body:JSON.stringify({subject:subject.trim(),message:message.trim(),page})});
   const result=await response.json();
   if(!response.ok||result.sent!==true)throw new Error(result.error||'Unable to send your request.');
   setSent(true);setSubject('');setMessage('');
  }catch(e){setError(e instanceof Error?e.message:'Unable to send your request. Please try again.');}
  finally{setSending(false);}
 }
 return <footer className={`text-center text-[11px] leading-relaxed text-gray-500 px-4 py-3 ${className}`} aria-label="About Coffee Service">
   <div className="flex flex-wrap justify-center items-center gap-x-1.5 gap-y-0.5">
    {canContact?<button type="button" onClick={show} className="font-semibold tracking-wide text-gray-700 hover:text-primary-700 hover:underline">VFS Ops</button>:<span className="font-semibold tracking-wide text-gray-700">VFS Ops</span>}
    <span>· Vertical Field Service Operations Platform</span>
    <span className="whitespace-nowrap"> · © 2026 PRIME LINE</span>
   </div>
   {canContact&&<div className="flex flex-wrap justify-center items-center gap-x-2 gap-y-0.5 mt-0.5">
    <span>Designed &amp; developed by <a href="https://giordanotec.com/index.html" target="_blank" rel="noopener noreferrer" className="text-gray-700 hover:text-primary-700 hover:underline">Pietro Giordano</a></span>
    <button type="button" onClick={show} className="inline-flex items-center gap-1 text-primary-700 hover:underline"><Mail className="w-3 h-3" aria-hidden="true"/>Contact Super Admin</button>
   </div>}
   {canContact&&<Modal isOpen={open} onClose={close} title="About & Support" size="md">
    <div className="text-left space-y-4">
     <div className="border-b border-gray-200 pb-3">
      <p className="text-xl font-semibold text-primary-700">VFS Ops</p>
      <p className="text-sm text-gray-600">Vertical Field Service Operations Platform</p>
      <p className="text-xs text-gray-500 mt-1">© 2026 PRIME LINE · Designed &amp; developed by <a href="https://giordanotec.com/index.html" target="_blank" rel="noopener noreferrer" className="text-primary-700 hover:underline">Pietro Giordano</a></p>
      <p className="text-sm font-medium mt-2">Super Admin: Pietro Giordano</p>
     </div>
     {sent?<div role="status" className="p-4 rounded-lg bg-green-50 text-green-800 text-sm">
      <CheckCircle2 className="w-6 h-6 inline mr-2"/>Your request has been sent. The Super Admin will contact you using your registered email.
      <div className="flex justify-end mt-3"><Button onClick={close}>Close</Button></div>
     </div>:<form onSubmit={send} className="space-y-3">
       <p className="text-sm text-gray-600">Send a question or describe a problem. Your registered staff identity will be included automatically.</p>
       <div className="rounded-lg bg-gray-50 border border-gray-200 p-2 text-xs"><strong>{userProfile.full_name}</strong> · {userProfile.email}</div>
       <label className="block text-sm font-medium">Subject<input required maxLength={100} value={subject} onChange={e=>setSubject(e.target.value)} className="block mt-1 w-full rounded-lg border border-gray-300 p-2 text-sm"/></label>
       <label className="block text-sm font-medium">Message<textarea required minLength={5} maxLength={3000} rows={5} value={message} onChange={e=>setMessage(e.target.value)} className="block mt-1 w-full rounded-lg border border-gray-300 p-2 text-sm" placeholder="How can we help?"/></label>
       {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
       <div className="flex justify-end gap-2"><Button type="button" variant="secondary" disabled={sending} onClick={close}>Cancel</Button><Button type="submit" loading={sending}>Send request</Button></div>
     </form>}
    </div>
   </Modal>}
 </footer>
}
