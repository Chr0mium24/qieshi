'use strict';
// HUD：左轮弹巢、窃取时间环、技能图标、时停倒计时、死亡回卷、操作提示
(function () {
  const HU = (Q.HUD = {});
  const { clamp } = Q;
  const FONT = {
    A: ['010', '101', '111', '101', '101'], D: ['110', '101', '101', '101', '110'], W: ['101', '101', '101', '111', '101'],
    S: ['011', '100', '010', '001', '110'], E: ['111', '100', '110', '100', '111'],
    R: ['110', '101', '110', '101', '101'], H: ['101', '101', '111', '101', '101'],
    1: ['010', '110', '010', '010', '111'], 2: ['110', '001', '010', '100', '111'],
    Mouse0: ['01110', '11001', '11001', '10001', '01110'],
    Mouse2: ['01110', '10011', '10011', '10001', '01110'],
  };
  const ICON = {
    lr: ['0010100', '0100010', '1111111', '0100010', '0010100'],
    up: ['0001000', '0011100', '0101010', '0001000', '0001000', '0001000'],
    down: ['0001000', '0001000', '0001000', '0101010', '0011100', '0001000'],
    roll: ['0011100', '0100010', '1000001', '1000101', '0100110', '0011110'],
    aim: ['0001000', '0001000', '1100011', '0001000', '0001000'],
    fire: ['0000000', '1100110', '0001111', '1100110', '0000000'],
    slash: ['0000011', '0000110', '0101100', '0011000', '0110100', '1100000'],
    hour: ['1111111', '0100010', '0011100', '0001000', '0011100', '0100010', '1111111'],
    rew: ['0010001', '0110011', '1110111', '0110011', '0010001'],
  };
  HU.init = function () {
    HU.cv = document.getElementById('hud');
    HU.x = HU.cv.getContext('2d');
    HU.x.imageSmoothingEnabled = false;
    HU.spin = 0; HU.empty = 0; HU.helpK = 0; HU.letterbox = 0;
    const { c, x } = Q.canvas(200, 80);
    x.fillStyle = '#fff'; x.font = '900 60px "PingFang SC","Microsoft YaHei",sans-serif';
    x.textBaseline = 'middle'; x.textAlign = 'center';
    x.fillText('窃时', 100, 42);
    const pixels = x.getImageData(0, 0, 200, 80);
    for (let i = 3; i < pixels.data.length; i += 4) pixels.data[i] = pixels.data[i] > 110 ? 255 : 0;
    x.putImageData(pixels, 0, 0);
    HU.title = ['#ff3a6a', '#5ef0ff', '#eafcff'].map((color) => {
      const layer = Q.canvas(200, 80);
      layer.x.drawImage(c, 0, 0);
      layer.x.globalCompositeOperation = 'source-in';
      layer.x.fillStyle = color; layer.x.fillRect(0, 0, 200, 80);
      return layer.c;
    });
  };
  HU.cyl = function (fired) { if (fired) HU.spin += Math.PI / 3; };

  const bmp = (x, rows, px, py, col, s = 1) => {
    x.fillStyle = col;
    rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (r[i] === '1') x.fillRect(px + i * s, py + j * s, s, s); });
  };
  function keycap(x, px, py, ch, w = 11) {
    x.fillStyle = 'rgba(10,14,22,0.85)'; x.fillRect(px, py, w, 11);
    x.fillStyle = '#5b6b80'; x.fillRect(px, py, w, 1); x.fillRect(px, py, 1, 11); x.fillRect(px + w - 1, py, 1, 11);
    x.fillStyle = '#2c3646'; x.fillRect(px, py + 10, w, 1);
    if (ch === 'SPACE') { x.fillStyle = '#cfe6ff'; x.fillRect(px + 3, py + 6, w - 6, 1); x.fillRect(px + 3, py + 5, 1, 1); x.fillRect(px + w - 4, py + 5, 1, 1); }
    else if (ch === 'SHIFT') bmp(x, ['010', '111', '010', '010'], px + Math.floor((w - 3) / 2), py + 3, '#cfe6ff');
    else bmp(x, FONT[ch], px + Math.floor((w - FONT[ch][0].length) / 2), py + 3, '#cfe6ff');
  }
  function legend(x, cx, y, a) {
    x.save();
    x.globalAlpha = a;
    const rows = [
      [[['A', 'D'], 'lr'], [['W', 'SPACE'], 'up'], [['S'], 'down'], [['SHIFT'], 'roll']],
      [[['Mouse2'], 'aim'], [['Mouse0'], 'fire'], [['E'], 'slash'], [['R'], 'rew']],
      [[['1'], 'slash'], [['2'], 'hour']],
    ];
    rows.forEach((row, ri) => {
      let w = 0;
      for (const [keys] of row) w += keys.reduce((s, k) => s + (k === 'SPACE' ? 19 : k === 'SHIFT' ? 15 : 11) + 2, 0) + 12 + 14;
      let px = Math.round(cx - w / 2);
      for (const [keys, ic] of row) {
        for (const k of keys) { const kw = k === 'SPACE' ? 19 : k === 'SHIFT' ? 15 : 11; keycap(x, px, y + ri * 18, k, kw); px += kw + 2; }
        bmp(x, ICON[ic], px + 2, y + ri * 18 + 2, '#7fe9ff');
        px += 12 + 14;
      }
    });
    x.restore();
  }

  HU.draw = function (G, dt) {
    const x = HU.x, pl = G.pl, t = G.realT;
    x.clearRect(0, 0, 640, 360);
    const cinematic = G.stop.phase !== 'none' || G.stopFinishPending;
    HU.letterbox = Q.approach(HU.letterbox, cinematic ? 1 : 0, dt / 0.24);
    const bar = (Q.H - Q.W * 9 / 21) / 2 * Q.smooth(HU.letterbox);
    if (bar > 0) {
      x.fillStyle = '#000';
      x.fillRect(0, 0, Q.W, bar);
      x.fillRect(0, Q.H - bar, Q.W, bar);
    }
    HU.spin *= Math.exp(-dt * 14);
    HU.empty = Math.max(0, HU.empty - dt);
    HU.helpK = Q.damp(HU.helpK, G.help ? 1 : 0, 10, dt);
    if (G.mode === 'title') {
      x.fillStyle = 'rgba(2,4,8,0.55)'; x.fillRect(0, 0, 640, 360);
      const gy = 104;
      x.globalAlpha = 0.8;
      x.drawImage(HU.title[0], 218 + (Math.sin(t * 3.1) > 0.92 ? 3 : 0), gy - 40);
      x.drawImage(HU.title[1], 222, gy - 40);
      x.globalAlpha = 1; x.drawImage(HU.title[2], 220, gy - 40);
      x.fillStyle = '#5ef0ff'; x.fillRect(250, gy + 32, 140, 1); x.fillStyle = 'rgba(94,240,255,0.3)'; x.fillRect(230, gy + 34, 180, 1);
      for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + i * Math.PI / 3; x.fillStyle = '#5ef0ff'; x.fillRect(320 + Math.round(Math.cos(a) * 6) - 1, gy + 50 + Math.round(Math.sin(a) * 6) - 1, 2, 2); }
      legend(x, 320, 205, 1);
      if (Math.sin(t * 4) > -0.2) { x.fillStyle = '#eafcff'; for (let i = 0; i < 5; i++) x.fillRect(316 + i, 300 + i, 1, 10 - i * 2); }
      return;
    }
    // ---- 弹巢 ----
    const cx = 30, cy = 30, stopA = G.stop.phase === 'active';
    x.fillStyle = 'rgba(6,9,14,0.75)'; x.beginPath(); x.arc(cx, cy, 15, 0, 7); x.fill();
    const steal = 1 - G.markScale;
    x.lineWidth = 2;
    x.strokeStyle = 'rgba(94,240,255,0.15)'; x.beginPath(); x.arc(cx, cy, 17, 0, 7); x.stroke();
    if (steal > 0.005) { x.strokeStyle = '#5ef0ff'; x.beginPath(); x.arc(cx, cy, 17, -Math.PI / 2, -Math.PI / 2 + steal * Math.PI * 2); x.stroke(); }
    if (stopA) {
      const k = clamp(G.stop.remaining / G.stop.duration, 0, 1);
      x.strokeStyle = '#ffe6a0'; x.lineWidth = 1; x.beginPath(); x.arc(cx, cy, 21, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); x.stroke();
    }
    x.fillStyle = '#2a3240'; x.beginPath(); x.arc(cx, cy, 12, 0, 7); x.fill();
    x.fillStyle = '#3a4456'; x.beginPath(); x.arc(cx - 1, cy - 1, 11, 0, 7); x.fill();
    x.fillStyle = '#1a2029'; x.beginPath(); x.arc(cx, cy, 2.5, 0, 7); x.fill();
    const shake = HU.empty > 0 ? Math.sin(t * 80) * 2 * HU.empty / 0.3 : 0;
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + i * (Math.PI / 3) + HU.spin, px = cx + shake + Math.cos(a) * 7.5, py = cy + Math.sin(a) * 7.5;
      x.fillStyle = '#0a0d13'; x.beginPath(); x.arc(px, py, 3.1, 0, 7); x.fill();
      if (i < pl.ammo) {
        x.fillStyle = stopA ? '#ffe6a0' : '#5ef0ff'; x.beginPath(); x.arc(px, py, 2.5, 0, 7); x.fill();
        x.fillStyle = '#f2fdff'; x.fillRect(Math.round(px) - 1, Math.round(py) - 1, 1, 1);
      } else if (i === pl.ammo && pl.ammo < 6) {
        const k = clamp(pl.ammoT / 1.5, 0, 1);
        x.strokeStyle = stopA ? '#ffe6a0' : '#5ef0ff'; x.lineWidth = 1; x.beginPath(); x.arc(px, py, 2, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); x.stroke();
      }
    }
    // ---- 技能 ----
    const enabled = [G.skills.slash, G.skills.stop];
    const ready1 = G.skills.slash && pl.target && pl.target.marks > 0 && pl.ammo > 0 && G.stop.phase === 'none';
    for (let i = 0; i < 2; i++) {
      const px = 54 + i * 15, py = 16;
      x.fillStyle = 'rgba(6,9,14,0.75)'; x.fillRect(px - 2, py - 2, 13, 13);
      let col = enabled[i] ? '#5ef0ff' : '#49586b';
      if (i === 0 && ready1) col = Math.sin(t * 16) > 0 ? '#ffffff' : '#5ef0ff';
      if (i === 1 && stopA) col = '#ffe6a0';
      bmp(x, i === 0 ? ICON.slash : ICON.hour, px + 1, py + (i === 0 ? 1 : 0), col);
    }
    const n = G.totalMarks();
    for (let i = 0; i < G.STOP_MARKS; i++) {
      const px = 66 + (i - (G.STOP_MARKS - 1) / 2) * 16, py = 37;
      x.fillStyle = G.skills.stop && i < n ? '#5ef0ff' : '#2b3646';
      x.fillRect(px - 3, py - 1, 6, 2); x.fillRect(px - 1, py - 3, 2, 6);
    }
    // ---- 死亡：回卷符号 ----
    if (pl.dead) {
      const k = clamp(G.deadT / 0.35, 0, 1), p = clamp(G.deadT / 1.4, 0, 1);
      x.globalAlpha = k;
      x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(0, 160, 640, 40);
      const s = 3, bx = 320 - 11 * s / 2 * 1.3;
      bmp(x, ICON.rew, Math.round(bx), 180 - 8, Math.sin(t * 10) > 0 ? '#ff5a5a' : '#ffffff', s);
      x.fillStyle = '#ff5a5a'; x.fillRect(270, 200, Math.round(100 * p), 1);
      x.globalAlpha = 1;
    }
    if (G.glitch > 0) {
      for (let i = 0; i < 12; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '94,240,255' : '255,60,100'},${G.glitch * 0.5})`; x.fillRect(0, (Math.random() * 360) | 0, 640, 1 + ((Math.random() * 3) | 0)); }
    }
    if (HU.helpK > 0.01) { x.fillStyle = `rgba(2,4,8,${0.6 * HU.helpK})`; x.fillRect(0, 198, 640, 62); legend(x, 320, 205, HU.helpK); }
    if (G.cleared > 0) {
      const k = clamp(G.cleared, 0, 1);
      x.globalAlpha = k; x.strokeStyle = '#5ef0ff'; x.lineWidth = 1;
      for (const [r, a] of [[6, 1], [11, 0.6], [17, 0.3]]) { x.globalAlpha = k * a; x.save(); x.translate(320, 180); x.rotate(Math.PI / 4); x.strokeRect(-r, -r, r * 2, r * 2); x.restore(); }
      x.globalAlpha = 1;
    }
  };
})();
