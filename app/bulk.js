// Adding many products at once: 1) an Excel file with the details, 2) pictures dropped on each product,
// 3) a preview of how they will look on the site, 4) publishing one after the other.
// Nothing reaches the site before "פרסום הכל". The work is kept on this computer as a draft.
'use strict';
{
const $ = id => document.getElementById(id);
const PD = window.PD;
const esc = PD.esc;
const MAX_PICS = 6;

// ---------- draft storage (IndexedDB: rows + picture files) ----------
const DB = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('pd-bulk', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('draft'); r.result.createObjectStore('pics'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (store, mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction(store, mode); const out = fn(t.objectStore(store)); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); }); };
  return {
    get: (store, key) => tx(store, 'readonly', s => s.get(key)),
    put: (store, key, val) => tx(store, 'readwrite', s => s.put(val, key)),
    del: (store, key) => tx(store, 'readwrite', s => s.delete(key)),
    clear: store => tx(store, 'readwrite', s => s.clear())
  };
})();

let D = null;          // the draft: { file, step, rows: [...], savedAt }
const urls = new Map(); // picture id -> object URL
let saveT;
const save = (now = false) => { if (!D) return; D.savedAt = Date.now(); clearTimeout(saveT); const go = () => DB.put('draft', 'current', D).catch(() => {}); if (now) return go(); saveT = setTimeout(go, 300); };
const picUrl = async id => { if (urls.has(id)) return urls.get(id); const b = await DB.get('pics', id); if (!b) return ''; const u = URL.createObjectURL(b); urls.set(id, u); return u; };

// ---------- Excel ----------
const FIELDS = [
  { key: 'sku', label: 'מק"ט', need: true, re: /מק"?ט|מקט|sku|קוד מוצר|ברקוד|barcode|part/i },
  { key: 'name', label: 'שם המוצר', need: true, re: /^\s*שם|name|product/i },
  { key: 'price', label: 'מחיר', need: true, re: /^(?!.*(מבצע|מועדון|sale)).*(מחיר|price)/i },
  { key: 'sale', label: 'מחיר מבצע', need: false, re: /מבצע|מועדון|sale/i },
  { key: 'category', label: 'קטגוריה', need: true, re: /קטגור|category/i },
  { key: 'desc', label: 'תיאור', need: false, re: /תיאור|description|פירוט/i }
];
let sheet = null; // { name, header: [...], rows: [[...]] }

function readWorkbook(file) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => {
      try {
        const wb = XLSX.read(new Uint8Array(fr.result), { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const all = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' }).map(r => r.map(c => String(c ?? '').trim()));
        const hi = all.findIndex(r => r.filter(Boolean).length >= 2);
        if (hi < 0) throw new Error('empty');
        res({ name: file.name, header: all[hi], rows: all.slice(hi + 1).filter(r => r.some(Boolean)) });
      } catch (e) { rej(e); }
    };
    fr.onerror = () => rej(fr.error);
    fr.readAsArrayBuffer(file);
  });
}
const sigOf = h => 'pd-bulk-map:' + h.join('|');
function guessMap(header) {
  try { const saved = JSON.parse(localStorage.getItem(sigOf(header))); if (saved) return saved; } catch {}
  const map = {}; const used = new Set();
  for (const f of FIELDS) { const i = header.findIndex((h, j) => !used.has(j) && f.re.test(h)); if (i >= 0) { map[f.key] = i; used.add(i); } }
  return map;
}
function showMap(map) {
  const box = $('bkMap'); box.classList.remove('off');
  const opts = sel => '<option value="-1">אין עמודה כזאת</option>' + sheet.header.map((h, i) => `<option value="${i}"${sel === i ? ' selected' : ''}>${esc(h || 'עמודה ' + (i + 1))}</option>`).join('');
  box.innerHTML = `<h2>איזו עמודה היא מה?</h2><p class="muted">לא זיהיתי את כל העמודות בקובץ. בוחרים פעם אחת, והתוכנה תזכור את זה לקבצים באותו מבנה.</p>
    <div class="bkmap">${FIELDS.map(f => `<label>${f.label}${f.need ? '' : ' (לא חובה)'}<select data-k="${f.key}">${opts(map[f.key] ?? -1)}</select></label>`).join('')}</div>
    <button class="btn primary" type="button" id="bkMapOk">המשך</button>`;
  $('bkMapOk').onclick = () => {
    const m = {}; box.querySelectorAll('select').forEach(s => { if (+s.value >= 0) m[s.dataset.k] = +s.value; });
    const missing = FIELDS.filter(f => f.need && m[f.key] == null);
    if (missing.length) { PD.toast('צריך לבחור עמודה עבור: ' + missing.map(f => f.label).join(', ')); return; }
    try { localStorage.setItem(sigOf(sheet.header), JSON.stringify(m)); } catch {}
    box.classList.add('off'); buildRows(m);
  };
}
async function onExcel(file) {
  if (!file) return;
  PD.busy(true, 'קורא את הקובץ…');
  try { sheet = await readWorkbook(file); }
  catch { PD.busy(false); PD.toast('לא הצלחתי לקרוא את הקובץ. כדאי לשמור אותו כ־xlsx או csv ולנסות שוב.'); return; }
  PD.busy(false);
  const map = guessMap(sheet.header);
  if (FIELDS.some(f => f.need && map[f.key] == null)) { showMap(map); return; }
  buildRows(map);
}
async function buildRows(map) {
  const cell = (r, k) => map[k] == null ? '' : String(r[map[k]] ?? '').trim();
  const num = v => String(v || '').replace(/[₪,\s]/g, '').replace(/[^\d.]/g, '');
  const old = new Map((D?.rows || []).map(r => [Portal.norm(r.sku), r]));
  const rows = sheet.rows.map(r => {
    const sku = cell(r, 'sku'); const prev = old.get(Portal.norm(sku));
    return { sku, name: cell(r, 'name'), price: num(cell(r, 'price')), sale: num(cell(r, 'sale')), category: cell(r, 'category'), catValue: '', desc: cell(r, 'desc'), active: true, pics: prev ? prev.pics : [], pub: { state: 'wait' } };
  }).filter(r => r.sku || r.name);
  D = { file: sheet.name, step: 1, rows, savedAt: Date.now() };
  await validate(); save(true); render();
}

