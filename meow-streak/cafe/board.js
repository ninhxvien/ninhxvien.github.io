import {paintMovingFlower} from '../return-animation.js';
import {samplePerchHop} from '../drop-geometry.js';

const colors = ['red','blue','yellow','black','pink','orange','lightblue','green','purple','brown'];
export const cafeColor = type => colors[type] ?? 'park';
// Cushion midtones also supply the dye for the matching fabric perches.
const tints = {red:'#e52c12',blue:'#0005a0',yellow:'#fbc629',black:'#443e43',pink:'#f983a2',
  orange:'#fb7e1d',lightblue:'#5ecdf9',green:'#59b869',purple:'#a05bc9',brown:'#773e23',park:'#f3ddbb'};
export const portrait = type => './cafe/cats/'+cafeColor(type)+'/portrait.png';
export const catMarkup = type => '<cafe-cat data-color="'+cafeColor(type)+'"></cafe-cat>';
// On a cold board, start its visible rigs while the browser loads the Spine modules.
// Once the custom element is registered, its own loader already starts these requests.
const preloadedColors=new Set();
export function preloadBoardCats(board) {
  if (customElements.get('cafe-cat')) return;
  for (const color of new Set(Array.from(board.querySelectorAll('cafe-cat'),cat=>cat.dataset.color))) {
    if (preloadedColors.has(color)) continue;
    preloadedColors.add(color);
    for (const file of ['cat.json','cat.atlas','fur.webp','idle.webp']) {
      const href=new URL('./cats/'+color+'/'+file,import.meta.url).href;
      const link=document.createElement('link');
      link.rel='preload';
      link.as=file.endsWith('.webp')?'image':'fetch';
      if (link.as==='fetch') link.crossOrigin='anonymous';
      link.href=href;
      document.head.append(link);
    }
  }
}

export function dressColumn(column,type,capacity) {
  const color=cafeColor(type);
  column.dataset.bed=color;
  column.style.setProperty('--perch-art','url("'+new URL('./art/perches/'+color+'.webp',import.meta.url).href+'")');
  column.style.setProperty('--cord-color',tints[color]);
  const art=color==='red' ? './art/scarlet-bed.webp' : './art/beds/'+color+'.webp';
  column.style.setProperty('--bed-art','url("'+new URL(art,import.meta.url).href+'")');
  column.style.setProperty('--capacity',capacity);
}

// Seated cats launch in sequence. When released from a drag the whole chain
// is already moving, so give the followers a longer arc instead of a dead stop.
export function hopToPerches(flights) {
  const hops=[];
  let longest=0, descent=0;
  for (const flight of flights) {
    const target=flight.target();
    if (!target || flight.sprite.released) {flight.sprite.dispose();continue;}
    const {start}=flight;
    const dx=target.centerX-start.centerX, dy=target.centerY-start.centerY;
    const distance=Math.hypot(dx,dy);
    const stride=distance/start.height;
    longest=Math.max(longest,stride);
    descent=Math.max(descent,dy/start.height);
    const lift=Math.min(start.height*.72,distance*.35,start.height*(.20+.085*stride));
    const rig=flight.sprite.rig;
    const keepFacing=Math.abs(dx)<start.width*.12 && rig?.dataset.pose?.startsWith('fly');
    const facing=keepFacing?rig.dataset.pose:(dx<0?'flyLeft':'flyRight');
    hops.push({...flight,rig,facing,lift,destination:target,launched:false,landing:false});
  }
  if (!hops.length) return Promise.resolve();
  const carried=Boolean(hops[0].start.sprite);
  const duration=(carried?200:245)+Math.min(145,35*longest);
  // When dropping several rows down, launch closer together to preserve their spacing.
  const step=Math.min(42,duration*.32/(1+1.6*descent));
  for (const [i,hop] of hops.entries()) {
    const stagger=Math.min(160,i*step);
    hop.delay=carried?0:stagger;
    hop.duration=duration+(carried?stagger*.55:0);
  }
  let previous=performance.now(),elapsed=0,layoutDirty=false;
  const onResize=()=>{layoutDirty=true;};
  window.addEventListener('resize',onResize,{passive:true});
  return new Promise(resolve=>{
    function frame(now) {
      if (!document.hidden) elapsed+=Math.min(48,Math.max(0,now-previous));
      previous=now;
      let moving=false;
      // Only re-read DOM rects on resize; avoids per-frame forced layout during 60 FPS hops.
      if (layoutDirty) {
        layoutDirty=false;
        for (const hop of hops) hop.destination=hop.sprite.released?null:hop.target();
      } else {
        for (const hop of hops) if (hop.sprite.released) hop.destination=null;
      }
      for (const hop of hops) {
        if (!hop.destination) {hop.sprite.dispose();continue;}
        const age=elapsed-hop.delay;
        if (age<0) {moving=true;continue;}
        if (!hop.launched) {
          hop.launched=true;
          if (hop.rig) hop.rig.dataset.pose=hop.facing;
        }
        if (!hop.landing && age>=hop.duration-65) {
          hop.landing=true;
          if (hop.rig) hop.rig.dataset.pose='idle';
        }
        paintMovingFlower(hop.sprite,samplePerchHop(hop.start,hop.destination,age/hop.duration,hop.duration,hop.lift,hop.next));
        if (age<hop.duration) moving=true;
      }
      if (moving) requestAnimationFrame(frame);
      else {window.removeEventListener('resize',onResize);resolve();}
    }
    requestAnimationFrame(frame);
  });
}

