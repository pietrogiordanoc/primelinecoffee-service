import type { ReportSummary } from '@/types';

const clean = (value: string | null | undefined) => typeof value === 'string' ? value.trim() : '';

export function companyMobileDetails(company: {address?: string|null; city?:string|null; contact_phone?: string|null}, includeCity=false): string {
  const location=[clean(company.address),includeCity?clean(company.city):''].filter(Boolean).join(', ');
  return [location,clean(company.contact_phone)].filter(Boolean).join(' · ');
}

export interface PersonalReportContext {
  id: string;
  service_type?: string | null;
  companies?: { address?: string|null; city?:string|null; branch_name?:string|null } | null;
}

export function personalReportLocation(context?: PersonalReportContext): string {
  const c=context?.companies;
  return [clean(c?.branch_name),[clean(c?.address),clean(c?.city)].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
}
export function personalReportDescription(report: Pick<ReportSummary,'report_code'|'form_name'>, context?: PersonalReportContext): string {
  return [clean(report.report_code),clean(report.form_name),clean(context?.service_type)]
    .filter((value,index,all)=>Boolean(value)&&all.indexOf(value)===index).join(' · ');
}
