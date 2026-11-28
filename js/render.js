'use strict';
// 渲染：Canvas2D 画 G-buffer → WebGL2 法线光照 + 阴影步进 + 体积雾 → 泛光 → 后期合成
(function () {
  const { BW, BH, M, W, H } = Q;
  const R = (Q.R = {});
  const MAXL = 32;

  const VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID<<1)&2), float(gl_VertexID&2)); gl_Position = vec4(p*2.0-1.0, 0.0, 1.0); }`;

  const LIGHT_FS = `#version 300 es
precision highp float;
uniform sampler2D uAlb, uNrm, uEmi, uOcc;
uniform vec2 uOccOff, uOccRes, uCam;
uniform int uNL;
uniform vec4 uLP[${MAXL}], uLC[${MAXL}], uLD[${MAXL}];
uniform vec3 uAmb; uniform float uFog, uTime;
out vec4 o;
float hgt(ivec2 q){ return texelFetch(uNrm, q, 0).r * 32.0; }
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float occ(vec2 p){ return texture(uOcc, (p + uOccOff)/uOccRes).r; }
float shadow(vec2 p, vec2 lp, bool solid){
  vec2 d = lp - p; float len = length(d);
  int steps = int(clamp(len/2.6, 2.0, 64.0));
  float sl = len/float(steps);
  vec2 st = d/float(steps); vec2 q = p + st*0.5; float acc = 0.0, din = 0.0; bool inside = solid;
  for(int s=0;s<64;s++){
    if(s>=steps) break;
    float o = occ(q);
    if(inside){ if(o > 0.5) din += sl; else { inside = false; acc += o; } }
    else acc += o;
    q += st;
  }
  return exp(-acc*sl*0.5) * exp(-din*0.05);
}
void main(){
  ivec2 ip = ivec2(gl_FragCoord.xy);
  vec2 p = gl_FragCoord.xy;
  vec3 alb = texelFetch(uAlb, ip, 0).rgb;
  vec4 N4 = texelFetch(uNrm, ip, 0);
  float hL=hgt(ip+ivec2(-1,0)), hR=hgt(ip+ivec2(1,0)), hU=hgt(ip+ivec2(0,-1)), hD=hgt(ip+ivec2(0,1));
  vec2 g = clamp(vec2(hR-hL, hD-hU)*0.5, -2.2, 2.2);
  vec3 N = normalize(vec3(-g.x, -g.y, 1.0));
  float spec = N4.g;
  float isChar = step(0.9, N4.b);
  bool solid = occ(p) > 0.5 && isChar < 0.5;
  vec3 col = alb * uAmb * (0.78 + 0.32*(-N.y)) * (1.0 + 1.6*isChar);
  vec3 fog = vec3(0.0);
  vec2 wp = p + uCam;
  float fn = 0.35 + 1.1*vn(wp*0.018 + vec2(uTime*0.12, -uTime*0.04)) * (0.5 + vn(wp*0.05 - vec2(uTime*0.09, 0.0)));
  for(int i=0;i<${MAXL};i++){
    if(i>=uNL) break;
    vec4 LP = uLP[i], LC = uLC[i], LD = uLD[i];
    vec2 d = LP.xy - p; float dist = length(d);
    if(dist > LP.w) continue;
    float att = 1.0 - dist/LP.w; att *= att;
    float cone = 1.0;
    if(LD.w > -1.5){ float cd = dot(-d/max(dist,0.001), LD.xy); cone = smoothstep(LD.w, LD.z, cd); if(cone <= 0.001) continue; }
    float sh = LC.w > 0.5 ? shadow(p, LP.xy, solid) : 1.0;
    sh = mix(sh, 1.0, 0.45*isChar);
    vec3 L = normalize(vec3(d, LP.z));
    float ndl = max(dot(N, L), 0.0);
    float dif = mix(ndl, floor(ndl*4.0+0.5)/4.0, 0.4);
    vec3 Hh = normalize(L + vec3(0.0,0.0,1.0));
    float sp = pow(max(dot(N,Hh),0.0), 26.0) * spec * 2.6;
    vec3 lc = LC.rgb * att * cone * sh;
    col += alb * lc * dif + lc * sp;
    float fa = 1.0 - dist/LP.w;
    fog += LC.rgb * fa*fa*fa * cone * sh;
  }
  vec3 E = texelFetch(uEmi, ip, 0).rgb;
  o = vec4(col + fog*uFog*fn + E*1.5, 1.0);
}`;

  const BRIGHT_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc; uniform vec2 uSrcRes; uniform float uThr;
out vec4 o;
void main(){
  vec2 uv = (gl_FragCoord.xy*2.0)/uSrcRes;
  vec3 c = texture(uSrc, uv).rgb;
  float l = max(c.r, max(c.g, c.b));
  o = vec4(c * smoothstep(uThr, uThr + 0.6, l), 1.0);
}`;
  const BLUR_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc; uniform vec2 uRes, uDir;
