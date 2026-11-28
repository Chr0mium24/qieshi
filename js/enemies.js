'use strict';
// 敌人：巡逻/警戒/攻击 AI、特殊攻击前摇、标记与死亡表现
(function () {
  const { clamp, approach, sign, rnd, angDiff } = Q;
  const C = Q.C, L = Q.L, F = Q.F;
  const E = (Q.E = {});
  E.R = 0.6;          // 每层标记的时间比例
  E.DUR = 4.2;        // 标记持续（主角时间）
  const SHOT_SPEED = 690;
  const SHOT_PERIOD_SCALE = 0.7;
  const SHOT_LOCK_TIME = 0.5;
  const BRUTE_WINDUP = 0.9, DASHER_WINDUP = 0.5, SNIPER_CHARGE = 1.5;
  const TY = {
    trooper: { hw: 6, h: 28, walk: 40, range: 360, eye: 25, react: 0.42 },
    brute: { hw: 11, h: 38, walk: 30, chase: 56, range: 300, eye: 33, react: 0.5 },
    dasher: { hw: 5, h: 26, walk: 66, chase: 160, range: 330, eye: 23, react: 0.28 },
    sniper: { hw: 6, h: 28, walk: 0, range: 560, eye: 25, react: 0.35 },
  };
  E.TY = TY;
  const BASE = {
    trooper: C.pose({ hy: 14, tor: 0.05, lF1: 0.12, lF2: -0.1, lB1: -0.12, lB2: -0.06 }),
    brute: C.pose({ hy: 16.5, tor: 0.35, head: -0.3, lF1: 0.25, lF2: -0.5, lB1: -0.2, lB2: -0.4, aF1: 0.35, aF2: 0.5, aB1: 0.1, aB2: 0.4 }),
    dasher: C.pose({ hy: 13.5, tor: 0.25, head: -0.15, lF1: 0.6, lF2: -1.0, lB1: -0.35, lB2: -0.6, aF1: 0.6, aF2: 1.2, blade: 2.2, aB1: -0.4, aB2: 0.6 }),
    sniper: C.pose({ hy: 14, tor: 0.08, head: -0.05, lF1: 0.25, lF2: -0.15, lB1: -0.2, lB2: -0.1 }),
  };
  const PO = {
    bruteWind: C.pose({ hy: 17.2, tor: -0.25, head: 0.1, aF1: 2.8, aF2: 0.5, aB1: 2.6, aB2: 0.6, lF1: 0.35, lF2: -0.45, lB1: -0.3, lB2: -0.35 }),
    bruteSlam: C.pose({ hy: 13.5, tor: 0.75, head: -0.5, aF1: 1.0, aF2: 0.15, aB1: 0.9, aB2: 0.2, lF1: 0.65, lF2: -0.95, lB1: -0.5, lB2: -0.55 }),
    dashWind: C.pose({ hy: 10.5, tor: 0.6, head: -0.5, lF1: 1.1, lF2: -1.7, lB1: -0.6, lB2: -0.9, aF1: -1.0, aF2: 0.3, blade: -1.2, aB1: 0.3, aB2: 0.9 }),
    dash: C.pose({ hy: 12, tor: 0.85, head: -0.6, lF1: 1.2, lF2: -0.6, lB1: -1.0, lB2: -0.3, aF1: 1.6, aF2: 0.0, blade: 1.6, aB1: -1.5, aB2: 0.3 }),
    skid: C.pose({ hy: 12, tor: -0.15, head: 0.1, lF1: 0.9, lF2: -0.35, lB1: -0.4, lB2: -1.1, aF1: 1.2, aF2: 0.4, blade: 1.9, aB1: -1.0, aB2: 0.5 }),
  };

  E.create = function (sp) {
    const T = TY[sp.type];
    return {
      type: sp.type, sp, x: sp.x, y: sp.y, vx: 0, vy: 0, hw: T.hw, h: T.h, facing: sp.f, ground: true,
      state: sp.type === 'sniper' ? 'scan' : 'patrol', st: 0, alive: true, marks: 0, markT: 0, frozen: false, own: 1,
      anim: Math.random() * 10, phase: 0, pose: C.copyPose(BASE[sp.type]), rig: null, gfx: {},
      aimW: sp.f > 0 ? 0.3 : Math.PI - 0.3, aimL: 1.2, aimT: 0, cd: 0, lostT: 0, lastX: sp.x, lastY: sp.y, see: false,
      flash: 0, flinch: 0, glow: 0, special: false, charge: 0, bounds: L.bounds(sp.x, sp.y, T.hw), pdir: sp.f,
      alertT: 0, spawnT: 0, locked: false, scarf: null, scarfW: null, muzzle: [sp.x, sp.y - 20],
    };
  };
  E.box = (e) => [e.x - e.hw, e.y - e.h, e.x + e.hw, e.y];
  E.center = (e) => [e.x, e.y - e.h * 0.55];

  function canSee(e, pl) {
    if (pl.dead) return false;
    const T = TY[e.type];
    const ex = e.x, ey = e.y - T.eye, px = pl.x, py = pl.y - 16;
    const dx = px - ex, dy = py - ey;
    if (Math.hypot(dx, dy) > T.range) return false;
    const calm = e.state === 'patrol' || e.state === 'pause' || e.state === 'scan';
    if (calm) {
      if (sign(dx) !== e.facing && Math.abs(dx) > 26) return false;
      if (Math.abs(dy) > Math.abs(dx) * 1.3 + 30) return false;
    }
    return L.los(ex, ey, px, py) || L.los(ex, ey, px, pl.y - 4);
  }
  E.alert = function (e, G, fx = true) {
    if (!e.alive || e.frozen) return;
    if (['patrol', 'pause', 'scan'].includes(e.state)) {
      e.state = 'react'; e.st = TY[e.type].react;
      e.facing = sign(G.pl.x - e.x) || e.facing;
      if (fx) { e.alertT = 0.7; Q.S.play('alert'); }
    }
  };
  const aimToward = (e, tx, ty, rate, dt) => {
    const sx = e.x, sy = e.y - TY[e.type].eye + 3;
    const want = Math.atan2(ty - sy, tx - sx);
    const d = angDiff(e.aimW, want);
    e.aimW += clamp(Q.damp(0, d, rate * 2, dt), -rate * dt, rate * dt);
    return Math.abs(angDiff(e.aimW, want));
  };
  const localAim = (e) => {
    const dx = Math.cos(e.aimW), dy = Math.sin(e.aimW);
    if (dx * e.facing < -0.05) e.facing = -e.facing;
    e.aimL = clamp(Math.atan2(dx * e.facing, dy), 0.25, Math.PI - 0.2);
  };
  const walk = (e, v, dt, acc = 700) => {
    e.vx = approach(e.vx, v, acc * dt);
    if (v) e.facing = sign(v);
  };
  function patrol(e, dt, G, T) {
    if (e.state === 'patrol') {
      walk(e, T.walk * e.pdir, dt);
      if ((e.pdir > 0 && e.x >= e.bounds[1] - 1) || (e.pdir < 0 && e.x <= e.bounds[0] + 1) || Math.abs(e.x - e.sp.x) > 110 && sign(e.x - e.sp.x) === e.pdir) { e.state = 'pause'; e.st = 1 + Math.random() * 0.8; }
    } else if (e.state === 'pause') {
      e.vx = approach(e.vx, 0, 600 * dt);
      e.st -= dt;
      if (e.st <= 0) { e.pdir = -e.pdir; e.facing = e.pdir; e.state = 'patrol'; }
    }
    if (e.see) E.alert(e, G);
  }

  E.update = function (e, dt, G) {
    if (!e.alive || e.frozen || dt <= 0) return;
    const T = TY[e.type], pl = G.pl;
    e.anim += dt; e.cd -= dt; e.flinch = Math.max(0, e.flinch - dt * 5); e.alertT -= dt;
    if (e.spawnT > 0) { e.spawnT -= dt; E.pose(e, dt); return; }
    e.see = canSee(e, pl);
    const dx = pl.x - e.x, dy = (pl.y - 12) - (e.y - e.h * 0.5);
    if (e.see) { e.lastX = pl.x; e.lastY = pl.y; e.lostT = 0; } else e.lostT += dt;
    const st = e.state;
    if (st === 'react') {
      e.vx = approach(e.vx, 0, 900 * dt); e.st -= dt; e.facing = sign(dx) || e.facing;
      if (e.st <= 0) { e.state = e.type === 'sniper' ? 'charge' : 'engage'; e.st = 0; e.aimT = 0; }
    } else if (st === 'patrol' || st === 'pause') patrol(e, dt, G, T);
    else if (e.type === 'trooper') {
      if (st === 'engage') {
        if (e.see) {
          e.facing = sign(dx) || e.facing;
          const err = aimToward(e, pl.x, pl.y - 15, 3.0, dt);
          e.aimT += dt;
          if (e.cd <= 0 && e.aimT > 0.5 && err < 0.16) { e.state = 'shoot'; e.st = SHOT_LOCK_TIME; }
          if (Math.abs(dx) < 64) walk(e, -sign(dx) * 34, dt); else e.vx = approach(e.vx, 0, 600 * dt);
        } else {
          e.aimT = 0;
          if (Math.abs(e.lastX - e.x) > 10) walk(e, sign(e.lastX - e.x) * 46, dt); else e.vx = approach(e.vx, 0, 600 * dt);
          if (e.lostT > 3.5) { e.state = 'patrol'; }
        }
      } else if (st === 'shoot') {
        e.vx = approach(e.vx, 0, 600 * dt);
        e.st -= dt;
        if (e.st <= 0) {
          E.fire(e, G);
          // 缩短整轮开火间隔，保留开枪前固定的锁定时间。
          e.state = 'engage'; e.cd = (1.07 + Math.random() * 0.35) * SHOT_PERIOD_SCALE - SHOT_LOCK_TIME; e.aimT = 0.25;
        }
      }
    } else if (e.type === 'brute') {
      if (st === 'engage') {
        if (e.see || e.lostT < 1.5) {
          const tx = e.see ? pl.x : e.lastX;
          if (Math.abs(tx - e.x) > 30) walk(e, sign(tx - e.x) * T.chase, dt, 400); else { e.vx = approach(e.vx, 0, 500 * dt); e.facing = sign(dx) || e.facing; }
          if (e.see && Math.abs(dx) < 58 && Math.abs(dy) < 40 && e.cd <= 0) {
            e.state = 'windup'; e.st = BRUTE_WINDUP; e.special = true; e.facing = sign(dx) || e.facing;
            Q.S.play('tele');
          }
        } else { e.vx = approach(e.vx, 0, 500 * dt); if (e.lostT > 4) e.state = 'patrol'; }
      } else if (st === 'windup') {
        e.vx = approach(e.vx, 0, 900 * dt); e.st -= dt; e.glow = 1 - e.st / BRUTE_WINDUP;
        if (e.st < 0.25 && !e.flash2) { e.flash2 = true; Q.S.play('tele2'); }
        if (e.st <= 0) {
          e.state = 'slam'; e.st = 0.16; e.special = false; e.flash2 = false; e.hitDone = false;
          for (const d of [-1, 1]) F.shocks.push({ x: e.x + d * 10, y: e.y, d, v: 280, life: 0.42, max: 0.42 });
          F.dust(e.x + e.facing * 30, e.y, 14, { spd: 120, clock: 'w', a: 0.45 });
          F.sparks(e.x + e.facing * 26, e.y - 2, -Math.PI / 2, 2.6, 10, [F.OR, F.WH], [80, 220], 0.4);
          F.light(e.x + e.facing * 26, e.y - 6, [1, 0.6, 0.3], 1.6, 120, 0.15);
          Q.S.play('slam');
        }
      } else if (st === 'slam') {
        e.st -= dt;
        if (!e.hitDone && G.vulnerable()) {
          const x0 = e.facing > 0 ? e.x + 2 : e.x - 64, x1 = e.facing > 0 ? e.x + 64 : e.x - 2;
          if (pl.x + pl.hw > x0 && pl.x - pl.hw < x1 && pl.y > e.y - 36 && pl.y - pl.h < e.y + 2) { e.hitDone = true; G.killPlayer(e.facing, -0.4); }
        }
        if (e.st <= 0) { e.state = 'recover'; e.st = 0.9; }
      } else if (st === 'recover') {
        e.glow = Math.max(0, e.glow - dt * 2);
        e.st -= dt; if (e.st <= 0) { e.state = 'engage'; e.cd = 0.5; }
      }
    } else if (e.type === 'dasher') {
      if (st === 'engage') {
        if (e.see) {
          e.facing = sign(dx) || e.facing;
          if (Math.abs(dx) > 150) walk(e, sign(dx) * T.chase, dt, 900);
          else if (Math.abs(dx) < 34) walk(e, -sign(dx) * 70, dt, 900);
          else e.vx = approach(e.vx, 0, 900 * dt);
          if (Math.abs(dx) > 34 && Math.abs(dx) < 175 && Math.abs(dy) < 30 && e.cd <= 0) {
            e.state = 'windup'; e.st = DASHER_WINDUP; e.special = true; Q.S.play('tele');
          }
        } else {
          if (Math.abs(e.lastX - e.x) > 10 && e.lostT < 2) walk(e, sign(e.lastX - e.x) * 110, dt); else e.vx = approach(e.vx, 0, 900 * dt);
          if (e.lostT > 3.5) e.state = 'patrol';
        }
      } else if (st === 'windup') {
        e.vx = approach(e.vx, 0, 1200 * dt); e.st -= dt;
        if (e.st <= 0) { e.state = 'dash'; e.st = 0.3; e.special = false; e.vx = e.facing * 580; e.hitDone = false; Q.S.play('dash'); }
      } else if (st === 'dash') {
        e.vx = e.facing * 580; e.st -= dt;
        if (Math.random() < 0.6) F.ghost(e.gfx, e.gfx.dx, e.gfx.dy, [255, 60, 90], 0.18, { clock: 'w', a: 0.45, mB: 0 });
        if (!e.hitDone && G.vulnerable()) {
          const x0 = Math.min(e.x - e.hw, e.x + e.facing * 17), x1 = Math.max(e.x + e.hw, e.x + e.facing * 17);
          if (pl.x + pl.hw > x0 && pl.x - pl.hw < x1 && pl.y > e.y - 26 && pl.y - pl.h < e.y) { e.hitDone = true; G.killPlayer(e.facing, -0.3); }
        }
        if (e.st <= 0) { e.state = 'recover'; e.st = 0.55; }
      } else if (st === 'recover') {
        e.vx = approach(e.vx, 0, 1500 * dt);
        if (Math.abs(e.vx) > 100 && Math.random() < dt * 30) F.dust(e.x, e.y, 1, { clock: 'w', spd: 20 });
        e.st -= dt; if (e.st <= 0) { e.state = 'engage'; e.cd = 0.75; e.bounds = L.bounds(e.x, e.y, e.hw); }
      }
    } else if (e.type === 'sniper') {
      if (st === 'scan') {
        const base = 1.72 + Math.sin(e.anim * 0.7) * 0.32;
        e.aimL = base; e.aimW = Math.atan2(Math.cos(base), Math.sin(base) * e.facing);
        if (e.see) E.alert(e, G);
      } else if (st === 'charge') {
        e.st += dt; e.special = true; e.charge = clamp(e.st / SNIPER_CHARGE, 0, 1);
        if (e.st < SNIPER_CHARGE - SHOT_LOCK_TIME) {
          aimToward(e, pl.x, pl.y - 14, 2.4, dt); e.facing = sign(dx) || e.facing;
          if (e.lostT > 0.6) { e.state = 'scan'; e.special = false; e.charge = 0; }
        } else if (!e.locked) { e.locked = true; Q.S.play('tele2'); }
        if (e.st >= SNIPER_CHARGE) {
          e.locked = false; e.special = false; e.charge = 0; e.state = 'cool'; e.st = 1.4;
          E.beam(e, G);
        }
      } else if (st === 'cool') {
        e.st -= dt;
        if (e.st <= 0) { if (e.see) { e.state = 'charge'; e.st = 0; } else e.state = 'scan'; }
      }
    }
    if (e.type !== 'sniper') {
      if (e.state === 'engage' || e.state === 'shoot') localAim(e);
      else { e.aimL = Q.damp(e.aimL, 1.15 + Math.sin(e.anim * 1.3) * 0.04, 6, dt); e.aimW = Math.atan2(Math.cos(e.aimL), Math.sin(e.aimL) * e.facing); }
    } else if (e.state !== 'scan') localAim(e);
    // 物理
    e.vy = Math.min(e.vy + 1500 * dt, 640);
    const free = e.state === 'dash' || e.state === 'recover' && e.type === 'dasher';
    let nx = e.vx * dt;
    if (!free && e.ground) { const tx = clamp(e.x + nx, e.bounds[0], e.bounds[1]); nx = tx - e.x; if (Math.abs(nx) < Math.abs(e.vx * dt) - 1e-6) e.vx = 0; }
    const r = L.move(e, nx, e.vy * dt);
    if (r.wallX) e.vx = 0;
    const was = e.ground;
    e.ground = e.vy >= 0 && L.onGround(e);
    if (e.ground) { e.vy = 0; if (!was && free) e.bounds = L.bounds(e.x, e.y, e.hw); }
    if (e.y > Q.RH + 40) { e.alive = false; }
    E.pose(e, dt);
    E.cloth(e, dt);
  };

  E.fire = function (e, G) {
    const a = e.aimW + rnd(-0.035, 0.035), m = e.muzzle;
    F.eshots.push({ x: m[0], y: m[1], vx: Math.cos(a) * SHOT_SPEED, vy: Math.sin(a) * SHOT_SPEED, trail: [], life: 2.6, src: e });
    F.light(m[0], m[1], [1, 0.6, 0.3], 1.0, 60, 0.06);
    F.glint(m[0], m[1], [255, 200, 140], 3, 0.08, 'w');
    e.flinch = 0.5;
    Q.S.play('eshot');
  };
  E.beam = function (e, G) {
    const m = e.muzzle, a = e.aimW, L0 = 900;
    const x1 = m[0] + Math.cos(a) * L0, y1 = m[1] + Math.sin(a) * L0;
    const hit = L.ray(m[0], m[1], x1, y1);
    const ex = hit ? hit.x : x1, ey = hit ? hit.y : y1;
    F.beams.push({ x0: m[0], y0: m[1], x1: ex, y1: ey, life: 0.22, max: 0.22, c: F.MG });
    F.light(m[0], m[1], [1, 0.3, 0.8], 2, 140, 0.15);
    F.light(ex, ey, [1, 0.3, 0.8], 1.6, 100, 0.2);
    F.sparks(ex, ey, Math.atan2(-Math.sin(a), -Math.cos(a)), 1.6, 12, [F.MG, F.WH], [60, 260], 0.4);
    Q.S.play('beam');
    const pl = G.pl;
    if (G.vulnerable() && L.segBox(m[0], m[1], ex, ey, pl.x - pl.hw, pl.y - pl.h + 2, pl.x + pl.hw, pl.y) !== null) G.killPlayer(sign(Math.cos(a)), -0.2);
  };

  E.pose = function (e, dt) {
    const B = BASE[e.type];
    let t = C.copyPose(B);
    const sp = Math.abs(e.vx), st = e.state;
    if (e.type === 'brute') {
      if (st === 'windup') { t = C.copyPose(PO.bruteWind); t.hx = Math.sin(e.anim * 70) * 0.5 * e.glow; }
      else if (st === 'slam') t = C.copyPose(PO.bruteSlam);
      else if (st === 'recover') t = C.mixPose(PO.bruteSlam, B, clamp(1 - e.st / 0.9, 0, 1));
      else if (sp > 4) {
        e.phase += sp * dt * 0.075;
        const w = C.walkPose(e.phase, 0.75);
        t = C.mixPose(B, w, 0.8); t.tor = 0.38 + Math.sin(e.phase * 2) * 0.05; t.hy = 16.2 + Math.abs(Math.cos(e.phase)) * 0.6;
        t.aF1 = 0.35 - Math.sin(e.phase) * 0.35; t.aB1 = 0.1 + Math.sin(e.phase) * 0.35; t.aF2 = 0.5; t.aB2 = 0.4; t.head = -0.3;
      } else { t.hy += Math.sin(e.anim * 1.6) * 0.3; t.aF1 += Math.sin(e.anim * 1.6) * 0.04; }
    } else if (e.type === 'dasher') {
      if (st === 'windup') t = C.copyPose(PO.dashWind);
      else if (st === 'dash') t = C.copyPose(PO.dash);
      else if (st === 'recover') t = C.copyPose(PO.skid);
      else if (sp > 8) {
        e.phase += sp * dt * 0.06;
        t = C.runPose(e.phase); t.tor = sp > 100 ? 0.55 : 0.35; t.aF1 = -0.6 - Math.sin(e.phase) * 0.3; t.aF2 = 0.8; t.blade = -0.5; t.hy -= 0.5;
      } else { t.hy += Math.sin(e.anim * 2.2) * 0.3; t.blade += Math.sin(e.anim * 1.1) * 0.1; }
    } else {
      if (sp > 4) {
        e.phase += sp * dt * 0.09;
        const w = C.walkPose(e.phase, clamp(sp / 40, 0.3, 1));
        t = C.mixPose(B, w, 1); t.tor = 0.06;
      } else t.hy += Math.sin(e.anim * 2) * 0.2;
      if (e.type === 'sniper' && st === 'charge') { t.hy = 13.2; t.tor = 0.12; t.lF1 = 0.45; t.lF2 = -0.55; t.lB1 = -0.35; t.lB2 = -0.3; }
      t.head = clamp(-(e.aimL - 1.57) * 0.3, -0.4, 0.3);
    }
    if (st === 'react') t.tor -= 0.12;
    t.tor -= e.flinch * 0.35; t.hx -= e.flinch * 0.8;
    C.dampPose(e.pose, t, 22, dt);
    e.rig = C.rig(e.pose, C.ED[e.type]);
  };
  E.cloth = function (e, dt) {
    if (e.type !== 'dasher' || !e.rig) return;
    const r = e.rig, f = e.facing, nk = [e.x + f * (r.neck[0] - 1.6), e.y + r.neck[1] + 0.6];
    e.scarf = e.scarf || [null, null, null, null, null, null];
    Q.PL.stepChain(e.scarf, nk, 2.4, dt, { f, drag: 2.6, wx: 0, g: 300, flut: 40 + Math.abs(e.vx) * 0.4, t: e.anim, behind: 1, floor: e.y - 1 });
    e.scarfW = e.scarf.map((p) => [p.x, p.y]);
  };

  E.draw = function (e, pb, R, G) {
    const fx = e.x - Math.floor(e.x), fy = e.y - Math.floor(e.y);
    pb.begin(40 + fx, 66 + fy, e.facing);
    const o = { rim: 145 };
    if (e.frozen) { o.tint = [170, 220, 240]; o.tintA = 0.42; o.emTint = [4, 16, 22]; o.glow = [30, 120, 160]; o.ol = [16, 34, 50]; if (e.flash > 0) o.flash = clamp(e.flash * 4, 0, 0.5); }
    else {
      if (e.flash > 0) o.flash = clamp(e.flash * 6, 0, 0.75);
      if (e.special) o.glow = [255, 50, 40];
      else if (e.marks > 0) o.glow = [20, 110, 140];
      if (e.spawnT > 0) { o.dim = clamp(e.spawnT / 0.6, 0, 1) * 0.8; o.glow = [255, 60, 60]; }
    }
    e.flash = (e.flash || 0) - (G.frameDt || 1 / 60);
    const sv = e.scarf; e.scarf = e.scarfW;
    C.drawEnemy(pb, e, o);
    e.scarf = sv;
    pb.toGfx(e.gfx);
    e.gfx.dx = Math.floor(e.x) - 40; e.gfx.dy = Math.floor(e.y) - 66;
    R.gfx(e.gfx, e.gfx.dx, e.gfx.dy, { occ: 0.3, mA: G.pl.target === e && G.aimK > 0 ? 1 : 0 });
  };

  // 叠加层：标记、计时、警觉、激光
  E.overlay = function (e, R, G) {
    const x = R.emi.x, cx = R.cx, cy = R.cy;
    x.globalCompositeOperation = 'lighter';
    const hx = Math.round(e.x - cx), hy = Math.round(e.y - e.h - cy);
    const isT = G.pl.target === e && G.aimK > 0;
    const mk = isT ? R.mA.x : null;
    if (e.type === 'trooper' && (e.state === 'shoot' || (e.state === 'engage' && e.see))) laser(R, e, [255, 40, 30], 0.3, 380);
    if (e.type === 'sniper') {
      if (e.state === 'scan') laser(R, e, [255, 40, 160], 0.13, 420);
      else if (e.state === 'charge' || e.state === 'react') {
        const lk = e.locked;
        laser(R, e, [255, 50, 190], lk ? 0.9 : 0.35 + e.charge * 0.4, 900, lk ? 2 : 1);
      }
    }
    if (e.special) drawTelegraph(x, e, cx, cy, G.realT);
    if (e.marks > 0) {
      const warn = e.markT < 1.1;
      const vis = !warn || Math.sin(G.realT * (14 + (1.1 - e.markT) * 26)) > -0.2;
      const by = hy - 12;
      if (vis) F.drawMarks(x, hx, by, e.marks, e.frozen ? '#e8fbff' : '#5ef0ff', mk);
      const w = Math.round(16 * clamp(e.markT / E.DUR, 0, 1));
      x.globalAlpha = 0.85; x.fillStyle = warn ? '#ffffff' : '#3fd8f0'; x.fillRect(hx - 8, by + 7, w, 1);
      x.globalAlpha = 0.25; x.fillRect(hx - 8 + w, by + 7, 16 - w, 1);
      if (e.frozen) {
        const r = e.h * 0.62, a0 = -Math.PI / 2, a1 = a0 + Math.PI * 2 * clamp(e.markT / E.DUR, 0, 1);
        x.globalAlpha = 0.55; x.strokeStyle = '#a8f4ff'; x.lineWidth = 1;
        x.beginPath(); x.arc(hx, Math.round(e.y - e.h * 0.5 - cy), r, a0, a1); x.stroke();
        for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; x.fillRect(Math.round(hx + Math.cos(a) * (r + 2)), Math.round(e.y - e.h * 0.5 - cy + Math.sin(a) * (r + 2)), 1, 1); }
      }
    }
    if (e.alertT > 0) {
      const k = clamp(e.alertT / 0.7, 0, 1), pop = k > 0.85 ? 2 : 0;
      const alertY = hy - pop - (e.marks > 0 ? 11 : 0);
      x.globalAlpha = Math.min(1, k * 2); x.fillStyle = '#ff4a3a';
      x.fillRect(hx - 1, alertY - 18, 2, 6); x.fillRect(hx - 1, alertY - 10, 2, 2);
    }
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  };
  function drawTelegraph(ctx, e, cx, cy, time) {
    const sniper = e.type === 'sniper';
    const duration = sniper ? SNIPER_CHARGE : e.type === 'brute' ? BRUTE_WINDUP : DASHER_WINDUP;
    const remaining = sniper ? duration - e.st : e.st;
    const progress = clamp(1 - remaining / duration, 0, 1);
    const p = sniper ? e.muzzle : e.type === 'brute' ? [e.x + e.facing * 4, e.y - 34] : (e.bladeW || [e.x, e.y - 18]);
    const size = 5 + 15 * progress, angle = progress * Math.PI * 1.75;
    const bright = remaining > 0.2 || Math.floor(time * 24) % 2 === 0;
    ctx.save();
    ctx.translate(p[0] - cx, p[1] - cy);
    ctx.rotate(angle);
    ctx.globalAlpha = bright ? 0.48 : 0.12;
    ctx.fillStyle = sniper ? '#ff32be' : '#ff543c';
    ctx.fillRect(-size, -2, size * 2, 4);
    ctx.fillRect(-2, -size, 4, size * 2);
    ctx.globalAlpha = bright ? 0.95 : 0.22;
    ctx.fillStyle = '#fff4df';
    ctx.fillRect(-size, -0.5, size * 2, 1);
    ctx.fillRect(-0.5, -size, 1, size * 2);
    ctx.restore();
  }
  function laser(R, e, col, a, len, w = 1) {
    const m = e.muzzle, x1 = m[0] + Math.cos(e.aimW) * len, y1 = m[1] + Math.sin(e.aimW) * len;
    const hit = L.ray(m[0], m[1], x1, y1), ex = hit ? hit.x : x1, ey = hit ? hit.y : y1;
    const x = R.emi.x;
    x.globalAlpha = a; x.strokeStyle = F.rgba(col, 1); x.lineWidth = w;
    x.beginPath(); x.moveTo(m[0] - R.cx, m[1] - R.cy); x.lineTo(ex - R.cx, ey - R.cy); x.stroke();
    if (hit) { x.globalAlpha = Math.min(1, a * 2); x.fillStyle = F.rgba(col, 1); x.fillRect(Math.round(ex - R.cx) - 1, Math.round(ey - R.cy) - 1, 2, 2); }
  }

  // ---------- 死亡 ----------
  E.kill = function (e, kind, G, o = {}) {
    if (!e.alive) return;
    const wasFrozen = e.frozen;
    e.alive = false; e.marks = 0; e.markT = 0; e.frozen = false; e.special = false;
    const pb = G.pb;
    const fx = e.x - Math.floor(e.x), fy = e.y - Math.floor(e.y);
    pb.begin(40 + fx, 66 + fy, e.facing);
    const sv = e.scarf; e.scarf = e.scarfW; C.drawEnemy(pb, e, wasFrozen ? { tint: [190, 236, 255], tintA: 0.5 } : {}); e.scarf = sv;
    const S = pb.samples(Math.floor(e.x) - 40, Math.floor(e.y) - 66);
    const [cx, cy] = E.center(e);
    const dx = o.dx || 0, dy = o.dy || 0;
    if (kind === 'overload' || kind === 'killshot' || kind === 'collapse') {
      const gold = kind === 'killshot';
      F.shatter(S, { cx, cy, spd: kind === 'collapse' ? 210 : 170, dx: dx * 0.6, dy: dy * 0.6, glow: gold ? F.GD : F.CY, glowP: 0.4, life: 2.0 });
      F.sparks(cx, cy, Math.atan2(dy, dx || 1), kind === 'collapse' ? 7 : 1.4, 26, [F.CY, F.WH, gold ? F.GD : F.CY], [120, 520], 0.55);
      F.ring(cx, cy, 3, 34, gold ? F.GD : F.CY, 0.4, 2);
      F.disc(cx, cy, F.WH, 14, 0.16);
      F.light(cx, cy, gold ? [1, 0.9, 0.6] : [0.5, 0.95, 1], 2.4, 170, 0.28, { sh: 1 });
      F.motes(cx, cy, 10);
      Q.S.play('shatter');
    } else if (kind === 'drain') {
      F.shatter(S, { cx, cy, spd: 22, up: 30, g: wasFrozen ? 420 : -50, drag: wasFrozen ? 1 : 2.2, tint: wasFrozen ? [200, 240, 255] : [96, 102, 110], glow: F.CY, glowP: wasFrozen ? 0.45 : 0.12, life: 1.7, fade: true, big: 0.15 });
      F.motes(cx, cy, 16);
      F.ring(cx, cy, e.h * 0.7, 2, F.CY, 0.45, 1.2);
      F.light(cx, cy, [0.4, 0.9, 1], 1.2, 110, 0.4);
      Q.S.play('drain');
    } else if (kind === 'slash') {
      E.halves(e, o.ang || 0, dx);
      F.sparks(cx, cy, (o.ang || 0), 0.5, 18, [F.WH, F.CY], [160, 520], 0.4);
      F.sparks(cx, cy, (o.ang || 0) + Math.PI, 0.5, 18, [F.WH, F.CY], [160, 520], 0.4);
      F.light(cx, cy, [0.7, 0.95, 1], 2.6, 170, 0.25, { sh: 1 });
      F.motes(cx, cy, 10);
    }
    G.onEnemyDead(e, kind);
  };
  E.halves = function (e, ang, dir) {
    const g = e.gfx;
    if (!g.alb) return;
    const pcx = 40, pcy = 66 - e.h * 0.55, wx = g.dx + pcx, wy = g.dy + pcy;
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    for (const s of [1, -1]) {
      const cv = { alb: Q.canvas(g.w, g.h), ht: Q.canvas(g.w, g.h), em: Q.canvas(g.w, g.h) };
      for (const k of ['alb', 'ht', 'em']) {
        const x = cv[k].x;
        x.save(); x.beginPath();
        const ex = Math.cos(ang) * 200, ey = Math.sin(ang) * 200;
        x.moveTo(pcx - ex, pcy - ey); x.lineTo(pcx + ex, pcy + ey); x.lineTo(pcx + ex + nx * s * 200, pcy + ey + ny * s * 200); x.lineTo(pcx - ex + nx * s * 200, pcy - ey + ny * s * 200); x.closePath();
        x.clip(); x.drawImage(g[k].c, 0, 0); x.restore();
      }
      F.piece(cv, wx, wy, pcx, pcy, dir * 60 + nx * s * 70, -120 + ny * s * 60, s * rnd(2, 5), 2.4);
    }
  };
})();
