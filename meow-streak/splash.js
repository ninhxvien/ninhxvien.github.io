// Smooth 2s-minimum splash progress meter + rotating cozy proverb while assets warm up behind the scenes.
(() => {
  const MIN_SPLASH_MS = 2000;
  const startedAt = performance.now();
  window.__splashStartedAt = startedAt;
  const splash = document.querySelector('#splash');
  const fill = document.querySelector('#splash-fill');
  const pctEl = document.querySelector('#splash-pct');
  let progress = 12;
  const paint = pct => {
    progress = Math.max(progress, Math.min(100, pct));
    const rounded = progress.toFixed(0) + '%';
    if (fill) fill.style.width = rounded;
    if (pctEl) pctEl.textContent = rounded;
  };
  paint(12);
  let ticker = setInterval(() => {
    if (!splash?.isConnected || progress >= 94) { clearInterval(ticker); ticker = 0; return; }
    const elapsed = performance.now() - startedAt;
    const t = Math.min(1, elapsed / MIN_SPLASH_MS);
    const eased = 1 - (1 - t) * (1 - t);
    paint(12 + eased * 82);
  }, 50);
  window.__setSplashProgress = pct => {
    paint(pct);
    if (pct >= 100 && ticker) { clearInterval(ticker); ticker = 0; }
  };
  fetch('./data/loading-quotes.json').then(r => r.json()).then(quotes => {
    if (!splash?.isConnected || !quotes.length) return;
    const key = 'plush.splash-quote';
    let i = 0;
    try {
      i = Math.max(0, parseInt(localStorage.getItem(key)) || 0) % quotes.length;
      localStorage.setItem(key, String((i + 1) % quotes.length));
    } catch {}
    splash.querySelector('blockquote').textContent = quotes[i][0];
    splash.querySelector('figcaption').textContent = '– ' + quotes[i][1];
  }).catch(() => {});
})();
