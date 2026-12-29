import { Outlet, NavLink, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Building2,
  Package,
  FileText,
  ClipboardList,
  Trash2,
  Settings,
  HardDrive,
  LogOut,
  Menu,
  X,
  Wrench,
  ShieldCheck,
  GripVertical, ArrowUp, ArrowDown, SlidersHorizontal, Check, Eye,
} from 'lucide-react';
import { loggedStaffSignOut } from '@/lib/accessLog';
import { useAuthStore } from '@/stores/authStore';
import { cn } from '@/utils/helpers';
import { supabase } from '@/lib/supabase';
import { normalizeMenuOrder, moveMenuItem, adminMenuDestination, visibleAdminMenu } from '@/utils/adminMenuOrder';
import {adminViewRole} from '@/utils/adminView';
import ConnectionState from '@/components/ui/ConnectionState';
import { withConnectionTimeout } from '@/utils/connectionTimeout';
import SystemFooter from '@/components/ui/SystemFooter';
import TechnicianGuideIcon from '@/components/ui/TechnicianGuideIcon';

const defaultNavigation = [
    { name: 'Dashboard', href: '/admin', icon: LayoutDashboard },
    { name: 'Technician Mode', href: '/technician', icon: Wrench },
    { name: 'Reports', href: '/admin/reports', icon: ClipboardList },
    { name: 'Coffee Staff', href: '/admin/technicians', icon: Users },
    { name: 'Access Log', href: '/admin/access-log', icon: ShieldCheck },
    { name: 'Companies', href: '/admin/companies', icon: Building2 },
    { name: 'Parts Catalog', href: '/admin/parts', icon: Package },
    { name: 'Forms', href: '/admin/forms', icon: FileText },
    { name: 'Technician Guide', href: '/admin/help', icon: TechnicianGuideIcon },
    { name: 'Trash', href: '/admin/trash', icon: Trash2 },
    { name: 'Storage', href: '/admin/storage', icon: HardDrive },
    { name: 'Settings', href: '/admin/settings', icon: Settings },
  ];

