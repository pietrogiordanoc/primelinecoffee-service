import { useEffect, useState } from 'react';
import LoadingSpinner from './LoadingSpinner';

export default function ConnectionState({ failed = false, onRetry, fullScreen = false }: { failed?: boolean; onRetry: () => void; fullScreen?: boolean }) {
  const [delayed,setDelayed] = useState(false);
  useEffect(() => {
    const timer=setTimeout(()=>setDelayed(true),12000);
    return ()=>clearTimeout(timer);
  },[]);
  return <div role={failed?'alert':'status'} aria-label="Loading Coffee Service" className={`flex flex-col items-center justify-center gap-3 p-6 text-center ${fullScreen?'min-h-screen':'min-h-48'}`}>
    {!failed && <LoadingSpinner size="lg" />}
    {(failed || delayed) && <>
      <p className="text-sm text-gray-700">{failed?'Unable to connect. Check your internet connection and try again.':'This is taking longer than usual.'}</p>
      <button type="button" className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white" onClick={onRetry}>Try again</button>
    </>}
  </div>;
}
