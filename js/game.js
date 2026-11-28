'use strict';
// 主循环：时间系统（瞄准慢放 / 标记窃时 / 时停与回溯）、技能、射击判定、渲染编排
(function () {
  const G = (Q.G = {});
  const { clamp, sign, W, H, RW, RH, M } = Q;
  const L = Q.L, F = Q.F, E = Q.E, PL = Q.PL, R = Q.R, C = Q.C, A = Q.A;
  const STEP = 1 / 120;
  G.STOP_MARKS = 4;
  const AIM_SCALE = 0.2;
  G.skills = { s1: false, s2: false };
  G.realT = 0; G.dtReal = STEP;

  G.init = function () {
    L.build(); A.build(); R.init(); Q.HUD.init();
    G.hud = Q.HUD;
    G.pb = new Q.PBuf(80, 80);
    G.mode = Q.params.has('skip') ? 'play' : 'title';
    if (Q.params.has('unlock')) G.skills.s1 = G.skills.s2 = true;
    G.god = Q.params.has('god');
    G.reset(true);
    Q.onKey = () => { Q.S.init(); if (G.mode === 'title') { G.mode = 'play'; G.consume = true; } };
    addEventListener('pointerdown', () => Q.S.init());
    G.acc = 0;
    requestAnimationFrame(G.frame);
  };

  G.reset = function (snap) {
    F.reset();
    G.pl = PL.create(L.spawn.x, L.spawn.y);
    G.en = L.enemies.map(E.create);
    G.stop = { phase: 'none' }; G.ramp = 1; G.rampTau = 0.2; G.aimK = 0; G.markScale = 1; G.worldT = G.worldT || 0;
    G.clearT = 0; G.deadT = 0; G.cleared = 0; G.glitch = G.glitch || 0; G.ghostT = 0; G.tickT = 0;
    PL.pose(G.pl, 1 / 60); PL.cloth(G.pl, 1 / 60);
    for (const e of G.en) { E.pose(e, 1 / 60); E.cloth(e, 1 / 60); }
    if (snap || G.camX === undefined) { G.camX = clamp(G.pl.x - W * 0.4, 0, RW - W); G.camY = clamp(G.pl.y - H * 0.6, 0, RH - H); }
  };
  G.restart = function () {
    Q.S.play('restart');
    G.reset(false);
    G.glitch = 0.5; F.inv = 0.25;
  };
  G.vulnerable = () => !G.pl.dead && G.pl.inv <= 0 && G.stop.phase === 'none' && G.pl.slashT <= 0 && !G.god;
  G.totalMarks = () => { let n = 0; for (const e of G.en) if (e.alive) n += e.marks; return n; };
  G.onScreen = (e, m = 2) => e.x > G.camX - m && e.x < G.camX + W + m && e.y - e.h * 0.5 > G.camY - m && e.y - e.h * 0.5 < G.camY + H + m;
  G.validTarget = (e) => e && e.alive && e.spawnT <= 0 && G.onScreen(e);

  // ---------- 锁定 ----------
  G.pickTarget = function (cur, dir) {
    const pl = G.pl, list = G.en.filter((e) => G.validTarget(e));
    if (!list.length) return null;
    if (!dir || !cur || !list.includes(cur)) {
      let best = null, bs = 1e9;
      for (const e of list) {
        const dx = e.x - pl.x, dy = e.y - pl.y, d = Math.hypot(dx, dy * 1.4) + (sign(dx) !== pl.facing ? 160 : 0) + (L.los(pl.x, pl.y - 18, e.x, e.y - e.h * 0.55) ? 0 : 120);
        if (d < bs) { bs = d; best = e; }
      }
      return best;
    }
    const sx = (e) => e.x - G.camX + (e.y - G.camY) * 0.001;
    const sorted = list.slice().sort((a, b) => sx(a) - sx(b));
    const i = sorted.indexOf(cur);
    return sorted[(i + dir + sorted.length) % sorted.length];
  };
  G.autoTarget = function () {
    const pl = G.pl;
    let best = null, bs = 1e9;
    for (const e of G.en) {
      if (!G.validTarget(e) || e.frozen) continue;
      const c = E.center(e), dx = c[0] - pl.x, dy = c[1] - (pl.y - 18);
      if (sign(dx) !== pl.facing) continue;
      const ang = Math.abs(Math.atan2(dy, Math.abs(dx)));
      if (ang > 0.55) continue;
      if (!L.los(pl.x, pl.y - 18, c[0], c[1])) continue;
      const d = Math.hypot(dx, dy);
      if (d < bs) { bs = d; best = e; }
    }
    return best;
  };

  // ---------- 射击 ----------
  G.fire = function () {
    const pl = G.pl;
    if (pl.ammo <= 0) { Q.S.play('empty'); G.hud.empty = 0.3; return; }
    const tgt = pl.aiming ? pl.target : G.autoTarget();
    const m = pl.muzzle.slice();
    if (L.solidPx(m[0], m[1]) || !L.los(pl.x, pl.y - 18, m[0], m[1])) { m[0] = pl.x; m[1] = pl.y - 19; }
    let ang;
    if (tgt) { const c = E.center(tgt); ang = Math.atan2(c[1] - m[1], c[0] - m[0]); pl.facing = sign(c[0] - pl.x) || pl.facing; }
    else ang = pl.facing > 0 ? 0 : Math.PI;
    pl.ammo--; G.hud.cyl(true);
    const held = G.stop.phase === 'active';
    F.shots.push({ x: m[0], y: m[1], vx: Math.cos(ang) * PL.SPEED, vy: Math.sin(ang) * PL.SPEED, ang, trail: [], held, killer: held, life: 1.4, hit: new Set() });
    pl.recoil = 1; pl.aimAng = ang; pl.aimHold = pl.aiming ? 0.2 : 0.45;
    Q.S.play('shot');
    if (!held) for (const e of G.en) if (e.alive && Math.hypot(e.x - pl.x, e.y - pl.y) < 260) E.alert(e, G);
  };

  G.onShotHit = function (e, b, hx, hy) {
    const dir = Math.atan2(b.vy, b.vx), dx = Math.cos(dir), dy = Math.sin(dir);
    if (b.killer) {
      F.stop(0.06); F.shake(0.4); F.ripple(hx, hy, 90, 1.0, 0.45);
      E.kill(e, 'killshot', G, { dx: dx * 300, dy: dy * 300 });
      return;
    }
    if (e.special) {
      // 反制：前摇中被击中 → 冻结 + 3 层
      e.frozen = true; e.marks = 3; e.markT = E.DUR; e.special = false; e.vx = 0; e.vy = 0; e.flash = 0.16; e.glow = 0; e.locked = false; e.charge = 0;
      F.stop(0.14); F.shake(0.55); F.ripple(hx, hy, 160, 1.5, 0.75); F.chroma = 1.6; F.white = 0.12;
      F.sparks(hx, hy, dir, 2.2, 26, [F.WH, [170, 240, 255], F.CY], [90, 380], 0.5, { g: 120 });
      F.ring(hx, hy, 4, 40, [190, 245, 255], 0.5, 2); F.ring(hx, hy, 2, 24, F.WH, 0.3, 1);
      F.glint(hx, hy, F.WH, 16, 0.35);
      F.light(hx, hy, [0.7, 0.95, 1], 2.4, 160, 0.3, { sh: 1 });
      F.motes(hx, hy, 18);
      Q.S.play('freeze');
      G.markAdded(e);
      return;
    }
    if (e.marks >= 2) {
      F.stop(0.09); F.shake(0.55); F.ripple(hx, hy, 125, 1.25, 0.55); F.white = 0.12; F.chroma = 1;
      Q.S.play('mark', 3);
      E.kill(e, 'overload', G, { dx: dx * 260, dy: dy * 260 });
      return;
    }
    e.marks++; e.markT = E.DUR; e.flash = 0.12; e.flinch = 1;
    F.stop(0.045 + e.marks * 0.012); F.shake(0.26 + e.marks * 0.06);
    F.ripple(hx, hy, 60 + e.marks * 22, 0.7 + e.marks * 0.18, 0.45);
    F.sparks(hx, hy, dir, 1.1, 14, [F.CY, F.WH], [120, 430], 0.4);
    F.sparks(hx, hy, dir + Math.PI, 0.8, 5, [F.CY], [40, 140], 0.3);
    F.ring(hx, hy, 2, 14 + e.marks * 5, F.CY, 0.3, 1.5);
    F.glint(hx, hy, F.WH, 6, 0.16);
    F.light(hx, hy, [0.4, 0.9, 1], 1.7, 110, 0.15);
    F.motes(hx, hy, 6 + e.marks * 3);
    Q.S.play('mark', e.marks);
    if (['patrol', 'pause', 'scan'].includes(e.state)) { E.alert(e, G, false); }
    G.markAdded(e);
  };
  G.markAdded = function (e) {
    if (G.skills.s2 && G.stop.phase === 'none' && G.totalMarks() >= G.STOP_MARKS) G.startStop(e);
  };

  // ---------- 技能一：瞬影处决 ----------
  G.slash = function () {
    const pl = G.pl, t = pl.target;
    if (!t || !t.alive || t.marks <= 0) { Q.S.play('empty'); return; }
    if (pl.ammo < 1) { Q.S.play('empty'); G.hud.empty = 0.3; return; }
    pl.ammo--; G.hud.cyl(true);
    const side = pl.x < t.x ? -1 : 1;
    let dest = null;
    for (const s of [side, -side]) {
      const x = t.x + s * (t.hw + pl.hw + 5);
      if (L.boxFree(x, t.y - 0.05, pl.hw, pl.h)) { dest = [x, t.y]; break; }
    }
    if (!dest) dest = [t.x, t.y];
    const sx = pl.x, sy = pl.y, g = pl.gfx;
    for (let i = 0; i < 9; i++) { const k = i / 9; F.ghost(g, g.dx + (dest[0] - sx) * k, g.dy + (dest[1] - sy) * k, [60, 200, 255], 0.18 + k * 0.3, { a: 0.42, solid: 0.7 }); }
    F.part({ k: 'streak', x0: sx, y0: sy - 15, x1: dest[0], y1: dest[1] - 15, c: F.CY, w: 5, life: 0.32, clock: 'r', vx: 0, vy: 0, x: 0, y: 0 });
    F.part({ k: 'streak', x0: sx, y0: sy - 15, x1: dest[0], y1: dest[1] - 15, c: F.WH, w: 1.5, life: 0.22, clock: 'r', vx: 0, vy: 0, x: 0, y: 0 });
    F.disc(sx, sy - 14, F.CY, 10, 0.2);
    pl.x = dest[0]; pl.y = dest[1]; pl.vx = 0; pl.vy = 0;
    pl.facing = sign(t.x - pl.x) || pl.facing;
    pl.ground = L.onGround(pl);
    pl.slashT = 0.26; pl.inv = Math.max(pl.inv, 0.5); pl.cape = null; pl.tail = null;
    PL.pose(pl, 0.001); PL.cloth(pl, 1 / 120);
    const c = E.center(t), cutAng = pl.facing > 0 ? 0.55 : Math.PI - 0.55;
    F.part({ k: 'slash', x: c[0], y: c[1], ang: pl.facing > 0 ? 0.15 : Math.PI - 0.15, arc: 2.5, r: 24, c: F.CY, life: 0.3, clock: 'r', vx: 0, vy: 0 });
    F.stop(0.11); F.shake(0.62); F.ripple(c[0], c[1], 140, 1.35, 0.6); F.white = 0.18; F.chroma = 1.2;
    Q.S.play('blink'); Q.S.play('slash');
    E.kill(t, 'slash', G, { ang: cutAng, dx: pl.facing });
    pl.target = G.pickTarget(null, 0);
  };

  // ---------- 技能二：绝对时停 ----------
  G.startStop = function (trigger) {
    const pl = G.pl;
    G.stop = { phase: 'active', trigger, sx: pl.x, sy: pl.y, rec: [], t: 0 };
    F.inv = 0.55; F.white = 0.15; F.stop(0.08); F.shake(0.4);
    F.ripple(pl.x, pl.y - 14, 460, 2.2, 1.1);
    const c = E.center(trigger); F.ripple(c[0], c[1], 200, 1.2, 0.7);
    F.ring(pl.x, pl.y - 14, 4, 90, F.GD, 0.7, 2, 'r');
    Q.S.play('stop');
  };
  G.beginReplay = function () {
    const s = G.stop, pl = G.pl;
    s.phase = 'replay'; s.t = 0; s.n = s.rec.length;
    s.dur = clamp(0.3 + (s.n / 120) * 0.1, 0.35, 0.8);
    F.ghost(pl.gfx, pl.gfx.dx, pl.gfx.dy, F.GD, 0.6, { a: 0.8 });
    F.disc(pl.x, pl.y - 14, F.GD, 12, 0.25);
    pl.x = s.sx; pl.y = s.sy;
    F.disc(pl.x, pl.y - 14, F.CY, 12, 0.25);
    G.ramp = 0; G.rampTau = s.dur * 0.45;
    Q.S.play('replay', s.dur);
  };
  G.replayStep = function (dt) {
    const s = G.stop, pl = G.pl;
    s.t += dt;
    const u = clamp(s.t / s.dur, 0, 1);
    if (s.n >= 2) {
      const fi = u * (s.n - 1), i0 = Math.floor(fi), i1 = Math.min(s.n - 1, i0 + 1), k = fi - i0, a = s.rec[i0], b = s.rec[i1];
      pl.x = Q.lerp(a.x, b.x, k); pl.y = Q.lerp(a.y, b.y, k); pl.facing = b.f;
      pl.pose = C.mixPose(a.pose, b.pose, k); pl.pose.rcy = b.pose.rcy;
      pl.rig = C.rig(pl.pose, C.PD);
    }
    PL.cloth(pl, dt);
    G.ramp = 1 - Math.exp(-s.t / G.rampTau);
    G.ghostN = (G.ghostN || 0) + 1;
    if (G.ghostN % 3 === 0) G.wantGhost = true;
    if (u >= 1) G.settle();
  };
  G.settle = function () {
    const s = G.stop, pl = G.pl, last = s.rec[s.n - 1];
    if (last) { pl.x = last.x; pl.y = last.y; pl.vx = last.vx; pl.vy = last.vy; pl.ground = last.ground; pl.facing = last.f; }
    G.stop = { phase: 'none' };
    for (const e of G.en) if (e.alive && e.marks > 0) E.kill(e, 'collapse', G, {});
    for (const b of F.shots) if (b.held) { b.held = false; b.killer = true; b.life = 1.4; }
    G.markScale = 1;
    F.stop(0.14); F.shake(0.75); F.ripple(pl.x, pl.y - 14, 360, 1.8, 0.9); F.white = 0.25; F.chroma = 1.5;
    pl.inv = 0.4;
    Q.S.play('settle');
  };

  G.killPlayer = function (dir, up) {
    if (!G.vulnerable()) return;
    const pl = G.pl;
    pl.dead = true; pl.deadT = 0; G.deadT = 0; pl.vx = (dir || 1) * 170; pl.vy = -260; pl.aiming = false; pl.target = null; pl.ground = false;
    F.shake(0.7); F.stop(0.12); F.chroma = 2.2;
    F.sparks(pl.x, pl.y - 14, Math.atan2(up || -0.3, dir || 1), 1.6, 22, [F.RD, [255, 160, 140], F.WH], [80, 340], 0.6);
    F.ripple(pl.x, pl.y - 14, 120, 1.2, 0.6);
    Q.S.play('death');
  };
  G.onEnemyDead = function (e, kind) {
    if (G.pl.target === e) G.pl.target = G.pl.aiming ? G.pickTarget(null, 0) : null;
  };
  G.unlock = function (i) {
    if (i === 1) G.skills.s1 = true; else G.skills.s2 = true;
    G.hud.unlock[i - 1] = 0.8;
    F.ripple(G.pl.x, G.pl.y - 14, 120, 0.8, 0.6);
    F.ring(G.pl.x, G.pl.y - 14, 4, 40, F.CY, 0.5, 1.5);
    Q.S.play('unlock');
    if (i === 2) G.markAdded(G.en.find((e) => e.alive && e.marks > 0) || G.en[0]);
  };
  G.respawn = function () {
    G.en = L.enemies.map(E.create);
    for (const e of G.en) { e.spawnT = 0.6; E.pose(e, 1 / 60); E.cloth(e, 1 / 60); F.ring(e.x, e.y - e.h / 2, 20, 2, F.RD, 0.5, 1, 'w'); }
    G.clearT = 0; G.cleared = 0;
  };

  // ---------- 子弹 ----------
  function trailCut(b, maxLen) {
    let len = 0, px = b.x, py = b.y;
    for (let i = b.trail.length - 1; i >= 0; i--) {
      const p = b.trail[i];
      len += Math.hypot(px - p[0], py - p[1]); px = p[0]; py = p[1];
      if (len > maxLen) { b.trail.splice(0, i); break; }
    }
  }
  G.updateShots = function (dw) {
    if (dw <= 0) return;
    for (const b of F.shots) {
      if (b.held || b.dead) continue;
      b.life -= dw;
      const nx = b.x + b.vx * dw, ny = b.y + b.vy * dw;
      let best = null, bt = 2;
      for (const e of G.en) {
        if (!e.alive || e.frozen || b.hit.has(e) || e.spawnT > 0) continue;
        const bx = E.box(e), t = L.segBox(b.x, b.y, nx, ny, bx[0] - 1, bx[1] - 1, bx[2] + 1, bx[3]);
        if (t !== null && t < bt) { bt = t; best = e; }
      }
      const w = L.ray(b.x, b.y, nx, ny);
      if (w && (!best || w.t < bt)) {
        const na = w.nx || w.ny ? Math.atan2(w.ny, w.nx) : Math.atan2(-b.vy, -b.vx);
        F.sparks(w.x, w.y, na, 1.8, b.killer ? 10 : 6, [F.WH, F.CY, [255, 220, 160]], [60, 260], 0.3);
        F.light(w.x, w.y, [0.5, 0.9, 1], 0.9, 50, 0.07);
        b.dead = true; Q.S.play('step');
        continue;
      }
      if (best) {
        const hx = b.x + (nx - b.x) * bt, hy = b.y + (ny - b.y) * bt;
        b.hit.add(best);
        G.onShotHit(best, b, hx, hy);
        if (!b.killer) { b.dead = true; continue; }
      }
      b.trail.push([b.x, b.y]); b.x = nx; b.y = ny;
      trailCut(b, b.killer ? 95 : 72);
      if (b.life <= 0 || b.x < 0 || b.y < 0 || b.x > RW || b.y > RH) b.dead = true;
    }
    F.shots = F.shots.filter((b) => !b.dead);
    const pl = G.pl;
    for (const b of F.eshots) {
      b.life -= dw;
      const nx = b.x + b.vx * dw, ny = b.y + b.vy * dw;
      const w = L.ray(b.x, b.y, nx, ny);
      const pt = G.vulnerable() ? L.segBox(b.x, b.y, nx, ny, pl.x - pl.hw + 1, pl.y - pl.h + 3, pl.x + pl.hw - 1, pl.y) : null;
      if (pt !== null && (!w || pt < w.t)) { b.dead = true; G.killPlayer(sign(b.vx), -0.2); continue; }
      if (w) { F.sparks(w.x, w.y, Math.atan2(-b.vy, -b.vx), 1.6, 4, [F.OR, [255, 220, 160]], [40, 180], 0.25); b.dead = true; continue; }
      b.trail.push([b.x, b.y]); b.x = nx; b.y = ny;
      trailCut(b, 22);
      if (b.life <= 0) b.dead = true;
    }
    F.eshots = F.eshots.filter((b) => !b.dead);
    // 冲击波
    for (const s of F.shocks) {
      s.life -= dw; s.x += s.d * s.v * dw;
      if (L.solidPx(s.x + s.d * 4, s.y - 4) || !L.solidPx(s.x, s.y + 2) && !L.groundAt(Math.floor(s.x / 16), Math.floor((s.y + 2) / 16))) s.life = 0;
      if (Math.random() < 0.5) F.dust(s.x, s.y, 1, { clock: 'w', spd: 20, a: 0.4 });
      if (G.vulnerable() && Math.abs(pl.x - s.x) < 8 && pl.y > s.y - 12 && pl.y <= s.y + 2) G.killPlayer(s.d, -0.5);
    }
    F.shocks = F.shocks.filter((s) => s.life > 0);
  };

  // ---------- 环境机关 ----------
  function flick(l, t) {
    const a = Math.floor(t * 14 + l.seed * 37);
    let k = 1;
    if (Q.hash2(a, l.seed, 3) < (l.bad ? 0.12 : 0.02)) k = 0.15;
    if (l.bad && Math.sin(t * 0.6 + l.seed) > 0.93) k = Q.hash2(Math.floor(t * 30), l.seed, 5) < 0.5 ? 0.1 : 0.8;
    return k * (0.96 + 0.04 * Math.sin(t * 50 + l.seed));
  }
  G.ambient = function (dw) {
    if (dw <= 0) return;
    const P = L.props, t = G.worldT;
    for (const s of P.steam) {
      if (Math.random() < dw * 7 * s.rate) F.part({ k: 'steam', x: s.x + Q.rnd(-3, 3), y: s.y - 1, vx: Q.rnd(-6, 6), vy: -Q.rnd(16, 32), life: Q.rnd(1.3, 2.2), r: Q.rnd(1.2, 2.4), grow: 3.5, c: [150, 162, 178], a: 0.2, g: -5, drag: 0.5, clock: 'w' });
      const burst = Math.sin(t * 0.5 + s.x) > 0.985;
      if (burst && Math.random() < dw * 40) F.part({ k: 'steam', x: s.x, y: s.y - 1, vx: Q.rnd(-15, 15), vy: -Q.rnd(50, 90), life: Q.rnd(1, 1.6), r: 2, grow: 5, c: [170, 180, 195], a: 0.3, g: -5, drag: 1.2, clock: 'w' });
    }
    if (Math.random() < dw * 1.6) {
      const x = Q.L.props.drips[(Math.random() * P.drips.length) | 0] + Q.rnd(-20, 20);
      F.part({ k: 'drip', x, y: 244, vx: 0, vy: 0, life: 3, c: [90, 110, 130], em: [20, 40, 50], g: 900, drag: 0, sz: 1, clock: 'w', drip: true });
    }
    for (const p of F.parts) if (p.drip && p.life > 0 && L.solidPx(p.x, p.y + 2)) { p.life = 0; F.sparks(p.x, p.y, -Math.PI / 2, 2.2, 3, [[120, 160, 200]], [20, 60], 0.25, { g: 400, clock: 'w' }); }
    G.sparkT = (G.sparkT ?? 2) - dw;
    if (G.sparkT <= 0) {
      G.sparkT = 1.8 + Math.random() * 3.5;
      const s = P.spark;
      F.sparks(s.x, s.y, Math.PI / 2, 2.4, 14, [[255, 220, 140], F.WH, [140, 200, 255]], [40, 200], 0.6, { g: 500, clock: 'w' });
      F.light(s.x, s.y, [0.7, 0.85, 1], 1.4, 110, 0.12, { sh: 1 });
    }
    const pr = P.press, ph = (t % 3.2) / 3.2, pph = G.pressPh ?? ph;
    if (pph < 0.12 && ph >= 0.12) { F.dust(pr.x, pr.y1 + 14, 8, { clock: 'w', spd: 70, a: 0.4 }); F.sparks(pr.x, pr.y1 + 12, -Math.PI / 2, 2.8, 8, [[255, 200, 120], F.WH], [40, 160], 0.35, { clock: 'w' }); }
    G.pressPh = ph;
  };
  function pressY(ph) {
    const p = L.props.press;
    let k;
    if (ph < 0.12) k = Math.pow(ph / 0.12, 2);
    else if (ph < 0.3) k = 1;
    else if (ph < 0.8) k = 1 - Q.smooth((ph - 0.3) / 0.5);
    else k = 0;
    return p.y0 + (p.y1 - p.y0) * k;
  }
  const hcol = (h, s) => `rgb(${clamp(h * 8, 0, 255) | 0},${s},0)`;
  G.drawProps = function () {
    const t = G.worldT, P = L.props, cx = R.cx, cy = R.cy;
    A.gears.forEach((gs, i) => {
      const g = P.gears[i], ang = ((t * g.speed) % gs.per + gs.per) % gs.per;
      const fr = gs.frames[Math.floor((ang / gs.per) * gs.frames.length) % gs.frames.length];
      R.gfx(fr, g.x - gs.S / 2, g.y - gs.S / 2);
    });
    A.fans.forEach((fs, i) => {
      const f = P.fans[i], ang = ((t * f.speed) % fs.per + fs.per) % fs.per;
      R.gfx(fs.frames[Math.floor((ang / fs.per) * fs.frames.length) % fs.frames.length], f.x - fs.S / 2, f.y - fs.S / 2);
    });
    // 冲床
    const pr = P.press, ry = pressY((t % 3.2) / 3.2), a = R.alb.x, n = R.nrm.x, e = R.emi.x;
    const rect = (x, y, w, h, col, ht, sp) => { a.fillStyle = col; a.fillRect(x - cx, y - cy, w, h); n.fillStyle = hcol(ht, sp); n.fillRect(x - cx, y - cy, w, h); e.fillStyle = '#000'; e.fillRect(x - cx, y - cy, w, h); };
    rect(pr.x - 5, 488, 10, ry - 488, '#6d7888', 9.5, 160);
    rect(pr.x - 4, 488, 2, ry - 488, '#93a0b2', 10, 200);
    rect(pr.x - 16, ry, 32, 12, '#4a525e', 11, 110);
    for (let k = 0; k < 32; k += 6) { a.fillStyle = '#9a7428'; a.fillRect(pr.x - 16 + k - cx, ry + 3 - cy, 3, 6); }
    rect(pr.x - 16, ry + 12, 32, 2, '#2a2f36', 10, 60);
    // 指示灯/屏幕/灯管/警示灯
    e.globalCompositeOperation = 'lighter';
    for (const l of P.leds) { if (Math.sin(t * l.sp + l.ph) > 0.2) { e.fillStyle = F.rgba(l.c, 1); e.fillRect(l.x - cx, l.y - cy, 1, 1); } }
    for (const s of A.screens) for (let y = 0; y < s.h; y++) { const v = 0.35 + 0.25 * Math.sin(t * 6 + y * 1.7) + (Math.floor(t * 9) % s.h === y ? 0.4 : 0); e.fillStyle = `rgba(60,200,230,${clamp(v, 0, 1)})`; e.fillRect(s.x - cx, s.y + y - cy, s.w, 1); }
    for (const l of L.lights) {
      if (l.kind === 'fluor') { const k = flick(l, t); e.fillStyle = `rgba(200,235,255,${k})`; e.fillRect(l.x - 13 - cx, l.y - 1 - cy, 27, 1); e.fillStyle = `rgba(120,200,255,${k * 0.4})`; e.fillRect(l.x - 13 - cx, l.y - cy, 27, 1); }
      else if (l.kind === 'beacon') { const th = t * l.speed + l.ph, f = Math.abs(Math.cos(th)), fl = Math.sin(th) > 0.85 ? 1 : 0; e.fillStyle = `rgba(255,150,40,${0.4 + 0.6 * f})`; e.fillRect(l.x - 3 - cx, l.y - 3 - cy, 7, 5); if (fl) { e.fillStyle = 'rgba(255,230,170,0.9)'; e.fillRect(l.x - 8 - cx, l.y - 1 - cy, 17, 1); e.fillRect(l.x - cx, l.y - 7 - cy, 1, 11); } }
      else if (l.kind === 'pulse') { const k = Math.pow(Math.max(0, Math.sin(t * l.speed)), 2); e.fillStyle = `rgba(255,50,40,${0.2 + 0.8 * k})`; e.fillRect(l.x - 2 - cx, l.y - 2 - cy, 5, 5); }
    }
    e.globalCompositeOperation = 'source-over';
  };
  G.pushLights = function () {
    const t = G.worldT, pl = G.pl;
    for (const l of L.lights) {
      let i = l.i, dir = l.dir, cone = l.cone;
      if (l.kind === 'fluor') i *= flick(l, t);
      else if (l.kind === 'beacon') { const th = t * l.speed + l.ph; dir = [Math.cos(th), 0.28]; cone = [0.94, 0.78]; i *= 0.25 + 0.75 * Math.pow(Math.abs(Math.cos(th)), 0.6); R.light(l.x, l.y, 10, l.col, 0.5, 60, { pri: 5 }); }
      else if (l.kind === 'pulse') i *= 0.25 + 0.75 * Math.pow(Math.max(0, Math.sin(t * l.speed)), 2);
      else if (l.kind === 'neon') i *= 0.94 + 0.06 * Math.sin(t * 37 + l.x);
      R.light(l.x, l.y, l.z, l.col, i, l.r, { sh: l.sh, dir, cone, pri: 5 });
    }
    const stopA = G.stop.phase !== 'none';
    R.light(pl.x, pl.y - 16, 26, stopA ? [0.5, 0.9, 1] : [0.6, 0.78, 1], stopA ? 0.55 : 0.2, stopA ? 110 : 80, { pri: 6 });
    for (const e of G.en) {
      if (!e.alive) continue;
      if (e.type === 'brute') R.light(e.x + e.facing * 4, e.y - 26, 10, [1, 0.5, 0.2], 0.35 + e.glow * 1.3, 50 + e.glow * 40, { pri: 3 });
      if (e.type === 'sniper' && e.charge > 0) R.light(e.muzzle[0], e.muzzle[1], 10, [1, 0.3, 0.8], e.charge * 1.4, 40 + e.charge * 50, { pri: 3 });
      if (e.frozen) R.light(e.x, e.y - e.h * 0.5, 14, [0.5, 0.85, 1], 0.5, 60, { pri: 3 });
    }
    F.pushLights(R);
  };

  // ---------- 主步进 ----------
  G.scales = function () {
    const Ak = Q.lerp(1, AIM_SCALE, G.aimK);
    let tp = Ak, tw;
    if (G.stop.phase === 'active') tw = 0;
    else if (G.stop.phase === 'replay') { tp = 1; tw = G.ramp; }
    else tw = Ak * G.markScale * G.ramp;
    if (G.pl.dead) { const k = G.deadT < 0.6 ? 0.3 : 1; tw *= k; tp *= k; }
    return { tp, tw };
  };
  G.step = function (dt) {
    G.realT += dt; G.dtReal = dt;
    G.glitch = Math.max(0, G.glitch - dt * 2.5);
    if (G.mode === 'title') { G.worldT += dt * 0.5; F.update(dt * 0.5, dt, dt); G.ambient(dt * 0.5); G.cam(dt); Q.clearEdges(); return; }
    if (G.consume) { G.consume = false; Q.clearEdges(); }
    const pl = G.pl;
    if (Q.pressed('u1') && !G.skills.s1) G.unlock(1);
    if (Q.pressed('u2') && !G.skills.s2) G.unlock(2);
    if (Q.pressed('help')) G.help = !G.help;
    Q.consume('u1'); Q.consume('u2'); Q.consume('help');
    if (Q.pressed('restart')) { G.restart(); Q.clearEdges(); return; }
    if (pl.dead) {
      G.deadT += dt;
      if ((G.deadT > 0.3 && (Q.pressed('fire') || Q.pressed('aim') || Q.pressed('jump'))) || G.deadT > 1.4) { G.restart(); Q.clearEdges(); return; }
    }
    F.decayShake(dt);
    // 顿帧只冻结世界（敌人/子弹/特效），主角照常——主角的速度只受瞄准影响
    const hitFrozen = F.hitstop > 0;
    if (hitFrozen) F.hitstop -= dt;
    // 瞄准
    const canAim = !pl.dead && G.stop.phase !== 'replay' && pl.slashT <= 0;
    const aimHeld = Q.held('aim') && canAim;
    if (aimHeld && !pl.aiming) { pl.aiming = true; pl.target = G.pickTarget(null, 0); }
    if (!aimHeld && pl.aiming) { pl.aiming = false; pl.target = null; }
    G.aimK = pl.aiming ? Q.approach(G.aimK, 1, dt * 12) : 0;
    if (pl.aiming) {
      if (!G.validTarget(pl.target)) pl.target = G.pickTarget(null, 0);
      if (Q.pressed('left')) pl.target = G.pickTarget(pl.target, -1);
      if (Q.pressed('right')) pl.target = G.pickTarget(pl.target, 1);
      if (pl.target) pl.facing = sign(pl.target.x - pl.x) || pl.facing;
    }
    if (Q.pressed('fire') && !pl.dead && G.stop.phase !== 'replay' && pl.slashT <= 0 && pl.rollT <= 0) G.fire();
    if (Q.pressed('skill') && G.skills.s1 && pl.aiming && G.stop.phase === 'none' && !pl.dead) G.slash();
    const { tp, tw } = G.scales(), dp = dt * tp, dw = hitFrozen ? 0 : dt * tw;
    if (G.stop.phase === 'replay') G.replayStep(dt);
    else PL.update(pl, dp, G);
    if (G.stop.phase === 'active') {
      const s = G.stop;
      s.rec.push({ x: pl.x, y: pl.y, f: pl.facing, pose: C.copyPose(pl.pose), vx: pl.vx, vy: pl.vy, ground: pl.ground });
      G.ghostT -= dp;
      if (G.ghostT <= 0 && Math.hypot(pl.vx, pl.vy) > 30) { G.ghostT = 0.05; G.wantGhost = true; }
      G.tickT -= dt; if (G.tickT <= 0) { G.tickT = 0.5; Q.S.play('tick'); }
    }
    for (const e of G.en) {
      if (!e.alive) continue;
      e.own = Q.damp(e.own, Math.pow(E.R, e.marks), 6, dt);
      E.update(e, dw * e.own, G);
    }
    if (G.stop.phase !== 'replay') {
      for (const e of G.en) {
        if (!e.alive || e.marks <= 0) continue;
        e.markT -= dp;
        if (e.markT <= 0) {
          if (G.stop.phase === 'active' && e === G.stop.trigger) { e.markT = 0; G.beginReplay(); }
          else { F.stop(0.04); F.shake(0.2); const c = E.center(e); F.ripple(c[0], c[1], 90, 0.9, 0.5); E.kill(e, 'drain', G); }
        }
      }
      G.markScale = Q.damp(G.markScale, Math.pow(E.R, G.totalMarks()), 5, dt);
    }
    if (G.stop.phase === 'none' && G.ramp < 1) { G.ramp = 1 - (1 - G.ramp) * Math.exp(-dt / G.rampTau); if (G.ramp > 0.999) G.ramp = 1; }
    G.updateShots(dw);
    F.update(dw, dp, dt);
    G.ambient(dw);
    G.worldT += dw;
    if (G.en.every((e) => !e.alive) && G.stop.phase === 'none') { G.clearT += dt; G.cleared = Math.min(1, G.clearT * 2) * (G.clearT < 1.8 ? 1 : clamp((2.2 - G.clearT) * 3, 0, 1)); if (G.clearT > 2.2) G.respawn(); }
    G.cam(dt);
    Q.S.slow(clamp(1 - tw, 0, 1) * 0.85);
    Q.clearEdges();
  };
  G.cam = function (dt) {
    const pl = G.pl;
    let tx = pl.x + pl.facing * 34 + clamp(pl.vx * 0.15, -40, 40), ty = pl.y - 30 + (pl.vy > 200 ? Math.min(60, (pl.vy - 200) * 0.12) : 0);
    if (pl.aiming && pl.target) { tx = Q.lerp(tx, pl.target.x, 0.3); ty = Q.lerp(ty, pl.target.y - 20, 0.25); }
    const rate = G.stop.phase === 'replay' ? 14 : 6.5;
    G.camX = clamp(Q.damp(G.camX, tx - W / 2, rate, dt), 0, RW - W);
    G.camY = clamp(Q.damp(G.camY, ty - H * 0.55, rate, dt), 0, RH - H);
  };

  // ---------- 渲染 ----------
  G.drawLock = function () {
    const pl = G.pl, t = pl.target;
    if (!pl.aiming || !t) return;
    const e = R.emi.x, mA = R.mA.x, cx = R.cx, cy = R.cy, k = G.aimK;
    const m = pl.muzzle, c = E.center(t);
    const hit = L.ray(m[0], m[1], c[0], c[1]);
    const ex = hit ? hit.x : c[0], ey = hit ? hit.y : c[1];
    e.globalCompositeOperation = 'lighter';
    e.globalAlpha = 0.85 * k; e.strokeStyle = hit ? 'rgb(255,90,90)' : 'rgb(110,240,255)'; e.lineWidth = 1;
    e.beginPath(); e.moveTo(m[0] - cx, m[1] - cy); e.lineTo(ex - cx, ey - cy); e.stroke();
    mA.strokeStyle = '#fff'; mA.lineWidth = 2; mA.beginPath(); mA.moveTo(m[0] - cx, m[1] - cy); mA.lineTo(ex - cx, ey - cy); mA.stroke();
    if (hit) {
      e.globalAlpha = 0.25 * k; e.setLineDash([2, 3]); e.beginPath(); e.moveTo(ex - cx, ey - cy); e.lineTo(c[0] - cx, c[1] - cy); e.stroke(); e.setLineDash([]);
      e.globalAlpha = k; e.fillStyle = '#ff6060'; const hx = Math.round(ex - cx), hy = Math.round(ey - cy);
      for (let i = -2; i <= 2; i++) { e.fillRect(hx + i, hy + i, 1, 1); e.fillRect(hx + i, hy - i, 1, 1); }
    }
    const b = E.box(t), pad = 3 + Math.round(Math.sin(G.realT * 10) * 1 + 1) + Math.round((1 - k) * 8);
    const x0 = Math.round(b[0] - cx) - pad, y0 = Math.round(b[1] - cy) - pad, x1 = Math.round(b[2] - cx) + pad, y1 = Math.round(b[3] - cy) + pad;
    const col = t.marks > 0 && G.skills.s1 ? '#ffffff' : '#6ef0ff';
    e.globalAlpha = k; e.fillStyle = col; mA.fillStyle = '#fff';
    for (const [x, y, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) {
      e.fillRect(x, y, dx * 4 || 1, 1); e.fillRect(x, y, 1, dy * 4 || 1);
      e.fillRect(Math.min(x, x + dx * 4), y, 4, 1); e.fillRect(x, Math.min(y, y + dy * 4), 1, 4);
      mA.fillRect(Math.min(x, x + dx * 4), y, 4, 1); mA.fillRect(x, Math.min(y, y + dy * 4), 1, 4);
    }
    e.globalAlpha = 1; e.globalCompositeOperation = 'source-over';
  };
  G.render = function () {
    const pl = G.pl, tr = F.trauma * F.trauma * 7;
    const shx = (Q.vnoise(G.realT * 38, 1.3) - 0.5) * 2 * tr, shy = (Q.vnoise(G.realT * 38, 7.9) - 0.5) * 2 * tr;
    const camX = G.camX + shx, camY = G.camY + shy;
    const cx = Math.floor(camX), cy = Math.floor(camY);
    R.begin(cx, cy);
    // 远景（只在窗洞处可见）
    R.emi.x.drawImage(A.far, -Math.round(camX * 0.35), -Math.round(camY * 0.35));
    const ex = R.emi.x;
    for (let i = 0; i < 3; i++) {
      const fw = A.far.width, px = ((G.worldT * (10 + i * 6) + i * 300) % (fw + 40)) - 20, py = 60 + i * 22;
      ex.fillStyle = Math.sin(G.worldT * 6 + i) > 0 ? 'rgba(255,80,60,0.9)' : 'rgba(200,230,255,0.6)';
      ex.fillRect(Math.round(px - camX * 0.35), Math.round(py - camY * 0.35), 1, 1);
    }
    R.gfx(A.wall, 0, 0);
    G.drawProps();
    R.gfx(A.tiles, 0, 0);
    R.occ.x.drawImage(A.tiles.occ.c, M - cx, M - cy);
    F.drawBack(R);
    // 冲击波
    {
      const e = R.emi.x; e.globalCompositeOperation = 'lighter';
      for (const s of F.shocks) { const k = s.life / s.max; e.globalAlpha = k; e.fillStyle = 'rgb(255,140,60)'; e.fillRect(Math.round(s.x - cx) - 2, Math.round(s.y - cy) - 6, 3, 6); e.globalAlpha = k * 0.4; e.fillRect(Math.round(s.x - cx) - s.d * 8, Math.round(s.y - cy) - 3, 8, 3); R.light(s.x, s.y - 4, 8, [1, 0.5, 0.2], 0.8 * k, 50, { pri: 3 }); }
      e.globalAlpha = 1; e.globalCompositeOperation = 'source-over';
    }
    for (const e of G.en) if (e.alive) E.draw(e, G.pb, R, G);
    const stopA = G.stop.phase !== 'none';
    const g = PL.draw(pl, G.pb, stopA ? { glow: [60, 190, 230] } : pl.inv > 0 && pl.slashT > 0 ? { glow: [120, 220, 255] } : {});
    R.gfx(g, g.dx, g.dy, { occ: 0.3, mB: 1, mA: 0.3 * G.aimK });
    if (G.wantGhost) { G.wantGhost = false; F.ghost(g, g.dx, g.dy, G.stop.phase === 'replay' ? F.GD : [90, 220, 255], G.stop.phase === 'replay' ? 0.3 : 0.45, { a: G.stop.phase === 'replay' ? 0.32 : 0.36 }); }
    F.drawFront(R);
    F.drawShots(R);
    for (const e of G.en) if (e.alive) E.overlay(e, R, G);
    G.drawLock();
    G.pushLights();
    R.fg.x.drawImage(A.fg, -Math.round(camX * 1.25), -Math.round(camY * 1.25));
    const rips = F.ripples.map((r) => { const t = r.t / r.dur; return { x: r.x - camX, y: r.y - camY, r: r.R * (1 - Math.pow(1 - t, 2.2)), s: r.s * (1 - t) * (1 - t) }; }).sort((a, b) => b.s - a.s);
    const stopVis = G.stop.phase === 'active' ? 1 : G.stop.phase === 'replay' ? 1 - G.ramp : (G.ramp < 1 ? (1 - G.ramp) * 0.8 : 0);
    R.flush({
      amb: [0.11, 0.13, 0.18], fog: 0.2, worldT: G.worldT, subX: camX - cx, subY: camY - cy,
      aim: G.aimK, stop: stopVis, slow: clamp(1 - G.markScale, 0, 1), flash: F.white, inv: F.inv,
      dead: pl.dead ? clamp(G.deadT * 3, 0, 1) : 0, realT: G.realT, chroma: F.chroma + G.aimK * 0.12 + stopVis * 0.35, glitch: G.glitch + (pl.dead ? clamp(G.deadT * 2, 0, 0.6) : 0), ripples: rips,
    });
    Q.HUD.draw(G, G.frameDt || 1 / 60);
  };
  G.frame = function (ts) {
    const now = ts / 1000;
    const dt = Math.min(0.05, now - (G.lastTs ?? now));
    G.lastTs = now; G.frameDt = dt || 1 / 60;
    G.acc += dt;
    let n = 0;
    while (!G.paused && G.acc >= STEP && n < 8) { G.step(STEP); G.acc -= STEP; n++; }
    if (G.paused) G.acc = 0;
    if (n === 8) G.acc = 0;
    try { G.render(); } catch (err) { console.error(err); }
    requestAnimationFrame(G.frame);
  };

  // 测试钩子
  Q.dbg = {
    advance(sec) { const n = Math.round(sec / STEP); for (let i = 0; i < n; i++) G.step(STEP); G.render(); },
    tap(code, sec = 0.05) { Q.keyDown(code); this.advance(sec); Q.keyUp(code); this.advance(1 / 120); },
    place(x, y, f = 1) { const pl = G.pl; pl.x = x; pl.y = y; pl.vx = pl.vy = 0; pl.facing = f; pl.cape = null; pl.tail = null; G.camX = Q.clamp(x - 280, 0, Q.RW - Q.W); G.camY = Q.clamp(y - 220, 0, Q.RH - Q.H); },
    key(code, down) { if (down) Q.keyDown(code); else Q.keyUp(code); },
    state() {
      const pl = G.pl;
      return { mode: G.mode, pl: { x: +pl.x.toFixed(1), y: +pl.y.toFixed(1), vx: +pl.vx.toFixed(1), vy: +pl.vy.toFixed(1), ground: pl.ground, ammo: pl.ammo, dead: pl.dead, aiming: pl.aiming, target: pl.target ? G.en.indexOf(pl.target) : -1 },
        stop: G.stop.phase, marks: G.totalMarks(), markScale: +G.markScale.toFixed(3), ramp: +G.ramp.toFixed(3), shots: F.shots.length, eshots: F.eshots.length, parts: F.parts.length, lights: R.nLights,
        en: G.en.map((e) => ({ t: e.type, x: Math.round(e.x), y: Math.round(e.y), alive: e.alive, st: e.state, m: e.marks, mt: +e.markT.toFixed(2), fz: e.frozen, sp: e.special })) };
    },
    G,
  };
  addEventListener('load', () => {
    try { G.init(); } catch (err) {
      console.error(err);
      document.body.insertAdjacentHTML('beforeend', `<pre style="color:#f66;position:fixed;left:8px;top:8px;font:12px monospace;white-space:pre-wrap">${String(err.stack || err)}</pre>`);
    }
  });
})();
