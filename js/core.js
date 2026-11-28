'use strict';
// 全局命名空间、常量、数学工具、输入
(function () {
  const Q = (window.Q = {});
  Object.assign(Q, { W: 640, H: 360, BW: 641, BH: 361, TS: 16, MW: 80, MH: 40, M: 192 });
  Q.RW = Q.MW * Q.TS;
  Q.RH = Q.MH * Q.TS;

  Q.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  Q.lerp = (a, b, t) => a + (b - a) * t;
  Q.damp = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt);
  Q.approach = (v, t, d) => (v < t ? Math.min(v + d, t) : Math.max(v - d, t));
  Q.sign = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);
  Q.rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
  Q.smooth = (t) => t * t * (3 - 2 * t);
  Q.angDiff = (a, b) => {
    let d = (b - a) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  };
  Q.rng = (seed) => () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  Q.hash2 = (x, y, s = 0) => {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  Q.vnoise = (x, y, s = 0) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = Q.hash2(ix, iy, s), b = Q.hash2(ix + 1, iy, s), c = Q.hash2(ix, iy + 1, s), d = Q.hash2(ix + 1, iy + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  Q.fbm = (x, y, s = 0, o = 4) => {
    let f = 0, amp = 0.5, fr = 1, n = 0;
    for (let i = 0; i < o; i++) { f += amp * Q.vnoise(x * fr, y * fr, s + i * 17); n += amp; amp *= 0.5; fr *= 2; }
    return f / n;
  };
  Q.canvas = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = false;
    return { c, x };
  };
  Q.hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  Q.params = new URLSearchParams(location.search);

  // ---------- 输入 ----------
  const K = (Q.K = { down: new Set(), hit: new Set(), up: new Set() });
  Q.act = {
    left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
    jump: ['Space', 'KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'],
    roll: ['ShiftLeft', 'ShiftRight'], aim: ['Mouse2'], fire: ['Mouse0'], skill: ['KeyE'],
    toggleSlash: ['Digit1', 'Numpad1'], toggleStop: ['Digit2', 'Numpad2'],
    restart: ['KeyR'], help: ['KeyH'],
  };
  const GAME = new Set(Object.values(Q.act).flat());
  Q.held = (a) => Q.act[a].some((c) => K.down.has(c));
  Q.pressed = (a) => Q.act[a].some((c) => K.hit.has(c));
  Q.released = (a) => Q.act[a].some((c) => K.up.has(c));
  Q.clearEdges = () => { K.hit.clear(); K.up.clear(); };
  Q.consume = (a) => { for (const c of Q.act[a]) K.hit.delete(c); };
  Q.keyDown = (code) => { if (!K.down.has(code)) K.hit.add(code); K.down.add(code); Q.onKey && Q.onKey(code); };
  Q.keyUp = (code) => { if (K.down.has(code)) K.up.add(code); K.down.delete(code); };
  addEventListener('keydown', (e) => {
    if (GAME.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    Q.keyDown(e.code);
  });
  addEventListener('keyup', (e) => Q.keyUp(e.code));
  addEventListener('blur', () => { for (const c of [...K.down]) Q.keyUp(c); });
})();
