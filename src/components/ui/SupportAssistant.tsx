import {useEffect,useRef,useState} from 'react';
import {useLocation} from 'react-router-dom';
import {MessageCircle, X, CheckCircle2, Send} from 'lucide-react';
import {useAuthStore} from '@/stores/authStore';
import {staffAuthHeaders} from '@/lib/staffAuth';
import {platformHelpContext} from '@/utils/platformHelpContext';
import Button from './Button';

export const openSupportAssistant=()=>window.dispatchEvent(new Event('coffee-open-support'));

export default function SupportAssistant(){
 const {pathname}=useLocation();
 const profile=useAuthStore(s=>s.userProfile);
 const user=useAuthStore(s=>s.user);
 const [open,setOpen]=useState(false),[guest,setGuest]=useState(false);
 const [name,setName]=useState(''),[email,setEmail]=useState(''),[subject,setSubject]=useState(''),[message,setMessage]=useState(''),[website,setWebsite]=useState('');
 const [sending,setSending]=useState(false),[sent,setSent]=useState(false),[error,setError]=useState('');
 const verified=!!user&&!!profile?.is_active&&profile.id===user.id&&!guest;
 const panel=useRef<HTMLDialogElement>(null),launcher=useRef<HTMLButtonElement>(null),busy=useRef(false);
 const hasNav=/^\/(admin|technician)(\/|$)/.test(pathname);
 const isReport=/\/(?:report|reports)\/[^/]+/.test(pathname);
 const offset=isReport?'bottom-[calc(9rem+env(safe-area-inset-bottom,0px))]':hasNav?'bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] lg:bottom-5':'bottom-[calc(1rem+env(safe-area-inset-bottom,0px))]';
 function show(){setGuest(false);setError('');setSent(false);setOpen(true);}
 function close(){if(!busy.current)setOpen(false);}
 useEffect(()=>{window.addEventListener('coffee-open-support',show);return()=>window.removeEventListener('coffee-open-support',show);},[]);
 useEffect(()=>{
  if(open&&!panel.current?.open)panel.current?.showModal();
  else if(!open&&panel.current?.open){panel.current.close();launcher.current?.focus();}
 },[open]);
 async function send(event:React.FormEvent){
  event.preventDefault();if(busy.current)return;
  if(!subject.trim()||message.trim().length<5||(!verified&&(!name.trim()||!email.trim()))){setError('Please complete all fields.');return;}
  busy.current=true;setSending(true);setError('');
  try{
   const headers=verified?await staffAuthHeaders():{'Content-Type':'application/json'};
   const response=await fetch('/.netlify/functions/contact-super-admin',{method:'POST',headers,body:JSON.stringify({
    subject:subject.trim(),message:message.trim(),section:platformHelpContext(pathname),
    ...(verified?{}:{guest:true,name:name.trim(),email:email.trim(),website})
   })});
   const result=await response.json();
   if(!response.ok||result.sent!==true)throw new Error(result.error||'Unable to send your message. Please try again.');
   setSent(true);setName('');setEmail('');setSubject('');setMessage('');setWebsite('');
  }catch(e){setError(e instanceof Error?e.message:'Unable to send your message. Please try again.');}
  finally{busy.current=false;setSending(false);}
 }
 return <>
  <button ref={launcher} type="button" aria-label="Contact support" aria-haspopup="dialog" aria-expanded={open} onClick={show}
   className={`fixed ${offset} right-[calc(0.75rem+env(safe-area-inset-right,0px))] z-20 flex h-12 items-center justify-center gap-2 rounded-full bg-primary-700 px-3 text-white shadow-lg ring-1 ring-white/60 hover:bg-primary-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600`}>
   <MessageCircle className="w-6 h-6" aria-hidden="true"/><span className="hidden sm:inline text-sm font-semibold">Support</span>
  </button>
  <dialog ref={panel} aria-labelledby="coffee-support-title" onCancel={e=>{e.preventDefault();close();}}
   className="fixed inset-auto bottom-[max(0.75rem,env(safe-area-inset-bottom))] right-[max(0.75rem,env(safe-area-inset-right))] m-0 w-[calc(100%_-_1.5rem)] max-w-[25rem] max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-2xl bg-white text-gray-900 shadow-2xl backdrop:bg-gray-900/25">
   <header className="flex items-center justify-between bg-primary-700 text-white px-4 py-3 rounded-t-2xl">
    <div className="flex items-center gap-2"><MessageCircle className="w-5 h-5" aria-hidden="true"/><h2 id="coffee-support-title" className="font-semibold">Coffee Service Support</h2></div>
    <button type="button" aria-label="Close support" disabled={sending} onClick={close} className="rounded-full p-2 hover:bg-white/20 disabled:opacity-50"><X className="w-5 h-5"/></button>
   </header>
   <div className="p-4 sm:p-5">
   {sent?<div role="status" className="space-y-3">
    <div className="flex gap-2 items-center text-green-700"><CheckCircle2 className="w-7 h-7 shrink-0"/><h3 className="text-lg font-semibold">Message sent!</h3></div>
    <p className="text-sm text-gray-700">Thank you for reaching out. Your message has been sent to the Super Admin, who will contact you by email.</p>
    <Button fullWidth onClick={close}>Close</Button>
   </div>:<form onSubmit={send} className="space-y-3">
    <p className="text-sm text-gray-600">Need help? Send a message directly to the Super Admin. We’ll get back to you by email.</p>
    {verified?<div className="rounded-lg bg-gray-50 border p-2 text-sm break-words"><strong>{profile.full_name}</strong><br/>{profile.email}</div>:<>
     <label className="block text-sm font-medium">Name<input autoComplete="name" required maxLength={150} value={name} onChange={e=>setName(e.target.value)} className="mt-1 block w-full rounded-lg border p-2 text-base" /></label>
     <label className="block text-sm font-medium">Email<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} className="mt-1 block w-full rounded-lg border p-2 text-base"/></label>
     <div hidden aria-hidden="true"><label>Website<input tabIndex={-1} autoComplete="off" value={website} onChange={e=>setWebsite(e.target.value)}/></label></div>
    </>}
    <label className="block text-sm font-medium">Subject<input required maxLength={100} value={subject} onChange={e=>setSubject(e.target.value)} className="mt-1 block w-full rounded-lg border p-2 text-base"/></label>
    <label className="block text-sm font-medium">Message<textarea required minLength={5} maxLength={3000} rows={4} value={message} onChange={e=>setMessage(e.target.value)} placeholder="How can we help?" className="mt-1 block w-full rounded-lg border p-2 text-base"/></label>
    <p className="text-xs text-gray-500">Please do not include passwords, sign-in codes or confidential customer data.</p>
    {error&&<div role="alert" className="text-sm text-red-700">{error}{verified&&<button type="button" className="block mt-2 underline" onClick={()=>{setName(profile.full_name);setEmail(profile.email);setGuest(true);setError('');}}>Send as a guest instead</button>}</div>}
    <Button type="submit" fullWidth loading={sending}><Send className="w-4 h-4 mr-2" aria-hidden="true"/>Send message</Button>
   </form>}
   </div>
  </dialog>
 </>;
}
