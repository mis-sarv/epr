/* ════════════════════════════════════════════════════════════════════
   make-tw.js (2026-12-04)  —  Tailwind CSS built ONCE, instead of in every phone at every page open
   ────────────────────────────────────────────────────────────────────
   The pages below used the Tailwind "Play CDN" (cdn.tailwindcss.com, 400 KB of JavaScript): on every open it
   watched the page and BUILT the CSS inside the phone. This script builds that same CSS (Tailwind 3.4.17 = the
   version the Play CDN served on 04-12-2026, with each page's own tailwind.config) into tw/<page>.css and makes
   the page load it instead:
     - the CDN <script> becomes  <script>window.tailwind=window.tailwind||{config:{}};</script>  (the page's own
       "tailwind.config = …" lines keep working, they just do nothing now),
     - <link rel="stylesheet" href="tw/<page>.css?v=<hash>" data-tw> goes right before </head>: the Play CDN put
       its <style> at the END of <head> too (it waits for <body>), so the page's own styles win / lose exactly as
       before,
     - <script src="tw-guard.js?v=…" defer data-tw-guard></script> right after it: if the page ever shows a
       Tailwind class that is NOT in the built CSS (a class added to the page without running this script, or one
       made up in code), it loads the old Play CDN for that page view and says so in the console. So a forgotten
       rebuild never leaves a page unstyled.
   Content scanned per page = the page itself + every local script it loads (their class strings too: the Play
   CDN styled whatever was in the DOM).

   RUN after changing any of these pages (or a script one of them loads):   node make-tw.js
   needs tailwindcss 3.4.17 + autoprefixer in the project (npm i -D tailwindcss@3.4.17 autoprefixer@10.4.20 in the project root,
   done 04-12-2026).
   gate_1.html is NOT built here: make-gate1.js copies gate_2.html (with its tw/gate_2.css link), so run
   node make-tw.js  THEN  node make-gate1.js.
   ════════════════════════════════════════════════════════════════════ */
const fs = require('fs'), path = require('path'), crypto = require('crypto'), vm = require('vm');
const DIR = __dirname;
let tailwind, postcss, autoprefixer;
try { tailwind = require('tailwindcss'); postcss = require('postcss'); autoprefixer = require('autoprefixer'); }
catch (e) { console.error('tailwindcss / autoprefixer missing. In the project root run:  npm i -D tailwindcss@3.4.17 autoprefixer@10.4.20'); process.exit(1); }
if (require('tailwindcss/package.json').version !== '3.4.17') console.warn('NOTE: tailwindcss is ' + require('tailwindcss/package.json').version + ', the pages were made with 3.4.17');

const PAGES = ['Raschel-Production.html', 'WasteEntry.html', 'barcode.html', 'catalog_maker.html', 'dispatch_report_interface.html',
  'emission-live.html', 'gate_2.html', 'price_list_generator.html', 'printing-lot.html', 'solar-live.html', 'task_manager.html',
  'wharehouse_stk.html'];
const CDN_TAG = /<script\s+src="https:\/\/cdn\.tailwindcss\.com[^"]*"\s*><\/script>/;
const STUB = '<script>window.tailwind=window.tailwind||{config:{}};</script>';
const GUARD_SRC = fs.readFileSync(path.join(DIR, 'tw-guard.js'), 'utf8');
const GUARD_V = crypto.createHash('md5').update(GUARD_SRC).digest('hex').slice(0, 8);
// the guard's own "looks like a Tailwind class" test, taken from tw-guard.js itself so the two never differ
const UTIL = eval(GUARD_SRC.match(/var UTIL = (\/.*\/);/)[1]), WORDS = eval(GUARD_SRC.match(/var WORDS = (\/.*\/);/)[1]);
function looksTw(c) { const b = c.split(':').pop().replace(/^!/, '').replace(/^-/, ''); return !!b && b.length <= 80 && (WORDS.test(b) || UTIL.test(b)); }
function cssEsc(c) { return c.replace(/[^A-Za-z0-9_-]/g, ch => '\\' + ch); }
function classesIn(css) { const out = new Set(); const re = /\.((?:\\.|[A-Za-z0-9_-])+)/g; let m; while ((m = re.exec(css))) out.add(m[1].replace(/\\(.)/g, '$1')); return out; }

