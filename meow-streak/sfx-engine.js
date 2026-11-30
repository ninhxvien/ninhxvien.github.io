/**
 * Low-latency Web Audio API SFX engine with automatic HTMLAudio fallback.
 * Eliminates mobile iOS/Android HTML5 <audio> playback jitter and supports
 * smooth playbackRate pitch climbing on combos and landings.
 */
export function createSfxEngine({basePath = './assets/audio/sfx/', baseVolume = 0.36} = {}) {
  let ctx = null;
  let muted = false;
  const buffers = new Map();
  const activeSources = new Set();
  const htmlPool = new Map();

  function ensureContext() {
    if (ctx) return ctx;
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function unlock() {
    const c = ensureContext();
    if (c && c.state === 'suspended') {
      c.resume().catch(() => {});
    }
  }

  function loadBuffer(name) {
    if (buffers.has(name)) return buffers.get(name);
    const c = ensureContext();
    if (!c || typeof fetch !== 'function') return Promise.resolve(null);
    const entry = {buffer: null, ready: false};
    entry.promise = fetch(basePath + name + '.mp3')
      .then(r => (r.ok ? r.arrayBuffer() : null))
      .then(arr => (arr ? c.decodeAudioData(arr) : null))
      .then(buf => {
        entry.buffer = buf;
        entry.ready = true;
        return buf;
      })
      .catch(() => {
        entry.ready = true;
        return null;
      });
    buffers.set(name, entry);
    return entry;
  }

  function playHtml(name, pitch, gain) {
    if (typeof Audio === 'undefined') return null;
    if (!htmlPool.has(name)) htmlPool.set(name, []);
    const voices = htmlPool.get(name);
    const idle = voices.findIndex(a => a.paused || a.ended);
    let voice;
    if (idle >= 0) voice = voices.splice(idle, 1)[0];
    else if (voices.length < 3) {
      voice = new Audio(basePath + name + '.mp3');
      voice.preload = 'auto';
      voice.preservesPitch = false;
    } else voice = voices.shift();
    voices.push(voice);
    voice.volume = Math.min(1, baseVolume * gain);
    voice.playbackRate = pitch;
    voice.currentTime = 0;
    voice.play().catch(() => {});
    return voice;
  }

  function play(name, pitch = 1, gain = 1) {
    if (muted || !name) return null;
    const c = ensureContext();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
    const entry = loadBuffer(name);
    if (c && c.state === 'running' && entry?.buffer) {
      try {
        const src = c.createBufferSource();
        const g = c.createGain();
        src.buffer = entry.buffer;
        src.playbackRate.value = Math.max(0.5, Math.min(2.5, pitch));
        g.gain.value = Math.min(1, baseVolume * gain);
        src.connect(g);
        g.connect(c.destination);
        activeSources.add(src);
        src.onended = () => activeSources.delete(src);
        src.start(0);
        return {
          paused: false,
          ended: false,
          pause() {
            try { src.stop(); } catch {}
            this.paused = true;
            this.ended = true;
          },
        };
      } catch {
        // Fall through to HTMLAudio
      }
    }
    return playHtml(name, pitch, gain);
  }

  function preload(names) {
    if (!ensureContext()) return;
    for (const name of names) loadBuffer(name);
  }

  function setMuted(value) {
    muted = !!value;
    if (muted) stopAll();
  }

  function stopAll() {
    for (const src of [...activeSources]) {
      try { src.stop(); } catch {}
    }
    activeSources.clear();
    for (const voices of htmlPool.values()) {
      for (const v of voices) {
        try { v.pause(); } catch {}
      }
    }
  }

  return {play, preload, unlock, setMuted, stopAll};
}
