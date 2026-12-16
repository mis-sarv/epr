/* ═══════════════════════════════════════════════════════════════════════════════════
   WORKFLOW SLIDES · screens                         (loaded after workflow-deck.js; sop.html#flows)
   HOME    the decks the user may see: Present (everyone), and for the Admin Edit / Share with everyone / Copy / Delete,
           New deck, "Build the full deck" (every ERP workflow + every FMS flow live), Import.
   EDITOR  Admin only: slide list (drag to reorder), the slide drawn live (drag the steps, connect them, click to edit),
           the inspector (slide / step / arrow / bulk "Label | Actor | TAT | Description" lines), undo, save with the
           "someone saved meanwhile" check, present, print / PDF, export / import JSON.
   The server decides who may edit (sopf_save); this file only hides what the user cannot use.
   ═══════════════════════════════════════════════════════════════════════════════════ */
(function (W) {
  'use strict';
  const WD = W.WorkflowDeck, D = document, $ = id => D.getElementById(id);
  const { esc, uid, clone, KINDS, LANE_COLORS, layoutSlide, flowSVG, Store, SOURCES, NW, NH } = WD;
  const say = m => { try { if (typeof toast === 'function') return toast(m); } catch (e) { } try { alert(m); } catch (e) { } };
  const busy = (on, t) => { try { if (typeof W.busy === 'function') W.busy(on, t); } catch (e) { } };
  let CAN = false, HOME_GEN = 0;
  W.WF_IS_ADMIN = () => !!(W.SARV_GATE && W.SARV_GATE.hasRole && W.SARV_GATE.hasRole('ADMIN_PIN'));
  const when = v => { const d = new Date(v); return isNaN(d) ? '' : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }); };

  /* ══ HOME ═════════════════════════════════════════════════════════════════ */
  async function home(manual) {
    const g = ++HOME_GEN, main = $('main');
    // a link #flows/<deck id>[/<slide no>] opens that deck straight away
    const m = /^#flows\/([^\/]+)(?:\/(\d+))?/i.exec(location.hash);
    if (m && !WD.presenting() && !EDM) { try { await openDeck(decodeURIComponent(m[1]), 'present', Math.max(0, Number(m[2] || 1) - 1)); } catch (e) { say(e.message || e); } }
    if (g !== HOME_GEN) return;
    if (!main.firstChild || manual) main.innerHTML = '<div class="empty">Loading the workflow slides…</div>';
    let L;
    try { L = await Store.list(); } catch (e) { main.innerHTML = '<div class="note bad">' + esc(e.message || e) + '</div>'; return; }
    if (g !== HOME_GEN) return;
    CAN = !!L.canEdit;
    const rows = L.rows;
    let h = '<section class="wfh"><div class="wfh-hero"><div><h2>Workflow Slides</h2><p>Every workflow of the ERP as an animated flow chart, step by step. '
      + (CAN ? 'You can edit the slides, and choose who sees each deck.' : 'Open a deck to see how the work flows.') + '</p></div>'
      + (CAN ? '<div class="wfh-act"><button class="btn" onclick="WorkflowDeck.newDeck()">＋ New deck</button><button class="btn ghost" onclick="WorkflowDeck.buildFull()">Build the full deck</button><button class="btn ghost" onclick="WorkflowDeck.importFile()">Import…</button></div>' : '') + '</div>';
    if (Store.notSet) h += '<div class="note warn">Workflow Slides are not set up on the server yet' + (CAN ? ': run <b>sql/SOP_FLOW_DECK_MIGRATION.sql</b> in the Supabase SQL Editor so every user can see the decks. Until then your decks are kept on this device only.' : '.') + '</div>';
    if (!rows.length) h += '<div class="empty">' + (CAN ? 'No deck yet. Press <b>Build the full deck</b> to start from every ERP workflow and every FMS flow, or <b>New deck</b> for an empty one.' : 'No workflow slides have been shared with you yet.') + '</div>';
    h += '<div class="wfh-grid">' + rows.map(r => '<article class="wfh-card" data-id="' + esc(r.id) + '"><div class="t"><b>' + esc(r.title) + '</b>'
      + (CAN ? '<span class="pill ' + (r.audience === 'ALL' ? 'all' : 'adm') + '">' + (r.audience === 'ALL' ? 'Shared with everyone' : 'Admin only (draft)') + '</span>' : '') + '</div>'
      + (r.subtitle ? '<p>' + esc(r.subtitle) + '</p>' : '') + '<small>' + (r.slides || 0) + ' slides' + (r.updatedAt ? ' · updated ' + esc(when(r.updatedAt)) : '') + (r.updatedBy ? ' by ' + esc(r.updatedBy) : '') + '</small>'
      + '<div class="a"><button class="btn" data-do="present">▶ Present</button>'
      + (CAN ? '<button class="btn ghost" data-do="edit">Edit</button><button class="btn ghost" data-do="share">' + (r.audience === 'ALL' ? 'Stop sharing' : 'Share with everyone') + '</button><button class="btn ghost" data-do="copy">Copy</button><button class="btn ghost red" data-do="del">Delete</button>' : '') + '</div></article>').join('') + '</div></section>';
    main.innerHTML = h;
    main.querySelectorAll('.wfh-card').forEach(card => card.addEventListener('click', ev => {
      const b = ev.target.closest('[data-do]'); const id = card.getAttribute('data-id'); if (!b) return;
      const a = b.getAttribute('data-do');
      if (a === 'present') openDeck(id, 'present').catch(e => say(e.message || e));
      else if (a === 'edit') openDeck(id, 'edit').catch(e => say(e.message || e));
      else if (a === 'share') shareDeck(id).catch(e => say(e.message || e));
      else if (a === 'copy') copyDeck(id).catch(e => say(e.message || e));
      else if (a === 'del') delDeck(id, rows.find(r => r.id === id)).catch(e => say(e.message || e));
    }));
  }
  async function openDeck(id, how, at) {
    busy(true, 'Opening…');
    let deck; try { deck = await Store.get(id); } finally { busy(false); }
    deck.doc = WD.migrate(deck.doc);
    if (how === 'edit' && deck.canEdit) return edOpen(deck);
    const p = WD.present(deck, at || 0); p.onClose = () => { try { history.replaceState(null, '', '#flows'); } catch (e) { } if (EDM) return; home(); };
  }
  async function shareDeck(id) {
    const deck = await Store.get(id), to = deck.audience === 'ALL' ? 'ADMIN' : 'ALL';
    if (!confirm(to === 'ALL' ? 'Share "' + deck.title + '" with EVERY user?\n\nAll users with an ERP login will see it under Workflow Slides (read only).' : 'Stop sharing "' + deck.title + '"?\n\nOnly the Admin will see it.')) return;
    busy(true, 'Saving…'); try { deck.audience = to; await Store.save(deck); } finally { busy(false); }
    say(to === 'ALL' ? 'Shared with everyone' : 'Now Admin only'); home(true);
  }
  async function copyDeck(id) {
    const deck = await Store.get(id); busy(true, 'Copying…');
    try { await Store.save({ title: deck.title + ' (copy)', subtitle: deck.subtitle, audience: 'ADMIN', doc: clone(deck.doc) }); } finally { busy(false); }
    say('Copied: it is Admin only until you share it'); home(true);
  }
  async function delDeck(id, row) {
    if (!confirm('Delete the deck "' + (row ? row.title : '') + '"?\n\nIt disappears for everyone. (The server keeps a log.)')) return;
    busy(true, 'Deleting…'); try { await Store.remove(id); } finally { busy(false); }
    say('Deleted'); home(true);
  }
  async function newDeck() {
    const t = prompt('Name of the new deck:', 'Workflow deck'); if (t == null || !t.trim()) return;
    const doc = WD.blankDoc(); doc.slides[0].title = t.trim();
    await createAndEdit({ title: t.trim(), subtitle: '', audience: 'ADMIN', doc });
  }
  async function buildFull() {
    if (!confirm('Build the full deck?\n\nOne slide for every ERP workflow plus every FMS flow with all its steps (read live from FMS Tracking). You can edit everything afterwards.')) return;
    busy(true, 'Reading the FMS flows…');
    let fms = [];
    try { fms = await WD.fmsLoad(); } catch (e) { say('FMS flows could not be read (' + (e.message || e) + '): the ERP workflows are added, add the FMS ones later with Add slides › FMS flows.'); }
    busy(false);
    await createAndEdit({ title: 'Sarv India · All workflows', subtitle: 'ERP workflows and every FMS, step by step', audience: 'ADMIN', doc: WD.deckFromCatalog(fms) });
  }
  async function createAndEdit(deck) {
    busy(true, 'Creating…');
    try { const r = await Store.save(deck); deck.id = r.id; deck.rev = r.rev; } finally { busy(false); }
    edOpen(Object.assign({ canEdit: true }, deck));
  }
  function importFile() {
    const f = D.createElement('input'); f.type = 'file'; f.accept = '.json,application/json';
    f.onchange = async () => {
      const file = f.files && f.files[0]; if (!file) return;
      try {
        const j = JSON.parse(await file.text()), doc = WD.migrate(j.doc || j);
        if (!doc.slides.length) throw new Error('No slides in this file.');
        await createAndEdit({ title: String(j.title || file.name.replace(/\.json$/i, '') || 'Imported deck'), subtitle: j.subtitle || '', audience: 'ADMIN', doc });
      } catch (e) { say('Not imported: ' + (e.message || e)); }
    };
    f.click();
  }

  /* ══ EDITOR ═══════════════════════════════════════════════════════════════ */
  let E = null, EDM = false, DRAG = null;
  const doc = () => E.deck.doc, cur = () => doc().slides[E.i];
  function edOpen(deck) {
    if (E) return;
    EDM = true; deck.doc = WD.migrate(deck.doc);
    E = { deck, i: 0, sel: null, tab: 'slide', undo: [], redo: [], dirty: false, mode: 'select', conn: null, lastPush: 0, saving: false };
    const el = D.createElement('div'); el.id = 'wfe'; el.className = 'wfe';
    el.innerHTML = '<div class="wfe-top"><button class="wfe-b" data-a="close" title="Close">✕</button>'
      + '<input class="wfe-ti" id="wfeTitle" placeholder="Deck title" maxlength="150"><input class="wfe-ti sub" id="wfeSub" placeholder="Subtitle (optional)" maxlength="300">'
      + '<select class="wfe-sel" id="wfeAud" title="Who can see this deck"><option value="ADMIN">Admin only (draft)</option><option value="ALL">Shared with everyone</option></select>'
      + '<span class="sp"></span><button class="wfe-b" data-a="undo" title="Undo (Ctrl+Z)">↶</button><button class="wfe-b" data-a="redo" title="Redo (Ctrl+Y)">↷</button>'
      + '<button class="wfe-b" data-a="add">＋ Add slides</button><button class="wfe-b" data-a="print" title="Print / save as PDF">PDF</button><button class="wfe-b" data-a="export" title="Download as a file">Export</button>'
      + '<button class="wfe-b" data-a="present">▶ Present</button><button class="wfe-b pri" data-a="save" id="wfeSave">Save</button></div>'
      + '<div class="wfe-body"><aside class="wfe-list" id="wfeList"></aside><section class="wfe-mid"><div class="wfe-tools" id="wfeTools"></div><div class="wfe-stage" id="wfeStage"></div></section><aside class="wfe-insp" id="wfeInsp"></aside></div>';
    D.body.appendChild(el); D.documentElement.classList.add('wfe-open');
    $('wfeTitle').value = deck.title || ''; $('wfeSub').value = deck.subtitle || ''; $('wfeAud').value = deck.audience === 'ALL' ? 'ALL' : 'ADMIN';
    if (Store.notSet || deck.local) { $('wfeAud').disabled = true; $('wfeAud').title = 'Sharing needs sql/SOP_FLOW_DECK_MIGRATION.sql'; }
    el.addEventListener('click', edClick); el.addEventListener('input', edInput); el.addEventListener('change', edInput);
    D.addEventListener('keydown', edKey, true); W.addEventListener('beforeunload', edBeforeUnload);
    ['wfeTitle', 'wfeSub', 'wfeAud'].forEach(id => $(id).addEventListener('input', () => { edDirty(); }));
    $('wfeAud').addEventListener('change', edDirty);
    edRender();
  }
  const edBeforeUnload = ev => { if (E && E.dirty) { ev.preventDefault(); ev.returnValue = ''; } };
  function edClose(force) {
    if (!E) return;
    if (E.dirty && !force && !confirm('This deck has unsaved changes.\n\nClose without saving?')) return;
    D.removeEventListener('keydown', edKey, true); W.removeEventListener('beforeunload', edBeforeUnload);
    $('wfe').remove(); D.documentElement.classList.remove('wfe-open'); E = null; EDM = false; DRAG = null;
    try { history.replaceState(null, '', '#flows'); } catch (e) { } home(true);
  }
  function edDirty() { if (!E) return; E.dirty = true; const b = $('wfeSave'); if (b) { b.textContent = 'Save ●'; b.classList.add('dirty'); } }
  // every change goes through push(): the undo stack (changes of one text box within 1.2 s count as one step)
  function edPush(force) {
    const now = Date.now(); if (!force && now - E.lastPush < 1200) { E.lastPush = now; return; }
    E.lastPush = now; E.undo.push(JSON.stringify(doc())); if (E.undo.length > 60) E.undo.shift(); E.redo = []; edDirty();
  }
  function edUndo(redo) {
    const from = redo ? E.redo : E.undo, to = redo ? E.undo : E.redo; if (!from.length) return;
    to.push(JSON.stringify(doc())); E.deck.doc = WD.migrate(JSON.parse(from.pop()));
    if (E.i >= doc().slides.length) E.i = doc().slides.length - 1; E.sel = null; edDirty(); edRender();
  }
  const cell = (slide, id) => (slide.nodes || []).find(n => n.id === id);
  function edRender() { if (!E) return; edList(); edTools(); edStage(); edInsp(); }

  /* slide list */
  function edList() {
    const el = $('wfeList');
    el.innerHTML = '<div class="wfe-lh">Slides <small>' + doc().slides.length + '</small></div>' + doc().slides.map((s, i) => '<div class="wfe-sl' + (i === E.i ? ' on' : '') + '" draggable="true" data-i="' + i + '">'
      + '<span class="no">' + (i + 1) + '</span><span class="ty">' + ({ title: 'T', text: '≡', flow: '⇢' }[s.type] || '•') + '</span><span class="tt">' + esc(s.title || '(no title)') + (s.source ? ' <i title="Read from FMS Tracking">FMS</i>' : '') + '</span>'
      + '<span class="ab"><button data-a="up" title="Move up">▲</button><button data-a="down" title="Move down">▼</button><button data-a="dup" title="Duplicate">⧉</button><button data-a="del" title="Delete">🗑</button></span></div>').join('');
    el.querySelectorAll('.wfe-sl').forEach(r => {
      r.addEventListener('dragstart', ev => { ev.dataTransfer.setData('text/plain', r.getAttribute('data-i')); });
      r.addEventListener('dragover', ev => { ev.preventDefault(); r.classList.add('over'); });
      r.addEventListener('dragleave', () => r.classList.remove('over'));
      r.addEventListener('drop', ev => { ev.preventDefault(); r.classList.remove('over'); const a = Number(ev.dataTransfer.getData('text/plain')), b = Number(r.getAttribute('data-i')); if (a !== b && !isNaN(a)) edMove(a, b); });
    });
  }
  function edMove(a, b) { edPush(true); const s = doc().slides, [x] = s.splice(a, 1); s.splice(b, 0, x); E.i = b; edRender(); }

  /* tools above the stage */
  function edTools() {
    const s = cur(), el = $('wfeTools');
    if (!s || s.type !== 'flow') { el.innerHTML = '<span class="muted">' + (s && s.type === 'title' ? 'Title slide' : 'Text slide') + ': edit it on the right.</span>'; return; }
    el.innerHTML = '<button data-t="step">＋ Step</button><button data-t="decision">◇ Decision</button><button data-t="auto">⚡ System step</button>'
      + '<button data-t="connect" class="' + (E.mode === 'connect' ? 'on' : '') + '">' + (E.mode === 'connect' ? (E.conn ? 'Click the target…' : 'Click the first step…') : '→ Connect') + '</button>'
      + '<button data-t="arrange" title="Forget moved positions: lay the steps out again">Auto-arrange</button>'
      + (s.source ? '<button data-t="sync" title="Read the steps of this FMS again from FMS Tracking">↻ Sync FMS</button>' : '')
      + '<span class="sp"></span><small class="muted">Drag a step to move it · click to edit · Delete removes</small>';
  }
  function edStage() {
    const s = cur(), st = $('wfeStage'); if (!s) { st.innerHTML = ''; return; }
    const L = s.type === 'flow' ? layoutSlide(s) : null;
    st.innerHTML = '<div class="wfp-slide ty-' + s.type + ' wfe-slide t-dark" style="--accent:' + esc(s.accent || '#0a84ff') + '">' + WD.slideHTML(s, L, { edit: true, sel: E.sel && E.sel.type === 'node' ? E.sel.id : null }) + '</div>';
    const svg = st.querySelector('svg'); if (!svg) return;
    if (DRAG && DRAG.vb) svg.setAttribute('viewBox', DRAG.vb);
    if (E.sel && E.sel.type === 'edge') { const e = svg.querySelector('.wf-edge[data-e="' + CSS.escape(E.sel.id) + '"]'); if (e) e.classList.add('sel'); }
    svg.querySelectorAll('.wf-node').forEach(n => n.addEventListener('pointerdown', ev => nodeDown(ev, n.getAttribute('data-n'), svg)));
    svg.querySelectorAll('.wf-edge').forEach(e => e.addEventListener('click', ev => { ev.stopPropagation(); E.sel = { type: 'edge', id: e.getAttribute('data-e') }; E.tab = 'edge'; edStage(); edInsp(); }));
    svg.addEventListener('pointerdown', ev => { if (ev.target === svg || ev.target.closest('.wf-lane')) { E.sel = null; if (E.tab !== 'steps') E.tab = 'slide'; edStage(); edInsp(); } });
  }
  function svgPt(svg, ev) { const m = svg.getScreenCTM(); if (!m) return { x: 0, y: 0 }; const p = svg.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY; const q = p.matrixTransform(m.inverse()); return { x: q.x, y: q.y }; }
  function nodeDown(ev, id, svg) {
    ev.stopPropagation(); const s = cur(), n = cell(s, id); if (!n) return;
    if (E.mode === 'connect') {
      if (!E.conn) { E.conn = id; E.sel = { type: 'node', id }; edTools(); edStage(); return; }
      if (E.conn !== id) { edPush(true); s.edges.push({ id: uid('e'), from: E.conn, to: id, label: '' }); }
      E.conn = null; E.mode = 'select'; E.sel = { type: 'node', id }; E.tab = 'node'; edRender(); return;
    }
    E.sel = { type: 'node', id }; E.tab = 'node';
    const L = layoutSlide(s), p0 = svgPt(svg, ev), pos = L.pos[id];
    DRAG = { id, dx: p0.x - pos.x, dy: p0.y - pos.y, vb: svg.getAttribute('viewBox'), moved: false, svg, pushed: false };
    edStage(); edInsp();
    const mv = e => {
      if (!DRAG) return; const sv = $('wfeStage').querySelector('svg'); if (!sv) return; const p = svgPt(sv, e);
      if (!DRAG.moved && Math.hypot(p.x - (pos.x + DRAG.dx), p.y - (pos.y + DRAG.dy)) < 4) return;
      if (!DRAG.pushed) { edPush(true); DRAG.pushed = true; }
      DRAG.moved = true; n.x = Math.round((p.x - DRAG.dx) / 10) * 10; n.y = Math.round((p.y - DRAG.dy) / 10) * 10;
      if (!DRAG.raf) DRAG.raf = requestAnimationFrame(() => { if (!DRAG) return; DRAG.raf = 0; edStage(); });
    };
    const up = () => { D.removeEventListener('pointermove', mv); D.removeEventListener('pointerup', up); const moved = DRAG && DRAG.moved; DRAG = null; if (moved) { edStage(); edInsp(); } };
    D.addEventListener('pointermove', mv); D.addEventListener('pointerup', up);
  }

  /* inspector */
  const opt = (v, t, sel) => '<option value="' + esc(v) + '"' + (v === sel ? ' selected' : '') + '>' + esc(t) + '</option>';
  function fld(l, html) { return '<label class="f"><span>' + l + '</span>' + html + '</label>'; }
  function edInsp() {
    const s = cur(), el = $('wfeInsp'); if (!s) { el.innerHTML = ''; return; }
    const tabs = [['slide', 'Slide']].concat(s.type === 'flow' ? [['node', 'Step'], ['edge', 'Arrow'], ['steps', 'Bulk steps']] : []);
    if (!tabs.some(t => t[0] === E.tab)) E.tab = 'slide';
    let h = '<div class="wfe-tabs">' + tabs.map(t => '<button data-tab="' + t[0] + '" class="' + (E.tab === t[0] ? 'on' : '') + '">' + t[1] + '</button>').join('') + '</div><div class="wfe-pane">';
    if (E.tab === 'slide') {
      h += fld('Slide type', '<select data-k="type">' + opt('title', 'Title / section', s.type) + opt('flow', 'Workflow (flow chart)', s.type) + opt('text', 'Text points', s.type) + '</select>')
        + fld('Title', '<input data-k="title" value="' + esc(s.title) + '" maxlength="150">') + fld('Subtitle', '<input data-k="subtitle" value="' + esc(s.subtitle || '') + '" maxlength="300">')
        + fld('Accent colour', '<input type="color" data-k="accent" value="' + esc(/^#[0-9a-f]{6}$/i.test(s.accent || '') ? s.accent : '#0a84ff') + '">')
        + fld('Speaker notes <small>(N in the presentation)</small>', '<textarea data-k="notes" rows="4">' + esc(s.notes || '') + '</textarea>');
      if (s.type === 'text') h += fld('Points <small>(one per line)</small>', '<textarea data-k="body" rows="8">' + esc(s.body || '') + '</textarea>');
      if (s.type === 'flow') h += fld('Swimlanes <small>(who does it: one per line; empty = a plain flow)</small>', '<textarea data-lanes rows="5">' + esc((s.lanes || []).map(l => l.label).join('\n')) + '</textarea>')
        + fld('Steps per row <small>(plain flow, 0 = automatic)</small>', '<input type="number" min="0" max="10" data-k="perRow" value="' + esc(s.perRow || 0) + '">')
        + (s.source ? '<div class="note">Read from FMS Tracking (<b>' + esc(s.source.key) + '</b>), last synced ' + esc(when(s.source.syncedAt)) + '. Use <b>↻ Sync FMS</b> after the FMS changes.</div>' : '');
    } else if (E.tab === 'node') {
      const n = E.sel && E.sel.type === 'node' ? cell(s, E.sel.id) : null;
      if (!n) h += '<div class="note">Click a step in the drawing to edit it.</div>';
      else {
        const outs = s.edges.filter(e => e.from === n.id);
        h += fld('Step name', '<input data-n="label" value="' + esc(n.label) + '" maxlength="120">')
          + fld('Kind', '<select data-n="kind">' + Object.keys(KINDS).map(k => opt(k, KINDS[k].label, n.kind)).join('') + '</select>')
          + (s.lanes.length ? fld('Swimlane (who)', '<select data-n="lane">' + opt('', '(none)', n.lane || '') + s.lanes.map(l => opt(l.id, l.label, n.lane || '')).join('') + '</select>') : '')
          + fld('Who / system <small>(shown under the name)</small>', '<input data-n="sub" value="' + esc(n.sub || '') + '" maxlength="80">')
          + fld('Time allowed <small>(TAT)</small>', '<input data-n="tat" value="' + esc(n.tat || '') + '" maxlength="12" placeholder="24 h">')
          + fld('What happens <small>(shown in the walk-through)</small>', '<textarea data-n="desc" rows="4">' + esc(n.desc || '') + '</textarea>')
          + '<div class="f"><span>Pictures of this step <small>(shown on the step in the presentation: hover = preview, click = full screen)</small></span><div class="wfe-pics">'
            + WD.picsOf(n).map(m => '<div class="wfe-pic"><img alt="" src="' + esc(m.src) + '"><input data-cap="' + esc(m.id) + '" value="' + esc(m.cap || '') + '" maxlength="120" placeholder="Caption (optional)"><button class="mini" data-act="pic-del" data-id="' + esc(m.id) + '" title="Remove">✕</button></div>').join('')
            + '<div class="row"><button class="btn ghost sm" data-act="pic-add">＋ Add pictures</button></div></div></div>'
          + fld('Colour', '<input type="color" data-n="color" value="' + esc(/^#[0-9a-f]{6}$/i.test(n.color || '') ? n.color : '#3b82f6') + '"><button class="mini" data-act="nocolor">Default</button>')
          + '<div class="f"><span>Arrows from this step</span>' + (outs.map(e => '<div class="eo"><button data-act="pick-edge" data-id="' + esc(e.id) + '">' + esc(e.label ? e.label + ' → ' : '→ ') + esc((cell(s, e.to) || {}).label || '?') + '</button><button class="mini" data-act="del-edge" data-id="' + esc(e.id) + '">✕</button></div>').join('') || '<small class="muted">none</small>')
          + '<div class="eo add"><select id="wfeNewTo"><option value="">Add arrow to…</option>' + s.nodes.filter(x => x.id !== n.id).map(x => opt(x.id, x.label, '')).join('') + '</select><input id="wfeNewLab" placeholder="label (Yes / No)" maxlength="30"><button class="mini" data-act="add-edge">Add</button></div></div>'
          + '<div class="row"><button class="btn ghost sm" data-act="dup-node">Duplicate</button><button class="btn ghost sm red" data-act="del-node">Delete step</button></div>';
      }
    } else if (E.tab === 'edge') {
      const e = E.sel && E.sel.type === 'edge' ? s.edges.find(x => x.id === E.sel.id) : null;
      if (!e) h += '<div class="note">Click an arrow in the drawing to edit it.</div>';
      else h += fld('Label <small>(Yes / No / Rejected …)</small>', '<input data-e="label" value="' + esc(e.label || '') + '" maxlength="30">')
        + fld('From', '<select data-e="from">' + s.nodes.map(x => opt(x.id, x.label, e.from)).join('') + '</select>') + fld('To', '<select data-e="to">' + s.nodes.map(x => opt(x.id, x.label, e.to)).join('') + '</select>')
        + '<div class="row"><button class="btn ghost sm" data-act="rev-edge">Reverse</button><button class="btn ghost sm red" data-act="del-edge" data-id="' + esc(e.id) + '">Delete arrow</button></div>';
    } else if (E.tab === 'steps') {
      h += '<div class="note">One step per line: <b>Step name | Who | Time | What happens</b> (only the name is needed). They become a chain of arrows.</div>'
        + '<textarea id="wfeBulk" rows="12" placeholder="Raise PR | Requester | 4 h | Items and quantity\nVendor Info | Purchaser | 24 h">' + esc(s.nodes.map(n => [n.label, n.sub || '', n.tat || '', n.desc || ''].join(' | ').replace(/( \| )+$/, '')).join('\n')) + '</textarea>'
        + '<div class="row"><button class="btn sm" data-act="bulk-replace">Replace the steps</button><button class="btn ghost sm" data-act="bulk-append">Add after the last step</button></div>';
    }
    el.innerHTML = h + '</div>';
  }
  function edInput(ev) {
    if (!E) return; const t = ev.target, s = cur(); if (!s) return;
    if (t.id === 'wfeTitle' || t.id === 'wfeSub' || t.id === 'wfeAud' || t.id === 'wfeBulk' || t.id === 'wfeNewTo' || t.id === 'wfeNewLab') return;
    let redraw = true;
    if (t.hasAttribute('data-k')) {
      edPush(); const k = t.getAttribute('data-k'); let v = t.value;
      if (k === 'perRow') v = Number(v) || 0;
      if (k === 'type' && v !== s.type) { s.type = v; if (v === 'flow') { s.lanes = s.lanes || []; s.nodes = s.nodes || []; s.edges = s.edges || []; } if (v === 'text' && s.body == null) s.body = ''; edRender(); return; }
      s[k] = v; edList(); edStage(); redraw = false;
      if (ev.type === 'change') edInsp();
    } else if (t.hasAttribute('data-lanes')) {
      edPush(); const names = t.value.split('\n').map(x => x.trim()).filter(Boolean), old = s.lanes || [];
      s.lanes = names.map((nm, i) => { const o = old.find(l => l.label === nm) || old[i]; return { id: (o && o.id) || ('L' + uid('').slice(0, 5)), label: nm, color: (o && o.color) || LANE_COLORS[i % LANE_COLORS.length] }; });
      const ids = new Set(s.lanes.map(l => l.id)); s.nodes.forEach(n => { if (n.lane && !ids.has(n.lane)) n.lane = ''; });
      edStage(); redraw = false;
    } else if (t.hasAttribute('data-n')) {
      const n = E.sel && cell(s, E.sel.id); if (!n) return; edPush(); n[t.getAttribute('data-n')] = t.value;
      if (t.getAttribute('data-n') === 'lane' && t.value) { const l = s.lanes.find(x => x.id === t.value); if (l && !n.sub) n.sub = l.label; delete n.x; delete n.y; }
      edStage(); edList(); redraw = false; if (ev.type === 'change' && /kind|lane/.test(t.getAttribute('data-n'))) edInsp();
    } else if (t.hasAttribute('data-cap')) {
      const n = E.sel && cell(s, E.sel.id); const m = n && (n.imgs || []).find(x => x.id === t.getAttribute('data-cap')); if (!m) return; edPush(); m.cap = t.value; redraw = false;
    } else if (t.hasAttribute('data-e')) {
      const e = E.sel && s.edges.find(x => x.id === E.sel.id); if (!e) return; edPush(); e[t.getAttribute('data-e')] = t.value; edStage(); redraw = false;
    } else return;
    if (redraw) edRender();
  }

  /* clicks */
  function edClick(ev) {
    if (!E) return; const t = ev.target;
    const sl = t.closest('.wfe-sl');
    if (sl) {
      const i = Number(sl.getAttribute('data-i')), ab = t.closest('[data-a]');
      if (ab) {
        const a = ab.getAttribute('data-a');
        if (a === 'up' && i > 0) edMove(i, i - 1); else if (a === 'down' && i < doc().slides.length - 1) edMove(i, i + 1);
        else if (a === 'dup') { edPush(true); const c = clone(doc().slides[i]); c.id = uid('s'); c.title += ' (copy)'; (c.nodes || []).forEach(n => { n.id = n.id; }); doc().slides.splice(i + 1, 0, c); E.i = i + 1; edRender(); }
        else if (a === 'del') { if (doc().slides.length < 2) return say('A deck needs at least one slide.'); if (!confirm('Delete slide "' + (doc().slides[i].title || i + 1) + '"?')) return; edPush(true); doc().slides.splice(i, 1); E.i = Math.min(E.i, doc().slides.length - 1); E.sel = null; edRender(); }
        return;
      }
      E.i = i; E.sel = null; E.mode = 'select'; E.conn = null; E.tab = 'slide'; edRender(); return;
    }
    const tb = t.closest('[data-t]'), s = cur();
    if (tb && s) {
      const k = tb.getAttribute('data-t');
      if (k === 'step' || k === 'decision' || k === 'auto') {
        edPush(true); const prev = E.sel && E.sel.type === 'node' ? cell(s, E.sel.id) : s.nodes[s.nodes.length - 1];
        const n = { id: uid('n'), label: k === 'decision' ? 'Decision?' : 'New step', sub: '', desc: '', tat: '', lane: prev && prev.lane || '', kind: k === 'decision' ? 'decision' : k === 'auto' ? 'auto' : 'step' };
        s.nodes.push(n); if (prev && prev.kind !== 'end') s.edges.push({ id: uid('e'), from: prev.id, to: n.id, label: '' });
        E.sel = { type: 'node', id: n.id }; E.tab = 'node'; edRender();
      } else if (k === 'connect') { E.mode = E.mode === 'connect' ? 'select' : 'connect'; E.conn = null; edTools(); }
      else if (k === 'arrange') { edPush(true); s.nodes.forEach(n => { delete n.x; delete n.y; }); edRender(); }
      else if (k === 'sync') syncCurrent();
      return;
    }
    const tab = t.closest('[data-tab]'); if (tab) { E.tab = tab.getAttribute('data-tab'); edInsp(); return; }
    const act = t.closest('[data-act]');
    if (act && s) return inspAct(act.getAttribute('data-act'), act, s);
    const top = t.closest('.wfe-top [data-a]');
    if (top) {
      const a = top.getAttribute('data-a');
      if (a === 'close') edClose(); else if (a === 'save') edSave(); else if (a === 'undo') edUndo(false); else if (a === 'redo') edUndo(true);
      else if (a === 'add') addDialog(); else if (a === 'export') edExport(); else if (a === 'print') edPrint();
      else if (a === 'present') { const p = WD.present(edDeck(), E.i); p.onClose = () => { try { history.replaceState(null, '', '#flows'); } catch (e) { } }; }
    }
  }
  function inspAct(a, b, s) {
    const n = E.sel && E.sel.type === 'node' ? cell(s, E.sel.id) : null;
    if (a === 'nocolor' && n) { edPush(true); delete n.color; edRender(); }
    else if (a === 'pic-add' && n) picAdd(n);
    else if (a === 'pic-del' && n) { edPush(true); n.imgs = (n.imgs || []).filter(m => m.id !== b.getAttribute('data-id')); if (!n.imgs.length) delete n.imgs; edRender(); }
    else if (a === 'pick-edge') { E.sel = { type: 'edge', id: b.getAttribute('data-id') }; E.tab = 'edge'; edRender(); }
    else if (a === 'del-edge') { edPush(true); const id = b.getAttribute('data-id'); s.edges = s.edges.filter(e => e.id !== id); if (E.sel && E.sel.id === id) { E.sel = n ? { type: 'node', id: n.id } : null; E.tab = n ? 'node' : 'slide'; } edRender(); }
    else if (a === 'rev-edge') { const e = s.edges.find(x => x.id === (E.sel || {}).id); if (e) { edPush(true); const f = e.from; e.from = e.to; e.to = f; edRender(); } }
    else if (a === 'add-edge' && n) { const to = $('wfeNewTo').value; if (!to) return say('Choose where the arrow goes.'); edPush(true); s.edges.push({ id: uid('e'), from: n.id, to, label: $('wfeNewLab').value.trim() }); edRender(); }
    else if (a === 'del-node' && n) { if (!confirm('Delete the step "' + n.label + '" and its arrows?')) return; edPush(true); s.nodes = s.nodes.filter(x => x.id !== n.id); s.edges = s.edges.filter(e => e.from !== n.id && e.to !== n.id); E.sel = null; E.tab = 'slide'; edRender(); }
    else if (a === 'dup-node' && n) { edPush(true); const c = clone(n); c.id = uid('n'); c.label += ' (copy)'; delete c.ref; if (c.x != null) { c.x += 30; c.y += 30; } s.nodes.push(c); E.sel = { type: 'node', id: c.id }; edRender(); }
    else if (a === 'bulk-replace' || a === 'bulk-append') {
      const lines = $('wfeBulk').value.split('\n').map(x => x.trim()).filter(Boolean); if (!lines.length) return say('Write at least one step.');
      if (a === 'bulk-replace' && s.nodes.length && !confirm('Replace the ' + s.nodes.length + ' steps of this slide (and their arrows) with these ' + lines.length + '?')) return;
      edPush(true);
      const mk = ln => { const p = ln.split('|').map(x => x.trim()); return { id: uid('n'), label: p[0] || 'Step', sub: p[1] || '', tat: p[2] || '', desc: p.slice(3).join(' | '), lane: (s.lanes.find(l => l.label.toLowerCase() === (p[1] || '').toLowerCase()) || {}).id || '', kind: 'step' }; };
      const fresh = lines.map(mk);
      if (a === 'bulk-replace') { s.nodes = fresh; s.edges = WD.chainEdges(fresh); }
      else { const last = s.nodes[s.nodes.length - 1]; s.nodes = s.nodes.concat(fresh); s.edges = s.edges.concat(last ? WD.chainEdges([last].concat(fresh)) : WD.chainEdges(fresh)); }
      if (s.nodes.length) { s.nodes[0].kind = s.nodes[0].kind === 'step' ? 'start' : s.nodes[0].kind; }
      E.tab = 'slide'; edRender();
    }
  }
  async function syncCurrent() {
    const s = cur(); if (!s || !s.source) return;
    busy(true, 'Reading FMS Tracking…');
    try {
      const flows = await WD.fmsLoad(true), f = flows.find(x => x.key === s.source.key);
      if (!f) return say('FMS "' + s.source.key + '" does not exist any more.');
      edPush(true); const r = WD.syncFms(s, f); edRender();
      say('Synced: ' + (r.added.length ? r.added.length + ' step(s) added' : 'no new steps') + (r.removed.length ? ', ' + r.removed.length + ' removed' : '') + '.');
    } catch (e) { say(e.message || e); } finally { busy(false); }
  }

  /* PICTURES: any image file (or several). Each is shrunk to 1600 px (JPEG) and put in the private photo bucket (sarvPhotoUpload); the deck keeps only the
     link. If the upload is not possible the picture is kept inside the deck when it is small, else refused (the deck is limited to 8 MB). */
  const PIC_MAX = 8, PIC_SIDE = 1600, PIC_INLINE = 650 * 1024;
  function picShrink(file) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onerror = () => rej(new Error('The file could not be read.'));
      fr.onload = () => {
        const im = new Image();
        im.onerror = () => rej(new Error('"' + file.name + '" is not a picture this browser can open.'));
        im.onload = () => {
          let w = im.naturalWidth, h = im.naturalHeight; const k = Math.min(1, PIC_SIDE / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k);
          const cv = D.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(im, 0, 0, w, h);
          res(cv.toDataURL('image/jpeg', 0.82));
        };
        im.src = String(fr.result);
      };
      fr.readAsDataURL(file);
    });
  }
  function picAdd(n) {
    const room = PIC_MAX - WD.picsOf(n).length; if (room <= 0) return say('At most ' + PIC_MAX + ' pictures on one step.');
    const f = D.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.multiple = true;
    f.onchange = async () => {
      const files = [...(f.files || [])].slice(0, room); if (!files.length) return;
      busy(true, 'Adding ' + files.length + ' picture' + (files.length > 1 ? 's' : '') + '…');
      const added = []; let failed = 0, inline = 0;
      try {
        for (const file of files) {
          try {
            const data = await picShrink(file); let src = null;
            if (typeof W.sarvPhotoUpload === 'function') { try { src = await W.sarvPhotoUpload(data, 'wf-slides'); } catch (e) { src = null; } }
            if (!src) { if (data.length > PIC_INLINE) { failed++; continue; } src = data; inline++; }
            added.push({ id: uid('p'), src, cap: '' });
          } catch (e) { failed++; }
        }
      } finally { busy(false); }
      if (added.length) { edPush(true); n.imgs = (n.imgs || []).concat(added); edRender(); }
      say((added.length ? added.length + ' picture' + (added.length > 1 ? 's' : '') + ' added' : 'No picture added') + (inline ? ' (kept inside the deck: the photo store could not be reached)' : '') + (failed ? ' · ' + failed + ' could not be added (not a picture, or too big to keep without the photo store)' : ''));
    };
    f.click();
  }

  /* add slides: blank / ERP workflows / FMS flows (live) */
  async function addDialog() {
    const dlg = D.createElement('div'); dlg.className = 'wfe-dlg';
    dlg.innerHTML = '<div class="box"><div class="h"><b>Add slides</b><button data-x>✕</button></div><div class="b" id="wfeAddB">'
      + '<div class="blank"><button data-blank="flow">＋ Blank workflow</button><button data-blank="title">＋ Title / section</button><button data-blank="text">＋ Text points</button></div>'
      + '<div class="srcs">' + SOURCES.map(x => '<button data-src="' + x.key + '">' + esc(x.label) + '</button>').join('') + '</div><div id="wfeAddL"></div></div>'
      + '<div class="f"><span id="wfeAddC"></span><button class="btn ghost" data-x>Cancel</button><button class="btn" id="wfeAddGo" disabled>Add selected</button></div></div>';
    D.body.appendChild(dlg);
    let items = [];
    const done = () => dlg.remove();
    const count = () => { const n = dlg.querySelectorAll('input[data-i]:checked').length; $('wfeAddC').textContent = n ? n + ' selected' : ''; $('wfeAddGo').disabled = !n; };
    dlg.addEventListener('click', async ev => {
      if (ev.target === dlg || ev.target.closest('[data-x]')) return done();
      const bl = ev.target.closest('[data-blank]');
      if (bl) { edPush(true); const s = WD.blankSlide(bl.getAttribute('data-blank')); doc().slides.splice(E.i + 1, 0, s); E.i++; E.sel = null; E.tab = 'slide'; edRender(); return done(); }
      const sr = ev.target.closest('[data-src]');
      if (sr) {
        const src = SOURCES.find(x => x.key === sr.getAttribute('data-src')); $('wfeAddL').innerHTML = '<div class="empty">Reading…</div>';
        try { items = await src.load(); } catch (e) { $('wfeAddL').innerHTML = '<div class="note bad">' + esc(e.message || e) + '</div>'; return; }
        let h = '<label class="all"><input type="checkbox" id="wfeAll"> Select all (' + items.length + ')</label>', grp = null;
        items.forEach((it, i) => { if (it.group !== grp) { grp = it.group; h += '<div class="g">' + esc(grp) + '</div>'; } h += '<label class="it"><input type="checkbox" data-i="' + i + '"><span><b>' + esc(it.label) + '</b><small>' + esc(it.about || '') + '</small></span></label>'; });
        $('wfeAddL').innerHTML = h; count(); return;
      }
      if (ev.target.id === 'wfeAll') { dlg.querySelectorAll('input[data-i]').forEach(c => { c.checked = ev.target.checked; }); count(); return; }
      if (ev.target.matches('input[data-i]')) return count();
      if (ev.target.id === 'wfeAddGo') {
        const picked = [...dlg.querySelectorAll('input[data-i]:checked')].map(c => items[Number(c.getAttribute('data-i'))]); if (!picked.length) return;
        edPush(true); let at = E.i + 1; picked.forEach(it => { doc().slides.splice(at++, 0, it.make()); }); E.i = at - picked.length; E.sel = null; E.tab = 'slide'; edRender(); done(); say(picked.length + ' slide(s) added');
      }
    });
  }

  /* save / export / print */
  const edDeck = () => ({ id: E.deck.id, rev: E.deck.rev, title: ($('wfeTitle').value || '').trim() || 'Workflow deck', subtitle: ($('wfeSub').value || '').trim(), audience: $('wfeAud').value, doc: clone(doc()), local: E.deck.local });
  async function edSave() {
    if (!E || E.saving) return; E.saving = true; const b = $('wfeSave'); b.textContent = 'Saving…';
    const d = edDeck();
    try {
      const r = await Store.save(d); E.deck.id = r.id; E.deck.rev = r.rev; E.deck.local = !!r.local; E.deck.title = d.title; E.dirty = false;
      b.textContent = 'Saved ✓'; b.classList.remove('dirty'); setTimeout(() => { if (E && !E.dirty) b.textContent = 'Save'; }, 1800);
    } catch (e) {
      b.textContent = 'Save ●';
      if (e.code === 'CONFLICT') {
        if (confirm('Someone else saved this deck while you were editing it (' + ((e.data && e.data.updatedBy) || 'another Admin') + ').\n\nSave your version as a NEW copy so nothing is lost?')) {
          try { const r = await Store.save(Object.assign({}, d, { id: null, rev: null, title: d.title + ' (my version)' })); E.deck.id = r.id; E.deck.rev = r.rev; E.dirty = false; b.textContent = 'Saved ✓'; say('Saved as a copy'); } catch (x) { say(x.message || x); }
        }
      } else say('Not saved: ' + (e.message || e));
    } finally { E.saving = false; }
  }
  function edExport() {
    const d = edDeck(), blob = new Blob([JSON.stringify({ app: 'sarv-workflow-deck', title: d.title, subtitle: d.subtitle, doc: d.doc }, null, 1)], { type: 'application/json' });
    const a = D.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (d.title || 'workflow-deck').replace(/[^\w\-]+/g, '_') + '.json'; D.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  function edPrint() { printDeck(edDeck()); }
  // one landscape page per slide, every step visible (no animation): Print → Save as PDF
  function printDeck(deck) {
    const old = $('wfPrint'); if (old) old.remove();
    const el = D.createElement('div'); el.id = 'wfPrint';
    el.innerHTML = WD.migrate(clone(deck.doc)).slides.map((s, i) => { const L = s.type === 'flow' ? layoutSlide(s) : null;
      return '<section class="wfpr"><div class="wfp-slide t-light ty-' + s.type + ' built" style="--accent:' + esc(s.accent || '#0a84ff') + '">' + WD.slideHTML(s, L, {}) + '</div><footer>' + esc(deck.title) + ' · ' + (i + 1) + '</footer></section>'; }).join('');
    D.body.appendChild(el); D.documentElement.classList.add('wf-printing');
    const end = () => { D.documentElement.classList.remove('wf-printing'); el.remove(); W.removeEventListener('afterprint', end); };
    W.addEventListener('afterprint', end); setTimeout(() => W.print(), 150);
  }
  function edKey(ev) {
    if (!E || WD.presenting()) return;
    const t = ev.target, typing = t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
    if ((ev.ctrlKey || ev.metaKey) && /^s$/i.test(ev.key)) { ev.preventDefault(); return edSave(); }
    if ((ev.ctrlKey || ev.metaKey) && /^z$/i.test(ev.key) && !typing) { ev.preventDefault(); return edUndo(ev.shiftKey); }
    if ((ev.ctrlKey || ev.metaKey) && /^y$/i.test(ev.key) && !typing) { ev.preventDefault(); return edUndo(true); }
    if (ev.key === 'Escape' && !D.querySelector('.wfe-dlg')) { if (E.mode === 'connect') { E.mode = 'select'; E.conn = null; edTools(); } return; }
    if (typing) return;
    const s = cur();
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && s && E.sel) {
      ev.preventDefault();
      if (E.sel.type === 'node') { const n = cell(s, E.sel.id); if (n && confirm('Delete the step "' + n.label + '" and its arrows?')) { edPush(true); s.nodes = s.nodes.filter(x => x.id !== n.id); s.edges = s.edges.filter(e => e.from !== n.id && e.to !== n.id); E.sel = null; edRender(); } }
      else { edPush(true); s.edges = s.edges.filter(e => e.id !== E.sel.id); E.sel = null; edRender(); }
    }
  }

  Object.assign(WD, { home, newDeck, buildFull, importFile, openDeck, printDeck, edit: edOpen, closeAll: () => { if (E) edClose(true); if (WD.presenting()) WD.closePresent(); }, active: () => !!(E || WD.presenting()) });
})(window);
