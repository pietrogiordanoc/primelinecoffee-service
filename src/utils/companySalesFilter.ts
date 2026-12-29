export interface CompanySalesInfo {
  source_salesperson?: string | null;
  sales_representative_id?: string | null;
}
export interface SalesRepresentative {
  id: string;
  full_name: string;
  email?: string;
  is_active: boolean;
}
export function normalizedSalesperson(name?: string | null) {
  return (name || '').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
}
export function sourceSalespeople(companies: CompanySalesInfo[]) {
  const values = new Map<string,string>();
  for (const company of companies) {
    const key = normalizedSalesperson(company.source_salesperson);
    if (key && !values.has(key)) values.set(key, company.source_salesperson!.trim());
  }
  return [...values].map(([value,label])=>({value:`source:${value}`,label})).sort((a,b)=>a.label.localeCompare(b.label,undefined,{sensitivity:'base'}));
}
export function matchesSalesperson(company: CompanySalesInfo, filter: string) {
  if (filter === 'all') return true;
  if (filter === 'no-salesperson') return !normalizedSalesperson(company.source_salesperson) && !company.sales_representative_id;
  if (filter === 'unlinked') return !company.sales_representative_id;
  if (filter.startsWith('source:')) return normalizedSalesperson(company.source_salesperson) === filter.slice(7);
  if (filter.startsWith('staff:')) return company.sales_representative_id === filter.slice(6);
  return false;
}

export function exactSalesRepresentative(name: string | null | undefined, staff: SalesRepresentative[]) {
  const key = normalizedSalesperson(name);
  if (!key) return undefined;
  const matches = staff.filter(rep => rep.is_active && normalizedSalesperson(rep.full_name) === key);
  return matches.length === 1 ? matches[0] : undefined;
}

export type ActiveSalespersonName = Pick<SalesRepresentative, 'id' | 'full_name' | 'is_active'>;

/** Display only: never assign the report's selected sales representative. */
export function companySalespersonName(company: CompanySalesInfo, staff: ActiveSalespersonName[]): string {
  const linked = staff.find(rep => rep.id === company.sales_representative_id && rep.is_active === true);
  return linked?.full_name?.trim() || company.source_salesperson?.trim() || 'Unassigned';
}
