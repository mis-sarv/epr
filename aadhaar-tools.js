/* aadhaar-tools.js (2026-12-20): Aadhaar number check + Aadhaar QR reading, shared by Employee Data and HR & Payroll  ->  window.AadhaarTools
   1. Number: 12 digits, first digit 2-9, and the Verhoeff checksum (the last digit of a real Aadhaar is its check digit), so a mistyped digit is caught at once.
        AadhaarTools.check('234512341239') -> {ok:true} | {ok:false, error:'...'}      AadhaarTools.verhoeff(str)  AadhaarTools.checkDigit(str)
   2. QR: AadhaarTools.scan() opens the camera (BarcodeDetector, else jsQR from cdnjs) or a photo of the QR and gives back the QR text.
        AadhaarTools.parse(text) understands
          - the SECURE QR (a very long decimal number = big-endian bytes of a gzip file; the text fields are separated by byte 255, the last 256 bytes are
            UIDAI's RSA signature over everything before them; versions V2+ carry no photo hash but the last 4 digits of the mobile)  -> kind 'SECURE'
          - the OLD QR (an XML text with uid, name, gender, yob / dob, address attributes; it has the full number but NO signature) -> kind 'XML'
        AadhaarTools.verify(parsed, certs) checks the signature with the UIDAI certificate(s) the Admin loaded (certs = [{name, der: base64}]):
          {state:'VALID'|'INVALID'|'NO_CERT'|'UNSIGNED'|'ERROR', by, text}
        A Secure QR holds only the LAST 4 digits of the Aadhaar number (reference id), never the whole number: the number is still typed and its last 4 digits are matched.
   3. Certificates: AadhaarTools.certFromFile(arrayBuffer) -> {name?, der (base64), notBefore, notAfter} from a .cer / .crt (DER) or .pem file; nothing else of the file is kept. */
