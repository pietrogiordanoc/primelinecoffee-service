import SystemFooter from '@/components/ui/SystemFooter';
import PlatformHelpButton from '@/components/ui/PlatformHelpButton';
import {useEffect,useRef,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {ShieldCheck,MapPin,LogOut,RefreshCw,Search} from 'lucide-react';
import {supabase} from '@/lib/supabase';
import {loggedStaffSignOut} from '@/lib/accessLog';
import {useAuthStore} from '@/stores/authStore';
import ListPagination from '@/components/ui/ListPagination';
import {clampPage} from '@/utils/pagination';

type Row={id:string;occurred_at:string;event:string;method:string;staff_id:string|null;staff_name:string|null;staff_role:string|null;device:string;browser:string;city:string|null;region:string|null;country:string|null;latitude:number|null;longitude:number|null};
const labels:Record<string,string>={sign_in:'Signed in',sign_in_failed:'Sign-in failed',code_requested:'Code sent',code_request_failed:'Code request failed',sign_out:'Signed out',session_expired:'Session expired'};
const roleLabels:Record<string,string>={super_admin:'Super Admin',admin:'Admin',sales_representative:'Sales Rep',technician:'Technician'};
const methodLabels:Record<string,string>={password:'Password',email_code:'Email code',session:'Session'};
const classes:Record<string,string>={sign_in:'bg-green-50 text-green-700 border-green-200',sign_in_failed:'bg-red-50 text-red-700 border-red-200',code_requested:'bg-sky-50 text-sky-700 border-sky-200',code_request_failed:'bg-amber-50 text-amber-700 border-amber-200',sign_out:'bg-gray-100 text-gray-700 border-gray-200',session_expired:'bg-gray-100 text-gray-700 border-gray-200'};
const timestamp=new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short'});
const cleanSearch=(value:string)=>value.trim().replace(/[%_\\]/g,' ').slice(0,120);
const locationLabel=(row:Row)=>[row.city,row.region,row.country].filter(Boolean).join(', ')||'Unknown';
function mapLink(row:Row){
 const place=locationLabel(row);
 const coordinate=typeof row.latitude==='number'&&typeof row.longitude==='number'?row.latitude+','+row.longitude:null;
 const target=coordinate||(place!=='Unknown'?place:null);
 return target?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(target):null;
}
export default function AccessLog({standalone=false}:{standalone?:boolean}){
 const {userProfile,logout}=useAuthStore(),navigate=useNavigate();
 const [rows,setRows]=useState<Row[]>([]),[count,setCount]=useState(0),[page,setPage]=useState(1),[pageSize,setPageSize]=useState(25);
 const [search,setSearch]=useState(''),[eventFilter,setEventFilter]=useState(''),[role,setRole]=useState(''),[date,setDate]=useState('7');
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[revision,setRevision]=useState(0),[signingOut,setSigningOut]=useState(false);
 const top=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  let cancelled=false;setLoading(true);setError('');
  const timer=setTimeout(async()=>{
   try{
    const query=()=>{
     let q=supabase.from('coffee_staff_access_log').select('id,occurred_at,event,method,staff_id,staff_name,staff_role,device,browser,city,region,country,latitude,longitude',{count:'exact'});
     if(eventFilter)q=q.eq('event',eventFilter);
     if(role)q=q.eq('staff_role',role);
     if(date)q=q.gte('occurred_at',new Date(Date.now()-Number(date)*86400000).toISOString());
     const term=cleanSearch(search);if(term)q=q.ilike('search_text','%'+term+'%');
     return q.order('occurred_at',{ascending:false}).order('id',{ascending:false});
    };
    let result=await query().range((page-1)*pageSize,page*pageSize-1);
    if(page>1&&(result.status===416||result.error?.code==='PGRST103'))result=await query().range(0,pageSize-1);
    if(result.error)throw result.error;
    if(!cancelled){setRows(result.data||[]);setCount(result.count||0);const clamped=clampPage(page,result.count||0,pageSize);if(clamped!==page)setPage(clamped);}
   }catch{if(!cancelled){setRows([]);setCount(0);setError('The access log could not be loaded. Please try again.');}}
   finally{if(!cancelled)setLoading(false);}
  },180);
  return()=>{cancelled=true;clearTimeout(timer);};
 },[search,eventFilter,role,date,page,pageSize,revision]);
 const pagination=(position:'top'|'bottom')=><ListPagination position={position} page={page} pageSize={pageSize} total={count} itemLabel="events" loading={loading}
  onPageChange={next=>{setPage(next);if(position==='bottom')top.current?.scrollIntoView({block:'start'});}}
  onPageSizeChange={size=>{setPageSize(size);setPage(1);if(position==='bottom')top.current?.scrollIntoView({block:'start'});}}/>;
 const selectClass='min-h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-700';
 async function exit(){setSigningOut(true);await loggedStaffSignOut();logout();navigate('/login',{replace:true});}
 return <div className={standalone?'min-h-screen bg-gray-50 px-3 py-5 sm:px-6':'space-y-4'}><div className={standalone?'mx-auto max-w-6xl space-y-4':'space-y-4'}>
  {standalone&&<div className="flex items-center justify-between border-b pb-3 gap-3"><strong className="text-sm text-primary-700">Prime Line Coffee Service</strong><div className="flex items-center gap-3"><span className="text-xs text-gray-600">{userProfile?.full_name}</span><button type="button" disabled={signingOut} onClick={exit} className="inline-flex items-center gap-1 text-sm text-gray-700 hover:text-primary-700"><LogOut size={17}/> {signingOut?'Signing out…':'Sign out'}</button></div></div>}
  <header className="flex justify-between gap-3 items-start"><div><div className="inline-flex items-center gap-1.5 min-w-0"><h1 className="text-xl md:text-2xl font-bold text-gray-900 flex items-center gap-2">Access Log</h1><PlatformHelpButton/></div><p className="mt-1 text-sm text-gray-500">Staff authentication activity, recorded when the event occurs. Times shown in your timezone.</p></div><button type="button" aria-label="Refresh access log" title="Refresh" onClick={()=>setRevision(n=>n+1)} className="px-3 py-2 rounded-lg border bg-white text-gray-700 hover:bg-gray-100"><RefreshCw size={17}/></button></header>
  <div className="rounded-lg border border-gray-200 bg-white p-3">
   <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto]">
    <label className="flex gap-2 items-center px-3 border rounded-lg"><Search size={16} className="text-gray-500"/><input className="w-full outline-none py-2.5 text-sm" aria-label="Search staff access log" placeholder="Search name or location" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label>
    <select aria-label="Event" value={eventFilter} onChange={e=>{setEventFilter(e.target.value);setPage(1);}} className={selectClass}><option value="">All events</option>{Object.entries(labels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select>
    <select aria-label="Staff role" value={role} onChange={e=>{setRole(e.target.value);setPage(1);}} className={selectClass}><option value="">All roles</option>{Object.entries(roleLabels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select>
    <select aria-label="Date range" value={date} onChange={e=>{setDate(e.target.value);setPage(1);}} className={selectClass}><option value="1">Last 24 hours</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="">All dates</option></select>
   </div>
   <div className="mt-3 text-xs text-gray-500">Device/browser are estimates. Locations are approximate network locations, not GPS; “Unknown” means no reliable location was available. For failures, a staff name indicates the targeted account, not a verified person.</div>
  </div>
  <div className="bg-white rounded-lg border border-gray-200 overflow-hidden" ref={top}>
   {pagination('top')}
   {error?<p className="p-5 text-sm text-red-700" role="alert">{error}</p>:loading?<p className="p-5 text-gray-500 text-sm">Loading events…</p>:rows.length===0?<p className="p-5 text-gray-500 text-sm">No matching recorded events.</p>:<div className="divide-y divide-gray-100">
    {rows.map(row=>{
     const map=mapLink(row),location=locationLabel(row);
     return <article key={row.id} className="grid grid-cols-2 md:grid-cols-[minmax(7rem,1fr)_minmax(9rem,1fr)_minmax(10rem,1fr)_minmax(8rem,1fr)_minmax(10rem,1fr)] items-start gap-2 px-3 py-3 text-xs sm:text-sm">
      <div><time dateTime={row.occurred_at} className="font-medium text-gray-800">{timestamp.format(new Date(row.occurred_at))}</time></div>
      <div><div className="font-medium break-words text-gray-900">{row.staff_name||'Unknown account'}</div><span className="text-gray-500">{row.staff_role?roleLabels[row.staff_role]||row.staff_role:'Unknown role'}</span></div>
      <div><span className={'inline-block text-xs font-medium border rounded-md px-2 py-1 '+(classes[row.event]||'bg-gray-50 border-gray-200')}>{labels[row.event]||row.event}</span><div className="mt-0.5 text-xs text-gray-500">{methodLabels[row.method]||row.method}</div></div>
      <div><span className="text-gray-800">{row.device}</span><div className="text-gray-500 text-xs">{row.browser}</div></div>
      <div className="col-span-2 md:col-span-1">{map?<a href={map} target="_blank" rel="noopener noreferrer" className="inline-flex items-start gap-1 text-primary-700 hover:underline" title="Open approximate network location on map"><MapPin size={15} className="shrink-0"/><span>{location==='Unknown'?'Approximate location':location}<small className="block text-xs text-gray-500">Approximate map</small></span></a>:<span className="text-gray-500">Location unknown</span>}</div>
     </article>;
    })}
   </div>}
   {pagination('bottom')}
  </div>
 {standalone&&<SystemFooter/>}
 </div></div>;
}