// Back rows land first. Horizontal positions span the space left for a cat's
// center after its full silhouette has been inset from both ends of the cushion.
const minBasketScale = .70;
const cushionLayouts = {
  1:{width:.47, seats:[[.5,.46]]},
  2:{width:.42, seats:[[.13,.43],[.87,.45]]},
  3:{width:.38, seats:[[.06,.36],[.94,.36],[.5,.48]]},
  4:{width:.34, seats:[[.02,.36],[.66,.35],[.30,.47],[.97,.45]]},
  5:{width:.31, seats:[[0,.28],[.5,.24],[1,.28],[.24,.50],[.76,.50]]},
  6:{width:.28, seats:[[.13,.25],[.76,.24],[.46,.37],[1,.40],[0,.49],[.64,.53]]},
  7:{width:.26, seats:[[.17,.25],[.5,.23],[.83,.25],[0,.47],[.33,.53],[.67,.53],[1,.47]]}
};

function seatedLayout(column, count, lip) {
  const layer=getComputedStyle(column.querySelector('.shelf'),'::before');
  const boxHeight=parseFloat(layer.height), boxWidth=parseFloat(layer.width);
  const width=Math.min(boxWidth,boxHeight*320/189);
  const height=width*189/320;
  const laneWidth=column.getBoundingClientRect().width;
  lip.style.width=100*width/laneWidth+'%';
  const layout=cushionLayouts[count] ?? {
    width:1.8/count, seats:Array.from({length:count},(_,i)=>[(i+.5)/count,.42])
  };
  const ropeSize=parseFloat(getComputedStyle(column).getPropertyValue('--toy-size'));
  const size=Math.max(ropeSize*minBasketScale,1.30*Math.min(width*layout.width,ropeSize));
  const seatSpan=Math.max(0,width*.86-size);
  const seats=layout.seats.map(([along,depth],i)=>({
    x:50+100*(along-.5)*seatSpan/laneWidth,
    y:100*(boxHeight-height+depth*height)/column.clientHeight,
    resting:i===count-2 || (count>=5 && i===2)
  }));
  return {seats,scale:size/ropeSize};
}

// Animate around the feet in units of the rig's unscaled width. The two
// ends stay attached to their responsive layout while only transform changes.
async function collectHop(cat,{dx,dy,fromScale,toScale,minScale=0,delay=0,anchor='',onLift,onTouch}) {
  const distance=Math.hypot(dx,dy);
  const clearance=Math.min(.78,.28+.085*distance);
  const rise=Math.sqrt(Math.max(0,dy)+clearance);
  const fall=Math.sqrt(Math.max(0,-dy)+clearance);
  const airTime=235+Math.min(345,100*Math.sqrt(distance));
  const push=74, settle=103, duration=push+airTime+settle;
  const facing=Math.sign(-dx);
  function frame(time,x,y,scale,stretch=1,angle=0) {
    return {offset:time/duration,transform:
      `${anchor} translate(${100*x}%,${100*y}%) rotate(${angle}deg) scale(${Math.max(minScale,scale/stretch)},${Math.max(minScale,scale*stretch)})`};
  }
  const frames=[frame(0,dx,dy,fromScale),frame(push*.67,dx,dy,fromScale,.94)];
  for(let i=0;i<=24;i++){
    const t=i/24, ease=t*t*(3-2*t), arch=(rise+fall)*t-rise;
    const scale=fromScale+(toScale-fromScale)*ease;
    frames.push(frame(push+airTime*t,dx*(1-ease),arch*arch-fall*fall,scale,
      1+.045*Math.sin(2*Math.PI*t),facing*5*Math.sin(Math.PI*2*t)));
  }
  frames.push(frame(push+airTime+33,0,0,toScale,.94),frame(duration,0,0,toScale));
  const flight=cat.animate(frames,{duration,delay,fill:'both'});
  let raf,launched=false,landing=false,touched=false;
  function cue(){
    const age=Number(flight.currentTime)-delay;
    if (!launched && age>=push-28) {
      launched=true;
      cat.dataset.pose=facing<0?'flyLeft':'flyRight';
      if (age<push+airTime) onLift?.();
    }
    if (!landing && age>=push+airTime-80) {
      landing=true;
      cat.dataset.pose='idle';
    }
    if (!touched && age>=push+airTime) {touched=true;onTouch?.();}
    raf=requestAnimationFrame(cue);
  }
  cue();
  try {await flight.finished;} finally {
    cancelAnimationFrame(raf);
    flight.cancel();
  }
  if (!touched) onTouch?.();
}

