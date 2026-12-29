import test from 'node:test';
import assert from 'node:assert/strict';
import { COMPANY_GRID_CLASS, COMPANY_GRID_DESKTOP_QUERY, defaultCompanyPageSize } from '../src/utils/companyGrid.ts';
import { clampPage, resultRange } from '../src/utils/pagination.ts';
import { readFile } from 'node:fs/promises';

test('company grid remains one column on mobile and increases across desktop breakpoints',()=>{
  assert.match(COMPANY_GRID_CLASS,/\bgrid-cols-1\b/);
  assert.match(COMPANY_GRID_CLASS,/\bmd:grid-cols-2\b/);
  assert.match(COMPANY_GRID_CLASS,/\bxl:grid-cols-3\b/);
  assert.match(COMPANY_GRID_CLASS,/\b2xl:grid-cols-4\b/);
  assert.match(COMPANY_GRID_CLASS,/\bitems-start\b/);
  assert.equal(COMPANY_GRID_DESKTOP_QUERY,'(min-width: 1024px)');
  assert.equal(defaultCompanyPageSize(false),10);
  assert.equal(defaultCompanyPageSize(true),24);
  assert.deepEqual(resultRange(768,24,32),[745,768]);
  assert.equal(clampPage(32,10,24),1);
});

test('both parent and branch selection keep accessible native controls and actual IDs',async()=>{
  const home=await readFile('src/pages/technician/Home.tsx','utf8');
  assert.match(home,/className=\{COMPANY_GRID_CLASS\}/);
  assert.match(home,/setSelectedCompany\(company\)/);
  assert.match(home,/setSelectedCompany\(branch\)/);
  assert.match(home,/aria-expanded=\{isExpanded\}/);
  assert.match(home,/aria-haspopup="dialog"/);
  assert.match(home,/company=\$\{selectedCompany\.id\}/);
  assert.match(home,/pageSizeChosen/);
});
