import type { UserRole } from '@/types';

/** Presentation only: never replace an authenticated identity or its database role. */
export function adminViewRole(role:UserRole|undefined,viewAsAdmin:boolean):UserRole|undefined {
 return role==='super_admin'&&viewAsAdmin?'admin':role;
}
