import {cafeColor,portrait,catMarkup,preloadBoardCats,dressColumn,jumpIntoBed,hopToSill,hopToPerches} from './cafe/board.js';
import {campaignDifficulty} from './campaign-difficulty.js';
import {createRopeMotion} from './rope-motion.js';
import {openPanel,closePopup,setPopupSound,element,art,hero,rewardIcons,dailyGift,badgesFor,badgeGrid,profilePanel} from './popup-ui.js';
import {resolveDropTarget,resolveFastRelease,headFromGrip,capturedSpriteRect} from './drop-target.js';
import {createHintClient,stateKey} from './hint-client.js';
import {animateReturn,cancelReturn,cancelAllReturns,movingFlower,paintMovingFlower} from './return-animation.js';
import {poseFromRect} from './drop-geometry.js';
import {createFlowUI} from './flow-ui.js';
import {sanitizeProgress,serializeProgress,completeLevel,nextUncompleted,newTutorial,restoreTutorial,expectedTutorialMove,tutorialAllowsGrab,tutorialAllowsMove,advanceTutorial} from './flow-state.js';
import {playSparkles,animateReveal,animateRopeClap,animateCoinReward,
  cancelReveal,cancelAllReveals} from './animation.js';
import {measuredRender,perfPhase} from './perf.js';
import {parseLevel,makePlayState,canAddRope,addParkingRope,canAddReviveRope,addReviveRope,remainingLock,legalMoves,move,moveInfo,connectionBlocked,isWin,isFrozen,isHidden,trueType,isLocked} from './rules.js';
import {isDeadEnd} from './dead-end.js';
import {nextFeatureProgress} from './new-features.js';
import {ensureClawState,canDeliverOrder} from './claw-orders.js';
import {advanceDragChain} from './drag-chain.js';
import {showClaw} from './claw-machine.js';
import {boosters,newAccount,claimBoosterStarter,grantGift,grantShopGift,mergeShopGifts,shopBooster,shopCoins,gifts,localDay,buyBooster,usesLeft,spendUse,winAccount,recordWinStreak,resetWinStreak,claimPetReward,bonusTarget,specialTurns,restoreBoard,holidayActive,refreshLives,loseLife,refillLives,ropeClap} from './player.js';
import {modern,setBoardSkin} from './plush-art.js';
import {createSfxEngine} from './sfx-engine.js';
import {createCafeVfx} from './cafe/vfx.js';
import {createComboTracker} from './combo-tracker.js';
const $=s=>document.querySelector(s);
// The portal release loads SDK v3 before this module. Fetch campaign data in parallel.
const sdk = window.CrazyGames?.SDK;
const portalReady = (async () => {
  if (!sdk) return null;
  try {
    await sdk.init();
    if (sdk.environment === 'disabled') return null;
    sdk.game.loadingStart();
    return sdk.game;
  } catch (error) {
    console.warn('CrazyGames initialization:', error);
    return null;
  }
})();
const [rows,specialBank,newFeaturesData]=await Promise.all([
  fetch('./data/unity-campaign.json').then(response=>response.json()),
  fetch('./data/special-bank.json').then(response=>response.json()),
  fetch('./data/new-features.json').then(response=>response.json()).catch(()=>({features:[]})),
]);
let soundOn = true;
let portalMuted = false;
try { soundOn = localStorage.getItem('plush.sound') !== 'off'; } catch {}
const specialRows=specialBank.rows;
let autoId=0, autoRunning=false, endAutoMeter;
function stopAuto(){
  autoId++;autoRunning=false;
  endAutoMeter?.();endAutoMeter=null;
  $('#auto').textContent='Tự giải';$('#auto').setAttribute('aria-pressed','false');
}
function startAutoMeter() {
  const out=$('#auto-fps');
  let raf,previous,frames=0,total=0,interval=0,intervalFrames=0;
  out.textContent='';
  function tick(now){
    if(previous!==undefined){
      const dt=now-previous;
      total+=dt;interval+=dt;frames++;intervalFrames++;
      if(interval>=700){out.textContent=Math.round(1000*intervalFrames/interval)+' FPS';interval=0;intervalFrames=0;}
    }
    previous=now;raf=requestAnimationFrame(tick);
  }
  const resetTimestamp=()=>{previous=undefined;};
  document.addEventListener('visibilitychange',resetTimestamp);
  raf=requestAnimationFrame(tick);
  return ()=>{
    cancelAnimationFrame(raf);
    document.removeEventListener('visibilitychange',resetTimestamp);
    if(total)out.textContent=Math.round(1000*frames/total)+' FPS';
  };
}
let busy=false,flowerStep=60,layoutCapacity=1;const hints=createHintClient();let hintGeneration=0,hintPending=false,hintGuide=null,bagTip=null,activeBoosterCoach=null;
function clearBoosterCoach(){activeBoosterCoach?.remove();activeBoosterCoach=null;}
function cancelHints(){hintGeneration++;hintPending=false;hintGuide=null;hints.cancel();}
const sfx = createSfxEngine();
const vfx = createCafeVfx();
const comboTracker = createComboTracker();
let runSeq = 0, runTag = '';
let setCatsDragging = null;
const CORE_SFX = ['sfx_pick_item','sfx_drop_item','sfx_item_complete','sfx_click_button','sfx_pick_fail','cat_cushion_pat','cat_sill_hop','cat_sill_pat','harvest_combo','sfx_win_level_complete'];
let lastCushionPat=-Infinity;
const ropeMotion=createRopeMotion($('#board'));
const occupiedByHarvest = new Map(), flyingCups = new Set();
let boardEpoch=0, previousSillArrival=Promise.resolve();
function cancelHarvests(){
  ropeMotion.clear();
  if (occupiedByHarvest.size) $('#quota').replaceChildren();
  for(const {column} of occupiedByHarvest.values()) column.remove();
  previousSillArrival=Promise.resolve();
  boardEpoch++;occupiedByHarvest.clear();flyingCups.clear();
}
function delivered(){return flyingCups.size ? Math.min(...flyingCups) : state.done;}
function sound(name, pitch = 1, gain = 1) {
  if (!soundOn || portalMuted) return;
  return sfx.play(name, pitch, gain);
}
function pulseBoard() {
  const m = $('main');
  if (!m) return;
  m.classList.remove('board-pulse');
  void m.offsetWidth;
  m.classList.add('board-pulse');
}
function rectCenter(el) {
  if (!el?.getBoundingClientRect) return null;
  const r = el.getBoundingClientRect();
  return r.width ? {x: r.left + r.width / 2, y: r.top + r.height / 2} : null;
}
setPopupSound(sound);
// Voice IDs follow Cutie-Sort-H5's cat catalog. Black shares blue's call and orange shares red's.
const catCalls={blue:'01',red:'02',purple:'03',pink:'04',green:'05',yellow:'06',brown:'07',lightblue:'08',black:'01',orange:'02'};
let lastCall, lastCallAt=-Infinity;
function meow(type,gain=1) {
  if (!soundOn || portalMuted || document.hidden || isHidden(type)) return;
  const id=catCalls[cafeColor(trueType(type))];
  const now=performance.now();
  if (!id || now-lastCallAt<300 || (lastCall && !lastCall.paused && !lastCall.ended)) return;
  lastCallAt=now;
  lastCall=sound('cat_voice_'+id,1,gain);
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)lastCall?.pause();});
const releaseBuild=document.body.dataset.build==='release';
const params=new URLSearchParams(location.search);
const debugBypass=!releaseBuild && params.get('debug')==='1';
const levelParam=Number(params.get('level')||1);
let ix=Number.isSafeInteger(levelParam)?Math.min(rows.length-1,Math.max(0,levelParam-1)):0,level,state,selected=null,history=[],moves=0;
const clone=x=>structuredClone(x);
const targetCounts=rows.map(row=>row.raw.targetCups);
const PROGRESS_KEY = 'sort-color-puzzle-progress-v1';
let progress;try{progress=sanitizeProgress(localStorage.getItem(PROGRESS_KEY),rows.length,targetCounts)}catch{progress=sanitizeProgress(null,rows.length)}
let tutorial=newTutorial(),screen='game',elapsed=0,clockStart=null,winCommitted=false;
const requestedLevel=params.has('level');
let sessionTheme=releaseBuild ? null : params.get('season');
const PLAYER_KEY = 'plush-streak-player-v2';
let legacy=false;try{legacy=localStorage.getItem(PROGRESS_KEY)!==null;}catch{}
let account = newAccount(legacy?progress.coins:900), savedRun = null, run;
try {
  const saved = JSON.parse(localStorage.getItem(PLAYER_KEY));
  if (saved?.account && saved.progress) {
    progress = sanitizeProgress(saved.progress,rows.length,targetCounts);
    account = {...account,...saved.account,stock:{...account.stock,...saved.account.stock}};
    savedRun = saved.run;
  }
} catch {}
let cloudDataApi = null;
function syncShopGift(){
  try { mergeShopGifts(account,JSON.parse(localStorage.getItem(PLAYER_KEY))?.account); } catch {}
}
function persist(){
  syncShopGift();
  const payload = JSON.stringify({progress,account,run:savedRun});
  try { localStorage.setItem(PLAYER_KEY,payload); } catch {}
  if (cloudDataApi) { try { cloudDataApi.setItem(PLAYER_KEY, payload); } catch {} }
}
function currentRow(){ return run?.special ? {...specialRows[run.special-1],level_id:ix+1} : rows[ix]; }
function checkpoint(){
  if (!state || winCommitted || !run) return;
  savedRun = {...run, hash:currentRow().source_sha256, path:history.map(entry=>entry.action), tutorial:{...tutorial},
    elapsed:elapsed+(clockStart===null?0:performance.now()-clockStart)};
  persist();
}
function seasonalNow(){
  return sessionTheme==='classic'?false:sessionTheme==='holiday'?true:holidayActive(account);
}
function latchSkin(){
  document.body.classList.remove('cafe-home');
  document.body.classList.add('meow-cafe');
  document.body.dataset.difficulty = run.special ? 'special' : run.bonus ? 'bonus' : campaignDifficulty(ix+1).toLowerCase();
  document.title='Meow Streak · '+(run.special?'Challenger':'Level '+(ix+1));
  void import('./cafe/cats.js').then(module=>{setCatsDragging=module.setBoardDragging;module.wakeCats();}).catch(reportEffect);
  const seasonal=run?.seasonal ?? seasonalNow();
  setBoardSkin(seasonal ? (run?.mascots ? 'mascot' : 'costume') : 'classic');
  document.body.classList.toggle('holiday',seasonal);
}
function syncButtons(){
  for (const [id, spec] of Object.entries(boosters)) {
    const button=$('#'+id);
    const locked=ix+1<spec.unlock;
    const left=locked?0:usesLeft(account,run,id);
    const badge=button.querySelector('b'), count=locked?'🔒':left>0?String(left):'+';
    const title=locked?'Unlocks at level '+spec.unlock:left>0?spec.label:'Get more '+spec.label;
    if (badge.textContent!==count) badge.textContent=count;
    badge.classList.toggle('get-more',!locked && left===0);
    if (button.title!==title) button.title=title;
  }
}
function shop({claimedId}={}){
  syncShopGift();
  const booster=shopBooster(account);
  const note=claimedId ? 'Collected '+shopCoins+' coins and 1 '+boosters[claimedId].label+'!' : 'A free gift every 30 minutes.';
  const body=hero('plush_chest_open',note);
  body.append(element('b','',claimedId?'Next gift':'Free gift'),rewardIcons({coins:shopCoins,[booster]:1}));
  const claim=()=>{
    syncShopGift();
    const current=shopBooster(account);
    const granted=grantShopGift(account);
    if(granted){
      persist();
      sound('bonus_coin_chime');
    }
    refreshScreen();
    shop({claimedId:granted ? current : null});
  };
  const panel=openPanel('Shop',body,[{label:'Claim free gift',tone:'gold',act:()=>{
    if(navigator.locks)void navigator.locks.request(PLAYER_KEY+'-shop',claim);
    else claim();
  }}],{kind:'shop-gift'});
  const button=panel.querySelector('.panel-actions button');
  function update(){
    if(!panel.open || !button.isConnected)return;
    const left=Math.ceil(((account.shopReadyAt || 0)-Date.now())/1000);
    button.disabled=left>0;
    button.textContent=left>0?'Next gift in '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'Claim free gift';
    if(left>0)setTimeout(update,1000);
  }
  update();
}
window.addEventListener('storage',event=>{
  if(event.key!==PLAYER_KEY)return;
  const previous=account.shopClaims;
  syncShopGift();
  if(previous===account.shopClaims)return;
  if(screen==='home')refreshScreen();
  if($('#game-panel').open && $('#game-panel').dataset.kind==='shop-gift')shop();
});
function boosterOffer(id){
  const b=boosters[id];
  const descriptions={undo:'Take back the last move.',hint:'Find your next move.','add-rope':'Hang an extra rope on the board.'};
  openPanel('No '+b.label+' uses left',hero('icon_'+b.icon,descriptions[id],'×3'),[
    {label:'Get pack',coins:b.price,disabled:account.coins<b.price,act:()=>{
      if(buyBooster(account,id)){
        persist();refreshScreen();
        // Auto-use the newly bought booster once the dialog finishes closing (Unity BoosterOffer).
        if(screen==='game'&&!winCommitted&&!busy&&!drag&&usesLeft(account,run,id)>0)queueMicrotask(()=>executeBooster(id));
      }
    }},
    ...(account.coins<b.price?[{label:'Free gift',tone:'gold',act:shop}]:[])
  ],{kind:'booster',walletCoins:account.coins});
}
function lifePanel(){
  refreshLives(account);
  const unlimited=account.unlimitedUntil>Date.now(),full=account.lives===5,cost=(5-account.lives)*100;
  const note=unlimited?'Unlimited lives · '+Math.ceil((account.unlimitedUntil-Date.now())/60000)+' min':
    full?'Your lives are full.':'Next life in '+Math.max(1,Math.ceil((account.regenAt-Date.now())/60000))+' min';
  openPanel('Refill Lives',hero(unlimited?'shop_unlimited_heart':'shop_heart',note,unlimited?'∞':account.lives+'/5'),
    unlimited||full?[{label:'Done'}]:[
      {label:'Refill all',coins:cost,disabled:account.coins<cost,act:()=>{refillLives(account);persist();refreshScreen();}}
    ],{kind:'lives',walletCoins:account.coins});
}
const isLocalHost = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
function openClaw(){showClaw(account,persist,openPanel,refreshScreen,sound,{playLevel:()=>startLevel(savedRun?.id??(nextUncompleted(progress)||rows.length)),openLives:lifePanel,openShop:shop,cheat:isLocalHost});}
function claimChest(){
  const reward=account.pendingChest;
  screen='chest';
  if (!document.body.matches('.meow-cafe,.cafe-home')) {
    document.body.classList.add('cafe-home');
    document.querySelector('main').hidden=true;
  }
  const body=element('div','chest-content');
  const chest=element('div','chest-picture');
  chest.append(art('plush_chest_closed'),art('plush_chest_open'));
  body.append(chest,rewardIcons(reward));
  const panel=openPanel('Special complete!',body,[{label:'Claim',disabled:true,act:()=>{
    if(!account.pendingChest)return;
    for(const [id,n] of Object.entries(reward)) {
      if(id==='coins')account.coins+=n;
      else if(id==='tokens')account.tokens+=n;
      else if(id in account.stock)account.stock[id]+=n;
    }
    account.pendingChest=null;account.specialClears++;account.specialAfter=0;persist();sound('bonus_coin_chime');showHome();
  }}],{kind:'chest',locked:true});
  const claim=panel.querySelector('.panel-actions button');
  setTimeout(()=>{if(claim.isConnected){claim.disabled=false;claim.focus({preventScroll:true});}},1180);
}
function gift(){
  const claimed=account.lastGift===localDay(),current=claimed?(account.giftDay+gifts.length-1)%gifts.length:account.giftDay;
  openPanel('Daily Gift',dailyGift(current,claimed),[{label:claimed?'Come back tomorrow':'Claim',
    disabled:claimed,act:()=>{if(grantGift(account)){sound('bonus_coin_chime');persist();refreshScreen();}gift();}}],{kind:'gift'});
}
function confirmExit(restart=false){
  if(!restart && moves===0){showHome();return;}
  const unlimited=account.unlimitedUntil>Date.now();
  openPanel(restart?'Restart':'Leave',
    hero('shop_heart',unlimited?'Unlimited lives are active.':'You’ll lose 1 life.'),[
    {label:'Keep Playing'},{label:restart?'Restart':'Go Home',tone:'gold',act:()=>{
      if(restart)restartBoard();
      else{loseLife(account);resetWinStreak(account);checkpoint();showHome();}
    }}],{kind:'confirm'});
}
function restartBoard(){
  loseLife(account);resetWinStreak(account);savedRun=null;persist();
  if(account.lives||account.unlimitedUntil>Date.now()){load();boosterFeedback('reset');}
  else{screen='home';showHome();lifePanel();}
}
function returnFromGame(){if(screen==='game'&&!winCommitted)confirmExit();else showHome();}
let lossWarningTimer=0, lossWarningActive=false;
function clearLossWarning(){
  clearTimeout(lossWarningTimer);lossWarningTimer=0;lossWarningActive=false;
  for(const col of document.querySelectorAll('#board .column.loss-warning'))col.classList.remove('loss-warning');
}
function clearDeadEndNudge(){
  for(const id of ['undo','add-rope','reset']) $('#'+id)?.classList.remove('booster-nudge');
}
function triggerLossWarning(reason){
  if(lossWarningActive||screen!=='game'||winCommitted||isWin(state,level)||document.querySelector('dialog[open]'))return;
  lossWarningActive=true;
  clearDeadEndNudge();
  sound('sfx_lose_fail');
  if(vibrationOn&&!autoRunning)navigator.vibrate?.([30,50,30]);
  const epoch=boardEpoch;
  for(const col of document.querySelectorAll('#board .column'))col.classList.add('loss-warning');
  lossWarningTimer=setTimeout(()=>{
    clearLossWarning();
    if(epoch===boardEpoch&&screen==='game'&&!winCommitted&&!busy&&!occupiedByHarvest.size&&!document.querySelector('dialog[open]')){
      openReviveDialog(reason);
    }
  },900);
}
let deadEndCheckTimer = 0;
function showStuckBoard(){
  clearTimeout(deadEndCheckTimer);
  if(screen!=='game'||!moves||busy||occupiedByHarvest.size||winCommitted||isWin(state,level)||tutorial.active||autoRunning||document.querySelector('dialog[open]')||lossWarningActive)return;
  clearDeadEndNudge();
  if(!legalMoves(state).length){
    triggerLossWarning('stuck');
    return;
  }
  // Defer loop-only BFS check until landing/rope animations finish so drop frames stay locked at 60 FPS.
  const epoch = boardEpoch;
  deadEndCheckTimer = setTimeout(() => {
    if (epoch !== boardEpoch || screen !== 'game' || !moves || busy || drag || occupiedByHarvest.size || winCommitted || isWin(state, level) || tutorial.active || autoRunning || document.querySelector('dialog[open]') || lossWarningActive) return;
    if (!isDeadEnd(state, level, 300)) return;
    const undoLeft = history.length > 0 && usesLeft(account, run, 'undo') > 0;
    if (undoLeft) {
      const canRope = canAddRope(state, level);
      $('#message').textContent = canRope ? 'No way to win from here. Try Undo or Add Rope.' : 'No way to win from here. Try Undo.';
      $('#undo').classList.add('booster-nudge');
      if (canRope) $('#add-rope').classList.add('booster-nudge');
      return;
    }
    triggerLossWarning('loop');
  }, 450);
}
function openReviveDialog(reason='stuck'){
  const retry=()=>openPanel('Try again?',hero('shop_heart','Start this level again.','Level '+(ix+1)),[
    {label:'Restart',act:restartBoard},
    {label:'Go Home',tone:'gold',act:()=>{loseLife(account);resetWinStreak(account);savedRun=null;persist();screen='home';showHome();}}
  ],{kind:'retry',onDismiss:()=>render()});
  const canExpand=canAddReviveRope(state,level);
  const body=hero('shop_hero_medium_bundle',canExpand?'Get one more rope and keep sorting!':'Start this level again.');
  const peek=element('button','peek-board','Hold to view the board');
  body.append(peek);
  const title=reason==='loop'?'No way to win':'No moves left';
  const panel=openPanel(title,body,[
    ...(canExpand?[{label:'Add Rope',coins:450,disabled:account.coins<450,act:()=>{
      if(account.coins>=450 && addReviveRope(state,level,history)){
        account.coins-=450;run.reviveAt??=[];run.reviveAt.push(moves);run.withoutEmpty=0;
        comboTracker.onBoosterUsed();
        clearDeadEndNudge();checkpoint();render();
        boosterFeedback('add-rope');
        $('#board [data-column="'+(state.cols.length-1)+'"] .rope-cord')?.animate(
          [{transform:'scaleY(0)'},{transform:'scaleY(1)'}],{duration:560,easing:'ease-out'});
      }
    }}]:[]),
    {label:'Try again',tone:'gold',act:retry}
  ],{kind:'revive',walletCoins:account.coins,onDismiss:()=>render()});
  const endPeek=()=>panel.classList.remove('peeking');
  peek.onpointerdown=e=>{peek.setPointerCapture(e.pointerId);panel.classList.add('peeking');};
  peek.onpointerup=peek.onpointercancel=peek.onlostpointercapture=endPeek;
  peek.onkeydown=e=>{if(e.key===' '){e.preventDefault();panel.classList.add('peeking');}};
  peek.onkeyup=peek.onblur=endPeek;
}
let cheatPanelEl = null;
function ensureCheatPanel() {
  if (!isLocalHost && !debugBypass) return null;
  if (cheatPanelEl?.isConnected) return cheatPanelEl;
  const body = $('#settings .panel-body');
  if (!body) return null;
  const box = document.createElement('div');
  box.className = 'cheat-panel';
  box.innerHTML = `
    <div class="cheat-panel-title"><span>Tester Cheats</span><span class="cheat-lv-max">Lv 1–${rows.length}</span></div>
    <div class="cheat-level-row">
      <button type="button" class="cheat-dec" aria-label="Previous level">−</button>
      <input type="number" class="cheat-level-input" min="1" max="${rows.length}" value="1" aria-label="Level number">
      <button type="button" class="cheat-inc" aria-label="Next level">+</button>
      <button type="button" class="cheat-go">Go</button>
    </div>
    <div class="cheat-grid">
      <button type="button" class="cheat-win">Win Level</button>
      <button type="button" class="cheat-reset-tut">Reset Tutorials</button>
      <button type="button" class="cheat-claw">Unlock Claw (+15)</button>
      <button type="button" class="cheat-rich">+1000 🪙 &amp; +5 All</button>
      <button type="button" class="cheat-season">Season: Auto</button>
      <button type="button" class="cheat-wipe cheat-danger">Reset Save</button>
    </div>`;
  body.append(box);
  const input = box.querySelector('.cheat-level-input');
  const clampLv = v => Math.max(1, Math.min(rows.length, Math.round(Number(v) || 1)));
  box.querySelector('.cheat-dec').onclick = () => { input.value = String(clampLv(Number(input.value) - 1)); };
  box.querySelector('.cheat-inc').onclick = () => { input.value = String(clampLv(Number(input.value) + 1)); };
  const jumpTo = () => {
    const target = clampLv(input.value);
    sound('sfx_click_button');
    closePopup($('#settings'), () => {
      savedRun = null;
      account.lives = Math.max(account.lives || 0, 5);
      persist();
      screen = 'game';
      ui.game();
      ix = target - 1;
      load(null);
    });
  };
  box.querySelector('.cheat-go').onclick = jumpTo;
  input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); jumpTo(); } };
  box.querySelector('.cheat-win').onclick = () => {
    if (screen !== 'game' || winCommitted) return;
    sound('sfx_click_button');
    closePopup($('#settings'), () => { void finishRun(); });
  };
  box.querySelector('.cheat-reset-tut').onclick = () => {
    sound('sfx_click_button');
    account.lessons = [];
    account.claimedBoosters = [];
    persist();
    closePopup($('#settings'), () => {
      if (screen === 'game') { savedRun = null; load(null); }
      else showHome();
    });
  };
  box.querySelector('.cheat-claw').onclick = () => {
    sound('bonus_coin_chime');
    account.classic = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    account.tokens = (account.tokens || 0) + 15;
    persist();
    refreshScreen();
    closePopup($('#settings'), () => openClaw());
  };
  box.querySelector('.cheat-rich').onclick = () => {
    sound('bonus_coin_chime');
    account.coins = (account.coins || 0) + 1000;
    account.lives = 5;
    account.stock.undo = (account.stock.undo || 0) + 5;
    account.stock.hint = (account.stock.hint || 0) + 5;
    account.stock['add-rope'] = (account.stock['add-rope'] || 0) + 5;
    persist();
    if (screen === 'game') { ui.hud(account.coins, tutorial.active, busy); syncButtons(); }
    else showHome();
  };
  const seasonBtn = box.querySelector('.cheat-season');
  const syncSeasonLabel = () => {
    const label = account.season === 'holiday' ? 'Christmas' : account.season === 'classic' ? 'Classic' : 'Auto';
    seasonBtn.textContent = 'Season: ' + label;
  };
  seasonBtn.onclick = () => {
    sound('sfx_click_button');
    account.season = account.season === 'auto' ? 'holiday' : account.season === 'holiday' ? 'classic' : 'auto';
    sessionTheme = null;
    persist();
    syncSeasonLabel();
    if (screen === 'home') { document.body.classList.toggle('holiday', seasonalNow()); showHome(); }
  };
  box.querySelector('.cheat-wipe').onclick = () => {
    try { localStorage.removeItem(PROGRESS_KEY); localStorage.removeItem(PLAYER_KEY); } catch {}
    location.href = location.pathname;
  };
  box._sync = () => {
    input.value = String(screen === 'game' ? ix + 1 : (nextUncompleted(progress) || 1));
    box.querySelector('.cheat-win').disabled = screen !== 'game' || winCommitted;
    syncSeasonLabel();
  };
  cheatPanelEl = box;
  return box;
}
function showSettings(){
  const playing=screen==='game',panel=$('#settings');
  $('#settings-title').textContent=playing?'Paused':'Settings';
  $('.pause-navigation').hidden=!playing;$('#resume-settings').textContent=playing?'Resume':'Done';
  panel.querySelector('details').open=false;
  ensureCheatPanel()?._sync();
  panel.showModal();
}
function refreshScreen(){if(screen==='home')showHome();else if(screen==='game')render();}
function allowBoardAction(id) {
  const spec=boosters[id];
  let reason='';
  if (screen!=='game' || winCommitted) reason='This level is already complete.';
  else if (autoRunning) reason='Stop auto-play first.';
  else if (busy || drag) reason='Wait for this move to finish.';
  else if (spec && ix+1<spec.unlock) reason=spec.label+' unlocks at level '+spec.unlock+'.';
  else if (spec && tutorial.active) reason='Finish the tutorial move first.';
  else if (id==='undo' && !history.length) reason='Make a move before using Undo.';
  else if (id==='hint' && hintPending) reason='A hint is already being checked.';
  else if (id==='add-rope' && !canAddRope(state,level)) reason=state.extra_rope_used?'You already added a rope this level.':'There is no room for another rope.';
  if (reason) {showBoosterNotice(reason);return false;}
  if (spec && usesLeft(account,run,id)===0) {boosterOffer(id);return false;}
  return true;
}
function pauseClock(){if(clockStart!==null){elapsed+=performance.now()-clockStart;clockStart=null}}
function resumeClock(){if(clockStart===null&&!document.hidden&&!tutorial.active&&!document.querySelector('dialog[open]'))clockStart=performance.now()}
function homeRoute(){const url=new URL(location);url.searchParams.delete('level');window.history.replaceState(null,'',url)}
function showHome(){
  if(busy)return;
  hideLevelLoader(true);
  clearBoosterCoach();clearLossWarning();clearDeadEndNudge();
  cancelHarvests();stopAuto();
  if(screen==='game' && moves)checkpoint();
  cancelHints();clearBoardEffects();homeRoute();pauseClock();screen='home';
  document.body.classList.remove('meow-cafe');document.body.classList.add('cafe-home');
  delete document.body.dataset.difficulty;
  document.title='Meow Streak';refreshLives(account);
  document.body.classList.toggle('holiday',seasonalNow());
  const badges=badgesFor(account,seasonalNow());
  const badge=badges.find(item=>item.name===account.pendingBadges?.[0]);
  const reveal=badge?null:account.shelfReveal;
  const next=nextUncompleted(progress)||rows.length;
  const isSpecialNext=Boolean(account.specialAfter && account.specialAfter+1===next);
  const nextDiff=isSpecialNext?'special':rows[next-1]?.raw?.bonus?'bonus':campaignDifficulty(next).toLowerCase();
  const clawInfo=ensureClawState(account);
  const clawOrderReady=account.classic.length===10 && canDeliverOrder(clawInfo.cabinet,clawInfo.state.order,clawInfo.state.taken);
  const clawReady=account.classic.length===10 && (account.tokens>0 || clawOrderReady);
  const openProfile=()=>openPanel('Profile',profilePanel(account,badges,id=>{
    account.avatar=id;persist();
    const avatarImg=document.querySelector('.home-profile img');
    if(avatarImg)avatarImg.src=portrait(id);
  }),[{label:'Done'}],{kind:'profile'});
  ui.home({account,shop,gift,life:lifePanel,claw:openClaw,settings:showSettings,coins:account.coins,
    profile:openProfile,badges:openProfile,earned:badges.filter(b=>b.owned).length,
    next,nextDifficulty:nextDiff,canResume:!!savedRun,reveal,
    hasDailyGift:account.lastGift!==localDay(),
    hasShopGift:Date.now()>=(account.shopReadyAt||0),
    clawReady,clawOrderReady});
  updateMusic();
  if(reveal){delete account.shelfReveal;persist();}
  if(badge && !document.querySelector('dialog[open]')){
    openPanel(badge.name,hero(badge.art,'A new badge for your collection!'),[{label:'Continue',act:()=>{
      account.pendingBadges.shift();persist();showHome();
    }}],{kind:'badge',locked:true});
  }
}
function openCampaign(next) {
  refreshLives(account);
  // Unity PlushWinNavigation: play straight into Next Level through Lv 9; return Home starting at Lv 10.
  if (next > 0 && next < 10 && (account.lives > 0 || account.unlimitedUntil > Date.now())) {
    startLevel(next);
  } else {
    showHome();
  }
}
function startLevel(id){refreshLives(account);if(account.lives===0 && account.unlimitedUntil<=Date.now()){lifePanel();return;}if(account.pendingChest){claimChest();return;}screen='game';ui.game();ix=id-1;load(savedRun?.id===id?savedRun:null);}
const ui=createFlowUI({sound,settings:showSettings,start:startLevel,home:returnFromGame,resume:()=>startLevel(savedRun?.id??ix+1),skipTutorial:()=>{tutorial.active=false;resumeClock();checkpoint();render()},onHomePage:p=>{homeMusicPage=p;updateMusic();},onPetCat:(catType,rect,wantsPet)=>{meow(catType,1.1);const reward=wantsPet?claimPetReward(account):0;if(reward){persist();sound('bonus_coin_chime',1.08,.9);}if(rect){const cx=rect.left+rect.width/2,cy=rect.top+rect.height*.42;if(reward)vfx.combo(cx,cy,2);else vfx.cushionPop(cx,cy,cafeColor(catType));}if(vibrationOn)navigator.vibrate?.(reward?[12,20,14]:10);return {reward,coins:account.coins,nextPetAt:account.nextPetAt||0};}});
const TUTORIAL_COPY = [
  'Match the bottom cat to drop!\nDrag the yellow cat onto the yellow cat.',
  'Fill a basket to collect!\nGrab the top red cat to move both.',
  'Empty ropes take ANY cat!\nDrag high to move cats below.',
  'Match cats to their basket to win!\nDrag the two yellow cats.'
];
const tutorialCard = document.createElement('div');
tutorialCard.id = 'tutorial-card';
tutorialCard.setAttribute('role', 'status');
tutorialCard.setAttribute('aria-live', 'polite');
tutorialCard.hidden = true;
document.querySelector('main').append(tutorialCard);
let lastTutorialStepRendered = -1, tutorialWarning = '';
function paintTutorialCard(stepIndex, text, warning = false) {
  tutorialCard.hidden = false;
  tutorialCard.dataset.step = typeof stepIndex === 'number'
    ? String(Math.max(0, Math.min(TUTORIAL_COPY.length - 1, stepIndex)))
    : String(stepIndex);
  tutorialCard.classList.toggle('warn', warning);
  const changed = tutorialCard.textContent !== text || lastTutorialStepRendered !== stepIndex;
  tutorialCard.textContent = text;
  tutorialCard.classList.remove('pop', 'shake');
  if (warning) {
    void tutorialCard.offsetWidth;
    tutorialCard.classList.add('shake');
  } else if (changed) {
    lastTutorialStepRendered = stepIndex;
    void tutorialCard.offsetWidth;
    tutorialCard.classList.add('pop');
  }
}
function showTutorialWarning(message) {
  if (!tutorial.active) return;
  tutorialWarning = message;
  paintTutorialCard(tutorial.step, message, true);
  sound('sfx_pick_fail');
  if (vibrationOn && !autoRunning) navigator.vibrate?.(14);
}
const guideHand = new Image();
guideHand.className = 'guide-hand';
guideHand.alt = '';
guideHand.hidden = true;
document.querySelector('main').append(guideHand);
function showGuideHand(src, j, dst) {
  const source = flowersIn(src)[j];
  const target = document.querySelector(`[data-column="${dst}"]`);
  source?.classList.add('tutorial-source');
  target?.classList.add('tutorial-dest');
  const knot = flowersIn(dst).at(-1) ?? target?.querySelector('.empty-knot');
  if (source && knot && !busy && !drag) {
    const a=source.getBoundingClientRect(), b=knot.getBoundingClientRect(), paper=guideHand.parentElement.getBoundingClientRect();
    const x=a.left+a.width*.5, y=a.top+a.height*.5;
    guideHand.style.left=(x-paper.left)+'px';
    guideHand.style.top=(y-paper.top)+'px';
    guideHand.style.setProperty('--guide-x',(b.left+b.width*.5-x)+'px');
    guideHand.style.setProperty('--guide-y',(b.top+b.height*.5-y)+'px');
    if (!guideHand.hasAttribute('src')) guideHand.src=modern('hand');
    guideHand.hidden=false;
  }
}
function isLegalGuideMove(g) {
  return Boolean(g && state && legalMoves(state).some(m => m.src === g.src && m.j === g.j && m.dst === g.dst));
}
function guide() {
  const step = expectedTutorialMove(tutorial);
  document.querySelectorAll('.tutorial-source,.tutorial-dest').forEach(n=>n.classList.remove('tutorial-source','tutorial-dest'));
  guideHand.hidden = true;
  if (step) {
    $('#message').textContent = '';
    const text = tutorialWarning || TUTORIAL_COPY[tutorial.step] || '';
    paintTutorialCard(tutorial.step, text, Boolean(tutorialWarning));
    showGuideHand(step.src, step.j, step.dst);
  } else if (hintGuide && !autoRunning && isLegalGuideMove(hintGuide)) {
    // Unity 27bcacd4: Hint guides with the exact same glowing cat, capsule target lane, and gliding hand as Level 1.
    tutorialCard.hidden = true;
    lastTutorialStepRendered = -1;
    showGuideHand(hintGuide.src, hintGuide.j, hintGuide.dst);
  } else if (bagTip && !selected && !autoRunning && !activeBoosterCoach && !document.querySelector('dialog[open]') && isLegalGuideMove(bagTip)) {
    // Unity a9701036: Mystery Bag intro guides a legally movable covering cat with hand + capsule target lane.
    $('#message').textContent = '';
    paintTutorialCard('bag', bagTip.text, false);
    showGuideHand(bagTip.src, bagTip.j, bagTip.dst);
  } else {
    tutorialCard.hidden = true;
    tutorialWarning = '';
    lastTutorialStepRendered = -1;
  }
  ui.hud(account.coins,!!step,busy);
  syncButtons();
}
async function finishRun() {
  if (winCommitted) return;
  winCommitted = true;
  clearLossWarning();clearDeadEndNudge();
  const measuredRun=autoRunning;
  if (autoRunning) stopAuto();
  const autoFps=measuredRun?$('#auto-fps').textContent:'';
  pauseClock();
  portalReady.then(game=>game?.happytime?.()).catch(()=>{});
  if(run.special){
    recordWinStreak(account);
    const roll=Math.floor(Math.random()*100);
    const turns=specialTurns(account.specialClears);
    account.pendingChest=roll<40?{coins:300,undo:1,hint:1,tokens:turns}:roll<60?{'add-rope':1,tokens:turns}:{undo:2,hint:1,tokens:turns};
    savedRun=null;persist();sound('sfx_win_level_complete');claimChest();return;
  }
  const priorHoliday=account.holiday.length,priorClassic=account.classic.length;
  const award = completeLevel(progress, ix + 1, state.cups.length);
  if (award.firstCompletion) recordWinStreak(account);
  if(award.firstCompletion && ix+1>=specialBank.firstAnchor && (ix+1-specialBank.firstAnchor)%specialBank.interval===0) account.specialAfter=ix+1;
  progress = award.progress;
  const rewardTier=campaignDifficulty(ix+1);
  const payout=award.firstCompletion ? winAccount(account,state.cups,rewardTier,run.seasonal,
    run.bonus && state.cups.includes(run.bonus.color) ? run.bonus.coins : 0) : 0;
  const newToys=account.classic.slice(priorClassic);
  account.pendingBadges??=[];
  if(newToys.length || account.holiday.length>priorHoliday)
    account.shelfReveal={classic:newToys,holiday:account.holiday.slice(priorHoliday)};
  if(priorClassic<10 && account.classic.length===10)account.pendingBadges.push('Classic Collector');
  if(priorHoliday<10 && account.holiday.length===10)account.pendingBadges.push('Christmas 2026');
  savedRun=null;
  persist();
  sound('sfx_win_level_complete');
  if(payout && run.bonus && state.cups.includes(run.bonus.color))sound('pig_crack');
  if (payout) {
    await animateCoinReward($('#progress').getBoundingClientRect(), $('#coin-count').getBoundingClientRect()).catch(reportEffect);
  }
  ui.hud(account.coins, false, true);
  homeRoute();
  screen = 'result';
  const nextFeature = award.firstCompletion ? nextFeatureProgress(newFeaturesData.features, ix + 1) : null;
  ui.result({id: ix + 1, autoFps, coins: account.coins, award: payout,
    restingCat:state.cups.at(-1),toys:newToys,mascot:account.holiday.length>priorHoliday?account.holiday.at(-1):null,
    nextFeature, nextLevel: award.nextLevel, winStreak: account.winStreak || 0,
    continueHome:()=>{
      sound('sfx_click_button');
      if(award.nextLevel){openCampaign(award.nextLevel);return;}
      openPanel('All levels cleared!',hero('shop_win_hero','You have completed every level.'),
        [{label:'Continue',act:showHome}],{onDismiss:showHome});
    },
    goNext:()=>{
      sound('sfx_click_button');
      if(award.nextLevel){startLevel(award.nextLevel);return;}
      showHome();
    },
    goHome:()=>{
      sound('sfx_click_button');
      showHome();
    }});
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseClock();else if(screen==='game'&&!winCommitted)resumeClock()});

