import {poseFromRect, sampleSettle, settleDuration, settleSlope} from './drop-geometry.js';

export function paintMovingFlower(sprite, pose) {
  const style = sprite.node.style;
  if (sprite.width !== pose.width) {
    sprite.width = pose.width;
    style.width = pose.width + 'px';
  }
  if (sprite.height !== pose.height) {
    sprite.height = pose.height;
    style.height = pose.height + 'px';
    style.setProperty('--flight-step',pose.height+'px');
  }
  style.transform = `translate3d(${pose.centerX - pose.width / 2}px, ${pose.centerY - pose.height / 2}px, 0) rotate(${pose.rotation}rad) scale(${pose.scale})`;
}

export function movingFlower(original, pose, leader = false) {
  const opacity = original.style.opacity;
  const node = original.cloneNode(true);
  node.classList.remove('selected', 'tutorial-source');
  if (leader) node.classList.add('drag-leader');
  node.tabIndex = -1;
  node.setAttribute('aria-hidden', 'true');
  Object.assign(node.style, {position: 'fixed', left: '0px', top: '0px', opacity: '1', maxWidth: 'none',
    transition: 'none', pointerEvents: 'none', zIndex: leader ? 101 : 100, willChange: 'transform'});
  // Carry the live skeleton with the pointer. Cloning a canvas loses both its
  // pixels and its position in the current Spine mix.
  const rig = original.querySelector?.('cafe-cat');
  const standIn = rig && document.createComment('cat in flight');
  if (rig) {
    rig.replaceWith(standIn);
    node.querySelector('cafe-cat').replaceWith(rig);
    rig.dataset.pose=leader ? 'flyRight' : 'select';
  }
  const sprite = {
    node, rig, released: false, disposed: false,
    release() {
      if (sprite.released) return;
      sprite.released = true;
      if (rig && standIn && rig.parentNode===node) {
        delete rig.dataset.pose;
        standIn.replaceWith(rig);
      }
      node.remove();
    },
    dispose() {
      if (sprite.disposed) return;
      sprite.disposed = true;
      sprite.release();
      original.style.opacity = opacity;
    },
  };
  paintMovingFlower(sprite, pose);
  document.body.append(node);
  original.style.opacity = '0';
  return sprite;
}

export function settleFlowers(moves, returning = false) {
  let distance = 0;
  let lead;
  for (const {sprite, start, target} of moves) {
    const destination = target();
    if (!destination) continue;
    lead ??= {start, destination};
    distance = Math.max(distance, Math.hypot(destination.centerX - start.centerX, destination.centerY - start.centerY));
    sprite.node.style.transition = 'filter 140ms ease-out';
    if (returning) sprite.node.style.zIndex = 99;
    sprite.node.classList.remove('drag-leader');
    paintMovingFlower(sprite, start);
  }
  if (!lead) return Promise.resolve();
  const duration = settleDuration(distance, returning);
  const slope = settleSlope(lead.start, lead.destination, duration);
  const started = performance.now();
  return new Promise(resolve => {
    function frame(now) {
      let visible = false;
      const fraction = (now - started) / duration;
      // Read all live slots before any transform writes, even on a long rope.
      for (const move of moves) {
        move.destination = move.sprite.released ? null : move.target();
      }
      for (const {sprite, start, destination, next} of moves) {
        if (!destination) {
          sprite.dispose();
          continue;
        }
        paintMovingFlower(sprite, sampleSettle(start, destination, fraction, slope, next));
        visible = true;
      }
      if (visible && fraction < 1) requestAnimationFrame(frame);
      else resolve();
    }
    requestAnimationFrame(frame);
  });
}

const returning = new Map();
export function cancelReturn(element) {
  returning.get(element)?.dispose();
  returning.delete(element);
}
export function cancelAllReturns() {
  for (const element of returning.keys()) cancelReturn(element);
}

export function animateReturn(elements, shapes) {
  if (!shapes) return;
  const moves = shapes.flatMap((start, index) => {
    const element = elements[index];
    if (!element?.isConnected) {
      start.sprite?.dispose();
      return [];
    }
    cancelReturn(element);
    const sprite = start.sprite ?? movingFlower(element, start);
    returning.set(element, sprite);
    const target = () => element.isConnected ? poseFromRect(element.getBoundingClientRect()) : null;
    return [{element, sprite, start, target, next: {}}];
  });
  return settleFlowers(moves, true).then(() => {
    const landed=moves.some(({element,sprite})=>element.isConnected&&returning.get(element)===sprite);
    for (const {element, sprite} of moves) {
      if (returning.get(element) === sprite) cancelReturn(element);
    }
    return landed;
  });
}
