import {portrait,cafeColor,catMarkup} from './cafe/board.js';

import {playSparkles,reducedMotion} from './animation.js';
import {closePopup} from './popup-ui.js';

// Local-only outer loop. Does not alter puzzle state or animation timing.
export function createFlowUI({start,resume,home,settings,skipTutorial,sound}) {
 const shell=document.createElement('section');shell.id='flow-screen';shell.hidden=true;document.body.append(shell);
 const toolbar=document.createElement('div');toolbar.id='flow-toolbar';toolbar.innerHTML='<button id="go-home" aria-label="Settings"></button><span id="coin-count">0 coins</span><button id="skip-guide" hidden>Skip</button>';document.querySelector('main').prepend(toolbar);
 toolbar.querySelector('#go-home').onclick=settings;document.querySelector('#back-home').onclick=()=>closePopup(document.querySelector('#settings'),home);toolbar.querySelector('#skip-guide').onclick=skipTutorial;
 const main = document.querySelector('main');
 function show(content, result = false) {
  shell.classList.toggle('result-sheet', result);
  if (result) {
   shell.setAttribute('role', 'dialog');
   shell.setAttribute('aria-modal', 'true');
   shell.setAttribute('aria-labelledby', 'result-title');
  } else {
   shell.removeAttribute('role');
   shell.removeAttribute('aria-modal');
   shell.removeAttribute('aria-labelledby');
  }
  shell.innerHTML = content;
  shell.hidden = false;
  main.hidden = !result;
  main.inert = result;
  if (!result) window.scrollTo(0,0);
 }
 return {
  hud(coins,guide,busy=false){toolbar.querySelector('#coin-count').textContent=String(coins);toolbar.querySelector('#skip-guide').hidden=!guide;toolbar.querySelectorAll('button').forEach(b=>b.disabled=busy)},
  game(){shell.hidden=true;shell.replaceChildren();main.hidden=false;main.inert=false},
  home({account, next, coins, canResume, shop, gift, life, claw, settings, badges, earned, reveal}) {
   const holiday=document.body.classList.contains('holiday') || account.holiday.length>0;
   const host=account.classic.at(-1) ?? 5;
   show(`<div class="salon-bar">
      <button class="home-life" aria-label="Lives"><img src="./assets/modern/shop_heart.webp" alt="">${account.unlimitedUntil>Date.now()?'∞':account.lives}</button>
      <button class="home-coins" aria-label="Coin shop"><img src="./assets/modern/shop_coin.webp" alt="">${coins.toLocaleString()}</button>
      <button class="home-badges" aria-label="Badges"><span aria-hidden="true">✪</span>${earned}</button>
      <button class="home-settings" aria-label="Settings">⚙</button></div>
     <h1 class="salon-title">Meow Café</h1>
     <div class="salon-host" aria-hidden="true"><img src="${portrait(host)}" alt=""></div>
     <section class="cat-album"><header><h2></h2><b class="album-count"></b></header>
       <div class="album-slots"></div><div class="album-pages" aria-label="Collections"></div></section>
     <button id="play-campaign">${canResume?'Resume':account.specialAfter && account.specialAfter+1===next?'Play Special':'Play Level '+next}</button>
     <div class="salon-links"><button class="home-gift" aria-label="Daily Gift">Gifts</button>
     <button class="home-shop" aria-label="Shop">Shop</button><button class="home-claw" aria-label="Café Arcade">Arcade</button></div>`);
   let page=0,down;
   const slots=shell.querySelector('.album-slots'),dots=shell.querySelector('.album-pages');
   function shelf(index) {
     page=index;
     const owned=page?account.holiday:account.classic;
     shell.querySelector('.cat-album h2').textContent=page?'Christmas Cats':'Cat Collection';
     shell.querySelector('.album-count').textContent=(page && account.classic.length<10?'🔒 ':'')+owned.length+'/10';
     slots.classList.toggle('festive',Boolean(page));
     slots.innerHTML=Array.from({length:10},(_,i)=>{
       const known=owned.includes(i);
       return `<span class="album-cat${known?'':' missing'}"><img src="${portrait(i)}" alt="${known?cafeColor(i)+' cat':'Undiscovered cat'}"></span>`;
     }).join('');
     for(const [i,button] of [...dots.children].entries())button.setAttribute('aria-pressed',String(page===i));
   }
   if(holiday){
     for(const [i,name] of ['Classic','Christmas'].entries()){
       const b=document.createElement('button');b.setAttribute('aria-label',name);b.onclick=()=>shelf(i);dots.append(b);
     }
     slots.onpointerdown=e=>{down=e.clientX;slots.setPointerCapture(e.pointerId);};
     slots.onpointerup=e=>{if(Math.abs(e.clientX-down)>45)shelf(e.clientX<down?1:0);};
   }
   const first=reveal?.holiday?.length && holiday ? 1 : 0;
   shelf(first);
   // The album and host portrait paint first. Skip the Home rig if Play has already opened the board.
   const hostSeat=shell.querySelector('.salon-host');
   const portraits=[hostSeat.querySelector('img'),...slots.querySelectorAll('img')];
   Promise.allSettled(portraits.map(img=>img.decode())).then(async()=>{
     if (!hostSeat.isConnected) return;
     await import('./cafe/cats.js');
     if (hostSeat.isConnected) hostSeat.insertAdjacentHTML('beforeend',catMarkup(host));
   }).catch(error=>console.warn('Café host animation:',error));
   if(reveal && !reducedMotion()){
     const items=first?reveal.holiday:reveal.classic;
     items.forEach((id,i)=>{
       const slot=slots.children[id];
       if(!slot)return;
       const delay=70+i*90;
       const image=slot.querySelector('img');
       image.animate([
         {filter:'brightness(.24)',opacity:.45,transform:'translateY(5%) scale(.94)'},
         {filter:'brightness(1.06)',opacity:1,transform:'translateY(-2%) scale(1.025)',offset:.65},
         {filter:'brightness(1)',opacity:1,transform:'none'}
       ],{duration:440,delay,fill:'backwards',easing:'ease-out'});
       playSparkles(slot,'album',delay+75);
     });
   }
   shell.querySelector('#play-campaign').onclick=canResume?resume:()=>start(next);
   shell.querySelector('.home-life').onclick=life;
   shell.querySelector('.home-badges').onclick=badges;
   shell.querySelector('.home-coins').onclick=shop;
   shell.querySelector('.home-settings').onclick=settings;
   shell.querySelector('.home-gift').onclick=gift;
   shell.querySelector('.home-shop').onclick=shop;
   shell.querySelector('.home-claw').onclick=claw;
  },
  result({id,autoFps,award,toys,mascot,restingCat,continueHome}) {
   const prizes=toys.map(id=>({src:portrait(id),label:cafeColor(id)+' cat'}));
   if(mascot!=null)prizes.push({src:portrait(mascot),label:'Christmas '+cafeColor(mascot)+' cat',holiday:true});
   let headline='All cats settled!';
   if(prizes.length){
     headline=mascot!=null?'New Christmas cat!':prizes.length===1?'New cat!':prizes.length+' new cats!';
     sound('new_toy');
   }else if(award){
     headline='Coin reward';
     prizes.push({src:'./assets/modern/shop_coin.webp',label:'Coin reward'});
   }else{
     prizes.push({src:portrait(restingCat),label:cafeColor(restingCat)+' cat'});
   }
   show(`<div class="result-content win-card">
     <h1 id="result-title">Level Complete!</h1><b class="win-stage">Level ${id}</b>
     <strong class="win-headline">${headline}</strong>
     <div class="win-prizes"></div>${award?'<strong class="win-coins">+'+award+'</strong>':''}
     <button class="win-continue" id="result-next">Continue</button>
   </div>`,true);
   if(autoFps) shell.querySelector('.win-stage').textContent+=' · '+autoFps;
   const shelf=shell.querySelector('.win-prizes');
   for(const [i,prize] of prizes.entries()){
     const image=new Image();
     image.style.setProperty('--reveal-delay',(75+i*85)+'ms');
     image.src=prize.src;image.alt=prize.label;image.classList.toggle('festive-prize',!!prize.holiday);shelf.append(image);
   }
   shelf.classList.toggle('many',prizes.length>4);
   const next=shell.querySelector('#result-next');next.onclick=continueHome;next.focus({preventScroll:true});
   playSparkles(shelf,'victory',140);
  }
 }
}
