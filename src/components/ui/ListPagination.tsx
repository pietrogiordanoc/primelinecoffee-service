import { ChevronLeft, ChevronRight } from 'lucide-react';
import { clampPage, pageCount, pageWindow, resultRange } from '@/utils/pagination';

interface Props {
  page: number;
  pageSize: number;
  total: number;
  itemLabel: string;
  detail?: string;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  loading?: boolean;
  position: 'top' | 'bottom';
  fitSize?: number;
  fitSelected?: boolean;
  onFitChange?: () => void;
  grouped?: boolean;
}

const numberFormat = new Intl.NumberFormat('en-US');
const buttonClass = 'inline-flex h-8 min-w-8 items-center justify-center rounded-md px-1 text-xs font-medium tabular-nums sm:h-9 sm:min-w-9 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:opacity-40';

export default function ListPagination({ page, pageSize, total, itemLabel, detail, onPageChange, onPageSizeChange, loading = false, position, fitSize, fitSelected, onFitChange, grouped = false }: Props) {
  const totalPages = pageCount(total, pageSize);
  const current = clampPage(page, total, pageSize);
  const [first, last] = resultRange(total, pageSize, current);
  const range = total ? `${numberFormat.format(first)}–${numberFormat.format(last)} of ${numberFormat.format(total)} ${itemLabel}` : `0 ${itemLabel}`;

  return (
    <nav aria-label={`${itemLabel} pagination (${position})`} aria-busy={loading}
      className={`${grouped?'flex flex-wrap items-center justify-start sm:justify-end gap-x-3 gap-y-2':'grid grid-cols-2 items-center gap-x-2 gap-y-2 lg:grid-cols-[1fr_auto_1fr]'} bg-gray-50/60 px-3 py-1.5 ${position === 'top' ? 'border-b border-gray-200 rounded-t-lg' : 'border-t border-gray-200 rounded-b-lg'}`}>
      <p className="text-xs text-gray-600 tabular-nums" aria-live={position === 'top' ? 'polite' : undefined}>
        <span className="font-medium text-gray-800">{loading ? 'Loading…' : range}</span>
        {!loading && detail && <span className="block text-[11px] text-gray-500">{detail}</span>}
      </p>
      <div className={grouped?"flex items-center justify-center gap-0.5 sm:gap-1":"col-span-2 row-start-2 flex items-center justify-center gap-0.5 lg:col-span-1 lg:row-start-1 sm:gap-1"} role="group" aria-label="Page numbers">
        <button type="button" aria-label="Previous page" title="Previous page" disabled={loading || current === 1}
          onClick={() => onPageChange(current - 1)} className={`${buttonClass} border border-gray-200 bg-white text-gray-700 hover:bg-gray-100`}>
          <ChevronLeft size={17} aria-hidden="true"/>
        </button>
        {pageWindow(totalPages, current).map(token => typeof token === 'number' ? (
          <button type="button" key={token} aria-label={`Page ${token}`} aria-current={token === current ? 'page' : undefined}
            disabled={loading} onClick={() => { if (token !== current) onPageChange(token); }}
            className={`${buttonClass} ${token === current ? 'bg-primary-600 text-white shadow-sm' : 'text-gray-700 hover:bg-gray-100'}`}>
            {numberFormat.format(token)}
          </button>
        ) : <span key={token} aria-hidden="true" className="inline-flex h-8 min-w-5 items-center justify-center text-gray-500">…</span>)}
        <button type="button" aria-label="Next page" title="Next page" disabled={loading || current === totalPages}
          onClick={() => onPageChange(current + 1)} className={`${buttonClass} border border-gray-200 bg-white text-gray-700 hover:bg-gray-100`}>
          <ChevronRight size={17} aria-hidden="true"/>
        </button>
      </div>
      <label className="flex items-center justify-end gap-1.5 whitespace-nowrap text-xs text-gray-600">
        <span>Per page</span>
        <select aria-label={`${itemLabel} per page (${position})`} value={fitSelected?'fit':pageSize} disabled={loading}
          onChange={event => event.target.value==='fit' ? onFitChange?.() : onPageSizeChange(Number(event.target.value))}
          className="h-8 rounded-md border border-gray-200 bg-white px-2 text-xs font-medium text-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 disabled:opacity-50">
          {fitSize&&<option value="fit">Fit screen ({fitSize})</option>}{fitSize&&<option value={10}>10</option>}<option value={25}>25</option><option value={50}>50</option><option value={100}>100</option>
        </select>
      </label>
    </nav>
  );
}
