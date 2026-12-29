import {test} from 'node:test';
import assert from 'node:assert/strict';
import {platformHelpContext} from '../src/utils/platformHelpContext.ts';
test('each admin and technician workspace opens the matching guide',()=>{
 const examples={'/admin':'dashboard','/admin/companies':'companies','/admin/technicians':'coffee-staff','/admin/access-log':'access','/admin/parts':'parts','/admin/forms':'forms','/admin/help':'guide','/admin/reports':'history','/admin/trash':'trash','/admin/storage':'storage','/admin/settings':'settings','/admin/create-report/report/fixture':'draft','/admin/tech-mode/report/fixture/edit':'draft','/technician':'create','/technician/history':'history','/technician/staff':'staff-directory','/technician/help':'guide','/technician/report/fixture/view':'history','/staff/access-log':'access'};
 for(const [path,topic] of Object.entries(examples))assert.equal(platformHelpContext(path),topic,path);
});