out vec4 o;
void main(){
  vec2 uv = gl_FragCoord.xy/uRes, t = uDir/uRes;
  vec3 c = texture(uSrc, uv).rgb*0.227;
  c += (texture(uSrc, uv + t*1.385).rgb + texture(uSrc, uv - t*1.385).rgb)*0.316;
  c += (texture(uSrc, uv + t*3.231).rgb + texture(uSrc, uv - t*3.231).rgb)*0.070;
  o = vec4(c, 1.0);
}`;

  const FINAL_FS = `#version 300 es
precision highp float;
uniform sampler2D uLit, uB1, uB2, uMA, uMB, uFg, uNrm;
uniform vec2 uScreen, uOff, uBRes, uSub; uniform float uScale;
uniform float uAim, uStop, uSlow, uFlash, uInv, uDead, uTime, uChroma, uGlitch;
uniform vec3 uStopWave;
uniform vec4 uRip[8]; uniform int uNR;
out vec4 o;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
vec3 lit(vec2 b){ ivec2 q = clamp(ivec2(floor(b)), ivec2(0), ivec2(uBRes)-1); return texelFetch(uLit, q, 0).rgb; }
void main(){
  vec2 s = vec2(gl_FragCoord.x, uScreen.y - gl_FragCoord.y);
  vec2 q = (s - uOff)/uScale;
  if(q.x < 0.0 || q.y < 0.0 || q.x >= ${W}.0 || q.y >= ${H}.0){ o = vec4(0.0,0.0,0.0,1.0); return; }
  float stopMix = uStop;
  if(uStopWave.z >= 0.0){
    float d = length(q - uStopWave.xy);
    stopMix *= 1.0 - smoothstep(max(0.0, uStopWave.z - 6.0), uStopWave.z + 0.001, d);
  }
  if(uGlitch > 0.0){
    float band = floor(q.y/5.0), r = hash(vec2(band, floor(uTime*24.0)));
    if(r < uGlitch*0.45) q.x += (r - uGlitch*0.22)*uGlitch*40.0;
  }
  vec2 dq = vec2(0.0); float rc = 0.0;
  for(int i=0;i<8;i++){
    if(i>=uNR) break;
    vec4 Rp = uRip[i]; vec2 d = q - Rp.xy; float r = length(d);
    float w = 5.0 + Rp.z*0.12;
    float k = exp(-pow((r - Rp.z)/w, 2.0)) * Rp.w;
    dq += (r > 0.001 ? d/r : vec2(0.0)) * k * 5.0; rc += k;
  }
  q += dq;
  vec2 b = q + uSub;
  float ch = uChroma + rc*1.4;
  vec3 c;
  if(ch > 0.02){ vec2 dir = normalize(q - vec2(${W / 2}.0, ${H / 2}.0) + 0.001)*ch; c = vec3(lit(b + dir).r, lit(b).g, lit(b - dir).b); }
  else c = lit(b);
  ivec2 ib = clamp(ivec2(floor(b)), ivec2(0), ivec2(uBRes)-1);
  vec4 nr = texelFetch(uNrm, ib, 0);
  if(nr.b > 0.01 && nr.b < 0.8){
    float dd = floor(nr.b*255.0/16.0 + 0.5) - 1.0;
    float wob = sin(b.y*1.9 + uTime*2.6)*0.7 + sin(b.x*0.13 + uTime*1.3)*0.4;
    vec3 rcol = lit(vec2(b.x + wob, float(ib.y) - 2.0*dd - 0.5));
    c += rcol * (1.0 - dd/11.0) * 0.55 * nr.g * 1.3;
  }
  vec2 uv = b / uBRes;
  c += texture(uB1, uv).rgb*0.85 + texture(uB2, uv).rgb*0.9;
  vec3 ma3 = texelFetch(uMA, ib, 0).rgb, mb3 = texelFetch(uMB, ib, 0).rgb;
  float mA = max(ma3.r, max(ma3.g, ma3.b)), mB = max(mb3.r, max(mb3.g, mb3.b));
  float lum = dot(c, vec3(0.299,0.587,0.114));
  c = mix(c, vec3(lum)*vec3(0.82,0.95,1.12), uSlow*0.3);
  float fa = uAim*(1.0 - mA);
  c = mix(c, vec3(lum)*vec3(0.78,0.9,1.05), fa*0.38);
  c *= 1.0 - fa*0.3;
  c += uAim*mA*c*0.25;
  float fs = stopMix*(1.0 - mB);
  vec3 cs = vec3(pow(lum, 0.9))*vec3(0.58,0.8,1.08);
  cs += vec3(0.02,0.05,0.08);
  c = mix(c, cs, fs);
  c = mix(c, vec3(1.0) - clamp(c, 0.0, 1.0), uInv);
  vec4 fg = texelFetch(uFg, ib, 0);
  c = mix(c, fg.rgb, fg.a*0.96);
  c += uFlash*vec3(0.75,0.92,1.0);
  c = mix(c, vec3(lum)*vec3(1.15,0.42,0.42), uDead*0.65);
  c = (c*(2.51*c + 0.03))/(c*(2.43*c + 0.59) + 0.14);
  vec2 vq = q/vec2(${W}.0, ${H}.0) - 0.5;
  c *= 1.0 - dot(vq, vq)*(0.75 + uAim*0.7 + stopMix*0.6);
  if(uScale >= 2.5){ float fy = fract(b.y); c *= 0.94 + 0.06*smoothstep(0.0,0.3,fy)*smoothstep(1.0,0.7,fy); }
  c += (hash(s + fract(uTime*7.3)*91.0) - 0.5)*(0.03 + stopMix*0.04 + uDead*0.08);
  o = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

  function compile(gl, src, type) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src.split('\n').map((l, i) => i + 1 + ': ' + l).join('\n'));
    return s;
  }
  function program(gl, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, VS, gl.VERTEX_SHADER));
    gl.attachShader(p, compile(gl, fs, gl.FRAGMENT_SHADER));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i), nm = info.name.replace(/\[0\]$/, ''); u[nm] = gl.getUniformLocation(p, info.name); }
    return { p, u };
  }
  function tex(gl, w, h, fmt, filter) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (fmt === 'f16') gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return t;
  }
  function fbo(gl, w, h, fmt) {
    const t = tex(gl, w, h, fmt, gl.LINEAR), f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f, w, h };
  }

  R.init = function () {
    const cv = document.getElementById('gl');
    const gl = cv.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false });
    if (!gl) throw new Error('需要 WebGL2');
    R.gl = gl; R.cv = cv;
    const f16 = !!gl.getExtension('EXT_color_buffer_float');
    const fmt = f16 ? 'f16' : 'u8';
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    R.vao = gl.createVertexArray(); gl.bindVertexArray(R.vao);
    R.pl = program(gl, LIGHT_FS); R.pb = program(gl, BRIGHT_FS); R.pblur = program(gl, BLUR_FS); R.pf = program(gl, FINAL_FS);
    R.lit = fbo(gl, BW, BH, fmt);
    const hw = Math.ceil(BW / 2), hh = Math.ceil(BH / 2), qw = Math.ceil(hw / 2), qh = Math.ceil(hh / 2);
    R.b1 = [fbo(gl, hw, hh, fmt), fbo(gl, hw, hh, fmt)];
    R.b2 = [fbo(gl, qw, qh, fmt), fbo(gl, qw, qh, fmt)];
    // 2D G-buffer
    R.alb = Q.canvas(BW, BH); R.nrm = Q.canvas(BW, BH); R.emi = Q.canvas(BW, BH);
    R.occ = Q.canvas(BW + 2 * M, BH + 2 * M); R.mA = Q.canvas(BW, BH); R.mB = Q.canvas(BW, BH); R.fg = Q.canvas(BW, BH);
    R.gtex = {};
    for (const k of ['alb', 'nrm', 'emi', 'occ', 'mA', 'mB', 'fg']) {
      const c = R[k].c;
      R.gtex[k] = tex(gl, c.width, c.height, 'u8', k === 'occ' ? gl.LINEAR : gl.NEAREST);
    }
    R.LP = new Float32Array(MAXL * 4); R.LC = new Float32Array(MAXL * 4); R.LD = new Float32Array(MAXL * 4);
    R.rip = new Float32Array(32);
    R.resize();
    addEventListener('resize', R.resize);
  };

  R.resize = function () {
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.floor(innerWidth * dpr), ch = Math.floor(innerHeight * dpr);
    R.cv.width = cw; R.cv.height = ch;
    let s = Math.min(cw / W, ch / H);
    if (s >= 2) s = Math.floor(s);
    R.scale = s;
    R.offX = Math.floor((cw - W * s) / 2); R.offY = Math.floor((ch - H * s) / 2);
    const hud = document.getElementById('hud');
    hud.style.left = R.offX / dpr + 'px'; hud.style.top = R.offY / dpr + 'px';
    hud.style.width = (W * s) / dpr + 'px'; hud.style.height = (H * s) / dpr + 'px';
  };

  // ---------- 每帧 G-buffer ----------
  R.begin = function (cx, cy) {
    R.cx = cx; R.cy = cy;
    const a = R.alb.x, n = R.nrm.x, e = R.emi.x, o = R.occ.x;
    a.globalCompositeOperation = 'source-over'; a.globalAlpha = 1; a.fillStyle = '#000'; a.fillRect(0, 0, BW, BH);
    n.globalCompositeOperation = 'source-over'; n.globalAlpha = 1; n.fillStyle = '#000'; n.fillRect(0, 0, BW, BH);
    e.globalCompositeOperation = 'source-over'; e.globalAlpha = 1; e.fillStyle = '#000'; e.fillRect(0, 0, BW, BH);
    o.globalCompositeOperation = 'source-over'; o.globalAlpha = 1; o.fillStyle = '#000'; o.fillRect(0, 0, o.canvas.width, o.canvas.height);
    for (const k of ['mA', 'mB']) { const x = R[k].x; x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.fillStyle = '#000'; x.fillRect(0, 0, BW, BH); }
    R.fg.x.clearRect(0, 0, BW, BH);
    R.lights = [];
  };
  // 画一个 Gfx：wx,wy 为左上角世界坐标
  R.gfx = function (g, wx, wy, o = {}) {
    const x = Math.round(wx - R.cx), y = Math.round(wy - R.cy);
    if (x > BW || y > BH || x + g.w < 0 || y + g.h < 0) return;
    if (o.alpha !== undefined) { R.alb.x.globalAlpha = o.alpha; R.nrm.x.globalAlpha = o.alpha; R.emi.x.globalAlpha = o.alpha; }
    R.alb.x.drawImage(g.alb.c, x, y);
    R.nrm.x.drawImage(g.ht.c, x, y);
    if (o.emAdd) { R.emi.x.globalCompositeOperation = 'lighter'; R.emi.x.drawImage(g.em.c, x, y); R.emi.x.globalCompositeOperation = 'source-over'; }
    else R.emi.x.drawImage(g.em.c, x, y);
    if (o.alpha !== undefined) { R.alb.x.globalAlpha = 1; R.nrm.x.globalAlpha = 1; R.emi.x.globalAlpha = 1; }
    if (o.occ && g.sil) { const oc = R.occ.x; oc.globalAlpha = o.occ; oc.globalCompositeOperation = 'lighter'; oc.drawImage(g.sil.c, x + M, y + M); oc.globalAlpha = 1; oc.globalCompositeOperation = 'source-over'; }
    if (o.mA && g.sil) { R.mA.x.globalAlpha = o.mA; R.mA.x.drawImage(g.sil.c, x, y); R.mA.x.globalAlpha = 1; }
    if (o.mB && g.sil) { R.mB.x.globalAlpha = o.mB; R.mB.x.drawImage(g.sil.c, x, y); R.mB.x.globalAlpha = 1; }
  };
  R.light = function (wx, wy, z, col, inten, rad, opt = {}) {
    if (R.lights.length >= MAXL) return;
    const x = wx - R.cx, y = wy - R.cy;
    if (x < -M + 4 || y < -M + 4 || x > BW + M - 4 || y > BH + M - 4) return;
    if (x + rad < 0 || y + rad < 0 || x - rad > BW || y - rad > BH) return;
    R.lights.push({ x, y, z, r: col[0] * inten, g: col[1] * inten, b: col[2] * inten, rad, sh: opt.sh ? 1 : 0, dir: opt.dir, cone: opt.cone, pri: opt.pri || 0 });
  };

  R.flush = function (st) {
    const gl = R.gl;
    // 上传 G-buffer
    for (const k of ['alb', 'nrm', 'emi', 'occ', 'mA', 'mB', 'fg']) {
      gl.bindTexture(gl.TEXTURE_2D, R.gtex[k]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, R[k].c);
    }
    // 灯光（优先级排序后截断）
    const Ls = R.lights.sort((a, b) => b.pri - a.pri).slice(0, MAXL);
    R.LP.fill(0); R.LC.fill(0); R.LD.fill(0);
    Ls.forEach((l, i) => {
      R.LP.set([l.x + 0.5, l.y + 0.5, l.z, l.rad], i * 4);
      R.LC.set([l.r, l.g, l.b, l.sh], i * 4);
      if (l.dir) { const d = Math.hypot(l.dir[0], l.dir[1]) || 1; R.LD.set([l.dir[0] / d, l.dir[1] / d, l.cone[0], l.cone[1]], i * 4); }
      else R.LD.set([0, 0, 0, -2], i * 4);
    });
    R.nLights = Ls.length;
    // 光照
    gl.bindFramebuffer(gl.FRAMEBUFFER, R.lit.f); gl.viewport(0, 0, BW, BH);
    let P = R.pl; gl.useProgram(P.p);
    const bindT = (unit, t, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); };
    bindT(0, R.gtex.alb, P.u.uAlb); bindT(1, R.gtex.nrm, P.u.uNrm); bindT(2, R.gtex.emi, P.u.uEmi); bindT(3, R.gtex.occ, P.u.uOcc);
    gl.uniform2f(P.u.uOccOff, M, M); gl.uniform2f(P.u.uOccRes, BW + 2 * M, BH + 2 * M); gl.uniform2f(P.u.uCam, R.cx, R.cy);
    gl.uniform1i(P.u.uNL, Ls.length);
    gl.uniform4fv(P.u.uLP, R.LP); gl.uniform4fv(P.u.uLC, R.LC); gl.uniform4fv(P.u.uLD, R.LD);
    gl.uniform3f(P.u.uAmb, st.amb[0], st.amb[1], st.amb[2]); gl.uniform1f(P.u.uFog, st.fog); gl.uniform1f(P.u.uTime, st.worldT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // 泛光
    const pass = (prog, dst, setup) => { gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f); gl.viewport(0, 0, dst.w, dst.h); gl.useProgram(prog.p); setup(prog.u); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    pass(R.pb, R.b1[0], (u) => { bindT(0, R.lit.t, u.uSrc); gl.uniform2f(u.uSrcRes, BW, BH); gl.uniform1f(u.uThr, 0.62); });
    for (let k = 0; k < 2; k++) {
      pass(R.pblur, R.b1[1], (u) => { bindT(0, R.b1[0].t, u.uSrc); gl.uniform2f(u.uRes, R.b1[0].w, R.b1[0].h); gl.uniform2f(u.uDir, 1, 0); });
      pass(R.pblur, R.b1[0], (u) => { bindT(0, R.b1[1].t, u.uSrc); gl.uniform2f(u.uRes, R.b1[0].w, R.b1[0].h); gl.uniform2f(u.uDir, 0, 1); });
    }
    pass(R.pb, R.b2[0], (u) => { bindT(0, R.b1[0].t, u.uSrc); gl.uniform2f(u.uSrcRes, R.b1[0].w, R.b1[0].h); gl.uniform1f(u.uThr, 0.0); });
    for (let k = 0; k < 2; k++) {
      pass(R.pblur, R.b2[1], (u) => { bindT(0, R.b2[0].t, u.uSrc); gl.uniform2f(u.uRes, R.b2[0].w, R.b2[0].h); gl.uniform2f(u.uDir, 1.5, 0); });
      pass(R.pblur, R.b2[0], (u) => { bindT(0, R.b2[1].t, u.uSrc); gl.uniform2f(u.uRes, R.b2[0].w, R.b2[0].h); gl.uniform2f(u.uDir, 0, 1.5); });
    }
    // 合成
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, R.cv.width, R.cv.height);
    P = R.pf; gl.useProgram(P.p);
    bindT(0, R.lit.t, P.u.uLit); bindT(1, R.b1[0].t, P.u.uB1); bindT(2, R.b2[0].t, P.u.uB2);
    bindT(3, R.gtex.mA, P.u.uMA); bindT(4, R.gtex.mB, P.u.uMB); bindT(5, R.gtex.fg, P.u.uFg); bindT(6, R.gtex.nrm, P.u.uNrm);
    gl.uniform2f(P.u.uScreen, R.cv.width, R.cv.height); gl.uniform2f(P.u.uOff, R.offX, R.offY);
    gl.uniform2f(P.u.uBRes, BW, BH); gl.uniform2f(P.u.uSub, st.subX, st.subY); gl.uniform1f(P.u.uScale, R.scale);
    for (const [k, v] of Object.entries({ uAim: st.aim, uStop: st.stop, uSlow: st.slow, uFlash: st.flash, uInv: st.inv, uDead: st.dead, uTime: st.realT, uChroma: st.chroma, uGlitch: st.glitch })) gl.uniform1f(P.u[k], v);
    gl.uniform3f(P.u.uStopWave, ...st.stopWave);
    R.rip.fill(0);
    const rips = st.ripples.slice(0, 8);
    rips.forEach((r, i) => R.rip.set([r.x, r.y, r.r, r.s], i * 4));
    gl.uniform4fv(P.u.uRip, R.rip); gl.uniform1i(P.u.uNR, rips.length);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
})();
