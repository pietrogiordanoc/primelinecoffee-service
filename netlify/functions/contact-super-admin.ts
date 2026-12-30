import type { Handler, HandlerEvent } from '@netlify/functions';
import { Resend } from 'resend';
import { createClient } from '@supabase/supabase-js';
import WebSocket from 'ws';
import { isIP } from 'node:net';
import { hashAccess } from './_shared/access-log';
import { requireStaff, AccessError } from './_shared/staff-authorization';

const headers={'Content-Type':'application/json','Cache-Control':'no-store'};
const output=(statusCode:number,body:Record<string,unknown>)=>({statusCode,headers,body:JSON.stringify(body)});
const allowedRoles=['super_admin','admin','technician','sales_representative'];
const submitted=new Map<string,number>();
const emailPattern=/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/;
const oneLine=(value:unknown,max:number)=>typeof value==='string'?value.trim().replace(/[\x00-\x1f\x7f]+/g,' ').slice(0,max):'';
const sections=new Set(['signin','create','draft','history','companies','parts','guide','coffee-staff','access','menu','dashboard','forms','trash','storage','settings','staff-directory','tech-mode','support']);
export function parseSupportRequest(body:string){
 const input=JSON.parse(body);
 const subject=oneLine(input?.subject,100);
 const message=typeof input?.message==='string'?input.message.trim():'';
 const page=oneLine(input?.page,100);
 const section=oneLine(input?.section,40);
 if(!subject||message.length<5||message.length>3000)throw new AccessError(400,'Enter a subject and a message (5–3000 characters).');
 return {subject,message,page:sections.has(section)?section:/^\/(admin|technician|staff)(\/[a-z-]+)?$/i.test(page)?page:'Coffee Service'};
}
export const handler:Handler=async(event:HandlerEvent)=>{
 if(event.httpMethod!=='POST')return output(405,{error:'Method not allowed'});
 if((event.body||'').length>18000)return output(400,{error:'Message is too long.'});
 try{
  const body=JSON.parse(event.body||'{}');
  const guest=body?.guest===true;
  // Guests must explicitly submit the public form. A supplied staff token is never silently downgraded.
  if(guest){
   const origin=event.headers.origin||event.headers.Origin;
   if(origin&&!/^https:\/\/(coffeeservice\.primelinecoffee\.com|(?:deploy-preview-\d+--)?primelinecoffee-service\.netlify\.app)$/.test(origin))return output(403,{error:'Access denied'});
   if(!/^application\/json(?:;|$)/i.test(event.headers['content-type']||event.headers['Content-Type']||''))return output(415,{error:'Invalid request.'});
   if(body.website||event.headers.authorization||event.headers.Authorization)return output(400,{error:'Invalid request.'});
  }
  const actor=guest?null:await requireStaff(event,allowedRoles);
  const input=parseSupportRequest(event.body||'{}');
  const name=oneLine(body.name,150);
  const email=oneLine(body.email,254);
  if(guest&&(!name||typeof body.email!=='string'||body.email.trim().length>254||!emailPattern.test(email)))return output(400,{error:'Enter your name and a valid reply email.'});
  const now=Date.now();
  // Preserve the verified staff throttle. Guests additionally have durable limits below.
  for(const [id,at] of submitted)if(now-at>60000)submitted.delete(id);
  if(actor&&submitted.has(actor.id))return output(429,{error:'Please wait a minute before sending another request.'});
  if(actor)submitted.set(actor.id,now);
  try{
   const url=process.env.VITE_SUPABASE_URL, key=process.env.SUPABASE_SERVICE_ROLE_KEY, resendKey=process.env.RESEND_API_KEY;
   const supportInbox=oneLine(process.env.COFFEE_SUPPORT_EMAIL,254);
   if(!url||!key||!resendKey||!emailPattern.test(supportInbox))throw new Error('Support unavailable');
   const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},realtime:{transport:WebSocket as any}});
   if(guest){
    // Reuse the existing private, atomic one-hour rate buckets. Namespaced hashes
    // keep support completely separate from login/access counters. Fail closed if unavailable.
    const rawIp=event.headers['x-nf-client-connection-ip']||'';
    const ip=isIP(rawIp)?rawIp:'unknown';
    for(const [scope,value,limit] of [['ip',ip,8],['reply',email.toLowerCase(),3],['global','public-support',20]] as const){
     const result=await client.rpc('coffee_access_allow',{p_kind:'access_failures',p_hash:hashAccess(key,'coffee-support:'+scope,value),p_limit:limit});
     if(result.error)throw new Error('Support unavailable');
     if(result.data!==true)return output(429,{error:'Too many support messages. Please try again later.'});
    }
   }
   const {data:settings,error:settingsError}=await client.from('system_settings').select('email_sender_name,email_sender_email').limit(1).maybeSingle();
   if(settingsError||!settings)throw new Error('Support unavailable');
   const senderEmail=oneLine(settings.email_sender_email,254);
   const senderName=oneLine(settings.email_sender_name||'Prime Line Coffee Service',100).replace(/[<>]/g,'');
   const replyEmail=actor?oneLine(actor.email,254):email;
   if(!emailPattern.test(senderEmail)||!emailPattern.test(replyEmail))throw new Error('Support unavailable');
   let identity:string[];
   if(actor){
    const {data:profile,error:profileError}=await client.from('users').select('full_name').eq('id',actor.id).single();
    if(profileError||!profile)throw new Error('Support unavailable');
    identity=['Staff support request','','From: '+oneLine(profile.full_name,150),'Registered email: '+replyEmail,'Role: '+actor.role];
   }else{
    identity=['Public guest support request (identity and reply email are unverified)','','Name: '+name,'Reply email: '+replyEmail];
   }
   const text=['Prime Line Coffee Service / VFS Ops',...identity,'Section: '+input.page,'Received (UTC): '+new Date(now).toISOString(),'',
     'Subject: '+input.subject,'',input.message].join('\n');
   const resend=new Resend(resendKey);
   const {data,error}=await resend.emails.send({from:`${senderName} <${senderEmail}>`,to:[supportInbox],replyTo:replyEmail,
     subject:'Coffee Service support: '+input.subject,text});
   if(error||!data?.id)throw new Error('Support email unavailable');
   return output(200,{sent:true});
  }catch{if(actor)submitted.delete(actor.id);return output(503,{error:'Could not send your request. Please try again.'});}
 }catch(error){
  if(error instanceof AccessError)return output(error.statusCode,{error:error.message});
  return output(400,{error:'Invalid request.'});
 }
};
