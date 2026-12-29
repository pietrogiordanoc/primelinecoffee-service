import { create } from 'zustand';
import { User as SupabaseUser } from '@supabase/supabase-js';
import type { User, UserRole } from '@/types';

interface AuthState {
  user: SupabaseUser | null;
  userProfile: User | null;
  loading: boolean;
  viewAsAdmin: boolean;
  setViewAsAdmin: (enabled: boolean) => void;
  setUser: (user: SupabaseUser | null) => void;
  setUserProfile: (profile: User | null) => void;
  setLoading: (loading: boolean) => void;
  logout: () => void;
  isRole: (role: UserRole | UserRole[]) => boolean;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  userProfile: null,
  loading: true,
  viewAsAdmin: false,
  setViewAsAdmin: (enabled) => set(state=>({viewAsAdmin:enabled && state.userProfile?.role==='super_admin' && state.userProfile.is_active===true})),

  setUser: (user) => set(state=>({ user, viewAsAdmin:state.user?.id===user?.id && !!user && state.viewAsAdmin })),
  
  setUserProfile: (profile) => set(state=>({ userProfile:profile, viewAsAdmin:state.userProfile?.id===profile?.id && profile?.role==='super_admin' && profile.is_active===true && state.viewAsAdmin })),
  
  setLoading: (loading) => set({ loading }),
  
  logout: () => {
    set({ user: null, userProfile: null, viewAsAdmin:false });
  },

  isRole: (role) => {
    const { userProfile } = get();
    if (!userProfile) return false;
    if (Array.isArray(role)) {
      return role.includes(userProfile.role);
    }
    return userProfile.role === role;
  },
}));