// ---------- checks ----------
async function validate() {
  PD.busy(true, 'בודק את המוצרים מול האתר…');
  try {
    const cats = await PD.cats();
    if (!Portal.loadIndex().complete) await PD.connectAndIndex();
    else await Portal.updateIndex(null, 'quick').catch(() => {});
    const seen = new Map();
    D.rows.forEach(r => seen.set(Portal.norm(r.sku), (seen.get(Portal.norm(r.sku)) || 0) + 1));
    const norm = s => String(s || '').replace(/["'״׳]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
    for (const r of D.rows) {
      const issues = [];
      if (!r.catValue) { const c = cats.find(c => norm(c.text) === norm(r.category) || c.value === r.category); if (c) { r.catValue = c.value; r.category = c.text; } }
      if (!r.sku) issues.push('חסר מק"ט');
      if (!r.name) issues.push('חסר שם');
      if (!/^\d+(\.\d{1,2})?$/.test(r.price)) issues.push('מחיר לא תקין');
      if (r.sale && !/^\d+(\.\d{1,2})?$/.test(r.sale)) issues.push('מחיר מבצע לא תקין');
      if (r.sale && Number(r.sale) >= Number(r.price)) issues.push('מחיר המבצע לא נמוך מהמחיר');
      if (r.sku && seen.get(Portal.norm(r.sku)) > 1) issues.push('המק"ט מופיע בקובץ יותר מפעם אחת');
      if (!r.catValue) issues.push(r.category ? `הקטגוריה "${r.category}" לא קיימת באתר` : 'חסרה קטגוריה');
      r.issues = issues;
      r.exists = !!(r.sku && Portal.findSku(r.sku));
      r.status = r.pub?.state === 'done' ? 'done' : r.exists ? 'skip' : issues.length ? 'fix' : 'ready';
    }
  } catch (e) { PD.toast(PD.errText(e)); }
  finally { PD.busy(false); }
}
const readyRows = () => D.rows.filter(r => r.status === 'ready' || r.status === 'done');
const toPublish = () => D.rows.filter(r => r.status === 'ready' && r.pics.length && r.pub.state !== 'done');

// ---------- screens ----------
function steps(n) {
  const names = ['קובץ אקסל', 'תמונות', 'תצוגה מקדימה', 'פרסום'];
  $('bkSteps').innerHTML = names.map((t, i) => `<span class="${i + 1 < n ? 'done' : i + 1 === n ? 'on' : ''}"><i>${i + 1 < n ? '✓' : i + 1}</i>${t}</span>`).join('');
  $('bkSub').textContent = `שלב ${n} מתוך 4: ${names[n - 1]}`;
  ['bk1', 'bk2', 'bk3', 'bk4'].forEach((id, i) => $(id).classList.toggle('off', i + 1 !== n));
}
function render() {
  const n = D?.step || 1; steps(n);
  if (n === 1) renderTable(); else if (n === 2) renderCards(); else if (n === 3) renderPreview(); else renderPublish();
  scrollTo(0, 0);
}
function bar(next, prev, msg, nextOn = true) {
  $('bkNext').textContent = next; $('bkNext').disabled = !nextOn; $('bkNext').classList.toggle('off', !next);
  $('bkPrev').textContent = prev; $('bkPrev').classList.toggle('off', !prev);
  $('bkBarMsg').textContent = msg || '';
}

// step 1
async function renderTable() {
  const card = $('bkTableCard');
  if (!D || !D.rows.length) { card.classList.add('off'); bar('', '', 'גוררים קובץ אקסל כדי להתחיל. עדיין לא נשלח כלום לאתר.'); return; }
  card.classList.remove('off');
  const cats = await PD.cats();
  const c = k => D.rows.filter(r => r.status === k).length;
  $('bkTableTitle').textContent = `נקראו ${D.rows.length} מוצרים מהקובץ "${D.file}"`;
  $('bkCounts').innerHTML = [c('ready') + c('done') ? `<span class="tag ok">${c('ready') + c('done')} מוכנים</span>` : '', c('fix') ? `<span class="tag warn">${c('fix')} צריכים תיקון</span>` : '', c('skip') ? `<span class="tag skip">${c('skip')} כבר קיימים באתר</span>` : ''].join('');
  const head = '<div class="bkrow head"><span>מק"ט</span><span>שם</span><span>מחיר</span><span>מבצע</span><span>קטגוריה</span><span>תיאור</span><span>מצב</span></div>';
  $('bkTable').innerHTML = head + D.rows.map((r, i) => {
    const catCell = r.catValue ? esc(r.category) : `<select data-i="${i}" aria-label="קטגוריה למק&quot;ט ${esc(r.sku)}"><option value="">${esc(r.category || 'לבחור קטגוריה')}</option>${cats.map(c => `<option value="${esc(c.value)}">${esc(c.text)}</option>`).join('')}</select>`;
    const st = r.status === 'done' ? '<span class="tag ok">כבר פורסם</span>' : r.status === 'skip' ? '<span class="tag skip">מק"ט כבר קיים באתר · ידולג</span>' : r.status === 'fix' ? `<span class="tag warn" title="${esc(r.issues.join(', '))}">${esc(r.issues[0])}</span>` : '<span class="tag ok">מוכן</span>';
    return `<div class="bkrow ${r.status === 'fix' ? 'warn' : r.status === 'skip' ? 'skip' : ''}"><b>${esc(r.sku || '—')}</b><span>${esc(r.name || '—')}</span><span>${r.price ? esc(r.price) + ' ₪' : '—'}</span><span>${r.sale ? esc(r.sale) + ' ₪' : '—'}</span><span>${catCell}</span><span class="d" title="${esc(r.desc)}">${esc(r.desc || '—')}</span><span>${st}</span></div>`;
  }).join('');
  $('bkTable').querySelectorAll('select').forEach(s => s.onchange = async () => { const r = D.rows[+s.dataset.i]; const c = cats.find(c => c.value === s.value); if (!c) return; r.catValue = c.value; r.category = c.text; await validate(); save(); renderTable(); });
  const ready = c('ready') + c('done'), fix = c('fix');
  bar('המשך לתמונות', '', `${ready} מוצרים ימשיכו לשלב התמונות.${fix ? ` ${fix} מוצרים שצריכים תיקון לא ימשיכו: אפשר לתקן באקסל ולגרור אותו שוב.` : ''}${c('skip') ? ' מוצרים שכבר קיימים באתר לא ייווצרו שוב.' : ''} עדיין לא נשלח כלום לאתר.`, ready > 0);
}

// step 2
async function addPics(row, files) {
  const room = MAX_PICS - row.pics.length;
  const list = [...files].filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|gif|webp|bmp|heic)$/i.test(f.name));
  if (!list.length) return 0;
  if (list.length > room) PD.toast(`אפשר עד ${MAX_PICS} תמונות למוצר. נכנסו ${Math.max(room, 0)} הראשונות.`);
  let n = 0;
  for (const f of list.slice(0, Math.max(room, 0))) {
    try {
      const out = await Images.shrink(f);
      const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      await DB.put('pics', id, out);
      row.pics.push({ id, name: f.name, orig: f.size, size: out.size }); n++;
    } catch { PD.toast(`לא הצלחתי להשתמש בתמונה ${f.name}`); }
  }
  return n;
}
const kb = b => b >= 1048576 ? (b / 1048576).toFixed(1) + 'MB' : Math.round(b / 1024) + 'KB';
async function renderCards() {
  const rows = readyRows();
  const html = [];
  for (const [k, r] of rows.entries()) {
    const i = D.rows.indexOf(r);
    let pics = '';
    for (const [j, p] of r.pics.entries()) {
      const u = await picUrl(p.id);
      pics += `<div class="bkpic${j === 0 ? ' main' : ''}"><div class="im" style="background-image:url('${u}')" title="${esc(p.name)}"><button type="button" class="st" data-i="${i}" data-j="${j}" aria-label="${j === 0 ? 'תמונה ראשית' : 'להפוך לראשית'}">${j === 0 ? '★' : '☆'}</button><button type="button" class="rm" data-i="${i}" data-j="${j}" aria-label="הסרת התמונה">×</button></div><span class="sz">${j === 0 ? 'ראשית · ' : ''}${p.orig > p.size ? `הוקטנה מ־${kb(p.orig)} ל־${kb(p.size)}` : kb(p.size)}</span></div>`;
    }
    const zone = r.pics.length
      ? pics + (r.pics.length < MAX_PICS ? `<button type="button" class="bkadd" data-i="${i}">+<span>עוד תמונות</span></button>` : '')
      : `<div class="bkempty" data-i="${i}"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg><b>גוררים לכאן את התמונות של המוצר</b><span>כל גודל, כל שם, עד ${MAX_PICS} תמונות</span></div>`;
    const tag = r.status === 'done' ? '<span class="tag ok">כבר פורסם</span>' : r.pics.length ? `<span class="tag ok">${r.pics.length} תמונות · מוכן</span>` : '<span class="tag warn">חסרות תמונות</span>';
    html.push(`<div class="bkcard"><div class="bkinfo"><span class="muted small">מק"ט ${esc(r.sku)}</span><span class="n">${esc(r.name)}</span><span class="p">${esc(r.sale || r.price)} ₪${r.sale ? ` <s class="muted small">${esc(r.price)}</s>` : ''}</span><span class="muted small">${esc(r.category)}</span></div><div class="bkzone${r.pics.length ? ' has' : ''}" data-i="${i}">${zone}</div><div class="bkside">${tag}</div></div>`);
  }
  $('bkCards').innerHTML = html.join('');
  $('bkCards').querySelectorAll('.bkzone').forEach(z => {
    const row = D.rows[+z.dataset.i];
    z.ondragover = e => { e.preventDefault(); e.stopPropagation(); z.classList.add('over'); };
    z.ondragleave = () => z.classList.remove('over');
    z.onmouseenter = () => { activeCard = +z.dataset.i; };
    z.ondrop = async e => { e.preventDefault(); e.stopPropagation(); z.classList.remove('over'); const got = Images.readDrop(e.dataTransfer); PD.busy(true, 'מקטין תמונות…'); const r = await Images.fromDrop(got); await addPics(row, r.files); PD.busy(false); save(); renderCards(); if (r.failed) PD.toast(Images.DROP_FAIL); };
  });
  const pick = i => { activeCard = i; const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*,.zip'; inp.multiple = true; inp.onchange = async () => { PD.busy(true, 'מקטין תמונות…'); await addPics(D.rows[i], await Images.expand(inp.files)); PD.busy(false); save(); renderCards(); }; inp.click(); };
  $('bkCards').querySelectorAll('.bkempty,.bkadd').forEach(b => b.onclick = () => pick(+b.dataset.i));
  $('bkCards').querySelectorAll('.st').forEach(b => b.onclick = () => { const r = D.rows[+b.dataset.i], j = +b.dataset.j; if (j) { const [p] = r.pics.splice(j, 1); r.pics.unshift(p); save(); renderCards(); } });
  $('bkCards').querySelectorAll('.rm').forEach(b => b.onclick = () => { const r = D.rows[+b.dataset.i]; const [p] = r.pics.splice(+b.dataset.j, 1); DB.del('pics', p.id).catch(() => {}); save(); renderCards(); });
  const missing = rows.filter(r => r.status !== 'done' && !r.pics.length).length, ok = toPublish().length;
  bar('לתצוגה מקדימה', 'חזרה לאקסל', missing ? `ל־${missing} מוצרים עוד אין תמונות. הם לא יפורסמו עד שיהיו להם תמונות.` : 'לכל המוצרים יש תמונות.', ok > 0);
}
// Ctrl+V adds a copied picture to the card the mouse is on (or the last card used).
let activeCard = -1;
document.addEventListener('paste', async e => {
  if ($('scrBulk').classList.contains('off') || D?.step !== 2) return;
  const files = Images.fromPaste(e); if (!files.length) return;
  e.preventDefault();
  const row = D.rows[activeCard];
  if (!row || row.status === 'done') { PD.toast('מצביעים עם העכבר על הכרטיס של המוצר, ואז לוחצים Ctrl+V.'); return; }
  PD.busy(true, 'מקטין תמונות…'); const n = await addPics(row, files); PD.busy(false); save(); renderCards();
  PD.toast(`${n} תמונות נוספו ל${row.name}`);
});
// Dropping many pictures anywhere on the page: each goes to the product whose SKU starts its file name.
$('bk2').ondragover = e => { if (D?.step === 2) e.preventDefault(); };
$('bk2').ondrop = async e => {
  if (D?.step !== 2) return; e.preventDefault();
  const got = Images.readDrop(e.dataTransfer);
  const dropped = await Images.fromDrop(got);
  if (dropped.failed) PD.toast(Images.DROP_FAIL);
  const rows = readyRows().filter(r => r.status !== 'done').sort((a, b) => b.sku.length - a.sku.length);
  const groups = new Map(); let lost = 0;
  for (const f of dropped.files) {
    const base = f.name.toLowerCase();
    const r = rows.find(r => { const s = r.sku.toLowerCase(); return s && base.startsWith(s) && !/[0-9a-z]/.test(base.charAt(s.length)); });
    if (r) { if (!groups.has(r)) groups.set(r, []); groups.get(r).push(f); } else lost++;
  }
  PD.busy(true, 'מקטין ומסדר תמונות…');
  let n = 0;
  for (const [r, fs] of groups) { fs.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })); n += await addPics(r, fs); }
  PD.busy(false); save(); renderCards();
  PD.toast(`${n} תמונות חולקו ל־${groups.size} מוצרים${lost ? `. ${lost} תמונות לא התאימו לאף מק"ט, ואפשר לגרור אותן ישר לכרטיס` : ''}`);
};

