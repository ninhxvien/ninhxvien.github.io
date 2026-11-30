/** Genuine Spine 3.8.95 rigs; no raster pose substitution. See vendor/SPINE-LICENSE.txt. */
import {spine} from './vendor/spine-canvas-3.8.js';

export {spine};
export const CAT_COLORS=['siamese','brown','orange','lightblue','blue','white','pink','purple','red','green','yellow','black'];
export const CAT_ID_MAP={0:'blue',1:'blue',2:'red',3:'purple',4:'pink',5:'green',6:'yellow',7:'brown',8:'lightblue',9:'siamese',10:'black',11:'orange',12:'white'};
export const ANIMATIONS={idle:'idle1',select:'active',flyRight:'fly 右',flyLeft:'fly 左',drag:'fly 右',land:'landing',unselect:'landing',cancel:'landing',complete:'集齐动画',completeIdle:'集齐动画_待机',petHop:'集齐动画',nuzzleRight:'向右蹭',nuzzleLeft:'向左蹭',lookRight:'向右上方看',lookLeft:'向左上方看',rest:'idle1'};
const SELECT_START=.055,LAND_START=.15,REST_TINT=.8,TINT_SECONDS=.3;
const aliases={cyan:'lightblue',lightBlue:'lightblue',darkblue:'blue',darkBlue:'blue',tan:'siamese'};
const cache=new Map(), resolvedCache=new Map();
const base=()=>new URL('./cats/',import.meta.url);
async function read(url,type){const r=await fetch(url);if(!r.ok)throw Error(`Cat asset ${r.status}: ${url}`);return r[type]();}
async function bitmap(url){const img=new Image();img.decoding='async';img.src=url;await img.decode();return img;}
export function getCachedCat(colorName){
 const name=CAT_ID_MAP[colorName]||aliases[colorName]||colorName;
 return resolvedCache.get(name)||null;
}
export async function loadCat(colorName){
 const name=CAT_ID_MAP[colorName]||aliases[colorName]||colorName;
 if(!CAT_COLORS.includes(name))throw Error(`Unknown cat: ${name}`);
 if(cache.has(name))return cache.get(name);
 const promise=(async()=>{
  const dir=new URL(name+'/',base()),textureURL=new URL('fur.webp',dir),[json,atlasText,image]=await Promise.all([read(new URL('cat.json',dir),'json'),read(new URL('cat.atlas',dir),'text'),bitmap(textureURL)]);
  if(!json.skeleton.spine.startsWith('3.8.'))throw Error('Expected Spine 3.8 export');
  const texture=new spine.canvas.CanvasTexture(image),atlas=new spine.TextureAtlas(atlasText,()=>texture);
  const data=new spine.SkeletonJson(new spine.AtlasAttachmentLoader(atlas)).readSkeletonData(json);
  const asset={name,data,atlas,image,textureURL,animations:data.animations.map(a=>a.name),version:json.skeleton.spine};
  const actor=new MeowActor(asset);asset.bounds=measure(actor);resolvedCache.set(name,asset);return asset;
 })();cache.set(name,promise);try{return await promise}catch(e){cache.delete(name);throw e}
}
export function createActor(asset,options={}){return new MeowActor(asset,options);}
export class MeowActor {
 constructor(asset,options={}){
  this.asset=asset;this.skeleton=new spine.Skeleton(asset.data);this.skeleton.setToSetupPose();
  this.sleepMarks=this.skeleton.slots.filter(slot=>/^(shuijiao|zzz|睡觉z)2?$/.test(slot.data.name));
  this.stateData=new spine.AnimationStateData(asset.data);this.stateData.defaultMix=.12;
  this.state=new spine.AnimationState(this.stateData);this.mode=null;this.clock=0;this.clip=null;this.tint=1;
  this.setMode(options.mode||'idle');if(options.phase){this.update(options.phase)}
 }
 setMode(mode,options={}){
  if(mode===this.mode&&!options.restart){this.pendingMode=null;return this;}
  // Rapid taps coalesce while the official runtime finishes existing blends.
  let depth=0;for(let t=this.state.getCurrent(0);t;t=t.mixingFrom)depth++;
  if(depth>=6){this.pendingMode={mode,options};return this;}
  this.pendingMode=null;
  let clip=ANIMATIONS[mode]||mode;if(!this.asset.data.findAnimation(clip))clip=this.asset.data.animations.find(a=>a.name.replace(/\s/g,'')===clip.replace(/\s/g,''))?.name||clip;if(!this.asset.data.findAnimation(clip))throw Error(`Unknown animation: ${clip}`);
  this.mode=mode;this.clip=clip;this.clock=0;
  const oneShot=['select','land','unselect','cancel','complete','petHop','nuzzleRight','nuzzleLeft','lookRight','lookLeft'];
  const loop=options.loop??!oneShot.includes(mode);
  const entry=this.state.setAnimation(0,clip,loop);entry.mixDuration=options.mix??(mode==='land'?.05:mode==='select'||mode==='idle'?.08:.12);
  // Keep the anticipation in the stand-up. Queue the hold once so taps can
  // interrupt either phase without restarting the same hop.
  // `landing` first holds the body at flight height for 0.15 s (all 12 rigs), after the flight box
  // has already stopped on the shelf: the cat hung there, then dropped. Start at the drop.
  // The rest state uses slow seated breathing. The idle4 clip supplies sleep.
  this.tint=mode==='rest'?REST_TINT:1;if(mode==='rest')entry.timeScale=.5;
  if(mode==='land'&&clip===ANIMATIONS.land)entry.trackTime=LAND_START;
  if(mode==='select'&&clip===ANIMATIONS.select){entry.trackTime=SELECT_START;entry.timeScale=1.16;if(this.asset.data.findAnimation('active_x'))this.state.addAnimation(0,'active_x',true,0);}
  if(['land','unselect','cancel','petHop','nuzzleRight','nuzzleLeft','lookRight','lookLeft'].includes(mode))this.state.addAnimation(0,'idle1',true,0);
  if(mode==='complete')this.state.addAnimation(0,'集齐动画_待机',true,0);
  this.state.apply(this.skeleton);this.skeleton.updateWorldTransform();return this;
 }
 update(dt){
  // A suspended tab must not jump through selection/landing transitions.
  let remaining=Math.max(0,Math.min(Number.isFinite(dt)?dt:0,.1));
  while(remaining>1e-8){
   const step=Math.min(remaining,1/60);
   const entry=this.state.getCurrent(0);
   if(this.mode==='select' && entry.animation.name===ANIMATIONS.select){
    // The seated and standing drawings exchange within a handful of frames.
    // Slow this part of the rise and retain the responsive initial crouch.
    const weight=Math.max(0,1-Math.abs(entry.trackTime-.335)/.195);
    entry.timeScale=1.16-.5*weight*weight*(3-2*weight);
   }
   this.state.update(step);
   this.state.apply(this.skeleton);
   this.skeleton.update(step);
   this.skeleton.updateWorldTransform();
   this.clock+=step;remaining-=step;
   const c=this.skeleton.color;
   if(c.r!==this.tint){
    const delta=step*(1-REST_TINT)/TINT_SECONDS;
    c.r=c.g=c.b=c.r<this.tint?Math.min(this.tint,c.r+delta):Math.max(this.tint,c.r-delta);
   }
   if(this.pendingMode){
    const pending=this.pendingMode;
    this.setMode(pending.mode,pending.options);
   }
  }
  this.clip=this.state.getCurrent(0)?.animation.name||this.clip;return this;
 }
}
// measure() runs for every live cat every frame: one shared scratch buffer, not an array per slot.
let scratch=new Float32Array(256);
function verticesFor(slot,a){
 const n=a instanceof spine.RegionAttachment?8:a.worldVerticesLength;
 if(scratch.length<n)scratch=new Float32Array(n);const v=scratch;
 if(a instanceof spine.RegionAttachment)a.computeWorldVertices(slot.bone,v,0,2);
 else a.computeWorldVertices(slot,0,n,v,0,2);
 return n;
}
// The rig crossfades seated and standing drawings. A foot that is fading out
// should lose its influence on the camera at the same rate as its opacity.
const floorSamples=[];
export function measure(actor){
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 let opaqueFloor=Infinity,count=0,mass=0,moment=0;
 for(const slot of actor.skeleton.drawOrder){
  if(actor.sleepMarks.includes(slot))continue; // Drifting particles never frame the body.
  const a=slot.getAttachment();
  if(!slot.bone.active||!a||!(a instanceof spine.RegionAttachment||a instanceof spine.MeshAttachment))continue;
  const alpha=slot.color.a*a.color.a;
  if(alpha<.005)continue;
  const n=verticesFor(slot,a),v=scratch;
  let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity;
  for(let i=0;i<n;i+=2){
   left=Math.min(left,v[i]);right=Math.max(right,v[i]);
   bottom=Math.min(bottom,v[i+1]);top=Math.max(top,v[i+1]);
  }
  minX=Math.min(minX,left);maxX=Math.max(maxX,right);
  minY=Math.min(minY,bottom);maxY=Math.max(maxY,top);
  const weight=alpha*(right-left)*(top-bottom);
  mass+=weight;moment+=weight*(bottom+top)*.5;
  if(alpha>=.999){opaqueFloor=Math.min(opaqueFloor,bottom);continue;}
  const sample=floorSamples[count]??(floorSamples[count]={});
  let j=count++;
  while(j>0 && floorSamples[j-1].y>bottom){floorSamples[j]=floorSamples[j-1];j--;}
  sample.y=bottom;sample.alpha=alpha;floorSamples[j]=sample;
 }
 let coverage=0,weightedFloor=0;
 for(let i=0;i<count && floorSamples[i].y<opaqueFloor;i++){
  const {y,alpha}=floorSamples[i];
  if(alpha<=coverage)continue;
  weightedFloor+=y*(alpha-coverage);coverage=alpha;
 }
 const supportY=Number.isFinite(opaqueFloor)?weightedFloor+(1-coverage)*opaqueFloor:
  coverage?weightedFloor/coverage:minY;
 return {x:minX,y:minY,width:maxX-minX,height:maxY-minY,minX,minY,maxX,maxY,supportY,centerY:mass?moment/mass:(maxY+minY)*.5};
}
const quad=[0,1,2,2,3,0],buffers=new WeakMap(),tints=new WeakMap();
function tinted(image,r,g,b){
 if(r>.999&&g>.999&&b>.999)return image;
 const key=[r,g,b].map(v=>Math.round(Math.max(0,Math.min(1,v))*255)).join(',');
 let map=tints.get(image);if(!map)tints.set(image,map=new Map());if(map.has(key))return map.get(key);
 const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const cx=c.getContext('2d');
 cx.drawImage(image,0,0);cx.globalCompositeOperation='multiply';cx.fillStyle=`rgb(${key})`;cx.fillRect(0,0,c.width,c.height);
 cx.globalCompositeOperation='destination-in';cx.drawImage(image,0,0);if(map.size>=32)map.delete(map.keys().next().value);map.set(key,c);return c;
}
function triangle(ctx,img,v,uv,ia,ib,ic,pad){
 let x0=v[ia],y0=v[ia+1],x1=v[ib],y1=v[ib+1],x2=v[ic],y2=v[ic+1];
 const u0=uv[ia]*img.width,v0=uv[ia+1]*img.height,u1=uv[ib]*img.width-u0,v1=uv[ib+1]*img.height-v0,u2=uv[ic]*img.width-u0,v2=uv[ic+1]*img.height-v0;
 const det=u1*v2-u2*v1;if(Math.abs(det)<1e-8)return;
 const dx1=x1-x0,dy1=y1-y0,dx2=x2-x0,dy2=y2-y0;
 const a=(v2*dx1-v1*dx2)/det,b=(v2*dy1-v1*dy2)/det,c=(u1*dx2-u2*dx1)/det,d=(u1*dy2-u2*dy1)/det,e=x0-a*u0-c*v0,f=y0-b*u0-d*v0;
 // Expand clipping by a subpixel only; UVs and deformation remain untouched.
 const mx=(x0+x1+x2)/3,my=(y0+y1+y2)/3;
 function expand(x,y){const len=Math.hypot(x-mx,y-my);return len>0?[x+(x-mx)*pad/len,y+(y-my)*pad/len]:[x,y]}
 [x0,y0]=expand(x0,y0);[x1,y1]=expand(x1,y1);[x2,y2]=expand(x2,y2);
 ctx.save();ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x1,y1);ctx.lineTo(x2,y2);ctx.closePath();ctx.clip();ctx.transform(a,b,c,d,e,f);ctx.drawImage(img,0,0);ctx.restore();
}
/** Draw into a top-left anchored CSS-pixel rectangle, feet aligned to its bottom.
 * Actor skeleton stays in native y-up coordinates. Bounds are stable idle bounds,
 * so animations never change scale or reset their pose. */
