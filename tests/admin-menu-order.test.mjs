import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeMenuOrder,moveMenuItem,adminMenuDestination,visibleAdminMenu} from '../src/utils/adminMenuOrder.ts';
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

test('saved first menu item determines landing without changing Dashboard key',()=>{
 const items=[{href:'/admin'},{href:'/admin/companies'},{href:'/technician'}];
 assert.equal(adminMenuDestination(normalizeMenuOrder(items,['/admin/companies','/admin'])[0].href),'/admin/companies');
 assert.equal(adminMenuDestination(normalizeMenuOrder(items,[])[0].href),'/admin/dashboard');
 assert.equal(adminMenuDestination(normalizeMenuOrder(items,['/not-a-route','/technician'])[0].href),'/technician');
 assert.equal(adminMenuDestination('/admin'),'/admin/dashboard');
});

test('Form Reference only appears for Super Admin and never becomes the landing page for Admin',()=>{
 const items=[{href:'/admin'},{href:'/admin/companies'},{href:'/admin/forms'}];
 const ordered=normalizeMenuOrder(items,['/admin/forms','/admin/companies']);
 assert.equal(visibleAdminMenu(ordered,'super_admin')[0].href,'/admin/forms');
 assert.equal(visibleAdminMenu(ordered,'admin')[0].href,'/admin/companies');
 assert.ok(!visibleAdminMenu(ordered,'admin').some(item=>item.href==='/admin/forms'));
});
