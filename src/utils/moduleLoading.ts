export const MODULE_TIMEOUT_MS=15000;
const STALE_RELOAD_KEY='da_stale_build_reload_at';

/** Errors browsers raise when a code-split file no longer exists (the site was redeployed). */
export function isStaleChunkError(error:unknown):boolean {
 const text=error instanceof Error?`${error.name} ${error.message}`:String(error);
 return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|ChunkLoadError|Loading chunk [\w-]+ failed/i.test(text);
}

/**
 * A page left open across a deployment still asks for the previous build's files, which no
 * longer exist; it used to wait for the timeout and show an error. Reload once into the
 * current build instead (at most once per minute, so a real outage cannot loop).
 */
export function recoverFromStaleBuild():boolean {
 if(typeof window==='undefined'||typeof location==='undefined')return false;
 try{
  const last=Number(sessionStorage.getItem(STALE_RELOAD_KEY)||0);
  if(Date.now()-last<60000)return false;
  sessionStorage.setItem(STALE_RELOAD_KEY,String(Date.now()));
 }catch{/* Without storage, still try one reload. */}
 void reloadCurrentPage();
 return true;
}

export function boundedModule<T>(load:()=>Promise<T>,timeout=MODULE_TIMEOUT_MS):Promise<T> {
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Object.assign(new Error('The page module did not finish loading. Please retry.'),{name:'ModuleLoadTimeout'})),timeout);
  Promise.resolve().then(load).then(value=>{clearTimeout(timer);resolve(value);},error=>{
   clearTimeout(timer);
   if(isStaleChunkError(error)&&recoverFromStaleBuild())return; // page reloads; keep the loader showing
   reject(error);
  });
 });
}

/**
 * Downloads the given page modules in the background once the app is idle, so opening those
 * pages later does not show the loading screen. Skipped on Data Saver and 2G connections.
 */
export function prefetchModules(loaders:Array<()=>Promise<unknown>>,delayMs=2500):()=>void {
 const connection=(navigator as Navigator&{connection?:{saveData?:boolean;effectiveType?:string}}).connection;
 if(connection?.saveData||/(^|-)2g$/.test(connection?.effectiveType||''))return()=>{};
 let cancelled=false;
 const idle=(callback:()=>void)=>('requestIdleCallback' in window?(window as any).requestIdleCallback(callback,{timeout:4000}):setTimeout(callback,200));
 const timer=setTimeout(()=>idle(async()=>{
  for(const load of loaders){
   if(cancelled||document.visibilityState==='hidden')return;
   try{await load();}catch{/* A failed prefetch is retried when the page is opened. */}
  }
 }),delayMs);
 return()=>{cancelled=true;clearTimeout(timer);};
}
/** Explicit recovery preserves the entire current URL and the provider's session. */
export async function reloadCurrentPage() {
 const cleanup=async()=>{
  if('serviceWorker' in navigator){
   const registrations=await navigator.serviceWorker.getRegistrations();
   await Promise.all(registrations.filter(r=>r.scope===location.origin+'/').map(r=>r.unregister()));
  }
  if('caches' in window)await Promise.all((await caches.keys()).filter(k=>k.startsWith('workbox-precache')||k==='api-runtime-cache').map(k=>caches.delete(k)));
 };
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{await Promise.race([cleanup(),new Promise<void>(resolve=>{timer=setTimeout(resolve,4000);})]);}catch{/* Recovery must still reload if browser cache APIs are unavailable. */}
 finally{clearTimeout(timer);window.location.reload();}
}