$('.settings-tools').hidden=!debugBypass;
if(debugBypass)rows.forEach((r,i)=>$('#levels').add(new Option(`Level ${r.level_id}`,i)));
function drawToy(type) {
  const src = gameToy(type);
  const art = src ? `<img src="${src}" alt="">` : `<span class="toy-fallback" aria-hidden="true">${trueType(type)}</span>`;
  if (isHidden(type)) return art;
  const color = trueType(type);
  const bonus = color === run?.bonus?.color;
  const sun = level?.sunlight_type >= 0 && color === level.sunlight_type;
  return art + catMarkup(color) + (bonus ? '<span class="cafe-coin" aria-label="Bonus coin"></span>' : '') +
    (sun ? '<span class="sun-badge" aria-label="Sun cat">☀</span>' : '') +
    (isFrozen(type) ? '<span class="badge" aria-label="Frozen">❄</span>' : '');
}
function gameToy(type) {
  return isHidden(type) ? './cafe/art/mystery.png' : portrait(trueType(type));
}
let drag = null;
let pendingPress = null;
let suppressClick = false;
const DRAG_THRESHOLD = 5;

function canDrop(src,j,dst) {
  return !occupiedByHarvest.has(dst) && tutorialAllowsMove(tutorial,src,j,dst) && moveInfo(state,src,j,dst)>0;
}

