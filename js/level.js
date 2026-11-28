'use strict';
// 测试房间：瓦片地图、碰撞、射线、灯光与机关布置
(function () {
  const { TS, MW, MH } = Q;
  const L = (Q.L = { map: new Uint8Array(MW * MH) });
  const S = 1, O = 2, C = 3;
  L.T = { S, O, C };
  const fill = (x0, y0, x1, y1, v) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) L.map[y * MW + x] = v; };

  L.build = function () {
    L.map.fill(0);
    fill(0, 0, MW - 1, 1, S); fill(0, 0, 1, MH - 1, S); fill(MW - 2, 0, MW - 1, MH - 1, S); fill(0, 37, MW - 1, MH - 1, S);
    fill(37, 13, 42, 29, S); // 中央承重塔
    // 第一层 y=32
    [[5, 15], [21, 33], [46, 58], [64, 74]].forEach(([a, b]) => fill(a, 32, b, 32, O));
    // 第二层 y=27
    fill(2, 27, 9, 28, S); fill(15, 27, 27, 27, O); fill(52, 27, 63, 27, O); fill(70, 27, 77, 28, S);
    // 第三层 y=22
    [[8, 20], [27, 36], [43, 52], [59, 71]].forEach(([a, b]) => fill(a, 22, b, 22, O));
    // 第四层 y=17（两侧狙击台）
    fill(2, 17, 11, 18, S); fill(17, 17, 29, 17, O); fill(50, 17, 62, 17, O); fill(68, 17, 77, 18, S);
    // 第五层 y=12
    [[5, 12], [24, 34], [45, 55], [67, 74]].forEach(([a, b]) => fill(a, 12, b, 12, O));
    // 货箱
    fill(13, 35, 14, 36, C); fill(29, 36, 29, 36, C); fill(55, 35, 56, 36, C); fill(55, 34, 55, 34, C);
    fill(72, 36, 72, 36, C); fill(24, 31, 24, 31, C); fill(60, 26, 60, 26, C);
  };

  L.at = (tx, ty) => (tx < 0 || ty < 0 || tx >= MW || ty >= MH ? S : L.map[ty * MW + tx]);
  L.solid = (tx, ty) => { const v = L.at(tx, ty); return v === S || v === C; };
  L.solidPx = (x, y) => L.solid(Math.floor(x / TS), Math.floor(y / TS));
  L.groundAt = (tx, ty) => { const v = L.at(tx, ty); return v !== 0; };

  // 盒子移动：o = {x(中心), y(脚底), hw, h, vx, vy}
  L.move = function (o, dx, dy, drop = false) {
    const res = { wallX: 0, land: false, ceil: false };
    if (dx) {
      o.x += dx;
      const top = o.y - o.h + 0.01, bot = o.y - 0.01;
      const ty0 = Math.floor(top / TS), ty1 = Math.floor(bot / TS);
      if (dx > 0) {
        const tx = Math.floor((o.x + o.hw) / TS);
        for (let ty = ty0; ty <= ty1; ty++) if (L.solid(tx, ty)) { o.x = tx * TS - o.hw - 0.001; res.wallX = 1; break; }
      } else {
        const tx = Math.floor((o.x - o.hw) / TS);
        for (let ty = ty0; ty <= ty1; ty++) if (L.solid(tx, ty)) { o.x = (tx + 1) * TS + o.hw + 0.001; res.wallX = -1; break; }
      }
    }
    if (dy) {
      const prev = o.y;
      o.y += dy;
      const tx0 = Math.floor((o.x - o.hw + 0.01) / TS), tx1 = Math.floor((o.x + o.hw - 0.01) / TS);
      if (dy > 0) {
        const ty = Math.floor(o.y / TS), top = ty * TS;
        for (let tx = tx0; tx <= tx1; tx++) {
          const v = L.at(tx, ty);
          if (v === S || v === C || (v === O && !drop && prev <= top + 0.01)) {
            o.y = top; res.land = true; break;
          }
        }
      } else {
        const ty = Math.floor((o.y - o.h) / TS);
        for (let tx = tx0; tx <= tx1; tx++) if (L.solid(tx, ty)) { o.y = (ty + 1) * TS + o.h + 0.001; res.ceil = true; break; }
      }
    }
    return res;
  };
  L.onGround = (o, drop = false) => {
    const ty = Math.floor((o.y + 0.5) / TS);
    const tx0 = Math.floor((o.x - o.hw + 0.01) / TS), tx1 = Math.floor((o.x + o.hw - 0.01) / TS);
    for (let tx = tx0; tx <= tx1; tx++) {
      const v = L.at(tx, ty);
      if (v === S || v === C) return true;
      if (v === O && !drop && Math.abs(o.y - ty * TS) < 0.6) return true;
    }
    return false;
  };
  L.boxFree = (x, y, hw, h) => {
    const tx0 = Math.floor((x - hw) / TS), tx1 = Math.floor((x + hw) / TS), ty0 = Math.floor((y - h) / TS), ty1 = Math.floor((y - 0.01) / TS);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) if (L.solid(tx, ty)) return false;
    return true;
  };

  // DDA 射线：返回第一个实心瓦片交点 {x,y,t,nx,ny} 或 null
  L.ray = function (x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0;
    let tx = Math.floor(x0 / TS), ty = Math.floor(y0 / TS);
    if (L.solid(tx, ty)) return { x: x0, y: y0, t: 0, nx: 0, ny: 0 };
    const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
    const tdx = dx !== 0 ? Math.abs(TS / dx) : Infinity, tdy = dy !== 0 ? Math.abs(TS / dy) : Infinity;
    let tmx = dx !== 0 ? (dx > 0 ? ((tx + 1) * TS - x0) / dx : (tx * TS - x0) / dx) : Infinity;
    let tmy = dy !== 0 ? (dy > 0 ? ((ty + 1) * TS - y0) / dy : (ty * TS - y0) / dy) : Infinity;
    for (let k = 0; k < 400; k++) {
      let t, nx = 0, ny = 0;
      if (tmx < tmy) { t = tmx; tx += sx; tmx += tdx; nx = -sx; }
      else { t = tmy; ty += sy; tmy += tdy; ny = -sy; }
      if (t > 1) return null;
      if (L.solid(tx, ty)) return { x: x0 + dx * t, y: y0 + dy * t, t, nx, ny };
    }
    return null;
  };
  L.los = (x0, y0, x1, y1) => !L.ray(x0, y0, x1, y1);

  // 线段与 AABB 相交，返回 t 或 null
  L.segBox = function (x0, y0, x1, y1, bx0, by0, bx1, by1) {
    const dx = x1 - x0, dy = y1 - y0;
    let tmin = 0, tmax = 1;
    if (Math.abs(dx) < 1e-9) { if (x0 < bx0 || x0 > bx1) return null; }
    else { let a = (bx0 - x0) / dx, b = (bx1 - x0) / dx; if (a > b) [a, b] = [b, a]; tmin = Math.max(tmin, a); tmax = Math.min(tmax, b); if (tmin > tmax) return null; }
    if (Math.abs(dy) < 1e-9) { if (y0 < by0 || y0 > by1) return null; }
    else { let a = (by0 - y0) / dy, b = (by1 - y0) / dy; if (a > b) [a, b] = [b, a]; tmin = Math.max(tmin, a); tmax = Math.min(tmax, b); if (tmin > tmax) return null; }
    return tmin;
  };

  // 巡逻边界（站立面所在格行 ty，从 tx 向两侧扫）
  L.bounds = function (x, y, hw) {
    const ty = Math.round(y / TS), tx = Math.floor(x / TS);
    const ok = (t) => !L.solid(t, ty - 1) && !L.solid(t, ty - 2) && L.groundAt(t, ty);
    let a = tx, b = tx;
    while (a - 1 > 0 && ok(a - 1)) a--;
    while (b + 1 < MW - 1 && ok(b + 1)) b++;
    return [a * TS + hw + 1, (b + 1) * TS - hw - 1];
  };

  // ---------- 布置 ----------
  L.spawn = { x: 3 * TS + 8, y: 37 * TS };
  L.enemies = [
    ['trooper', 24, 37], ['brute', 46, 37], ['dasher', 66, 37],
    ['trooper', 28, 32], ['dasher', 52, 32],
    ['trooper', 20, 27], ['trooper', 74, 27],
    ['brute', 65, 22],
    ['sniper', 5, 17, 1], ['sniper', 74, 17, -1], ['trooper', 56, 17],
    ['dasher', 50, 12],
  ].map(([type, tx, ty, f]) => ({ type, x: tx * TS + 8, y: ty * TS, f: f || (tx < 40 ? 1 : -1) }));

  const W = [0.82, 0.9, 1.0], AMB = [1.0, 0.56, 0.16], RED = [1.0, 0.16, 0.12], CY = [0.25, 0.9, 1.0], MG = [1.0, 0.25, 0.75];
  // kind: lamp 吊灯(下照聚光) / fluor 日光灯(闪烁) / beacon 旋转警示灯 / pulse 红色告警 / neon 霓虹 / win 窗外月光
  L.lights = [
    { kind: 'lamp', x: 216, y: 54, z: 22, col: W, i: 1.25, r: 270, dir: [0, 1], cone: [0.78, 0.42], sh: 1 },
    { kind: 'lamp', x: 1064, y: 54, z: 22, col: W, i: 1.25, r: 270, dir: [0, 1], cone: [0.78, 0.42], sh: 1 },
    { kind: 'lamp', x: 504, y: 230, z: 20, col: W, i: 1.05, r: 220, dir: [0, 1], cone: [0.75, 0.4], sh: 1 },
    { kind: 'lamp', x: 776, y: 230, z: 20, col: W, i: 1.05, r: 220, dir: [0, 1], cone: [0.75, 0.4], sh: 1 },
    { kind: 'fluor', x: 120, y: 372, z: 16, col: [0.75, 0.92, 1.0], i: 0.95, r: 170, sh: 1, seed: 1, bad: 0 },
    { kind: 'fluor', x: 344, y: 456, z: 16, col: [0.75, 0.92, 1.0], i: 0.95, r: 170, sh: 1, seed: 2, bad: 1 },
    { kind: 'fluor', x: 264, y: 196, z: 16, col: [0.75, 0.92, 1.0], i: 0.85, r: 160, sh: 1, seed: 3, bad: 0 },
    { kind: 'fluor', x: 936, y: 372, z: 16, col: [0.75, 0.92, 1.0], i: 0.95, r: 170, sh: 1, seed: 4, bad: 0 },
    { kind: 'fluor', x: 1176, y: 318, z: 16, col: [0.75, 0.92, 1.0], i: 0.9, r: 170, sh: 1, seed: 5, bad: 1 },
    { kind: 'fluor', x: 1016, y: 196, z: 16, col: [0.75, 0.92, 1.0], i: 0.85, r: 160, sh: 1, seed: 6, bad: 0 },
    { kind: 'fluor', x: 600, y: 556, z: 16, col: [0.75, 0.92, 1.0], i: 0.9, r: 180, sh: 1, seed: 7, bad: 0 },
    { kind: 'beacon', x: 640, y: 198, z: 12, col: AMB, i: 1.7, r: 260, sh: 1, speed: 2.6, ph: 0 },
    { kind: 'beacon', x: 1230, y: 560, z: 12, col: AMB, i: 1.5, r: 230, sh: 1, speed: 2.1, ph: 1.7 },
    { kind: 'beacon', x: 52, y: 250, z: 12, col: AMB, i: 1.3, r: 220, sh: 1, speed: 1.8, ph: 3.1 },
    { kind: 'pulse', x: 1000, y: 476, z: 10, col: RED, i: 1.0, r: 130, sh: 1, speed: 3.0 },
    { kind: 'pulse', x: 420, y: 584, z: 8, col: RED, i: 0.8, r: 110, sh: 0, speed: 2.2 },
    { kind: 'neon', x: 300, y: 328, z: 14, col: CY, i: 0.75, r: 150, sh: 1 },
    { kind: 'neon', x: 984, y: 268, z: 14, col: MG, i: 0.7, r: 140, sh: 1 },
    { kind: 'win', x: 310, y: 80, z: 30, col: [0.45, 0.6, 0.95], i: 0.75, r: 300, dir: [0.35, 0.94], cone: [0.7, 0.3], sh: 1 },
    { kind: 'win', x: 970, y: 80, z: 30, col: [0.45, 0.6, 0.95], i: 0.75, r: 300, dir: [-0.35, 0.94], cone: [0.7, 0.3], sh: 1 },
    { kind: 'lamp', x: 140, y: 470, z: 18, col: [0.8, 0.88, 1.0], i: 0.8, r: 170, dir: [0, 1], cone: [0.7, 0.35], sh: 1 },
    { kind: 'lamp', x: 1140, y: 470, z: 18, col: [0.8, 0.88, 1.0], i: 0.8, r: 170, dir: [0, 1], cone: [0.7, 0.35], sh: 1 },
  ];
  // 动态机关
  L.props = {
    gears: [{ x: 640, y: 116, r: 50, teeth: 14, speed: 0.35 }, { x: 706, y: 168, r: 23, teeth: 7, speed: -0.35 * 50 / 23 }],
    fans: [{ x: 256, y: 404, r: 14, speed: 9 }, { x: 1010, y: 300, r: 14, speed: -11 }, { x: 760, y: 120, r: 12, speed: 7 }],
    press: { x: 1000, y0: 488, y1: 578, w: 34 },
    racks: [{ x: 700, y: 520 }, { x: 732, y: 520 }],
    steam: [{ x: 312, y: 592, rate: 0.9 }, { x: 832, y: 592, rate: 1.1 }, { x: 1040, y: 446, rate: 0.6 }, { x: 160, y: 232, rate: 0.5 }, { x: 560, y: 352, rate: 0.5 }],
    spark: { x: 548, y: 312 },
    drips: [140, 380, 540, 760, 1000, 1160],
    leds: [],
  };
})();
