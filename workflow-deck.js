/* ═══════════════════════════════════════════════════════════════════════════════════
   WORKFLOW SLIDES · core                              window.WorkflowDeck          2026-12-16
   Used by sop.html#flows (workflow-deck-ui.js is the editor / list, this file is everything they share):
     MODEL      a deck is { v, slides:[ slide ], theme } (one jsonb document, sql/SOP_FLOW_DECK_MIGRATION.sql)
                slide = { id, type:'title'|'flow'|'text', title, subtitle, notes, accent, lanes:[{id,label,color}],
                          nodes:[{id,ref,label,sub,desc,tat,lane,kind,x,y,color}], edges:[{id,from,to,label}],
                          perRow, body, source:{kind:'fms',key,syncedAt} }
                Unknown fields are KEPT when a deck is saved again, so a newer page can add fields without a migration.
                DOC_V / migrate() is the one place that upgrades an older document.
     STORE      server (sopf_* RPCs: everyone reads what the Admin published, only the Admin writes); without the SQL the
                Admin works on this device (localStorage) and the page says so.
     SOURCES    SOURCES[] = where slides can be built from: the ERP catalog (workflow-catalog.js) and FMS Tracking, read LIVE
                through a hidden frame (fms-tracking.html#flow-bridge), so a new FMS step appears by itself. A new source =
                one entry there.
     LAYOUT     layoutSlide(): swimlanes or a wrapped snake, manual x / y of a node wins; edges are curves with ports.
     PRESENT    present(deck, index): full-screen, animated build (nodes pop in, arrows draw, a light travels the flow),
                Walk-through (one step at a time with a callout), auto-advance, notes, overview, laser pointer, fullscreen.
   ═══════════════════════════════════════════════════════════════════════════════════ */
