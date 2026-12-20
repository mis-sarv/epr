/* MASTER APP ENGINE: the phone app of a master table (fabric-master.html, brand-master.html). The page sets window.MASTER_CFG first (what is different: table, fields,
   names, rights, rpc) and this file does the rest: list + search, + New (pop windows one section after the other), every box saved by itself (offline too), A4 PDF
   and CSV. See fabric-master.html for the description. Markup + look: master-app.css. */
(function () {
  'use strict';
  const SUPABASE_URL = 'https://jdlzgjgxxjkjejkhvdij.supabase.co';
  const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpkbHpnamd4eGpramVqa2h2ZGlqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwODUwMDcsImV4cCI6MjEwNTY2MTAwN30.ow4i6e78i-dGoJJh2-N4FX6EQE7f2FRQDgCMJHpxAWk';
  const C = window.MASTER_CFG, APP_KEY = C.appKey;
  const MARKUP = "<!-- ───────── LIST ───────── -->\n<div id=\"vList\">\n  <header id=\"head\"><div class=\"wrap\"><div class=\"nav\">\n    <a class=\"back\" href=\"launcher.html\"><svg width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"m15 18-6-6 6-6\"/></svg>Apps</a>\n    <div class=\"state\" id=\"lstate\" aria-live=\"polite\"><i></i><span></span></div>\n    <button type=\"button\" class=\"chip addtop\" id=\"newTop\" hidden>＋ {{addLabel}}</button>\n    <button type=\"button\" class=\"theme\" id=\"themeBtn\" aria-label=\"Dark / Light\">\n      <svg class=\"sun\" width=\"22\" height=\"22\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4\"/></svg>\n      <svg class=\"moon\" width=\"22\" height=\"22\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z\"/></svg>\n    </button></div></div></header>\n  <main class=\"wrap pad\">\n    <h1>{{title}}</h1>\n    <p class=\"lead\">{{lead}}</p>\n    <button type=\"button\" class=\"btn primary block\" id=\"newBtn\" hidden style=\"min-height:64px;font-size:21px;margin-bottom:16px\">＋ {{newLabel}}</button>\n    <label class=\"search\"><svg width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.4\" stroke-linecap=\"round\" aria-hidden=\"true\"><circle cx=\"11\" cy=\"11\" r=\"7\"/><path d=\"m20 20-3.5-3.5\"/></svg>\n      <input id=\"q\" type=\"search\" inputmode=\"search\" placeholder=\"{{searchPh}}\" autocomplete=\"off\"></label>\n    <div class=\"flts\" id=\"flts\"></div>\n    <div class=\"lots\" id=\"lots\"></div>\n    <button type=\"button\" class=\"btn soft block\" id=\"csvAll\" style=\"margin-top:16px\" hidden>{{csvLabel}}</button>\n  </main>\n</div>\n\n<!-- ───────── ONE FABRIC ───────── -->\n<div id=\"vCard\" hidden>\n  <header class=\"lhead\" id=\"lhead\"><div class=\"wrap\"><div class=\"nav\">\n    <button type=\"button\" class=\"back\" id=\"lback\"><svg width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"m15 18-6-6 6-6\"/></svg>{{backLabel}}</button>\n    <div class=\"ltitle\" id=\"ltitle\">{{title}}</div>\n    <div class=\"state\" id=\"state\" aria-live=\"polite\"><i></i><span></span></div>\n  </div></div></header>\n  <main class=\"wrap pad\" id=\"cbody\"></main>\n</div>\n\n<!-- the section pop window (also the wizard) -->\n<div class=\"scrim\" id=\"scrim\"></div>\n<div class=\"sheet\" id=\"sheet\" role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"shT\">\n  <div class=\"grab\"></div>\n  <div class=\"shead\"><div class=\"tt\"><div class=\"t1\" id=\"shT\">Section</div><div class=\"t2\" id=\"shS\"></div></div><button type=\"button\" class=\"x\" id=\"shX\" aria-label=\"Close\"><svg width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.6\" stroke-linecap=\"round\"><path d=\"M6 6l12 12M18 6 6 18\"/></svg></button></div>\n  <div class=\"dots\" id=\"dots\" hidden></div>\n  <div class=\"sbody\" id=\"sbody\"></div>\n  <div class=\"sfoot\" id=\"sfoot\"><button type=\"button\" class=\"btn soft\" id=\"shSkip\" hidden>Skip</button><button type=\"button\" class=\"btn primary\" id=\"shOk\">Done</button></div>\n</div>\n<!-- PDF preview -->\n<div class=\"scrim\" id=\"pscrim\" style=\"z-index:50\"></div>\n<div class=\"sheet tall\" id=\"pv\" role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"pvT\" style=\"z-index:51\">\n  <div class=\"grab\"></div>\n  <div class=\"shead\"><div class=\"tt\"><div class=\"t1\" id=\"pvT\">PDF Preview</div><div class=\"t2\" id=\"pvS\"></div></div><button type=\"button\" class=\"x\" id=\"pvX\" aria-label=\"Close\"><svg width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.6\" stroke-linecap=\"round\"><path d=\"M6 6l12 12M18 6 6 18\"/></svg></button></div>\n  <iframe class=\"pvf\" id=\"pvF\" title=\"PDF preview\"></iframe>\n  <div class=\"sfoot\"><a class=\"btn soft\" id=\"pvOpen\" target=\"_blank\" rel=\"noopener\" style=\"text-decoration:none\">Open</a><button type=\"button\" class=\"btn primary\" id=\"pvDl\">Download PDF</button></div>\n</div>\n<div class=\"toast\" id=\"toast\" role=\"status\"></div>\n\n";
  { const T = { title: C.title, lead: C.lead, newLabel: 'New ' + C.noun[0].toUpperCase() + C.noun.slice(1), addLabel: 'Add ' + C.noun[0].toUpperCase() + C.noun.slice(1), searchPh: C.searchPh, csvLabel: 'Download CSV of these ' + C.noun + 's', backLabel: C.title.replace(/ Master$/, '') + 's' };
    document.body.insertAdjacentHTML('afterbegin', MARKUP.replace(/\{\{(\w+)\}\}/g, (x, k) => String(T[k]).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'))); }

  const SAVE_MS = 350, POLL_MS = 8000;
  const K_ROWS = C.px + '_rows_v1', K_PEND = C.px + '_pend_v1', K_DD = C.px + '_dd_v1', K_EX = C.px + '_extra_v1';
  const FIELDS = C.fields || [], GROUPS = (C.groups || []).filter(g => g.g !== 'rev');
  const NO_APP = C.noApp || [];
  const IDENT_LOCK = C.identLock || [];      // the identity: set when it is made, never changed here
  const ERR = {
    NO_SESSION: 'Your session ended. Log in again from the Apps page.', NOT_ALLOWED: 'You are not allowed to do this.', NAME_REQUIRED: 'The name must be filled in.',
    UNIT_REQUIRED: 'A required box is empty.', FABRIC_EXISTS: C.existsMsg, EXISTS: C.existsMsg, BAD_VALUE: 'A value is not valid. Check the numbers.', NOT_FOUND: 'This ' + C.noun + ' is no longer there.',
    WRONG_PIN: 'The PIN is wrong.', REASON_REQUIRED: 'Write the reason (5 or more letters).', HAS_BRANDS: 'This fabric still has brands: change or remove them first, or just deactivate it.', IN_USE: 'Entries still use it, so it cannot be deleted. Deactivate it instead.',
    NET: 'No internet. It will be saved when the net is back.', NO_MIGRATION: 'The server needs ' + C.sql + ' (Admin).'
  };
  document.body.insertAdjacentHTML('beforeend', '<div class="scrim" id="fscrim" style="z-index:52"></div><div class="sheet" id="fsheet" role="dialog" aria-modal="true" aria-labelledby="fsT" style="z-index:53"><div class="grab"></div><div class="shead"><div class="tt"><div class="t1" id="fsT">Filter</div><div class="t2" id="fsS"></div></div><button type="button" class="x" id="fsX" aria-label="Close"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><div class="sbody" id="fsBody"></div></div>');
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const up = s => String(s == null ? '' : s).toUpperCase();
  const norm = s => up(s).replace(/\s+/g, ' ').trim();
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
  const nat = (a, b) => String(a || '').localeCompare(String(b || ''), undefined, { numeric: true, sensitivity: 'base' });
  const buzz = n => { try { navigator.vibrate && navigator.vibrate(n || 8); } catch (e) { } };
  const uuid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  const fab3 = v => (v == null || v === '' || !isFinite(Number(v))) ? '' : Number(v).toFixed(3);
  /* a Fabric Name box (cfg.kg) shows 3 decimals and KG by itself, like the ERP: 2.2 -> 2.200 KG; while you type it is just the number */
  const isKg = f => !!((C.kg && C.kg.includes(f.k)) || f.unit);
  // Fabric Name: 3 decimals + KG; a field with unit:'KG' (roll weights): the number + its unit. Only the DISPLAY: the value kept / saved / put in the CSV is the plain number.
  const kgTxt = (v, f) => (v == null || v === '' || !isFinite(Number(v))) ? '' : (f && f.unit && !(C.kg && C.kg.includes(f.k)) ? numTxt(v) + ' ' + f.unit : Number(v).toFixed(3) + ' KG');
  const stripUnit = x => String(x).replace(/\s*[A-Za-z]+\s*$/, '').trim();       // '150 KG' -> '150'
  const numTxt = v => (v == null || v === '' || !isFinite(Number(v))) ? '' : String(Math.round(Number(v) * 1000) / 1000);
  const isEmpty = v => v == null || v === '' || (Array.isArray(v) && !v.length);
  const GROUP = k => GROUPS.find(g => g.g === k);
  // a chosen Bed / Ply (cfg.bpOptions) narrows every section to that combination: a column of another combination is left out
  const fieldsOf = k => FIELDS.filter(f => f.g === k && !NO_APP.includes(f.k) && (!S.bp || !f.bp || f.bp === S.bp));

  let SB = null;
  const ME = { name: '', new: false, edit: false, admin: false };
  const S = { bp: '', pblank: false, rows: [], loaded: false, cur: null, draft: false, pend: {}, flushing: false, offline: false, saveT: 0, wiz: null, sec: '', q: '', pollT: 0, busy: false, needRefresh: false };
  const DD = Object.assign({}, read(K_DD) || {});       // Dropdown Master rows by key (empty = the list is worked out from the defaults + the values already in the table)
  const X = read(K_EX) || {};             // what a master needs besides its own rows (cfg.load fills it, e.g. which fabrics have an Emboss brand)

  /* ── toast + rpc ── */
  let tt = 0;
  function toast(msg, err) { const t = $('toast'); t.textContent = msg; t.className = 'toast show' + (err ? ' err' : ''); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), err ? 4800 : 2300); }
  async function rpc(fn, args) {
    try {
      const { data, error } = await SB.rpc(fn, Object.assign({ p_token: SARV_GATE.token }, args || {}));
      if (error) return { ok: false, error: error.code === 'PGRST202' || error.code === '42883' ? 'NO_MIGRATION' : /fetch|network|Failed to/i.test(error.message || '') ? 'NET' : error.message };
      if (!data || data.success === false) return { ok: false, error: (data && data.error) || 'UNKNOWN' };
      return { ok: true, data };
    } catch (e) { return { ok: false, error: 'NET' }; }
  }
  async function pages(table, cols, filter) {
    const out = [];
    for (let from = 0; ; from += 1000) {
      let q = SB.from(table).select(cols); if (filter) q = filter(q);
      const { data, error } = await q.order('id').range(from, from + 999);
      if (error) throw error;
      out.push(...data); if (data.length < 1000) return out;
    }
  }

  /* ── rows ── */
  const slim = r => { const o = {}; Object.keys(r).forEach(k => { if (r[k] !== null && r[k] !== undefined) o[k] = r[k]; }); return o; };
  const sortRows = () => S.rows.sort(C.sort);
  const rowOf = id => S.rows.find(r => r.id === id);
  function overlay(r) { const p = S.pend[r.id]; if (p) Object.assign(r, p.patch); return r; }
  async function loadRows() {
    const rows = await pages(C.table, '*');
    const mine = S.rows.filter(r => S.pend[r.id] && S.pend[r.id].create && !rows.some(x => x.id === r.id));       // made here, not on the server yet
    S.rows = rows.map(r => overlay(slim(r))).concat(mine); sortRows(); S.loaded = true; write(K_ROWS, S.rows.filter(r => !S.pend[r.id]));
  }
  async function loadLists() {
    const keys = [...new Set(FIELDS.filter(f => f.t === 'dd' && f.dd).map(f => f.dd))];
    const dd = await SB.from('sales_dropdowns').select('key,value').in('key', keys).order('id').then(r => r.data || [], () => []);
    const m = {}; dd.forEach(r => (m[r.key] = m[r.key] || []).push(r.value)); Object.keys(m).forEach(k => { DD[k] = m[k]; }); write(K_DD, DD);
    if (C.load) { try { Object.assign(X, await C.load(SB, pages)); write(K_EX, X); } catch (e) { } }
  }
  // the choices of a dropdown box: the Dropdown Master rows; none = the ERP's defaults + every value the table already holds
  function ddOptions(f) {
    if (f.t === 'fab') return (X.fabrics || []).map(String);
    if (DD[f.dd] && DD[f.dd].length) return DD[f.dd].slice();
    const out = [], seen = new Set(), add = v => { if (isEmpty(v)) return; const k = up(v); if (!seen.has(k)) { seen.add(k); out.push(String(v)); } };
    ((C.ddDefaults || {})[f.dd] || []).forEach(add); S.rows.forEach(r => add(r[f.k])); return out;
  }


  /* ═══════════ LIST ═══════════ */
  function haystack(r) { return up(C.hay(r)); }
  /* FILTERS (cfg.filters): each is a button under the search box that asks, in a pop window, which value you want (every value with how many rows it has, All first).
     They depend on each other: a count / choice always means "among the rows the OTHER filters + the search leave". */
  const FLT = C.filters || [], SEL = {};
  FLT.forEach(f => { SEL[f.id] = f.def || ''; });
  const fval = (f, r) => String(f.get(r) == null ? '' : f.get(r));
  const passes = (r, skip) => FLT.every(f => f.id === skip || !SEL[f.id] || fval(f, r) === SEL[f.id]);
  const searchOk = r => { const w = norm(S.q).split(' ').filter(Boolean); if (!w.length) return true; const h = haystack(r); return w.every(x => h.indexOf(x) >= 0); };
  function shown() { return S.rows.filter(r => searchOk(r) && passes(r)); }
  function fopts(f) {
    const cnt = new Map(); S.rows.filter(r => searchOk(r) && passes(r, f.id)).forEach(r => { const v = fval(f, r); cnt.set(v, (cnt.get(v) || 0) + 1); });
    const known = f.field ? ddOptions(FIELDS.find(x => x.k === f.field)) : []; known.forEach(v => { if (!cnt.has(String(v))) cnt.set(String(v), 0); });
    S.rows.forEach(r => { const v = fval(f, r); if (!cnt.has(v)) cnt.set(v, 0); });
    let list = [...cnt.entries()].filter(e => e[0] !== '' || e[1] > 0).map(e => ({ v: e[0], n: e[1] }));
    list.sort(f.sort || ((a, b) => nat(a.v, b.v)));
    return { list, total: [...cnt.values()].reduce((a, b) => a + b, 0) };
  }
  function paintFilters() {
    const box = $('flts'); if (!box) return;
    box.innerHTML = FLT.map(f => '<button type="button" class="fchip' + (SEL[f.id] ? ' on' : '') + '" data-flt="' + f.id + '"><span>' + esc(f.label) + '</span><b>' + esc(SEL[f.id] ? (f.show ? f.show(SEL[f.id]) : SEL[f.id]) : (f.all || 'All')) + '</b><svg width="10" height="6" viewBox="0 0 10 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m1 1 4 4 4-4"/></svg></button>').join('');
  }
  function openFlt(id) {
    const f = FLT.find(x => x.id === id); if (!f) return; const o = fopts(f);
    $('fsT').textContent = f.title || ('Which ' + f.label + '?'); $('fsS').textContent = 'Counts follow the other filters and the search';
    $('fsBody').innerHTML = '<div class="box">' + [{ v: '', n: o.total, all: 1 }].concat(o.list).map(x => '<button type="button" class="opt' + (SEL[id] === x.v ? ' on' : '') + (x.n === 0 && !x.all ? ' none' : '') + '" data-fv="' + esc(x.v) + '"><span class="ck">' + (SEL[id] === x.v ? '✓' : '') + '</span><b>' + esc(x.all ? (f.all || 'All') : (f.show ? f.show(x.v) : (x.v || '(empty)'))) + '</b><i>' + x.n + '</i></button>').join('') + '</div>';
    $('fscrim').classList.add('on'); $('fsheet').classList.add('on'); document.body.classList.add('noscroll'); $('fsheet').dataset.f = id;
  }
  function closeFlt() { ADM = null; $('fscrim').classList.remove('on'); $('fsheet').classList.remove('on'); if (!$('sheet').classList.contains('on')) document.body.classList.remove('noscroll'); }
  document.addEventListener('click', e => {
    const c = e.target.closest('[data-flt]'); if (c) return openFlt(c.dataset.flt);
    const v = e.target.closest('#fsBody [data-fv]'); if (v) { if ($('fsheet').dataset.f === '__bp') { S.bp = v.dataset.fv; buzz(8); closeFlt(); if ($('sheet').classList.contains('on') && S.sec) sheetBody(S.sec, false); paintCard(); return; } SEL[$('fsheet').dataset.f] = v.dataset.fv; buzz(8); closeFlt(); paintFilters(); paintList(); }
    const ab = e.target.closest('#fsBody [data-admgo]'); if (ab) return admGo(ab.dataset.admgo);
  });
  $('fsX').addEventListener('click', closeFlt); $('fscrim').addEventListener('click', closeFlt);
  function paintList() {
    const box = $('lots'), list = shown(); paintFilters();
    if (!S.loaded && !S.rows.length) { box.innerHTML = '<div class="skel"></div><div class="skel"></div><div class="skel"></div>'; $('csvAll').hidden = true; return; }
    if (!list.length) { box.innerHTML = `<div class="empty">${S.q || FLT.some(f => SEL[f.id]) ? 'No ' + C.noun + ' matches. Change the filters or the search.' : 'No ' + C.noun + ' yet.'}</div>`; $('csvAll').hidden = true; return; }
    box.innerHTML = list.map((r, i) => `<button type="button" class="lc" data-id="${esc(r.id)}" style="animation-delay:${Math.min(i, 8) * 30}ms"><div class="no">${esc(C.name(r))} ${C.pills(r)}${S.pend[r.id] ? '<span class="pill">not sent yet</span>' : ''}${r.is_active === false ? '<span class="pill">inactive</span>' : ''}</div>
      <div class="sub">${esc([C.sub(r), progress(r)].filter(Boolean).join(' · '))}</div></button>`).join('');
    $('csvAll').hidden = false;
  }
  function progress(r) { let n = 0, t = 0; GROUPS.forEach(g => { if (!secOn(g.g, r)) return; fieldsOf(g.g).forEach(f => { if (!depOn(f, r)) return; t++; if (!isEmpty(r[f.k])) n++; }); }); return t ? n + ' / ' + t + ' filled' : ''; }
  $('q').addEventListener('input', e => { S.q = e.target.value; paintList(); });
  $('lots').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) location.hash = C.hash + '=' + b.dataset.id; });
  $('newBtn').addEventListener('click', () => newItem()); $('newTop').addEventListener('click', () => newItem());

  /* ═══════════ dependent boxes ═══════════ */
  const depOn = (f, r) => !f.showIf || up(r[f.showIf.k]).trim() === up(f.showIf.v);
  const secOn = (gk, r) => { const fs = fieldsOf(gk); return fs.some(f => depOn(f, r)); };            // a section whose boxes are all hidden is not applicable

  function stepOk(gk, r) { if (C.stepOk) { const v = C.stepOk(gk, r, X, secOn); if (v !== undefined) return v; } return true; }

  /* ═══════════ ONE FABRIC ═══════════ */
  const canEdit = () => ME.edit;
  const canMake = () => ME.new;
  function paintState() {
    const n = Object.keys(S.pend).length;
    let cls = '', txt = 'All changes saved';
    if (S.offline && n) { cls = 'off'; txt = 'Offline · saved on this phone'; } else if (n || S.flushing) { cls = 'saving'; txt = 'Saving…'; }
    [$('state'), $('lstate')].forEach(st => { st.className = 'state ' + cls; st.lastElementChild.textContent = txt; st.hidden = !ME.edit && !ME.new; });
  }
  function paintCard() {
    const r = S.cur; if (!r) return;
    $('ltitle').textContent = C.name(r);
    const banner = !ME.edit ? '<div class="banner view">View only: you do not have the right to change ' + C.noun + 's.</div>' : '';
    const sec = GROUPS.map((g, i) => {
      const on = secOn(g.g, r), n = fieldsOf(g.g).filter(f => depOn(f, r)), done = n.filter(f => !isEmpty(r[f.k])).length;
      const sub = !on ? ((C.offNote && C.offNote(g.g)) || 'Not applicable') : done + ' of ' + n.length + ' filled' + ((C.secNote && C.secNote(g.g, r, X)) ? ' · ' + C.secNote(g.g, r, X) : '');
      return `<button type="button" class="sr ${on ? '' : 'off'}" data-sec="${g.g}" ${on ? '' : 'disabled'}><span class="n">${i + 1}</span><span class="t"><b>${esc(g.l)}</b><span>${esc(sub)}</span></span><svg class="ch" width="10" height="16" viewBox="0 0 10 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m2 2 6 6-6 6"/></svg></button>`;
    }).join('');
    $('cbody').innerHTML = banner + `<div class="hero"><div class="big">${esc(C.name(r))}</div><div class="meta">${C.pills(r)}${C.sub(r) ? `<span class=\"pill\">${esc(C.sub(r))}</span>` : ''}${r.rev_no > 1 ? `<span class="pill">Rev ${esc(r.rev_no)}</span>` : ''}${S.pend[r.id] && S.pend[r.id].create ? '<span class="pill">not sent yet</span>' : ''}</div></div>
      <div class="acts"><button type="button" class="btn soft" data-out="pv"><span>📄</span>PDF Preview</button><button type="button" class="btn soft" data-out="pdf"><span>⬇︎</span>PDF Download</button><button type="button" class="btn soft" data-out="csv"><span>🗎</span>CSV</button></div>
      <div class="tog"><div class="tl"><b>Print blank inputs</b><span>${S.pblank ? 'Empty boxes are printed as —' : 'Only the boxes that have a value are printed'}</span></div><div class="seg" role="group" aria-label="Print blank inputs"><button type="button" data-pb="0" aria-pressed="${!S.pblank}">No</button><button type="button" data-pb="1" aria-pressed="${!!S.pblank}">Yes</button></div></div>
      ${C.bpOptions ? `<div class="flts" style="margin:12px 0 0"><button type="button" class="fchip${S.bp ? ' on' : ''}" data-bpopen="1"><span>Bed / Ply</span><b>${esc(S.bp ? (C.bpOptions.find(o => o[0] === S.bp) || ['', S.bp])[1] : 'All')}</b><svg width="10" height="6" viewBox="0 0 10 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m1 1 4 4 4-4"/></svg></button></div>` : ''}
      <div class="sec"><h2>Sections</h2><div class="box">${sec}</div></div>
      ${ME.admin && !(S.pend[r.id] && S.pend[r.id].create) ? `<div class="sec"><h2>Admin</h2><div class="box"><button type="button" class="sr" data-adm="active"><span class="t"><b>${r.is_active === false ? 'Activate this ' + C.noun : 'Deactivate this ' + C.noun}</b><span>${r.is_active === false ? 'It is inactive now: hidden from the lists of the other apps' : 'It stays in the list as Inactive and is not offered for new work'}</span></span></button><button type="button" class="sr" data-adm="delete"><span class="t"><b style="color:var(--red)">Delete this ${C.noun}</b><span>Reason + your PIN; it is logged</span></span></button></div></div>` : ''}`;
    paintState();
  }
  $('cbody').addEventListener('click', e => {
    if (e.target.closest('[data-bpopen]')) return openBp();
    const ad = e.target.closest('[data-adm]'); if (ad) return openAdm(ad.dataset.adm);
    const pb = e.target.closest('[data-pb]'); if (pb) { S.pblank = pb.dataset.pb === '1'; buzz(8); return paintCard(); }
    const o = e.target.closest('[data-out]'); if (o) return output(o.dataset.out);
    const s = e.target.closest('[data-sec]'); if (s && !s.disabled) openSection(s.dataset.sec);
  });
  $('lback').addEventListener('click', () => { location.hash = ''; });

  async function openCard(id) {
    let r = rowOf(id);
    if (!r && !S.loaded) { show('card'); $('cbody').innerHTML = '<div class="skel" style="margin-top:20px"></div>'; try { await loadRows(); } catch (e) { } r = rowOf(id); }
    if (!r) { toast(ERR.NOT_FOUND, true); location.hash = ''; return; }
    S.cur = r; S.draft = false; show('card'); paintCard(); startPoll();
  }
  function show(v) {
    $('vList').hidden = v !== 'list'; $('vCard').hidden = v !== 'card'; scrollTo(0, 0);
    if (v === 'list') { stopPoll(); document.title = C.title; paintList(); }
  }

  /* ═══════════ the section pop window (+ the wizard) ═══════════ */
  function rowHtml(f, r, dep) {
    const identLocked = IDENT_LOCK.includes(f.k) && !S.draft && !(ME.admin && (C.adminIdent || []).includes(f.k));
    const dis = identLocked || !(S.draft ? canMake() : canEdit());
    const v = r[f.k] == null ? '' : r[f.k];
    let ctl;
    if (f.t === 'dd' || f.t === 'fab') {
      const fabT = f.t === 'fab', opts = ddOptions(f), same = (o, x) => fabT ? Number(o) === Number(x) : up(o) === up(x); if (v !== '' && !opts.some(o => same(o, v))) opts.unshift(String(v));
      ctl = `<select id="i-${f.k}" data-k="${f.k}" ${dis ? 'disabled' : ''}><option value=""></option>${opts.map(o => `<option value="${esc(o)}" ${same(o, v) ? 'selected' : ''}>${esc(fabT ? fab3(o) + ' KG' : o)}</option>`).join('')}</select>`;
    } else ctl = `<input id="i-${f.k}" data-k="${f.k}" type="text" inputmode="${f.t === 'num' ? 'decimal' : 'text'}" autocomplete="off" autocorrect="off" value="${esc(f.t === 'num' ? (isKg(f) ? kgTxt(v, f) : numTxt(v)) : v)}" ${f.uc ? 'style="text-transform:uppercase" ' : ''}placeholder="${f.t === 'num' ? '—' : ''}" ${dis ? 'disabled' : ''}>`;
    const sub = f.sub || (f.hint && !IDENT_LOCK.includes(f.k) ? f.hint : '');
    return `<div class="row ${dep ? 'dep' : ''}" data-row="${f.k}"><label for="i-${f.k}">${esc(f.short || f.l)}${f.req ? '<b>*</b>' : ''}${sub ? `<small>${esc(sub)}</small>` : ''}</label><div class="cell">${ctl}<i class="st"></i></div></div>`;
  }
  function sheetBody(gk, anim) {
    const r = S.cur, g = GROUP(gk), fs = fieldsOf(gk).filter(f => depOn(f, r));
    $('shT').textContent = g.l;
    $('shS').textContent = S.wiz ? 'Step ' + (steps().indexOf(gk) + 1) + ' of ' + steps().length + (S.draft ? ' · Confirm makes the ' + C.noun : '') : (canEdit() ? 'Saves by itself' : 'View only');
    const prev = $('sbody').scrollTop, hadDep = new Set(); if (!anim) document.querySelectorAll('#sbody .row').forEach(x => hadDep.add(x.dataset.row));
    $('sbody').innerHTML = `<div class="box" id="fbox">${fs.map(f => rowHtml(f, r, hadDep.size && !hadDep.has(f.k))).join('')}</div>` + ((C.secNote && C.secNote(gk, r, X)) ? '<div class="note">' + esc(C.secNote(gk, r, X)) + '</div>' : '');
    $('sbody').className = 'sbody' + (anim ? ' swap' : ''); $('sbody').scrollTop = anim ? 0 : prev;
    okBtn();
  }
  const steps = () => GROUPS.map(g => g.g).filter(k => k === 'ident' || stepOk(k, S.cur));
  const nextOf = gk => { const all = GROUPS.map(g => g.g), i = all.indexOf(gk); for (let j = i + 1; j < all.length; j++) if (stepOk(all[j], S.cur)) return all[j]; return null; };
  function okBtn() {
    const ok = $('shOk'), sk = $('shSkip'), nx = S.wiz ? nextOf(S.sec) : null;
    sk.hidden = !(S.wiz && S.sec !== 'ident' && nx);
    if (S.wiz) {
      ok.textContent = S.draft ? 'Save & Continue' : nx ? 'Confirm · Next: ' + GROUP(nx).l : 'Confirm · Finish';
      ok.disabled = S.draft && !identOk();
      const st = steps(); $('dots').hidden = false; $('dots').innerHTML = st.map(k => `<i class="${k === S.sec ? 'on' : st.indexOf(k) < st.indexOf(S.sec) ? 'done' : ''}"></i>`).join('');
    } else { ok.textContent = 'Done'; ok.disabled = false; $('dots').hidden = true; }
  }
  const identOk = () => !!C.identOk(S.cur);
  function openSheet() { $('scrim').classList.add('on'); $('sheet').classList.add('on'); document.body.classList.add('noscroll'); }
  function toList() { S.cur = null; S.draft = false; if (location.hash) location.hash = ''; show('list'); }
  function closeSheet() {
    $('scrim').classList.remove('on'); $('sheet').classList.remove('on'); document.body.classList.remove('noscroll'); S.sec = ''; S.wiz = null;
    try { document.activeElement && document.activeElement.blur(); } catch (e) { }
    if (S.draft) toList(); else if (S.cur) paintCard();
  }
  function openSection(gk) { S.sec = gk; sheetBody(gk, true); openSheet(); }

  function newItem() {
    if (!canMake()) return toast(ERR.NOT_ALLOWED, true);
    S.cur = { id: uuid(), unit: '' }; S.draft = true; S.wiz = { on: true };
    show('card'); $('cbody').innerHTML = ''; $('ltitle').textContent = 'New ' + C.noun[0].toUpperCase() + C.noun.slice(1); stopPoll(); openSection('ident');
  }

  async function confirmStep() {
    const gk = S.sec, ok = $('shOk');
    if (S.draft) {
      const r = S.cur;
      if (!identOk()) return toast(C.identMsg, true);
      if (S.rows.some(x => C.dupKey(x) === C.dupKey(r))) return toast(C.existsMsg, true);
      const patch = {}; fieldsOf('ident').forEach(f => { if (!isEmpty(r[f.k])) patch[f.k] = r[f.k]; });
      S.draft = false; S.rows.push(r); sortRows(); S.pend[r.id] = { create: true, patch }; pendSave(); history.replaceState(null, '', '#' + C.hash + '=' + r.id);
      ok.disabled = true; ok.innerHTML = '<i class="spin"></i>Saving…'; await flush(true);
      if (S.pend[r.id] && S.pend[r.id].create && !S.offline) { /* refused: flush already said why and removed it */ }
      if (!rowOf(r.id)) { closeSheetQuiet(); toList(); return; }
      buzz([12, 40, 12]);
    } else { clearTimeout(S.saveT); flush(); }
    if (!S.wiz) return closeSheet();
    const nx = nextOf(gk);
    if (!nx) { toast(C.label + ' saved. Every change now saves by itself.'); return closeSheet(); }
    S.sec = nx; paintCard(); sheetBody(nx, true);
  }
  $('shOk').addEventListener('click', confirmStep);
  $('shSkip').addEventListener('click', () => { const nx = nextOf(S.sec); if (!nx) return closeSheet(); S.sec = nx; sheetBody(nx, true); });
  $('shX').addEventListener('click', closeSheet); $('scrim').addEventListener('click', closeSheet);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { if ($('fsheet').classList.contains('on')) { ADM = null; closeFlt(); } else if ($('pv').classList.contains('on')) closePv(); else if ($('sheet').classList.contains('on')) closeSheet(); } });

  /* ── the sheet way: a change in a box is saved by itself, per column ── */
  function pendSave() { write(K_PEND, S.pend); }
  function schedule() { clearTimeout(S.saveT); paintState(); S.saveT = setTimeout(flush, SAVE_MS); }
  function rowState(k, cls, ms) { const r = document.querySelector(`#sbody [data-row="${k}"]`); if (!r) return; r.classList.remove('pend', 'ok', 'bad'); if (cls) r.classList.add(cls); if (cls === 'ok') setTimeout(() => r.classList.remove('ok'), ms || 1700); }
  function setField(k, v) {
    const r = S.cur; if (!r) return;
    const val = v === '' ? null : v; r[k] = val;
    if (!S.draft) { const p = S.pend[r.id] || (S.pend[r.id] = { create: false, patch: {} }); p.patch[k] = val === null ? '' : val; pendSave(); rowState(k, 'pend'); schedule(); }
    else okBtn();
    // a YES / NO box that switched off empties what depended on it (the ERP form saves those as empty, too)
    FIELDS.filter(f => f.showIf && f.showIf.k === k && !depOn(f, r) && !isEmpty(r[f.k])).forEach(f => setField(f.k, ''));
  }
  async function flush(now) {
    if (S.flushing) return;
    const ids = Object.keys(S.pend); if (!ids.length) { paintState(); return; }
    S.flushing = true; paintState(); let net = false;
    for (const id of ids) {
      const p = S.pend[id]; if (!p) continue; const sent = Object.assign({}, p.patch);
      if (!Object.keys(sent).length && !p.create) { delete S.pend[id]; continue; }
      const r = await rpc(C.rpcSave, { p_id: id, p_patch: sent, p_create: !!p.create });
      if (r.ok) {
        Object.keys(sent).forEach(k => { if (p.patch[k] === sent[k]) { delete p.patch[k]; if (S.cur && S.cur.id === id) rowState(k, 'ok'); } });
        p.create = false; if (!Object.keys(p.patch).length) delete S.pend[id];
        const row = rowOf(id); if (row && r.data.row) { const srv = slim(r.data.row); Object.keys(srv).forEach(k => { if (!(S.pend[id] && k in S.pend[id].patch)) row[k] = srv[k]; }); }
        S.offline = false;
      } else if (r.error === 'NET') { net = true; break; }
      else {
        const wasCreate = p.create; delete S.pend[id]; toast(ERR[r.error] || r.error, true);
        Object.keys(sent).forEach(k => rowState(k, 'bad', 2500));
        if (wasCreate || r.error === 'NOT_FOUND') { S.rows = S.rows.filter(x => x.id !== id); if (S.cur && S.cur.id === id) { closeSheetQuiet(); toList(); } }
        else reread();
      }
    }
    S.flushing = false; pendSave();
    if (net) { S.offline = true; paintState(); setTimeout(flush, 4000); return; }
    S.offline = false; write(K_ROWS, S.rows.filter(r => !S.pend[r.id]));
    if (Object.keys(S.pend).length) schedule(); else paintState();
    if (!now && S.cur && !$('sheet').classList.contains('on') && !$('vCard').hidden) paintCard();
  }
  function closeSheetQuiet() { $('scrim').classList.remove('on'); $('sheet').classList.remove('on'); document.body.classList.remove('noscroll'); S.sec = ''; S.wiz = null; S.draft = false; }
  function reread() { loadRows().then(() => { if (S.cur) { S.cur = rowOf(S.cur.id) || S.cur; if ($('sheet').classList.contains('on') && S.sec) sheetBody(S.sec, false); else paintCard(); } }).catch(() => { }); }
  $('sbody').addEventListener('input', e => {
    const t = e.target; if (!t.dataset.k) return; const f = FIELDS.find(x => x.k === t.dataset.k);
    if (t.tagName === 'INPUT') {
      if (f.t === 'num') { const c = t.value.replace(/,/g, '.').replace(/[^0-9.\-]/g, ''); if (c !== t.value) t.value = c; }
      if (f.uc) { const p = t.selectionStart; t.value = up(t.value); try { t.setSelectionRange(p, p); } catch (x) { } }
      setField(f.k, t.value);
    }
  });
  $('sbody').addEventListener('focusin', e => { const t = e.target, f = t.dataset && t.dataset.k && FIELDS.find(x => x.k === t.dataset.k); if (f && isKg(f) && !t.disabled) { const raw = stripUnit(t.value); t.value = isFinite(Number(raw)) && raw !== '' ? numTxt(raw) : raw; try { t.select(); } catch (x) { } } });
  $('sbody').addEventListener('focusout', e => { const t = e.target, f = t.dataset && t.dataset.k && FIELDS.find(x => x.k === t.dataset.k); if (f && isKg(f) && !t.disabled && t.value.trim() !== '' && isFinite(Number(stripUnit(t.value)))) t.value = kgTxt(Number(stripUnit(t.value)), f); });
  $('sbody').addEventListener('change', e => {
    const t = e.target; if (!t.dataset.k) return; const f = FIELDS.find(x => x.k === t.dataset.k);
    if (t.tagName === 'SELECT') { setField(f.k, t.value); if (FIELDS.some(x => x.showIf && x.showIf.k === f.k)) { const a = document.activeElement && document.activeElement.id; sheetBody(S.sec, false); const el = a && $(a); if (el) { try { el.focus(); } catch (x) { } } } }
    else if (f.t === 'num' && t.value.trim() !== '') { const n = Number(stripUnit(t.value)); if (!isFinite(n)) { t.value = ''; setField(f.k, ''); toast('Numbers only.', true); } else { t.value = isKg(f) ? kgTxt(n, f) : numTxt(n); setField(f.k, numTxt(n)); } }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(S.saveT); flush(); } });
  addEventListener('pagehide', () => { clearTimeout(S.saveT); flush(); });
  addEventListener('online', () => { S.offline = false; flush(); });

  /* ── what other phones / the ERP changed comes in by itself ── */
  function startPoll() { stopPoll(); S.pollT = setInterval(poll, POLL_MS); }
  function stopPoll() { clearInterval(S.pollT); S.pollT = 0; }
  async function poll() {
    if (document.hidden || navigator.onLine === false || S.busy || S.flushing || Object.keys(S.pend).length) return;
    const a = document.activeElement; if (a && /INPUT|SELECT/.test(a.tagName)) return;
    S.busy = true;
    try {
      const id = S.cur && S.cur.id, before = JSON.stringify(S.cur || {});
      await loadRows();
      if (id) { const r = rowOf(id); if (r) { S.cur = r; if (JSON.stringify(r) !== before) { if ($('sheet').classList.contains('on')) { if (S.sec) sheetBody(S.sec, false); } else paintCard(); } } }
    } catch (e) { }
    S.busy = false;
  }

  /* ═══════════ Bed / Ply narrowing + the Admin's own buttons ═══════════ */
  function openBp() {
    $('fsT').textContent = 'Which Bed Size + Ply?'; $('fsS').textContent = 'Every section then shows only that combination';
    $('fsBody').innerHTML = '<div class="box">' + [['', 'All Bed Sizes + Plys']].concat(C.bpOptions).map(o => '<button type="button" class="opt' + (S.bp === o[0] ? ' on' : '') + '" data-fv="' + esc(o[0]) + '"><span class="ck">' + (S.bp === o[0] ? '✓' : '') + '</span><b>' + esc(o[1]) + '</b></button>').join('') + '</div>';
    $('fscrim').classList.add('on'); $('fsheet').classList.add('on'); document.body.classList.add('noscroll'); $('fsheet').dataset.f = '__bp';
  }
  let ADM = null;
  function openAdm(kind) {
    const r = S.cur; if (!r || !ME.admin) return;
    const del = kind === 'delete', act = r.is_active === false;
    ADM = { kind, id: r.id };
    $('fsT').textContent = del ? 'Delete ' + C.name(r) + '?' : (act ? 'Activate ' : 'Deactivate ') + C.name(r) + '?';
    $('fsS').textContent = del ? 'It is removed for good and logged' : 'Your own PIN is asked';
    $('fsBody').innerHTML = (del ? '<div class="box"><div class="row" style="grid-template-columns:1fr"><label for="admWhy">Reason (5 or more letters)</label><div class="cell"><input id="admWhy" type="text" autocomplete="off" style="padding:0 16px;min-height:56px"></div></div></div>' : '')
      + '<div class="box" style="margin-top:12px"><div class="row" style="grid-template-columns:1fr"><label for="admPin">Your PIN</label><div class="cell"><input id="admPin" type="password" inputmode="numeric" autocomplete="new-password" data-pin="1" style="padding:0 16px;min-height:56px"></div></div></div>'
      + '<button type="button" class="btn ' + (del ? 'danger' : 'primary') + ' block" data-admgo="1" id="admGo" style="margin-top:16px;' + (del ? 'background:var(--red);color:#fff' : '') + '">' + (del ? 'Delete' : act ? 'Activate' : 'Deactivate') + '</button>';
    $('fscrim').classList.add('on'); $('fsheet').classList.add('on'); document.body.classList.add('noscroll'); $('fsheet').dataset.f = '__adm';
    setTimeout(() => { const i = $(del ? 'admWhy' : 'admPin'); if (i) i.focus(); }, 400);
  }
  async function admGo() {
    if (!ADM) return; const r = S.cur, why = ($('admWhy') ? $('admWhy').value : '').trim(), pin = $('admPin').value.trim(), b = $('admGo');
    if (!pin) return toast('Type your PIN.', true);
    if (ADM.kind === 'delete' && why.length < 5) return toast(ERR.REASON_REQUIRED, true);
    b.disabled = true; b.innerHTML = '<i class="spin"></i>Please wait…';
    const res = ADM.kind === 'delete' ? await rpc(C.rpcDelete, { p_id: ADM.id, p_reason: why, p_pin: pin }) : await rpc(C.rpcActive, { p_id: ADM.id, p_active: r.is_active === false, p_pin: pin });
    if (!res.ok) { b.disabled = false; b.textContent = ADM.kind === 'delete' ? 'Delete' : 'Try again'; return toast(ERR[res.error] || res.error, true); }
    const kind = ADM.kind; ADM = null; closeFlt();
    if (kind === 'delete') { S.rows = S.rows.filter(x => x.id !== r.id); write(K_ROWS, S.rows.filter(x => !S.pend[x.id])); toast(C.label + ' deleted'); toList(); }
    else { const row = rowOf(r.id) || r; Object.assign(row, slim(res.data.row)); toast(C.label + (row.is_active === false ? ' is inactive now' : ' is active again')); paintCard(); }
  }

  /* ═══════════ PDF + CSV ═══════════ */
  const cell = (f, r) => { const v = r[f.k]; if (isEmpty(v)) return ''; return f.t === 'num' ? numTxt(v) + (f.unit ? ' ' + f.unit : '') : Array.isArray(v) ? v.join(', ') : String(v); };
  function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('load ' + src)); document.head.appendChild(s); }); }
  async function pdfLibs() {
    if (!(window.jspdf && window.jspdf.jsPDF)) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
    if (!(window.jspdf.jsPDF.API && window.jspdf.jsPDF.API.autoTable)) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
  }
  const fname = (r, ext) => C.fname(r) + '.' + ext;
  async function makePdf(r) {
    await pdfLibs();
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' }), W = 210, M = 12;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(90); doc.text('SARV INDIA HOME FURNISHING · ' + C.title.toUpperCase(), M, 12);
    doc.setFontSize(22); doc.setTextColor(20); doc.text(C.name(r), M, 22);
    doc.setFontSize(11); doc.setFont('helvetica', 'normal'); doc.setTextColor(70);
    doc.text(C.sub(r), M, 29);
    doc.text('Made ' + new Date().toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }), W - M, 12, { align: 'right' });
    let y = 34;
    let shownAny = false;
    GROUPS.forEach(g => {
      if (!secOn(g.g, r)) return;
      const fs = fieldsOf(g.g).filter(f => depOn(f, r) && (S.pblank || !isEmpty(r[f.k]))); if (!fs.length) return;      // Print blank inputs = No (default): only boxes with a value; a section with none is left out
      shownAny = true;
      doc.autoTable({
        startY: y, margin: { left: M, right: M, top: 16, bottom: 14 }, theme: 'grid', tableWidth: W - 2 * M,
        head: [[{ content: g.l.toUpperCase(), colSpan: 3, styles: { halign: 'left', fillColor: [88, 86, 214], textColor: 255, fontSize: 10 } }]],
        body: fs.map(f => [f.short || f.l, f.sub || '', cell(f, r) || '—']),
        styles: { fontSize: 9, cellPadding: 1.8, textColor: 30, lineColor: [210, 210, 215], lineWidth: .15 },
        columnStyles: { 0: { cellWidth: 74, fontStyle: 'bold' }, 1: { cellWidth: 52, textColor: 100 }, 2: { halign: 'right', fontStyle: 'bold' } },
        didDrawPage: () => { }, pageBreak: 'auto', rowPageBreak: 'avoid'
      });
      y = doc.lastAutoTable.finalY + 6;
      if (y > 270) { doc.addPage(); y = 16; }
    });
    if (!shownAny) { doc.setFontSize(11); doc.setTextColor(120); doc.text('Nothing is filled in yet.', M, y + 4); }
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(130); doc.text(C.name(r), M, 290); doc.text('Page ' + i + ' of ' + n, W - M, 290, { align: 'right' }); }
    return doc;
  }
  function csvOf(rows) {
    const cols = FIELDS, q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const lines = [cols.map(f => q(f.l)).join(',')].concat(rows.map(r => cols.map(f => q(f.t === 'num' ? numTxt(r[f.k]) : Array.isArray(r[f.k]) ? r[f.k].join(', ') : /^[=+@]/.test(String(r[f.k] || '')) ? "'" + r[f.k] : r[f.k])).join(',')));
    return '﻿' + lines.join('\r\n');
  }
  function save(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); }
  let PV = null;
  async function output(kind) {
    const r = S.cur; if (!r) return;
    if (kind === 'csv') { save(new Blob([csvOf([r])], { type: 'text/csv;charset=utf-8' }), fname(r, 'csv')); return toast('CSV downloaded'); }
    toast('Making the PDF…');
    try {
      const doc = await makePdf(r), blob = doc.output('blob');
      if (kind === 'pdf') { save(blob, fname(r, 'pdf')); return toast('PDF downloaded'); }
      PV = { url: URL.createObjectURL(blob), blob, name: fname(r, 'pdf') };
      $('pvS').textContent = C.name(r); $('pvF').src = PV.url; $('pvOpen').href = PV.url;
      $('pscrim').classList.add('on'); $('pv').classList.add('on'); document.body.classList.add('noscroll');
    } catch (e) { toast('The PDF could not be made. Check the internet (the PDF tool loads once).', true); }
  }
  function closePv() { $('pscrim').classList.remove('on'); $('pv').classList.remove('on'); document.body.classList.remove('noscroll'); setTimeout(() => { $('pvF').src = 'about:blank'; if (PV) { URL.revokeObjectURL(PV.url); PV = null; } }, 400); }
  $('pvX').addEventListener('click', closePv); $('pscrim').addEventListener('click', closePv);
  $('pvDl').addEventListener('click', () => { if (PV) { save(PV.blob, PV.name); toast('PDF downloaded'); } });
  $('csvAll').addEventListener('click', () => { const l = shown(); save(new Blob([csvOf(l)], { type: 'text/csv;charset=utf-8' }), C.csvAll(l.length)); toast('CSV downloaded (' + l.length + ' fabrics)'); });

  /* ═══════════ theme + start ═══════════ */
  (function () {
    const btn = $('themeBtn'), root = document.documentElement, mq = matchMedia('(prefers-color-scheme: dark)'); let hold = 0, held = false;
    const paint = t => { root.setAttribute('data-theme', t); try { document.querySelector('meta[name="theme-color"]').content = t === 'dark' ? '#000000' : '#f2f2f7'; } catch (e) { } };
    btn.addEventListener('pointerdown', () => { held = false; hold = setTimeout(() => { held = true; try { localStorage.removeItem('sarv_theme'); } catch (e) { } paint(mq.matches ? 'dark' : 'light'); toast('Theme follows this device'); }, 600); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => btn.addEventListener(ev, () => clearTimeout(hold)));
    btn.addEventListener('click', () => { if (held) return; const t = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('sarv_theme', t); } catch (e) { } paint(t); });
  })();
  for (const h of [$('head'), $('lhead')]) addEventListener('scroll', () => h.classList.toggle('scrolled', scrollY > 4), { passive: true });

  function route() {
    const m = location.hash.match(new RegExp('^#' + C.hash + '=([0-9a-f-]{36})$', 'i'));
    if (m) { if (S.cur && S.cur.id === m[1] && !$('vCard').hidden) { S.cur = rowOf(m[1]) || S.cur; return; } return openCard(m[1]); }
    if (S.draft) return;
    if ($('sheet').classList.contains('on')) closeSheetQuiet();
    S.cur = null; show('list');
  }
  addEventListener('hashchange', route);

  (async function start() {
    try { const user = await SARV_GATE.boot({ url: SUPABASE_URL, key: SUPABASE_ANON, app: APP_KEY, label: C.title }); if (!user) return; }
    catch (e) { console.error('[' + C.title + '] gate', e); return; }
    SB = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON, { auth: { persistSession: false } });
    S.pend = read(K_PEND) || {}; const cached = read(K_ROWS); if (cached) { S.rows = cached.map(r => overlay(r)); S.loaded = true; }
    Object.keys(S.pend).forEach(id => { if (!rowOf(id) && S.pend[id].create) { /* a fabric made offline whose row was not kept: rebuild it from its patch */ S.rows.push(Object.assign({ id }, S.pend[id].patch)); } });
    sortRows(); paintList(); if (window.sarvSsoPrebootDone) window.sarvSsoPrebootDone(); if (location.hash) route();
    const me = await rpc(C.rpcMe, {});
    if (me.ok) { ME.name = me.data.name; ME.admin = !!me.data.admin; ME.new = !!(me.data.rights && me.data.rights[C.rightNew]); ME.edit = !!(me.data.rights && me.data.rights[C.rightEdit]); }
    else if (me.error === 'NO_MIGRATION') toast(ERR.NO_MIGRATION, true);
    $('newBtn').hidden = !ME.new; $('newTop').hidden = !ME.new; paintState();
    loadLists().then(() => { if (S.cur && !$('vCard').hidden) paintCard(); }).catch(() => { });
    loadRows().then(() => { paintList(); route(); }).catch(e => { console.warn('[' + C.title + '] list', e.message || e); S.loaded = true; paintList(); route(); });
    if (Object.keys(S.pend).length) flush();
  })();
})();
