import { lazy, Suspense, useEffect, useState, Component, type ComponentType, type ReactNode } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { supabase } from '@/lib/supabase';
import {loggedStaffSignOut,staffLanding} from '@/lib/accessLog';
import type {Session} from '@supabase/supabase-js';
import {getEmailCodeSessionExpiry} from '@/utils/emailCodeSession';
import { ConfirmProvider } from '@/contexts/ConfirmContext';

// Layouts
import AdminLayout from '@/components/layouts/AdminLayout';
import TechnicianLayout from '@/components/layouts/TechnicianLayout';

// Pages
import Login from '@/pages/auth/Login';
import ResetPassword from '@/pages/auth/ResetPassword';
import TechnicianHome from '@/pages/technician/Home';

// Components
import ConnectionState from '@/components/ui/ConnectionState';
import {withConnectionTimeout} from '@/utils/connectionTimeout';
import {useStaffProfile} from '@/hooks/useStaffProfile';
import SplashScreen from '@/components/ui/SplashScreen';
import ProtectedRoute from '@/components/auth/ProtectedRoute';
import PWAInstallPrompt from '@/components/ui/PWAInstallPrompt';
import SystemFooter from '@/components/ui/SystemFooter';

// Load other routes on demand; keep the auth shell and Create Report entry
// responsive even on slow mobile connections. The boundary stays inside the
// protected layout, so route permissions and navigation remain unchanged.
class PageLoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){
    return this.state.failed ? <div role="alert" className="p-6 text-center space-y-3">
      <p className="text-sm text-gray-700">Could not load this page. Reloading may discard unsaved changes.</p>
      <button type="button" onClick={()=>window.location.reload()} className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white">Reload page</button>
    </div> : this.props.children;
  }
}
function lazyPage(load: () => Promise<{ default: ComponentType }>) {
  const Component = lazy(load);
  return function DeferredPage() {
    return <PageLoadBoundary><Suspense fallback={<ConnectionState onRetry={()=>window.location.reload()} />}><Component /></Suspense></PageLoadBoundary>;
  };
}
const Dashboard = lazyPage(() => import('@/pages/admin/Dashboard'));
const TechniciansPage = lazyPage(() => import('@/pages/admin/Technicians'));
const CompaniesPage = lazyPage(() => import('@/pages/admin/Companies'));
const PartsCatalogPage = lazyPage(() => import('@/pages/admin/PartsCatalog'));
const FormReference = lazyPage(() => import('@/pages/admin/FormReference'));
const AdminAccessLog = lazyPage(() => import('@/pages/admin/AccessLog'));
const SalesAccessLog = lazyPage(() => import('@/pages/admin/AccessLog').then(m=>({default:()=> <m.default standalone />})));
const AdminHelp = lazyPage(() => import('@/pages/HelpGuide').then(m=>({default:()=> <m.default manage />})));
const TechnicianHelp = lazyPage(() => import('@/pages/HelpGuide'));
const ReportsPage = lazyPage(() => import('@/pages/admin/Reports'));
const TrashPage = lazyPage(() => import('@/pages/admin/Trash'));
const SettingsPage = lazyPage(() => import('@/pages/admin/Settings'));
const StorageDashboardPage = lazyPage(() => import('@/pages/admin/StorageDashboard'));
const TechnicianViewPage = lazyPage(() => import('@/pages/admin/TechnicianView'));
const ReportFormGate = lazyPage(() => import('@/pages/technician/ReportFormGate'));
const ReportHistory = lazyPage(() => import('@/pages/technician/History'));
const ViewReport = lazyPage(() => import('@/pages/technician/ViewReport'));
const AmendReport = lazyPage(() => import('@/pages/technician/AmendReport'));
const Staff = lazyPage(() => import('@/pages/technician/Staff'));
const ReportPhotos = lazyPage(() => import('@/pages/ReportPhotos'));


function RoleBasedRedirect() {
  const {user,profile,failed,retry}=useStaffProfile();
  if(!user)return <Navigate to="/login" replace />;
  if(profile)return <Navigate to={staffLanding(profile.role)} replace />;
  return <ConnectionState failed={failed} onRetry={retry} fullScreen />;
}