(function () {
  'use strict';
  if (window.AadhaarTools) return;

  /* ── 1. Verhoeff ─────────────────────────────────────────────────────── */
  var D = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6], [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
    [5, 9, 8, 7, 6, 0, 4, 3, 2, 1], [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4], [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]];
  var P = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2], [8, 9, 1, 6, 0, 4, 3, 5, 2, 7], [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
    [4, 2, 8, 6, 5, 7, 3, 9, 0, 1], [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]];
  var INV = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9];
  function digits(s) { return String(s == null ? '' : s).replace(/[\s-]/g, ''); }
  function verhoeff(s) {                       // true when the whole string (check digit included) is valid
    s = digits(s); if (!/^\d+$/.test(s)) return false;
    var c = 0, a = s.split('').reverse();
    for (var i = 0; i < a.length; i++) c = D[c][P[i % 8][+a[i]]];
    return c === 0;
  }
  function checkDigit(s) {                     // the digit to add at the end of s
    s = digits(s); var c = 0, a = s.split('').reverse();
    for (var i = 0; i < a.length; i++) c = D[c][P[(i + 1) % 8][+a[i]]];
    return INV[c];
  }
  function check(n) {
    var s = digits(n);
    if (!/^\d{12}$/.test(s)) return { ok: false, error: 'Aadhaar must be exactly 12 digits.' };
    if (/^[01]/.test(s)) return { ok: false, error: 'An Aadhaar number never starts with 0 or 1.' };
    if (!verhoeff(s)) return { ok: false, error: 'This Aadhaar number is not valid (the check digit does not match): look at every digit again.' };
    return { ok: true };
  }

  /* ── 2. reading the QR ───────────────────────────────────────────────── */
  function toBytesFromDecimal(text) {
    var n = BigInt(text), hex = n.toString(16); if (hex.length % 2) hex = '0' + hex;
    var u = new Uint8Array(hex.length / 2); for (var i = 0; i < u.length; i++) u[i] = parseInt(hex.substr(i * 2, 2), 16);
    return u;
  }
  var PAKO = 'https://cdnjs.cloudflare.com/ajax/libs/pako/2.1.0/pako.min.js';
  function loadScript(src, test) {
    if (test()) return Promise.resolve();
    return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error('A needed library could not be loaded (internet needed the first time)')); }; document.head.appendChild(s); });
  }
  async function gunzip(u8) {
    if (typeof DecompressionStream === 'function') {
      try { var r = new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))); return new Uint8Array(await r.arrayBuffer()); } catch (e) { /* fall through to pako */ }
    }
    await loadScript(PAKO, function () { return !!window.pako; });
    return window.pako.ungzip(u8);
  }
  var F_STD = ['email_mobile', 'ref', 'name', 'dob', 'gender', 'careof', 'district', 'landmark', 'house', 'location', 'pincode', 'postoffice', 'state', 'street', 'subdistrict', 'vtc'];
  function text(u8) { try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch (e) { var s = ''; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return s; } }
  function isoDate(s) { s = String(s || '').trim(); var m = s.match(/^(\d{2})[-\/](\d{2})[-\/](\d{4})$/); if (m) return m[3] + '-' + m[2] + '-' + m[1]; m = s.match(/^(\d{4})[-\/](\d{2})[-\/](\d{2})$/); if (m) return s.replace(/\//g, '-'); return ''; }
  var GENDER = { M: 'MALE', F: 'FEMALE', T: 'OTHER' };
  function build(o) {
    var up = function (v) { return String(v || '').trim().toUpperCase(); };
    var parts = [o.careof, o.house, o.street, o.landmark, o.location, o.vtc, o.subdistrict, o.district, o.postoffice].map(function (v) { return String(v || '').trim(); }).filter(Boolean);
    var seen = {}; parts = parts.filter(function (v) { var k = v.toUpperCase(); if (seen[k]) return false; seen[k] = 1; return true; });
    var addr = parts.join(', ') + (o.state ? ', ' + String(o.state).trim() : '') + (o.pincode ? ' - ' + String(o.pincode).trim() : '');
    return { name: up(o.name), dob: o.dob || '', yob: o.yob || '', gender: GENDER[String(o.gender || '').trim().toUpperCase().charAt(0)] || '', address: up(addr), state: up(o.state), pincode: String(o.pincode || '').trim(), city: up(o.vtc || o.location || o.district), district: up(o.district) };
  }
  async function parse(txt) {
    txt = String(txt || '').trim();
    if (/^</.test(txt)) {                                              // the OLD QR: an XML text
      var doc = new DOMParser().parseFromString(txt, 'text/xml'), el = doc.documentElement;
      if (!el || el.nodeName === 'parsererror' || !el.getAttribute || !el.getAttribute('uid')) throw new Error('This QR is not an Aadhaar QR.');
      var g = function (k) { return el.getAttribute(k) || ''; };
      var r = build({ name: g('name'), gender: g('gender'), dob: isoDate(g('dob')), yob: g('yob'), careof: g('co'), house: g('house'), street: g('street'), landmark: g('lm'), location: g('loc'), vtc: g('vtc'), postoffice: g('po'), district: g('dist'), subdistrict: g('subdist'), state: g('state'), pincode: g('pc') });
      r.kind = 'XML'; r.aadhaar = digits(g('uid')); r.last4 = r.aadhaar.slice(-4); r.signed = null; r.sig = null; return r;
    }
    if (!/^\d{500,}$/.test(txt)) throw new Error('This QR is not an Aadhaar Secure QR (it should be a long number).');
    var raw = await gunzip(toBytesFromDecimal(txt)), ver = '';
    if (raw.length > 300 && raw[0] === 86 && raw[1] >= 48 && raw[1] <= 57) ver = 'V';
    var names = ver ? ['version'].concat(F_STD, ['last4mobile']) : F_STD.slice(), cuts = [-1], i;
    for (i = 0; i < raw.length && cuts.length <= names.length; i++) if (raw[i] === 255) cuts.push(i);
    if (cuts.length <= names.length) throw new Error('The Aadhaar QR could not be read (it looks damaged).');
    var f = {}; names.forEach(function (n, k) { f[n] = text(raw.subarray(cuts[k] + 1, cuts[k + 1])).trim(); });
    if (raw.length < 300) throw new Error('The Aadhaar QR could not be read (too short).');
    var out = build({ name: f.name, gender: f.gender, dob: isoDate(f.dob), careof: f.careof, house: f.house, street: f.street, landmark: f.landmark, location: f.location, vtc: f.vtc, postoffice: f.postoffice, district: f.district, subdistrict: f.subdistrict, state: f.state, pincode: f.pincode });
    out.kind = 'SECURE'; out.version = f.version || ''; out.ref = f.ref || ''; out.last4 = String(f.ref || '').slice(0, 4); out.last4mobile = f.last4mobile || '';
    out.hasMobile = f.email_mobile === '2' || f.email_mobile === '3'; out.signed = raw.subarray(0, raw.length - 256); out.sig = raw.subarray(raw.length - 256);
    if (!/^\d{4}$/.test(out.last4)) throw new Error('This QR is not a valid Aadhaar Secure QR.');
    return out;
  }
  /* does the typed mobile match the card (a V2+ QR carries its last 4 digits)? true / false / null = the QR does not say */
  function mobileMatches(p, mobile) {
    mobile = digits(mobile); if (!p || p.kind !== 'SECURE' || !/^\d{4}$/.test(p.last4mobile || '')) return null; if (mobile.length < 4) return null;
    return mobile.slice(-4) === p.last4mobile;
  }

  /* ── 3. certificates and the signature ───────────────────────────────── */
  function b64ToBytes(b) { var s = atob(String(b).replace(/\s+/g, '')), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  function bytesToB64(u) { var s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
  function tlv(b, p) {
    var tag = b[p], l = b[p + 1], o = p + 2;
    if (l & 0x80) { var n = l & 0x7f; l = 0; for (var i = 0; i < n; i++) l = l * 256 + b[o + i]; o += n; }
    return { tag: tag, hs: p, s: o, e: o + l };
  }
  function derTime(b, t) {
    var s = ''; for (var i = t.s; i < t.e; i++) s += String.fromCharCode(b[i]);
    var m = t.tag === 0x18 ? s.match(/^(\d{4})(\d{2})(\d{2})/) : s.match(/^(\d{2})(\d{2})(\d{2})/); if (!m) return '';
    var y = t.tag === 0x18 ? m[1] : (+m[1] >= 50 ? '19' : '20') + m[1]; return y + '-' + m[2] + '-' + m[3];
  }
  function certParts(der) {
    var c = tlv(der, 0); if (c.tag !== 0x30) throw new Error('This file is not a certificate.');
    var tbs = tlv(der, c.s), p = tbs.s, t = tlv(der, p);
    if (t.tag === 0xA0) { p = t.e; t = tlv(der, p); }            // version
    p = t.e; t = tlv(der, p); p = t.e;                           // serial, signature algorithm
    t = tlv(der, p); p = t.e;                                    // issuer
    var val = tlv(der, p); p = val.e;                            // validity
    t = tlv(der, p); p = t.e;                                    // subject
    var spki = tlv(der, p), a = tlv(der, val.s), b = tlv(der, a.e);
    return { spki: der.subarray(spki.hs, spki.e), notBefore: derTime(der, a), notAfter: derTime(der, b) };
  }
  function certFromFile(ab) {
    var u = new Uint8Array(ab), der = u, head = '';
    for (var i = 0; i < Math.min(u.length, 40); i++) head += String.fromCharCode(u[i]);
    if (/-----BEGIN/.test(head)) {
      var s = ''; for (var k = 0; k < u.length; k++) s += String.fromCharCode(u[k]);
      var m = s.match(/-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/); if (!m) throw new Error('No certificate found in this file.');
      der = b64ToBytes(m[1]);
    }
    var cp = certParts(der);
    return { der: bytesToB64(der), notBefore: cp.notBefore, notAfter: cp.notAfter };
  }
  async function verify(p, certs) {
    try {
      if (!p || p.kind === 'XML') return { state: 'UNSIGNED', text: 'This is the older Aadhaar QR: it has no UIDAI signature, so it cannot be verified.' };
      if (!certs || !certs.length) return { state: 'NO_CERT', text: 'The UIDAI certificate is not loaded yet (Admin: Employee Data › Aadhaar QR certificate), so the signature could not be checked.' };
      if (!window.crypto || !crypto.subtle) return { state: 'ERROR', text: 'This browser cannot check signatures (https is needed).' };
      for (var i = 0; i < certs.length; i++) {
        try {
          var cp = certParts(b64ToBytes(certs[i].der));
          var key = await crypto.subtle.importKey('spki', cp.spki, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
          if (await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, p.sig, p.signed)) return { state: 'VALID', by: certs[i].name || ('certificate ' + (i + 1)), text: 'UIDAI digital signature is valid: this QR was issued by UIDAI and not changed.' };
        } catch (e) { /* the next certificate */ }
      }
      return { state: 'INVALID', text: 'The signature does NOT match any loaded UIDAI certificate. Either the card is not genuine / was changed, or UIDAI\'s newer certificate has to be loaded (Admin).' };
    } catch (e) { return { state: 'ERROR', text: 'The signature could not be checked: ' + (e.message || e) }; }
  }

  /* ── 4. the scanner (camera, or a photo of the QR) ───────────────────── */
  var CSS = '.aqr{position:fixed;inset:0;z-index:9100;background:#000;color:#fff;display:flex;flex-direction:column;font-family:-apple-system,"SF Pro Text","Segoe UI",Roboto,Helvetica,Arial,sans-serif}'
    + '.aqr *{box-sizing:border-box}.aqr-top{display:flex;align-items:center;gap:10px;padding:10px 14px;padding-top:max(10px,env(safe-area-inset-top))}.aqr-top b{flex:1;font-size:17px}'
    + '.aqr-x{border:0;background:rgba(255,255,255,.16);color:#fff;width:40px;height:40px;border-radius:20px;font-size:20px;cursor:pointer}'
    + '.aqr-mid{flex:1;min-height:0;position:relative;display:flex;align-items:center;justify-content:center;overflow:hidden}.aqr-mid video{width:100%;height:100%;object-fit:cover}'
    + '.aqr-box{position:absolute;width:min(78vw,78vh,420px);aspect-ratio:1;border:3px solid #30d158;border-radius:16px;box-shadow:0 0 0 100vmax rgba(0,0,0,.45);pointer-events:none}'
    + '.aqr-bot{padding:12px 14px;padding-bottom:max(14px,env(safe-area-inset-bottom));text-align:center;background:#0b0b0d;display:flex;flex-direction:column;gap:10px;align-items:center}'
    + '.aqr-msg{font-size:14px;color:#cbd5e1;min-height:20px}.aqr-b{border:0;border-radius:14px;padding:12px 18px;font-size:16px;font-weight:700;cursor:pointer;background:rgba(255,255,255,.16);color:#fff;min-height:46px}';
  var JSQR = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js';
  function okText(t) { return /^\d{500,}$/.test(t) || /^<.*uid=/s.test(t); }
  async function readerFor() {
    if ('BarcodeDetector' in window) { try { var bd = new window.BarcodeDetector({ formats: ['qr_code'] }); await bd.detect(document.createElement('canvas')); return async function (src) { var r = await bd.detect(src); for (var i = 0; i < r.length; i++) if (r[i].rawValue) return r[i].rawValue; return ''; }; } catch (e) { /* jsQR */ } }
    await loadScript(JSQR, function () { return !!window.jsQR; });
    var cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
    return async function (src) {
      var w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height; if (!w || !h) return '';
      var k = Math.min(1, 1600 / Math.max(w, h)); cv.width = Math.round(w * k); cv.height = Math.round(h * k); g.drawImage(src, 0, 0, cv.width, cv.height);
      var d = g.getImageData(0, 0, cv.width, cv.height), r = window.jsQR(d.data, d.width, d.height, { inversionAttempts: 'attemptBoth' }); return r && r.data ? r.data : '';
    };
  }
  function scan(opts) {
    opts = opts || {};
    return new Promise(function (resolve, reject) {
      if (!document.getElementById('aqrCss')) { var st = document.createElement('style'); st.id = 'aqrCss'; st.textContent = CSS; document.head.appendChild(st); }
      var ov = document.createElement('div'); ov.className = 'aqr'; ov.setAttribute('role', 'dialog');
      ov.innerHTML = '<div class="aqr-top"><b></b><button type="button" class="aqr-x" aria-label="Close">&#10005;</button></div><div class="aqr-mid"><div class="aqr-box"></div></div>'
        + '<div class="aqr-bot"><div class="aqr-msg">Starting the camera...</div><div><button type="button" class="aqr-b" id="aqrPic">Pick a photo of the QR</button></div></div><input type="file" accept="image/*" style="display:none" data-native>';
      ov.querySelector('b').textContent = opts.title || 'Scan the Aadhaar QR';
      document.body.appendChild(ov);
      var stream = null, vid = null, done = false, timer = 0, read = null, msg = ov.querySelector('.aqr-msg'), file = ov.querySelector('input[type=file]');
      function stop() { clearTimeout(timer); try { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { } stream = null; }
      function end(v) { if (done) return; done = true; stop(); document.removeEventListener('keydown', onKey, true); ov.remove(); resolve(v); }
      function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); end(null); } }
      document.addEventListener('keydown', onKey, true);
      ov.querySelector('.aqr-x').onclick = function () { end(null); };
      ov.querySelector('#aqrPic').onclick = function () { file.click(); };
      file.onchange = async function () {
        var f = file.files && file.files[0]; if (!f) return; msg.textContent = 'Reading the photo...';
        try {
          read = read || await readerFor(); var url = URL.createObjectURL(f), im = new Image();
          await new Promise(function (ok, no) { im.onload = ok; im.onerror = no; im.src = url; });
          var t = await read(im); URL.revokeObjectURL(url);
          if (t && okText(t)) return end(t);
          msg.textContent = t ? 'That QR is not an Aadhaar QR.' : 'No QR could be read from that photo. Try a sharper, closer photo of only the QR.';
        } catch (e) { msg.textContent = 'The photo could not be read.'; }
        file.value = '';
      };
      function fail(e) { if (done) return; done = true; stop(); document.removeEventListener('keydown', onKey, true); ov.remove(); reject(e); }
      (async function () {
        try {
          read = await readerFor();
          if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg.textContent = 'No camera here: pick a photo of the QR instead.'; return; }
          try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }); }
          catch (e) { try { stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }); } catch (e2) { msg.textContent = 'The camera could not be opened: pick a photo of the QR instead.'; return; } }
          vid = document.createElement('video'); vid.setAttribute('playsinline', ''); vid.muted = true; vid.autoplay = true; ov.querySelector('.aqr-mid').insertBefore(vid, ov.querySelector('.aqr-box')); vid.srcObject = stream; try { await vid.play(); } catch (e) { }
          msg.textContent = 'Hold the Aadhaar QR inside the square and keep it steady.';
          var tick = async function () {
            if (done) return;
            try { var t = await read(vid); if (t) { if (okText(t)) return end(t); msg.textContent = 'That QR is not an Aadhaar QR.'; } } catch (e) { }
            timer = setTimeout(tick, 220);
          };
          tick();
        } catch (e) { msg.textContent = (e && e.message) || 'The scanner could not start.'; }
      })();
    });
  }

  window.AadhaarTools = { check: check, verhoeff: verhoeff, checkDigit: checkDigit, digits: digits, parse: parse, verify: verify, mobileMatches: mobileMatches, certFromFile: certFromFile, scan: scan, _certParts: certParts, _b64: b64ToBytes };
})();
