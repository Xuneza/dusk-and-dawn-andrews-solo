/* SPDX-License-Identifier: MPL-2.0
 * Dusk & Dawn: Andrew's Solo. Built by andrew_edition/build.mjs; edit that, not this file. */
(function () {
  'use strict';

  var W = 860, H = 360, GROUND_Y = 286;
  var INTRO_SEC = 6.0, PHASE_SEC = 100.0, PHASE_COUNT = 12;
  var CYCLE_SEC = PHASE_COUNT * PHASE_SEC, TOTAL_SEC = INTRO_SEC + CYCLE_SEC;
  var TAU = Math.PI * 2;

  var canvas = document.getElementById('stage');
  var ctx = canvas.getContext('2d', { alpha: false });
  var imgData = null, bufMain = null, bufA = null, bufB = null, snap = null;
  var px = null, p32 = null, TW = 0, TH = 0;   /* current draw target */
  var LAY = {}, sprites = {}, puddle = null;

  function mkBuf(w, h, u8) { u8 = u8 || new Uint8ClampedArray(w * h * 4); return { u8: u8, u32: new Uint32Array(u8.buffer), w: w, h: h }; }
  function target(b) { px = b.u8; p32 = b.u32; TW = b.w; TH = b.h; }

  function resizeCanvas() {
    var vw = window.innerWidth || 3440, vh = window.innerHeight || 1440;
    var S = vw >= vh ? Math.max(1, Math.round(vh / 360)) : Math.max(1, Math.round(vw / 300));
    /* small widgets: shrink the whole picture instead of cropping it */
    var small = Math.min(vw / 260, vh / 260); if (small < 1) S = small;
    if (canvas.style) canvas.style.imageRendering = S < 1 ? 'auto' : 'pixelated';
    var nw = Math.max(240, Math.ceil(vw / S)), nh = Math.max(240, Math.ceil(vh / S));
    /* exact integer scale: the canvas may overhang by <1 art pixel, never stretches */
    if (canvas.style) { canvas.style.width = (nw * S) + 'px'; canvas.style.height = (nh * S) + 'px'; }
    if (nw === W && nh === H && imgData) return;
    W = nw; H = nh; canvas.width = W; canvas.height = H;
    imgData = ctx.createImageData(W, H);
    bufMain = mkBuf(W, H, imgData.data); bufA = mkBuf(W, H); bufB = mkBuf(W, H); snap = null; puddle = null; sprites = {};
    target(bufMain);

    GROUND_Y = Math.round(H * 0.7944);
    var P = H > W, heroX = Math.round(W * (P ? 0.30 : 0.36)), moundX = Math.round(W * (P ? 0.30 : 0.377));
    var tGrave = Math.round(W * 0.823);
    LAY = {
      isPortrait: P, scaleW: W / 860,
      moonX: Math.round(W * 0.50), moonY: Math.round(H * 0.228), moonScale: P ? 0.82 : 1,
      heroX: heroX, campX: heroX + 38,
      walkX: Math.round(W * (P ? 0.34 : 0.372)), walkSpan: Math.round(W * 0.112),
      moundX: moundX, stoneX: moundX + 48,
      towerX: [Math.round(W * 0.137), Math.round(W * 0.833), Math.round(W * 0.81), tGrave],
      volcanoX: Math.round(W * 0.191), volcanoTop: Math.max(40, GROUND_Y - 172),
      townX: Math.round(W * 0.744), millX: Math.round(W * 0.62), mausX: Math.round(W * 0.19),
      gateX: Math.max(moundX + 100, tGrave - 122),
      introX: Math.round(W * 0.30), introSpan: 52
    };
  }

  /* ---- Maths, noise ---- */
  var BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(function (v) { return (v + 0.5) / 16; });
  function bayer(x, y) { return BAYER4[((y & 3) << 2) | (x & 3)]; }
  function hash32(a, b) {
    var x = (a ^ Math.imul(b, 0x9E3779B9) ^ 0xA511E9B3) >>> 0;
    x ^= x >>> 16; x = Math.imul(x, 0x7FEB352D) >>> 0;
    x ^= x >>> 15; x = Math.imul(x, 0x846CA68B) >>> 0;
    x ^= x >>> 16; return x >>> 0;
  }
  function h01(a, b) { return hash32(a, b) / 4294967296; }
  function noise1(x, s) { var i = Math.floor(x), f = x - i; f = f * f * (3 - 2 * f); return h01(s, i) * (1 - f) + h01(s, i + 1) * f; }
  function noise2(x, y, s) {
    var iy = Math.floor(y), f = y - iy; f = f * f * (3 - 2 * f);
    return noise1(x, s + iy * 7919) * (1 - f) + noise1(x, s + (iy + 1) * 7919) * f;
  }
  function clamp(x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function frac(x) { return x - Math.floor(x); }
  function mod(a, n) { return ((a % n) + n) % n; }
  function mixC(a, b, t) { t = clamp(t, 0, 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function mulC(a, b) { return [a[0] * b[0], a[1] * b[1], a[2] * b[2]]; }
  function pack(c) { return ((255 << 24) | (clamp(c[2] + 0.5, 0, 255) << 16) | (clamp(c[1] + 0.5, 0, 255) << 8) | clamp(c[0] + 0.5, 0, 255)) >>> 0; }
  function wrap(base, off, span, pad) { return mod(base - off, span) - pad; }
  function gust(x, T) { return Math.sin(x * 0.021 - T * 1.15) * 0.6 + Math.sin(x * 0.047 - T * 1.9 + 1.3) * 0.4; }
  /* flame/lantern flicker: smooth noise, never a metronomic sine */
  function flick(T, s) { return noise1(T * 5.5, 900 + s) * 0.65 + noise1(T * 13, 950 + s) * 0.35; }

  /* ---- Primitives (clip to current target) ---- */
  function pset(x, y, c) {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= TW || y >= TH) return;
    p32[y * TW + x] = pack(c);
  }
  function pblend(x, y, c, a) {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= TW || y >= TH || a <= 0) return;
    if (a > 1) a = 1;
    var i = (y * TW + x) << 2, ia = 1 - a;
    px[i] = px[i] * ia + c[0] * a; px[i + 1] = px[i + 1] * ia + c[1] * a; px[i + 2] = px[i + 2] * ia + c[2] * a;
  }
  function padd(x, y, c, a) {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= TW || y >= TH || a <= 0) return;
    var i = (y * TW + x) << 2;
    px[i] += c[0] * a; px[i + 1] += c[1] * a; px[i + 2] += c[2] * a;
  }
  function rect(x, y, w, h, c) {
    x = Math.floor(x); y = Math.floor(y); w = Math.floor(w); h = Math.floor(h);
    var x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(TW, x + w), y1 = Math.min(TH, y + h), v = pack(c);
    if (x1 <= x0) return;
    for (var yy = y0; yy < y1; yy++) p32.fill(v, yy * TW + x0, yy * TW + x1);
  }
  function rectBlend(x, y, w, h, c, a) {
    if (a <= 0) return;
    x = Math.floor(x); y = Math.floor(y); w = Math.floor(w); h = Math.floor(h);
    var x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(TW, x + w), y1 = Math.min(TH, y + h), ia = 1 - a;
    var r = c[0] * a, g = c[1] * a, b = c[2] * a;
    for (var yy = y0; yy < y1; yy++) for (var i = (yy * TW + x0) << 2, e = (yy * TW + x1) << 2; i < e; i += 4) {
      px[i] = px[i] * ia + r; px[i + 1] = px[i + 1] * ia + g; px[i + 2] = px[i + 2] * ia + b;
    }
  }
  function ellipse(cx, cy, rx, ry, c) {
    cx = Math.round(cx); cy = Math.round(cy);
    for (var dy = -Math.floor(ry); dy <= ry; dy++) {
      var m = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry + 0.01))) + 0.3);
      rect(cx - m, cy + dy, m * 2 + 1, 1, c);
    }
  }
  function circle(cx, cy, r, c) { ellipse(cx, cy, r, r, c); }
  function line(x0, y0, x1, y1, c, a) {
    var n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (var i = 0; i <= n; i++) {
      var x = Math.round(x0 + (x1 - x0) * i / n), y = Math.round(y0 + (y1 - y0) * i / n);
      if (a === undefined) pset(x, y, c); else pblend(x, y, c, a);
    }
  }
  /* Tapered limb with a lit and a shaded side */
  var LX = 1;
  function limb(x0, y0, x1, y1, r0, r1, c, cd) {
    var R = Math.max(r0, r1), dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1e-6;
    var vc = pack(c), vd = pack(cd || c);
    var ax = Math.max(0, Math.floor(Math.min(x0, x1) - R)), bx = Math.min(TW - 1, Math.ceil(Math.max(x0, x1) + R));
    var ay = Math.max(0, Math.floor(Math.min(y0, y1) - R)), by = Math.min(TH - 1, Math.ceil(Math.max(y0, y1) + R));
    for (var y = ay; y <= by; y++) for (var x = ax; x <= bx; x++) {
      var t = clamp(((x - x0) * dx + (y - y0) * dy) / L2, 0, 1), ex = x - x0 - dx * t, ey = y - y0 - dy * t, r = r0 + (r1 - r0) * t;
      if (ex * ex + ey * ey <= r * r) p32[y * TW + x] = (ex * LX - ey * 0.55 < -r * 0.30) ? vd : vc;
    }
  }

  /* Soft light: smooth falloff, ordered-dither rounding, optional vertical squash */
  var FALL = new Float32Array(257);
  for (var fi = 0; fi <= 256; fi++) { var fq = 1 - Math.sqrt(fi / 256); FALL[fi] = fq * fq * (3 - 2 * fq) * 0.75 + fq * fq * fq * 0.25; }
  function halo(cx, cy, r, c, a, additive, squash, maxY) {
    if (r < 1.5 || a <= 0) return;
    squash = squash || 1; cx = Math.round(cx); cy = Math.round(cy);
    var k = 256 / (r * r), u = 256; while (u > 0 && FALL[u] * a < 0.004) u--;   /* skip the invisible rim */
    var re2 = r * r * (u + 1) / 257, ry = Math.sqrt(re2) * squash, y0 = Math.max(0, Math.ceil(cy - ry)), y1 = Math.min(maxY === undefined ? TH - 1 : maxY, TH - 1, Math.floor(cy + ry));
    for (var y = y0; y <= y1; y++) {
      var ey = (y - cy) / squash, ey2 = ey * ey, m = Math.floor(Math.sqrt(Math.max(0, re2 - ey2)));
      var x0 = Math.max(0, cx - m), x1 = Math.min(TW - 1, cx + m), i = (y * TW + x0) << 2, by = (y & 3) << 2;
      for (var x = x0; x <= x1; x++, i += 4) {
        var ex = x - cx, f = FALL[((ex * ex + ey2) * k) | 0] * a, d = BAYER4[by | (x & 3)] - 0.5;
        if (additive) { px[i] += c[0] * f + d; px[i + 1] += c[1] * f + d; px[i + 2] += c[2] * f + d; }
        else { px[i] += (c[0] - px[i]) * f + d; px[i + 1] += (c[1] - px[i + 1]) * f + d; px[i + 2] += (c[2] - px[i + 2]) * f + d; }
      }
    }
  }
  /* Vertical gradient with real per-pixel ordered dithering */
  function gradient(y0, y1, cols, levels) {
    var n = cols.length - 1, span = Math.max(1, y1 - y0), pat = [0, 0, 0, 0];
    for (var y = Math.max(0, y0); y < Math.min(TH, y1); y++) {
      var u = clamp((y - y0) / span, 0, 0.9999) * n, s = u | 0, q = (u - s) * levels, qi = q | 0, qf = q - qi;
      var a = pack(mixC(cols[s], cols[s + 1], qi / levels)), b = pack(mixC(cols[s], cols[s + 1], (qi + 1) / levels));
      for (var k = 0; k < 4; k++) pat[k] = qf > bayer(k, y) ? b : a;
      for (var x = 0, i = y * TW; x < TW; x++, i++) p32[i] = pat[x & 3];
    }
  }
  /* Filled ridge line with lit crest */
  function ridge(fn, base, c, crest, crestPx) {
    var v = pack(c), vc = pack(crest || c); crestPx = crestPx || 1;
    for (var x = 0; x < TW; x++) {
      var top = Math.max(0, Math.round(base - fn(x)));
      for (var y = top, i = top * TW + x; y < base; y++, i += TW)
        p32[i] = (y - top < crestPx || (y - top < crestPx + 3 && bayer(x, y) > 0.35 + (y - top - crestPx) * 0.2)) ? vc : v;
    }
  }
  /* Drifting mist with no rectangular edges */
  function mist(yc, half, c, a, T, speed, seed) {
    for (var x = 0; x < TW; x++) {
      var n = noise1((x + T * speed) * 0.011, seed) * 0.65 + noise1((x + T * speed * 1.7) * 0.031, seed + 5) * 0.35;
      var hh = half * (0.45 + n), aa = a * smoothstep(0.18, 0.85, n);
      if (aa < 0.01) continue;
      for (var y = Math.max(0, Math.ceil(yc - hh)); y <= Math.min(TH - 1, yc + hh); y++) {
        var q = 1 - Math.abs(y - yc) / hh, f = aa * q * q * (3 - 2 * q), i = (y * TW + x) << 2, d = bayer(x, y) - 0.5;
        px[i] += (c[0] - px[i]) * f + d; px[i + 1] += (c[1] - px[i + 1]) * f + d; px[i + 2] += (c[2] - px[i + 2]) * f + d;
      }
    }
  }
  function blade(x, y, h, bend, c) { for (var k = 0; k < h; k++) { var q = k / h; pset(x + Math.round(bend * q * q), y - k, c); } }

  /* ---- Tone sprites: shape cached once as palette indices, coloured at draw time ---- */
  function Tone(w, h, ox, oy) { this.w = w; this.h = h; this.ox = ox; this.oy = oy; this.d = new Uint8Array(w * h); }
  Tone.prototype.put = function (x, y, t) { x = Math.round(x) + this.ox; y = Math.round(y) + this.oy; if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = t; };
  Tone.prototype.get = function (x, y) { x += this.ox; y += this.oy; return (x >= 0 && y >= 0 && x < this.w && y < this.h) ? this.d[y * this.w + x] : 0; };
  Tone.prototype.box = function (x, y, w, h, t) { for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) this.put(x + i, y + j, t); };
  /* cluster of spheres shaded as one mass: tones 1 (shadow) .. 4 (light) */
  Tone.prototype.puffs = function (cs, floorY, rough, seed) {
    for (var y = -this.oy; y < this.h - this.oy; y++) for (var x = -this.ox; x < this.w - this.ox; x++) {
      if (y > floorY) continue;
      var best = -1, L = 0, wob = (noise2(x * 0.35, y * 0.35, seed) - 0.5) * rough;
      for (var i = 0; i < cs.length; i++) {
        var c = cs[i], dx = x - c[0], dy = y - c[1], r = c[2] + wob * 3, z2 = r * r - dx * dx - dy * dy;
        if (z2 > 0) { var z = Math.sqrt(z2); if (z > best) { best = z; L = (-dx * 0.42 - dy * 0.82 + z * 0.35) / r; } }
      }
      if (best < 0) continue;
      L += wob * 0.55 + (bayer(x + 64, y + 64) - 0.5) * 0.22;
      this.put(x, y, L > 0.72 ? 4 : (L > 0.38 ? 3 : (L > -0.02 ? 2 : 1)));
    }
    return this;
  };
  Tone.prototype.limb = function (x0, y0, x1, y1, r0, r1, t, tl) {
    var n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.5) + 1;
    for (var i = 0; i <= n; i++) {
      var q = i / n, r = lerp(r0, r1, q), cx = lerp(x0, x1, q), cy = lerp(y0, y1, q);
      for (var dy = -Math.ceil(r); dy <= r; dy++) for (var dx = -Math.ceil(r); dx <= r; dx++) if (dx * dx + dy * dy <= r * r + 0.2) this.put(cx + dx, cy + dy, dx < -r * 0.45 ? tl : t);
    }
  };
  Tone.prototype.draw = function (x, y, pal, alpha, mirror) {
    x = Math.round(x) - (mirror ? this.w - 1 - this.ox : this.ox); y = Math.round(y) - this.oy;
    if (x >= TW || x + this.w <= 0) return;
    var cols = pal.map(function (c) { return c ? pack(c) : 0; });
    for (var j = Math.max(0, -y); j < this.h && y + j < TH; j++) for (var i = Math.max(0, -x); i < this.w && x + i < TW; i++) {
      var t = this.d[j * this.w + (mirror ? this.w - 1 - i : i)];
      if (!t || !pal[t]) continue;
      var k = (y + j) * TW + x + i;
      if (alpha === undefined) p32[k] = cols[t];
      else { var c = pal[t], q = k << 2; px[q] += (c[0] - px[q]) * alpha; px[q + 1] += (c[1] - px[q + 1]) * alpha; px[q + 2] += (c[2] - px[q + 2]) * alpha; }
    }
  };
  function sprite(key, make) { return sprites[key] || (sprites[key] = make()); }

  /* ---- 5x7 bitmap font ---- */
  var FONT = {
    'A': ['01110','10001','10001','11111','10001','10001','10001'],
    'B': ['11110','10001','10001','11110','10001','10001','11110'],
    'C': ['01110','10001','10000','10000','10000','10001','01110'],
    'D': ['11100','10010','10001','10001','10001','10010','11100'],
    'E': ['11111','10000','10000','11110','10000','10000','11111'],
    'F': ['11111','10000','10000','11110','10000','10000','10000'],
    'G': ['01110','10001','10000','10111','10001','10001','01110'],
    'H': ['10001','10001','10001','11111','10001','10001','10001'],
    'I': ['01110','00100','00100','00100','00100','00100','01110'],
    'K': ['10001','10010','10100','11000','10100','10010','10001'],
    'L': ['10000','10000','10000','10000','10000','10000','11111'],
    'M': ['10001','11011','10101','10101','10001','10001','10001'],
    'N': ['10001','11001','10101','10011','10001','10001','10001'],
    'O': ['01110','10001','10001','10001','10001','10001','01110'],
    'P': ['11110','10001','10001','11110','10000','10000','10000'],
    'R': ['11110','10001','10001','11110','10100','10010','10001'],
    'S': ['01111','10000','10000','01110','00001','00001','11110'],
    'T': ['11111','00100','00100','00100','00100','00100','00100'],
    'U': ['10001','10001','10001','10001','10001','10001','01110'],
    'V': ['10001','10001','10001','10001','10001','01010','00100'],
    'W': ['10001','10001','10001','10101','10101','11011','10001'],
    'Y': ['10001','10001','01010','00100','00100','00100','00100'],
    '1': ['00100','01100','00100','00100','00100','00100','01110'],
    '2': ['01110','10001','00001','00110','01000','10000','11111'],
    '3': ['11110','00001','00001','01110','00001','00001','11110'],
    '0': ['01110','10001','10011','10101','11001','10001','01110'],
    '4': ['00010','00110','01010','10010','11111','00010','00010'],
    '5': ['11111','10000','11110','00001','00001','10001','01110'],
    '6': ['00110','01000','10000','11110','10001','10001','01110'],
    '7': ['11111','00001','00010','00100','01000','01000','01000'],
    '8': ['01110','10001','10001','01110','10001','10001','01110'],
    '9': ['01110','10001','10001','01111','00001','00010','01100'],
    ':': ['00000','00100','00100','00000','00100','00100','00000'],
    '.': ['00000','00000','00000','00000','00000','01100','01100'],
    '·': ['00000','00000','00000','00100','00000','00000','00000'],
    ' ': ['00000','00000','00000','00000','00000','00000','00000']
  };

  function drawPixelText(x, y, text, col, a) {
    for (var i = 0; i < text.length; i++, x += 6) {
      var g = FONT[text[i]] || FONT[' '];
      for (var r = 0; r < 7; r++) for (var c = 0; c < 5; c++) if (g[r][c] === '1') pblend(x + c, y + r, col, a);
    }
  }
  var ICONS = {
    forest: ['...x...', '..xxx..', '..xxx..', '.xxxxx.', '.xxxxx.', 'xxxxxxx', '...o...'],
    dawn:   ['...x...', '.x...x.', '...x...', 'x.xxx.x', '.xxxxx.', 'ooooooo', '.......'],
    noon:   ['...x...', '.x...x.', '..ooo..', 'x.ooo.x', '..ooo..', '.x...x.', '...x...'],
    dusk:   ['..xxx..', '.xx....', 'xx.....', 'xx.....', 'xx....x', '.xxxxx.', '..xxx..'],
    final:  ['.xxxxx.', 'xx.x.xx', 'xo.x.ox', 'xxxxxxx', 'xo...ox', 'xoxxxox', '.xxxxx.']
  };
  function drawCycleMarker(info, a) {
    if (a <= 0.01) return;
    var label = info[0].length * 6 + 42 > W ? info[0].replace(/ · MOON.*$/, '') : info[0], c = info[2], w = label.length * 6 + 26, bx = W - w - 14, by = 12, ic = ICONS[info[1]];
    rectBlend(bx + 1, by, w - 2, 19, [10, 12, 22], 0.66 * a);
    rectBlend(bx, by + 1, 1, 17, [10, 12, 22], 0.66 * a); rectBlend(bx + w - 1, by + 1, 1, 17, [10, 12, 22], 0.66 * a);
    rectBlend(bx + 2, by, w - 4, 1, c, 0.6 * a); rectBlend(bx + 2, by + 18, w - 4, 1, c, 0.35 * a);
    rectBlend(bx, by + 2, 1, 15, c, 0.45 * a); rectBlend(bx + w - 1, by + 2, 1, 15, c, 0.45 * a);
    for (var r = 0; r < 7; r++) for (var i = 0; i < 7; i++) {
      var q = ic[r][i];
      if (q !== '.') pblend(bx + 8 + i, by + 6 + r, q === 'x' ? c : [255, 226, 150], a);
    }
    drawPixelText(bx + 19, by + 6, label, [244, 240, 252], a);
  }

  /* ---- Sky ---- */
  function drawStars(S, T) {
    var gy = GROUND_Y, k = S.night, i, h;
    var mw = Math.round(520 * LAY.scaleW);
    for (i = 0; i < mw; i++) {           /* milky way: soft diagonal river of dust */
      h = hash32(0x1111B, i);
      var bx = h % W, off = (h01(i, 77) + h01(i, 78) + h01(i, 79) - 1.5) * 62, by = gy * 0.08 + (bx / W) * gy * 0.42 + off;
      if (by > 1) padd(bx, by, (h & 8) ? [150, 150, 222] : [206, 176, 220], k * (0.05 + ((h >>> 5) & 7) * 0.018));
    }
    var n = Math.round(150 * LAY.scaleW + 14);
    for (i = 0; i < n; i++) {
      h = hash32(0x57A45, i);
      var sx = mod((h % W) + S.mx * 0.08, W), sy = 4 + ((h >>> 9) % ((gy * 0.72) | 0)), fade = 1 - smoothstep(gy * 0.35, gy * 0.74, sy);
      var tw = noise1(T * (0.5 + (h & 7) * 0.12) + i * 3.1, 31), a = (0.25 + tw * 0.75) * fade * k;
      var c = (i & 3) === 0 ? [255, 224, 162] : ((i & 7) === 1 ? [174, 216, 255] : [236, 234, 255]);
      padd(sx, sy, c, a);
      if ((i & 7) === 0) { var g = smoothstep(0.45, 0.95, tw) * a * 0.55; padd(sx - 1, sy, c, g); padd(sx + 1, sy, c, g); padd(sx, sy - 1, c, g); padd(sx, sy + 1, c, g); }
    }
    var cyc = mod(T, 23.5);
    if (cyc < 1.3) {
      var hs = hash32(0x54007, Math.floor(T / 23.5)), p = cyc / 1.3, e = 1 - (1 - p) * (1 - p);
      var hx = W * 0.1 + (hs % Math.round(W * 0.6)) + e * 150, hy = 14 + ((hs >>> 8) % 60) + e * 52, L = 34 * Math.sin(Math.PI * Math.min(1, p * 1.1 + 0.05));
      for (var s = 0; s < L; s++) padd(hx - s, hy - s * 0.35, [255, 240, 214], Math.pow(1 - s / L, 1.6) * Math.sin(Math.PI * p));
    }
  }

  function cloudSprite(k) {
    return sprite('cloud' + k, function () {
      var w = 44 + (hash32(0xC1, k) % 40), cs = [], n = 7 + (k % 3);
      for (var i = 0; i < n; i++) {
        var u = i / (n - 1), env = Math.sin(Math.PI * (0.12 + u * 0.76));
        cs.push([(u - 0.5) * w * 1.7, -env * (5 + h01(k, i) * 9), 6 + env * (6 + h01(k, i + 20) * 9)]);
      }
      return new Tone(w * 2 + 50, 48, w + 25, 38).puffs(cs, 4, 1.5, 300 + k);
    });
  }
  function drawClouds(S, T, front) {
    var p = S.pal, hz = p[3], d = S.day, wh = S.idx < 2 ? [255, 252, 246] : mixC([232, 234, 232], hz, 0.35);
    var A = [mixC(p[1], hz, 0.35), mixC(p[2], wh, 0.35), mixC(p[2], wh, 0.75), wh], B = [mixC(p[1], p[0], 0.4), mixC(p[1], p[2], 0.35), mixC(p[1], p[2], 0.8), mixC(p[2], hz, 0.55)], pal = [0];
    for (var q = 0; q < 4; q++) pal.push(mixC(B[q], A[q], d));
    var n = front ? 4 : 6, span = W + 260;
    for (var i = 0; i < n; i++) {
      var h = hash32(front ? 0xC10D5 : 0xC1445, i), sp = cloudSprite((front ? 0 : 4) + (i % 4));
      var x = wrap((i + 0.3 + (h & 63) / 110) * span / n, T * (front ? 3.4 : 1.7) + S.scroll * (front ? 0.05 : 0.025) - S.mx * (front ? 0.2 : 0.1), span, 130);
      var y = GROUND_Y * (front ? 0.40 : 0.16) + ((h >>> 8) % 26);
      sp.draw(x, y, pal, front ? lerp(0.55, 0.92, d) : lerp(0.34, 0.72, d));
    }
  }

  function drawBirds(S, T) {
    var crow = S.idx >= 8, c = crow ? [14, 9, 20] : mixC([30, 24, 40], [44, 58, 80], S.day), n = crow ? 7 : 6;
    for (var i = 0; i < n; i++) {
      var h = hash32(0xB14D5, i), x, y, dir = 1;
      if (crow) {
        var a = T * (0.26 + (i & 3) * 0.05) + i * 1.1;
        x = LAY.towerX[2] + Math.cos(a) * (50 + (i % 3) * 20) + S.mx * 0.25; y = GROUND_Y - 172 + Math.sin(a) * (15 + (i & 1) * 9); dir = Math.sin(a) > 0 ? -1 : 1;
      } else {                              /* loose V formation */
        x = wrap(60 - ((i + 1) >> 1) * 13, -T * 11, W + 240, 90) + S.mx * 0.18; y = 74 + ((i + 1) >> 1) * (i & 1 ? 6 : -5) + noise1(T * 0.6 + i * 9, 5) * 7;
      }
      var glide = noise1(T * 0.45 + i * 7.3, 12) > 0.58, f = glide ? 0.35 : Math.sin(T * (crow ? 8 : 9.5) + i * 2.1), L = crow ? 5 : 4;
      pset(x, y, c); pset(x + dir, y, c); if (crow) pset(x - dir, y, c);
      for (var w = 1; w <= L; w++) { var up = w < 3 ? f * w * 0.9 : f * (1.8 + (w - 2) * 0.35) - (w - 2) * 0.35 * (f > 0 ? 1 : -1); pset(x - w, Math.round(y - up), c); pset(x + w, Math.round(y - up), c); }
    }
  }

  /* ---- Weeping Moon: the original v2 face (same proportions, stone, brows, sockets,
   * eyes, mouth), with cleaner edges, wet eyes, glossier tears and subtle life. ---- */
  function moonSprite(r) {
    return sprite('moon' + r, function () {
      var s = new Tone(r * 2 + 3, r * 2 + 3, r + 1, r + 1), x, y;
      for (y = -r; y <= r; y++) for (x = -r; x <= r; x++) {
        if (x * x + y * y >= r * r) continue;
        var nx = x / r, ny = y / r, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        var L = clamp((-0.44 * nx - 0.50 * ny + 0.74 * nz) * 1.12 + 0.08, 0, 1) + Math.sin(nx * 5.2 + 0.8) * Math.cos(ny * 4.4 - 0.5) * 0.10 - (bayer(x + 128, y + 128) - 0.5) * 0.16;
        s.put(x, y, L > 0.68 ? 4 : (L > 0.42 ? 3 : (L > 0.22 ? 2 : 1)));
      }
      [[-0.42, -0.56, 0.15], [0.34, -0.60, 0.12], [-0.64, -0.06, 0.10], [0.62, 0.14, 0.11], [-0.10, -0.72, 0.08]].forEach(function (c) {
        var cr = Math.max(2, (r * c[2]) | 0), cx = Math.trunc(r * c[0]), cy = Math.trunc(r * c[1]);
        for (y = -cr - 1; y <= cr + 1; y++) for (x = -cr - 1; x <= cr + 1; x++) {
          var d = x * x + y * y, d1 = (x - 1) * (x - 1) + (y - 1) * (y - 1), t = 0;
          if (d <= cr * cr) t = (d1 <= (cr - 2) * (cr - 2) && cr >= 3) ? 2 : 1;       /* bowl: shadowed rim, paler floor */
          else if (d1 <= cr * cr) t = 5;                                             /* lit lower lip */
          if (t && s.get(cx + x, cy + y)) s.put(cx + x, cy + y, t);
        }
      });
      return s;
    });
  }
  function drawMoon(S, T) {
    var ph = S.mph, dl = S.day, culm = S.culm, th = S.th, r = S.moonR, i, s, k;
    var mx = Math.round(LAY.moonX + S.mx * 0.14), my = Math.round(S.moonY + S.my * 0.10), dread = S.dread, pulse = 0.5 + 0.5 * Math.sin(T * 1.7);
    var aura = mixC(mixC(th.aura, [244, 58, 86], dread * 0.65), mixC([252, 246, 242], [244, 108, 128], ph >= 6 ? 0.35 : 0.08), dl);
    aura = mixC(aura, [255, 242, 198], culm);
    halo(mx, my, r * 2.3 + 34 + culm * 44, aura, (0.18 - dl * 0.05) + dread * 0.07 + culm * 0.26 + pulse * 0.02 + S.audio * 0.10, true);
    halo(mx, my, r * 1.4 + 8, aura, 0.24 + S.audio * 0.08, true);
    var stDk = mixC([82, 78, 110], [102, 108, 134], dl), stMar = mixC([132, 128, 162], [154, 158, 182], dl), stMid = mixC([188, 184, 218], [206, 210, 226], dl), stHi = mixC([238, 234, 250], [244, 244, 252], dl);
    var cav = [18, 7, 22], blDk = [126, 10, 24], blMid = [216, 22, 46], blHi = [255, 96, 118];
    moonSprite(r).draw(mx, my, [0, stDk, stMar, stMid, stHi, mixC(stMid, stHi, 0.55)]);
    if (ph >= 6) for (var y = Math.round(r * 0.05); y < r; y++) {            /* blood-lit lower right limb */
      var w = Math.floor(Math.sqrt(Math.max(0, r * r - y * y - 1)));
      for (k = 0; k < 4; k++) if (w - k > r * 0.25) pblend(mx + w - k, my + y, blMid, (0.42 + culm * 0.3) * (1 - k / 4) * smoothstep(0.05, 0.4, y / r));
    }
    /* cracks: spread from the forehead as the days darken */
    var crackC = ph >= 9 ? mixC(blMid, [255, 200, 78], 0.28 + pulse * 0.28) : (ph >= 6 ? mixC(stDk, blMid, 0.60 + pulse * 0.25) : stDk);
    crackC = mixC(crackC, [255, 250, 234], culm);
    var cn = Math.round(r * (0.26 + dread * 0.24));
    for (s = 0; s < (ph >= 8 ? 3 : 2); s++) {
      var kx = mx + [-0.20, 0.30, -0.56][s] * r, ky = my + [-0.84, -0.62, -0.44][s] * r, sl = [-0.45, 0.85, 0.30][s];
      for (i = 0; i < cn * [1, 0.8, 0.5][s]; i++) { kx += sl + (noise1(i * 0.5, 60 + s) - 0.5) * 1.5; if ((kx - mx) * (kx - mx) + (ky + i - my) * (ky + i - my) < (r - 1) * (r - 1)) pset(kx, ky + i, crackC); }
    }

    /* ---- the face ---- */
    var ex = (r * 0.37) | 0, ey = Math.round(my - r * 0.14), ew = Math.max(4, (r * 0.22) | 0), eh = Math.max(3, (r * 0.17) | 0), er = Math.max(2, eh - 1);
    var boost = clamp(S.audio * 1.45 + pulse * 0.25, 0, 1);
    var eyeC = ph >= 6 ? mixC(blMid, [255, 200, 76], 0.30 + boost * 0.42) : mixC(stHi, blHi, 0.38 + dread * 0.52);
    eyeC = mixC(eyeC, [255, 250, 232], culm);
    /* a slow, heavy blink; now and then a second one, as if holding back tears */
    var bt = mod(T + 2, 11.5), bl = bt < 0.9 ? Math.sin(Math.PI * bt / 0.9) : (bt > 1.2 && bt < 1.8 ? 0.7 * Math.sin(Math.PI * (bt - 1.2) / 0.6) : 0);
    var gx = Math.round(clamp((noise1(T * 0.17, 70) - 0.5) * 2 + S.mxN * 1.2, -1, 1) * (r > 40 ? 2 : 1)), gy = Math.round(clamp(S.myN, -1, 1));
    var grief = noise1(T * 0.22, 73) > 0.62 && r > 28 ? 1 : 0;               /* inner brows lift as sorrow swells */
    if (ph >= 5) for (s = -1; s <= 1; s += 2) halo(mx + s * ex, ey, ew * 2.4, eyeC, 0.09 + boost * 0.12, true);
    for (s = -1; s <= 1; s += 2) {
      var ox = mx + s * ex, sock = [];
      for (k = -eh - 1; k <= eh + 1; k++) {                                   /* original socket: box with a rounded middle */
        var hw = Math.abs(k) < eh ? ew : 0, cw = Math.abs(k) <= eh ? Math.floor(Math.sqrt(eh * eh - k * k)) : -1;
        if (Math.abs(k) === eh - 1) hw = ew - 1;
        hw = Math.max(hw, cw); if (Math.abs(k) > eh) continue;
        for (i = -hw; i <= hw; i++) { var bi = ew + 2 - s * i; if (bi >= 0 && k >= -2 - ((bi * (eh + 3)) / (ew * 2 + 4) | 0)) pset(ox + i, ey + k, cav); } sock.push([k, hw]);
      }
      var pr = Math.max(1, Math.round(er * 0.52)); halo(ox + gx, ey + gy, er * 1.5, blMid, 0.55 + boost * 0.25, true);
      circle(ox + gx, ey + gy, pr, mixC(eyeC, blMid, 0.55)); circle(ox + gx, ey + gy, Math.max(0, pr - 1), mixC(eyeC, [255, 120, 80], 0.35));
      var gs = er > 10 ? 3 : (er > 5 ? 2 : 1); rect(ox + gx - (gs >> 1), ey - (gs >> 1) + gy, gs, gs, [255, 244, 214]);
      if (bl > 0.04) for (i = -ew; i <= ew; i++) {                            /* lid slides out from under the brow, column by column */
        var u = clamp((ew + 2 - s * i) / (ew * 2 + 4), 0, 1), top = ey - ((u * (eh + 3)) | 0), sag = Math.round((1 - (i * i) / (ew * ew)) * 1.4), bot = ey + eh - 1 + sag, lo = Math.round(lerp(top, bot, bl));
        if (top < ey - eh) top = ey - eh;
        for (k = top; k <= lo; k++) pset(ox + i, k, k === lo ? cav : (k < top + 2 ? stMar : (k > lo - 3 && Math.abs(i) < ew * 0.6 ? mixC(stMid, stHi, 0.6) : stMid)));
      }
      for (i = -ew - 1; i <= ew + 1; i++) { var ch = Math.round((1 - (i * i) / ((ew + 2) * (ew + 2))) * eh * 0.62); for (k = 0; k <= ch; k++) pset(ox + i, ey + eh - k + 1, k === ch ? stHi : (k > ch - 2 ? stMid : stMar)); }   /* smiling lower lid */
      /* heavy slanted brow pressing on the eye, exactly as drawn originally */
      var bn = ew * 2 + 4, th2 = r > 78 ? 5 : (r > 62 ? 4 : (r > 48 ? 3 : 2));
      for (i = 0; i < bn; i++) {
        var q = i / bn, lift = ((i * (eh + 3)) / bn | 0) + (q > 0.6 ? grief : 0), bx = ox + s * (ew + 2 - i);
        rect(bx, ey - 2 - lift - (th2 - 2), 1, th2, cav); rect(bx - 1 + (s < 0 ? 0 : 1), ey - 2 - lift, 1, 2, cav);
        pset(bx, ey - 3 - lift - (th2 - 2), stHi);
      }
      if (r > 34) { line(ox - s * (ew + 1), ey - eh - 4 - grief, ox - s * (ew + 2), ey - eh - 8 - grief, stMar); }     /* furrow */
    }
    rect(mx - 1, ey + 3, 2, (r * 0.20) | 0, stMar); k = Math.max(1, (r * 0.05) | 0); for (s = -1; s <= 1; s += 2) rect(mx + s * (k + 1) - (k >> 1), ey + 2 + ((r * 0.20) | 0), k + 1, k, stDk);   /* nose: two dark slits */

    /* ---- the grin: ear to ear, two rows of teeth, lips drawn back ---- */
    var gw = r * (0.76 + dread * 0.05), twitch = noise1(T * 0.6, 82) > 0.70 ? Math.sin(T * 17) * 0.012 * r : 0, slow = Math.sin(T * 0.8) * 0.010 * r;
    var ivory = mixC([246, 238, 218], [255, 252, 240], culm), ivDk = mixC(mixC([196, 176, 164], [214, 200, 186], dl), blMid, dread * 0.16), gum = [112, 14, 34], nT = r > 70 ? 8 : (r > 44 ? 7 : (r > 30 ? 6 : 5)), lip = Math.max(1, Math.round(r * 0.035));
    for (i = -Math.round(gw); i <= Math.round(gw); i++) {
      var gu = i / gw, au = Math.abs(gu), up = my + r * (0.29 - 0.27 * Math.pow(au, 1.9)) - au * slow, dn = my + r * (0.29 - 0.27 * Math.pow(au, 1.9)) + r * 0.44 * Math.pow(Math.max(0, 1 - Math.pow(au, 2.3)), 0.62) + twitch, hgt = dn - up;
      up = Math.round(up); dn = Math.round(dn); var mid = Math.round(lerp(up, dn, 0.50)), a0 = Math.asin(clamp(gu, -1, 1)) / (Math.PI / 2) * nT, a1 = Math.asin(clamp((i - 1) / gw, -1, 1)) / (Math.PI / 2) * nT;
      if (i * i + (dn + lip - my) * (dn + lip - my) > (r - 1) * (r - 1)) dn = my + Math.floor(Math.sqrt(Math.max(0, (r - 1) * (r - 1) - i * i))) - lip;
      rect(mx + i, up - lip, 1, dn - up + lip * 2 + 1, cav);
      pset(mx + i, up - lip - 1, stMar); if (au < 0.8) { pset(mx + i, dn + lip + 1, stDk); if (r > 40) pset(mx + i, dn + lip + 2, stMar); }
      if (hgt < 3 || au > 0.965) continue;
      var gap = Math.floor(a0) !== Math.floor(a1), hb = Math.floor(a1 - 0.0001) !== Math.floor(Math.asin(clamp((i - 2) / gw, -1, 1)) / (Math.PI / 2) * nT);
      for (var gy2 = up; gy2 <= dn; gy2++) {
        if (gy2 === mid || (r > 60 && gy2 === mid + 1) || gap) { pset(mx + i, gy2, gap && r > 34 && (gy2 < up + 2 || gy2 > dn - 2) ? gum : cav); continue; }
        var row = gy2 < mid ? (gy2 - up) / Math.max(1, mid - up) : (dn - gy2) / Math.max(1, dn - mid), shade = au > 0.72 ? 0.75 : (au > 0.5 ? 0.35 : 0);
        if (row < 0.16 && r > 34) { pset(mx + i, gy2, gum); continue; }      /* gums where the lip is drawn back */
        pset(mx + i, gy2, mixC(ivory, ivDk, Math.max(shade, gy2 > mid ? 0.45 : 0, row < 0.36 ? 0.5 : 0, hb && r > 44 ? 0 : 0.12)));
      }
    }
    for (s = -1; s <= 1; s += 2) for (i = 0; i <= r * 0.5; i++) {       /* cheeks bunch up around the corners */
      var cq = (i / (r * 0.5) - 0.5) * 2.3, cxx = mx + s * (gw + r * 0.075 * Math.cos(cq)), cyy = my + r * 0.01 + r * 0.17 * Math.sin(cq); if ((cxx - mx) * (cxx - mx) + (cyy - my) * (cyy - my) < (r - 2) * (r - 2)) { pset(cxx, cyy, stDk); if (r > 44) pset(cxx + s, cyy, stMar); }
    }

    /* tears: the same thick, rippling blood streams, now glossy and flowing down smoothly */
    var tw = Math.max(2, ((r * 0.08) + (ph >= 6 ? 1 : 0)) | 0), slen = ((r * 0.92) + (ph >= 6 ? 12 : 4)) | 0, ends = [0, 0];
    for (s = -1; s <= 1; s += 2) for (i = 0; i < slen; i++) {
      var ty = ey + eh + i, tx = Math.round(mx + s * (ex + i / 7 - Math.sin(T * 1.3 - i * 0.24) * 0.9)), dd = (tx - mx) * (tx - mx) + (ty - my) * (ty - my);
      if (dd >= r * r) break;
      var x0 = s < 0 ? tx : tx - tw + 1, f = mod(i - T * 9 + (s > 0 ? 3 : 0), 8);
      if (ty > my + r * 0.12 && r > 30) { pblend(x0 - 2, ty, blMid, 0.22); pblend(x0 + tw + 1, ty, blMid, 0.22); }
      rect(x0, ty, tw, 1, blMid); pset(s < 0 ? x0 - 1 : x0 + tw, ty, blDk);
      if (f < 4) pset(x0 + (tw > 3 ? 1 : 0), ty, f < 1 ? [255, 176, 186] : blHi); if (f < 1 && tw > 3) pset(x0 + 2, ty, blHi); if (f > 6.5) pset(x0 + tw - 1, ty, blDk);
      ends[s < 0 ? 0 : 1] = [x0 + (tw >> 1), ty];
    }
    /* drops swell at the end of each stream, let go, and accelerate */
    var n = 4 + (ph >= 3 ? 2 : 0) + (ph >= 6 ? 4 : 0);
    for (i = 0; i < n; i++) {
      var e = ends[i & 1], per = 2.9 + (i % 3) * 0.6, pt = mod(T + i * 1.31, per), ft = Math.max(0, pt - 0.6), dx = e[0] + ((i >> 1) ? ((i * 7) % 9) - 4 : 0), dy = e[1] + 1 + 62 * ft * ft, len = 2 + Math.min(4, ft * 4);
      if (dy < GROUND_Y - 4) { var da = Math.min(1, pt * 2.5); rectBlend(dx, dy, 2, 2, blHi, da); for (k = 1; k < len; k++) pblend(dx, dy - k, k < 2 ? blMid : blDk, da * (1 - k / len)); }
    }
  }

  /* ---- Gothic Clock Tower ---- */
  /* tones: 1 deep 2 dark 3 mid 4 light 5 rim 6 window 7 slate 8 slate-light */
  function towerSprite(sc) {
    return sprite('tower' + sc, function () {
      var w = [24, 34, 42][sc], h = [84, 114, 142][sc], bw = w - 8, bh = [20, 27, 35][sc], rh = [27, 36, 48][sc], x, y, k;
      var s = new Tone(w + 28, h + bh + rh + 18, (w >> 1) + 14, h + bh + rh + 16), L = -(w >> 1);
      function wall(x0, y0, ww, hh, seed) {
        for (var j = 0; j < hh; j++) for (var i = 0; i < ww; i++) {
          var u = i / ww, row = j >> 2, off = (row & 1) * 3, mort = (j & 3) === 3 || ((i + off) % 7) === 6;
          var v = u < 0.07 ? 5 : (u < 0.30 ? 4 : (u < 0.66 ? 3 : 2)), b = h01(seed + row, Math.floor((i + off) / 7));
          if (v < 5) { if (b > 0.86) v++; else if (b < 0.14) v--; if (mort && v > 1 && b < 0.6) v--; if (u > 0.60 && u < 0.72 && bayer(i, j) > 0.5) v = 2; }
          s.put(x0 + i, y0 + j, Math.max(1, v));
        }
      }
      wall(L - 6, -24, w + 12, 26, 11);                                      /* plinth */
      for (k = 0; k < 6; k++) { s.box(L - 6 + k, -25 - k, 1, k + 1, 4); s.box(-L + 5 - k, -25 - k, 1, k + 1, 1); }
      wall(L, -h, w, h - 24, 23);
      for (k = 0; k < 2; k++) for (y = -h + 8; y < -24; y++) s.box(k ? -L - 1 : L - 3, y, 4, 1, k ? 1 : 4);   /* buttresses */
      s.box(L - 4, -h - 4, w + 8, 5, 2); s.box(L - 4, -h - 4, w + 8, 1, 5); s.box(L - 2, -h + 1, w + 4, 1, 1);
      wall(-(bw >> 1), -h - bh, bw, bh - 4, 37);
      var ar = sc === 0 ? [[0, 7]] : [[-1, 5 + sc], [1, 5 + sc]];           /* belfry arches */
      ar.forEach(function (a) { var cx = a[0] * (bw >> 2), hw = a[1] >> 1; for (y = 0; y < bh - 10; y++) { var q = y < hw + 1 ? Math.round(hw * Math.sqrt(1 - Math.pow(1 - y / (hw + 1), 2))) : hw; s.box(cx - q, -h - bh + 4 + y, q * 2 + 1, 1, 6); } });
      s.box(-(bw >> 1) - 3, -h - bh - 2, bw + 6, 3, 2); s.box(-(bw >> 1) - 3, -h - bh - 2, bw + 6, 1, 5);
      for (k = 0; k < rh; k++) {                                            /* spire with a slight flare */
        var q = 1 - k / rh, hw2 = Math.max(0, Math.round(((bw >> 1) + 3) * (q * 0.78 + q * q * 0.22)));
        for (x = -hw2; x <= hw2; x++) s.put(x, -h - bh - 3 - k, x < -hw2 * 0.35 ? 8 : ((k % 4 === 0 && ((x + (k >> 2)) & 1)) ? 1 : 7));
        s.put(-hw2, -h - bh - 3 - k, 5);
      }
      [-1, 1].forEach(function (d) { for (k = 0; k < 9; k++) { var z = Math.max(0, 1 - (k >> 2)); s.box(d * (bw >> 1) - z + d, -h - bh - 3 - k, z * 2 + 1, 1, d < 0 ? 8 : 7); } });  /* pinnacles */
      s.box(0, -h - bh - rh - 12, 1, 12, 5); s.box(-3, -h - bh - rh - 8, 7, 1, 5);
      for (y = 0; y < 12; y++) { var dq = y < 4 ? Math.round(4 * Math.sqrt(1 - Math.pow(1 - y / 4, 2))) : 4; s.box(-dq, -12 + y, dq * 2 + 1, 1, 1); }   /* door */
      if (sc > 0) for (k = 0; k < sc + 1; k++) { s.box(-1, -h + 50 + k * 22, 3, 7, 6); s.box(-2, -h + 57 + k * 22, 5, 1, 5); s.put(-1, -h + 50 + k * 22, 3); s.put(1, -h + 50 + k * 22, 3); }
      return s;
    });
  }
  function drawTower(tx, by, sc, S, T) {
    var dl = S.day, hz = S.pal[3], culm = S.culm, th = S.th, chime = S.chime, f = 0.10 + dl * 0.12;
    function a(n, d) { return mixC(mixC(d, n, dl), hz, f); }
    var win = mixC(mixC(th.lan, [244, 92, 72], S.idx >= 8 ? 0.3 : 0.08), [255, 250, 226], Math.max(culm, chime * 0.6)), fl = 0.86 + flick(T * 0.5, 3) * 0.14;
    var h = [84, 114, 142][sc], bh = [20, 27, 35][sc], R = [8, 11, 14][sc], bw = [16, 26, 34][sc];
    tx = Math.round(tx); 
    towerSprite(sc).draw(tx, by, [0, a([44, 48, 68], [14, 11, 24]), a([60, 66, 88], [24, 19, 38]), a([80, 88, 112], [38, 31, 56]), a([102, 110, 136], [54, 45, 76]), a([146, 154, 178], [92, 80, 120]), mixC(mulC(win, [fl, fl, fl]), mixC([58, 54, 70], win, 0.35), dl), a([48, 54, 78], [20, 16, 34]), a([74, 82, 108], [40, 33, 60])]);
    var wy = by - h - bh + 5;
    /* bell, swinging when it tolls */
    var sw = Math.sin(T * 4.2) * 3 * Math.max(chime, culm), bcx = sc === 0 ? 0 : -(bw >> 2), nb = sc === 0 ? 1 : 2;
    for (var b = 0; b < nb; b++) { var bx = tx + (b ? -bcx : bcx), hb = [22, 14, 26]; line(bx, wy, bx + sw * 0.5, wy + 3, hb); rect(bx - 1 + sw * 0.7, wy + 3, 3, 3, hb); rect(bx - 2 + sw, wy + 6, 5, 1, hb); }
    if (dl < 0.98) halo(tx, wy + (bh >> 2), 30 + sc * 6, win, (0.30 * fl + S.audio * 0.1) * (1 - dl), true);
    var dy = by - h + R + 10, dc = mixC(S.idx >= 8 ? [249, 160, 84] : th.lan, [255, 250, 232], culm);
    halo(tx, dy, R * 3.2 + 8 + culm * 30 + chime * 16, dc, 0.40 * (1 - dl) + culm * 0.3 + chime * 0.2, true);
    circle(tx, dy, R + 2, [22, 15, 28]); circle(tx, dy, R + 1, mixC(dc, [70, 44, 40], 0.62));
    circle(tx, dy, R, mixC(dc, [255, 250, 232], lerp(0.42, 0.72, dl) + culm * 0.4));
    circle(tx, dy, R - 3, mixC(dc, [255, 252, 240], lerp(0.60, 0.84, dl) + culm * 0.3));
    var ink = [30, 18, 32], hr = 6 + S.cyc * 72 / CYCLE_SEC;
    for (var i = 0; i < 12; i++) { var aa = i * TAU / 12, r0 = R - 1; pset(tx + Math.round(Math.sin(aa) * r0), dy - Math.round(Math.cos(aa) * r0), ink); if (i % 3 === 0) pset(tx + Math.round(Math.sin(aa) * (r0 - 1)), dy - Math.round(Math.cos(aa) * (r0 - 1)), ink); }
    var ha = hr / 12 * TAU, ma = hr * TAU;
    if (S.focus) { ha = TAU; ma = TAU; }
    line(tx, dy, tx + Math.sin(ma) * (R - 2), dy - Math.cos(ma) * (R - 2), mixC(ink, dc, 0.22));
    line(tx, dy, tx + Math.sin(ha) * (R - 5), dy - Math.cos(ha) * (R - 5), ink); rect(tx, dy, 1, 1, [168, 40, 44]);
    var st = Math.max(culm * 0.8, chime);
    if (st > 0.05) for (i = 0; i < 3; i++) {
      var p = frac(T * 0.30 + i / 3), rr = R + 6 + p * 96, n = Math.round(rr * 5), ra = Math.sin(Math.PI * Math.min(1, p * 1.15)) * (1 - p) * st * 0.34;
      for (var s = 0; s < n; s++) { var an = s * TAU / n; padd(tx + Math.cos(an) * rr, dy + Math.sin(an) * rr, [255, 220, 130], ra); }
    }
  }

  /* ---- Fire & lantern ---- */
  function drawCampfire(cx, cy, S, T, dying) {
    var fl = flick(T, 1), n = (1 - S.day * 0.5) * (S.idx === 5 ? 0.55 : 1), H0 = (dying ? 13 : 30) + fl * (dying ? 4 : 7) + S.audio * 5, B = dying ? 5.5 : 9, lc = dying ? [226, 84, 40] : mixC(S.th.lan, [255, 140, 52], 0.35), i, x, y;
    halo(cx, cy - 12, (dying ? 62 : 128) + fl * 10 + S.audio * 14, lc, (dying ? 0.26 : 0.40) * n * (0.85 + fl * 0.3), true);
    halo(cx, cy + 3, (dying ? 60 : 120) + fl * 10, [255, 140, 62], (dying ? 0.24 : 0.36) * n * (0.85 + fl * 0.3), true, 0.20);
    for (i = 0; i < 9; i++) {                      /* ring of stones, lit from inside */
      var a = Math.PI + i / 8 * Math.PI, sx = cx + Math.cos(a) * 15, sy = cy + 1 + Math.sin(a) * 2.5;
      ellipse(sx, sy, 2, 1.6, [70, 60, 74]); rect(sx - 1, sy - 1, 2, 1, [186, 130, 94]);
    }
    limb(cx - 11, cy + 1, cx + 8, cy - 4, 2, 1.8, [92, 52, 32], [54, 28, 22]); limb(cx + 11, cy + 1, cx - 8, cy - 4, 2, 1.8, [106, 60, 34], [62, 32, 24]);
    for (x = -7; x <= 7; x++) for (y = 0; y < 4; y++) { var g = noise2(x * 0.5 + 20, y * 0.7 + T * 0.7, 210) + 0.25 - Math.abs(x) * 0.05; if (g > 0.5) pset(cx + x, cy - y, mixC([176, 34, 20], [255, 190, 74], (g - 0.5) * 2.4)); }
    /* flame body: rising noise eats into a teardrop */
    var lean = (noise1(T * 1.3, 220) - 0.35) * 7;
    for (y = 0; y < H0 * 1.2; y++) for (x = -16; x <= 16; x++) {
      var v = y / H0, w = B * Math.pow(Math.max(0, 1.08 - v), 0.75) * (0.72 + 0.5 * Math.sin(Math.min(1, v * 2.2 + 0.25) * Math.PI * 0.5)), c = lean * v * v + Math.sin(T * 7 - y * 0.22) * v * 1.6;
      if (w < 0.6) continue;
      var d = Math.abs(x - c) / w, nz = noise2(x * 0.24 + 50, y * 0.15 - T * 4.6 + 500, 230) * 0.68 + noise2(x * 0.5 + 90, y * 0.32 - T * 7.5 + 900, 240) * 0.32;
      var I = 1.08 - d * d * 0.75 - v * 0.62 + (nz - 0.5) * (0.7 + v * 1.5);
      if (I > 0.24) pset(cx + x, cy - 3 - y, I > 0.93 ? [255, 246, 210] : (I > 0.72 ? [255, 210, 92] : (I > 0.48 ? [250, 146, 40] : [212, 62, 28])));
    }
    for (i = 0; i < (dying ? 9 : 7); i++) {        /* smoke curling downwind */
      var st = frac(T * 0.16 + i / 8), sm = S.phase === 6 ? [150, 140, 148] : [92, 84, 106];
      halo(cx + lean * 0.5 + st * 34 + Math.sin(T * 0.9 + st * 6 + i) * 5 * st, cy - H0 - st * 78, 5 + st * 16, sm, Math.sin(Math.PI * st) * (dying ? 0.30 : 0.17), false);
    }
    for (i = 0; i < (dying ? 7 : 20); i++) {       /* embers: born at the fire, wander, cool */
      var L = 1.7 + (i % 5) * 0.45, k = T / L + i * 0.37, id = Math.floor(k), p = k - id, hh = hash32(0xE3BE + i, id);
      var ex = cx + ((hh % 13) - 6) + p * p * (10 + (hh >>> 8) % 34) + Math.sin(T * 3 + i) * 3 * p, ey = cy - 8 - p * (46 + (hh >>> 16) % 56);
      padd(ex, ey, mixC([255, 226, 120], [230, 60, 26], p * 1.2), (1 - p) * (p < 0.06 ? p / 0.06 : 1)); if (p < 0.4) padd(ex, ey + 1, [200, 80, 30], 0.35);
    }
  }
  function drawLantern(x, y, c, S, T, seed, size) {
    x = Math.round(x); y = Math.round(y);
    var fl = flick(T, seed), n = 1 - S.day * 0.45;
    halo(x, y, (size || 44) + fl * 7 + S.audio * 14, c, 0.40 * n * (0.8 + fl * 0.35), true);
    rect(x - 2, y - 4, 5, 1, [44, 32, 34]); rect(x - 1, y - 5, 3, 1, [84, 62, 50]); rect(x - 2, y + 3, 5, 1, [44, 32, 34]);
    rect(x - 2, y - 3, 5, 6, mixC(c, [160, 70, 30], 0.35)); rect(x - 1, y - 2, 3, 4, mixC(c, [255, 252, 232], 0.45 + fl * 0.4)); pset(x, y + (fl > 0.5 ? -1 : 0), [255, 255, 246]);
  }

  /* ---- Hero rig -------------------------------------------------------------
   * Poses are plain numbers in local space (x right, y up is negative, ground 0).
   * The rig draws into its own small buffer, then gets an automatic outline,
   * ambient tint and a rim light, so every pose reads the same way. */
  var RB = mkBuf(150, 96), ROX = 74, ROY = 82;
  /* Head sprite. h/H hair, s/d skin, z/Z beard, o/O/v/x hat, g/t/l/G glasses, k gauge */
  var HEADS = {
    andrew: [
      '.....vooO..............',
      '....voxxoO.............',
      '....voxxooO............',
      '.....voooooO...........',
      '.......vvoooO..........',
      '.......vooxooO.........',
      '......vooxxxooO........',
      '......vooxxxoooO.......',
      '.....vooooxoooooO......',
      '.....vxxoooooxxoO......',
      '.....vxxxoooxxxxooO....',
      '....vvxxxoooxxxxooO....',
      '....vvoxoooooxxoooO....',
      '....vvoooooooooooooO...',
      '..vvoooooooooooooooooO.',
      '.vooooooooooooooooooooO',
      'vvooovvvvvvvvvvvvvvoooO',
      'vv...yhhhhsssswww....vo',
      '.....yYhEEttttgggg.....',
      '.....yYEDDEssglegs.....',
      '.....yYEkkDssglegs.....',
      '.....yYhkKbssggsss.....',
      '.....yYhzzzsssssnr.....',
      '......yYzZzZzzZzz......',
      '.......yzzZzzzmmz......',
      '........zZzzZzzZz......',
      '........zZzZzzZz.......',
      '.........zzzzzz........']
  };
  function heroId() { return 'andrew'; }
  function ik(x0, y0, x1, y1, l, bend) {
    var dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy) || 1e-3, m = Math.min(d, l * 2 - 0.05), h = Math.sqrt(Math.max(0, l * l - m * m / 4)) * bend;
    return [x0 + dx / 2 + dy / d * h, y0 + dy / 2 - dx / d * h, x0 + dx / d * m, y0 + dy / d * m];
  }
  var WORN = [1, 0.86, 0.72];
  function outfit(w) {        /* w = wear: colours fade and dirty as the days pass; the neon stays bright */
    var f = (1 + WORN[w]) / 2, o = { id: 'andrew', cloaked: 1, wide: 0.2, tu: [46, 43, 52], td: [26, 24, 32], tr: [255, 116, 22], sl: [56, 52, 62], sd2: [28, 26, 34], fa: [242, 198, 166], fd: [196, 144, 116],
      cl: [250, 104, 14], cd: [184, 62, 8], ch: [255, 156, 52], pa: [58, 56, 66], pd: [36, 34, 44], bo: [66, 58, 62], bd: [40, 36, 42],
      sk: [246, 204, 174], sd: [206, 150, 124], ha: [94, 64, 44], hh: [140, 100, 68], cap: [255, 164, 58], cam: [255, 112, 16], cad: [196, 66, 8] };
    for (var k in o) if (Array.isArray(o[k])) o[k] = o[k].map(function (v) { return v * (k === 'sk' || k === 'sd' || k === 'tr' ? (1 + f) / 2 : f); });
    o.be = [24, 20, 32]; o.b2 = [16, 13, 22]; o.bk = [214, 220, 236];
    return o;
  }
  function P(o) {     /* default standing pose */
    var d = { hx: 0, hy: -19, lean: 0.05, tilt: 0, ff: [3, 0, 0], fb: [-3, 0, 0], hf: [4, -20], hb: [6, -20], wind: 0.25, cloak: 25, bendF: 1, bendB: 1, headDy: 0, sword: null, blink: 0, back: 1 };
    for (var k in o) d[k] = o[k]; return d;
  }
  function mixP(a, b, t) {
    var r = {};
    for (var k in a) r[k] = typeof a[k] === 'number' ? lerp(a[k], b[k], t) : (Array.isArray(a[k]) && Array.isArray(b[k]) ? a[k].map(function (v, i) { return lerp(v, b[k][i], t); }) : (a[k] || b[k]));
    return r;
  }
  function boot(x, y, rot, c, d) {     /* rot >0 heel up, <0 toe up */
    for (var i = -2; i <= 5; i++) { var l = rot > 0 ? Math.max(0, (3 - i) * rot * 0.8) : Math.max(0, (i + 1) * -rot * 0.55), t = i < 1 ? 5 : (i < 4 ? 3 : 2); for (var k = 0; k < t; k++) pset(x + i, Math.round(y - l) - k, k === 0 ? d : c); }
  }
  /* electric guitar. (bx,by) = bottom of the body, (dx,dy) = towards the headstock; thin squeezes it when seen at an angle */
  function guitarPix(u, v) {
    var a = Math.abs(v);
    if (u >= 22 && u < 26.5) return a > (u > 25 ? 1.4 : 2.1) ? null : (a > 1.4 ? [206, 212, 226] : [142, 34, 52]);
    if (u >= 9 && u < 22 && a <= 1.05) return u >= 21 ? [226, 230, 238] : (Math.round(u) % 3 === 0 ? [150, 128, 124] : [70, 40, 42]);
    if (u < 0 || u > 13) return null;
    var w = u < 3 ? 3.2 + u * 0.6 : (u < 7.5 ? 5 - (u - 3) * 0.33 : (u < 10 ? 3.5 + (u - 7.5) * 0.3 : 4.3 - (u - 10) * 0.35));
    if (a > w || (u > 10.6 && a < 2.1)) return null;                             /* horns and cutaways */
    if (a < 1.9 && (Math.abs(u - 5.4) < 0.75 || Math.abs(u - 8.3) < 0.75)) return [20, 18, 26];
    if (a < 1.9 && Math.abs(u - 3.4) < 0.55) return [214, 220, 232];
    if (Math.abs(v - 3) < 0.6 && Math.abs(u - 3.2) < 0.6) return [214, 220, 232];
    return (w - a < 1.15 || u < 1.1 || u > 10.6) ? [204, 42, 66] : (w - a < 2.1 ? [134, 40, 112] : [86, 44, 146]);
  }
  function guitar(bx, by, dx, dy, thin, am) {
    var L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L; thin = thin || 1;
    var at = function (X, Y) { var ex = X - bx, ey = Y - by; return guitarPix(ex * dx + ey * dy, (ex * -dy + ey * dx) * thin); };
    for (var Y = Math.round(by) - 32; Y <= Math.round(by) + 32; Y++) for (var X = Math.round(bx) - 32; X <= Math.round(bx) + 32; X++) {
      var q = at(X, Y); if (q) pset(X, Y, am ? mulC(q, am) : q);
      else if (am && (at(X - 1, Y) || at(X + 1, Y) || at(X, Y - 1) || at(X, Y + 1))) pblend(X, Y, [18, 13, 24], 0.8);
    }
  }
  /* cloth: two hanging edges with travelling phase lag, folds shaded across */
  function cloth(ax, ay, bx, by, len, wind, T, c) {
    var N = 10, sg = len / N, A = [[ax, ay]], B = [[bx, by]], i, g = noise1(T * 0.7, 401) * 0.5 + 0.75;
    for (i = 1; i <= N; i++) {
      var q = i / N, w = Math.sin(T * 3.4 - i * 0.62) * (0.05 + wind * 0.17) * q + Math.sin(T * 5.7 - i * 0.95 + 1) * wind * 0.07 * q;
      var tA = wind * g * (0.55 + q * 0.75) + 0.10 + w * 1.6, tB = wind * g * (0.22 + q * 0.35) + w * 0.8;
      A.push([A[i - 1][0] - Math.sin(tA) * sg * 1.04, A[i - 1][1] + Math.cos(tA) * sg]); B.push([B[i - 1][0] - Math.sin(tB) * sg, B[i - 1][1] + Math.cos(tB) * sg]);
    }
    for (var e = 0; e < 2; e++) { var Q = e ? B : A; for (i = 1; i <= N; i++) if (Q[i][1] > ROY) { Q[i][0] -= (Q[i][1] - ROY) * 0.7; Q[i][1] = ROY; } }
    var hi = pack(c.ch), md = pack(c.cl), dk = pack(c.cd);
    for (i = 0; i < N * 6; i++) {
      var f = i / 6, k = f | 0, z = f - k, x0 = lerp(A[k][0], A[k + 1][0], z), y0 = lerp(A[k][1], A[k + 1][1], z), x1 = lerp(B[k][0], B[k + 1][0], z), y1 = lerp(B[k][1], B[k + 1][1], z), n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.6) + 1;
      for (var u = 0; u <= n; u++) {
        var v = u / n; if (f > N - 0.9 && Math.sin(v * 15 + 1) > 0.35) continue;         /* worn hem */
        var X = Math.round(lerp(x0, x1, v)), Y = Math.round(lerp(y0, y1, v)), s = Math.sin(v * 8.5 - f * 0.22 + T * 1.3 * wind);
        if (X >= 0 && X < TW && Y >= 0 && Y < TH) p32[Y * TW + X] = v < 0.10 ? hi : (s > 0.55 - (1 - v) * 0.3 ? hi : (s > -0.45 ? md : dk));
      }
    }
  }
  function hatFade(c, r, spot) {     /* like the knitted hat: deep, dark tip easing into the bright brim */
    var k = smoothstep(1.5, 12.5, r); return spot ? mulC(c, [lerp(0.84, 1, k), lerp(0.80, 1, k), lerp(0.80, 1, k)]) : mulC(c, [lerp(0.46, 1, k), lerp(0.30, 1, k), lerp(0.42, 1, k)]);
  }
  /* the solo: [seconds, midi note, ...]. soloAt = seconds into it, negative before it starts, -99 when there is none */
  var SOLO = {"bpm":76,"len":68.16,"notes":[0.00,52,0.39,59,0.79,66,1.18,67,1.58,71,1.97,67,2.37,66,2.76,59,3.16,45,3.55,52,3.95,61,4.34,64,4.74,71,5.13,64,5.53,61,5.92,59,6.32,47,6.71,55,7.11,62,7.50,66,7.89,69,8.29,66,8.68,62,9.08,55,9.47,50,9.87,57,10.26,64,10.66,66,11.05,69,11.84,66,12.63,71,14.61,74,15.00,71,15.79,67,18.16,66,18.55,67,18.95,74,20.92,71,21.32,69,22.11,66,23.68,69,24.47,71,25.26,76,27.24,74,27.63,71,28.42,73,30.00,71,30.79,69,31.58,83,33.16,79,34.74,78,36.32,81,37.11,83,37.89,85,39.47,83,40.26,81,41.05,78,44.21,83,45.39,86,46.58,88,47.37,86,50.53,76,52.11,71,53.68,73,55.26,71,56.05,67,56.84,52,57.24,59,57.63,66,58.03,67,58.42,71,58.82,67,59.21,66,59.61,59,60.00,64]}, soloAt = -99;
  function jam(T) {     /* his hands: slow and idle by default, on the beat and on the notes while the solo plays */
    var t = soloAt, N = SOLO.notes, end = N[N.length - 2] + 0.1;
    if (!(t >= 0 && t < SOLO.len)) return { strum: Math.sin(T * 2.4) * 0.7, fret: 17 + Math.round(noise1(T * 0.7, 531) * 2), nod: 0, live: 0, age: 9, n: 0, m: 60 };
    var i = 0; while (i + 2 < N.length && N[i + 2] <= t) i += 2; var bt = t * SOLO.bpm / 60;
    return { strum: t > end ? -1 : -Math.cos(Math.PI * bt * 2), fret: Math.round(clamp(20 - (N[i + 1] - 62) * 0.21, 14, 20)), nod: t > end ? -0.10 : 0.05 * Math.cos(Math.PI * 2 * bt), live: t > end ? 1 - smoothstep(end, SOLO.len, t) : 1, age: t - N[i], n: i >> 1, m: N[i + 1] };
  }
  function headAt(hx, hy, tilt, T, c, lie, blink) {
    var H = HEADS.andrew, n = H.length, cx = H[0].length >> 1, pal = {
      h: c.ha, H: c.hh, s: c.sk, d: c.sd, e: [30, 26, 34], w: mixC(c.ha, c.sk, 0.15), m: mixC(c.sd, [186, 72, 78], 0.55), E: mixC(c.sk, [238, 150, 128], 0.30), D: c.sd,
      y: [206, 172, 104], Y: [242, 216, 150], z: [146, 80, 42], Z: [190, 112, 58], o: c.cam, O: c.cap, v: c.cad, x: [250, 246, 238],
      g: [240, 34, 58], t: [204, 24, 48], l: mixC(c.sk, [255, 200, 206], 0.35), G: mixC(c.sk, [132, 160, 184], 0.62), k: [12, 9, 18], K: mod(T + 3, 5.5) < 0.45 ? [214, 200, 244] : [26, 20, 36], r: [226, 232, 244], n: [20, 16, 26], b: mixC(c.sk, c.ha, 0.20)
    };
    hx = Math.round(hx); hy = Math.round(hy);
    var oy = n - 7, ta = tilt * 0.55, tb = tilt * 0.45, det = 1 + ta * tb;
    for (var Y = -26; Y <= 26; Y++) for (var X = -26; X <= 26; X++) {            /* inverse-mapped, so a bowed head never tears */
      var i = lie ? cx - Y : Math.round((X + ta * Y) / det) + cx, r = lie ? oy - X : Math.round((Y - tb * X) / det) + oy;
      if (r < 0 || r >= n || i < 0 || i >= H[0].length) continue;
      var q = H[r][i]; if (q === '.') continue; if (q === 'e' && blink) q = H[r + 1][i] === 'e' ? 's' : 'd';
      pset(hx + X, hy + Y, r < 13 && (q === 'o' || q === 'O' || q === 'v' || (q === 'x' && r < 8)) ? hatFade(pal[q], r, q === 'x') : pal[q]);
    }
  }
  /* ---- Drinking. A vessel is placed by the edge of its rim (L) and tips around it, so it always meets the lips.
   * gu,gv = where it is held, in vessel pixels (across the rim, down the side) */
  var CUPS = { andrew: { w: 5, gu: -1, gv: 6, tip: 1.05, two: 0, px: ['.www.', 'BBBSS', 'BBBSS', 'BooSS', 'SSooB', 'SSSBB', 'SSSBB', 'SSSBB', 'ddddd'], c: { w: [236, 242, 248], B: [92, 176, 226], S: [212, 220, 232], o: [255, 132, 40], d: [132, 142, 160] } } };
  function canLight(S) { return S.ambient.map(function (v) { return Math.min(1.05, v * 0.55 + 0.5); }); }
  /* a cold can stands where a lantern would */
  function drawCarry(x, y, c, S, T, seed, size) {
    halo(x, y, (size || 44) * 0.8 + S.audio * 12, [150, 214, 255], (S.noon ? 0.10 : 0.24) + S.audio * 0.10, true); vessel(CUPS.andrew, x - 2, y - 4, 0, canLight(S)); if (mod(T + 1, 4) < 0.25) pset(x - 1, y - 3, [255, 255, 255]);
  }
  function vessel(V, lx, ly, a, am) {
    a = Math.round(a / 0.19) * 0.19; lx = Math.round(lx); ly = Math.round(ly);              /* a few clean angles, no crawling pixels */
    var s = Math.sin(a), k = Math.cos(a), at = function (X, Y) { var i = Math.round(X * k - Y * s), r = Math.round(X * s + Y * k), q = V.px[r] && V.px[r][i]; return q && q !== '.' ? V.c[q] : null; };
    for (var Y = -8; Y <= 13; Y++) for (var X = -4; X <= 13; X++) {
      var q = at(X, Y); if (q) pset(lx + X, ly + Y, am ? mulC(q, am) : q);
      else if (am && (at(X - 1, Y) || at(X + 1, Y) || at(X, Y - 1) || at(X, Y + 1))) pblend(lx + X, ly + Y, [20, 16, 28], 0.8);
    }
  }
  function gripAt(V, L, a, gu) { var s = Math.sin(a), k = Math.cos(a); return [L[0] + gu * k + V.gv * s, L[1] - gu * s + V.gv * k]; }
  /* one unhurried drink every so often: raise, tip back, swallow, lower, breathe out */
  function sipAt(T, every, key) {
    var n = Math.floor(T / every), u = T - n * every - 1 - h01(n, key) * (every - 8), tip = smoothstep(1.0, 1.7, u) * (1 - smoothstep(3.3, 3.95, u));
    return { up: smoothstep(0, 1.15, u) * (1 - smoothstep(3.75, 5.0, u)), tip: tip * (0.80 + 0.20 * smoothstep(1.7, 3.2, u)), gulp: u > 1.8 && u < 3.2 && mod(u - 1.8, 0.7) < 0.22 ? 1 : 0, out: clamp((u - 4.5) / 1.7, 0, 1) };
  }
  /* where the front of the lips ends up once the head is tilted (same mapping as headAt) */
  var LIPS = {};
  function lipAt(id, hx, hy, tilt, cloaked) {
    var q = LIPS[id], H = HEADS[id]; if (!q) for (var r = 0; r < H.length; r++) { var m = H[r].lastIndexOf('m'); if (m >= 0) { q = LIPS[id] = [m + 1 - (H[0].length >> 1), r - (H.length - 6 - (cloaked ? 1 : 0))]; break; } }
    return [Math.round(hx) + q[0] - tilt * 0.55 * q[1], Math.round(hy) + q[1] + tilt * 0.45 * q[0]];
  }
  function drawRig(p, X, Y, S, T, wear, light, prop) {
    var c = outfit(wear), W = c.wide, o = ROX, g = ROY, keepU = px, i;
    var tb = { u8: px, u32: p32, w: TW, h: TH };
    RB.u32.fill(0); target(RB); LX = light.x;
    var hx = o + p.hx, hy = g + p.hy, nx = hx + Math.sin(p.lean) * 14, ny = hy - Math.cos(p.lean) * 14, sx = nx - Math.sin(p.lean) * 2, sy = ny + Math.cos(p.lean) * 2;
    var V = CUPS[c.id], cupL = null, cupA = 0, lip = lipAt(c.id, nx + 1 + p.tilt * 2, ny - 5 + p.headDy + Math.abs(p.tilt) * 1.5, p.tilt, c.cloaked);
    if (p.sip) {                                                                /* hands follow the vessel, the vessel follows the lips */
      var hk = p.sipHand || 'hf', h0 = p[hk], r0 = [o + h0[0] - V.gu, g + h0[1] - V.gv]; cupA = p.sip.tip * V.tip;
      cupL = [lerp(r0[0], lip[0], p.sip.up), lerp(r0[1], lip[1], p.sip.up) + p.sip.gulp * 0.6 * p.sip.tip]; cupA += (1 - p.sip.tip) * p.sip.up * 0.2;
      var gh = gripAt(V, cupL, cupA, V.gu); p[hk] = [gh[0] - o, gh[1] - g]; if (V.two) { gh = gripAt(V, cupL, cupA, 4.6); p.hb = [gh[0] - o, gh[1] - g]; }
    }
    var bl = p.blink || mod(T + 1.3, 4.7) < 0.13;
    if (prop === 'rest' || prop === 'stick' || prop === 'mug') guitar(o - 14.5, g, -0.16, -1);
    /* far arm + far leg */
    var k = ik(sx + 1, sy + 1, o + p.hb[0], g + p.hb[1], 7.6, -1);
    limb(sx + 1, sy + 1, k[0], k[1], 2.2 + W * 0.3, 1.9, c.sd2, c.sd2); limb(k[0], k[1], k[2], k[3], 1.9, 1.4, c.fd, c.fd); if (c.cloaked) limb(lerp(k[0], k[2], 0.65), lerp(k[1], k[3], 0.65), lerp(k[0], k[2], 0.8), lerp(k[1], k[3], 0.8), 1.6, 1.6, mulC(c.tr, [0.6, 0.6, 0.6]), mulC(c.tr, [0.5, 0.5, 0.5])); limb(k[2], k[3], k[2], k[3], 1.7, 1.7, c.sd, c.sd);
    [[0.18, 0, [92, 126, 82]], [0.34, 0, [214, 78, 62]], [0.34, 1, [232, 150, 84]], [0.5, -1, [92, 126, 82]], [0.5, 0, [150, 126, 168]]].forEach(function (q) { pset(lerp(k[0], k[2], q[0]), lerp(k[1], k[3], q[0]) + q[1], q[2]); });      /* tattoos */
    var kb = ik(hx - 0.5, hy, o + p.fb[0], g + p.fb[1] - 3, 10.2, p.bendB);
    limb(hx - 0.5, hy, kb[0], Math.min(g - 2, kb[1]), 3.0, 2.4, c.pd, c.pd); limb(kb[0], Math.min(g - 2, kb[1]), kb[2], kb[3], 2.4, 1.7, c.pd, c.pd); boot(Math.round(kb[2]), Math.round(kb[3] + 3), p.fb[2], c.bd, [44, 26, 24]);
    /* near leg */
    var kf = ik(hx + 0.5, hy, o + p.ff[0], g + p.ff[1] - 3, 10.2, p.bendF);
    limb(hx + 0.5, hy, kf[0], Math.min(g - 2, kf[1]), 3.4, 2.6, c.pa, c.pd); limb(kf[0], Math.min(g - 2, kf[1]), kf[2], kf[3], 2.6, 1.8, c.pa, c.pd); boot(Math.round(kf[2]), Math.round(kf[3] + 3), p.ff[2], c.bo, c.bd);
    if (c.id === 'hero') limb(hx, hy, lerp(hx, kf[0], 0.42), lerp(hy, kf[1], 0.42), 4.6, 3.7, c.tu, c.td);     /* tunic skirt over the thigh */
    /* torso: chest, waist, skirted tunic, belt */
    limb(hx, hy + 1.5, hx, hy - 2, 5.0 + W, 4.2 + W * 1.3, c.tu, c.td); limb(hx, hy - 2, sx, sy + 2, 4.2 + W * 1.3, 4.9 + W * 0.8, c.tu, c.td);
    var ux = Math.sin(p.lean), uy = -Math.cos(p.lean);
    for (i = -5 - Math.round(W); i <= 5 + Math.round(W); i++) { if (c.cloaked) pset(hx - ux * 4 - uy * i * 0.92, hy - uy * 4 + ux * i * 0.92, c.tr); var bxx = hx + ux * 1.5 - uy * i * 0.92, byy = hy + uy * 1.5 + ux * i * 0.92; pset(bxx, byy, i === 2 ? c.bk : c.be); pset(bxx, byy + 1, i === 2 ? mulC(c.bk, [0.7, 0.7, 0.7]) : c.b2); }
    if (c.cloaked) { for (i = 0; i < 9; i++) pset(sx + 3.6 + ux * -i, sy + 1 + i, c.tr); cloth(sx - (4.5 + W) * p.back, sy - 0.5, sx - 1.5, sy - 1, p.cloak, p.wind, T, c); }
    if (prop === 'back') guitar(sx - 6.5, sy + 17, -0.20, -1, 1.2);
    headAt(nx + 1 + p.tilt * 2, ny - 5 + p.headDy + Math.abs(p.tilt) * 1.5, p.tilt, T, c, false, bl);
    if (c.cloaked) { limb(sx - 3, sy - 0.4, sx + 3, sy + 0.3, 1.4, 1.2, c.ch, c.cl); pset(sx + 3, sy + 1, c.bk); } else limb(sx - 2, sy - 0.6, sx + 3, sy - 0.2, 1.1, 1.1, c.sl, c.sd2);                 /* scarf */
    if (prop === 'back' || prop === 'play') for (i = 0; i < 12; i++) pset(sx - 3 + i * 0.62, sy + 1 + i, [120, 34, 56]);          /* strap */
    if (prop === 'cane' || prop === 'planted') guitar(o + p.sword[0], g + p.sword[1], p.hf[0] - p.sword[0], p.hf[1] - p.sword[1]);
    if (prop === 'play') { var am = p.axe === undefined ? 1 : p.axe; guitar(lerp(o + p.sword0, hx + 4.5, am), lerp(g, hy - 2, am), lerp(-0.05, 0.93, am), lerp(-1, -0.40, am)); limb(o + p.hb[0], g + p.hb[1], o + p.hb[0], g + p.hb[1], 1.5, 1.5, c.sk, c.sd); }
    if (prop === 'stick') { limb(o + p.hf[0] - 2, g + p.hf[1] - 1, o + p.sword[0], g + p.sword[1], 0.7, 0.6, [122, 84, 52], [84, 54, 38]); }
    if (cupL && !p.sipHand) vessel(V, cupL[0], cupL[1], cupA);
    /* near arm, separated from the torso by a dark underlay */
    var kn = ik(sx, sy + 1.5, o + p.hf[0], g + p.hf[1], 7.6, -1);
    limb(sx, sy + 2, kn[0], kn[1], 3.0, 2.6, c.td, c.td); limb(kn[0], kn[1] + 0.6, kn[2], kn[3] + 0.6, 2.5, 1.9, c.fd, c.fd);
    limb(sx, sy + 1.5, kn[0], kn[1], 2.4 + W * 0.3, 2.0 + W * 0.2, c.sl, c.sd2); if (c.id === 'hero') limb(sx, sy + 1.5, lerp(sx, kn[0], 0.35), lerp(sy + 1.5, kn[1], 0.35), 2.6, 2.4, c.tu, c.td); limb(kn[0], kn[1], kn[2], kn[3], 1.9, 1.5, c.fa, c.fd); if (c.cloaked) { limb(lerp(kn[0], kn[2], 0.55), lerp(kn[1], kn[3], 0.55), lerp(kn[0], kn[2], 0.8), lerp(kn[1], kn[3], 0.8), 1.8, 1.8, c.tr, mulC(c.tr, [0.6, 0.6, 0.6])); } limb(kn[2], kn[3], kn[2], kn[3], 1.8, 1.8, c.sk, c.sd);
    target(tb); compositeRig(X, Y, S, light);
    return { hf: [X + kn[2] - o, Y + kn[3] - g], hb: [X + k[2] - o, Y + k[3] - g], cup: cupL && [X + cupL[0] - o, Y + cupL[1] - g, cupA], lip: [X + lip[0] - o, Y + lip[1] - g] };
  }
  function compositeRig(X, Y, S, light) {
    X = Math.round(X); Y = Math.round(Y);
    var w = RB.w, h = RB.h, s = RB.u32, u = RB.u8, am = S.ambient, oc = mulC([22, 15, 28], [0.7, 0.7, 0.8]);
    for (var y = 1; y < h - 1; y++) for (var x = 1; x < w - 1; x++) {
      var i = y * w + x, sx = X + x - ROX, sy = Y + y - ROY;
      if (sx < 0 || sy < 0 || sx >= TW || sy >= TH) continue;
      if (s[i]) {
        var q = i << 2, r = u[q] * am[0], g = u[q + 1] * am[1], b = u[q + 2] * am[2];
        var e = !s[i + light.x] ? 0.62 : ((!s[i - w] || !s[i + light.x * 2]) ? 0.26 : 0.05); e *= light.a;
        var k = (sy * TW + sx) << 2;
        px[k] = r + (light.c[0] - r * 0.4) * e; px[k + 1] = g + (light.c[1] - g * 0.4) * e; px[k + 2] = b + (light.c[2] - b * 0.4) * e;
      } else if (y <= ROY && (s[i - 1] || s[i + 1] || s[i - w] || s[i + w])) pblend(sx, sy, oc, 0.86);
    }
  }
  function shadow(x, y, r, a) { halo(x, y, r, [6, 4, 10], a, false, 0.16); }

  /* Planted-foot gait. Stance foot moves at exactly ground speed, so it never slides. */
  function footAt(ph, duty, L, lift) {
    ph = frac(ph);
    if (ph < duty) { var q = ph / duty; return [L * (0.5 - q), 0, q > 0.72 ? (q - 0.72) * 2.6 : (q < 0.12 ? -(0.12 - q) * 6 : 0)]; }
    var u = (ph - duty) / (1 - duty), e = u * u * (3 - 2 * u);
    return [L * (e - 0.5), -Math.sin(Math.PI * Math.pow(u, 0.8)) * lift, u < 0.45 ? 0.73 * (1 - u / 0.45) : -0.72 * (u - 0.45) / 0.55];
  }
  function walkPose(dist, T, o) {
    var stride = o.L / o.duty, ph = dist / stride, bob = Math.cos(4 * Math.PI * (ph - o.duty / 2));
    var F = footAt(ph, o.duty, o.L, o.lift), B = footAt(ph + (o.limp ? 0.56 : 0.5), o.duty, o.limp ? o.L * 0.7 : o.L, o.limp ? 0.6 : o.lift), a = Math.cos(ph * TAU);
    F[0] += o.fx || 0; B[0] += (o.fx || 0) - (o.limp ? 3 : 0);
    var hy = -o.hip + bob * -o.bob + (o.limp ? Math.sin(ph * TAU) * 1.3 : 0), nx = Math.sin(o.lean) * 14, ny = hy - Math.cos(o.lean) * 14;
    return P({ hy: hy, lean: o.lean + bob * 0.015, tilt: o.tilt, ff: F, fb: B, hf: [nx - 1 - a * o.arm, ny + 13.5 - Math.abs(a) * 1.4], hb: [nx + 12, ny + 7 + bob * 0.5], wind: o.wind, cloak: o.cloak || 25, headDy: bob > 0.6 ? 0 : 0 });
  }
  function limpPose(dist, T) {
    var p = walkPose(dist, T, { L: 11, duty: 0.66, lift: 2.5, hip: 19.6, bob: 0.6, lean: 0.36, tilt: 0.45, arm: 0, wind: 0.42, limp: 1, cloak: 24 });
    var s = footAt(dist / (11 / 0.66) + 0.52, 0.66, 11, 3), tx = 15 + s[0], nx = Math.sin(0.36) * 14;
    p.sword = [tx, s[1]]; p.hf = [nx + 8.5 + s[0] * 0.35, p.hy - 6]; p.hb = [nx + 3, p.hy - 3];
    return p;
  }
  function kneelPose(T) { var b = Math.sin(T * 1.25) > 0.2 ? 1 : 0, u = mod(T, 27), rc = win(u, 12, 22, 1.5), sb = noise1(T * 0.21, 660) > 0.6 && Math.sin(T * 8) > 0.3 ? 0.03 : 0, bw = win(u, 2, 9, 2.2); return P({ hx: 0, hy: -9, lean: 0.26 + sb + bw * 0.14 + rc * 0.05, tilt: 0.55 + bw * 0.2 - rc * 0.3, ff: [-9, 0, 0.9], fb: [-11, 0, 0.9], hf: [lerp(10, 19, rc), lerp(-19 + b, -23, rc)], hb: [11, -20 + b], wind: 0.16, cloak: 26, headDy: b, blink: rc > 0.5 ? 0 : 1 }); }

  function drawHero(S, T) {
    var gy = GROUND_Y, ph = S.phase, wear = S.wear, lan = S.th.lan, wx = LAY.walkX + Math.round(S.inFrac * LAY.walkSpan), R, br = Math.sin(T * 1.35) > 0 ? 1 : 0, fl = flick(T, 1), p;
    if (ph === 0 || ph === 2 || ph === 3 || ph === 5 || ph === 6) {
      var hx = LAY.heroX, y = gy + 2, dying = ph === 6, fire = { x: 1, c: dying ? [236, 98, 52] : [255, 170, 74], a: (dying ? 0.45 : 0.72) * (0.8 + fl * 0.35) };
      shadow(hx - 8, y + 1, 34, 0.6);
      var wood = [72, 48, 40], wl = mixC([126, 82, 56], fire.c, 0.25);                        /* log seat */
      if (ph < 5) { limb(hx - 13, y - 4, hx + 5, y - 4, 4.2, 4.2, wood, [44, 30, 32]); rect(hx - 12, y - 8, 16, 1, wl); ellipse(hx + 6, y - 4, 2, 4, wl); ellipse(hx + 6, y - 4, 1, 2, wood); }
      else { ellipse(hx - 3, y - 4, 12, 5, [46, 36, 46]); ellipse(hx - 2, y - 6, 9, 2, [84, 62, 66]); }
      drawCampfire(LAY.campX, y + 1, S, T, dying);
      p = P({ hx: -2, hy: -11, lean: 0.10, ff: [12, 0, 0], fb: [8, 0, 0], wind: 0.07, cloak: 24, hf: [13, -19], hb: [14, -21], headDy: br });
      p.hy += 0; var prop = 'rest';
      if (ph === 0) { var rub = Math.sin(T * 5.2) * smoothstep(0.42, 0.6, noise1(T * 0.28, 501)); p.hf = [14, -20 + br + rub * 1.4]; p.hb = [15, -21 + br - rub * 1.4]; var gt = win(S.ev, 23 + (LAY.heroX + 10) / 62, 27.4 + (LAY.heroX + 10) / 62, 0.6); if (gt > 0) { p.hf = [lerp(p.hf[0], 11 + Math.sin(T * 9) * 2.4 * gt, gt), lerp(p.hf[1], -38, gt)]; p.tilt = -0.12 * gt; } }
      else if (ph === 2) { var pk = smoothstep(0.5, 0.68, noise1(T * 0.33, 502)); prop = 'stick'; p.lean = 0.16 + pk * 0.10; p.hf = [12 + pk * 2, -17 + br]; p.hb = [9, -14]; p.sword = [28 + pk * 5 + Math.sin(T * 4) * pk * 1.6, -9 + pk * 3]; }
      else if (ph === 3) {
        var sp3 = sipAt(T, 13, 503), k3 = sp3.tip; prop = 'mug'; p.sip = sp3; p.lean = 0.14 - k3 * 0.10; p.tilt = 0.06 - k3 * 0.46; p.hf = [11, -17 + br * (1 - sp3.up)]; p.headDy = br * (1 - k3); if (k3 > 0.55) p.blink = 1;
        p.hb = [11, -13.5];
      }
      else if (ph === 5) { prop = 'play'; p.sword0 = 13; p.lean = 0.12; p.tilt = 0.12 + br * 0.04; var J5 = jam(T); p.hf = [7 + J5.strum * 0.7, -13.5 + J5.strum * 1.8]; p.hb = [J5.fret, -19.2 - (J5.fret - 17) * 0.43]; }
      else { prop = 'planted'; var lu = win(mod(T, 31), 17, 27, 2.4); p.lean = 0.42 - lu * 0.24; p.tilt = 0.6 - lu * 0.86; p.hf = [15, -19 + br]; p.hb = [15, -18 + br]; p.sword = [16, 0]; p.blink = lu < 0.3 && noise1(T * 0.4, 9) > 0.4 ? 1 : 0; }
      R = drawRig(p, hx, y, S, T, wear, fire, prop);
      if (ph === 5) for (var nn = 0; nn < 3; nn++) { var nq = frac(T * 0.22 + nn / 3); note(Math.round(hx + 12 + nn * 5 + Math.sin(T * 1.3 + nn * 2) * 3), Math.round(y - 30 - nq * 26), nn & 1 ? [255, 190, 110] : [206, 150, 255], Math.sin(Math.PI * nq) * 0.85); }
      drawCarry(hx - 25, y - 3, dying ? [240, 120, 50] : lan, S, T, 7, dying ? 26 : 36);
    } else if (ph === 1 || ph === 4 || ph === 7) {
      var y2 = gy + 10, sun = { x: -1, c: mixC([150, 176, 226], ph === 7 ? [255, 214, 160] : [255, 246, 214], S.day), a: 0.40 };
      shadow(wx, y2 + 1, 24, 0.62);
      if (ph === 7) p = limpPose(S.scroll, T);
      else p = walkPose(S.scroll, T, ph === 1 ? { L: 17, duty: 0.6, lift: 4.5, hip: 21.4, bob: 0.9, lean: 0.10, tilt: 0, arm: 6.5, wind: 0.85, cloak: 26 } : { L: 14, duty: 0.63, lift: 3.4, hip: 20.8, bob: 0.7, lean: 0.24, tilt: 0.22, arm: 4, wind: 0.5 });
      if (S.idx === 4) { var sg = smoothstep(0.50, 0.62, noise1(T * 0.11, 550)); p.hf = [lerp(p.hf[0], 13, sg), lerp(p.hf[1], -35, sg)]; p.lean += sg * 0.09; p.wind += sg * 0.35; }     /* arm up against the gusts */
      var lx, ly, sp = ph === 1 ? 17 / 0.6 : 14 / 0.63;
      if (ph === 7) { R = drawRig(p, wx, y2, S, T, wear, sun, 'cane'); lx = wx - 7; ly = y2 - 13 + Math.round(Math.sin(S.scroll / 16.6 * TAU)); drawCarry(lx, ly, [249, 125, 40], S, T, 8, 24); }
      else {
        var gulp = sipAt(T, 14, 511); p.sip = gulp; p.sipHand = 'hb'; p.tilt -= gulp.tip * (0.40 + p.tilt); p.lean -= gulp.tip * 0.06; if (gulp.tip > 0.55) p.blink = 1;
        R = drawRig(p, wx, y2, S, T, wear, sun, 'back');
        halo(R.cup[0] + 2, R.cup[1] + 4, 24 + S.audio * 12, [150, 214, 255], 0.10 + S.audio * 0.10, true); vessel(CUPS.andrew, R.cup[0], R.cup[1], R.cup[2], canLight(S));
        var fg = mulC([246, 204, 174], S.ambient), hX = Math.round(R.hb[0]), hY = Math.round(R.hb[1]); rect(hX, hY - 1, 3, 2, fg); rect(hX, hY + 1, 3, 1, mulC([206, 150, 124], S.ambient));
        if (ph === 1) for (var d = 0; d < 5; d++) { var dk = frac(S.scroll / sp * 2 - 0.12 + 0) + d * 0.02, da = (1 - dk) * 0.34; pblend(wx - 10 - dk * (10 + d * 3), y2 - 1 - dk * (2 + d * 1.6), [214, 194, 158], da); }
      }
    } else if (ph === 8) {
      var sX = LAY.stoneX, kx = sX - 20, yk = gy + 3;
      guitar(sX - 5, gy + 1, -0.05, -1, 1, S.ambient); shadow(kx - 6, yk + 1, 32, 0.6);
      drawCarry(kx - 30, yk - 3, lan, S, T, 7, 54);
      drawRig(kneelPose(T), kx, yk, S, T, 2, { x: 1, c: [255, 190, 110], a: 0.5 * (0.8 + fl * 0.3) }, 'none');
    }
  }
  /* ---- Scenery sprites ---- */
  function bushSprite(k) { return sprite('bush' + k, function () { var cs = []; for (var i = 0; i < 5; i++) cs.push([(i - 2) * 7 + h01(k, i) * 4, -4 - h01(k, i + 9) * 5 - (2 - Math.abs(i - 2)) * 2.4, 6 + h01(k, i + 19) * 4]); return new Tone(64, 34, 32, 30).puffs(cs, 1, 2.6, 500 + k); }); }
  function oakSprite(k) {      /* round-canopied field tree; 5/6 trunk */
    return sprite('oak' + k, function () {
      var s = new Tone(90, 96, 45, 92), cs = [];
      s.limb(0, 0, 1, -42, 4.5, 2.5, 5, 6); s.limb(0, -26, -13, -44, 2, 1.2, 5, 6); s.limb(1, -30, 14, -46, 2, 1.2, 5, 6); s.limb(-4, 1, -8, 2, 2, 1, 5, 6); s.limb(4, 1, 9, 2, 2, 1, 5, 6);
      for (var i = 0; i < 9; i++) { var a = i / 9 * TAU; cs.push([Math.cos(a) * 19 + h01(k, i) * 5, -55 + Math.sin(a) * 13 + h01(k, i + 9) * 4, 11 + h01(k, i + 20) * 4]); } cs.push([0, -58, 17]);
      return s.puffs(cs, -36, 3.2, 520 + k);
    });
  }
  function deadSprite(k) {     /* gnarled bare tree; 1/2 */
    return sprite('dead' + k, function () {
      var s = new Tone(130, 130, 65, 126), n = 0;
      (function grow(x, y, a, l, r) {
        if (l < 4 || n > 60) return; n++;
        var a2 = a + (h01(700 + k, n) - 0.5) * 0.5, x1 = x + Math.sin(a2) * l, y1 = y - Math.cos(a2) * l; s.limb(x, y, x1, y1, r, r * 0.7, 1, 2);
        grow(x1, y1, a2 - 0.25 - h01(k, n + 50) * 0.55, l * 0.76, r * 0.66); grow(x1, y1, a2 + 0.25 + h01(k, n + 90) * 0.55, l * 0.72, r * 0.62);
      })(0, 0, 0.05, 30, 5);
      s.limb(-3, 0, -10, 2, 2.5, 1, 1, 2); s.limb(3, 0, 10, 2, 2.5, 1, 1, 1); return s;
    });
  }
  function trunkSprite(k, tall) {    /* tall prelude forest trunk, runs off the top */
    return sprite('trunk' + k, function () {
      var GY = tall || GROUND_Y, s = new Tone(90, GY + 12, 45, GY + 4), w = 6 + (k % 3) * 1.5, b = (h01(k, 1) - 0.5) * 16;
      for (var i = 0; i < GY + 4; i++) { var q = i / GY, r = w * (1 - q * 0.45) + Math.pow(Math.max(0, 1 - i / 34), 2) * 8, x = b * q + Math.sin(q * 5 + k) * 3; for (var j = -Math.round(r); j <= r; j++) s.put(x + j, -i, j < -r * 0.55 ? 3 : ((noise2(j * 0.5, i * 0.07, 60 + k) > 0.62) ? 2 : 1)); }
      for (i = 0; i < 6; i++) { var y = -GY * (0.36 + i * 0.10), d = (i + k) & 1 ? 1 : -1, L = 14 + h01(k, i + 4) * 20, bx = b * (-y / GY); s.limb(bx, y, bx + d * L * 0.6, y - 5 - h01(k, i) * 6, 2.2, 1.4, 1, 3); s.limb(bx + d * L * 0.6, y - 8, bx + d * L, y - 5 + h01(k, i + 8) * 8, 1.3, 0.6, 1, 3); s.limb(bx + d * L * 0.5, y - 7, bx + d * L * 0.7, y - 18, 1, 0.5, 1, 3); }
      return s;
    });
  }
  function rockSprite(k) {     /* faceted boulder; 1..4 */
    return sprite('rock' + k, function () {
      var s = new Tone(60, 50, 30, 46), w = 13 + h01(k, 1) * 9, h = 14 + h01(k, 2) * 20, px0 = (h01(k, 3) - 0.5) * w * 0.8;
      for (var x = -Math.round(w); x <= w; x++) { var u = x < px0 ? (x + w) / (px0 + w) : (w - x) / (w - px0), t = Math.round(h * Math.pow(clamp(u, 0, 1), 0.55) * (0.82 + noise1(x * 0.3, 800 + k) * 0.3)); for (var y = 0; y < t; y++) { var ed = x - px0 - (t - y) * 0.12 + noise1(y * 0.3, 810 + k) * 4; s.put(x, -y, y === t - 1 ? 4 : (ed < -w * 0.35 ? 3 : (ed < 2 ? 2 : 1))); } }
      return s;
    });
  }
  function townSprite() {      /* 1 wall 2 wall-dark 3 roof 4 roof-light 5 window 6 window-warm */
    return sprite('town', function () {
      var s = new Tone(270, 90, 4, 84), x = 0, i = 0;
      while (x < 236) {
        var w = 17 + (hash32(91, i) % 12), h = 19 + (hash32(92, i) % 20), k, church = i === 5; if (church) { w = 15; h = 40; }
        for (k = 0; k < w; k++) s.box(x + k, -h, 1, h + 3, k > w * 0.62 ? 2 : 1);
        var rh = church ? 26 : 8 + (hash32(93, i) % 5); for (k = 0; k < rh; k++) { var hw = Math.round((w / 2 + 2) * (1 - k / rh)); s.box(x + (w >> 1) - hw, -h - k, hw * 2 + 1, 1, 3); s.box(x + (w >> 1) - hw, -h - k, Math.max(1, hw >> 1), 1, 4); }
        if (!church && (i & 1)) s.box(x + 3, -h - 9, 3, 8, 2);
        if (church) { s.box(x + 7, -h - 32, 1, 7, 4); s.box(x + 5, -h - 30, 5, 1, 4); }
        for (var wy = -h + 5; wy < -6; wy += 9) for (var wx = 4; wx < w - 4; wx += 7) if (hash32(94 + i, wx * 31 + wy) % 5 > 1) s.box(x + wx, wy, 2, 4, (hash32(95 + i, wx + wy) & 1) ? 5 : 6);
        x += w + (hash32(96, i) % 4) - 1; i++;
      }
      return s;
    });
  }
  function grassRow(y, n, seed, off, hMin, hVar, cols, T, span) {
    span = span || W + 20;
    for (var i = 0; i < n; i++) { var h = hash32(seed, i), x = wrap(h % span, off, span, 10), L = hMin + ((h >>> 12) % (hVar + 1)); blade(x, y + ((h >>> 20) & 1), L, gust(x + off * 0.4, T) * L * 0.32 + ((h >>> 24) % 3 - 1), cols[(h >>> 8) % cols.length]); }
  }

  /* ---- Biomes ---- */
  function foreGrass(S, T, cD, cE, n, hh) {
    var off = S.scroll * 1.5 - S.mx * 1.1;
    grassRow(H + 1, Math.round(n * LAY.scaleW), 77, off, hh, 10, [cD, cD, cE], T, W + 40);
  }

  /* Real mirrored water: samples the picture above the bank */
  function drawWater(S, T, y0) {
    var wt = mixC(mixC([26, 30, 30], S.pal[1], 0.25), mixC([92, 96, 72], S.pal[2], 0.3), S.day), hl = mixC(S.pal[3], [255, 255, 255], 0.25), w = TW;
    for (var y = y0; y < H; y++) {
      var d = y - y0, src = Math.round(y0 - 1 - d * 1.75), a = 0.42 + d / (H - y0) * 0.26, amp = 0.6 + d * 0.07; if (src < 0) src = 0;
      var o = Math.round(Math.sin(d * 0.85 + T * 1.6) * amp + Math.sin(d * 0.31 - T * 0.9) * amp * 0.7);
      for (var x = 0; x < w; x++) { var sx = x + o; sx = sx < 0 ? 0 : (sx >= w ? w - 1 : sx); var s = (src * w + sx) << 2, i = (y * w + x) << 2; px[i] = px[s] * (1 - a) + wt[0] * a; px[i + 1] = px[s + 1] * (1 - a) + wt[1] * a; px[i + 2] = px[s + 2] * (1 - a) + wt[2] * a; }
    }
    var i2, h, off = S.scroll - S.mx * 0.72;
    for (i2 = 0; i2 < 60; i2++) {                                  /* glints */
      h = hash32(0x61, i2); var dp = (h >>> 9) % (H - y0 - 4), gl = Math.sin(T * (0.7 + (h & 3) * 0.2) + i2 * 2.4), L = (4 + dp * 0.22) * gl, gx = wrap(h % (W + 40), off * (1 + dp / 120), W + 40, 20);
      if (gl > 0.1) rectBlend(gx - L, y0 + 3 + dp, L * 2, 1, hl, 0.34 * gl);
    }
    var pg = [mixC([34, 62, 56], [88, 138, 84], S.day), mixC([56, 88, 72], [126, 172, 100], S.day)];
    for (i2 = 0; i2 < 16; i2++) {                                  /* lily pads */
      h = hash32(0x62, i2); var ly = y0 + 9 + (h >>> 9) % (H - y0 - 14), lx = Math.round(wrap(h % (W + 40), off * (1 + (ly - y0) / 120), W + 40, 20)), r = 4 + (h & 3) + (ly - y0) / 16;
      ly += Math.sin(T * 0.8 + i2) > 0.6 ? 1 : 0; rectBlend(lx - r, ly + 1, r * 2, 1, [0, 0, 0], 0.3); ellipse(lx, ly, r, r * 0.32, pg[0]); rect(lx - r * 0.6, ly - 1, r, 1, pg[1]);
      if (i2 % 4 === 0) { pset(lx + 1, ly - 2, [246, 196, 214]); pset(lx, ly - 2, [226, 140, 176]); pset(lx + 2, ly - 2, [226, 140, 176]); pset(lx + 1, ly - 3, [255, 232, 238]); }
    }
    var rc = mixC([18, 30, 32], [54, 78, 52], S.day), rh = mixC([60, 42, 40], [112, 76, 50], S.day);
    for (i2 = 0; i2 < 34; i2++) {                                  /* cattails in clumps */
      h = hash32(0x63, i2 >> 2); var cx = wrap(h % (W + 120), S.scroll * 1.4 - S.mx, W + 120, 60) + (i2 & 3) * 5, hh = 20 + hash32(0x64, i2) % 18, b = gust(cx, T) * 5 + (i2 & 3) - 1.5;
      blade(cx, H, hh, b, rc); blade(cx + 2, H, hh * 0.6, b * 0.8 + 3, rc); for (var z = 0; z < 6; z++) rect(cx + b - 1 + (z > 2 ? 0 : 0), H - hh - z, 2, 1, rh);
    }
  }

  function drawPuddles(S, T) {
    var y0 = GROUND_Y + 12, w = TW, h = H - y0, x, y;
    if (!puddle) { puddle = new Float32Array(w * h); for (y = 0; y < h; y++) for (x = 0; x < w; x++) puddle[y * w + x] = smoothstep(0.56, 0.66, noise2(x * 0.022 + 7, y * 0.13 + 3, 420) * 0.75 + noise2(x * 0.08, y * 0.3, 421) * 0.25) * smoothstep(0, 5, y); }
    for (y = 0; y < h; y++) { var src = Math.max(0, Math.round(GROUND_Y - 2 - y * 2.1)), o = Math.round(Math.sin(y * 0.9 + T * 1.9) * 1.3); for (x = 0; x < w; x++) { var q = puddle[y * w + x]; if (q < 0.02) continue; q *= 0.62; var i = ((y + y0) * w + x) << 2, s = (src * w + clamp(x + o, 0, w - 1)) << 2; px[i] = px[i] * (1 - q) + (px[s] * 0.8 + 16) * q; px[i + 1] = px[i + 1] * (1 - q) + (px[s + 1] * 0.8 + 4) * q; px[i + 2] = px[i + 2] * (1 - q) + (px[s + 2] * 0.8 + 12) * q; } }
  }

  /* ---- Themes, skies, labels ---- */
  var THEMES = {
    lantern:   { skyTint: [20, 14, 38], tintAmt: 0.00, lan: [251, 191, 36], aura: [224, 218, 250], mist: [88, 108, 128] },
    bloodmoon: { skyTint: [64, 10, 22], tintAmt: 0.30, lan: [251, 146, 60], aura: [244, 68, 98],   mist: [122, 38, 56] },
    ghostmist: { skyTint: [10, 44, 62], tintAmt: 0.30, lan: [103, 232, 249], aura: [186, 248, 255], mist: [66, 152, 178] },
    mossruin:  { skyTint: [10, 44, 34], tintAmt: 0.28, lan: [251, 191, 36], aura: [210, 248, 228], mist: [64, 128, 104] }
  };

  /* ---- Weather & motes ---- */
  function drawMotes(S, T) {
    var b = S.biome, n = Math.round((b === 1 ? 30 : 38) * LAY.scaleW + 8), i;
    for (i = 0; i < n; i++) {
      var h = hash32(0xF10FE, i), x, y, a;
      if (b === 1) {                 /* fireflies: wander and blink */
        x = wrap((h % W) + Math.sin(T * 0.31 + i) * 26 + Math.sin(T * 0.83 + i * 2.3) * 9, S.scroll * 0.6, W + 20, 10); y = GROUND_Y - 6 - ((h >>> 9) % 92) + Math.sin(T * 0.47 + i * 1.7) * 13;
        a = Math.pow(Math.max(0, Math.sin(T * (0.7 + (h & 3) * 0.13) + i * 1.9)), 2) * (1 - S.day * 0.5); if (a > 0.03) { halo(x, y, 9, [170, 240, 110], a * 0.42, true); padd(x, y, [226, 255, 170], a); }
      } else {
        var sp = b === 2 ? -7 - (h & 7) : (S.noon ? 4 : 5) + (h & 3), span = GROUND_Y - 10, k = T * sp / span + (h & 1023) / 1024; y = GROUND_Y - frac(k) * span; x = wrap((h >>> 10) % W + Math.sin(T * 0.5 + i * 1.3) * 16 + T * (b === 2 ? 9 : 5), S.scroll * 0.5, W + 20, 10);
        a = Math.sin(Math.PI * frac(k)) * (0.35 + 0.4 * noise1(T * 1.3 + i * 7, 46) + S.audio * 0.3);
        if (b === 2) pblend(x, y, (i % 5) ? [160, 142, 150] : [255, 140, 60], a * 0.8); else padd(x, y, mixC(mixC(S.th.lan, [255, 236, 190], 0.4), [255, 250, 220], S.day), a * (0.75 - S.day * 0.25));
      }
    }
  }

  /* ---- Forest Death Prelude ---- */
  function drawForest(S, T) {
    var gy = GROUND_Y, t = clamp(S.inP, 0, 6), i, x, mist0 = [70, 98, 116];
    var dist = 40 * (t < 3 ? t : 3 + (1 - Math.pow(1 - clamp((t - 3) / 0.6, 0, 1), 2)) * 0.2), sc = dist * 0.55, m = S.mx;
    gradient(0, gy, [[12, 18, 34], [20, 32, 50], [38, 58, 74], [66, 92, 102]], 12);
    halo(W * 0.56 + m * 0.1, gy * 0.40, 190, [150, 190, 214], 0.30, true);
    for (i = 0; i < 15; i++) trunkSprite(i % 4).draw(wrap(i * (W + 120) / 15 + (i * 29) % 31, sc * 0.25 - m * 0.15, W + 120, 60), gy, [0, [40, 58, 74], [44, 64, 80], [52, 76, 92]]);
    mist(gy - 40, 50, mist0, 0.55, T, 5, 380);
    for (i = 0; i < 10; i++) trunkSprite((i + 1) % 4).draw(wrap(i * (W + 140) / 10 + (i * 47) % 53, sc * 0.55 - m * 0.3, W + 140, 70), gy + 1, [0, [22, 33, 46], [27, 40, 54], [40, 60, 76]]);
    for (var s = 0; s < 5; s++) {     /* moonlight shafts through the canopy */
      var bx = W * (0.30 + s * 0.13), al = 0.05 + noise1(T * 0.25 + s * 4, 47) * 0.09;
      for (var y = 0; y < gy; y++) { var w = 9 + y * 0.06, cx = bx - y * 0.34; for (x = Math.floor(cx - w); x < cx + w; x++) padd(x, y, [150, 190, 210], al * (1 - Math.abs(x - cx) / w) * (1 - y / gy * 0.7) + (bayer(x, y) - 0.5) * 0.008); }
    }
    gradient(gy, H, [[34, 48, 50], [18, 27, 32], [8, 12, 17]], 9); grassRow(gy + 1, 260, 61, dist - m * 0.7, 2, 4, [[52, 74, 72], [34, 50, 52]], T);
    for (i = 0; i < 4; i++) { var bl = mod(T * 0.8 + i * 1.7, 5) < 0.18 ? 0 : 1, ex = wrap([90, 260, 590, 780][i] * W / 860, sc * 0.55, W + 60, 30), ey = gy - 34 - (i * 17) % 40; if (bl) { padd(ex, ey, [255, 196, 90], 0.7); padd(ex + 5, ey, [255, 196, 90], 0.7); } }
    /* one continuous performance: stagger, buckle, fall */
    var hx = LAY.introX + LAY.introSpan * Math.min(1, t / 3.3), y2 = gy + 8, kD = smoothstep(2.9, 3.6, t), fD = smoothstep(3.75, 4.35, t); fD = fD * fD;
    var A = limpPose(dist, T); A.wind = 0.4;
    var K = P({ hx: 0, hy: -9, lean: 0.34 + Math.sin(t * 9) * 0.03, tilt: 0.7, ff: [-9, 0, 0.9], fb: [-11, 0, 0.9], hf: [12, -12], hb: [10, -9], wind: 0.12, cloak: 26, sword: [15, 0], blink: 1 });
    var F = P({ hx: 2, hy: -4, lean: 1.48, tilt: 0.55, ff: [-16, 0, 1], fb: [-18, 0, 1], hf: [26, -2], hb: [24, -2], wind: 0.9, cloak: 20, sword: [44, 0], headDy: 3, blink: 1 });
    A.blink = 0; var p = fD > 0 ? mixP(K, F, fD) : mixP(A, K, kD); p.sword = fD > 0 ? [lerp(15, 46, fD), 0] : (kD > 0 ? [lerp(A.sword[0], 15, kD), lerp(A.sword[1], 0, kD)] : A.sword);
    shadow(hx + fD * 8, y2 + 1, 28 + fD * 12, 0.7); drawRig(p, hx, y2, S, T, 2, { x: 1, c: [150, 196, 220], a: 0.42 }, 'cane');
    if (t > 4.3 && t < 5.3) for (i = 0; i < 14; i++) { var q = (t - 4.3), dir = (i & 1 ? 1 : -1); halo(hx + 14 + dir * (6 + q * (14 + i * 2)), y2 - 1 - q * (3 + i % 4 * 3), 3 + q * 6, [96, 116, 122], (1 - q) * 0.30, false); }
    mist(gy + 2, 20, mist0, 0.42, T, 12, 390);
    for (i = 0; i < 5; i++) { var fxx = wrap(i * (W + 260) / 5 + 60, dist * 1.5 - m, W + 260, 130), fp = [0, [7, 11, 17], [9, 14, 21], [17, 27, 36]]; trunkSprite(i % 4 + 4, H + 14).draw(fxx, H + 6, fp); }
    for (i = 0; i < 40; i++) { var h = hash32(0xA5, i); padd(wrap(h % W, T * 7 + sc, W, 0) + Math.sin(T * 0.6 + i) * 6, mod((h >>> 9) + T * 6, gy), [130, 164, 176], 0.18 + 0.3 * noise1(T + i * 3, 48)); }
    grassRow(H + 1, Math.round(150 * LAY.scaleW), 62, dist * 1.6 - m, 8, 14, [[6, 10, 14], [10, 16, 20]], T, W + 40);
  }

  /* ---- Scene assembly ---- */
  /* ---- The three-day journey: twelve scenes of 100 s, one hour every 16.7 s ---- */
  var J = [   /* place, act, scroll speed, wear, theme icon, marker colour */
    { place: 0, act: 0, sp: 0,  wear: 0 }, { place: 0, act: 1, sp: 36, wear: 0 },
    { place: 1, act: 2, sp: 0,  wear: 0 }, { place: 1, act: 4, sp: 18, wear: 0 },
    { place: 2, act: 4, sp: 15, wear: 1 }, { place: 2, act: 3, sp: 0,  wear: 1 },
    { place: 3, act: 4, sp: 18, wear: 1 }, { place: 3, act: 5, sp: 0,  wear: 1 },
    { place: 4, act: 7, sp: 13, wear: 2 }, { place: 4, act: 8, sp: 0,  wear: 2 },
    { place: 0, act: 6, sp: 0,  wear: 2 }, { place: 5, act: 9, sp: 0,  wear: 2 }];
  var PLACES = ['BELLWICK', 'AMBERMIRE', 'PALEHOLT', 'GREYTIDE', 'REDSTAIR', 'BELLWICK'], PARTS = ['DAY 1', 'NIGHT 1', 'DAY 2', 'NIGHT 2', 'DAY 3', 'NIGHT 3'],
    CARDS = [['MORNING IN', 'BELLWICK'], ['EVENING IN', 'AMBERMIRE'], ['MORNING IN', 'PALEHOLT'], ['EVENING IN', 'GREYTIDE'], ['MORNING IN', 'REDSTAIR'], ['BACK HOME IN', 'BELLWICK'], ['', 'ONE LAST SONG']];
  var PCOL = [[251, 191, 36], [150, 214, 150], [176, 216, 250], [140, 190, 214], [244, 150, 84], [255, 178, 112]];
  /* skies by half-day: [progress 0..1, four colours top to horizon] */
  var JSKY = [
    [[0, [30, 40, 88], [78, 76, 128], [172, 114, 126], [246, 162, 102]], [0.2, [52, 104, 184], [104, 152, 208], [172, 192, 212], [244, 214, 166]], [0.5, [46, 118, 204], [94, 164, 224], [158, 202, 226], [226, 224, 190]], [0.8, [58, 96, 176], [120, 136, 194], [202, 172, 180], [250, 202, 138]], [1, [44, 44, 104], [106, 72, 128], [198, 104, 112], [250, 158, 94]]],
    [[0, [34, 32, 80], [80, 54, 102], [146, 80, 100], [214, 118, 84]], [0.22, [10, 16, 38], [18, 34, 54], [34, 58, 70], [64, 88, 84]], [0.7, [7, 12, 30], [13, 28, 46], [26, 50, 62], [52, 78, 78]], [1, [26, 40, 70], [54, 78, 98], [100, 112, 118], [162, 140, 122]]],
    [[0, [58, 76, 120], [110, 118, 156], [178, 158, 178], [232, 192, 182]], [0.25, [84, 108, 142], [130, 152, 178], [174, 190, 206], [212, 220, 226]], [0.7, [78, 102, 138], [124, 146, 174], [170, 184, 202], [210, 214, 222]], [1, [38, 48, 88], [80, 82, 124], [136, 118, 150], [196, 154, 156]]],
    [[0, [34, 44, 78], [68, 70, 106], [116, 104, 126], [164, 130, 128]], [0.22, [10, 18, 34], [18, 34, 54], [36, 56, 74], [62, 82, 96]], [0.7, [8, 14, 28], [15, 30, 48], [30, 50, 66], [54, 74, 88]], [1, [40, 36, 62], [80, 62, 84], [130, 92, 92], [182, 128, 102]]],
    [[0, [62, 42, 70], [118, 66, 78], [184, 102, 80], [238, 154, 92]], [0.3, [112, 92, 118], [162, 118, 116], [206, 152, 118], [238, 196, 140]], [0.65, [116, 78, 98], [168, 96, 92], [212, 130, 92], [240, 178, 114]], [1, [48, 20, 50], [106, 34, 56], [178, 60, 52], [238, 112, 58]]],
    [[0, [44, 18, 50], [92, 30, 56], [152, 48, 54], [214, 88, 58]], [0.2, [14, 8, 30], [32, 14, 42], [66, 24, 50], [112, 44, 58]], [0.6, [12, 6, 24], [30, 10, 34], [72, 20, 42], [126, 42, 50]], [1, [58, 24, 40], [122, 50, 50], [206, 112, 68], [255, 196, 118]]]];
  function skyAt(k, u) {
    var a = JSKY[k], i = 0, o = [], j; u = clamp(u, 0, 1); while (i < a.length - 2 && u > a[i + 1][0]) i++;
    var q = smoothstep(a[i][0], a[i + 1][0], u); for (j = 1; j < 5; j++) o.push(mixC(a[i][j], a[i + 1][j], q)); return o;
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function clockText(cyc) { var m = Math.floor((6 + cyc * 72 / CYCLE_SEC) * 6 + 1e-6) * 10, h = Math.floor(m / 60) % 24; return ((h + 11) % 12 + 1) + ':' + pad2(m % 60) + (h < 12 ? ' AM' : ' PM'); }

  /* a c()-style mixer that follows the light, never snaps between day and night colours */
  function tint(S) { var hz = S.pal[3], d = S.day; return function (a, b, k) { return mixC(mixC(b, a, d), hz, k || 0); }; }

  /* ---- Bellhollow: a walled town that hangs a lantern for everyone who is away ---- */
  function wallSprite() {      /* 1 mortar 2 dark 3 mid 4 light 5 rim ; 480 wide with towers */
    return sprite('jwall', function () {
      var s = new Tone(500, 96, 250, 90);
      function st(x0, w, h, seed) {
        for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) { var row = j >> 2, off = (row & 1) * 4, b = h01(seed + row, Math.floor((i + off) / 9)), v = i < 2 ? 5 : (b > 0.8 ? 4 : (b < 0.2 ? 2 : 3)); if ((j & 3) === 3 || (i + off) % 9 === 8) v = b < 0.7 ? 1 : 2; if (i > w - 5) v = Math.max(1, v - 1); s.put(x0 + i, -h + j, v); }
        s.box(x0 - 1, -h - 1, w + 2, 2, 5); for (var c = 0; c < w - 3; c += 8) { s.box(x0 + c, -h - 6, 5, 5, 3); s.box(x0 + c, -h - 6, 5, 1, 5); }
      }
      st(-240, 480, 34, 3); [-240, -96, 60, 206].forEach(function (x, i) { st(x, 32, 50 + (i & 1) * 6, 40 + i * 9); s.box(x + 14, -40, 4, 8, 6); });
      for (var y = 0; y < 27; y++) { var hw = y > 15 ? Math.round(13 * Math.sqrt(Math.max(0, 1 - Math.pow((y - 15) / 12, 2)))) : 13; s.box(-hw, -y, hw * 2, 1, 7); if (hw < 13 || y < 16) { s.put(-hw - 1, -y, 5); s.put(hw, -y, 5); } }   /* gate */
      return s;
    });
  }
  function jTown(x, by, S, T, k) {     /* k: how lit up the town is (0 day .. 1 festival) */
    var c = tint(S), i, lan = S.th.lan, w = 0.85 + flick(T * 0.3, 40) * 0.15, nt = 1 - S.day, hzk = 0.12;
    var win = mixC(c([92, 96, 118], [92, 70, 60], 0.1), mulC(lan, [w, w, w]), nt), win2 = mixC(c([104, 108, 128], [70, 54, 60], 0.1), [240, 150, 74], nt);
    var tw = [0, c([176, 150, 132], [52, 44, 68], hzk), c([136, 112, 112], [36, 30, 52], hzk), c([70, 112, 128], [28, 34, 58], hzk), c([112, 158, 164], [52, 62, 92], hzk), win, win2];
    if (nt > 0.1) halo(x, by - 40, 170, [255, 164, 88], 0.10 * nt + 0.12 * k, true, 0.5);
    townSprite().draw(x - 232, by - 22, tw); townSprite().draw(x + 4, by - 24, tw, undefined, true);
    drawTower(x + (LAY.isPortrait ? 62 : 74), by - 6, 2, S, T);
    wallSprite().draw(x, by, [0, c([116, 104, 104], [30, 25, 42], 0.06), c([142, 128, 120], [40, 34, 54], 0.06), c([168, 152, 136], [52, 45, 68], 0.06), c([190, 174, 152], [64, 56, 82], 0.06), c([222, 206, 178], [98, 86, 116], 0.06), win, mixC([44, 32, 38], [255, 176, 92], nt * 0.55 + k * 0.25)]);
    if (nt > 0.1 || k) halo(x, by - 8, 40, lan, 0.30 * Math.max(nt, k), true);
    /* strings of paper lanterns, tower to tower */
    var pc = [[250, 120, 84], [252, 196, 92], [150, 206, 176], [236, 150, 178]];
    [[-224, -80, 60], [-80, 76, 62], [76, 222, 60]].forEach(function (g, n) {
      for (i = 0; i <= 60; i++) { var u = i / 60, sag = Math.sin(Math.PI * u) * (15 + Math.sin(T * 0.7 + n) * 1.4), X = x + lerp(g[0], g[1], u), Y = by - g[2] + sag; pset(X, Y, c([92, 76, 70], [44, 34, 48], 0)); }
      for (i = 1; i < 8; i++) { u = i / 8; X = Math.round(x + lerp(g[0], g[1], u) + Math.sin(T * 1.1 + i + n * 2) * 1.2); Y = Math.round(by - g[2] + Math.sin(Math.PI * u) * (15 + Math.sin(T * 0.7 + n) * 1.4)) + 1; var q = pc[(i + n) & 3], on = Math.max(nt, k), cc = mixC(mulC(q, [0.86, 0.86, 0.86]), mixC(q, [255, 236, 190], 0.35), on); rect(X - 1, Y, 4, 5, cc); rect(X, Y - 1, 2, 7, mulC(cc, [0.9, 0.82, 0.8])); rect(X, Y + 1, 2, 3, mixC(cc, [255, 250, 220], 0.2 + on * 0.5)); if (on > 0.15) halo(X + 1, Y + 2, 13, q, 0.30 * on * (0.8 + flick(T, 60 + i + n * 9) * 0.35), true); }
    });
    for (i = 0; i < 4; i++) for (var m = 0; m < 4; m++) { var st = frac(T * 0.08 + m / 4 + i * 0.17); halo(x - 190 + i * 112 + st * 22, by - 74 - st * 30, 2 + st * 6, c([238, 238, 240], [112, 102, 130], 0), Math.sin(Math.PI * st) * 0.22, false); }
  }
  /* lanterns let go at midnight: they climb slowly past the moon */
  function jLanterns(S, T, k, front) {
    if (k <= 0) return; var n = Math.round((front ? 14 : 34) * Math.min(1.3, LAY.scaleW + 0.35)), i;
    for (i = 0; i < n; i++) {
      var h = hash32(front ? 0x1A7 : 0x1A3, i), sp = front ? 9 : 5.5, span = GROUND_Y - 10, y = GROUND_Y - 34 - mod(T * sp * (0.8 + (h & 7) * 0.06) + (h >>> 8) % span, span), x = mod((h >>> 3) % W + Math.sin(T * 0.25 + i * 1.7) * 14 + T * 1.6, W + 40) - 20, up = (GROUND_Y - 34 - y) / span, a = k * smoothstep(0, 0.10, up) * (1 - smoothstep(0.78, 1, up));
      if (a < 0.03) continue; if (!front) { var dx = x - LAY.moonX, dy = y - S.moonY; if (dx * dx + dy * dy < Math.pow(S.moonR + 7, 2)) continue; } else if (Math.abs(x - LAY.moonX) < S.moonR + 8 && y < S.moonY + S.moonR + 8) continue;
      var f = 0.8 + flick(T * 0.7, 200 + i) * 0.3, s = front ? 1 : 0; halo(x, y, front ? 17 : 10, [255, 160, 74], a * 0.42 * f, true);
      rectBlend(x - 1 - s, y - 2 - s, 3 + s * 2, 4 + s * 2, [250, 170, 90], a); rectBlend(x - s, y - 1 + s, 1 + s * 2, 2, [255, 240, 190], a); rectBlend(x - 1 - s, y - 3 - s, 3 + s * 2, 1, [214, 104, 64], a);
    }
  }
  function jFields(S, T) {
    var gy = GROUND_Y, n = S.noon, sc = S.scroll, m = S.mx, i, x, c = tint(S), last = S.idx >= 10, fest = last ? 1 : 0;
    ridge(function (x) { var u = (x + sc * 0.03 - m * 0.10) * 0.011; return 58 + Math.sin(u * 1.3) * 16 + noise1(u * 4 + 90, 21) * 26; }, gy, c([104, 146, 176], [60, 60, 100], 0.5), c([150, 184, 200], [98, 88, 124], 0.45));
    ridge(function (x) { var u = (x + sc * 0.09 - m * 0.18) * 0.016; return 36 + Math.sin(u) * 13 + Math.sin(u * 2.3 + 1.1) * 6; }, gy, c([102, 158, 118], [44, 54, 78], 0.28), c([146, 194, 134], [74, 78, 104], 0.28));
    var tx = n ? wrap(W * 0.70, sc * 0.06 - m * 0.2, W + 900, 380) : (LAY.isPortrait ? W * 0.60 : W * 0.735) + m * 0.2;
    if (tx > -260 && tx < W + 260) jTown(Math.round(tx), gy - 9, S, T, fest);
    ridge(function (x) { var u = (x + sc * 0.30 - m * 0.34) * 0.024; return 13 + Math.sin(u) * 4 + Math.sin(u * 2.7) * 2; }, gy, c([74, 136, 82], [28, 42, 54], 0.08), c([128, 184, 96], [54, 70, 78], 0.08), 2);
    var leaf = [0, c([36, 88, 54], [16, 28, 36], 0.05), c([56, 122, 62], [24, 42, 46], 0.05), c([92, 158, 72], [38, 60, 58], 0.05), c([152, 200, 92], [66, 86, 78], 0.05), c([88, 62, 46], [30, 24, 32], 0), c([134, 98, 66], [58, 44, 50], 0)];
    var span = W + 300, mo = sc * 0.55 - m * 0.42;
    for (i = 0; i < 4; i++) { x = n ? wrap(i * span / 4 + 40, mo, span, 150) : [W * 0.05, W * 0.17, W * 0.99, -999][i] + m * 0.42; oakSprite(i % 3).draw(x, gy - 3, leaf); }
    for (i = 0; i < 10; i++) { x = wrap(i * span / 10 + 30 + (i * 37) % 50, mo, span, 150); if (!n && x > LAY.heroX - 34) continue; bushSprite(i % 4).draw(x, gy - 2, leaf); }
    var red = last ? 0.18 : 0, z = function (a, b) { return mixC(c(a, b, 0), [70, 22, 40], red); };
    var gH = z([128, 190, 92], [62, 88, 76]), gM = z([86, 152, 72], [40, 62, 58]), gL = z([48, 100, 56], [24, 40, 44]), gD = z([26, 60, 40], [12, 20, 28]), pa = z([190, 160, 116], [88, 72, 72]), pd = z([150, 120, 84], [60, 48, 54]), fo = sc - m * 0.72;
    gradient(gy - 5, gy + 6, [gH, gM], 4); gradient(gy + 6, gy + 19, [pa, pd], 5); gradient(gy + 19, H, [gM, gL, gD], 9);
    for (i = 0; i < 50; i++) { var h = hash32(0xF1E1D, i); x = wrap(h % (W + 20), fo, W + 20, 10); rect(x, gy + 9 + (h >>> 9) % 8, 2 + (h >>> 14) % 4, 1, i & 1 ? pd : z([212, 184, 140], [108, 90, 86])); }
    grassRow(gy + 6, 260, 31, fo, 2, 3, [gH, gM, gM], T); grassRow(gy + 20, 220, 32, fo, 2, 4, [gH, gM], T);
    for (i = 0; i < 5; i++) grassRow(gy + 30 + i * 9, 70, 33 + i, fo * (1 + i * 0.07), 3, 4 + (i >> 1), i < 2 ? [gH, gM] : [gM, gL, gL], T);
    for (i = 0; i < 80; i++) { var hf = hash32(0xF10, i), dp = (hf >>> 9) % (H - gy - 26), yf = gy + 24 + dp, xf = wrap(hf % (W + 20), fo * (1 + dp / 160), W + 20, 10), b = Math.round(gust(xf, T) * 1.3), fc = mixC(mixC([[250, 206, 92], [246, 240, 250], [232, 112, 116], [168, 150, 236]][i & 3], [44, 50, 84], 0.55), [[250, 206, 92], [246, 240, 250], [232, 112, 116], [168, 150, 236]][i & 3], S.day); pset(xf, yf, gH); pset(xf + b, yf - 1, fc); pset(xf + b + 1, yf - 1, fc); }
  }

  /* the same tower seen from far away: the town is the middle of the land, so from the outer regions it is only a mark on the horizon */
  function farTower(x, by, h, S, T, hzk) {
    x = Math.round(x); by = Math.round(by); if (x < -20 || x > W + 20) return;
    var c = tint(S), d = c([96, 102, 128], [26, 22, 42], hzk), l = c([134, 140, 164], [50, 44, 70], hzk), r = c([78, 84, 112], [20, 17, 34], hzk), w = Math.max(3, Math.round(h * 0.11)), b = Math.round(h * 0.56), t = Math.round(h * 0.16), sp = h - b - t, k;
    rect(x - w, by - b, w * 2 + 1, b, d); rect(x - w, by - b, 1, b, l); rect(x - w - 1, by - b - 1, w * 2 + 3, 1, l);
    rect(x - w + 1, by - b - t, w * 2 - 1, t, d); rect(x - w + 1, by - b - t, 1, t, l);
    for (k = 0; k < sp; k++) { var q = Math.round(w * (1 - k / sp)); rect(x - q, by - b - t - k, q * 2 + 1, 1, r); pset(x - q, by - b - t - k, l); }
    var g = mixC(S.th.lan, [255, 246, 220], 0.35), nt = 1 - S.day; rect(x, by - b - t + 2, 1, Math.max(2, t - 4), mixC(d, g, 0.35 + nt * 0.65));
    circle(x, by - b + w + 2, w - 1, mixC(c([214, 212, 206], [214, 176, 112], hzk), g, nt * 0.5)); if (nt > 0.05) halo(x, by - b + w + 2, 13, S.th.lan, 0.34 * nt * (0.85 + flick(T * 0.5, 3) * 0.15), true);
  }
  /* ---- Bellwick, inside the walls: the square at the foot of the tower ---- */
  function houseSprite(k, h) {      /* 1 stone 2 plaster shade 3 plaster 4 timber 5 roof dark 6 roof 7 roof light 8 window 9 frame */
    return sprite('jhouse' + k + '_' + h, function () {
      var w = 58 + k * 6, s = new Tone(w + 24, h + 52, (w + 24) >> 1, h + 48), i, j, x0 = -(w >> 1), f = Math.max(1, Math.round((h - 24) / 30)), fh = (h - 22) / f;
      for (j = 0; j < 22; j++) for (i = 0; i < w; i++) s.put(x0 + i, -j, (j % 5 === 4 || (i + ((j / 5 | 0) & 1) * 5) % 10 === 9) ? 4 : (h01(k + (j / 5 | 0), (i + ((j / 5 | 0) & 1) * 5) / 10 | 0) > 0.6 ? 2 : 1));
      for (j = 22; j < h; j++) for (i = -2; i < w + 2; i++) s.put(x0 + i, -j, i > w * 0.72 ? 2 : (noise2(i * 0.1, j * 0.1, 800 + k) > 0.68 ? 2 : 3));
      for (var n = 0; n < f; n++) { var y = -22 - Math.round(n * fh); s.box(x0 - 3, y - 2, w + 6, 3, 4); for (i = 0; i <= 3; i++) s.box(x0 - 2 + Math.round(i * (w + 1) / 3), y - Math.round(fh), 2, Math.round(fh), 4);
        for (i = 0; i < 3; i++) { var cx = x0 + Math.round((i + 0.5) * w / 3), sty = hash32(k * 7 + n, i) % 4; if (sty === 0) for (j = 0; j < fh - 3; j++) { var q = j / (fh - 3) * (w / 3 - 4); s.put(cx - (w / 6 - 2) + q, y - 3 - j, 4); s.put(cx - (w / 6 - 3) + q, y - 3 - j, 4); } else { s.box(cx - 5, y - 20, 10, 14, 9); s.box(cx - 4, y - 19, 8, 12, 8); s.box(cx, y - 19, 1, 12, 9); s.box(cx - 4, y - 14, 8, 1, 9); s.box(cx - 6, y - 6, 12, 2, 4); } } }
      var rh = 34 + k * 3; for (j = 0; j < rh; j++) { var hw = Math.round((w / 2 + 8) * (1 - Math.pow(j / rh, 0.85))); for (i = -hw; i <= hw; i++) s.put(i, -h - j, (j % 4 === 3) ? 5 : (i < -hw + 2 ? 7 : ((i + (j >> 2) * 3 + 90) % 6 === 0 ? 5 : (i > hw * 0.35 ? 5 : 6)))); }
      s.box(x0 - 8, -h - 1, w + 16, 2, 4); s.box((w >> 2) - 4, -h - rh + 2, 9, 20, 1); s.box((w >> 2) - 6, -h - rh, 13, 3, 2);
      s.box(-8, -18, 14, 18, 4); s.box(-6, -16, 10, 16, 9); s.put(2, -8, 8); return s;
    });
  }
  function stall(x, y, c, S, T, k) {
    var i, j, a = [[196, 74, 70], [70, 116, 140]][k & 1], b = [226, 208, 178]; rect(x - 20, y - 26, 2, 27, c([112, 80, 58], [50, 34, 44], 0)); rect(x + 19, y - 26, 2, 27, c([112, 80, 58], [50, 34, 44], 0));
    rect(x - 21, y - 11, 43, 11, c([134, 96, 66], [58, 40, 48], 0)); rect(x - 22, y - 12, 45, 2, c([178, 132, 88], [92, 64, 62], 0)); for (i = 0; i < 5; i++) { rect(x - 17 + i * 8, y - 15, 5, 3, c([[214, 150, 70], [190, 72, 66], [120, 150, 84]][i % 3], [[132, 84, 60], [112, 42, 56], [62, 82, 70]][i % 3], 0)); }
    for (j = 0; j < 9; j++) for (i = -22 - (j >> 1); i <= 23 + (j >> 1); i++) { var q = ((i + 40) / 6 | 0) & 1 ? a : b; if (j > 6 && (i + 40) % 6 > 3) continue; pset(x + i, y - 34 + j, mixC(mulC(q, [0.42, 0.36, 0.48]), q, 0.25 + S.day * 0.6)); }
  }
  function jSquare(S, T) {
    var gy = GROUND_Y, m = S.mx, c = tint(S), hz = S.pal[3], i, x, y, u = S.focus ? 45 : S.inP, nt = 1 - S.day, lan = S.th.lan, w = 0.85 + flick(T * 0.3, 40) * 0.15, tx = Math.round(Math.min((LAY.isPortrait ? W * 0.60 + 62 : W * 0.735 + 74), W - 40) + m * 0.2);
    var pal = function (d, v) { var P1 = [[214, 190, 158], [200, 172, 156], [186, 186, 168]][v % 3], R1 = [[164, 82, 66], [92, 104, 132], [128, 92, 72]][v % 3], win = mulC([255, 200, 108], [w, w, w]); return [0, c([140, 128, 122], [54, 46, 66], d), c(mulC(P1, [0.8, 0.8, 0.84]), [66, 50, 70], d), c(P1, [92, 70, 84], d), c([92, 64, 50], [36, 24, 38], d), c(mulC(R1, [0.7, 0.7, 0.74]), mulC(R1, [0.30, 0.27, 0.42]), d), c(R1, mulC(R1, [0.44, 0.38, 0.56]), d), c([224, 156, 118], mulC(R1, [0.8, 0.66, 0.8]), d), mixC([112, 120, 138], win, nt * 0.8 + 0.2), c([70, 48, 42], [28, 18, 30], d)]; };
    /* rooftops beyond, kept below the moon */
    halo(W * 0.5, gy - 30, W * 0.5, [255, 160, 90], 0.14 * nt, true, 0.35);
    rect(0, gy - 24, W, 26, c([128, 112, 108], [58, 36, 58], 0.30));
    for (i = 0; i * 62 < W + 80; i++) { var v = hash32(0xC70, i); houseSprite(v % 3, 22 + (v >>> 5) % 8).draw(i * 62 - 10 + m * 0.12, gy, pal(0.34, v >>> 3), undefined, !!(v & 64)); }
    mist(gy - 26, 18, hz, 0.22, T, 5, 640);
    /* tall houses frame the square, left of the moon and beyond the tower */
    var lx = LAY.moonX - Math.min(W * 0.36, 98 * LAY.moonScale) - 44 + m * 0.3, n;
    for (n = 0; n < 7 && lx - n * 74 > -50; n++) houseSprite((n + 1) % 3, 84 + [18, 0, 34, 10, 26, 4, 30][n]).draw(Math.round(lx - n * 74), gy, pal(0.06, n), undefined, !!(n & 1));
    for (n = 0; n < 4 && tx + 74 + n * 74 < W + 50; n++) houseSprite((n + 2) % 3, 84 + [6, 30, 12, 22][n]).draw(Math.round(tx + 74 + n * 74), gy, pal(0.06, n + 1), undefined, !(n & 1));
    drawTower(tx, gy - 14, 2, S, T);
    /* the tower's foot: its great door has opened */
    var b1 = c([146, 134, 126], [56, 48, 70], 0.04), b2 = c([120, 108, 106], [42, 35, 56], 0.04), b3 = c([196, 180, 158], [98, 86, 114], 0.04), op = 0, dc = mixC([60, 34, 30], [255, 216, 142], op);
    for (y = 0; y < 48; y++) for (x = -38; x < 38; x++) { var rw = y / 6 | 0, of = (x + 60 + (rw & 1) * 6) % 12; rect(tx + x, gy - y, 1, 1, y % 6 === 5 || of === 11 ? b2 : (x > 24 ? b2 : (h01(rw + 50, (x + 60 + (rw & 1) * 6) / 12 | 0) > 0.72 ? b3 : b1))); }
    rect(tx - 41, gy - 51, 82, 4, b3); rect(tx - 41, gy - 47, 82, 1, b2);
    for (y = 0; y < 37; y++) { var hw = y > 23 ? Math.round(14 * Math.sqrt(Math.max(0, 1 - Math.pow((y - 23) / 14, 2)))) : 14; rect(tx - hw - 2, gy - y, hw * 2 + 4, 1, b3); rect(tx - hw, gy - y, hw * 2, 1, mixC(dc, [120, 54, 46], y / 37 * 0.5)); var lf = Math.round(hw * (1 - op * 0.72)); rect(tx - hw, gy - y, lf, 1, c([112, 76, 54], [58, 38, 44], 0)); rect(tx + hw - lf, gy - y, lf, 1, c([96, 64, 48], [48, 31, 40], 0)); if (y % 9 === 4) { rect(tx - hw, gy - y, lf, 1, [34, 26, 36]); rect(tx + hw - lf, gy - y, lf, 1, [34, 26, 36]); } }
    for (i = 0; i < 3; i++) { rect(tx - 20 - i * 4, gy + 1 + i * 3, 40 + i * 8, 3, i & 1 ? b1 : b3); rect(tx - 20 - i * 4, gy + 3 + i * 3, 40 + i * 8, 1, b2); }
    if (op > 0) halo(tx, gy - 14, 58, [255, 206, 130], 0.42 * op * w, true);
    for (i = -1; i <= 1; i += 2) { rect(tx + i * 25 - 1, gy - 32, 3, 5, [255, 226, 150]); rect(tx + i * 25 - 2, gy - 34, 5, 2, [40, 30, 38]); halo(tx + i * 25, gy - 30, 22, lan, 0.38 * nt, true); }
    /* cobbles */
    var g1 = c([176, 162, 146], [84, 68, 88], 0), g2 = c([146, 132, 124], [62, 50, 70], 0), g3 = c([112, 100, 100], [42, 34, 54], 0), g4 = c([80, 72, 80], [26, 20, 38], 0);
    gradient(gy + 1, H, [g2, g3, g4], 8);
    for (y = gy + 3, i = 0; y < H; i++) { var sh = 3 + (i >> 1), sw = 9 + i * 2; for (x = -sw + ((i & 1) ? 0 : sw >> 1) + mod(m * 0.72 * (1 + i * 0.04), sw) - sw; x < W + sw; x += sw) { v = hash32(0xC0B + i, Math.round((x - mod(m * 0.72 * (1 + i * 0.04), sw)) / sw)); rectBlend(x + 1, y, sw - 2, 1, g1, 0.75 - i * 0.05); rectBlend(x + 1, y + 1, sw - 2, sh - 1, v & 1 ? g2 : g3, 0.45); rectBlend(x + sw - 1, y, 1, sh, g4, 0.75); } rectBlend(0, y + sh, W, 1, g4, 0.75); y += sh + 1; }
    for (i = 0; i < 3; i++) if (tx - 64 - i * 200 > -30) { if (i || tx - 64 > LAY.heroX + 50) stall(Math.round((i ? LAY.heroX - 70 - (i - 1) * 110 : tx - 70) + m * 0.42), gy + 3, c, S, T, i); }
    for (y = 0; y < 26; y++) for (x = -26 - y; x <= 26 + y; x++) padd(tx + x, gy + 9 + y, [255, 196, 116], 0.20 * op * (1 - y / 26) * (1 - Math.abs(x) / (27 + y)));
    /* flags and lanterns strung low across the square */
    var x0 = Math.round(lx + 26), x1 = tx - 38, pc = [[250, 120, 84], [252, 196, 92], [150, 206, 176], [236, 150, 178]], N = Math.max(4, Math.round((x1 - x0) / 22));
    var sy = function (q) { return gy - 58 + Math.sin(Math.PI * q) * (9 + Math.sin(T * 0.7) * 1.2); };
    if (x1 - x0 > 50) { for (x = x0; x <= x1; x++) pset(x, sy((x - x0) / (x1 - x0)), [44, 32, 46]); for (i = 1; i < N; i++) { x = Math.round(lerp(x0, x1, i / N)); y = Math.round(sy(i / N)) + 1; var pq = pc[i & 3]; if (i & 1) { for (n = 0; n < 6; n++) rect(x - 3 + (n >> 1) + Math.round(Math.sin(T * 2.6 + i + n * 0.4) * n * 0.16), y + n, 7 - (n >> 1) * 2, 1, mixC(mulC(pq, [0.5, 0.44, 0.56]), pq, 0.35)); } else { rect(x - 1, y, 4, 5, mixC(pq, [255, 236, 190], 0.3)); rect(x, y + 1, 2, 3, [255, 248, 214]); halo(x + 1, y + 2, 13, pq, 0.30 * nt, true); } } }
  }

  /* ---- The Mire: hollow trees, shelf mushrooms that glow, slow amber water ---- */
  function hollowSprite(k, cut) {
    return sprite('hollow' + k + (cut ? 'c' : ''), function () {
      var hh = cut ? Math.min(GROUND_Y - LAY.moonY - 56, 112 + k * 11) : GROUND_Y + 10, s = new Tone(200, hh + 14, 100, hh + 4), w = 21 + k * 5, i, j;
      for (i = 0; i < hh; i++) { var q = i / 200, r = w * (1 - Math.min(q, 1) * 0.35) + Math.pow(Math.max(0, 1 - i / 46), 2) * 30, x = Math.sin(i * 0.018 + k * 2) * 7; for (j = -Math.round(r); j <= r; j++) { var u = j / r, v = noise2(j * 0.22 + Math.sin(i * 0.03) * 2, i * 0.035, 700 + k); if (cut && i > hh - 26 && i > hh - 26 + noise1(j * 0.28, 720 + k) * 26) continue; s.put(x + j, -i, u < -0.86 ? 4 : (v > 0.62 ? 1 : (u < -0.3 ? 3 : 2))); } }
      for (i = 0; i < 40; i++) { var hw = Math.round((9 + k * 2) * Math.sin(Math.PI * Math.min(1, (i + 6) / 46))); s.box(Math.round(-hw + 3), -i - 14, hw * 2, 1, 5); s.put(-hw + 2, -i - 14, 4); }
      for (i = 0; i < 9; i++) { var sy = -50 - i * 21, d = i & 1 ? 1 : -1, sx = d * w * (0.96 - Math.min(-sy / 200, 1) * 0.35) + Math.sin(-sy * 0.018 + k * 2) * 7, L = 8 + h01(k, i) * 6; if (cut && -sy > hh - 30) break; for (j = 0; j < 4; j++) s.box(Math.round(d > 0 ? sx - 2 : sx - L + j * 1.5 + 3), sy + j, Math.round(L - j * 1.5), 1, j ? 6 : 7); }
      return s;
    });
  }
  function jMire(S, T) {
    var gy = GROUND_Y, n = S.noon, sc = S.scroll, m = S.mx, i, x, y, k, c = tint(S), hz = S.pal[3], P = LAY.isPortrait;
    ridge(function (x) { var u = x + sc * 0.05 - m * 0.10; return 52 + noise1(u * 0.05, 22) * 30 + noise1(u * 0.22, 23) * 9; }, gy, c([122, 150, 142], [36, 54, 68], 0.42), c([150, 172, 160], [54, 76, 86], 0.4));
    ridge(function (x) { var u = x + sc * 0.12 - m * 0.18; return 24 + noise1(u * 0.045 + 50, 24) * 26 + noise1(u * 0.28, 25) * 6; }, gy, c([84, 118, 108], [22, 38, 48], 0.24), c([112, 144, 124], [38, 60, 64], 0.22));
    mist(gy - 40, 20, mixC(hz, [90, 130, 120], 0.5), 0.50, T, 5, 330);
    var glow = [118, 232, 196], pu = function (q) { return 0.7 + 0.3 * Math.sin(T * 0.8 + q); };
    var span = W + 260, cnt = Math.max(3, Math.round(4 * LAY.scaleW)), mo = sc * 0.45 - m * 0.42;
    for (i = 0; i < cnt; i++) {
      x = n ? wrap(80 + i * span / cnt, mo, span, 130) : W * (P ? [0.02, 0.80, 1.3] : [0.05, 0.20, 0.64, 0.975])[i % 4] + m * 0.42; if (!n && P && i > 1) continue; if (!n && i >= 4) continue; k = i % 3;
      var g = mixC([44, 96, 92], glow, pu(i * 2));
      hollowSprite(k, n).draw(x, gy + 4, [0, c([40, 44, 40], [10, 15, 22], 0.05), c([64, 66, 54], [17, 24, 32], 0.05), c([88, 88, 70], [26, 36, 44], 0.05), c([128, 124, 96], [52, 68, 74], 0.05), [7, 10, 16], mixC(g, [20, 40, 46], 0.4), g]);
      for (y = 0; y < 9; y++) { var d = y & 1 ? 1 : -1, sy = -48 - y * 21; if (gy + sy < 0 || (n && y > 1)) break; halo(x + d * ((21 + k * 5) * (1 - y * 0.03)), gy + 4 + sy, 17, glow, 0.20 * pu(i * 2) * (1 - S.day * 0.6), true); }
      halo(x + 3, gy - 26, 22, [255, 190, 96], 0.10 + flick(T * 0.4, 90 + i) * 0.08, true);
      for (var q = -4; q <= 4; q++) { var L = n ? 0 : 26 + hash32(i, q + 9) % 44, vx = x + q * 13, vy = 0; for (y = 0; y < L; y++) pset(vx + Math.round(Math.sin(T * 0.8 + q - y * 0.07) * y * 0.06), vy + y, y > L - 4 ? c([92, 128, 84], [42, 72, 68], 0) : c([52, 78, 60], [16, 30, 36], 0)); }
    }
    mist(gy - 9, 15, mixC(hz, S.th.mist, 0.35), 0.42, T, 9, 340);
    var mh = c([112, 136, 86], [48, 76, 64], 0), md = c([92, 88, 66], [38, 44, 46], 0), dk = c([54, 54, 44], [20, 24, 30], 0);
    gradient(gy - 3, gy + 5, [mh, md], 4); gradient(gy + 5, gy + 19, [md, dk], 6); rect(0, gy + 19, W, H, dk);
    grassRow(gy + 4, 200, 41, sc - m * 0.72, 2, 4, [mh, c([82, 112, 76], [34, 58, 54], 0)], T);
    for (i = 0; i < 26; i++) { var h = hash32(0x3A5, i), X = Math.round(wrap(h % (W + 40), sc - m * 0.72, W + 40, 20)), hgt = 3 + (h >>> 9) % 6, Y = gy + 4 + (h >>> 14) % 4; if (Math.abs(X - LAY.heroX - 12) < 34 && !n) continue; rect(X, Y - hgt, 1, hgt, [120, 140, 132]); var r = 1 + (h & 1), gg = mixC([50, 104, 98], glow, pu(i)); rect(X - r, Y - hgt - 1, r * 2 + 1, 1, gg); rect(X - r + 1, Y - hgt - 2, r * 2 - 1, 1, mixC(gg, [255, 255, 255], 0.35)); halo(X, Y - hgt, 11, glow, 0.24 * pu(i), true); }
  }

  /* ---- Frostmere: a drowned valley under ice, split peaks, slow veils of light ---- */
  function firSprite(k) {
    return sprite('jfir' + k, function () {
      var h = 54 + k * 14, s = new Tone(70, h + 14, 35, h + 8), i, j; s.box(-2, -8, 4, 10, 5);
      for (i = 0; i < h; i++) { var q = i / h, tier = (i % 11) / 11, w = (1 - q) * (17 + k * 2.4) * (1 - tier * 0.42) + 0.6; for (j = -Math.round(w); j <= w; j++) { var e = noise1(j * 0.7 + i, 30 + k); s.put(j, -6 - i, (i % 11 > 7 && e > 0.25) || (i % 11 > 4 && j < -w * 0.3 && e > 0.4) ? (j < w * 0.2 ? 4 : 3) : (j < 0 ? 2 : 1)); } }
      return s;
    });
  }
  function peakSprite() {      /* one mountain cloven in two, 1..4 rock to snow, 5 ice in the cleft */
    return sprite('jpeak', function () {
      var vh = Math.max(120, GROUND_Y - 92), s = new Tone(440, vh + 6, 220, vh + 2);
      for (var x = -215; x <= 215; x++) {
        var l = 1 - Math.abs(x + 44) / 175, r = 1 - Math.abs(x - 52) / 165, a = Math.pow(Math.max(0, l), 1.35) * vh, b = Math.pow(Math.max(0, r), 1.5) * vh * 0.82, left = a > b, t = Math.round(Math.max(a, b) + (noise1(x * 0.14, 41) - 0.5) * 11 * Math.min(1, Math.max(a, b) / 40));
        for (var y = 0; y < t; y++) { var cx = left ? -44 : 52, u = (x - cx) / 100, rg = noise2(x * 0.13 + (left ? 1 : -1) * y * 0.07, y * 0.035, 44) * 0.65 + noise2(x * 0.3, y * 0.12, 45) * 0.35, sn = (t - y) < 12 + rg * 30 || rg > 0.40 + (1 - y / vh) * 0.10, lit = -u * 1.1 + (rg - 0.5) * 1.3 + (bayer(x + 512, y) - 0.5) * 0.2; s.put(x, -y, sn ? (lit > -0.05 ? 4 : 3) : (lit > 0.15 ? 2 : 1)); }
        if (Math.abs(x - 10) < 5) for (y = 0; y < t - 2; y++) if (Math.abs(x - 10 - Math.sin(y * 0.12) * 2) < 3) s.put(x, -y, 5);
      }
      return s;
    });
  }
  function jFrost(S, T) {
    var gy = GROUND_Y, n = S.noon, sc = S.scroll, m = S.mx, i, x, y, c = tint(S), hz = S.pal[3];
    ridge(function (x) { var u = (x + sc * 0.03 - m * 0.08) * 0.013, p = 1 - Math.abs(frac(u) * 2 - 1); return 44 + p * 34 + noise1(u * 9, 62) * 10; }, gy, c([150, 170, 194], [70, 80, 122], 0.40), c([226, 234, 242], [140, 146, 184], 0.30), 5);
    peakSprite().draw(W * (LAY.isPortrait ? 0.16 : 0.18) + m * 0.14, gy, [0, c([98, 114, 140], [40, 46, 82], 0.22), c([128, 144, 168], [58, 66, 104], 0.22), c([184, 200, 220], [92, 102, 146], 0.16), c([240, 246, 250], [152, 162, 202], 0.10), c([120, 206, 226], [74, 130, 176], 0)]);
    mist(gy - 38, 22, c([226, 232, 240], [110, 118, 158], 0.2), 0.50, T, 14, 510);
    farTower(LAY.towerX[1] - (n ? S.inFrac * 14 : 14) + m * 0.10, gy - 16, 62, S, T, 0.34);
    ridge(function (x) { var u = (x + sc * 0.22 - m * 0.26) * 0.02; return 16 + Math.sin(u) * 6 + noise1(u * 3, 63) * 7; }, gy, c([204, 216, 230], [96, 106, 152], 0.10), c([246, 250, 252], [150, 160, 202], 0.06), 2);
    var fp = [0, c([42, 66, 78], [18, 26, 50], 0.10), c([60, 90, 98], [28, 40, 68], 0.10), c([176, 196, 214], [92, 106, 152], 0.05), c([238, 244, 250], [150, 162, 206], 0), c([82, 64, 58], [36, 30, 46], 0)];
    var span = W + 160, cnt = Math.max(5, Math.round(11 * LAY.scaleW)), mo = sc * 0.5 - m * 0.42;
    for (i = 0; i < cnt; i++) { x = wrap(i * span / cnt + (i * 43) % 38, mo, span, 80); if (!n && (Math.abs(x - LAY.campX + 10) < 78 || Math.abs(x - LAY.towerX[1]) < 40)) continue; firSprite(i % 3).draw(x, gy + 1, fp); }
    var s1 = c([246, 250, 253], [160, 170, 212], 0), s2 = c([214, 226, 238], [110, 122, 170], 0), s3 = c([176, 194, 214], [78, 90, 138], 0), fo = sc - m * 0.72;
    gradient(gy - 5, gy + 20, [s1, s2, s3], 6);
    for (i = 0; i < 60; i++) { var h = hash32(0x5F0, i); x = wrap(h % (W + 30), fo, W + 30, 15); rect(x, gy + 1 + (h >>> 9) % 16, 4 + (h >>> 14) % 9, 1, i & 1 ? s1 : s3); }
    if (n) for (i = 1; i < 11; i++) { x = LAY.walkX + S.inFrac * LAY.walkSpan - i * 11.1 - mod(sc, 11.1) + 2; rect(x, gy + 10 + (i & 1), 5, 1, s3); }     /* footprints fill behind him */
    /* the lake: mirror under ice, cracks, drifts */
    var y0 = gy + 20, w = TW;
    for (y = y0; y < H; y++) { var dd = y - y0, src = Math.max(0, Math.round(gy - 6 - dd * 2.2)), a = 0.60 + dd / (H - y0) * 0.12, ic = c([150, 190, 212], [44, 62, 112], 0); for (x = 0; x < w; x++) { var o = clamp(x + ((noise1(x * 0.05, 520 + (y >> 2)) * 5) | 0), 0, w - 1), q = (src * w + o) << 2, k = (y * w + x) << 2; px[k] = px[q] * (1 - a) + ic[0] * a; px[k + 1] = px[q + 1] * (1 - a) + ic[1] * a; px[k + 2] = px[q + 2] * (1 - a) + ic[2] * a; } }
    rect(0, y0, W, 1, s1);
    for (i = 0; i < 9; i++) { h = hash32(0x1CE, i); var X = wrap(h % (W + 160), fo * 1.15, W + 160, 80), Y = y0 + 6 + (h >>> 9) % Math.max(8, H - y0 - 16), L = 24 + (h >>> 4) % 44; for (var j = 0; j < L; j++) { var yy = Y + Math.round((noise1(j * 0.13, 530 + i) - 0.5) * 12); pblend(X + j, yy, [240, 250, 255], 0.55); pblend(X + j, yy + 1, [40, 80, 120], 0.25); if (j === (L >> 1)) line(X + j, yy, X + j + 9, yy + 6, [240, 250, 255], 0.4); } }
    for (i = 0; i < 12; i++) { h = hash32(0xD41F7, i); X = wrap(h % (W + 120), fo * 1.25, W + 120, 60); Y = y0 + 10 + (h >>> 9) % Math.max(8, H - y0 - 8); halo(X, Y, 26 + (h & 15), s1, 0.55, false, 0.14); }
  }
  function jAurora(S, T, a) {      /* veils of light once the sun is gone */
    if (a <= 0.02) return; for (var x = 0; x < W; x++) { var u = x / W * 6, y = GROUND_Y * (0.24 + 0.10 * Math.sin(u * 0.9 + T * 0.09) + 0.05 * Math.sin(u * 2.3 - T * 0.13)), I = a * (0.25 + 0.75 * noise1(u * 3.2 + T * 0.16, 540)) * (0.6 + 0.4 * noise1(x * 0.22 + T * 0.5, 541)), L = 46; for (var j = 0; j < L; j += 1) { var q = j / L; padd(x, y - j, q < 0.45 ? [70, 220, 170] : [130, 110, 220], I * 0.40 * Math.sin(Math.PI * Math.pow(1 - q, 1.6))); } }
  }
  function jSnow(S, T, k) {
    var n = Math.round(420 * (LAY.scaleW + 0.15) * k), wind = 34 + noise1(T * 0.11, 550) * 60;
    for (var i = 0; i < n; i++) { var h = hash32(0x5A0, i), L = i % 3, sp = [26, 40, 62][L], y = mod((h >>> 9) + T * sp, H + 10) - 5, x = mod((h % W) - T * wind * [0.5, 0.8, 1.2][L] - S.scroll * [0.2, 0.5, 1][L] + Math.sin(T * 0.9 + i) * 7, W + 10) - 5, c = L === 2 ? [255, 255, 255] : [228, 236, 248], a = [0.35, 0.55, 0.85][L]; pblend(x, y, c, a); if (L === 2) { pblend(x + 1, y, c, a * 0.8); if (wind > 70) pblend(x + 2, y, c, a * 0.4); } }
    var g = smoothstep(0.55, 0.8, noise1(T * 0.11, 550)); if (g > 0.02) { mist(GROUND_Y - 24, 60, [226, 234, 244], g * 0.34 * k * (0.5 + S.day * 0.5), T, 90, 552); }
  }

  /* ---- Greystrand: grey sea, a stranded ship, a lighthouse still turning ---- */
  function shipSprite() {      /* 1 dark 2 wood 3 light */
    return sprite('jship', function () {
      var s = new Tone(190, 100, 95, 94), i, j; for (i = -70; i <= 74; i++) { var u = (i + 70) / 144, keel = -2 - Math.pow(u, 3) * 16; for (j = 0; j < 5; j++) s.put(i, keel - j, j > 3 ? 3 : 1); }
      for (i = 0; i < 11; i++) { var x = -58 + i * 12, b = -4 - Math.pow((x + 70) / 144, 3) * 16, h = [18, 28, 36, 40, 26, 42, 41, 22, 36, 30, 20][i]; for (j = 0; j < h; j++) { var q = j / 42, X = x + Math.sin(q * 2.2) * 9 - 4; s.box(Math.round(X), Math.round(b - j), 3, 1, 1); s.put(X, b - j, 3); s.put(X + 1, b - j, 2); } }
      for (i = -40; i < 20; i++) if (noise1(i * 0.2, 560) > 0.35) s.box(i, -17 - ((i + 70) >> 4), 1, 3, 2);
      s.limb(6, -6, 24, -84, 2.4, 1.2, 1, 3); s.limb(2, -60, 40, -66, 1, 0.8, 1, 3); return s;
    });
  }
  function jStrand(S, T) {
    var gy = GROUND_Y, n = S.noon, sc = S.scroll, m = S.mx, i, x, y, c = tint(S), hz = S.pal[3], yh = gy - 58, y1 = gy - 7;
    ridge(function (x) { var u = (x + sc * 0.02 - m * 0.08) * 0.008, q = noise1(u * 2.2 + 3, 561) - 0.52; return q > 0 ? 4 + q * 58 : 0; }, yh + 1, c([112, 126, 146], [34, 46, 66], 0.3), c([140, 152, 168], [50, 64, 84], 0.3));
    gradient(yh, y1 + 4, [mixC(hz, c([110, 140, 156], [30, 50, 68], 0), 0.55), c([84, 118, 134], [22, 42, 60], 0.06), c([64, 100, 112], [16, 34, 50], 0)], 9);
    for (i = 0; i < 260 * (LAY.scaleW + 0.1); i++) { var h = hash32(0x5EA, i), dp = Math.pow((h >>> 9 & 1023) / 1024, 1.5), Y = yh + 2 + dp * (y1 - yh - 4), X = wrap(h % (W + 60), T * (3 + dp * 9) + sc * (0.05 + dp * 0.4) - m * 0.3 * dp, W + 60, 30), L = 3 + dp * 15, a = 0.5 + 0.5 * Math.sin(T * 0.9 + i); rectBlend(X, Y, L, 1, i % 3 ? c([150, 178, 188], [48, 74, 92], 0) : c([44, 76, 90], [10, 24, 38], 0), 0.25 + a * 0.45); }
    for (y = yh + 1; y < y1; y++) { var ww = 7 + (y - yh) * 0.55 + S.moonR * 0.4; for (i = 0; i < 3; i++) { x = LAY.moonX + Math.sin(y * 1.7 + T * 1.4 + i * 2) * ww; rectBlend(x - 4, y, 5 + (y & 3) * 2, 1, [226, 226, 244], 0.16 * (0.5 + 0.5 * Math.sin(y * 0.9 - T * 2 + i))); } }
    /* lighthouse on its rock */
    var lx = Math.round(W * (LAY.isPortrait ? 0.14 : 0.12) + m * 0.12), ly = yh + 9, w1 = c([214, 210, 204], [92, 96, 116], 0.12), w2 = c([164, 160, 164], [54, 58, 80], 0.12), rd = c([170, 84, 74], [86, 46, 58], 0.1);
    for (i = 0; i < 15; i++) rect(lx - 26 + i, ly - i + 2, 56 - i * 2, 2, c([84, 88, 98], [24, 30, 42], 0.1)); for (y = 0; y < 62; y++) { var hw = Math.round(8 - y * 0.055); rect(lx - hw, ly - 12 - y, hw * 2, 1, (y / 13 | 0) & 1 ? rd : w1); rect(lx + 1, ly - 12 - y, hw - 1, 1, (y / 13 | 0) & 1 ? mulC(rd, [0.7, 0.7, 0.75]) : w2); }
    rect(lx - 7, ly - 76, 14, 2, w2); rect(lx - 4, ly - 84, 8, 8, [255, 236, 170]); rect(lx - 5, ly - 87, 10, 3, rd); rect(lx - 2, ly - 89, 4, 2, rd);
    var an = T * 0.42, bd = Math.cos(an), bs = Math.sin(an), by = ly - 80, na = (1 - S.day) * (0.25 + 0.75 * Math.abs(bd)) * 0.26; halo(lx, by, 26 + Math.max(0, bs) * 30, [255, 232, 170], 0.45 + Math.max(0, bs) * 0.35, true);
    for (x = 0; x < 330; x++) { X = lx + (bd > 0 ? x : -x); var wd = 2 + x * 0.075; for (y = -Math.round(wd); y <= wd; y++) padd(X, by + y + x * 0.03, [255, 236, 184], na * Math.abs(bd) * (1 - x / 330) * (1 - Math.abs(y) / (wd + 1))); }
    /* surf breathing on the sand */
    var sa = c([206, 192, 166], [92, 90, 104], 0), sb = c([168, 152, 132], [64, 64, 82], 0), sd = c([112, 102, 98], [36, 38, 54], 0), wet = c([138, 134, 130], [50, 56, 76], 0), fo = sc - m * 0.72, sw = Math.sin(T * 0.55) * 4;
    gradient(gy - 7, H, [sa, sb, sd, mulC(sd, [0.7, 0.7, 0.75])], 9);
    for (x = 0; x < W; x++) { var e = gy - 9 + sw + noise1((x + sc * 0.8) * 0.03, 562) * 7 + Math.sin((x + sc * 0.8) * 0.05 + T * 0.5) * 1.4; for (y = gy - 8; y < e + 4; y++) pset(x, y, y < e ? c([92, 128, 138], [26, 46, 64], 0) : wet); pset(x, e, c([240, 246, 246], [176, 192, 208], 0)); pblend(x, e - 1, [220, 232, 238], 0.5); if (noise1(x * 0.12 + T, 563) > 0.5) pblend(x, e - 4, [220, 232, 238], 0.35); }
    var sx = n ? wrap(W * 0.80, sc * 0.55 - m * 0.42, W + 700, 200) : W * (LAY.isPortrait ? 0.86 : 0.70) + m * 0.42;
    shipSprite().draw(sx, gy + 4, [0, c([72, 60, 56], [18, 18, 28], 0), c([104, 86, 74], [32, 31, 44], 0), c([150, 128, 106], [66, 66, 84], 0)]); for (i = 0; i < 5; i++) { var tx = sx + 20 + i * 4 , wv = Math.sin(T * 1.7 + i * 0.6); for (y = 0; y < 16 - i * 2; y++) pset(tx - 2 + y * 0.3 + wv * y * 0.12, gy - 64 + y + i, c([170, 164, 160], [70, 72, 92], 0)); }
    for (i = 0; i < 90; i++) { h = hash32(0x5A4D, i); dp = (h >>> 9) % (H - gy - 6); x = wrap(h % (W + 20), fo * (1 + dp / 160), W + 20, 10); rect(x, gy + 5 + dp, 2 + (h & 3), 1, i & 1 ? sa : sd); if (i % 9 === 0) { rect(x, gy + 4 + dp, 3, 2, c([232, 220, 206], [120, 118, 138], 0)); pset(x + 1, gy + 3 + dp, c([246, 238, 228], [150, 148, 166], 0)); } }
    for (i = 0; i < 9; i++) { x = wrap(i * (W + 200) / 9 + (i * 61) % 70, sc * 0.9 - m * 0.65, W + 200, 100); if (!n && Math.abs(x - LAY.campX) < 60) continue; for (var q = 0; q < 9; q++) blade(x + q * 2, gy + 6, 9 + hash32(i, q) % 9, gust(x + q * 9, T) * 6 + 3, q & 1 ? c([150, 152, 104], [62, 72, 78], 0) : c([112, 120, 84], [40, 50, 62], 0)); }
  }
  function jRain(S, T, k) {
    var n = Math.round(150 * (LAY.scaleW + 0.12) * k), i, s; for (i = 0; i < n; i++) { var L = i % 3, spd = [210, 300, 400][L], span = H + 40, q = T * spd / span + h01(0xB1, i), id = Math.floor(q), y = (q - id) * span - 20, x = mod(hash32(0xB100D + i, id) - y * 0.22, W), len = [5, 9, 13][L]; if (L === 0 && y > GROUND_Y + 6) continue; for (s = 0; s < len; s++) pblend(x + s * 0.24, y - s, [168, 190, 214], [0.16, 0.26, 0.38][L] * (1 - s / len)); }
    for (i = 0; i < 34 * (LAY.scaleW + 0.15) * k; i++) { var kk = T * 2.1 + i * 0.37, d = Math.floor(kk), p = kk - d, h = hash32(0x5A1A5 + i, d), X = h % W, Y = GROUND_Y + 6 + (h >>> 10) % (H - GROUND_Y - 8), pr = 0.5 + (Y - GROUND_Y) / 90; if (p < 0.45) { pblend(X - 1 - p * 6 * pr, Y - Math.sin(p * 7) * 3 * pr, [190, 208, 226], 0.6 * (1 - p * 2)); pblend(X + 1 + p * 6 * pr, Y - Math.sin(p * 7) * 3 * pr, [190, 208, 226], 0.6 * (1 - p * 2)); } for (s = 0; s < 12; s++) pblend(X + Math.cos(s * TAU / 12) * p * 7 * pr, Y + Math.sin(s * TAU / 12) * p * 2.2 * pr, [168, 190, 214], (1 - p) * 0.26); }
  }

  /* ---- Ochre Gorge: banded cliffs, a broken bridge, cairns with ribbons for the lost ---- */
  function mesaTop(u, s) { var i = Math.floor(u), f = u - i, a = h01(s, i), b = h01(s, i + 1), e = smoothstep(0.40, 0.60, f); return lerp(a, b, e); }
  function mesa(S, off, s, lo, hi, seed, k, band) {
    var c = tint(S), cols = [c([188, 128, 84], [66, 40, 62], k), c([164, 104, 72], [54, 32, 54], k), c([206, 150, 98], [80, 50, 68], k), c([146, 88, 66], [46, 28, 48], k)].map(pack), cr = pack(c([242, 200, 142], [140, 84, 90], k * 0.7)), sh = pack(c([118, 70, 60], [34, 20, 40], k));
    for (var x = 0; x < TW; x++) { var u = (x + off) * s, h = lo + mesaTop(u, seed) * hi + noise1((x + off) * 0.2, seed + 1) * 3, top = Math.max(0, Math.round(GROUND_Y - h)), sl = mesaTop(u + s * 4, seed) - mesaTop(u - s * 4, seed), dark = sl < -0.03; for (var y = top; y < GROUND_Y; y++) { var bw = Math.floor((y + noise1((x + off) * 0.03, seed + 2) * 5) / band); p32[y * TW + x] = y < top + 2 ? cr : (dark || noise1((x + off) * 0.35, seed + 3) > 0.80 ? sh : cols[hash32(seed, bw) & 3]); } }
  }
  function cairn(x, y, S, T, k) {
    var c = tint(S), i; for (i = 0; i < 6; i++) { var w = 7 - i + (hash32(k, i) & 1); ellipse(x + ((hash32(k, i + 9) % 3) - 1), y - i * 4, w, 2.4, c([122, 96, 84], [48, 34, 50], 0)); rect(x - w * 0.6, y - i * 4 - 2, w, 1, c([206, 170, 136], [112, 78, 88], 0)); }
    rect(x, y - 40, 1, 20, c([98, 72, 58], [40, 28, 40], 0)); for (i = 0; i < 3; i++) for (var j = 0; j < 17; j++) pset(x + 1 + j, y - 39 + i * 4 + Math.sin(T * 3.2 - j * 0.42 + i + k) * j * 0.16 + j * 0.12, c([[196, 74, 66], [236, 214, 170], [86, 128, 140]][i], [[126, 44, 60], [150, 126, 126], [54, 72, 98]][i], 0));
  }
  function jGorge(S, T) {
    var gy = GROUND_Y, n = S.noon, sc = S.scroll, m = S.mx, i, x, y, c = tint(S), P = LAY.isPortrait;
    farTower(LAY.towerX[2] - (n ? S.inFrac * 14 : 14) + m * 0.07, gy - 48, 68, S, T, 0.40);
    mesa(S, sc * 0.03 - m * 0.08 + 40, 0.012, 52, 62, 601, 0.46, 9);
    mist(gy - 58, 18, S.pal[3], 0.34, T, 6, 610);
    mesa(S, sc * 0.10 - m * 0.18 + 210, 0.0125, 22, 46, 602, 0.20, 7);
    /* broken bridge */
    var bx = Math.round(n ? wrap(W * 0.52, sc * 0.16 - m * 0.22, W + 620, 300) : W * (P ? 0.4 : 0.20) + m * 0.22), b1 = c([170, 138, 112], [60, 44, 62], 0.12), b2 = c([128, 100, 88], [42, 30, 48], 0.12), b3 = c([220, 188, 148], [104, 76, 90], 0.10);
    for (i = 0; i < 4; i++) { x = bx - 78 + i * 46; if (i === 2) { for (y = 0; y < 27; y++) { rect(x, gy - 8 - y, 9, 1, y % 5 ? b1 : b2); rect(x + 6, gy - 8 - y, 3, 1, b2); } continue; } for (y = 0; y < 64; y++) { rect(x, gy - 8 - y, 9, 1, y % 5 ? b1 : b2); rect(x + 6, gy - 8 - y, 3, 1, b2); pset(x, gy - 8 - y, b3); } if (i === 0) for (var a = 0; a <= 37; a++) { var ah = Math.sqrt(Math.max(0, 1 - Math.pow((a - 18.5) / 19, 2))) * 18; rect(x + 9 + a, gy - 72, 1, 20 - ah, b1); pset(x + 9 + a, gy - 53 - ah, b2); } }
    rect(bx - 92, gy - 77, 72, 6, b1); rect(bx - 92, gy - 77, 72, 1, b3); rect(bx + 54, gy - 77, 44, 6, b1); rect(bx + 54, gy - 77, 44, 1, b3); for (i = 0; i < 6; i++) rect(bx - 90 + i * 12, gy - 82, 3, 5, b1);
    mist(gy - 8, 13, S.pal[3], 0.32, T, 9, 612);
    var span = W + 260, mo = sc * 0.5 - m * 0.42, dc = [0, c([84, 58, 50], [20, 13, 24], 0), c([146, 108, 84], [66, 42, 56], 0)];
    for (i = 0; i < 4; i++) { x = n ? wrap(i * span / 4 + 60, mo, span, 130) : W * [0.05, 0.95, 0.70, 2][i] + m * 0.42; deadSprite(i % 4).draw(x, gy + 2, dc, undefined, !!(i & 1)); }
    var rp = [0, c([96, 64, 56], [26, 16, 32], 0), c([138, 92, 72], [44, 28, 46], 0), c([182, 128, 92], [68, 44, 60], 0), c([232, 184, 132], [122, 78, 86], 0)];
    for (i = 0; i < 8; i++) { x = wrap(i * span / 8 + (i * 53) % 40, mo, span, 130); if (!n && x > LAY.moundX - 60 && x < LAY.stoneX + 60) continue; rockSprite(i % 6).draw(x, gy + 1, rp); }
    for (i = 0; i < 5; i++) { x = n ? wrap(i * span / 5 + 110, mo * 1.1, span, 130) : W * (P ? [0.10, 0.88, 2, 2, 2] : [0.13, 0.24, 0.60, 0.665, 0.90])[i] + m * 0.45; cairn(Math.round(x), gy + 2, S, T, i); }
    var g1 = c([226, 176, 122], [104, 66, 78], 0), g2 = c([192, 138, 94], [74, 46, 62], 0), g3 = c([140, 94, 72], [44, 27, 46], 0), g4 = c([92, 58, 54], [22, 13, 28], 0), fo = sc - m * 0.72;
    gradient(gy - 4, gy + 19, [g1, g2], 6); gradient(gy + 19, H, [g2, g3, g4], 9);
    for (i = 0; i < 26; i++) { var h = hash32(0xBA5A7, i), dp = (h >>> 9) % (H - gy - 28), L = 14 + (h >>> 4) % 28; x = wrap(h % (W + 90), fo * (1 + dp / 160), W + 90, 45); for (var k = 0; k < L; k++) { y = gy + 24 + dp + Math.round((noise1(k * 0.22, 1000 + i) - 0.5) * 8); pset(x + k, y, g4); pblend(x + k, y + 1, g1, 0.35); } }
    for (i = 0; i < 80; i++) { h = hash32(0xBA5B0, i); dp = (h >>> 9) % (H - gy - 8); x = wrap(h % (W + 20), fo * (1 + dp / 160), W + 20, 10); rect(x, gy + 6 + dp, 2 + (h & 3), 1, i & 1 ? g1 : g3); }
    if (S.act === 8) {      /* the stone he came to find */
      var sX = LAY.stoneX, st = [0, c([92, 78, 82], [30, 22, 36], 0), c([134, 116, 112], [56, 46, 64], 0), c([160, 140, 130], [76, 64, 84], 0), c([218, 196, 172], [130, 112, 136], 0)];
      for (y = 0; y < 50; y++) { var hw = Math.round(y > 34 ? 15 - (y - 34) * 0.62 : 15 - (y > 20 ? 0 : 0)); rect(sX + 14 - hw, gy + 1 - y, hw * 2, 1, st[2]); rect(sX + 14 - hw, gy + 1 - y, 2, 1, st[4]); rect(sX + 14 + hw - 4, gy + 1 - y, 4, 1, st[1]); }
      rect(sX - 4, gy - 1, 36, 5, st[3]); rect(sX - 4, gy - 1, 36, 1, st[4]); circle(sX + 13, gy - 33, 5, st[4]); circle(sX + 13, gy - 33, 3, st[2]); for (i = 0; i < 4; i++) rect(sX + 6, gy - 21 + i * 4, 15 - i * 2, 1, st[1]);
      rect(sX + 35, gy - 7, 4, 9, [236, 228, 212]); y = flick(T, 61); rect(sX + 36, gy - 10 - (y > 0.55 ? 1 : 0), 2, 3, [255, 226, 140]); halo(sX + 37, gy - 9, 42 + y * 8, S.th.lan, 0.40, true); [[0, 210, 40, 58], [4, 236, 170, 84], [-3, 188, 30, 50]].forEach(function (r) { pset(sX + r[0], gy, [48, 92, 54]); rect(sX + r[0] - 1, gy - 3, 3, 2, [r[1], r[2], r[3]]); });
    }
  }
  function jDust(S, T, k) { for (var i = 0; i < 46 * (LAY.scaleW + 0.15) * k; i++) { var h = hash32(0xD057, i), x = mod((h % W) + T * (14 + (h & 15)) - S.scroll * 0.5, W + 20) - 10, y = GROUND_Y + 30 - (h >>> 9) % 170 + Math.sin(T * 0.7 + i) * 9; pblend(x, y, mixC(S.pal[3], [255, 232, 190], 0.4), 0.25 + 0.35 * noise1(T * 0.8 + i * 3, 620)); } }

  /* ---- The last watch: he stands under the moon, then lifts his lantern to it ---- */
  function jVigil(S, T) {
    var gy = GROUND_Y, x = LAY.heroX + 6, y = gy + 9, br = Math.sin(T * 1.2) > 0 ? 1 : 0, u = S.focus ? 99 : S.inP, up = smoothstep(20, 23.5, u), J = jam(T), hot = J.live, i, d;
    var peak = hot * smoothstep(30, 33, soloAt) * (1 - smoothstep(49, 53, soloAt)), sway = Math.sin(T * 0.6) * 0.012;
    var a = P({ hy: -20.4, lean: 0.03 + sway, tilt: -0.24, ff: [5, 0, 0], fb: [-3, 0, 0], hf: [12, -23 + br], hb: [10, -22 + br], wind: 0.30, sword: [13, 0] });
    var b = P({ hy: -20.2 + Math.abs(J.nod) * 6, lean: 0.06 - peak * 0.16 + J.nod * 0.4, tilt: 0.14 + J.nod * 1.4 - peak * 0.42, ff: [7, 0, 0], fb: [-5, 0, 0], hf: [9 + J.strum * 0.7, -22.8 + J.strum * 1.8], hb: [J.fret + 2, -28.6 - (J.fret - 17) * 0.43], wind: 0.32 + hot * 0.18 + peak * 0.5, sword: [13, 0] });
    if (hot && (peak > 0.5 || noise1(T * 0.3, 650) < 0.6)) b.blink = 1;
    shadow(x, y + 1, 26, 0.6); drawCarry(x - 24, y - 4, S.th.lan, S, T, 7, 40);
    var hit = hot * Math.exp(-J.age * 2.6), nc = J.m > 72 ? [255, 176, 92] : [196, 146, 255];
    if (hot) { halo(x + 8, y - 22, 46 + peak * 40 + hit * 26, nc, (0.16 + hit * 0.26) * hot, true); halo(x + 6, y + 2, 70 + peak * 40, nc, (0.10 + hit * 0.16) * hot, true, 0.22); }
    var p = up > 0 ? mixP(a, b, up) : a; p.sword0 = 13; p.axe = up;
    drawRig(p, x, y, S, T, 2, { x: 1, c: mixC(mixC([240, 120, 90], [255, 236, 196], S.culm), nc, hit * 0.5), a: 0.5 + up * 0.2 + hit * 0.3 }, up > 0 ? 'play' : 'planted');
    if (up < 1) return;
    if (hot) for (i = 0; i < 4; i++) {                 /* every note rolls out over the square */
      var N = SOLO.notes, k = J.n - i; if (k < 0) break; var g = (soloAt - N[k * 2]) / 3.2; if (g > 1 || g < 0) continue; var ra = (1 - g) * (1 - g) * (0.30 + peak * 0.35) * hot, rr = 12 + g * W * (0.16 + peak * 0.22), rc = N[k * 2 + 1] > 72 ? [255, 190, 120] : [200, 160, 255];
      for (d = 0; d < 200; d++) padd(x + 10 + Math.cos(d * TAU / 200) * rr, y - 20 + Math.sin(d * TAU / 200) * rr * 0.42, rc, ra);
    }
    var many = hot ? 7 + Math.round(peak * 5) : 3; for (i = 0; i < many; i++) { var q = frac(T / 4.6 + i / many), A = Math.sin(Math.PI * q) * (hot ? 0.9 : 0.5), nx = x + 24 + q * (46 + peak * 40) + Math.sin(T * 1.3 + i * 2) * 3, ny = y - 32 - q * (34 + peak * 40) + Math.sin(q * 9 + i) * 3, cc = i & 1 ? [255, 190, 110] : [206, 150, 255]; note(Math.round(nx), Math.round(ny), cc, A); halo(nx + 1, ny, 7, cc, A * 0.30, true); }
  }
  function jPuffs(S, T) {       /* breath in the cold */
    var walk = S.noon, x = walk ? LAY.walkX + S.inFrac * LAY.walkSpan + 17 : LAY.heroX + 13, y = GROUND_Y + (walk ? -24 : -26), p = mod(T, 3.1) / 1.5; if (p < 1) for (var i = 0; i < 3; i++) halo(x + p * (8 + i * 3), y - p * (3 + i * 2), 1.6 + p * 4, [236, 242, 250], Math.sin(Math.PI * p) * 0.36, false);
  }
  /* the ground shivers: rare on the last day, close together on the last night */
  function quake(S, T) {
    if (S.idx < 8) return 0; var every = S.idx < 10 ? 41 : (S.idx < 11 ? 24 : 15), u = mod(T, every), e = u < 3.2 ? Math.sin(Math.PI * u / 3.2) : 0; if (S.idx === 11) e = Math.max(e, 0.35 * smoothstep(40, 95, S.inP) * (S.focus ? 0 : 1)); return e;
  }
  function shake(e, T) { var d = Math.round(e * 1.4 * Math.sin(T * 47) * (0.6 + 0.4 * Math.sin(T * 31))); if (!d) return; var n = TW * Math.abs(d); if (d > 0) p32.copyWithin(n, 0, p32.length - n); else p32.copyWithin(0, n); }

  /* ---- One small event for every scene. S.ev = seconds into the scene at normal speed; motion itself follows T ---- */
  function win(e, a, b, f) { return smoothstep(a, a + f, e) * (1 - smoothstep(b - f, b, e)); }
  function segs(L) { var i, g; for (i = 0; i < L.length; i++) { g = L[i]; limb(g[0], g[1], g[2], g[3], g[4] + 1, g[5] + 1, [22, 15, 28]); } for (i = 0; i < L.length; i++) { g = L[i]; limb(g[0], g[1], g[2], g[3], g[4], g[5], g[6], g[7] || g[6]); } }
  function note(x, y, c, a) { rectBlend(x, y, 2, 2, c, a); rectBlend(x + 2, y - 4, 1, 6, c, a); rectBlend(x + 3, y - 4, 2, 1, c, a); }
  function splash(x, y, u, c) { if (u < 0 || u > 1) return; for (var i = 0; i < 12; i++) { var d = (i - 5.5) / 5.5; pblend(x + d * u * 17, y - Math.sin(Math.PI * u) * (15 - Math.abs(d) * 9) * (0.6 + h01(3, i) * 0.6), c, 1 - u); } for (i = -14; i < 15; i++) if (Math.abs(i) > u * 10) pblend(x + i * (0.4 + u), y, c, (1 - u) * 0.5); }

  function heroSpot(S) { var a = S.act; return a === 8 ? [LAY.stoneX - 16, GROUND_Y - 30] : (S.noon ? [LAY.walkX + Math.round(S.inFrac * LAY.walkSpan) + (a === 7 ? 4 : 0), GROUND_Y - 36] : [LAY.heroX + (a === 9 ? 6 : 0), GROUND_Y - (a === 9 ? 36 : 32)]); }
  var FOX = {
    go: ['..............k.k..', '..............oko..', 'ww...........ooooo.', 'ooo.........oooeoww', '.oooo.oooooooooowwk', '..ooooooooooooowww.', '...oooooooooooow...', '....ddddwwwwood....'],
    sit: ['.......k.k...', '.......oko...', '......ooooo..', '......oooeow.', '......oooowwk', '.....ooowww..', '....oooowww..', '...ooooowww..', '...ooooodwo..', '..oooooddoo..', '..oooooo.do..', '...ddddkk.kk.'],
    nap: ['.........k.k..', '...oooooooko..', '..oooooooooooo', '.ooooooooookow', '.ooowwwwoooowk', '..wwwwoooodd..']
  };
  function fox(x, y, pose, S, T, walk) {
    var c = tint(S), F = FOX[pose], h = F.length, lift = pose === 'go' ? 4 : 0, i, j, q, bl = mod(T + 2, 5.1) < 0.15, bob = pose === 'go' ? (Math.sin(walk * 0.44) > 0 ? 1 : 0) : (pose === 'nap' && Math.sin(T * 1.1) > 0 ? 1 : 0); x = Math.round(x); y = Math.round(y);
    var C = { o: c([232, 118, 48], [168, 82, 62], 0.02), d: c([176, 78, 38], [112, 52, 54], 0.02), w: c([250, 240, 224], [188, 178, 196], 0.02), k: c([52, 38, 42], [30, 24, 38], 0), e: [18, 14, 20] }, O = [22, 15, 28];
    shadow(x, y + 1, 13, 0.4);
    if (pose === 'go') for (i = 0; i < 4; i++) { var a = walk * 0.44 + [0, Math.PI, Math.PI * 0.9, Math.PI * 1.9][i], fx = x - 9 + [5, 7, 13, 14][i]; limb(fx, y - 5, fx + Math.sin(a) * 3, y - Math.max(0, Math.cos(a)) * 1.6, 0.8, 0.5, i & 1 ? C.k : C.d); }
    if (pose === 'sit') { var sw = Math.sin(T * (soloAt >= 0 && soloAt < SOLO.len ? SOLO.bpm / 60 * Math.PI : 1.3)) * 1.6; for (i = 0; i < 8; i++) rect(x - 5 - i, y - 2 - i * i * 0.09 - sw * i * 0.18, 2, 3, i > 5 ? C.w : C.o); }
    var at = function (r, n) { return F[r] && F[r][n] && F[r][n] !== '.'; }, w = F[0].length;
    for (j = -1; j <= h; j++) for (i = -1; i <= w; i++) {
      var X = x + i - (w >> 1), Y = y - h - lift + 1 + j + (j < h - 2 ? bob : 0);
      if (at(j, i)) { q = F[j][i]; pset(X, Y, q === 'e' && bl ? C.d : C[q]); } else if (at(j - 1, i) || at(j + 1, i) || at(j, i - 1) || at(j, i + 1)) pblend(X, Y, O, 0.55);
    }
  }
  function foxStory(S, T, spot) {
    var i = S.idx, y = GROUND_Y + (S.noon ? 11 : 4), x = Math.max(12, spot[0] - 52), e = S.focus ? 99 : S.ev;
    if (i === 0) { var a = smoothstep(18, 27, e), X = lerp(-30, x, a); if (e < 18) return; fox(X, y, a < 1 ? 'go' : 'sit', S, T, X); }
    else if (S.noon) fox(Math.max(12, spot[0] - 46) + noise1(T * 0.13, 810) * 10, y, 'go', S, T, S.scroll + noise1(T * 0.13, 810) * 10);
    else if (i === 2 || i === 7) fox(x, y, 'nap', S, T, 0);
    else fox(i === 9 ? Math.max(12, LAY.stoneX - 70) : (i === 11 ? Math.max(12, spot[0] - 44) : x), i === 11 ? GROUND_Y + 11 : y, 'sit', S, T, 0);
  }
  /* day 2, afternoon: something very old swims beneath the ice */
  function iceFish(S, T) {
    var e = S.ev, i, k; for (k = 0; k < 2; k++) { var u = (e - 18 - k * 40) / 26; if (u < 0 || u > 1) continue; var L = 92, x = k ? lerp(W + 110, -110, u) : lerp(-110, W + 110, u), d = k ? -1 : 1, y = GROUND_Y + 46 + Math.sin(u * 5) * 6, al = 0.40; for (i = 0; i < L; i++) { var q = i / L, r = Math.pow(Math.sin(Math.PI * Math.pow(q, 0.62)), 0.8) * 11 + (q > 0.86 ? (q - 0.86) * 60 : 0), X = x - d * i, Y = y + Math.sin(T * 1.7 - i * 0.07) * q * 7; for (var j = -Math.round(r); j <= r; j++) pblend(X, Y + j * 0.6, [22, 46, 92], al * (1 - Math.abs(j) / (r + 2) * 0.5)); if (i % 11 === 5 && q < 0.8) halo(X, Y - r * 0.2, 5, [130, 230, 255], 0.35 + 0.2 * Math.sin(T * 2 + i), true); } halo(x + d * 9, y - 8, 20, [170, 240, 255], 0.55, true); rectBlend(x + d * 9, y - 9, 2, 2, [240, 255, 255], 0.9); }
  }
  /* day 3: a fallen giant in the rock opens its eyes as he limps by */
  function skull(S, T) {
    var sc = S.scroll, span = W + 420, x = Math.round(wrap(W * 0.9, sc * 0.5 - S.mx * 0.42, span, 210)), y = GROUND_Y + 2, wx = heroSpot(S)[0], wk = smoothstep(130, 20, Math.abs(x - wx - 14)), c = tint(S), a = c([232, 214, 180], [128, 108, 120], 0.10), b = c([186, 158, 128], [84, 64, 86], 0.10), d = c([84, 54, 50], [28, 16, 32], 0.04), i, j, jaw = Math.round(wk * 4); if (x < -90 || x > W + 90) return;
    for (i = 0; i < 5; i++) for (j = 0; j < 26; j++) { var q = j / 26 * 2.5, rx = x + 46 + i * 15 + Math.cos(q) * 7, ry = y - 2 - Math.sin(q) * (30 - i * 4); rect(rx, ry, 3, 2, i & 1 ? b : a); }
    for (j = -30; j <= 12; j++) for (i = -34; i <= 34; i++) { var w = j < 0 ? i * i / 1156 + j * j / 900 : i * i / 700 + j * j / 420; if (w < 1) pset(x + i, y - 26 + j - jaw, i > 12 - j * 0.3 || noise2(i * 0.14, j * 0.14, 720) > 0.76 ? b : a); }
    for (var s = -1; s <= 1; s += 2) { ellipse(x + s * 13 - 3, y - 27 - jaw, 8, 8, d); if (wk > 0.02) { var g = wk * (0.8 + 0.2 * Math.sin(T * 3)); halo(x + s * 13 - 3, y - 26 - jaw, 20, [255, 120, 60], 0.55 * g, true); circle(x + s * 13 - 3 + Math.round(clamp((wx - x) / 30, -3, 3)), y - 26 - jaw, 2, mixC(d, [255, 214, 130], g)); } }
    for (j = 0; j < 7; j++) rect(x - 4 - (j >> 1), y - 19 + j - jaw, 2 + (j >> 1) * 2, 1, d); for (i = 0; i < 8; i++) { rect(x - 21 + i * 5, y - 11 - jaw, 4, 6, a); rect(x - 17 + i * 5, y - 11 - jaw, 1, 6, d); } if (jaw) rect(x - 20, y - 5 - jaw, 38, jaw, d); for (i = 0; i < 8; i++) rect(x - 20 + i * 5, y - 4, 4, 4, b); rect(x - 26, y, 52, 3, c([192, 138, 94], [74, 46, 62], 0));
  }
  /* the last night */
  function fireworks(S, T) {
    var e = S.ev, i, k; for (i = 0; i < 26; i++) { var t0 = 9 + i * 1.15, u = (e - t0) / 2.4; if (u < -0.35 || u > 1) continue; var h = hash32(0xF13E, i), x = (i & 1 ? 0.04 + (h % 100) / 100 * 0.26 : 0.70 + (h % 100) / 100 * 0.27) * W, y = 40 + (h >>> 8) % 70, c = [[255, 170, 90], [140, 214, 255], [255, 130, 160], [190, 240, 150], [240, 210, 255]][h % 5]; if (Math.pow(x - LAY.moonX, 2) + Math.pow(y - S.moonY, 2) < Math.pow(S.moonR + 34, 2)) continue;
      if (u < 0) { var q = (u + 0.35) / 0.35, yy = lerp(GROUND_Y - 60, y, 1 - (1 - q) * (1 - q)); for (k = 0; k < 7; k++) padd(x, yy + k * 2, [255, 220, 170], (1 - k / 7) * 0.8); continue; }
      var r = 34 * (1 - Math.pow(1 - u, 3)), al = 1 - u; halo(x, y, 60, c, 0.34 * al * al, true); for (k = 0; k < 40; k++) { var an = k / 20 * TAU, rr = r * (k < 20 ? 1 : 0.6), X = x + Math.cos(an) * rr, Y = y + Math.sin(an) * rr + u * u * 16; if (u > 0.5 && (hash32(k, Math.floor(T * 14)) & 1)) continue; padd(X, Y, c, al * 1.2); padd(X + 1, Y, c, al * 0.7); padd(lerp(x, X, 0.86), lerp(y, Y, 0.86), c, al * 0.5); } }
  }
  /* ---- Quiet moments: one lost paper kite crosses all three days; small lives go on around it ---- */
  function kite(x, y, ang, S, T, lit, wind, a) {     /* saffron and indigo paper; wind = how far the tail streams */
    if (a <= 0) return; var c = tint(S), s = Math.sin(ang), k = Math.cos(ang), i, j;
    var A = mixC(c([246, 184, 74], [150, 104, 84], 0.06), [255, 206, 120], lit), B = mixC(c([84, 92, 168], [56, 56, 104], 0.06), [168, 128, 176], lit), E = mixC(c([84, 58, 62], [34, 26, 46], 0), [120, 70, 60], lit);
    var bx = x - s * 12, by = y + k * 12;            /* tail from the lower tip, with paper bows */
    for (i = 0; i < 30; i++) { var tx = bx - i * wind, ty = by + i * (1 - Math.abs(wind) * 0.8) + Math.sin(T * 3.4 - i * 0.35) * i * 0.10; pblend(tx, ty, E, a); if (i % 9 === 8) { rectBlend(tx - 2, ty - 1, 2, 3, i === 17 ? B : A, a); rectBlend(tx + 1, ty - 1, 2, 3, i === 17 ? B : A, a); } }
    for (j = -13; j <= 13; j++) for (i = -13; i <= 13; i++) {
      var u = i * k + j * s, v = -i * s + j * k, e = Math.abs(u) / 8 + (v < 0 ? -v / 8 : v / 12); if (e > 1) continue;
      pblend(x + i, y + j, e > 0.84 || Math.abs(u) < 0.5 || Math.abs(v) < 0.5 ? E : ((u < 0) === (v < 0) ? A : B), a);
    }
  }
  function kiteStory(S, T, layer) {
    var i = S.idx, e = S.ev, q, x, y;
    if (layer === 0 && i === 1 && e > 58 && e < 94) {        /* day 1: slipped its string, and glad of it */
      q = (e - 58) / 36; kite(lerp(-30, W + 50, q), GROUND_Y * 0.56 + Math.sin(T * 0.8) * 9 + Math.sin(T * 1.9) * 3, 0.45 + Math.sin(T * 1.1) * 0.22, S, T, 0, 0.8, 1);
    } else if (layer === 1 && i === 4 && e > 64 && e < 80) {  /* day 2: the mountain wind has it */
      q = (e - 64) / 16; kite(lerp(W + 40, -40, q), GROUND_Y - 74 + Math.sin(q * 15) * 20 + q * 22, Math.sin(T * 2.3) * 1.1 - 0.5, S, T, 0, -0.85, 1);
    } else if (layer === 1 && i === 7) {                      /* night 2: the tide brings it in, breath by breath */
      q = Math.sin(T * 0.55); kite(Math.round(Math.max(W * 0.555, LAY.campX + 62) + S.mx * 0.42), GROUND_Y + 1 + Math.round(q * 2), 1.32 + q * 0.06, S, T, 0.12, 0.92, 1);
    } else if (layer === 1 && i === 10) {                     /* night 3: caught in the tree by the road home */
      kite(Math.round(W * 0.17 + 15 + S.mx * 0.42), GROUND_Y - 62, 0.5 + gust(W * 0.17, T) * 0.10, S, T, 0.25, 0.25 + gust(W * 0.17, T) * 0.2, 1);
    } else if (layer === 0 && i === 11 && e > 50 && e < 92) { /* last hour: someone mended it and hung a light on its tail */
      q = (e - 50) / 42; x = W < 500 ? 15 + Math.sin(T * 0.5) * 3 : W * 0.145 + Math.sin(T * 0.5) * 7; y = lerp(GROUND_Y - 70, 44, q); var a = win(e, 50, 92, 5);
      halo(x, y + 14, 34, [255, 176, 92], 0.34 * a * (0.85 + flick(T, 77) * 0.2), true); kite(x, y, 0.12 + Math.sin(T * 0.9) * 0.12, S, T, 0.75, 0.15 + Math.sin(T * 0.7) * 0.1, a);
    }
  }
  /* falling stars on the clear nights, never across the moon */
  function fallingStars(S, T) {
    var g = Math.floor(T / 13), u = (T - g * 13 - h01(0x57A2, g) * 9) / 0.9; if (u < 0 || u > 1 || S.night < 0.6) return;
    var left = hash32(0x57A3, g) & 1, x = (left ? 0.06 + h01(0x57A4, g) * 0.20 : 0.66 + h01(0x57A4, g) * 0.20) * W + u * 58, y = 22 + h01(0x57A5, g) * GROUND_Y * 0.22 + u * 26, a = Math.sin(Math.PI * u) * S.night;
    for (var i = 0; i < 26; i++) padd(x - i, y - i * 0.45, [214, 226, 255], a * 0.9 * (1 - i / 26)); padd(x, y, [255, 255, 255], a);
  }
  /* day 2: a snow hare hops out, listens to the ice, and goes */
  function snowHare(S, T) {
    var e = S.ev; if (e < 30 || e > 53) return; var home = Math.max(W * 0.57, LAY.campX + 66), out = e > 45, m = out ? e - 45 : e - 30, n = out ? 8 : 7, h = Math.min(n, m / 0.8), f = h - Math.floor(h), go = f < 0.55 ? f / 0.55 : 1, step = 22;
    var x = Math.round(home + (out ? (Math.floor(h) + go) * step : (n - Math.min(n, Math.floor(h) + go)) * step) + S.mx * 0.6), sit = h >= n && !out, y = GROUND_Y + 12 - Math.round(Math.sin(Math.PI * go) * (sit ? 0 : 8)), d = out ? 1 : -1, c = tint(S), w = c([252, 252, 255], [178, 188, 226], 0), s = c([196, 210, 228], [112, 122, 170], 0), k = c([62, 58, 72], [30, 28, 48], 0);
    shadow(x, GROUND_Y + 13, 9, 0.35); var up = sit ? Math.round(3 * win(e, 38, 44.5, 0.6)) : 0, tw = sit && Math.sin(T * 9) > 0.86 ? 1 : 0;
    ellipse(x, y - 4, 6, 4, k); ellipse(x, y - 4, 5, 3, w); rect(x - 4, y - 2, 9, 2, s); rect(x - d * 6 - 1, y - 6, 3, 3, w); rect(x - 5, y - 1, 11, 3, k); rect(x - 4, y - 1, 9, 1, s); rect(x - 4, y, 4, 1, w); rect(x + 2, y, 3, 1, w);
    var hx = x + d * 5, hy = y - 8 - up; if (up) rect(hx - 2, hy + 2, 4, up + 1, w); ellipse(hx, hy, 4, 3, k); ellipse(hx, hy, 3, 2, w); pset(hx + d, hy - 1, k); pset(hx + d * 3, hy, [232, 150, 160]);
    var lean = sit ? 0 : -d, i; for (i = 0; i < 5; i++) rect(hx - 3 + Math.round(lean * i * 0.6), hy - 3 - i, 7, 1, k); for (i = 0; i < 7; i++) { var q = Math.round(lean * i * 0.6); rect(hx - 2 + q, hy - 3 - i, 2, 1, i > 5 ? k : w); rect(hx + 1 + q + (i > 3 ? tw : 0), hy - 3 - i, 2, 1, i > 5 ? k : s); }
  }
  /* day 3: a small whirl of dust and dry leaves wanders past and comes apart */
  function dustWhirl(S, T) {
    var a = win(S.ev, 48, 78, 6); if (a <= 0) return; var x = lerp(W * 0.98, W * 0.55, (S.ev - 48) / 30), y = GROUND_Y + 6, c = tint(S), d = c([255, 232, 190], [150, 108, 108], 0), l = c([128, 54, 36], [66, 34, 46], 0), dk = c([150, 98, 70], [70, 42, 58], 0);
    for (var j = 0; j < 58; j++) { var r = 3 + j * 0.20 + noise1(j * 0.2 - T * 2, 713) * 4, cx = x + Math.sin(T * 1.3 + j * 0.06) * j * 0.12, b = a * (1 - j / 58) * 0.85; for (var i = 0; i < 5; i++) { var p = T * 7 - j * 0.33 + i * TAU / 5; rectBlend(cx + Math.cos(p) * r, y - j, 2 + (i & 1), 1, Math.sin(p) > -0.2 ? d : dk, b * (0.7 + 0.3 * Math.sin(p)) * smoothstep(0.25, 0.7, noise1(j * 0.45 + i * 17 - T * 4, 714))); } }
    for (i = 0; i < 9; i++) { var u = frac(T * 0.13 + i / 9); p = T * 5 + i * 2.1; rectBlend(x + Math.cos(p) * (5 + u * 13), y - u * 54, 2, 1 + (i & 1), l, a * Math.sin(Math.PI * u)); }
    halo(x, y, 18, d, 0.35 * a, false, 0.25);
  }
  function quietMoments(S, T, layer) {
    if (window.DD_CONFIG.quietMoments === false) return; kiteStory(S, T, layer);
    if (layer === 0 && (S.idx === 2 || S.idx === 3 || S.idx === 10)) fallingStars(S, T);
    if (layer === 1 && S.idx === 8) dustWhirl(S, T); if (layer === 1 && S.idx === 5) snowHare(S, T);
  }

  function jEvent(S, T, layer) {
    quietMoments(S, T, layer);
    var i = S.idx, spot = heroSpot(S); if (layer === 0) { if (i === 11) { fireworks(S, T); } return; }
    if (layer === 1) {
      if (i === 8) skull(S, T); return;
    }
    if (i === 5) iceFish(S, T); foxStory(S, T, spot);
  }

  var evRate = 1;
  function renderJourney(S, sc, T) {
    var i = sc.phase, j = J[i], u; S.idx = i; S.ev = sc.focus || evRate !== 1 ? mod(T, PHASE_SEC) : sc.inP; S.rew = 0; S.cyc = sc.focus ? 1100 : i * PHASE_SEC + sc.inP; S.act = j.act; S.wear = j.wear;
    var hr = mod(6 + S.cyc * 72 / CYCLE_SEC, 24), part = clamp(i >> 1, 0, 5); u = (S.cyc - part * 200) / 200;
    S.day = smoothstep(5.0, 8.2, hr) * (1 - smoothstep(16.2, 19.4, hr)); S.night = 1 - smoothstep(0.05, 0.75, S.day); S.noon = j.sp > 0; S.scroll = T * j.sp; S.biome = [0, 1, 3, 3, 2, 0][j.place];
    var pal = skyAt(part, u), left = sc.focus ? 99 : PHASE_SEC - sc.inP; for (u = 0; u < 4; u++) pal[u] = mixC(pal[u], S.th.skyTint, S.th.tintAmt * (1 - S.day * 0.55));
    if (sc.focus) { var ch = mod(T, 14); S.chime = smoothstep(0, 0.35, ch) * (1 - smoothstep(0.35, 5.2, ch)) * 0.9; S.culm = 0.05 + 0.05 * Math.sin(T * 0.5); }
    else if (i === 11) { S.culm = smoothstep(18, 4, left); if (left > 100) S.chime = 0; else { ch = mod(sc.inP, 8.33); S.chime = smoothstep(0, 0.3, ch) * (1 - smoothstep(0.3, 4.6, ch)) * 0.8; } }
    pal[3] = mixC(pal[3], [255, 214, 140], S.culm * 0.6); pal[2] = mixC(pal[2], [226, 140, 104], S.culm * 0.4); S.pal = pal;
    /* every day the moon hangs larger and lower, and in the last hours it comes down */
    var d = clamp(S.cyc / 1100, 0, 1), f = clamp((S.cyc - 1100) / 100, 0, 1); f = f * f * (3 - 2 * f); S.dread = clamp(S.cyc / CYCLE_SEC, 0, 1); S.mph = [0, 2, 3, 5, 7, 9][part];
    S.moonR = Math.round(Math.min(W * 0.36, (22 + 38 * Math.pow(d, 1.25) + f * 36) * LAY.moonScale)); S.moonY = Math.round(LAY.moonY + d * 22 + f * 24 + (LAY.isPortrait ? f * 30 : 0));
    var am = S.day; S.ambient = mixC([[0.86, 0.80, 0.98], [0.76, 0.86, 0.92], [0.82, 0.86, 1.02], [0.76, 0.82, 0.96], [0.88, 0.74, 0.86], [0.90, 0.80, 0.92]][j.place], [[1.04, 1.03, 1.0], [1, 1, 1], [0.98, 1.0, 1.05], [0.96, 0.98, 1.0], [1.05, 0.98, 0.92], [1.04, 1.0, 0.96]][j.place], am);
    gradient(0, GROUND_Y, pal, 12); if (S.night > 0.02) drawStars(S, T);
    if (j.place === 2) jAurora(S, T, smoothstep(0.4, 0.0, S.day) * 0.9 * (i === 5 ? 1 : 0)); 
    halo(W * 0.5, GROUND_Y, W * 0.62, pal[3], 0.10 + S.night * 0.06, true, 0.30, GROUND_Y);
    drawClouds(S, T, false); drawClouds(S, T, true);
    var rel = i === 11 ? (sc.focus ? 1 : smoothstep(1, 16, sc.inP)) : 0; jLanterns(S, T, rel, false); drawMoon(S, T); jEvent(S, T, 0);
    if (j.place === 0 || j.place === 4 || i === 6) drawBirds(S, T);
    [jFields, jMire, jFrost, jStrand, jGorge, jSquare][j.place](S, T); jEvent(S, T, 1);
    if (j.act === 9) jVigil(S, T); else { var q = Object.create(S); q.phase = j.act; drawHero(q, T); }
    if (j.place === 1) drawWater(S, T, GROUND_Y + 19); if (j.place === 3) drawPuddles(S, T); jEvent(S, T, 2);
    if (j.place === 0) { var c = tint(S); foreGrass(S, T, c([22, 54, 36], [10, 18, 24], 0), c([40, 84, 48], [22, 36, 38], 0), 190, 6); }
    jLanterns(S, T, rel, true);
    if (j.place === 2) { jPuffs(S, T); jSnow(S, T, i === 4 ? 1 : 0.45); } else if (j.place === 3) jRain(S, T, i === 6 ? 1 : 0.55); else if (j.place === 4) jDust(S, T, 1); else { q = Object.create(S); drawMotes(q, T); }
    shake(quake(S, T), T);
  }

  /* title card at the start of each half-day */
  function bigText(x, y, t, k, col, a) { for (var i = 0; i < t.length; i++, x += 6 * k) { var g = FONT[t[i]] || FONT[' ']; for (var r = 0; r < 7; r++) for (var c = 0; c < 5; c++) if (g[r][c] === '1') rectBlend(x + c * k, y + r * k, k, k, col, a); } }
  function drawCard(s) {
    if (s.focus || s.self || s.phase < 0 || ((s.phase & 1) && s.phase !== 11)) return; var u = s.inP, a = smoothstep(0.6, 2.2, u) * (1 - smoothstep(6.4, 8.4, u)); if (a <= 0.01) return;
    var p = s.phase === 11 ? 6 : s.phase >> 1, L = CARDS[p], n = 'THE MOON IS ' + (p === 6 ? 40 : 480 - p * 80) + ' MILES UP', k = LAY.isPortrait ? 2 : (W < 420 ? 3 : 4), y = Math.round(GROUND_Y * (LAY.isPortrait ? 0.62 : 0.66)), c = PCOL[J[s.phase].place], q;
    for (q = -34; q < 64; q++) { var e = a * 0.62 * (1 - Math.pow(Math.abs(q - 15) / 49, 2)); if (e > 0) rectBlend(0, y + q, W, 1, [6, 5, 14], e); }
    var ct = function (yy, t, k, c) { var x = Math.round((W - t.length * 6 * k + k) / 2); bigText(x + 1, yy + 1, t, k, [4, 3, 10], a * 0.8); bigText(x, yy, t, k, c, a); };
    if (L[0]) ct(y - 22, L[0], k > 2 ? 2 : 1, [214, 208, 226]); ct(y, L[1], k, [248, 244, 252]); ct(y + 7 * k + 9, n, k > 2 ? 2 : 1, c);
    var w = Math.round((L[1].length * 3 * k + 14) * smoothstep(0.6, 3.2, u)); rectBlend(W / 2 - w, y + 7 * k + 4, w * 2, 1, c, a * 0.7);
  }
  var MARK_INTRO = ['FOREST PRELUDE', 'forest', [148, 178, 198]], MARK_FOCUS = ['ONE LAST SONG · BELLWICK', 'final', [255, 170, 110]];
  function markInfo(s) {
    if (s.focus) return MARK_FOCUS; if (s.phase < 0) return MARK_INTRO; var p = s.phase >> 1, cyc = s.phase * PHASE_SEC + Math.max(0, s.inP);
    return [PARTS[p] + ' · ' + (s.phase === 1 ? 'LONG MEADOW' : PLACES[J[s.phase].place]) + ' · ' + clockText(Math.min(cyc, CYCLE_SEC - 0.01)) + (LAY.isPortrait ? '' : ' · MOON ' + Math.max(1, Math.round(480 - 480 * Math.min(1, cyc / CYCLE_SEC))) + ' MI'), p === 5 ? 'final' : (p & 1 ? 'dusk' : (s.phase & 1 ? 'noon' : 'dawn')), PCOL[J[s.phase].place]];
  }

  function renderScene(sc, T, env) {
    var S = { phase: sc.phase, inP: sc.inP, inFrac: sc.focus ? 0.5 : sc.inP / PHASE_SEC, focus: sc.focus, th: env.th, mx: env.mx, my: env.my, mxN: env.mxN, myN: env.myN, audio: env.audio, culm: 0, chime: 0, scroll: 0, ambient: [0.72, 0.84, 0.98] };
    if (sc.phase < 0) { drawForest(S, T); return; }
    renderJourney(S, sc, T);
  }

  function sceneAt(t, lock, focus) {
    if (focus) return { phase: 11, focus: true, inP: 45, len: 1e9, key: 'focus' };
    if (lock === 'intro') return { phase: -1, inP: mod(t, INTRO_SEC), len: INTRO_SEC, self: true, key: 'li' };
    if (lock !== undefined && lock !== 'auto') return { phase: +lock, inP: mod(t - INTRO_SEC, PHASE_SEC), len: PHASE_SEC, self: true, key: 'l' + lock };
    if (t < INTRO_SEC) return { phase: -1, inP: t, len: INTRO_SEC, key: 'auto' };
    var c = Math.min(t - INTRO_SEC, CYCLE_SEC - 1e-4), p = (c / PHASE_SEC) | 0; return { phase: p, inP: c - p * PHASE_SEC, len: PHASE_SEC, key: 'auto' };
  }
  /* tSec: place in the day cycle. T: animation clock (defaults to tSec). */
  var turn = -1;
  function renderFrame(tSec, isFocus, T, lock, rate, alternate) {
    var cfg = window.DD_CONFIG; if (T === undefined) T = tSec;
    evRate = rate === undefined ? 1 : rate; var par = cfg.mouseParallax, env = { th: THEMES[cfg.theme] || THEMES.lantern, mx: par ? mouseX * 18 : 0, my: par ? mouseY * 14 : 0, mxN: par ? mouseX : 0, myN: par ? mouseY : 0, audio: cfg.audioReactive ? clamp(cfg.audioLevel, 0, 1) : 0 };
    var a = sceneAt(tSec, lock, isFocus), left = a.len - a.inP, xf = (a.phase < 0 ? 1.3 : 4.5) * clamp(rate || 1, 0.25, 1.5), b = null, k = 0;
    var rt = rate === undefined ? 1 : rate; soloAt = -99;
    if (a.focus) soloAt = mod(T, 300) - 60; else if (a.phase === PHASE_COUNT - 1 && rt > 0 && PHASE_SEC / rt > 90) soloAt = 74 - left / rt;
    if (soloAt > SOLO.len + 12) soloAt = -99; cfg.soloAt = soloAt; cfg.soloLen = SOLO.len;
    if (left >= xf) { turn = -1; target(bufMain); renderScene(a, T, env); }
    else {
      k = smoothstep(0, 1, 1 - left / xf);
      b = { phase: a.self ? a.phase : (a.phase + 1 >= PHASE_COUNT ? -1 : a.phase + 1), inP: -left };
      /* two scenes at once: refresh them on alternate frames so a dissolve costs no more than one */
      var both = turn < 0 || !alternate; turn = turn === 1 ? 0 : 1;
      if (both || turn === 0) { target(bufA); renderScene(a, T, env); }
      if (both || turn === 1) { target(bufB); renderScene(b, T, env); }
      target(bufMain); bufMain.u32.set(bufA.u32); blendIn(bufB, k);
      var v = Math.sin(Math.PI * k);  /* mist rolls through the change */
      mist(GROUND_Y - 14, 44, mixC(env.th.mist, [150, 150, 170], 0.35), v * 0.60, T, 24, 410); mist(GROUND_Y + 30, 34, mixC(env.th.mist, [120, 120, 145], 0.35), v * 0.45, T, -17, 412);
    }
    /* the last seconds of the last night turn to light, and the forest comes out of it */
    var wh = a.focus || a.self ? 0 : (a.phase === PHASE_COUNT - 1 ? smoothstep(5.5, 0.4, left) : (a.phase < 0 ? 1 - smoothstep(0, 1.9, a.inP) : 0));
    if (wh > 0) rectBlend(0, 0, W, H, [255, 246, 226], wh);
    if (cfg.showTitleCards !== false) drawCard(b && k > 0.5 ? b : a);
    if (cfg.showCycleMarker) { if (b && !a.self) { drawCycleMarker(markInfo(a), 1 - smoothstep(0, 0.45, k)); drawCycleMarker(markInfo(b), smoothstep(0.55, 1, k)); } else drawCycleMarker(markInfo(a), 1); }
    return a.key;
  }
  function blendIn(buf, k) { var s = buf.u8, d = bufMain.u8, n = d.length, q = Math.round(k * 256), r = 256 - q; for (var i = 0; i < n; i++) d[i] = (d[i] * r + s[i] * q + 128) >> 8; }
  function present() { ctx.putImageData(imgData, 0, 0); }

  resizeCanvas();
  var qs = new URLSearchParams(window.location.search), forcedT = qs.has('t') ? parseFloat(qs.get('t')) : null;
  if (qs.has('theme') && THEMES[qs.get('theme')]) window.DD_CONFIG.theme = qs.get('theme');
  if (qs.get('final') === '1') window.DD_CONFIG.finalHourFocus = true;
  var mouseTX = 0, mouseTY = 0, mouseX = 0, mouseY = 0;
  window.addEventListener('mousemove', function (e) { mouseTX = (e.clientX / (window.innerWidth || 1) - 0.5) * 2; mouseTY = (e.clientY / (window.innerHeight || 1) - 0.5) * 2; });
  window.addEventListener('resize', function () { resizeCanvas(); if (forcedT !== null && !isNaN(forcedT)) { renderFrame(forcedT, window.DD_CONFIG.finalHourFocus); present(); } });

  /* ---- Main Loop ---- */
  if (forcedT !== null && !isNaN(forcedT)) { renderFrame(forcedT, window.DD_CONFIG.finalHourFocus); present(); window.__DD_READY = true; return; }

  var RATE = { frozen: 0, slow: 0.5, normal: 1, swift: 3, haste: 8 };
  var dayT = window.DD_START || 0, animT = 0, lastTs = performance.now(), nextAt = 0, lastKey = null, snapT = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    var cfg = window.DD_CONFIG;
    if (cfg.paused) { lastTs = now; return; }
    /* accumulate deadlines so a 30 fps cap is an even 30 on any refresh rate */
    var gap = 1000 / Math.max(10, Math.min(cfg.targetFps || 60, cfg.hostFps || 1000));
    if (now < nextAt - 1.5) return;
    nextAt = now - nextAt > gap * 2 ? now + gap : nextAt + gap;
    var dt = clamp((now - lastTs) / 1000, 0, 0.1); lastTs = now;
    var e = 1 - Math.exp(-dt * 5); mouseX += (mouseTX - mouseX) * e; mouseY += (mouseTY - mouseY) * e;
    var rate = RATE[cfg.cycleSpeed]; if (rate === undefined) rate = 1;
    var lock = cfg.phaseOverride || 'auto';
    animT += dt;
    /* the short prelude always plays at real speed so the collapse reads */
    var inIntro = lock === 'intro' || (lock === 'auto' && dayT < INTRO_SEC);
    dayT = (dayT + dt * (inIntro ? Math.min(1, rate) : rate)) % TOTAL_SEC;
    if (lock !== 'auto' && lock !== 'intro' && !cfg.finalHourFocus) dayT = INTRO_SEC + (+lock) * PHASE_SEC + mod(dayT - INTRO_SEC, PHASE_SEC);
    var key = (cfg.finalHourFocus ? 'focus' : lock) + '|' + cfg.theme;
    if (lastKey !== null && key !== lastKey) { snap = { u8: new Uint8ClampedArray(bufMain.u8) }; snapT = 1; }  /* dissolve on setting changes */
    lastKey = key;
    renderFrame(dayT, cfg.finalHourFocus, animT, lock, rate, gap < 25);
    if (snap) { snapT -= dt / 1.4; if (snapT <= 0 || snap.u8.length !== bufMain.u8.length) snap = null; else blendIn(snap, smoothstep(0, 1, snapT)); }
    present();
  }
  renderFrame(0, window.DD_CONFIG.finalHourFocus); present();
  requestAnimationFrame(loop);
})();
