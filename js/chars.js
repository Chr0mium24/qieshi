'use strict';
// 角色：骨骼姿势、程序化动画、逐像素绘制（主角 + 四类敌人）
(function () {
  const C = (Q.C = {});
  const { clamp, lerp } = Q;
  const polar = (l, a) => [Math.sin(a) * l, Math.cos(a) * l];
  const add = (p, q) => [p[0] + q[0], p[1] + q[1]];
  const sub = (p, q) => [p[0] - q[0], p[1] - q[1]];
  const sc = (p, k) => [p[0] * k, p[1] * k];
  const nrm = (p) => { const l = Math.hypot(p[0], p[1]) || 1; return [p[0] / l, p[1] / l]; };
  C.polar = polar;

  const KEYS = ['hx', 'hy', 'tor', 'head', 'aF1', 'aF2', 'aB1', 'aB2', 'lF1', 'lF2', 'lB1', 'lB2', 'gun', 'blade'];
  C.KEYS = KEYS;
  C.pose = (o) => { const p = { hx: 0, hy: 14, tor: 0, head: 0, aF1: 0, aF2: 0, aB1: 0, aB2: 0, lF1: 0, lF2: 0, lB1: 0, lB2: 0, gun: 1.5, blade: 1.5, rot: 0 }; return Object.assign(p, o); };
  C.mixPose = (a, b, t) => { const o = {}; for (const k of KEYS) o[k] = lerp(a[k], b[k], t); o.rot = b.rot; return o; };
  C.dampPose = (cur, tgt, rate, dt) => { const k = 1 - Math.exp(-rate * dt); for (const key of KEYS) cur[key] += (tgt[key] - cur[key]) * k; cur.rot = tgt.rot; };
  C.copyPose = (p) => Object.assign({}, p);

  C.rig = function (P, D) {
    const hip = [P.hx, -P.hy], td = [Math.sin(P.tor), -Math.cos(P.tor)];
    const chest = add(hip, sc(td, D.torso)), sh = add(hip, sc(td, D.torso - D.shDrop)), neck = add(hip, sc(td, D.torso + D.neck));
    const ha = P.tor + P.head, head = add(neck, [Math.sin(ha) * D.headR, -Math.cos(ha) * D.headR]);
    const eF = add(sh, polar(D.uarm, P.aF1)), hF = add(eF, polar(D.farm, P.aF1 + P.aF2));
    const eB = add(sh, polar(D.uarm, P.aB1)), hB = add(eB, polar(D.farm, P.aB1 + P.aB2));
    const kF = add(hip, polar(D.thigh, P.lF1)), fF = add(kF, polar(D.shin, P.lF1 + P.lF2));
    const kB = add(hip, polar(D.thigh, P.lB1)), fB = add(kB, polar(D.shin, P.lB1 + P.lB2));
    const r = { hip, chest, sh, neck, head, eF, hF, eB, hB, kF, fF, kB, fB, ha, ta: P.tor };
    if (P.rot) {
      const c = Math.cos(P.rot), s = Math.sin(P.rot), cx = P.rcx ?? 0, cy = P.rcy ?? -9;
      for (const k in r) {
        const v = r[k];
        if (!Array.isArray(v)) continue;
        const x = v[0] - cx, y = v[1] - cy;
        r[k] = [cx + x * c - y * s, cy + x * s + y * c];
      }
      r.ha += P.rot; r.ta += P.rot;
    }
    r.rot = P.rot || 0;
    return r;
  };
  // 头/躯干局部坐标系：前 fx、下 fy
  const H = (r, fx, fy) => [r.head[0] + Math.cos(r.ha) * fx - Math.sin(r.ha) * fy, r.head[1] + Math.sin(r.ha) * fx + Math.cos(r.ha) * fy];
  const T = (r, base, fx, fy) => [base[0] + Math.cos(r.ta) * fx - Math.sin(r.ta) * fy, base[1] + Math.sin(r.ta) * fx + Math.cos(r.ta) * fy];
  C.ik = function (s, t, a, b, bend) {
    const d0 = sub(t, s), d = clamp(Math.hypot(d0[0], d0[1]), 0.5, a + b - 0.05);
    const ang = Math.atan2(d0[1], d0[0]);
    const A = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
    const e = ang + bend * A;
    const el = [s[0] + Math.cos(e) * a, s[1] + Math.sin(e) * a];
    const hd = [s[0] + Math.cos(ang) * d, s[1] + Math.sin(ang) * d];
    return [el, hd];
  };

  function leg(pb, r, hip, k, f, m, mk, mb, z, pt, w = [2, 1.7, 1.7, 1.4]) {
    pb.cap(hip[0], hip[1], k[0], k[1], w[0], w[1], m, z, pt);
    pb.cap(k[0], k[1], f[0], f[1], w[2], w[3], m, z + 0.05, pt);
    const sd = nrm(sub(f, k)), fw = [sd[1], -sd[0]];
    const bs = w[4] || 1;
    pb.cap(f[0] - sd[0] * 1.8 * bs, f[1] - sd[1] * 1.8 * bs, f[0] + fw[0] * 2.4 * bs - sd[0] * 0.2, f[1] + fw[1] * 2.4 * bs - sd[1] * 0.2, 1.55 * bs, 1.2 * bs, mb, z + 0.1, pt + 1);
    if (mk) pb.ell(k[0] + fw[0] * 0.7, k[1] + fw[1] * 0.7, 1.45 * bs, 1.6 * bs, mk, z + 0.2, pt + 2);
  }
  function chain(pb, pts, ox, oy, f, radii, m, z, pt) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      pb.cap((a[0] - ox) * f, a[1] - oy, (b[0] - ox) * f, b[1] - oy, radii[Math.min(i, radii.length - 1)], radii[Math.min(i + 1, radii.length - 1)], m, z, pt);
    }
  }

  // ---------- 主角 ----------
  const CY = [70, 225, 255];
  const PM = {
    hair: Q.mat('#62c4ff', { s: 70 }), hairL: Q.mat('#9ee0ff', { s: 90 }), skin: Q.mat('#ecc4a8', { s: 20 }),
    suit: Q.mat('#1e2738', { s: 30 }), suitB: Q.mat('#141a26', { s: 20 }),
    armor: Q.mat('#74849a', { s: 150 }), armorB: Q.mat('#4a5566', { s: 110 }), armorD: Q.mat('#3a4454', { s: 100 }),
    cape: Q.mat('#232d3d', { s: 25 }), lining: Q.mat('#1a5a74', { s: 40, e: [10, 50, 64] }),
    belt: Q.mat('#2b2724', { s: 40 }), boot: Q.mat('#262b33', { s: 80 }),
    gun: Q.mat('#4a5262', { s: 170 }), gunL: Q.mat('#8792a4', { s: 200 }), grip: Q.mat('#2a2522', { s: 30 }),
    em: Q.mat('#bdf4ff', { s: 60, e: CY, flat: true }), eye: Q.mat('#e8fbff', { e: [90, 170, 200], flat: true }),
    glove: Q.mat('#1b1f26', { s: 40 }),
  };
  C.PD = { torso: 8.5, neck: 1.6, headR: 3.6, shDrop: 1.4, uarm: 5.2, farm: 4.8, thigh: 7, shin: 7.5 };
  C.P = {
    idle: C.pose({ hy: 14.3, tor: 0.04, head: -0.04, aF1: 0.35, aF2: 0.75, gun: 1.45, aB1: -0.12, aB2: 0.35, lF1: 0.16, lF2: -0.12, lB1: -0.14, lB2: -0.08 }),
    skid: C.pose({ hy: 11.5, tor: -0.3, head: 0.12, aF1: 0.9, aF2: 0.6, gun: 1.7, aB1: -0.9, aB2: 0.5, lF1: 0.85, lF2: -0.25, lB1: -0.35, lB2: -1.3 }),
    rise: C.pose({ hy: 15, tor: 0.12, head: -0.1, aF1: 0.7, aF2: 0.9, gun: 1.5, aB1: -1.9, aB2: 0.6, lF1: 1.1, lF2: -1.5, lB1: -0.25, lB2: -0.45 }),
    fall: C.pose({ hy: 15, tor: 0.02, head: 0.08, aF1: 1.2, aF2: 0.4, gun: 1.6, aB1: -1.3, aB2: 0.5, lF1: 0.4, lF2: -0.7, lB1: -0.15, lB2: -0.3 }),
    land: C.pose({ hy: 10.5, tor: 0.42, head: -0.22, aF1: 0.6, aF2: 1.0, gun: 1.3, aB1: -0.6, aB2: 0.7, lF1: 0.75, lF2: -1.45, lB1: -0.2, lB2: -1.2 }),
    roll: C.pose({ hy: 9, tor: 1.2, head: 0.6, aF1: 1.6, aF2: 1.4, gun: 2.4, aB1: 1.2, aB2: 1.6, lF1: 1.9, lF2: -2.5, lB1: 1.6, lB2: -2.3 }),
    wall: C.pose({ hy: 14, tor: -0.1, head: 0.05, aF1: 0.8, aF2: 0.7, gun: 1.5, aB1: -1.6, aB2: -0.3, lF1: 0.55, lF2: -0.95, lB1: -0.6, lB2: -0.45 }),
    slash0: C.pose({ hy: 12.5, tor: 0.15, head: -0.1, aF1: 2.7, aF2: 0.4, gun: 2.9, aB1: -0.8, aB2: 0.6, lF1: 0.7, lF2: -0.7, lB1: -0.55, lB2: -0.5 }),
    slash1: C.pose({ hy: 11, tor: 0.45, head: 0.1, aF1: 0.5, aF2: 0.1, gun: 0.8, aB1: -1.4, aB2: 0.4, lF1: 0.95, lF2: -0.6, lB1: -0.7, lB2: -0.35 }),
    dead: C.pose({ hy: 9, tor: -0.9, head: 0.6, aF1: -1.2, aF2: 0.3, gun: 0.5, aB1: -2.2, aB2: 0.4, lF1: 0.6, lF2: -0.2, lB1: 1.0, lB2: -0.6 }),
  };
  C.runPose = function (ph, out) {
    const s = Math.sin(ph), c = Math.cos(ph);
    const kb = (x) => -(0.25 + 1.45 * Math.pow(Math.max(0, x), 1.4));
    return Object.assign(out || C.pose(), {
      hx: 0.6, hy: 13.1 + 0.9 * Math.abs(s), tor: 0.3 + 0.04 * Math.sin(ph * 2), head: -0.22,
      lF1: 0.95 * s + 0.1, lF2: kb(c), lB1: -0.95 * s + 0.1, lB2: kb(-c),
      aB1: 0.9 * s + 0.1, aB2: 1.35, aF1: -0.5 * s + 0.3, aF2: 1.15, gun: 1.25, blade: 1.2, rot: 0,
    });
  };
  C.walkPose = function (ph, amp, out) {
    const s = Math.sin(ph), c = Math.cos(ph);
    return Object.assign(out || C.pose(), {
      hx: 0, hy: 14 + 0.5 * Math.abs(c) * amp, tor: 0.06, head: -0.04,
      lF1: 0.55 * amp * s, lF2: -(0.12 + 0.8 * amp * Math.pow(Math.max(0, c), 1.5)), lB1: -0.55 * amp * s, lB2: -(0.12 + 0.8 * amp * Math.pow(Math.max(0, -c), 1.5)),
      aB1: 0.4 * amp * s, aB2: 0.4, aF1: -0.4 * amp * s, aF2: 0.4, rot: 0,
    });
  };

  C.drawPlayer = function (pb, pl, o = {}) {
    const r = pl.rig, f = pl.facing, ox = pl.x, oy = pl.y, M = PM;
    // 披风（世界坐标链 → 局部）
    const cp = pl.cape;
    if (cp) {
      const rad = [1.7, 2.3, 2.7, 3.0, 3.1, 3.0, 2.6, 2.0];
      chain(pb, cp.map((p) => [p[0], p[1] + 1.2]), ox, oy, f, rad.map((v) => v * 0.9), M.lining, 0.9, 1);
      chain(pb, cp, ox, oy, f, rad, M.cape, 1, 2);
      const a = cp[cp.length - 2], b = cp[cp.length - 1], d = nrm([b[0] - a[0], b[1] - a[1]]);
      for (const s of [-0.5, 0.45]) {
        const dd = [d[0] * Math.cos(s) - d[1] * Math.sin(s), d[0] * Math.sin(s) + d[1] * Math.cos(s)];
        pb.cap((b[0] - ox) * f, b[1] - oy, (b[0] + dd[0] * 3 - ox) * f, b[1] + dd[1] * 3 - oy, 1.3, 0.6, M.cape, 1.05, 2);
      }
    }
    if (pl.tail) chain(pb, pl.tail, ox, oy, f, [1.7, 1.5, 1.2, 0.8], M.hair, 2, 3);
    // 后臂
    pb.cap(r.sh[0] - 0.6, r.sh[1] + 0.3, r.eB[0], r.eB[1], 1.35, 1.2, M.suitB, 3, 4);
    pb.cap(r.eB[0], r.eB[1], r.hB[0], r.hB[1], 1.35, 1.2, M.armorB, 3.1, 4);
    pb.dot(r.hB[0], r.hB[1], M.glove, 3.2, 4);
    // 后腿
    leg(pb, r, r.hip, r.kB, r.fB, M.suitB, M.armorB, M.boot, 4, 5, [1.9, 1.6, 1.6, 1.3]);
    // 躯干
    pb.cap(r.hip[0], r.hip[1], r.chest[0], r.chest[1], 3.0, 3.5, M.suit, 6, 8);
    const cpl = T(r, r.chest, 0.9, 1.7);
    pb.ell(cpl[0], cpl[1], 2.8, 2.6, M.armor, 6.4, 9, r.ta);
    const s0 = T(r, r.chest, 0.6, 0.3), s1 = T(r, r.chest, 2.4, 2.6);
    pb.line(s0[0], s0[1], s1[0], s1[1], M.em, 6.6, 9);
    const b0 = T(r, r.hip, -2.6, -0.5), b1 = T(r, r.hip, 2.7, -0.5);
    pb.cap(b0[0], b0[1], b1[0], b1[1], 0.8, 0.8, M.belt, 6.5, 10);
    const sway = clamp(-pl.vx * 0.006, -1.5, 1.5);
    const t0 = T(r, r.hip, -1.6, 0.2), t1 = T(r, r.hip, -2.9 + sway, 4.6);
    pb.cap(t0[0], t0[1], t1[0], t1[1], 1.2, 1.6, M.armorD, 6.3, 10);
    // 前腿
    leg(pb, r, r.hip, r.kF, r.fF, M.suit, M.armor, M.boot, 7, 11);
    const f0 = T(r, r.hip, 1.8, 0.2), f1 = T(r, r.hip, 2.8, 3.9);
    pb.cap(f0[0], f0[1], f1[0], f1[1], 1.1, 1.3, M.armorD, 7.4, 14);
    // 头
    pb.ell(r.head[0], r.head[1], 3.3, 3.7, M.skin, 8, 15, r.ha);
    let p = H(r, -0.5, -1.5); pb.ell(p[0], p[1], 3.9, 2.7, M.hair, 8.6, 16, r.ha);
    p = H(r, -1.7, 0.2); pb.ell(p[0], p[1], 2.4, 3.5, M.hair, 8.5, 16, r.ha);
    let q; p = H(r, 1.2, -2.6); q = H(r, 3.4, -0.5); pb.cap(p[0], p[1], q[0], q[1], 1.05, 0.7, M.hairL, 8.7, 16);
    p = H(r, 0.2, -0.8); q = H(r, 0.7, 3.2); pb.cap(p[0], p[1], q[0], q[1], 0.8, 0.55, M.hair, 8.7, 16);
    p = H(r, 2.0, 0.4); pb.dot(p[0], p[1], M.eye, 8.8, 17);
    p = H(r, -0.4, 1.1); pb.dot(p[0], p[1], M.em, 8.9, 17);
    // 前臂 + 枪
    pb.cap(r.sh[0], r.sh[1], r.eF[0], r.eF[1], 1.45, 1.3, M.suit, 9, 18);
    pb.cap(r.eF[0], r.eF[1], r.hF[0], r.hF[1], 1.55, 1.3, M.armor, 9.1, 19);
    p = T(r, r.sh, 0.2, -0.2); pb.ell(p[0], p[1], 2.4, 1.9, M.armor, 9.3, 20, r.ta + 0.3);
    p = T(r, r.sh, 1.6, 0.4); pb.dot(p[0], p[1], M.em, 9.4, 20);
    const ga = pl.pose.gun + (r.rot || 0), u = polar(1, ga), v = polar(1, ga - Math.PI / 2), h = r.hF;
    const G = (a, b) => [h[0] + u[0] * a - v[0] * b, h[1] + u[1] * a - v[1] * b];
    let A0 = G(0, 1.0), A1 = G(2.6, 1.0); pb.cap(A0[0], A0[1], A1[0], A1[1], 1.1, 1.0, M.gun, 9.5, 21);
    A0 = G(1.5, 1.4); pb.ell(A0[0], A0[1], 1.5, 1.25, M.gunL, 9.6, 22, Math.atan2(u[1], u[0]));
    A0 = G(2.4, 1.6); A1 = G(7.6, 1.6); pb.cap(A0[0], A0[1], A1[0], A1[1], 0.8, 0.7, M.gun, 9.55, 21);
    A0 = G(3.0, 2.2); A1 = G(7.2, 2.2); pb.line(A0[0], A0[1], A1[0], A1[1], M.em, 9.58, 21);
    A0 = G(0, 0); A1 = G(-0.9, -2.0); pb.cap(A0[0], A0[1], A1[0], A1[1], 0.95, 0.85, M.grip, 9.45, 23);
    pb.dot(h[0], h[1], M.glove, 9.7, 24);
    const mz = G(8.4, 1.6);
    pl.muzzle = [ox + f * mz[0], oy + mz[1]];
    pl.headW = [ox + f * r.head[0], oy + r.head[1]];
    pb.finalize(o);
  };

  // ---------- 敌人 ----------
  const RED = [255, 50, 40], MAG = [255, 50, 190], ORG = [255, 120, 40];
  const EM = {
    trooper: {
      suit: Q.mat('#24272e'), suitB: Q.mat('#181a1f'), armor: Q.mat('#545a63', { s: 120 }), armorB: Q.mat('#3a3f46', { s: 90 }),
      helm: Q.mat('#41474f', { s: 140 }), visor: Q.mat('#ff9080', { e: RED, flat: true }), gun: Q.mat('#2d3137', { s: 150 }), gunD: Q.mat('#1c1e22', { s: 60 }),
      em: Q.mat('#ff8070', { e: RED, flat: true }), boot: Q.mat('#1d1f24', { s: 60 }),
    },
    brute: {
      ch: Q.mat('#5d5853', { s: 130 }), chD: Q.mat('#3e3a37', { s: 100 }), dark: Q.mat('#25231f', { s: 60 }), haz: Q.mat('#a07a2c', { s: 60 }),
      core: Q.mat('#ffb070', { e: ORG, flat: true }), eye: Q.mat('#ff9080', { e: RED, flat: true }), pipe: Q.mat('#6b6660', { s: 160 }),
    },
    dasher: {
      body: Q.mat('#2a2632'), bodyB: Q.mat('#1c1922'), armor: Q.mat('#58536a', { s: 120 }), mask: Q.mat('#d8d3c8', { s: 60 }),
      eye: Q.mat('#ff90a0', { e: [255, 40, 70], flat: true }), scarf: Q.mat('#b0283a', { s: 30 }), blade: Q.mat('#c8d0dc', { s: 255 }),
      edge: Q.mat('#ffd0d8', { e: [255, 50, 90], flat: true }), boot: Q.mat('#1a1820', { s: 60 }),
    },
    sniper: {
      coat: Q.mat('#2e3342'), coatD: Q.mat('#1f2330'), hood: Q.mat('#272b38'), face: Q.mat('#3b3434'),
      gog: Q.mat('#ff90e0', { e: MAG, flat: true }), gun: Q.mat('#3b404c', { s: 160 }), gunD: Q.mat('#22252c', { s: 60 }),
      boot: Q.mat('#1c1e24', { s: 60 }), armor: Q.mat('#4e5462', { s: 110 }),
    },
  };
  C.ED = {
    trooper: { torso: 8, neck: 1.4, headR: 3.2, shDrop: 1.2, uarm: 4.8, farm: 4.4, thigh: 6.8, shin: 7.2 },
    brute: { torso: 13, neck: 0.4, headR: 2.4, shDrop: 2.6, uarm: 7, farm: 7.5, thigh: 8.5, shin: 8.5 },
    dasher: { torso: 7.5, neck: 1.8, headR: 3, shDrop: 1, uarm: 5, farm: 5, thigh: 7.5, shin: 8 },
    sniper: { torso: 8.2, neck: 1.4, headR: 3.2, shDrop: 1.2, uarm: 4.8, farm: 4.6, thigh: 7, shin: 7.4 },
  };

  function rifle(pb, r, e, M, len, kind) {
    const anc = T(r, r.chest, 1.0, 1.2), a = e.aimL + (r.rot || 0), u = polar(1, a), v = polar(1, a - Math.PI / 2);
    const G = (x, y) => [anc[0] + u[0] * x + v[0] * y, anc[1] + u[1] * x + v[1] * y];
    let p, q;
    if (kind === 'rail') {
      p = G(-3, 0.4); q = G(10, 0); pb.cap(p[0], p[1], q[0], q[1], 1.4, 1.2, M.gun, 9.4, 30);
      p = G(10, -0.2); q = G(len, -0.2); pb.cap(p[0], p[1], q[0], q[1], 0.85, 0.8, M.gun, 9.4, 30);
      p = G(2.5, -2.3); q = G(7, -2.3); pb.cap(p[0], p[1], q[0], q[1], 0.9, 0.9, M.gunD, 9.5, 31);
      const ch = e.charge || 0, ce = [MAG[0] * (0.25 + ch), MAG[1] * (0.25 + ch), MAG[2] * (0.25 + ch)];
      const cm = Q.mat('#ff90e0', { e: ce, flat: true });
      for (const k of [12, 14.6, 17.2]) { p = G(k, -0.2); pb.ell(p[0], p[1], 1.25, 1.25, cm, 9.6, 32); }
    } else {
      p = G(-2.5, 0.6); q = G(0.5, 0); pb.cap(p[0], p[1], q[0], q[1], 1.2, 1.0, M.gun, 9.4, 30);
      p = G(0.5, -0.2); q = G(8, -0.2); pb.cap(p[0], p[1], q[0], q[1], 1.35, 1.2, M.gun, 9.4, 30);
      p = G(8, -0.4); q = G(len, -0.4); pb.cap(p[0], p[1], q[0], q[1], 0.7, 0.6, M.gun, 9.4, 30);
      p = G(4.5, 0.9); q = G(5.3, 3.5); pb.cap(p[0], p[1], q[0], q[1], 0.9, 0.8, M.gunD, 9.3, 31);
      p = G(1.5, -1.3); q = G(7, -1.3); pb.line(p[0], p[1], q[0], q[1], M.em, 9.5, 31);
    }
    const mz = G(len + 0.5, -0.3);
    e.muzzle = [e.x + e.facing * mz[0], e.y + mz[1]];
    // 双臂 IK
    const grip = G(2.2, 1.6), fore = G(kind === 'rail' ? 7.5 : 6.8, 1.2), D = C.ED[e.type];
    let [el, hd] = C.ik(r.sh, fore, D.uarm, D.farm, -1);
    pb.cap(r.sh[0] - 0.5, r.sh[1], el[0], el[1], 1.3, 1.2, M.suitB || M.coatD, 3, 33); pb.cap(el[0], el[1], hd[0], hd[1], 1.25, 1.15, M.armorB || M.coatD, 3.1, 33);
    [el, hd] = C.ik(r.sh, grip, D.uarm, D.farm, -1);
    pb.cap(r.sh[0], r.sh[1], el[0], el[1], 1.4, 1.3, M.suit || M.coat, 9.2, 34); pb.cap(el[0], el[1], hd[0], hd[1], 1.35, 1.2, M.armor, 9.25, 34);
  }

  C.drawEnemy = function (pb, e, o) {
    const r = e.rig, M = EM[e.type];
    if (e.type === 'trooper') {
      leg(pb, r, r.hip, r.kB, r.fB, M.suitB, M.armorB, M.boot, 4, 5);
      let p = T(r, r.chest, -3.4, -0.6), q = T(r, r.chest, -3.7, 4.2);
      pb.cap(p[0], p[1], q[0], q[1], 1.9, 1.9, M.gun, 5.5, 7);
      pb.cap(r.hip[0], r.hip[1], r.chest[0], r.chest[1], 3.2, 3.8, M.suit, 6, 8);
      p = T(r, r.chest, 0.4, 1.8); pb.ell(p[0], p[1], 3.4, 3.2, M.armor, 6.5, 9, r.ta);
      leg(pb, r, r.hip, r.kF, r.fF, M.suit, M.armor, M.boot, 7, 11);
      pb.ell(r.head[0], r.head[1], 3.0, 3.3, M.suitB, 8, 15, r.ha);
      p = H(r, -0.2, -0.7); pb.ell(p[0], p[1], 3.9, 3.5, M.helm, 8.6, 16, r.ha);
      p = H(r, 1.1, 0.2); q = H(r, 3.7, 0.5); pb.cap(p[0], p[1], q[0], q[1], 0.8, 0.7, M.visor, 8.9, 17);
      p = H(r, 1.8, 2.3); pb.ell(p[0], p[1], 1.6, 1.0, M.armorB, 8.5, 18, r.ha);
      p = T(r, r.sh, 0, -0.4); pb.ell(p[0], p[1], 2.3, 1.8, M.armor, 9.6, 20, r.ta + 0.3);
      rifle(pb, r, e, M, 13, 'rifle');
    } else if (e.type === 'brute') {
      const k = e.glow || 0;
      leg(pb, r, r.hip, r.kB, r.fB, M.chD, M.dark, M.dark, 4, 5, [3.4, 3.0, 3.0, 3.4, 1.6]);
      pb.cap(r.sh[0] - 1, r.sh[1], r.eB[0], r.eB[1], 2.8, 2.6, M.chD, 3, 4); pb.cap(r.eB[0], r.eB[1], r.hB[0], r.hB[1], 3.2, 4.0, M.chD, 3.1, 4);
      pb.ell(r.hB[0], r.hB[1], 3.8, 3.8, M.dark, 3.2, 4);
      let p = T(r, r.chest, -6.5, 0), q = T(r, r.chest, -10.5, -3.5);
      pb.cap(p[0], p[1], q[0], q[1], 1.3, 1.1, M.pipe, 5.5, 6); p = T(r, r.chest, -6.5, 3); q = T(r, r.chest, -10, 0.5); pb.cap(p[0], p[1], q[0], q[1], 1.2, 1.0, M.pipe, 5.5, 6);
      p = T(r, r.hip, 0.5, -7); pb.ell(p[0], p[1], 8.5, 9.6, M.ch, 6, 8, r.ta);
      p = T(r, r.hip, 2.2, -3.5); pb.ell(p[0], p[1], 6, 4.6, M.chD, 6.3, 9, r.ta);
      for (let i = -2; i <= 2; i++) { p = T(r, r.hip, 2.2 + i * 2.2, -1.2); pb.dot(p[0], p[1], M.haz, 6.5, 9); }
      const cm = Q.mat('#ffd0a0', { e: [ORG[0] * (0.5 + k * 1.2), ORG[1] * (0.5 + k * 1.2), ORG[2] * (0.5 + k)], flat: true });
      p = T(r, r.chest, 4.4, 3.2); pb.ell(p[0], p[1], 2.3, 2.3, cm, 6.8, 10);
      leg(pb, r, r.hip, r.kF, r.fF, M.ch, M.chD, M.dark, 7, 11, [3.6, 3.2, 3.2, 3.6, 1.7]);
      p = H(r, 1.2, 1.2); pb.ell(p[0], p[1], 3.3, 2.8, M.chD, 8, 15, r.ha);
      p = H(r, 2.4, 0.9); q = H(r, 4.3, 1.0); pb.cap(p[0], p[1], q[0], q[1], 0.75, 0.6, M.eye, 8.4, 16);
      p = T(r, r.sh, 0.5, -1.2); pb.ell(p[0], p[1], 5.2, 4.2, M.ch, 9.4, 20, r.ta + 0.2);
      pb.cap(r.sh[0], r.sh[1], r.eF[0], r.eF[1], 3.0, 2.8, M.ch, 9, 18);
      pb.cap(r.eF[0], r.eF[1], r.hF[0], r.hF[1], 3.4, 4.5, M.ch, 9.1, 19);
      const d = nrm(sub(r.hF, r.eF));
      for (let i = 0; i < 3; i++) { p = [r.eF[0] + d[0] * (2 + i * 2) - d[1] * 2.6, r.eF[1] + d[1] * (2 + i * 2) + d[0] * 2.6]; pb.dot(p[0], p[1], M.haz, 9.2, 19); }
      pb.ell(r.hF[0] + d[0], r.hF[1] + d[1], 4.6, 4.3, M.dark, 9.3, 21);
      e.fistW = [e.x + e.facing * r.hF[0], e.y + r.hF[1]];
    } else if (e.type === 'dasher') {
      if (e.scarf) chain(pb, e.scarf, e.x, e.y, e.facing, [1.4, 1.3, 1.1, 0.9, 0.7], M.scarf, 1.5, 2);
      pb.cap(r.sh[0], r.sh[1], r.eB[0], r.eB[1], 1.2, 1.1, M.bodyB, 3, 4); pb.cap(r.eB[0], r.eB[1], r.hB[0], r.hB[1], 1.2, 1.1, M.bodyB, 3.1, 4);
      leg(pb, r, r.hip, r.kB, r.fB, M.bodyB, null, M.boot, 4, 5, [1.7, 1.4, 1.4, 1.1]);
      pb.cap(r.hip[0], r.hip[1], r.chest[0], r.chest[1], 2.4, 3.1, M.body, 6, 8);
      let p = T(r, r.chest, 0.6, 1.2); pb.ell(p[0], p[1], 2.4, 2.2, M.armor, 6.4, 9, r.ta);
      leg(pb, r, r.hip, r.kF, r.fF, M.body, M.armor, M.boot, 7, 11, [1.8, 1.5, 1.5, 1.2]);
      p = T(r, r.neck, 0.2, 0.6); pb.ell(p[0], p[1], 2.5, 1.4, M.scarf, 8.1, 14, r.ta);
      pb.ell(r.head[0], r.head[1], 3.0, 3.4, M.mask, 8, 15, r.ha);
      p = H(r, -1.3, -0.6); pb.ell(p[0], p[1], 2.4, 3.1, M.body, 8.3, 16, r.ha);
      p = H(r, 1.2, 0.0); let q = H(r, 3.2, 0.25); pb.cap(p[0], p[1], q[0], q[1], 0.6, 0.5, M.eye, 8.8, 17);
      pb.cap(r.sh[0], r.sh[1], r.eF[0], r.eF[1], 1.3, 1.2, M.body, 9, 18); pb.cap(r.eF[0], r.eF[1], r.hF[0], r.hF[1], 1.35, 1.2, M.armor, 9.1, 19);
      const ba = e.pose.blade + (r.rot || 0), bd = polar(1, ba), bv = polar(1, ba - Math.PI / 2);
      pb.cap(r.hF[0], r.hF[1], r.hF[0] + bd[0] * 13, r.hF[1] + bd[1] * 13, 0.95, 0.45, M.blade, 9.6, 22);
      pb.line(r.hF[0] + bd[0] * 2 - bv[0] * 0.7, r.hF[1] + bd[1] * 2 - bv[1] * 0.7, r.hF[0] + bd[0] * 12 - bv[0] * 0.3, r.hF[1] + bd[1] * 12 - bv[1] * 0.3, M.edge, 9.7, 22);
      e.bladeW = [e.x + e.facing * (r.hF[0] + bd[0] * 12), e.y + r.hF[1] + bd[1] * 12];
    } else if (e.type === 'sniper') {
      leg(pb, r, r.hip, r.kB, r.fB, M.coatD, null, M.boot, 4, 5);
      const sw = Math.sin(e.anim * 2.1) * 0.6 + clamp(-e.vx * 0.01, -2, 2);
      let p = T(r, r.hip, -1.4, -0.5), q = T(r, r.hip, -3.8 + sw, 9.5);
      pb.cap(p[0], p[1], q[0], q[1], 2.3, 1.7, M.coatD, 5, 6);
      pb.cap(r.hip[0], r.hip[1], r.chest[0], r.chest[1], 3.3, 3.7, M.coat, 6, 8);
      p = T(r, r.chest, 0.7, 1.6); pb.ell(p[0], p[1], 2.6, 2.4, M.armor, 6.4, 9, r.ta);
      leg(pb, r, r.hip, r.kF, r.fF, M.coat, null, M.boot, 7, 11);
      p = T(r, r.hip, 1.4, -0.3); q = T(r, r.hip, 2.6 + sw * 0.4, 8.6);
      pb.cap(p[0], p[1], q[0], q[1], 2.0, 1.5, M.coat, 7.5, 13);
      p = H(r, -0.6, -0.4); pb.ell(p[0], p[1], 3.9, 3.9, M.hood, 8.6, 16, r.ha);
      p = H(r, 1.5, 0.9); pb.ell(p[0], p[1], 2.0, 2.3, M.face, 8.7, 17, r.ha);
      p = H(r, 1.4, -0.1); q = H(r, 3.6, 0.0); pb.cap(p[0], p[1], q[0], q[1], 0.95, 0.85, M.gog, 8.9, 18);
      rifle(pb, r, e, M, 19, 'rail');
    }
    pb.finalize(o);
  };
})();
