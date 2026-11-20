import {badgesFor} from './popup-ui.js';
import {portrait} from './cafe/board.js';

// The seeded subtractive generator used by System.Random(seed) in ClawPile.Fill.
function seeded(seed) {
  const ring = Array(56).fill(0), limit = 2147483647;
  let last = 161803398 - Math.abs(seed), next = 1;
  ring[55]=last;
  for(let i=1;i<55;i++) {
    const slot=21*i%55;ring[slot]=next;next=last-next;if(next<0)next+=limit;last=ring[slot];
  }
  for(let pass=0;pass<4;pass++) for(let i=1;i<=55;i++) {
    ring[i]-=ring[1+(i+30)%55];if(ring[i]<0)ring[i]+=limit;
  }
  let a=0,b=21;
  return ()=>{a=a%55+1;b=b%55+1;let n=ring[a]-ring[b];if(n<0)n+=limit;ring[a]=n;return n/limit;};
}
export function clawPile(round,taken) {
  const rng=seeded(11+round*7);
  const toys=Array.from({length:16},(_,id)=>{
    const r=27*(.92+.16*rng()),x=141+r+rng()*(331-2*r),y=592-r-40-id*29.7;
    return {id,r,x,y,px:x,py:y,angle:rng()*70-35,active:true};
  });
  function settle(steps) {
    for(let step=0;step<steps;step++){
      for(const t of toys)if(t.active){
        const vx=(t.x-t.px)*.985,vy=(t.y-t.py)*.985;t.px=t.x;t.py=t.y;t.x+=vx;t.y+=vy+1500/14400;
      }
      for(let iter=0;iter<4;iter++) for(const a of toys)if(a.active){
        for(let j=a.id+1;j<toys.length;j++){
          const b=toys[j];if(!b.active)continue;
          const dx=b.x-a.x,dy=b.y-a.y,distance=Math.hypot(dx,dy)||.001, overlap=.8*(a.r+b.r)-distance;
          if(overlap<=0)continue; const scale=.5*overlap/distance;
          a.x-=dx*scale;a.y-=dy*scale;b.x+=dx*scale;b.y+=dy*scale;
        }
        a.x=Math.max(141+a.r*.8,Math.min(472-a.r*.8,a.x));
        if(a.y>592-a.r*.8){a.y=592-a.r*.8;a.px+=(a.x-a.px)*.35;}
        a.py=Math.min(a.py,a.y+.25);
      }
    }
  }
  settle(650);
  for(const id of taken)if(toys[id])toys[id].active=false;
  if(taken.length)settle(250);
  return toys.filter(t=>t.active);
}
export function clawHit(toys,x) {
  let first=null,top=Infinity;
  for(const t of toys){
    const dx=x-t.x,r=t.r*.8;
    if(Math.abs(dx)>=r)continue;
    const y=t.y-Math.sqrt(r*r-dx*dx);
    if(y<top){top=y;first=t;}
  }
  return first && {toy:first,held:Math.abs(x-first.x)<=first.r*.8*.5};
}
export function showClaw(account,persist,openPanel,refresh,sound){
  const locked=account.classic.length<10;
  const box=document.createElement('div');box.className='arcade-page';
  const picture=name=>'./assets/modern/'+name+'.webp';
  box.innerHTML=`<div class="arcade-wallet"><span><img src="${picture('shop_heart')}" alt="Lives"><b></b></span><span><img src="${picture('shop_coin')}" alt="Coins"><b></b></span><span class="token-total"></span></div>
    <p class="arcade-status" role="status"></p><div class="machine-case"></div><b class="arcade-sign">Café Claw</b>
    <div class="machine-glass"></div><div class="machine-head"><img src="${picture('claw_head')}" alt=""><i></i><i></i></div>
    <div class="machine-chute"></div><div class="machine-console"></div>
    <button class="machine-stick" aria-label="Move claw left or right"></button><button class="machine-grab">GRAB</button>
    <span class="machine-slot" aria-label="Token slot"></span><button class="machine-token" aria-label="Insert token"></button>
    <output class="machine-clock"></output><button class="machine-back plush-action gold">Back to collection</button>`;
  const find=sel=>box.querySelector(sel);
  find('.arcade-wallet b').textContent=account.unlimitedUntil>Date.now()?'∞':account.lives;
  const wallet=box.querySelectorAll('.arcade-wallet b')[1],total=find('.token-total'),notice=find('.arcade-status');
  const glass=find('.machine-glass'),head=find('.machine-head'),token=find('.machine-token'),stick=find('.machine-stick'),grab=find('.machine-grab'),clock=find('.machine-clock');
  if(locked){
    const cover=document.createElement('div');cover.className='arcade-lock';
    cover.innerHTML='<img src="'+picture('lock')+'" alt=""><strong>'+account.classic.length+'/10 collected</strong>';
    box.append(cover);
  }
  const panel=openPanel('Café Arcade',box,[],{kind:'arcade'});
  find('.machine-back').onclick=()=>panel.close();
  let x=101,phase='insert',timer,delay,gripTimer,frame,stickRate=0,lastFrame=0,pile=[];
  function walletLabels(){wallet.textContent=account.coins;total.textContent=account.tokens+' Tokens';}
  function readout(text){notice.textContent=text;}
  function drawPile(){
    glass.replaceChildren();
    pile=clawPile(account.clawRound,account.clawTaken);
    for(const t of pile){
      const img=new Image();img.alt='';img.dataset.id=t.id;
      img.src=portrait(t.id%10);
      img.style.cssText=`left:${(t.x-59)/422*100}%;top:${(t.y-337)/268*100}%;width:${t.r*2.55/422*100}%;transform:translate(-50%,-50%) rotate(${t.angle}deg)`;
      glass.append(img);
    }
  }
  function aim(next){x=Math.max(101,Math.min(452,next));head.style.left=(100*x/540)+'%';}
  function ready(){
    phase='insert';walletLabels();grab.disabled=stick.disabled=true;token.disabled=locked||account.tokens<1;
    token.hidden=token.disabled;clock.textContent='';aim(101);
    box.classList.toggle('power-off',token.disabled);
    readout(locked?'Collect all 10 café cats to unlock · '+account.classic.length+'/10':token.disabled?'Win a level to earn a token':'Drag the token into the slot');
  }
  function insert(){
    if(phase!=='insert'||token.disabled)return;
    phase='aim';account.tokens--;persist();walletLabels();sound('claw_machine_insert');token.hidden=true;
    stick.disabled=grab.disabled=false;box.classList.remove('power-off');readout('Move the claw, then press GRAB');
    const until=performance.now()+15000;let last=-1;
    function countdown(){
      const seconds=Math.max(0,Math.ceil((until-performance.now())/1000));clock.textContent=seconds;
      if(seconds!==last && seconds<=5 && seconds>0)sound('claw_machine_tick');
      last=seconds;if(!seconds)finish();
    }
    countdown();timer=setInterval(countdown,100);
  }
  let start=null,suppress=false;
  token.onpointerdown=e=>{start=[e.clientX,e.clientY];token.setPointerCapture(e.pointerId);};
  token.onpointermove=e=>{if(start)token.style.transform='translate('+(e.clientX-start[0])+'px,'+(e.clientY-start[1])+'px)';};
  token.onpointerup=e=>{
    if(!start)return;
    const moved=Math.hypot(e.clientX-start[0],e.clientY-start[1])>8;
    start=null;token.style.transform='';
    if(moved){suppress=true;setTimeout(()=>suppress=false,0);const r=find('.machine-slot').getBoundingClientRect();
      if(e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom)insert();}
  };
  token.onpointercancel=()=>{start=null;token.style.transform='';};
  token.onclick=()=>{if(!suppress)insert();};
  function endStick(){cancelAnimationFrame(frame);stickRate=0;stick.style.transform='';}
  function step(now){
    if(phase!=='aim'||!box.isConnected)return;
    aim(x+stickRate*215*Math.min((now-lastFrame)/1000,.05));lastFrame=now;
    frame=requestAnimationFrame(step);
  }
  function tilt(e){
    const r=stick.getBoundingClientRect(),v=(e.clientX-r.left-r.width/2)/(r.width*.38);
    stickRate=Math.max(-1,Math.min(1,v));stick.style.transform='rotate('+stickRate*15+'deg)';
  }
  stick.onpointerdown=e=>{stick.setPointerCapture(e.pointerId);tilt(e);sound('claw_machine_motor');lastFrame=performance.now();frame=requestAnimationFrame(step);};
  stick.onpointermove=e=>{if(stick.hasPointerCapture(e.pointerId))tilt(e);};
  stick.onpointerup=stick.onpointercancel=endStick;
  stick.onkeydown=e=>{if(['ArrowRight','ArrowLeft'].includes(e.key)){e.preventDefault();aim(x+(e.key==='ArrowRight'?15:-15));}};
  function showPrizeCoins(coins){
    const count=6,origin=glass.getBoundingClientRect(),target=wallet.getBoundingClientRect();
    const rect=box.getBoundingClientRect(),unit=rect.width/540;
    const x=origin.left+origin.width*.5-rect.left,y=origin.top+origin.height*.66-rect.top;
    let landed=0;
    for(let i=0;i<count;i++){
      const icon=new Image();icon.src=picture('shop_coin');icon.alt='';
      icon.style.cssText='position:absolute;pointer-events:none;z-index:8;width:'+40*unit+'px;left:'+x+'px;top:'+y+'px';
      box.append(icon);
      const dx=target.left+target.width/2-rect.left-x,dy=target.top-rect.top-y;
      const keys=Array.from({length:24},(_,j)=>{
        const t=j/23,bend=t*(1-t)*2;
        return {opacity:Math.min(1,12*t,12*(1-t)),transform:'translate('+(dx*t+(70-28*i)*unit*bend)+'px,'+(dy*t+30*unit*bend)+'px) scale('+(1-.25*t)+')'};
      });
      const flight=icon.animate(keys,{duration:550,delay:600+80*i,fill:'both',easing:'ease-in-out'});
      flight.finished.then(()=>{
        if(box.isConnected&&panel.open){
          landed++;wallet.textContent=account.coins-coins+Math.round(coins*landed/count);sound('claw_machine_coin');
        }
        icon.remove();
      },()=>icon.remove());
    }
  }
  function finish(){
    if(phase!=='aim')return;phase='grab';clearInterval(timer);endStick();grab.disabled=stick.disabled=true;clock.textContent='';
    const hit=clawHit(pile,x),held=hit?.held;const frames=matchMedia('(prefers-reduced-motion: reduce)').matches?1:850;
    readout('Grabbing…');
    gripTimer=setTimeout(()=>{if(panel.open&&box.isConnected)sound('claw_machine_grip');},frames*.55);
    const deep=hit?Math.max(0,hit.toy.y-408-42):145;
    head.animate([{transform:'translateX(-50%)'},{transform:'translate(-50%,'+deep/1080*box.clientHeight+'px)',offset:.55},{transform:'translateX(-50%)'}],{duration:frames});
    delay=setTimeout(()=>{
      if(!box.isConnected||!panel.open)return;
      if(held){
        const id=hit.toy.id,kind=id%10,coins=kind>=8?60:kind>=5?40:25;
        account.clawTaken.push(id);account.coins+=coins;
        if(account.clawTaken.length===16){
          account.clawRound++;account.clawTaken=[];
          account.pendingBadges??=[];account.pendingBadges.push(badgesFor(account,false).at(-2).name);
        }
        persist();drawPile();walletLabels();
        sound('claw_machine_sparkle');sound('claw_machine_drop');sound('claw_machine_fanfare');
        if(frames>1){wallet.textContent=account.coins-coins;showPrizeCoins(coins);}
        else sound('claw_machine_coin');
        readout('Cat charm caught! +'+coins+' coins');
      }else{sound('claw_machine_miss');readout(hit?'The charm slipped.':'The claw missed.');}
      delay=setTimeout(ready,1800);
    },frames);
  }
  grab.onclick=finish;drawPile();ready();
  panel.addEventListener('close',()=>{clearInterval(timer);clearTimeout(delay);clearTimeout(gripTimer);endStick();refresh();},{once:true});
}
