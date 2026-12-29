// A stalled browser/network request must not lock the loading screen indefinitely.
export async function withConnectionTimeout<T>(request: PromiseLike<T>, timeoutMs = 15000):Promise<T> {
  let timer:ReturnType<typeof setTimeout>|undefined;
  try {
    return await Promise.race([request,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Connection timed out')),timeoutMs);})]);
  } finally { if(timer!==undefined)clearTimeout(timer); }
}

// Bound only read-only PostgREST calls. Do not retry writes or interrupt media
// uploads/authentication, which can have completed remotely even if slow locally.
export function boundedDatabaseReads(fetcher:typeof fetch, timeoutMs=20000):typeof fetch {
  return async (input,init)=>{
    const request=input instanceof Request?input:null;
    const url=new URL(request?.url ?? String(input));
    const method=(init?.method ?? request?.method ?? 'GET').toUpperCase();
    if(method!=='GET'||!url.pathname.startsWith('/rest/v1/'))return fetcher(input,init);
    const controller=new AbortController();
    const callerSignal=init?.signal??request?.signal;
    const abort=()=>controller.abort(callerSignal?.reason);
    if(callerSignal?.aborted)abort();else callerSignal?.addEventListener('abort',abort,{once:true});
    const timer=setTimeout(()=>controller.abort(new Error('Connection timed out')),timeoutMs);
    try{return await fetcher(input,{...init,signal:controller.signal,cache:'no-store'});}
    finally{clearTimeout(timer);callerSignal?.removeEventListener('abort',abort);}
  };
}