export default function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { userProfile, logout, viewAsAdmin, setViewAsAdmin } = useAuthStore();
  const viewRole=adminViewRole(userProfile?.role,viewAsAdmin);
  const canPreviewAdmin=userProfile?.role==='super_admin'&&userProfile.is_active===true;
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const handleLogout = async () => {
    await loggedStaffSignOut();
    logout();
    navigate('/login');
  };

  const [savedOrder,setSavedOrder]=useState<string[]>([]);
  const [draftOrder,setDraftOrder]=useState<string[]|null>(null);
  const [savingOrder,setSavingOrder]=useState(false);
  const [menuAvailable,setMenuAvailable]=useState(false);
  const [menuResolvedFor,setMenuResolvedFor]=useState<string|null>(null);
  const menuIdentity=userProfile?.id+':'+userProfile?.role;
  const isLanding=location.pathname.replace(/\/+$/,'')==='/admin';
  const [menuError,setMenuError]=useState('');
  const dragItem=useRef<string|null>(null);
  const canEditMenu=viewRole==='super_admin';
  const navigation=visibleAdminMenu(normalizeMenuOrder(defaultNavigation,savedOrder),viewRole);
  const editingNavigation=draftOrder?normalizeMenuOrder(defaultNavigation,draftOrder):navigation;
  useEffect(()=>{
    let cancelled=false;
    setMenuAvailable(false);
    setMenuResolvedFor(null);
    setSavedOrder([]);
    setDraftOrder(null);
    if(userProfile?.role!=='admin'&&userProfile?.role!=='super_admin')return;
    void(async()=>{try{
      const {data,error}=await withConnectionTimeout(supabase.from('coffee_admin_menu_order').select('menu_order').eq('singleton',true).single());
      if(!cancelled&&!error&&data){setSavedOrder(normalizeMenuOrder(defaultNavigation,data.menu_order).map(item=>item.href));setMenuAvailable(true);}
    }catch{/* Default menu remains available if settings cannot load. */}
    finally{if(!cancelled)setMenuResolvedFor(menuIdentity);}})();
    return()=>{cancelled=true;};
  },[userProfile?.id,userProfile?.role,menuIdentity]);
  function startMenuEdit(){
    if(!canEditMenu||!menuAvailable)return;
    setMenuError('');setDraftOrder(navigation.map(item=>item.href));
  }
  function moveDraft(from:string,to:string){
    setDraftOrder(current=>current?moveMenuItem(current,from,to):current);
  }
  async function saveMenu(){
    if(!canEditMenu||!draftOrder||savingOrder)return;
    setSavingOrder(true);setMenuError('');
    try{
      const order=normalizeMenuOrder(defaultNavigation,draftOrder).map(item=>item.href);
      const {data,error}=await supabase.from('coffee_admin_menu_order').update({menu_order:order,updated_at:new Date().toISOString()}).eq('singleton',true).select('menu_order').single();
      if(error||!data)throw error||new Error('Menu save failed');
      setSavedOrder(normalizeMenuOrder(defaultNavigation,data.menu_order).map(item=>item.href));
      setDraftOrder(null);
    }catch{setMenuError('Unable to save the menu. Please try again.');}
    finally{setSavingOrder(false);}
  }


  return (
    <div className="min-h-screen bg-gray-50">
      {/* Mobile bottom sheet backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Mobile bottom sheet menu */}
      <div
        className={cn(
          'fixed bottom-0 left-0 right-0 z-50 bg-white rounded-t-3xl shadow-2xl transition-transform duration-300 lg:hidden',
          sidebarOpen ? 'translate-y-0' : 'translate-y-full'
        )}
      >
        <div className="max-h-[80vh] overflow-y-auto pb-[env(safe-area-inset-bottom,0px)]">
          {/* Handle bar */}
          <div className="flex justify-center py-3">
            <div className="w-12 h-1.5 bg-gray-300 rounded-full"></div>
          </div>

          {/* User info with logout */}
          <div className="px-6 py-4 border-b border-gray-200">
            <div className="flex items-center justify-between">
              <div className="flex items-center">
                <div className="w-12 h-12 rounded-full bg-primary-100 flex items-center justify-center">
                  <span className="text-lg font-semibold text-primary-700">
                    {userProfile?.full_name?.charAt(0).toUpperCase()}
                  </span>
                </div>
                <div className="ml-3">
                  <p className="text-sm font-semibold text-gray-900">
                    {userProfile?.full_name}
                  </p>
                  <p className="text-xs text-gray-500">
                    {viewRole === 'super_admin' ? 'Super Admin' : 'Admin'}
                  </p>
                </div>
              </div>
              <button
                onClick={handleLogout}
                className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition"
                title="Sign Out"
              >
                <LogOut className="w-5 h-5" />
              </button>
            </div>
          </div>

          {canPreviewAdmin&&!viewAsAdmin&&<button type="button" disabled={!!draftOrder||savingOrder} onClick={()=>{setViewAsAdmin(true);setSidebarOpen(false)}} className="mx-4 mt-3 flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-40"><Eye className="w-4 h-4"/> View as Admin</button>}
          {/* Navigation grid */}
          <div className="px-4 py-6">
            <div className="grid grid-cols-3 gap-4">
              {navigation.map((item) => (
                <NavLink
                  key={item.name}
                  to={adminMenuDestination(item.href)}
                  end={item.href === '/admin'}
                  onClick={() => setSidebarOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex flex-col items-center justify-center p-4 rounded-xl transition-all',
                      isActive
                        ? 'bg-primary-50 text-primary-700'
                        : 'text-gray-600 hover:bg-gray-100'
                    )
                  }
                >
                  <item.icon className="w-7 h-7 mb-2" strokeWidth={2} />
                  <span className="text-xs font-medium text-center">{item.name}</span>
                </NavLink>
              ))}

            </div>
          </div>
        </div>
      </div>

      {/* Desktop Sidebar */}
      <aside
        className="hidden lg:block fixed top-0 left-0 z-30 h-screen w-64 bg-white border-r border-gray-200"
      >
        <div className="flex flex-col h-full">
          {/* Logo */}
          <div className="flex items-center px-6 py-4 border-b border-gray-200">
            <div className="flex items-center gap-3">
              <img 
                src="/favicon.jpg" 
                alt="Icon" 
                className="h-10 w-10 object-contain rounded-lg shadow-sm"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
              <img 
                src="/logo.png" 
                alt="Prime Line Coffee Service" 
                className="h-8 w-auto"
              />
            </div>
          </div>



          {/* Navigation */}
          {canEditMenu&&menuAvailable&&<div className="px-4 pt-3">
            {draftOrder?<div className="space-y-2">
              <p className="text-xs text-gray-600">Drag handles or use arrows. First item opens at sign-in. Save to apply.</p>
              <div className="flex items-center gap-2">
                <button type="button" disabled={savingOrder} onClick={()=>{setDraftOrder(null);setMenuError('')}} className="flex-1 rounded-lg border border-gray-300 px-2 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50">Cancel</button>
                <button type="button" disabled={savingOrder} onClick={()=>void saveMenu()} className="flex-1 flex items-center justify-center gap-1 rounded-lg bg-primary-600 px-2 py-1.5 text-xs font-semibold text-white hover:bg-primary-700 disabled:opacity-50"><Check className="w-3.5 h-3.5"/>{savingOrder?'Saving…':'Save'}</button>
              </div>
              {menuError&&<p role="alert" className="text-xs text-red-700">{menuError}</p>}
            </div>:<button type="button" onClick={startMenuEdit} className="w-full flex items-center gap-2 rounded-lg text-xs text-gray-500 hover:bg-gray-50 hover:text-primary-700 px-2 py-1.5">
                <SlidersHorizontal className="w-4 h-4"/> Edit menu
              </button>}
          </div>}
          <nav aria-label="Administrator menu" className="flex-1 px-4 py-3 space-y-1 overflow-y-auto">
            {draftOrder&&canEditMenu?editingNavigation.map((item,index)=>
              <div key={item.href} onDragOver={event=>{event.preventDefault();event.dataTransfer.dropEffect='move'}} onDrop={event=>{event.preventDefault();const from=dragItem.current;if(from)moveDraft(from,item.href);dragItem.current=null}}
                className="group flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-1.5 py-2 text-xs text-gray-700">
                <span draggable={!savingOrder} title="Drag to reorder" onDragStart={event=>{dragItem.current=item.href;event.dataTransfer.setData('text/plain',item.href);event.dataTransfer.effectAllowed='move'}} onDragEnd={()=>{dragItem.current=null}} className="cursor-grab active:cursor-grabbing text-gray-400 hover:text-gray-700 p-1"><GripVertical className="w-4 h-4" aria-hidden="true"/></span>
                <item.icon className="w-4 h-4 shrink-0 text-gray-500"/>
                <span className="flex-1 min-w-0 truncate">{item.name}</span>
                <button type="button" aria-label={`Move ${item.name} up`} title="Move up" disabled={index===0||savingOrder} onClick={()=>moveDraft(item.href,editingNavigation[index-1].href)} className="p-1 rounded hover:bg-gray-100 disabled:opacity-25"><ArrowUp className="w-3.5 h-3.5"/></button>
                <button type="button" aria-label={`Move ${item.name} down`} title="Move down" disabled={index===editingNavigation.length-1||savingOrder} onClick={()=>moveDraft(item.href,editingNavigation[index+1].href)} className="p-1 rounded hover:bg-gray-100 disabled:opacity-25"><ArrowDown className="w-3.5 h-3.5"/></button>
              </div>
            ):navigation.map((item) => (
              <NavLink
                key={item.name}
                to={adminMenuDestination(item.href)}
                end={item.href === '/admin'}
                className={({ isActive }) =>
                  cn(
                    'flex items-center px-4 py-3 text-sm font-medium rounded-lg transition-colors',
                    isActive
                      ? 'bg-primary-50 text-primary-700'
                      : 'text-gray-700 hover:bg-gray-100'
                  )
                }
              >
                <item.icon className="w-5 h-5 mr-3" />
                {item.name}
              </NavLink>
            ))}
          </nav>

          {/* User section */}
          <div className="border-t border-gray-200 p-4">
            <div className="flex items-center mb-3">
              <div className="w-10 h-10 rounded-full bg-gray-200 flex items-center justify-center">
                <span className="text-sm font-medium text-gray-700">
                  {userProfile?.full_name?.charAt(0).toUpperCase()}
                </span>
              </div>
              <div className="ml-3 flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900 truncate">
                  {userProfile?.full_name}
                </p>
                <p className="text-xs text-gray-500 truncate">
                  {viewRole === 'super_admin' ? 'Super Admin' : 'Admin'}
                </p>
              </div>
            </div>
            {canPreviewAdmin&&!viewAsAdmin&&<button type="button" disabled={!!draftOrder||savingOrder} onClick={()=>setViewAsAdmin(true)} className="mb-1 flex items-center w-full px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-lg disabled:opacity-40"><Eye className="w-4 h-4 mr-3"/> View as Admin</button>}
            <button
              onClick={handleLogout}
              className="flex items-center w-full px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-lg transition"
            >
              <LogOut className="w-4 h-4 mr-3" />
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="lg:pl-64 min-h-screen flex flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-10 bg-white border-b border-gray-200">
          <div className="flex items-center justify-between px-4 py-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden text-gray-500 hover:text-gray-700"
            >
              <Menu className="w-6 h-6" />
            </button>
            <div className="flex items-center gap-3 flex-1 lg:ml-0 ml-4">
              <img 
                src="/favicon.jpg" 
                alt="Icon" 
                className="h-8 w-8 object-contain rounded-lg shadow-sm lg:hidden"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
              <h1 className="text-xl font-semibold text-gray-900">
                Prime Line Coffee Service
              </h1>
            </div>
          </div>
        </header>

        {canPreviewAdmin&&viewAsAdmin&&<div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-amber-50 border-b border-amber-200 text-sm text-amber-900"><span><strong>Viewing as Admin</strong> · Your Super Admin session remains active.</span><button type="button" onClick={()=>setViewAsAdmin(false)} className="rounded-md border border-amber-300 bg-white px-3 py-1 font-medium hover:bg-amber-100">Return to Super Admin</button></div>}
        {/* Page content */}
        <main className="flex-1 p-3 md:p-6">
          {isLanding ? (menuResolvedFor===menuIdentity ? <Navigate to={adminMenuDestination(navigation[0]?.href??'/admin')} replace /> : <ConnectionState onRetry={()=>window.location.reload()} />) : <Outlet />}
        </main>
        <SystemFooter className="pb-[calc(5rem+env(safe-area-inset-bottom,0px))] lg:pb-3"/>
      </div>

      {/* Compact mobile navigation: secondary destinations remain in Menu. */}
      <nav aria-label="Mobile navigation" className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 lg:hidden z-40"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        <div className="grid grid-cols-4 items-stretch h-[60px] px-1">
          {[
            { label: 'Home', name: 'Dashboard', href: '/admin', icon: LayoutDashboard, end: true },
            { label: 'Companies', name: 'Companies', href: '/admin/companies', icon: Building2 },
            { label: 'Reports', name: 'Reports', href: '/admin/reports', icon: ClipboardList },
          ].map(item => (
            <NavLink key={item.href} to={adminMenuDestination(item.href)} end={item.end} aria-label={item.name}
              className={({ isActive }) => cn('flex min-w-0 flex-col items-center justify-center gap-1 min-h-[44px] rounded-lg leading-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600', isActive ? 'text-primary-700' : 'text-gray-500 hover:text-primary-600')}>
              {({isActive}) => <><item.icon aria-hidden="true" className="h-5 w-5 shrink-0" strokeWidth={isActive ? 2.5 : 2}/><span className="text-[10px] sm:text-xs font-medium leading-none whitespace-nowrap">{item.label}</span></>}
            </NavLink>
          ))}
          <button type="button" aria-label="Open menu" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen(true)}
            className="flex min-w-0 flex-col items-center justify-center gap-1 min-h-[44px] rounded-lg text-gray-500 hover:text-primary-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600">
            <Menu aria-hidden="true" className="h-5 w-5 shrink-0" strokeWidth={2}/><span className="text-[10px] sm:text-xs font-medium leading-none whitespace-nowrap">Menu</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
