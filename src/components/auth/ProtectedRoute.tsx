import { Navigate } from 'react-router-dom';
import type { UserRole } from '@/types';
import { useStaffProfile } from '@/hooks/useStaffProfile';
import { staffLanding } from '@/lib/accessLog';
import {useAuthStore} from '@/stores/authStore';
import {adminViewRole} from '@/utils/adminView';
import ConnectionState from '@/components/ui/ConnectionState';

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles: UserRole[];
}

export default function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const {user,profile:userProfile,failed,retry}=useStaffProfile();
  const viewAsAdmin=useAuthStore(s=>s.viewAsAdmin);
  if (!user) return <Navigate to="/login" replace />;
  if (!userProfile) return <ConnectionState failed={failed} onRetry={retry} fullScreen />;

  const viewRole=adminViewRole(userProfile.role,viewAsAdmin)!;
  // Allow admins and super_admins to access technician routes (for technician mode)
  const isAdminAccessingTechnicianMode = 
    allowedRoles.includes('technician') && 
    (viewRole === 'admin' || viewRole === 'super_admin');

  if (!allowedRoles.includes(viewRole) && !isAdminAccessingTechnicianMode) {
    return <Navigate to={staffLanding(userProfile.role)} replace />;
  }

  return <>{children}</>;
}
