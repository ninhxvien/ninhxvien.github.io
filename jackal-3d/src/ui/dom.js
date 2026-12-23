// Small helpers for building and moving HTML. Animations only touch transform and opacity.

/** h('button.btn.big', { onclick }, child, 'text') */
export function h(spec, ...rest) {
  const [tag, ...classes] = spec.split('.');
  const node = document.createElement(tag || 'div');
  if (classes.length) node.className = classes.join(' ');
  let children = rest;
  const first = rest[0];
  if (first && typeof first === 'object' && !(first instanceof Node) && !Array.isArray(first)) {
    children = rest.slice(1);
    for (const [key, value] of Object.entries(first)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'style') for (const [k, v] of Object.entries(value)) node.style.setProperty(k, v);
      else if (key.startsWith('on')) node[key] = value;
      else node.setAttribute(key, value === true ? '' : value);
    }
  }
  node.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false));
  return node;
}

/** Writes text only when it changed. */
export function setText(node, text) {
  if (node.shownText === text) return;
  node.shownText = text;
  node.textContent = text;
}

const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
export const reducedMotion = () => !!calm?.matches;

/** Plays keyframes once. Does nothing for people who asked for less motion. */
export function play(node, frames, ms, options = {}) {
  if (reducedMotion() || !node.animate) return null;
  return node.animate(frames, { duration: ms, easing: 'cubic-bezier(.2,.9,.3,1)', ...options });
}

export const pop = (node, from = 1.25, ms = 180) => play(node, [{ transform: `scale(${from})` }, { transform: 'scale(1)' }], ms);

export const shiver = node => play(node, [0, -5, 5, -4, 3, 0].map(x => ({ transform: `translateX(${x}px)` })), 260, { easing: 'linear' });

const thousands = new Intl.NumberFormat('en-US');
export const number = v => thousands.format(Math.round(v));

export const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/**
 * Browsers send a click only for the first finger on the glass. A dialog that opens in a fight finds the
 * thumb still on the stick, so a tap by any other finger is turned into a click here.
 */
export function clickWithAnyFinger(root) {
  let finger = null;
  let pressed = null;
  let clicked = null;
  let time = 0;
  root.addEventListener('pointerdown', e => {
    if (e.isPrimary) return;
    finger = e.pointerId;
    pressed = e.target.closest('button');
  });
  root.addEventListener('pointerup', e => {
    if (e.pointerId !== finger) return;
    finger = null;
    const node = document.elementFromPoint(e.clientX, e.clientY)?.closest('button');
    if (!node || node !== pressed) return;
    clicked = node;
    time = e.timeStamp;
    node.click();
  });
  root.addEventListener('pointercancel', e => { if (e.pointerId === finger) finger = null; });
  root.addEventListener('click', e => { // in case a browser does send its own as well
    if (e.isTrusted && clicked?.contains(e.target) && e.timeStamp - time < 400) e.stopPropagation();
  }, true);
}

/** Things that happen at set moments of a screen; one touch may rush it to the end. */
export class Timeline {
  constructor() {
    this.time = 0;
    this.items = [];
  }

  at(time, run) {
    this.items.push({ time, run });
    this.items.sort((a, b) => a.time - b.time);
    return this;
  }

  frame(dt) {
    this.time += dt;
    while (this.items.length && this.items[0].time <= this.time) this.items.shift().run();
  }

  get done() {
    return this.items.length === 0;
  }

  finish() {
    while (this.items.length) this.items.shift().run();
  }
}
