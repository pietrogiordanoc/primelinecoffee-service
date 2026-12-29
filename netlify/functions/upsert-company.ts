import { Handler } from '@netlify/functions';
export const handler: Handler = async event => {
  if (event.httpMethod !== 'POST') return { statusCode:405, body:JSON.stringify({error:'Method not allowed'}) };
  const authorization=event.headers.authorization || event.headers.Authorization;
  if (!authorization || !/^Bearer [^\s]+$/.test(authorization)) return {statusCode:401,body:JSON.stringify({error:'Sign in again before saving a company'})};
  try {
    const data=JSON.parse(event.body || '{}');
    const key=process.env.VITE_SUPABASE_ANON_KEY;
    const url=process.env.VITE_SUPABASE_URL;
    if (!key || !url) throw new Error('Company service unavailable');
    const response=await fetch(url+'/rest/v1/rpc/coffee_save_company',{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:authorization,apikey:key},
      body:JSON.stringify({p_data:data})
    });
    const result=await response.json();
    if (!response.ok) return {statusCode:response.status,body:JSON.stringify({error:response.status===401||response.status===403?'Access denied':result.message||'Unable to save company'})};
    return {statusCode:200,body:JSON.stringify({success:true,id:result})};
  } catch {
    return {statusCode:500,body:JSON.stringify({error:'Unable to save company'})};
  }
};
