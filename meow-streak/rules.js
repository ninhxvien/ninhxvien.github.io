/** Puzzle rules and state transitions.
 * Columns run anchor→free tail. A move transfers ANY suffix, preserving order.
 * Mutating API: move returns null if illegal, otherwise event record.
 * resolve applies the collection cascade, then unlocks eligible ropes and reveals exposed tails once.
 * Collections enabled by a reveal or unlock are evaluated on the next action.
 */
export const isHidden=t=>t>=1000&&t<2000;
export const isFrozen=t=>t>=2000&&t<3000;
export const trueType=t=>isFrozen(t)?t-2000:isHidden(t)?t-1000:t;
const clone=x=>structuredClone(x);
function integer(x,name,min=0){if(!Number.isInteger(x)||x<min)throw Error(`Invalid ${name}: ${x}`);return x;}
function decode(raw,allowUnfilledBelt=false){
 let lock={}, tunnel; if(typeof raw==='object'&&raw!==null){
  for(const k of Object.keys(raw))if(!['column','columnType','columnInfo'].includes(k))throw Error(`Unknown column key ${k}`);
  if(raw.columnType==='unlock'){
   lock=clone(raw.columnInfo);if(!lock||!['collect_count','collect_type'].includes(lock.condition))throw Error('Invalid lock');
   integer(lock.count,'lock count',1);if(lock.condition==='collect_type')integer(lock.typeId,'lock type');
  }else if(raw.columnType==='tunnel'){
   const {beltSlots,queue}=raw.columnInfo??{};
   if(!Number.isInteger(beltSlots)||beltSlots<3||beltSlots>8||!Array.isArray(queue)||
      queue.some(t=>!Number.isInteger(t)||t<0||t>=2000))throw Error('Invalid tunnel configuration');
   tunnel={beltSlots,queue:[...queue]};
  }else if(raw.columnType&&!['default'].includes(raw.columnType))throw Error('Unknown column type');
  raw=raw.column;
 }
 if(typeof raw!=='string')throw Error('Column must be string');
 if(!tunnel&&(raw==='x'||raw==='x|'))return {jar:-1,beads:[],lock:{},slot:'retire'};
 const p=raw.split('|');if(p.length!==2)throw Error(`Bad column ${raw}`);
 const uint=s=>{if(!/^\d+$/.test(s)||+s>=1000)throw Error(`Bad type ${s}`);return +s;};
 const jar=p[0]==='-'?-1:uint(p[0]);
 const beads=p[1]===''?[]:p[1].split(',').map(t=>t[0]==='?'?1000+uint(t.slice(1)):t[0]==='i'?2000+uint(t.slice(1)):uint(t));
 if(tunnel){
  if(jar!==-1||(!allowUnfilledBelt&&beads.length!==tunnel.beltSlots)||beads.some(isFrozen))throw Error('A tunnel needs a full belt on a neutral rope');
  return {jar,beads,lock,slot:'park',tunnel};
 }
 return {jar,beads,lock,slot:jar<0?'park':'jar'};
}
export function parseLevel(raw,{allowUnfilledBelt=false}={}){
 if(typeof raw==='string')raw=JSON.parse(raw);
 const capacity=integer(raw.capacity,'capacity',2), groups_total=integer(raw.targetCups,'targetCups',2);
 if(!Array.isArray(raw.initial)||!Array.isArray(raw.incoming))throw Error('Missing initial/incoming');
 let initial=raw.initial.map(x=>decode(x,allowUnfilledBelt));if(initial.some(x=>x.slot==='retire'))throw Error('Initial retire');
 const variable=raw.columnCaps!=null;
 const caps=variable?raw.columnCaps.initial:initial.map(()=>capacity);
 if(!Array.isArray(caps)||caps.length!==initial.length)throw Error('Invalid initial capacities');
 const incCaps=variable?raw.columnCaps.incoming:raw.incoming.map(()=>capacity);
 if(!Array.isArray(incCaps)||incCaps.length!==raw.incoming.length)throw Error('Invalid incoming capacities');
 initial=initial.map((x,i)=>({...x,cap:integer(caps[i],'cap',1),frozen:(raw.frozenPots||[]).includes(i),sourceIndex:i}));
 if(!variable)initial.sort((a,b)=>(a.jar>=0)-(b.jar>=0));
 const incoming=raw.incoming.map((x,i)=>{const d=decode(x);return {...d,cap:d.slot==='retire'?0:integer(incCaps[i],'incoming cap',1)};});
 if(incoming.some(x=>x.tunnel))throw Error('A tunnel must be an initial rope');
 if(incoming.length>groups_total-1)throw Error('Too many incoming entries');
 while(incoming.length<groups_total-1)incoming.push({slot:'retire',jar:-1,beads:[],lock:{},cap:0});
 const level={id:raw.id??0,note:raw.note??'',capacity,groups_total,initial,incoming,variable,
  layout_rows:raw.layoutRows??1,layout_columns:raw.layoutColumns??5,
  sunlight_type:raw.sunlight?.typeId??-1,ice_mode:raw.iceMode??'blockCollection',whiteJar:raw.whiteJar??false};
 if(!['blockCollection','blockConnection'].includes(level.ice_mode))throw Error('Unknown ice mode');
 if(raw.bonus!=null){
  const {mode,targetColor}=raw.bonus;
  if(![1,2].includes(mode)||(targetColor!==null&&(!Number.isInteger(targetColor)||targetColor<0||targetColor>9)))throw Error('Cấu hình chậu vàng không hợp lệ.');
  level.bonus={mode,targetColor};
 }
 return level;
}
export function makeState(level){return {cols:level.initial.map(x=>[...x.beads]),jars:level.initial.map(x=>x.jar),caps:level.initial.map(x=>x.tunnel?.beltSlots??x.cap),gone:level.initial.map(()=>false),locks:level.initial.map(x=>clone(x.lock)),frozen_pots:level.initial.map(x=>x.frozen),done:0,cups:[],late_left:level.incoming.filter(x=>x.slot==='park').length,extra_rope_used:false,revive_ropes:0,varcap:level.variable,ice_mode:level.ice_mode,
 ...(level.initial.some(x=>x.tunnel)?{tunnels:level.initial.map(x=>x.tunnel?[...x.tunnel.queue]:null)}:{})};}
