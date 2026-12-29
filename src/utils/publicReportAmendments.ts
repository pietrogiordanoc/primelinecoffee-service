/** The public share endpoint exposes only customer-facing correction text and time. */
export interface PublicReportAmendment {
  reason: string;
  created_at: string | null;
}
export function normalizePublicReportAmendments(value:unknown):PublicReportAmendment[] {
  if(!Array.isArray(value))return [];
  return value.flatMap(item=>{
    if(!item||typeof item!=='object'||typeof item.reason!=='string'||!item.reason.trim())return [];
    const timestamp=typeof item.created_at==='string'?Date.parse(item.created_at):NaN;
    return [{reason:item.reason,created_at:Number.isFinite(timestamp)?new Date(timestamp).toISOString():null}];
  });
}
