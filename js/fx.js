'use strict';
// 特效：子弹、粒子、涟漪、残影、碎片、闪光、震屏/顿帧
(function () {
  const F = (Q.F = {});
  const { rnd, clamp } = Q;
  const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  F.rgba = rgba;
  F.CY = [80, 235, 255]; F.WH = [235, 250, 255]; F.OR = [255, 140, 50]; F.RD = [255, 60, 50]; F.MG = [255, 60, 200]; F.GD = [255, 230, 160];

  F.reset = () => {
    F.parts = []; F.shots = []; F.eshots = []; F.ripples = []; F.lights = []; F.ghosts = []; F.debris = []; F.beams = []; F.shocks = [];
    F.trauma = 0; F.hitstop = 0; F.white = 0; F.inv = 0; F.chroma = 0;
  };
  F.reset();

  // ---------- 冲击反馈 ----------
  F.shake = (t) => { F.trauma = Math.min(1, F.trauma + t); };
  F.stop = (s) => { F.hitstop = Math.max(F.hitstop, s); };
  F.ripple = (x, y, R, s, dur) => F.ripples.push({ x, y, R, s, dur, t: 0 });
  F.light = (x, y, col, i, r, life, o = {}) => F.lights.push({ x, y, col, i, r, life, max: life, sh: o.sh, clock: o.clock || 'w', follow: o.follow });
  F.part = (o) => { o.max = o.life; o.clock = o.clock || 'w'; F.parts.push(o); return o; };
  F.sparks = (x, y, ang, spread, n, cols, spd, life, o = {}) => {
    for (let i = 0; i < n; i++) {
      const a = ang + (Math.random() - 0.5) * spread, v = spd[0] + Math.random() * (spd[1] - spd[0]);
      F.part({ k: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.5 + Math.random() * 0.7), c: cols[(Math.random() * cols.length) | 0], g: o.g ?? 300, drag: o.drag ?? 3, len: o.len ?? 0.025, clock: o.clock, w: o.w || 1 });
    }
  };
  F.ring = (x, y, r0, r1, col, life, w = 1.5, clock = 'r') => F.part({ k: 'ring', x, y, r0, r1, c: col, life, w, clock, vx: 0, vy: 0 });
  F.glint = (x, y, col, size, life, clock = 'r') => F.part({ k: 'glint', x, y, c: col, size, life, clock, vx: 0, vy: 0 });
  F.disc = (x, y, col, r, life, clock = 'r') => F.part({ k: 'disc', x, y, c: col, r, life, clock, vx: 0, vy: 0 });
  F.motes = (x, y, n, col) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = 40 + Math.random() * 80;
      F.part({ k: 'mote', x: x + rnd(-4, 4), y: y + rnd(-6, 6), vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1.4, c: col || F.CY, delay: Math.random() * 0.15, clock: 'p' });
    }
  };
  // 以像素样本碎裂
  F.shatter = (samples, o = {}) => {
    const step = o.step || 1, cx = o.cx, cy = o.cy;
    for (let i = 0; i < samples.length; i += step) {
      const s = samples[i];
      const dx = s.x - cx, dy = s.y - cy, d = Math.hypot(dx, dy) || 1;
      const sp = (o.spd || 140) * (0.4 + Math.random());
      let vx = (dx / d) * sp + (o.dx || 0) * (0.3 + Math.random() * 0.7), vy = (dy / d) * sp + (o.dy || 0) * (0.3 + Math.random() * 0.7) - (o.up || 60) * Math.random();
      if (o.implode) { vx *= -0.2; vy *= -0.2; }
      const glow = o.glow && (Math.random() < o.glowP || s.e);
      F.part({ k: 'px', x: s.x + 0.5, y: s.y + 0.5, vx, vy, life: (o.life || 1.6) * (0.6 + Math.random() * 0.8), c: o.tint ? s.c.map((v, j) => v * 0.4 + o.tint[j] * 0.6) : s.c,
        em: glow ? (s.e || o.glow) : null, g: o.g ?? 520, drag: o.drag ?? 1.2, sz: Math.random() < (o.big || 0.25) ? 2 : 1, bounce: true, clock: o.clock || 'w', fade: o.fade });
    }
  };
  F.dust = (x, y, n, o = {}) => {
    for (let i = 0; i < n; i++) F.part({ k: 'dust', x: x + rnd(-3, 3), y: y - rnd(0, 2), vx: rnd(-1, 1) * (o.spd || 40) + (o.vx || 0), vy: -rnd(5, 30), life: rnd(0.3, 0.6), r: rnd(1.5, 3.2), c: o.c || [150, 158, 170], a: o.a || 0.35, g: -10, drag: 4, clock: o.clock || 'p' });
  };
  F.ghost = (g, wx, wy, col, life, o = {}) => {
    if (!g || !g.alb) return;
    let gh = F.ghosts.find((q) => q.dead && q.cv.c.width === g.w && q.cv.c.height === g.h);
    if (!gh) { gh = { cv: Q.canvas(g.w, g.h) }; F.ghosts.push(gh); }
    const x = gh.cv.x;
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.clearRect(0, 0, g.w, g.h);
    x.drawImage(g.alb.c, 0, 0);
    x.globalCompositeOperation = 'source-atop'; x.globalAlpha = o.solid ?? 0.8; x.fillStyle = rgba(col, 1); x.fillRect(0, 0, g.w, g.h);
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    Object.assign(gh, { dead: false, wx, wy, life, max: life, clock: o.clock || 'r', a: o.a ?? 0.7, mB: o.mB ?? 1 });
  };
  F.piece = (canv, wx, wy, px, py, vx, vy, vr, life) => F.debris.push({ cv: canv, x: wx, y: wy, px, py, vx, vy, rot: 0, vr, life, max: life });

  // ---------- 更新 ----------
  F.update = function (dw, dp, dr) {
    const dtOf = (c) => (c === 'w' ? dw : c === 'p' ? dp : dr);
    for (const p of F.parts) {
      const dt = dtOf(p.clock);
      if (dt <= 0) continue;
      p.life -= dt;
      if (p.delay > 0) { p.delay -= dt; continue; }
      if (p.k === 'mote') {
        const P = Q.G.pl, tx = P.x, ty = P.y - 14, dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1;
        const acc = 900 * (1.4 - p.life / p.max);
        p.vx += (dx / d) * acc * dt; p.vy += (dy / d) * acc * dt;
        p.vx *= Math.exp(-2.5 * dt); p.vy *= Math.exp(-2.5 * dt);
        if (d < 6) p.life = 0;
      }
      if (p.g) p.vy += p.g * dt;
      if (p.drag) { const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; }
      const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
      if (p.bounce) {
        if (Q.L.solidPx(nx, ny)) {
          if (!Q.L.solidPx(nx, p.y)) { p.vy *= -0.3; p.vx *= 0.7; p.y = p.y; p.x = nx; }
          else if (!Q.L.solidPx(p.x, ny)) { p.vx *= -0.4; p.y = ny; }
          else { p.vx *= -0.3; p.vy *= -0.3; }
          if (Math.abs(p.vy) < 20) p.vy = 0;
          continue;
        }
      }
      p.x = nx; p.y = ny;
    }
    F.parts = F.parts.filter((p) => p.life > 0);
    for (const l of F.lights) l.life -= dtOf(l.clock);
    F.lights = F.lights.filter((l) => l.life > 0);
    for (const r of F.ripples) r.t += dr;
    F.ripples = F.ripples.filter((r) => r.t < r.dur);
    for (const g of F.ghosts) if (!g.dead) { g.life -= dtOf(g.clock); if (g.life <= 0) g.dead = true; }
    for (const d of F.debris) {
      if (dw <= 0) break;
      d.life -= dw; d.vy += 600 * dw; d.rot += d.vr * dw;
      const ny = d.y + d.vy * dw;
      if (Q.L.solidPx(d.x, ny + 3) && d.vy > 0) { d.vy *= -0.25; d.vx *= 0.55; d.vr *= 0.5; if (Math.abs(d.vy) < 30) d.vy = 0; }
      else d.y = ny;
      const nx = d.x + d.vx * dw;
      if (!Q.L.solidPx(nx, d.y)) d.x = nx; else d.vx *= -0.3;
    }
    F.debris = F.debris.filter((d) => d.life > 0);
    for (const b of F.beams) b.life -= dw > 0 ? dr : 0;
    F.beams = F.beams.filter((b) => b.life > 0);
    F.white = Math.max(0, F.white - dr * 4); F.inv = Math.max(0, F.inv - dr * 6); F.chroma = Math.max(0, F.chroma - dr * 3);
  };
  F.decayShake = (dr) => { F.trauma = Math.max(0, F.trauma - dr * 2.2); };

  // ---------- 绘制 ----------
  F.drawBack = function (R) {
    const a = R.alb.x, cx = R.cx, cy = R.cy;
    for (const d of F.debris) {
      const k = clamp(d.life / 0.5, 0, 1);
      for (const [ctx, src] of [[R.alb.x, d.cv.alb], [R.nrm.x, d.cv.ht], [R.emi.x, d.cv.em]]) {
        ctx.save(); ctx.globalAlpha = k; ctx.translate(Math.round(d.x - cx), Math.round(d.y - cy)); ctx.rotate(d.rot); ctx.drawImage(src.c, -d.px, -d.py); ctx.restore();
      }
    }
    for (const p of F.parts) {
      if (p.k === 'dust' || p.k === 'steam') {
        const t = 1 - p.life / p.max;
        a.globalAlpha = p.a * (1 - t) * (p.k === 'steam' ? Math.min(1, t * 5) : 1);
        a.fillStyle = rgba(p.c, 1);
        const r = p.r * (1 + t * (p.grow || 1));
        a.beginPath(); a.arc(p.x - cx, p.y - cy, r, 0, 7); a.fill();
      }
    }
    a.globalAlpha = 1;
  };
  F.drawFront = function (R) {
    const a = R.alb.x, e = R.emi.x, cx = R.cx, cy = R.cy;
    // 像素碎屑（反照率 + 自发光）
    for (const p of F.parts) {
      if (p.k !== 'px' && p.k !== 'drip') continue;
      const f = p.fade ? clamp(p.life / p.max * 2, 0, 1) : clamp(p.life / 0.4, 0, 1);
      const x = Math.floor(p.x - cx), y = Math.floor(p.y - cy), s = p.sz || 1;
      a.globalAlpha = f; a.fillStyle = rgba(p.c, 1); a.fillRect(x, y, s, s);
    }
    a.globalAlpha = 1;
    e.globalCompositeOperation = 'lighter';
    for (const p of F.parts) {
      const t = 1 - p.life / p.max, x = p.x - cx, y = p.y - cy;
      if (p.delay > 0) continue;
      if ((p.k === 'px' || p.k === 'drip') && p.em) {
        const f = clamp(p.life / p.max * 1.5, 0, 1);
        e.globalAlpha = f; e.fillStyle = rgba(p.em, 1); e.fillRect(Math.floor(x), Math.floor(y), p.sz || 1, p.sz || 1);
      } else if (p.k === 'spark') {
        const f = clamp(p.life / p.max, 0, 1);
        e.globalAlpha = f; e.strokeStyle = rgba(p.c, 1); e.lineWidth = p.w;
        e.beginPath(); e.moveTo(x, y); e.lineTo(x - p.vx * p.len, y - p.vy * p.len); e.stroke();
      } else if (p.k === 'mote') {
        e.globalAlpha = clamp(p.life / p.max * 2, 0, 1); e.fillStyle = rgba(p.c, 1); e.fillRect(Math.floor(x), Math.floor(y), 1, 1);
        e.globalAlpha *= 0.35; e.fillRect(Math.floor(x - p.vx * 0.02), Math.floor(y - p.vy * 0.02), 1, 1);
      } else if (p.k === 'ring') {
        const r = p.r0 + (p.r1 - p.r0) * (1 - Math.pow(1 - t, 3));
        e.globalAlpha = (1 - t) * (1 - t); e.strokeStyle = rgba(p.c, 1); e.lineWidth = p.w * (1 - t * 0.6);
        e.beginPath(); e.arc(x, y, r, 0, 7); e.stroke();
      } else if (p.k === 'glint') {
        const s = p.size * Math.sin(Math.min(1, t * 1.6) * Math.PI) + 0.5;
        e.globalAlpha = 1; e.fillStyle = rgba(p.c, 1);
        e.fillRect(Math.floor(x - s), Math.floor(y), Math.ceil(s * 2) + 1, 1); e.fillRect(Math.floor(x), Math.floor(y - s), 1, Math.ceil(s * 2) + 1);
        e.globalAlpha = 0.5; e.fillRect(Math.floor(x - s * 0.4), Math.floor(y - s * 0.4), Math.ceil(s * 0.8) + 1, Math.ceil(s * 0.8) + 1);
      } else if (p.k === 'disc') {
        e.globalAlpha = (1 - t) * (1 - t); e.fillStyle = rgba(p.c, 1);
        e.beginPath(); e.arc(x, y, p.r * (0.6 + t * 0.8), 0, 7); e.fill();
      } else if (p.k === 'slash') {
        const k = 1 - t, a0 = p.ang - p.arc / 2, a1 = p.ang + p.arc / 2, sweep = Math.min(1, t * 6);
        e.globalAlpha = k; e.fillStyle = rgba(p.c, 1);
        e.beginPath(); e.arc(x, y, p.r, a0, a0 + (a1 - a0) * sweep); e.arc(x + Math.cos(p.ang) * p.r * 0.35, y + Math.sin(p.ang) * p.r * 0.35, p.r * 0.82, a0 + (a1 - a0) * sweep, a0, true); e.fill();
        e.globalAlpha = k * 0.9; e.strokeStyle = rgba(F.WH, 1); e.lineWidth = 1;
        e.beginPath(); e.arc(x, y, p.r, a0, a0 + (a1 - a0) * sweep); e.stroke();
      } else if (p.k === 'streak') {
        e.globalAlpha = (1 - t) * 0.9; e.strokeStyle = rgba(p.c, 1); e.lineWidth = p.w * (1 - t);
        e.beginPath(); e.moveTo(p.x0 - cx, p.y0 - cy); e.lineTo(p.x1 - cx, p.y1 - cy); e.stroke();
      }
    }
    // 残影
    for (const g of F.ghosts) {
      if (g.dead) continue;
      const k = clamp(g.life / g.max, 0, 1);
      e.globalAlpha = k * g.a; e.drawImage(g.cv.c, Math.round(g.wx - cx), Math.round(g.wy - cy));
      if (g.mB) { R.mB.x.globalAlpha = k * g.mB; R.mB.x.drawImage(g.cv.c, Math.round(g.wx - cx), Math.round(g.wy - cy)); R.mB.x.globalAlpha = 1; }
    }
    // 光束
    for (const b of F.beams) {
      const k = clamp(b.life / b.max, 0, 1);
      for (const [w, c, al] of [[6 * k + 1, b.c, 0.35], [3 * k + 1, b.c, 0.8], [1, F.WH, 1]]) {
        e.globalAlpha = al * k; e.strokeStyle = rgba(c, 1); e.lineWidth = w;
        e.beginPath(); e.moveTo(b.x0 - cx, b.y0 - cy); e.lineTo(b.x1 - cx, b.y1 - cy); e.stroke();
      }
    }
    e.globalAlpha = 1; e.globalCompositeOperation = 'source-over';
  };

  F.drawMarks = function (x, hx, by, count, color = '#5ef0ff', mask = null) {
    if (count <= 0) return;
    x.save();
    x.globalCompositeOperation = 'lighter';
    x.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const px = hx + Math.round((i - (count - 1) / 2) * 12);
      x.globalAlpha = 1;
      x.fillRect(px - 3, by - 1, 6, 2); x.fillRect(px - 1, by - 3, 2, 6);
      x.globalAlpha = 0.5;
      x.fillRect(px - 5, by - 1, 2, 2); x.fillRect(px + 3, by - 1, 2, 2);
      x.fillRect(px - 1, by - 5, 2, 2); x.fillRect(px - 1, by + 3, 2, 2);
      if (mask) { mask.fillStyle = '#fff'; mask.fillRect(px - 5, by - 5, 10, 10); }
    }
    x.restore();
  };

  // 子弹
  F.shotTrace = function (b, x, y) {
    const dx = x - b.x, dy = y - b.y;
    const scale = Math.min(1, 110 / (Math.hypot(dx, dy) || 1));
    const x0 = x - dx * scale, y0 = y - dy * scale;
    F.part({ k: 'streak', x0, y0, x1: x, y1: y, x, y, vx: 0, vy: 0, c: b.killer ? F.GD : F.CY, w: 2.5, life: 0.075, clock: 'r' });
    F.light((x0 + x) / 2, (y0 + y) / 2, b.killer ? [1, 0.9, 0.6] : [0.35, 0.9, 1], 4.5, 64, 0.075, { clock: 'r' });
  };
  F.drawShots = function (R) {
    const e = R.emi.x, cx = R.cx, cy = R.cy, mb = R.mB.x;
    e.globalCompositeOperation = 'lighter'; e.lineCap = 'round';
    for (const b of F.shots) {
      const col = b.killer ? F.GD : F.CY;
      const pts = b.trail.concat([[b.x, b.y]]);
      if (b.held) {
        const t = Q.G.realT * 6;
        e.globalAlpha = 0.6 + 0.3 * Math.sin(t); e.strokeStyle = rgba(F.GD, 1); e.lineWidth = 1;
        e.beginPath(); e.arc(b.x - cx, b.y - cy, 3.5 + Math.sin(t) * 0.8, 0, 7); e.stroke();
        mb.globalAlpha = 1; mb.fillStyle = '#fff'; mb.fillRect(Math.round(b.x - cx) - 4, Math.round(b.y - cy) - 4, 9, 9);
        const ux = Math.cos(b.ang), uy = Math.sin(b.ang);
        e.globalAlpha = 1; e.strokeStyle = rgba(F.WH, 1); e.lineWidth = 1.5;
        e.beginPath(); e.moveTo(b.x - cx - ux * 3, b.y - cy - uy * 3); e.lineTo(b.x - cx + ux * 2, b.y - cy + uy * 2); e.stroke();
        R.light(b.x, b.y, 8, [1, 0.9, 0.6], 3.5, 40, { pri: 3 });
        continue;
      }
      for (const [w, c, al] of [[b.killer ? 5 : 3.5, col, 0.22], [b.killer ? 2.5 : 1.8, col, 0.55], [1, F.WH, 1]]) {
        e.globalAlpha = al; e.strokeStyle = rgba(c, 1); e.lineWidth = w;
        e.beginPath();
        for (let i = 0; i < pts.length; i++) { const p = pts[i]; if (i === 0) e.moveTo(p[0] - cx, p[1] - cy); else e.lineTo(p[0] - cx, p[1] - cy); }
        e.stroke();
      }
      if (b.killer) { mb.globalAlpha = 1; mb.fillStyle = '#fff'; mb.fillRect(Math.round(b.x - cx) - 3, Math.round(b.y - cy) - 3, 7, 7); }
      R.light(b.x, b.y, 8, b.killer ? [1, 0.9, 0.6] : [0.35, 0.9, 1], 4.5, 64, { pri: 2 });
    }
    for (const b of F.eshots) {
      const pts = b.trail.concat([[b.x, b.y]]);
      e.globalAlpha = 0.8; e.strokeStyle = '#ff334d'; e.lineWidth = 1.4;
      e.beginPath(); e.arc(b.x - cx, b.y - cy, 9, 0, Math.PI * 2); e.stroke();
      for (const [w, c, al] of [[3, F.OR, 0.3], [1.6, F.OR, 0.8], [1, [255, 230, 180], 1]]) {
        e.globalAlpha = al; e.strokeStyle = rgba(c, 1); e.lineWidth = w;
        e.beginPath();
        for (let i = 0; i < pts.length; i++) { const p = pts[i]; if (i === 0) e.moveTo(p[0] - cx, p[1] - cy); else e.lineTo(p[0] - cx, p[1] - cy); }
        e.stroke();
      }
      R.light(b.x, b.y, 8, [1, 0.55, 0.2], 0.7, 46, { pri: 1 });
    }
    e.globalAlpha = 1; e.globalCompositeOperation = 'source-over'; e.lineCap = 'butt';
  };
  F.pushLights = function (R) {
    for (const l of F.lights) {
      const k = clamp(l.life / l.max, 0, 1);
      R.light(l.x, l.y, 14, l.col, l.i * k * k, l.r, { sh: l.sh, pri: 4 });
    }
  };
})();
