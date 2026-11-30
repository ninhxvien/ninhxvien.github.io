import {addParkingRope, addReviveRope, makePlayState, move, parseLevel, isWin} from './rules.js';

export const boosters = {
  undo: {label:'Undo', unlock:2, starter:2, price:600, icon:'undo'},
  hint: {label:'Hint', unlock:5, starter:2, price:800, icon:'hint'},
  'add-rope': {label:'Add Rope', unlock:8, starter:2, price:1500, icon:'add_rope'},
};
export const gifts = [
  {coins:50}, {'add-rope':1}, {undo:1}, {hint:1}, {coins:100}, {'add-rope':2}, {hint:2, coins:100, 'add-rope':2},
];
export const BONUS_GOLD = 100;
export function specialTurns(chestsClaimed = 0) {
  return chestsClaimed % 3 === 2 ? 5 : 3;
}
export function newAccount(coins = 900) {
  return {coins, lives:5, regenAt:0, unlimitedUntil:0, firstLifeGrant:false, stock:{undo:0,hint:0,'add-rope':0}, claimedBoosters:[], lessons:[], classic:[], holiday:[], tokens:0,
    giftDay:0, lastGift:'', specialAfter:0, specialClears:0, pendingChest:null, clawRound:0, clawTaken:[], clawOrders:null, avatar:4, winStreak:0, bestStreak:0, petCount:0, nextPetAt:0, season:'auto'};
}
export const PET_COOLDOWN_MS = 10000;
export function claimPetReward(account, now = Date.now()) {
  if (now < (account.nextPetAt || 0)) return 0;
  account.petCount = (account.petCount || 0) + 1;
  const reward = account.petCount % 3 === 0 ? 10 : 5;
  account.coins = (account.coins || 0) + reward;
  account.nextPetAt = now + PET_COOLDOWN_MS;
  return reward;
}
export function claimBoosterStarter(account, id) {
  const spec = boosters[id];
  if (!spec || !spec.starter) return 0;
  account.claimedBoosters ??= [];
  if (account.claimedBoosters.includes(id)) return 0;
  account.claimedBoosters.push(id);
  account.stock[id] = (account.stock[id] || 0) + spec.starter;
  return spec.starter;
}
export function recordWinStreak(account) {
  account.winStreak = (account.winStreak || 0) + 1;
  account.bestStreak = Math.max(account.bestStreak || 0, account.winStreak);
  return account.winStreak;
}
export function resetWinStreak(account) {
  account.winStreak = 0;
}
export function localDay(now = new Date()) {
  return [now.getFullYear(),now.getMonth()+1,now.getDate()].join('-');
}
export function holidayActive(account, now = new Date()) {
  return account.season === 'holiday' || account.season !== 'classic' &&
    now >= new Date(2026,10,18) && now < new Date(2027,0,7);
}
export function grantGift(account, today = localDay()) {
  if (account.lastGift === today) return false;
  const gift = gifts[account.giftDay];
  for (const [id,n] of Object.entries(gift)) {
    if (id === 'coins') account.coins += n;
    else account.stock[id] += n;
  }
  account.lastGift=today;
  account.giftDay=(account.giftDay+1)%gifts.length;
  return true;
}
const shopBoosters=['undo','hint','add-rope'];
export const shopCoins=50;
export function shopBooster(account){
  return shopBoosters[(account.shopClaims || 0)%shopBoosters.length];
}
export function grantShopGift(account,now=Date.now()){
  if(now<(account.shopReadyAt || 0))return false;
  account.stock[shopBooster(account)]++;
  account.coins+=shopCoins;
  account.shopClaims=(account.shopClaims || 0)+1;
  account.shopReadyAt=now+30*60*1000;
  return true;
}
// A second open board may save its own moves after another tab claims a gift.
export function mergeShopGifts(account,saved){
  const from=account.shopClaims || 0,to=saved?.shopClaims;
  if(!Number.isSafeInteger(to) || to<=from || !Number.isFinite(saved.shopReadyAt))return;
  shopBoosters.forEach((id,i)=>{
    const count=n=>Math.floor((n+shopBoosters.length-1-i)/shopBoosters.length);
    account.stock[id]+=count(to)-count(from);
  });
  account.coins+=(to-from)*shopCoins;
  account.shopClaims=to;
  account.shopReadyAt=saved.shopReadyAt;
}
export function buyBooster(account,id) {
  const offer=boosters[id];
  if (!offer || account.coins < offer.price) return false;
  account.coins -= offer.price; account.stock[id] += 3;
  return true;
}
export function usesLeft(account,run,id) {
  const unlock=boosters[id].unlock;
  return run.id < unlock ? 0 : account.stock[id] + Number(run.id === unlock && !run.trialUsed);
}
export function spendUse(account,run,id) {
  if (!usesLeft(account,run,id)) return false;
  if (run.id === boosters[id].unlock && !run.trialUsed) run.trialUsed=true;
  else account.stock[id]--;
  return true;
}
export function winAccount(account, cups, difficulty, seasonal, bonusCoins = 0) {
  const open = account.classic.length === 10;
  account.classic = [...new Set([...account.classic,...cups])];
  if (open) account.tokens++;
  else if (account.classic.length === 10) account.tokens += 3;
  if (seasonal && open) {
    const next = [...cups,...Array.from({length:10},(_,i)=>i)].find(id=>!account.holiday.includes(id));
    if (next !== undefined) account.holiday.push(next);
  }
  const gold = (difficulty === 'Hard' ? 60 : /super.?hard/i.test(difficulty) ? 100 : 20) + bonusCoins;
  account.coins += gold;
  return gold;
}

