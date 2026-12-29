import type { Company } from '@/types';

export type DirectoryCompany = Pick<Company,
  'id' | 'name' | 'customer_code' | 'city' | 'address' | 'state' | 'postal_code' |
  'contact_name' | 'contact_email' | 'contact_phone' | 'is_active' | 'parent_company_id' |
  'branch_name' | 'is_branch' | 'source_salesperson' | 'sales_representative_id' | 'external_ship_to'
>;

export const DIRECTORY_FIELDS = 'id,name,customer_code,city,address,state,postal_code,contact_name,contact_email,contact_phone,is_active,parent_company_id,branch_name,is_branch,source_salesperson,sales_representative_id,external_ship_to';
export const DIRECTORY_BATCH = 500;

type DirectoryPage = { rows: DirectoryCompany[]; count: number | null };
type ReadPage = (afterId: string | null, limit: number, includeCount: boolean) => Promise<DirectoryPage>;

/** Fetch compact directory rows using stable keyset pagination. Never silently
 * truncate at PostgREST's default row limit, or return partial search results.
 */
export async function collectCompanyDirectory(readPage: ReadPage): Promise<DirectoryCompany[]> {
  const result: DirectoryCompany[] = [];
  let cursor: string | null = null;
  let total: number | null = null;
  while (true) {
    const first = cursor === null;
    const { rows, count } = await readPage(cursor, DIRECTORY_BATCH, first);
    if (!Array.isArray(rows)) throw new Error('Invalid company directory response');
    if (first) total = count;
    if (!rows.length) {
      if (total !== null && result.length < total) throw new Error('Company directory changed while loading');
      return result;
    }
    for (const company of rows) {
      if (!company.id || (cursor !== null && company.id <= cursor)) throw new Error('Invalid company directory page order');
      result.push(company);
      cursor = company.id;
    }
    // Count is obtained once; a short page alone is not proof of completion
    // because a deployment may impose a lower server-side row limit.
    if (total !== null && result.length >= total) return result;
  }
}

export interface CompanyGroup {
  parent: DirectoryCompany;
  branches: DirectoryCompany[];
}

/** Keep branches with their parent and search the complete loaded directory.
 * An active branch whose parent is inactive/missing is still selectable.
 */
export function groupCompanyDirectory(companies: DirectoryCompany[], search: string, direction: 'asc' | 'desc'): CompanyGroup[] {
  const byId = new Map(companies.map(company=>[company.id,company]));
  const children = new Map<string,DirectoryCompany[]>();
  const parents: DirectoryCompany[] = [];
  for (const company of companies) {
    if (company.parent_company_id && byId.has(company.parent_company_id)) {
      const branches = children.get(company.parent_company_id) || [];
      branches.push(company); children.set(company.parent_company_id, branches);
    } else parents.push(company);
  }
  const query = search.trim().toLowerCase();
  const phoneDigits = /^[\d+() .-]+$/.test(query) ? query.replace(/\D/g,'') : '';
  const matches = (company: DirectoryCompany) => !query || [company.name,company.branch_name,company.customer_code,
    company.external_ship_to,company.address,company.city,company.contact_phone]
    .some(value => (value||'').toLowerCase().includes(query))
    || (phoneDigits.length>=2 && (company.contact_phone||'').replace(/\D/g,'').includes(phoneDigits));
  const order = direction === 'asc' ? 1 : -1;
  return parents.sort((a,b)=>a.name.localeCompare(b.name)*order||a.id.localeCompare(b.id))
    .flatMap(parent=>{
      const allBranches = (children.get(parent.id)||[]).sort((a,b)=>(a.branch_name||a.name).localeCompare(b.branch_name||b.name)||a.id.localeCompare(b.id));
      const branches = matches(parent) ? allBranches : allBranches.filter(matches);
      return matches(parent) || branches.length ? [{parent,branches}] : [];
    });
}
