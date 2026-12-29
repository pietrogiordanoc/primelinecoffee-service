import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const stubs={
 '@supabase/supabase-js':"export function createClient(url,key){return key==='service-test'?globalThis.__coffeeDiag.admin:globalThis.__coffeeDiag.recovery;}",
 resend:"export class Resend {emails={send:async payload=>globalThis.__coffeeDiag.send(payload)}}",
 ws:"export default class WebSocket {}"
};
const bundle=await build({entryPoints:['netlify/functions/password-recovery.ts'],bundle:true,format:'esm',platform:'node',write:false,
 plugins:[{name:'mock-provider',setup(b){b.onResolve({filter:/^(@supabase\/supabase-js|resend|ws)$/},a=>({path:a.path,namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:stubs[a.path],loader:'js'}));}}]});
const {handler}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
test('login accepts only Resend-confirmed requests, other outcomes are identical; diagnostics expose no secrets',async()=>{
 const email='fixture-private@example.invalid',id='fixture-private-id',otp='735219',token='fixture-private-token-hash-should-not-log',password='private-password-should-not-log';
 const active={id,email,email_confirmed_at:'confirmed'};
 let scenario='accepted';const logs=[];const originalInfo=console.info, originalTimeout=globalThis.setTimeout;
 console.info=(...args)=>logs.push(args.join(' '));
 // Speed up the intentional uniform request-response delay in these synthetic tests only.
 globalThis.setTimeout=(fn,_delay,...args)=>originalTimeout(fn,0,...args);
 const original={...process.env};Object.assign(process.env,{VITE_SUPABASE_URL:'https://synthetic.invalid',SUPABASE_SERVICE_ROLE_KEY:'service-test',VITE_SUPABASE_ANON_KEY:'anon-test',RESEND_API_KEY:'synthetic'});
 const providerPayload={message:`Sensitive ${email}, ${otp}, ${token}, ${password}`,details:token,status:403,name:'validation_error'};
 globalThis.__coffeeDiag={
  admin:{
   rpc:async(name,params)=>{
    if(name==='coffee_recovery_allow')return scenario==='rate_error'?{error:{...providerPayload,code:'PGRST202'}}:{data:scenario!=='rate_limited'};
    if(name==='coffee_recovery_staff')return scenario==='staff_error'?{error:{...providerPayload,code:'42501'}}:{data:scenario==='staff_ineligible'?[]:[{id,email}]};
    if(name==='coffee_login_issue')return {data:scenario!=='challenge_denied'};
    throw new Error('Unexpected mocked RPC');
   },
   auth:{admin:{
    getUserById:async()=>scenario==='auth_missing'?{error:{...providerPayload,code:'user_not_found'}}:{data:{user:scenario==='auth_unconfirmed'?{...active,email_confirmed_at:null}:scenario==='auth_mismatch'?{...active,email:'other@example.invalid'}:active}},
    generateLink:async options=>scenario==='provider_error'?{error:{...providerPayload,code:'over_email_send_rate_limit',status:429}}:{data:{user:active,properties:{verification_type:scenario==='wrong_type'?'signup':options.type,email_otp:scenario==='wrong_length'?'12345678':otp,hashed_token:token}}}
   }},
   from:()=>({select:()=>({limit:()=>({maybeSingle:async()=>scenario==='settings_error'?{error:{...providerPayload,code:'PGRST204'}}:{data:{email_sender_email:scenario==='sender_missing'?null:'sender@example.invalid',email_sender_name:'Coffee Service'}}})})}),
  },
  recovery:{auth:{}},
  send:async()=>scenario==='resend_error'?{error:providerPayload}:scenario==='resend_transport'?Promise.reject({message:token,code:'ETIMEDOUT'}):scenario==='resend_no_id'?{data:{}}:{data:{id:'fixture-resend-message-id'}}
 };
 const event=(action='login_request',value=email)=>({httpMethod:'POST',headers:{origin:'https://coffeeservice.primelinecoffee.com','content-type':'application/json','x-nf-client-connection-ip':'203.0.113.1'},body:JSON.stringify({action,email:value})});
 async function outcome(testName,expected,action='login_request',emailValue=email){
  scenario=testName;logs.length=0;const result=await handler(event(action,emailValue));
  assert.equal(result.statusCode,action==='login_request'&&testName!=='accepted'?400:200);assert.ok(logs.some(line=>line.includes(expected)),`Missing stage ${expected}: ${logs.join('|')}`);
  const log=logs.join(' ');
  for(const secret of [email,id,otp,token,password,'fixture-resend-message-id','203.0.113.1','sender@example.invalid','other@example.invalid'])assert.ok(!log.includes(secret),`Sensitive information in diagnostic: ${secret}`);
  return result;
 }
 try{
  const sent=await outcome('accepted','login_request resend_accepted');
  assert.equal(JSON.parse(sent.body).success,true);
  const generic=await outcome('staff_ineligible','staff_ineligible');
  assert.equal(generic.statusCode,400);
  assert.deepEqual(JSON.parse(generic.body),{error:'Unable to send a sign-in code. Check your email address and try again later.'});
  assert.deepEqual(await outcome('invalid','invalid_email','login_request','not-an-email'),generic);
  for(const [name,expected] of [
   ['rate_limited','rate_limited'],['rate_error','rate_rpc_failed code=PGRST202 http=403'],
   ['staff_ineligible','staff_ineligible'],['staff_error','staff_lookup_failed code=42501'],
   ['auth_missing','auth_user_lookup_failed code=user_not_found'],['auth_unconfirmed','auth_email_unconfirmed'],['auth_mismatch','auth_identity_mismatch'],
   ['provider_error','otp_provider_error code=over_email_send_rate_limit http=429'],['wrong_type','otp_type_mismatch'],['wrong_length','otp_not_six_digits'],
   ['challenge_denied','challenge_denied'],['sender_missing','sender_not_configured'],['settings_error','sender_settings_lookup_failed'],
   ['resend_error','resend_rejected code=validation_error http=403'],['resend_transport','resend_transport_failed code=ETIMEDOUT'],
   ['resend_no_id','resend_response_unconfirmed']
  ])assert.deepEqual(await outcome(name,expected),generic);
  const resetGeneric=await outcome('accepted','request resend_accepted','request');
  assert.deepEqual(await outcome('auth_unconfirmed','request auth_email_unconfirmed','request'),resetGeneric);
  delete process.env.VITE_SUPABASE_ANON_KEY;
  assert.deepEqual(await outcome('missing_config','supabase_anon_key_missing'),generic);
 }finally{
  console.info=originalInfo;globalThis.setTimeout=originalTimeout;delete globalThis.__coffeeDiag;
  for(const key of ['VITE_SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','VITE_SUPABASE_ANON_KEY','RESEND_API_KEY']){if(original[key]===undefined)delete process.env[key];else process.env[key]=original[key];}
 }
});
