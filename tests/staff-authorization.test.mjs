import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
test('server privilege checks use verified identity and reject inactive and wrong-role staff',async()=>{
 const bundle=await build({entryPoints:['netlify/functions/_shared/staff-authorization.ts'],bundle:true,format:'esm',platform:'node',write:false});
 const mod=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
 const a='a0000000-0000-0000-0000-000000000001', b='a0000000-0000-0000-0000-000000000002';
 const orig=globalThis.fetch; const oldUrl=process.env.VITE_SUPABASE_URL, oldKey=process.env.SUPABASE_SERVICE_ROLE_KEY;
 process.env.VITE_SUPABASE_URL='https://invalid.example';process.env.SUPABASE_SERVICE_ROLE_KEY='synthetic';
 let role='admin',active=true,verified=true,techActive=true,calls=[];
 globalThis.fetch=async (url,options)=>{
  calls.push([url,options.headers.Authorization]);
  if(url.endsWith('/auth/v1/user')) return new Response(JSON.stringify({id:a}),{status:verified?200:401});
  if(url.includes('users?id=eq.')) return Response.json([{id:a,role,is_active:active,email:'staff@example.invalid'}]);
  if(url.includes('technicians?user_id=eq.')) return Response.json(techActive?[{id:b}]:[]);
  if(url.includes('service_reports?id=eq.')) return Response.json([{id:b,technician_id:b,status:'submitted'}]);
  if(url.includes('technicians?id=eq.')) return Response.json([{id:b,user_id:b}]);
  throw new Error('unexpected network URL');
 };
 const event={headers:{authorization:'Bearer synthetic-user'}};
 try{
  await assert.rejects(mod.requireStaff({headers:{}},['admin']),e=>e.statusCode===401);assert.equal(calls.length,0);
  assert.equal((await mod.requireStaff(event,['admin'])).id,a);assert.equal(calls[0][1],'Bearer synthetic-user');
  await assert.rejects(mod.requireStaff(event,['super_admin']),e=>e.statusCode===403);
  const admin={id:a,role:'admin',is_active:true,email:'staff@example.invalid'};
  assert.throws(()=>mod.checkRequestedRole(admin,'super_admin'),e=>e.statusCode===403);
  active=false;await assert.rejects(mod.requireStaff(event,['admin']),e=>e.statusCode===403);
  active=true;role='technician';techActive=false;await assert.rejects(mod.requireStaff(event,['technician']),e=>e.statusCode===403);
  techActive=true;const actor=await mod.requireStaff(event,['technician']);await assert.rejects(mod.requireReportAccess(actor,b),e=>e.statusCode===403);
  verified=false;await assert.rejects(mod.requireStaff(event,['technician']),e=>e.statusCode===401);
 }finally{globalThis.fetch=orig;if(oldUrl===undefined)delete process.env.VITE_SUPABASE_URL;else process.env.VITE_SUPABASE_URL=oldUrl;if(oldKey===undefined)delete process.env.SUPABASE_SERVICE_ROLE_KEY;else process.env.SUPABASE_SERVICE_ROLE_KEY=oldKey;}
});
