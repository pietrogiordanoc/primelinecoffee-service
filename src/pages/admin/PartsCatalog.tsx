import { useEffect, useRef, useState } from 'react';
import { Search, Plus, Upload, Pencil, Archive, RotateCcw, Package, ChevronLeft, ChevronRight } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useConfirm } from '@/contexts/ConfirmContext';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import { normalizeSearch, parsePartsRows, type CatalogPart, type ImportPart } from '@/utils/partsCatalog';
import * as XLSX from 'xlsx';

const PAGE_SIZE = 25;
export default function PartsCatalogPage() {
  const { confirm, alert } = useConfirm();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('active');
  const [sort, setSort] = useState('code');
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [parts, setParts] = useState<CatalogPart[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{id?: string; code: string; description: string} | null>(null);
  const [importRows, setImportRows] = useState<ImportPart[] | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const timer = setTimeout(async () => {
      try {
        let request = supabase.from('service_parts_catalog').select('id,code,description,is_active', { count: 'exact' });
        if (status !== 'all') request = request.eq('is_active', status === 'active');
        const search = normalizeSearch(query);
        if (search) request = request.ilike('search_text', `%${search}%`);
        const { data, count: total, error } = await request.order(sort).order('id').range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
        if (error) throw error;
        if (!cancelled) {
          setParts(data || []);
          setCount(total || 0);
          if (page > 0 && page * PAGE_SIZE >= (total || 0)) setPage(Math.max(0, Math.ceil((total || 0) / PAGE_SIZE) - 1));
        }
      } catch {
        if (!cancelled) { setParts([]); setCount(0); setError('Could not load the catalog. Please reload and try again.'); }
      } finally { if (!cancelled) setLoading(false); }
    }, 180);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, status, sort, page, revision]);

  async function savePart(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    try {
      const row = { code: editing.code.trim(), description: editing.description.trim(), updated_at: new Date().toISOString() };
      if (!row.code || !row.description) throw new Error('Part code and description are required.');
      const { error } = editing.id
        ? await supabase.from('service_parts_catalog').update(row).eq('id', editing.id).select('id').single()
        : await supabase.from('service_parts_catalog').insert(row).select('id').single();
      if (error) throw error;
      setEditing(null); setRevision(value => value + 1);
    } catch (e: any) { await alert(e.code === '23505' ? 'This part code already exists, including archived entries.' : (e.message || 'Unable to save part.'), 'Catalog'); }
    finally { setBusy(false); }
  }
  async function toggleActive(part: CatalogPart) {
    if (part.is_active && !await confirm({ title: 'Archive part?', message: 'This part will no longer appear in new reports. Existing reports retain their original code, description and quantity.', confirmText: 'Archive', cancelText: 'Cancel' })) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('service_parts_catalog').update({ is_active: !part.is_active, updated_at: new Date().toISOString() }).eq('id', part.id).select('id').single();
      if (error) throw error;
      setRevision(value => value + 1);
    } catch { await alert('Unable to update part.', 'Catalog'); }
    finally { setBusy(false); }
  }
  async function readImport(file?: File) {
    if (!file) return;
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, { header: 1, raw: false, defval: '' });
      const clean = parsePartsRows(rows);
      if (!clean.length) throw new Error('No parts found in the first sheet.');
      if (clean.length > 2000) throw new Error('Import up to 2,000 unique parts at a time.');
      setImportRows(clean);
    } catch (e: any) { await alert(e.message || 'Cannot read this file.', 'Import'); }
    finally { if (fileInput.current) fileInput.current.value = ''; }
  }
  async function importParts() {
    if (!importRows?.length) return;
    setBusy(true);
    try {
      // Ignore existing codes rather than overwrite names or re-enable archived parts.
      const { data, error } = await supabase.from('service_parts_catalog').upsert(importRows, { onConflict: 'normalized_code', ignoreDuplicates: true }).select('id');
      if (error) throw error;
      await alert(`Added ${data?.length || 0} parts. Skipped ${importRows.length - (data?.length || 0)} existing codes.`, 'Import complete');
      setImportRows(null); setPage(0); setRevision(value => value + 1);
    } catch (e: any) { await alert(e.message || 'Import failed.', 'Import'); }
    finally { setBusy(false); }
  }

  return <div className="space-y-4">
    <div className="flex items-start justify-between flex-wrap gap-3">
      <div><h1 className="text-xl md:text-2xl font-bold text-gray-900 flex items-center gap-2"><Package className="text-primary-600" size={24}/> Parts Catalog</h1>
      <p className="text-sm text-gray-500 mt-1">Maintain the parts technicians can choose in CF103 reports. This catalog does not track stock.</p></div>
      <div className="flex gap-2">
        <input ref={fileInput} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={event => void readImport(event.target.files?.[0])}/>
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => fileInput.current?.click()}><Upload size={15} className="mr-1.5"/>Import</Button>
        <Button size="sm" disabled={busy} onClick={() => setEditing({code:'',description:''})}><Plus size={16} className="mr-1.5"/>Add part</Button>
      </div>
    </div>
    {editing && <Card><form onSubmit={savePart} className="space-y-3">
      <h2 className="font-semibold">{editing.id ? 'Edit part' : 'Add part'}</h2>
      <div className="grid gap-3 md:grid-cols-[1fr_2fr]">
        <label className="text-sm">Part code<input required value={editing.code} onChange={e => setEditing({...editing,code:e.target.value})} className="mt-1 w-full border rounded-lg px-3 py-2"/></label>
        <label className="text-sm">Description<input required value={editing.description} onChange={e => setEditing({...editing,description:e.target.value})} className="mt-1 w-full border rounded-lg px-3 py-2"/></label>
      </div>
      <div className="flex justify-end gap-2"><Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => setEditing(null)}>Cancel</Button><Button size="sm" type="submit" loading={busy}>Save</Button></div>
    </form></Card>}
    {importRows && <Card><div className="space-y-2">
      <h2 className="font-semibold">Import preview</h2><p className="text-sm text-gray-600">{importRows.length} unique part codes from the first sheet. Existing codes will be skipped. No stock or location data will be imported.</p>
      <ul className="text-xs text-gray-700 divide-y border rounded-lg">{importRows.slice(0,5).map(part => <li key={part.code} className="py-2 px-3"><strong>{part.code}</strong> · {part.description}</li>)}</ul>
      <div className="flex justify-end gap-2"><Button variant="secondary" size="sm" disabled={busy} onClick={() => setImportRows(null)}>Cancel</Button><Button size="sm" loading={busy} onClick={importParts}>Import {importRows.length} parts</Button></div>
    </div></Card>}
    <Card>
      <div className="grid md:grid-cols-[1fr_auto_auto] gap-3 mb-4">
        <label className="flex items-center border rounded-lg px-3 gap-2"><Search size={17} className="text-gray-500" /><input aria-label="Search parts catalog" className="w-full outline-none py-2 text-sm" placeholder="Search code or description" value={query} onChange={e => {setQuery(e.target.value); setPage(0);}} /></label>
        <select aria-label="Part status" value={status} onChange={e => {setStatus(e.target.value);setPage(0);}} className="border rounded-lg px-3 py-2 text-sm"><option value="active">Active</option><option value="inactive">Archived</option><option value="all">All parts</option></select>
        <select aria-label="Sort parts" value={sort} onChange={e => {setSort(e.target.value);setPage(0);}} className="border rounded-lg px-3 py-2 text-sm"><option value="code">Sort by code</option><option value="description">Sort by description</option></select>
      </div>
      {error ? <p role="alert" className="text-sm text-red-600 py-4">{error}</p> : loading ? <p className="text-sm text-gray-500 py-4">Loading parts…</p> : parts.length === 0 ? <p className="text-sm text-gray-500 py-4">No parts found.</p> :
        <ul className="divide-y border border-gray-200 rounded-lg">{parts.map(part => <li className="flex gap-3 items-center p-3" key={part.id}>
          <div className="flex-1 min-w-0"><span className="text-sm font-semibold text-primary-700">{part.code}</span>{!part.is_active && <span className="ml-2 text-xs bg-gray-100 text-gray-600 rounded px-1.5">Archived</span>}<p className="text-sm text-gray-700 break-words">{part.description}</p></div>
          <div className="flex gap-1"><Button variant="ghost" size="sm" onClick={() => setEditing({id:part.id, code:part.code,description:part.description})} disabled={busy} title="Edit part" aria-label={`Edit ${part.code}`}><Pencil size={16}/></Button>
          <Button variant="ghost" size="sm" onClick={() => void toggleActive(part)} disabled={busy} title={part.is_active ? 'Archive part' : 'Reactivate part'} aria-label={`${part.is_active?'Archive':'Reactivate'} ${part.code}`}>{part.is_active?<Archive size={16}/>:<RotateCcw size={16}/>}</Button></div>
        </li>)}</ul>}
      <div className="flex justify-between items-center mt-4 text-xs text-gray-600"><span>{count} parts</span><div className="flex gap-2 items-center"><Button size="sm" variant="ghost" aria-label="Previous page" disabled={page===0||loading} onClick={()=>setPage(value=>value-1)}><ChevronLeft size={18}/></Button><span>Page {page+1} of {Math.max(1,Math.ceil(count/PAGE_SIZE))}</span><Button size="sm" variant="ghost" aria-label="Next page" disabled={(page+1)*PAGE_SIZE>=count||loading} onClick={()=>setPage(value=>value+1)}><ChevronRight size={18}/></Button></div></div>
    </Card>
  </div>;
}