// step 3
async function renderPreview() {
  const rows = toPublish();
  const cards = [];
  for (const r of rows) {
    const u = await picUrl(r.pics[0].id);
    cards.push(`<div class="bkpv"><div class="im" style="background-image:url('${u}')"></div><span class="c">${esc(r.category)}</span><span class="n">${esc(r.name)}</span><span class="p">${esc(r.sale || r.price)} ₪${r.sale ? `<s>${esc(r.price)} ₪</s>` : ''}</span><span class="s">מק"ט ${esc(r.sku)}</span>${r.desc ? `<span class="d">${esc(r.desc)}</span>` : ''}<span class="more">${r.pics.length} תמונות</span></div>`);
  }
  $('bkPreview').innerHTML = cards.join('');
  const skipped = readyRows().filter(r => r.status !== 'done' && !r.pics.length).length;
  bar(`פרסום הכל: ${rows.length} מוצרים`, 'חזרה לתמונות', skipped ? `${skipped} מוצרים בלי תמונות לא יפורסמו.` : 'לחיצה על פרסום שולחת את המוצרים לאתר, אחד אחרי השני.', rows.length > 0);
}

// step 4
let running = false, stopAsked = false;
function pubRow(r) {
  const st = { wait: '<span class="tag skip">ממתין</span>', work: '<span class="tag blue">מעלה…</span>', done: '<span class="tag ok">עלה לאתר ✓</span>', fail: '<span class="tag bad">לא עלה</span>', exists: '<span class="tag skip">כבר קיים באתר</span>' }[r.pub.state] || '';
  const extra = r.pub.state === 'done' && r.pub.link ? `<a href="${esc(r.pub.link)}" target="_blank" rel="noopener">לראות באתר</a>` : r.pub.state === 'fail' ? `<span class="small" style="color:#b91c1c">${esc(r.pub.msg || '')}</span>` : r.pub.state === 'exists' ? '<span class="small muted">לא נוצר שוב</span>' : '';
  return `<div class="bkpub"><b>${esc(r.sku)}</b><span>${esc(r.name)}</span><span class="muted small">${r.pics.length} תמונות</span><span>${st}</span><span>${extra}</span></div>`;
}
function renderPublish() {
  const rows = D.rows.filter(r => r.pubIn);
  const done = rows.filter(r => ['done', 'fail', 'exists'].includes(r.pub.state)).length;
  $('bkPubTitle').textContent = running ? `מפרסם ${rows.length} מוצרים… ${done} מתוך ${rows.length}` : `הסתיים: ${rows.filter(r => r.pub.state === 'done').length} עלו לאתר מתוך ${rows.length}`;
  $('bkPubHint').classList.toggle('off', !running);
  $('bkPubBar').style.width = (rows.length ? done / rows.length * 100 : 0) + '%';
  $('bkPubList').innerHTML = rows.map(pubRow).join('');
  const failed = rows.filter(r => r.pub.state === 'fail').length;
  if (running) bar(stopAsked ? 'עוצר אחרי המוצר הנוכחי…' : 'עצירה אחרי המוצר הנוכחי', '', 'עצירה לא מוחקת את מה שכבר עלה.', !stopAsked);
  else bar('סיום', failed ? `לנסות שוב ${failed} שלא עלו` : '', failed ? 'מוצר שלא עלה לא נשמר באתר בכלל.' : 'כל המוצרים נכנסו גם ל"פעולות אחרונות".');
}
async function publishAll() {
  running = true; stopAsked = false; D.step = 4; save(true); steps(4); renderPublish();
  try { if (!Portal.loadIndex().complete && !await PD.connectAndIndex()) throw new Error('INDEX_NOT_READY'); await Portal.ensureSession(); }
  catch (e) { running = false; PD.toast(PD.errText(e)); renderPublish(); return; }
  for (const r of D.rows.filter(r => r.pubIn && r.pub.state !== 'done' && r.pub.state !== 'exists')) {
    if (stopAsked) break;
    r.pub = { state: 'work' }; renderPublish();
    try {
      // A last live check, so a product that was added meanwhile is never created twice.
      await Portal.updateIndex(null, 'quick');
      const hit = Portal.findSku(r.sku);
      const live = hit ? await Portal.refreshOne(hit.id) : null;
      if (live && (Portal.norm(live.sku) === Portal.norm(r.sku) || Portal.norm(live.sku2) === Portal.norm(r.sku))) { r.pub = { state: 'exists' }; save(); continue; }
      const uploads = [];
      for (const [j, p] of r.pics.entries()) { const b = await DB.get('pics', p.id); if (b) uploads.push({ slot: j + 1, file: b }); }
      const info = await Portal.createProduct({ sku: r.sku, name: r.name, category: r.catValue, price: r.price, sale: r.sale || null, description: r.desc || null, active: r.active !== false }, uploads);
      r.pub = { state: 'done', id: info.id, link: Portal.siteLink(info) };
      PD.recent(`${info.name} · נוסף (הוספה מרובה)`, info.sku, [{ label: 'מוצר חדש', to: `${info.name} · ${info.price} ₪ · ${info.category}` }, { label: 'תמונות', to: `${info.pics.length} תמונות` }]);
    } catch (e) { r.pub = { state: 'fail', msg: PD.errText(e) }; }
    save(true); renderPublish();
  }
  running = false; save(true); renderPublish();
}

