import { AlertTriangle } from 'lucide-react';

export default function CompanyInformationBadge({ missing }: { missing?: string[] }) {
  if (!missing?.length) return null;
  return (
    <span title={`Missing: ${missing.join(', ')}`} className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 whitespace-nowrap">
      <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
      Info pending
    </span>
  );
}
