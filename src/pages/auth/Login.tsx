import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, ClipboardPaste } from 'lucide-react';
import { parsePastedEmailCode } from '@/utils/emailCodeInput';
import { loginSchema, type LoginInput } from '@/utils/validationSchemas';
import { useAuthStore } from '@/stores/authStore';
import { supabase } from '@/lib/supabase';
import {markEmailCodeSession,clearEmailCodeSession} from '@/utils/emailCodeSession';

export default function Login() {
  const navigate = useNavigate();
  const { setUser, setUserProfile } = useAuthStore();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [mode,setMode]=useState<'code'|'password'|'recovery'>('code');
  const [codeEmail,setCodeEmail]=useState('');
  const [code,setCode]=useState('');
  const [codeRequested,setCodeRequested]=useState(false);
  const [codeError,setCodeError]=useState('');
  const [codeLoading,setCodeLoading]=useState(false);
  const codeInputRef=useRef<HTMLInputElement>(null);
  const [pasteHint,setPasteHint]=useState('');
  useEffect(()=>{ if(mode==='code' && codeRequested) codeInputRef.current?.focus(); },[mode,codeRequested]);
  const applyPastedCode=(text:string)=>{
    const parsed=parsePastedEmailCode(text);
    if(parsed){setCode(parsed);setCodeError('');setPasteHint('');codeInputRef.current?.focus();}
    else setPasteHint('Copy the six-digit code from your email and try again.');
  };
  async function pasteCode(){
    try{if(!navigator.clipboard?.readText)throw new Error('Clipboard unavailable');applyPastedCode(await navigator.clipboard.readText());}
    catch{codeInputRef.current?.focus();setPasteHint('Press and hold the code field, then tap Paste.');}
  }
  const [recoveryEmail,setRecoveryEmail]=useState('');
  const [recoveryMessage,setRecoveryMessage]=useState('');
  const [recoveryError,setRecoveryError]=useState('');
  const [recoveryLoading,setRecoveryLoading]=useState(false);

  const {
    register,
    getValues,
    setValue,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (data: LoginInput) => {
    try {
      setLoading(true);
      setError(null);

      // Password fallback remains available until email delivery is verified.
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: data.email,
        password: data.password,
      });

      if (authError) throw authError;
      if (!authData.user) throw new Error('No user data returned');
      clearEmailCodeSession();

      setUser(authData.user);

      // Get user profile
      const { data: userProfile, error: profileError } = await supabase
        .from('users')
        .select('*')
        .eq('id', authData.user.id)
        .single();

      if (profileError) throw profileError;
      setUserProfile(userProfile);

      // Redirect by role
      if (userProfile?.role === 'technician') {
        navigate('/technician');
      } else {
        navigate('/admin');
      }
    } catch (err: any) {
      setError(err.message || 'Login error');
    } finally {
      setLoading(false);
    }
  };

  async function requestCode(event?:React.FormEvent){
    event?.preventDefault();if(codeLoading)return;
    setCodeLoading(true);setCodeError('');setCode('');setPasteHint('');
    try{
      const response=await fetch('/.netlify/functions/password-recovery',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'login_request',email:codeEmail.trim()})});
      if(!response.ok)throw new Error('Unable to request a code.');
      setCodeRequested(true);
    }catch{setCodeError('Unable to request a code right now. Please try again.');}
    finally{setCodeLoading(false);}
  }
  async function verifyCode(event:React.FormEvent){
    event.preventDefault();if(codeLoading||!/^\d{6}$/.test(code))return;
    setCodeLoading(true);setCodeError('');
    try{
      const response=await fetch('/.netlify/functions/password-recovery',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'login_verify',email:codeEmail.trim(),code})});
      const result=await response.json();
      if(!response.ok||!result.success||!result.access_token||!result.refresh_token||!result.accountId)throw new Error('Invalid code');
      markEmailCodeSession(result.accountId,result.access_token);
      const {data,error:sessionError}=await supabase.auth.setSession({access_token:result.access_token,refresh_token:result.refresh_token});
      if(sessionError||!data.user||data.user.id!==result.accountId){clearEmailCodeSession();await supabase.auth.signOut({scope:'local'});throw new Error('Unable to establish session');}
      const {data:profile,error:profileError}=await supabase.from('users').select('*').eq('id',data.user.id).single();
      if(profileError||!profile?.is_active){await supabase.auth.signOut({scope:'local'});throw new Error('Account unavailable');}
      setUserProfile(profile);setUser(data.user);setCode('');
      navigate(profile.role==='technician'?'/technician':'/admin',{replace:true});
    }catch{setCode('');setCodeError('This code is incorrect, expired or no longer available. Request a new code.');}
    finally{setCodeLoading(false);}
  }

  async function requestReset(event:React.FormEvent) {
    event.preventDefault();
    if(recoveryLoading) return;
    setRecoveryError('');setRecoveryMessage('');setRecoveryLoading(true);
    try {
      const result=await fetch('/.netlify/functions/password-recovery',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'request',email:recoveryEmail.trim()})
      });
      if(!result.ok) throw new Error('Unable to request a reset right now.');
      setRecoveryMessage('If an active account matches that email, a secure password reset link will be sent. Check your inbox and spam folder.');
    }catch{setRecoveryError('Unable to request a reset right now. Please try again.');}
    finally{setRecoveryLoading(false);}
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 px-4">
      <div className="max-w-md w-full">
        <div className="bg-white rounded-2xl shadow-xl p-8">
          {/* Logo */}
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary-100 text-primary-600 mb-4">
              <svg
                className="w-8 h-8"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                />
              </svg>
            </div>
            <h1 className="text-2xl font-bold text-gray-900">
              Prime Line Coffee Service
            </h1>
            <p className="text-gray-600 mt-2">Technical Service Management System</p>
          </div>

          {mode==='code'? <form onSubmit={codeRequested?verifyCode:requestCode} className="space-y-5">
            <div className="text-center">
              <h2 className="text-lg font-semibold text-gray-900">{codeRequested?'Enter your sign-in code':'Sign in with email'}</h2>
              <p className="mt-2 text-sm text-gray-600">{codeRequested?'If an active account matches your email, a 6-digit code has been sent. Check your inbox and spam folder.':'No password to remember. Receive a secure code by email and stay signed in for up to 24 hours.'}</p>
            </div>
            {codeError&&<div role="alert" className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{codeError}</div>}
            {codeRequested?<>
              <p className="text-center text-sm text-gray-700 break-all">{codeEmail}</p>
              <label htmlFor="login-code" className="block text-sm font-medium text-gray-700">6-digit code
                <input ref={codeInputRef} id="login-code" name="one-time-code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onPaste={event=>{event.preventDefault();applyPastedCode(event.clipboardData.getData('text'));}} onChange={event=>{setCode(event.target.value.replace(/\D/g,'').slice(0,6));setPasteHint('');}} className="mt-2 w-full px-4 py-3 text-center tracking-[0.5em] text-2xl font-semibold border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent" placeholder="000000" />
              </label>
              <div className="flex justify-end"><button type="button" disabled={codeLoading} onClick={()=>void pasteCode()} className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-primary-700 bg-primary-50 rounded-lg hover:bg-primary-100"><ClipboardPaste className="h-4 w-4" aria-hidden="true"/>Paste code</button></div>
              {pasteHint&&<p role="status" className="text-xs text-gray-600">{pasteHint}</p>}
              <button type="submit" disabled={codeLoading||code.length!==6} className="w-full bg-primary-600 hover:bg-primary-700 text-white font-medium py-3 px-4 rounded-lg transition disabled:opacity-50">{codeLoading?'Please wait…':'Sign In'}</button>
              <div className="flex items-center justify-between gap-3 text-sm">
                <button type="button" disabled={codeLoading} onClick={()=>void requestCode()} className="text-primary-700 hover:underline font-medium disabled:opacity-50">Send a new code</button>
                <button type="button" disabled={codeLoading} onClick={()=>{setCodeRequested(false);setCode('');setCodeError('');}} className="text-gray-600 hover:underline">Change email</button>
              </div>
            </>:<>
              <label htmlFor="code-email" className="block text-sm font-medium text-gray-700">Staff email
                <input id="code-email" type="email" autoComplete="email" required maxLength={254} value={codeEmail} onChange={event=>setCodeEmail(event.target.value)} className="mt-2 w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent" placeholder="user@example.com" />
              </label>
              <button type="submit" disabled={codeLoading} className="w-full bg-primary-600 hover:bg-primary-700 text-white font-medium py-3 px-4 rounded-lg transition disabled:opacity-50">{codeLoading?'Sending…':'Send Sign-in Code'}</button>
            </>}
            <button type="button" disabled={codeLoading} onClick={()=>{setValue('email',codeEmail);setMode('password');setError(null);}} className="w-full text-gray-500 hover:text-primary-700 hover:underline text-sm font-medium">Use password instead</button>
          </form>:mode==='recovery'? <form onSubmit={requestReset} className="space-y-5">
            <div className="text-center">
              <h2 className="text-lg font-semibold text-gray-900">Forgot your password?</h2>
              <p className="mt-2 text-sm text-gray-600">Enter your staff email to receive a secure reset link.</p>
            </div>
            {recoveryMessage && <div role="status" className="px-4 py-3 rounded-lg bg-green-50 border border-green-200 text-green-800 text-sm">{recoveryMessage}</div>}
            {recoveryError && <div role="alert" className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{recoveryError}</div>}
            <label htmlFor="recovery-email" className="block text-sm font-medium text-gray-700">Email
              <input id="recovery-email" type="email" autoComplete="email" required maxLength={254} value={recoveryEmail} onChange={event=>setRecoveryEmail(event.target.value)} className="mt-2 w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent" placeholder="user@example.com" />
            </label>
            <button type="submit" disabled={recoveryLoading || !!recoveryMessage} className="w-full bg-primary-600 hover:bg-primary-700 text-white font-medium py-3 px-4 rounded-lg transition disabled:opacity-50">{recoveryLoading?'Sending…':'Send Reset Link'}</button>
            <button type="button" onClick={()=>{setMode('code');setRecoveryMessage('');setRecoveryError('');}} className="w-full text-primary-700 hover:underline text-sm font-medium">Back to Sign In</button>
          </form> : <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-2">
                Email
              </label>
              <input
                {...register('email')}
                type="email"
                id="email"
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent transition"
                placeholder="user@example.com"
              />
              {errors.email && (
                <p className="mt-1 text-sm text-red-600">{errors.email.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-2">
                Password
              </label>
              <div className="relative">
                <input
                  {...register('password')}
                  type={showPassword ? 'text' : 'password'}
                  id="password"
                  className="w-full px-4 py-3 pr-12 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent transition"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 transition"
                >
                  {showPassword ? (
                    <EyeOff className="w-5 h-5" />
                  ) : (
                    <Eye className="w-5 h-5" />
                  )}
                </button>
              </div>
              {errors.password && (
                <p className="mt-1 text-sm text-red-600">{errors.password.message}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-primary-600 hover:bg-primary-700 text-white font-medium py-3 px-4 rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
            <button type="button" onClick={()=>{setRecoveryEmail(getValues('email')||'');setMode('recovery');setError(null);}} className="w-full text-primary-700 hover:underline text-sm font-medium">Forgot Password?</button>
            <button type="button" onClick={()=>{setCodeEmail(getValues('email')||'');setMode('code');setError(null);}} className="w-full text-gray-500 hover:text-primary-700 hover:underline text-sm font-medium">Use email code</button>
          </form>}
        </div>

        <div className="mt-6 text-center text-sm text-gray-500">
          <p>© 2026 Prime Line Coffee Service. All rights reserved.</p>
        </div>
      </div>
    </div>
  );
}
