import PlatformHelpButton from '@/components/ui/PlatformHelpButton';
import { useEffect, useState } from 'react';
import { Search, Plus, Pencil, Eye, EyeOff, ChevronRight } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import TechnicianGuideIcon from '@/components/ui/TechnicianGuideIcon';
import ListPagination from '@/components/ui/ListPagination';
import { clampPage } from '@/utils/pagination';

type Article = { id: string; title: string; category: string; content: string; is_published: boolean; updated_at: string };
type Draft = Omit<Article, 'id' | 'updated_at'> & { id?: string };
const blank: Draft = {title:'',category:'Getting started',content:'',is_published:false};

export default function HelpGuide({manage=false}:{manage?:boolean}) {
  const role=useAuthStore(s=>s.userProfile?.role);
  const admin=manage && (role==='admin'||role==='super_admin');
  const [articles,setArticles]=useState<Article[]>([]);
  const [query,setQuery]=useState('');
  const [status,setStatus]=useState('all');
  const [page,setPage]=useState(1);
  const [pageSize,setPageSize]=useState(25);
  const [count,setCount]=useState(0);
  const [revision,setRevision]=useState(0);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [reading,setReading]=useState<Article|null>(null);
  const [editing,setEditing]=useState<Draft|null>(null);
  const [busy,setBusy]=useState(false);
  const [editorError,setEditorError]=useState('');

  useEffect(()=>{
    let cancelled=false;
    setLoading(true);setError('');setArticles([]);
    const timeout=setTimeout(async()=>{
      try{
        let request=supabase.from('coffee_help_articles').select('id,title,category,content,is_published,updated_at',{count:'exact'});
        if(!admin || status==='published')request=request.eq('is_published',true);
        if(admin && status==='draft')request=request.eq('is_published',false);
        // PostgREST receives a single escaped pattern, not a raw filter expression.
        const term=query.trim().replace(/[\\%_]/g,'\\$&');
        if(term)request=request.ilike('search_text',`%${term}%`);
        const {data,count:total,error}=await request.order('category').order('title').order('id').range((page-1)*pageSize,page*pageSize-1);
        if(error)throw error;
        if(!cancelled){
          setArticles(data||[]);setCount(total||0);
          const valid=clampPage(page,total||0,pageSize);if(valid!==page)setPage(valid);
        }
      }catch{if(!cancelled){setError('Unable to load the guide. Please try again.');setCount(0);}}
      finally{if(!cancelled)setLoading(false);}
    },150);
    return ()=>{cancelled=true;clearTimeout(timeout)};
  },[admin,query,status,page,pageSize,revision]);

  function openEditor(article?:Article){
    setEditing(article?{...article}:{...blank});setEditorError('');
  }
  async function save(e:React.FormEvent){
    e.preventDefault();if(!admin||!editing||busy)return;
    const row={title:editing.title.trim(),category:editing.category.trim(),content:editing.content.trim(),is_published:editing.is_published,updated_at:new Date().toISOString()};
    if(!row.title||!row.category||!row.content){setEditorError('Title, category and article content are required.');return;}
    setBusy(true);setEditorError('');
    try{
      const request=editing.id?supabase.from('coffee_help_articles').update(row).eq('id',editing.id):supabase.from('coffee_help_articles').insert(row);
      const {error}=await request.select('id').single();if(error)throw error;
      setEditing(null);setRevision(r=>r+1);
    }catch{setEditorError('Unable to save this article. Please try again.');}
    finally{setBusy(false);}
  }
  const pager={page,pageSize,total:count,itemLabel:'articles',onPageChange:setPage,onPageSizeChange:(n:number)=>{setPageSize(n);setPage(1)},loading};

  return <section className="space-y-4">
    <div className="flex items-start justify-between gap-3">
      <div><div className="inline-flex items-center gap-1.5 min-w-0"><h1 className="flex items-center gap-2 text-xl font-semibold text-gray-900">Technician Guide</h1><PlatformHelpButton/></div>
      <p className="text-sm text-gray-600 mt-1">Coffee equipment, service procedures and practical reference maintained by operations staff.</p></div>
      {admin&&<Button onClick={()=>openEditor()}><Plus className="w-4 h-4 mr-1"/> Add article</Button>}
    </div>
    <div className="flex flex-col sm:flex-row gap-2">
      <div className="relative flex-1"><Search className="absolute left-3 top-3 w-4 h-4 text-gray-400"/><input aria-label="Search articles" placeholder="Search guides…" value={query} onChange={e=>{setQuery(e.target.value);setPage(1)}} className="w-full rounded-lg border border-gray-300 pl-9 pr-3 py-2.5 text-sm bg-white"/></div>
      {admin&&<select aria-label="Publication status" value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"><option value="all">All articles</option><option value="published">Published</option><option value="draft">Draft / Hidden</option></select>}
    </div>
    {error&&<div role="alert" className="p-3 bg-red-50 text-red-700 rounded-lg text-sm">{error} <button type="button" className="underline" onClick={()=>setRevision(r=>r+1)}>Retry</button></div>}
    <div className="bg-white rounded-lg border border-gray-200">
      <ListPagination {...pager} position="top"/>
      {!loading&&!error&&!articles.length&&<p className="p-5 text-sm text-gray-500">No matching articles.</p>}
      <div className="divide-y divide-gray-200">
        {articles.map(article=><div key={article.id} className={`flex items-center gap-2 p-3 ${!article.is_published?'bg-gray-50':''}`}>
          <button type="button" onClick={()=>setReading(article)} className="flex-1 text-left min-w-0 flex items-center justify-between gap-3 py-1"><div className="min-w-0"><span className="text-xs font-medium text-primary-700">{article.category}</span><p className="font-semibold text-sm text-gray-900 break-words">{article.title}</p>{admin&&<span className={`text-xs ${article.is_published?'text-green-700':'text-gray-500'}`}>{article.is_published?'Published':'Draft / Hidden'}</span>}</div><ChevronRight className="w-4 h-4 text-gray-400 shrink-0"/></button>
          {admin&&<button type="button" title="Edit article" aria-label={`Edit ${article.title}`} onClick={()=>openEditor(article)} className="p-3 rounded-lg hover:bg-gray-100 text-primary-700"><Pencil className="w-4 h-4"/></button>}
        </div>)}
      </div>
      <ListPagination {...pager} position="bottom"/>
    </div>
    <Modal isOpen={!!reading} onClose={()=>setReading(null)} title={reading?.title} size="lg">
      {reading&&<><p className="text-xs font-semibold text-primary-700 mb-3">{reading.category}</p><div className="text-sm leading-relaxed whitespace-pre-wrap break-words text-gray-800">{reading.content}</div><p className="text-xs text-gray-500 mt-4">Updated {new Date(reading.updated_at).toLocaleDateString('en-US')}</p></>}
    </Modal>
    <Modal isOpen={!!editing&&admin} onClose={()=>{if(!busy)setEditing(null)}} title={editing?.id?'Edit article':'Add article'} size="lg">
      {editing&&<form onSubmit={save} className="space-y-4">
        <label className="block text-sm font-medium">Title<input required maxLength={160} value={editing.title} onChange={e=>setEditing({...editing,title:e.target.value})} className="w-full mt-1 border border-gray-300 rounded-lg p-2"/></label>
        <label className="block text-sm font-medium">Category<input required maxLength={80} value={editing.category} onChange={e=>setEditing({...editing,category:e.target.value})} className="w-full mt-1 border border-gray-300 rounded-lg p-2"/></label>
        <label className="block text-sm font-medium">Article content<textarea required rows={10} maxLength={40000} value={editing.content} onChange={e=>setEditing({...editing,content:e.target.value})} className="w-full mt-1 border border-gray-300 rounded-lg p-2"/></label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={editing.is_published} onChange={e=>setEditing({...editing,is_published:e.target.checked})} className="mt-1"/>{editing.is_published?<Eye className="w-4 h-4 mt-0.5 text-green-700"/>:<EyeOff className="w-4 h-4 mt-0.5 text-gray-500"/>}<span>Publish for technicians<br/><span className="text-xs text-gray-500">Uncheck to keep the article private as a draft.</span></span></label>
        {editorError&&<p role="alert" className="text-sm text-red-700">{editorError}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" disabled={busy} onClick={()=>setEditing(null)}>Cancel</Button><Button type="submit" loading={busy}>Save article</Button></div>
      </form>}
    </Modal>
  </section>;
}
