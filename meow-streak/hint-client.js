import {move,isWin} from './rules.js';
const copy=x=>structuredClone(x);
export function stateKey(s){return JSON.stringify([s.cols,s.jars,s.caps,s.gone,s.locks.map(l=>[l.condition??'',l.typeId??-1,l.count??0]),s.done,s.cups,s.late_left,s.extra_rope_used,s.varcap,s.ice_mode,s.frozen_pots??[],Object.entries(s.reveal_memory??{}).sort(([a],[b])=>a.localeCompare(b)),...(s.tunnels?[s.tunnels]:[])]);}
export function verifyPath(state,level,path){
 if(!Array.isArray(path)||path.length>240)return false;
 const s=copy(state);for(const m of path){if(!Array.isArray(m)||m.length!==3||!m.every(Number.isInteger)||!move(s,level,...m))return false;}return isWin(s,level);
}

/** One worker/request; cancel terminates immediately, stale requests never yield hints.
 * request returns UNKNOWN on abort/failure; no rejection handling required by UI.
 * Compare result.key to stateKey(currentState) immediately before highlighting.
 */
export function createHintClient({WorkerClass=globalThis.Worker}={}){
 let active=null;
 const cancel=()=>{if(active){const a=active;active=null;a.worker.terminate();clearTimeout(a.timer);a.signal?.removeEventListener('abort',a.abort);a.resolve({status:'UNKNOWN',reason:'cancelled',key:a.key});}};
 return {cancel,async request(state,level,{signal,...options}={}){
  cancel();const key=stateKey(state);if(signal?.aborted)return {status:'UNKNOWN',reason:'cancelled',key};
  if(!WorkerClass)return {status:'UNKNOWN',reason:'worker-unavailable',key};
  return new Promise(resolve=>{
   let worker;try{worker=new WorkerClass(new URL('./hint-worker.js',import.meta.url),{type:'module'});}catch{return resolve({status:'UNKNOWN',reason:'worker-unavailable',key});}
   const a={worker,resolve,key,signal,abort:cancel};active=a;
   const finish=result=>{if(active!==a)return;active=null;worker.terminate();clearTimeout(a.timer);signal?.removeEventListener('abort',a.abort);resolve(result);};
   a.timer=setTimeout(()=>finish({status:'UNKNOWN',reason:'worker-timeout',key}),3000);
   signal?.addEventListener('abort',a.abort,{once:true});
   worker.onerror=()=>finish({status:'UNKNOWN',reason:'worker-error',key});
   worker.onmessage=({data})=>{if(data?.key!==key)return finish({status:'UNKNOWN',reason:'stale-response',key});if(data.status==='SOLVED'&&!verifyPath(state,level,data.path))return finish({status:'UNKNOWN',reason:'verification-failed',key});finish(data);};
   try{worker.postMessage({state:copy(state),level:copy(level),options});}catch{finish({status:'UNKNOWN',reason:'worker-error',key});}
  });
 }};
}
