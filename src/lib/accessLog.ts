import {supabase} from './supabase';
import {clearEmailCodeSession} from '@/utils/emailCodeSession';
import type {UserRole} from '@/types';
export function staffLanding(role:UserRole|undefined){
 return role==='technician'?'/technician':role==='sales_representative'?'/staff/access-log':role==='admin'||role==='super_admin'?'/admin':'/login';
}
export async function loggedStaffSignOut(expired=false){
 try{
  const {data:{session}}=await supabase.auth.getSession();
  if(session?.access_token){
   // A slow or unavailable audit service must not prevent a normal sign-out.
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),3500);
   try{await fetch('/.netlify/functions/staff-access',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({action:expired?'expiry':'logout'}),signal:controller.signal});}
   finally{clearTimeout(timer);}
  }
 }catch{}
 finally{
  clearEmailCodeSession();
  await supabase.auth.signOut({scope:expired?'local':'global'}).catch(()=>{});
 }
}
