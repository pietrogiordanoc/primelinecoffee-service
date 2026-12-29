import { useEffect, useState } from 'react';
import { AlertTriangle, Search, X, ChevronDown } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { catalogSelection, normalizeSearch, type CatalogPart, type UsedPart } from '@/utils/partsCatalog';

interface Props {
  part: UsedPart;
  onChange: (value: UsedPart) => void;
  onRemove: () => void;
}
export default function PartPicker({ part, onChange, onRemove }: Props) {
  const [open, setOpen] = useState(!part.name && !part.source);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CatalogPart[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setResults([]);
    setFailed(false);
    const timer = setTimeout(async () => {
      try {
        let request = supabase.from('service_parts_catalog').select('id,code,description,is_active')
          .eq('is_active', true).order('code').limit(20);
        const search = normalizeSearch(query);
        if (search) request = request.ilike('search_text', `%${search}%`);
        const { data, error } = await request;
        if (!cancelled) {
          setFailed(Boolean(error));
          setResults(data || []);
          setLoading(false);
        }
      } catch {
        if (!cancelled) { setFailed(true); setLoading(false); }
      }
    }, 200);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [open, query]);
  return <div className="rounded-lg border border-gray-200 p-2.5 space-y-2 bg-white">
    <div className="flex items-start gap-2">
      <div className="flex-1 min-w-0">
        {part.source === 'other' ? (
          <div className="space-y-1">
            <label className="text-xs font-medium text-amber-800 flex items-center gap-1"><AlertTriangle size={13} /> Other — admin review</label>
            <input aria-label="Other part description" type="text" value={part.name} onChange={e => onChange({ ...part, name: e.target.value })} placeholder="Enter part description"
              className="w-full border border-amber-300 rounded-lg px-3 py-2 text-sm" required />
          </div>
        ) : (
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
            className="w-full flex items-center justify-between gap-2 p-2.5 border border-gray-300 rounded-lg text-left text-sm hover:border-primary-500">
            <span className="min-w-0">{part.name ? <><span className="font-semibold">{part.code ? part.code + ' · ' : ''}</span>{part.name}</> : 'Search parts catalog'}</span>
            <ChevronDown size={16} className="shrink-0 text-gray-500" />
          </button>
        )}
      </div>
      <label className="text-xs font-medium text-gray-600 shrink-0">Qty
        <input aria-label="Part quantity" type="number" min={1} step={1} value={part.quantity || ''} onChange={e => onChange({ ...part, quantity: Number(e.target.value) })}
          className="block w-16 border border-gray-300 rounded-lg px-2 py-2 text-sm" required />
      </label>
      <button type="button" aria-label="Remove part" onClick={onRemove} className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg" ><X size={18}/></button>
    </div>
    {part.source === 'other' && !open && <button type="button" onClick={() => setOpen(true)} className="text-xs text-primary-700 underline">Select a catalog part instead</button>}
    {open && <div className="border border-gray-200 rounded-lg overflow-hidden">
      <label className="flex items-center gap-2 px-3 border-b border-gray-200"><Search size={16} className="text-gray-500" />
        <input aria-label="Search by part code or description" autoFocus value={query} onChange={e => setQuery(e.target.value)}
          placeholder="Search code or description" className="w-full py-3 outline-none text-sm"/>
      </label>
      <div className="max-h-44 overflow-y-auto divide-y divide-gray-100">
        {loading ? <p className="px-3 py-3 text-xs text-gray-500">Searching…</p> :
          failed ? <p className="px-3 py-3 text-xs text-amber-800">Catalog unavailable. You can enter the part manually.</p> :
          results.length === 0 ? <p className="px-3 py-3 text-xs text-gray-500">No catalog parts found.</p> :
          results.map(item => <button key={item.id} type="button" className="w-full text-left px-3 py-2.5 hover:bg-primary-50 text-sm"
            onClick={() => { onChange(catalogSelection(item, part.quantity || 1)); setOpen(false); setQuery(''); }}>
            <span className="block font-semibold text-primary-700">{item.code}</span><span className="block text-gray-700">{item.description}</span>
          </button>)}
      </div>
      <button type="button" onClick={() => { onChange({ name: part.source === 'other' ? part.name : query.trim(), quantity: part.quantity || 1, source: 'other' }); setOpen(false); setQuery(''); }}
        className="w-full text-left px-3 py-3 text-sm font-medium text-amber-800 border-t bg-amber-50 hover:bg-amber-100">+ Other — enter manually</button>
    </div>}
  </div>;
}
