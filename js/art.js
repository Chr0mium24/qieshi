'use strict';
// 关卡美术：逐像素生成 后墙 / 瓦片 / 远景 / 前景 / 齿轮与风扇帧
(function () {
  const { RW, RH, TS, clamp } = Q;
  const A = (Q.A = {});
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

  // ---------- 通用绘制 ----------
  function pipeH(Lr, x0, x1, yc, r, col, o = {}) {
    for (let x = x0; x <= x1; x++) {
      let rr = r, bump = 0, ck = 1;
      if (o.flange && (x - x0) % o.flange < 4 && x - x0 > 6 && x1 - x > 6) { rr = r + 1.5; bump = 1; ck = 1.12; }
      if (o.clamp && (x - x0) % o.clamp < 2) { ck = 0.6; bump = 0.4; }
      for (let y = Math.floor(yc - rr - 1); y <= Math.ceil(yc + rr + 1); y++) {
        const v = (y + 0.5 - yc) / rr;
        if (Math.abs(v) > 1) {
          if (Math.abs(v) < 1 + 1.6 / rr && v > 0) Lr.mul(x, y, 0.62); // 贴墙阴影
          continue;
        }
        const prof = Math.sqrt(1 - v * v);
        let k = (0.52 + 0.5 * prof - 0.22 * v) * ck;
        if (v > -0.62 && v < -0.32) k *= 1.22;
        const n = Q.hash2(x, y, 31) * 0.06;
        Lr.set(x, y, mul(col, k + n), 5 + prof * rr * 0.9 + bump, o.s ?? 110);
        if (o.wet && Q.hash2(x >> 2, y, 5) < 0.2) Lr.sp[Lr.idx(x, y)] = 200;
      }
    }
  }
  function pipeV(Lr, xc, y0, y1, r, col, o = {}) {
    for (let y = y0; y <= y1; y++) {
      let rr = r, bump = 0, ck = 1;
      if (o.flange && (y - y0) % o.flange < 4 && y - y0 > 6 && y1 - y > 6) { rr = r + 1.5; bump = 1; ck = 1.12; }
      if (o.clamp && (y - y0) % o.clamp < 2) { ck = 0.6; bump = 0.4; }
      for (let x = Math.floor(xc - rr - 1); x <= Math.ceil(xc + rr + 1); x++) {
        const v = (x + 0.5 - xc) / rr;
        if (Math.abs(v) > 1) {
          if (Math.abs(v) < 1 + 1.6 / rr && v > 0) Lr.mul(x, y, 0.65);
          continue;
        }
        const prof = Math.sqrt(1 - v * v);
        let k = (0.52 + 0.5 * prof - 0.2 * v) * ck;
        if (v > -0.62 && v < -0.32) k *= 1.2;
        Lr.set(x, y, mul(col, k + Q.hash2(x, y, 33) * 0.06), 5 + prof * rr * 0.9 + bump, o.s ?? 110);
      }
    }
  }
  function rect(Lr, x0, y0, w, h, col, ht, s = 30, bev = 1) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      const d = Math.min(x - x0, y - y0, x0 + w - 1 - x, y0 + h - 1 - y);
      let k = 1;
      if (d === 0) k = (x === x0 || y === y0) ? 1.18 : 0.62;
      Lr.set(x, y, mul(col, k * (0.95 + Q.hash2(x, y, 41) * 0.08)), ht - (d < bev ? 0.8 : 0), s);
    }
  }
  function rivet(Lr, x, y, ht = 6) {
    Lr.set(x, y, [120, 132, 148], ht + 1.2, 140); Lr.set(x + 1, y, [80, 90, 104], ht + 1, 120);
    Lr.set(x, y + 1, [70, 78, 90], ht + 0.8, 110); Lr.set(x + 1, y + 1, [40, 46, 54], ht + 0.5, 60);
  }
  function stripes(Lr, x0, y0, w, h, ht, seed) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      const on = ((x + y) % 12) < 6;
      const worn = Q.fbm(x * 0.15, y * 0.15, seed) < 0.33;
      const i = Lr.idx(x, y);
      if (i < 0) continue;
      if (worn) { Lr.mul(x, y, 0.85); continue; }
      Lr.set(x, y, on ? [150, 112, 40] : [30, 28, 26], ht, on ? 60 : 30);
    }
  }
  function line(Lr, x0, y0, x1, y1, col, ht, th = 1, s = 40) {
    const L = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(L * 1.5) + 1;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      for (let a = 0; a < th; a++) for (let b = 0; b < th; b++) Lr.set(Math.floor(x) + a, Math.floor(y) + b, mul(col, a + b === 0 ? 1.1 : 0.8), ht, s);
    }
  }
  function cable(Lr, x0, y0, x1, y1, sag, th = 1) {
    const n = Math.ceil(Math.abs(x1 - x0) * 1.5) + 2;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t + sag * 4 * t * (1 - t);
      Lr.set(Math.floor(x), Math.floor(y), [22, 24, 28], 7, 40);
      if (th > 1) Lr.set(Math.floor(x), Math.floor(y) + 1, [14, 15, 18], 6.5, 20);
      Lr.mul(Math.floor(x), Math.floor(y) + th + 1, 0.7);
    }
  }
  function stencil(Lr, x0, y0, str, size, col, seed, ht = 3.2) {
    const { c, x } = Q.canvas(size * str.length + 8, size + 8);
    x.fillStyle = '#fff'; x.font = `900 ${size}px "Arial Black", "PingFang SC", sans-serif`; x.textBaseline = 'top';
    x.fillText(str, 2, 2);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    for (let y = 0; y < c.height; y++) for (let xx = 0; xx < c.width; xx++) {
      if (d[(y * c.width + xx) * 4 + 3] < 120) continue;
      if (Q.fbm((x0 + xx) * 0.2, (y0 + y) * 0.2, seed) < 0.34) continue;
      const i = Lr.idx(x0 + xx, y0 + y);
      if (i < 0 || !Lr.a[i]) continue;
      const k = 0.55;
      Lr.c[i * 3] = Lr.c[i * 3] * (1 - k) + col[0] * k; Lr.c[i * 3 + 1] = Lr.c[i * 3 + 1] * (1 - k) + col[1] * k; Lr.c[i * 3 + 2] = Lr.c[i * 3 + 2] * (1 - k) + col[2] * k;
      Lr.ht[i] = Math.max(Lr.ht[i], ht);
    }
  }
  function neonPath(Lr, pts, em, closed) {
    const seg = (ax, ay, bx, by) => {
      const L = Math.hypot(bx - ax, by - ay), n = Math.ceil(L * 2) + 1;
      for (let i = 0; i <= n; i++) {
        const x = Math.floor(ax + (bx - ax) * i / n), y = Math.floor(ay + (by - ay) * i / n);
        Lr.set(x, y, [200, 230, 240], 7, 200); Lr.emit(x, y, em);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const j = Lr.idx(x + dx, y + dy);
          if (j >= 0 && Lr.em[j * 3] + Lr.em[j * 3 + 1] + Lr.em[j * 3 + 2] < 20) Lr.emit(x + dx, y + dy, mul(em, 0.22));
        }
      }
    };
    for (let i = 0; i + 3 < pts.length; i += 2) seg(pts[i], pts[i + 1], pts[i + 2], pts[i + 3]);
    if (closed) seg(pts[pts.length - 2], pts[pts.length - 1], pts[0], pts[1]);
  }

  // ---------- 后墙 ----------
  function buildWall() {
    const Lr = new Q.Layer(RW, RH), R = Q.rng(7);
    const top = [24, 30, 39], bot = [38, 42, 47];
    for (let y = 0; y < RH; y++) {
      const base = mix(top, bot, clamp((y - 40) / 560, 0, 1));
      for (let x = 0; x < RW; x++) {
        const n = Q.fbm(x * 0.03, y * 0.03, 3, 3);
        const k = 0.82 + n * 0.34 + (Q.hash2(x, y, 9) - 0.5) * 0.06;
        Lr.set(x, y, mul(base, k), 2 + n * 0.8, 16);
      }
    }
    // 面板
    for (let py = 32; py < 592; py += 48) for (let px = 32; px < RW - 32; px += 64) {
      const tone = 0.88 + R() * 0.22, type = R(), tint = R() < 0.5 ? [1, 1, 1.04] : [1.02, 1.02, 0.98];
      const pw = 64, ph = Math.min(48, 592 - py);
      for (let y = py; y < py + ph; y++) for (let x = px; x < px + pw; x++) {
        const lx = x - px, ly = y - py, d = Math.min(lx, ly, pw - 1 - lx, ph - 1 - ly);
        const i = Lr.idx(x, y);
        if (d === 0) { Lr.mul(x, y, 0.5); Lr.ht[i] = 1.2; continue; }
        let ht = 3 + Math.min(d, 2) * 0.8, k = tone;
        if (d === 1) k *= (lx === 1 || ly === 1) ? 1.14 : 0.84;
        if (type < 0.16 && d >= 3) { const rb = ly % 5; ht += rb === 0 ? -0.6 : rb === 2 ? 1.0 : 0.6; if (rb === 0) k *= 0.78; }
        else if (type < 0.26 && d >= 3) { const u = ((lx - ly) % 6 + 6) % 6, v = (lx + ly) % 6; if (u < 2 && v < 2) { ht += 0.9; k *= 1.16; Lr.sp[i] = 90; } }
        else if (type < 0.32 && d >= 5) { if (ly % 3 === 0) { k *= 0.32; ht = 1; } else { ht = 3.6 - (ly % 3) * 0.5; k *= 0.92; } }
        Lr.c[i * 3] *= k * tint[0]; Lr.c[i * 3 + 1] *= k * tint[1]; Lr.c[i * 3 + 2] *= k * tint[2];
        Lr.ht[i] = ht;
      }
      if (type > 0.32 && type < 0.62) for (const [rx, ry] of [[4, 4], [pw - 6, 4], [4, ph - 6], [pw - 6, ph - 6], [pw / 2 - 1, 4], [pw / 2 - 1, ph - 6]]) rivet(Lr, px + rx, py + ry, 4.5);
      if (type > 0.9) stripes(Lr, px + 6, py + ph - 12, pw - 12, 6, 3.6, px + py);
    }
    // 墙脚混凝土护墙 + 警示带
    for (let y = 520; y < 592; y++) for (let x = 0; x < RW; x++) {
      const n = Q.fbm(x * 0.08, y * 0.08, 11, 3);
      Lr.set(x, y, mul([40, 41, 42], 0.7 + n * 0.5 + (Q.hash2(x, y, 12) - 0.5) * 0.1), 2.5 + n * 1.2, 14);
      if (y === 520) Lr.set(x, y, [64, 70, 78], 4, 60);
      if (y === 521) Lr.mul(x, y, 0.6);
    }
    stripes(Lr, 0, 574, RW, 16, 3.4, 2);
    // 污渍、水痕、锈迹
    for (let s = 0; s < 120; s++) {
      const x = Math.floor(R() * RW), y0 = 40 + Math.floor(R() * 500), len = 20 + R() * 110, wd = R() < 0.3 ? 2 : 1;
      for (let y = y0; y < y0 + len && y < 592; y++) for (let a = 0; a < wd; a++) {
        if (Q.hash2(x, y, s) < 0.15) continue;
        const i = Lr.idx(x + a, y);
        if (i < 0) continue;
        Lr.mul(x + a, y, 0.8 + 0.15 * (y - y0) / len); Lr.sp[i] = 70;
      }
    }
    for (let y = 30; y < 600; y++) for (let x = 0; x < RW; x++) {
      const r = Q.fbm(x * 0.012, y * 0.012, 44, 4);
      if (r > 0.62) { const i = Lr.idx(x, y), k = clamp((r - 0.62) * 3, 0, 0.35); Lr.c[i * 3] += 18 * k; Lr.c[i * 3 + 1] += 4 * k; Lr.c[i * 3 + 2] -= 8 * k; }
    }
    // 顶部桁架
    for (let x = 0; x < RW; x++) {
      for (let y = 33; y <= 37; y++) Lr.set(x, y, mul([66, 74, 86], y === 33 ? 1.3 : y === 37 ? 0.6 : 1), 8, 90);
      for (let y = 56; y <= 59; y++) Lr.set(x, y, mul([60, 68, 80], y === 56 ? 1.25 : y === 59 ? 0.6 : 1), 8, 90);
      if (y60(x)) for (let y = 38; y < 56; y++) Lr.set(x, y, [56, 64, 76], 7.5, 80);
    }
    function y60(x) { return x % 64 < 3; }
    for (let bx = 0; bx < RW; bx += 64) { line(Lr, bx + 2, 38, bx + 32, 55, [62, 70, 82], 7.4, 2, 80); line(Lr, bx + 32, 55, bx + 62, 38, [62, 70, 82], 7.4, 2, 80); }
    for (let y = 60; y < 64; y++) for (let x = 0; x < RW; x++) Lr.mul(x, y, 0.75);
    // 工字钢立柱
    for (const cx of [168, 456, 840, 1112]) {
      for (let y = 32; y < 592; y++) for (let x = cx - 11; x <= cx + 10; x++) {
        const lx = x - (cx - 11), fl = lx < 4 || lx > 17;
        let k = fl ? 1 : 0.78;
        if (lx === 0 || lx === 18) k *= 1.2; if (lx === 3 || lx === 21) k *= 0.62; if (lx === 4 || lx === 17) k *= 0.6;
        Lr.set(x, y, mul([60, 68, 80], k * (0.94 + Q.hash2(x, y, 61) * 0.1)), fl ? 9 : 6.5, fl ? 100 : 60);
      }
      for (let py = 80; py < 560; py += 96) { rect(Lr, cx - 9, py, 18, 10, [70, 79, 92], 9.5, 110); rivet(Lr, cx - 7, py + 2, 9.5); rivet(Lr, cx + 5, py + 2, 9.5); rivet(Lr, cx - 7, py + 6, 9.5); rivet(Lr, cx + 5, py + 6, 9.5); }
      stripes(Lr, cx - 11, 532, 22, 42, 9.2, cx);
    }
    // 窗（透出远景）
    A.windows = [[192, 70, 232, 100], [856, 70, 232, 100]];
    for (const [wx, wy, ww, wh] of A.windows) {
      for (let y = wy - 5; y < wy + wh + 5; y++) for (let x = wx - 5; x < wx + ww + 5; x++) {
        const inside = x >= wx && x < wx + ww && y >= wy && y < wy + wh;
        const lx = x - wx, ly = y - wy;
        const mull = inside && (lx % 46 < 3 || Math.abs(ly - wh / 2) < 1.5);
        if (!inside || mull) {
          const edge = !inside && (x === wx - 5 || y === wy - 5);
          Lr.set(x, y, mul([46, 52, 62], edge ? 1.3 : mull ? 0.9 : 1), mull ? 7 : 8, 80);
          continue;
        }
        const i = Lr.idx(x, y);
        if ((ly > wh - 3 && Q.hash2(x, y, 3) < 0.55) || Q.hash2(x, y, 4) < 0.012 || (ly < 2 && Q.hash2(x, y, 6) < 0.3)) { Lr.set(x, y, [18, 22, 28], 2, 30); continue; }
        Lr.a[i] = 0;
      }
      for (let x = wx - 7; x < wx + ww + 7; x++) { Lr.set(x, wy + wh + 5, [80, 90, 104], 9, 120); Lr.set(x, wy + wh + 6, [50, 56, 66], 8.5, 60); Lr.mul(x, wy + wh + 7, 0.55); }
    }
    // 管线
    pipeH(Lr, 32, 588, 238, 5, [80, 90, 104], { flange: 112 });
    pipeH(Lr, 32, 588, 254, 3, [116, 88, 66], { flange: 96, s: 90 });
    pipeH(Lr, 32, 300, 322, 2, [70, 76, 84]);
    pipeV(Lr, 300, 322, 334, 2, [70, 76, 84]);
    pipeH(Lr, 688, 1248, 456, 6, [104, 110, 118], { clamp: 40, s: 50 });
    pipeH(Lr, 688, 1248, 180, 4, [80, 90, 104], { flange: 128 });
    pipeV(Lr, 700, 180, 456, 3, [80, 90, 104], { flange: 70 });
    pipeV(Lr, 1184, 180, 456, 5, [86, 96, 110], { flange: 92 });
    pipeV(Lr, 96, 40, 592, 4, [80, 90, 104], { flange: 120, wet: 1 });
    pipeV(Lr, 980, 456, 470, 2, [80, 90, 104]); pipeV(Lr, 1020, 456, 470, 2, [80, 90, 104]);
    pipeV(Lr, 1240, 40, 180, 3, [116, 88, 66], { flange: 60 });
    for (const [x, y] of [[96, 238], [96, 254], [700, 180], [700, 456], [1184, 180], [1184, 456]]) rect(Lr, x - 6, y - 6, 12, 12, [72, 80, 92], 10, 110);
    // 风扇外壳
    for (const f of Q.L.props.fans) {
      const R0 = f.r + 7;
      rect(Lr, f.x - R0, f.y - R0, R0 * 2, R0 * 2, [52, 58, 68], 6, 70);
      for (let y = f.y - f.r - 3; y <= f.y + f.r + 3; y++) for (let x = f.x - f.r - 3; x <= f.x + f.r + 3; x++) {
        const d = Math.hypot(x + 0.5 - f.x, y + 0.5 - f.y);
        if (d <= f.r + 0.5) Lr.set(x, y, [9, 11, 14], 0.5, 10);
        else if (d <= f.r + 3) Lr.set(x, y, mul([84, 94, 108], 1.15 - (d - f.r) * 0.12), 8, 120);
      }
      for (const [dx, dy] of [[-R0 + 2, -R0 + 2], [R0 - 4, -R0 + 2], [-R0 + 2, R0 - 4], [R0 - 4, R0 - 4]]) rivet(Lr, f.x + dx, f.y + dy, 6.5);
    }
    // 服务器机柜
    const leds = Q.L.props.leds;
    for (const rk of Q.L.props.racks) {
      rect(Lr, rk.x, rk.y, 28, 72, [30, 34, 40], 9, 60);
      rect(Lr, rk.x + 2, rk.y + 3, 24, 66, [20, 23, 28], 7.5, 40);
      for (let by = rk.y + 6; by < rk.y + 66; by += 6) {
        for (let x = rk.x + 3; x < rk.x + 25; x++) { Lr.set(x, by, [12, 14, 17], 7, 20); Lr.set(x, by + 1, [44, 50, 58], 7.6, 60); }
        leds.push({ x: rk.x + 21, y: by + 3, c: R() < 0.7 ? [40, 255, 150] : [255, 170, 40], ph: R() * 10, sp: 0.5 + R() * 4 });
        leds.push({ x: rk.x + 23, y: by + 3, c: [60, 200, 255], ph: R() * 10, sp: 1 + R() * 6 });
        for (let x = rk.x + 5; x < rk.x + 17; x += 2) Lr.set(x, by + 3, [34, 38, 44], 7.2, 30);
      }
    }
    // 控制台
    rect(Lr, 420, 560, 48, 32, [38, 44, 52], 8, 70);
    rect(Lr, 418, 550, 52, 11, [48, 56, 66], 9, 90);
    A.screens = [{ x: 428, y: 552, w: 22, h: 7 }, { x: 452, y: 552, w: 12, h: 7 }];
    for (const s of A.screens) for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) Lr.set(x, y, [16, 30, 34], 8.5, 200);
    for (let i = 0; i < 9; i++) { const x = 424 + i * 5, y = 566; Lr.set(x, y, [60, 60, 60], 9, 90); Lr.emit(x, y, [[255, 60, 40], [40, 255, 120], [255, 180, 40]][i % 3]); }
    // 液压冲床框架
    const pr = Q.L.props.press;
    rect(Lr, pr.x - 22, 466, 44, 22, [44, 50, 58], 10, 90);
    stripes(Lr, pr.x - 20, 470, 40, 8, 10.4, 9);
    for (const rx of [pr.x - 17, pr.x + 12]) rect(Lr, rx, 488, 6, 104, [66, 74, 86], 9, 110);
    // 霓虹：沙漏圆环 / 07
    {
      const cx = 300, cy = 340, r = 17, em = [50, 220, 255], pts = [];
      for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
      rect(Lr, cx - 21, cy - 21, 42, 42, [26, 30, 36], 5, 50);
      neonPath(Lr, pts, em, true);
      neonPath(Lr, [cx - 8, cy - 11, cx + 8, cy - 11, cx - 8, cy + 11, cx + 8, cy + 11, cx - 8, cy - 11], em, false);
    }
    {
      const ox = 966, oy = 252, em = [255, 60, 190];
      rect(Lr, ox - 6, oy - 5, 48, 32, [26, 24, 32], 5, 50);
      neonPath(Lr, [ox, oy, ox + 12, oy, ox + 12, oy + 20, ox, oy + 20, ox, oy], em, false);
      neonPath(Lr, [ox + 20, oy, ox + 34, oy, ox + 25, oy + 20], em, false);
    }
    // 喷涂编号
    stencil(Lr, 54, 452, 'A-3', 18, [170, 170, 150], 5);
    stencil(Lr, 1160, 520, '17', 22, [170, 170, 150], 6);
    stencil(Lr, 600, 520, '▲▲', 12, [180, 140, 50], 7);
    stencil(Lr, 236, 470, 'Ø-9', 14, [150, 160, 170], 8);
    // 灯具
    for (const l of Q.L.lights) {
      if (l.kind === 'fluor') { rect(Lr, l.x - 15, l.y - 4, 30, 6, [44, 50, 58], 8, 90); for (let x = l.x - 13; x <= l.x + 13; x++) Lr.set(x, l.y - 1, [30, 34, 40], 8.5, 60); }
      if (l.kind === 'lamp') {
        let ty = Math.floor((l.y - 12) / TS);
        while (ty > 0 && Q.L.at(Math.floor(l.x / TS), ty) === 0) ty--;
        const y0 = (ty + 1) * TS - (Q.L.at(Math.floor(l.x / TS), ty) === 2 ? 12 : 0);
        for (let y = y0; y < l.y - 8; y++) Lr.set(l.x, y, (y & 3) === 0 ? [80, 88, 98] : [40, 44, 50], 9, 80);
        for (let k = 0; k < 7; k++) { const hw = 3 + k * 1.3; for (let x = Math.floor(l.x - hw); x <= Math.ceil(l.x + hw); x++) Lr.set(x, l.y - 8 + k, mul([58, 66, 78], k === 0 ? 1.3 : x < l.x - hw + 1.5 ? 1.15 : 0.85), 10, 120); }
        for (let x = l.x - 5; x <= l.x + 5; x++) { Lr.set(x, l.y - 1, [230, 240, 255], 9, 200); Lr.emit(x, l.y - 1, [230, 240, 255]); }
      }
      if (l.kind === 'beacon') { rect(Lr, l.x - 5, l.y + 2, 10, 5, [44, 48, 54], 9, 80); for (let y = l.y - 4; y <= l.y + 2; y++) for (let x = l.x - 4; x <= l.x + 4; x++) if (Math.hypot(x + 0.5 - l.x, y + 0.5 - (l.y + 1)) <= 4.6) Lr.set(x, y, [170, 110, 40], 9.5, 220); }
      if (l.kind === 'pulse') for (let y = l.y - 3; y <= l.y + 3; y++) for (let x = l.x - 3; x <= l.x + 3; x++) { const d = Math.hypot(x + 0.5 - l.x, y + 0.5 - l.y); if (d <= 3.6) Lr.set(x, y, (x + y) % 2 ? [40, 40, 44] : [150, 40, 36], 8.5, 160); }
    }
    // 电缆
    cable(Lr, 40, 70, 190, 96, 18, 2); cable(Lr, 430, 68, 580, 64, 26, 2); cable(Lr, 700, 64, 850, 72, 20, 2); cable(Lr, 1090, 70, 1240, 92, 22, 2);
    cable(Lr, 310, 262, 520, 280, 34, 2);
    for (let i = 0; i < 34; i++) { const t = i / 34; Lr.set(Math.floor(520 + 28 * t * t), Math.floor(280 + 32 * t), [22, 24, 28], 7, 40); }
    return Lr.toGfx(false);
  }

  // ---------- 瓦片层 ----------
  function buildTiles() {
    const L = Q.L, Lt = new Q.Layer(RW, RH);
    const solid = (x, y) => x >= 0 && y >= 0 && x < RW && y < RH && L.solid(Math.floor(x / TS), Math.floor(y / TS));
    // 到空气的距离（切比雪夫 BFS，上限 8）
    const N = RW * RH, dist = new Uint8Array(N).fill(255), q = new Int32Array(N);
    let qh = 0, qt = 0;
    for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) if (!solid(x, y)) { dist[y * RW + x] = 0; q[qt++] = y * RW + x; }
    while (qh < qt) {
      const i = q[qh++], x = i % RW, y = (i / RW) | 0, d = dist[i];
      if (d >= 8) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= RW || ny >= RH) continue;
        const j = ny * RW + nx;
        if (dist[j] > d + 1) { dist[j] = d + 1; q[qt++] = j; }
      }
    }
    const up = new Uint8Array(N), side = new Uint8Array(N);
    for (let x = 0; x < RW; x++) { let c = 99; for (let y = 0; y < RH; y++) { if (solid(x, y)) c = Math.min(c + 1, 99); else c = 0; up[y * RW + x] = c; } }
    for (let y = 0; y < RH; y++) {
      let c = 99; for (let x = 0; x < RW; x++) { if (solid(x, y)) c = Math.min(c + 1, 99); else c = 0; side[y * RW + x] = c; }
      c = 99; for (let x = RW - 1; x >= 0; x--) { if (solid(x, y)) c = Math.min(c + 1, 99); else c = 0; side[y * RW + x] = Math.min(side[y * RW + x], c); }
    }
    for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) {
      const tx = Math.floor(x / TS), ty = Math.floor(y / TS);
      if (L.at(tx, ty) !== 1 || ty >= 40) continue;
      const i = y * RW + x, d = dist[i], du = up[i], ds = side[i];
      const outer = tx <= 1 || tx >= 78 || ty <= 1, floor = ty >= 37 && !outer, pillar = tx >= 37 && tx <= 42 && ty >= 13 && ty <= 29;
      const n = Q.fbm(x * 0.06, y * 0.06, 21, 3), g = Q.hash2(x, y, 22);
      let c = mul(outer ? [24, 28, 34] : [32, 37, 45], 0.82 + n * 0.32 + (g - 0.5) * 0.08);
      let ht = 10 + Math.min(d, 3) * 0.9, sp = 26, rf = 0;
      const grid = outer ? 64 : 32;
      if (d > 3 && (x % grid === 0 || y % grid === 0)) { c = mul(c, 0.62); ht -= 0.6; }
      if (d > 3 && (x % grid === 1 || y % grid === 1)) c = mul(c, 1.1);
      if (d > 4 && [3, grid - 4].includes(x % grid) && [3, grid - 4].includes(y % grid)) { c = mul(c, 1.5); ht += 1; sp = 120; }
      if (d === 1) c = mul(c, du === 1 ? 1.0 : 1.15);
      const plate = floor ? 10 : 5;
      if (du <= plate && du > 0 && !(outer && ty <= 1)) {
        const tread = floor && du > 2 && (((x - y) % 6 + 6) % 6 < 2) && ((x + y) % 6 < 2);
        c = du === 1 ? [132, 146, 164] : du === 2 ? [96, 108, 124] : mul([66, 75, 88], (tread ? 1.25 : 1) * (0.9 + n * 0.2));
        if (du === plate) c = mul(c, 0.6);
        ht = 12 + (du === 1 ? 0.5 : 0) + (tread ? 0.8 : 0);
        sp = du <= 2 ? 170 : 120;
        if (floor && du <= 9) {
          const wet = Q.fbm(x * 0.02, 3.1, 77, 3);
          rf = du * 16; sp = wet > 0.5 ? 230 : 120;
        }
      } else if (!outer && !floor && ds <= 4 && du > plate) {
        const on = ((x + y) % 10) < 5, worn = Q.fbm(x * 0.2, y * 0.2, 81) < 0.3;
        if (!worn && !pillar) { c = on ? [146, 108, 38] : [28, 26, 24]; sp = 50; }
        if (ds === 1) c = mul(c, 1.2);
      }
      if (pillar && ds > 4 && du > plate) {
        const lx = x - 37 * TS, ly = y - 13 * TS;
        if (lx % 16 === 8 && ly % 8 < 2) { c = mul(c, 1.6); ht += 1; sp = 120; }
        if (ly > 248 && ly < 266) { const on = ((x + y) % 12) < 6; c = on ? [146, 108, 38] : [26, 25, 24]; }
      }
      if (d === 1 && du > 1 && y + 1 < RH && !solid(x, y + 1)) c = mul(c, 0.55);
      Lt.set(x, y, c, ht, sp);
      Lt.rf[i] = rf;
      Lt.oc[i] = 1;
    }
    stencil(Lt, 37 * TS + 20, 13 * TS + 110, '07', 34, [190, 190, 170], 13, 11.5);
    // 货箱
    const seen = new Set();
    for (let ty = 0; ty < 40; ty++) for (let tx = 0; tx < 80; tx++) {
      if (L.at(tx, ty) !== 3 || seen.has(ty * 80 + tx)) continue;
      let w = 1, h = 1;
      while (L.at(tx + w, ty) === 3 && !seen.has(ty * 80 + tx + w)) w++;
      outer: while (true) { for (let k = 0; k < w; k++) if (L.at(tx + k, ty + h) !== 3) break outer; h++; }
      for (let a = 0; a < h; a++) for (let b = 0; b < w; b++) seen.add((ty + a) * 80 + tx + b);
      const X = tx * TS, Y = ty * TS, W = w * TS, H = h * TS, rust = Q.hash2(tx, ty, 5) < 0.4;
      const pc = rust ? [70, 52, 38] : [42, 58, 56];
      for (let y = Y; y < Y + H; y++) for (let x = X; x < X + W; x++) {
        const lx = x - X, ly = y - Y;
        const fr = lx < 2 || ly < 2 || lx >= W - 2 || ly >= H - 2;
        const u = lx / (W - 1), v = ly / (H - 1);
        const br = Math.abs(u - v) < 1.6 / W || Math.abs(u + v - 1) < 1.6 / W;
        let c, ht = 11, sp = 40;
        if (fr) { c = [68, 78, 82]; ht = 13; sp = 90; if (lx === 0 || ly === 0) c = mul(c, 1.3); if (lx === W - 1 || ly === H - 1) c = mul(c, 0.55); }
        else if (br) { c = mul(pc, 1.35); ht = 12.5; sp = 60; }
        else { c = mul(pc, (lx % 4 === 0 ? 0.7 : 1) * (0.9 + Q.fbm(x * 0.2, y * 0.2, 9) * 0.25)); }
        if (!fr && Math.abs(ly - H / 2) < 1.5 && Math.abs(lx - W / 2) < W * 0.3) c = [150, 118, 44];
        if ((lx === 3 || lx === W - 4) && (ly === 3 || ly === H - 4)) { c = [130, 140, 150]; ht = 13.5; sp = 150; }
        Lt.set(x, y, c, ht, sp); Lt.oc[y * RW + x] = 1;
      }
    }
    // 单向格栅平台
    for (let ty = 0; ty < 40; ty++) {
      let tx = 0;
      while (tx < 80) {
        if (L.at(tx, ty) !== 2) { tx++; continue; }
        const t0 = tx; while (L.at(tx, ty) === 2) tx++;
        const t1 = tx - 1, x0 = t0 * TS, x1 = (t1 + 1) * TS - 1, y = ty * TS;
        for (let x = x0; x <= x1; x++) {
          const lx = x - x0;
          Lt.set(x, y, [112, 126, 142], 11.5, 170); Lt.oc[y * RW + x] = 1;
          for (let r = 1; r <= 3; r++) {
            if (r < 3 && (x + r) % 3 === 0) continue;
            Lt.set(x, y + r, r === 3 ? [46, 54, 64] : [68, 78, 90], 10.5, 110); Lt.oc[(y + r) * RW + x] = 0.8;
          }
          for (let r = 8; r <= 9; r++) { Lt.set(x, y + r, r === 8 ? [58, 66, 78] : [34, 40, 48], 9, 80); Lt.oc[(y + r) * RW + x] = 0.8; }
          const bay = lx % 16;
          for (let r = 4; r <= 7; r++) {
            const k = r - 4;
            if (bay === 0 || bay === k * 2 || bay === 15 - k * 2) { Lt.set(x, y + r, [52, 60, 72], 9, 70); Lt.oc[(y + r) * RW + x] = 0.7; }
          }
          if (bay === 2 || x === x1 - 1) for (let r = -12; r < 0; r++) { Lt.set(x, y + r, [86, 98, 112], 10, 110); Lt.set(x + 1, y + r, [50, 58, 68], 9.6, 60); Lt.oc[(y + r) * RW + x] = 0.6; }
          for (const r of [-12, -6]) { Lt.set(x, y + r, r === -12 ? [104, 116, 132] : [78, 88, 100], 10.5, 120); Lt.oc[(y + r) * RW + x] = 0.5; }
        }
        for (const [ex, dir] of [[x0, 1], [x1, -1]]) {
          Lt.set(ex, y + 1, [60, 50, 30], 11, 100); Lt.emit(ex, y + 1, [255, 150, 40]);
          if (L.solid(dir > 0 ? t0 - 1 : t1 + 1, ty)) for (let k = 0; k < 10; k++) for (let b = 0; b <= 10 - k; b++) { Lt.set(ex + dir * b, y + 4 + k, [50, 58, 68], 9, 70); Lt.oc[(y + 4 + k) * RW + ex + dir * b] = 1; }
        }
      }
    }
    return Lt.toGfx(true);
  }

  // ---------- 远景（只进自发光，从窗户透出） ----------
  function buildFar() {
    const fw = Q.W + Math.ceil((RW - Q.W) * 0.35), fh = Q.H + Math.ceil((RH - Q.H) * 0.35);
    const { c, x } = Q.canvas(fw, fh), R = Q.rng(99);
    const g = x.createLinearGradient(0, 0, 0, 200);
    g.addColorStop(0, '#020308'); g.addColorStop(0.75, '#0a1220'); g.addColorStop(1, '#0f1b2a');
    x.fillStyle = g; x.fillRect(0, 0, fw, fh);
    const mg = x.createRadialGradient(560, 70, 2, 560, 70, 70);
    mg.addColorStop(0, 'rgba(120,150,180,0.5)'); mg.addColorStop(1, 'rgba(40,60,90,0)');
    x.fillStyle = mg; x.fillRect(480, 0, 160, 150);
    x.fillStyle = '#7d93ab'; x.beginPath(); x.arc(560, 70, 11, 0, 7); x.fill();
    x.fillStyle = '#5f738a'; x.beginPath(); x.arc(564, 67, 9, 0, 7); x.fill();
    for (let i = 0; i < 160; i++) { x.fillStyle = `rgba(120,140,170,${0.2 + R() * 0.5})`; x.fillRect((R() * fw) | 0, (R() * 120) | 0, 1, 1); }
    const layers = [{ y: 182, h: [20, 70], col: '#0b1322', win: 'rgba(60,100,130,0.6)', p: 0.03 }, { y: 196, h: [26, 100], col: '#070c16', win: 'rgba(80,130,150,0.7)', p: 0.05 }, { y: 210, h: [30, 130], col: '#04070d', win: 'rgba(120,100,60,0.8)', p: 0.07 }];
    for (const ly of layers) {
      let bx = -10;
      while (bx < fw) {
        const bw = 14 + R() * 46, bh = ly.h[0] + R() * (ly.h[1] - ly.h[0]);
        x.fillStyle = ly.col; x.fillRect(bx, ly.y - bh, bw, fh);
        if (R() < 0.3) { x.fillRect(bx + bw * 0.4, ly.y - bh - 20 - R() * 30, 3, 40); x.fillStyle = 'rgba(255,40,30,0.9)'; x.fillRect(bx + bw * 0.4, ly.y - bh - 22 - R() * 28, 2, 2); }
        for (let wy = ly.y - bh + 4; wy < ly.y + 30; wy += 4) for (let wx = bx + 2; wx < bx + bw - 2; wx += 3) if (R() < ly.p * 3) { x.fillStyle = ly.win; x.fillRect(wx | 0, wy | 0, 1, 1); }
        bx += bw + R() * 6;
      }
    }
    // 冷却塔与烟
    for (const [tx, tw] of [[120, 60], [690, 72]]) {
      x.fillStyle = '#05080e'; x.beginPath(); x.moveTo(tx, 230); x.quadraticCurveTo(tx + tw * 0.28, 170, tx + tw * 0.15, 120); x.lineTo(tx + tw * 0.85, 120); x.quadraticCurveTo(tx + tw * 0.72, 170, tx + tw, 230); x.fill();
      for (let k = 0; k < 18; k++) { x.fillStyle = `rgba(40,55,75,${0.12 - k * 0.005})`; x.beginPath(); x.arc(tx + tw / 2 + k * 6 + R() * 6, 112 - k * 6, 10 + k * 2, 0, 7); x.fill(); }
    }
    const hz = x.createLinearGradient(0, 170, 0, 240);
    hz.addColorStop(0, 'rgba(30,70,90,0)'); hz.addColorStop(0.6, 'rgba(30,70,90,0.35)'); hz.addColorStop(1, 'rgba(10,20,30,0)');
    x.fillStyle = hz; x.fillRect(0, 160, fw, 90);
    return c;
  }

  // ---------- 前景剪影（视差 1.25，后期叠加，不受光） ----------
  function buildFg() {
    const fw = Q.W + Math.ceil((RW - Q.W) * 1.25), fh = Q.H + Math.ceil((RH - Q.H) * 1.25);
    const { c, x } = Q.canvas(fw, fh), R = Q.rng(5);
    x.fillStyle = 'rgba(3,5,8,1)';
    for (const cx of [150, 610, 980, 1350]) {
      const len = 70 + R() * 90;
      for (let y = 0; y < len; y += 7) { x.fillRect(cx - 2, y, 1, 6); x.fillRect(cx + 1, y, 1, 6); x.fillRect(cx - 2, y, 4, 1); x.fillRect(cx - 2, y + 5, 4, 1); x.fillRect(cx - 0.5, y + 5, 1, 4); }
      x.fillRect(cx - 3, len, 6, 3); x.fillRect(cx + 1, len + 3, 2, 5); x.fillRect(cx - 3, len + 7, 5, 2);
    }
    const truss = (x0, y0, w, h, flip) => {
      x.save(); x.translate(x0, y0); if (flip) { x.translate(w, 0); x.scale(-1, 1); }
      x.beginPath(); x.moveTo(0, 0); x.lineTo(w, 0); x.lineTo(0, h); x.closePath(); x.fill();
      x.globalCompositeOperation = 'destination-out';
      for (let k = 0; k < 4; k++) { const s = (k + 1) / 5; x.beginPath(); x.moveTo(6 + s * w * 0.5, 5); x.lineTo(w * (1 - s) * 0.8, 5); x.lineTo(6, h * (1 - s) * 0.8); x.closePath(); x.fill(); }
      x.restore();
    };
    truss(0, 0, 150, 90, false); truss(fw - 150, 0, 150, 90, true);
    x.fillRect(0, fh - 14, fw, 9);
    for (let k = 40; k < fw; k += 140) x.fillRect(k, fh - 17, 8, 15);
    return c;
  }

  // ---------- 动态机关帧 ----------
  function gearFrames(gear, nf, spokes) {
    const S = Math.ceil(gear.r + 6) * 2, frames = [], per = (Math.PI * 2) / (spokes || gear.teeth);
    for (let f = 0; f < nf; f++) {
      const Lr = new Q.Layer(S, S), off = (f / nf) * per, c0 = S / 2;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const dx = x + 0.5 - c0, dy = y + 0.5 - c0, rr = Math.hypot(dx, dy);
        const th = Math.atan2(dy, dx) - off;
        const tp = (((th * gear.teeth) / (Math.PI * 2)) % 1 + 1) % 1;
        const prof = clamp(Math.min(tp, 1 - tp) * 4 - 0.4, 0, 1);
        const rRoot = gear.r - 4, lim = rRoot + 4 * prof;
        if (rr > lim) continue;
        let c = [70, 80, 94], ht = 10, sp = 120;
        const rimIn = gear.r * 0.7, hub = gear.r * 0.22;
        if (spokes && rr < rimIn && rr > hub) {
          const sa = (((th * spokes) / (Math.PI * 2)) % 1 + 1) % 1;
          if (Math.min(sa, 1 - sa) * (Math.PI * 2 / spokes) * rr > 2.6) continue;
          c = [58, 66, 78]; ht = 9;
        }
        if (rr > rRoot - 1) { c = mul(c, rr > rRoot + 2 ? 0.85 : 1.12); }
        if (Math.abs(rr - rimIn) < 1 || Math.abs(rr - hub) < 1) c = mul(c, 0.6);
        if (rr < hub) { c = [86, 96, 110]; ht = 11; if (rr < 3) c = [30, 34, 40]; }
        if (Math.abs(rr - hub * 0.65) < 0.8 && ((((th * 6) / (Math.PI * 2)) % 1 + 1) % 1) < 0.2) { c = [140, 150, 165]; ht = 12; }
        const lit = 0.9 + 0.2 * (-(dx + dy) / (rr + 1)) * 0.5;
        Lr.set(x, y, mul(c, lit * (0.95 + Q.hash2(x, y, f) * 0.08)), ht, sp);
      }
      frames.push(Lr.toGfx(false));
    }
    return { frames, per, S };
  }
  function fanFrames(fan, nf) {
    const S = fan.r * 2 + 2, frames = [], per = Math.PI / 2;
    for (let f = 0; f < nf; f++) {
      const Lr = new Q.Layer(S, S), off = (f / nf) * per, c0 = S / 2;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const dx = x + 0.5 - c0, dy = y + 0.5 - c0, rr = Math.hypot(dx, dy);
        if (rr > fan.r - 0.5) continue;
        const th = Math.atan2(dy, dx) - off - rr * 0.06;
        const bp = (((th / per) % 1) + 1) % 1;
        if (rr > 3.2 && bp > 0.42) continue;
        const c = rr <= 3.2 ? [96, 106, 120] : mul([62, 70, 82], 0.8 + bp * 0.6);
        Lr.set(x, y, c, rr <= 3.2 ? 8 : 6 + bp * 2, 100);
      }
      frames.push(Lr.toGfx(false));
    }
    return { frames, per, S };
  }

  A.build = function () {
    const t0 = performance.now();
    A.wall = buildWall();
    A.tiles = buildTiles();
    A.far = buildFar();
    A.fg = buildFg();
    const P = Q.L.props;
    A.gears = P.gears.map((g, i) => gearFrames(g, i === 0 ? 24 : 16, i === 0 ? 7 : 0));
    A.fans = P.fans.map((f) => fanFrames(f, 8));
    A.buildMs = performance.now() - t0;
  };
})();