function dropRefusal(src,j,dst) {
  if (occupiedByHarvest.has(dst)) return 'This rope is still collecting cats.';
  if (!tutorialAllowsMove(tutorial,src,j,dst)) return 'Follow the hand to the marked rope.';
  if (state.tunnels?.[dst]) return 'One way! Move cats off the tunnel rope.';
  if (isLocked(state,dst)) return 'Rope locked. Collect the beds on its tag.';
  const moving=state.cols[src].length-j, free=state.caps[dst]-state.cols[dst].length;
  if (moving>free) return free ? moving+' cats need space. Only '+free+(free===1?' spot left.':' spots left.') : 'This rope is full.';
  const head=state.cols[src][j], tail=state.cols[dst].at(-1);
  if (isHidden(head)||isHidden(tail)) return 'Mystery cats need an empty rope.';
  if (connectionBlocked(state,head)||connectionBlocked(state,tail)) return 'A frozen cat blocks this match.';
  return 'Wrong color. Match the bottom cat.';
}

let dropAlertTimer,boosterNoticeTimer,boosterNotice='',dropNotice='';
function paintAlert() {
  const alert=$('#drop-alert'),message=boosterNotice || dropNotice;
  if (alert.textContent!==message) alert.textContent=message;
}
function clearBoosterNotice() {
  clearTimeout(boosterNoticeTimer);boosterNotice='';paintAlert();
}
function showBoosterNotice(reason) {
  clearTimeout(boosterNoticeTimer);boosterNotice=reason;paintAlert();
  boosterNoticeTimer=setTimeout(clearBoosterNotice,2400);
}
function showDropAlert(message='') {
  dropNotice=message;paintAlert();
}
function clearDropAlert() {
  clearTimeout(dropAlertTimer);
  showDropAlert();
}

function captureDropGeometry(src, j) {
  const board = $('#board');
  const nodes = [...board.querySelectorAll('.column')];
  const twoRows = nodes.length > 1 && nodes.some(n => n.offsetTop !== nodes[0].offsetTop);
  const geometry = nodes.map(node => {
    const box = node.getBoundingClientRect();
    const rope = node.querySelector('.rope').getBoundingClientRect();
    const id = +node.dataset.column;
    return {id, row: node.offsetTop, x: box.left + box.width / 2, width: box.width,
      fruitDiameter: Math.min(77, rope.width, flowerStep) * 1.35,
      top: twoRows ? box.top : box.top - flowerStep * 1.1,
      hangTop: rope.top,
      bottom: twoRows ? rope.bottom + flowerStep : Math.max(rope.bottom + flowerStep * 1.8, box.bottom),
      legal: canDrop(src,j,id), empty: state.cols[id].length === 0};
  });
  for (const column of geometry) {
    const row = geometry.filter(other => other !== column && other.row === column.row);
    if (row.length) column.width = Math.min(...row.map(other => Math.abs(other.x - column.x)));
  }
  return {geometry, twoRows, slack: 70 * Math.min(board.clientWidth, 578) / 578, bornKey: state.born.join(',')};
}

function dropTarget(head, pointer, src, j, ghost = null, stackMid = null, cached = null) {
  const {geometry, twoRows, slack} = cached && cached.bornKey === state.born.join(',')
    ? cached : captureDropGeometry(src, j);
  const pick=point=>point ? resolveDropTarget({...point,source:src,columns:geometry,slack,twoRows}) : -1;
  const target=pick(head);
  if (target>=0 && canDrop(src,j,target)) return target;
  const touched=pick(pointer);
  if (touched>=0 && canDrop(src,j,touched)) return touched;
  const visual=pick(ghost);
  if (visual>=0 && canDrop(src,j,visual)) return visual;
  const mid=pick(stackMid);
  if (mid>=0 && canDrop(src,j,mid)) return mid;
  return target;
}

function flowersIn(i) {
  return [...document.querySelectorAll(`#board [data-column="${i}"] button.flower`)];
}

function returnDragged(i, j, shapes) {
  selected = null;
  updateSelection();
  if(shapes?.length){
    const epoch=boardEpoch;
    animateReturn(flowersIn(i).slice(j),shapes).then(landed=>{
      if(landed&&epoch===boardEpoch&&screen==='game'){
        ropeMotion.land(i,i,j,shapes.length,.55);sound('land',.9,.6);
      }
    }).catch(reportEffect);
  }
  if (tutorial.active || hintGuide || bagTip) guide();
  perfPhase('idle');
}

