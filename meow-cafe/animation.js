import {assetUrl, mysteryBag} from './plush-art.js';

/** Canvas presentation, using CSS viewport coordinates. The game owns rules and progress. */
const EFFECTS = './assets/effects/';
const PETALS = ['petal_01.png', 'petal_02.png'].map(name => EFFECTS + name);
const STAR = EFFECTS + 'ef_point_004.png';
const TWINKLE = EFFECTS + 'star.png';
const COIN = EFFECTS + 'bonus_coin.png';

// Collection beats in seconds from the first burst.
const BURST_END = .4;
const FLOAT_TIME = .26;
const FLOWER_FLIGHT = .35;
const BOUQUET_START = BURST_END + FLOAT_TIME + FLOWER_FLIGHT;
const SHIFT_START = BOUQUET_START + .16;
const CLAW_GRIP = .76, CLAW_RELEASE = 1.28, CLAW_CYCLE = 1.5;
const TRAIL_LIFE = .2;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t;
const center=r=>({x:r.left+r.width/2,y:r.top+r.height/2});
const ease=t=>1-(1-t)**3;
export function reducedMotion() {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

export function sampleCollectionMotion(home, mouth, index, age, unit = 1, pose = {}) {
  if (age < FLOAT_TIME) {
    const t = clamp(age / FLOAT_TIME);
    const e = t * t * (3 - 2 * t);
    pose.x = home.x;
    pose.y = home.y - 12 * unit * e;
    pose.scale = mix(1, 1.08, e);
    pose.flight = false;
    pose.done = false;
  } else {
    const u = clamp((age - FLOAT_TIME) / FLOWER_FLIGHT);
    const e = 1 - Math.cos(u * Math.PI / 2);
    const direction = index % 2 ? 1 : -1;
    const wave = direction * 50 * unit * 1.2 ** Math.floor(index / 2) * .7 ** Math.floor(e * 2);
    const shrink = 1 - Math.cos(clamp(u / .7) * Math.PI / 2);
    pose.x = mix(home.x, mouth.x, e) + wave * Math.sin(e * 2 * Math.PI);
    pose.y = mix(home.y - 12 * unit, mouth.y, e);
    pose.scale = mix(1, .55, shrink);
    pose.flight = true;
    pose.done = u >= 1;
  }
  return pose;
}

/** A replenished rope can collect again within the same move. Its two
 * collections get separate beats at the same anchor, in quota order. */
export function collectionSchedule(deposits, firstClaw = .6) {
  const occupied = new Set();
  const pictured = new Set();
  let offset = 0;
  let stagger = 0;
  let nextClaw=firstClaw;
  const clips = deposits.map((beat,index) => {
    if (occupied.has(beat.col)) {
      offset = nextClaw + .10;
      stagger = 0;
      occupied.clear();
    }
    const delay = offset + stagger;
    occupied.add(beat.col);
    const replacement = pictured.has(beat.col);
    pictured.add(beat.col);
    stagger += .055;
    const clawStart=Math.max(nextClaw,delay+.6), pace=index===0 && firstClaw<=.6 ? 1 : .72;
    const arrival=clawStart+CLAW_CYCLE*pace;
    nextClaw=arrival;
    return {beat, delay, replacement, clawStart, pace, arrival};
  });
  const lastDelay = clips.at(-1)?.delay ?? 0;
  const events = clips.flatMap(({beat, delay, clawStart, pace, arrival}) => [
    {kind: 'burst', at: delay, beat},
    {kind: 'handoff', at: delay + BOUQUET_START, beat},
    {kind:'motor',at:clawStart,beat},
    {kind:'grip',at:clawStart+(CLAW_GRIP-.07)*pace,beat},
    {kind:'tray',at:clawStart+CLAW_GRIP*pace,beat},
    {kind: 'arrival', at: arrival, beat},
  ]);
  if (clips.length) events.push({kind: 'shift', at: lastDelay + SHIFT_START});
  events.sort((a, b) => a.at - b.at);
  return {clips, events, duration: clips.length ? nextClaw+.26 : 0};
}

const cache = new Map();
function load(src) {
  if (!src) return Promise.resolve(null);
  if (!cache.has(src)) {
    cache.set(src, new Promise(resolve => {
      const image = new Image();
      image.onload = async () => {
        try { await image.decode?.(); } catch {}
        resolve(image);
      };
      image.onerror = () => resolve(null);
      image.src = src;
    }));
  }
  return cache.get(src);
}
function overlay(effect) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const w = innerWidth, h = innerHeight;
  const dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(1800000 / (w * h)));
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.scale(dpr, dpr);
  Object.assign(canvas.style, {position: 'fixed', inset: 0, width: w + 'px', height: h + 'px',
    pointerEvents: 'none', zIndex: 10000});
  canvas.setAttribute('aria-hidden', 'true');
  canvas.setAttribute('data-effect', effect);
  document.body.append(canvas);
  return {canvas, ctx, w, h};
}
function frames(duration, draw, alive = () => true) {
  return new Promise((resolve, reject) => {
    let start;
    function frame(now) {
      try {
        if (!alive()) return resolve();
        start ??= now;
        const age = (now - start) / 1000;
        draw(Math.min(age, duration));
        if (age < duration) requestAnimationFrame(frame);
        else resolve();
      } catch (error) {
        reject(error);
      }
    }
    requestAnimationFrame(frame);
  });
}

