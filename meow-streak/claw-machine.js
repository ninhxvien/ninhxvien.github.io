import {badgesFor, element, rewardIcons} from './popup-ui.js';
import {portrait, cafeColor} from './cafe/board.js';
import {
  ensureClawState, requiredByKind, availableForKind,
  canDeliverOrder, orderProgress, orderSize, orderReward, isFinalMission,
  clawCatchRoll, recordClawGrab, deliverCurrentOrder,
  dayNumber, msUntilMidnight,
} from './claw-orders.js';

// Unity SortColorPuzzleClawMachine exact 540x1080 logical geometry constants.
const W = 540, H = 1080;
const RAIL_Y = 355, REST_Y = 408;
const BIN_LEFT = 141, BIN_RIGHT = 472, BIN_FLOOR = 592;
const CHUTE_X = 101;
const AIM_LEFT = CHUTE_X, AIM_RIGHT = 452;
const TOY_RADIUS = 27, REFILL_TOY_RADIUS = 21, TOY_DRAW = 2.55;
const CLAW_SPEED = 215, LOOSE_CABLE = 34, LOADED_CABLE = 24;
const HOLD_DROP = 44, PUSH_DROP = 30, PUSH_RADIUS = 22;
const BASE_CLAW_SCALE = 0.8;
const AIM_TIME = 15, HURRY_SECONDS = 5;
const JOYSTICK_CENTER = {x: 144, y: 798};
const TOKEN_HOME = {x: 418, y: 754};
const TRAY_COIN_RISE = 4.5, TRAY_PILE_MAX = 6;
const PRIZE_WINDOW = {x: 270, y: 663};
const REVEAL_AT = {x: 270, y: 452};
const ORDERS_TARGET = {x: 422, y: 86};
const CHUTE_DELAY = 0.35, HATCH_ROLL = 0.35, HATCH_PAUSE = 0.35, HATCH_SIZE = 42;
const REVEAL_DURATION = 2.15;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};

// The seeded subtractive generator used by System.Random(seed) in ClawPile.Fill.
function seeded(seed) {
  const ring = Array(56).fill(0), limit = 2147483647;
  let last = 161803398 - Math.abs(seed), next = 1;
  ring[55] = last;
  for (let i = 1; i < 55; i++) {
    const slot = 21 * i % 55;
    ring[slot] = next;
    next = last - next;
    if (next < 0) next += limit;
    last = ring[slot];
  }
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 1; i <= 55; i++) {
      ring[i] -= ring[1 + (i + 30) % 55];
      if (ring[i] < 0) ring[i] += limit;
    }
  }
  let a = 0, b = 21;
  return () => {
    a = a % 55 + 1;
    b = b % 55 + 1;
    let n = ring[a] - ring[b];
    if (n < 0) n += limit;
    ring[a] = n;
    return n / limit;
  };
}

function createPileState(round, taken, count = 20) {
  const rng = seeded(11 + round * 7 + (count === 16 ? 0 : count * 13));
  const baseRadius = count > 20 ? REFILL_TOY_RADIUS : count > 16 ? 24.5 : TOY_RADIUS;
  const toys = Array.from({length: count}, (_, id) => {
    const r = baseRadius * (.92 + .16 * rng());
    const x = BIN_LEFT + r + rng() * (BIN_RIGHT - BIN_LEFT - 2 * r);
    const y = BIN_FLOOR - r - 34 - id * (baseRadius * 0.96);
    return {id, r, x, y, px: x, py: y, angle: rng() * 70 - 35, squash: 0, active: true};
  });
  let pushBall = null;
  let pinned = -1;
  let resting = false;

  function stepOnce() {
    let maxMove = 0;
    for (const t of toys) {
      if (!t.active) continue;
      if (t.id === pinned) {
        t.px = t.x; t.py = t.y;
        t.squash *= 0.85;
        continue;
      }
      const vx = (t.x - t.px) * .985, vy = (t.y - t.py) * .985;
      t.px = t.x; t.py = t.y;
      t.x += vx;
      t.y += vy + 1500 / 14400;
      t.squash *= 0.88;
    }
    for (let iter = 0; iter < 4; iter++) {
      for (const a of toys) {
        if (!a.active) continue;
        for (let j = a.id + 1; j < toys.length; j++) {
          const b = toys[j];
          if (!b.active) continue;
          const dx = b.x - a.x, dy = b.y - a.y;
          const dist = Math.hypot(dx, dy) || .001;
          const overlap = .8 * (a.r + b.r) - dist;
          if (overlap <= 0) continue;
          const scale = .5 * overlap / dist;
          if (a.id !== pinned) { a.x -= dx * scale; a.y -= dy * scale; }
          if (b.id !== pinned) { b.x += dx * scale; b.y += dy * scale; }
        }
        if (pushBall && a.id !== pinned) {
          const dx = a.x - pushBall.x, dy = a.y - pushBall.y;
          const dist = Math.hypot(dx, dy) || .001;
          const minD = a.r * .8 + pushBall.r;
          if (dist < minD) {
            const push = (minD - dist) * 0.72 / dist;
            a.x += dx * push;
            a.y += dy * push;
            a.squash = Math.min(1, a.squash + 0.2);
          }
        }
        if (a.id !== pinned) {
          a.x = clamp(a.x, BIN_LEFT + a.r * .8, BIN_RIGHT - a.r * .8);
          if (a.y > BIN_FLOOR - a.r * .8) {
            const impact = a.y - a.py;
            a.y = BIN_FLOOR - a.r * .8;
            a.px += (a.x - a.px) * .35;
            if (impact > 2.2) a.squash = Math.min(1, impact * 0.12);
          }
          a.py = Math.min(a.py, a.y + .25);
        }
      }
    }
    for (const t of toys) {
      if (!t.active) continue;
      maxMove = Math.max(maxMove, Math.hypot(t.x - t.px, t.y - t.py), t.squash * 0.4);
    }
    resting = !pushBall && maxMove < 0.08;
  }

  function settle(steps) {
    for (let i = 0; i < steps; i++) stepOnce();
  }

  settle(650);
  const takenSet = new Set(taken);
  for (const id of takenSet) if (toys[id]) toys[id].active = false;
  if (takenSet.size) settle(250);
  resting = true;

  return {
    toys,
    baseRadius,
    get resting() { return resting; },
    setPush(x, y, r) { pushBall = r > 0 ? {x, y, r} : null; if (pushBall) resting = false; },
    pin(id) { pinned = id; },
    take(id) {
      if (pinned === id) pinned = -1;
      if (toys[id]) { toys[id].active = false; resting = false; }
    },
    release(id, x, y, vx = 0, vy = 0) {
      if (pinned === id) pinned = -1;
      const t = toys[id];
      if (!t) return;
      t.active = true;
      t.x = clamp(x, BIN_LEFT + t.r * .8, BIN_RIGHT - t.r * .8);
      t.y = Math.min(y, BIN_FLOOR - t.r * .8);
      t.px = t.x - vx / 120;
      t.py = t.y - vy / 120;
      t.squash = 0.35;
      resting = false;
    },
    advance(dt) {
      const steps = clamp(Math.round(dt * 120), 1, 6);
      for (let i = 0; i < steps; i++) stepOnce();
    },
    activeToys() { return toys.filter(t => t.active); },
  };
}

export function clawPile(round, taken, count = 16) {
  return createPileState(round, taken, count).activeToys();
}

