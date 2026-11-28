'use strict';
// 主角：移动手感、翻滚、蹬墙、瞄准姿态、披风/马尾物理
(function () {
  const { clamp, approach, sign } = Q;
  const C = Q.C, L = Q.L, F = Q.F;
  const GRAVITY_SCALE = 0.8;
  const PL = (Q.PL = {});
  PL.SPEED = 17500;
  PL.create = (x, y) => ({
    x, y, hw: 5, h: 26, vx: 0, vy: 0, facing: 1, ground: true, coyote: 0, jbuf: 0, jumpHeld: false,
    rollT: 0, rollCd: 0, rollDir: 1, wall: 0, sliding: false, lockT: 0, landT: 0, skidT: 0, dropT: 0,
    ammo: 6, ammoT: 0, aiming: false, target: null, aimPoint: null, recoil: 0, aimHold: 0, aimAng: 0,
    dead: false, deadT: 0, inv: 0, slashT: 0, phase: 0, t: 0, airT: 0, stepT: 0,
    pose: C.copyPose(C.P.idle), rig: null, cape: null, tail: null, muzzle: [x, y - 18], gfx: {},
  });

  const onOneWay = (pl) => L.at(Math.floor(pl.x / Q.TS), Math.floor((pl.y + 0.5) / Q.TS)) === 2 && !L.solid(Math.floor((pl.x - pl.hw) / Q.TS), Math.floor((pl.y + 0.5) / Q.TS)) && !L.solid(Math.floor((pl.x + pl.hw) / Q.TS), Math.floor((pl.y + 0.5) / Q.TS));
  const wallAt = (pl, d) => {
    const x = pl.x + d * (pl.hw + 1.5);
    return L.solidPx(x, pl.y - 6) && L.solidPx(x, pl.y - 18);
  };

  PL.update = function (pl, dt, G) {
    if (dt <= 0) return;
    pl.t += dt;
    if (pl.dead) {
      pl.deadT += dt;
      pl.vy = Math.min(pl.vy + 1500 * GRAVITY_SCALE * dt, 640);
      const r = L.move(pl, pl.vx * dt, pl.vy * dt);
      if (r.land || L.onGround(pl)) { pl.vy = 0; pl.vx = approach(pl.vx, 0, 900 * dt); pl.ground = true; } else pl.ground = false;
      if (r.wallX) pl.vx *= -0.3;
      PL.pose(pl, dt); PL.cloth(pl, dt);
      return;
    }
    const bR = 1, bJ = 1; // 主角速度恒定（只有瞄准时随主角时间变慢）
    const aiming = pl.aiming;
    let dir = 0;
    if (pl.slashT <= 0) dir = (Q.held('right') ? 1 : 0) - (Q.held('left') ? 1 : 0);
    pl.lockT -= dt; pl.coyote -= dt; pl.jbuf -= dt; pl.rollCd -= dt; pl.inv -= dt; pl.landT -= dt; pl.skidT -= dt; pl.dropT -= dt; pl.slashT -= dt; pl.aimHold -= dt;
    pl.recoil = Math.max(0, pl.recoil - dt * 7);
    if (Q.pressed('jump')) pl.jbuf = 0.13;
    if (pl.ground && Q.held('down') && pl.jbuf > 0 && onOneWay(pl)) { pl.dropT = 0.22; pl.jbuf = 0; pl.ground = false; pl.vy = 30; }
    if (Q.pressed('roll') && pl.ground && pl.rollT <= 0 && pl.rollCd <= 0 && !aiming && pl.slashT <= 0) {
      pl.rollT = 0.34; pl.rollDir = dir || pl.facing; pl.facing = pl.rollDir; pl.inv = Math.max(pl.inv, 0.3);
      F.dust(pl.x - pl.rollDir * 4, pl.y, 4, { vx: -pl.rollDir * 40 });
      Q.S.play('roll');
    }
    if (pl.rollT > 0) {
      pl.rollT -= dt;
      const k = clamp(pl.rollT / 0.34, 0, 1);
      pl.vx = pl.rollDir * (150 + 190 * k) * bR;
      if (pl.rollT <= 0) pl.rollCd = 0.1;
    } else if (pl.slashT > 0) {
      pl.vx = approach(pl.vx, 0, 3000 * dt);
    } else {
      const maxV = 188 * bR;
      if (pl.ground) {
        if (dir) {
          const turning = sign(pl.vx) === -dir && Math.abs(pl.vx) > 30;
          pl.vx = approach(pl.vx, dir * maxV, (turning ? 4200 : 2600) * bR * dt);
          if (turning && Math.abs(pl.vx) > 110 && pl.skidT <= 0) { pl.skidT = 0.14; F.dust(pl.x + dir * 3, pl.y, 3, { vx: dir * 30 }); }
        } else {
          if (Math.abs(pl.vx) > 150 && pl.skidT <= 0 && !aiming) { pl.skidT = 0.13; F.dust(pl.x + sign(pl.vx) * 4, pl.y, 3, { vx: sign(pl.vx) * 40 }); }
          pl.vx = approach(pl.vx, 0, (aiming ? 1400 : 2300) * dt);
        }
      } else {
        const ctl = pl.lockT > 0 ? 0.25 : 1;
        if (dir) pl.vx = approach(pl.vx, dir * maxV, 1700 * ctl * bR * dt);
        else pl.vx = approach(pl.vx, 0, 420 * dt);
      }
      if (dir && !aiming) pl.facing = dir;
    }
    pl.wall = 0;
    if (!pl.ground) { if (wallAt(pl, 1)) pl.wall = 1; else if (wallAt(pl, -1)) pl.wall = -1; }
    if (pl.jbuf > 0 && (pl.ground || pl.coyote > 0)) {
      pl.vy = -520 * bJ; pl.ground = false; pl.coyote = 0; pl.jbuf = 0; pl.jumpHeld = true;
      if (pl.rollT > 0) pl.rollT = 0;
      F.dust(pl.x, pl.y, 4, { spd: 30 });
      Q.S.play('jump');
    } else if (pl.jbuf > 0 && pl.wall && !pl.ground && pl.slashT <= 0) {
      pl.vy = -470 * bJ; pl.vx = -pl.wall * 235 * bR; pl.facing = -pl.wall; pl.lockT = 0.15; pl.jbuf = 0; pl.jumpHeld = true;
      F.dust(pl.x + pl.wall * 5, pl.y - 10, 5, { vx: -pl.wall * 30 });
      Q.S.play('jump');
    }
    if (pl.jumpHeld && !Q.held('jump') && pl.vy < 0) { pl.vy *= 0.45; pl.jumpHeld = false; }
    if (pl.vy >= 0) pl.jumpHeld = false;
    pl.sliding = false;
    if (!pl.ground) {
      let g = (pl.vy < 0 ? 1500 : 2300) * GRAVITY_SCALE;
      if (Q.held('jump') && Math.abs(pl.vy) < 80) g *= 0.55;
      pl.vy = Math.min(pl.vy + g * dt, 640);
      if (pl.wall && dir === pl.wall && pl.vy > 90) { pl.vy = 90; pl.sliding = true; if (Math.random() < dt * 20) F.dust(pl.x + pl.wall * 5, pl.y - 20, 1, { spd: 10, a: 0.25 }); }
    }
    const vyPrev = pl.vy;
    const r = L.move(pl, pl.vx * dt, pl.vy * dt, pl.dropT > 0);
    if (r.wallX && pl.rollT <= 0) pl.vx = 0;
    if (r.ceil) pl.vy = Math.max(pl.vy, 0);
    const was = pl.ground;
    pl.ground = pl.vy >= 0 && L.onGround(pl, pl.dropT > 0);
    if (pl.ground) {
      if (!was) {
        if (vyPrev > 300) { pl.landT = 0.11; F.dust(pl.x, pl.y, 6, { spd: 50 }); }
        Q.S.play('land', clamp(vyPrev / 600, 0.2, 1));
      }
      pl.vy = 0; pl.coyote = 0.1; pl.airT = 0;
      if (Math.abs(pl.vx) > 60) { pl.stepT -= dt * Math.abs(pl.vx) / 188; if (pl.stepT <= 0) { pl.stepT = 0.3; Q.S.play('step'); } }
    } else pl.airT += dt;
    if (pl.ammo >= 6) pl.ammoT = 0;
    else if (G.stop.phase !== 'active') {
      pl.ammoT += dt;
      if (pl.ammoT >= 1.5) { pl.ammoT -= 1.5; pl.ammo++; Q.S.play('reload'); G.hud.cyl(); }
    }
    PL.pose(pl, dt);
    PL.cloth(pl, dt);
  };

  PL.pose = function (pl, dt) {
    const P = C.P;
    let tgt;
    if (pl.dead) {
      tgt = C.copyPose(P.dead);
      tgt.rot = pl.pose.rot + (pl.ground ? Q.angDiff(pl.pose.rot, -1.35) * Math.min(1, dt * 10) : -dt * 9);
      tgt.rcy = -8;
    } else if (pl.slashT > 0) {
      const t = 1 - pl.slashT / 0.26;
      tgt = C.mixPose(P.slash0, P.slash1, Q.smooth(clamp(t * 2.4, 0, 1)));
    } else if (pl.rollT > 0) {
      tgt = C.copyPose(P.roll); tgt.rot = (1 - pl.rollT / 0.34) * Math.PI * 2; tgt.rcy = -8;
    } else if (!pl.ground) {
      if (pl.sliding) tgt = C.copyPose(P.wall);
      else tgt = C.mixPose(P.rise, P.fall, clamp((pl.vy + 160) / 320, 0, 1));
    } else if (pl.landT > 0) tgt = C.copyPose(P.land);
    else if (pl.skidT > 0) tgt = C.copyPose(P.skid);
    else if (Math.abs(pl.vx) > 18) {
      pl.phase += Math.abs(pl.vx) * dt * 0.056;
      tgt = C.mixPose(P.idle, C.runPose(pl.phase), clamp(Math.abs(pl.vx) / 140, 0, 1));
    } else {
      tgt = C.copyPose(P.idle);
      const b = Math.sin(pl.t * 2.3);
      tgt.hy += b * 0.25; tgt.aF1 += b * 0.03; tgt.aB1 -= b * 0.03; tgt.head += Math.sin(pl.t * 0.7) * 0.04;
    }
    if (!pl.dead && pl.slashT <= 0 && pl.rollT <= 0 && (pl.aiming || pl.aimHold > 0)) {
      const sh = pl.rig ? [pl.x + pl.facing * pl.rig.sh[0], pl.y + pl.rig.sh[1]] : [pl.x, pl.y - 21];
      let dx = Math.cos(pl.aimAng), dy = Math.sin(pl.aimAng);
      const point = pl.aiming && (pl.target ? Q.E.center(pl.target) : pl.aimPoint);
      if (point) { dx = point[0] - sh[0]; dy = point[1] - sh[1]; pl.aimAng = Math.atan2(dy, dx); }
      const ap = clamp(Math.atan2(dx * pl.facing, dy), 0.12, Math.PI - 0.12);
      tgt.aF1 = ap + pl.recoil * 0.45; tgt.aF2 = 0.06 + pl.recoil * 0.2; tgt.gun = ap + pl.recoil * 0.6;
      tgt.aB1 = ap * 0.35 - 0.4; tgt.aB2 = 0.9;
      tgt.head = clamp(-(ap - 1.57) * 0.35, -0.5, 0.45);
      tgt.tor += -(ap - 1.57) * 0.08 - pl.recoil * 0.06;
    }
    const rate = pl.rollT > 0 ? 60 : 30;
    C.dampPose(pl.pose, tgt, rate, dt);
    pl.pose.rcy = tgt.rcy; pl.pose.rcx = tgt.rcx;
    pl.rig = C.rig(pl.pose, C.PD);
  };

  function stepChain(pts, anchor, seg, dt, o) {
    if (!pts[0] || Math.hypot(pts[0].x - anchor[0], pts[0].y - anchor[1]) > 40) {
      for (let i = 0; i < pts.length; i++) pts[i] = { x: anchor[0] - o.f * i * seg * 0.5, y: anchor[1] + i * seg * 0.85, vx: 0, vy: 0 };
    }
    pts[0].x = anchor[0]; pts[0].y = anchor[1];
    const drag = Math.exp(-o.drag * dt);
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i];
      p.ox = p.x; p.oy = p.y;
      p.vx = p.vx * drag + (o.wx + Math.sin(o.t * 11 + i * 0.9) * o.flut) * dt;
      p.vy = p.vy * drag + (o.g + Math.cos(o.t * 8.3 + i * 1.3) * o.flut * 0.4) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    for (let it = 0; it < 4; it++) {
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-3, k = (d - seg) / d;
        if (i === 1) { b.x -= dx * k; b.y -= dy * k; }
        else { a.x += dx * k * 0.3; a.y += dy * k * 0.3; b.x -= dx * k * 0.7; b.y -= dy * k * 0.7; }
        if (o.behind) { const lx = (b.x - anchor[0]) * o.f; if (lx > o.behind) b.x = anchor[0] + o.f * o.behind; }
        if (b.y > o.floor) b.y = o.floor;
      }
    }
    for (let i = 1; i < pts.length; i++) { const p = pts[i]; p.vx = (p.x - p.ox) / dt; p.vy = (p.y - p.oy) / dt; }
  }
  PL.stepChain = stepChain;

  PL.cloth = function (pl, dt) {
    if (dt <= 0 || !pl.rig) return;
    const r = pl.rig, f = pl.facing;
    const nk = [pl.x + f * (r.neck[0] - 1.4), pl.y + r.neck[1] + 0.8];
    pl.cape = pl.cape || [];
    if (pl.cape.length === 0) for (let i = 0; i < 8; i++) pl.cape.push(null);
    const sp = Math.hypot(pl.vx, pl.vy);
    stepChain(pl.cape, nk, 2.6, dt, { f, drag: 3.2, wx: 0, g: 520, flut: 30 + sp * 0.5, t: pl.t, behind: 1.5, floor: pl.y - 0.5 });
    const ha = r.ha, hd = r.head;
    const tie = [hd[0] + Math.cos(ha) * -2.9 - Math.sin(ha) * -2.4, hd[1] + Math.sin(ha) * -2.9 + Math.cos(ha) * -2.4];
    pl.tail = pl.tail || [null, null, null, null];
    stepChain(pl.tail, [pl.x + f * tie[0], pl.y + tie[1]], 2.2, dt, { f, drag: 5, wx: 0, g: 380, flut: 14 + sp * 0.25, t: pl.t * 1.3, behind: 0.5, floor: pl.y - 4 });
    pl.capeW = pl.cape.map((p) => [p.x, p.y]);
    pl.tailW = pl.tail.map((p) => [p.x, p.y]);
  };

  PL.draw = function (pl, pb, o) {
    const fx = pl.x - Math.floor(pl.x), fy = pl.y - Math.floor(pl.y);
    pb.begin(40 + fx, 62 + fy, pl.facing);
    const save = [pl.cape, pl.tail];
    pl.cape = pl.capeW; pl.tail = pl.tailW;
    C.drawPlayer(pb, pl, { ...o, rim: 175 });
    pl.cape = save[0]; pl.tail = save[1];
    pb.toGfx(pl.gfx);
    pl.gfx.dx = Math.floor(pl.x) - 40; pl.gfx.dy = Math.floor(pl.y) - 62;
    return pl.gfx;
  };
})();