function discardShapes(shapes) {
  shapes?.forEach(shape => shape.sprite?.dispose());
}

function cleanupDrag(d, keepSprites = false) {
  setCatsDragging?.(false);
  clearDropAlert();
  if (!keepSprites) d?.ghosts?.forEach(({sprite}) => sprite.dispose());
  d?.hoverColumn?.classList.remove('drag-valid','drag-invalid');
}

function releasedShapes(d, time) {
  if (!d.ghosts) return null;
  const recent = time - d.sampleAt <= 80;
  return d.ghosts.map(g => ({
    ...g.pose, sprite:g.sprite, vx:recent?g.shownVx:0, vy:recent?g.shownVy:0,
  }));
}

function intrinsicSize(element) {
  const style = getComputedStyle(element);
  return {width: parseFloat(style.width) || element.offsetWidth, height: parseFloat(style.height) || element.offsetHeight};
}

function drawDragged(g, x, y) {
  g.shownX = x;
  g.shownY = y;
  g.pose.centerX = g.homeX + x;
  g.pose.centerY = g.homeY + y;
  g.pose.rotation = g.rotation;
  paintMovingFlower(g.sprite, g.pose);
}

function stackPoints(d) {
  const first = d.ghosts?.[0]?.pose;
  if (!first) return {ghost: null, mid: null};
  const ghost = {x: first.centerX, y: first.centerY};
  const last = d.ghosts.length > 1 ? d.ghosts.at(-1)?.pose : null;
  const mid = last ? {x: (first.centerX + last.centerX) / 2, y: (first.centerY + last.centerY) / 2} : null;
  return {ghost, mid};
}

function previewDrop(d) {
  const pointer={x:d.x+d.dx,y:d.y+d.dy};
  const lifted={x:pointer.x,y:pointer.y-(d.touchLift||0)};
  const {ghost, mid} = stackPoints(d);
  if (!d.dropGeom || d.dropGeom.bornKey !== state.born.join(',')) {
    d.dropGeom = captureDropGeometry(d.i, d.j);
  }
  const dst=dropTarget(headFromGrip(lifted,d.grip),pointer,d.i,d.j,ghost,mid,d.dropGeom);
  const node=dst>=0 && dst!==d.i ? $('#board [data-column="'+dst+'"]') : null;
  if (d.hoverColumn!==node) {
    d.hoverColumn?.classList.remove('drag-valid','drag-invalid');
    d.hoverColumn=node;
  }
  d.paintedGreen = null;
  if (!node) {clearDropAlert();return;}
  const valid=canDrop(d.i,d.j,dst);
  if (valid) {
    const record = {id: dst, born: state.born[dst], at: pointer, time: performance.now()};
    d.paintedGreen = record;
    d.recentGreen = record;
  }
  node.classList.toggle('drag-valid',valid);
  node.classList.toggle('drag-invalid',!valid);
  if (valid) clearDropAlert();
  else showDropAlert(dropRefusal(d.i,d.j,dst));
}

function startDrag(d) {
  try { $('#board').setPointerCapture(d.pointerId); } catch {}
  setCatsDragging?.(true);
  perfPhase('drag');
  // Unity a9701036: keep the recommended capsule lane lit while dragging the Hint or Mystery Bag guided cat.
  const dragGuideDst = !tutorial.active
    ? (hintGuide && hintGuide.src === d.i && hintGuide.j === d.j ? hintGuide.dst
        : (bagTip && bagTip.src === d.i && bagTip.j === d.j ? bagTip.dst : -1))
    : -1;
  if (selected) {selected=null;updateSelection();}
  if (dragGuideDst >= 0) {
    document.querySelector(`[data-column="${dragGuideDst}"]`)?.classList.add('tutorial-dest');
  }
  if (tutorial.active && tutorialWarning) {
    tutorialWarning = '';
    paintTutorialCard(tutorial.step, TUTORIAL_COPY[tutorial.step] || '', false);
  }
  if (!tutorial.active) $('#message').textContent='';
  const leadType = state.cols[d.i][d.j];
  const leadColor = isHidden(leadType) ? 'gold' : cafeColor(trueType(leadType));
  d.leadColor = leadColor;
  if (!d.pickedOnDown) meow(leadType);
  const origins = flowersIn(d.i).slice(d.j);
  ropeMotion.release(d.i,origins.length);
  const rects = origins.map((el, k) => {
    const {width, height} = intrinsicSize(el);
    return capturedSpriteRect(d, d.grip, k, d.gap, width, height);
  });
  if (!d.pickedOnDown && rects[0]) vfx.pickup(rects[0].left + rects[0].width / 2, rects[0].top + rects[0].height / 2, leadColor);
  d.ghosts = origins.map((original, k) => {
    const pose = poseFromRect(rects[k]);
    const sprite = movingFlower(original, pose, k === 0);
    if (sprite.rig) sprite.rig.dataset.pose=d.dx<0?'flyLeft':'flyRight';
    const ghost = {sprite, pose, homeX: pose.centerX, homeY: pose.centerY, x: 0, y:0, vx: 0, vy:0, shownVx:0, shownVy:0, rotation: 0};
    drawDragged(ghost,k?0:d.dx,k?0:d.dy);
    return ghost;
  });
  previewDrop(d);
  let last = performance.now();
  const dragStartedAt = last;
  function step(now) {
    if (drag !== d) return;
    const dt = Math.max(0, Math.min(.04, (now - last) / 1000));
    last = now;
    if (d.previewDirty) {previewDrop(d);d.previewDirty=false;}
    const ghosts = d.ghosts;
    const liftProgress = Math.min(1, (now - dragStartedAt) / 90);
    const easedLift = (d.touchLift || 0) * (1 - (1 - liftProgress) * (1 - liftProgress));
    advanceDragChain(ghosts,d.dx,d.dy-easedLift,d.gap,dt);
    const rotationBlend = 1 - Math.exp(-12 * dt);
    const swayTime = now / 1000 * 2.1;
    const sway = i => d.gap * .02 * i / Math.max(1, ghosts.length - 1) * Math.sin(swayTime + i * 1.1);
    for (let i = 0; i < ghosts.length; i++) {
      const g = ghosts[i];
      const x = g.x + sway(i);
      const lean = i ? x - ghosts[i - 1].shownX : ((ghosts[1]?.x ?? x) + sway(ghosts.length > 1 ? 1 : 0) - x) * .45;
      const tilt = Math.max(-.35, Math.min(.35, -Math.atan2(lean, d.gap) * .8));
      g.rotation += (tilt - g.rotation) * rotationBlend;
      if (dt>0) {
        const follow=1-Math.exp(-24*dt);
        g.shownVx+=((x-g.shownX)/dt-g.shownVx)*follow;
        g.shownVy+=((g.y-g.shownY)/dt-g.shownVy)*follow;
        const scale=i?1.03:1.08;
        g.pose.scale+=(scale-g.pose.scale)*follow;
      }
      drawDragged(g, x, g.y);
    }
    if (ghosts[0] && Math.hypot(ghosts[0].shownVx, ghosts[0].shownVy) > 75) {
      vfx.trail(ghosts[0].pose.centerX, ghosts[0].pose.centerY + d.gap * .12, d.leadColor);
    }
    requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

document.addEventListener('pointermove', event => {
  if (pendingPress && event.pointerId === pendingPress.pointerId) {
    pendingPress.x = event.clientX;
    pendingPress.y = event.clientY;
    pendingPress.timeStamp = event.timeStamp;
  }
  const d = drag;
  if (!d || busy || event.pointerId !== d.pointerId) return;
  const dx = event.clientX - d.x, dy = event.clientY - d.y;
  if (d.ghosts && Math.abs(dx-(d.facingX ?? d.dx))>6) {
    const facing=dx>(d.facingX ?? d.dx)?'flyRight':'flyLeft';
    for (const {sprite} of d.ghosts) if (sprite.rig && sprite.rig.dataset.pose!==facing) sprite.rig.dataset.pose=facing;
    d.facingX=dx;
  }
  d.facingX ??= d.dx;
  d.sampleAt = event.timeStamp;
  d.dx = dx;
  d.dy = dy;
  if (!d.ghosts && Math.hypot(d.dx, d.dy) > DRAG_THRESHOLD) startDrag(d);
  if (d.ghosts) d.previewDirty=true;
});

document.addEventListener('pointerup', event => {
  if (pendingPress && event.pointerId === pendingPress.pointerId) {
    pendingPress.released = true;
    pendingPress.x = event.clientX;
    pendingPress.y = event.clientY;
    return;
  }
  const d = drag;
  if (!d || event.pointerId !== d.pointerId) return;
  const {clientX: x, clientY: y} = event;
  const now = performance.now();
  const validRecord = rec => rec && rec.born === state.born[rec.id] && canDrop(d.i, d.j, rec.id) ? rec : null;
  const paintedGreen = validRecord(d.paintedGreen);
  const recentGreen = validRecord(d.recentGreen);
  const {ghost: ghostPoint, mid: stackMid} = stackPoints(d);
  const dragged = !!d.ghosts || Math.hypot(x - d.x, y - d.y) > DRAG_THRESHOLD;
  const shapes = dragged ? releasedShapes(d, event.timeStamp) ?? flowersIn(d.i).slice(d.j).map((flower, i) => {
    const head = headFromGrip({x, y}, d.grip);
    return {...intrinsicSize(flower), centerX: head.x, centerY: head.y + i * d.gap, scale: i ? 1.08 : 1.3, rotation: 0};
  }) : null;
  drag = null;
  cleanupDrag(d, dragged);
  if (!dragged) {
    if (d.pickedOnDown) {
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 0);
    }
    return;
  }
  suppressClick = true;
  setTimeout(() => { suppressClick = false; }, 0);
  const liftedHead = headFromGrip({x, y: y - (d.touchLift || 0)}, d.grip);
  const directTarget = dropTarget(liftedHead, {x, y}, d.i, d.j, null, stackMid);
  const ghostTarget = ghostPoint ? dropTarget(ghostPoint, stackMid || ghostPoint, d.i, d.j) : -1;
  const target = resolveFastRelease({
    source: d.i,
    release: {x, y},
    gap: d.gap,
    now,
    directTarget,
    ghostTarget,
    paintedGreen,
    recentGreen,
    canDrop: id => canDrop(d.i, d.j, id),
  });
  if (target < 0) returnDragged(d.i, d.j, shapes);
  else {
    selected = {i: d.i, j: d.j};
    void attempt(target, shapes);
  }
});

function cancelPointer(event) {
  if (pendingPress && event.pointerId === pendingPress.pointerId) pendingPress = null;
  const d = drag;
  if (!d || event.pointerId !== d.pointerId) return;
  const shapes = releasedShapes(d, Infinity);
  drag = null;
  cleanupDrag(d, !!shapes);
  returnDragged(d.i, d.j, shapes);
}
document.addEventListener('pointercancel', cancelPointer);
function updateSelection(){
  for (const column of document.querySelectorAll('.column')) {
    const i=Number(column.dataset.column);
    column.classList.remove('target');
    column.querySelectorAll('.flower').forEach((flower,j)=>{
      const picked=selected?.i===i && j>=selected.j;
      if (picked && !flower.classList.contains('selected')) flower.querySelector('cafe-cat')?.wakeOnRope?.();
      flower.classList.toggle('selected',picked);
      if (picked) flower.dataset.liftOrder=j-selected.j;
    });
  }
}
function reportEffect(error) { console.warn('Plush Streak visual effect:', error); }

function setBusy(value) {
  busy = value;
  document.querySelectorAll('header button, header select').forEach(control => { control.disabled = value; });
  ui.hud(account.coins, tutorial.active, busy);
}

const decodedLevelUrls = new Set();
let levelLoaderEl = null, levelLoaderHideTimer = 0, activeLevelLoadPromise = Promise.resolve();

function ensureLevelLoader() {
  if (levelLoaderEl && levelLoaderEl.isConnected) return levelLoaderEl;
  const el = document.createElement('div');
  el.id = 'level-loader';
  el.hidden = true;
  el.innerHTML = '<div class="ll-card"><div class="ll-spinner" aria-hidden="true"></div><div class="ll-title"></div><div class="ll-sub">Preparing the cats...</div></div>';
  document.body.append(el);
  levelLoaderEl = el;
  return el;
}

function showLevelLoader(title) {
  clearTimeout(levelLoaderHideTimer);
  const el = ensureLevelLoader();
  el.querySelector('.ll-title').textContent = title;
  el.classList.remove('is-hiding');
  el.hidden = false;
}

function hideLevelLoader(immediate = false) {
  if (!levelLoaderEl) return;
  clearTimeout(levelLoaderHideTimer);
  if (immediate) {
    levelLoaderEl.classList.remove('is-hiding');
    levelLoaderEl.hidden = true;
    return;
  }
  levelLoaderEl.classList.add('is-hiding');
  levelLoaderHideTimer = setTimeout(() => {
    if (levelLoaderEl) {
      levelLoaderEl.hidden = true;
      levelLoaderEl.classList.remove('is-hiding');
    }
  }, 210);
}

function preloadImageUrl(url) {
  if (!url || decodedLevelUrls.has(url)) return Promise.resolve();
  return new Promise(resolve => {
    const img = new Image();
    const done = () => { decodedLevelUrls.add(url); resolve(); };
    img.onload = () => (typeof img.decode === 'function' ? img.decode().then(done, done) : done());
    img.onerror = done;
    img.src = url;
  });
}

function waitForLevelAssets(board, quota) {
  const tasks = [];
  // 1. Decode every CSS perch & bed artwork referenced by this level's columns.
  const cssUrls = new Set();
  for (const col of board.querySelectorAll('.column')) {
    for (const prop of ['--perch-art', '--bed-art']) {
      const val = col.style.getPropertyValue(prop);
      const m = val && val.match(/url\(["']?([^"')]+)["']?\)/);
      if (m && m[1]) cssUrls.add(m[1]);
    }
  }
  for (const url of cssUrls) tasks.push(preloadImageUrl(url));

  // 2. Decode every visible <img> inside main (HUD icons, portraits, bags, boosters).
  for (const img of document.querySelectorAll('main img')) {
    if (!img.currentSrc && !img.getAttribute('src')) continue;
    if (img.complete) {
      if (img.naturalWidth > 0 && typeof img.decode === 'function') {
        tasks.push(img.decode().catch(() => {}));
      }
    } else {
      tasks.push(new Promise(resolve => {
        const done = () => (typeof img.decode === 'function' ? img.decode().then(resolve, resolve) : resolve());
        img.addEventListener('load', done, {once: true});
        img.addEventListener('error', resolve, {once: true});
      }));
    }
  }

  // 3. Wait until every <cafe-cat> on the board & quota has loaded its Spine/WebP sheet and painted frame 0.
  const cats = [...board.querySelectorAll('cafe-cat'), ...(quota ? quota.querySelectorAll('cafe-cat') : [])];
  if (cats.length) {
    const catsReady = customElements.whenDefined('cafe-cat').then(() => new Promise(resolve => {
      const check = () => {
        if (cats.every(c => !c.isConnected || c.hasAttribute('data-ready'))) resolve();
        else requestAnimationFrame(check);
      };
      check();
    }));
    tasks.push(catsReady);
  }

  const allLoaded = Promise.all(tasks).then(() => new Promise(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  }));
  const timeout = new Promise(resolve => setTimeout(resolve, 4500));
  return Promise.race([allLoaded, timeout]);
}

