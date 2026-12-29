/** Resolve contextual help from the current route, without reading IDs or query parameters. */
export function platformHelpContext(pathname:string):string {
 const parts=pathname.split('/').filter(Boolean);
 const [area,page,child]=parts;
 if(area==='admin'){
  if(page==='create-report'||page==='tech-mode'){
   if(child==='report')return parts.includes('view')||parts.includes('amend')?'history':'draft';
   if(child==='history')return 'history';
   if(child==='staff')return 'staff-directory';
   return 'create';
  }
  if(page==='reports')return 'history';
  const map:Record<string,string>={companies:'companies',technicians:'coffee-staff','access-log':'access',parts:'parts',forms:'forms','form-builder':'forms',help:'guide',trash:'trash',storage:'storage',settings:'settings','technician-view':'tech-mode'};
  return page?map[page]||'dashboard':'dashboard';
 }
 if(area==='technician'){
  if(page==='report')return parts.includes('view')||parts.includes('amend')?'history':'draft';
  const map:Record<string,string>={history:'history',staff:'staff-directory',help:'guide'};
  return page?map[page]||'create':'create';
 }
 if(area==='staff') return 'access';
 return 'signin';
}
