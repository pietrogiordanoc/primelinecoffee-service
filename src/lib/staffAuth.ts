import { supabase } from './supabase';
export async function staffAuthHeaders() {
  const {data:{session}}=await supabase.auth.getSession();
  if(!session?.access_token) throw new Error('Please sign in again');
  return {'Content-Type':'application/json',Authorization:'Bearer '+session.access_token};
}
