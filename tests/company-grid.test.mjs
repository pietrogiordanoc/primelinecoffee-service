import test from 'node:test';
import assert from 'node:assert/strict';
import { COMPANY_GRID_CLASS, COMPANY_GRID_DESKTOP_QUERY, defaultCompanyPageSize, fitCompanyPageSize, companyGridColumns } from '../src/utils/companyGrid.ts';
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
  assert.match(home,/pageSizeMode/);
  assert.match(home,/Fit screen/);
  assert.match(home,/window.addEventListener\('resize', update\)/);
});

test('Fit screen uses available height and columns while preserving ten on mobile',()=>{
  assert.equal(fitCompanyPageSize(1873,947),48);
  assert.equal(fitCompanyPageSize(1920,1080),56);
  assert.equal(fitCompanyPageSize(1366,768),27);
  assert.equal(fitCompanyPageSize(1100,768),18);
  assert.equal(fitCompanyPageSize(768,947),10);
  assert.equal(fitCompanyPageSize(390,844),10);
  assert.equal(companyGridColumns(1024),2);
  assert.equal(companyGridColumns(1280),3);
  assert.equal(companyGridColumns(1536),4);
  assert.equal(fitCompanyPageSize(1873,400),12);
  assert.equal(fitCompanyPageSize(3000,5000),120);
  assert.deepEqual(resultRange(768,48,16),[721,768]);
  assert.equal(clampPage(32,768,48),16);
});
