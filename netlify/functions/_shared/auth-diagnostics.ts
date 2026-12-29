import type {RequestOutcome} from './password-recovery';
export type AuthAction='request'|'reset'|'login_request'|'login_verify';
export type AuthStage=RequestOutcome|'supabase_url_missing'|'supabase_service_key_missing'|'supabase_anon_key_missing'|
 'rate_rpc_failed'|'staff_lookup_failed'|'auth_user_lookup_failed'|'recovery_provider_error'|'recovery_identity_mismatch'|
 'otp_provider_error'|'otp_identity_mismatch'|'otp_type_mismatch'|'otp_not_six_digits'|'challenge_issue_failed'|'challenge_consume_failed'|
 'sender_settings_lookup_failed'|'sender_not_configured'|'resend_key_missing'|'resend_rejected'|'resend_transport_failed'|'resend_response_unconfirmed'|
 'recovery_verify_failed'|'password_update_failed'|'otp_verify_failed'|'signout_unconfirmed'|'operation_failed'|'login_verified'|'login_denied'|'password_updated'|'reset_denied';
// Allow only documented, bounded codes. Never serialize error objects, messages, arbitrary names,
// identity hashes, account identifiers, headers, emails, tokens, passwords or provider payloads.
const codes=new Set([
 'over_email_send_rate_limit','over_request_rate_limit','email_not_confirmed','email_address_invalid','user_not_found',
 'validation_failed','not_admin','unexpected_failure','bad_json','weak_password','otp_expired','otp_disabled','bad_jwt',
 'invalid_credentials','invalid_api_key','missing_api_key','validation_error','invalid_from_address','invalid_to_address',
 'invalid_parameter','rate_limit_exceeded','daily_quota_exceeded','monthly_quota_exceeded','application_error',
 'internal_server_error','not_found','restricted_api_key','invalid_idempotency_key','concurrent_idempotent_requests',
 'ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND','EAI_AGAIN','UND_ERR_CONNECT_TIMEOUT',
 'PGRST202','PGRST204','PGRST301','PGRST116','42501','42P01','42703','22023','23505','23503',
]);
export function safeAuthFault(error:unknown):{code:string;status?:number}{
 if(!error||typeof error!=='object')return {code:'unclassified'};
 const value=error as Record<string,unknown>;
 const candidate=[value.code,value.name].find(c=>typeof c==='string'&&codes.has(c));
 const rawStatus=value.status ?? value.statusCode;
 return {
  code:typeof candidate==='string'?candidate:'unclassified',
  ...(typeof rawStatus==='number'&&Number.isInteger(rawStatus)&&rawStatus>=400&&rawStatus<=599?{status:rawStatus}:{}),
 };
}
export function logAuthStage(action:AuthAction,stage:AuthStage,error?:unknown){
 const fault=error===undefined?undefined:safeAuthFault(error);
 console.info('[CoffeeAuth]',action,stage,...(fault?['code='+fault.code,...(fault.status?['http='+fault.status]:[])]:[]));
}
