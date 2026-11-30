/**
 * Pooled 60 FPS Canvas 2D VFX engine for Meow Streak.
 * Auto-sleeps when no particles are active (0 idle RAF overhead on mobile).
 */
const PALETTE = {
  red: '#f05a46',
  blue: '#4f86f7',
  yellow: '#ffca3a',
  black: '#8f8294',
  pink: '#ff8fab',
  orange: '#ff9234',
  lightblue: '#67d4f6',
  green: '#6bc977',
  purple: '#b67be6',
  brown: '#b57b4a',
  gold: '#ffd66b',
  cream: '#fff5d6',
  ice: '#b5f0ff',
};

function drawStar(ctx, r) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : r * 0.38;
    const a = (i * Math.PI) / 4;
    if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fill();
}

function drawHeart(ctx, r) {
  ctx.beginPath();
  ctx.moveTo(0, r * 0.72);
  ctx.bezierCurveTo(-r * 1.15, r * 0.05, -r * 0.95, -r * 0.92, 0, -r * 0.28);
  ctx.bezierCurveTo(r * 0.95, -r * 0.92, r * 1.15, r * 0.05, 0, r * 0.72);
  ctx.closePath();
  ctx.fill();
}

function drawPaw(ctx, r) {
  ctx.beginPath();
  ctx.ellipse(0, r * 0.25, r * 0.56, r * 0.44, 0, 0, Math.PI * 2);
  ctx.fill();
  const toes = [[-0.56, -0.22], [-0.20, -0.52], [0.20, -0.52], [0.56, -0.22]];
  for (const [tx, ty] of toes) {
    ctx.beginPath();
    ctx.arc(tx * r, ty * r, r * 0.21, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function createCafeVfx() {
  let canvas = null;
  let ctx = null;
  let w = 0, h = 0, dpr = 1;
  let raf = 0, last = 0, lastTrailAt = 0;
  const particles = [];
  const MAX_PARTICLES = 140;

  function ensureCanvas() {
    if (typeof document === 'undefined') return false;
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'cafe-vfx-layer';
      canvas.setAttribute('aria-hidden', 'true');
      Object.assign(canvas.style, {
        position: 'fixed',
        inset: '0',
        width: '100vw',
        height: '100dvh',
        pointerEvents: 'none',
        zIndex: '9500',
      });
      document.body.append(canvas);
      ctx = canvas.getContext('2d');
      resize();
      window.addEventListener('resize', resize, {passive: true});
    }
    return !!ctx;
  }

  function resize() {
    if (!canvas || !ctx) return;
    w = window.innerWidth;
    h = window.innerHeight;
    const maxDpr = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 1 : 2;
    dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function wake() {
    if (raf || !particles.length) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  function spawn(p) {
    if (!ensureCanvas()) return;
    if (particles.length >= MAX_PARTICLES) particles.shift();
    particles.push(p);
    wake();
  }

  function tick(now) {
    raf = 0;
    if (!ctx) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    ctx.clearRect(0, 0, w, h);

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        particles.splice(i, 1);
        continue;
      }
      const t = p.age / p.life;
      p.vx *= Math.pow(p.drag ?? 0.92, dt * 60);
      p.vy = p.vy * Math.pow(p.drag ?? 0.92, dt * 60) + (p.gravity ?? 0) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += (p.spin ?? 0) * dt;

      const alpha = p.kind === 'ring'
        ? (1 - t) * (p.alpha ?? 0.72)
        : Math.min(1, t * 7) * Math.pow(1 - t, 1.35) * (p.alpha ?? 1);
      if (alpha <= 0.01) continue;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);

      if (p.kind === 'ring') {
        const radius = p.r0 + (p.r1 - p.r0) * (1 - (1 - t) ** 3);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.2, (p.stroke ?? 3.5) * (1 - t * 0.65));
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const scale = p.kind === 'mote'
          ? 0.7 + 0.45 * Math.sin(t * Math.PI)
          : (0.45 + 0.75 * Math.sin(Math.min(1, t * 1.4) * Math.PI * 0.5)) * (1 - t * 0.35);
        const r = p.size * scale;
        ctx.fillStyle = p.color;
        if (p.kind === 'star') drawStar(ctx, r);
        else if (p.kind === 'heart') drawHeart(ctx, r);
        else if (p.kind === 'paw') drawPaw(ctx, r);
        else if (p.kind === 'ice') {
          ctx.beginPath();
          ctx.moveTo(0, -r * 1.2);
          ctx.lineTo(r * 0.72, 0);
          ctx.lineTo(0, r * 1.2);
          ctx.lineTo(-r * 0.72, 0);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    if (particles.length) raf = requestAnimationFrame(tick);
  }

  function tint(colorName) {
    return PALETTE[colorName] || PALETTE.gold;
  }

  function burst(x, y, {count = 8, kinds = ['star', 'mote'], colors = [PALETTE.gold, PALETTE.cream], speed = [50, 145], size = [4, 8], life = [0.35, 0.62], gravity = 90} = {}) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.55;
      const spd = speed[0] + Math.random() * (speed[1] - speed[0]);
      spawn({
        kind: kinds[i % kinds.length],
        color: colors[i % colors.length],
        x, y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 24,
        gravity,
        drag: 0.91,
        size: size[0] + Math.random() * (size[1] - size[0]),
        rot: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 6,
        age: 0,
        life: life[0] + Math.random() * (life[1] - life[0]),
        alpha: 0.95,
      });
    }
  }

  function ring(x, y, color = PALETTE.gold, r0 = 8, r1 = 44, life = 0.42, stroke = 3.5) {
    spawn({kind: 'ring', color, x, y, vx: 0, vy: 0, rot: 0, r0, r1, stroke, age: 0, life, alpha: 0.78});
  }

  return {
    pickup(x, y, colorName) {
      const c = tint(colorName);
      burst(x, y, {count: 6, kinds: ['mote', 'star'], colors: [PALETTE.cream, c, PALETTE.gold], speed: [35, 95], size: [3.5, 6.5], life: [0.26, 0.42], gravity: -30});
    },
    trail(x, y, colorName) {
      const now = performance.now();
      if (now - lastTrailAt < 38) return;
      lastTrailAt = now;
      const c = tint(colorName);
      spawn({
        kind: Math.random() < 0.45 ? 'star' : 'mote',
        color: Math.random() < 0.5 ? PALETTE.cream : c,
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 24,
        vy: 12 + Math.random() * 24,
        gravity: 25,
        drag: 0.94,
        size: 3.2 + Math.random() * 3.4,
        rot: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 4,
        age: 0,
        life: 0.32 + Math.random() * 0.22,
        alpha: 0.8,
      });
    },
    land(x, y, colorName, matched = false) {
      const c = tint(colorName);
      burst(x, y, {
        count: matched ? 10 : 5,
        kinds: matched ? ['star', 'heart', 'mote'] : ['mote'],
        colors: matched ? [c, PALETTE.gold, PALETTE.cream] : [PALETTE.cream, PALETTE.gold],
        speed: matched ? [55, 150] : [28, 70],
        size: matched ? [4.5, 8] : [3, 5],
        life: matched ? [0.34, 0.58] : [0.22, 0.36],
        gravity: matched ? 75 : 40,
      });
      if (matched) ring(x, y, c, 10, 42, 0.38, 3);
    },
    cushionPop(x, y, colorName) {
      const c = tint(colorName);
      burst(x, y, {count: 10, kinds: ['heart', 'star', 'paw'], colors: [c, PALETTE.gold, PALETTE.cream], speed: [60, 155], size: [5, 8.5], life: [0.42, 0.7], gravity: 85});
      ring(x, y, PALETTE.gold, 8, 46, 0.44, 3.2);
    },
    sillArrive(x, y, colorName) {
      const c = tint(colorName);
      ring(x, y, PALETTE.gold, 6, 36, 0.45, 3);
      burst(x, y, {count: 8, kinds: ['star', 'mote'], colors: [PALETTE.gold, PALETTE.cream, c], speed: [35, 105], size: [4, 7.5], life: [0.38, 0.65], gravity: -20});
    },
    combo(x, y, tier = 1) {
      const count = Math.min(26, 10 + tier * 4);
      const colors = tier >= 3 ? ['#ff8fab', PALETTE.gold, '#67d4f6', PALETTE.cream] : [PALETTE.gold, '#ff9234', PALETTE.cream];
      burst(x, y, {count, kinds: ['star', 'heart', 'paw'], colors, speed: [85, 220], size: [5.5, 10], life: [0.5, 0.88], gravity: 130});
      ring(x, y, PALETTE.gold, 14, 68 + tier * 8, 0.52, 4);
    },
    unlock(x, y) {
      ring(x, y, PALETTE.gold, 10, 56, 0.48, 3.8);
      burst(x, y, {count: 14, kinds: ['star', 'mote'], colors: [PALETTE.gold, PALETTE.cream, '#ff9234'], speed: [70, 180], size: [5, 8.5], life: [0.44, 0.72], gravity: 95});
    },
    thaw(x, y) {
      ring(x, y, PALETTE.ice, 10, 52, 0.46, 3.4);
      burst(x, y, {count: 14, kinds: ['ice', 'star'], colors: [PALETTE.ice, '#ffffff', PALETTE.gold], speed: [75, 195], size: [5, 9], life: [0.42, 0.74], gravity: 150});
    },
    clear() {
      particles.length = 0;
      if (ctx) ctx.clearRect(0, 0, w, h);
    },
  };
}