function load(saved = null) {
  clearBoosterCoach();
  clearBoosterNotice();
  clearLossWarning();clearDeadEndNudge();
  bagTip=null;
  pendingPress=null;
  cancelHarvests();stopAuto();
  cancelHints();
  clearBoardEffects();
  const special=account.specialAfter>0 && account.specialAfter===ix && (!saved || saved.special) ?
    specialRows[account.specialClears%specialRows.length].level_id : 0;
  const row=special?{...specialRows[special-1],level_id:ix+1}:rows[ix];
  level = parseLevel({...row.raw, id: ix+1});
  state = makePlayState(level);
  history = [];
  moves = 0;
  winCommitted = false;
  elapsed = 0;
  clockStart = null;
  tutorial = newTutorial({levelId: ix + 1, debugBypass});
  tutorialWarning = '';
  lastTutorialStepRendered = -1;
  if(ix===0&&!account.firstLifeGrant){account.firstLifeGrant=true;account.unlimitedUntil=Date.now()+1800000;persist();}
  run = {id:ix+1,special,introShown:false,hardShown:false,introPraiseUsed:false,claps:[],withoutEmpty:0,addedAt:-1,reviveAt:[],trialUsed:false,seasonal:seasonalNow(),mascots:account.classic.length===10,bonus:special?null:bonusTarget(level,Math.random,specialBank.bonusMode)};
  runTag = `lv${ix+1}-${++runSeq}`;
  const loadTag = runTag;
  comboTracker.reset({
    id: runTag,
    cap: level.capacity,
    diff: run.special ? 'Hard' : campaignDifficulty(ix + 1),
    praiseFirst: ix === 0 && !run.special,
  });
  const restored=saved && restoreBoard(row,saved);
  if (restored) {
    state=restored.state;history=restored.history;moves=history.length;
    for (const key of Object.keys(run)) if (key in saved) run[key]=saved[key];
    run.reviveAt=Array.isArray(run.reviveAt)?run.reviveAt:[];
    if(sessionTheme==='classic' || sessionTheme==='holiday')run.seasonal=seasonalNow();
    elapsed=Number.isFinite(saved.elapsed)?Math.max(0,saved.elapsed):0;
    tutorial = restoreTutorial(tutorial, saved.tutorial);
  }
  const behindSplash = Boolean(document.getElementById('splash'));
  const useLoader = screen === 'game' && !behindSplash;
  const loadStartedAt = performance.now();
  if (useLoader) {
    showLevelLoader(run.special ? 'Special Level' : `Level ${ix + 1}`);
    setBusy(true);
  }
  $('#tester-playback').hidden=!!run.special || !debugBypass;
  $('#auto-fps').textContent='';
  latchSkin();
  updateMusic();
  window.scrollTo({top: 0});
  $('#levels').value = ix;
  const url = new URL(location);
  url.searchParams.set('level', ix + 1);
  window.history.replaceState(null, '', url);
  render();
  preloadBoardCats($('#board'));
  if (screen !== 'game') {
    setBusy(false);
    resumeClock();
    return;
  }
  const assetsReady = waitForLevelAssets($('#board'), $('#quota'));
  activeLevelLoadPromise = assetsReady;
  const warmUpcoming = () => {
    const incomingColors = new Set();
    for (const inc of (level.incoming || [])) {
      if (inc.slot === 'jar' && inc.jar >= 0) incomingColors.add(cafeColor(inc.jar));
      for (const bead of (inc.beads || [])) incomingColors.add(cafeColor(trueType(bead)));
    }
    if (!incomingColors.size) return;
    import('./cafe/cats.js').then(m => m.preloadCatColors?.([...incomingColors])).catch(() => {});
    for (const color of incomingColors) {
      if (color === 'park') continue;
      preloadImageUrl(new URL('./cafe/art/perches/' + color + '.webp', import.meta.url).href);
      const bed = color === 'red' ? './cafe/art/scarlet-bed.webp' : './cafe/art/beds/' + color + '.webp';
      preloadImageUrl(new URL(bed, import.meta.url).href);
    }
  };
  if (useLoader) {
    assetsReady.then(() => {
      if (runTag !== loadTag || screen !== 'game') return;
      const remain = Math.max(0, 260 - (performance.now() - loadStartedAt));
      setTimeout(() => {
        if (runTag !== loadTag || screen !== 'game') return;
        hideLevelLoader();
        setBusy(false);
        resumeClock();
        playBoardIntro();
        warmUpcoming();
        if (!debugBypass) showLesson();
      }, remain);
    });
  } else {
    setBusy(false);
    resumeClock();
    assetsReady.then(() => {
      if (runTag !== loadTag || screen !== 'game') return;
      playBoardIntro();
      warmUpcoming();
      if (!debugBypass) showLesson();
    });
  }
}

function playBoardIntro() {
  if (screen !== 'game') return;
  const cols = [...$('#board').querySelectorAll('.column')].sort((a, b) => Number(a.style.order) - Number(b.style.order));
  if (!cols.length) return;
  const boardWidth = $('#board').clientWidth || 390;
  sound('sfx_rope_chain_appear', 1, .8);
  cols.forEach((col, i) => {
    col.animate([
      {transform: `translateX(${boardWidth * 0.65}px) rotate(2.5deg)`, opacity: .25},
      {transform: 'translateX(-4px) rotate(-.8deg)', opacity: 1, offset: .76},
      {transform: 'none', opacity: 1}
    ], {duration: 340, delay: i * 38, fill: 'backwards', easing: 'cubic-bezier(.22,1,.36,1)'});
  });
}

const PRAISE_PITCHES = [1.0, 1.08, 1.16, 1.24, 1.32, 1.40, 1.48];
let activePraiseEl = null, activePraiseVoice = null, pendingPraise = null, praiseRunTag = '';
function cancelPraise() {
  pendingPraise = null;
  if (activePraiseEl) {
    activePraiseEl.getAnimations().forEach(a => a.cancel());
    activePraiseEl.remove();
    activePraiseEl = null;
  }
  if (activePraiseVoice) {
    activePraiseVoice.pause?.();
    activePraiseVoice = null;
  }
}
function playPraiseItem({colIndex, comboCount, labelText, tag}) {
  if (tag !== runTag || screen !== 'game') { cancelPraise(); return; }
  const board = $('#board');
  const col = board.querySelector(`[data-column="${colIndex}"]`);
  const main = $('main');
  if (!col || !main || !labelText || comboCount < 2) { activePraiseEl = null; return; }
  // Unity ComboPresenter tier palette: 2-3 gold(1), 4-5 orange(2), 6-7 pink(3), 8+ aqua(4)
  const paletteTier = comboCount <= 3 ? 1 : comboCount <= 5 ? 2 : comboCount <= 7 ? 3 : 4;
  const pitchIdx = Math.max(0, Math.min(PRAISE_PITCHES.length - 1, comboCount - 2));
  activePraiseVoice?.pause?.();
  activePraiseVoice = sound('harvest_combo', PRAISE_PITCHES[pitchIdx], .92);
  pulseBoard();
  if (vibrationOn && !autoRunning && comboCount >= 3) navigator.vibrate?.([14, 24, 22]);
  const colRect = col.getBoundingClientRect(), mainRect = main.getBoundingClientRect();
  const cx = Math.max(mainRect.width * .24, Math.min(mainRect.width * .76, colRect.left + colRect.width / 2 - mainRect.left));
  const cy = Math.max(mainRect.height * .20, colRect.top - mainRect.top + colRect.height * .12);
  vfx.combo(colRect.left + colRect.width / 2, colRect.top + colRect.height * .14, paletteTier);
  const el = element('div', 'cafe-praise', labelText);
  el.dataset.tier = String(paletteTier);
  el.style.left = cx + 'px';
  el.style.top = cy + 'px';
  main.append(el);
  activePraiseEl = el;
  playSparkles(col.querySelector('.pot') || col, 'victory');
  el.animate([
    {opacity: 0, transform: 'translate(-50%,-50%) scale(.72) rotate(6deg)'},
    {opacity: 1, transform: 'translate(-50%,-56%) scale(1.09) rotate(1deg)', offset: .16},
    {opacity: 1, transform: 'translate(-50%,-58%) scale(1.0) rotate(0deg)', offset: .26},
    {opacity: 1, transform: 'translate(-50%,-62%) scale(1.0) rotate(0deg)', offset: .72},
    {opacity: 0, transform: 'translate(-50%,-74%) scale(.86) rotate(-3deg)'}
  ], {duration: 720, easing: 'ease-out'}).finished.then(() => {
    if (activePraiseEl === el) activePraiseEl = null;
    el.remove();
    if (pendingPraise) {
      const next = pendingPraise;
      pendingPraise = null;
      if (performance.now() - next.queuedAt <= 650 && next.tag === runTag) {
        playPraiseItem(next);
      }
    }
  }, () => {
    if (activePraiseEl === el) activePraiseEl = null;
    el.remove();
  });
}
function showPraise(colIndex, comboCount, labelText) {
  if (!labelText || comboCount < 2) return;
  const item = {colIndex, comboCount, labelText, tag: runTag, queuedAt: performance.now()};
  // Unity ComboPresenter V1 queue: count===2 starts a fresh chain (cancels leftover);
  // within an active chain keep 1 active + 1 pending (retaining higher count).
  if (comboCount === 2 || praiseRunTag !== runTag) {
    praiseRunTag = runTag;
    cancelPraise();
    playPraiseItem(item);
    return;
  }
  if (!activePraiseEl) {
    playPraiseItem(item);
  } else if (!pendingPraise || item.comboCount >= pendingPraise.comboCount) {
    pendingPraise = item;
  }
}

function findBagDestination(boardState, src, j) {
  // Unity FindBagDestination: prefer a legal matching non-empty rope before falling back to an empty rope.
  const legal = legalMoves(boardState).filter(m => m.src === src && m.j === j);
  const nonEmpty = legal.find(m => boardState.cols[m.dst].length > 0);
  if (nonEmpty) return nonEmpty.dst;
  return legal.length ? legal[0].dst : -1;
}

function animateBoosterClaimFlight(boosterId, qty, onDone) {
  const btn = $('#' + boosterId);
  const spec = boosters[boosterId];
  if (!btn || !spec) { onDone?.(); return; }
  const target = btn.getBoundingClientRect();
  const cx = window.innerWidth * 0.5, cy = window.innerHeight * 0.44;
  const count = Math.max(1, Math.min(3, qty || 2));
  let landed = 0;
  for (let k = 0; k < count; k++) {
    const img = new Image();
    img.className = 'booster-fly-icon';
    img.src = modern('icon_' + spec.icon);
    img.alt = '';
    img.style.left = (cx - 27) + 'px';
    img.style.top = (cy - 27) + 'px';
    document.body.append(img);
    const dx = target.left + target.width * 0.5 - cx;
    const dy = target.top + target.height * 0.5 - cy;
    const spread = (k - (count - 1) * 0.5) * 34;
    img.animate([
      {transform: `translate(${spread}px, 0) scale(.6)`, opacity: 0},
      {transform: `translate(${spread}px, -18px) scale(1.12)`, opacity: 1, offset: .24},
      {transform: `translate(${dx}px, ${dy}px) scale(.72)`, opacity: .96},
    ], {duration: 520, delay: k * 90, easing: 'cubic-bezier(.22,.82,.32,1)', fill: 'both'}).finished.finally(() => {
      img.remove();
      if (++landed === count) {
        sound('bonus_coin_chime', 1.06, .85);
        btn.animate([{transform:'scale(1)'},{transform:'scale(1.16)'},{transform:'scale(1)'}], {duration: 280});
        onDone?.();
      }
    });
  }
}

function showForcedBoosterPrompt(boosterId) {
  clearBoosterCoach();
  const btn = $('#' + boosterId);
  if (!btn || screen !== 'game' || winCommitted) return;
  const copy = boosterId === 'hint'
    ? {title: 'Try Hint!', body: 'Tap Hint to highlight\na safe move!'}
    : {title: 'Try Add Rope!', body: 'Tap Add Rope to hang\nan extra empty rope!'};
  const rect = btn.getBoundingClientRect();
  const overlay = document.createElement('div');
  overlay.className = 'booster-coach';
  const ring = document.createElement('div');
  ring.className = 'booster-coach-ring';
  ring.style.left = (rect.left - 5) + 'px';
  ring.style.top = (rect.top - 5) + 'px';
  ring.style.width = (rect.width + 10) + 'px';
  ring.style.height = (rect.height + 10) + 'px';
  const card = document.createElement('div');
  card.className = 'booster-coach-card';
  card.style.bottom = Math.max(24, window.innerHeight - rect.top + 22) + 'px';
  card.innerHTML = `<h3>${copy.title}</h3><p>${copy.body}</p>`;
  const hand = new Image();
  hand.className = 'booster-coach-hand';
  hand.src = modern('hand');
  hand.alt = '';
  hand.style.left = (rect.left + rect.width * 0.56) + 'px';
  hand.style.top = (rect.top + rect.height * 0.45) + 'px';
  overlay.append(ring, card, hand);
  document.body.append(overlay);
  activeBoosterCoach = overlay;
  sound('sfx_item_complete', 1.04, .7);
  ring.onclick = e => {
    e.stopPropagation();
    clearBoosterCoach();
    executeBooster(boosterId);
  };
}

