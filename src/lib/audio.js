// Background music: one theme per section, cross-faded, mute remembered.
const KEY = 'dna-bgm-muted';

export function createBgm(tracks) {
  const listeners = new Set();
  let muted = localStorage.getItem(KEY) === '1';
  let unlocked = false;
  let current = null; // HTMLAudioElement
  let currentSrc = '';
  let ducked = 0; // >0 while voice lines / videos play

  const targetVol = () => (muted || ducked ? 0 : 0.45);

  function fade(el, to, ms = 700, done) {
    const from = el.volume;
    const t0 = performance.now();
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      el.volume = from + (to - from) * k;
      if (k < 1) requestAnimationFrame(tick);
      else done?.();
    };
    requestAnimationFrame(tick);
  }

  function play(src) {
    currentSrc = src;
    if (!unlocked) return;
    if (current && current.dataset.src === src) {
      if (!muted && current.paused) current.play().catch(() => {});
      fade(current, targetVol());
      return;
    }
    const old = current;
    if (old) fade(old, 0, 600, () => old.pause());
    const el = new Audio(src);
    el.dataset.src = src;
    el.loop = true;
    el.volume = 0;
    current = el;
    if (!muted) el.play().then(() => fade(el, targetVol())).catch(() => {});
  }

  function setMuted(m) {
    muted = m;
    localStorage.setItem(KEY, m ? '1' : '0');
    if (current) {
      if (m) fade(current, 0, 400, () => current?.pause());
      else current.play().then(() => fade(current, targetVol())).catch(() => {});
    } else if (!m) play(currentSrc);
    listeners.forEach((fn) => fn(muted));
  }

  // Browsers block autoplay until the first user gesture.
  const unlock = () => {
    if (unlocked) return;
    unlocked = true;
    if (currentSrc) play(currentSrc);
  };
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((ev) =>
    window.addEventListener(ev, unlock, { once: true, passive: true }),
  );

  return {
    tracks,
    playIndex: (i) => play(tracks[i % tracks.length]),
    toggle: () => setMuted(!muted),
    get muted() { return muted; },
    onChange: (fn) => (listeners.add(fn), fn(muted)),
    duck(on) {
      ducked = Math.max(0, ducked + (on ? 1 : -1));
      if (current) fade(current, targetVol(), 400);
    },
  };
}
