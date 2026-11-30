import {loadCat,createActor} from './meow-spine.js';
import {createPoseSurface,frameWidth,frameHeight,footLine,idleCell,flightCell} from './mesh.js';

const live = new Set(), sheets = new Map(), flightImages = new Map();
const FLY_DURATION = {red:1,blue:1.3333,yellow:1.3333,black:1,pink:1,orange:1,lightblue:1,green:1.3333,purple:1,brown:1.3333};
const ropeNappers = new Set();
const isCoarseMobile = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const IDLE_STRIDE = isCoarseMobile ? 3 : 1; // 20 FPS idle texture updates on mobile (67% fewer GPU uploads)
// Composite up to four Spine poses before copying any tile out of WebGL.
const poseBatchSize=4, pendingPoses=[];
let collectingPoses=false;
function paintPendingPoses() {
  if (!pendingPoses.length) return;
  paint ??=createPoseSurface(poseBatchSize);
  for (let start=0;start<pendingPoses.length;start+=poseBatchSize) {
    const count=Math.min(poseBatchSize,pendingPoses.length-start);
    let surface;
    for (let i=0;i<count;i++) {
      const cat=pendingPoses[start+i];
      surface=paint(cat.actor,cat.poseDt,i);
    }
    for (let i=0;i<count;i++) {
      const cat=pendingPoses[start+i];
      cat.ctx.clearRect(0,0,frameWidth,frameHeight);
      cat.ctx.drawImage(surface,i*frameWidth,0,frameWidth,frameHeight,0,0,frameWidth,frameHeight);
    }
  }
  pendingPoses.length=0;
}
let paint, frame = 0, last = 0, serial = 0;
let paintBackground=true, boardDragging=false, harvestDepth=0;
export function setBoardDragging(active) {
  boardDragging = !!active;
}
export function setBoardHarvesting(delta) {
  harvestDepth = Math.max(0, harvestDepth + delta);
}

function idleSheet(color) {
  if (!sheets.has(color)) {
    const image = new Image();
    image.src = new URL('./cats/'+color+'/idle.webp',import.meta.url);
    sheets.set(color,image.decode().then(()=>image,()=>null));
  }
  return sheets.get(color);
}
function warmFlightColor(color) {
  if (!color || flightImages.has(color)) return;
  flightImages.set(color, null);
  const image = new Image();
  image.src = new URL('./cats/'+color+'/flight.webp',import.meta.url);
  image.decode().then(() => { flightImages.set(color, image); }, () => {});
}

// Optional flight art starts after the idle rig is visible. A missing sheet
// leaves the live renderer in charge for the entire move.
const pendingAtlases=new Set();
let warming=false;
function prepareNextAtlas() {
  if (!pendingAtlases.size) {warming=false;return;}
  const prepare=()=>{
    const [asset]=pendingAtlases;
    if (!document.hidden && document.body.classList.contains('meow-cafe') && !document.querySelector('body > .flower')) {
      paint ??=createPoseSurface(poseBatchSize);
      paint.prepare?.(asset.image);
    }
    pendingAtlases.delete(asset);
    if (pendingAtlases.size) setTimeout(prepareNextAtlas,80);
    else warming=false;
  };
  if ('requestIdleCallback' in window) requestIdleCallback(prepare,{timeout:800});
  else setTimeout(prepare,80);
}
function warmFlightSheet(asset) {
  if (asset.flightRequested) return;
  asset.flightRequested=true;
  const image=new Image();
  image.fetchPriority=isCoarseMobile?'auto':'low';
  image.src=new URL('./cats/'+asset.name+'/flight.webp',import.meta.url);
  image.decode().then(()=>{
    asset.flightSheet=image;
    if (!isCoarseMobile) {
      pendingAtlases.add(asset);
      if (!warming){warming=true;prepareNextAtlas();}
    }
  },()=>{});
}

let sillDelay=4, lastSillPhase;
function cueSillMotion(dt) {
  sillDelay-=dt;
  if (sillDelay>0) return;
  const seated=Array.from(document.querySelectorAll('#quota cafe-cat[data-ready][data-pose=idle]'));
  if (!seated.length) {sillDelay=1;return;}
  const others=seated.filter(cat=>cat.phase!==lastSillPhase);
  const pool=others.length ? others : seated;
  const cat=pool[Math.floor(Math.random()*pool.length)];
  const clip=cat.lastSillClip ? (cat.lastSillClip==='idle2'?'idle3':'idle2') : (cat.phase<.5?'idle2':'idle3');
  cat.lastSillClip=clip;
  cat.sillTime=cat.asset.data.findAnimation(clip).duration;
  lastSillPhase=cat.phase;
  sillDelay=cat.sillTime+3+Math.random()*4;
}