// ---------- buttons ----------
$('bkNext').onclick = async () => {
  if (!D) return;
  if (D.step === 1) { D.step = 2; save(); render(); }
  else if (D.step === 2) { D.step = 3; save(); render(); }
  else if (D.step === 3) {
    const rows = toPublish();
    if (!rows.length) return;
    if (!await PD.ask(`לפרסם ${rows.length} מוצרים חדשים באתר?`)) return;
    D.rows.forEach(r => { r.pubIn = rows.includes(r) || (r.pubIn && r.pub.state === 'done'); });
    publishAll();
  } else if (D.step === 4) {
    if (running) { stopAsked = true; renderPublish(); return; }
    if (await PD.ask('לסיים ולמחוק את הטיוטה מהמחשב? מה שעלה לאתר נשאר באתר.')) { await clearDraft(); PD.show('scrHome'); }
  }
};
$('bkPrev').onclick = () => {
  if (!D) return;
  if (D.step === 4 && !running) { publishAll(); return; }
  if (D.step > 1 && D.step < 4) { D.step--; save(); render(); }
};
$('bkBack').onclick = () => { if (running) { PD.toast('הפרסום עדיין רץ. אפשר לעצור אותו למטה.'); return; } PD.show('scrHome'); };
async function clearDraft() { D = null; sheet = null; urls.forEach(u => URL.revokeObjectURL(u)); urls.clear(); await DB.clear('draft').catch(() => {}); await DB.clear('pics').catch(() => {}); }

