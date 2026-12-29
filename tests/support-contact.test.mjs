import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const b=await build({entryPoints:['netlify/functions/contact-super-admin.ts'],bundle:true,format:'esm',platform:'node',write:false,plugins:[{name:'mock-support-deps',setup(b){
 b.onResolve({filter:/^resend$/},()=>({path:'resend',namespace:'mock'}));
 b.onLoad({filter:/^resend$/,namespace:'mock'},()=>({contents:'export class Resend {emails={send:async request=>{globalThis.supportSends.push(request);return {data:{id:"synthetic"},error:null}}}}'}));
 b.onResolve({filter:/^@supabase\/supabase-js$/},()=>({path:'supabase',namespace:'mock'}));
 b.onLoad({filter:/^supabase$/,namespace:'mock'},()=>({contents:'export const createClient=()=>({from(table){return {select(){return this},eq(){return this},limit(){return this},single:async()=>({data:{full_name:"Fixture Tech"},error:null}),maybeSingle:async()=>({data:{email_sender_name:"Coffee Service",email_sender_email:"sender@example.invalid"},error:null})}}})'}));
 b.onResolve({filter:/^ws$/},()=>({path:'ws',namespace:'mock'}));
 b.onLoad({filter:/^ws$/,namespace:'mock'},()=>({contents:'export default class WS {}'}));
 b.onResolve({filter:/staff-authorization$/},()=>({path:'authorization',namespace:'mock'}));
 b.onLoad({filter:/^authorization$/,namespace:'mock'},()=>({contents:'export class AccessError extends Error{constructor(statusCode,message){super(message);this.statusCode=statusCode}} export const requireStaff=async(event,roles)=>{if(!event.headers.authorization)throw new AccessError(401,"Sign in required");if(!roles.includes("technician"))throw new AccessError(403,"Access denied");return {id:"fixture",email:"tech@example.invalid",role:"technician",is_active:true}}'}));
}}]});
const m=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
test('support requires logged in staff, uses fixed recipient and verified identity; no real emails',async()=>{
 globalThis.supportSends=[];
 process.env.VITE_SUPABASE_URL='https://test.invalid';process.env.SUPABASE_SERVICE_ROLE_KEY='synthetic';process.env.RESEND_API_KEY='synthetic';process.env.COFFEE_SUPPORT_EMAIL='support@example.invalid';
 const evt=(authorization,body)=>({httpMethod:'POST',headers:{authorization},body:JSON.stringify(body)});
 assert.equal((await m.handler(evt('',{subject:'Issue',message:'Test message'}))).statusCode,401);
 assert.equal((await m.handler(evt('Bearer fixture',{subject:'',message:'x'}))).statusCode,400);
 const result=await m.handler(evt('Bearer fixture',{subject:'Help',message:'A fixture report',page:'/admin/companies',to:'other@example.invalid',email:'fake@example.invalid',role:'super_admin'}));
 assert.equal(result.statusCode,200);assert.equal(JSON.parse(result.body).sent,true);
 assert.equal(globalThis.supportSends.length,1);
 const email=globalThis.supportSends[0];
 assert.deepEqual(email.to,['support@example.invalid']);assert.equal(email.replyTo,'tech@example.invalid');assert.match(email.text,/Fixture Tech/);assert.match(email.text,/Role: technician/);assert.doesNotMatch(email.text,/fake@example.invalid/);
 assert.equal((await m.handler(evt('Bearer fixture',{subject:'Help',message:'Second fixture'}))).statusCode,429);
 assert.equal(globalThis.supportSends.length,1);
});
