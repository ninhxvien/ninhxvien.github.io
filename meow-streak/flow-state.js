/** Pure local campaign progress. Storage I/O deliberately belongs to caller.
 * Never infer rewards from an untrusted persisted coin total.
 * Rewards ledger is the single source of truth; completion is a bounded set.
 */
export const TUTORIAL_STEPS=Object.freeze([
 Object.freeze({src:1,j:1,dst:0}),
 Object.freeze({src:2,j:0,dst:1}),
 Object.freeze({src:3,j:1,dst:2}),
 Object.freeze({src:0,j:1,dst:3})
]);
const int=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
function countOK(n){if(!int(n,1,10000))throw new RangeError('levelCount must be an integer from 1 to 10000');return n;}
export function newProgress(levelCount=125){return {version:1,levelCount:countOK(levelCount),completed:[],rewards:{},coins:0,tutorialDone:false};}
/** Accept JSON string or plain object. Corrupt/foreign shapes reset safely.
 * Trusted levelCount controls bounds. Only completed IDs with valid rewards
 * are retained. No arbitrary keys, prototypes or large numeric balances copied.
 * Optional trusted targetCounts (array indexed level-1) rejects inflated awards.
 */
export function sanitizeProgress(input,levelCount=125,targetCounts=null){
 const out=newProgress(levelCount);let x=input;
 if(typeof x==='string'){if(x.length>2000000)return out;try{x=JSON.parse(x)}catch{return out}}
 if(!x||typeof x!=='object'||Array.isArray(x)||x.version!==1)return out;
 if(!Array.isArray(x.completed)||!x.rewards||typeof x.rewards!=='object'||Array.isArray(x.rewards))return out;
 const ids=[...new Set(x.completed.filter(n=>int(n,1,levelCount)))].sort((a,b)=>a-b);
 for(const id of ids){if(!Object.hasOwn(x.rewards,String(id)))continue;const targets=x.rewards[String(id)];if(!int(targets,1,10000))continue;
  if(targetCounts&&targets!==targetCounts[id-1])continue;
  out.completed.push(id);out.rewards[String(id)]=targets;out.coins+=targets*10;
 }
 out.tutorialDone=x.tutorialDone===true||out.completed.includes(1);return out;
}
export function serializeProgress(state){return JSON.stringify(sanitizeProgress(state,state.levelCount));}
export function nextUncompleted(state){const clean=sanitizeProgress(state,state.levelCount),done=new Set(clean.completed);for(let n=1;n<=clean.levelCount;n++)if(!done.has(n))return n;return null;}
/** Pure transition, never mutates input. Caller may persist then update UI.
 * Should be called only on an independently verified win; this is not a solver.
 * Duplicate win/replay yields zero, even if caller supplies a different target count.
 */
export function completeLevel(state,levelId,collectedTargets){
 const count=countOK(state?.levelCount);if(!int(levelId,1,count))throw new RangeError('Invalid levelId');
 if(!int(collectedTargets,1,10000))throw new RangeError('Invalid collectedTargets');
 const progress=sanitizeProgress(state,count);
 if(progress.completed.includes(levelId))return {progress,awarded:0,firstCompletion:false,nextLevel:nextUncompleted(progress)};
 progress.completed.push(levelId);progress.completed.sort((a,b)=>a-b);progress.rewards[String(levelId)]=collectedTargets;
 const awarded=collectedTargets*10;progress.coins+=awarded;if(levelId===1)progress.tutorialDone=true;
 return {progress,awarded,firstCompletion:true,nextLevel:nextUncompleted(progress)};
}
/** Resume a guided step only when its board checkpoint has been restored. */
export function newTutorial({levelId=1,completed=false,debugBypass=false}={}){return {active:levelId===1&&!completed&&!debugBypass,step:0};}
export function restoreTutorial(initial, saved) {
 if (!initial.active || !saved || typeof saved.active !== 'boolean' || !Number.isSafeInteger(saved.step) || saved.step < 0) return initial;
 const step = Math.min(saved.step, TUTORIAL_STEPS.length);
 return {active: saved.active && step < TUTORIAL_STEPS.length, step};
}
export function expectedTutorialMove(t){return t?.active&&int(t.step,0,TUTORIAL_STEPS.length-1)?{...TUTORIAL_STEPS[t.step]}:null;}
export function tutorialAllowsGrab(t,src,j){const m=expectedTutorialMove(t);return !m||(m.src===src&&m.j===j);}
export function tutorialAllowsMove(t,src,j,dst){const m=expectedTutorialMove(t);return !m||(m.src===src&&m.j===j&&m.dst===dst);}
/** Advance ONLY after confirmed successful move; blocked/cancelled drops don't count. */
export function advanceTutorial(t,move,{succeeded=false}={}){
 const current={active:t?.active===true,step:int(t?.step,0,TUTORIAL_STEPS.length)?t.step:0};
 if(!current.active||!succeeded||!move||!tutorialAllowsMove(current,move.src,move.j,move.dst))return current;
 current.step++;if(current.step>=TUTORIAL_STEPS.length){current.step=TUTORIAL_STEPS.length;current.active=false;}return current;
}
