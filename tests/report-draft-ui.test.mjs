import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const b=await build({entryPoints:['src/utils/reportDraft.ts'],format:'esm',bundle:true,platform:'node',write:false});
const helper=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
test('legacy attachment recovery retains every photo and groups by original count/order',()=>{
 const rows=[{id:'b',order_index:1,file_url:'https://test/b',mime_type:'video/mp4',duration:8},{id:'c',order_index:2,file_url:'https://test/c',mime_type:'image/png'},{id:'a',order_index:0,file_url:'https://test/a',mime_type:'image/png'},{id:'extra',order_index:3,file_url:'https://test/extra'}];
 const restored=helper.restoreEquipmentAttachments([{fileCount:1},{fileCount:2}],rows);
 assert.equal(restored.length,2);assert.notEqual(restored[0].id,restored[1].id);
 assert.deepEqual(restored[0].files.map(f=>f.id),['a','extra']);assert.deepEqual(restored[1].files.map(f=>f.id),['b','c']);assert.equal(restored[1].files[0].duration,8);
 const reopened=helper.restoreEquipmentAttachments(restored,[{...rows[0],coffee_equipment_key:restored[1].id},{...rows[1],coffee_equipment_key:restored[0].id}]);
 assert.equal(reopened[1].files[0].id,'b');assert.equal(reopened[0].files[0].id,'c');
 assert.throws(()=>helper.ensureUploadsComplete([{uploading:true,file_url:''}]),/Wait/);
});
test('CF105 flat fields round trip and retry reuses exact request instead of generating duplicates',async()=>{
 assert.deepEqual(helper.restoreQuality({location:'',coffeeTypes:[]},{espresso_location:'Main',espresso_coffeeTypes:['Coffee']},'espresso'),{location:'Main',coffeeTypes:['Coffee']});
 const pending={current:null};let uploads=0;const upload=async()=>{uploads++;return 'https://test/signature';};
 const base={p_report_id:'same',p_form_data:{name:'A',technicianLocalTime:'first'},p_photos:[]};
 const a=await helper.makeReportSaveRequest(pending,base,'signature',upload);
 const b=await helper.makeReportSaveRequest(pending,{...base,p_form_data:{...base.p_form_data,technicianLocalTime:'second'}},'signature',upload);
 assert.deepEqual(a,b);assert.equal(uploads,1);
 const c=await helper.makeReportSaveRequest(pending,{...base,p_form_data:{name:'B'}},'signature',upload);assert.notEqual(c.p_request_id,a.p_request_id);assert.equal(uploads,2);
});