export function clawHit(toys, x) {
  let first = null, top = Infinity;
  for (const t of toys) {
    const dx = x - t.x, r = t.r * .8;
    if (Math.abs(dx) >= r) continue;
    const y = t.y - Math.sqrt(r * r - dx * dx);
    if (y < top) { top = y; first = t; }
  }
  return first && {toy: first, held: Math.abs(x - first.x) <= first.r * .8 * .55};
}

// Unity OnCabinet(px, py) arch coordinates for the 20 marquee bulbs.
function onCabinet(px, py) {
  return {x: -35 + px * 0.4502, y: 202 + py * 0.4502};
}

function marqueeBulbPositions() {
  const pts = [];
  for (let i = 0; i < 20; i++) {
    if (i < 10) {
      const x = 440 + 52.9 * i, off = (x - 678) / 220;
      pts.push(onCabinet(x, 181 + 18 * off * off));
    } else if (i < 12) {
      pts.push(onCabinet(i === 10 ? 957 : 959, i === 10 ? 172 : 141));
    } else if (i < 15) {
      pts.push(onCabinet(930 - 46 * (i - 12), i === 12 ? 119 : i === 13 ? 106 : 98));
    } else if (i < 18) {
      pts.push(onCabinet(518 - 46 * (i - 15), i === 15 ? 98 : i === 16 ? 106 : 119));
    } else {
      pts.push(onCabinet(i === 18 ? 397 : 399, i === 18 ? 141 : 172));
    }
  }
  return pts;
}

