import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { collectCompanyDirectory, groupCompanyDirectory, DIRECTORY_FIELDS, DIRECTORY_BATCH } from '../src/utils/companyDirectory.ts';
import { companyMobileDetails, personalReportDescription, personalReportLocation } from '../src/utils/mobileListContext.ts';

const row = (n, extra={})=>({id:String(n).padStart(6,'0'),name:`Company ${n}`,customer_code:`CUS-${n}`,is_active:true,is_branch:false,...extra});
function reader(rows,serverLimit=DIRECTORY_BATCH,withCount=true) {
  let calls=0;
  return {calls:()=>calls, read:async(cursor,limit,includeCount)=>{
    calls++;
    const remaining=rows.filter(company=>cursor===null||company.id>cursor);
    return {rows:remaining.slice(0,Math.min(limit,serverLimit)),count:includeCount&&withCount?rows.length:null};
  }};
}
test('768 companies require two compact directory requests, not 768 visit requests',async()=>{
  const mock=reader(Array.from({length:768},(_,i)=>row(i+1)));
  const result=await collectCompanyDirectory(mock.read);
  assert.equal(result.length,768);assert.equal(mock.calls(),2);
  assert.match(DIRECTORY_FIELDS,/contact_phone/);assert.match(DIRECTORY_FIELDS,/address/);
  assert.doesNotMatch(DIRECTORY_FIELDS,/notes|created_at|updated_at/);
  assert.equal(groupCompanyDirectory(result,'Company 768','asc')[0].parent.id,'000768');
});
test('directory loads beyond 1000 even with a smaller server cap; no partial false results',async()=>{
  const rows=Array.from({length:1203},(_,i)=>row(i+1));
  const capped=reader(rows,100);
  assert.equal((await collectCompanyDirectory(capped.read)).length,1203);
  assert.equal(capped.calls(),13);
  const unknown=reader(rows,250,false);
  assert.equal((await collectCompanyDirectory(unknown.read)).length,1203);
  assert.equal(unknown.calls(),6);
  await assert.rejects(collectCompanyDirectory(async(cursor)=>({rows:cursor?[]:[row(1)],count:2})),/changed while loading/);
  await assert.rejects(collectCompanyDirectory(async()=>({rows:[row(1),row(1)],count:2})),/page order/);
});
test('search matches addresses, city, normalized phone, codes and selected branches across directory',()=>{
  const rows=[row(1,{name:'Parent Cafe',address:'123 Main Street',city:'Doral',contact_phone:'(305) 555-0101'}),
    row(2,{name:'Different site',branch_name:'Airport',parent_company_id:'000001',is_branch:true,external_ship_to:'SHIP-02',address:'9 Airport Road'}),
    row(3,{name:'Abandoned parent branch',parent_company_id:'unknown',is_branch:true})];
  assert.equal(groupCompanyDirectory(rows,'airport','asc')[0].parent.id,'000001');
  assert.equal(groupCompanyDirectory(rows,'airport','asc')[0].branches[0].id,'000002');
  assert.equal(groupCompanyDirectory(rows,'SHIP-02','asc')[0].branches[0].id,'000002');
  for(const term of ['123 Main','DORAL','3055550101','CUS-1','Parent Cafe'])assert.equal(groupCompanyDirectory(rows,term,'asc')[0].parent.id,'000001');
  assert.equal(groupCompanyDirectory(rows,'Abandoned','asc')[0].parent.id,'000003');
  assert.equal(groupCompanyDirectory(rows,'','desc').length,2);
});
test('mobile context shows only existing data; history labels remain useful if optional data is unavailable',()=>{
  assert.equal(companyMobileDetails({address:'123 Main St',contact_phone:'555-1000'}),'123 Main St · 555-1000');
  assert.equal(companyMobileDetails({city:'Doral',address:'123 Main St',contact_phone:'555-1000'},true),'123 Main St, Doral · 555-1000');
  assert.equal(companyMobileDetails({address:' ',contact_phone:null}),'');
  const summary={report_code:'TEST-001',form_name:'CF103 - Equipment Service Report'};
  assert.equal(personalReportDescription(summary),'TEST-001 · CF103 - Equipment Service Report');
  assert.equal(personalReportLocation(undefined),'');
  const context={id:'report',service_type:'Installation',companies:{address:'123 Main St',city:'Doral',branch_name:'Airport'}};
  assert.equal(personalReportDescription(summary,context),'TEST-001 · CF103 - Equipment Service Report · Installation');
  assert.equal(personalReportLocation(context),'Airport · 123 Main St, Doral');
});
test('visit fetch waits for opened company, forms independent, history context confined to authorized personal IDs, costly pages deferred',async()=>{
  const home=await readFile('src/pages/technician/Home.tsx','utf8');
  assert.doesNotMatch(home,/companiesData\.map|Promise\.all\(\s*companies/);
  assert.match(home,/collectCompanyDirectory/);
  assert.match(home,/if\(!openedCompanyId/);
  assert.match(home,/\.eq\('company_id',id\)/);
  assert.match(home,/\.from\('dynamic_forms'\)/);
  assert.match(home,/mobileDetails.*md:hidden/);
  const history=await readFile('src/pages/technician/History.tsx','utf8');
  assert.match(history,/rpc\('coffee_personal_service_history'\)/);
  assert.match(history,/historyOwner!==userProfile.id/);
  assert.match(history,/\.in\('id',ids.slice\(i,i\+100\)\)/);
  assert.match(history,/report\.report_code,report\.status/);
  const app=await readFile('src/App.tsx','utf8');
  for (const route of ['Dashboard','Reports','PartsCatalog','ViewReport']) {
    assert.match(app,new RegExp(`lazyPage\\(\\(\\) => import\\('@/pages/(?:admin|technician)/${route}'\\)\\)`));
  }
  assert.match(app,/ProtectedRoute allowedRoles/);
});
