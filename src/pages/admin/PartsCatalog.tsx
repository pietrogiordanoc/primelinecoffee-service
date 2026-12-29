import PlatformHelpButton from '@/components/ui/PlatformHelpButton';
import { useEffect, useRef, useState } from 'react';
import { Search, Plus, Upload, Pencil, EyeOff, Eye, Package, Copy, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useConfirm } from '@/contexts/ConfirmContext';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Modal from '@/components/ui/Modal';
import ListPagination from '@/components/ui/ListPagination';
import { clampPage } from '@/utils/pagination';
import { normalizeSearch, parsePartsRows, type CatalogPart, type ImportPart } from '@/utils/partsCatalog';
import * as XLSX from 'xlsx';

export default function PartsCatalogPage() {
  const { confirm, alert } = useConfirm();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState('code');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const listTop = useRef<HTMLDivElement>(null);
  const [revision, setRevision] = useState(0);
  const [parts, setParts] = useState<CatalogPart[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{id?: string; copiedFrom?: string; code: string; description: string} | null>(null);
  const [editorError, setEditorError] = useState('');
  const [importRows, setImportRows] = useState<ImportPart[] | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const timer = setTimeout(async () => {
      try {
        const request = () => {
          let result = supabase.from('service_parts_catalog').select('id,code,description,is_active', { count: 'exact' });
          if (status !== 'all') result = result.eq('is_active', status === 'active');
          const search = normalizeSearch(query);
          if (search) result = result.ilike('search_text', `%${search}%`);
          return result.order(sort).order('id');
        };
        let response = await request().range((page - 1) * pageSize, page * pageSize - 1);
        // When an archive removes a last page, obtain the count then clamp.
        if (page > 1 && (response.status === 416 || response.error?.code === 'PGRST103')) {
          response = await request().range(0, pageSize - 1);
        }
        const { data, count: total, error } = response;
        if (error) throw error;
        if (!cancelled) {
          setParts(data || []);
          setCount(total || 0);
          const validPage = clampPage(page, total || 0, pageSize);
          if (validPage !== page) setPage(validPage);
        }
      } catch {
        if (!cancelled) { setParts([]); setCount(0); setError('Could not load the catalog. Please reload and try again.'); }
      } finally { if (!cancelled) setLoading(false); }
    }, 180);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, status, sort, page, pageSize, revision]);

  function openEditor(part?: CatalogPart, copy = false) {
    setEditing(part ? copy
      ? { copiedFrom: part.code, code: '', description: part.description }
      : { id: part.id, code: part.code, description: part.description }
      : { code: '', description: '' });
    setEditorError('');
  }
  async function deletePart(part: CatalogPart) {
    if (!await confirm({
      title: 'Delete part permanently?',
      message: `Delete ${part.code}? Parts used in any existing report cannot be deleted. Hide those parts instead.`,
      confirmText: 'Delete', cancelText: 'Cancel', danger: true,
    })) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('delete_unused_service_part', { p_part_id: part.id });
      if (error) throw error;
      if (data !== true) await alert('This part no longer exists. The catalog will refresh.', 'Catalog');
      if (editing?.id === part.id) setEditing(null);
      setRevision(value => value + 1);
    } catch (e: any) {
      await alert(e.code === '23503' ? 'This part is used in a report and cannot be deleted. Use Hide to remove it from new reports.' : 'Unable to delete part. Please try again or hide it instead.', 'Catalog');
    } finally { setBusy(false); }
  }

  async function savePart(e: React.FormEvent) {
    e.preventDefault();
    if (!editing || busy) return;
    setEditorError('');
    setBusy(true);
    try {
      const row = { code: editing.code.trim(), description: editing.description.trim(), updated_at: new Date().toISOString() };
      if (!row.code || !row.description) throw new Error('Part code and description are required.');
      const { error } = editing.id
        ? await supabase.from('service_parts_catalog').update(row).eq('id', editing.id).select('id').single()
        : await supabase.from('service_parts_catalog').insert(row).select('id').single();
      if (error) throw error;
      setEditing(null); setRevision(value => value + 1);
    } catch (e: any) { setEditorError(e.code === '23505' ? 'This part code already exists, including hidden entries.' : (e.message || 'Unable to save part.')); }
    finally { setBusy(false); }
  }
  async function toggleActive(part: CatalogPart) {
    if (part.is_active && !await confirm({ title: 'Hide part from technicians?', message: 'This part will no longer appear in new reports. Existing reports retain their original code, description and quantity.', confirmText: 'Hide', cancelText: 'Cancel' })) return;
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
      setImportRows(null); setPage(1); setRevision(value => value + 1);
    } catch (e: any) { await alert(e.message || 'Import failed.', 'Import'); }
    finally { setBusy(false); }
  }

  const pagination = (position: 'top' | 'bottom') => (
    <ListPagination position={position} page={page} pageSize={pageSize} total={count} itemLabel="parts" loading={loading}
      onPageChange={next => { setPage(next); if (position === 'bottom') listTop.current?.scrollIntoView({ block: 'start' }); }}
      onPageSizeChange={size => { setPageSize(size); setPage(1); if (position === 'bottom') listTop.current?.scrollIntoView({ block: 'start' }); }} />
  );
  return <div className="space-y-4">
    <div className="flex items-start justify-between flex-wrap gap-3">
      <div><div className="inline-flex items-center gap-1.5 min-w-0"><h1 className="text-xl md:text-2xl font-bold text-gray-900 flex items-center gap-2">Parts Catalog</h1><PlatformHelpButton/></div>
      <p className="text-sm text-gray-500 mt-1">Maintain the parts technicians can choose in CF103 reports. This catalog does not track stock.</p></div>
      <div className="flex gap-2">
        <input ref={fileInput} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={event => void readImport(event.target.files?.[0])}/>
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => fileInput.current?.click()}><Upload size={15} className="mr-1.5"/>Import</Button>
        <Button size="sm" disabled={busy} onClick={() => openEditor()}><Plus size={16} className="mr-1.5"/>Add part</Button>
      </div>
    </div>
    <Modal isOpen={!!editing} onClose={() => { if (!busy) setEditing(null); }} title={editing?.id ? 'Edit part' : editing?.copiedFrom ? 'Duplicate part' : 'Add part'} size="md" showCloseButton={!busy}>
      {editing && <form onSubmit={savePart} className="space-y-4" noValidate>
      {editing.copiedFrom && <p className="text-sm text-gray-600">Copied from {editing.copiedFrom}. Enter a new unique part code to save as a separate item.</p>}
      <div className="grid gap-3">
        <label className="text-sm font-medium">Part code<input autoFocus required disabled={busy} value={editing.code} onChange={e => setEditing({...editing,code:e.target.value})} className="mt-1 w-full border rounded-lg px-3 py-2"/></label>
        <label className="text-sm font-medium">Description<textarea rows={3} required disabled={busy} value={editing.description} onChange={e => setEditing({...editing,description:e.target.value})} className="mt-1 w-full border rounded-lg px-3 py-2"/></label>
      </div>
      {editorError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{editorError}</p>}
      <div className="flex justify-end gap-2"><Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => setEditing(null)}>Cancel</Button><Button size="sm" type="submit" loading={busy}>Save</Button></div>
    </form>} </Modal>
    {importRows && <Card><div className="space-y-2">
      <h2 className="font-semibold">Import preview</h2><p className="text-sm text-gray-600">{importRows.length} unique part codes from the first sheet. Existing codes will be skipped. No stock or location data will be imported.</p>
      <ul className="text-xs text-gray-700 divide-y border rounded-lg">{importRows.slice(0,5).map(part => <li key={part.code} className="py-2 px-3"><strong>{part.code}</strong> · {part.description}</li>)}</ul>
      <div className="flex justify-end gap-2"><Button variant="secondary" size="sm" disabled={busy} onClick={() => setImportRows(null)}>Cancel</Button><Button size="sm" loading={busy} onClick={importParts}>Import {importRows.length} parts</Button></div>
    </div></Card>}
    <Card>
      <div className="grid md:grid-cols-[1fr_auto_auto] gap-3 mb-4">
        <label className="flex items-center border rounded-lg px-3 gap-2"><Search size={17} className="text-gray-500" /><input aria-label="Search parts catalog" className="w-full outline-none py-2 text-sm" placeholder="Search code or description" value={query} onChange={e => {setQuery(e.target.value); setPage(1);}} /></label>
        <select aria-label="Part status" value={status} onChange={e => {setStatus(e.target.value);setPage(1);}} className="border rounded-lg px-3 py-2 text-sm"><option value="all">All parts</option><option value="active">Visible</option><option value="inactive">Hidden</option></select>
        <select aria-label="Sort parts" value={sort} onChange={e => {setSort(e.target.value);setPage(1);}} className="border rounded-lg px-3 py-2 text-sm"><option value="code">Sort by code</option><option value="description">Sort by description</option></select>
      </div>
      <div ref={listTop} className="scroll-mt-4" />
      {pagination('top')}
      {error ? <p role="alert" className="text-sm text-red-600 py-4">{error}</p> : loading ? <p className="text-sm text-gray-500 py-4">Loading parts…</p> : parts.length === 0 ? <p className="text-sm text-gray-500 py-4">No parts found.</p> :
        <ul className="divide-y border border-gray-200 rounded-lg">{parts.map(part => <li className={`flex flex-wrap sm:flex-nowrap gap-2 sm:gap-3 items-center p-3 ${part.is_active ? '' : 'bg-gray-50'}`} key={part.id}>
          <div className="flex-1 min-w-[10rem]"><span className={`text-sm font-semibold ${part.is_active ? 'text-primary-700' : 'text-gray-500'}`}>{part.code}</span>{!part.is_active && <span className="ml-2 text-xs bg-gray-100 text-gray-600 rounded px-1.5">Hidden</span>}<p className={`text-sm break-words ${part.is_active ? 'text-gray-700' : 'text-gray-500'}`}>{part.description}</p></div>
          <div className="ml-auto flex gap-1"><Button variant="ghost" size="sm" onClick={() => openEditor(part)} disabled={busy} title="Edit part" aria-label={`Edit ${part.code}`}><Pencil size={16}/></Button>
          <Button variant="ghost" size="sm" onClick={() => openEditor(part, true)} disabled={busy} title="Duplicate part" aria-label={`Duplicate ${part.code}`}><Copy size={16}/><span className="hidden lg:inline ml-1">Duplicate</span></Button>
          <Button variant="ghost" size="sm" onClick={() => void toggleActive(part)} disabled={busy} title={part.is_active ? 'Hide from technicians' : 'Show to technicians'} aria-label={`${part.is_active?'Hide':'Show'} ${part.code}`}>{part.is_active?<EyeOff size={16}/>:<Eye size={16}/>}</Button>
          <Button variant="ghost" size="sm" className="text-red-600 hover:bg-red-50" onClick={() => void deletePart(part)} disabled={busy} title="Delete unused part" aria-label={`Delete ${part.code}`}><Trash2 size={16}/></Button></div>
        </li>)}</ul>}
      {pagination('bottom')}
    </Card>
  </div>;
}
