import { supabase } from '@/lib/supabase';
export async function companyAuthHeaders() {
  const { data: { session }, error }=await supabase.auth.getSession();
  if (error || !session?.access_token) throw new Error('Sign in again before making changes.');
  return {'Content-Type':'application/json',Authorization:'Bearer '+session.access_token};
}
