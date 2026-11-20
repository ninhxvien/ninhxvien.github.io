/** Resolve a release target from viewport coordinates and column geometry.
 * The caller scales the allowed drop distance and supplies active columns in display order. */
export function resolveDropTarget({x,y,source,columns,slack=60,twoRows=false}){
 if(!Number.isFinite(x)||!Number.isFinite(y))return -1;
 let left=null,right=null;
 for(const c of columns){if(twoRows&&(y<c.top||y>c.bottom))continue;if(c.x<=x&&(!left||c.x>left.x))left=c;else if(c.x>x&&(!right||c.x<right.x))right=c;}
 const srcPair=left&&right&&((left.id===source&&right.legal)||(right.id===source&&left.legal));
 const sameEmpty=left&&right&&left.id!==source&&right.id!==source&&left.legal&&right.legal&&left.empty!==right.empty;
 const ratio=sameEmpty ? .15 : srcPair ? .30 : .62;
 let overlap=-1,od=Infinity,legal=-1,ld=Infinity,filled=-1,fd=Infinity,best=-1,bd=Infinity;
 for(const c of columns){const dx=Math.abs(x-c.x),half=c.width/2+Math.min(c.width*.38,c.fruitDiameter*.68*ratio),
   margin=twoRows ? 0 : Math.min(c.width*.18,slack),
   inY=y>=c.top-margin && y<=c.bottom+margin;
  if(inY&&dx<=half){if(dx<od){od=dx;overlap=c.id}if(c.legal){if(dx<ld){ld=dx;legal=c.id}if(sameEmpty&&!c.empty&&dx<fd){fd=dx;filled=c.id}}}
  const edge=Math.max(0,dx-c.width/2),dy=y<c.hangTop?c.hangTop-y:y>c.bottom?y-c.bottom:0,d=Math.hypot(edge,dy);if(d<bd){bd=d;best=c.id}
 }
 return filled>=0?filled:legal>=0?legal:overlap>=0?overlap:bd<=slack?best:-1;
}
export const headFromGrip=(pointer,grip)=>({x:pointer.x-grip.x,y:pointer.y-grip.y});
// Anchor all cloned sprites to the captured head, not a column still moving in FLIP.
export function capturedSpriteRect(pointerStart,grip,index,gap,width,height){const p=headFromGrip(pointerStart,grip);return{left:p.x-width/2,top:p.y+index*gap-height/2,width,height};}
