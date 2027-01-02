/* ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
   MASTER SHEET EDIT (2026-12-22) — edit a master list in place like a Google Sheet, ADMIN ONLY, autosave per cell.

   Loaded by index.html AFTER store-core.js (classic script: it reads store-core's globals directly: SB, isAdmin,
   escText, showToast, sarvItemMasterRows, saveItemRow_, imRevArchive_, sarvFbmSt_, sarvFbmWrite_ ...).

   Every registered master gets a small bar right above its table with the button "Sheet edit" (shown to the Admin
   only). With it ON:
     · a click on an editable cell selects it (blue frame); a second click, Enter, F2 or simply typing edits it
     · the editor is the SAME kind of box as the entry form: a dropdown for Category / UOM / GST / Department / Unit /
       Dropdown Master lists, a search list (datalist, shown by ios-dropdown.js) for Description / Make / Size ...
     · Enter = save + the cell below, Tab / Shift+Tab = save + next / previous cell, Esc = cancel,
       arrows move the selection, Delete empties the cell, Ctrl+Z undoes the last saved change
     · each changed cell is saved AT ONCE (yellow while saving, green when saved, red + the reason when refused); a
       cell that is not changed is not written. Every save goes through the master's own rules (duplicate names,
       Item rename guards, revision archive of the old row, required fields).
   Locked (never editable here): codes / IDs and the natural key of Fabric / Brand / Buyer / Agency, stock figures,
   links / chips, action buttons.

   A NEW master = one SarvSheet.register({...}) call at the end of this file:
     key, body (tbody id), rowOf(tr) -> record, colOf(td) -> column key, cols {key: {f, t, opts, list, req, fmt,
     get, min, max, uc}}, save(rec, patch, colKeys) -> Promise, after() (refresh the master's caches when idle).
   ═══════════════════════════════════════════════════════════════════════════════════════════════════════════ */
