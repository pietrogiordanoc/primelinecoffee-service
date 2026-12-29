import { companySalespersonName, type ActiveSalespersonName, type CompanySalesInfo } from '@/utils/companySalesFilter';

interface Props {
  company: CompanySalesInfo;
  staff: ActiveSalespersonName[];
  compact?: boolean;
}

/** Read-only company ownership information; independent of the report's editable salesperson. */
export default function CompanySalespersonField({ company, staff, compact = false }: Props) {
  const name = companySalespersonName(company, staff);
  return compact ? (
    <p className="text-xs text-gray-600 mt-1 leading-tight break-words">
      <span className="font-medium">Salesperson:</span> <span className="text-gray-900 font-semibold">{name}</span>
    </p>
  ) : (
    <div>
      <p className="text-xs font-medium text-gray-600 mb-0.5">Salesperson</p>
      <p className="text-sm md:text-base font-semibold text-gray-900 break-words">{name}</p>
    </div>
  );
}