const xdrop = $('bkXlsDrop');
xdrop.ondragover = e => { e.preventDefault(); xdrop.classList.add('over'); };
xdrop.ondragleave = () => xdrop.classList.remove('over');
xdrop.ondrop = e => { e.preventDefault(); xdrop.classList.remove('over'); onExcel(e.dataTransfer.files[0]); };
$('bkXls').onchange = () => { const f = $('bkXls').files[0]; $('bkXls').value = ''; onExcel(f); };
// Empty products template. The category column is a dropdown of the site's real categories,
// and the price columns accept only positive numbers.
async function makeTemplate() {
  let cats = [];
  try { PD.busy(true, 'מביא את הקטגוריות מהאתר…'); cats = (await PD.cats()).map(c => c.text); } catch (e) { PD.busy(false); PD.toast(PD.errText(e)); return; }
  PD.busy(false);
  if (!cats.length) { PD.toast('לא הצלחתי לקרוא את הקטגוריות מהאתר. כדאי לבדוק את החיבור ולנסות שוב.'); return; }
  const ROWS = 500;
  const ws = XLSX.utils.aoa_to_sheet([['מק"ט', 'שם המוצר', 'מחיר', 'מחיר מבצע', 'קטגוריה', 'תיאור']]);
  ws['!ref'] = 'A1:F' + (ROWS + 1);
  ws['!cols'] = [{ wch: 14 }, { wch: 40 }, { wch: 10 }, { wch: 12 }, { wch: 24 }, { wch: 60 }];
  const cs = XLSX.utils.aoa_to_sheet([['קטגוריות באתר'], ...cats.map(c => [c])]);
  const help = XLSX.utils.aoa_to_sheet([
    ['איך ממלאים'], [''],
    ['שורה לכל מוצר בגיליון "מוצרים". הכותרות בשורה הראשונה נשארות כמו שהן.'],
    ['מק"ט, שם המוצר, מחיר וקטגוריה הם חובה. מחיר מבצע ותיאור לא חובה.'],
    ['תיאור: הטקסט שמופיע בעמוד המוצר. אפשר כמה שורות בתוך אותו תא, עם Alt+Enter.'],
    ['קטגוריה: לוחצים על התא ובוחרים מהרשימה שנפתחת. אפשר רק קטגוריה מהרשימה, ואקסל לא יקבל טקסט אחר.'],
    ['מחיר ומחיר מבצע: מספר בלבד, בלי ₪. מחיר המבצע צריך להיות נמוך מהמחיר.'],
    ['את התמונות לא שמים בקובץ. אחרי שגוררים את הקובץ לתוכנה, גוררים את התמונות לכל מוצר.'],
    [''], ['הקטגוריות נכונות ליום ' + new Date().toLocaleDateString('he-IL') + '. אם נוספה קטגוריה באתר, מורידים תבנית חדשה.']
  ]);
  help['!cols'] = [{ wch: 90 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'מוצרים');
  XLSX.utils.book_append_sheet(wb, help, 'איך ממלאים');
  XLSX.utils.book_append_sheet(wb, cs, 'קטגוריות');
  wb.Workbook = { Views: [{ RTL: true }], Sheets: [{ Hidden: 0 }, { Hidden: 0 }, { Hidden: 1 }] };
  // SheetJS can't write dropdowns, so they are added to the sheet's own file inside the xlsx.
  const zip = XLSX.CFB.read(new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })), { type: 'array' });
  const ent = XLSX.CFB.find(zip, '/xl/worksheets/sheet1.xml');
  let xml = new TextDecoder().decode(ent.content);
  const n = ROWS + 1;
  const dv = `<dataValidations count="3">` +
    `<dataValidation type="list" errorStyle="stop" allowBlank="1" showInputMessage="1" showErrorMessage="1" promptTitle="קטגוריה" prompt="בוחרים מהרשימה" errorTitle="קטגוריה" error="אפשר לבחור רק קטגוריה מהרשימה. הקטגוריות האלה קיימות היום באתר." sqref="E2:E${n}"><formula1>'קטגוריות'!$A$2:$A$${cats.length + 1}</formula1></dataValidation>` +
    `<dataValidation type="decimal" errorStyle="stop" operator="greaterThan" allowBlank="1" showErrorMessage="1" errorTitle="מחיר" error="מחיר הוא מספר גדול מ־0, בלי ₪." sqref="C2:C${n}"><formula1>0</formula1></dataValidation>` +
    `<dataValidation type="decimal" errorStyle="stop" operator="greaterThanOrEqual" allowBlank="1" showErrorMessage="1" errorTitle="מחיר מבצע" error="מחיר מבצע הוא מספר, בלי ₪." sqref="D2:D${n}"><formula1>0</formula1></dataValidation>` +
    `</dataValidations>`;
  const after = xml.includes('</mergeCells>') ? '</mergeCells>' : '</sheetData>';
  xml = xml.replace(after, after + dv);
  ent.content = new TextEncoder().encode(xml); ent.size = ent.content.length;
  const out = XLSX.CFB.write(zip, { fileType: 'zip', type: 'array' });
  const url = URL.createObjectURL(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a'); a.href = url; a.download = 'תבנית מוצרים חדשים.xlsx';
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  PD.toast(`התבנית מוכנה, עם ${cats.length} הקטגוריות של האתר. בוחרים איפה לשמור אותה.`);
}
$('bkTemplate').onclick = makeTemplate;
window.PDTemplate = makeTemplate;

$('btnBulk').onclick = async () => {
  if (!D) { try { D = await DB.get('draft', 'current') || null; } catch { D = null; } }
  if (D && D.rows?.length && !running) {
    const when = new Date(D.savedAt || Date.now()).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
    const keep = await PD.ask(`יש טיוטה שמורה מ־${when} (${D.rows.length} מוצרים מהקובץ "${D.file}"). להמשיך מאיפה שעצרת? "ביטול" יתחיל מחדש.`);
    if (!keep) await clearDraft();
    else if (D.step === 4) D.step = D.rows.some(r => r.pubIn && r.pub.state !== 'done') ? 4 : 3;
  }
  PD.show('scrBulk');
  if (D) { await validate(); save(); }
  render();
};
}
// Dropping a file outside a drop area does nothing, instead of opening it.
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => e.preventDefault());