export function draw(ctx,actor,x,y,width,height,alpha=1,masked=false){
 if(!(width>0&&height>0)||alpha<=0)return;
 const sk=actor.skeleton,bb=actor.asset.bounds||measure(actor),scale=Math.min(width/bb.width,height/bb.height);
 ctx.save();ctx.translate(x+width/2,y+height);ctx.scale(scale,-scale);ctx.translate(-(bb.minX+bb.maxX)/2,-bb.minY);
 for(const slot of sk.drawOrder){
  if(!slot.bone.active)continue;const a=slot.getAttachment();
  if(!(a instanceof spine.RegionAttachment||a instanceof spine.MeshAttachment))continue;
  const opacity=alpha*sk.color.a*slot.color.a*a.color.a;if(opacity<.005)continue;
  const n=a instanceof spine.RegionAttachment?8:a.worldVerticesLength;
  let v=buffers.get(a);if(!v||v.length<n){v=new Float32Array(n);buffers.set(a,v)}
  if(a instanceof spine.RegionAttachment)a.computeWorldVertices(slot.bone,v,0,2);else a.computeWorldVertices(slot,0,n,v,0,2);
  const uv=a.uvs,tris=a instanceof spine.RegionAttachment?quad:a.triangles;
  const image=a.region.texture.getImage();
  const img=tinted(image,masked?0:sk.color.r*slot.color.r*a.color.r,masked?0:sk.color.g*slot.color.g*a.color.g,masked?0:sk.color.b*slot.color.b*a.color.b);
  ctx.globalAlpha=opacity;ctx.globalCompositeOperation=masked?'source-over':['source-over','lighter','multiply','screen'][slot.data.blendMode]||'source-over';
  for(let i=0;i<tris.length;i+=3)triangle(ctx,img,v,uv,tris[i]*2,tris[i+1]*2,tris[i+2]*2,.8/scale);
 }
 ctx.restore();
}
export const MeowSpine={loadCat,createActor,draw,measure,CAT_COLORS,CAT_ID_MAP,ANIMATIONS};
export default MeowSpine;
