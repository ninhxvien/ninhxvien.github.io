/** Land and Release in SortColorPuzzleView. Velocities use degrees and 540-wide board units. */
export function stepRope(p,dt) {
  const steps=Math.max(1,Math.ceil(dt*120)),h=dt/steps;
  for(let i=0;i<steps;i++){
    p.swingSpeed+=(-64*p.swing-4.6*p.swingSpeed)*h;
    p.dipSpeed+=(-169*p.dip-10*p.dipSpeed)*h;
    p.swing+=p.swingSpeed*h;p.dip+=p.dipSpeed*h;
  }
}
export function landingWave(age,distance,count,side,preceding,power=1){
  const t=Math.max(0,age-.035*distance);
  const wave=Math.sin(t*14)*Math.exp(-t*6)*power;
  return {angle:side*(2+.5*count)*wave/(1+.6*distance),squash:(preceding?.045:.095)*wave};
}
export function createRopeMotion(board){
  const active=new Map();
  let frame=0,last=0;
  function clear(){
    cancelAnimationFrame(frame);frame=0;
    for(const p of active.values())if(p.rope)p.rope.style.transform='';
    active.clear();
  }
  function advance(now){
    const dt=Math.min(.04,Math.max(0,(now-last)/1000));last=now;
    for(const [id,p] of active){
      const node=p.rope && p.rope.isConnected ? p.rope : board.querySelector('[data-column="'+id+'"] .rope');
      if(!node||node.parentNode.dataset.born!==p.born){
        if(node)node.style.transform='';
        active.delete(id);continue;
      }
      if(p.rope!==node){
        p.rope=node;
        p.length=node.offsetHeight*540/Math.max(1,board.closest('main').clientWidth);
      }
      stepRope(p,dt);
      if(Math.abs(p.swing)+Math.abs(p.dip)<.04 && Math.abs(p.swingSpeed)+Math.abs(p.dipSpeed)<.3){
        node.style.transform='';active.delete(id);continue;
      }
      node.style.transform='rotate('+(-p.swing)+'deg) scaleY('+(1+Math.max(-.025,Math.min(.025,p.dip/Math.max(1,p.length))))+')';
    }
    frame=active.size?requestAnimationFrame(advance):0;
  }
  function impulse(id,swing,dip){
    let p=active.get(id);
    const col=board.querySelector('[data-column="'+id+'"]');
    if(!col)return;
    if(!p||p.born!==col.dataset.born){
      p={swing:0,dip:0,swingSpeed:0,dipSpeed:0,born:col.dataset.born};active.set(id,p);
    }
    p.swingSpeed+=swing;p.dipSpeed+=dip;
    if(!frame){last=performance.now();frame=requestAnimationFrame(advance);}
  }
  return {clear,
    release(id,count){
      const n=Math.min(6,count);impulse(id,(id%2?1:-1)*(7+3.5*n)*.5,-30-15*n);
    },
    land(id,from,first,count,power=1){
      const col=board.querySelector('[data-column="'+id+'"]'),src=board.querySelector('[data-column="'+from+'"]');
      if(!col)return;
      const side=src&&src!==col?(col.offsetLeft>=src.offsetLeft?1:-1):(id%2?-1:1);
      const n=Math.min(6,count),kick=side*power*(12+7.5*n)*.5;
      impulse(id,kick,(1.5+1.3*n)*power*16);
      for(const other of board.children){
        if(other!==col && Math.abs(other.offsetLeft-col.offsetLeft)<1.3*col.offsetWidth)impulse(+other.dataset.column,kick*.22,0);
      }
      for(const [j,el] of [...col.querySelectorAll('.flower img, .flower cafe-cat')].entries()){
        const distance=Math.abs(j-first), affects=j>=first-1&&j<first+count&&!(el.src&&el.src.includes('bonus_bear_coin'));
        const frames=Array.from({length:15},(_,i)=>{
          const {angle,squash}=landingWave(i/14,distance,n,side,j<first,power);
          const q=affects?squash:0;
          return {transform:'rotate('+(-angle)+'deg) scale('+(1+q)+','+(1-q)+')'};
        });
        el.animate(frames,{duration:900,easing:'ease-out'});
      }
    }
  };
}
