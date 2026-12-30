/* ═══════════════════════════════════════════════════════════════════════════════════
   FMS TRACKING · DOCUMENT LINKS WITH A DIRECT PREVIEW            (fms-tracking.html loads this after fms-followup.js)       2026-12-16
   Every document a row is about (PR, PO, Store Inward / Outward bill with its Original Invoice, Packing Slip, the Store Gate Pass bill) is a
   small "PDF" button in the row sheet: under the step it belongs to, and together in a Documents card at the top. Pressing it opens the PDF
   in a full-screen preview (pdf.js, pages one under the other, zoom − / +, Open in a new tab, Download), no download first.
   WHERE THE FILES ARE: public.pdf_documents (document_no, document_type, variant, public_url), the same index the ERP Print History and the
   mobile app read; the private buckets are signed by offline-sync.js on the fly. A document without a file (older entry, never made) shows
   greyed and says so when pressed.
   FUTURE: a new FMS or step = one entry in DX_RULES (which numbers of the row belong to which step); a new kind of document = one entry in
   DX_KIND (which pdf_documents type / variant it is). Nothing else.
   The page's helpers (S, esc, toast, fmt, tim) are used only when a button is pressed, never while this file loads.
   ═══════════════════════════════════════════════════════════════════════════════════ */
(function (G) {
  'use strict';
  /* kind → how its file is found in pdf_documents: type, the variants in the order they are tried, the button's words */
  const DX_KIND = {
    PR:      { type: 'REQUIREMENT', variants: ['REQUIREMENT'], label: 'PR' },
    PO:      { type: 'PO', variants: ['PO'], label: 'PO' },
    INWARD:  { type: 'INWARD', variants: ['SINGLE', 'TWO_PAGE'], label: 'Store Inward bill', extra: { variants: ['INVOICE'], label: 'Original Invoice' } },
    OUTWARD: { type: 'OUTWARD', variants: ['SINGLE', 'TWO_PAGE'], label: 'Store Outward bill', extra: { variants: ['INVOICE'], label: 'Original Document' } },
    GATEPASS:{ type: 'OUTWARD', variants: ['SINGLE', 'TWO_PAGE'], label: 'Store Gate Pass (Store bill)' },
    SLIP:    { type: 'PACKING_SLIP', variants: ['PACKING_BILLED_FULL', 'PACKING_NON-BILL_FULL', 'PACKING_BILLED_ORIGINAL', 'PACKING_NON-BILL_ORIGINAL'], label: 'Packing Slip' }
  };
  const split = v => String(v == null ? '' : v).split(/\s*[,;]\s*/).map(x => x.trim()).filter(Boolean);
  const uniq = list => { const seen = {}, out = []; list.forEach(d => { const k = d.kind + '|' + d.no; if (d.no && !seen[k]) { seen[k] = 1; out.push(d); } }); return out; };
  const D = (kind, no) => ({ kind, no: String(no || '').trim() });
  /* which documents belong to a step: (r = the server row, code = the step) → [{kind, no}] ; code === '*' = every document of the row.
     The row fields are the ones the page's own steps already read (prpo.prs / pos, steps.STORE.docNo, docNo, slips ...). */
  const st_ = (r, k) => (r.steps || {})[k];
  const prNos = r => ((r.prpo && r.prpo.prs) || []).map(p => p.no);
  const poNos = r => ((r.prpo && r.prpo.pos) || []).map(p => p.no);
  const DX_RULES = {
    inward: (r, code) => {
      const prs = prNos(r).map(n => D('PR', n)), pos = poNos(r).map(n => D('PO', n)), bill = D('INWARD', (st_(r, 'STORE') || {}).docNo || r.docNo);
      const map = { PR: prs, FB_PICK: prs, FB_APPR: prs, VENDOR: prs, PO_GEN: pos, PO_MD: pos, PO_SENT: pos, STORE: [bill], REQ_INFORM: [bill].concat(prs),
        MD_APPR: [bill], GM: [bill], EA: [bill], MD1: [bill], DEBIT: [bill], AC: [bill] };
      return code === '*' ? prs.concat(pos, [bill]) : (map[code] || []);
    },
    ginward: (r, code) => {
      const refs = split(r.ref).map(n => D(String(r.refType || '').toUpperCase() === 'PR' ? 'PR' : 'PO', n)), bill = D('INWARD', (st_(r, 'STORE') || {}).docNo);
      return code === '*' ? refs.concat([bill]) : code === 'GATE_IN' ? refs : code === 'STORE' ? [bill] : [];
    },
    storeout: (r, code) => {
      const bill = D('OUTWARD', r.docNo), pass = D('GATEPASS', r.docNo);
      return code === '*' ? [bill] : code === 'STORE_ENTRY' ? [bill] : code === 'GATE_OUT' ? [pass] : [];
    },
    dispatch: (r, code) => {
      const slips = (((st_(r, 'LOADING') || {}).slips) || []).map(x => D('SLIP', x.no));
      return code === '*' || code === 'LOADING' ? slips : [];
    },
    dispatchout: (r, code) => {
      const slips = (((st_(r, 'SLIP') || {}).slips) || []).map(x => D('SLIP', x.no));
      return code === '*' || ['SLIP', 'OUT_DK', 'TRIPLICATE', 'RECEIVING'].indexOf(code) >= 0 ? slips : [];
    },
    stransfer: (r, code) => {
      const out = D('OUTWARD', (st_(r, 'outward') || {}).no || r.ref), inw = D('INWARD', (st_(r, 'storeIn') || {}).no);
      return code === '*' ? [out, inw] : code === 'TF_OUT' ? [out] : code === 'GATE_OUT' ? [D('GATEPASS', (st_(r, 'outward') || {}).no || r.ref)] : code === 'STORE_IN' ? [inw] : [];
    },
    returnable: (r, code) => {
      const out = D('OUTWARD', r.docNo), inw = D('INWARD', (st_(r, 'STORE') || {}).docNo);
      return code === '*' ? [out, inw] : code === 'OUTWARD' ? [out] : code === 'STORE' ? [inw] : [];
    },
    // a visitor who needed a Store entry (paid job / Working): the Inward bill booked against his gate entry (step STORE)
    visitor: (r, code) => {
      const bill = D('INWARD', (st_(r, 'STORE') || {}).docNo);
      return code === '*' || code === 'STORE' ? [bill] : [];
    }
  };
  const docsFor = (flow, r, code) => { try { const f = DX_RULES[flow]; return f ? uniq(f(r, code || '*')) : []; } catch (e) { return []; } };

  /* ── the file index (pdf_documents) ── */
  const CACHE = {};   // document_no → { at, rows:[{document_type, variant, public_url}] }
  async function dxFind(nos) {
    const want = [...new Set(nos.filter(Boolean))].filter(n => !CACHE[n] || Date.now() - CACHE[n].at > 600000);
    for (let i = 0; i < want.length; i += 60) {
      const part = want.slice(i, i + 60);
      const q = part.map(n => '"' + String(n).replace(/"/g, '') + '"').join(',');
      let rows = [];
      try {
        const r = await fetch(SUPABASE_URL + '/rest/v1/pdf_documents?select=document_no,document_type,variant,public_url&document_no=in.(' + encodeURIComponent(q) + ')&limit=1000',
          { headers: { apikey: SUPABASE_ANON, Authorization: 'Bearer ' + SUPABASE_ANON } });
        if (r.ok) rows = await r.json(); else continue;
      } catch (e) { continue; }
      part.forEach(n => { CACHE[n] = { at: Date.now(), rows: [] }; });
      (rows || []).forEach(x => { if (x && x.public_url && CACHE[x.document_no]) CACHE[x.document_no].rows.push(x); });
    }
  }
  // the files of one document: [{label, url}] (the main one first, then the extra such as the Original Invoice)
  function dxFiles(d) {
    const k = DX_KIND[d.kind], c = CACHE[d.no]; if (!k || !c) return null;
    const pick = (variants, label) => { for (const v of variants) { const f = c.rows.find(x => x.document_type === k.type && x.variant === v) || c.rows.find(x => x.variant === v && !k.type); if (f) return { label, url: f.public_url, variant: v }; } return null; };
    const out = [pick(k.variants, k.label)];
    if (k.extra) out.push(pick(k.extra.variants, k.extra.label));
    return out.filter(Boolean);
  }
  const esc_ = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const chipHtml = d => '<button type="button" class="dx-chip" data-dx="' + esc_(d.kind + '|' + d.no) + '" title="Open the PDF">'
    + '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>'
    + '<span>' + esc_((DX_KIND[d.kind] || {}).label || d.kind) + ' · ' + esc_(d.no) + '</span></button>';
  // HTML the page puts under a step / in the Documents card (the buttons are wired by dxWire after the sheet is drawn)
  G.dxStep = (flow, e, s) => { const l = docsFor(flow, e.r, s.code); return l.length ? '<div class="ln dx-row">' + l.map(chipHtml).join('') + '</div>' : ''; };
  G.dxCard = (flow, e) => { const l = docsFor(flow, e.r, '*'); return l.length ? '<div class="sec">Documents · press to preview the PDF</div><div class="card dx-card">' + l.map(chipHtml).join('') + '</div>' : ''; };
  G.dxWire = (sh, flow, e) => {
    const all = docsFor(flow, e.r, '*');
    const mark = () => sh.querySelectorAll('.dx-chip').forEach(b => {
      const [kind, ...rest] = b.getAttribute('data-dx').split('|'), no = rest.join('|'), f = dxFiles({ kind, no });
      if (f && !f.length) { b.classList.add('dx-none'); b.title = 'No PDF saved for this document'; }
    });
    sh.querySelectorAll('.dx-chip').forEach(b => b.addEventListener('click', async ev => {
      ev.stopPropagation();
      const [kind, ...rest] = b.getAttribute('data-dx').split('|'), no = rest.join('|');
      await dxFind([no]);
      const files = dxFiles({ kind, no });
      if (!files || !files.length) { toast('No PDF is saved for ' + no + ' (an older entry, or its PDF was never made).', true); mark(); return; }
      dxView((DX_KIND[kind] || {}).label + ' · ' + no, files);
    }));
    dxFind(all.map(d => d.no)).then(mark).catch(() => { });   // grey out what has no file, quietly
  };

  /* ── the preview: pdf.js, pages one under the other ── */
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js', WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  let libP = null;
  const dxLib = () => window.pdfjsLib ? Promise.resolve() : (libP = libP || new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = PDFJS; s.async = true;
    s.onload = () => { try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER; ok(); } catch (e) { no(e); } };
    s.onerror = () => { libP = null; no(new Error('The PDF viewer could not be loaded (internet?)')); };
    document.head.appendChild(s);
  }));
  const CSS = '.dx-chip{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--blue,#0a84ff);background:transparent;color:var(--blue,#0a84ff);border-radius:999px;padding:4px 11px;font-size:12px;font-weight:700;cursor:pointer;margin:3px 6px 3px 0;max-width:100%}'
    + '.dx-chip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dx-chip:active{opacity:.7}.dx-chip.dx-none{border-color:var(--muted,#8e8e93);color:var(--muted,#8e8e93);border-style:dashed}'
    + '.dx-row{display:flex;flex-wrap:wrap}.dx-card{padding:8px 12px;display:flex;flex-wrap:wrap}'
    + '#dxv{position:fixed;inset:0;z-index:100000;background:#0b0f1a;color:#fff;display:flex;flex-direction:column;font-family:inherit}'
    + '#dxv .h{display:flex;align-items:center;gap:6px;padding:8px 10px;background:#161c2d;flex-wrap:wrap}#dxv .h b{font-size:14px;flex:1;min-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    + '#dxv button{border:1px solid #ffffff33;background:#ffffff14;color:#fff;border-radius:9px;padding:6px 11px;font-size:13px;font-weight:700;cursor:pointer}#dxv button.on{background:#0a84ff;border-color:#0a84ff}'
    + '#dxv .tabs{display:flex;gap:6px;padding:6px 10px;background:#101526}#dxv .body{flex:1;min-height:0;overflow:auto;background:#3a3f4f;padding:8px;-webkit-overflow-scrolling:touch}'
    + '#dxv canvas{display:block;margin:0 auto 8px;background:#fff;max-width:none;box-shadow:0 2px 10px #0008}#dxv .msg{color:#cbd5e1;text-align:center;padding:40px 16px;font-size:14px}';
  function dxView(title, files) {
    if (!document.getElementById('dxCss')) { const st = document.createElement('style'); st.id = 'dxCss'; st.textContent = CSS; document.head.appendChild(st); }
    const old = document.getElementById('dxv'); if (old) old.remove();
    const V = { files, i: 0, zoom: 1, gen: 0 }, el = document.createElement('div'); el.id = 'dxv';
    el.innerHTML = '<div class="h"><button data-a="close" aria-label="Close">✕</button><b></b><button data-a="out" aria-label="Zoom out">−</button><button data-a="fit">100%</button><button data-a="in" aria-label="Zoom in">+</button>'
      + '<button data-a="tab">Open</button><button data-a="dl">Download</button></div>'
      + (files.length > 1 ? '<div class="tabs">' + files.map((f, i) => '<button data-t="' + i + '">' + esc_(f.label) + '</button>').join('') + '</div>' : '') + '<div class="body" id="dxBody"></div>';
    document.body.appendChild(el);
    el.querySelector('.h b').textContent = title;
    const key = ev => { if (ev.key === 'Escape') { close(); } };
    const close = () => { V.gen++; el.remove(); document.removeEventListener('keydown', key, true); };
    document.addEventListener('keydown', key, true);
    const paintTabs = () => el.querySelectorAll('[data-t]').forEach(b => b.classList.toggle('on', Number(b.getAttribute('data-t')) === V.i));
    async function draw() {
      const g = ++V.gen, body = el.querySelector('#dxBody'), f = V.files[V.i]; paintTabs();
      el.querySelector('[data-a="fit"]').textContent = Math.round(V.zoom * 100) + '%';
      body.innerHTML = '<div class="msg">Opening ' + esc_(f.label) + '…</div>';
      try {
        await dxLib();
        const buf = await fetch(f.url).then(r => { if (!r.ok) throw new Error('The file could not be read (' + r.status + ')'); return r.arrayBuffer(); });
        const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
        if (g !== V.gen) return;
        body.innerHTML = '';
        const w = Math.max(280, (body.clientWidth - 16)) * V.zoom, dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        for (let n = 1; n <= pdf.numPages; n++) {
          if (g !== V.gen) return;
          const page = await pdf.getPage(n), vp0 = page.getViewport({ scale: 1 }), sc = w / vp0.width, vp = page.getViewport({ scale: sc * dpr });
          const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height); cv.style.width = Math.round(w) + 'px'; cv.style.height = Math.round(vp.height / dpr) + 'px';
          body.appendChild(cv);
          await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
        }
      } catch (e) {
        if (g === V.gen) body.innerHTML = '<div class="msg">' + esc_(e.message || e) + '<br><br><button data-a="tab">Open in a new tab</button></div>';
      }
    }
    el.addEventListener('click', ev => {
      const b = ev.target.closest('[data-a],[data-t]'); if (!b) return;
      if (b.hasAttribute('data-t')) { V.i = Number(b.getAttribute('data-t')); V.zoom = 1; return draw(); }
      const a = b.getAttribute('data-a'), f = V.files[V.i];
      if (a === 'close') close();
      else if (a === 'in') { V.zoom = Math.min(4, V.zoom * 1.3); draw(); }
      else if (a === 'out') { V.zoom = Math.max(0.5, V.zoom / 1.3); draw(); }
      else if (a === 'fit') { V.zoom = 1; draw(); }
      else if (a === 'tab') { try { window.open(f.url, '_blank', 'noopener'); } catch (x) { } }
      else if (a === 'dl') { const l = document.createElement('a'); l.href = f.url; l.download = (title + ' ' + f.label).replace(/[^\w\-]+/g, '_') + '.pdf'; l.target = '_blank'; document.body.appendChild(l); l.click(); l.remove(); }
    });
    draw();
  }
  G.dxView = dxView; G.dxDocsFor = docsFor; G.DX_RULES = DX_RULES; G.DX_KIND = DX_KIND;
})(window);
