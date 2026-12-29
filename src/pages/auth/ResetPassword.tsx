import {useEffect,useRef,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {Eye,EyeOff,KeyRound,CheckCircle2} from 'lucide-react';
import {supabase} from '@/lib/supabase';
import {useAuthStore} from '@/stores/authStore';

const parseToken=()=>new URLSearchParams(window.location.hash.slice(1)).get('recovery_token')||'';
const tokenPattern=/^[A-Za-z0-9_-]{20,512}$/;
export default function ResetPassword(){
 const navigate=useNavigate();
 const [token,setToken]=useState(parseToken);
 const [password,setPassword]=useState('');
 const [confirm,setConfirm]=useState('');
 const [showPassword,setShowPassword]=useState(false);
 const [loading,setLoading]=useState(false);
 const [completed,setCompleted]=useState(false);
 const [error,setError]=useState('');
 const submitting=useRef(false);
 useEffect(()=>{
  // Fragment contains the secret but is never transmitted in an HTTP URL.
  // Remove it immediately; the value stays only in this page's memory.
  if(window.location.hash) window.history.replaceState(window.history.state,'',window.location.pathname+window.location.search);
 },[]);
 async function reset(event:React.FormEvent){
  event.preventDefault();if(submitting.current)return;
  if(password.length<12 || password.length>128 || /^\s+$/.test(password)){setError('Choose a password with at least 12 characters (maximum 128).');return;}
  if(password!==confirm){setError('Passwords do not match.');return;}
  submitting.current=true;setLoading(true);setError('');
  try{
   const result=await fetch('/.netlify/functions/password-recovery',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'reset',token,password})});
   const data=await result.json();
   if(!result.ok || !data.success) throw new Error('This password reset link is invalid, expired or no longer available. Request a new link.');
   setPassword('');setConfirm('');setToken('');setCompleted(true);
   // Password change revoked the recovered account's refresh sessions. Do not retain
   // the old copy in the current browser when it belongs to that same account.
   try {
    const {data:{session}}=await supabase.auth.getSession();
    if(session?.user.id===data.accountId){await supabase.auth.signOut({scope:'local'});useAuthStore.getState().logout();}
   }catch{/* Recovery succeeded on the server; do not mask it with local cleanup. */}
  }catch{setError('This password reset link is invalid, expired or no longer available. Request a new link.');setPassword('');setConfirm('');setToken('');}
  finally{submitting.current=false;setLoading(false);}
 }
 async function signIn(){
  // User chose to sign in again; discard the current browser session if one exists.
  try {await supabase.auth.signOut({scope:'local'});} catch{}
  useAuthStore.getState().logout();navigate('/login',{replace:true});
 }
 return <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 px-4">
  <div className="w-full max-w-md bg-white rounded-2xl shadow-xl p-8">
   <div className="text-center mb-7">
    <img src="/logo.png" alt="Prime Line" className="h-16 max-w-full object-contain mx-auto mb-4" />
    {completed?<CheckCircle2 className="w-12 h-12 text-green-600 mx-auto mb-3"/>:<KeyRound className="w-10 h-10 text-primary-600 mx-auto mb-3"/>}
    <h1 className="text-2xl font-bold text-gray-900">{completed?'Password updated':'Reset your password'}</h1>
    <p className="text-gray-600 text-sm mt-2">Prime Line Coffee Service</p>
   </div>
   {completed?<div className="space-y-5 text-center">
    <p role="status" className="text-sm text-gray-700">Your password has been updated. Sign in with your new password.</p>
    <button type="button" onClick={signIn} className="w-full bg-primary-600 hover:bg-primary-700 text-white font-medium py-3 px-4 rounded-lg">Sign In</button>
   </div>:<form onSubmit={reset} className="space-y-5">
    {error && <div role="alert" className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">{error}</div>}
    {!tokenPattern.test(token)?<div className="space-y-4">
     {!error&&<p className="text-sm text-gray-700 text-center">This reset link is missing or invalid. Please request a new link from the sign-in screen.</p>}
     <button type="button" onClick={signIn} className="w-full bg-primary-600 hover:bg-primary-700 text-white font-medium py-3 px-4 rounded-lg">Back to Sign In</button>
    </div>:<>
     <p className="text-sm text-gray-600 text-center">Choose a new password with at least 12 characters.</p>
     <label htmlFor="new-password" className="block text-sm font-medium text-gray-700">New password
      <div className="relative mt-2">
       <input value={password} id="new-password" autoComplete="new-password" required minLength={12} maxLength={128} type={showPassword?'text':'password'} onChange={e=>setPassword(e.target.value)} className="w-full px-4 py-3 pr-12 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"/>
       <button type="button" aria-label={showPassword?'Hide password':'Show password'} onClick={()=>setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500">{showPassword?<EyeOff className="w-5 h-5"/>:<Eye className="w-5 h-5"/>}</button>
      </div>
     </label>
     <label htmlFor="confirm-password" className="block text-sm font-medium text-gray-700">Confirm password
      <input value={confirm} id="confirm-password" autoComplete="new-password" required maxLength={128} type={showPassword?'text':'password'} onChange={e=>setConfirm(e.target.value)} className="mt-2 w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"/>
     </label>
     <button type="submit" disabled={loading} className="w-full bg-primary-600 hover:bg-primary-700 text-white font-medium py-3 px-4 rounded-lg disabled:opacity-50">{loading?'Updating…':'Update Password'}</button>
     <button type="button" onClick={()=>navigate('/login',{replace:true})} className="w-full text-primary-700 hover:underline text-sm font-medium">Cancel</button>
    </>}
   </form>}
  </div>
 </div>;
}