// the page's own tailwind.config, worked out by running its inline scripts that mention it
function configOf(html) {
  let cfg = {};
  const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi; let m;
  while ((m = re.exec(html))) {
    if (!/tailwind\.config/.test(m[1])) continue;
    const win = { tailwind: { config: {} }, addEventListener: (ev, fn) => { if (ev === 'load') fn(); } };
    win.window = win;
    try { vm.runInNewContext(m[1], Object.assign(win, { tailwind: win.tailwind })); } catch (e) { console.warn('  config script skipped: ' + e.message); }
    if (win.tailwind && win.tailwind.config && Object.keys(win.tailwind.config).length) cfg = win.tailwind.config;
  }
  return cfg;
}
function localScripts(html) {
  const out = []; const re = /<script[^>]*\bsrc="([^"]+)"/gi; let m;
  while ((m = re.exec(html))) {
    const src = m[1].split('?')[0].split('#')[0];
    if (/^(https?:)?\/\//.test(src) || /(^|\/)tw-guard\.js$/.test(src)) continue;   // the guard's word lists are not page classes
    const f = path.join(DIR, decodeURIComponent(src));
    if (fs.existsSync(f) && out.indexOf(f) < 0) out.push(f);
  }
  return out;
}

(async () => {
  fs.mkdirSync(path.join(DIR, 'tw'), { recursive: true });
  for (const page of PAGES) {
    const file = path.join(DIR, page);
    let html = fs.readFileSync(file, 'utf8');
    const name = page.replace(/\.html$/, '');
    const cfg = configOf(html);
    const content = [file].concat(localScripts(html));
    // Tailwind, then autoprefixer({remove:false}) = exactly the two steps the Play CDN ran (old browsers keep their -webkit- lines)
    const result = await postcss([tailwind(Object.assign({}, cfg, { content })), autoprefixer({ remove: false })])
      .process('@tailwind base;@tailwind components;@tailwind utilities;', { from: undefined });
    /* names in the page / its scripts that LOOK like Tailwind classes but Tailwind did not style (the page's own classes such
       as table-wrap, or words in text): written as empty rules at the end so tw-guard.js knows them and does not fall back
       for them. An empty rule styles nothing. */
    const made = classesIn(result.css), own = new Set();
    for (const f of content) {
      const txt = fs.readFileSync(f, 'utf8'); const re = /[A-Za-z0-9_:!\[\]\/.#%-]+/g; let m;
      while ((m = re.exec(txt))) { const t = m[0].replace(/^[.:]+|[.:]+$/g, ''); if (t && !made.has(t) && looksTw(t) && !/^\d/.test(t)) own.add(t); }
    }
    const ownRule = own.size ? '\n/* not Tailwind (known to tw-guard.js) */\n' + [...own].sort().map(c => '.' + cssEsc(c)).join(',') + '{}\n' : '';
    const css = '/* Built by make-tw.js from ' + page + ' (Tailwind 3.4.17). Do not edit: change the page and run node make-tw.js */\n' + result.css + ownRule;
    fs.writeFileSync(path.join(DIR, 'tw', name + '.css'), css);
    const v = crypto.createHash('md5').update(css).digest('hex').slice(0, 8);
    const link = '<link rel="stylesheet" href="tw/' + name + '.css?v=' + v + '" data-tw>';
    const guard = '<script src="tw-guard.js?v=' + GUARD_V + '" defer data-tw-guard></script>';
    if (CDN_TAG.test(html)) html = html.replace(CDN_TAG, STUB);
    html = html.replace(/<link rel="preconnect" href="https:\/\/cdn\.tailwindcss\.com"[^>]*>/g, '');   // no longer asked for
    html = html.replace(/<link rel="stylesheet" href="tw\/[^"]+" data-tw>\s*/g, '').replace(/<script src="tw-guard\.js[^"]*" defer data-tw-guard><\/script>\s*/g, '');
    const at = html.search(/<\/head>/i);
    if (at < 0) throw new Error(page + ': no </head>');
    html = html.slice(0, at) + link + guard + '\n' + html.slice(at);
    fs.writeFileSync(file, html);
    console.log(page.padEnd(32) + ' tw/' + name + '.css  ' + (css.length / 1024).toFixed(1) + ' KB  (' + content.length + ' files scanned' + (Object.keys(cfg).length ? ', own config' : '') + ')');
  }
  console.log('\nDone. If gate_2.html was in the list, now run:  node make-gate1.js');
})().catch(e => { console.error(e); process.exit(1); });
