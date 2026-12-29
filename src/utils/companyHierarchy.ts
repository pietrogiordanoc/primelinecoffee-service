import type { Company } from '@/types';

export type CompanyStructure = 'main' | 'branch';
type HierarchyCompany = Pick<Company, 'id' | 'name' | 'customer_code' | 'external_ship_to' | 'city' | 'address' | 'is_active' | 'is_branch' | 'parent_company_id' | 'branch_name'>;
export interface HierarchyUpdate { id:string; parent_company_id:string|null; branch_name:string|null; is_branch:boolean }

export function countBranches(companies: HierarchyCompany[], companyId: string): number {
  return companies.filter(company => company.parent_company_id === companyId).length;
}

export function eligibleMainCompanies(companies: HierarchyCompany[], companyId: string, search = '') {
  const query = search.trim().toLowerCase();
  return companies.filter(company => company.id !== companyId && company.is_active === true && company.is_branch === false && !company.parent_company_id
      && [company.name,company.customer_code,company.external_ship_to,company.city,company.address].some(value=>(value||'').toLowerCase().includes(query)))
    .sort((a,b)=>a.name.localeCompare(b.name,'en-US')||a.customer_code.localeCompare(b.customer_code,'en-US'));
}

export function hierarchyChangeError(company: HierarchyCompany, catalog: HierarchyCompany[], structure: CompanyStructure, parentId: string, branchName: string): string | null {
  if (structure === 'branch') {
    if (countBranches(catalog, company.id)) return 'Move existing branches individually before changing this company to a branch.';
    if (!parentId || !eligibleMainCompanies(catalog,company.id).some(parent=>parent.id===parentId)) return 'Select an active main company.';
    if (!branchName.trim() || branchName.trim().length>200) return 'Enter a branch / location name (1–200 characters).';
  }
  return null;
}

export function hierarchyHasChanged(company: HierarchyCompany, structure: CompanyStructure, parentId: string, branchName: string): boolean {
  const isBranch=structure==='branch';
  return (company.is_branch!==isBranch || (company.parent_company_id??null)!==(isBranch?parentId:null) || (company.branch_name??null)!==(isBranch?branchName.trim():null));
}
