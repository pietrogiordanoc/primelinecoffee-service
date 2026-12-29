import type { HandlerEvent, HandlerResponse } from '@netlify/functions';
type Staff = { email: string; allow_external_email_login?:boolean; id: string; role: string; is_active: boolean };
export class AccessError extends Error {
  constructor(public statusCode: number, message: string) { super(message); }
}
export const accessResponse = (err: AccessError): HandlerResponse => ({statusCode:err.statusCode,body:JSON.stringify({error:err.message})});
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validId(id: unknown): asserts id is string {
  if(typeof id !== 'string' || !uuid.test(id)) throw new AccessError(400,'Invalid record ID');
}
function config() {
  const url=process.env.VITE_SUPABASE_URL, key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url || !key) throw new AccessError(503,'Staff service unavailable');
  return {url,key};
}
async function rows(path: string) {
  const {url,key}=config();
  const response=await fetch(url+'/rest/v1/'+path,{headers:{apikey:key,Authorization:'Bearer '+key}});
  if(!response.ok) throw new AccessError(503,'Staff service unavailable');
  return await response.json();
}
export async function requireStaff(event: HandlerEvent, roles: string[]):Promise<Staff> {
  const token=event.headers.authorization || event.headers.Authorization || '';
  if(!/^Bearer [^\s]+$/.test(token)) throw new AccessError(401,'Sign in required');
  const {url,key}=config();
  const response=await fetch(url+'/auth/v1/user',{headers:{apikey:key,Authorization:token}});
  if(!response.ok) throw new AccessError(401,'Sign in required');
  const identity=await response.json();
  validId(identity.id);
  const [user]=await rows('users?id=eq.'+identity.id+'&select=id,role,is_active,email');
  if(!user?.is_active || !roles.includes(user.role)) throw new AccessError(403,'Access denied');
  if(user.role==='technician') {
    const [technician]=await rows('technicians?user_id=eq.'+identity.id+'&is_active=eq.true&select=id');
    if(!technician) throw new AccessError(403,'Access denied');
  }
  return user;
}
export function checkRequestedRole(actor: Staff, role: unknown) {
  if(!['technician','sales_representative','admin','super_admin'].includes(String(role))) throw new AccessError(400,'Invalid role');
  if(actor.role!=='super_admin' && ['admin','super_admin'].includes(String(role))) throw new AccessError(403,'Super Admin required');
}
export async function requireManageTarget(actor: Staff, id: unknown) {
  validId(id);
  const [target]=await rows('users?id=eq.'+id+'&select=id,role,is_active,email,allow_external_email_login');
  if(!target) throw new AccessError(404,'Staff member not found');
  checkRequestedRole(actor,target.role);
  return target as Staff;
}
export async function resolveTechnician(id: unknown) {
  validId(id);
  const [tech]=await rows('technicians?id=eq.'+id+'&select=id,user_id');
  if(!tech) throw new AccessError(404,'Technician not found');
  return tech as {id:string;user_id:string};
}

export async function requireReportAccess(actor: Staff, id: unknown) {
  validId(id);
  const [report]=await rows('service_reports?id=eq.'+id+'&select=id,technician_id,status,deleted_at');
  if(!report || report.deleted_at || !['submitted','reviewed','completed'].includes(report.status)) throw new AccessError(404,'Report not found');
  if(actor.role==='technician') {
    const tech=await resolveTechnician(report.technician_id);
    if(tech.user_id !== actor.id) throw new AccessError(403,'Access denied');
  }
}
