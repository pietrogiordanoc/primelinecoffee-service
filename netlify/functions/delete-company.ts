import { Handler } from '@netlify/functions';
export const handler: Handler = async event => {
  if (event.httpMethod !== 'POST') return {statusCode:405,body:JSON.stringify({error:'Method not allowed'})};
  const authorization=event.headers.authorization || event.headers.Authorization;
  if (!authorization || !/^Bearer [^\s]+$/.test(authorization)) return {statusCode:401,body:JSON.stringify({error:'Sign in again before deleting a company'})};
  try {
    const {company_id}=JSON.parse(event.body || '{}');
    const key=process.env.VITE_SUPABASE_ANON_KEY;
    const url=process.env.VITE_SUPABASE_URL;
    if (!key || !url) throw new Error('Company service unavailable');
    const response=await fetch(url+'/rest/v1/rpc/coffee_delete_company',{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:authorization,apikey:key},
      body:JSON.stringify({p_id:company_id})
    });
    if (!response.ok) return {statusCode:response.status,body:JSON.stringify({error:response.status===401||response.status===403?'Access denied':'Unable to delete company'})};
    return {statusCode:200,body:JSON.stringify({success:true})};
  } catch {
    return {statusCode:500,body:JSON.stringify({error:'Unable to delete company'})};
  }
};
