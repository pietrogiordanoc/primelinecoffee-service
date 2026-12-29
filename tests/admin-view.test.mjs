import {test} from 'node:test';
import assert from 'node:assert/strict';
import {adminViewRole} from '../src/utils/adminView.ts';
test('Admin preview can only reduce the Super Admin UI role',()=>{
 for(const role of ['admin','technician','sales_representative',undefined]){
   assert.equal(adminViewRole(role,true),role);
 }
 assert.equal(adminViewRole('super_admin',true),'admin');
 assert.equal(adminViewRole('super_admin',false),'super_admin');
});
