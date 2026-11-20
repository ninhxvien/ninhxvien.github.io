import {cafeColor,portrait,catMarkup,preloadBoardCats,dressColumn,jumpIntoBed,hopToSill,hopToPerches} from './cafe/board.js';
import {createRopeMotion} from './rope-motion.js';
import {openPanel,closePopup,element,art,hero,rewardIcons,dailyGift,badgesFor,badgeGrid} from './popup-ui.js';
import {resolveDropTarget,headFromGrip,capturedSpriteRect} from './drop-target.js';
import {createHintClient,stateKey} from './hint-client.js';
import {animateReturn,cancelReturn,cancelAllReturns,movingFlower,paintMovingFlower} from './return-animation.js';
import {poseFromRect} from './drop-geometry.js';
import {createFlowUI} from './flow-ui.js';
import {sanitizeProgress,serializeProgress,completeLevel,nextUncompleted,newTutorial,restoreTutorial,expectedTutorialMove,tutorialAllowsGrab,tutorialAllowsMove,advanceTutorial} from './flow-state.js';
import {playSparkles,animateReveal,animateRopeClap,animateCoinReward,
  cancelReveal,cancelAllReveals,reducedMotion} from './animation.js';
import {measuredRender,perfPhase} from './perf.js';
import {parseLevel,makePlayState,canAddRope,addParkingRope,remainingLock,legalMoves,move,moveInfo,connectionBlocked,isWin,isFrozen,isHidden,trueType,isLocked} from './rules.js';
import {advanceDragChain} from './drag-chain.js';
import {showClaw} from './claw-machine.js';
import {boosters,newAccount,grantGift,grantShopGift,mergeShopGifts,shopBooster,shopCoins,gifts,localDay,buyBooster,usesLeft,spendUse,winAccount,bonusTarget,restoreBoard,holidayActive,refreshLives,loseLife,refillLives,ropeClap} from './player.js';
import {modern,setBoardSkin} from './plush-art.js';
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
const [rows,specialBank]=await Promise.all([
  fetch('./data/unity-campaign.json').then(response=>response.json()),
  fetch('./data/special-bank.json').then(response=>response.json()),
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
let busy=false,flowerStep=60,layoutCapacity=1;const hints=createHintClient();let hintGeneration=0,hintPending=false;function cancelHints(){hintGeneration++;hintPending=false;hints.cancel();}
const audioPool = new Map();
let lastCushionPat=-Infinity;
const ropeMotion=createRopeMotion($('#board'),reducedMotion);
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
function createVoice(name) {
  const audio = new Audio('./assets/audio/sfx/' + name + '.mp3');
  audio.preload = 'auto';
  audio.volume = .35;
  audio.preservesPitch = false;
  return audio;
}
function sound(name, pitch = 1, gain = 1) {
  if (!soundOn || portalMuted) return;
  if (!audioPool.has(name)) audioPool.set(name, []);
  const voices = audioPool.get(name);
  const idle = voices.findIndex(audio => audio.paused || audio.ended);
  let voice;
  if (idle >= 0) voice = voices.splice(idle, 1)[0];
  else voice = voices.length < 3 ? createVoice(name) : voices.shift();
  voices.push(voice);
  voice.volume=Math.min(1,.35*gain);
  voice.playbackRate = pitch;
  voice.currentTime = 0;
  voice.play().catch(() => {});
  return voice;
}
// Voice IDs follow Cutie-Sort-H5's cat catalog. Black shares blue's call and orange shares red's.
const catCalls={blue:'01',red:'02',purple:'03',pink:'04',green:'05',yellow:'06',brown:'07',lightblue:'08',black:'01',orange:'02'};
let lastCall, lastCallAt=-Infinity;
function meow(type,gain=1) {
  if (!soundOn || document.hidden || isHidden(type)) return;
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
function syncShopGift(){
  try { mergeShopGifts(account,JSON.parse(localStorage.getItem(PLAYER_KEY))?.account); } catch {}
}
function persist(){
  syncShopGift();
  try { localStorage.setItem(PLAYER_KEY,JSON.stringify({progress,account,run:savedRun})); } catch {}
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
  document.title='Meow Café · '+(run.special?'Challenger':'Level '+(ix+1));
  void import('./cafe/cats.js').then(module=>module.wakeCats()).catch(reportEffect);
  const seasonal=run?.seasonal ?? seasonalNow();
  setBoardSkin(seasonal ? (run?.mascots ? 'mascot' : 'costume') : 'classic');
  document.body.classList.toggle('holiday',seasonal);
}
function syncButtons(){
  for (const [id, spec] of Object.entries(boosters)) {
    const button=$('#'+id);
    const locked=ix+1<spec.unlock;
    const badge=button.querySelector('b'), count=locked?'🔒':String(usesLeft(account,run,id));
    const title=locked?'Unlocks at level '+spec.unlock:spec.label;
    if (badge.textContent!==count) badge.textContent=count;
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
      if(buyBooster(account,id)){persist();refreshScreen();}
    }},
    ...(account.coins<b.price?[{label:'Free gift',tone:'gold',act:shop}]:[])
  ],{kind:'booster'});
}
function lifePanel(){
  refreshLives(account);
  const unlimited=account.unlimitedUntil>Date.now(),full=account.lives===5,cost=(5-account.lives)*100;
  const note=unlimited?'Unlimited lives · '+Math.ceil((account.unlimitedUntil-Date.now())/60000)+' min':
    full?'Your lives are full.':'Next life in '+Math.max(1,Math.ceil((account.regenAt-Date.now())/60000))+' min';
  openPanel('Refill Lives',hero(unlimited?'shop_unlimited_heart':'shop_heart',note,unlimited?'∞':account.lives+'/5'),
    unlimited||full?[{label:'Done'}]:[
      {label:'Refill all',coins:cost,disabled:account.coins<cost,act:()=>{refillLives(account);persist();refreshScreen();}}
    ],{kind:'lives'});
}
function openClaw(){showClaw(account,persist,openPanel,refreshScreen,sound);}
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
  const waitForChest=!reducedMotion();
  const panel=openPanel('Special complete!',body,[{label:'Claim',disabled:waitForChest,act:()=>{
    if(!account.pendingChest)return;
    for(const [id,n] of Object.entries(reward)) {if(id==='coins')account.coins+=n;else account.stock[id]+=n;}
    account.pendingChest=null;account.specialClears++;account.specialAfter=0;persist();sound('bonus_coin_chime');showHome();
  }}],{kind:'chest',locked:true});
  if(waitForChest){
    const claim=panel.querySelector('.panel-actions button');
    setTimeout(()=>{if(claim.isConnected){claim.disabled=false;claim.focus({preventScroll:true});}},1180);
  }
}
function gift(){
  const claimed=account.lastGift===localDay(),current=claimed?(account.giftDay+gifts.length-1)%gifts.length:account.giftDay;
  openPanel('Daily Gift',dailyGift(current,claimed),[{label:claimed?'Come back tomorrow':'Claim',
    disabled:claimed,act:()=>{if(grantGift(account)){sound('bonus_coin_chime');persist();refreshScreen();}gift();}}],{kind:'gift'});
}
function confirmExit(restart=false){
  const unlimited=account.unlimitedUntil>Date.now();
  openPanel(restart?'Restart this level?':'Leave this level?',
    hero('shop_heart',unlimited?'Unlimited lives are active.':'You’ll lose 1 life.'),[
    {label:'Keep Playing'},{label:restart?'Restart':'Go Home',tone:'gold',act:()=>{
      if(restart)restartBoard();
      else{loseLife(account);checkpoint();showHome();}
    }}],{kind:'confirm'});
}
function restartBoard(){
  loseLife(account);savedRun=null;persist();
  if(account.lives||account.unlimitedUntil>Date.now()){load();boosterFeedback('reset');}
  else{screen='home';showHome();lifePanel();}
}
function returnFromGame(){if(screen==='game'&&!winCommitted)confirmExit();else showHome();}
function showStuckBoard(){
  if(screen!=='game'||!moves||busy||occupiedByHarvest.size||winCommitted||isWin(state,level)||document.querySelector('dialog[open]')||legalMoves(state).length)return;
  const retry=()=>openPanel('Try again?',hero('shop_heart','Start this level again.','Level '+(ix+1)),[
    {label:'Restart',act:restartBoard},
    {label:'Go Home',tone:'gold',act:()=>{loseLife(account);savedRun=null;persist();screen='home';showHome();}}
  ],{kind:'retry',onDismiss:()=>render()});
  const canExpand=canAddRope(state,level);
  const body=hero('shop_hero_medium_bundle',canExpand?'Add a rope or try this level again.':'Try this level again.');
  const peek=element('button','peek-board','Hold to view the board');
  body.append(peek);
  const panel=openPanel('No moves left',body,[
    ...(canExpand?[{label:'Add Rope',coins:450,disabled:account.coins<450,act:()=>{
      if(account.coins>=450 && addParkingRope(state,level,history)){
        account.coins-=450;run.addedAt=moves;run.withoutEmpty=0;checkpoint();render();
      }
    }}]:[]),
    {label:'Try again',tone:'gold',act:retry}
  ],{kind:'revive',onDismiss:()=>render()});
  const endPeek=()=>panel.classList.remove('peeking');
  peek.onpointerdown=e=>{peek.setPointerCapture(e.pointerId);panel.classList.add('peeking');};
  peek.onpointerup=peek.onpointercancel=peek.onlostpointercapture=endPeek;
  peek.onkeydown=e=>{if(e.key===' '){e.preventDefault();panel.classList.add('peeking');}};
  peek.onkeyup=peek.onblur=endPeek;
}
function showSettings(){
  const playing=screen==='game',panel=$('#settings');
  $('#settings-title').textContent=playing?'Paused':'Settings';
  $('.pause-navigation').hidden=!playing;$('#resume-settings').textContent=playing?'Resume':'Done';
  panel.querySelector('details').open=false;panel.showModal();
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
  cancelHarvests();stopAuto();
  if(screen==='game' && moves)checkpoint();
  cancelHints();clearBoardEffects();homeRoute();pauseClock();screen='home';document.body.classList.remove('meow-cafe');document.body.classList.add('cafe-home');document.title='Meow Café';refreshLives(account);
  document.body.classList.toggle('holiday',seasonalNow());
  const badges=badgesFor(account,seasonalNow());
  const badge=badges.find(item=>item.name===account.pendingBadges?.[0]);
  const reveal=badge?null:account.shelfReveal;
  ui.home({account,shop,gift,life:lifePanel,claw:openClaw,settings:showSettings,coins:account.coins,
    badges:()=>openPanel('Badges',badgeGrid(badges),[],{kind:'badges'}),earned:badges.filter(b=>b.owned).length,
    next:nextUncompleted(progress)||rows.length,canResume:!!savedRun,reveal});
  if(reveal){delete account.shelfReveal;persist();}
  if(badge && !document.querySelector('dialog[open]')){
    openPanel(badge.name,hero(badge.art,'A new badge for your collection!'),[{label:'Continue',act:()=>{
      account.pendingBadges.shift();persist();showHome();
    }}],{kind:'badge',locked:true});
  }
}
function openCampaign(next) {
  refreshLives(account);
  if (next > 0 && next < 5 && (account.lives > 0 || account.unlimitedUntil > Date.now())) {
    startLevel(next);
  } else {
    showHome();
  }
}
function startLevel(id){refreshLives(account);if(account.lives===0 && account.unlimitedUntil<=Date.now()){lifePanel();return;}if(account.pendingChest){claimChest();return;}screen='game';ui.game();ix=id-1;load(savedRun?.id===id?savedRun:null);}
const ui=createFlowUI({sound,settings:showSettings,start:startLevel,home:returnFromGame,resume:()=>startLevel(savedRun?.id??ix+1),skipTutorial:()=>{tutorial.active=false;resumeClock();checkpoint();render()}});
const guideHand = new Image();
guideHand.className = 'guide-hand';
guideHand.alt = '';
guideHand.hidden = true;
document.querySelector('main').append(guideHand);
function guide() {
  const step = expectedTutorialMove(tutorial);
  document.querySelectorAll('.tutorial-source,.tutorial-dest').forEach(n=>n.classList.remove('tutorial-source','tutorial-dest'));
  guideHand.hidden = true;
  if (step) {
    const source = flowersIn(step.src)[step.j];
    const target = document.querySelector(`[data-column="${step.dst}"]`);
    source?.classList.add('tutorial-source');
    target?.classList.add('tutorial-dest');
    $('#message').textContent = ['Drag yellow onto yellow.','Drag the two red cats to the red basket.'][tutorial.step];
    const knot = flowersIn(step.dst).at(-1) ?? target?.querySelector('.empty-knot');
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
  ui.hud(account.coins,!!step,busy);
  syncButtons();
}
async function finishRun() {
  if (winCommitted) return;
  winCommitted = true;
  const measuredRun=autoRunning;
  if (autoRunning) stopAuto();
  const autoFps=measuredRun?$('#auto-fps').textContent:'';
  pauseClock();
  if(run.special){
    const roll=Math.floor(Math.random()*100);
    account.pendingChest=roll<40?{coins:300,undo:1,hint:1}:roll<60?{'add-rope':1}:{undo:2,hint:1};
    savedRun=null;persist();claimChest();return;
  }
  const priorHoliday=account.holiday.length,priorClassic=account.classic.length;
  const award = completeLevel(progress, ix + 1, state.cups.length);
  if(award.firstCompletion && ix+1>=specialBank.firstAnchor && (ix+1-specialBank.firstAnchor)%specialBank.interval===0) account.specialAfter=ix+1;
  progress = award.progress;
  const rewardTier=(ix+1)%15===0?'SuperHard':ix+1>5&&(ix+1)%5===0?'Hard':'Normal';
  const payout=award.firstCompletion ? winAccount(account,state.cups,rewardTier,run.seasonal,
    run.bonus && state.cups.includes(run.bonus.color) ? run.bonus.coins+10*state.done : 0) : 0;
  const newToys=account.classic.slice(priorClassic);
  account.pendingBadges??=[];
  if(newToys.length || account.holiday.length>priorHoliday)
    account.shelfReveal={classic:newToys,holiday:account.holiday.slice(priorHoliday)};
  if(priorClassic<10 && account.classic.length===10)account.pendingBadges.push('Classic Collector');
  if(priorHoliday<10 && account.holiday.length===10)account.pendingBadges.push('Christmas 2026');
  savedRun=null;
  persist();
  if(payout && run.bonus && state.cups.includes(run.bonus.color))sound('pig_crack');
  if (payout) {
    await animateCoinReward($('#progress').getBoundingClientRect(), $('#coin-count').getBoundingClientRect()).catch(reportEffect);
  }
  ui.hud(account.coins, false, true);
  homeRoute();
  screen = 'result';
  ui.result({id: ix + 1, autoFps, coins: account.coins, award: payout,
    restingCat:state.cups.at(-1),toys:newToys,mascot:account.holiday.length>priorHoliday?account.holiday.at(-1):null,
    continueHome:()=>{
      if(award.nextLevel){openCampaign(award.nextLevel);return;}
      openPanel('All levels cleared!',hero('shop_win_hero','You have completed every level.'),
        [{label:'Continue',act:showHome}],{onDismiss:showHome});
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
  return art + catMarkup(color) + (bonus ? '<span class="cafe-coin" aria-label="Bonus coin"></span>' : '') +
    (isFrozen(type) ? '<span class="badge" aria-label="Frozen">❄</span>' : '');
}
function gameToy(type) {
  return isHidden(type) ? './cafe/art/mystery.png' : portrait(trueType(type));
}
let drag = null;
let suppressClick = false;
const DRAG_THRESHOLD = 8;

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

function dropTarget(head, pointer, src, j) {
  const nodes = [...$('#board').querySelectorAll('.column')];
  const geometry = nodes.map(node => {
    const box = node.getBoundingClientRect();
    const rope = node.querySelector('.rope').getBoundingClientRect();
    const id = +node.dataset.column;
    return {id, row: node.offsetTop, x: box.left + box.width / 2, width: box.width,
      fruitDiameter: Math.min(77, rope.width, flowerStep) * 1.35, top: box.top,
      hangTop: rope.top, bottom: rope.bottom + flowerStep, legal: canDrop(src,j,id), empty: state.cols[id].length === 0};
  });
  for (const column of geometry) {
    const row = geometry.filter(other => other !== column && other.row === column.row);
    if (row.length) column.width = Math.min(...row.map(other => Math.abs(other.x - column.x)));
  }
  const twoRows = geometry.some(c => c.row !== geometry[0].row);
  const pick=point=>resolveDropTarget({...point,source:src,columns:geometry,
    slack:70*Math.min($('#board').clientWidth,578)/578,twoRows});
  const target=pick(head);
  if (target>=0 && canDrop(src,j,target)) return target;
  const touched=pick(pointer);
  return touched>=0 && canDrop(src,j,touched) ? touched : target;
}

function flowersIn(i) {
  return [...document.querySelectorAll(`#board [data-column="${i}"] button.flower`)];
}

function returnDragged(i, j, shapes) {
  selected = null;
  updateSelection();
  if(reducedMotion()){
    discardShapes(shapes);
    if(shapes?.length)sound('land',.9,.6);
  }else if(shapes?.length){
    const epoch=boardEpoch;
    animateReturn(flowersIn(i).slice(j),shapes).then(landed=>{
      if(landed&&epoch===boardEpoch&&screen==='game'){
        ropeMotion.land(i,i,j,shapes.length,.55);sound('land',.9,.6);
      }
    }).catch(reportEffect);
  }
  if (tutorial.active) guide();
  perfPhase('idle');
}

function discardShapes(shapes) {
  shapes?.forEach(shape => shape.sprite?.dispose());
}

function cleanupDrag(d, keepSprites = false) {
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

function previewDrop(d) {
  const pointer={x:d.x+d.dx,y:d.y+d.dy};
  const dst=dropTarget(headFromGrip(pointer,d.grip),pointer,d.i,d.j);
  const node=dst>=0 && dst!==d.i ? $('#board [data-column="'+dst+'"]') : null;
  if (d.hoverColumn!==node) {
    d.hoverColumn?.classList.remove('drag-valid','drag-invalid');
    d.hoverColumn=node;
  }
  d.greenAt = null;
  if (!node) {clearDropAlert();return;}
  const valid=canDrop(d.i,d.j,dst);
  if (valid) d.greenAt = pointer;
  node.classList.toggle('drag-valid',valid);
  node.classList.toggle('drag-invalid',!valid);
  if (valid) clearDropAlert();
  else showDropAlert(dropRefusal(d.i,d.j,dst));
}

function startDrag(d) {
  $('#board').setPointerCapture(d.pointerId);
  perfPhase('drag');
  if (selected) {selected=null;updateSelection();}
  if (!tutorial.active) $('#message').textContent='';
  meow(state.cols[d.i][d.j]);
  const origins = flowersIn(d.i).slice(d.j);
  ropeMotion.release(d.i,origins.length);
  const rects = origins.map((el, k) => {
    const {width, height} = intrinsicSize(el);
    return capturedSpriteRect(d, d.grip, k, d.gap, width, height);
  });
  d.ghosts = origins.map((original, k) => {
    const pose = poseFromRect(rects[k]);
    const sprite = movingFlower(original, pose, k === 0);
    if (sprite.rig) sprite.rig.dataset.pose=d.dx<0?'flyLeft':'flyRight';
    const ghost = {sprite, pose, homeX: pose.centerX, homeY: pose.centerY, x: 0, y:0, vx: 0, vy:0, shownVx:0, shownVy:0, rotation: 0};
    drawDragged(ghost,k?0:d.dx,k?0:d.dy);
    return ghost;
  });
  let last = performance.now();
  const soft = reducedMotion();
  function step(now) {
    if (drag !== d) return;
    const dt = Math.max(0, Math.min(.04, (now - last) / 1000));
    last = now;
    if (d.previewDirty) {previewDrop(d);d.previewDirty=false;}
    const ghosts = d.ghosts;
    advanceDragChain(ghosts,d.dx,d.dy,d.gap,dt,soft);
    const rotationBlend = 1 - Math.exp(-12 * dt);
    const swayTime = now / 1000 * 2.1;
    const sway = i => d.gap * .02 * i / Math.max(1, ghosts.length - 1) * Math.sin(swayTime + i * 1.1);
    for (let i = 0; i < ghosts.length; i++) {
      const g = ghosts[i];
      const x = soft ? d.dx : g.x + sway(i);
      const lean = i ? x - ghosts[i - 1].shownX : ((ghosts[1]?.x ?? x) + sway(ghosts.length > 1 ? 1 : 0) - x) * .45;
      const tilt = soft ? 0 : Math.max(-.35, Math.min(.35, -Math.atan2(lean, d.gap) * .8));
      g.rotation += (tilt - g.rotation) * rotationBlend;
      if (dt>0) {
        const follow=1-Math.exp(-24*dt);
        g.shownVx+=((x-g.shownX)/dt-g.shownVx)*follow;
        g.shownVy+=((g.y-g.shownY)/dt-g.shownVy)*follow;
        const scale=soft?1:i?1.03:1.08;
        g.pose.scale+=(scale-g.pose.scale)*follow;
      }
      drawDragged(g, x, g.y);
    }
    requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

document.addEventListener('pointermove', event => {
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
  const d = drag;
  if (!d || event.pointerId !== d.pointerId) return;
  const {clientX: x, clientY: y} = event;
  // Keep the last painted green lane through finger lift jitter. Recheck the lane
  // identity and its rules because another basket may finish during this drag.
  const painted = d.hoverColumn;
  const nearGreen = d.greenAt && Math.hypot(x-d.greenAt.x,y-d.greenAt.y) <= Math.min(16, d.gap * .32);
  const greenId = painted && Number(painted.dataset.column);
  const keepGreen = nearGreen && painted?.isConnected && canDrop(d.i,d.j,greenId);
  const dragged = !!d.ghosts || Math.hypot(x - d.x, y - d.y) > DRAG_THRESHOLD;
  const shapes = dragged ? releasedShapes(d, event.timeStamp) ?? flowersIn(d.i).slice(d.j).map((flower, i) => {
    const head = headFromGrip({x, y}, d.grip);
    return {...intrinsicSize(flower), centerX: head.x, centerY: head.y + i * d.gap, scale: i ? 1.08 : 1.3, rotation: 0};
  }) : null;
  drag = null;
  cleanupDrag(d, dragged);
  if (!dragged) return;
  suppressClick = true;
  setTimeout(() => { suppressClick = false; }, 0);
  const target = keepGreen ? greenId : dropTarget(headFromGrip({x, y}, d.grip), {x,y}, d.i, d.j);
  if (target < 0) returnDragged(d.i, d.j, shapes);
  else {
    selected = {i: d.i, j: d.j};
    void attempt(target, shapes);
  }
});

function cancelPointer(event) {
  const d = drag;
  if (!d || event.pointerId !== d.pointerId) return;
  const shapes = releasedShapes(d, Infinity);
  drag = null;
  cleanupDrag(d, !!shapes);
  returnDragged(d.i, d.j, shapes);
}
document.addEventListener('pointercancel', cancelPointer);
document.addEventListener('lostpointercapture', event => {
  if (event.target === $('#board') || !$('#board').hasPointerCapture(event.pointerId)) cancelPointer(event);
});
function updateSelection(){
  const targets=new Set(selected?legalMoves(state).filter(m=>m.src===selected.i&&m.j===selected.j).map(m=>m.dst):[]);
  for (const column of document.querySelectorAll('.column')) {
    const i=Number(column.dataset.column);
    column.classList.toggle('target',targets.has(i) && tutorialAllowsMove(tutorial,selected.i,selected.j,i) && !occupiedByHarvest.has(i));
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

function load(saved = null) {
  clearBoosterNotice();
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
  if(ix===0&&!account.firstLifeGrant){account.firstLifeGrant=true;account.unlimitedUntil=Date.now()+1800000;persist();}
  run = {id:ix+1,special,introShown:false,hardShown:false,claps:[],withoutEmpty:0,addedAt:-1,trialUsed:false,seasonal:seasonalNow(),mascots:account.classic.length===10,bonus:special?null:bonusTarget(level,Math.random,specialBank.bonusMode)};
  const restored=saved && restoreBoard(row,saved);
  if (restored) {
    state=restored.state;history=restored.history;moves=history.length;
    for (const key of Object.keys(run)) if (key in saved) run[key]=saved[key];
    if(sessionTheme==='classic' || sessionTheme==='holiday')run.seasonal=seasonalNow();
    elapsed=Number.isFinite(saved.elapsed)?Math.max(0,saved.elapsed):0;
    tutorial = restoreTutorial(tutorial, saved.tutorial);
  }
  $('#tester-playback').hidden=!!run.special || !debugBypass;
  $('#auto-fps').textContent='';
  latchSkin();
  setBusy(false);
  resumeClock();
  window.scrollTo({top: 0});
  $('#levels').value = ix;
  const url = new URL(location);
  url.searchParams.set('level', ix + 1);
  window.history.replaceState(null, '', url);
  render();
  preloadBoardCats($('#board'));
  if (screen==='game' && !debugBypass) queueMicrotask(()=>{if(screen==='game')showLesson();});
}

function showLesson(){
  const lessons=[];
  if(run.special&&!run.introShown){
    run.introShown=true;checkpoint();
    openPanel('Special challenge',hero('plush_chest_closed','Fill every basket to open the chest.'),[{label:'Play',act:showLesson}],{kind:'challenge',onDismiss:showLesson});return;
  }
  if(/hard/i.test(rows[ix].difficulty_type)&&!run.hardShown&&!run.special&&!run.bonus){
    run.hardShown=true;checkpoint();
    openPanel(rows[ix].difficulty_type+' Level',hero('lock','Match each cat to its bed.'),[{label:'Play',act:showLesson}],{kind:'hard',onDismiss:showLesson});return;
  }
  for (const [id,b] of Object.entries(boosters)) if(b.unlock===ix+1) lessons.push([id,b.label,{
    undo:'Take back your last move.',hint:'See a safe move toward a solution.','add-rope':'Hang one more empty rope on the board.'
  }[id]+' Your first use here is free.',modern('icon_'+b.icon)]);
  if(state.tunnels?.some(q=>q?.length)) lessons.push(['tunnel','Cat Tunnel','Move cats off this rope. More come out until the tunnel is empty.',modern('tunnel_spool')]);
  if(state.locks.some(l=>l.condition)) lessons.push(['lock','Locked Rope','Collect the number or color of beds shown to unlock this rope.',modern('rope_cover')]);
  const next=lessons.find(l=>!account.lessons.includes(l[0]));
  if(next) {
    const block=document.createElement('div'), img=new Image(); img.src=next[3]; img.alt='';
    block.append(img,document.createTextNode(next[2]));
    block.className='lesson-content';
    account.lessons.push(next[0]);persist();openPanel(next[1],block,[{label:'Got it',act:showLesson}],{kind:'lesson',onDismiss:showLesson});return;
  }
  if(!account.lessons.includes('bag')){
    let best=null;
    state.cols.forEach((col,i)=>{if(isLocked(state,i))return; for(let j=col.length-2;j>=0;j--){
      if(col[j]>=1000){const n=col.length-j-1;if(!best||n<best.n)best={i,j:j+1,n};break;}
    }});
    if(best){$('#message').textContent='Move the cats below a mystery cat to reveal its color.';
      flowersIn(best.i)[best.j]?.classList.add('tutorial-source');}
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

function wireFlower(flower, i, j) {
  flower.addEventListener('pointerdown', event => {
    if(autoRunning)stopAuto();
    if (drag || busy || occupiedByHarvest.has(i) || screen !== 'game' || isLocked(state, i) || !event.isPrimary || event.button !== 0) return;
    if (!tutorialAllowsGrab(tutorial, i, j)) return guide();
    clearDropAlert();
    guideHand.hidden=true;
    for (const element of flowersIn(i).slice(j)) {
      cancelReturn(element);
      cancelReveal(element);
      element.getAnimations().forEach(animation => animation.cancel());
    }
    // A collection can replace a flower node while a different rope is held.
    // Capture drags on the persistent board only after crossing the threshold,
    // leaving ordinary taps (and their click targets) untouched.
    const rect = flower.getBoundingClientRect();
    drag = {i, j, pointerId: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0,
      sampleAt: event.timeStamp, vx: 0, vy: 0,
      gap: flowerStep, grip: {x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2}};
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
    if (isLocked(state,i) || !tutorialAllowsGrab(tutorial, i, j)) return guide();
    selected = selected?.i === i && selected.j === j ? null : {i, j};
    if (selected) meow(state.cols[i][j]);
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
  column.innerHTML = `<div class="pot art" role="img" aria-label="${tunnel?'Cat tunnel':pot<0?'Waiting basket':cafeColor(pot)+' cat bed'}">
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
  const lanes = Math.max(6,state.cols.filter((_,i)=>!state.gone[i]||occupiedByHarvest.has(i)).length);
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
  $('#stage-name').textContent = 'Level ' + (ix + 1);
  $('#difficulty').textContent = run.special ? 'Challenger' : run.bonus ? 'Bonus' : rows[ix].difficulty_type;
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
  board.style.gridTemplateColumns = count ? 'repeat('+count+', '+(100/Math.max(count,6))+'%)' : '';
  for (const [i, node] of oldNodes) {
    if ((state.gone[i] && !occupiedByHarvest.has(i)) || i >= state.cols.length) {
      cancelColumnEffects(node);
      node.remove();
    }
  }

  state.cols.forEach((types, i) => {
    if (state.gone[i] || occupiedByHarvest.has(i)) return;
    const signature = JSON.stringify([types, state.jars[i], state.caps[i], run.seasonal, run.mascots, run.bonus?.color, state.locks[i], remainingLock(state, i), state.tunnels?.[i]?.length]);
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
  if (!reducedMotion()) {
    const boardEdge = board.getBoundingClientRect().right;
    const columns = [...board.querySelectorAll('.column')];
    for (const column of columns) column.getAnimations().filter(animation => animation.id==='lane-shift').forEach(animation => animation.cancel());
    const shifts = columns.flatMap(column => {
      const i = +column.dataset.column;
      const old = oldRects.get(i);
      if (!old) return [];
      const next = column.getBoundingClientRect();
      const fromX = collected.has(i) ? boardEdge + next.width * .2 : old.left;
      const dx = fromX - next.left, dy = old.top - next.top;
      if (Math.hypot(dx, dy) < 1) return [];
      const delay = collections.length ? Math.min(90, Math.min(...collections.map(beat =>
        Math.abs(beat.potRect.left + beat.potRect.width / 2 - (old.left + old.width / 2)))) / Math.max(1, old.width) * 26) : 0;
      return [{column, dx, dy, delay}];
    });
    for (const {column, dx, dy, delay} of shifts) {
      column.animate([{transform: `translate(${dx}px, ${dy}px)`}, {transform: 'translate(0, 0)'}],
        {id:'lane-shift', duration: 320, delay, fill: 'backwards', easing: 'cubic-bezier(.215,.61,.355,1)'});
    }
  }
  const row = currentRow();
  if(debugBypass)$('#info').textContent = `Level ${row.level_id} · Capacity ${level.capacity}\nGoal: ${level.groups_total} collections · ${row.raw.incoming.length} queued ropes\n${legalMoves(state).length} legal moves`;
  updateSelection();
  if (quota) guide();
  if (drag?.ghosts) previewDrop(drag);
}

function startDrop(selection, dst, shapes) {
  const rope = document.querySelector(`#board [data-column="${dst}"] .rope`);
  if (!rope || reducedMotion()) {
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
    const fade=reducedMotion() ? null : outgoing.animate([{opacity:1},{opacity:0}],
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
          playSparkles(cat,'sill');
          sound('cat_sill_pat');
        }
      });
    } finally {
      if (!beat.keepLane) column.classList.add('cafe-vacated');
      fade?.cancel();
    }
  },reducedMotion(),alive)).catch(reportEffect).finally(async ()=>{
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
    returnDragged(selection.i, selection.j, shapes);
    showDropAlert(dropRefusal(selection.i,selection.j,dst));
    dropAlertTimer=setTimeout(clearDropAlert,2400);
    if (!reducedMotion()) document.querySelector(`#board [data-column="${dst}"] .rope`)
      ?.animate([{backgroundColor: '#e86e894d'}, {backgroundColor: 'transparent'}], {duration: 380});
    sound('merge_reject');
    return;
  }

  history.push({state: before, moves, tutorial: clone(tutorial),withoutEmpty:run.withoutEmpty,action:[selection.i,selection.j,dst]});
  if (result.revealed.length && !account.lessons.includes('bag')) account.lessons.push('bag');
  const clap = ropeClap(run,before,state,selection.i,selection.j,dst,autoRunning) && !isWin(state,level);
  moves++;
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
  sound('juice_move', (500 + (trueType(result.head) % 8) * 44) / 500);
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
    if(unlockPending&&!result.deposits.length)sound('unlock');
    if (result.deposits.length) {
      // Later deposits on the same lane belong to its refill, not the rigs on the old rope.
      for (const beat of collections) {
        if (!beat.captureRigs) continue;
        const seated=flowersIn(beat.col).map(f=>f.querySelector('cafe-cat'));
        beat.rigs=beat.col===dst ? seated.concat(drop?.rigs ?? []) : seated.slice(0,beat.q);
      }
      if(unlockPending)sound('unlock');
    }else sound('land',Math.max(.84,1.08-.06*result.k),Math.min(1.3,.85+.12*result.k));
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
      await Promise.all([...occupiedByHarvest.values()].map(lane=>lane.tail));
      if (!alive()) return;
      render();
      await finishRun();
    }
    setBusy(false);
    if(screen==='game')guide();
  }

  perfPhase('columns');
  setTimeout(() => { if (!busy && !drag) perfPhase('idle'); }, 420);
  if (winCommitted) return;
  if (!reducedMotion() && before.tunnels?.[selection.i]) {
    animateTunnelFeed(selection.i,before.tunnels[selection.i].length,state.tunnels[selection.i]);
  }
  if (!reducedMotion() && !result.deposits.some(d=>d.col===dst)) {
    ropeMotion.land(dst,selection.i,before.cols[dst].length,result.k);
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
  if(reducedMotion())return;
  const [size,turn,lift]={undo:[.10,26,2],hint:[.14,-8,4],'add-rope':[.11,8,7],reset:[.07,-360,0]}[id];
  const icon=$('#'+id+' img'),duration=id==='reset'?350:290;
  const frames=Array.from({length:22},(_,i)=>{
    const t=i/21,bounce=Math.sin(Math.PI*Math.min(1,t*duration/290));
    const angle=id==='reset'?turn*(1-(1-t)**2):turn*bounce;
    return {transform:'translateY('+(-lift*bounce)+'px) rotate('+angle+'deg) scale('+(1+size*bounce)+')'};
  });
  icon.animate(frames,{duration});
}
$('#add-rope').onclick=()=>{
  if(!allowBoardAction('add-rope'))return;
  if(addParkingRope(state,level,history)){
    spendUse(account,run,'add-rope');run.addedAt=moves;run.withoutEmpty=0;cancelHints();clearBoardEffects();checkpoint();render();
    boosterFeedback('add-rope');
    if(!reducedMotion())$('#board [data-column="'+(state.cols.length-1)+'"] .rope-cord')?.animate(
      [{transform:'scaleY(0)'},{transform:'scaleY(1)'}],{duration:560,easing:'ease-out'});
  }
};
$('#undo').onclick = () => {
  if(!allowBoardAction('undo'))return;
  cancelHints();
  clearBoardEffects();
  if(!spendUse(account,run,'undo'))return;
  cancelHarvests();
  const last = history.pop();
  if (last) {
    let starts=[];
    if(last.action&&!reducedMotion()&&last.state.done===state.done){
      const dest=last.action[2];
      starts=flowersIn(dest).slice(last.state.cols[dest].length).map(el=>el.getBoundingClientRect());
    }
    state = last.state;
    moves = last.moves;run.withoutEmpty=last.withoutEmpty??0;
    tutorial = last.tutorial ?? tutorial;
    run.addedAt=Math.min(run.addedAt,moves);checkpoint();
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
};
$('#hint').onclick = async () => {
  if(!allowBoardAction('hint'))return;
  const generation = ++hintGeneration;
  hintPending = true;
  $('#message').textContent = 'Checking a route to win. You can keep playing.';
  const result = await hints.request(state, level, {budgetMs: 900, proofPath: currentRow().path});
  if (generation !== hintGeneration || screen !== 'game') return;
  hintPending = false;
  if (result.key !== stateKey(state)) return;
  if (result.status === 'SOLVED') {
    if(!spendUse(account,run,'hint'))return;
    syncButtons();
    boosterFeedback('hint');
    checkpoint();
    const [src, j, dst] = result.move;
    selected = {i: src, j};
    updateSelection();
    $('#message').textContent = `Verified a ${result.path.length}-move win. Move cat ${j + 1} from rope ${src + 1} to rope ${dst + 1}.`;
  } else if (result.status === 'ALREADY_WON') $('#message').textContent = 'Level complete!';
  else $('#message').textContent = 'Time ran out while checking this position. Try a move or use Undo.';
};
if(debugBypass)$('#export').onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(rows[ix], null, 2)], {type: 'application/json'}));
  link.download = `sort-color-puzzle-level-${rows[ix].level_id}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
};

function clearBoardEffects() {
  const activeDrag = drag;
  drag = null;
  cleanupDrag(activeDrag);
  cancelAllReturns();
  cancelAllReveals();
  selected = null;
  if (state) {
    updateSelection();
    if (screen==='game' && tutorial.active && !busy) guide();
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
    const result=await hints.request(state,level,{budgetMs:2000,proofPath:currentRow().path});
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
const music=new Audio('./assets/audio/menu.ogg');
music.loop=true;music.preload='none';music.volume=.24;
function preference(key){try{return localStorage.getItem('plush.'+key)!=='off';}catch{return true;}}
let musicOn=preference('music'),vibrationOn=preference('vibration'),interacted=false;
function updateMusic(){
  if(!portalMuted&&musicOn&&interacted&&!document.hidden&&screen==='home')music.play().catch(()=>{});
  else music.pause();
}
function switches(){
  for(const [id,on] of [['sound',soundOn],['music',musicOn],['vibration',vibrationOn]]){
    const b=$('#toggle-'+id);
    b.textContent=on?'On':'Off';b.setAttribute('aria-pressed',String(on));b.setAttribute('aria-label',id+' '+b.textContent);
    b.onclick=()=>{
      if(id==='sound'){soundOn=!on;if(!soundOn)lastCall?.pause();}
      if(id==='music'){musicOn=!on;updateMusic();}
      if(id==='vibration'){vibrationOn=!on;if(vibrationOn)navigator.vibrate?.(18);}
      try{localStorage.setItem('plush.'+id,on?'off':'on');}catch{}
      switches();
    };
  }
}
switches();
document.addEventListener('pointerdown',event=>{
  interacted=true;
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
const nextLevel = nextUncompleted(progress);
if (account.pendingChest) claimChest();
else if (requestedLevel && !releaseBuild) {
  ui.game();
  load(savedRun?.id === ix + 1 ? savedRun : null);
} else {
  openCampaign(nextLevel);
}

document.querySelector('#splash').remove();
portalReady.then(game => {
  if (!game) return;
  game.loadingStop();
  function applySettings(settings) {
    portalMuted = settings.muteAudio === true;
    if (portalMuted) {
      for (const voices of audioPool.values()) {
        for (const voice of voices) voice.pause();
      }
    }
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