(function (W) {
  'use strict';
  const D = document;
  const DOC_V = 1;
  const $ = id => D.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = v => { const n = Number(v); return isFinite(n) ? n : null; };
  const uid = p => (p || 'x') + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
  const clone = o => JSON.parse(JSON.stringify(o));
  const LANE_COLORS = ['#0a84ff', '#34c759', '#ff9f0a', '#bf5af2', '#ff375f', '#30b0c7', '#ac8e68', '#64d2ff', '#ff6482', '#5e5ce6'];
  const KINDS = {
    start:    { label: 'Start',    color: '#22c55e' },
    step:     { label: 'Step',     color: '#3b82f6' },
    decision: { label: 'Decision', color: '#f59e0b' },
    auto:     { label: 'System (automatic)', color: '#8b5cf6' },
    end:      { label: 'End',      color: '#ef4444' }
  };

  /* ── MODEL ─────────────────────────────────────────────────────────────── */
  function blankSlide(type) {
    const s = { id: uid('s'), type: type || 'flow', title: type === 'title' ? 'Workflow title' : type === 'text' ? 'Heading' : 'New workflow', subtitle: '', notes: '', accent: '' };
    if (s.type === 'flow') { s.lanes = []; s.nodes = []; s.edges = []; }
    if (s.type === 'text') s.body = '';
    return s;
  }
  function blankDoc() { return { v: DOC_V, theme: 'dark', slides: [blankSlide('title')] }; }
  // the one place that brings an older / foreign document to the version this page knows
  /* PICTURES OF A STEP (2026-12-16): node.imgs = [{ id, src, cap }]. src = a link of the private photo bucket (sarvPhotoUpload, signed by
     offline-sync.js wherever it is shown) or, when the upload is not possible, a small data URL. Anything else is dropped. */
  const okSrc = v => typeof v === 'string' && (/^data:image\/(jpeg|png|webp|gif);base64,/i.test(v) || /^https:\/\//i.test(v));
  const picsOf = n => (n && Array.isArray(n.imgs) ? n.imgs.filter(i => i && okSrc(i.src)) : []);
  function migrate(doc) {
    const d = doc && typeof doc === 'object' ? doc : {};
    if (!Array.isArray(d.slides)) d.slides = [];
    d.v = Math.max(Number(d.v) || 1, 1);
    d.slides.forEach(s => {
      if (!s.id) s.id = uid('s');
      if (!s.type) s.type = 'flow';
      if (s.type === 'flow') { s.lanes = Array.isArray(s.lanes) ? s.lanes : []; s.nodes = Array.isArray(s.nodes) ? s.nodes : []; s.edges = Array.isArray(s.edges) ? s.edges : []; }
      (s.nodes || []).forEach(n => { if (!n.id) n.id = uid('n'); if (!KINDS[n.kind]) n.kind = 'step'; if (n.imgs) n.imgs = picsOf(n).map(i => ({ id: i.id || uid('p'), src: i.src, cap: String(i.cap || '').slice(0, 120) })); });
      (s.edges || []).forEach(e => { if (!e.id) e.id = uid('e'); });
    });
    return d;
  }
  function chainEdges(nodes) { const e = []; for (let i = 0; i < nodes.length - 1; i++) e.push({ id: uid('e'), from: nodes[i].id, to: nodes[i + 1].id }); return e; }

  // a catalog workflow (workflow-catalog.js) -> a flow slide
  function slideFromFlow(f) {
    const s = blankSlide('flow'); s.title = f.title; s.subtitle = f.about || ''; s.catalogKey = f.key;
    s.lanes = (f.lanes || []).map((l, i) => ({ id: 'L' + i, label: l, color: LANE_COLORS[i % LANE_COLORS.length] }));
    const laneId = name => { const l = s.lanes.find(x => x.label === name); return l ? l.id : ''; };
    s.nodes = (f.steps || []).map(st => ({ id: st.id, label: st.label, sub: st.lane || '', desc: st.desc || '', tat: st.tat || '', lane: laneId(st.lane), kind: KINDS[st.kind] ? st.kind : 'step' }));
    s.edges = [];
    (f.steps || []).forEach((st, i) => {
      let nx = st.next;
      if (nx === undefined) nx = i < f.steps.length - 1 && st.kind !== 'end' ? [f.steps[i + 1].id] : [];
      if (!Array.isArray(nx)) nx = [nx];
      nx.forEach(t => { const to = Array.isArray(t) ? t[0] : t, lab = Array.isArray(t) ? t[1] : ''; if (to) s.edges.push({ id: uid('e'), from: st.id, to, label: lab || '' }); });
    });
    return s;
  }
  // an FMS flow read live from FMS Tracking -> a flow slide (nodes keep `ref` = the step code, so a later sync can match them)
  function slideFromFms(f) {
    const s = blankSlide('flow'); s.title = 'FMS · ' + f.label; s.subtitle = f.about || 'Every step of this FMS, in order'; s.accent = f.color || '';
    s.source = { kind: 'fms', key: f.key, syncedAt: new Date().toISOString() };
    s.nodes = (f.steps || []).map((st, i, a) => ({ id: uid('n'), ref: st.code, label: st.label, sub: st.doer || '', tat: st.tat ? st.tat + ' h' : '', desc: '', lane: '',
      kind: i === 0 ? 'start' : i === a.length - 1 ? 'end' : 'step' }));
    s.edges = chainEdges(s.nodes);
    return s;
  }
  // refresh an FMS slide from the live definition: labels / doers / TAT follow, steps added or removed in the FMS are added / removed here,
  // what the Admin wrote (description, colours, positions, extra nodes without `ref`) stays
  function syncFms(slide, f) {
    const by = {}; (slide.nodes || []).forEach(n => { if (n.ref) by[n.ref] = n; });
    const keep = [], added = [], removed = [];
    (f.steps || []).forEach(st => {
      let n = by[st.code];
      if (n) { n.label = st.label; n.sub = st.doer || n.sub; n.tat = st.tat ? st.tat + ' h' : ''; }
      else { n = { id: uid('n'), ref: st.code, label: st.label, sub: st.doer || '', tat: st.tat ? st.tat + ' h' : '', desc: '', lane: '', kind: 'step' }; added.push(n.label); }
      keep.push(n);
    });
    (slide.nodes || []).forEach(n => { if (n.ref && !keep.includes(n)) removed.push(n.label); });
    const extra = (slide.nodes || []).filter(n => !n.ref);
    keep.forEach((n, i) => { if (n.kind === 'start' || n.kind === 'end') n.kind = 'step'; });
    if (keep.length) { keep[0].kind = 'start'; keep[keep.length - 1].kind = 'end'; }
    slide.nodes = keep.concat(extra);
    const ids = new Set(slide.nodes.map(n => n.id));
    const custom = (slide.edges || []).filter(e => ids.has(e.from) && ids.has(e.to) && (e.label || extra.some(x => x.id === e.from || x.id === e.to)));
    slide.edges = chainEdges(keep).concat(custom);
    slide.source = Object.assign({}, slide.source || {}, { kind: 'fms', key: f.key, syncedAt: new Date().toISOString() });
    return { added, removed };
  }
  // the default deck: a title, one section slide per group, every catalog workflow, then every FMS flow (when given)
  function deckFromCatalog(fmsFlows) {
    const C = W.WF_CATALOG || { groups: [], flows: [] };
    const slides = [];
    const t = blankSlide('title'); t.title = 'Sarv India · How our work flows'; t.subtitle = 'Every workflow of the ERP, step by step'; t.notes = 'Welcome. This deck shows how work moves between people and systems.'; slides.push(t);
    C.groups.forEach(g => {
      const sec = blankSlide('title'); sec.title = g; sec.subtitle = C.flows.filter(f => f.group === g).map(f => f.title).join('  ·  '); sec.section = true; slides.push(sec);
      C.flows.filter(f => f.group === g).forEach(f => slides.push(slideFromFlow(f)));
    });
    if (fmsFlows && fmsFlows.length) {
      const sec = blankSlide('title'); sec.title = 'FMS · step by step'; sec.subtitle = fmsFlows.map(f => f.label).join('  ·  '); sec.section = true; slides.push(sec);
      fmsFlows.forEach(f => slides.push(slideFromFms(f)));
    }
    const end = blankSlide('title'); end.title = 'Thank you'; end.subtitle = 'Questions?'; slides.push(end);
    return { v: DOC_V, theme: 'dark', slides };
  }

  /* ── SOURCES (where slides can be built from) ─────────────────────────────────── */
  let FMS_CACHE = null;
  function fmsLoad(force) {
    if (FMS_CACHE && !force) return Promise.resolve(FMS_CACHE);
    return new Promise((res, rej) => {
      const fr = D.createElement('iframe'); let done = false;
      fr.style.cssText = 'position:fixed;left:-9999px;top:0;width:10px;height:10px;border:0;visibility:hidden';
      const fin = (ok, v) => { if (done) return; done = true; clearTimeout(tm); W.removeEventListener('message', on); setTimeout(() => fr.remove(), 50); ok ? res(v) : rej(v); };
      const on = ev => { const d = ev.data; if (d && d.type === 'sarv-flow-meta' && Array.isArray(d.flows)) { FMS_CACHE = d.flows; fin(true, d.flows); } };
      const tm = setTimeout(() => fin(false, new Error('FMS Tracking did not answer (it needs the FMS Tracking right: Admin / MD / GM by default).')), 20000);
      W.addEventListener('message', on);
      fr.src = 'fms-tracking.html#flow-bridge';
      D.body.appendChild(fr);
    });
  }
  const SOURCES = [
    { key: 'catalog', label: 'ERP workflows', load: () => Promise.resolve((W.WF_CATALOG || { flows: [] }).flows.map(f => ({ key: f.key, group: f.group, label: f.title, about: f.about, make: () => slideFromFlow(f) }))) },
    { key: 'fms', label: 'FMS flows (live from FMS Tracking)', load: () => fmsLoad().then(list => list.map(f => ({ key: f.key, group: 'FMS', label: f.label + ' (' + f.steps.length + ' steps)', about: f.about, make: () => slideFromFms(f), meta: f }))) }
  ];

  /* ── STORE ────────────────────────────────────────────────────────────────── */
  const LS = 'sopf_local_v1';
  const lsGet = () => { try { return JSON.parse(localStorage.getItem(LS) || '{"decks":[]}'); } catch (e) { return { decks: [] }; } };
  const lsSet = v => { try { localStorage.setItem(LS, JSON.stringify(v)); } catch (e) { } };
  const NOT_SET = e => e && e.code === 'NOT_SET_UP';
  async function api(fn, args) {
    const url = typeof SUPABASE_URL === 'string' ? SUPABASE_URL : '', key = typeof SUPABASE_ANON === 'string' ? SUPABASE_ANON : '';
    let r;
    try {
      r = await fetch(url + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key, Authorization: 'Bearer ' + key },
        body: JSON.stringify(Object.assign({ p_token: (W.SARV_GATE || {}).token }, args || {})) });
    } catch (e) { const x = new Error('Could not reach the server. Please check the internet connection.'); x.code = 'NET'; throw x; }
    const d = await r.json().catch(() => null);
    if (!r.ok) {
      const c = d && d.code;
      if (c === 'PGRST202' || c === '42883' || c === '42P01') { const x = new Error('Workflow Slides are not set up on the server yet. Admin: run sql/SOP_FLOW_DECK_MIGRATION.sql in the Supabase SQL Editor.'); x.code = 'NOT_SET_UP'; throw x; }
      throw new Error((d && (d.message || d.hint)) || ('HTTP ' + r.status));
    }
    if (d && d.success === false) {
      const err = String(d.error || '');
      if (/^(NO_TOKEN|NO_SESSION|SESSION_REVOKED|SESSION_EXPIRED|USER_INACTIVE)$/.test(err)) { location.replace('launcher.html?why=' + err); return new Promise(() => { }); }
      const T = { NOT_ADMIN: 'Only the Admin can change the Workflow Slides.', CONFLICT: 'Someone saved this deck while you were editing it.', NOT_FOUND: 'This deck is not available (any more).',
        TITLE_REQUIRED: 'Give the deck a title.', TOO_BIG: 'The deck is too big (8 MB at most).', TOO_MANY_SLIDES: 'At most 400 slides in one deck.', BAD_DOC: 'The deck could not be saved (bad document).' };
      const x = new Error(T[err] || err); x.code = err; x.data = d; throw x;
    }
    return d;
  }
  const Store = {
    notSet: false,
    async list() {
      try { const d = await api('sopf_list'); this.notSet = false; return { rows: d.rows || [], canEdit: !!d.canEdit }; }
      catch (e) {
        if (!NOT_SET(e)) throw e;
        this.notSet = true;
        const admin = !!(W.WF_IS_ADMIN && W.WF_IS_ADMIN());
        return { rows: admin ? lsGet().decks.map(k => ({ id: k.id, title: k.title, subtitle: k.subtitle, audience: 'ADMIN', rev: k.rev || 1, slides: (k.doc.slides || []).length, updatedAt: k.updatedAt, updatedBy: 'this device', local: true })) : [], canEdit: admin };
      }
    },
    async get(id) {
      if (String(id).indexOf('local-') === 0) { const k = lsGet().decks.find(x => x.id === id); if (!k) throw new Error('This deck is not on this device.'); return Object.assign({ canEdit: true, local: true }, clone(k)); }
      const d = await api('sopf_get', { p_id: id });
      return Object.assign({ canEdit: !!d.canEdit }, d.deck);
    },
    async save(deck) {
      const doc = deck.doc; doc.v = DOC_V;
      if (this.notSet || String(deck.id || '').indexOf('local-') === 0) {
        const all = lsGet(); let k = deck.id && all.decks.find(x => x.id === deck.id);
        if (!k) { k = { id: 'local-' + Date.now().toString(36), rev: 0 }; all.decks.push(k); }
        Object.assign(k, { title: deck.title, subtitle: deck.subtitle, audience: 'ADMIN', doc: clone(doc), rev: (k.rev || 0) + 1, updatedAt: new Date().toISOString() });
        lsSet(all); return { id: k.id, rev: k.rev, local: true };
      }
      const d = await api('sopf_save', { p_id: deck.id || null, p_title: deck.title, p_subtitle: deck.subtitle || '', p_audience: deck.audience || 'ADMIN', p_doc: doc, p_rev: deck.id ? deck.rev : null });
      return { id: d.id, rev: d.rev };
    },
    async remove(id) {
      if (String(id).indexOf('local-') === 0) { const all = lsGet(); all.decks = all.decks.filter(x => x.id !== id); lsSet(all); return; }
      await api('sopf_delete', { p_id: id });
    }
  };

  /* ── LAYOUT ───────────────────────────────────────────────────────────────── */
  const NW = 172, NH = 68, GX = 54, GY = 42, PADX = 40, PADY = 40, LANE_HEAD = 124, LANE_MIN = 112;
  function layoutSlide(slide) {
    const nodes = slide.nodes || [], byId = {}; nodes.forEach(n => { byId[n.id] = n; });
    const edges = (slide.edges || []).filter(e => byId[e.from] && byId[e.to] && e.from !== e.to);
    const out = {}, indeg = {}; nodes.forEach(n => { out[n.id] = []; indeg[n.id] = 0; });
    edges.forEach(e => out[e.from].push(e));
    // back edges (a loop to an earlier step) found by a depth-first walk; they do not count for the columns
    const state = {}, back = new Set();
    const dfs = id => { state[id] = 1; out[id].forEach(e => { if (state[e.to] === 1) back.add(e.id); else if (!state[e.to]) dfs(e.to); }); state[id] = 2; };
    const hasIn = new Set(edges.map(e => e.to));
    nodes.filter(n => !hasIn.has(n.id)).forEach(n => { if (!state[n.id]) dfs(n.id); });
    nodes.forEach(n => { if (!state[n.id]) dfs(n.id); });
    const fwd = edges.filter(e => !back.has(e.id));
    fwd.forEach(e => { indeg[e.to]++; });
    const layer = {}, q = nodes.filter(n => !indeg[n.id]).map(n => n.id); q.forEach(id => { layer[id] = 0; });
    const deg = Object.assign({}, indeg), order = [];
    while (q.length) { const id = q.shift(); order.push(id); out[id].filter(e => !back.has(e.id)).forEach(e => { layer[e.to] = Math.max(layer[e.to] || 0, layer[id] + 1); if (--deg[e.to] === 0) q.push(e.to); }); }
    nodes.forEach(n => { if (layer[n.id] == null) layer[n.id] = 0; });
    const maxLayer = nodes.reduce((m, n) => Math.max(m, layer[n.id]), 0);
    const lanes = (slide.lanes || []).filter(l => l && l.id), hasLanes = lanes.length > 0 && nodes.some(n => lanes.some(l => l.id === n.lane));
    const pos = {}, subOf = {}; let laneBoxes = [];   // (kept off the nodes, so nothing temporary is ever saved with the deck)
    if (hasLanes) {
      // swimlanes: a column per layer, a band per lane (a lane grows when two nodes of one layer share it)
      const laneIdx = id => { const i = lanes.findIndex(l => l.id === byId[id].lane); return i < 0 ? 0 : i; };
      // columns: a step goes one column right of the step before it in the SAME lane, but straight under / over a step of another lane
      // (a hand-over reads as a vertical arrow), so a long workflow is not twice as wide as it needs to be; a taken cell moves on
      const lcol = {}, taken = {};
      order.forEach(id => {
        let c = 0; fwd.forEach(e => { if (e.to === id) c = Math.max(c, lcol[e.from] + (laneIdx(e.from) === laneIdx(id) ? 1 : 0)); });
        while (taken[c + '|' + laneIdx(id)]) c++;
        lcol[id] = c; taken[c + '|' + laneIdx(id)] = 1; subOf[id] = 0;
      });
      nodes.forEach(n => { if (lcol[n.id] == null) { let c = 0; while (taken[c + '|' + laneIdx(n.id)]) c++; lcol[n.id] = c; taken[c + '|' + laneIdx(n.id)] = 1; subOf[n.id] = 0; } });
      const laneSub = lanes.map(() => 1);
      const laneTop = []; let y = PADY;
      laneSub.forEach((c, i) => { laneTop[i] = y; y += Math.max(LANE_MIN, c * (NH + 24) + 24); });
      nodes.forEach(n => { const li = laneIdx(n.id), lh = Math.max(LANE_MIN, laneSub[li] * (NH + 24) + 24);
        pos[n.id] = { x: PADX + LANE_HEAD + lcol[n.id] * (NW + GX), y: laneTop[li] + (lh - laneSub[li] * (NH + 24)) / 2 + 12 + subOf[n.id] * (NH + 24) }; });
      laneBoxes = lanes.map((l, i) => ({ lane: l, y: laneTop[i] - 10, h: Math.max(LANE_MIN, laneSub[i] * (NH + 24) + 24) }));
    } else {
      // no lanes: columns wrap into bands, every second band runs right to left (a snake), so a long FMS reads top to bottom
      const perRow = Math.max(2, Math.min(10, num(slide.perRow) || (maxLayer + 1 <= 6 ? maxLayer + 1 : 5)));
      const stack = {}; nodes.forEach(n => { subOf[n.id] = stack[layer[n.id]] = (stack[layer[n.id]] == null ? 0 : stack[layer[n.id]] + 1); });
      const bandRows = []; nodes.forEach(n => { const b = Math.floor(layer[n.id] / perRow); bandRows[b] = Math.max(bandRows[b] || 1, subOf[n.id] + 1); });
      const bandTop = []; let y = PADY; bandRows.forEach((r, b) => { bandTop[b] = y; y += (r || 1) * (NH + GY) + 26; });
      nodes.forEach(n => { const b = Math.floor(layer[n.id] / perRow); let c = layer[n.id] % perRow; if (b % 2 === 1 && maxLayer >= perRow) c = perRow - 1 - c;
        pos[n.id] = { x: PADX + c * (NW + GX), y: bandTop[b] + subOf[n.id] * (NH + GY), band: b }; });
    }
    nodes.forEach(n => { const m = (n.x != null && n.y != null && num(n.x) != null && num(n.y) != null); if (m) pos[n.id] = { x: Number(n.x), y: Number(n.y), band: (pos[n.id] || {}).band, manual: true }; });
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    nodes.forEach(n => { const p = pos[n.id]; minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x + NW); maxY = Math.max(maxY, p.y + NH); });
    if (!nodes.length) { minX = 0; minY = 0; maxX = 600; maxY = 300; }
    laneBoxes.forEach(b => { minY = Math.min(minY, b.y); maxY = Math.max(maxY, b.y + b.h); });
    const left = hasLanes ? Math.min(PADX, minX - 28) : minX - 28, top = minY - 34;
    const width = Math.max(maxX + PADX - left, 520), height = Math.max(maxY + PADY - top, 260);
    // edges: a curve from a side of one box to a side of the other
    const port = (a, b, isBack) => {
      const A = pos[a], B = pos[b], ax = A.x + NW / 2, ay = A.y + NH / 2, bx = B.x + NW / 2, by = B.y + NH / 2;
      let s, t, c1, c2;
      if (isBack && Math.abs(B.y - A.y) >= NH * 0.6 && Math.abs(B.x - A.x) > NW * 0.3) {   // a loop back to another row: leave by the side, arrive at the top / bottom of the target (its sides carry the normal arrows)
        const up = B.y < A.y, sx = B.x < A.x;
        s = [sx ? A.x : A.x + NW, ay]; t = [bx, up ? B.y + NH : B.y]; const k = 60;
        c1 = [s[0] + (sx ? -k : k), s[1]]; c2 = [t[0], t[1] + (up ? k : -k)];
      } else if (B.x > A.x + NW * 0.6) {   // to the right: side to side
        s = [A.x + NW, ay]; t = [B.x, by]; const k = Math.max(36, (t[0] - s[0]) / 2); c1 = [s[0] + k, s[1]]; c2 = [t[0] - k, t[1]];
      } else if (B.x < A.x - NW * 0.6) {   // to the left (a wrapped snake band or a loop back)
        if (Math.abs(B.y - A.y) < NH * 0.5) {
          if (isBack) { s = [ax, A.y]; t = [bx, B.y]; c1 = [ax, A.y - 70]; c2 = [bx, B.y - 70]; }   // a loop back along the same row: over the top
          else { s = [A.x, ay]; t = [B.x + NW, by]; const k = Math.max(20, (s[0] - t[0]) / 3); c1 = [s[0] - k, s[1]]; c2 = [t[0] + k, t[1]]; }   // the snake runs right to left on every second row
        }
        else if (B.y > A.y) { s = [A.x, ay]; t = [B.x + NW, by]; const k = Math.max(36, (s[0] - t[0]) / 2); c1 = [s[0] - k, s[1]]; c2 = [t[0] + k, t[1]]; }
        else { s = [A.x, ay]; t = [B.x + NW, by]; const k = Math.max(36, (s[0] - t[0]) / 2); c1 = [s[0] - k, s[1]]; c2 = [t[0] + k, t[1]]; }
      } else if (B.y > A.y) { s = [ax, A.y + NH]; t = [bx, B.y]; const k = Math.max(30, (t[1] - s[1]) / 2); c1 = [s[0], s[1] + k]; c2 = [t[0], t[1] - k]; }
      else { s = [ax, A.y]; t = [bx, B.y + NH]; const k = Math.max(30, (s[1] - t[1]) / 2); c1 = [s[0], s[1] - k]; c2 = [t[0], t[1] + k]; }
      const mid = (a1, b1, c, d, tt) => { const u = 1 - tt; return u * u * u * a1 + 3 * u * u * tt * b1 + 3 * u * tt * tt * c + tt * tt * tt * d; };
      return { d: 'M' + s[0] + ',' + s[1] + ' C' + c1[0] + ',' + c1[1] + ' ' + c2[0] + ',' + c2[1] + ' ' + t[0] + ',' + t[1],
        lx: mid(s[0], c1[0], c2[0], t[0], 0.5), ly: mid(s[1], c1[1], c2[1], t[1], 0.5) };
    };
    const E = edges.map(e => Object.assign({ e, back: back.has(e.id) }, port(e.from, e.to, back.has(e.id))));
    // the reveal order: by column, then as written
    const seq = nodes.map((n, i) => ({ id: n.id, l: layer[n.id], i })).sort((a, b) => a.l - b.l || a.i - b.i).map(x => x.id);
    return { nodes, pos, edges: E, laneBoxes, hasLanes, left, top, width, height, seq, layer, byId };
  }

  /* ── RENDER ───────────────────────────────────────────────────────────────── */
  function wrapText(t, max, lines) {
    const words = String(t || '').split(/\s+/).filter(Boolean), out = []; let cur = '';
    words.forEach(w => { if ((cur + ' ' + w).trim().length > max && cur) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); });
    if (cur) out.push(cur);
    if (out.length > lines) { const keep = out.slice(0, lines); keep[lines - 1] = keep[lines - 1].replace(/.{0,2}$/, '') + '…'; return keep; }
    return out;
  }
  const laneColor = (slide, n) => { const l = (slide.lanes || []).find(x => x.id === n.lane); return n.color || (l && l.color) || slide.accent || KINDS[n.kind].color; };
  function nodeSVG(slide, L, n, opts) {
    const p = L.pos[n.id], k = KINDS[n.kind] || KINDS.step, c = laneColor(slide, n), x = p.x, y = p.y;
    const label = wrapText(n.label, n.kind === 'decision' ? 16 : 22, 3), sub = wrapText(n.sub, 26, 1)[0] || '';
    const cy = y + NH / 2, lineH = 15, tStart = cy - (label.length - 1) * lineH / 2 - (sub ? 5 : 0);
    let shape;
    if (n.kind === 'decision') shape = '<polygon class="wf-shape" points="' + (x + NW / 2) + ',' + (y - 6) + ' ' + (x + NW + 4) + ',' + cy + ' ' + (x + NW / 2) + ',' + (y + NH + 6) + ' ' + (x - 4) + ',' + cy + '" fill="' + c + '22" stroke="' + c + '" stroke-width="2.2"/>';
    else if (n.kind === 'start' || n.kind === 'end') shape = '<rect class="wf-shape" x="' + x + '" y="' + y + '" width="' + NW + '" height="' + NH + '" rx="' + NH / 2 + '" fill="' + c + '2e" stroke="' + c + '" stroke-width="2.2"/>';
    else shape = '<rect class="wf-shape" x="' + x + '" y="' + y + '" width="' + NW + '" height="' + NH + '" rx="14" fill="' + c + '1f" stroke="' + c + '" stroke-width="2"' + (n.kind === 'auto' ? ' stroke-dasharray="7 4"' : '') + '/>';
    const bar = n.kind === 'step' || n.kind === 'auto' ? '<rect x="' + x + '" y="' + (y + 14) + '" width="5" height="' + (NH - 28) + '" rx="2.5" fill="' + c + '"/>' : '';
    const tat = n.tat ? '<g class="wf-tat"><rect x="' + (x + NW - 54) + '" y="' + (y - 11) + '" width="58" height="19" rx="9.5" fill="' + c + '"/><text x="' + (x + NW - 25) + '" y="' + (y + 2.5) + '" text-anchor="middle" font-size="10.5" font-weight="800" fill="#fff">' + esc(String(n.tat).slice(0, 9)) + '</text></g>' : '';
    const bolt = n.kind === 'auto' ? '<text x="' + (x + 14) + '" y="' + (y + 16) + '" font-size="12" fill="' + c + '">⚡</text>' : '';
    const np = picsOf(n).length, bx = x + (n.kind === 'start' || n.kind === 'end' ? 20 : 10), by = y + NH - 21;
    const pic = np ? '<g class="wf-pic" transform="translate(' + bx + ',' + by + ')"><rect width="31" height="17" rx="6" class="wf-picbg"/><rect x="5" y="4" width="10" height="8" rx="1.6" fill="none" stroke="#fff" stroke-width="1.3"/><path d="M6.5 10.5 L9 7.8 L10.8 9.6 L12 8.5 L13.8 10.5" fill="none" stroke="#fff" stroke-width="1.1"/><text x="18" y="12.4" font-size="9.5" font-weight="800" fill="#fff">' + np + '</text></g>' : '';
    return '<g class="wf-node k-' + n.kind + (np ? ' has-pic' : '') + (opts && opts.sel === n.id ? ' sel' : '') + '" data-n="' + esc(n.id) + '" style="--c:' + c + '">' + shape + bar + bolt + pic
      + '<text class="wf-nl" x="' + (x + NW / 2) + '" y="' + tStart + '" text-anchor="middle" font-size="13.5" font-weight="700">'
      + label.map((t, i) => '<tspan x="' + (x + NW / 2) + '" dy="' + (i ? lineH : 0) + '">' + esc(t) + '</tspan>').join('') + '</text>'
      + (sub ? '<text class="wf-ns" x="' + (x + NW / 2) + '" y="' + (tStart + (label.length - 1) * lineH + 17) + '" text-anchor="middle" font-size="10.5" font-weight="600">' + esc(sub) + '</text>' : '') + tat + '</g>';
  }
  // the SVG of a flow slide. opts: { sel, edit, anim } (anim = start hidden, the presenter reveals it)
  function flowSVG(slide, L, opts) {
    opts = opts || {};
    const vb = [L.left, L.top, L.width, L.height].map(v => Math.round(v)).join(' ');
    let h = '<svg class="wf-svg' + (opts.anim ? ' wf-anim' : '') + (opts.edit ? ' wf-edit' : '') + '" viewBox="' + vb + '" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">'
      + '<defs><marker id="wfar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,1 L10,5 L0,9 z" class="wf-arrow"/></marker>'
      + '<filter id="wfglow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>';
    (L.laneBoxes || []).forEach(b => {
      h += '<g class="wf-lane"><rect x="' + (L.left - 4) + '" y="' + b.y + '" width="' + (L.width + 8) + '" height="' + b.h + '" rx="12" fill="' + (b.lane.color || '#888') + '14" stroke="' + (b.lane.color || '#888') + '40"/>'
        + '<rect x="' + (L.left - 4) + '" y="' + b.y + '" width="' + (LANE_HEAD - 22) + '" height="' + b.h + '" rx="12" fill="' + (b.lane.color || '#888') + '33"/>'
        + '<text class="wf-lt" x="' + (L.left + (LANE_HEAD - 22) / 2 - 4) + '" y="' + (b.y + b.h / 2) + '" text-anchor="middle" font-size="12.5" font-weight="800" fill="' + (b.lane.color || '#888') + '">'
        + wrapText(b.lane.label, 13, 3).map((t, i, a) => '<tspan x="' + (L.left + (LANE_HEAD - 22) / 2 - 4) + '" dy="' + (i === 0 ? -(a.length - 1) * 7 : 15) + '">' + esc(t) + '</tspan>').join('') + '</text></g>';
    });
    L.edges.forEach((E, i) => {
      h += '<g class="wf-edge' + (E.back ? ' back' : '') + '" data-e="' + esc(E.e.id) + '" data-from="' + esc(E.e.from) + '" data-to="' + esc(E.e.to) + '">'
        + '<path class="wf-hit" d="' + E.d + '"/><path class="wf-line" d="' + E.d + '" marker-end="url(#wfar)"' + (opts.anim ? ' pathLength="1"' : '') + '/><path class="wf-flow" d="' + E.d + '"/>'
        + (E.e.label ? '<g class="wf-lab"><rect x="' + (E.lx - 4 - String(E.e.label).length * 3.4) + '" y="' + (E.ly - 10) + '" width="' + (8 + String(E.e.label).length * 6.8) + '" height="19" rx="9.5"/><text x="' + E.lx + '" y="' + (E.ly + 3.5) + '" text-anchor="middle" font-size="10.5" font-weight="800">' + esc(E.e.label) + '</text></g>' : '') + '</g>';
    });
    L.nodes.forEach(n => { h += nodeSVG(slide, L, n, opts); });
    return h + '<circle class="wf-token" r="9" cx="-50" cy="-50"/></svg>';
  }
  // title / text slides are HTML
  function slideHTML(slide, L, opts) {
    if (slide.type === 'title') return '<div class="wf-title' + (slide.section ? ' sec' : '') + '"><div class="wf-orb a"></div><div class="wf-orb b"></div><h1>' + esc(slide.title) + '</h1>' + (slide.subtitle ? '<p>' + esc(slide.subtitle) + '</p>' : '') + '</div>';
    if (slide.type === 'text') {
      const lines = String(slide.body || '').split('\n').map(s => s.trim()).filter(Boolean);
      return '<div class="wf-text"><h2>' + esc(slide.title) + '</h2>' + (slide.subtitle ? '<p class="sub">' + esc(slide.subtitle) + '</p>' : '')
        + '<ul>' + lines.map((t, i) => '<li style="--i:' + i + '">' + esc(t.replace(/^[-•*]\s*/, '')) + '</li>').join('') + '</ul></div>';
    }
    return '<div class="wf-flowwrap"><div class="wf-head"><h2>' + esc(slide.title) + '</h2>' + (slide.subtitle ? '<p>' + esc(slide.subtitle) + '</p>' : '') + '</div>'
      + '<div class="wf-canvas">' + flowSVG(slide, L, opts) + '</div><div class="wf-callout" hidden></div></div>';
  }

  /* ── PRESENTER ────────────────────────────────────────────────────────────── */
  let P = null;   // the open presentation
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const alive = g => !!P && g === P.gen;   // false once the slide changed or the presentation closed: every animation loop stops
  function present(deck, start) {
    if (P) closePresent();
    const doc = migrate(clone(deck.doc));
    P = { deck, doc, i: Math.max(0, Math.min(start || 0, doc.slides.length - 1)), gen: 0, walk: false, k: -1, notes: false, speed: 1, auto: 0, autoT: 0, laser: false, ov: null, theme: doc.theme === 'light' ? 'light' : 'dark', anim: !matchMedia('(prefers-reduced-motion: reduce)').matches };
    const el = D.createElement('div'); el.id = 'wfp'; el.className = 'wfp t-' + P.theme;
    el.innerHTML = '<div class="wfp-top"><button class="wfp-b" data-a="close" title="Close (Esc)">✕</button><div class="wfp-tt"><b></b><small></small></div><span class="sp"></span>'
      + '<button class="wfp-b" data-a="prev" title="Previous slide (←)">‹</button><span class="wfp-cnt"></span><button class="wfp-b" data-a="next" title="Next (→ / Space)">›</button>'
      + '<button class="wfp-b tg" data-a="walk" title="Walk through step by step (W)">Walk</button>'
      + '<button class="wfp-b tg" data-a="auto" title="Auto-advance the slides">Auto ▸</button>'
      + '<button class="wfp-b" data-a="replay" title="Play the animation again (R)">↻</button>'
      + '<button class="wfp-b tg" data-a="notes" title="Speaker notes (N)">Notes</button>'
      + '<span class="wfp-zoom"><button class="wfp-b" data-a="zout" title="Zoom out (-)">−</button><button class="wfp-b zl" data-a="zfit" title="Fit the whole slide (0)">100%</button><button class="wfp-b" data-a="zin" title="Zoom in (+)">+</button></span>'
      + '<button class="wfp-b" data-a="grid" title="All slides (G)">▦</button>'
      + '<button class="wfp-b tg" data-a="laser" title="Laser pointer (L)">◉</button>'
      + '<button class="wfp-b" data-a="theme" title="Dark / light (T)">◐</button>'
      + '<button class="wfp-b" data-a="full" title="Full screen (F)">⛶</button></div>'
      + '<div class="wfp-stage" id="wfpStage"></div><div class="wfp-notes" id="wfpNotes" hidden></div>'
      + '<div class="wfp-bar"><i id="wfpBar"></i></div><div class="wfp-grid" id="wfpGrid" hidden></div><div class="wfp-laser" id="wfpLaser" hidden></div>';
    D.body.appendChild(el); P.el = el; D.documentElement.classList.add('wfp-open');
    el.addEventListener('click', onClick); D.addEventListener('keydown', onKey, true);
    stageEvents(el.querySelector('#wfpStage')); picEvents(el.querySelector('#wfpStage'));
    el.addEventListener('pointermove', onMove); el.addEventListener('touchstart', ts, { passive: true }); el.addEventListener('touchend', te, { passive: true });
    show(P.i);
    return P;
  }
  function closePresent() {
    if (!P) return; clearTimeout(P.autoT); P.gen++;
    D.removeEventListener('keydown', onKey, true); P.el.remove(); D.documentElement.classList.remove('wfp-open');
    if (D.fullscreenElement) { try { D.exitFullscreen(); } catch (e) { } }
    const cb = P.onClose; P = null; if (cb) cb();
  }
  function slides() { return P.doc.slides; }
  function show(i, fromEnd) {
    if (!P) return;
    i = Math.max(0, Math.min(i, slides().length - 1)); P.i = i; P.k = fromEnd ? Infinity : -1; P.gen++; clearTimeout(P.autoT);
    picClose(); picHide();
    const s = slides()[i], st = $('wfpStage'), L = s.type === 'flow' ? layoutSlide(s) : null; P.L = L; P.s = s;
    st.innerHTML = '<div class="wfp-slide ty-' + s.type + '" style="--accent:' + esc(s.accent || '#0a84ff') + '">' + slideHTML(s, L, { anim: true }) + '</div>';
    P.el.querySelector('.wfp-tt b').textContent = P.deck.title || 'Workflow Slides';
    P.el.querySelector('.wfp-tt small').textContent = s.title || '';
    P.el.querySelector('.wfp-cnt').textContent = (i + 1) + ' / ' + slides().length;
    $('wfpBar').style.width = ((i + 1) * 100 / slides().length) + '%';
    const nb = $('wfpNotes'); nb.innerHTML = s.notes ? esc(s.notes).replace(/\n/g, '<br>') : '<i>No notes for this slide.</i>'; nb.hidden = !P.notes;
    P.el.querySelectorAll('[data-a="walk"]').forEach(b => b.classList.toggle('on', P.walk));
    P.el.classList.toggle('noflow', !L); zoomInit();
    try { if (P.deck.id) history.replaceState(null, '', '#flows/' + P.deck.id + '/' + (i + 1)); } catch (e) { }
    play();
  }
  // build the slide: nodes pop in column by column, each arrow draws when its target appears, then a light travels the flow
  async function play() {
    const g = P.gen, s = P.s, L = P.L, root = P.el.querySelector('.wfp-slide');
    if (!L) { P.el.classList.toggle('walking', false); if (s.type === 'text') { root.classList.add('built'); } else root.classList.add('built'); return autoNext(g, 1800 + (s.type === 'text' ? String(s.body || '').split('\n').length * 500 : 0)); }
    const svg = root.querySelector('svg'); if (!svg) return;
    const nEl = id => svg.querySelector('.wf-node[data-n="' + CSS.escape(id) + '"]'), eEls = L.edges.map(E => svg.querySelector('.wf-edge[data-e="' + CSS.escape(E.e.id) + '"]'));
    const step = (P.anim ? 330 : 0) / P.speed;
    if (P.walk) {   // everything is drawn, quietly; the steps are spotlighted one by one
      L.nodes.forEach(n => nEl(n.id).classList.add('show')); eEls.forEach(e => e && e.classList.add('show', 'done'));
      svg.classList.add('walk'); walkTo(P.k === Infinity ? L.seq.length - 1 : -1, true); return;
    }
    svg.classList.remove('walk');
    for (let k = 0; k < L.seq.length; k++) {
      if (!alive(g)) return;
      const id = L.seq[k], n = nEl(id); if (n) n.classList.add('show');
      L.edges.forEach((E, ei) => { if (E.e.to === id && eEls[ei] && nEl(E.e.from) && nEl(E.e.from).classList.contains('show')) eEls[ei].classList.add('show'); });
      if (step) await wait(step);
    }
    L.edges.forEach((E, ei) => eEls[ei] && eEls[ei].classList.add('show', 'done'));
    if (!alive(g)) return;
    P.built = true;
    if (L.seq.length > 1 && P.anim) tokenLoop(g, svg, L);
    autoNext(g, 2600 + L.seq.length * 380);
  }
  // a light that travels along the arrows from the first step to the last, again and again while the slide is on screen
  async function tokenLoop(g, svg, L) {
    const tok = svg.querySelector('.wf-token'); if (!tok) return;
    const nEl = id => svg.querySelector('.wf-node[data-n="' + CSS.escape(id) + '"]');
    const path = [], seen = new Set(); let cur = L.seq[0];
    while (cur && !seen.has(cur)) { seen.add(cur); path.push(cur); const nx = L.edges.filter(E => E.e.from === cur && !E.back).map(E => E.e.to).filter(t => !seen.has(t)); cur = nx[0]; }
    while (alive(g) && P.walk === false) {
      nEl(path[0]) && nEl(path[0]).classList.add('pulse');
      for (let i = 0; i < path.length - 1 && alive(g); i++) {
        const E = L.edges.find(x => x.e.from === path[i] && x.e.to === path[i + 1]); if (!E) continue;
        const pe = svg.querySelector('.wf-edge[data-e="' + CSS.escape(E.e.id) + '"] .wf-line'); if (!pe) continue;
        await travel(g, tok, pe, 900 / P.speed);
        svg.querySelectorAll('.pulse').forEach(x => x.classList.remove('pulse')); const nn = nEl(path[i + 1]); nn && nn.classList.add('pulse');
      }
      await wait(900 / P.speed); if (!alive(g)) break;
      svg.querySelectorAll('.pulse').forEach(x => x.classList.remove('pulse'));
      tok.setAttribute('cx', -50); tok.setAttribute('cy', -50);
    }
    tok.setAttribute('cx', -50); tok.setAttribute('cy', -50);
  }
  function travel(g, tok, pathEl, ms) {
    return new Promise(res => {
      const len = pathEl.getTotalLength(), t0 = performance.now(); tok.classList.add('on');
      const f = now => { if (!alive(g)) return res(); const u = Math.min(1, (now - t0) / ms), e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2, p = pathEl.getPointAtLength(len * e);
        tok.setAttribute('cx', p.x); tok.setAttribute('cy', p.y); if (u < 1) requestAnimationFrame(f); else res(); };
      requestAnimationFrame(f);
    });
  }
  // WALK-THROUGH: step k spotlights one node with a callout; Space / → goes on, ← goes back, the end moves to the next slide
  function walkTo(k, quiet) {
    const L = P.L, svg = P.el.querySelector('.wfp-slide svg'), co = P.el.querySelector('.wf-callout'); if (!L || !svg) return;
    P.k = k;
    svg.querySelectorAll('.focus,.pulse').forEach(x => x.classList.remove('focus', 'pulse'));
    svg.classList.toggle('spot', k >= 0);
    if (k < 0 || k >= L.seq.length) { if (co) co.hidden = true; return; }
    const id = L.seq[k], n = L.byId[id], el = svg.querySelector('.wf-node[data-n="' + CSS.escape(id) + '"]'); el && el.classList.add('focus');
    zoomTo(id);
    svg.querySelectorAll('.wf-edge').forEach(e => e.classList.toggle('lit', e.getAttribute('data-to') === id && L.seq.indexOf(e.getAttribute('from') || e.getAttribute('data-from')) < k));
    const tok = svg.querySelector('.wf-token'), inc = L.edges.find(E => E.e.to === id && L.seq.indexOf(E.e.from) === k - 1) || L.edges.find(E => E.e.to === id && !E.back);
    if (!quiet && tok && inc && P.anim) { const pe = svg.querySelector('.wf-edge[data-e="' + CSS.escape(inc.e.id) + '"] .wf-line'), g = P.gen; if (pe) travel(g, tok, pe, 650 / P.speed).then(() => { if (alive(g)) { tok.setAttribute('cx', -50); tok.setAttribute('cy', -50); } }); }
    const lane = (P.s.lanes || []).find(l => l.id === n.lane), outs = L.edges.filter(E => E.e.from === id).map(E => (E.e.label ? E.e.label + ' → ' : '→ ') + (L.byId[E.e.to] || {}).label);
    if (co) {
      // the callout goes to the side / end of the slide the spotlighted step is NOT in, so it never covers it
      try { const w = co.parentElement.getBoundingClientRect(), r = el.getBoundingClientRect(); const right = (r.left + r.width / 2) > (w.left + w.width / 2), low = (r.top + r.height / 2) > (w.top + w.height / 2);
        co.style.left = right ? '6px' : 'auto'; co.style.right = right ? 'auto' : '6px'; co.style.top = low ? '56px' : 'auto'; co.style.bottom = low ? 'auto' : '6px'; } catch (e) { }
      co.hidden = false;
      co.innerHTML = '<div class="n">Step ' + (k + 1) + ' of ' + L.seq.length + '</div><h3>' + esc(n.label) + '</h3>'
        + ((lane ? lane.label : n.sub) ? '<div class="who">' + esc(lane ? lane.label : n.sub) + (n.tat ? ' · ⏱ ' + esc(n.tat) : '') + '</div>' : (n.tat ? '<div class="who">⏱ ' + esc(n.tat) + '</div>' : ''))
        + (n.desc ? '<p>' + esc(n.desc) + '</p>' : '')
        + (picsOf(n).length ? '<div class="pics">' + picsOf(n).map((m, k) => '<img alt="" data-pic-node="' + esc(id) + '" data-pic-i="' + k + '" title="' + esc(m.cap || 'Open full screen') + '" src="' + esc(m.src) + '">').join('') + '</div>' : '')
        + (outs.length ? '<div class="nx">' + outs.map(esc).join('<br>') + '</div>' : '');
    }
  }
  function next() {
    if (!P) return;
    if (P.walk && P.L) { const n = P.L.seq.length; if (P.k < n - 1) return walkTo(P.k + 1); if (P.i < slides().length - 1) return show(P.i + 1); return; }
    if (P.i < slides().length - 1) show(P.i + 1);
  }
  function prev() {
    if (!P) return;
    if (P.walk && P.L && P.k > -1) return walkTo(P.k - 1);
    if (P.i > 0) show(P.i - 1, P.walk);
  }
  function autoNext(g, ms) { if (!P || !P.auto || !alive(g)) return; clearTimeout(P.autoT); P.autoT = setTimeout(() => { if (P && alive(g)) { if (P.i < slides().length - 1) show(P.i + 1); else { P.auto = 0; paintToggles(); } } }, Math.max(P.auto * 1000, ms)); }
  function paintToggles() {
    if (!P) return;
    const on = (a, v) => { const b = P.el.querySelector('[data-a="' + a + '"]'); if (b) b.classList.toggle('on', !!v); };
    on('walk', P.walk); on('auto', P.auto); on('notes', P.notes); on('laser', P.laser);
    const ab = P.el.querySelector('[data-a="auto"]'); if (ab) ab.textContent = P.auto ? 'Auto · ' + P.auto + 's' : 'Auto ▸';
  }
  function grid() {
    const g = $('wfpGrid'); if (!g.hidden) { g.hidden = true; return; }
    g.innerHTML = slides().map((s, i) => '<button class="wfp-th' + (i === P.i ? ' on' : '') + '" data-go="' + i + '"><span>' + (i + 1) + '</span><b>' + esc(s.title || '') + '</b><small>' + (s.type === 'flow' ? (s.nodes || []).length + ' steps' : s.type) + '</small></button>').join('');
    g.hidden = false;
  }
  /* STEP PICTURES in the presentation: the mouse over a step that has pictures shows a preview next to the pointer; a click (a tap on a phone)
     opens them full screen (← → next picture, wheel / buttons zoom, drag to move, double-click, Esc closes). */
  function picHide() { const p = $('wfpPrev'); if (p) p.hidden = true; if (P) P.prevFor = ''; }
  function picPreview(nd, e) {
    const id = nd.getAttribute('data-n'), n = P.L && P.L.byId[id], imgs = picsOf(n); if (!imgs.length) return picHide();
    let p = $('wfpPrev'); if (!p) { p = D.createElement('div'); p.id = 'wfpPrev'; p.className = 'wfp-prev'; P.el.appendChild(p); }
    if (P.prevFor !== id) {
      P.prevFor = id;
      p.innerHTML = '<img alt="" src="' + esc(imgs[0].src) + '"><div class="pc"><b>' + esc(n.label) + '</b>' + (imgs[0].cap ? '<span>' + esc(imgs[0].cap) + '</span>' : '')
        + '<small>' + imgs.length + ' picture' + (imgs.length > 1 ? 's' : '') + ' · click to open full screen</small></div>';
    }
    p.hidden = false;
    const w = p.offsetWidth, h = p.offsetHeight, vw = innerWidth, vh = innerHeight;
    let x = e.clientX + 18, y = e.clientY + 18; if (x + w > vw - 8) x = e.clientX - w - 18; if (y + h > vh - 8) y = e.clientY - h - 18;
    p.style.transform = 'translate(' + Math.max(8, x) + 'px,' + Math.max(8, y) + 'px)';
  }
  function picEvents(st) {
    st.addEventListener('pointermove', e => {
      if (!P || P.lb || e.pointerType === 'touch' || (e.buttons && P.dragged)) return;
      const nd = e.target.closest && e.target.closest('.wf-node.has-pic'); if (nd) picPreview(nd, e); else picHide();
    });
    st.addEventListener('pointerleave', picHide);
  }
  function picOpen(nodeId, idx) {
    const n = P.L && P.L.byId[nodeId], imgs = picsOf(n); if (!imgs.length) return;
    picHide(); if (P.lb) picClose();
    const lb = D.createElement('div'); lb.className = 'wfp-lb'; lb.id = 'wfpLb';
    lb.innerHTML = '<div class="lb-top"><b class="lb-t"></b><span class="lb-c"></span><span class="sp"></span><button data-lb="out" title="Zoom out (-)">−</button><button data-lb="in" title="Zoom in (+)">+</button><button data-lb="tab" title="Open the picture in a new tab">Open</button><button data-lb="close" title="Close (Esc)">✕</button></div>'
      + '<div class="lb-stage"><button class="lb-nav prev" data-lb="prev">‹</button><img class="lb-img" alt="" draggable="false"><button class="lb-nav next" data-lb="next">›</button></div><div class="lb-cap"></div><div class="lb-strip"></div>';
    P.el.appendChild(lb); P.lb = { el: lb, imgs, i: 0, k: 1, x: 0, y: 0, label: n.label };
    lb.addEventListener('click', lbClick); lb.addEventListener('wheel', e => { e.preventDefault(); lbZoom(Math.exp(-e.deltaY * 0.0018)); }, { passive: false });
    const img = lb.querySelector('.lb-img');
    img.addEventListener('dblclick', () => { if (P.lb.k > 1.05) { P.lb.k = 1; P.lb.x = P.lb.y = 0; } else P.lb.k = 2.4; lbPaint(); });
    let drag = null;
    img.addEventListener('pointerdown', e => { if (P.lb.k <= 1.01) return; drag = { x: e.clientX, y: e.clientY, ox: P.lb.x, oy: P.lb.y }; try { img.setPointerCapture(e.pointerId); } catch (x) { } });
    img.addEventListener('pointermove', e => { if (!drag) return; P.lb.x = drag.ox + e.clientX - drag.x; P.lb.y = drag.oy + e.clientY - drag.y; lbPaint(); });
    ['pointerup', 'pointercancel'].forEach(t => img.addEventListener(t, () => { drag = null; }));
    lbShow(Math.max(0, Math.min(idx || 0, imgs.length - 1)));
  }
  function lbShow(i) {
    const L = P.lb; if (!L) return; L.i = (i + L.imgs.length) % L.imgs.length; L.k = 1; L.x = L.y = 0;
    const it = L.imgs[L.i], el = L.el;
    el.querySelector('.lb-img').src = it.src; el.querySelector('.lb-t').textContent = L.label;
    el.querySelector('.lb-c').textContent = L.imgs.length > 1 ? (L.i + 1) + ' / ' + L.imgs.length : '';
    el.querySelector('.lb-cap').textContent = it.cap || ''; el.querySelector('.lb-cap').hidden = !it.cap;
    el.querySelectorAll('.lb-nav').forEach(b => { b.hidden = L.imgs.length < 2; });
    el.querySelector('.lb-strip').innerHTML = L.imgs.length > 1 ? L.imgs.map((m, k) => '<img alt="" data-lb-i="' + k + '" class="' + (k === L.i ? 'on' : '') + '" src="' + esc(m.src) + '">').join('') : '';
    lbPaint();
  }
  function lbPaint() { const L = P.lb; if (!L) return; const img = L.el.querySelector('.lb-img'); img.style.transform = 'translate(' + L.x + 'px,' + L.y + 'px) scale(' + L.k + ')'; img.style.cursor = L.k > 1.01 ? 'grab' : 'zoom-in'; }
  function lbZoom(f) { const L = P.lb; if (!L) return; L.k = Math.max(1, Math.min(8, L.k * f)); if (L.k <= 1.01) { L.k = 1; L.x = L.y = 0; } lbPaint(); }
  function picClose() { if (P && P.lb) { P.lb.el.remove(); P.lb = null; } }
  function lbClick(e) {
    const b = e.target.closest('[data-lb]'), th = e.target.closest('[data-lb-i]');
    if (th) return lbShow(Number(th.getAttribute('data-lb-i')));
    if (!b) { if (e.target.classList.contains('lb-stage')) picClose(); return; }
    const a = b.getAttribute('data-lb');
    if (a === 'close') picClose(); else if (a === 'prev') lbShow(P.lb.i - 1); else if (a === 'next') lbShow(P.lb.i + 1);
    else if (a === 'in') lbZoom(1.4); else if (a === 'out') lbZoom(1 / 1.4);
    else if (a === 'tab') { try { W.open(P.lb.imgs[P.lb.i].src, '_blank', 'noopener'); } catch (x) { } }
  }
  function onClick(e) {
    const ci = e.target.closest && e.target.closest('[data-pic-node]');
    if (ci && P && !P.lb) { picOpen(ci.getAttribute('data-pic-node'), Number(ci.getAttribute('data-pic-i'))); return; }
    const pn = e.target.closest && e.target.closest('.wf-node.has-pic');
    if (pn && !P.dragged && !P.lb) { picOpen(pn.getAttribute('data-n'), 0); return; }
    const b = e.target.closest('[data-a]'), go = e.target.closest('[data-go]');
    if (go) { $('wfpGrid').hidden = true; return show(Number(go.getAttribute('data-go'))); }
    if (!b) { if (P.dragged) { P.dragged = false; return; } if (e.target.closest('.wfp-stage') && P.walk) next(); return; }
    const a = b.getAttribute('data-a');
    if (a === 'close') closePresent(); else if (a === 'next') next(); else if (a === 'prev') prev();
    else if (a === 'walk') { P.walk = !P.walk; P.auto = 0; paintToggles(); show(P.i); }
    else if (a === 'auto') { P.auto = P.auto ? (P.auto === 8 ? 15 : P.auto === 15 ? 30 : 0) : 8; if (P.auto) P.walk = false; paintToggles(); show(P.i); }
    else if (a === 'zin') zoomBy(1.35); else if (a === 'zout') zoomBy(1 / 1.35); else if (a === 'zfit') zoomFit();
    else if (a === 'replay') show(P.i);
    else if (a === 'notes') { P.notes = !P.notes; $('wfpNotes').hidden = !P.notes; paintToggles(); }
    else if (a === 'grid') grid();
    else if (a === 'laser') { P.laser = !P.laser; $('wfpLaser').hidden = !P.laser; paintToggles(); }
    else if (a === 'theme') { P.theme = P.theme === 'dark' ? 'light' : 'dark'; P.el.className = 'wfp t-' + P.theme + (P.walk ? ' walking' : ''); }
    else if (a === 'full') { if (D.fullscreenElement) D.exitFullscreen(); else if (P.el.requestFullscreen) P.el.requestFullscreen().catch(() => { }); }
  }
  function onKey(e) {
    if (!P) return; const t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    const k = e.key; let used = true;
    if (P.lb) {   // the full-screen picture owns the keys
      if (k === 'Escape') picClose(); else if (k === 'ArrowRight' || k === ' ') lbShow(P.lb.i + 1); else if (k === 'ArrowLeft') lbShow(P.lb.i - 1);
      else if (k === '+' || k === '=') lbZoom(1.4); else if (k === '-' || k === '_') lbZoom(1 / 1.4); else if (k === '0') { P.lb.k = 1; P.lb.x = P.lb.y = 0; lbPaint(); } else used = false;
      if (used) { e.preventDefault(); e.stopPropagation(); } return;
    }
    if (k === 'Escape') { if (!$('wfpGrid').hidden) $('wfpGrid').hidden = true; else closePresent(); }
    else if (k === 'ArrowRight' || k === ' ' || k === 'PageDown' || k === 'Enter') next();
    else if (k === 'ArrowLeft' || k === 'PageUp' || k === 'Backspace') prev();
    else if (k === 'Home') show(0); else if (k === 'End') show(slides().length - 1);
    else if (/^[wW]$/.test(k)) { P.walk = !P.walk; P.auto = 0; paintToggles(); show(P.i); }
    else if (/^[nN]$/.test(k)) { P.notes = !P.notes; $('wfpNotes').hidden = !P.notes; paintToggles(); }
    else if (/^[gG]$/.test(k)) grid();
    else if (/^[rR]$/.test(k)) show(P.i);
    else if (/^[lL]$/.test(k)) { P.laser = !P.laser; $('wfpLaser').hidden = !P.laser; paintToggles(); }
    else if (/^[tT]$/.test(k)) { P.theme = P.theme === 'dark' ? 'light' : 'dark'; P.el.className = 'wfp t-' + P.theme; }
    else if (/^[fF]$/.test(k)) { if (D.fullscreenElement) D.exitFullscreen(); else if (P.el.requestFullscreen) P.el.requestFullscreen().catch(() => { }); }
    else if (k === '+' || k === '=') zoomBy(1.35);
    else if (k === '-' || k === '_') zoomBy(1 / 1.35);
    else if (k === '0') zoomFit();
    else if (k === ']') { P.speed = Math.min(3, P.speed + 0.25); }
    else if (k === '[') { P.speed = Math.max(0.4, P.speed - 0.25); }
    else used = false;
    if (used) { e.preventDefault(); e.stopPropagation(); }
  }
  function onMove(e) { if (!P || !P.laser) return; const l = $('wfpLaser'); l.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)'; }
  let tx = 0, ty = 0;
  function ts(e) { tx = e.changedTouches[0].clientX; ty = e.changedTouches[0].clientY; }
  function te(e) { if (P && P.z && P.z.k > 1.02) return; const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty; if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { dx < 0 ? next() : prev(); } }

  /* ZOOM (flow slides): the drawing is a vector, so zooming moves the viewBox (always sharp). Wheel = zoom at the pointer, drag (or one finger) = move
     when zoomed, two fingers = pinch, double-click / double-tap = in / back, + - 0 and the buttons. A new slide starts at 100 %; in the walk-through the
     view follows the spotlighted step while zoomed. */
  const ZMAX = 6;
  const zsvg = () => P && P.el.querySelector('.wfp-slide svg.wf-svg');
  function zoomInit() {
    const svg = zsvg(); P.z = null; P.ptrs = {}; P.dragged = false;
    const lab = P.el.querySelector('.wfp-zoom .zl'); if (lab) lab.textContent = '100%';
    if (!svg) return;
    const v = svg.getAttribute('viewBox').split(' ').map(Number);
    P.z = { x: v[0], y: v[1], w: v[2], h: v[3], k: 1, cx: v[0] + v[2] / 2, cy: v[1] + v[3] / 2 };
    svg.style.touchAction = 'none';
  }
  function zoomApply() {
    const z = P.z, svg = zsvg(); if (!z || !svg) return;
    z.k = Math.max(1, Math.min(ZMAX, z.k));
    const w = z.w / z.k, h = z.h / z.k;
    z.cx = Math.max(z.x + w / 2, Math.min(z.x + z.w - w / 2, z.cx)); z.cy = Math.max(z.y + h / 2, Math.min(z.y + z.h - h / 2, z.cy));
    if (z.k <= 1.0001) { z.cx = z.x + z.w / 2; z.cy = z.y + z.h / 2; }
    svg.setAttribute('viewBox', [z.cx - w / 2, z.cy - h / 2, w, h].map(n => Math.round(n * 100) / 100).join(' '));
    svg.classList.toggle('zoomed', z.k > 1.001);
    const lab = P.el.querySelector('.wfp-zoom .zl'); if (lab) lab.textContent = Math.round(z.k * 100) + '%';
  }
  function svgXY(svg, cx, cy) { const m = svg.getScreenCTM(); if (!m) return { x: 0, y: 0 }; const p = svg.createSVGPoint(); p.x = cx; p.y = cy; const q = p.matrixTransform(m.inverse()); return { x: q.x, y: q.y }; }
  // zoom by a factor keeping the point under (cx, cy) (screen pixels) where it is; no point = the middle of the drawing
  function zoomBy(f, cx, cy) {
    const svg = zsvg(), z = P && P.z; if (!svg || !z) return;
    if (cx == null) { const r = svg.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; }
    const a = svg.getScreenCTM() ? svgXY(svg, cx, cy) : null;
    z.k *= f; zoomApply();
    if (a) { const b = svgXY(svg, cx, cy); z.cx += a.x - b.x; z.cy += a.y - b.y; zoomApply(); }
  }
  function zoomFit() { if (P && P.z) { P.z.k = 1; zoomApply(); } }
  function zoomTo(id) {   // centre the view on a step (the walk-through, while zoomed)
    const z = P && P.z, L = P && P.L; if (!z || z.k <= 1.01 || !L || !L.pos[id]) return;
    z.cx = L.pos[id].x + NW / 2; z.cy = L.pos[id].y + NH / 2; zoomApply();
  }
  function stageEvents(st) {
    st.addEventListener('wheel', e => { if (!P || !P.z) return; e.preventDefault(); zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0016)), e.clientX, e.clientY); }, { passive: false });
    st.addEventListener('dblclick', e => { if (!P || !P.z) return; if (P.z.k > 1.05) zoomFit(); else zoomBy(2.2, e.clientX, e.clientY); });
    st.addEventListener('pointerdown', e => { const svg = zsvg(); if (!P || !P.z || !svg || !e.target.closest('svg')) return; P.ptrs[e.pointerId] = { x: e.clientX, y: e.clientY }; P.pd = 0; });
    st.addEventListener('pointermove', e => {
      const svg = zsvg(), p = P && P.ptrs && P.ptrs[e.pointerId]; if (!svg || !p || !P.z) return;
      const ids = Object.keys(P.ptrs);
      if (ids.length >= 2) {   // pinch
        const o = P.ptrs[ids.find(i => Number(i) !== e.pointerId)], d0 = Math.hypot(p.x - o.x, p.y - o.y); p.x = e.clientX; p.y = e.clientY;
        const d1 = Math.hypot(p.x - o.x, p.y - o.y); if (d0 > 8 && d1 > 8) zoomBy(d1 / d0, (p.x + o.x) / 2, (p.y + o.y) / 2); P.dragged = true; return;
      }
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (P.z.k <= 1.01) return;
      P.pd = (P.pd || 0) + Math.abs(dx) + Math.abs(dy); if (P.pd < 5) return; if (!P.dragged) { try { st.setPointerCapture(e.pointerId); } catch (x) { } } P.dragged = true; picHide();
      const m = svg.getScreenCTM(); if (!m) return; P.z.cx -= dx / m.a; P.z.cy -= dy / m.d; zoomApply();
    });
    const end = e => { if (P && P.ptrs) delete P.ptrs[e.pointerId]; };
    st.addEventListener('pointerup', end); st.addEventListener('pointercancel', end);
  }

  W.WorkflowDeck = Object.assign(W.WorkflowDeck || {}, {
    DOC_V, KINDS, LANE_COLORS, NW, NH, uid, esc, clone, num, blankSlide, blankDoc, migrate, chainEdges, slideFromFlow, slideFromFms, syncFms, deckFromCatalog,
    SOURCES, fmsLoad, Store, api, layoutSlide, flowSVG, slideHTML, nodeSVG, picsOf, okSrc,
    present, closePresent, presenting: () => !!P, presenter: () => P
  });
})(window);