export const isLocked=(st,i)=>Object.keys(st.locks[i]||{}).length>0;
export const connectionBlocked=(st,t)=>isHidden(t)||(isFrozen(t)&&st.ice_mode==='blockConnection');
export const connectionType=(st,t)=>connectionBlocked(st,t)?t:isFrozen(t)?t-2000:t;
export function moveInfo(st,src,j,dst){
 if(src===dst||!st.cols[src]||!st.cols[dst]||isLocked(st,src)||isLocked(st,dst)||!Number.isInteger(j))return 0;
 const sc=st.cols[src],dc=st.cols[dst],k=sc.length-j;
 if(j<0||k<=0||st.tunnels?.[dst]||dc.length+k>st.caps[dst])return 0;
 if(!dc.length)return k;
 return !connectionBlocked(st,sc[j])&&!connectionBlocked(st,dc.at(-1))&&connectionType(st,sc[j])===connectionType(st,dc.at(-1))?k:0;
}
export function legalMoves(st){const out=[];st.cols.forEach((c,src)=>c.forEach((head,j)=>st.cols.forEach((_,dst)=>{const k=moveInfo(st,src,j,dst);if(k)out.push({src,j,dst,k,head});})));return out;}
export function depositReady(st,i){return !isLocked(st,i)&&!st.frozen_pots?.[i]&&st.jars[i]>=0&&st.caps[i]>0&&st.cols[i].length===st.caps[i]&&st.cols[i].every(t=>!isFrozen(t)&&t===st.jars[i])?st.caps[i]:0;}
function placeBatch(st,beads,ci){const order=[ci,...st.cols.map((_,i)=>i).filter(i=>i!==ci)],spawns=[];
 for(let bi=0;bi<beads.length;bi++){const d=order.find(i=>!st.tunnels?.[i]&&!isLocked(st,i)&&st.cols[i].length<st.caps[i]);if(d===undefined)break;
  let ev=spawns.find(s=>s.col===d);if(!ev){ev={col:d,types:[],from:st.cols[d].length,order:[]};spawns.push(ev);}ev.types.push(beads[bi]);ev.order.push(bi);st.cols[d].push(beads[bi]);}return spawns;}