export function bonusColors(level, mode) {
  const counts = new Map();
  for (const {jar,retired} of [...level.initial,...level.incoming]) if (!retired && jar>=0) counts.set(jar,(counts.get(jar)??0)+1);
  return [...counts.keys()].filter(id=>counts.get(id)===1 && (mode===1 || level.initial.some(rope=>rope.jar===id))).sort((a,b)=>a-b);
}

export function bonusTarget(level, random = Math.random, mode=2) {
  mode = level.bonus?.mode ?? mode;
  if (level.sunlight_type>=0 || ![1,2].includes(mode)) return null;
  if (!level.bonus && (level.id < 9 || (level.id-9)%10)) return null;
  const pool=bonusColors(level, mode);
  if (!pool.length) return null;
  const preferred=level.bonus ? level.bonus.targetColor : level.id===9 ? 3 : 2;
  if (level.bonus && !pool.includes(preferred)) return null;
  return {color:pool.includes(preferred)?preferred:pool[Math.floor(random()*pool.length)], coins:BONUS_GOLD};
}

// Persist moves, the booster rope, and revive ropes, replaying against the current layout before accepting a save.
export function restoreBoard(row, saved) {
  if (saved?.id!==row.level_id || saved.hash!==row.source_sha256 || !Array.isArray(saved.path) || saved.path.length>10000) return null;
  const level=parseLevel({...row.raw,id:row.level_id}),state=makePlayState(level),history=[];
  if (!Number.isInteger(saved.addedAt) || saved.addedAt < -1 || saved.addedAt > saved.path.length) return null;
  const reviveAt = Array.isArray(saved.reviveAt) ? saved.reviveAt : [];
  if (reviveAt.some(at => !Number.isInteger(at) || at < 0 || at > saved.path.length)) return null;
  for (let i=0;i<=saved.path.length;i++) {
    if (i===saved.addedAt && !addParkingRope(state,level,history)) return null;
    for (const at of reviveAt) {
      if (at===i && !addReviveRope(state,level,history)) return null;
    }
    if (i===saved.path.length) break;
    const action=saved.path[i];
    if (!Array.isArray(action)||action.length!==3||!action.every(Number.isInteger)) return null;
    const before=structuredClone(state);
    if (!move(state,level,...action)) return null;
    history.push({state:before,moves:i,action});
  }
  return isWin(state,level) ? null : {state,history};
}

const regenMs=15*60*1000;
export function refreshLives(account,now=Date.now()) {
  if(account.lives>=5 || !account.regenAt || now<account.regenAt)return;
  const units=1+Math.floor((now-account.regenAt)/regenMs);
  account.lives=Math.min(5,account.lives+units);
  account.regenAt=account.lives===5?0:account.regenAt+units*regenMs;
}
export function loseLife(account,now=Date.now()) {
  refreshLives(account,now);
  if(account.unlimitedUntil>now || account.lives<=0)return;
  account.lives--;if(!account.regenAt)account.regenAt=now+regenMs;
}
export function refillLives(account) {
  refreshLives(account);
  const cost=(5-account.lives)*100;
  if(!cost || account.coins<cost)return false;
  account.coins-=cost;account.lives=5;account.regenAt=0;return true;
}
const openEmpty=(s,i)=>!s.gone[i] && !s.locks[i].condition && !s.cols[i].length;
export function ropeClap(run,before,after,source,cut,dest,bot){
  const empty=s=>s.cols.some((_,i)=>openEmpty(s,i)), prior=run.withoutEmpty;
  run.withoutEmpty=empty(after)?0:Math.min(10,prior+1);
  if(bot || run.id<=1 || run.claps.length>=3 || prior<10 || empty(before) || cut || !openEmpty(after,source) ||
    after.gone[dest] || before.born[dest]!==after.born[dest] ||
    after.cols[dest].length<before.cols[dest].length+before.cols[source].length)return false;
  const park=after.jars.filter((jar,i)=>jar<0&&!after.gone[i]&&!after.tunnels?.[i]&&!after.locks[i].condition);
  if(park.length>=2)return false;
  const key=JSON.stringify([source,cut,dest,before.cols,before.jars,before.born,before.locks,before.tunnels,before.cups]);
  if(run.claps.includes(key))return false;
  run.claps.push(key);return true;
}
