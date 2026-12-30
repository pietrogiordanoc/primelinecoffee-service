import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
async function bundle(path){
 const b=await build({entryPoints:[path],bundle:true,format:'esm',platform:'node',write:false});
 return import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
}
const h=await bundle('src/utils/staffEmailPermission.ts');
test('exact corporate domain, explicit booleans and no implicit transfer between addresses',()=>{
 assert.equal(h.isCorporateStaffEmail(' fixture@PrimeLineDist.com '),true);
 for(const email of ['fixture@primelinedist.com.evil.invalid','fixture@primelinecoffee.com','fixture@example.invalid','primelinedist.com','fixture@@primelinedist.com'])assert.equal(h.isCorporateStaffEmail(email),false);
 assert.equal(h.externalEmailPermission('fixture@example.invalid',undefined),false);
 assert.equal(h.externalEmailPermission('fixture@example.invalid',true),true);
 assert.equal(h.externalEmailPermission('fixture@primelinedist.com',true),false);
 assert.equal(h.externalEmailPermission('fixture@example.invalid',undefined,{email:'fixture@example.invalid',allow_external_email_login:true}),true);
 assert.equal(h.externalEmailPermission('new@example.invalid',undefined,{email:'fixture@example.invalid',allow_external_email_login:true}),false);
 assert.throws(()=>h.externalEmailPermission('fixture@example.invalid','true'),/Invalid/);
 assert.throws(()=>h.externalEmailPermission('invalid',true),/Invalid/);
});
test('staff create/update permit external codes only via verified administrators and strict role rules',async()=>{
 const oldFetch=globalThis.fetch,oldEnv={...process.env};
 process.env.VITE_SUPABASE_URL='https://synthetic.invalid';process.env.SUPABASE_SERVICE_ROLE_KEY='synthetic-key';
 const actor='a0000000-0000-0000-0000-000000000001',target='a0000000-0000-0000-0000-000000000002',created='a0000000-0000-0000-0000-000000000003';
 let actorRole='admin',targetRole='technician',targetAllowed=true,calls=[];
 globalThis.fetch=async (url,options={})=>{
  calls.push({url,method:options.method,body:options.body?JSON.parse(options.body):null});
  if(url.endsWith('/auth/v1/user'))return Response.json({id:actor});
  if(url.includes('users?id=eq.'+actor+'&select='))return Response.json([{id:actor,role:actorRole,is_active:true,email:'fixture-admin@primelinedist.com'}]);
  if(url.includes('users?id=eq.'+target+'&select='))return Response.json([{id:target,role:targetRole,is_active:true,email:'fixture-tech@example.invalid',allow_external_email_login:targetAllowed}]);
  if(url.endsWith('/auth/v1/admin/users'))return Response.json({id:created});
  if(options.method==='PATCH'||options.method==='POST')return Response.json({});
  throw new Error('Unexpected mocked URL');
 };
 const create=await bundle('netlify/functions/create-technician.ts'), update=await bundle('netlify/functions/update-technician.ts');
 const event=body=>({httpMethod:'POST',headers:{authorization:'Bearer synthetic-user'},body:JSON.stringify(body)});
 const record={full_name:'Synthetic staff',email:'fixture-tech@example.invalid',role:'technician'};
 const patch=()=>calls.find(call=>call.method==='PATCH'&&call.url.includes('/rest/v1/users?'))?.body;
 const authCreate=()=>calls.find(call=>call.method==='POST'&&call.url.endsWith('/auth/v1/admin/users'))?.body;
 try{
  assert.equal((await create.handler(event({...record,allow_external_email_login:'true'}))).statusCode,400);
  assert.ok(!calls.some(call=>call.method==='POST'));calls=[];
  assert.equal((await create.handler(event({...record,allow_external_email_login:true}))).statusCode,200);assert.equal(patch().allow_external_email_login,true);assert.ok(authCreate());assert.equal('password' in authCreate(),false);assert.equal(authCreate().email_confirm,true);calls=[];
  assert.equal((await create.handler(event({...record,email:'fixture@primelinedist.com',password:'legacy-unused',allow_external_email_login:true}))).statusCode,200);assert.equal(patch().allow_external_email_login,false);assert.equal('password' in authCreate(),false);calls=[];
  assert.equal((await create.handler(event({...record,allow_external_email_login:false}))).statusCode,200);assert.equal(patch().allow_external_email_login,false);assert.equal('password' in authCreate(),false);calls=[];
  assert.equal((await create.handler(event({...record,role:'super_admin'}))).statusCode,403);assert.equal(authCreate(),undefined);calls=[];
  assert.equal((await update.handler(event({user_id:target,full_name:'Synthetic',email:record.email,role:'technician'}))).statusCode,200);assert.equal(patch().allow_external_email_login,true);calls=[];
  assert.equal((await update.handler(event({user_id:target,full_name:'Synthetic',email:'new@example.invalid',role:'technician'}))).statusCode,200);assert.equal(patch().allow_external_email_login,false);calls=[];
  targetRole='super_admin';assert.equal((await update.handler(event({user_id:target,full_name:'Synthetic',email:record.email,allow_external_email_login:true}))).statusCode,403);assert.equal(patch(),undefined);calls=[];
  actorRole='technician';assert.equal((await create.handler(event({...record,allow_external_email_login:true}))).statusCode,403);assert.ok(!calls.some(call=>call.method==='POST'));
 }finally{
  globalThis.fetch=oldFetch;
  for(const key of ['VITE_SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY']){if(oldEnv[key]===undefined)delete process.env[key];else process.env[key]=oldEnv[key];}
 }
});
