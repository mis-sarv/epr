/* photo-cam.js (2026-12-19): the live PASSPORT-SIZE photo camera shared by HR & Payroll and the Employee Data app  ->  window.SarvPhotoCam
   - The picture area IS the passport frame (35 x 45 mm = 7 : 9): what is seen in the frame is exactly what is saved, so the photo needs no cropping afterwards.
     A face guide (head oval, eye line, shoulders) and a digital zoom (1x - 3x) make the close-up easy to judge.
   - After the shot a REVIEW screen has Brightness, Contrast and Levels (shadows / midtones / highlights), Auto and Reset; Retake or Use photo.
   - SarvPhotoCam.open({title, facing})  -> Promise<dataUrl | null>   (null = cancelled; rejects when no camera can be opened)
     SarvPhotoCam.adjust(src, {title})   -> Promise<dataUrl | null>   (the same review screen for a photo that already exists: a data URL or a link)
     SarvPhotoCam.apply(canvas, p)       -> the same maths on a canvas (p = {b, c, lo, mid, hi}), used by the tests
   - Output: JPEG, at most 1600 px high (about 1244 x 1600), quality 0.9. */
(function () {
  'use strict';
  if (window.SarvPhotoCam) return;
  var RW = 7, RH = 9, MAXH = 1600, PREVH = 560;
  var CSS = '.spc{position:fixed;inset:0;z-index:9000;background:#000;color:#fff;display:flex;flex-direction:column;font-family:-apple-system,"SF Pro Text","Segoe UI",Roboto,Helvetica,Arial,sans-serif}'
    + '.spc *{box-sizing:border-box}.spc-top{display:flex;align-items:center;gap:10px;padding:10px 14px;padding-top:max(10px,env(safe-area-inset-top))}'
    + '.spc-top b{flex:1;font-size:17px}.spc-x{border:0;background:rgba(255,255,255,.16);color:#fff;width:40px;height:40px;border-radius:20px;font-size:20px;cursor:pointer}'
    + '.spc-mid{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:4px 14px;overflow:auto}'
    + '.spc-stage{position:relative;aspect-ratio:7/9;height:100%;max-height:100%;max-width:100%;background:#111;border-radius:10px;overflow:hidden;box-shadow:0 0 0 2px rgba(255,255,255,.55)}'
    + '.spc-stage video,.spc-stage canvas.spc-pic{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;background:#000}'
    + '.spc-stage video{transform-origin:50% 50%}'
    + '.spc-guide{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}'
    + '.spc-hint{position:absolute;left:8px;right:8px;bottom:8px;text-align:center;font-size:12.5px;font-weight:600;text-shadow:0 1px 3px #000;pointer-events:none}'
    + '.spc-bot{padding:10px 14px;padding-bottom:max(14px,env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:10px;background:#0b0b0d}'
    + '.spc-row{display:flex;align-items:center;gap:10px}.spc-row label{width:92px;font-size:13px;color:#cbd5e1;font-weight:600;flex:none}'
    + '.spc-row input[type=range]{flex:1;min-width:0;height:30px;accent-color:#0a84ff}.spc-row output{width:42px;text-align:right;font-size:12.5px;color:#94a3b8;font-variant-numeric:tabular-nums;flex:none}'
    + '.spc-btns{display:flex;gap:10px;justify-content:center;align-items:center}'
    + '.spc-b{border:0;border-radius:14px;padding:13px 18px;font-size:16px;font-weight:700;cursor:pointer;background:rgba(255,255,255,.16);color:#fff;min-height:48px}'
    + '.spc-b.pri{background:#0a84ff;flex:1}.spc-b.go{background:#30d158;color:#04210d;flex:1}.spc-b.sm{padding:9px 14px;min-height:40px;font-size:14px}'
    + '.spc-shot{width:72px;height:72px;border-radius:36px;border:4px solid #fff;background:#ff453a;cursor:pointer;flex:none}'
    + '.spc-shot:active{transform:scale(.94)}'
    + '.spc-adj{display:grid;grid-template-columns:1fr;gap:2px;max-height:34vh;overflow:auto}'
    + '@media (min-width:760px){.spc-adj{grid-template-columns:1fr 1fr;column-gap:22px}.spc-bot{max-width:760px;width:100%;margin:0 auto;border-radius:16px 16px 0 0}}';
  function css() { if (document.getElementById('spcCss')) return; var s = document.createElement('style'); s.id = 'spcCss'; s.textContent = CSS; document.head.appendChild(s); }
  function el(h) { var d = document.createElement('div'); d.innerHTML = h; return d.firstChild; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* the picture maths: levels (black point, midtones, white point), then contrast and brightness; one 256-step table per run */
  function lut(p) {
    var lo = clamp(+p.lo || 0, 0, 250), hi = clamp(p.hi == null ? 255 : +p.hi, lo + 4, 255), g = Math.pow(2, clamp(+p.mid || 0, -100, 100) / 100);
    var c = 1 + clamp(+p.c || 0, -100, 100) / 100, b = clamp(+p.b || 0, -100, 100) * 1.0, t = new Uint8ClampedArray(256);
    for (var i = 0; i < 256; i++) {
      var v = clamp((i - lo) / (hi - lo), 0, 1);
      v = Math.pow(v, 1 / g) * 255;
      v = (v - 128) * c + 128 + b;
      t[i] = v;
    }
    return t;
  }
  function apply(cv, p) {
    var g = cv.getContext('2d'), d = g.getImageData(0, 0, cv.width, cv.height), a = d.data, t = lut(p);
    for (var i = 0; i < a.length; i += 4) { a[i] = t[a[i]]; a[i + 1] = t[a[i + 1]]; a[i + 2] = t[a[i + 2]]; }
    g.putImageData(d, 0, 0); return cv;
  }
  /* Auto: stretch the histogram between its 1st and 99th percentile and pull the average to a pleasant mid grey */
  function autoLevels(cv) {
    var d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, h = new Array(256), n = 0, sum = 0, i;
    for (i = 0; i < 256; i++) h[i] = 0;
    for (i = 0; i < d.length; i += 4) { var y = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]); h[y]++; n++; sum += y; }
    var acc = 0, lo = 0, hi = 255;
    for (i = 0; i < 256; i++) { acc += h[i]; if (acc >= n * 0.01) { lo = i; break; } }
    acc = 0; for (i = 255; i >= 0; i--) { acc += h[i]; if (acc >= n * 0.01) { hi = i; break; } }
    lo = clamp(lo, 0, 80); hi = clamp(hi, 175, 255);
    var m = clamp((sum / n - lo) / (hi - lo), 0.05, 0.95), gm = Math.log(m) / Math.log(0.5);   // the average lands on mid grey
    gm = clamp(gm, 0.6, 1.8);
    return { b: 0, c: 8, lo: lo, hi: hi, mid: Math.round(100 * Math.log(gm) / Math.log(2)) };
  }
  function toCanvas(src) {
    return new Promise(function (res, rej) {
      var im = new Image(); im.crossOrigin = 'anonymous';
      im.onload = function () { var k = Math.min(1, MAXH / Math.max(im.naturalHeight, 1)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k)); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); res(c); };
      im.onerror = function () { rej(new Error('The photo could not be read')); }; im.src = src;
    });
  }
  function small(cv) { var k = Math.min(1, PREVH / cv.height), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(cv.width * k)); c.height = Math.max(1, Math.round(cv.height * k)); c.getContext('2d').drawImage(cv, 0, 0, c.width, c.height); return c; }

  var GUIDE = '<svg class="spc-guide" viewBox="0 0 70 90" preserveAspectRatio="none"><g fill="none" stroke="#fff" stroke-opacity=".85" stroke-width=".5">'
    + '<ellipse cx="35" cy="37" rx="15.5" ry="20" stroke-dasharray="2 1.6"/><line x1="12" y1="30.5" x2="58" y2="30.5" stroke="#ffd60a" stroke-opacity=".9" stroke-dasharray="1.5 1.5"/>'
    + '<path d="M6 90Q8 68 24 63Q35 70 46 63Q62 68 64 90" stroke-dasharray="2 1.6"/></g>'
    + '<g fill="none" stroke="#fff" stroke-width="1.2"><path d="M1 8V1H8M62 1H69V8M69 82V89H62M8 89H1V82"/></g></svg>';

  function run(opts, src) {
    css(); opts = opts || {};
    return new Promise(function (resolve, reject) {
      var stream = null, facing = opts.facing || 'environment', zoom = 1, base = null, prev = null, P = { b: 0, c: 0, lo: 0, hi: 255, mid: 0 }, done = false, vid = null;
      var ov = el('<div class="spc" role="dialog" aria-modal="true"><div class="spc-top"><b></b><button type="button" class="spc-x" aria-label="Close">&#10005;</button></div><div class="spc-mid"><div class="spc-stage"></div></div><div class="spc-bot"></div></div>');
      var stage = ov.querySelector('.spc-stage'), bot = ov.querySelector('.spc-bot'); ov.querySelector('b').textContent = opts.title || 'Passport photo';
      document.body.appendChild(ov);
      function stop() { try { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { } stream = null; }
      function end(v) { if (done) return; done = true; stop(); document.removeEventListener('keydown', onKey, true); ov.remove(); resolve(v); }
      function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); end(null); } }
      document.addEventListener('keydown', onKey, true);
      ov.querySelector('.spc-x').onclick = function () { end(null); };

      async function startCam() {
        stop();
        var tries = [{ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false }, { video: true, audio: false }];
        for (var i = 0; i < tries.length && !stream; i++) { try { stream = await navigator.mediaDevices.getUserMedia(tries[i]); } catch (e) { if (i === tries.length - 1) throw e; } }
        if (!vid) { vid = document.createElement('video'); vid.setAttribute('playsinline', ''); vid.muted = true; vid.autoplay = true; stage.insertBefore(vid, stage.firstChild); }
        vid.srcObject = stream; try { await vid.play(); } catch (e) { }
        vid.style.transform = 'scale(' + zoom + ')';
      }
      function camScreen() {
        stage.innerHTML = GUIDE + '<div class="spc-hint">Face should fill the frame · eyes on the yellow line</div>'; vid = null; zoom = 1;
        bot.innerHTML = '<div class="spc-row"><label>Zoom (close up)</label><input type="range" id="spcZ" min="1" max="3" step="0.05" value="1"><output id="spcZo">1.0x</output></div>'
          + '<div class="spc-btns"><button type="button" class="spc-b sm" id="spcFlip">&#8635; Flip camera</button><button type="button" class="spc-shot" id="spcShot" aria-label="Take the photo"></button><button type="button" class="spc-b sm" id="spcCan">Cancel</button></div>';
        bot.querySelector('#spcCan').onclick = function () { end(null); };
        bot.querySelector('#spcFlip').onclick = async function () { facing = facing === 'user' ? 'environment' : 'user'; try { await startCam(); } catch (e) { } };
        bot.querySelector('#spcZ').oninput = function (e) { zoom = +e.target.value; bot.querySelector('#spcZo').textContent = zoom.toFixed(1) + 'x'; if (vid) vid.style.transform = 'scale(' + zoom + ')'; };
        bot.querySelector('#spcShot').onclick = shoot;
        return startCam();
      }
      function shoot() {
        if (!vid || !vid.videoWidth) return;
        var vw = vid.videoWidth, vh = vid.videoHeight, a = RW / RH, cw, ch;
        if (vw / vh > a) { ch = vh; cw = vh * a; } else { cw = vw; ch = vw / a; }
        cw /= zoom; ch /= zoom;                                     // the digital zoom keeps the centre
        var sx = (vw - cw) / 2, sy = (vh - ch) / 2, k = Math.min(1, MAXH / ch), c = document.createElement('canvas');
        c.width = Math.round(cw * k); c.height = Math.round(ch * k);
        c.getContext('2d').drawImage(vid, sx, sy, cw, ch, 0, 0, c.width, c.height);
        stop(); vid = null; review(c, true);
      }
      var ROWS = [['b', 'Brightness', -100, 100, 1], ['c', 'Contrast', -100, 100, 1], ['lo', 'Shadows (black)', 0, 120, 1], ['mid', 'Midtones', -100, 100, 1], ['hi', 'Highlights (white)', 140, 255, 1]];
      function review(cv, canRetake) {
        base = cv; prev = small(cv); P = { b: 0, c: 0, lo: 0, hi: 255, mid: 0 };
        stage.innerHTML = '<canvas class="spc-pic"></canvas><div class="spc-hint" style="opacity:.0"></div>';
        var pic = stage.querySelector('canvas'); pic.width = prev.width; pic.height = prev.height;
        function paint() { var c = document.createElement('canvas'); c.width = prev.width; c.height = prev.height; c.getContext('2d').drawImage(prev, 0, 0); apply(c, P); pic.getContext('2d').drawImage(c, 0, 0); }
        function sync() { ROWS.forEach(function (r) { var i = bot.querySelector('#spc_' + r[0]); if (i) { i.value = P[r[0]]; bot.querySelector('#spco_' + r[0]).textContent = P[r[0]]; } }); }
        bot.innerHTML = '<div class="spc-adj">' + ROWS.map(function (r) { return '<div class="spc-row"><label>' + r[1] + '</label><input type="range" id="spc_' + r[0] + '" min="' + r[2] + '" max="' + r[3] + '" step="' + r[4] + '" value="' + P[r[0]] + '"><output id="spco_' + r[0] + '">' + P[r[0]] + '</output></div>'; }).join('') + '</div>'
          + '<div class="spc-btns"><button type="button" class="spc-b sm" id="spcAuto">&#10024; Auto</button><button type="button" class="spc-b sm" id="spcReset">Reset</button>'
          + (canRetake ? '<button type="button" class="spc-b sm" id="spcRe">&#8635; Retake</button>' : '<button type="button" class="spc-b sm" id="spcCan2">Cancel</button>') + '<button type="button" class="spc-b go" id="spcUse">Use photo</button></div>';
        ROWS.forEach(function (r) { bot.querySelector('#spc_' + r[0]).oninput = function (e) { P[r[0]] = +e.target.value; bot.querySelector('#spco_' + r[0]).textContent = P[r[0]]; paint(); }; });
        bot.querySelector('#spcAuto').onclick = function () { P = autoLevels(prev); sync(); paint(); };
        bot.querySelector('#spcReset').onclick = function () { P = { b: 0, c: 0, lo: 0, hi: 255, mid: 0 }; sync(); paint(); };
        if (canRetake) bot.querySelector('#spcRe').onclick = function () { camScreen().catch(fail); }; else bot.querySelector('#spcCan2').onclick = function () { end(null); };
        bot.querySelector('#spcUse').onclick = function () {
          var f = document.createElement('canvas'); f.width = base.width; f.height = base.height; f.getContext('2d').drawImage(base, 0, 0);
          if (P.b || P.c || P.lo || P.mid || P.hi < 255) apply(f, P);
          end(f.toDataURL('image/jpeg', 0.9));
        };
        paint();
      }
      function fail(e) { if (done) return; done = true; stop(); document.removeEventListener('keydown', onKey, true); ov.remove(); reject(e); }
      if (src) { toCanvas(src).then(function (c) { review(c, false); }).catch(fail); }
      else {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { fail(new Error('This browser has no camera access (https is needed)')); return; }
        camScreen().catch(fail);
      }
    });
  }
  window.SarvPhotoCam = {
    open: function (o) { return run(o, null); },
    adjust: function (src, o) { return run(Object.assign({ title: 'Adjust photo' }, o || {}), src); },
    apply: apply, autoLevels: autoLevels, lut: lut, RATIO: [RW, RH]
  };
})();