(function(){
  'use strict';
  if(window.SarvSheet)return;
  const REG={};            // key -> cfg
  const ON={};             // key -> true while the sheet edit is on
  const S={sel:null,ed:null,busy:0,undo:[],idleT:0,dirty:{}};
  const $=id=>document.getElementById(id);
  const esc=v=>(typeof escText==='function'?escText(v):String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])));
  const toast=(m,t)=>{try{if(typeof showToast==='function')return showToast(m,t||'success');if(typeof window.toast==='function')return window.toast(m);}catch(e){}console.log(m);};
  const admin=()=>{try{return typeof isAdmin==='function'&&!!isAdmin();}catch(e){return false;}};
  // a page without the ERP's isAdmin (order-form.html) passes its own test as cfg.allow
  const allowed=cfg=>{try{return cfg&&typeof cfg.allow==='function'?!!cfg.allow():admin();}catch(e){return false;}};

  /* ── look ─────────────────────────────────────────────────────────────────────────────────────────── */
  function css(){
    if($('sseCss'))return;
    const st=document.createElement('style');st.id='sseCss';
    st.textContent=
      '.sse-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:4px 0 6px;font-size:10px;}'
     +'.sse-btn{height:26px;padding:0 10px;border-radius:6px;border:1px solid #c7d2fe;background:#eef2ff;color:#3730a3;font-size:10px;font-weight:800;cursor:pointer;}'
     +'.sse-btn.on{background:#4f46e5;color:#fff;border-color:#4338ca;}'
     +'.sse-hint{color:#4338ca;font-weight:600;display:none;}'
     +'.sse-bar.on .sse-hint{display:inline;}'
     +'.sse-st{font-weight:800;color:#64748b;}'
     +'.sse-st.saving{color:#b45309;}.sse-st.ok{color:#15803d;}.sse-st.err{color:#b91c1c;}'
     +'table.sse-on td.sse-c{cursor:cell;box-shadow:inset 0 0 0 1px rgba(99,102,241,.13);}'
     +'table.sse-on td.sse-c:hover{background:#eef2ff !important;}'
     +'table.sse-on td.sse-sel{box-shadow:inset 0 0 0 2px #4f46e5 !important;background:#eef2ff !important;}'
     +'table.sse-on td.sse-lock{cursor:not-allowed;}'
     +'td.sse-saving{background:#fef9c3 !important;}'
     +'td.sse-ok{background:#dcfce7 !important;transition:background .9s;}'
     +'td.sse-err{background:#fee2e2 !important;}'
     +'td.sse-edit{padding:0 !important;box-shadow:inset 0 0 0 2px #4f46e5 !important;background:#fff !important;}'
     +'td.sse-edit .sse-in{width:100%;min-width:90px;height:100%;min-height:26px;box-sizing:border-box;border:0;outline:0;padding:4px 6px;font:inherit;font-size:11px;background:#fff;color:#0f172a;}'
     +'td.sse-edit textarea.sse-in{min-height:60px;resize:vertical;}';
    document.head.appendChild(st);
  }

  /* ── the bar above each table ─────────────────────────────────────────────────────────────────────── */
  function tableOf(cfg){const b=$(cfg.body);return b?b.closest('table'):null;}
  function ensureBar(cfg){
    const tb=tableOf(cfg);if(!tb)return;
    let bar=$('sseBar_'+cfg.key);
    if(!allowed(cfg)){if(bar)bar.style.display='none';if(ON[cfg.key])setOn(cfg,false);return;}
    if(!bar){
      bar=document.createElement('div');bar.id='sseBar_'+cfg.key;bar.className='sse-bar';
      bar.innerHTML='<button type="button" class="sse-btn" title="Edit this list in place like a spreadsheet; every changed cell is saved by itself">Sheet edit: OFF</button>'
        +'<span class="sse-hint">Click a cell · type or Enter to edit · Enter / Tab = save and move · Esc = cancel · Delete = empty · Ctrl+Z = undo · saved by itself</span>'
        +'<span class="sse-st"></span>';
      bar.querySelector('.sse-btn').addEventListener('click',()=>setOn(cfg,!ON[cfg.key]));
      // above the table's own scroll box (where there is one), else right above the table
      let anchor=tb;const p=tb.parentElement;
      if(p&&p.children.length===1&&p!==document.body)anchor=p;
      anchor.parentNode.insertBefore(bar,anchor);
    }
    bar.style.display='';
  }
  function status(cfg,txt,cls){
    const el=$('sseBar_'+cfg.key);const st=el&&el.querySelector('.sse-st');if(!st)return;
    st.className='sse-st'+(cls?' '+cls:'');st.textContent=txt||'';
  }
  function setOn(cfg,on){
    if(on&&!allowed(cfg)){toast('Sheet edit is for the Admin only','warn');return;}
    if(!on)closeEditor(false);
    ON[cfg.key]=!!on;
    const tb=tableOf(cfg),bar=$('sseBar_'+cfg.key);
    if(tb)tb.classList.toggle('sse-on',!!on);
    if(bar){bar.classList.toggle('on',!!on);const b=bar.querySelector('.sse-btn');if(b){b.classList.toggle('on',!!on);b.textContent='Sheet edit: '+(on?'ON':'OFF');}}
    if(on){mark(cfg);status(cfg,'');}else{
      if(S.sel&&cfgOf(S.sel)===cfg)select(null);
      unmark(cfg);
      if(S.dirty[cfg.key]){S.dirty[cfg.key]=0;runAfter(cfg);}
    }
  }
  function unmark(cfg){const b=$(cfg.body);if(!b)return;b.querySelectorAll('td.sse-c,td.sse-lock').forEach(td=>td.classList.remove('sse-c','sse-lock'));}
  function mark(cfg){
    const b=$(cfg.body);if(!b||!ON[cfg.key])return;
    b.querySelectorAll('tr').forEach(tr=>{
      if(!tr.dataset.id)return;
      [...tr.cells].forEach(td=>{const k=cfg.colOf(td);
        if(k&&cfg.cols[k])td.classList.add('sse-c');});
    });
  }

  /* ── which cell / record ──────────────────────────────────────────────────────────────────────────── */
  function cfgOf(td){
    for(const k in REG){if(!ON[k])continue;const b=$(REG[k].body);if(b&&b.contains(td))return REG[k];}
    return null;
  }
  function cellInfo(td){
    const cfg=cfgOf(td);if(!cfg)return null;
    const tr=td.closest('tr');if(!tr||!tr.dataset.id)return null;
    const key=cfg.colOf(td);const col=key&&cfg.cols[key];if(!col)return null;
    const rec=cfg.rowOf(tr.dataset.id);if(!rec)return null;
    return {cfg,tr,td,key,col,rec,id:tr.dataset.id};
  }
  function editableCells(tr,cfg){return [...tr.cells].filter(td=>{const k=cfg.colOf(td);return k&&cfg.cols[k];});}
  function select(td){
    if(S.sel)S.sel.classList.remove('sse-sel');
    S.sel=td||null;
    if(td){td.classList.add('sse-sel');try{td.scrollIntoView({block:'nearest',inline:'nearest'});}catch(e){}}
  }
  function move(td,dir){
    const info=cellInfo(td);if(!info)return null;
    const {cfg,tr}=info;
    if(dir==='right'||dir==='left'){
      const cells=editableCells(tr,cfg),i=cells.indexOf(td);
      let n=cells[i+(dir==='right'?1:-1)];
      if(!n){   // wrap to the next / previous row like a sheet
        let r=dir==='right'?tr.nextElementSibling:tr.previousElementSibling;
        while(r&&!r.dataset.id)r=dir==='right'?r.nextElementSibling:r.previousElementSibling;
        if(r){const c=editableCells(r,cfg);n=dir==='right'?c[0]:c[c.length-1];}
      }
      return n||null;
    }
    let r=dir==='down'?tr.nextElementSibling:tr.previousElementSibling;
    while(r&&!r.dataset.id)r=dir==='down'?r.nextElementSibling:r.previousElementSibling;
    if(!r)return null;
    const key=cfg.colOf(td);
    return [...r.cells].find(c=>cfg.colOf(c)===key)||null;
  }

  /* ── the editor (same kind of box as the entry form) ──────────────────────────────────────────────── */
  function optsOf(col,rec){
    let o=typeof col.opts==='function'?col.opts(rec):col.opts;
    if(typeof o==='string'){   // the id of the entry form's own <select>: its options ARE the list
      const sel=$(o);o=sel?[...sel.options].map(op=>({v:op.value,l:op.textContent.trim()})).filter(x=>x.v!==''||x.l==='—'):[];
    }
    return (o||[]).map(x=>typeof x==='object'?x:{v:String(x),l:String(x)});
  }
  function rawOf(info){const {col,rec,key}=info;const v=col.get?col.get(rec):rec[col.f||key];return v==null?'':String(v);}
  function openEditor(td,firstKey){
    const info=cellInfo(td);if(!info)return;
    if(info.col.lock){toast(info.col.lock,'warn');return;}
    closeEditor(true);
    select(td);
    const old=rawOf(info);
    const html=td.innerHTML;
    let el;
    const t=info.col.t||'text';
    if(t==='select'){
      el=document.createElement('select');
      const list=optsOf(info.col,info.rec);
      const has=list.some(o=>o.v===old);
      el.innerHTML=(info.col.req?'':'<option value="">—</option>')
        +(old&&!has?'<option value="'+esc(old)+'">'+esc(old)+' (not in the list)</option>':'')
        +list.filter(o=>!(info.col.req&&o.v==='')).map(o=>'<option value="'+esc(o.v)+'">'+esc(o.l)+'</option>').join('');
      el.value=old;
    }else if(t==='area'){
      el=document.createElement('textarea');el.value=old;
    }else{
      el=document.createElement('input');el.type=t==='num'?'text':'text';
      if(t==='num'){el.inputMode='decimal';el.setAttribute('data-no-caps','1');}
      if(info.col.list){el.setAttribute('list',info.col.list);el.autocomplete='off';}
      el.value=firstKey!=null?firstKey:old;
    }
    el.className='sse-in';el.setAttribute('data-no-gridkeys','1');   // grid-keys.js must not take Tab / Shift+Arrow from this box
    if(info.col.uc===false||t==='num')el.setAttribute('data-no-caps','1');
    td.classList.add('sse-edit');td.innerHTML='';td.appendChild(el);
    S.ed={info,el,old,html,td};
    el.addEventListener('keydown',edKey);
    el.addEventListener('blur',()=>setTimeout(()=>{if(S.ed&&S.ed.el===el&&document.activeElement!==el&&!dropOpen())commit(null);},150));
    if(t==='select')el.addEventListener('change',()=>{if(S.ed&&S.ed.el===el)commit(null);});
    el.focus();
    if(el.select&&firstKey==null&&t!=='select')try{el.select();}catch(e){}
    if(t==='select'&&window.IosDropdown&&IosDropdown.open)setTimeout(()=>{try{IosDropdown.open(el);}catch(e){}},30);
  }
  // an iOS dropdown / datalist popup of the editor is open: a blur caused by it is not "leaving the cell"
  function dropOpen(){return !!document.querySelector('.iosdd-root:not(.out)');}
  function closeEditor(keep){
    const e=S.ed;if(!e)return;
    S.ed=null;
    e.td.classList.remove('sse-edit');
    if(!keep||e.td.contains(e.el))e.td.innerHTML=e.html;
  }
  function edKey(ev){
    const e=S.ed;if(!e||ev.target!==e.el)return;
    const t=e.info.col.t||'text';
    // a key the editor handles must not reach the sheet's own keydown below (Enter would open the next cell at once)
    if(/^(Escape|Enter|Tab|ArrowUp|ArrowDown)$/.test(ev.key)&&!(ev.key==='Enter'&&dropOpen()))ev.stopPropagation();
    if(ev.key==='Escape'){ev.preventDefault();const td=e.td;closeEditor(false);select(td);return;}
    if(ev.key==='Enter'&&dropOpen())return;   // Enter picks in the open search list first; the next Enter saves
    if(ev.key==='Enter'&&!(t==='area'&&ev.shiftKey)){ev.preventDefault();commit('down');return;}
    if(ev.key==='Tab'){ev.preventDefault();commit(ev.shiftKey?'left':'right');return;}
    if(t!=='select'&&t!=='area'&&(ev.key==='ArrowUp'||ev.key==='ArrowDown')&&!e.el.getAttribute('list')){ev.preventDefault();commit(ev.key==='ArrowUp'?'up':'down');}
  }

  /* value check + shape for the database */
  function parse(col,raw){
    let v=String(raw==null?'':raw).trim();
    if(col.uc!==false&&(!col.t||col.t==='text'||col.t==='area'))v=v.toUpperCase();   // a dropdown keeps its option's own text
    if(v===''){if(col.req)return {err:(col.l||'This field')+' cannot be empty'};return {v:null,txt:''};}
    if(col.t==='num'){
      const n=Number(v.replace(/,/g,'').replace(/[₹%\s]/g,''));
      if(!Number.isFinite(n))return {err:'"'+v+'" is not a number'};
      if(col.min!=null&&n<col.min)return {err:(col.l||'Value')+' cannot be less than '+col.min};
      if(col.max!=null&&n>col.max)return {err:(col.l||'Value')+' cannot be more than '+col.max};
      return {v:n,txt:String(n)};
    }
    return {v,txt:v};
  }

  async function commit(dir){
    const e=S.ed;if(!e)return;
    const {info,el,old}=e;
    const p=parse(info.col,el.value);
    const td=e.td;
    if(p.err){toast(p.err,'warn');el.focus();return;}
    const same=String(p.txt)===String(old).trim()||(info.col.t==='num'&&old!==''&&Number(old)===p.v);
    closeEditor(false);
    const next=dir?move(td,dir):null;
    select(next||td);
    if(same)return;
    await save(info,p.v,old,td);
  }

  /* one save at a time per row (a fast Tab through a row must not overtake itself) */
  const ROWQ={};
  function save(info,val,old,td,isUndo){
    const {cfg,id,key}=info;
    const q=(ROWQ[cfg.key+':'+id]||Promise.resolve()).then(()=>doSave(info,val,old,td,isUndo));
    ROWQ[cfg.key+':'+id]=q.catch(()=>{});
    return q;
  }
  async function doSave(info,val,old,td0,isUndo){
    const {cfg,id,key,col}=info;
    const rec=cfg.rowOf(id);if(!rec)return;
    const td=findTd(cfg,id,key)||td0;
    S.busy++;status(cfg,'Saving…','saving');
    if(td){td.classList.remove('sse-ok','sse-err');td.classList.add('sse-saving');}
    try{
      const patch={};patch[col.f||key]=val;
      const r=await cfg.save(rec,patch,key,col);
      if(r&&r.cancel){if(td)td.classList.remove('sse-saving');S.busy--;status(cfg,'Not changed');return;}
      // the change is now the record's (the master's own rows), shown in the cell at once
      const shown=findTd(cfg,id,key);
      if(shown){
        shown.classList.remove('sse-saving','sse-err');
        shown.innerHTML=col.fmt?col.fmt(val,rec):(val==null||val===''?'<span style="color:#94a3b8;">—</span>':esc(val));
        shown.classList.add('sse-ok');setTimeout(()=>shown.classList.remove('sse-ok'),1100);
      }
      if(!isUndo){S.undo.push({cfg,id,key,col,old,neu:val});if(S.undo.length>50)S.undo.shift();}
      S.busy--;status(cfg,S.busy?'Saving…':'All changes saved · '+new Date().toLocaleTimeString(),S.busy?'saving':'ok');
      S.dirty[cfg.key]=1;idleAfter(cfg);
    }catch(err){
      S.busy--;
      const msg=(err&&err.message)||String(err);
      const shown=findTd(cfg,id,key);
      if(shown){shown.classList.remove('sse-saving');shown.classList.add('sse-err');shown.title='Not saved: '+msg;setTimeout(()=>shown.classList.remove('sse-err'),4000);}
      status(cfg,'Not saved: '+msg,'err');
      toast('Not saved: '+msg,'error');
    }
  }
  function findTd(cfg,id,key){
    const b=$(cfg.body);if(!b)return null;
    const tr=[...b.querySelectorAll('tr')].find(r=>r.dataset.id===String(id));
    return tr?[...tr.cells].find(c=>cfg.colOf(c)===key)||null:null;
  }
  // refresh the master's own caches / list once nobody is typing (a re-draw while a cell is open would lose it)
  function idleAfter(cfg){
    clearTimeout(S.idleT);
    S.idleT=setTimeout(()=>{
      if(S.ed||S.busy){idleAfter(cfg);return;}
      if(!S.dirty[cfg.key])return;
      S.dirty[cfg.key]=0;runAfter(cfg);
    },2500);
  }
  async function runAfter(cfg){
    if(typeof cfg.after!=='function')return;
    const sel=S.sel?cellInfo(S.sel):null;const keep=sel?{id:sel.id,key:sel.key}:null;
    try{await cfg.after();}catch(e){console.warn('[sheet edit] refresh',e);}
    mark(cfg);
    if(keep&&ON[cfg.key]){const td=findTd(cfg,keep.id,keep.key);if(td)select(td);}
  }

  /* ── mouse + keyboard ─────────────────────────────────────────────────────────────────────────────── */
  document.addEventListener('click',ev=>{
    const td=ev.target.closest&&ev.target.closest('td');
    if(!td)return;
    if(S.ed&&S.ed.td===td)return;      // a click inside the open editor
    const cfg=cfgOf(td);if(!cfg)return;
    const tr=td.closest('tr');if(!tr||!tr.dataset.id)return;
    const k=cfg.colOf(td);
    if(!k||!cfg.cols[k])return;        // a locked column (codes, buttons, stock): its own click works as usual
    ev.preventDefault();ev.stopPropagation();
    if(S.ed)commit(null);
    if(S.sel===td)openEditor(td);else select(td);
  },true);
  document.addEventListener('dblclick',ev=>{
    const td=ev.target.closest&&ev.target.closest('td');
    if(td&&cfgOf(td)&&!S.ed&&cellInfo(td)){ev.preventDefault();openEditor(td);}
  },true);
  document.addEventListener('keydown',ev=>{
    if(S.ed||!S.sel)return;
    if(!document.body.contains(S.sel)){S.sel=null;return;}
    if(!cfgOf(S.sel))return;
    const a=document.activeElement;
    if(a&&a!==document.body&&document.body.contains(a)&&/^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName))return;   // typing elsewhere (search box...)
    const k=ev.key;
    const mv={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right'}[k];
    if(mv){ev.preventDefault();const n=move(S.sel,mv);if(n)select(n);return;}
    if(k==='Tab'){ev.preventDefault();const n=move(S.sel,ev.shiftKey?'left':'right');if(n)select(n);return;}
    if(k==='Enter'||k==='F2'){ev.preventDefault();openEditor(S.sel);return;}
    if(k==='Escape'){select(null);return;}
    if((ev.ctrlKey||ev.metaKey)&&(k==='z'||k==='Z')){ev.preventDefault();undo();return;}
    if(k==='Delete'||k==='Backspace'){
      const info=cellInfo(S.sel);if(!info)return;ev.preventDefault();
      if(info.col.lock){toast(info.col.lock,'warn');return;}
      if(info.col.t==='select'){openEditor(S.sel);return;}
      const old=rawOf(info);if(old==='')return;
      const p=parse(info.col,'');if(p.err){toast(p.err,'warn');return;}
      save(info,p.v,old,S.sel);return;
    }
    if(k.length===1&&!ev.ctrlKey&&!ev.metaKey&&!ev.altKey){
      const info=cellInfo(S.sel);if(!info||info.col.t==='select'){if(info)openEditor(S.sel);return;}
      ev.preventDefault();openEditor(S.sel,k);
    }
  });
  async function undo(){
    const u=S.undo.pop();if(!u){toast('Nothing to undo','warn');return;}
    if(!ON[u.cfg.key]){toast('Switch the Sheet edit on to undo','warn');S.undo.push(u);return;}
    const rec=u.cfg.rowOf(u.id);if(!rec)return;
    const td=findTd(u.cfg,u.id,u.key);
    const p=parse(u.col,u.old);if(p.err){toast('Undo not possible: '+p.err,'warn');return;}
    await save({cfg:u.cfg,id:u.id,key:u.key,col:u.col,rec},p.v,u.neu==null?'':String(u.neu),td,true);
    toast('Undone: '+(u.col.l||u.key)+' back to "'+(u.old===''?'empty':u.old)+'"');
  }

  /* keep the cells marked after the master draws its list again (search, filter, refresh) */
  const MO=new MutationObserver(muts=>{
    const seen=new Set();
    muts.forEach(m=>{for(const k in REG){if(!ON[k]||seen.has(k))continue;const b=$(REG[k].body);if(b&&(m.target===b||b.contains(m.target))){seen.add(k);}}});
    seen.forEach(k=>{
      if(S.ed&&!document.body.contains(S.ed.el))S.ed=null;   // the list was redrawn under an open editor
      mark(REG[k]);
    });
  });
  function watch(cfg){const b=$(cfg.body);if(b&&!b.__sseMo){b.__sseMo=1;MO.observe(b,{childList:true});}}

  function tick(){for(const k in REG){ensureBar(REG[k]);watch(REG[k]);}}
  window.SarvSheet={
    register(cfg){REG[cfg.key]=cfg;css();tick();},
    isOn:k=>!!ON[k],set:(k,on)=>REG[k]&&setOn(REG[k],on),
    _parse:parse,_reg:REG
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{css();tick();});
  setInterval(tick,3000);   // the Admin is known only after login; tables of lazy screens appear later

  /* ════════════════════════════════════════ THE MASTERS ════════════════════════════════════════════ */
  const has=fn=>typeof window[fn]==='function'||(()=>{try{return typeof eval(fn)==='function';}catch(e){return false;}})();
  const money=v=>'₹'+Number(v||0).toFixed(2);
  const need=(r,txt)=>{if(r&&r.error)throw r.error;if(r&&Array.isArray(r.data)&&!r.data.length)throw new Error(txt||'Not saved: the row was not found (deleted meanwhile?) or is not allowed. Refresh the list.');};
  const upd=async(table,id,patch)=>need(await SB.from(table).update(patch).eq('id',id).select('id'));

  /* ── ITEM MASTER (itemMasterBody, cells carry data-imc) ───────────────────────────────────────────── */
  function itemRow(id){try{const r=sarvItemMasterRows.find(x=>String(x.it.id)===String(id));return r?r.it:null;}catch(e){return null;}}
  const ITEM_COLS={
    name:{f:'name',l:'Item Name',req:1},
    desc:{f:'description',l:'Description',list:'dl-mi-itemDesc'},
    cat:{f:'category',l:'Category',t:'select',opts:'mi_category'},
    size:{f:'item_size',l:'Item Size',list:'dl-mi-itemSize',get:it=>typeof itemSize_==='function'?itemSize_(it):it.item_size},
    mat:{f:'material_type',l:'Material Type',list:'dl-mi-materialType',get:it=>typeof itemMaterial_==='function'?itemMaterial_(it):it.material_type},
    rate:{f:'rate',l:'Rate',t:'num',min:0,fmt:money},
    avg:{f:'avg_value_uom',l:'Avg Value per UOM',t:'num',min:0,get:it=>typeof itemAvgValue_==='function'?itemAvgValue_(it):it.avg_value_uom,fmt:v=>v==null?'—':money(v)},
    gst:{f:'gst_pct',l:'GST %',t:'select',req:1,opts:'mi_gst',get:it=>typeof itemGst_==='function'?itemGst_(it):it.gst_pct,fmt:v=>esc(v)+'%'},
    uom:{f:'uom',l:'UOM',t:'select',req:1,opts:'mi_uom'},
    make:{f:'make',l:'Make / Brand',list:'dl-mi-make'},
    msv:{f:'sub_category',l:'Minimum Stock Qty (MSV)',t:'num',min:0},
    soq:{f:'std_order_qty',l:'Standard Order Qty',t:'num',min:0,get:it=>typeof itemStdOrderQty_==='function'?itemStdOrderQty_(it):it.std_order_qty},
    xtol:{f:'excess_tol_pct',l:'PO Excess Allowed %',t:'num',min:0,max:100,get:it=>typeof itemExcessTol_==='function'?itemExcessTol_(it):it.excess_tol_pct,fmt:v=>esc(v==null?0:v)+'%'}
  };
  async function itemSave(it,patch,key){
    if(!SB_READY)throw new Error('Supabase is not connected');
    if(key==='gst')patch.gst_pct=Number(patch.gst_pct);
    if(key==='msv')patch.sub_category=patch.sub_category==null?null:String(patch.sub_category);
    if(key==='name'){
      const name=String(patch.name||'').trim().toUpperCase(),oldName=String(it.name||'').trim().toUpperCase();
      if(name!==oldName){
        // the same guards as Update Item: a unique name, the SQL that keeps old entries' names, no open PR / PO
        const chk=await SB.from('items').select('id').ilike('name',name).neq('id',it.id).limit(1);
        if(chk.error)throw chk.error;
        if((chk.data||[]).length)throw new Error('"'+name+'" already exists in the Item Master');
        if(it.is_active===undefined)throw new Error('a rename needs ITEM_MASTER_ACTIVE_REVISION_MIGRATION.sql first');
        if(typeof imPendingMsg_==='function'){const pend=await imPendingMsg_(it);if(pend)throw new Error('"'+it.name+'" cannot be renamed now. '+pend);}
      }
    }
    const changed=typeof imRevChanged_==='function'?imRevChanged_(it,patch):[];
    if(typeof imRevChanged_==='function'&&!changed.length)return {cancel:1};
    if(typeof imRevArchive_==='function')await imRevArchive_({...it},'EDIT','Sheet edit',changed);
    const r=await saveItemRow_(patch,it.id);
    if(r.error)throw r.error;
    if((r.dropped||[]).length){if(typeof warnItemColumnsMissing_==='function')warnItemColumnsMissing_(r.dropped);if(r.dropped.indexOf(Object.keys(patch)[0])>=0)throw new Error('this column is not in the database yet');}
    Object.assign(it,patch);
    try{(window.sarvItemCatalog||sarvItemCatalog||[]).forEach(x=>{if(String(x.id)===String(it.id)&&x!==it)Object.assign(x,patch);});}catch(e){}
  }
  SarvSheet.register({
    key:'ITEM',body:'itemMasterBody',
    rowOf:itemRow,colOf:td=>td.dataset.imc||'',cols:ITEM_COLS,save:itemSave,
    after:()=>{try{if(typeof refreshItemDatalist==='function')refreshItemDatalist();}catch(e){}try{renderItemMasterTable();}catch(e){}}
  });

  /* ── SIMPLE MASTERS (columns by position) ─────────────────────────────────────────────────────────── */
  function byIndex(map){return td=>map[td.cellIndex]||'';}
  const findIn=(arrName,id)=>{try{const a=eval(arrName);return (a||[]).find(x=>String(x.id)===String(id))||null;}catch(e){return null;}};
  const activeCol={f:'is_active',l:'Status',t:'select',req:1,opts:[{v:'true',l:'Active'},{v:'false',l:'Inactive'}],uc:false,
    get:r=>r.is_active===false?'false':'true',
    fmt:v=>{const a=v!==false&&v!=='false';return '<span style="background:'+(a?'#dcfce7':'#fee2e2')+';color:'+(a?'#166534':'#dc2626')+';border-radius:99px;padding:2px 8px;font-size:10px;font-weight:700;">'+(a?'Active':'Inactive')+'</span>';}};
  const boolPatch=patch=>{if('is_active' in patch)patch.is_active=patch.is_active!=='false'&&patch.is_active!==false;return patch;};
  const sameIn=(arrName,id,test)=>{try{return (eval(arrName)||[]).some(x=>String(x.id)!==String(id)&&test(x));}catch(e){return false;}};
  const U=v=>String(v||'').trim().toUpperCase();

  // Supplier Master: # | Code | Name | Contact | Phone | GST | State | City | PIN | Edit | Delete
  SarvSheet.register({
    key:'SUPPLIER',body:'supplierMasterBody',
    rowOf:id=>findIn('sarvSupplierMasterRows',id),
    colOf:byIndex({2:'name',3:'contact',4:'phone',5:'gst',6:'state',7:'city'}),
    cols:{name:{f:'supplier_name',l:'Supplier Name',req:1},contact:{f:'contact_person',l:'Contact Person'},
          phone:{f:'phone',l:'Phone',uc:false},gst:{f:'gst_no',l:'GST Number'},
          state:{f:'state',l:'State',t:'select',req:1,opts:'ms_state'},city:{f:'city',l:'City'}},
    save:async(rec,patch,key)=>{
      if(key==='name'&&sameIn('sarvSupplierMasterRows',rec.id,x=>U(x.supplier_name)===U(patch.supplier_name)))throw new Error('"'+patch.supplier_name+'" is already in the Supplier Master');
      await upd('suppliers',rec.id,patch);Object.assign(rec,patch);
      const c=findIn('sarvSupplierCatalog',rec.id);if(c&&c!==rec)Object.assign(c,patch);
    },
    after:()=>has('loadSupplierMaster')&&loadSupplierMaster()
  });

  // Employee Master: # | Emp Code | Name | Designation | Department | Contact | Status | Actions
  SarvSheet.register({
    key:'EMPLOYEE',body:'employeeMasterBody',
    rowOf:id=>findIn('sarvEmployeeMasterRows',id),
    colOf:byIndex({2:'name',3:'desig',4:'dept',5:'contact',6:'active'}),
    cols:{name:{f:'person_name',l:'Person Name',req:1},desig:{f:'designation',l:'Designation'},
          dept:{f:'department',l:'Department',t:'select',opts:'me_department'},contact:{f:'contact_no',l:'Contact No.',uc:false},active:activeCol},
    save:async(rec,patch)=>{boolPatch(patch);await upd('employees',rec.id,patch);Object.assign(rec,patch);},
    after:()=>has('loadEmployeeMaster')&&loadEmployeeMaster()
  });

  // Contractor Master: # | ID | Firm | Person | Department | Designation | Contact | Status | Actions
  SarvSheet.register({
    key:'CONTRACTOR',body:'contractorMasterBody',
    rowOf:id=>findIn('sarvContractorRows',id),
    colOf:byIndex({2:'firm',3:'person',4:'dept',5:'desig',6:'contact',7:'active'}),
    cols:{firm:{f:'firm_name',l:'Firm Name',list:'dl-cm-firms'},person:{f:'person_name',l:'Person Name',req:1},
          dept:{f:'department',l:'Department',t:'select',opts:'cm_department'},desig:{f:'designation',l:'Designation'},
          contact:{f:'contact_no',l:'Contact No.',uc:false},active:activeCol},
    save:async(rec,patch)=>{boolPatch(patch);await upd('contractors',rec.id,patch);Object.assign(rec,patch);},
    after:()=>has('loadContractorMaster')&&loadContractorMaster(true)
  });

  // Machine List: # | Name | No. | Unit | Status | Actions
  SarvSheet.register({
    key:'MACHINE',body:'machineMasterBody',
    rowOf:id=>findIn('sarvMachineMasterRows',id),
    colOf:byIndex({1:'name',2:'no',3:'unit',4:'active'}),
    cols:{name:{f:'machine_name',l:'Machine Name',req:1},no:{f:'machine_no',l:'Machine No.'},
          unit:{f:'unit',l:'Unit',t:'select',opts:[{v:'Unit-1',l:'Unit-1'},{v:'Unit-2',l:'Unit-2'}],uc:false},active:activeCol},
    save:async(rec,patch)=>{
      boolPatch(patch);
      const n={...rec,...patch};
      if(sameIn('sarvMachineMasterRows',rec.id,x=>U(x.machine_name)===U(n.machine_name)&&U(x.machine_no)===U(n.machine_no)&&String(x.unit||'')===String(n.unit||'')))
        throw new Error('"'+n.machine_name+' | '+(n.machine_no||'')+'" is already in the Machine List for '+(n.unit||'no unit'));
      await upd('machines',rec.id,patch);Object.assign(rec,patch);
    },
    after:()=>has('loadMachineMaster')&&loadMachineMaster()
  });

  /* ── FABRIC / BRAND / BUYER / AGENCY / TRIMS RATE (cells carry data-sk = the field key) ───────────── */
  function fbmCols(code){
    const out={};
    try{
      const cfg=sarvFbmCfg_(code);if(!cfg)return out;
      const keys=new Set(cfg.keyCols||[]);
      cfg.fields.forEach(f=>{
        if(keys.has(f.k)||f.t==='tags')return;     // the natural key and chip lists stay with the form
        const c={f:f.k,l:f.short||f.l,req:!!f.req,uc:f.t==='tel'?false:(f.uc?true:false),fld:f};
        if(f.t==='num'){c.t='num';}
        else if(f.t==='dd'){c.t='select';c.opts=()=>sarvDropdownList(f.dd);}
        else if(f.t==='fab'){c.t='select';c.opts=()=>sarvFbmFabricOptions_().map(v=>({v:String(v),l:v+' KG'}));c.get=r=>sarvFbmFabTxt_(r[f.k]);}
        else if(f.t==='area'){c.t='area';}
        else if(f.t==='item'){   // Brand Master › linked Store item: the cell holds the item's ID, the list shows Packing Material / Trims items by name
          c.t='select';c.uc=false;c.opts=rec=>sarvFbmItemOpts_(f,rec&&rec[f.k]).map(o=>({v:o.id,l:o.label}));
          c.get=r=>r[f.k]==null?'':String(r[f.k]);
        }
        c.get=c.get||(r=>sarvFbmFmt_(f,r[f.k]));
        c.fmt=v=>{let s=sarvFbmFmt_(f,v);if(s!==''&&f.k==='fabric_name')s+=' KG';else if(s!==''&&f.unit)s+=' '+f.unit;return s===''?'—':esc(s);};
        out[f.k]=c;
      });
    }catch(e){}
    return out;
  }
  function fbmRegister(code,body){
    const cols=fbmCols(code);
    if(!Object.keys(cols).length)return;
    SarvSheet.register({
      key:'FBM_'+code,body,
      rowOf:id=>{try{return sarvFbmRow_(code,id);}catch(e){return null;}},
      colOf:td=>td.dataset.sk||'',cols,
      save:async(rec,patch,key,col)=>{
        const cfg=sarvFbmCfg_(code),f=col.fld;
        if(!sarvCan(cfg.feat.ed))throw new Error('no Edit right for '+cfg.label);
        patch[f.k]=sarvFbmParse_(f,patch[f.k]==null?'':patch[f.k]);
        // a linked Store item only belongs to a material that is YES; turning the material off takes its link away
        if(f.t==='item'&&f.showIf&&patch[f.k]!=null&&String(rec[f.showIf.k]||'').trim().toUpperCase()!==String(f.showIf.v).toUpperCase())
          throw new Error('Set '+f.showIf.k.replace(/_/g,' ').toUpperCase()+' to YES first, then choose its Store item');
        if(f.t==='dd')cfg.fields.forEach(x=>{if(x.t==='item'&&x.showIf&&x.showIf.k===f.k&&String(patch[f.k]||'').trim().toUpperCase()!==String(x.showIf.v).toUpperCase()&&rec[x.k]!=null)patch[x.k]=null;});
        if(f.req&&(patch[f.k]===null||patch[f.k]===''))throw new Error(col.l+' is required');
        const changed=sarvFbmDiff_(code,rec,patch);
        if(!changed.length)return {cancel:1};
        await sarvFbmArchive_(cfg,{...rec},'EDIT','Sheet edit',changed);
        const u=Object.assign({},patch,{updated_by:sarvFbmActor_(),updated_at:new Date().toISOString()});
        const r=await sarvFbmWrite_(cfg,b=>SB.from(cfg.table).update(b).eq('id',rec.id).select('id'),u);
        need(r);
        Object.assign(rec,patch);
      },
      after:()=>{try{sarvFbmRender(code);}catch(e){}}
    });
  }
  let fbmTries=0;
  function fbmInit(){
    if(typeof sarvFbmCfg_!=='function'){if(++fbmTries<8)setTimeout(fbmInit,1500);return;}   // a page without the ERP (order-form.html): give up
    fbmRegister('FABRIC','fbm_fabBody');fbmRegister('BRAND','fbm_brBody');
    fbmRegister('BUYER','fbm_byBody');fbmRegister('AGENCY','fbm_agBody');fbmRegister('TRIMRATE','fbm_trBody');
  }
  fbmInit();

  /* ── DESIGN MASTER › LIVE tab (dmLiveTableBody, rows carry data-id = the design id; logic in store-design-master.js › dmSheet) ──
     # | Actions | Photo | Design No | Monopoly | Type | Party | Brand | Supplier | Unit | Bed Size | Quality | Frames | Shades | Master Matching | SKU | Status | PSD
     Allowed for whoever has the Design Master's Save right (the same right as the Edit popup), not the Admin only.
     The boxes are the Edit popup's own: dropdowns for Monopoly / Type / Unit / Bed Size / Quality / Master Matching
     (Blanket Colors only), search lists for Party / Brand / Supplier. */
  const dmo=k=>()=>(window.dmSheet?dmSheet.opts(k):[]);
  const dmc=key=>(v,rec)=>window.dmSheet?dmSheet.cell(key,rec):esc(v);
  SarvSheet.register({
    key:'DESIGN',body:'dmLiveTableBody',
    allow:()=>{try{return !!(window.dmSheet&&dmSheet.can());}catch(e){return false;}},
    rowOf:id=>window.dmSheet?dmSheet.row(id):null,
    colOf:byIndex({2:'no',3:'mono',4:'type',5:'party',6:'brand',7:'supp',8:'unit',9:'bed',10:'qual',11:'frames',13:'master'}),
    cols:{
      no:{f:'no',l:'Design No',req:1,get:d=>d.design_no,fmt:dmc('no')},
      mono:{f:'mono',l:'Monopoly',t:'select',req:1,uc:false,opts:[{v:'NO',l:'NO'},{v:'YES',l:'YES'}],get:d=>d.monopoly||'NO',fmt:dmc('mono')},
      type:{f:'type',l:'Type',t:'select',req:1,uc:false,opts:dmo('type'),get:d=>d.design_type||'N/A',fmt:dmc('type')},
      party:{f:'party',l:'Party',req:1,list:'dmPartyList',get:d=>d.party_name,fmt:dmc('party')},
      brand:{f:'brand',l:'Brand',req:1,list:'dmBrandList',get:d=>d.brand_name,fmt:dmc('brand')},
      supp:{f:'supp',l:'Supplier',list:'dmSupplierList',get:d=>d.supplier_name,fmt:dmc('supp')},
      unit:{f:'unit',l:'Unit',t:'select',req:1,uc:false,opts:dmo('unit'),get:d=>d.design_unit,fmt:dmc('unit')},
      bed:{f:'bed',l:'Bed Size',t:'select',req:1,uc:false,opts:dmo('bed'),get:d=>d.bed_size,fmt:dmc('bed')},
      qual:{f:'qual',l:'Blanket Quality',t:'select',req:1,uc:false,opts:dmo('quality'),get:d=>d.blanket_quality,fmt:dmc('qual')},
      frames:{f:'frames',l:'Frames (Large / Medium / Small)',uc:false,get:d=>dmSheet.get('frames',d),fmt:dmc('frames')},
      master:{f:'master',l:'Master Matching',t:'select',req:1,uc:false,opts:dmo('shade'),get:d=>dmSheet.get('master',d),fmt:dmc('master')}
    },
    save:async(rec,patch,key)=>dmSheet.save(rec,key,patch[key]),
    after:()=>window.dmSheet&&dmSheet.refresh()
  });
})();