function showLesson(){
  const lessons=[];
  if(run.special&&!run.introShown){
    run.introShown=true;checkpoint();
    openPanel('Special challenge',hero('plush_chest_closed','Fill every basket to open the chest.'),[{label:'Play',act:showLesson}],{kind:'challenge',onDismiss:showLesson});return;
  }
  if(campaignDifficulty(ix+1)!=='Normal'&&!run.hardShown&&!run.special&&!run.bonus){
    run.hardShown=true;checkpoint();
    sound('sfx_level_hard_superHard_appear');
    openPanel(campaignDifficulty(ix+1).replace('SuperHard','Super Hard')+' Level',hero('lock','Match each cat to its bed.'),[{label:'Play',act:showLesson}],{kind:'hard',onDismiss:showLesson});return;
  }
  for (const [id,b] of Object.entries(boosters)) if(b.unlock===ix+1) {
    const giftQty = b.starter || 2;
    lessons.push([id,b.label,{
      undo:'Take back your last move anytime.',hint:'Highlights a safe move for you!','add-rope':'Hangs an extra empty rope for tricky spots!'
    }[id]+` Claim ×${giftQty} free!`,modern('icon_'+b.icon), id, giftQty]);
  }
  if(state.tunnels?.some(q=>q?.length)) lessons.push(['tunnel','Cat Tunnel','Move cats off this rope. More come out until the tunnel is empty.',modern('tunnel_spool')]);
  if(state.locks.some(l=>l.condition)) lessons.push(['lock','Locked Rope','Collect the number or color of beds shown to unlock this rope.',modern('rope_cover')]);
  if(state.frozen_pots?.some(Boolean)) lessons.push(['frozen','Frozen Beds','Collect the sun cat (☀) to melt all frozen beds and icy cats.',modern('sparkle')]);
  const next=lessons.find(l=>!account.lessons.includes(l[0]));
  if(next) {
    const block=document.createElement('div'), img=new Image(); img.src=next[3]; img.alt='';
    block.append(img,document.createTextNode(next[2]));
    block.className='lesson-content';
    account.lessons.push(next[0]);
    const boosterId = next[4];
    const giftQty = next[5] || 2;
    if (boosterId) {
      claimBoosterStarter(account, boosterId);
      syncButtons();
    }
    persist();
    let handled = false;
    const afterClaim = () => {
      if (handled) return;
      handled = true;
      if (boosterId) {
        sound('bonus_coin_chime');
        animateBoosterClaimFlight(boosterId, giftQty, () => {
          // Unity c87e3a21 + 27bcacd4: Lv 5 Hint and Lv 8 Add Rope require tapping & using 1 immediately!
          if ((boosterId === 'hint' || boosterId === 'add-rope') && usesLeft(account, run, boosterId) > 0 &&
              (boosterId !== 'add-rope' || canAddRope(state, level))) {
            showForcedBoosterPrompt(boosterId);
          } else {
            showLesson();
          }
        });
      } else {
        showLesson();
      }
    };
    openPanel(next[1],block,[{label:boosterId?'Claim':'Got it',act:afterClaim}],{kind:'lesson',onDismiss:afterClaim});return;
  }
  if(!account.lessons.includes('bag') && !bagTip){
    let best=null;
    state.cols.forEach((col,i)=>{
      if(isLocked(state,i))return;
      for(let j=col.length-2;j>=0;j--){
        if(col[j]>=1000){
          const first = j + 1;
          const dst = findBagDestination(state, i, first);
          if (dst < 0) break;
          const n = col.length - first;
          if(!best || n < best.n) best = {src: i, j: first, dst, n};
          break;
        }
      }
    });
    if(best){
      bagTip = {src: best.src, j: best.j, dst: best.dst, text: 'Mystery Bag!\nMove the cat below to reveal what’s inside.'};
      guide();
    }
  }
  if(moves)showStuckBoard();
}
function showQuota(cups, arrivingCat) {
  const rack=$('#quota');
  while(rack.children.length>cups.length) rack.lastElementChild.remove();
  cups.forEach((fruit,i)=>{
    const color=cafeColor(fruit);
    const current=rack.children[i];
    const incoming=i===cups.length-1 ? arrivingCat : null;
    if (!incoming && current?.dataset.color===color) return;
    const cat=incoming || document.createElement('cafe-cat');
    cat.dataset.color=color;
    cat.dataset.pose=i%3===1 ? 'idle4' : 'idle';
    cat.style.cssText='';
    // Eight foreground seats, then seven centered in their gaps.
    const behind=i>=8;
    cat.style.gridColumn=(behind ? 2+(i-8)*2 : 1+i*2)+' / span 2';
    cat.style.bottom=behind ? 'var(--sill-rise)' : '0px';
    cat.style.zIndex=behind ? '0' : '1';
    cat.style.backgroundImage='url("'+portrait(fruit)+'")';
    cat.setAttribute('role','img');
    cat.setAttribute('aria-label',color+(cat.dataset.pose==='idle4'?' sleeping cat':' seated cat'));
    if(current)current.replaceWith(cat);else rack.append(cat);
  });
  showQuotaCount(cups.length);
}

function showQuotaCount(count) {
  $('#progress').textContent = `${count}/${level.groups_total}`;
}

function beginPointerOnFlower(flower, i, j, pointerId, clientX, clientY, timeStamp, pointerType = 'mouse') {
  clearDropAlert();
  guideHand.hidden=true;
  for (const element of flowersIn(i).slice(j)) {
    cancelReturn(element);
    cancelReveal(element);
    element.getAnimations().forEach(animation => animation.cancel());
  }
  sound('sfx_pick_item', 1, .75);
  const rect = flower.getBoundingClientRect();
  // Select & lift immediately on pointerdown (zero-latency hold feedback) unless tapping a different column to move or toggling off an already-selected cat.
  let pickedOnDown = false;
  if (!selected || (selected.i === i && selected.j !== j)) {
    selected = {i, j};
    pickedOnDown = true;
    const t = state.cols[i][j];
    meow(t);
    vfx.pickup(rect.left + rect.width / 2, rect.top + rect.height / 2, isHidden(t) ? 'gold' : cafeColor(trueType(t)));
    updateSelection();
    if (tutorial.active) guide();
  }
  const touchLift = pointerType === 'touch' ? Math.min(34, flowerStep * 0.42) : 0;
  drag = {i, j, pointerId, pointerType, touchLift, pickedOnDown, x: clientX, y: clientY, dx: 0, dy: 0,
    sampleAt: timeStamp, vx: 0, vy: 0,
    gap: flowerStep, grip: {x: clientX - rect.left - rect.width / 2, y: clientY - rect.top - rect.height / 2}};
}

function wireFlower(flower, i, j) {
  flower.addEventListener('pointerdown', event => {
    if(autoRunning)stopAuto();
    if (drag || occupiedByHarvest.has(i) || screen !== 'game' || winCommitted || isLocked(state, i) || !event.isPrimary || event.button !== 0) return;
    if (busy) {
      // Buffer presses that land while the previous drop is still settling (Unity 2026-11-24).
      if (!isWin(state, level) && tutorialAllowsGrab(tutorial, i, j)) {
        pendingPress = {i, j, pointerId: event.pointerId, pointerType: event.pointerType, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, timeStamp: event.timeStamp, released: false};
      }
      return;
    }
    if (!tutorialAllowsGrab(tutorial, i, j)) {
      showTutorialWarning('Start dragging from the\nglowing cat.');
      return;
    }
    beginPointerOnFlower(flower, i, j, event.pointerId, event.clientX, event.clientY, event.timeStamp, event.pointerType);
  });
  flower.addEventListener('click', event => {
    event.stopPropagation();
    if (busy || occupiedByHarvest.has(i) || screen !== 'game') return;
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    if (selected && selected.i !== i) {
      void attempt(i);
      return;
    }
    if (isLocked(state,i) || !tutorialAllowsGrab(tutorial, i, j)) {
      if (tutorial.active) showTutorialWarning('Start dragging from the\nglowing cat.');
      else guide();
      return;
    }
    selected = selected?.i === i && selected.j === j ? null : {i, j};
    if (selected) {
      const t = state.cols[i][j];
      sound('sfx_pick_item', 1, .75);
      meow(t);
      const pt = rectCenter(flower);
      if (pt) vfx.pickup(pt.x, pt.y, isHidden(t) ? 'gold' : cafeColor(trueType(t)));
    }
    updateSelection();
    if (tutorial.active) guide();
  });
}

function createColumn(i, types, signature) {
  const column = document.createElement('div');
  column.dataset.sig = signature;
  column.dataset.column = i;
  column.dataset.born = state.born[i];
  const locked = isLocked(state, i);
  column.className = locked ? 'column locked' : 'column';
  const pot = state.jars[i];
  const tunnel = state.tunnels?.[i];
  column.classList.toggle('tunnel', !!tunnel);
  column.classList.toggle('bonus-pot', run.bonus?.color===pot);
  column.classList.toggle('frozen-pot', !!state.frozen_pots?.[i]);
  column.innerHTML = `<div class="pot art" role="img" aria-label="${tunnel?'Cat tunnel':pot<0?'Waiting basket':(state.frozen_pots?.[i]?'Frozen ':'')+cafeColor(pot)+' cat bed'}">
    ${tunnel ? `<b class="tunnel-count">${tunnel.length}</b><i class="eyelet-shutter" style="transform:scaleY(${tunnel.length?0:1})"></i>` : ''}
    ${locked ? `<span class="badge">🔒${remainingLock(state,i)}${state.locks[i].condition === 'collect_type' ? ' <img src="' + portrait(state.locks[i].typeId) + '" alt="'+cafeColor(state.locks[i].typeId)+' cat">' : ''}</span>` : ''}
  </div><div class="shelf"></div><div class="rope"><span class="cafe-braid" aria-hidden="true"></span><span class="rope-cord" aria-hidden="true"></span></div>`;
  column.addEventListener('click', () => { if (!suppressClick && selected) void attempt(i); });
  const rope = column.querySelector('.rope');
  dressColumn(column,pot,state.caps[i]);
  types.forEach((type, j) => {
    const flower = document.createElement('button');
    flower.className = isHidden(type)?'flower':'flower cat-seat';
    flower.innerHTML = drawToy(type);
    const image = flower.querySelector('img');
    if (image) flower.style.setProperty('--toy-shape', `url("${image.getAttribute('src')}")`);
    flower.setAttribute('aria-label', `Rope ${i+1}, ${isHidden(type)?'mystery':cafeColor(trueType(type))} cat ${j+1}`);
    wireFlower(flower, i, j);
    rope.append(flower);
  });
  if (!tunnel && !locked) {
    for (let j = types.length; j < state.caps[i]; j++) {
      const knot = document.createElement('i');
      knot.className = 'empty-knot';
      knot.style.setProperty('--slot', j);
      rope.append(knot);
    }
  }
  return column;
}

function render(msg = '', options) {
  return measuredRender(() => renderInner(msg, options));
}

function updateFlowerStep(board) {
  const scene=board.closest('main');
  const width=scene.clientWidth;
  const unit=width/540;
  const extraHeight=Math.max(0,board.clientHeight-width*.9131);
  const rows=Math.max(extraHeight>1 ? 4 : 5,layoutCapacity);
  // Keep opening rope spacing and cat scale consistent as retired lanes leave the board (Unity 2026-11-30).
  const lanes = Math.max(6, state.cols.length);
  const availableStep=(width*(720/1024)+extraHeight*.82)/rows;
  const toySize=Math.min(unit*64*6/lanes,availableStep*.90);
  // Space perches by the size of the cat, within the height available on short boards.
  flowerStep=Math.min(availableStep,toySize*1.30);
  board.style.setProperty('--flower-step',flowerStep+'px');
  scene.style.setProperty('--toy-size',toySize+'px');
}

function cancelColumnEffects(column) {
  for (const flower of column.querySelectorAll('button.flower')) {
    cancelReturn(flower);
    cancelReveal(flower);
  }
}

function renderInner(msg, {quota = true, collections = []} = {}) {
  const board = $('#board');
  const oldNodes = new Map([...board.querySelectorAll('.column')].map(node => [+node.dataset.column, node]));
  const oldRects = new Map([...oldNodes].map(([i, node]) => [i, node.getBoundingClientRect()]));
  const won = isWin(state, level);
  $('#stage-name').textContent = run.special ? 'SPECIAL' : 'Level ' + (ix + 1);
  $('#difficulty').textContent = run.special ? 'Challenger' : run.bonus ? 'Bonus' : campaignDifficulty(ix+1).replace('SuperHard','Super Hard');
  $('#difficulty').hidden = $('#difficulty').textContent.toLowerCase()==='normal';
  $('#board').dataset.stage = ix + 1;
  if (quota || !tutorial.active) $('#message').textContent = msg ||
    (won ? 'Level complete!' : '');
  $('#message').classList.toggle('win', won);
  if (quota) showQuota(state.cups.slice(0,delivered()));
  const collected = new Set(collections.map(beat => beat.col));
  layoutCapacity = Math.max(level.capacity,...state.caps, 1);
  updateFlowerStep(board);
  const ordered=state.cols.map((_,i)=>i).filter(i=>!state.gone[i]||occupiedByHarvest.has(i));
  const born=i=>occupiedByHarvest.get(i)?.born??state.born[i];
  ordered.sort((a,b)=>born(a)-born(b)||a-b);
  const count=ordered.length;
  const pitchCount=Math.max(state.cols.length, 6);
  board.style.gridTemplateColumns = count ? 'repeat('+count+', '+(100/pitchCount)+'%)' : '';
  for (const [i, node] of oldNodes) {
    if ((state.gone[i] && !occupiedByHarvest.has(i)) || i >= state.cols.length) {
      cancelColumnEffects(node);
      node.remove();
    }
  }

  state.cols.forEach((types, i) => {
    if (state.gone[i] || occupiedByHarvest.has(i)) return;
    const signature = JSON.stringify([types, state.jars[i], state.caps[i], run.seasonal, run.mascots, run.bonus?.color, state.locks[i], remainingLock(state, i), state.tunnels?.[i]?.length, !!state.frozen_pots?.[i]]);
    const existing = oldNodes.get(i);
    if (existing?.isConnected && existing.dataset.sig === signature && !collected.has(i)) return;
    const column = createColumn(i, types, signature);
    if (existing?.isConnected) {
      cancelColumnEffects(existing);
      if (existing.dataset.born===column.dataset.born) {
        const previous=existing.querySelectorAll('button.flower');
        column.querySelectorAll('button.flower').forEach((flower,j)=>{
          const old=previous[j]?.querySelector('cafe-cat');
          const fresh=flower.querySelector('cafe-cat');
          if (old && fresh && old.dataset.color===fresh.dataset.color) fresh.replaceWith(old);
        });
      }
      existing.replaceWith(column);
    }
    else {
      const next = [...board.children].find(child => +child.dataset.column > i);
      board.insertBefore(column, next ?? null);
    }
  });

  ordered.forEach((id, order) => {
    board.querySelector('[data-column="' + id + '"]').style.order = order;
  });
  const boardEdge = board.getBoundingClientRect().right;
  const columns = [...board.querySelectorAll('.column')];
  for (const column of columns) column.getAnimations().filter(animation => animation.id==='lane-shift').forEach(animation => animation.cancel());
  const shifts = columns.flatMap(column => {
    const i = +column.dataset.column;
    const old = oldRects.get(i);
    const next = column.getBoundingClientRect();
    const isFreshSpawn = collected.has(i) || (!old && oldNodes.size > 0);
    if (!old && !isFreshSpawn) return [];
    const fromX = isFreshSpawn ? boardEdge + next.width * .28 : old.left;
    const dx = fromX - next.left, dy = old ? old.top - next.top : 0;
    if (!isFreshSpawn && Math.hypot(dx, dy) < 1) return [];
    const delay = isFreshSpawn ? 35 : (collections.length && old ? Math.min(80, Math.min(...collections.map(beat =>
      Math.abs(beat.potRect.left + beat.potRect.width / 2 - (old.left + old.width / 2)))) / Math.max(1, old.width) * 24) : 0);
    return [{column, dx, dy, delay, isFreshSpawn}];
  });
  let spawnedRope = false;
  for (const {column, dx, dy, delay, isFreshSpawn} of shifts) {
    column.style.willChange = isFreshSpawn ? 'transform, opacity' : 'transform';
    const anim = isFreshSpawn
      ? column.animate([
          {transform: `translate(${dx}px, ${dy}px) rotate(2.4deg)`, opacity: 0},
          {transform: `translate(${dx * .42}px, ${dy * .42}px) rotate(1.1deg)`, opacity: 1, offset: .32},
          {transform: 'translate(-3px, 0) rotate(-.65deg)', opacity: 1, offset: .80},
          {transform: 'translate(0, 0) rotate(0deg)', opacity: 1}
        ], {id:'lane-shift', duration: 420, delay, fill: 'backwards', easing: 'cubic-bezier(.22,1,.36,1)'})
      : column.animate([
          {transform: `translate(${dx}px, ${dy}px)`},
          {transform: 'translate(0, 0)'}
        ], {id:'lane-shift', duration: 360, delay, fill: 'backwards', easing: 'cubic-bezier(.22,1,.36,1)'});
    if (isFreshSpawn) spawnedRope = true;
    const clearWillChange = () => { column.style.willChange = ''; };
    anim.addEventListener('finish', clearWillChange, {once: true});
    anim.addEventListener('cancel', clearWillChange, {once: true});
  }
  if (spawnedRope && screen === 'game') sound('sfx_rope_chain_appear', 1.05, .42);
  const row = currentRow();
  if(debugBypass)$('#info').textContent = `Level ${row.level_id} · Capacity ${level.capacity}\nGoal: ${level.groups_total} collections · ${row.raw.incoming.length} queued ropes\n${legalMoves(state).length} legal moves`;
  updateSelection();
  if (quota) guide();
  if (drag?.ghosts) previewDrop(drag);
}

