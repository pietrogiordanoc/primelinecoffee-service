import type { Handler, HandlerEvent } from '@netlify/functions';
import { Resend } from 'resend';
import { createClient } from '@supabase/supabase-js';
import WebSocket from 'ws';
import { requireStaff, AccessError } from './_shared/staff-authorization';

const headers={'Content-Type':'application/json','Cache-Control':'no-store'};
const output=(statusCode:number,body:Record<string,unknown>)=>({statusCode,headers,body:JSON.stringify(body)});
const allowedRoles=['super_admin','admin','technician','sales_representative'];
const submitted=new Map<string,number>();
const emailPattern=/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/;
const oneLine=(value:unknown,max:number)=>typeof value==='string'?value.trim().replace(/[\x00-\x1f\x7f]+/g,' ').slice(0,max):'';
export function parseSupportRequest(body:string){
 const input=JSON.parse(body);
 const subject=oneLine(input?.subject,100);
 const message=typeof input?.message==='string'?input.message.trim():'';
 const page=oneLine(input?.page,100);
 if(!subject||message.length<5||message.length>3000)throw new AccessError(400,'Enter a subject and a message (5–3000 characters).');
 return {subject,message,page:/^\/(admin|technician|staff)(\/[a-z-]+)?$/i.test(page)?page:'Coffee Service'};
}
export const handler:Handler=async(event:HandlerEvent)=>{
 if(event.httpMethod!=='POST')return output(405,{error:'Method not allowed'});
 if((event.body||'').length>18000)return output(400,{error:'Message is too long.'});
 try{
  const actor=await requireStaff(event,allowedRoles);
  const input=parseSupportRequest(event.body||'{}');
  const now=Date.now();
  // Small per-instance throttle and submit lock. Only verified staff can use this fixed recipient.
  for(const [id,at] of submitted)if(now-at>60000)submitted.delete(id);
  if(submitted.has(actor.id))return output(429,{error:'Please wait a minute before sending another request.'});
  submitted.set(actor.id,now);
  try{
   const url=process.env.VITE_SUPABASE_URL, key=process.env.SUPABASE_SERVICE_ROLE_KEY, resendKey=process.env.RESEND_API_KEY;
   const supportInbox=oneLine(process.env.COFFEE_SUPPORT_EMAIL,254);
   if(!url||!key||!resendKey||!emailPattern.test(supportInbox))throw new Error('Support unavailable');
   const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},realtime:{transport:WebSocket as any}});
   const [{data:profile,error:profileError},{data:settings,error:settingsError}]=await Promise.all([
    client.from('users').select('full_name').eq('id',actor.id).single(),
    client.from('system_settings').select('email_sender_name,email_sender_email').limit(1).maybeSingle(),
   ]);
   if(profileError||settingsError||!profile||!settings)throw new Error('Support unavailable');
   const senderEmail=oneLine(settings.email_sender_email,254);
   const senderName=oneLine(settings.email_sender_name||'Prime Line Coffee Service',100).replace(/[<>]/g,'');
   const actorEmail=oneLine(actor.email,254);
   if(!emailPattern.test(senderEmail)||!emailPattern.test(actorEmail))throw new Error('Support unavailable');
   const text=['Prime Line Coffee Service / VFS Ops','Staff support request','',
     'From: '+oneLine(profile.full_name,150),'Registered email: '+actorEmail,'Role: '+actor.role,
     'Section: '+input.page,'Received (UTC): '+new Date(now).toISOString(),'',
     'Subject: '+input.subject,'',input.message].join('\n');
   const resend=new Resend(resendKey);
   const {data,error}=await resend.emails.send({from:`${senderName} <${senderEmail}>`,to:[supportInbox],replyTo:actorEmail,
     subject:'Coffee Service support: '+input.subject,text});
   if(error||!data?.id)throw new Error('Support email unavailable');
   return output(200,{sent:true});
  }catch{submitted.delete(actor.id);return output(503,{error:'Could not send your request. Please try again.'});}
 }catch(error){
  if(error instanceof AccessError)return output(error.statusCode,{error:error.message});
  return output(400,{error:'Invalid request.'});
 }
};
