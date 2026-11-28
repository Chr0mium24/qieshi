'use strict';
// 软件像素光栅器：角色每帧在这里逐像素画出 反照率/高度/高光/自发光，再转成画布贴进 G-buffer
(function () {
  const { clamp } = Q;

  Q.mat = (hex, o = {}) => ({
    c: Array.isArray(hex) ? hex : Q.hex(hex),
    s: o.s ?? 30, e: o.e || null, hb: o.hb ?? 10, amp: o.amp ?? 1, flat: !!o.flat,
  });
  Q.shadeMat = (m, k, o = {}) => ({ ...m, c: m.c.map((v) => v * k), ...o });

  class PBuf {
    constructor(w, h) {
      this.w = w; this.h = h;
      const n = w * h;
      this.c = new Float32Array(n * 3);
      this.a = new Uint8Array(n);
      this.ht = new Float32Array(n);
      this.sp = new Uint8Array(n);
      this.em = new Float32Array(n * 3);
      this.z = new Float32Array(n).fill(-1e9);
      this.pt = new Uint8Array(n);
      this.ox = 0; this.oy = 0; this.f = 1;
      this.x0 = 0; this.y0 = 0; this.x1 = w - 1; this.y1 = h - 1;
    }
    begin(ox, oy, f = 1) {
      const w = this.w;
      for (let y = Math.max(0, this.y0 - 1); y <= Math.min(this.h - 1, this.y1 + 1); y++) {
        for (let x = Math.max(0, this.x0 - 1); x <= Math.min(w - 1, this.x1 + 1); x++) {
          const i = y * w + x;
          this.a[i] = 0; this.z[i] = -1e9; this.pt[i] = 0;
          this.em[i * 3] = this.em[i * 3 + 1] = this.em[i * 3 + 2] = 0;
        }
      }
      this.ox = ox; this.oy = oy; this.f = f;
      this.x0 = w; this.y0 = this.h; this.x1 = -1; this.y1 = -1;
    }
    put(x, y, m, z, b, ny, r, pt) {
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
      const i = y * this.w + x;
      if (z < this.z[i]) return;
      this.z[i] = z; this.a[i] = 1; this.pt[i] = pt;
      const sh = m.flat ? 1 : 0.8 + 0.2 * b - 0.13 * ny * (1 - b * 0.4);
      const c = m.c, j = i * 3;
      this.c[j] = c[0] * sh; this.c[j + 1] = c[1] * sh; this.c[j + 2] = c[2] * sh;
      this.ht[i] = m.hb + b * r * m.amp;
      this.sp[i] = m.s;
      const e = m.e;
      if (e) { this.em[j] = e[0]; this.em[j + 1] = e[1]; this.em[j + 2] = e[2]; }
      else { this.em[j] = this.em[j + 1] = this.em[j + 2] = 0; }
      if (x < this.x0) this.x0 = x; if (x > this.x1) this.x1 = x;
      if (y < this.y0) this.y0 = y; if (y > this.y1) this.y1 = y;
    }
    // 胶囊：两端半径可不同；局部坐标（朝右、y 向下、原点在脚底）
    cap(ax, ay, bx, by, ra, rb, m, z, pt = 0) {
      const f = this.f;
      ax = this.ox + f * ax; bx = this.ox + f * bx; ay = this.oy + ay; by = this.oy + by;
      ra = Math.max(ra, 0.55); rb = Math.max(rb, 0.55);
      const rm = Math.max(ra, rb);
      const x0 = Math.floor(Math.min(ax, bx) - rm), x1 = Math.ceil(Math.max(ax, bx) + rm);
      const y0 = Math.floor(Math.min(ay, by) - rm), y1 = Math.ceil(Math.max(ay, by) + rm);
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-6;
      for (let y = y0; y <= y1; y++) {
        const py = y + 0.5;
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5;
          let t = ((px - ax) * dx + (py - ay) * dy) / L2;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const r = ra + (rb - ra) * t;
          const ex = px - (ax + dx * t), ey = py - (ay + dy * t), d2 = ex * ex + ey * ey;
          if (d2 > r * r) continue;
          const d = Math.sqrt(d2);
          this.put(x, y, m, z, Math.sqrt(Math.max(0, 1 - d2 / (r * r))), d > 1e-4 ? ey / d : 0, r, pt);
        }
      }
    }
    ell(cx, cy, rx, ry, m, z, pt = 0, rot = 0) {
      cx = this.ox + this.f * cx; cy = this.oy + cy; rot *= this.f;
      const R = Math.max(rx, ry) + 1, co = Math.cos(rot), si = Math.sin(rot);
      for (let y = Math.floor(cy - R); y <= Math.ceil(cy + R); y++) {
        for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++) {
          const ex = x + 0.5 - cx, ey = y + 0.5 - cy;
          const lx = ex * co + ey * si, ly = -ex * si + ey * co;
          const d2 = (lx * lx) / (rx * rx) + (ly * ly) / (ry * ry);
          if (d2 > 1) continue;
          const l = Math.hypot(ex, ey) || 1;
          this.put(x, y, m, z, Math.sqrt(1 - d2), (ey / l) * Math.sqrt(d2), Math.min(rx, ry), pt);
        }
      }
    }
    // 多边形（局部坐标数组 [x0,y0,x1,y1,...]），边缘做倒角
    poly(pts, m, z, pt = 0, bev = 1.4) {
      const P = [];
      for (let i = 0; i < pts.length; i += 2) P.push(this.ox + this.f * pts[i], this.oy + pts[i + 1]);
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (let i = 0; i < P.length; i += 2) {
        x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]);
      }
      const n = P.length / 2;
      for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) {
        const py = y + 0.5;
        for (let x = Math.floor(x0); x <= Math.ceil(x1); x++) {
          const px = x + 0.5;
          let inside = false, dmin = 1e9;
          for (let i = 0, j = n - 1; i < n; j = i++) {
            const xi = P[i * 2], yi = P[i * 2 + 1], xj = P[j * 2], yj = P[j * 2 + 1];
            if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
            const ex = xj - xi, ey = yj - yi, L2 = ex * ex + ey * ey || 1e-6;
            let t = ((px - xi) * ex + (py - yi) * ey) / L2;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const qx = px - xi - ex * t, qy = py - yi - ey * t;
            dmin = Math.min(dmin, qx * qx + qy * qy);
          }
          if (!inside) continue;
          this.put(x, y, m, z, Math.min(1, Math.sqrt(dmin) / bev), 0, bev, pt);
        }
      }
    }
    dot(x, y, m, z, pt = 0) {
      this.put(Math.floor(this.ox + this.f * x), Math.floor(this.oy + y), m, z, 1, 0, 0.6, pt);
    }
    line(x0, y0, x1, y1, m, z, pt = 0) {
      const L = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(L * 1.6) + 1;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        this.dot(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, m, z, pt);
      }
    }
    // 收尾：外描边 + 部件间选择性描边 + 着色效果
    finalize(o = {}) {
      const w = this.w, h = this.h, a = this.a, z = this.z, pt = this.pt, c = this.c;
      if (this.x1 < this.x0) return;
      const x0 = Math.max(0, this.x0 - 1), x1 = Math.min(w - 1, this.x1 + 1);
      const y0 = Math.max(0, this.y0 - 1), y1 = Math.min(h - 1, this.y1 + 1);
      const outl = [], dark = [];
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const i = y * w + x;
          if (!a[i]) {
            if ((x > 0 && a[i - 1] === 1) || (x < w - 1 && a[i + 1] === 1) || (y > 0 && a[i - w] === 1) || (y < h - 1 && a[i + w] === 1)) outl.push(i);
          } else {
            const zi = z[i] - 0.5, p = pt[i];
            if ((x > 0 && a[i - 1] && pt[i - 1] !== p && z[i - 1] < zi) || (x < w - 1 && a[i + 1] && pt[i + 1] !== p && z[i + 1] < zi) ||
                (y > 0 && a[i - w] && pt[i - w] !== p && z[i - w] < zi) || (y < h - 1 && a[i + w] && pt[i + w] !== p && z[i + w] < zi)) dark.push(i);
          }
        }
      }
      for (const i of dark) { c[i * 3] *= 0.66; c[i * 3 + 1] *= 0.68; c[i * 3 + 2] *= 0.74; }
      const ol = o.ol || [9, 11, 17], gl = o.glow;
      const white = (o.rim || 0) * (1 - (o.dim || 0) * 0.5);
      for (const i of outl) {
        a[i] = 2;
        c[i * 3] = ol[0]; c[i * 3 + 1] = ol[1]; c[i * 3 + 2] = ol[2];
        let hs = 0, n = 0;
        if (a[i - 1] === 1) { hs += this.ht[i - 1]; n++; }
        if (a[i + 1] === 1) { hs += this.ht[i + 1]; n++; }
        if (a[i - w] === 1) { hs += this.ht[i - w]; n++; }
        if (a[i + w] === 1) { hs += this.ht[i + w]; n++; }
        this.ht[i] = n ? hs / n - 2 : 0;
        this.sp[i] = 8; z[i] = -1e8;
        const j = i * 3;
        if (white) {
          this.em[j] = white + (gl ? gl[0] * 0.25 : 0);
          this.em[j + 1] = white + (gl ? gl[1] * 0.25 : 0);
          this.em[j + 2] = white + (gl ? gl[2] * 0.25 : 0);
        } else if (gl) {
          this.em[j] = gl[0]; this.em[j + 1] = gl[1]; this.em[j + 2] = gl[2];
        }
      }
      this.x0 = x0; this.x1 = x1; this.y0 = y0; this.y1 = y1;
      if (o.desat || o.tintA || o.flash || o.dim) {
        const tc = o.tint || [255, 255, 255];
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const i = y * w + x;
          if (!a[i]) continue;
          const j = i * 3;
          let r = c[j], g = c[j + 1], b = c[j + 2];
          if (o.desat) { const l = r * 0.3 + g * 0.59 + b * 0.11; r += (l - r) * o.desat; g += (l - g) * o.desat; b += (l - b) * o.desat; }
          if (o.tintA) { r += (tc[0] - r) * o.tintA; g += (tc[1] - g) * o.tintA; b += (tc[2] - b) * o.tintA; }
          if (o.flash) { r += (255 - r) * o.flash; g += (255 - g) * o.flash; b += (255 - b) * o.flash;
            this.em[j] += 90 * o.flash; this.em[j + 1] += 130 * o.flash; this.em[j + 2] += 150 * o.flash; }
          if (o.dim) { r *= 1 - o.dim; g *= 1 - o.dim; b *= 1 - o.dim; }
          c[j] = r; c[j + 1] = g; c[j + 2] = b;
          if (o.emTint) { this.em[j] += o.emTint[0]; this.em[j + 1] += o.emTint[1]; this.em[j + 2] += o.emTint[2]; }
        }
      }
    }
    // 输出到 Gfx（四张画布：反照率 / 高度+高光 / 自发光(不透明身体) / 剪影）
    toGfx(g) {
      const w = this.w, h = this.h;
      if (!g.alb || g.w !== w || g.h !== h) {
        g.w = w; g.h = h;
        for (const k of ['alb', 'ht', 'em', 'sil']) { g[k] = Q.canvas(w, h); g[k + 'D'] = g[k].x.createImageData(w, h); }
        g.px0 = 0; g.py0 = 0; g.px1 = w - 1; g.py1 = h - 1;
      }
      const A = g.albD.data, H = g.htD.data, E = g.emD.data, S = g.silD.data;
      // 清掉上次的包围盒
      for (let y = g.py0; y <= g.py1; y++) for (let x = g.px0; x <= g.px1; x++) {
        const j = (y * w + x) * 4;
        A[j + 3] = 0; H[j + 3] = 0; E[j + 3] = 0; S[j + 3] = 0;
      }
      const x0 = Math.max(0, this.x0), x1 = Math.min(w - 1, this.x1), y0 = Math.max(0, this.y0), y1 = Math.min(h - 1, this.y1);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const i = y * w + x;
        if (!this.a[i]) continue;
        const j = i * 4, k = i * 3;
        A[j] = this.c[k]; A[j + 1] = this.c[k + 1]; A[j + 2] = this.c[k + 2]; A[j + 3] = 255;
        H[j] = clamp(this.ht[i] * 8, 0, 255); H[j + 1] = this.sp[i]; H[j + 2] = 250; H[j + 3] = 255;
        E[j] = this.em[k]; E[j + 1] = this.em[k + 1]; E[j + 2] = this.em[k + 2]; E[j + 3] = 255;
        S[j] = 255; S[j + 1] = 255; S[j + 2] = 255; S[j + 3] = 255;
      }
      g.px0 = x0; g.px1 = Math.max(x0, x1); g.py0 = y0; g.py1 = Math.max(y0, y1);
      g.alb.x.putImageData(g.albD, 0, 0);
      g.ht.x.putImageData(g.htD, 0, 0);
      g.em.x.putImageData(g.emD, 0, 0);
      g.sil.x.putImageData(g.silD, 0, 0);
      g.empty = x1 < x0;
    }
    // 取样像素（死亡碎裂用）：返回世界坐标与颜色
    samples(wx0, wy0, step = 1) {
      const out = [];
      for (let y = this.y0; y <= this.y1; y += step) for (let x = this.x0; x <= this.x1; x += step) {
        const i = y * this.w + x;
        if (this.a[i] !== 1) continue;
        const k = i * 3;
        out.push({ x: wx0 + x, y: wy0 + y, c: [this.c[k], this.c[k + 1], this.c[k + 2]], e: this.em[k] + this.em[k + 1] + this.em[k + 2] > 30 ? [this.em[k], this.em[k + 1], this.em[k + 2]] : null });
      }
      return out;
    }
  }
  Q.PBuf = PBuf;

  // 大图层（关卡美术）：逐像素写，最后一次性转成画布
  class Layer {
    constructor(w, h) {
      this.w = w; this.h = h;
      const n = w * h;
      this.c = new Float32Array(n * 3);
      this.a = new Uint8Array(n);
      this.ht = new Float32Array(n);
      this.sp = new Uint8Array(n);
      this.rf = new Uint8Array(n);
      this.em = new Float32Array(n * 3);
      this.oc = new Float32Array(n);
    }
    idx(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? -1 : y * this.w + x; }
    set(x, y, c, h, s) {
      const i = this.idx(x, y);
      if (i < 0) return -1;
      this.c[i * 3] = c[0]; this.c[i * 3 + 1] = c[1]; this.c[i * 3 + 2] = c[2];
      this.a[i] = 1;
      if (h !== undefined) this.ht[i] = h;
      if (s !== undefined) this.sp[i] = s;
      return i;
    }
    mul(x, y, k) {
      const i = this.idx(x, y);
      if (i < 0) return;
      this.c[i * 3] *= k; this.c[i * 3 + 1] *= k; this.c[i * 3 + 2] *= k;
    }
    emit(x, y, e, add = false) {
      const i = this.idx(x, y);
      if (i < 0) return;
      if (add) { this.em[i * 3] += e[0]; this.em[i * 3 + 1] += e[1]; this.em[i * 3 + 2] += e[2]; }
      else { this.em[i * 3] = e[0]; this.em[i * 3 + 1] = e[1]; this.em[i * 3 + 2] = e[2]; }
    }
    toGfx(withOcc) {
      const w = this.w, h = this.h, g = { w, h };
      g.alb = Q.canvas(w, h); g.ht = Q.canvas(w, h); g.em = Q.canvas(w, h);
      const AD = g.alb.x.createImageData(w, h), HD = g.ht.x.createImageData(w, h), ED = g.em.x.createImageData(w, h), A = AD.data, H = HD.data, E = ED.data;
      let O, OD;
      if (withOcc) { O = Q.canvas(w, h); OD = O.x.createImageData(w, h); g.occ = O; }
      for (let i = 0; i < w * h; i++) {
        const j = i * 4, k = i * 3;
        if (this.a[i]) {
          A[j] = this.c[k]; A[j + 1] = this.c[k + 1]; A[j + 2] = this.c[k + 2]; A[j + 3] = 255;
          H[j] = clamp(this.ht[i] * 8, 0, 255); H[j + 1] = this.sp[i]; H[j + 2] = this.rf[i]; H[j + 3] = 255;
          E[j] = this.em[k]; E[j + 1] = this.em[k + 1]; E[j + 2] = this.em[k + 2]; E[j + 3] = 255;
        }
        if (OD) { const v = clamp(this.oc[i] * 255, 0, 255); OD.data[j] = OD.data[j + 1] = OD.data[j + 2] = v; OD.data[j + 3] = v > 0 ? 255 : 0; }
      }
      g.alb.x.putImageData(AD, 0, 0); g.ht.x.putImageData(HD, 0, 0); g.em.x.putImageData(ED, 0, 0);
      if (O) O.x.putImageData(OD, 0, 0);
      return g;
    }
  }
  Q.Layer = Layer;
})();
