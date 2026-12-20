/* ════════════════════════════════════════════════════════════════════════════════════════════
   SCANNER ENGINE   (scanner.html, launcher app HOME_SCANNER_APP)                         2026-12-21
   ────────────────────────────────────────────────────────────────────────────────────────────
   Pure pixel code for the Scanner App, no DOM and no library, so it runs in the browser (window.ScanEngine) and in Node (the tests).
   An image is {w, h, data} with data = Uint8ClampedArray RGBA, exactly what canvas getImageData gives.
     detect(img)            the paper in a photo: [TL, TR, BR, BL] as {x, y} in image pixels, or null (the page then starts with a default frame the user drags)
                            (the brightness of the page against its surroundings: Otsu threshold, the biggest connected region, its four extreme points)
     warp(img, quad, max)   straightens the quad into a flat page (perspective correction, bilinear), longest side at most `max` px
     rotate90(img, q)       quarter turns (q = 1 right, -1 left)
     resize(img, max)       smaller copy, area average
     filter(img, o)         o = {mode, br, ct}; mode: original | magic (even light, colour kept) | gray | bw (clean black and white, adaptive) | lighten;
                            br / ct = brightness / contrast, -100..100
     ENHANCE (2026-12-21, more pixels and a sharper picture): enhancePlan(w, h, level) says what to do (level 0 off, 1 Sharp, 2 HD x2, 3 Ultra x4; the scale is cut down so a page never passes
                            the pixel / memory limits), then the app runs the steps one after the other so the screen can breathe: denoise(img, sigma) (edge-keeping, 3x3 bilateral),
                            resample(img, w, h) (Lanczos-3, up or down), unsharp(img, radius, amount, threshold). It makes edges and text clean and the picture bigger and smoother: it cannot
                            invent detail the camera never saw (a x1000 'AI' enlargement is not possible; x4 per side = 16 times the pixels is the most this offers).
   Nothing here talks to the server. A new filter = one function and one entry in FILTERS.
   ════════════════════════════════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  function mk(w, h) { return { w: w, h: h, data: new Uint8ClampedArray(w * h * 4) }; }
  function copy(img) { return { w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) }; }

  /* ── size ── */
  function resize(img, max) {
    var k = Math.min(1, max / Math.max(img.w, img.h));
    if (k >= 1) return img;
    var w = Math.max(1, Math.round(img.w * k)), h = Math.max(1, Math.round(img.h * k)), out = mk(w, h), sx = img.w / w, sy = img.h / h;
    for (var y = 0; y < h; y++) {
      var y0 = Math.floor(y * sy), y1 = Math.max(y0 + 1, Math.min(img.h, Math.floor((y + 1) * sy)));
      for (var x = 0; x < w; x++) {
        var x0 = Math.floor(x * sx), x1 = Math.max(x0 + 1, Math.min(img.w, Math.floor((x + 1) * sx))), r = 0, g = 0, b = 0, n = 0;
        for (var yy = y0; yy < y1; yy++) for (var xx = x0; xx < x1; xx++) { var i = (yy * img.w + xx) * 4; r += img.data[i]; g += img.data[i + 1]; b += img.data[i + 2]; n++; }
        var o = (y * w + x) * 4; out.data[o] = r / n; out.data[o + 1] = g / n; out.data[o + 2] = b / n; out.data[o + 3] = 255;
      }
    }
    return out;
  }
  function rotate90(img, q) {
    q = ((q % 4) + 4) % 4;
    if (!q) return img;
    var w = img.w, h = img.h, out = q === 2 ? mk(w, h) : mk(h, w);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var nx, ny;
      if (q === 1) { nx = h - 1 - y; ny = x; } else if (q === 2) { nx = w - 1 - x; ny = h - 1 - y; } else { nx = y; ny = w - 1 - x; }
      var i = (y * w + x) * 4, o = (ny * out.w + nx) * 4;
      out.data[o] = img.data[i]; out.data[o + 1] = img.data[i + 1]; out.data[o + 2] = img.data[i + 2]; out.data[o + 3] = 255;
    }
    return out;
  }

  /* ── grey, blur, Otsu ── */
  function gray(img) {
    var n = img.w * img.h, g = new Uint8Array(n), d = img.data;
    for (var i = 0, j = 0; i < n; i++, j += 4) g[i] = (d[j] * 299 + d[j + 1] * 587 + d[j + 2] * 114) / 1000;
    return g;
  }
  // box blur, radius r, edges clamped (two passes: rows then columns, running sums)
  function boxBlur(src, w, h, r) {
    var tmp = new Float32Array(w * h), out = new Uint8Array(w * h), win = 2 * r + 1, x, y, s, i;
    for (y = 0; y < h; y++) {
      s = 0;
      for (i = -r; i <= r; i++) s += src[y * w + clamp(i, 0, w - 1)];
      for (x = 0; x < w; x++) {
        tmp[y * w + x] = s / win;
        s += src[y * w + clamp(x + r + 1, 0, w - 1)] - src[y * w + clamp(x - r, 0, w - 1)];
      }
    }
    for (x = 0; x < w; x++) {
      s = 0;
      for (i = -r; i <= r; i++) s += tmp[clamp(i, 0, h - 1) * w + x];
      for (y = 0; y < h; y++) {
        out[y * w + x] = s / win;
        s += tmp[clamp(y + r + 1, 0, h - 1) * w + x] - tmp[clamp(y - r, 0, h - 1) * w + x];
      }
    }
    return out;
  }
  function otsu(g) {
    var hist = new Array(256).fill(0), n = g.length, i;
    for (i = 0; i < n; i++) hist[g[i]]++;
    var sum = 0; for (i = 0; i < 256; i++) sum += i * hist[i];
    var wb = 0, sb = 0, best = 0, thr = 127;
    for (i = 0; i < 256; i++) {
      wb += hist[i]; if (!wb) continue;
      var wf = n - wb; if (!wf) break;
      sb += i * hist[i];
      var mb = sb / wb, mf = (sum - sb) / wf, v = wb * wf * (mb - mf) * (mb - mf);
      if (v > best) { best = v; thr = i; }
    }
    return thr;
  }

  /* ── find the page ── */
  function largestRegion(mask, w, h) {
    var seen = new Uint8Array(w * h), stack = new Int32Array(w * h), best = null;
    for (var s = 0; s < mask.length; s++) {
      if (!mask[s] || seen[s]) continue;
      var sp = 0, area = 0, minS = 1e9, maxS = -1e9, minD = 1e9, maxD = -1e9, p = [0, 0, 0, 0, 0, 0, 0, 0];
      stack[sp++] = s; seen[s] = 1;
      while (sp) {
        var c = stack[--sp], x = c % w, y = (c - x) / w; area++;
        var sd = x + y, dd = x - y;
        if (sd < minS) { minS = sd; p[0] = x; p[1] = y; }
        if (sd > maxS) { maxS = sd; p[4] = x; p[5] = y; }
        if (dd > maxD) { maxD = dd; p[2] = x; p[3] = y; }
        if (dd < minD) { minD = dd; p[6] = x; p[7] = y; }
        if (x > 0 && mask[c - 1] && !seen[c - 1]) { seen[c - 1] = 1; stack[sp++] = c - 1; }
        if (x < w - 1 && mask[c + 1] && !seen[c + 1]) { seen[c + 1] = 1; stack[sp++] = c + 1; }
        if (y > 0 && mask[c - w] && !seen[c - w]) { seen[c - w] = 1; stack[sp++] = c - w; }
        if (y < h - 1 && mask[c + w] && !seen[c + w]) { seen[c + w] = 1; stack[sp++] = c + w; }
      }
      if (!best || area > best.area) best = { area: area, tl: { x: p[0], y: p[1] }, tr: { x: p[2], y: p[3] }, br: { x: p[4], y: p[5] }, bl: { x: p[6], y: p[7] } };
    }
    return best;
  }
  function polyArea(q) { var a = 0; for (var i = 0; i < 4; i++) { var j = (i + 1) % 4; a += q[i].x * q[j].y - q[j].x * q[i].y; } return Math.abs(a) / 2; }
  function detect(img) {
    var sm = resize(img, 260), k = sm.w / img.w, w = sm.w, h = sm.h, g = boxBlur(gray(sm), w, h, 2), thr = otsu(g), n = w * h, i;
    var d = function (a, b) { return Math.hypot(a.x - b.x, a.y - b.y); };
    // a bright page on a darker surface is tried first, then a dark page on a bright one; a candidate is a page only when its
    // frame is a real part of the picture (12 % to 97 %): the surface around a page has the whole picture for a frame and is refused
    for (var pass = 0; pass < 2; pass++) {
      var bright = pass === 0, mask = new Uint8Array(n);
      for (i = 0; i < n; i++) mask[i] = bright ? (g[i] > thr ? 1 : 0) : (g[i] <= thr ? 1 : 0);
      var r = largestRegion(mask, w, h);
      if (!r || r.area / n < 0.12 || r.area / n > 0.985) continue;
      var q = [r.tl, r.tr, r.br, r.bl], qa = polyArea(q) / n;
      if (qa < 0.1 || qa > 0.97) continue;
      // a frame that is a line or a sliver is no page
      if (Math.min(d(q[0], q[1]), d(q[3], q[2]), d(q[0], q[3]), d(q[1], q[2])) < 0.12 * Math.max(w, h)) continue;
      return q.map(function (p) { return { x: clamp(p.x / k, 0, img.w - 1), y: clamp(p.y / k, 0, img.h - 1) }; });
    }
    return null;
  }
  function defaultQuad(img) {
    var mx = Math.round(img.w * 0.06), my = Math.round(img.h * 0.06);
    return [{ x: mx, y: my }, { x: img.w - 1 - mx, y: my }, { x: img.w - 1 - mx, y: img.h - 1 - my }, { x: mx, y: img.h - 1 - my }];
  }

  /* ── straighten ── */
  function homography(q) {   // the unit square -> the quad
    var x0 = q[0].x, y0 = q[0].y, x1 = q[1].x, y1 = q[1].y, x2 = q[2].x, y2 = q[2].y, x3 = q[3].x, y3 = q[3].y;
    var dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3, g, h, a, b, d, e;
    if (Math.abs(sx) < 1e-9 && Math.abs(sy) < 1e-9) { g = 0; h = 0; a = x1 - x0; b = x3 - x0; d = y1 - y0; e = y3 - y0; }
    else {
      var den = dx1 * dy2 - dx2 * dy1;
      g = (sx * dy2 - dx2 * sy) / den; h = (dx1 * sy - sx * dy1) / den;
      a = x1 - x0 + g * x1; b = x3 - x0 + h * x3; d = y1 - y0 + g * y1; e = y3 - y0 + h * y3;
    }
    return { a: a, b: b, c: x0, d: d, e: e, f: y0, g: g, h: h };
  }
  function warp(img, q, max) {
    var dist = function (a, b) { return Math.hypot(a.x - b.x, a.y - b.y); };
    var W = Math.max(dist(q[0], q[1]), dist(q[3], q[2])), H = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
    var k = Math.min(1, (max || 2200) / Math.max(W, H, 1));
    W = Math.max(2, Math.round(W * k)); H = Math.max(2, Math.round(H * k));
    var m = homography(q), out = mk(W, H), sw = img.w, sh = img.h, sd = img.data, od = out.data;
    for (var j = 0; j < H; j++) {
      var v = j / (H - 1);
      for (var i = 0; i < W; i++) {
        var u = i / (W - 1), z = m.g * u + m.h * v + 1, X = (m.a * u + m.b * v + m.c) / z, Y = (m.d * u + m.e * v + m.f) / z;
        X = clamp(X, 0, sw - 1.001); Y = clamp(Y, 0, sh - 1.001);
        var x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0, p = (y0 * sw + x0) * 4, o = (j * W + i) * 4;
        for (var c = 0; c < 3; c++) {
          var top = sd[p + c] + (sd[p + 4 + c] - sd[p + c]) * fx, bot = sd[p + sw * 4 + c] + (sd[p + sw * 4 + 4 + c] - sd[p + sw * 4 + c]) * fx;
          od[o + c] = top + (bot - top) * fy;
        }
        od[o + 3] = 255;
      }
    }
    return out;
  }

  /* ── enhance: more pixels, a cleaner and sharper picture ── */
  var sinc = function (x) { if (x === 0) return 1; var p = Math.PI * x; return Math.sin(p) / p; };
  var lanczos = function (x, a) { return x > -a && x < a ? sinc(x) * sinc(x / a) : 0; };
  function kernel(srcLen, dstLen, a) {
    var scale = srcLen / dstLen, fs = Math.max(1, scale), sup = a * fs, out = new Array(dstLen);
    for (var i = 0; i < dstLen; i++) {
      var c = (i + 0.5) * scale - 0.5, s0 = Math.max(0, Math.floor(c - sup + 0.5)), e0 = Math.min(srcLen - 1, Math.floor(c + sup + 0.5)), w = new Float32Array(e0 - s0 + 1), sum = 0, j;
      for (j = s0; j <= e0; j++) { var v = lanczos((j - c) / fs, a); w[j - s0] = v; sum += v; }
      if (sum === 0) { w[Math.min(w.length - 1, Math.max(0, Math.round(c) - s0))] = 1; sum = 1; }
      for (j = 0; j < w.length; j++) w[j] /= sum;
      out[i] = { s: s0, w: w };
    }
    return out;
  }
  function resample(img, nw, nh) {   // Lanczos-3, both directions; horizontal pass first (kept as bytes so a big picture needs little memory)
    nw = Math.max(1, Math.round(nw)); nh = Math.max(1, Math.round(nh));
    if (nw === img.w && nh === img.h) return copy(img);
    var kx = kernel(img.w, nw, 3), ky = kernel(img.h, nh, 3), tmp = new Uint8ClampedArray(nw * img.h * 4), out = mk(nw, nh), sd = img.data, x, y, k, c, o, p, w;
    for (y = 0; y < img.h; y++) {
      for (x = 0; x < nw; x++) {
        var kk = kx[x], r = 0, g = 0, b = 0; p = (y * img.w + kk.s) * 4; w = kk.w;
        for (k = 0; k < w.length; k++, p += 4) { r += sd[p] * w[k]; g += sd[p + 1] * w[k]; b += sd[p + 2] * w[k]; }
        o = (y * nw + x) * 4; tmp[o] = r; tmp[o + 1] = g; tmp[o + 2] = b; tmp[o + 3] = 255;
      }
    }
    var od = out.data;
    for (y = 0; y < nh; y++) {
      var ky0 = ky[y]; w = ky0.w;
      for (x = 0; x < nw; x++) {
        var r2 = 0, g2 = 0, b2 = 0; p = (ky0.s * nw + x) * 4;
        for (k = 0; k < w.length; k++, p += nw * 4) { r2 += tmp[p] * w[k]; g2 += tmp[p + 1] * w[k]; b2 += tmp[p + 2] * w[k]; }
        o = (y * nw + x) * 4; od[o] = r2; od[o + 1] = g2; od[o + 2] = b2; od[o + 3] = 255;
      }
    }
    return out;
  }
  // 3x3 bilateral: a pixel is averaged with the neighbours that look like it (noise and JPEG blocks go, edges and text stay)
  function denoise(img, sigma) {
    sigma = sigma || 12; var lut = new Float32Array(256), i;
    for (i = 0; i < 256; i++) lut[i] = Math.exp(-(i * i) / (2 * sigma * sigma));
    var w = img.w, h = img.h, sd = img.data, out = copy(img), od = out.data, x, y;
    for (y = 1; y < h - 1; y++) for (x = 1; x < w - 1; x++) {
      var c = (y * w + x) * 4, r0 = sd[c], g0 = sd[c + 1], b0 = sd[c + 2], sr = r0, sg = g0, sb = b0, sw = 1;
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        var q = c + (dy * w + dx) * 4, d = ((sd[q] > r0 ? sd[q] - r0 : r0 - sd[q]) + (sd[q + 1] > g0 ? sd[q + 1] - g0 : g0 - sd[q + 1]) + (sd[q + 2] > b0 ? sd[q + 2] - b0 : b0 - sd[q + 2])) / 3 | 0, wt = lut[d];
        sr += sd[q] * wt; sg += sd[q + 1] * wt; sb += sd[q + 2] * wt; sw += wt;
      }
      od[c] = sr / sw; od[c + 1] = sg / sw; od[c + 2] = sb / sw;
    }
    return out;
  }
  // unsharp mask: add back the difference to a blurred copy (three box passes ~ a Gaussian); differences under the threshold are left alone so the grain is not made louder
  function unsharp(img, radius, amount, thr, inPlace) {   // inPlace: the picture itself is changed (no second copy: a big page needs the memory)
    radius = Math.max(1, Math.round(radius || 1)); amount = amount == null ? 1 : amount; thr = thr == null ? 2 : thr;
    var w = img.w, h = img.h, n = w * h, d = img.data, out = inPlace ? img : copy(img), od = out.data, plane = new Uint8Array(n), c, i, p;
    for (c = 0; c < 3; c++) {
      for (i = 0, p = c; i < n; i++, p += 4) plane[i] = d[p];
      var b = boxBlur(boxBlur(boxBlur(plane, w, h, radius), w, h, radius), w, h, radius);
      for (i = 0, p = c; i < n; i++, p += 4) { var diff = d[p] - b[i]; if (diff > thr || diff < -thr) { var v = d[p] + amount * diff; od[p] = v < 0 ? 0 : v > 255 ? 255 : v; } }
    }
    return out;
  }
  var ENH_LEVELS = { 0: 'Off', 1: 'Sharp', 2: 'HD x2', 3: 'Ultra x4' };
  // what level n does to a w x h page: {scale, w, h, denoise, radius, amount}; null = nothing. The scale is cut so the result stays under maxSide px and maxMp megapixels.
  function enhancePlan(w, h, level) {
    level = level | 0; if (level < 1) return null;
    // the limits keep a phone's memory safe (a 16 MP page is 64 MB of pixels and the steps hold two or three copies)
    var want = level === 3 ? 4 : level === 2 ? 2 : 1, maxSide = level === 3 ? 5000 : 4000, maxMp = level === 3 ? 16 : 11;
    var k = Math.min(want, maxSide / Math.max(w, h), Math.sqrt(maxMp * 1e6 / (w * h)));
    if (k < 1.05) k = 1; else k = Math.floor(k * 100) / 100;
    var nw = Math.round(w * k), nh = Math.round(h * k);
    return { scale: k, w: nw, h: nh, denoise: level === 1 ? 10 : level === 2 ? 12 : 14, radius: Math.max(1, Math.round(Math.max(nw, nh) / 2200)), amount: level === 1 ? 0.8 : level === 2 ? 1.0 : 1.3 };
  }
  // all the steps in one go (the app runs them one by one with pauses; the tests and small pictures use this)
  function enhance(img, level) {
    var p = enhancePlan(img.w, img.h, level); if (!p) return img;
    var o = denoise(img, p.denoise);
    if (p.scale > 1) o = resample(o, p.w, p.h);
    return unsharp(o, p.radius, p.amount, 2, true);
  }

  /* ── filters ── */
  function integral(g, w, h) {   // (w+1) x (h+1) sums
    var I = new Float64Array((w + 1) * (h + 1));
    for (var y = 0; y < h; y++) { var row = 0; for (var x = 0; x < w; x++) { row += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
    return I;
  }
  function localMean(I, w, h, x, y, r) {
    var x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(w, x + r + 1), y1 = Math.min(h, y + r + 1), W = w + 1;
    return (I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
  }
  function levels(img, lowPct, highPct) {   // stretch grey levels between two percentiles
    var d = img.data, hist = new Array(256).fill(0), n = img.w * img.h, i, c = 0, lo = 0, hi = 255;
    for (i = 0; i < d.length; i += 4) hist[(d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0]++;
    for (i = 0; i < 256; i++) { c += hist[i]; if (c >= n * lowPct) { lo = i; break; } }
    c = 0; for (i = 255; i >= 0; i--) { c += hist[i]; if (c >= n * (1 - highPct)) { hi = i; break; } }
    if (hi - lo < 16) return img;
    var s = 255 / (hi - lo);
    for (i = 0; i < d.length; i += 4) for (var k = 0; k < 3; k++) d[i + k] = (d[i + k] - lo) * s;
    return img;
  }
  var FILTERS = {
    original: function (img) { return img; },
    gray: function (img) {
      var d = img.data;
      for (var i = 0; i < d.length; i += 4) { var v = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000; d[i] = d[i + 1] = d[i + 2] = v; }
      return levels(img, 0.01, 0.99);
    },
    lighten: function (img) {
      var d = img.data;
      for (var i = 0; i < d.length; i += 4) for (var k = 0; k < 3; k++) d[i + k] = 255 * Math.pow(d[i + k] / 255, 0.7);
      return img;
    },
    // even light: every pixel divided by the paper's own brightness around it (a blurred small copy), so shadows and the lamp's gradient go, the ink and the colours stay
    magic: function (img) {
      var sm = resize(img, 320), w = sm.w, h = sm.h, d = img.data, ch = [], c, i;
      var r = Math.max(5, Math.round(Math.max(w, h) / 18));
      for (c = 0; c < 3; c++) {
        var plane = new Uint8Array(w * h); for (i = 0; i < w * h; i++) plane[i] = sm.data[i * 4 + c];
        ch.push(boxBlur(plane, w, h, r));
      }
      var sx = (w - 1) / Math.max(1, img.w - 1), sy = (h - 1) / Math.max(1, img.h - 1);
      for (var y = 0; y < img.h; y++) {
        var fy = y * sy, y0 = fy | 0, y1 = Math.min(h - 1, y0 + 1), ty = fy - y0;
        for (var x = 0; x < img.w; x++) {
          var fx = x * sx, x0 = fx | 0, x1 = Math.min(w - 1, x0 + 1), tx = fx - x0, o = (y * img.w + x) * 4;
          for (c = 0; c < 3; c++) {
            var b = ch[c], bg = (b[y0 * w + x0] * (1 - tx) + b[y0 * w + x1] * tx) * (1 - ty) + (b[y1 * w + x0] * (1 - tx) + b[y1 * w + x1] * tx) * ty;
            var ratio = d[o + c] / Math.max(bg, 24), v = (ratio - 0.5) / 0.5;   // ink (ratio ~0.2-0.5) -> 0, paper (~1) -> 1
            d[o + c] = 255 * Math.pow(v < 0 ? 0 : v > 1 ? 1 : v, 0.85);
          }
        }
      }
      return img;
    },
    // clean black and white: a pixel is ink when it is darker than the mean of its neighbourhood
    bw: function (img) {
      var w = img.w, h = img.h, g = gray(img), I = integral(g, w, h), r = Math.max(7, Math.round(Math.max(w, h) / 40)), d = img.data;
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
        var m = localMean(I, w, h, x, y, r), v = g[y * w + x] > m * 0.9 - 2 ? 255 : 0, o = (y * w + x) * 4;
        d[o] = d[o + 1] = d[o + 2] = v;
      }
      return img;
    }
  };
  function adjust(img, br, ct) {
    if (!br && !ct) return img;
    var d = img.data, f = (259 * (ct + 255)) / (255 * (259 - ct)), add = br * 2.55;
    for (var i = 0; i < d.length; i += 4) for (var k = 0; k < 3; k++) { var v = f * (d[i + k] - 128) + 128 + add; d[i + k] = v < 0 ? 0 : v > 255 ? 255 : v; }
    return img;
  }
  // o = {mode, br, ct}; the source image is never changed (a copy is returned)
  function filter(img, o) {
    o = o || {};
    var out = copy(img), fn = FILTERS[o.mode || 'original'] || FILTERS.original;
    out = fn(out);
    return adjust(out, +o.br || 0, +o.ct || 0);
  }

  var api = { mk: mk, copy: copy, resize: resize, rotate90: rotate90, gray: gray, boxBlur: boxBlur, otsu: otsu, detect: detect, defaultQuad: defaultQuad, warp: warp, filter: filter, FILTERS: FILTERS, homography: homography,
    resample: resample, denoise: denoise, unsharp: unsharp, enhancePlan: enhancePlan, enhance: enhance, ENH_LEVELS: ENH_LEVELS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ScanEngine = api;
})(typeof window !== 'undefined' ? window : this);