export function resolve(st,level,{noDeposit=false}={}){
 const deposits=[],unlocked=[],revealed=[];let again=!noDeposit,guard=0;
 while(again&&guard++<40){again=false;for(let ci=0;ci<st.cols.length;ci++){
  const q=depositReady(st,ci);if(!q)continue;
  const fruit=st.jars[ci],nth=st.done,sun=level.sunlight_type>=0&&fruit===level.sunlight_type,melted=[],thawed_pots=[];
  st.cols[ci]=[];
  if(sun){st.frozen_pots.forEach((f,i)=>{if(f){thawed_pots.push({col:i,type:st.jars[i]});st.frozen_pots[i]=false;}});st.cols.forEach((c,i)=>c.forEach((v,j)=>{if(isFrozen(v)){c[j]=trueType(v);melted.push({col:i,index:j,before:v,type:c[j]});}}));}
  st.done++;st.cups.push(fruit);
  const inc=level.incoming[nth]||{slot:'retire',beads:[]};
  // Recount after each collection: a cascade can retire the sixth lane and
  // then clear one of the remaining five in the very same move.
  const keepLane=inc.slot==='retire' && st.gone.filter(gone=>!gone).length===5;
  if(st.born && !keepLane)st.born[ci]=st.done;
  if(inc.slot==='jar'){st.jars[ci]=inc.jar;st.caps[ci]=inc.cap??level.capacity;}
  else if(inc.slot==='park'){st.jars[ci]=-1;st.caps[ci]=inc.cap??level.capacity;st.late_left=Math.max(0,st.late_left-1);}
  else{st.jars[ci]=-1;if(!keepLane){st.caps[ci]=0;st.gone[ci]=true;}}
  const beads=(inc.beads||[]).map((t,i)=>isHidden(t)&&st.reveal_memory?.[`${nth}:${i}`]?trueType(t):t);
  const spawns=placeBatch(st,beads,ci);st.locks[ci]=st.gone[ci]?{}:clone(inc.lock||{});
  deposits.push({col:ci,fruit,q,nth,sun,melted,thawed_pots,spawns,...(keepLane?{keepLane:true}:{})});again=true;
 }}
 if(deposits.length)st.locks.forEach((lock,col)=>{if(!Object.keys(lock).length)return;const count=lock.condition==='collect_count'?st.done:st.cups.filter(t=>t===lock.typeId).length;if(count>=lock.count){unlocked.push({col,lock:clone(lock)});st.locks[col]={};}});
 st.cols.forEach((c,col)=>{const index=c.length-1,before=c[index];if(isHidden(before)){c[index]=trueType(before);revealed.push({col,index,before,type:c[index]});}});
 return {deposits,unlocked,revealed};
}
export function move(st,level,src,j,dst,options={}){
 if(isWin(st,level))return null;
 const k=moveInfo(st,src,j,dst);if(!k)return null;
 const source=st.cols[src],head=source[j],queue=st.tunnels?.[src];
 st.cols[dst].push(...source.splice(j));
 if(queue)source.unshift(...queue.splice(0,st.caps[src]-source.length).reverse());
 const events=resolve(st,level,options);
 // Harvest refills in this move still skip the newly emptied belt.
 if(queue&&!source.length){st.tunnels[src]=null;st.caps[src]=level.capacity;}
 return {src,j,dst,k,head,...events};
}
export const isWin=(st,level)=>st.done>=level.groups_total;

/** Born controls presentation order. Stable rope IDs are used for moves, hints and undo. */
export function makePlayState(level) {
 const state = makeState(level);
 state.born = state.cols.map(() => 0);
 return state;
}

export function visibleRopes(state) {
 return state.cols.map((_, i) => i).filter(i => !state.gone[i])
   .sort((a, b) => (state.born?.[a] ?? 0) - (state.born?.[b] ?? 0) || a - b);
}

export function canAddRope(state, level) {
 return !isWin(state, level) && !state.extra_rope_used && state.cols.length < 8;
}

export function canAddReviveRope(state, level) {
 return !isWin(state, level) && state.cols.length < 8;
}

function appendEmptyRope(board, level) {
 board.cols.push([]); board.jars.push(-1); board.caps.push(level.capacity);
 board.gone.push(false); board.locks.push({}); board.frozen_pots.push(false);
 board.tunnels?.push(null); board.born?.push(board.done);
}

export function addParkingRope(state, level, history = []) {
 if (!canAddRope(state, level)) return false;
 for (const board of [state, ...history.map(entry => entry.state)]) {
   appendEmptyRope(board, level);
   board.extra_rope_used = true;
 }
 return true;
}

/** Paid revive adds a parking rope without consuming the once-per-level Add Rope booster. */
export function addReviveRope(state, level, history = []) {
 if (!canAddReviveRope(state, level)) return false;
 for (const board of [state, ...history.map(entry => entry.state)]) {
   appendEmptyRope(board, level);
   board.revive_ropes = (board.revive_ropes || 0) + 1;
 }
 return true;
}

export function remainingLock(state, rope) {
 const lock = state.locks[rope];
 if (!lock?.condition) return 0;
 const collected = lock.condition === 'collect_type' ? state.cups.filter(color => color === lock.typeId).length : state.done;
 return Math.max(0, lock.count - collected);
}