export async function jumpIntoBed(beat, onSeat, onDepart, alive) {
  if (!alive()) return;
  const {column,fruit,q} = beat;
  dressColumn(column,fruit,q);
  const group=document.createElement('div');
  group.className='cafe-litter';
  column.classList.remove('cafe-vacated');
  const lip=document.createElement('div');
  lip.className='cafe-bed-lip';
  column.append(group,lip);
  const step=parseFloat(getComputedStyle(column).getPropertyValue('--flower-step'));
  const ropeTop=column.querySelector('.rope').offsetTop;
  const {seats,scale}=seatedLayout(column,q,lip);
  column.classList.add('cafe-gather');
  const lane=column.getBoundingClientRect();
  const rigSize=parseFloat(getComputedStyle(column).getPropertyValue('--toy-size'));
  const starts=beat.rigs?.map(cat=>cat && column.contains(cat) ? cat.getBoundingClientRect() : null);
  let representative;
  const catsMod = customElements.get('cafe-cat') ? await import('./cats.js').catch(()=>null) : null;
  catsMod?.setBoardHarvesting?.(1);
  try {
    const jumps=[];
    for (let i=0;i<q;i++) {
      const seated=beat.rigs?.[i];
      const cat=seated?.dataset.color===cafeColor(fruit) ? seated : document.createElement('cafe-cat');
      cat.dataset.color=cafeColor(fruit);
      cat.style.backgroundImage='url("'+portrait(fruit)+'")';
      group.append(cat);
      const seat=seats[i];
      const bedPose=seat.resting ? 'idle4' : 'idle';
      if (i===q-1) representative=cat;
      const anchor='translate(-50%,-100%)';
      Object.assign(cat.style,{left:seat.x+'%',top:seat.y+'%',transform:anchor+' scale('+scale+')'});
      cat.dataset.pose='idle';
      const start=starts?.[i];
      const startX=start ? start.left+start.width/2-lane.left : lane.width*.5;
      const startY=start ? start.bottom-lane.top : ropeTop+(i+.792)*step;
      jumps.push(collectHop(cat,{
        dx:(startX-seat.x*lane.width/100)/rigSize,dy:(startY-seat.y*lane.height/100)/rigSize,
        fromScale:1,toScale:scale,minScale:minBasketScale,delay:i*92,anchor,
        onTouch:()=>{
          if(!alive())return;
          column.classList.remove('cushion-bounce');
          requestAnimationFrame(()=>{if(alive()&&column.isConnected)column.classList.add('cushion-bounce');});
          onSeat(i);
        }
      }).then(()=>{cat.dataset.pose=bedPose;}));
    }
    await Promise.all(jumps);
    await new Promise(resolve=>setTimeout(resolve,360));
    if(alive()) await onDepart(representative);
  } finally {
    catsMod?.setBoardHarvesting?.(-1);
    group.remove();
    lip.remove();
    column.classList.remove('cafe-gather');
  }
}

// The very same rig leaves the cushion and lands in the slot sized by the live HUD.
export async function hopToSill(cat, origin, {onLift,onTouch}) {
  const dest=cat.getBoundingClientRect();
  if (!dest.width) return;
  const dx=(origin.left+origin.width/2-dest.left-dest.width/2)/dest.width;
  const dy=(origin.bottom-dest.bottom)/dest.width;
  const dockedPose=cat.dataset.pose;
  cat.dataset.pose='idle';
  cat.classList.add('sill-hopping');
  try {
    await collectHop(cat,{dx,dy,fromScale:origin.width/dest.width,toScale:1,onLift,onTouch});
  } finally {
    cat.classList.remove('sill-hopping');
    cat.dataset.pose=dockedPose;
  }
}
