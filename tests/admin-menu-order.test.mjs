import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeMenuOrder,moveMenuItem} from '../src/utils/adminMenuOrder.ts';
const entries=[{href:'/admin'},{href:'/admin/companies'},{href:'/admin/help'}];
test('menu order preserves all authorized entries; ignores unknown/duplicate paths and appends new items',()=>{
 assert.deepEqual(normalizeMenuOrder(entries,['/admin/help','/unknown','/admin/help','/admin']),[entries[2],entries[0],entries[1]]);
 assert.deepEqual(normalizeMenuOrder(entries,null),entries);
});
test('moving an entry yields a new draft and does not mutate saved order',()=>{
 const order=entries.map(e=>e.href);
 assert.deepEqual(moveMenuItem(order,'/admin','/admin/help'),['/admin/companies','/admin/help','/admin']);
 assert.deepEqual(order,['/admin','/admin/companies','/admin/help']);
});