function startDrop(selection, dst, shapes) {
  const rope = document.querySelector(`#board [data-column="${dst}"] .rope`);
  if (!rope) {
    discardShapes(shapes);
    return null;
  }
  // Measure the same flex items the destination will use after the move.
  // Empty ropes, fractional grid widths and scroll all use their live geometry.
  const placements = flowersIn(selection.i).slice(selection.j).map((flower, k) => {
    let start = shapes?.[k];
    if (!start) {
      const box = poseFromRect(flower.getBoundingClientRect());
      const size = intrinsicSize(flower);
      start = {...box, ...size, scale: box.width / size.width};
    }
    const slot = document.createElement('span');
    slot.className = 'flower drop-slot';
    slot.setAttribute('aria-hidden', 'true');
    return {flower, start, slot};
  });
  rope.append(...placements.map(({slot}) => slot));
  const flights = placements.map(({flower, start, slot}) => ({
    sprite: start.sprite ?? movingFlower(flower, start),
    start, next: {},
    target: () => slot.isConnected ? poseFromRect(slot.getBoundingClientRect()) : null,
  }));
  return {
    rigs: flights.map(({sprite})=>sprite.rig),
    done: hopToPerches(flights).finally(() => placements.forEach(({slot}) => slot.remove())),
    release: () => flights.forEach(({sprite}) => sprite.release()),
    remove: () => flights.forEach(({sprite}) => sprite.dispose()),
  };
}

function prepareCollections(deposits, before) {
  showQuota(before.cups.slice(0,delivered()));
  return deposits.map(deposit => {
    const column = document.querySelector(`#board [data-column="${deposit.col}"]`);
    let lane=occupiedByHarvest.get(deposit.col);
    const captureRigs=!lane;
    if (!lane) {
      lane={column,born:before.born[deposit.col],pending:0,tail:Promise.resolve()};
      occupiedByHarvest.set(deposit.col,lane);
    }
    lane.pending++;
    column.inert=true;
    flyingCups.add(deposit.nth);
    return {...deposit,column,lane,captureRigs,potRect:column.querySelector('.pot').getBoundingClientRect()};
  });
}

// Different lanes gather concurrently. Refills on one lane share its basket,
// and representatives enter the quota in the order their groups were earned.
function queueCollection(beat, alive) {
  const {lane,column}=beat;
  const previous=previousSillArrival;
  let signalArrival;
  previousSillArrival=new Promise(resolve=>{signalArrival=resolve;});
  lane.tail=lane.tail.then(()=>jumpIntoBed(beat,index=>{
    const now=performance.now();
    if (soundOn && !document.hidden && now-lastCushionPat>=65) {
      lastCushionPat=now;
      // Unity Crunch/Sound/sfx_item_landing_fixed.ogg, at its recorded pitch.
      sound('cat_cushion_pat',1,index===0 ? 1 : .82);
    }
    if (index!==0) return;
    const potPt = rectCenter(column.querySelector('.pot'));
    if (potPt) vfx.cushionPop(potPt.x, potPt.y, cafeColor(beat.fruit));
    playSparkles(column.querySelector('.pot'),'peek');
    meow(beat.fruit,1.15);
    if (!document.hidden && beat.fruit===run.bonus?.color) sound('bonus_coin_chime',1.2,.65);
  },async cat=>{
    await previous;
    if (!alive()) return;
    const origin=cat.getBoundingClientRect();
    flyingCups.delete(beat.nth);
    showQuota(state.cups.slice(0,delivered()),cat);
    signalArrival();
    if (beat.keepLane) {
      column.classList.add('cafe-parked');
      dressColumn(column,-1,beat.q);
    }
    const outgoing=beat.keepLane ? column.querySelector('.cafe-litter') : column;
    const fade=outgoing.animate([{opacity:1},{opacity:0}],
      {delay:85,duration:180,fill:'forwards',easing:'ease-out'});
    try {
      await hopToSill(cat,origin,{
        onLift:()=>{
          if (!alive() || document.hidden) return;
          playSparkles(column.querySelector('.pot'),'sill');
          sound('cat_sill_hop',1,.90);
        },
        onTouch:()=>{
          if (!alive() || document.hidden) return;
          const sillPt = rectCenter(cat);
          if (sillPt) vfx.sillArrive(sillPt.x, sillPt.y, cafeColor(beat.fruit));
          playSparkles(cat,'sill');
          sound('cat_sill_pat');
        }
      });
    } finally {
      if (!beat.keepLane) column.classList.add('cafe-vacated');
      fade.cancel();
    }
  },alive)).catch(reportEffect).finally(async ()=>{
    await previous;
    signalArrival();
    if (!alive()) return;
    flyingCups.delete(beat.nth);
    if (--lane.pending) return;
    column.inert=false;
    delete column.dataset.sig;
    occupiedByHarvest.delete(beat.col);
    // A foreground hop still needs its original source and destination nodes.
    // Its own settle will repaint the latest board when those nodes are free.
    if (!busy) {
      render('',{collections:beat.keepLane ? [] : [beat]});
      showStuckBoard();
    }
  });
}

