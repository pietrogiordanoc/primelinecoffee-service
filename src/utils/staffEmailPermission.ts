export const CORPORATE_EMAIL_DOMAIN='primelinedist.com';
export function normalizedStaffEmail(email:unknown):string {
  return typeof email==='string'?email.trim().toLowerCase():'';
}
export function isCorporateStaffEmail(email:unknown):boolean {
  return /^[^@\s]+@primelinedist\.com$/i.test(normalizedStaffEmail(email));
}
export function isExternalStaffEmail(email:unknown):boolean {
  const value=normalizedStaffEmail(email);
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value) && !isCorporateStaffEmail(value);
}
/** Only explicit booleans set the exception, and old clients cannot carry it silently to a changed address. */
export function externalEmailPermission(email:unknown,requested:unknown,previous?:{email:string;allow_external_email_login?:boolean}):boolean {
  if(requested!==undefined&&typeof requested!=='boolean')throw new Error('Invalid external email permission');
  if(isCorporateStaffEmail(email))return false;
  if(requested===true && !isExternalStaffEmail(email))throw new Error('Invalid external email address');
  if(requested===undefined)return normalizedStaffEmail(email)===normalizedStaffEmail(previous?.email)&&previous?.allow_external_email_login===true;
  return requested===true;
}