function formatResetShort(ms) {
  const totalMin = Math.max(0, Math.ceil(ms / 60000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `New in ${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
}

function placePart(el, cx, cy, w, h, angleDeg = 0, pivotX = 0.5, pivotY = 0.5) {
  el.style.left = ((cx - w * pivotX) / W * 100) + '%';
  el.style.top = ((cy - h * pivotY) / H * 100) + '%';
  el.style.width = (w / W * 100) + '%';
  el.style.height = (h / H * 100) + '%';
  el.style.transformOrigin = `${pivotX * 100}% ${pivotY * 100}%`;
  el.style.transform = angleDeg ? `rotate(${angleDeg.toFixed(2)}deg)` : '';
}

export function showClaw(account, persist, openPanel, refresh, sound, opts = {}) {
  const locked = account.classic.length < 10;
  const today = dayNumber();
  let {state: clawState, cabinet} = ensureClawState(account, today);
  persist();

  const pic = name => './assets/modern/' + name + '.webp';
  const icon = name => './cafe/art/icons/' + name + '.webp';

  const box = document.createElement('div');
  box.className = 'arcade-page' + (locked ? ' locked' : '');
  box.innerHTML = `
    <div class="arcade-top">
      <button type="button" class="arcade-wallet-pill arcade-lives-btn" aria-label="Lives">
        <img src="${icon('heart')}" alt=""><b class="wallet-lives"></b>
      </button>
      <button type="button" class="arcade-wallet-pill arcade-coins-btn" aria-label="Coins">
        <img src="${icon('coin')}" alt=""><b class="wallet-coins"></b>
      </button>
      ${opts.cheat ? `<button type="button" class="arcade-wallet-pill arcade-cheat-tokens" aria-label="Add 10 tokens">+10 🪙</button>` : ''}
      <button type="button" class="orders-corner-btn" aria-label="Today's Orders">
        <img src="${pic('home_claw_orders')}" alt="">
        <span class="orders-corner-chip">0/1</span>
        <span class="orders-corner-dot" hidden></span>
      </button>
    </div>
    <p class="arcade-status" role="status"></p>
    <div class="claw-rig">
      <div class="claw-shadow"></div>
      <div class="claw-console-art"></div>
      <div class="claw-cabinet-art"></div>
      <div class="claw-marquee-lights"></div>
      <b class="arcade-sign">Meow Claw</b>
      <div class="claw-glass-viewport">
        <div class="claw-lamp"></div>
        <div class="claw-power-flash"></div>
        <div class="claw-mood-wash"></div>
        <div class="claw-unlit-shade"${locked ? '' : ' hidden'}></div>
      </div>
      <div class="claw-chute"></div>
      <div class="claw-pile-layer"></div>
      <div class="claw-divider"${locked ? ' hidden' : ''}></div>
      <div class="claw-aim-guide" hidden></div>
      <div class="claw-mech-layer">
        <div class="claw-part claw-part-cable"></div>
        <div class="claw-part claw-part-carriage"></div>
        <div class="claw-part claw-part-left"></div>
        <div class="claw-part claw-part-right"></div>
        <div class="claw-part claw-part-head"></div>
      </div>
      <div class="claw-glass-front"></div>
      ${locked ? `<div class="arcade-lock"><img src="${icon('lock')}" alt=""><span>${account.classic.length}/10 collected</span></div>` : ''}
      <div class="claw-countdown" hidden><span>15</span></div>
      <img class="claw-hatch-prize" src="" alt="" hidden>
      <div class="claw-coin-slot"><span class="claw-credit-light${locked ? ' off' : ''}"></span></div>
      <div class="claw-stick-base"></div>
      <div class="claw-stick"></div>
      <div class="claw-stick-front"></div>
      <div class="claw-hint-arrow claw-hint-left" hidden></div>
      <div class="claw-hint-arrow claw-hint-right" hidden></div>
      <div class="claw-hint-hand" hidden></div>
      <button type="button" class="claw-stick-touch" aria-label="Move claw left or right"></button>
      <button type="button" class="claw-grab-btn">GRAB</button>
      <div class="claw-coin-tray"></div>
      <div class="claw-reveal-layer" hidden>
        <div class="claw-reveal-rim"></div>
        <div class="claw-reveal-rays"></div>
        <div class="claw-reveal-glow"></div>
        <img class="claw-reveal-toy" src="" alt="">
        <div class="claw-reveal-label">Order cat!</div>
      </div>
    </div>
    <button type="button" class="machine-back plush-action gold">Back to Home</button>
    <div class="claw-modal-backdrop claw-intro-modal" hidden>
      <div class="claw-modal-card">
        <h3>Meow Claw</h3>
        <p>Move the joystick to aim.\nTap GRAB to catch cats.\nOpen Orders to deliver them for rewards.</p>
        <div class="claw-modal-actions">
          <button type="button" class="claw-modal-btn claw-intro-go">Let’s play</button>
        </div>
      </div>
    </div>
    <div class="claw-modal-backdrop claw-turns-modal" hidden>
      <div class="claw-modal-card">
        <h3>Out of turns</h3>
        <p class="claw-turns-body">Win levels to earn more turns.</p>
        <div class="claw-modal-actions">
          <button type="button" class="claw-modal-btn claw-turns-play">Play</button>
        </div>
      </div>
    </div>
    <div class="orders-drawer" hidden>
      <div class="orders-clipboard">
        <button type="button" class="orders-close" aria-label="Close orders">×</button>
        <h3 class="orders-board-title">Today’s Orders</h3>
        <div class="orders-board-meta">
          <span class="orders-board-now">Order 1/4</span>
          <span class="orders-reset-timer">New in 00h 00m</span>
        </div>
        <div class="orders-list"></div>
      </div>
    </div>`;

  const $ = sel => box.querySelector(sel);
  const lifeEl = $('.wallet-lives');
  const coinsEl = $('.wallet-coins');
  const ordersBtn = $('.orders-corner-btn');
  const ordersChip = $('.orders-corner-chip');
  const ordersDot = $('.orders-corner-dot');
  const statusEl = $('.arcade-status');
  const lightsHost = $('.claw-marquee-lights');
  const lampEl = $('.claw-lamp');
  const powerFlashEl = $('.claw-power-flash');
  const moodEl = $('.claw-mood-wash');
  const pileLayer = $('.claw-pile-layer');
  const aimGuideEl = $('.claw-aim-guide');
  const cableEl = $('.claw-part-cable');
  const carriageEl = $('.claw-part-carriage');
  const jawLeftEl = $('.claw-part-left');
  const jawRightEl = $('.claw-part-right');
  const headEl = $('.claw-part-head');
  const countdownEl = $('.claw-countdown');
  const countdownText = countdownEl.querySelector('span');
  const hatchPrizeEl = $('.claw-hatch-prize');
  const creditLightEl = $('.claw-credit-light');
  const stickEl = $('.claw-stick');
  const stickTouch = $('.claw-stick-touch');
  const hintLeftEl = $('.claw-hint-left');
  const hintRightEl = $('.claw-hint-right');
  const hintHandEl = $('.claw-hint-hand');
  const grabBtn = $('.claw-grab-btn');
  const coinTrayEl = $('.claw-coin-tray');
  const revealLayer = $('.claw-reveal-layer');
  const revealRim = $('.claw-reveal-rim');
  const revealRays = $('.claw-reveal-rays');
  const revealGlow = $('.claw-reveal-glow');
  const revealToy = $('.claw-reveal-toy');
  const revealLabel = $('.claw-reveal-label');
  const introModal = $('.claw-intro-modal');
  const turnsModal = $('.claw-turns-modal');
  const drawer = $('.orders-drawer');
  const ordersNowEl = $('.orders-board-now');
  const resetTimerEl = $('.orders-reset-timer');
  const ordersList = $('.orders-list');

  // Build 20 marquee bulbs & halos along Unity's arched plaque seam.
  const bulbNodes = marqueeBulbPositions().map(pt => {
    const halo = document.createElement('span');
    halo.className = 'claw-bulb-halo';
    halo.style.left = (pt.x / W * 100) + '%';
    halo.style.top = (pt.y / H * 100) + '%';
    const bulb = document.createElement('span');
    bulb.className = 'claw-bulb';
    bulb.style.left = (pt.x / W * 100) + '%';
    bulb.style.top = (pt.y / H * 100) + '%';
    lightsHost.append(halo, bulb);
    return {halo, bulb};
  });

  // Build 20 pooled confetti bits for prize celebration.
  const partyColors = ['#ffed8c', '#ff9ed6', '#99f2ff'];
  const confettiNodes = Array.from({length: 20}, (_, i) => {
    const el = document.createElement('span');
    el.className = 'claw-confetti-bit';
    el.style.background = partyColors[i % partyColors.length];
    el.style.opacity = '0';
    revealLayer.append(el);
    return el;
  });

  const panel = openPanel('Meow Arcade', box, [], {kind: 'arcade'});
  $('.machine-back').onclick = () => { sound('sfx_click_button'); panel.close(); };
  $('.arcade-lives-btn').onclick = () => {
    if (!opts.openLives) return;
    sound('sfx_click_button');
    panel.close();
    opts.openLives();
  };
  $('.arcade-coins-btn').onclick = () => {
    if (!opts.openShop) return;
    sound('sfx_click_button');
    panel.close();
    opts.openShop();
  };
  const cheatBtn = $('.arcade-cheat-tokens');
  if (cheatBtn) {
    cheatBtn.onclick = () => {
      account.tokens = (account.tokens || 0) + 10;
      persist();
      sound('claw_machine_coin');
      renderCoinTray();
      if (phase === 'off' && !locked) startAiming();
    };
  }

  // Runtime state matching Unity SortColorPuzzleClawMachine.
  let pileSim = null;
  let toyImgs = [];
  let clawScale = BASE_CLAW_SCALE;
  let phase = 'off'; // 'off' | 'aim' | 'grab'
  let stage = 'lower'; // 'lower' | 'close' | 'lift' | 'carry' | 'open' | 'fall' | 'rest' | 'home'
  let stageAge = 0, stageTime = 0.4;
  let stageFromX = CHUTE_X, stageFromY = REST_Y, stageToY = REST_Y;
  let aimX = CHUTE_X, aimSpeed = 0, headY = REST_Y, pinch = 0;
  let swing = 0, swingSpeed = 0;
  let axisX = 0, stickPointer = null;
  let aimRemaining = -1, shownSeconds = -1;
  let hintAge = 0, hintDismissed = false;
  let lightAge = 0, winFlash = 0, failFlash = 0, powerFlashAge = -1;
  let moodAge = -1, moodDuration = 0.4, moodPulses = 1, moodColor = 'rgba(255,255,255,.22)';
  let targetId = -1, targetKind = -1, willHold = false, lifted = false, slipAt = 0.5;
  let heldAt = {x: CHUTE_X, y: REST_Y}, heldSpeed = {x: 0, y: 0};
  let revealWait = -1, revealAge = -1, revealSprite = '';
  let autoStartAge = 0;
  let motorCooldown = 0;
  let rafId = 0, lastTs = 0, countdownTimer = 0;

  function refreshCabinet() {
    const synced = ensureClawState(account, dayNumber());
    clawState = synced.state;
    cabinet = synced.cabinet;
  }

  function readout(text) {
    statusEl.textContent = text;
  }

  function flashMood(rgba, seconds, pulses = 1) {
    moodColor = rgba;
    moodDuration = seconds;
    moodPulses = pulses;
    moodAge = 0;
  }

  function updateWallet() {
    lifeEl.textContent = account.unlimitedUntil > Date.now() ? '∞' : account.lives;
    coinsEl.textContent = account.coins.toLocaleString();
  }

  function renderCoinTray() {
    coinTrayEl.replaceChildren();
    if (locked) return;
    const tokens = Math.max(0, account.tokens || 0);
    const count = clamp(tokens, 1, TRAY_PILE_MAX);
    for (let i = 0; i < count; i++) {
      const coin = document.createElement('span');
      const isTop = i === count - 1;
      coin.className = 'claw-tray-coin ' + (isTop ? 'top' : 'under');
      coin.style.left = (TOKEN_HOME.x / W * 100) + '%';
      coin.style.top = ((TOKEN_HOME.y - TRAY_COIN_RISE * i) / H * 100) + '%';
      if (isTop) {
        const label = document.createElement('span');
        label.className = 'claw-tray-count';
        label.textContent = tokens > 99 ? '99+' : '×' + tokens;
        coin.append(label);
      }
      coinTrayEl.append(coin);
    }
  }

  function updateOrdersCorner() {
    refreshCabinet();
    const order = clawState.order;
    const final = isFinalMission(cabinet, order);
    const ready = !locked && canDeliverOrder(cabinet, order, clawState.taken);
    let label = '';
    if (final) {
      label = `${clawState.taken.length}/${cabinet.count}`;
    } else {
      const need = orderSize(cabinet, order);
      const have = Math.round(orderProgress(cabinet, order, clawState.taken) * need);
      label = `${have}/${need}`;
    }
    ordersChip.textContent = label;
    ordersBtn.classList.toggle('ready', ready);
    ordersDot.hidden = !ready;
  }

  function poseStick(axis) {
    // Unity PoseStick: pivot (144, 804), size (93, 93), pivot (0.5, 0.91 from top), angle -16*axis
    placePart(stickEl, JOYSTICK_CENTER.x, JOYSTICK_CENTER.y + 6, 93, 93, 16 * axis, 0.5, 0.91);
  }

  function headPosition() {
    const drop = headY - RAIL_Y;
    return {x: aimX + Math.sin(swing * Math.PI / 180) * drop, y: headY};
  }

  function renderClaw() {
    const head = headPosition();
    const k = clawScale;
    const topX = aimX, topY = RAIL_Y + 8;
    const endX = head.x, endY = head.y - 8 * k;
    const cableLen = Math.max(8, Math.hypot(endX - topX, endY - topY));
    const cableAngle = -Math.atan2(endX - topX, endY - topY) * 180 / Math.PI;
    placePart(cableEl, (topX + endX) * 0.5, (topY + endY) * 0.5, 7, cableLen, cableAngle, 0.5, 0.5);
    placePart(carriageEl, aimX, RAIL_Y + 2, 50, 29, 0, 0.5, 0.5);

    const bite = pinch * 30;
    const rad = swing * Math.PI / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const lx = (-19 * k) * cos - (7 * k) * sin;
    const ly = (-19 * k) * sin + (7 * k) * cos;
    const rx = (19 * k) * cos - (7 * k) * sin;
    const ry = (19 * k) * sin + (7 * k) * cos;
    placePart(jawLeftEl, head.x + lx, head.y + ly, 42 * k, 65 * k, -bite + swing, 0.84, 0.16);
    placePart(jawRightEl, head.x + rx, head.y + ry, 42 * k, 65 * k, bite + swing, 0.16, 0.16);
    placePart(headEl, head.x, head.y, 58 * k, 46 * k, swing, 0.5, 0.5);
  }

  function renderAimGuide() {
    if (phase !== 'aim' || locked) {
      aimGuideEl.hidden = true;
      return;
    }
    const active = pileSim ? pileSim.activeToys() : [];
    const hit = clawHit(active, aimX);
    let gy = BIN_FLOOR - 5;
    if (hit) {
      const reach = hit.toy.r * 0.8, dx = aimX - hit.toy.x;
      gy = hit.toy.y - Math.sqrt(Math.max(0, reach * reach - dx * dx)) - 4;
    }
    aimGuideEl.hidden = false;
    aimGuideEl.style.left = (aimX / W * 100) + '%';
    aimGuideEl.style.top = (gy / H * 100) + '%';
  }

  function buildPileDom() {
    pileLayer.replaceChildren();
    refreshCabinet();
    pileSim = createPileState(clawState.cabinetDay * 10 + clawState.round, clawState.taken, cabinet.count);
    clawScale = BASE_CLAW_SCALE * Math.sqrt(pileSim.baseRadius / TOY_RADIUS);
    toyImgs = pileSim.toys.map(t => {
      const kind = cabinet.kinds[t.id] ?? (t.id % 10);
      const img = new Image();
      img.alt = '';
      img.src = portrait(kind);
      img.hidden = !t.active;
      pileLayer.append(img);
      return img;
    });
    paintPile();
    renderClaw();
  }

  function paintPile() {
    if (!pileSim) return;
    for (const t of pileSim.toys) {
      const img = toyImgs[t.id];
      if (!img) continue;
      if (!t.active && t.id !== targetId) {
        img.hidden = true;
        continue;
      }
      if (!t.active) continue;
      img.hidden = false;
      const size = t.r * TOY_DRAW;
      const sx = 1 + 0.14 * t.squash, sy = 1 - 0.18 * t.squash;
      img.style.left = (t.x / W * 100) + '%';
      img.style.top = (t.y / H * 100) + '%';
      img.style.width = (size / W * 100) + '%';
      img.style.transform = `translate(-50%,-50%) rotate(${t.angle.toFixed(1)}deg) scale(${sx.toFixed(3)},${sy.toFixed(3)})`;
    }
  }

  function paintHeld(lean) {
    if (targetId < 0 || !pileSim) return;
    const t = pileSim.toys[targetId];
    const img = toyImgs[targetId];
    if (!t || !img) return;
    img.hidden = false;
    const size = t.r * TOY_DRAW;
    const squeeze = lifted ? pinch : 0;
    const sx = 1 - 0.1 * squeeze, sy = 1 + 0.05 * squeeze;
    img.style.left = (heldAt.x / W * 100) + '%';
    img.style.top = (heldAt.y / H * 100) + '%';
    img.style.width = (size / W * 100) + '%';
    img.style.transform = `translate(-50%,-50%) rotate(${(lean - t.angle * 0.25).toFixed(1)}deg) scale(${sx.toFixed(3)},${sy.toFixed(3)})`;
  }

  function idleMessage() {
    if (locked) return 'Collect all 10 cats to unlock';
    if (clawState.taken.length >= cabinet.count) return 'Machine empty! Open Orders to claim';
    if (canDeliverOrder(cabinet, clawState.order, clawState.taken)) return 'Order ready! Open Orders to claim';
    return account.tokens > 0 ? 'Move the claw, then press GRAB' : 'Out of turns';
  }

  function enterOff(msg) {
    phase = 'off';
    autoStartAge = 0;
    aimRemaining = -1;
    shownSeconds = -1;
    countdownEl.hidden = true;
    countdownEl.classList.remove('hurry');
    aimGuideEl.hidden = true;
    creditLightEl.classList.add('off');
    hideHint();
    readout(msg || idleMessage());
    updateWallet();
    renderCoinTray();
    updateOrdersCorner();
    grabBtn.disabled = locked;
  }

  function startAiming() {
    if (locked || phase !== 'off' || revealWait >= 0 || revealAge >= 0) return;
    if (!introModal.hidden || !turnsModal.hidden || !drawer.hidden) return;
    if (account.tokens <= 0 || clawState.taken.length >= cabinet.count) return;
    phase = 'aim';
    aimRemaining = -1;
    shownSeconds = -1;
    countdownEl.hidden = true;
    countdownEl.classList.remove('hurry');
    powerFlashAge = 0;
    creditLightEl.classList.remove('off');
    hintAge = 0;
    hintDismissed = false;
    readout(canDeliverOrder(cabinet, clawState.order, clawState.taken)
      ? 'Order ready! Tap Orders, or keep grabbing'
      : 'Move the claw, then press GRAB');
    grabBtn.disabled = false;
    renderAimGuide();
  }

  function hideHint() {
    hintAge = 0;
    hintHandEl.hidden = true;
    hintLeftEl.hidden = true;
    hintRightEl.hidden = true;
    poseStick(axisX);
  }

  function openOutOfTurns() {
    if (locked || account.tokens > 0 || !turnsModal.hidden) return;
    sound('claw_machine_miss');
    turnsModal.hidden = false;
  }

  function beginGrab() {
    if (locked) return;
    if (account.tokens <= 0) { openOutOfTurns(); return; }
    if (phase !== 'aim' || clawState.taken.length >= cabinet.count) return;

    const active = pileSim.activeToys();
    const hit = clawHit(active, aimX);
    const held = Boolean(hit?.held && clawCatchRoll(clawState.misses));
    const grabRes = recordClawGrab(account, held ? hit.toy.id : -1, dayNumber());
    if (!grabRes) { openOutOfTurns(); return; }
    persist();
    refreshCabinet();
    updateWallet();
    renderCoinTray();

    axisX = 0;
    stickPointer = null;
    poseStick(0);
    hideHint();
    aimSpeed = 0;
    countdownEl.hidden = true;
    aimGuideEl.hidden = true;
    phase = 'grab';
    grabBtn.disabled = true;
    sound('claw_machine_insert');

    targetId = hit ? hit.toy.id : -1;
    targetKind = hit ? (cabinet.kinds[hit.toy.id] ?? (hit.toy.id % 10)) : -1;
    willHold = Boolean(grabRes.caught);
    lifted = false;

    let reach = BIN_FLOOR - 66 * clawScale;
    if (hit) {
      const off = Math.abs(aimX - hit.toy.x) / (hit.toy.r * 0.8);
      slipAt = lerp(0.78, 0.28, clamp((off - 0.55) / 0.45, 0, 1));
      reach = Math.min(reach, hit.toy.y - HOLD_DROP * clawScale);
      pileSim.pin(targetId);
    }
    stage = 'lower';
    stageAge = 0;
    stageFromX = aimX;
    stageFromY = REST_Y;
    stageToY = reach;
    stageTime = Math.max(0.32, Math.abs(reach - REST_Y) / 250);
    readout('Claw coming down…');
  }

  function enterStage(next, duration) {
    stage = next;
    stageAge = 0;
    stageFromX = aimX;
    stageFromY = headY;
    stageTime = Math.max(0.18, duration);
  }

  function finishGrab() {
    pileSim.setPush(0, 0, 0);
    pileSim.pin(-1);
    let msg = account.tokens > 0 ? 'Missed! Try again' : 'Missed! Out of turns';
    if (willHold && targetId >= 0) {
      flashMood('rgba(255,230,128,.34)', 1.2, 3);
      revealSprite = portrait(targetKind);
      hatchPrizeEl.src = revealSprite;
      hatchPrizeEl.hidden = true;
      if (toyImgs[targetId]) toyImgs[targetId].hidden = true;
      revealWait = 0;
      msg = clawState.taken.length >= cabinet.count
        ? 'Machine empty! Open Orders to claim'
        : `Caught ${cafeColor(targetKind)} cat! Added to Orders`;
    } else if (targetId >= 0) {
      msg = account.tokens > 0 ? 'It slipped! Line up over the middle' : 'It slipped! Out of turns';
      sound('claw_machine_miss');
    } else {
      sound('claw_machine_miss');
    }
    targetId = -1;
    targetKind = -1;
    lifted = false;
    pinch = 0;
    headY = REST_Y;
    renderClaw();
    enterOff(msg);
  }

  function advanceGrab(dt) {
    stageAge += dt;
    const t = clamp(stageAge / stageTime, 0, 1);
    const e = smooth(t);
    const cableStiff = lifted ? LOADED_CABLE : LOOSE_CABLE;
    let travelled = 0;

    if (stage === 'lower') {
      headY = lerp(stageFromY, stageToY, e);
      if (t >= 1) {
        enterStage('close', 0.30);
        sound('claw_machine_grip');
      }
    } else if (stage === 'close') {
      pinch = (targetId >= 0 ? 0.78 : 1) * e;
      if (t >= 1) {
        pileSim.setPush(0, 0, 0);
        if (targetId >= 0) {
          const toy = pileSim.toys[targetId];
          pileSim.take(targetId);
          lifted = true;
          heldAt = {x: toy.x, y: toy.y};
          pileLayer.append(toyImgs[targetId]);
          flashMood('rgba(255,255,255,.24)', 0.28, 1);
          readout('Got one… hold on!');
        } else {
          swingSpeed += 34;
          flashMood('rgba(255,107,128,.22)', 0.4, 1);
          failFlash = 0.8;
          readout('Nothing there…');
        }
        stageFromY = headY;
        stageToY = REST_Y;
        enterStage('lift', Math.max(0.32, Math.abs(REST_Y - headY) / (targetId >= 0 ? 150 : 230)));
      }
    } else if (stage === 'lift') {
      headY = lerp(stageFromY, stageToY, e);
      if (lifted && !willHold && (t >= slipAt || t >= 1)) {
        lifted = false;
        pileSim.pin(-1);
        pileSim.release(targetId, heldAt.x, heldAt.y, swingSpeed * 0.8, 45);
        pinch = 1;
        swingSpeed += swing >= 0 ? -46 : 46;
        flashMood('rgba(255,107,128,.28)', 0.55, 2);
        failFlash = 0.8;
        sound('claw_machine_drop');
        readout('It slipped!');
      }
      if (t >= 1) {
        if (willHold) {
          enterStage('carry', Math.max(0.5, Math.abs(aimX - CHUTE_X) / 150));
        } else {
          enterStage('rest', 0.42);
        }
      }
    } else if (stage === 'carry') {
      const goal = lerp(stageFromX, CHUTE_X, e);
      if (dt > 0) travelled = (goal - aimX) / dt;
      aimX = goal;
      if (t >= 1) enterStage('open', 0.48);
    } else if (stage === 'open') {
      pinch = 0.78 * (1 - smooth((t - 0.42) / 0.58));
      if (t >= 1) {
        heldSpeed = {x: swingSpeed * 1.1, y: 0};
        lifted = false;
        enterStage('fall', 0.55);
      }
    } else if (stage === 'fall') {
      heldSpeed.y += 1500 * dt;
      heldAt.x = clamp(heldAt.x + heldSpeed.x * dt, CHUTE_X - 14, CHUTE_X + 14);
      heldAt.y += heldSpeed.y * dt;
      if (heldAt.y >= BIN_FLOOR - 6 || t >= 1) {
        finishGrab();
        return;
      }
    } else if (stage === 'rest') {
      pinch = lerp(pinch, 0, 1 - Math.exp(-dt * 10));
      if (t >= 1) {
        if (Math.abs(aimX - CHUTE_X) > 1.5) {
          enterStage('home', Math.max(0.4, Math.abs(aimX - CHUTE_X) / 190));
        } else {
          finishGrab();
          return;
        }
      }
    } else if (stage === 'home') {
      pinch = lerp(pinch, 0, 1 - Math.exp(-dt * 10));
      const goal = lerp(stageFromX, CHUTE_X, e);
      if (dt > 0) travelled = (goal - aimX) / dt;
      aimX = goal;
      if (t >= 1) {
        finishGrab();
        return;
      }
    }

    sway(travelled, dt, cableStiff);
    renderClaw();

    if (stage === 'lower' || stage === 'close') {
      const h = headPosition();
      pileSim.setPush(h.x, h.y + PUSH_DROP * clawScale, PUSH_RADIUS * clawScale);
    }
    if (targetId >= 0) {
      if (lifted) {
        const sag = !willHold && stage === 'lift' ? Math.pow(clamp(t / slipAt, 0, 1), 2) : 0;
        const lean = swing * 1.5 + sag * 16;
        const h = headPosition();
        const rad = lean * Math.PI / 180;
        const dist = (HOLD_DROP + sag * 11) * clawScale;
        const ux = h.x + Math.sin(rad) * dist;
        const uy = h.y + Math.cos(rad) * dist;
        const centered = stage === 'lift' ? 1 - Math.exp(-stageAge * 9) : 1;
        heldAt = {x: lerp(pileSim.toys[targetId].x, ux, centered), y: uy};
        paintHeld(lean);
      } else if (stage === 'fall') {
        paintHeld(swing);
      }
    }
  }

  function sway(travelled, dt, stiffness) {
    if (dt <= 0) return;
    const lag = clamp(-travelled * 0.028, -9, 9);
    swingSpeed += (stiffness * (lag - swing) - 2.6 * swingSpeed) * dt;
    swing += swingSpeed * dt;
    if (lag === 0 && Math.abs(swing) < 0.03 && Math.abs(swingSpeed) < 0.3) {
      swing = swingSpeed = 0;
    }
  }

  function advanceHatchAndReveal(dt) {
    if (revealWait >= 0) {
      const before = revealWait;
      revealWait += dt;
      if (before < CHUTE_DELAY && revealWait >= CHUTE_DELAY) {
        sound('claw_machine_drop');
      }
      const roll = clamp((revealWait - CHUTE_DELAY) / HATCH_ROLL, 0, 1);
      if (roll > 0) {
        const e = 1 - (1 - roll) * (1 - roll);
        hatchPrizeEl.hidden = false;
        const hx = PRIZE_WINDOW.x - 16 * (1 - e);
        const hs = HATCH_SIZE * lerp(0.7, 1, e);
        hatchPrizeEl.style.left = (hx / W * 100) + '%';
        hatchPrizeEl.style.top = (PRIZE_WINDOW.y / H * 100) + '%';
        hatchPrizeEl.style.width = (hs / W * 100) + '%';
        hatchPrizeEl.style.height = (hs / H * 100) + '%';
        hatchPrizeEl.style.opacity = String(clamp(roll * 3, 0, 1));
        hatchPrizeEl.style.transform = `translate(-50%,-50%) rotate(${(140 * (1 - e)).toFixed(1)}deg)`;
      }
      if (revealWait >= CHUTE_DELAY + HATCH_ROLL + HATCH_PAUSE) {
        revealWait = -1;
        hatchPrizeEl.hidden = true;
        revealAge = 0;
        revealToy.src = revealSprite;
        revealLayer.hidden = false;
        winFlash = 1.5;
        sound('claw_machine_fanfare');
        sound('claw_machine_sparkle');
      }
    }

    if (revealAge >= 0) {
      revealAge += dt;
      const popIn = 0.45, leaveDur = 0.32, holdEnd = REVEAL_DURATION - leaveDur;
      if (revealAge >= REVEAL_DURATION) {
        revealAge = -1;
        revealLayer.hidden = true;
        updateOrdersCorner();
        ordersBtn.classList.remove('pulse');
        void ordersBtn.offsetWidth;
        ordersBtn.classList.add('pulse');
        if (canDeliverOrder(cabinet, clawState.order, clawState.taken)) {
          readout('Order ready! Tap Orders to claim!');
        }
        return;
      }
      const arrive = clamp(revealAge / popIn, 0, 1);
      const pop = 1 + 2.2 * Math.pow(arrive - 1, 3) + 1.2 * Math.pow(arrive - 1, 2);
      const leave = smooth((revealAge - holdEnd) / leaveDur);
      const scale = pop * (1 - leave);
      const rise = smooth(arrive);
      const mx = lerp(PRIZE_WINDOW.x, REVEAL_AT.x, rise);
      const my = lerp(PRIZE_WINDOW.y, REVEAL_AT.y, rise);
      const ax = lerp(mx, ORDERS_TARGET.x, leave * leave);
      const ay = lerp(my, ORDERS_TARGET.y, leave * leave);
      const bob = 4 * Math.sin(revealAge * 3.2) * (1 - leave);

      const rimPulse = Math.sin(clamp(revealAge / 0.85, 0, 1) * Math.PI);
      revealRim.style.opacity = String(0.9 * rimPulse);
      revealRays.style.opacity = String(0.75 * smooth(revealAge / 0.22) * (1 - leave));
      revealRays.style.transform = `translate(-50%,-50%) rotate(${(revealAge * 28).toFixed(1)}deg) scale(${smooth(revealAge / 0.24).toFixed(3)})`;

      revealGlow.style.left = (ax / W * 100) + '%';
      revealGlow.style.top = (ay / H * 100) + '%';
      revealGlow.style.opacity = String(0.8 * (1 - leave));
      revealGlow.style.transform = `translate(-50%,-50%) scale(${(scale * 1.05).toFixed(3)})`;

      const toySize = lerp(HATCH_SIZE, 148 * Math.max(0.22, scale), rise);
      revealToy.style.left = (ax / W * 100) + '%';
      revealToy.style.top = ((ay + bob) / H * 100) + '%';
      revealToy.style.width = (toySize / W * 100) + '%';
      revealToy.style.transform = `translate(-50%,-50%) rotate(${(6 * Math.sin(revealAge * 2.4)).toFixed(1)}deg)`;

      const labelScale = smooth((revealAge - 0.16) / 0.24) * (1 - leave);
      revealLabel.style.left = (ax / W * 100) + '%';
      revealLabel.style.top = ((ay + 92 * scale) / H * 100) + '%';
      revealLabel.style.transform = `translate(-50%,-50%) scale(${labelScale.toFixed(3)})`;

      confettiNodes.forEach((node, i) => {
        const lane = Math.floor(i / 2);
        const left = i % 2 === 0;
        const age = revealAge - lane * 0.012;
        const dur = 1.45 + lane * 0.03;
        if (age <= 0 || age >= dur) { node.style.opacity = '0'; return; }
        const ct = age / dur;
        const side = left ? 1 : -1;
        const cx = (left ? 82 : 458) + side * (48 + lane * 10) * age;
        const cy = 362 - (20 + (lane % 5) * 5) * age + 68 * age * age;
        const alpha = clamp(age / 0.06, 0, 1) * (1 - smooth((ct - 0.65) / 0.35));
        node.style.left = (cx / W * 100) + '%';
        node.style.top = (cy / H * 100) + '%';
        node.style.opacity = String(alpha.toFixed(2));
        node.style.transform = `translate(-50%,-50%) rotate(${(side * (lane * 29 + age * 220)).toFixed(0)}deg)`;
      });
    }
  }

  function advanceLights(dt) {
    lightAge = (lightAge + dt) % 60;
    winFlash = Math.max(0, winFlash - dt);
    failFlash = Math.max(0, failFlash - dt);

    const grabbing = phase === 'grab';
    const powered = phase === 'aim' || grabbing;
    const hurry = grabbing && (stage === 'lower' || stage === 'close');
    const suspense = grabbing && lifted;
    const attract = phase === 'off' && !locked;
    const count = bulbNodes.length;
    const head = lightAge * (hurry ? 16 : 8);
    const flash = Math.floor(lightAge * 16) % 2 === 0;
    const party = Math.floor(lightAge * 8);

    for (let i = 0; i < count; i++) {
      let glow = 0;
      let color = '#fff5a3';
      if (winFlash > 0) {
        glow = (i % 2 === 0) === flash ? 1 : 0.2;
        color = partyColors[(i + party) % partyColors.length];
      } else if (failFlash > 0) {
        glow = Math.abs(Math.sin(failFlash * Math.PI / 0.4));
        color = '#ff7385';
      } else if (suspense) {
        glow = 0.55 + 0.45 * Math.sin(lightAge * Math.PI * 8);
      } else if (powered) {
        const behind = ((head - i) % (count * 0.5) + count * 0.5) % (count * 0.5);
        const tail = clamp(1 - behind / 5, 0, 1);
        glow = 0.22 + 0.78 * tail * tail;
      } else if (attract) {
        glow = 0.34 + 0.46 * (0.5 + 0.5 * Math.cos(Math.PI * 2 * (i * 2 / count - lightAge / 3)));
      }
      const {bulb, halo} = bulbNodes[i];
      bulb.style.opacity = String(0.45 + 0.55 * glow);
      bulb.style.transform = `translate(-50%,-50%) scale(${(1 + 0.18 * glow).toFixed(2)})`;
      bulb.style.background = glow > 0.35 ? `radial-gradient(circle at 35% 30%,#fff 0%,${color} 60%,#d89c46 100%)` : '#b8a680';
      halo.style.opacity = String((0.62 * glow).toFixed(2));
    }
    lampEl.style.opacity = locked ? '0' : String((winFlash > 0 ? 0.5 : 0.26 + 0.05 * Math.sin(lightAge * Math.PI)).toFixed(2));
  }

  function advanceStickHint(dt) {
    const show = phase === 'aim' && !locked && !hintDismissed && aimRemaining < 0 && stickPointer === null && introModal.hidden && drawer.hidden;
    if (!show) {
      if (!hintHandEl.hidden) hideHint();
      return;
    }
    hintAge += dt;
    const appear = smooth((hintAge - 0.35) / 0.3);
    if (appear <= 0) return;
    const turn = hintAge * 2.6;
    const rock = Math.sin(turn);
    poseStick(0.7 * rock * appear);

    const hx = JOYSTICK_CENTER.x + 12 + 18 * rock;
    const hy = JOYSTICK_CENTER.y - 36 - 6 * Math.cos(turn);
    hintHandEl.hidden = false;
    hintHandEl.style.left = (hx / W * 100) + '%';
    hintHandEl.style.top = (hy / H * 100) + '%';
    hintHandEl.style.opacity = String(appear.toFixed(2));
    hintHandEl.style.transform = `translate(-12%,-10%) rotate(${(-8 * rock).toFixed(1)}deg)`;

    for (const [el, side] of [[hintLeftEl, -1], [hintRightEl, 1]]) {
      const push = Math.max(0, rock * side);
      el.hidden = false;
      el.style.left = ((JOYSTICK_CENTER.x + side * (54 + 6 * push)) / W * 100) + '%';
      el.style.top = ((JOYSTICK_CENTER.y - 54) / H * 100) + '%';
      el.style.opacity = String((appear * (0.72 + 0.28 * push)).toFixed(2));
      el.style.transform = `translate(-50%,-50%) scale(${(side * (1 + 0.12 * push)).toFixed(2)},${(1 + 0.12 * push).toFixed(2)})`;
    }
  }

  function flyCoinsToWallet() {
    const origin = ordersBtn.getBoundingClientRect();
    const target = coinsEl.getBoundingClientRect();
    const rect = box.getBoundingClientRect();
    const unit = rect.width / W;
    const sx = origin.left + origin.width * 0.5 - rect.left;
    const sy = origin.top + origin.height * 0.5 - rect.top;
    const dx = target.left + target.width * 0.5 - rect.left - sx;
    const dy = target.top + target.height * 0.5 - rect.top - sy;
    for (let i = 0; i < 6; i++) {
      const c = new Image();
      c.src = icon('coin');
      c.alt = '';
      c.style.cssText = `position:absolute;pointer-events:none;z-index:30;width:${34 * unit}px;left:${sx}px;top:${sy}px`;
      box.append(c);
      const keys = Array.from({length: 18}, (_, j) => {
        const t = j / 17, bend = t * (1 - t) * 2;
        return {
          opacity: Math.min(1, 10 * t, 10 * (1 - t)),
          transform: `translate(${dx * t + (64 - 24 * i) * unit * bend}px,${dy * t + 28 * unit * bend}px) scale(${1 - 0.25 * t})`,
        };
      });
      c.animate(keys, {duration: 520, delay: 90 + 65 * i, fill: 'both', easing: 'ease-in-out'}).finished
        .then(() => { sound('claw_machine_coin'); c.remove(); }, () => c.remove());
    }
  }

  function renderOrdersDrawer() {
    refreshCabinet();
    const cur = clawState.order;
    const finalNow = isFinalMission(cabinet, cur);
    ordersNowEl.textContent = finalNow ? 'Final mission' : `Order ${cur + 1}/${cabinet.orderCount}`;
    resetTimerEl.textContent = formatResetShort(msUntilMidnight());
    ordersList.replaceChildren();
    const takenSet = new Set(clawState.taken);

    for (let i = 0; i < cabinet.orderCount; i++) {
      const final = isFinalMission(cabinet, i);
      const done = i < cur;
      const active = i === cur;
      const lockedRow = i > cur;
      const ready = active && !locked && canDeliverOrder(cabinet, i, clawState.taken);
      const reward = orderReward(cabinet, i);

      const card = element('div', 'order-card' + (final ? ' grand' : '') + (done ? ' done' : active ? ' active' : ''));
      card.append(element('span', 'order-num', String(i + 1)));

      const mid = element('div', 'order-mid');
      let progHave = 0, progNeed = 1;
      if (final) {
        mid.append(element('strong', 'order-goal-title', 'Clear the machine'));
        progHave = done ? cabinet.count : clawState.taken.length;
        progNeed = cabinet.count;
      } else {
        const reqsRow = element('div', 'order-reqs-row');
        progNeed = orderSize(cabinet, i);
        for (const [kind, needed] of requiredByKind(cabinet, i)) {
          const have = done ? needed : active ? Math.min(needed, availableForKind(cabinet, i, takenSet, kind)) : 0;
          progHave += have;
          const want = element('span', 'order-want');
          const img = new Image();
          img.src = portrait(kind);
          img.alt = cafeColor(kind);
          want.append(img, element('b', '', `${have}/${needed}`));
          reqsRow.append(want);
        }
        mid.append(reqsRow);
      }
      const pct = Math.round(clamp(progHave / Math.max(1, progNeed), 0, 1) * 100);
      const track = element('div', 'order-prog-track');
      const fill = element('div', 'order-prog-fill' + (pct >= 100 ? ' full' : ''));
      fill.style.width = pct + '%';
      track.append(fill, element('span', 'order-prog-text', `${progHave}/${progNeed}`));
      mid.append(track);
      card.append(mid);

      if (!final) {
        const rCell = element('div', 'order-reward-cell');
        rCell.append(rewardIcons(reward));
        card.append(rCell);
      }

      const actionCell = element('div', 'order-action-cell');
      if (done) {
        actionCell.append(element('span', 'order-state-pill done', 'Done'));
      } else if (lockedRow || locked) {
        const lockPill = element('span', 'order-state-pill locked');
        const li = new Image();
        li.src = icon('lock');
        li.alt = 'Locked';
        lockPill.append(li);
        actionCell.append(lockPill);
      } else {
        const btn = element('button', 'order-claim-btn', 'Claim');
        btn.type = 'button';
        btn.disabled = !ready;
        btn.onclick = () => {
          handleDeliver();
          renderOrdersDrawer();
        };
        actionCell.append(btn);
      }
      card.append(actionCell);

      if (final) {
        const ribbon = element('div', 'order-grand-ribbon');
        const tag = element('div', 'order-grand-tag');
        const chestImg = new Image();
        chestImg.src = pic('plush_chest_closed');
        chestImg.alt = 'Grand Prize';
        tag.append(chestImg, element('span', '', 'Grand\nprize'));
        ribbon.append(tag, rewardIcons(reward));
        card.append(ribbon);
      }
      ordersList.append(card);
    }
  }

  function handleDeliver() {
    const res = deliverCurrentOrder(account, dayNumber());
    if (!res) return;
    if (res.clearedCabinet) {
      account.pendingBadges ??= [];
      const earnedBadge = badgesFor(account, false).at(-2);
      if (earnedBadge && !account.pendingBadges.includes(earnedBadge.name)) {
        account.pendingBadges.push(earnedBadge.name);
      }
    }
    persist();
    sound('claw_machine_fanfare');
    if (res.reward.coins) {
      sound('bonus_coin_chime');
      flyCoinsToWallet();
    }
    refreshCabinet();
    if (res.clearedCabinet) buildPileDom();
    updateWallet();
    renderCoinTray();
    updateOrdersCorner();
    enterOff(res.clearedCabinet ? 'Grand Prize claimed! Fresh 30-cat cabinet stocked!' : 'Order delivered! Reward collected!');
  }

  // Controls: Joystick drag + keyboard + Round GRAB button + Orders clipboard + Modals.
  function updateStickFromEvent(e) {
    const r = stickTouch.getBoundingClientRect();
    const raw = (e.clientX - (r.left + r.width * 0.5)) / (r.width * 0.34);
    axisX = clamp(raw, -1, 1);
    poseStick(axisX);
    if (Math.abs(axisX) > 0.08 && phase === 'aim') {
      hintDismissed = true;
      if (aimRemaining < 0) {
        aimRemaining = AIM_TIME;
        shownSeconds = AIM_TIME;
        countdownText.textContent = String(AIM_TIME).padStart(2, '0');
        countdownEl.hidden = false;
        readout('Press GRAB to drop the claw');
      }
    }
  }

  function releaseStick() {
    stickPointer = null;
    axisX = 0;
    poseStick(0);
  }

  stickTouch.onpointerdown = e => {
    if (locked) return;
    if (account.tokens <= 0 && phase === 'off') { openOutOfTurns(); return; }
    if (phase !== 'aim') return;
    stickPointer = e.pointerId;
    try { stickTouch.setPointerCapture(e.pointerId); } catch {}
    updateStickFromEvent(e);
  };
  stickTouch.onpointermove = e => {
    if (stickPointer === e.pointerId) updateStickFromEvent(e);
  };
  stickTouch.onpointerup = stickTouch.onpointercancel = e => {
    if (stickPointer === e.pointerId) releaseStick();
  };
  stickTouch.onkeydown = e => {
    if (locked) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      if (account.tokens <= 0 && phase === 'off') { openOutOfTurns(); return; }
      if (phase !== 'aim') return;
      hintDismissed = true;
      aimX = clamp(aimX + (e.key === 'ArrowRight' ? 16 : -16), AIM_LEFT, AIM_RIGHT);
      renderClaw();
      renderAimGuide();
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      beginGrab();
    }
  };

  grabBtn.onclick = beginGrab;
  ordersBtn.onclick = () => {
    sound('sfx_popup_open');
    renderOrdersDrawer();
    drawer.hidden = false;
  };
  $('.orders-close').onclick = () => {
    sound('sfx_popup_close');
    drawer.hidden = true;
  };
  drawer.onclick = e => {
    if (e.target === drawer) {
      sound('sfx_popup_close');
      drawer.hidden = true;
    }
  };
  $('.claw-intro-go').onclick = () => {
    sound('sfx_click_button');
    clawState.introSeen = true;
    persist();
    introModal.hidden = true;
    startAiming();
  };
  $('.claw-turns-play').onclick = () => {
    sound('sfx_click_button');
    turnsModal.hidden = true;
    panel.close();
    opts.playLevel?.();
  };
  turnsModal.onclick = e => {
    if (e.target === turnsModal) turnsModal.hidden = true;
  };

  // Main 60 FPS frame loop.
  function tick(ts) {
    if (!box.isConnected || !panel.open) return;
    const dt = lastTs ? Math.min((ts - lastTs) / 1000, 0.05) : 1 / 60;
    lastTs = ts;

    advanceLights(dt);
    advanceHatchAndReveal(dt);

    if (powerFlashAge >= 0) {
      powerFlashAge += dt;
      const g = 1 - smooth(powerFlashAge / 0.26);
      powerFlashEl.style.opacity = String((g * 0.42).toFixed(2));
      if (g <= 0) powerFlashAge = -1;
    }
    if (moodAge >= 0) {
      moodAge += dt;
      const mt = moodAge / moodDuration;
      if (mt >= 1) {
        moodAge = -1;
        moodEl.style.opacity = '0';
      } else {
        const beat = Math.abs(Math.sin(mt * Math.PI * moodPulses)) * (1 - 0.5 * mt);
        moodEl.style.background = moodColor;
        moodEl.style.opacity = String(beat.toFixed(2));
      }
    }

    if (pileSim && !pileSim.resting) {
      pileSim.advance(dt);
      paintPile();
    }

    if (phase === 'aim') {
      advanceStickHint(dt);
      const targetSpeed = axisX * CLAW_SPEED;
      aimSpeed = lerp(aimSpeed, targetSpeed, 1 - Math.exp(-dt * 9));
      const wanted = aimX + aimSpeed * dt;
      const nextX = clamp(wanted, AIM_LEFT, AIM_RIGHT);
      if (nextX !== wanted) aimSpeed = 0;
      const travelled = dt > 0 ? (nextX - aimX) / dt : 0;
      aimX = nextX;
      sway(travelled, dt, LOOSE_CABLE);
      renderClaw();
      renderAimGuide();

      motorCooldown -= dt;
      if (Math.abs(aimSpeed) > 35 && motorCooldown <= 0) {
        sound('claw_machine_motor', 1, 0.45);
        motorCooldown = 0.55;
      }

      if (aimRemaining >= 0) {
        aimRemaining -= dt;
        if (aimRemaining <= 0) {
          beginGrab();
        } else {
          const secs = Math.ceil(aimRemaining);
          const hurry = secs <= HURRY_SECONDS;
          if (shownSeconds !== secs) {
            shownSeconds = secs;
            countdownText.textContent = String(secs).padStart(2, '0');
            countdownEl.classList.toggle('hurry', hurry);
            if (hurry) sound('claw_machine_tick');
          }
          if (hurry) {
            const pulse = 1 - smooth((secs - aimRemaining) / 0.36);
            countdownText.style.transform = `scale(${(1 + 0.12 * pulse).toFixed(3)})`;
          } else {
            countdownText.style.transform = '';
          }
        }
      }
    } else if (phase === 'grab') {
      advanceGrab(dt);
    } else {
      autoStartAge += dt;
      if (swing !== 0 || swingSpeed !== 0) {
        sway(0, dt, LOOSE_CABLE);
        renderClaw();
      }
      if (autoStartAge >= 0.7) startAiming();
    }

    rafId = requestAnimationFrame(tick);
  }

  countdownTimer = setInterval(() => {
    if (!drawer.hidden && resetTimerEl.isConnected) {
      resetTimerEl.textContent = formatResetShort(msUntilMidnight());
    }
  }, 15000);

  poseStick(0);
  buildPileDom();
  enterOff();
  if (!locked && cabinet.tutorial && clawState.taken.length === 0 && !clawState.introSeen) {
    introModal.hidden = false;
  } else if (!locked && account.tokens > 0) {
    startAiming();
  }
  rafId = requestAnimationFrame(tick);

  panel.addEventListener('close', () => {
    cancelAnimationFrame(rafId);
    clearInterval(countdownTimer);
    releaseStick();
    refresh();
  }, {once: true});
}