async function attempt(dst, shapes) {
  if (busy || !selected || screen !== 'game' || winCommitted) {
    discardShapes(shapes);
    return;
  }
  cancelHints();
  const selection = selected;
  clearDropAlert();
  if (dst===selection.i || occupiedByHarvest.has(selection.i)) {
    returnDragged(selection.i,selection.j,shapes);
    return;
  }
  const before = clone(state);
  const result = canDrop(selection.i,selection.j,dst) && move(state,level,selection.i,selection.j,dst);
  if (!result) {
    comboTracker.onInvalidDrop();
    returnDragged(selection.i, selection.j, shapes);
    if (tutorial.active && !tutorialAllowsMove(tutorial, selection.i, selection.j, dst)) {
      showTutorialWarning('Drop on the glowing\ngreen rope.');
      return;
    }
    showDropAlert(dropRefusal(selection.i,selection.j,dst));
    dropAlertTimer=setTimeout(clearDropAlert,1600);
    const badCol = document.querySelector(`#board [data-column="${dst}"]`);
    if (badCol) {
      badCol.classList.remove('reject-shake');
      void badCol.offsetWidth;
      badCol.classList.add('reject-shake');
      badCol.querySelector('.rope')
        ?.animate([{backgroundColor: '#e86e894d'}, {backgroundColor: 'transparent'}], {duration: 380});
    }
    if (vibrationOn && !autoRunning) navigator.vibrate?.([12, 26, 12]);
    sound('sfx_pick_fail');
    return;
  }

  clearDeadEndNudge();clearLossWarning();
  hintGuide = null;
  if (bagTip) {
    bagTip = null;
    if (!account.lessons.includes('bag')) account.lessons.push('bag');
  }
  tutorialWarning = '';
  history.push({state: before, moves, tutorial: clone(tutorial),withoutEmpty:run.withoutEmpty,action:[selection.i,selection.j,dst]});
  if (result.revealed.length && !account.lessons.includes('bag')) account.lessons.push('bag');
  const clap = ropeClap(run,before,state,selection.i,selection.j,dst,autoRunning) && !isWin(state,level);
  moves++;
  const playTimeMs = elapsed + (clockStart === null ? 0 : performance.now() - clockStart);
  const comboResult = comboTracker.onPlayerMoveCommitted({
    id: runTag,
    moveId: moves,
    harvestedGroups: result.deposits.length,
    playTimeMs,
  });
  tutorial = advanceTutorial(tutorial, {src: selection.i, j: selection.j, dst}, {succeeded: true});
  if (!tutorial.active) resumeClock();
  checkpoint();
  setBusy(true);
  for (const mark of $('#board').querySelectorAll('.target, .tutorial-source, .tutorial-dest')) {
    mark.classList.remove('target', 'tutorial-source', 'tutorial-dest');
  }
  for (const flower of flowersIn(selection.i)) {
    cancelReturn(flower);
    cancelReveal(flower);
  }
  perfPhase('drop');
  let drop, collections=[];
  const dockCats=()=>{
    if (!drop || collections.some(beat=>beat.col===dst)) return;
    const slots=flowersIn(dst);
    drop.rigs.forEach((rig,k)=>{
      const seat=slots[before.cols[dst].length+k]?.querySelector('cafe-cat');
      if (rig && seat && rig!==seat && rig.dataset.color===seat.dataset.color) seat.replaceWith(rig);
    });
  };
  const epoch=boardEpoch;
  const alive=()=>epoch===boardEpoch;
  try {
    if (result.deposits.length) collections=prepareCollections(result.deposits,before);
    drop = startDrop(selection, dst, shapes);
    await drop?.done;
    if(vibrationOn && !autoRunning)navigator.vibrate?.(10);
    if(clap){
      const id=selection.i,born=before.born[id];
      animateRopeClap(()=>$('#board [data-column="'+id+'"] .rope-cord'),
        ()=>alive()&&screen==='game'&&!state.gone[id]&&state.born[id]===born&&!state.cols[id].length&&!isWin(state,level),sound).catch(reportEffect);
    }
    const unlockPending=result.unlocked.length>0;
    const thawedPending=result.deposits.some(d=>d.thawed_pots?.length||d.melted?.length);
    if((unlockPending||thawedPending)&&!result.deposits.length)sound('unlock');
    if (result.deposits.length) {
      sound('sfx_item_complete', 1, .9);
      if (comboResult?.label) showPraise(result.deposits[0].col, comboResult.highestCount, comboResult.label);
      // Later deposits on the same lane belong to its refill, not the rigs on the old rope.
      for (const beat of collections) {
        if (!beat.captureRigs) continue;
        const seated=flowersIn(beat.col).map(f=>f.querySelector('cafe-cat'));
        beat.rigs=beat.col===dst ? seated.concat(drop?.rigs ?? []) : seated.slice(0,beat.q);
      }
      if(unlockPending||thawedPending)sound('unlock');
    }else sound('sfx_drop_item',Math.max(.84,1.08-.06*result.k),Math.min(1.3,.85+.12*result.k));
  }catch(error){
    reportEffect(error);
  }
  finally{
    drop?.remove();discardShapes(shapes);
    if(!alive())return;
    selected=null;
    render();
    dockCats();
    for (const beat of collections) queueCollection(beat,alive);
    if (isWin(state,level)) {
      pendingPress=null;
      await Promise.all([...occupiedByHarvest.values()].map(lane=>lane.tail));
      if (!alive()) return;
      render();
      await finishRun();
    }
    setBusy(false);
    if(screen==='game')guide();
    if(pendingPress && screen==='game' && !winCommitted) {
      const queued=pendingPress;
      pendingPress=null;
      const flower=flowersIn(queued.i)[queued.j];
      if(flower && !occupiedByHarvest.has(queued.i) && !isLocked(state,queued.i) && tutorialAllowsGrab(tutorial,queued.i,queued.j)) {
        if(queued.released) {
          selected={i:queued.i,j:queued.j};
          sound('sfx_pick_item',1,.75);meow(state.cols[queued.i][queued.j]);
          updateSelection();
          if(tutorial.active)guide();
        } else {
          beginPointerOnFlower(flower,queued.i,queued.j,queued.pointerId,queued.startX,queued.startY,queued.timeStamp,queued.pointerType);
          drag.dx=queued.x-queued.startX;drag.dy=queued.y-queued.startY;
          if(Math.hypot(drag.dx,drag.dy)>DRAG_THRESHOLD)startDrag(drag);
        }
      }
    }
  }

  perfPhase('columns');
  setTimeout(() => { if (!busy && !drag) perfPhase('idle'); }, 420);
  if (winCommitted) return;
  if (before.tunnels?.[selection.i]) {
    animateTunnelFeed(selection.i,before.tunnels[selection.i].length,state.tunnels[selection.i]);
  }
  if (!result.deposits.some(d=>d.col===dst)) {
    ropeMotion.land(dst,selection.i,before.cols[dst].length,result.k);
    const landedFlower = flowersIn(dst)[before.cols[dst].length];
    const pt = rectCenter(landedFlower);
    if (pt) {
      const movedType = before.cols[selection.i][selection.j];
      const matched = before.cols[dst].length > 0;
      vfx.land(pt.x, pt.y, isHidden(movedType) ? 'gold' : cafeColor(trueType(movedType)), matched);
    }
  }
  for (const colIdx of result.unlocked) {
    const pt = rectCenter(document.querySelector(`#board [data-column="${colIdx}"] .pot`));
    if (pt) vfx.unlock(pt.x, pt.y);
  }
  for (const dep of result.deposits) {
    for (const colIdx of dep.thawed_pots || []) {
      const pt = rectCenter(document.querySelector(`#board [data-column="${colIdx}"] .pot`));
      if (pt) vfx.thaw(pt.x, pt.y);
    }
  }
  if (before.cols[dst].length && !result.deposits.some(deposit => deposit.col === dst)) {
    const flowers = flowersIn(dst).slice(before.cols[dst].length - 1, before.cols[dst].length + 1);
    if(flowers.length===2)playSparkles(flowers[1],'match');
  }
  for(const reveal of result.revealed){
    const born=state.born[reveal.col];
    const show=()=>{
      if(!alive()||screen!=='game'||state.born[reveal.col]!==born||state.cols[reveal.col][reveal.index]!==reveal.type)return;
      if(occupiedByHarvest.has(reveal.col)){requestAnimationFrame(show);return;}
      animateReveal(flowersIn(reveal.col)[reveal.index],{
        questionSrc:'./cafe/art/mystery.png',
        onCue:()=>sound('reveal'),
      }).catch(reportEffect);
    };
    show();
  }
  showStuckBoard();
}
function animateTunnelFeed(index,previous,queue) {
  const column=document.querySelector(`[data-column="${index}"]`);
  if(!column)return;
  if(!queue){
    column.querySelector('.pot').animate([{filter:'brightness(1.3)'},{filter:'none'}],{duration:320});
    return;
  }
  const fed=previous-queue.length;
  if(!fed)return;
  const duration=230+45*(fed-1), eyelet=column.querySelector('.eyelet-shutter');
  const anchor=eyelet?.getBoundingClientRect().bottom ?? column.querySelector('.pot').getBoundingClientRect().bottom;
  for(const [j,pet] of flowersIn(index).entries()){
    const end=pet.getBoundingClientRect(), travel=Math.min(fed*flowerStep,Math.max(0,end.top+end.height/2-anchor));
    pet.animate([{transform:`translateY(${-travel}px)`,opacity:j<fed?0:1},{transform:'none',opacity:1}],{duration,easing:'ease-in-out'});
  }
  const count=column.querySelector('.tunnel-count'), start=performance.now();
  function tick(now){
    if(!count.isConnected)return;
    const t=Math.min(1,(now-start)/duration);
    count.textContent=previous-Math.floor(fed*t*t*(3-2*t));
    if(t<1)requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  column.querySelector('.rope-cord').animate([{backgroundPositionY:'0px'},{backgroundPositionY:fed*flowerStep+'px'}],
    {duration,easing:'ease-in-out',pseudoElement:'::before'});
  if(!queue.length)eyelet.animate([{transform:'scaleY(0)'},{transform:'scaleY(1)'}],{delay:duration,duration:180,fill:'backwards'});
}
function pickLevel(index){
  if (!debugBypass) return;
  $('#settings').close();screen='game';ui.game();ix=Math.min(rows.length-1,Math.max(0,index));load();
}
if(debugBypass)$('#levels').onchange = event => pickLevel(+event.target.value);
if(debugBypass)$('#prev').onclick = () => pickLevel(ix-1);
if(debugBypass)$('#next').onclick = () => pickLevel(ix+1);
$('#reset').onclick = ()=>{if(allowBoardAction('reset')) confirmExit(true);};
$('#pause-restart').onclick=()=>closePopup($('#settings'),()=>confirmExit(true));
function boosterFeedback(id){
  sound('booster_'+id.replace('-','_'));
  const [size,turn,lift]={undo:[.10,26,2],hint:[.14,-8,4],'add-rope':[.11,8,7],reset:[.07,-360,0]}[id];
  const icon=$('#'+id+' img'),duration=id==='reset'?350:290;
  const frames=Array.from({length:22},(_,i)=>{
    const t=i/21,bounce=Math.sin(Math.PI*Math.min(1,t*duration/290));
    const angle=id==='reset'?turn*(1-(1-t)**2):turn*bounce;
    return {transform:'translateY('+(-lift*bounce)+'px) rotate('+angle+'deg) scale('+(1+size*bounce)+')'};
  });
  icon.animate(frames,{duration});
}
function executeAddRope(){
  if(!allowBoardAction('add-rope'))return;
  if(addParkingRope(state,level,history)){
    comboTracker.onBoosterUsed();
    clearDeadEndNudge();clearLossWarning();
    spendUse(account,run,'add-rope');run.addedAt=moves;run.withoutEmpty=0;cancelHints();clearBoardEffects();checkpoint();render();
    boosterFeedback('add-rope');
    $('#board [data-column="'+(state.cols.length-1)+'"] .rope-cord')?.animate(
      [{transform:'scaleY(0)'},{transform:'scaleY(1)'}],{duration:560,easing:'ease-out'});
  }
}
function executeUndo(){
  if(!allowBoardAction('undo'))return;
  comboTracker.onUndo();
  clearDeadEndNudge();clearLossWarning();
  cancelHints();
  clearBoardEffects();
  if(!spendUse(account,run,'undo'))return;
  cancelHarvests();
  const last = history.pop();
  if (last) {
    let starts=[];
    if(last.action&&last.state.done===state.done){
      const dest=last.action[2];
      starts=flowersIn(dest).slice(last.state.cols[dest].length).map(el=>el.getBoundingClientRect());
    }
    state = last.state;
    moves = last.moves;run.withoutEmpty=last.withoutEmpty??0;
    tutorial = last.tutorial ?? tutorial;
    run.addedAt=Math.min(run.addedAt,moves);
    run.reviveAt=(run.reviveAt||[]).map(at=>Math.min(at,moves));
    checkpoint();
    render();
    boosterFeedback('undo');
    if(starts.length){
      const [source,first]=last.action;
      flowersIn(source).slice(first).forEach((el,i)=>{
        if(!starts[i])return;
        const end=el.getBoundingClientRect(),dx=starts[i].left-end.left,dy=starts[i].top-end.top;
        const frames=Array.from({length:21},(_,n)=>{
          const t=n/20,travel=1-t*t*(3-2*t),arc=Math.sin(Math.PI*t);
          return {transform:'translate('+dx*travel+'px,'+(dy*travel-27*arc*$('main').clientWidth/540)+'px) rotate('+(Math.sign(dx)*13*arc)+'deg)'};
        });
        el.animate(frames,{duration:250,delay:Math.min(35,i*11),fill:'backwards'});
      });
    }
  }
}
async function executeHint(){
  if(!allowBoardAction('hint'))return;
  const generation = ++hintGeneration;
  hintPending = true;
  $('#message').textContent = 'Checking a route to win. You can keep playing.';
  const result = await hints.request(state, level, {budgetMs: 900, proofPath: currentRow().path, preferStronger: true});
  if (generation !== hintGeneration || screen !== 'game') return;
  hintPending = false;
  if (result.key !== stateKey(state)) return;
  if (result.status === 'SOLVED') {
    if(!spendUse(account,run,'hint'))return;
    syncButtons();
    boosterFeedback('hint');
    checkpoint();
    const [src, j, dst] = result.move;
    hintGuide = {src, j, dst};
    selected = {i: src, j};
    updateSelection();
    guide();
    $('#message').textContent = '';
  } else if (result.status === 'ALREADY_WON') $('#message').textContent = 'Level complete!';
  else $('#message').textContent = 'Time ran out while checking this position. Try a move or use Undo.';
}
function executeBooster(id){
  if(id==='undo')executeUndo();
  else if(id==='hint')void executeHint();
  else if(id==='add-rope')executeAddRope();
}
$('#add-rope').onclick=executeAddRope;
$('#undo').onclick=executeUndo;
$('#hint').onclick=executeHint;
if(debugBypass)$('#export').onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(rows[ix], null, 2)], {type: 'application/json'}));
  link.download = `sort-color-puzzle-level-${rows[ix].level_id}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
};

function clearBoardEffects() {
  pendingPress = null;
  const activeDrag = drag;
  drag = null;
  cleanupDrag(activeDrag);
  cancelPraise();
  vfx.clear();
  cancelAllReturns();
  cancelAllReveals();
  selected = null;
  if (state) {
    updateSelection();
    if (screen==='game' && (tutorial.active || hintGuide || bagTip) && !busy) guide();
  }
  if (!busy) perfPhase('idle');
}
window.addEventListener('resize', () => {
  if (screen !== 'game' || !state) return;
  if (drag) clearBoardEffects();
  if (busy) updateFlowerStep($('#board'));
  else render();
});
window.addEventListener('blur', clearBoardEffects);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') clearBoardEffects();
});
if(debugBypass)$('#auto').onclick=async()=>{
  if(autoRunning){stopAuto();return;}
  if(busy||drag||screen!=='game'||winCommitted||document.querySelector('dialog[open]')||$('#tester-playback').hidden)return;
  const id=++autoId, current=level;
  autoRunning=true;$('#auto').textContent='Dừng';$('#auto').setAttribute('aria-pressed','true');
  try{
    const result=await hints.request(state,level,{budgetMs:2000,proofPath:currentRow().path,preferStronger:false});
    if(id!==autoId || current!==level)return;
    if(result.status!=='SOLVED'){render('No verified route found.');return;}
    if(tutorial.active){tutorial.active=false;resumeClock();checkpoint();render();}
    endAutoMeter=startAutoMeter();
    for(const [src,j,dst] of result.path){
      while(id===autoId && (occupiedByHarvest.has(src)||occupiedByHarvest.has(dst)))
        await new Promise(resolve=>setTimeout(resolve,50));
      if(id!==autoId||current!==level||winCommitted||screen!=='game')break;
      selected={i:src,j};updateSelection();await attempt(dst);
      if(!winCommitted)await new Promise(resolve=>setTimeout(resolve,230));
    }
  }finally{if(id===autoId)stopAuto();}
};
$('#game-panel').addEventListener('cancel',e=>{if(account.pendingChest)e.preventDefault();});
const bgmTracks={
  gameplay:new Audio('./assets/audio/bgm_gameplay.mp3'),
  classic:new Audio('./assets/audio/bgm_menu_classic.mp3'),
  christmas:new Audio('./assets/audio/bgm_menu_christmas.mp3'),
};
for(const track of Object.values(bgmTracks)){track.loop=true;track.preload='none';track.volume=.24;}
function preference(key){try{return localStorage.getItem('plush.'+key)!=='off';}catch{return true;}}
let musicOn=preference('music'),vibrationOn=preference('vibration'),interacted=false,homeMusicPage=0;
function desiredMusicKey(){
  if(screen==='game')return 'gameplay';
  if(screen==='home')return (homeMusicPage===1 || seasonalNow())?'christmas':'classic';
  return null;
}
function updateMusic(){
  const target=(!portalMuted&&musicOn&&interacted&&!document.hidden)?desiredMusicKey():null;
  for(const [key,track] of Object.entries(bgmTracks)){
    if(key===target){if(track.paused)track.play().catch(()=>{});}
    else if(!track.paused)track.pause();
  }
}
function switches(){
  for(const [id,on] of [['sound',soundOn],['music',musicOn],['vibration',vibrationOn]]){
    const b=$('#toggle-'+id);
    b.textContent=on?'On':'Off';b.setAttribute('aria-pressed',String(on));b.setAttribute('aria-label',id+' '+b.textContent);
    b.onclick=()=>{
      if(id==='sound'){soundOn=!on;sfx.setMuted(!soundOn||portalMuted);if(!soundOn)lastCall?.pause();}
      if(id==='music'){musicOn=!on;updateMusic();}
      if(id==='vibration'){vibrationOn=!on;if(vibrationOn)navigator.vibrate?.(18);}
      sound('sfx_click_button');
      try{localStorage.setItem('plush.'+id,on?'off':'on');}catch{}
      switches();
    };
  }
}
switches();
sfx.setMuted(!soundOn || portalMuted);
document.addEventListener('pointerdown',event=>{
  interacted=true;
  sfx.unlock();
  sfx.preload(CORE_SFX);
  if (event.target.closest?.('#play-campaign')) document.addEventListener('click',updateMusic,{once:true});
  else updateMusic();
},{once:true});
document.addEventListener('visibilitychange',updateMusic);
new MutationObserver(updateMusic).observe($('#flow-screen'),{attributes:true,attributeFilter:['hidden','class']});
for(const dialog of document.querySelectorAll('dialog')){
  new MutationObserver(()=>{
    if(document.querySelector('dialog[open]')){pauseClock();stopAuto();}
    else if(screen==='game'&&!winCommitted)resumeClock();
  }).observe(dialog,{attributes:true,attributeFilter:['open']});
}
if(debugBypass)$('#go-shop').onclick=()=>closePopup($('#settings'),()=>shop());
$('#settings').oncancel=e=>{e.preventDefault();closePopup($('#settings'));};
$('#settings').onsubmit=e=>{e.preventDefault();closePopup($('#settings'));};
$('#theme').value=['classic','holiday'].includes(sessionTheme)?sessionTheme:account.season;
if(debugBypass)$('#theme').onchange=e=>{
  account.season=e.target.value;sessionTheme=null;
  const url=new URL(location);url.searchParams.delete('season');window.history.replaceState(null,'',url);
  persist();if(screen==='home'){document.body.classList.toggle('holiday',seasonalNow());showHome();}
};
window.addEventListener('pagehide',()=>{if(screen==='game')checkpoint();});
const cheatClaw = isLocalHost && new URLSearchParams(location.search).get('cheat') === 'claw';
if (cheatClaw) {
  account.classic = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  account.tokens = Math.max(account.tokens || 0, 15);
  persist();
}
const nextLevel = nextUncompleted(progress);
if (cheatClaw) {
  showHome();
  openClaw();
} else if (account.pendingChest) claimChest();
else if (requestedLevel && (!releaseBuild || isLocalHost)) {
  screen='game';
  ui.game();
  load(savedRun?.id === ix + 1 ? savedRun : null);
} else {
  openCampaign(nextLevel);
}

const holdSplash = new URLSearchParams(location.search).has('splash');
// Pre-warm Spine cat runtime behind the splash while enforcing a minimum 2s reading window.
import('./cafe/cats.js').catch(() => {});
const splashDone = new Promise(resolve => {
  if (holdSplash) { resolve(); return; }
  const startedAt = typeof window.__splashStartedAt === 'number' ? window.__splashStartedAt : 0;
  const minTimer = new Promise(r => setTimeout(r, Math.max(0, 2000 - (performance.now() - startedAt))));
  Promise.all([minTimer, activeLevelLoadPromise]).then(() => {
    window.__setSplashProgress?.(100);
    const splashEl = document.querySelector('#splash');
    setTimeout(() => {
      if (splashEl) {
        splashEl.classList.add('splash-exit');
        setTimeout(() => splashEl.remove(), 280);
      }
      resolve();
    }, 140);
  });
});
portalReady.then(async game => {
  if (!game) return;
  await splashDone;
  game.loadingStop();
  if (sdk?.data && typeof sdk.data.getItem === 'function' && typeof sdk.data.setItem === 'function') {
    cloudDataApi = sdk.data;
    try {
      const raw = sdk.data.getItem(PLAYER_KEY);
      if (raw) {
        const cloud = JSON.parse(raw);
        if (cloud?.account && cloud.progress) {
          const cloudProgress = sanitizeProgress(cloud.progress, rows.length, targetCounts);
          const localCount = Object.keys(progress.completed || {}).length;
          const cloudCount = Object.keys(cloudProgress.completed || {}).length;
          if (cloudCount > localCount) {
            progress = cloudProgress;
            account = {...newAccount(900), ...cloud.account, stock: {...newAccount(900).stock, ...cloud.account.stock}};
            savedRun = cloud.run ?? null;
            persist();
            if (screen === 'home') showHome();
          }
        }
      }
    } catch {}
  }
  function applySettings(settings) {
    portalMuted = settings.muteAudio === true;
    sfx.setMuted(!soundOn || portalMuted);
    if (portalMuted) lastCall?.pause();
    updateMusic();
  }
  applySettings(game.settings);
  game.addSettingsChangeListener(applySettings);
  const board = $('main');
  let playing = false;
  function syncPlayback() {
    const active = !document.hidden && !board.hidden && !board.inert && !$('dialog[open]');
    if (active === playing) return;
    playing = active;
    if (active) game.gameplayStart();
    else game.gameplayStop();
  }
  const observer = new MutationObserver(syncPlayback);
  observer.observe(board, {attributes: true, attributeFilter: ['hidden', 'inert']});
  for (const dialog of document.querySelectorAll('dialog')) {
    observer.observe(dialog, {attributes: true, attributeFilter: ['open']});
  }
  document.addEventListener('visibilitychange', syncPlayback);
  syncPlayback();
}).catch(error => console.warn('CrazyGames lifecycle:', error));
