import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { Home, ClipboardList, LogOut, Users, ArrowLeft } from 'lucide-react';
import { loggedStaffSignOut } from '@/lib/accessLog';
import { useAuthStore } from '@/stores/authStore';
import { cn } from '@/utils/helpers';
import { useTranslation } from 'react-i18next';
import {adminViewRole} from '@/utils/adminView';
import SystemFooter from '@/components/ui/SystemFooter';
import TechnicianGuideIcon from '@/components/ui/TechnicianGuideIcon';

export default function TechnicianLayout() {
  const navigate = useNavigate();
  const { userProfile, logout, viewAsAdmin } = useAuthStore();
  const viewRole=adminViewRole(userProfile?.role,viewAsAdmin);
  const { t } = useTranslation();

  const isAdminMode = userProfile?.role === 'admin' || userProfile?.role === 'super_admin';

  const handleLogout = async () => {
    await loggedStaffSignOut();
    logout();
    navigate('/login');
  };

  const handleBackToAdmin = () => {
    navigate('/admin/dashboard');
  };

  const navigation = [
    { name: t('nav.home'), label: 'Home', href: '/technician', icon: Home, end: true },
    { name: t('nav.history'), label: 'History', href: '/technician/history', icon: ClipboardList, end: false },
    { name: t('nav.staff'), label: 'Staff', href: '/technician/staff', icon: Users, end: false },
    { name: 'Technician Guide', label: 'Guide', href: '/technician/help', icon: TechnicianGuideIcon, end: false },
  ];

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* Admin Mode Banner */}
      {isAdminMode && (
        <div className="fixed top-0 left-0 right-0 z-40 bg-primary-600 text-white">
          <div className="px-2 py-1.5 md:px-3 md:py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 md:gap-2 min-w-0 flex-1">
              <Users className="w-3.5 h-3.5 md:w-4 md:h-4 flex-shrink-0" />
              <span className="text-[10px] md:text-xs font-medium truncate">
                <span className="hidden md:inline">Technician Mode - Viewing as {userProfile?.full_name} ({viewRole === 'super_admin' ? 'Super Admin' : 'Admin'})</span>
                <span className="md:hidden">Tech Mode - {userProfile?.full_name?.split(' ')[0]}</span>
              </span>
            </div>
            <button
              onClick={handleBackToAdmin}
              className="flex items-center gap-0.5 md:gap-1 text-[10px] md:text-xs font-medium hover:bg-primary-700 px-1.5 md:px-2 py-0.5 md:py-1 rounded transition-colors flex-shrink-0"
            >
              <ArrowLeft className="w-3 h-3 md:w-3.5 md:h-3.5" />
              <span className="hidden sm:inline">Back to Admin</span>
              <span className="sm:hidden">Back</span>
            </button>
          </div>
        </div>
      )}
      
      {/* Header - FIXED at top */}
      <header className={cn(
        "fixed left-0 right-0 z-30 bg-white border-b border-gray-200 shadow-sm",
        isAdminMode ? "top-[28px] md:top-[36px]" : "top-0"
      )}>
        <div className="px-3 py-2">
          <div className="flex items-center gap-2">
            <img 
              src="/favicon.jpg" 
              alt="Icon" 
              className="h-9 w-9 object-contain rounded-lg shadow-sm"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <img 
              src="/logo.png" 
              alt="Prime Line Coffee Service" 
              className="h-7 w-auto"
            />
            <div className="flex-1" />
            <div>
              <p className="text-xs font-medium text-gray-900 leading-tight text-right">{userProfile?.full_name}</p>
              <p className="text-xs text-gray-500 leading-tight text-right">
                {isAdminMode 
                  ? viewRole === 'super_admin' ? 'Super Admin' : 'Admin'
                  : 'Technician'
                }
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* Main content - Padding top for fixed header + admin banner + padding bottom for fixed nav */}
      <main className={cn(
        "flex-1 flex flex-col overflow-y-auto bg-gray-50 pb-[calc(5rem+env(safe-area-inset-bottom,0px))]",
        isAdminMode ? "pt-[80px] md:pt-[88px]" : "pt-[52px]"
      )}>
        <div className="flex-1 w-full px-3 py-2 md:w-[80%] md:mx-auto md:px-6 md:py-6">
          <Outlet />
        </div>
        <SystemFooter/>
      </main>

      <nav aria-label="Technician navigation" className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 md:relative"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        <div className="grid grid-cols-5 items-stretch h-[60px] px-1">
          {navigation.map((item) => (
            <NavLink key={item.href} to={item.href} end={item.end} aria-label={item.name}
              className={({isActive}) => cn('flex min-w-0 flex-col items-center justify-center gap-1 min-h-[44px] rounded-lg leading-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600', isActive ? 'text-primary-700' : 'text-gray-500 hover:text-primary-600')}>
              {({isActive}) => <><item.icon aria-hidden="true" className="h-5 w-5 shrink-0" strokeWidth={isActive ? 2.5 : 2}/><span className="text-[10px] sm:text-xs font-medium leading-none whitespace-nowrap">{item.label}</span></>}
            </NavLink>
          ))}
          <button type="button" aria-label="Sign out" onClick={handleLogout}
            className="flex min-w-0 flex-col items-center justify-center gap-1 min-h-[44px] rounded-lg text-gray-500 hover:text-red-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600">
            <LogOut aria-hidden="true" className="h-5 w-5 shrink-0" strokeWidth={2}/><span className="text-[10px] sm:text-xs font-medium leading-none whitespace-nowrap">Sign out</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