function sprite(c,img,x,y,w,h,s=1,alpha=1){if(!img)return;c.save();c.globalAlpha=clamp(alpha);const fit=Math.min(w/img.width,h/img.height),dw=img.width*fit*s,dh=img.height*fit*s;c.drawImage(img,x-dw/2,y-dh/2,dw,dh);c.restore();}

const tintedPetals = new Map();
function tintPetal(image, color) {
  if (!image) return null;
  const key = image.src + color;
  if (!tintedPetals.has(key)) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 48;
    const ctx = tile.getContext('2d');
    if (!ctx) return image;
    ctx.drawImage(image, 0, 0, 48, 48);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.globalAlpha = .76;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 48, 48);
    tintedPetals.set(key, tile);
  }
  return tintedPetals.get(key);
}

function particles(rects, unit, {delay = .04, petals = 7, speed = 1} = {}) {
  if (!rects.length) return [];
  const count = Math.min(30, rects.length * petals);
  const homes = rects.map(center);
  return Array.from({length: count}, (_, i) => {
    const home = homes[i % homes.length];
    const direction = i * 2.39996;
    const velocity = (140 + (i * 73 % 211)) * speed * unit;
    return {x: home.x, y: home.y, vx: Math.cos(direction) * velocity,
      vy: Math.sin(direction) * velocity, start: delay + (i % homes.length) * .025 + (i * 7 % 11) * .009,
      life: .48 + (i * 3 % 7) * .056, size: (16 + i % 5 * 3) * unit,
      rotation: direction, spin: (i % 2 ? 1 : -1) * (4 + i % 5), unit, kind: i % 5 === 0 ? 2 : i % 2};
  });
}
function drawParticles(ctx, items, textures, color, time) {
  for (const p of items) {
    const age = time - p.start;
    if (age < 0 || age >= p.life) continue;
    const travel = age / (1 + 1.3 * age);
    const e = age / p.life;
    const alpha = clamp(age / .055) * clamp((1 - e) / .3);
    ctx.save();
    ctx.translate(p.x + p.vx * travel, p.y + p.vy * travel + 45 * p.unit * age * age);
    ctx.rotate(p.rotation + age * p.spin);
    if (textures[p.kind]) {
      const grow = p.kind === 2 ? Math.sin(e * Math.PI) * 1.12 : 1 - e * .35;
      sprite(ctx, textures[p.kind], 0, 0, p.size, p.size, grow, alpha);
    } else {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size * .27, p.size * .15, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
async function particleTextures() {
  return Promise.all([...PETALS, STAR, TWINKLE].map(load));
}

function drawRibbon(ctx, bloom, clip, age, index) {
  const first = Math.max(FLOAT_TIME, age - TRAIL_LIFE);
  const last = Math.min(FLOAT_TIME + FLOWER_FLIGHT, age);
  if (last <= first) return;
  const {mouth, unit, color} = clip;
  const {home, ribbon} = bloom;
  const tail = ribbon[0], head = ribbon.at(-1);
  for (let i = 0; i < ribbon.length; i++) {
    const t = mix(first, last, i / (ribbon.length - 1));
    sampleCollectionMotion(home, mouth, index, t, unit, ribbon[i]);
    ribbon[i].width = bloom.rect.width * .1575 * clamp(1 - (age - t) / TRAIL_LIFE);
  }
  if (Math.hypot(head.x - tail.x, head.y - tail.y) < 1) return;
  for (let i = 0; i < ribbon.length; i++) {
    const point = ribbon[i], left = ribbon[Math.max(0, i - 1)], right = ribbon[Math.min(ribbon.length - 1, i + 1)];
    const dx = right.x - left.x, dy = right.y - left.y;
    const thickness = point.width / (2 * (Math.hypot(dx, dy) || 1));
    point.ox = -dy * thickness;
    point.oy = dx * thickness;
  }
  const fill = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
  fill.addColorStop(0, clip.trailFade);
  fill.addColorStop(1, color);
  ctx.save();
  ctx.fillStyle = fill;
  ctx.globalAlpha = .75 * clamp(1 - (age - last) / TRAIL_LIFE);
  ctx.beginPath();
  ctx.moveTo(tail.x + tail.ox, tail.y + tail.oy);
  for (const point of ribbon) ctx.lineTo(point.x + point.ox, point.y + point.oy);
  for (let i = ribbon.length - 1; i >= 0; i--) {
    const point = ribbon[i];
    ctx.lineTo(point.x - point.ox, point.y - point.oy);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

const smooth = t => {t=clamp(t);return t*t*(3-2*t);};
const rate = t => t<=0||t>=1 ? 0 : 6*t*(1-t);
const bump = t => t<=0||t>=1 ? 0 : Math.sin(Math.PI*t);
function clawPose(clip,time){
  const age=(time-clip.clawStart)/clip.pace, {goal,home,beat}=clip;
  const u=beat.paperUnit??clip.unit, top=beat.paperTop??0;
  const pickupX=home.x, from=clip.fromX, restY=top+207*u, carryY=top+191*u;
  const phase=(age-.94)/.34;
  const carriage=mix(mix(from,pickupX,smooth(age/.36)),goal.x,smooth(phase));
  let y=mix(restY,top+264*u,smooth((age-.28)/.38))+2.5*u*bump((age-.66)/.16);
  y=mix(y,carryY,ease(clamp((age-.76)/.30)))-3*u*bump((age-.99)/.22);
  y=mix(y,restY,smooth((age-1.28)/.22));
  const speed=rate(age/.36)/.36*(pickupX-from)+rate(phase)/.34*(goal.x-pickupX);
  const rock=(t,d)=>t<=0?0:Math.max(-5*u,Math.min(5*u,.03*d))*Math.exp(-7*t)*Math.sin(17*t);
  const sway=Math.max(-8*u,Math.min(8*u,-.018*speed))+rock(age-.36,pickupX-from)+rock(age-1.28,goal.x-pickupX);
  return {x:carriage+sway,y,carriage,sway,age,u,top,carryY,
    pinch:ease(clamp((age-.6)/.16))*(1-smooth((age-1.28)/.08))};
}
function drawClaw(ctx,clip,time,art){
  const {x,y,u,carriage,pinch,top}=clawPose(clip,time), rail=top+175*u;
  const tilt=Math.atan2(x-carriage,Math.max(1,y-rail));
  function part(img,cx,cy,w,h,rotation=0){
    if(!img)return;ctx.save();ctx.translate(cx,cy);ctx.rotate(rotation);
    ctx.drawImage(img,-w*u/2,-h*u/2,w*u,h*u);ctx.restore();
  }
  part(art[1],(carriage+x)/2,(rail+y)/2,5,Math.hypot(x-carriage,y-rail)/u,-tilt);
  part(art[0],carriage,rail-3*u,22,13);
  part(art[3],x-12*u,y+13*u,19,30,-pinch*.57-tilt);
  part(art[4],x+12*u,y+13*u,19,30,pinch*.57-tilt);
  part(art[2],x,y,25,21,-tilt);
}
function drawCollection(ctx, clip, time) {
  const age = time - clip.delay;
  if (age < 0 || time > clip.arrival+.26) return;
  const {beat, blooms, petals, flower, bouquet, pot, unit, goal, home, mouth} = clip;
  if (clip.replacement && age < BOUQUET_START) {
    sprite(ctx, pot, home.x, home.y, beat.potRect.width, beat.potRect.height);
  }
  for (let i = 0; i < blooms.length; i++) {
    const bloom = blooms[i];
    const {home: start, rect, pose} = bloom;
    if (age < BURST_END) {
      const popAge = age - i * .16 / Math.max(1, blooms.length - 1);
      const pulse = popAge < .12 ? ease(clamp(popAge / .12)) : 1 - ease(clamp((popAge - .12) / .12));
      sprite(ctx, flower, start.x, start.y, rect.width, rect.height, 1 + .5 * pulse);
    } else {
      sampleCollectionMotion(start, mouth, i, age - BURST_END, unit, pose);
      drawRibbon(ctx, bloom, clip, age - BURST_END, i);
      if (!pose.done) sprite(ctx, flower, pose.x, pose.y, rect.width, rect.height, pose.scale);
    }
  }
  drawParticles(ctx, petals, clip.textures, clip.color, age);
  if (beat.final && age < 1.15) {
    const entrance = ease(clamp(age / .18));
    ctx.save();
    ctx.translate(beat.praiseX, beat.quotaRect.bottom + 12 + (1 - entrance) * 9);
    ctx.globalAlpha = entrance * clamp((1.15 - age) / .3);
    ctx.scale(.75 + .25 * entrance, .75 + .25 * entrance);
    ctx.font = '900 23px Noto, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#fffbeb';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.strokeText('Nice!', 0, 0);
    ctx.fillStyle = '#1973bd';
    ctx.fillText('Nice!', 0, 0);
    ctx.restore();
  }
  if(age>=BOUQUET_START && time<clip.arrival){
    const pose=clawPose(clip,time), {u}=pose;
    const emerged=smooth((age-BOUQUET_START)/.24);
    let x=home.x, y=mix(home.y,pose.top+284*u,emerged);
    const size=mix(54*u,Math.min(beat.quotaRect.width,beat.quotaRect.height),
      smooth((pose.age-CLAW_GRIP)/(CLAW_CYCLE-CLAW_GRIP)));
    if(pose.age>=CLAW_GRIP){
      x=pose.x+pose.sway*.35;y=pose.y+20*u;
      if(pose.age>=CLAW_RELEASE){
        const fall=clamp((pose.age-CLAW_RELEASE)/(CLAW_CYCLE-CLAW_RELEASE));
        x=goal.x;y=mix(pose.carryY+20*u,goal.y,fall*fall);
      }
    }
    const potAlpha=1-clamp((pose.age-.82)/.15);
    if(potAlpha>0)sprite(ctx,pot,home.x,home.y,beat.potRect.width,beat.potRect.height,1,potAlpha);
    sprite(ctx,bouquet,x,y,size,size);
  }
  if(time>=clip.arrival)drawParticles(ctx,clip.arrivalSparks,clip.textures,'#ffe77a',time-clip.arrival);

}

export async function animateCollection(beats, onPhase, viewport, alive = () => true, schedule = collectionSchedule(beats)) {
  const {clips, events, duration} = schedule;
  let nextEvent = 0;
  const advance = (time, animated) => {
    while (nextEvent < events.length && events[nextEvent].at <= time) {
      const event = events[nextEvent++];
      onPhase(event.kind, event.beat, animated);
    }
  };
  let layer;
  const stillAligned = () => alive() && viewport.width === innerWidth && viewport.height === innerHeight &&
    viewport.x === scrollX && viewport.y === scrollY;
  try {
    if (reducedMotion() || !stillAligned()) return;
    const textures = await particleTextures();
    const clawArt=await Promise.all(['carriage','cable','head','left','right'].map(n=>load('./assets/modern/claw_'+n+'.webp')));
    const prepared = await Promise.all(clips.map(async (clip,index) => {
      const {beat} = clip;
      const [flower, bouquet, pot] = await Promise.all([beat.flowerSrc, beat.bouquetSrc, beat.potSrc].map(load));
      const home = center(beat.potRect), goal = center(beat.quotaRect);
      const unit = beat.unit, color = beat.color;
      return {...clip, flower, bouquet, pot, home, goal, unit, color,
        fromX:index ? center(clips[index-1].beat.quotaRect).x : beat.clawFrom ?? home.x,
        trailFade: /^#[\da-f]{6}$/i.test(color) ? color + '00' : 'transparent',
        textures: [tintPetal(textures[0], color), tintPetal(textures[1], color), textures[2]],
        mouth: {x: home.x, y: beat.potRect.top + beat.potRect.height * .22},
        blooms: beat.sourceRects.map(rect => ({rect, home: center(rect), pose: {},
          ribbon: Array.from({length: 12}, () => ({}))})),
        petals: particles(beat.sourceRects, unit),
        arrivalSparks: particles([beat.quotaRect], unit, {delay: 0, petals: 6, speed: .45}),
      };
    }));
    if (!stillAligned() || prepared.some(clip => !clip.flower || !clip.bouquet)) return;
    layer = overlay('collection');
    if (!layer) return;
    const {ctx, w, h} = layer;
    await frames(duration, time => {
      advance(time, true);
      ctx.clearRect(0, 0, w, h);
      for (const clip of prepared) drawCollection(ctx, clip, time);
      const carrying=prepared.find(clip=>time>=clip.clawStart && time<clip.arrival);
      if(carrying)drawClaw(ctx,carrying,time,clawArt);
    }, stillAligned);
  } finally {
    layer?.canvas.remove();
    advance(Infinity, false);
  }
}

// Keep each glint in its owner's coordinate system while the rope or card moves.
const glintPositions = [
  [9, 52, -1], [88, 36, 1], [22, 17, -1], [96, 69, 1], [5, 76, -1], [78, 9, 1]
];
const pawGlints = [[18, 84, -1], [85, 90, 1]];
export function playSparkles(host, kind, delay = 0) {
  if (!host?.isConnected || reducedMotion()) return;
  const layer = document.createElement('span');
  layer.className = 'cafe-sparkles';
  layer.dataset.spark = kind;
  layer.setAttribute('aria-hidden', 'true');
  host.append(layer);
  const count = kind === 'victory' ? 6 : kind === 'match' ? 3 : 4;
  const positions = kind === 'sill' ? pawGlints : glintPositions.slice(0, count);
  const animations = positions.map(([x, y, side], i) => {
    const star = document.createElement('i');
    star.style.left = x + '%';
    star.style.top = y + '%';
    layer.append(star);
    return star.animate([
      {opacity: 0, transform: 'translate(-50%,-15%) scale(.35)'},
      {opacity: 1, transform: 'translate(-50%,-55%) scale(1)', offset: .32},
      {opacity: 0, transform: `translate(${-50 + side * 45}%,-125%) scale(.55)`}
    ], {duration: kind === 'sill' ? 280 : kind === 'victory' ? 640 : 430, delay: delay + i * 44, fill: 'both',
      easing: 'cubic-bezier(.25,.65,.35,1)'});
  });
  Promise.allSettled(animations.map(animation => animation.finished)).then(() => layer.remove());
}
export async function animateCoinReward(sourceRect, targetRect) {
  if (reducedMotion() || !sourceRect.width || !targetRect.width) return;
  const coin = await load(COIN);
  if (!coin) return;
  const layer = overlay('reward');
  if (!layer) return;
  const {ctx, w, h} = layer;
  const home = center(sourceRect), goal = center(targetRect);
  const size = Math.min(23, targetRect.height * 1.25);
  try {
    await frames(.62, time => {
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < 3; i++) {
        const t = (time - i * .055) / .51;
        if (t <= 0 || t >= 1) continue;
        const travel = smooth(t);
        const x = mix(home.x, goal.x, travel);
        const y = mix(home.y, goal.y, travel) - Math.sin(t * Math.PI) * size * (1 + i * .17);
        sprite(ctx, coin, x, y, size, size, 1 - travel * .4, Math.min(t / .12, (1 - t) / .1, 1));
      }
    }, () => innerWidth === w && innerHeight === h);
  } finally {
    layer.canvas.remove();
  }
}
/** The two paws meet at the tip of a newly emptied rope. */
export async function animateRopeClap(rope,alive,sound){
  if(!alive())return;
  if(reducedMotion()){sound('rope_clap');return;}
  sound('juice_whoosh',1.16,.32);
  const [left,right,star]=await Promise.all(['clap_paw_left','clap_paw_right','sparkle'].map(name=>load('./assets/modern/'+name+'.webp')));
  if(!alive()||!rope())return;
  const layer=overlay('rope-clap');
  if(!layer){sound('rope_clap');return;}
  const c=layer.ctx;
  let cued=false,interrupted=false,tip,unit;
  function clearNear(e){if(tip&&Math.abs(e.clientX-tip.x)<46*unit)interrupted=true;}
  document.addEventListener('pointerdown',clearNear);
  try{
    await frames(.85,age=>{
      const cord=rope(),rect=cord.getBoundingClientRect(),board=cord.closest('main').getBoundingClientRect();
      unit=board.width/540;
      tip={x:rect.left+rect.width/2,y:rect.bottom};
      const x=clamp(tip.x,board.left+65*unit,board.right-65*unit),y=tip.y-19*unit;
      c.clearRect(0,0,layer.w,layer.h);
      const sweep=smooth(age/.28);
      sprite(c,star,tip.x,mix(rect.top,tip.y,sweep),24*unit,86*unit,1,Math.sin(Math.PI*sweep));
      if(age<.18)return;
      const meet=smooth((age-.18)/.24),part=smooth((age-.42)/.31);
      const gap=(48-28*meet+24*part)*unit,alpha=clamp((age-.18)/.095)*(1-part);
      const size=unit*60*(.87+.13*meet+.12*Math.sin(Math.PI*clamp((age-.42)/.16))-.18*part);
      for(const side of [-1,1]){
        c.save();c.translate(x+side*gap,y+(11*(1-meet)-17*part)*unit);
        c.rotate(side*(15-26*meet+19*part)*Math.PI/180);
        sprite(c,side===-1?left:right,0,0,size,size,1,alpha);c.restore();
      }
      if(age<.42)return;
      if(!cued){cued=true;sound('rope_clap');}
      const hit=clamp((age-.42)/.43);
      for(let i=0;i<5;i++){
        const angle=i*1.26+.3,r=(14+40*hit)*unit,sz=(15+6*Math.sin(Math.PI*hit))*unit;
        sprite(c,star,x+r*Math.cos(angle),y+r*Math.sin(angle),sz,sz,1,1-hit);
      }
    },()=>!interrupted&&alive()&&!!rope());
  }finally{document.removeEventListener('pointerdown',clearNear);layer.canvas.remove();}
}

/** Scale and visibility of the toy underneath a hidden bag. */
export function sampleReveal(t){
  const age=clamp((t-.16)/.34);
  const scale=age<.36?mix(.82,1.13,smooth(age/.36)):mix(1.13,1,smooth((age-.36)/.64));
  return {scale,alpha:1,shown:t>=.16,complete:t>=.50};
}
const activeReveals=new Map();
export function cancelReveal(element){activeReveals.get(element)?.();}
export function cancelAllReveals(){for(const cancel of [...activeReveals.values()])cancel();}
export async function animateReveal(element,{questionSrc=assetUrl(mysteryBag),onCue,onStart}={}){
  if(!element)return;
  cancelReveal(element);
  if(reducedMotion()){onCue?.();return;}
  const img=element.matches('img')?element:element.querySelector('img');
  if(!img)return;
  const old=element.style.opacity;
  let layer,cancelled=false,started=false,cued=false;
  function cancel(){
    if(cancelled)return;
    cancelled=true;element.style.opacity=old;layer?.canvas.remove();
    if(activeReveals.get(element)===cancel)activeReveals.delete(element);
  }
  activeReveals.set(element,cancel);element.style.opacity='0';
  try{
    const [pet,bag,glint]=await Promise.all([load(img.currentSrc||img.src),load(questionSrc),load(TWINKLE)]);
    if(cancelled||!element.isConnected)return;
    if(!pet||!bag||!(layer=overlay('reveal'))){onCue?.();return;}
    const c=layer.ctx;
    await frames(.50,age=>{
      const rect=img.getBoundingClientRect(),p=center(rect),size=Math.min(rect.width,rect.height);
      if(!started){started=true;onStart?.(rect);}
      if(!cued&&age>=.05){cued=true;onCue?.();}
      c.clearRect(0,0,layer.w,layer.h);
      const pose=sampleReveal(age);
      if(pose.shown){
        sprite(c,pet,p.x,p.y,rect.width,rect.height,pose.scale);
        const t=clamp((age-.16)/.34), spread=size*(.35+.17*ease(t));
        for(const [x,y] of [[-1,-.45],[.8,-.8],[1,.3],[-.86,.55]]){
          sprite(c,glint,p.x+x*spread,p.y+y*spread,size*.17,size*.17,1,Math.sin(Math.PI*t));
        }
        return;
      }
      const x=p.x+(age>.1?Math.sin(age*120)*size*.008:0);
      sprite(c,bag,x,p.y,rect.width,rect.height);
      if(age<=.065)return;
      c.strokeStyle='#fff5b9';c.lineWidth=Math.max(1,size*.018);
      for(const side of [-1,1]){
        c.beginPath();c.moveTo(x+side*.22*size,p.y-.30*size);
        c.lineTo(x+side*.06*size,p.y-.08*size);c.lineTo(x+side*.17*size,p.y+.18*size);c.stroke();
      }
    },()=>!cancelled&&element.isConnected);
  }finally{cancel();}
}
