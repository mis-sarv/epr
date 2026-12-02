/* Browser notifications for the pending-approval reminders (sql/REMINDERS_BEHALF_MIGRATION.sql). Loaded by
   launcher.html. The APK has its own push (push-register.js), so this does nothing there, and it needs https.
   The user taps "Chalu karein" once; the subscription is saved against the logged-in user (web_push_save). The same
   service worker and key as the Complaint App (sw.js), so one browser has one subscription for both. */
(function () {
  'use strict';
  if (window.top !== window) return;
  try { if (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) return; } catch (e) { }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost') return;

  var VAPID = 'BHpS4eQ196F4NO3sremWwvIMtvcUmiGzu4YEOOTok4GTnBJANLoswIoT8dAHhsx6xyxX1BeHgHJmM63rmPn_mFA';   // public key
  var K_TOKEN = 'sarv_sso_token', K_LATER = 'sarv_webpush_later', saved = '', busy = false;
  function token() { try { return localStorage.getItem(K_TOKEN) || ''; } catch (e) { return ''; } }
  function client() { try { return SB; } catch (e) { return null; } }   // launcher.html's supabase client
  function keyBytes(s) {
    var p = '='.repeat((4 - s.length % 4) % 4), raw = atob((s + p).replace(/-/g, '+').replace(/_/g, '/'));
    var a = new Uint8Array(raw.length); for (var i = 0; i < raw.length; i++) a[i] = raw.charCodeAt(i); return a;
  }

  async function subscribe() {
    var sb = client(), tok = token();
    if (!sb || !tok || busy) return;
    busy = true;
    try {
      await navigator.serviceWorker.register(new URL('sw.js', location.href).href, { scope: './' });
      var reg = await navigator.serviceWorker.ready;
      var sub = await reg.pushManager.getSubscription() ||
        await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID) });
      var j = sub.toJSON();
      var r = await sb.rpc('web_push_save', { p_token: tok, p_endpoint: j.endpoint, p_p256dh: (j.keys || {}).p256dh || '', p_auth: (j.keys || {}).auth || '' });
      if (!r.error && r.data && r.data.success) saved = tok;
      else console.warn('[SARV] notification subscription not saved:', (r.error && r.error.message) || (r.data && r.data.error));
    } catch (e) { console.warn('[SARV] notification subscription failed:', e && e.message); }
    busy = false;
  }

  function bar() {
    if (document.getElementById('wpBar')) return;
    try { if (Date.now() - Number(localStorage.getItem(K_LATER) || 0) < 3 * 86400000) return; } catch (e) { }
    var d = document.createElement('div');
    d.id = 'wpBar';
    d.setAttribute('role', 'region');
    d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:9000;max-width:520px;margin:0 auto;background:#0f172a;color:#fff;border:1px solid #334155;border-radius:14px;padding:12px 14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:13px;box-shadow:0 8px 28px rgba(0,0,0,.35)';
    d.innerHTML = '<span style="flex:1 1 200px">Pending approval ka reminder is phone / PC par chahiye?</span>'
      + '<button type="button" data-later style="background:transparent;color:#cbd5e1;border:0;padding:8px;cursor:pointer;font-weight:700">Baad me</button>'
      + '<button type="button" data-on style="background:#2dd4bf;color:#042f2e;border:0;border-radius:10px;padding:9px 14px;cursor:pointer;font-weight:800">Chalu karein</button>';
    d.querySelector('[data-later]').onclick = function () { try { localStorage.setItem(K_LATER, String(Date.now())); } catch (e) { } d.remove(); };
    d.querySelector('[data-on]').onclick = async function () {
      var p = await Notification.requestPermission();   // must come from this tap
      d.remove();
      if (p === 'granted') subscribe();
    };
    document.body.appendChild(d);
  }

  function tick() {
    var tok = token(), b = document.getElementById('wpBar');
    if (!tok) { if (b) b.remove(); return; }
    if (Notification.permission === 'granted') { if (saved !== tok) subscribe(); }
    else if (Notification.permission === 'default') bar();
  }
  setTimeout(tick, 2500);
  setInterval(tick, 15000);
})();