function App() {
  const location=useLocation();
  const { user, loading, setUser, setLoading } = useAuthStore();
  const [authFailed,setAuthFailed]=useState(false);
  const [authAttempt,setAuthAttempt]=useState(0);
  const [showSplash, setShowSplash] = useState(() => {
    // Only show splash on first visit or after 24 hours
    let lastShown:string|null=null;
    try{lastShown=localStorage.getItem('splashLastShown');}catch{return false;}
    if (!lastShown) return true;
    const dayInMs = 24 * 60 * 60 * 1000;
    return Date.now() - parseInt(lastShown) > dayInMs;
  });

  useEffect(() => {
    let timer:ReturnType<typeof setTimeout>|null=null;
    let disposed=false;
    let lastSession:Session|null=null;
    let expiring=false;
    const stopTimer=()=>{if(timer!==null)clearTimeout(timer);timer=null;};
    async function expireIfNeeded(){
      if(disposed||expiring)return;
      // Enforce known 24-hour expiry even when a suspended tab resumes offline.
      const knownExpiry=getEmailCodeSessionExpiry(lastSession);
      if(knownExpiry!==null&&knownExpiry<=Date.now()){
        expiring=true;useAuthStore.getState().logout();
        try{await loggedStaffSignOut(true);}finally{expiring=false;}
        return;
      }
      try {
      const {data:{session},error}=await withConnectionTimeout(supabase.auth.getSession());
      if(disposed||error||!session)return;
      const expiresAt=getEmailCodeSessionExpiry(session);
      if(expiresAt!==null && expiresAt<=Date.now()){
        useAuthStore.getState().logout();
        await loggedStaffSignOut(true);
      }else observe(session);
      } catch { /* transient resume failure: keep the current session */ }
    }
    function observe(session:Session|null){
      if(disposed)return;stopTimer();lastSession=session;
      const expiresAt=getEmailCodeSessionExpiry(session);
      if(session && expiresAt!==null && expiresAt<=Date.now()){
        useAuthStore.getState().logout();
        // Defer auth methods until outside Supabase's auth event callback.
        timer=setTimeout(()=>{void expireIfNeeded();},0);
        return;
      }
      const store=useAuthStore.getState();
      if(!session)store.logout();
      else{
        if(store.userProfile && store.userProfile.id!==session.user.id)store.setUserProfile(null);
        setUser(session.user);
        if(expiresAt!==null)timer=setTimeout(()=>{void expireIfNeeded();},Math.max(0,expiresAt-Date.now()));
      }
    }
    setAuthFailed(false);
    let authEventReceived=false;
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
      // INITIAL_SESSION with no session can follow a transient failed refresh.
      // The explicit getSession result below determines initial readiness.
      if(event==='INITIAL_SESSION' && !session)return;
      if(!disposed){authEventReceived=true;observe(session);setLoading(false);setAuthFailed(false);}
    });
    void (async()=>{
      try{
        const {data:{session},error}=await withConnectionTimeout(supabase.auth.getSession());
        if(disposed||authEventReceived)return;
        if(error)throw error;
        observe(session);setLoading(false);
      }catch{if(!disposed&&!authEventReceived)setAuthFailed(true);}
    })();
    const onVisible=()=>{if(document.visibilityState==='visible'){
      if(useAuthStore.getState().loading)setAuthAttempt(n=>n+1);
      else void expireIfNeeded();
    }};
    const onOnline=()=>{if(useAuthStore.getState().loading)setAuthAttempt(n=>n+1);else void expireIfNeeded();};
    const onStorage=(event:StorageEvent)=>{if(event.key==='coffee-email-code-session')void expireIfNeeded();};
    document.addEventListener('visibilitychange',onVisible);window.addEventListener('storage',onStorage);window.addEventListener('online',onOnline);
    return ()=>{disposed=true;stopTimer();subscription.unsubscribe();document.removeEventListener('visibilitychange',onVisible);window.removeEventListener('storage',onStorage);window.removeEventListener('online',onOnline);};
  }, [setUser,setLoading,authAttempt]);

  // The recovery route is independent of normal authentication, splash and redirects.
  if(location.pathname==='/reset-password') return <><ResetPassword /><SystemFooter showContact={false}/></>;
  // Show splash screen only on first load or after 24h
  if (showSplash) {
    return <SplashScreen 
      onFinish={() => {
        setShowSplash(false);
        try{localStorage.setItem('splashLastShown', Date.now().toString());}catch{}
      }} 
      duration={2000}
    />;
  }

  if (loading) return <ConnectionState failed={authFailed} onRetry={()=>setAuthAttempt(n=>n+1)} fullScreen />;

  return (
    <ConfirmProvider>
      <PWAInstallPrompt />
      <Routes>
        {/* Public Routes */}
        <Route
          path="/login"
          element={!user ? <><Login /><SystemFooter showContact={false}/></> : <RoleBasedRedirect />}
        />
        <Route path="/report-photos/:reportId" element={<><ReportPhotos /><SystemFooter showContact={false}/></>} />

        {/* Protected Admin Routes */}
        <Route
          path="/admin/*"
          element={
            <ProtectedRoute allowedRoles={['super_admin', 'admin']}>
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Dashboard />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="technicians" element={<TechniciansPage />} />
          <Route path="access-log" element={<AdminAccessLog />} />
          <Route path="companies" element={<CompaniesPage />} />
          <Route path="parts" element={<PartsCatalogPage />} />
          <Route path="forms" element={<ProtectedRoute allowedRoles={['super_admin']}><FormReference /></ProtectedRoute>} />
          <Route path="help" element={<AdminHelp />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="reports/:reportId" element={<ViewReport />} />
          <Route path="trash" element={<TrashPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="storage" element={<StorageDashboardPage />} />
          <Route path="technician-view" element={<TechnicianViewPage />} />
          {/* Create Report Routes for Admins */}
          <Route path="create-report" element={<Navigate to="/admin/companies" replace />} />
          <Route path="create-report/report/:formId" element={<ReportFormGate />} />
          <Route path="create-report/report/:reportId/edit" element={<ReportFormGate />} />
          <Route path="create-report/report/:reportId/view" element={<ViewReport />} />
          <Route path="create-report/report/:reportId/amend" element={<AmendReport />} />
          <Route path="create-report/history" element={<ReportHistory />} />
          <Route path="create-report/staff" element={<Staff />} />
          {/* Tech Mode Routes for Admins (legacy, keep for compatibility) */}
          <Route path="tech-mode" element={<TechnicianHome />} />
          <Route path="tech-mode/report/:formId" element={<ReportFormGate />} />
          <Route path="tech-mode/report/:reportId/edit" element={<ReportFormGate />} />
          <Route path="tech-mode/report/:reportId/view" element={<ViewReport />} />
          <Route path="tech-mode/report/:reportId/amend" element={<AmendReport />} />
          <Route path="tech-mode/history" element={<ReportHistory />} />
          <Route path="tech-mode/staff" element={<Staff />} />
        </Route>

        <Route path="/staff/access-log" element={
          <ProtectedRoute allowedRoles={['sales_representative']}><SalesAccessLog /></ProtectedRoute>
        } />
        {/* Protected Technician Routes */}
        <Route
          path="/technician/*"
          element={
            <ProtectedRoute allowedRoles={['technician']}>
              <TechnicianLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<TechnicianHome />} />
          <Route path="report/:formId" element={<ReportFormGate />} />
          <Route path="report/:reportId/edit" element={<ReportFormGate />} />
          <Route path="report/:reportId/view" element={<ViewReport />} />
          <Route path="report/:reportId/amend" element={<AmendReport />} />
          <Route path="history" element={<ReportHistory />} />
          <Route path="staff" element={<Staff />} />
          <Route path="help" element={<TechnicianHelp />} />
        </Route>

        {/* Redirect based on role */}
        <Route path="/" element={<RoleBasedRedirect />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ConfirmProvider>
  );
}

export default App;
