import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { withConnectionTimeout } from '@/utils/connectionTimeout';

export function useStaffProfile() {
  const { user, userProfile, setUserProfile }=useAuthStore();
  const [failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const profile=userProfile?.id===user?.id?userProfile:null;
  const userId=user?.id;
  useEffect(()=>{
    if(!userId || profile) return;
    let disposed=false;
    const controller=new AbortController();
    setFailed(false);
    void (async()=>{
      try {
        const {data,error}=await withConnectionTimeout(supabase.from('users').select('*').eq('id',userId).abortSignal(controller.signal).single());
        if(error || !data)throw error||new Error('Staff profile unavailable');
        if(!disposed && useAuthStore.getState().user?.id===userId)setUserProfile(data);
      } catch {
        if(!disposed)setFailed(true);
      } finally {controller.abort();}
    })();
    return ()=>{disposed=true;controller.abort();};
  },[userId,profile,setUserProfile,attempt]);
  useEffect(()=>{
    if(!failed)return;
    const resume=()=>{if(document.visibilityState==='visible')setAttempt(n=>n+1);};
    document.addEventListener('visibilitychange',resume);window.addEventListener('online',resume);
    return()=>{document.removeEventListener('visibilitychange',resume);window.removeEventListener('online',resume);};
  },[failed]);
  return {user,profile,failed,retry:()=>setAttempt(n=>n+1)};
}
