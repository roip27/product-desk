'use strict';
// Tools: change many prices at once, products with something missing, and the whole product list as an Excel file.
// Nothing changes on the site until the person confirms, and each product is re-read from the site right before it changes.
(() => {
const $ = id => document.getElementById(id);
const PD = window.PD, esc = PD.esc;
let tool = '', step = 1, stopAsked = false, running = false;
const money = v => (v === '' || v == null || !(Number(v) > 0)) ? '—' : (Math.round(Number(v) * 100) / 100) + ' ₪';
const numOf = v => { const s = String(v ?? '').replace(/[₪,\s]/g, '').replace(/[^\d.]/g, ''); return s === '' ? null : Number(s); };
const same = (a, b) => Math.abs(Number(a || 0) - Number(b || 0)) < 0.005;
const fmtDate = t => t ? new Date(t).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

function head(title, sub) { $('tlTitle').textContent = title; $('tlSub').textContent = sub || ''; }
function bar(next, prev, msg, nextOn = true) {
  const n = $('tlNext'), p = $('tlPrev');
  n.classList.toggle('off', !next); p.classList.toggle('off', !prev);
  if (next) { n.textContent = next.t; n.onclick = next.fn; n.disabled = !nextOn; }
  if (prev) { p.textContent = prev.t; p.onclick = prev.fn; }
  $('tlBarMsg').textContent = msg || '';
}
async function ready() {
  if (Portal.loadIndex().complete) return true;
  if (await PD.connectAndIndex()) return true;
  PD.toast(PD.NOT_READY); return false;
}
function leave() {
  if (running) { stopAsked = true; PD.toast('עוצר אחרי המוצר הנוכחי…'); return; }
  PD.show('scrHome');
}
$('tlBack').onclick = leave;
const openSku = sku => { PD.show('scrHome'); $('sku').value = sku; $('skuForm').requestSubmit(); };

// ====================== prices ======================
let P = null; // { mode, rows: [{id, sku, name, cat, from:{price,sale}, to:{price,sale}, state, msg}] }
const FIX = { sku: /מק"?ט|מקט|sku|קוד/i, price: /^(?!.*(מבצע|מועדון|sale)).*(מחיר|price)/i, sale: /מבצע|מועדון|sale/i };

async function openPrices() {
  if (!await ready()) return;
  tool = 'prices'; step = 1; P = { mode: P?.mode || 'xls', rows: [] };
  PD.show('scrTools'); renderPrices1();
}
function renderPrices1() {
  head('עדכון מחירים במכה', 'שלב 1 מתוך 3: מה משנים');
  const cats = [...new Set(Portal.allProducts().map(p => p.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'he'));
  $('tlBody').innerHTML = `
    <div class="tabs" role="group"><button type="button" data-m="xls" aria-pressed="${P.mode === 'xls'}">מקובץ אקסל</button><button type="button" data-m="pct" aria-pressed="${P.mode === 'pct'}">באחוזים לקטגוריה</button></div>
    <div class="card ${P.mode === 'xls' ? '' : 'off'}" id="prXls">
      <label class="bkdrop" id="prDrop"><input type="file" id="prFile" accept=".xlsx,.xls,.csv" hidden>
        <b>גוררים לכאן קובץ אקסל</b><span>עמודה של מק"ט ועמודה של מחיר. עמודת מחיר מבצע היא לא חובה.</span><span>אפשר גם קובץ שיוצא מ"ייצוא לאקסל" אחרי שינוי המחירים בו.</span></label>
      <div id="prMap" class="off"></div>
    </div>
    <div class="card ${P.mode === 'pct' ? '' : 'off'}" id="prPct">
      <div class="pctrow">
        <label>קטגוריה<select id="prCat"><option value="">כל המוצרים</option>${cats.map(c => `<option>${esc(c)}</option>`).join('')}</select></label>
        <label>שינוי באחוזים<input id="prPctVal" type="number" step="0.5" placeholder="למשל 10 או ‎-15"></label>
        <label>מה משנים<select id="prWhat"><option value="price">מחיר רגיל</option><option value="both">מחיר רגיל ומחיר מבצע</option><option value="sale">מחיר מבצע בלבד</option></select></label>
        <label>עיגול<select id="prRound"><option value="1">לשקל שלם</option><option value="90">לסיום ב־‎.90</option><option value="0">בלי עיגול</option></select></label>
      </div>
      <p class="small muted">מספר חיובי מעלה מחיר, מספר עם מינוס מוריד. לפני שמשהו משתנה באתר תופיע טבלה של ממה למה.</p>
    </div>`;
  $('tlBody').querySelectorAll('.tabs button').forEach(b => b.onclick = () => { P.mode = b.dataset.m; renderPrices1(); });
  const drop = $('prDrop');
  ['dragenter', 'dragover'].forEach(e => drop.addEventListener(e, ev => { ev.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(e => drop.addEventListener(e, () => drop.classList.remove('over')));
  drop.addEventListener('drop', ev => { ev.preventDefault(); const f = ev.dataTransfer.files[0]; if (f) readPriceFile(f); });
  $('prFile').onchange = () => { const f = $('prFile').files[0]; if (f) readPriceFile(f); };
  if (P.mode === 'pct') bar({ t: 'להציג ממה למה', fn: buildPct }, null, '');
  else bar(null, null, 'גוררים קובץ כדי להמשיך');
}
function readSheet(file) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => { try {
      const wb = XLSX.read(new Uint8Array(fr.result), { type: 'array' });
      const all = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' }).map(r => r.map(c => String(c ?? '').trim()));
      const hi = all.findIndex(r => r.filter(Boolean).length >= 2);
      if (hi < 0) throw new Error('empty');
      res({ header: all[hi], rows: all.slice(hi + 1).filter(r => r.some(Boolean)) });
    } catch (e) { rej(e); } };
    fr.onerror = () => rej(fr.error); fr.readAsArrayBuffer(file);
  });
}
async function readPriceFile(file) {
  let sh; try { sh = await readSheet(file); } catch { PD.toast('לא הצלחתי לקרוא את הקובץ. כדאי לשמור אותו כ־xlsx ולנסות שוב.'); return; }
  const map = {}; const used = new Set();
  for (const k of ['sku', 'sale', 'price']) { const i = sh.header.findIndex((h, j) => !used.has(j) && FIX[k].test(h)); if (i >= 0) { map[k] = i; used.add(i); } }
  const box = $('prMap'); box.classList.remove('off');
  const opts = (sel, none) => (none ? '<option value="-1">אין עמודה כזאת</option>' : '') + sh.header.map((h, i) => `<option value="${i}"${sel === i ? ' selected' : ''}>${esc(h || 'עמודה ' + (i + 1))}</option>`).join('');
  box.innerHTML = `<p><b>${esc(file.name)}</b>: ${sh.rows.length} שורות. אלה העמודות שזיהיתי, אפשר לשנות:</p>
    <div class="pctrow"><label>מק"ט<select id="mSku">${opts(map.sku ?? -1, true)}</select></label>
    <label>מחיר רגיל<select id="mPrice">${opts(map.price ?? -1, true)}</select></label>
    <label>מחיר מבצע<select id="mSale">${opts(map.sale ?? -1, true)}</select></label></div>`;
  P.sheet = sh;
  bar({ t: 'להציג ממה למה', fn: buildXls }, null, '');
}
function buildXls() {
  const si = +$('mSku').value, pi = +$('mPrice').value, ci = +$('mSale').value;
  if (si < 0 || (pi < 0 && ci < 0)) { PD.toast('צריך עמודת מק"ט ולפחות עמודת מחיר אחת.'); return; }
  const rows = []; const seen = new Set();
  for (const r of P.sheet.rows) {
    const sku = String(r[si] || '').trim(); if (!sku) continue;
    const row = { sku, state: 'wait', msg: '' };
    if (seen.has(Portal.norm(sku))) { row.state = 'bad'; row.msg = 'מופיע פעמיים בקובץ'; rows.push(row); continue; }
    seen.add(Portal.norm(sku));
    const it = Portal.findSku(sku);
    if (!it) { row.state = 'bad'; row.msg = 'לא נמצא באתר'; rows.push(row); continue; }
    Object.assign(row, { id: it.id, name: it.name, cat: it.category, from: { price: it.price, sale: it.sale } });
    const np = pi >= 0 ? numOf(r[pi]) : null, ns = ci >= 0 ? numOf(r[ci]) : null;
    if (pi >= 0 && String(r[pi]).trim() && !(np > 0)) { row.state = 'bad'; row.msg = 'מחיר לא תקין'; rows.push(row); continue; }
    row.to = { price: np != null && np > 0 ? String(np) : it.price, sale: ci >= 0 && String(r[ci]).trim() !== '' ? String(ns || 0) : it.sale };
    rows.push(row);
  }
  P.rows = rows; step = 2; renderPrices2();
}
function roundP(v, how) {
  if (how === '0') return Math.round(v * 100) / 100;
  if (how === '90') { const w = Math.floor(v); return v - w <= 0.9 ? w + 0.9 : w + 1.9; }
  return Math.round(v);
}
function buildPct() {
  const pct = Number($('prPctVal').value);
  if (!pct || !isFinite(pct)) { PD.toast('כדאי לכתוב בכמה אחוזים לשנות, למשל 10 או ‎-15.'); return; }
  if (pct <= -90 || pct > 300) { PD.toast('השינוי גדול מדי. כדאי לבדוק את המספר.'); return; }
  const cat = $('prCat').value, what = $('prWhat').value, how = $('prRound').value;
  P.desc = `${pct > 0 ? '+' : ''}${pct}% ${cat ? 'בקטגוריה ' + cat : 'לכל המוצרים'}`;
  const f = 1 + pct / 100;
  P.rows = Portal.allProducts().filter(p => !cat || p.category === cat).map(it => {
    const row = { id: it.id, sku: it.sku || '#' + it.id, name: it.name, cat: it.category, from: { price: it.price, sale: it.sale }, to: { price: it.price, sale: it.sale }, state: 'wait', msg: '' };
    if ((what === 'price' || what === 'both') && Number(it.price) > 0) row.to.price = String(roundP(Number(it.price) * f, how));
    if ((what === 'sale' || what === 'both') && Number(it.sale) > 0) row.to.sale = String(roundP(Number(it.sale) * f, how));
    return row;
  });
  step = 2; renderPrices2();
}
function checkRow(r) {
  if (r.state === 'bad' || r.state === 'done') return r;
  const changed = !same(r.from.price, r.to.price) || !same(r.from.sale, r.to.sale);
  if (!changed) { r.state = 'same'; r.msg = 'אין שינוי'; return r; }
  if (Number(r.to.sale) > 0 && Number(r.to.sale) >= Number(r.to.price)) { r.state = 'bad'; r.msg = 'מחיר המבצע לא נמוך מהמחיר הרגיל'; return r; }
  r.state = 'wait'; r.msg = ''; return r;
}
const arrow = (a, b) => same(a, b) ? `<span class="muted">${money(a)}</span>` : `<s class="muted">${money(a)}</s> ← <b class="${Number(b) > Number(a) ? 'up' : 'down'}">${money(b)}</b>`;
function stateTag(r) {
  return { wait: '<span class="tag blue">ישתנה</span>', same: '<span class="tag skip">אין שינוי</span>', bad: '<span class="tag warn">לא ישתנה</span>',
    work: '<span class="tag blue">מעדכן…</span>', done: '<span class="tag ok">עודכן ✓</span>', fail: '<span class="tag bad">לא עודכן</span>', moved: '<span class="tag warn">השתנה באתר</span>' }[r.state] || '';
}
function renderPrices2() {
  P.rows.forEach(checkRow);
  const go = P.rows.filter(r => r.state === 'wait'), bad = P.rows.filter(r => r.state === 'bad'), same = P.rows.filter(r => r.state === 'same');
  head('עדכון מחירים במכה', `שלב 2 מתוך 3: ממה למה${P.mode === 'pct' && P.desc ? ' · ' + P.desc : ''}`);
  const rows = [...go, ...bad, ...same];
  $('tlBody').innerHTML = `
    <div class="note">עד שלוחצים "עדכון באתר" שום דבר לא משתנה. המחירים האלה נלקחו מהרשימה ששמורה במחשב, ולפני כל מוצר התוכנה בודקת באתר שהמחיר לא השתנה בינתיים.</div>
    <div class="card"><p><b>${go.length}</b> מוצרים ישתנו${bad.length ? ` · <b>${bad.length}</b> לא ישתנו בגלל בעיה` : ''}${same.length ? ` · ${same.length} בלי שינוי` : ''}</p>
    <div class="bktable ptable">${priceHead()}${rows.slice(0, 400).map(priceRow).join('')}</div>${rows.length > 400 ? `<p class="small muted">מוצגות 400 שורות ראשונות מתוך ${rows.length}.</p>` : ''}</div>`;
  bar(go.length ? { t: `עדכון באתר: ${go.length} מוצרים`, fn: publishPrices } : null, { t: 'חזרה', fn: () => { step = 1; renderPrices1(); } }, go.length ? '' : 'אין מה לעדכן');
}
const priceHead = () => '<div class="bkrow head"><span>מק"ט</span><span>שם</span><span>קטגוריה</span><span>מחיר</span><span>מבצע</span><span>מצב</span><span></span></div>';
function priceRow(r) {
  return `<div class="bkrow${r.state === 'bad' || r.state === 'fail' || r.state === 'moved' ? ' warn' : r.state === 'same' ? ' skip' : ''}" data-id="${r.id || ''}">
    <b>${esc(r.sku)}</b><span class="d">${esc(r.name || '')}</span><span class="d">${esc(r.cat || '')}</span>
    <span>${r.from ? arrow(r.from.price, r.to ? r.to.price : r.from.price) : ''}</span><span>${r.from ? arrow(r.from.sale, r.to ? r.to.sale : r.from.sale) : ''}</span>
    <span>${stateTag(r)}</span><span class="small muted">${esc(r.msg || '')}</span></div>`;
}
async function publishPrices() {
  const go = P.rows.filter(r => r.state === 'wait');
  if (!await PD.ask(`לעדכן את המחירים של ${go.length} מוצרים באתר? המוצרים יתעדכנו אחד אחרי השני.`)) return;
  step = 3; running = true; stopAsked = false;
  head('עדכון מחירים במכה', 'שלב 3 מתוך 3: מעדכן באתר');
  const draw = () => {
    const done = go.filter(r => ['done', 'fail', 'moved'].includes(r.state)).length, ok = go.filter(r => r.state === 'done').length;
    $('tlBody').innerHTML = `<div class="card"><h3>${running ? `מעדכן ${done} מתוך ${go.length}…` : `הסתיים: עודכנו ${ok} מתוך ${go.length} מוצרים`}</h3>
      <div class="pbar"><div style="width:${Math.round(done / go.length * 100)}%"></div></div>
      <div class="bktable ptable" style="margin-top:14px">${priceHead()}${go.map(priceRow).join('')}</div></div>`;
    if (running) bar({ t: 'עצירה', fn: () => { stopAsked = true; $('tlBarMsg').textContent = 'עוצר אחרי המוצר הנוכחי…'; } }, null, 'אפשר להשאיר את החלון פתוח ולחכות.');
    else {
      const failed = go.filter(r => r.state === 'fail');
      bar({ t: 'סיום', fn: () => PD.show('scrHome') }, failed.length ? { t: `לנסות שוב ${failed.length} שלא עודכנו`, fn: () => { failed.forEach(r => { r.state = 'wait'; r.msg = ''; }); publishRetry(); } } : null, 'כל השינויים נכנסו גם ל"פעולות אחרונות".');
    }
  };
  const publishRetry = () => { P.rows = P.rows.filter(r => go.includes(r)); publishPrices(); };
  draw();
  for (const r of go) {
    if (stopAsked) break;
    r.state = 'work'; draw();
    try {
      const { info } = await Portal.readLive(r.id);
      if (!info || Portal.norm(info.sku) !== Portal.norm(r.sku) && Portal.norm(info.sku2) !== Portal.norm(r.sku)) { r.state = 'fail'; r.msg = 'המוצר לא נמצא באתר במספר הזה'; }
      else if (!same(info.price, r.from.price) || !same(info.sale, r.from.sale)) { r.state = 'moved'; r.msg = `באתר עכשיו ${money(info.price)} / ${money(info.sale)}, לא עודכן`; }
      else {
        const f = {}; if (!same(r.from.price, r.to.price)) f.price = r.to.price; if (!same(r.from.sale, r.to.sale)) f.sale = Number(r.to.sale) > 0 ? r.to.sale : '0';
        const after = await Portal.editProduct(r.id, f, [], []);
        if (after && same(after.price, r.to.price) && same(after.sale, r.to.sale)) { r.state = 'done'; r.msg = ''; }
        else { r.state = 'fail'; r.msg = 'האתר לא שמר את המחיר'; }
        const ch = []; if (!same(r.from.price, after?.price)) ch.push({ label: 'מחיר', from: money(r.from.price), to: money(after?.price) });
        if (!same(r.from.sale, after?.sale)) ch.push({ label: 'מחיר מבצע', from: money(r.from.sale), to: money(after?.sale) });
        if (ch.length) PD.recent('עדכון מחיר', r.sku, ch);
      }
    } catch (e) { r.state = 'fail'; r.msg = PD.errText(e); }
    draw();
  }
  go.filter(r => r.state === 'work' || r.state === 'wait').forEach(r => { r.state = 'fail'; r.msg = 'נעצר לפני המוצר הזה'; });
  running = false; draw();
}

// ====================== missing ======================
const PICS_KEY = 'pd-pics-v1';
const picsSaved = () => { try { const o = JSON.parse(localStorage.getItem(PICS_KEY)); return o && o.map ? { at: o.at, map: new Map(o.map) } : null; } catch { return null; } };
let M = { filter: 'all' };
const unfinished = p => !String(p.sku || '').trim() && !(Number(p.price) > 0);
const noCat = p => !p.category || /בחר|ללא קטגוריה/.test(p.category);
const noDesc = p => !String(p.descText || '').replace(/\s/g, '');
async function openMissing() {
  if (!await ready()) return;
  tool = 'missing'; PD.show('scrTools'); head('מוצרים חסרים', 'בודק…'); $('tlBody').innerHTML = ''; bar(null, null, '');
  let saved = picsSaved();
  if (!saved || Date.now() - saved.at > 864e5) await checkPics(); else renderMissing();
}
async function checkPics() {
  const ids = Portal.allProducts().map(p => p.id);
  PD.busy(true, 'בודק אילו מוצרים בלי תמונה…');
  try {
    const map = await Portal.pictureMap(ids, (d, t) => PD.busy(true, `בודק תמונות: ${d} מתוך ${t}`, t ? d / t * 100 : 100));
    localStorage.setItem(PICS_KEY, JSON.stringify({ at: Date.now(), map: [...map] }));
  } catch (e) { PD.toast(PD.errText(e)); }
  PD.busy(false); renderMissing();
}
function renderMissing() {
  const saved = picsSaved(); const pics = saved ? saved.map : new Map();
  const every = Portal.allProducts().map(p => ({ ...p, noPic: pics.has(p.id) ? !pics.get(p.id) : null, noDesc: noDesc(p), noCat: noCat(p), unf: unfinished(p) }));
  const all = every.filter(p => !p.unf);
  const lists = { pic: all.filter(p => p.noPic === true), desc: all.filter(p => p.noDesc), cat: all.filter(p => p.noCat), unf: every.filter(p => p.unf) };
  lists.all = all.filter(p => p.noPic === true || p.noDesc || p.noCat);
  const rows = lists[M.filter];
  head('מוצרים חסרים', `${lists.all.length} מוצרים מתוך ${all.length} חסר בהם משהו`);
  const yn = (v, txt) => v === null ? '<span class="muted">?</span>' : v ? `<span class="no">${txt}</span>` : '<span class="yes">✓</span>';
  $('tlBody').innerHTML = `
    <div class="chips" role="group">${[['all', 'הכל'], ['pic', 'בלי תמונה'], ['desc', 'בלי תיאור'], ['cat', 'בלי קטגוריה'], ['unf', 'רשומות לא גמורות']].map(([k, t]) => `<button type="button" data-f="${k}" aria-pressed="${M.filter === k}">${t} (${lists[k].length})</button>`).join('')}</div>
    <div class="card">${rows.length ? `<div class="bktable mtable"><div class="bkrow head"><span>מק"ט</span><span>שם</span><span>קטגוריה</span><span>תמונה</span><span>תיאור</span><span>מוצג</span></div>
      ${rows.map(p => `<div class="bkrow" data-sku="${esc(p.sku || '')}" data-id="${p.id}" title="לחיצה פותחת את המוצר לעריכה"><b>${esc(p.sku || '#' + p.id)}</b><span class="d">${esc(p.name)}</span><span class="d">${p.noCat ? '<span class="no">חסרה</span>' : esc(p.category)}</span><span>${yn(p.noPic, 'חסרה')}</span><span>${yn(p.noDesc, 'חסר')}</span><span class="small">${p.active ? 'כן' : 'מוסתר'}</span></div>`).join('')}</div>`
      : '<p>אין כאן מוצרים. כל הכבוד.</p>'}
    ${M.filter === 'unf' ? '<p class="small muted">רשומות בלי מק"ט ובלי מחיר. האתר לא מציג אותן. אפשר להשלים אותן, להסתיר או למחוק, ולא חייבים לעשות כלום.</p>' : ''}<p class="small muted">לחיצה על שורה פותחת את המוצר לעריכה. רשומות לא גמורות, בלי מק"ט ובלי מחיר, מופיעות רק בסינון שלהן. התמונות נבדקו ב־${fmtDate(saved?.at) || '—'}. התיאור והקטגוריה לפי הרשימה ששמורה במחשב.</p></div>`;
  $('tlBody').querySelectorAll('.chips button').forEach(b => b.onclick = () => { M.filter = b.dataset.f; renderMissing(); });
  $('tlBody').querySelectorAll('.mtable .bkrow[data-sku]').forEach(el => el.onclick = () => el.dataset.sku ? openSku(el.dataset.sku) : PD.toast(`לרשומה הזאת אין מק"ט, אז אי אפשר לפתוח אותה בתוכנה. היא מספר ${el.dataset.id} בפורטל.`));
  bar({ t: 'ייצוא הרשימה לאקסל', fn: () => exportRows(rows, 'מוצרים חסרים') }, { t: 'בדיקת תמונות מחדש', fn: checkPics }, '');
}

// ====================== export ======================
const COLS = [
  ['מק"ט', 14, p => p.sku || ''], ['שם המוצר', 34, p => p.name || ''], ['מותג', 16, p => p.brand || ''], ['קטגוריה', 18, p => p.category || ''],
  ['מחיר', 9, p => Number(p.price) > 0 ? Number(p.price) : ''], ['מחיר מבצע', 11, p => Number(p.sale) > 0 ? Number(p.sale) : ''],
  ['מוצג באתר', 10, p => p.active ? 'כן' : 'לא'], ['יש תמונה', 9, (p, pics) => pics && pics.has(p.id) ? (pics.get(p.id) ? 'כן' : 'לא') : ''],
  ['רשומה', 12, p => unfinished(p) ? 'לא גמורה' : 'גמורה'], ['תיאור', 50, p => p.descText || ''], ['קישור לאתר', 40, p => Portal.siteLink(p)], ['מספר בפורטל', 10, p => p.id]
];
function exportRows(list, name) {
  const saved = picsSaved(); const pics = saved ? saved.map : null;
  const data = [COLS.map(c => c[0]), ...list.map(p => COLS.map(c => c[2](p, pics)))];
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = COLS.map(c => ({ wch: c[1] }));
  // Filter buttons on every column title, so the file can be filtered by category, brand, shown on the site and so on.
  ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(1, data.length - 1), c: COLS.length - 1 } }) };
  const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, 'מוצרים');
  const d = new Date(); const stamp = `${d.getDate()}-${d.getMonth() + 1}-${d.getFullYear()}`;
  XLSX.writeFile(wb, `${name} ${stamp}.xlsx`);
  PD.toast(`הקובץ מוכן עם ${list.length} מוצרים. בוחרים איפה לשמור אותו.`);
}
let E = { cats: new Set(), shown: 'all', unf: 'out' };
const catsOf = list => [...new Set(list.map(p => p.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'he'));
function exportList() {
  return Portal.allProducts().filter(p => (!E.cats.size || E.cats.has(p.category)) && (E.shown === 'all' || (E.shown === 'on' ? p.active : !p.active)) && (E.unf === 'all' || (E.unf === 'only' ? unfinished(p) : !unfinished(p))));
}
async function openExport() {
  if (!await ready()) return;
  tool = 'export'; PD.show('scrTools');
  const all = Portal.allProducts(); const ix = Portal.loadIndex();
  const cats = catsOf(all); E.cats = new Set([...E.cats].filter(c => cats.includes(c)));
  const noBrand = all.some(p => !('brand' in p));
  const draw = () => {
    const list = exportList();
    head('ייצוא לאקסל', `${list.length} מוצרים ייכנסו לקובץ, מתוך ${all.length}`);
    $('tlBody').innerHTML = `
      <div class="card"><h3>אילו מוצרים?</h3>
        <p class="small muted">בלי בחירה נכנסות כל הקטגוריות. אפשר לבחור כמה.</p>
        <div class="chips" id="exCats"><button type="button" data-c="" aria-pressed="${!E.cats.size}">כל הקטגוריות</button>${cats.map(c => `<button type="button" data-c="${esc(c)}" aria-pressed="${E.cats.has(c)}">${esc(c)} (${all.filter(p => p.category === c).length})</button>`).join('')}</div>
        <h3 style="margin-top:18px">מוצגים באתר?</h3>
        <div class="tabs" id="exShown">${[['all', 'הכל'], ['on', 'רק מוצגים באתר'], ['off', 'רק מוסתרים']].map(([k, t]) => `<button type="button" data-s="${k}" aria-pressed="${E.shown === k}">${t}</button>`).join('')}</div>
        <h3 style="margin-top:18px">רשומות לא גמורות?</h3>
        <p class="small muted">רשומות בלי מק"ט ובלי מחיר, שהאתר לא מציג. יש ${all.filter(unfinished).length} כאלה.</p>
        <div class="tabs" id="exUnf">${[['out', 'בלי רשומות לא גמורות'], ['only', 'רק רשומות לא גמורות'], ['all', 'הכל']].map(([k, t]) => `<button type="button" data-u="${k}" aria-pressed="${E.unf === k}">${t}</button>`).join('')}</div>
      </div>
      <div class="card">
        <p>בקובץ יש לכל מוצר מק"ט, שם, מותג, קטגוריה, מחיר, מחיר מבצע, אם הוא מוצג באתר, אם יש לו תמונה, אם הרשומה גמורה, תיאור וקישור לעמוד שלו. בכל כותרת יש כפתור סינון, כך שבתוך הקובץ אפשר לסנן לפי קטגוריה, מותג, רשומות לא גמורות או כל עמודה אחרת.</p>
        <p>הרשימה נקראה במלואה מהאתר ב־<b>${fmtDate(ix.fullAt || ix.updatedAt) || '—'}</b>.${noBrand ? ' <b>עמודת המותג תתמלא אחרי קריאה מחדש מהאתר, פעם אחת.</b>' : ' אם שיניתם מוצרים בפורטל עצמו מאז, כדאי לקרוא הכל מחדש לפני הייצוא.'} זה לוקח כמה דקות.</p>
        <p class="small muted">את אותו קובץ אפשר לערוך ולגרור אחר כך ל"עדכון מחירים במכה", לפי עמודות המק"ט והמחיר.</p></div>`;
    $('exCats').querySelectorAll('button').forEach(b => b.onclick = () => { const c = b.dataset.c; if (!c) E.cats.clear(); else if (E.cats.has(c)) E.cats.delete(c); else E.cats.add(c); draw(); });
    $('exShown').querySelectorAll('button').forEach(b => b.onclick = () => { E.shown = b.dataset.s; draw(); });
    $('exUnf').querySelectorAll('button').forEach(b => b.onclick = () => { E.unf = b.dataset.u; draw(); });
    const name = () => E.cats.size === 1 ? [...E.cats][0] : E.cats.size ? 'מוצרים לפי קטגוריות' : 'כל המוצרים';
    const go = () => { const l = exportList(); if (!l.length) { PD.toast('אין מוצרים שמתאימים לבחירה.'); return; } exportRows(l, name() + (E.shown === 'on' ? ' מוצגים' : E.shown === 'off' ? ' מוסתרים' : '') + (E.unf === 'only' ? ' רשומות לא גמורות' : '')); };
    bar({ t: `ייצוא ${list.length} מוצרים`, fn: go }, { t: 'קריאה מחדש מהאתר ואז ייצוא', fn: async () => {
        PD.busy(true, 'קורא מחדש את כל המוצרים מהאתר…', 0);
        try { await Portal.updateIndex((d, t) => PD.busy(true, `קורא מחדש את כל המוצרים… ${d} מתוך ${t}`, t ? d / t * 100 : 100), 'full'); PD.busy(false); await openExport(); go(); }
        catch (e) { PD.busy(false); PD.toast(PD.errText(e)); }
      } }, '', list.length > 0);
  };
  draw();
}

$('btnTemplate').onclick = () => window.PDTemplate && window.PDTemplate();
$('btnPrices').onclick = openPrices;
$('btnMissing').onclick = openMissing;
$('btnExport').onclick = openExport;
window.PDTools = { openPrices, openMissing, openExport };
})();
