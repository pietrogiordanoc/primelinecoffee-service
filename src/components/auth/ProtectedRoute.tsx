import { Navigate } from 'react-router-dom';
import type { UserRole } from '@/types';
import { useStaffProfile } from '@/hooks/useStaffProfile';
import { staffLanding } from '@/lib/accessLog';
import ConnectionState from '@/components/ui/ConnectionState';

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles: UserRole[];
}

export default function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const {user,profile:userProfile,failed,retry}=useStaffProfile();
  if (!user) return <Navigate to="/login" replace />;
  if (!userProfile) return <ConnectionState failed={failed} onRetry={retry} fullScreen />;

  // Allow admins and super_admins to access technician routes (for technician mode)
  const isAdminAccessingTechnicianMode = 
    allowedRoles.includes('technician') && 
    (userProfile.role === 'admin' || userProfile.role === 'super_admin');

  if (!allowedRoles.includes(userProfile.role) && !isAdminAccessingTechnicianMode) {
    return <Navigate to={staffLanding(userProfile.role)} replace />;
  }

  return <>{children}</>;
}