function tick(now) {
  frame=0;
  if (!live.size || document.hidden || !document.body.matches('.meow-cafe,.cafe-home')) {
    last=0;
    return;
  }
  const dt=last ? Math.min((now-last)/1000,.06) : 0;
  last=now;
  if (!isCoarseMobile && document.body.classList.contains('meow-cafe')) cueSillMotion(dt);
  // While a group is actively dragged on mobile, pause quiet rope idle repaints completely
  // so 100% of frame budget goes to silky-smooth drag motion.
  const moving = boardDragging || Boolean(document.querySelector('body > .flower'));
  paintBackground = !moving;
  collectingPoses=true;
  for (const cat of live) cat.advance(dt);
  collectingPoses=false;
  paintPendingPoses();
  frame=requestAnimationFrame(tick);
}

class CafeCat extends HTMLElement {
  constructor() {
    super();
    // A low-discrepancy sequence separates even adjacent kittens of the same color.
    const id=++serial;
    this.phase=(id*.61803398875)%1;
    this.tempo=.90+.20*((id*.41421356237)%1);
    this.ropeWait=12+18*this.phase;
    this.napTime=0;
    this.recline=0;
    const canvas=document.createElement('canvas');
    canvas.setAttribute('part','art');
    canvas.style.cssText='position:absolute;pointer-events:none';
    this.attachShadow({mode:'open'}).append(canvas,document.createElement('slot'));
    this.ctx=canvas.getContext('2d');
    this.mode='idle';
    this.cell=-1;
  }
  async connectedCallback() {
    const color = this.dataset.color;
    const mobile2D = isCoarseMobile && !this.parentElement?.classList.contains('salon-cat');
    if (mobile2D) {
      if (!this.sheet) {
        try {
          const sheet = await idleSheet(color);
          if (sheet && !this.sheet) {
            this.sheet = sheet;
            this.duration = 1.5;
            this.idleTime = this.phase * this.duration;
            const frames = Math.ceil(this.duration * idleCell.fps);
            this.cellWidth = sheet.naturalWidth / idleCell.columns;
            this.cellHeight = sheet.naturalHeight / Math.ceil(frames / idleCell.columns);
          }
        } catch (error) { console.warn('Meow 2D sheet:', error); return; }
      }
      if (!this.isConnected) return;
      warmFlightColor(color);
      live.add(this);
      if (!this.painted) this.advance(0);
      wakeCats();
      return;
    }
    if (!this.asset) {
      try {
        const [asset,sheet]=await Promise.all([loadCat(color),idleSheet(color)]);
        if (!this.asset) {
          this.asset=asset;
          this.sheet=sheet;
          this.duration=asset.data.findAnimation('idle1').duration;
          this.idleTime=this.phase*this.duration;
          if (sheet) {
            const frames=Math.ceil(this.duration*idleCell.fps);
            this.cellWidth=sheet.naturalWidth/idleCell.columns;
            this.cellHeight=sheet.naturalHeight/Math.ceil(frames/idleCell.columns);
          }
        }
      } catch (error) {console.warn('Meow rig:',error);return;}
    }
    if (!this.isConnected) return;
    live.add(this);
    // A single move may reparent twice before paint. Resolve the final seat on the next tick.
    if (!this.painted) this.advance(0);
    if (document.body.classList.contains('meow-cafe')) warmFlightSheet(this.asset);
    wakeCats();
  }
  disconnectedCallback() {
    live.delete(this);
    if (this.napTime>0) this.wakeOnRope();
  }
  wakeOnRope() {
    if (this.napTime>0) {
      ropeNappers.delete(this);
      this.removeAttribute('data-dozing');
    }
    this.napTime=0;
    this.ropeWait=12+18*this.phase;
  }
  ropeIdle(dt,seat) {
    if (this.napTime>0) {
      if (this.napTime>dt) {
        this.napTime-=dt;
        return 'idle4';
      }
      this.wakeOnRope();
    } else {
      this.ropeWait-=dt;
      if (this.ropeWait<=0) {
        if (ropeNappers.size<(isCoarseMobile?1:2) && !boardDragging && !seat.closest('.locked,.cafe-gather')) {
          this.napTime=4+3*Math.random();
          ropeNappers.add(this);
          this.setAttribute('data-dozing','');
          return 'idle4';
        }
        this.ropeWait=3+4*Math.random();
      }
    }
    return 'idle';
  }
  sizeSurface(idle,w=idle?this.cellWidth:frameWidth,h=idle?this.cellHeight:frameHeight) {
    const canvas=this.ctx.canvas;
    if (this.idleSurface===idle && canvas.width===w && canvas.height===h) return;
    this.idleSurface=idle;
    // Both surfaces share the same foot anchor. Only a live pose needs the
    // transparent space above the head for jumping and sleep particles.
    const bottom=idle?footLine-idleCell.y-idleCell.height:footLine-frameHeight;
    canvas.width=w;
    canvas.height=h;
    Object.assign(canvas.style,{width:w+'%',height:h+'%',left:(100-w)/2+'%',
      bottom:bottom+'%',transformOrigin:'50% '+(100*(h+bottom)/h)+'%'});
    canvas.part.toggle('baked-idle',idle);
  }
  paintIdle() {
    const {columns,fps}=idleCell;
    const count=Math.ceil(this.duration*fps);
    const raw=Math.floor(this.idleTime/this.duration*count)%count;
    const cell=IDLE_STRIDE>1 ? Math.floor(raw/IDLE_STRIDE)*IDLE_STRIDE : raw;
    if (this.cell===cell) return;
    this.cell=cell;
    this.sizeSurface(true);
    const w=this.cellWidth,h=this.cellHeight;
    this.ctx.clearRect(0,0,w,h);
    this.ctx.drawImage(this.sheet,cell%columns*w,Math.floor(cell/columns)*h,w,h,0,0,w,h);
  }
  paintFlight(mode,track,dt) {
    const sheet=this.asset.flightSheet;
    const count=Math.ceil(track.animation.duration*flightCell.fps);
    const rows=Math.ceil(count/flightCell.columns);
    const w=sheet.naturalWidth/flightCell.columns, h=sheet.naturalHeight/(2*rows);
    if (mode!==this.flightDirection) {
      // Keep the exact outgoing drawing, including an interrupted turn or nap.
      // The live Spine clock continues underneath for the following landing.
      const old=this.ctx.canvas;
      if (this.painted) {
        this.flightFrom ??=document.createElement('canvas');
        this.flightFrom.width=old.width;
        this.flightFrom.height=old.height;
        this.flightFrom.getContext('2d').drawImage(old,0,0);
        this.fromTop=this.idleSurface?idleCell.y+idleCell.height-old.height:frameHeight-old.height;
      }
      this.flightAge=this.painted?0:.13;
      this.flightDirection=mode;
      this.dataset.flightSheet='';
      this.flightFrame=-1;
      this.sizeSurface(false);
      this.cell=-1;
    }
    const cell=Math.floor(track.getAnimationTime()/track.animation.duration*count)%count;
    const blended=this.flightAge>=.13;
    this.flightAge+=dt;
    if (blended && this.flightFrame===cell && !this.flightFrom) return;
    const t=Math.min(1,this.flightAge/.13);
    const weight=t*t*(3-2*t);
    if (weight===1) this.sizeSurface(false,w,h);
    const cw=this.ctx.canvas.width,ch=this.ctx.canvas.height;
    this.ctx.clearRect(0,0,cw,ch);
    if (this.flightFrom && weight<1) {
      this.ctx.globalAlpha=1-weight;
      this.ctx.drawImage(this.flightFrom,(cw-this.flightFrom.width)/2,this.fromTop-frameHeight+ch);
    }
    const row=Math.floor(cell/flightCell.columns)+(mode==='flyLeft'?rows:0);
    this.ctx.globalAlpha=weight;
    this.ctx.drawImage(sheet,cell%flightCell.columns*w,row*h,w,h,(cw-w)/2,ch-h,w,h);
    this.ctx.globalAlpha=1;
    if (weight===1) this.flightFrom=null;
    this.flightFrame=cell;
    this.painted=true;
    if (!this.hasAttribute('data-ready')) this.dataset.ready='';
  }
  paintFlightFast(mode, dt, sheet) {
    const dur=FLY_DURATION[this.dataset.color] ?? 1;
    const count=Math.ceil(dur*flightCell.fps);
    const rows=Math.ceil(count/flightCell.columns);
    const w=sheet.naturalWidth/flightCell.columns, h=sheet.naturalHeight/(2*rows);
    if (mode!==this.flightDirection) {
      this.flightDirection=mode;
      this.flightTime=0;
      this.flightFrame=-1;
      this.dataset.flightSheet='';
      this.cell=-1;
    }
    this.flightTime=((this.flightTime||0)+dt)%dur;
    const cell=Math.floor(this.flightTime/dur*count)%count;
    if (this.flightFrame===cell && this.painted) return;
    this.sizeSurface(false,w,h);
    const row=Math.floor(cell/flightCell.columns)+(mode==='flyLeft'?rows:0);
    this.ctx.clearRect(0,0,w,h);
    this.ctx.drawImage(sheet,cell%flightCell.columns*w,row*h,w,h,0,0,w,h);
    this.flightFrame=cell;
    this.painted=true;
    if (!this.hasAttribute('data-ready')) this.dataset.ready='';
  }
  startActor() {
    this.actor=createActor(this.asset);
    const track=this.actor.state.getCurrent(0);
    track.trackTime=this.idleTime;
    this.actor.state.apply(this.actor.skeleton);
    this.actor.skeleton.updateWorldTransform();
  }
  advance(dt) {
    const seat=this.parentElement;
    // Mobile gameplay fast-path: pure 2D pre-baked spritesheets (idle.webp + flight.webp)
    // with zero live WebGL Spine readbacks, zero SkeletonJson parsing, and zero GC spikes.
    if (isCoarseMobile && this.sheet && !seat?.classList.contains('salon-cat')) {
      const mode=this.dataset.pose || 'idle';
      const fSheet=flightImages.get(this.dataset.color) || this.asset?.flightSheet;
      if ((mode==='flyLeft' || mode==='flyRight') && fSheet) {
        this.paintFlightFast(mode,dt,fSheet);
        return;
      }
      if (this.flightDirection) {
        this.flightDirection=null;
        this.flightFrame=-1;
        delete this.dataset.flightSheet;
      }
      if ((boardDragging || harvestDepth > 0) && this.painted && seat?.classList.contains('cat-seat') && !seat.classList.contains('selected')) {
        return;
      }
      this.idleTime=(this.idleTime+dt*this.tempo)%this.duration;
      if (paintBackground || this.cell<0 || !seat?.classList.contains('cat-seat')) this.paintIdle();
      if (!this.painted) {this.dataset.ready='';this.painted=true;}
      return;
    }
    // On mobile touch devices, completely freeze stationary rope cats while dragging or harvesting
    // so 100% of frame budget goes to silky 60 FPS drag & jump-into-bed (no WebGL/2D uploads).
    if (isCoarseMobile && (boardDragging || harvestDepth > 0) && this.painted && seat?.classList.contains('cat-seat') && !seat.classList.contains('selected')) {
      return;
    }
    let mode=this.dataset.pose || (seat?.classList.contains('selected')?'select':'idle');
    if (!this.dataset.pose && mode==='idle' && seat?.classList.contains('cat-seat')) {
      mode=this.ropeIdle(dt,seat);
    } else if (this.napTime>0) this.wakeOnRope();
    // Keep the pose on the live rig so a sleeping cat can be picked up
    // mid-stretch without losing its foot anchor when reparented.
    const lying=mode==='idle4' && (this.napTime>0 || seat?.id==='quota' || seat?.classList.contains('salon-cat'));
    const target=lying ? 1 : 0;
    if (this.recline!==target) {
      const step=dt/.34;
      this.recline=lying ? Math.min(1,this.recline+step) : Math.max(0,this.recline-step);
      const lean=this.recline*this.recline*(3-2*this.recline);
      this.ctx.canvas.style.transform=lean ? `rotate(${-6*lean}deg) scale(${1+.06*lean},${1-.26*lean})` : '';
    }
    // Start opening the eyes and lifting the head before the standing clip.
    // Re-read selection each frame so cancelling or dragging interrupts immediately.
    if (mode==='select' && this.recline>.55) mode='idle';
    if (this.sillTime>0) {
      if (seat?.id==='quota' && mode==='idle') {
        this.sillTime-=dt;
        if (this.sillTime>0) mode=this.lastSillClip;
      } else this.sillTime=0;
    }
    if (mode==='select' && this.mode!=='select' && !this.dataset.pose) {
      this.selectAge=(this.selectAge??0)+dt;
      if (this.selectAge<Math.min(.09,.025*Number(seat.dataset.liftOrder||0))) mode='idle';
    } else this.selectAge=0;
    if (mode!==this.mode) {
      if (!this.actor) this.startActor();
      const earlyCancel=this.mode==='select' && this.actor.clock<.15;
      const wasResting=this.mode==='idle2' || this.mode==='idle3' || this.mode==='idle4' ||
        this.mode==='petHop' || this.mode==='nuzzleRight' || this.mode==='nuzzleLeft' ||
        this.mode==='lookRight' || this.mode==='lookLeft';
      const next=mode==='idle' && !earlyCancel && !wasResting ? 'land' : mode;
      const mix=this.mode==='idle4' && mode==='idle' ? .32 : mode==='select' ? .18 : mode==='idle' ? .16 : .13;
      this.actor.setMode(next,{mix});
      this.sleepElapsed=0;
      this.mode=mode;
    }
    if (this.actor) {
      const resting=mode==='idle4' && (seat?.id==='quota' || seat?.classList.contains('salon-cat') || seat?.classList.contains('cafe-litter') || this.napTime>0);
      if (resting) {
        this.sleepElapsed=(this.sleepElapsed??0)+dt;
        if (this.sleepElapsed<1/18 && this.painted && this.recline===1 && this.actor.clock>.34) return;
        dt=this.sleepElapsed;
        this.sleepElapsed=0;
      }
      const current=this.actor.state.getCurrent(0);
      if (this.flightDirection===mode && this.actor.mode===mode && !this.actor.pendingMode && !current.mixingFrom && !current.next) {
        this.actor.state.update(dt);
        this.actor.skeleton.update(dt);
        this.actor.clock+=dt;
      } else this.actor.update(resting ? dt*this.tempo : dt);
      const track=this.actor.state.getCurrent(0);
      if ((mode==='flyLeft' || mode==='flyRight') && this.actor.mode===mode && this.asset.flightSheet &&
        (seat?.parentElement===document.body || seat?.classList.contains('cafe-litter') || this.classList.contains('sill-hopping'))) {
        this.paintFlight(mode,track,dt);
        return;
      }
      if (this.sheet && mode==='idle' && track.animation.name==='idle1' && !track.mixingFrom) {
        this.idleTime=track.getAnimationTime()%this.duration;
        this.actor=null;
      }
    }
    if (this.flightDirection) {
      this.flightDirection=null;
      this.flightFrom=null;
      delete this.dataset.flightSheet;
    }
    if (!this.actor && this.sheet) {
      this.idleTime=(this.idleTime+dt*this.tempo)%this.duration;
      if (paintBackground || this.cell<0 || !seat?.classList.contains('cat-seat')) this.paintIdle();
    } else {
      if (!this.actor) this.startActor();
      // Keep the two authored Spine particles within the cat's lane. Their
      // attachment, rotation, stagger and alpha all come from the idle4 clip.
      for (const slot of this.actor.sleepMarks) {
        if (mode!=='idle4') {slot.color.a=0;continue;}
        const bone=slot.bone, bounds=this.asset.bounds;
        const center=(bounds.minX+bounds.maxX)/2;
        bone.worldX=center+(bone.worldX-center)*.72;
        bone.worldY+=Math.max(bounds.width,bounds.height)*.22;
        slot.color.r*=.89; slot.color.g*=.76;
        bone.a*=.95; bone.b*=.95; bone.c*=.95; bone.d*=.95;
      }
      this.sizeSurface(false);
      this.poseDt=dt;
      pendingPoses.push(this);
      if (!collectingPoses) paintPendingPoses();
      this.cell=-1;
    }
    if (!this.painted) {this.dataset.ready='';this.painted=true;}
  }
}

export function wakeCats() {
  if (!document.hidden && live.size && !frame) frame=requestAnimationFrame(tick);
}
document.addEventListener('visibilitychange',()=>{last=0;wakeCats();});
customElements.define('cafe-cat',CafeCat);
