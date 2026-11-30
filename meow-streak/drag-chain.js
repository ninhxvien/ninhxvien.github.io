/** Offsets relative to a slot. The leader is the pointer; followers retain their original slot gap. */
export function advanceDragChain(items, dx, dy, gap, dt, reduced) {
  if (!items.length) return;
  const ticks=Math.max(1,Math.ceil(Math.min(dt,.04)/.01)), step=Math.min(dt,.04)/ticks;
  const head=items[0], fromX=head.x, fromY=head.y;
  for(let n=1;n<=ticks;n++) {
    head.x=fromX+(dx-fromX)*n/ticks;head.y=fromY+(dy-fromY)*n/ticks;
    for(let i=1;i<items.length;i++){
      const pet=items[i], lead=items[i-1];
      if(reduced){pet.x=dx;pet.y=dy;continue;}
      pet.vx+=(784*(lead.x-pet.x)-56*pet.vx)*step;
      pet.vy+=(784*(lead.y-pet.y)-56*pet.vy)*step;
      const x=pet.x+pet.vx*step-lead.x, y=pet.y+pet.vy*step-lead.y;
      if(Math.abs(x)>gap*.55)pet.vx=lead.vx;
      if(Math.abs(y)>gap*.14)pet.vy=lead.vy;
      pet.x=lead.x+Math.max(-gap*.55,Math.min(gap*.55,x));
      pet.y=lead.y+Math.max(-gap*.14,Math.min(gap*.14,y));
    }
  }
}
