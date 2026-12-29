import { useEffect, useState } from 'react';
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { supabase } from '@/lib/supabase';
import type {Session} from '@supabase/supabase-js';
import {getEmailCodeSessionExpiry} from '@/utils/emailCodeSession';
import { ConfirmProvider } from '@/contexts/ConfirmContext';

// Layouts
import AdminLayout from '@/components/layouts/AdminLayout';
import TechnicianLayout from '@/components/layouts/TechnicianLayout';

// Pages
import Login from '@/pages/auth/Login';
import ResetPassword from '@/pages/auth/ResetPassword';
import Dashboard from '@/pages/admin/Dashboard';
import TechniciansPage from '@/pages/admin/Technicians';
import CompaniesPage from '@/pages/admin/Companies';
import PartsCatalogPage from '@/pages/admin/PartsCatalog';
import FormReference from '@/pages/admin/FormReference';
import ReportsPage from '@/pages/admin/Reports';
import TrashPage from '@/pages/admin/Trash';
import SettingsPage from '@/pages/admin/Settings';
import StorageDashboardPage from '@/pages/admin/StorageDashboard';
import TechnicianViewPage from '@/pages/admin/TechnicianView';
import TechnicianHome from '@/pages/technician/Home';
import FillReport from '@/pages/technician/FillReport';
import ReportFormGate from '@/pages/technician/ReportFormGate';
import ReportHistory from '@/pages/technician/History';
import ViewReport from '@/pages/technician/ViewReport';
import AmendReport from '@/pages/technician/AmendReport';
import Staff from '@/pages/technician/Staff';
import ReportPhotos from '@/pages/ReportPhotos';

// Components
import LoadingSpinner from '@/components/ui/LoadingSpinner';
import SplashScreen from '@/components/ui/SplashScreen';
import ProtectedRoute from '@/components/auth/ProtectedRoute';
import PWAInstallPrompt from '@/components/ui/PWAInstallPrompt';

function RoleBasedRedirect() {
  const { user, userProfile, setUserProfile } = useAuthStore();
  const navigate = useNavigate();

  useEffect(() => {
    async function redirect() {
      if (!user) {
        navigate('/login', { replace: true });
        return;
      }

      // Load profile if not loaded
      if (!userProfile) {
        try {
          const { data } = await supabase
            .from('users')
            .select('*')
            .eq('id', user.id)
            .single();
          
          if (data) {
            setUserProfile(data);
            if (data.role === 'technician') {
              navigate('/technician', { replace: true });
            } else {
              navigate('/admin', { replace: true });
            }
          }
        } catch (error) {
          console.error('Error loading profile:', error);
          navigate('/login', { replace: true });
        }
      } else {
        // Profile already loaded
        if (userProfile.role === 'technician') {
          navigate('/technician', { replace: true });
        } else {
          navigate('/admin', { replace: true });
        }
      }
    }

    redirect();
  }, [user, userProfile, navigate, setUserProfile]);

  return (
    <div className="min-h-screen flex items-center justify-center">
      <LoadingSpinner size="lg" />
    </div>
  );
}

function App() {
  const location=useLocation();
  const { user, loading, setUser, setLoading } = useAuthStore();
  const [showSplash, setShowSplash] = useState(() => {
    // Only show splash on first visit or after 24 hours
    const lastShown = localStorage.getItem('splashLastShown');
    if (!lastShown) return true;
    const dayInMs = 24 * 60 * 60 * 1000;
    return Date.now() - parseInt(lastShown) > dayInMs;
  });

  useEffect(() => {
    let timer:ReturnType<typeof setTimeout>|null=null;
    let disposed=false;
    const stopTimer=()=>{if(timer!==null)clearTimeout(timer);timer=null;};
    async function expireIfNeeded(){
      const {data:{session}}=await supabase.auth.getSession();
      if(disposed||!session)return;
      const expiresAt=getEmailCodeSessionExpiry(session);
      if(expiresAt!==null && expiresAt<=Date.now()){
        useAuthStore.getState().logout();
        await supabase.auth.signOut({scope:'local'}).catch(()=>{});
      }else observe(session);
    }
    function observe(session:Session|null){
      if(disposed)return;stopTimer();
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
    supabase.auth.getSession().then(({data:{session}})=>{observe(session);if(!disposed)setLoading(false);});
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>observe(session));
    const onVisible=()=>{if(document.visibilityState==='visible')void expireIfNeeded();};
    const onStorage=(event:StorageEvent)=>{if(event.key==='coffee-email-code-session')void expireIfNeeded();};
    document.addEventListener('visibilitychange',onVisible);window.addEventListener('storage',onStorage);
    return ()=>{disposed=true;stopTimer();subscription.unsubscribe();document.removeEventListener('visibilitychange',onVisible);window.removeEventListener('storage',onStorage);};
  }, [setUser,setLoading]);

  // The recovery route is independent of normal authentication, splash and redirects.
  if(location.pathname==='/reset-password') return <ResetPassword />;
  // Show splash screen only on first load or after 24h
  if (showSplash) {
    return <SplashScreen 
      onFinish={() => {
        setShowSplash(false);
        localStorage.setItem('splashLastShown', Date.now().toString());
      }} 
      duration={2000}
    />;
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  return (
    <ConfirmProvider>
      <PWAInstallPrompt />
      <Routes>
        {/* Public Routes */}
        <Route
          path="/login"
          element={!user ? <Login /> : <RoleBasedRedirect />}
        />
        <Route path="/report-photos/:reportId" element={<ReportPhotos />} />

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
          <Route path="technicians" element={<TechniciansPage />} />
          <Route path="companies" element={<CompaniesPage />} />
          <Route path="parts" element={<PartsCatalogPage />} />
          <Route path="forms" element={<FormReference />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="reports/:reportId" element={<ViewReport />} />
          <Route path="trash" element={<TrashPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="storage" element={<StorageDashboardPage />} />
          <Route path="technician-view" element={<TechnicianViewPage />} />
          {/* Create Report Routes for Admins */}
          <Route path="create-report" element={<TechnicianHome />} />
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
        </Route>

        {/* Redirect based on role */}
        <Route path="/" element={<RoleBasedRedirect />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ConfirmProvider>
  );
}

export default App;
