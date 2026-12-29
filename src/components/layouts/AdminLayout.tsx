import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useState } from 'react';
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
  FilePlus,
  Wrench,
  BookOpen,
  ShieldCheck,
} from 'lucide-react';
import { loggedStaffSignOut } from '@/lib/accessLog';
import { useAuthStore } from '@/stores/authStore';
import { cn } from '@/utils/helpers';

export default function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { userProfile, logout } = useAuthStore();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const handleLogout = async () => {
    await loggedStaffSignOut();
    logout();
    navigate('/login');
  };

  const navigation = [
    { name: 'Dashboard', href: '/admin', icon: LayoutDashboard },
    { name: 'Create Report', href: '/admin/create-report', icon: FilePlus },
    { name: 'Technician Mode', href: '/technician', icon: Wrench },
    { name: 'Reports', href: '/admin/reports', icon: ClipboardList },
    { name: 'Coffee Staff', href: '/admin/technicians', icon: Users },
    { name: 'Access Log', href: '/admin/access-log', icon: ShieldCheck },
    { name: 'Companies', href: '/admin/companies', icon: Building2 },
    { name: 'Parts Catalog', href: '/admin/parts', icon: Package },
    { name: 'Forms', href: '/admin/forms', icon: FileText },
    { name: 'Help / Guide', href: '/admin/help', icon: BookOpen },
    { name: 'Trash', href: '/admin/trash', icon: Trash2 },
    { name: 'Storage', href: '/admin/storage', icon: HardDrive },
    { name: 'Settings', href: '/admin/settings', icon: Settings },
  ];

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
                    {userProfile?.role === 'super_admin' ? 'Super Admin' : 'Admin'}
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

          {/* Navigation grid */}
          <div className="px-4 py-6">
            <div className="grid grid-cols-3 gap-4">
              {navigation.map((item) => (
                <NavLink
                  key={item.name}
                  to={item.href}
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
          <nav className="flex-1 px-4 py-6 space-y-1 overflow-y-auto">
            {navigation.map((item) => (
              <NavLink
                key={item.name}
                to={item.href}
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
                  {userProfile?.role === 'super_admin' ? 'Super Admin' : 'Admin'}
                </p>
              </div>
            </div>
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
      <div className="lg:pl-64">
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
            <span className="hidden lg:block text-[10px] font-medium tracking-wide text-gray-500 text-right ml-4 whitespace-nowrap">
              Vertical Field Service Operations Platform
            </span>
          </div>
        </header>

        {/* Page content */}
        <main className="p-3 md:p-6 pb-[calc(5rem+env(safe-area-inset-bottom,0px))] lg:pb-6">
          <Outlet />
        </main>
      </div>

      {/* Compact mobile navigation: secondary destinations remain in Menu. */}
      <nav aria-label="Mobile navigation" className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 lg:hidden z-40"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        <div className="grid grid-cols-5 items-stretch h-[60px] px-1">
          {[
            { label: 'Home', name: 'Dashboard', href: '/admin', icon: LayoutDashboard, end: true },
            { label: 'Companies', name: 'Companies', href: '/admin/companies', icon: Building2 },
            { label: 'New', name: 'Create Report', href: '/admin/create-report', icon: FilePlus },
            { label: 'Reports', name: 'Reports', href: '/admin/reports', icon: ClipboardList },
          ].map(item => (
            <NavLink key={item.href} to={item.href} end={item.end} aria-label={item.name}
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
