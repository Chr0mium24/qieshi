'use strict';
// 合成音效（无外部素材）
(function () {
  const S = (Q.S = { ctx: null, last: {} });
  S.init = function () {
    if (S.ctx) { if (S.ctx.state === 'suspended') S.ctx.resume(); return; }
    try {
      const A = new (window.AudioContext || window.webkitAudioContext)();
      S.ctx = A;
      S.master = A.createGain(); S.master.gain.value = 0.5;
      S.lp = A.createBiquadFilter(); S.lp.type = 'lowpass'; S.lp.frequency.value = 18000; S.lp.Q.value = 0.7;
      const comp = A.createDynamicsCompressor();
      S.master.connect(S.lp); S.lp.connect(comp); comp.connect(A.destination);
      const n = A.sampleRate * 2, buf = A.createBuffer(1, n, A.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      S.noiseBuf = buf;
      const bb = A.createBuffer(1, n, A.sampleRate), bd = bb.getChannelData(0);
      let last = 0;
      for (let i = 0; i < n; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; bd[i] = last * 3.5; }
      const amb = A.createBufferSource(); amb.buffer = bb; amb.loop = true;
      const af = A.createBiquadFilter(); af.type = 'lowpass'; af.frequency.value = 260;
      const ag = A.createGain(); ag.gain.value = 0.12;
      amb.connect(af); af.connect(ag); ag.connect(S.master); amb.start();
      for (const [f, g] of [[55, 0.03], [110, 0.012], [167, 0.006]]) { const o = A.createOscillator(); o.frequency.value = f; const og = A.createGain(); og.gain.value = g; o.connect(og); og.connect(S.master); o.start(); }
    } catch (e) { S.ctx = null; }
  };
  S.slow = function (k) {
    if (!S.ctx) return;
    S.lp.frequency.setTargetAtTime(18000 * Math.pow(1 - k, 2) + 600 * k, S.ctx.currentTime, 0.05);
  };
  function env(g, t, a, d, v) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function noise(t, dur, o) {
    const A = S.ctx, s = A.createBufferSource(); s.buffer = S.noiseBuf;
    const f = A.createBiquadFilter(); f.type = o.type || 'bandpass'; f.Q.value = o.q || 1;
    f.frequency.setValueAtTime(o.f0 || 1000, t); if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + dur);
    const g = A.createGain(); env(g, t, o.a || 0.003, dur, o.g || 0.3);
    s.connect(f); f.connect(g); g.connect(S.master);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  function tone(t, dur, o) {
    const A = S.ctx, s = A.createOscillator(); s.type = o.w || 'sine';
    s.frequency.setValueAtTime(o.f0, t); if (o.f1) s.frequency.exponentialRampToValueAtTime(o.f1, t + dur);
    const g = A.createGain(); env(g, t, o.a || 0.003, dur, o.g || 0.2);
    s.connect(g); g.connect(S.master); s.start(t); s.stop(t + dur + 0.05);
  }
  const SFX = {
    shot: (t) => { noise(t, 0.09, { type: 'highpass', f0: 1800, g: 0.45 }); tone(t, 0.08, { w: 'square', f0: 240, f1: 50, g: 0.22 }); tone(t, 0.03, { f0: 2400, f1: 900, g: 0.12 }); },
    eshot: (t) => { noise(t, 0.07, { f0: 1300, q: 1.2, g: 0.22 }); tone(t, 0.07, { w: 'sawtooth', f0: 170, f1: 60, g: 0.1 }); },
    mark: (t, v) => { tone(t, 0.35, { f0: 2200 + v * 400, f1: 1700 + v * 400, g: 0.16 }); tone(t, 0.22, { w: 'triangle', f0: 880, f1: 1500, g: 0.1 }); noise(t, 0.1, { type: 'highpass', f0: 4000, g: 0.18 }); tone(t, 0.32, { f0: 110, f1: 38, g: 0.5 }); },
    shatter: (t) => { noise(t, 0.5, { type: 'highpass', f0: 1400, f1: 5000, g: 0.4 }); tone(t, 0.45, { f0: 130, f1: 30, g: 0.55 }); for (let i = 0; i < 5; i++) tone(t + i * 0.03, 0.18, { f0: 2500 + Math.random() * 3000, g: 0.05 }); },
    freeze: (t) => { for (const f of [880, 1320, 1760, 2640]) tone(t, 0.9, { f0: f, g: 0.06 }); noise(t, 0.35, { type: 'highpass', f0: 6000, g: 0.2 }); tone(t, 0.5, { f0: 240, f1: 40, g: 0.45 }); },
    drain: (t) => { noise(t, 0.7, { f0: 3200, f1: 250, q: 3, g: 0.3 }); tone(t, 0.6, { f0: 700, f1: 120, g: 0.12 }); },
    slash: (t) => { noise(t, 0.16, { f0: 3500, f1: 700, q: 1.5, g: 0.55 }); tone(t, 0.12, { w: 'sawtooth', f0: 1500, f1: 180, g: 0.15 }); tone(t + 0.02, 0.4, { f0: 90, f1: 32, g: 0.6 }); },
    blink: (t) => { noise(t, 0.12, { f0: 800, f1: 6000, q: 2, g: 0.3 }); },
    stop: (t) => { tone(t, 1.2, { f0: 70, f1: 28, g: 0.7 }); noise(t, 0.9, { type: 'lowpass', f0: 900, f1: 120, g: 0.35 }); tone(t, 0.5, { f0: 1600, f1: 160, g: 0.18 }); for (const f of [523, 784, 1046]) tone(t + 0.05, 1.4, { f0: f, g: 0.04, a: 0.1 }); },
    tick: (t) => { tone(t, 0.025, { w: 'square', f0: 2200, g: 0.05 }); },
    replay: (t, v) => { noise(t, v, { f0: 300, f1: 5000, q: 2, g: 0.35 }); tone(t, v, { w: 'sawtooth', f0: 80, f1: 600, g: 0.08 }); },
    settle: (t) => { tone(t, 0.9, { f0: 90, f1: 26, g: 0.8 }); noise(t, 0.8, { type: 'highpass', f0: 1200, f1: 6000, g: 0.4 }); for (let i = 0; i < 8; i++) tone(t + i * 0.025, 0.25, { f0: 2000 + Math.random() * 4000, g: 0.05 }); },
    jump: (t) => noise(t, 0.05, { type: 'highpass', f0: 1500, g: 0.07 }),
    land: (t, v) => noise(t, 0.07, { type: 'lowpass', f0: 700, g: 0.18 * v }),
    step: (t) => noise(t, 0.025, { f0: 1000 + Math.random() * 600, q: 2, g: 0.05 }),
    roll: (t) => noise(t, 0.22, { f0: 700, f1: 300, q: 1, g: 0.12 }),
    reload: (t) => { tone(t, 0.02, { w: 'square', f0: 3000, g: 0.05 }); tone(t + 0.035, 0.02, { w: 'square', f0: 4200, g: 0.04 }); },
    empty: (t) => tone(t, 0.03, { w: 'square', f0: 700, g: 0.07 }),
    alert: (t) => { tone(t, 0.06, { w: 'square', f0: 880, g: 0.06 }); tone(t + 0.07, 0.08, { w: 'square', f0: 1320, g: 0.06 }); },
    tele: (t) => tone(t, 0.25, { w: 'sawtooth', f0: 300, f1: 1100, g: 0.1 }),
    tele2: (t) => { tone(t, 0.07, { w: 'square', f0: 1500, g: 0.12 }); tone(t + 0.09, 0.07, { w: 'square', f0: 1500, g: 0.12 }); },
    slam: (t) => { tone(t, 0.55, { f0: 85, f1: 28, g: 0.8 }); noise(t, 0.45, { type: 'lowpass', f0: 500, g: 0.5 }); },
    dash: (t) => noise(t, 0.25, { f0: 2200, f1: 500, q: 1.5, g: 0.3 }),
    beam: (t) => { tone(t, 0.3, { w: 'sawtooth', f0: 2000, f1: 180, g: 0.25 }); noise(t, 0.3, { type: 'highpass', f0: 2500, g: 0.3 }); },
    death: (t) => { tone(t, 0.7, { f0: 220, f1: 40, g: 0.5 }); noise(t, 0.4, { f0: 600, f1: 3000, q: 4, g: 0.3 }); },
    unlock: (t) => { [660, 990, 1320, 1980].forEach((f, i) => tone(t + i * 0.06, 0.5, { f0: f, g: 0.08 })); },
    restart: (t) => { noise(t, 0.25, { f0: 5000, f1: 400, q: 2, g: 0.25 }); },
  };
  S.play = function (name, v = 1) {
    if (!S.ctx || !SFX[name]) return;
    const now = S.ctx.currentTime;
    if (S.last[name] && now - S.last[name] < 0.025) return;
    S.last[name] = now;
    try { SFX[name](now + 0.005, v); } catch (e) { /* 静默 */ }
  };
})();
