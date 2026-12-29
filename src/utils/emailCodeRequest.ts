/** Public UI message for any unaccepted sign-in code request. */
export const EMAIL_CODE_REQUEST_ERROR='Unable to send a sign-in code. Check your email address and try again later.';
export function acceptedEmailCodeRequest(ok:boolean,result:unknown):boolean{
  return ok && typeof result==='object' && result!==null && (result as {success?:unknown}).success===true;
}
/** Back changes only the step, typed code and error; the entered address is retained. */
export function returnToEmailStep(email:string){
  return {email,codeRequested:false,code:'',error:''};
}
