export const companyInformationFields = [
  ['name', 'Company name'],
  ['address', 'Street address'],
  ['city', 'City'],
  ['state', 'State/Province'],
  ['postal_code', 'ZIP/Postal code'],
  ['contact_name', 'Contact name'],
  ['contact_phone', 'Contact phone'],
  ['contact_email', 'Contact email'],
] as const;

export type CompanyInformation = Partial<Record<(typeof companyInformationFields)[number][0] | 'branch_name', string | null>> & {
  is_branch?: boolean | null;
  parent_company_id?: string | null;
};

export function missingCompanyInformation(company: CompanyInformation): string[] {
  const missing = companyInformationFields
    .filter(([key]) => !company[key]?.trim())
    .map(([, label]) => label as string);
  if ((company.is_branch || company.parent_company_id) && !company.branch_name?.trim()) {
    missing.push('Branch / Location name');
  }
  return missing;
}
