import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const stubs={
 '@supabase/supabase-js':"export function createClient(url,key){return key==='service-test'?globalThis.__passwordRecoveryTest.admin:globalThis.__passwordRecoveryTest.recovery;}",
 resend:"export class Resend {emails={send:async payload=>globalThis.__passwordRecoveryTest.send(payload)}}",
 ws:"export default class WebSocket {}"
};
const bundle=await build({entryPoints:['netlify/functions/password-recovery.ts'],bundle:true,format:'esm',platform:'node',write:false,
 plugins:[{name:'mock-provider',setup(b){b.onResolve({filter:/^(@supabase\/supabase-js|resend|ws)$/},a=>({path:a.path,namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:stubs[a.path],loader:'js'}));}}]});
const {handler}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
test('production endpoint returns identical request response, sends only verified auth account, completes without exposing a session',async()=>{
 const token='abc'.repeat(20),email='staff@example.invalid',id='staff-id',calls=[],messages=[];
 const active={id,email,email_confirmed_at:'confirmed'};
 let eligible=true,valid=true,issuedHash=null,used=false;
 globalThis.__passwordRecoveryTest={
  admin:{
   rpc:async(name,params)=>{
    if(name==='coffee_recovery_allow'){assert.match(params.p_identity_hash,/^[0-9a-f]{64}$/);assert.match(params.p_ip_hash,/^[0-9a-f]{64}$/);return {data:true};}
    if(name==='coffee_login_issue'){assert.match(params.p_code_hash,/^[0-9a-f]{64}$/);assert.match(params.p_email_hash,/^[0-9a-f]{64}$/);issuedHash=params.p_code_hash;used=false;return {data:true};}
    if(name==='coffee_login_consume'){const valid=params.p_code_hash===issuedHash&&!used;if(valid)used=true;return {data:valid};}
    assert.equal(name,'coffee_recovery_staff');return {data:eligible?[{id,email}]:[]};
   },
   auth:{admin:{
    getUserById:async value=>({data:{user:active}}),
    generateLink:async options=>{calls.push(['generate',options]);return {data:{user:active,properties:{hashed_token:token,email_otp:'123456',verification_type:options.type}}};}
   }},
   from:()=>({select:()=>({limit:()=>({maybeSingle:async()=>({data:{email_sender_email:'sender@example.invalid',email_sender_name:'Coffee Service'}})})})}),
  },
  recovery:{auth:{
   verifyOtp:async input=>{calls.push(['verify',input]);return valid?{data:{user:active,session:{access_token:'DO-NOT-EXPOSE',refresh_token:'DO-NOT-EXPOSE'}}}:{data:{},error:{message:'DETAIL'}};},
   updateUser:async input=>{calls.push(['update',input]);return {data:{user:active}};},
   signOut:async input=>{calls.push(['logout',input]);return {};}
  }},
  send:async payload=>{messages.push(payload);return {data:{id:'synthetic-mail'}};}
 };
 const original={...process.env};Object.assign(process.env,{VITE_SUPABASE_URL:'https://synthetic.invalid',SUPABASE_SERVICE_ROLE_KEY:'service-test',VITE_SUPABASE_ANON_KEY:'anon-test',RESEND_API_KEY:'synthetic'});
 const event=input=>({httpMethod:'POST',headers:{origin:'https://coffeeservice.primelinecoffee.com','content-type':'application/json','x-nf-client-connection-ip':'203.0.113.1'},body:JSON.stringify(input)});
 try{
  const blocked=await handler({...event({action:'request',email}),headers:{origin:'https://evil.invalid','content-type':'application/json'}});assert.equal(blocked.statusCode,403);
  const a=await handler(event({action:'request',email,recipient:'attacker@example.invalid',redirectTo:'https://evil.invalid'}));
  assert.equal(a.statusCode,200);assert.equal(messages.length,1);assert.deepEqual(messages[0].to,[email]);
  assert.match(messages[0].html,/https:\/\/coffeeservice\.primelinecoffee\.com\/reset-password#recovery_token=/);
  assert.ok(!messages[0].html.includes('evil.invalid'));
  eligible=false;const b=await handler(event({action:'request',email}));assert.deepEqual(a,b);assert.equal(messages.length,1);
  const aliasEvent=event({action:'request',email});aliasEvent.headers.origin='https://primelinecoffee-service.netlify.app';
  const alias=await handler(aliasEvent);assert.deepEqual(alias,b);assert.equal(messages.length,1);
  const spoofed=await handler({...aliasEvent,headers:{...aliasEvent.headers,origin:'https://primelinecoffee-service.netlify.app.evil.invalid'}});assert.equal(spoofed.statusCode,403);
  eligible=true;const c=await handler(event({action:'reset',token,password:'synthetic password 123'}));
  assert.equal(c.statusCode,200);assert.deepEqual(JSON.parse(c.body),{success:true,accountId:id});assert.ok(!c.body.includes('DO-NOT-EXPOSE'));
  assert.ok(calls.some(x=>x[0]==='logout' && x[1].scope==='global'));
  valid=false;const d=await handler(event({action:'reset',token,password:'synthetic password 123'}));assert.equal(d.statusCode,400);assert.ok(!d.body.includes('DETAIL'));
  valid=true;
  const loginRequest=await handler(event({action:'login_request',email,recipient:'attacker@example.invalid'}));
  assert.equal(loginRequest.statusCode,200);assert.equal(JSON.parse(loginRequest.body).success,true);assert.equal(messages.length,2);assert.deepEqual(messages[1].to,[email]);assert.ok(messages[1].html.includes('123456'));assert.ok(!messages[1].html.includes(token));
  const unknown=await handler(event({action:'login_verify',email,code:'999999'}));assert.equal(unknown.statusCode,400);
  const login=await handler(event({action:'login_verify',email,code:'123456'}));assert.equal(login.statusCode,200);
  assert.deepEqual(JSON.parse(login.body),{success:true,accountId:id,access_token:'DO-NOT-EXPOSE',refresh_token:'DO-NOT-EXPOSE'});
  assert.ok(calls.some(x=>x[0]==='verify'&&x[1].type==='email'&&x[1].token==='123456'));
  const replay=await handler(event({action:'login_verify',email,code:'123456'}));assert.equal(replay.statusCode,400);
  eligible=false;const noLogin=await handler(event({action:'login_request',email}));assert.equal(noLogin.statusCode,400);
  assert.deepEqual(JSON.parse(noLogin.body),{error:'Unable to send a sign-in code. Check your email address and try again later.'});
  const invalid=await handler(event({action:'login_request',email:'invalid-address'}));assert.deepEqual(noLogin,invalid);
  assert.equal(messages.length,2);
 }finally{
  delete globalThis.__passwordRecoveryTest;
  for(const key of ['VITE_SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','VITE_SUPABASE_ANON_KEY','RESEND_API_KEY']){if(original[key]===undefined)delete process.env[key];else process.env[key]=original[key];}
 }
});
