'use strict';
// Edit a category in two steps:
// 1. A list of the category's products with their pictures and details, to choose from.
//    Quick actions (hide, show, price by percent, move, delete) work on the chosen ones.
// 2. The chosen products as cards: change pictures (add, replace, delete, main), name, price,
//    sale price, description, category, shown or hidden, or mark the product for deletion. The SKU is fixed.
// Nothing changes on the site until the before-and-after list is confirmed,
// and each product is re-read from the site right before it changes.
(() => {
const $ = id => document.getElementById(id);
const PD = window.PD, esc = PD.esc;
const money = v => (v === '' || v == null || !(Number(v) > 0)) ? '—' : (Math.round(Number(v) * 100) / 100) + ' ₪';
const same = (a, b) => Math.abs(Number(a || 0) - Number(b || 0)) < 0.005;
const priceOk = v => v === '' || /^\d+(\.\d{1,2})?$/.test(String(v).trim());
const unfinished = p => !String(p.sku || '').trim() && !(Number(p.price) > 0);
const PIC_FRESH = 6 * 3600e3;
const picsKnown = p => !!p.at; // the product was read with its pictures

let cats = [], cat = '', filter = 'all', q = '', chosen = new Set(), E = [], step = 1, running = false, stopAsked = false, activeCard = -1, loadToken = 0;
const catValue = t => (cats.find(c => c.text === t) || {}).value || '';
const inCat = () => Portal.allProducts().filter(p => p.category === cat && !unfinished(p)).sort((a, b) => String(a.name).localeCompare(String(b.name), 'he'));

function head(t, s) { $('ceTitle').textContent = t; $('ceSub').textContent = s || ''; }
function setBar(html) { $('ceBar').innerHTML = html; }

// ---------------- step 1: the list ----------------
async function open() {
  if (!Portal.loadIndex().complete && !await PD.connectAndIndex()) { PD.toast(PD.NOT_READY); return; }
  try { cats = await PD.cats(); } catch (e) { PD.toast(PD.errText(e)); return; }
  if (E.length && E.some(changed) && await PD.ask(`יש שינויים שלא נשמרו ב"${cat}". להמשיך מהם?`)) { PD.show('scrCat'); drawEdit(); return; }
  E = []; chosen.clear(); step = 1;
  const all = Portal.allProducts();
  if (!cat || !cats.some(c => c.text === cat)) cat = (cats.find(c => all.some(p => p.category === c.text)) || cats[0] || {}).text || '';
  PD.show('scrCat'); drawList(); loadPics();
}
const noPics = p => picsKnown(p) && !(p.pics || []).length;
const noDesc = p => !String(p.descText || '').trim();
function listRows() {
  const low = q.trim().toLowerCase();
  return inCat().filter(p => {
    if (low && !(String(p.name).toLowerCase().includes(low) || String(p.sku).toLowerCase().includes(low))) return false;
    if (filter === 'on') return p.active;
    if (filter === 'off') return !p.active;
    if (filter === 'nopic') return noPics(p);
    if (filter === 'nodesc') return noDesc(p);
    return true;
  });
}
function thumbs(p) {
  const pics = p.pics || [];
  if (!pics.length && !picsKnown(p)) return '<span class="cethumb main wait" title="טוען תמונות"></span>';
  if (!pics.length) return '<span class="cenopic">אין תמונות</span>';
  const more = pics.length > 4 ? `<span class="cemore">+${pics.length - 4}</span>` : '';
  return `<span class="cethumb main" style="background-image:url('${esc(pics[0])}')"></span>` + pics.slice(1, 4).map(u => `<span class="cethumb" style="background-image:url('${esc(u)}')"></span>`).join('') + more;
}
function drawList() {
  step = 1;
  const all = inCat(), rows = listRows();
  const count = k => all.filter(p => k === 'on' ? p.active : k === 'off' ? !p.active : k === 'nopic' ? noPics(p) : k === 'nodesc' ? noDesc(p) : true).length;
  const allCount = t => Portal.allProducts().filter(x => x.category === t && !unfinished(x)).length;
  head('עריכת קטגוריה', `${cat} · ${all.length} מוצרים`);
  const selAll = rows.length && rows.every(p => chosen.has(p.id));
  $('ceBody').innerHTML = `
    <div class="cecats"><span class="muted small">קטגוריה:</span>${cats.map(c => `<button type="button" data-c="${esc(c.text)}" aria-pressed="${c.text === cat}">${esc(c.text)} <span>${allCount(c.text)}</span></button>`).join('')}</div>
    <div class="cefilters">
      <label class="cesearch"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input id="ceQ" placeholder='חיפוש לפי שם או מק"ט' value="${esc(q)}"></label>
      ${[['all', 'הכל'], ['on', 'מוצגים'], ['off', 'מוסתרים'], ['nopic', 'בלי תמונות'], ['nodesc', 'בלי תיאור']].map(([k, t]) => `<button type="button" class="cechip" data-f="${k}" aria-pressed="${filter === k}">${t} (${count(k)})</button>`).join('')}
    </div>
    <div class="celisttable">
      <div class="celrow head"><span><input type="checkbox" id="ceAll" ${selAll ? 'checked' : ''} aria-label="בחירת הכל"></span><span>תמונות</span><span>מק"ט</span><span>שם</span><span>מחיר</span><span>באתר</span><span>תיאור</span></div>
      ${rows.length ? rows.map(p => `<div class="celrow${chosen.has(p.id) ? ' on' : ''}" data-id="${p.id}">
        <span><input type="checkbox" class="cepick" ${chosen.has(p.id) ? 'checked' : ''} aria-label="בחירה"></span>
        <span class="cestrip${(p.pics || []).length ? ' view' : ''}" title="${(p.pics || []).length ? 'לחיצה מגדילה את התמונות' : ''}">${thumbs(p)}</span>
        <span class="muted">${esc(p.sku)}</span>
        <b>${esc(p.name)}</b>
        <span>${Number(p.sale) > 0 ? `<b class="blue">${money(p.sale)}</b> <s class="muted small">${money(p.price)}</s>` : `<b>${money(p.price)}</b>`}</span>
        <span>${p.active ? '<span class="tag ok">מוצג</span>' : '<span class="tag skip">מוסתר</span>'}</span>
        <span class="cedesc1">${noDesc(p) ? '<span class="no">אין תיאור</span>' : esc(String(p.descText).slice(0, 90))}</span>
      </div>`).join('') : '<div class="celempty">אין מוצרים שמתאימים לחיפוש.</div>'}
    </div>
    <p class="small muted" id="cePicNote"></p>`;
  $('ceBody').querySelectorAll('.cecats button').forEach(b => b.onclick = () => { if (b.dataset.c === cat) return; cat = b.dataset.c; chosen.clear(); q = ''; filter = 'all'; drawList(); loadPics(); });
  $('ceBody').querySelectorAll('.cechip').forEach(b => b.onclick = () => { filter = b.dataset.f; drawList(); });
  const qi = $('ceQ'); qi.oninput = () => { q = qi.value; const pos = qi.selectionStart; drawList(); const n = $('ceQ'); n.focus(); n.setSelectionRange(pos, pos); };
  $('ceAll').onchange = () => { const on = $('ceAll').checked; rows.forEach(p => on ? chosen.add(p.id) : chosen.delete(p.id)); drawList(); };
  $('ceBody').querySelectorAll('.cestrip.view').forEach(el => el.onclick = e => { e.stopPropagation(); const p = Portal.allProducts().find(x => x.id === +el.closest('.celrow').dataset.id); if (p) PD.viewPics(p.pics); });
  $('ceBody').querySelectorAll('.celrow[data-id]').forEach(el => el.onclick = e => {
    const id = +el.dataset.id;
    if (e.target.tagName === 'INPUT') { e.target.checked ? chosen.add(id) : chosen.delete(id); }
    else { chosen.has(id) ? chosen.delete(id) : chosen.add(id); }
    drawList();
  });
  listBar();
}
function listBar() {
  const n = chosen.size;
  setBar(n ? `<span class="cecount">${n} נבחרו <button type="button" class="linkbtn" id="ceClear">ביטול הבחירה</button></span>
    <button type="button" class="btn small" data-q="hide">הסתרה</button>
    <button type="button" class="btn small" data-q="show">הצגה באתר</button>
    <span class="cepop"><button type="button" class="btn small" data-pop="popPct">שינוי מחיר ב־% ▾</button>
      <div class="cepopbox off" id="popPct"><b>שינוי מחיר ב־%</b>
        <label>בכמה אחוזים<input id="pPct" type="number" step="0.5" placeholder="למשל 10 או ‎-15"></label>
        <label>מה משנים<select id="pWhat"><option value="price">מחיר רגיל</option><option value="both">רגיל ומבצע</option><option value="sale">מחיר מבצע</option></select></label>
        <label>עיגול<select id="pRound"><option value="1">לשקל שלם</option><option value="90">לסיום ב־.90</option><option value="0">בלי עיגול</option></select></label>
        <button type="button" class="btn primary small" data-q="pct">להציג ממה למה</button></div></span>
    <span class="cepop"><button type="button" class="btn small" data-pop="popMove">העברה לקטגוריה ▾</button>
      <div class="cepopbox off" id="popMove"><b>להעביר ל…</b>${cats.filter(c => c.text !== cat).map(c => `<button type="button" class="cemovebtn" data-move="${esc(c.text)}">${esc(c.text)}</button>`).join('')}</div></span>
    <button type="button" class="btn small danger-soft" data-q="del">מחיקה</button>
    <button type="button" class="btn primary ceprimary" id="ceGoEdit">עריכת ${n === 1 ? 'המוצר' : n + ' המוצרים'} ←</button>`
    : `<span class="muted">בוחרים מוצרים בלחיצה על השורה, ואז עורכים אותם או בוחרים פעולה.</span>`);
  if (!n) return;
  $('ceClear').onclick = () => { chosen.clear(); drawList(); };
  $('ceGoEdit').onclick = startEdit;
  $('ceBar').querySelectorAll('[data-pop]').forEach(b => b.onclick = e => {
    e.stopPropagation(); const box = $(b.dataset.pop); const was = !box.classList.contains('off');
    $('ceBar').querySelectorAll('.cepopbox').forEach(x => x.classList.add('off')); if (!was) box.classList.remove('off');
  });
  $('ceBar').querySelectorAll('.cepopbox').forEach(x => x.onclick = e => e.stopPropagation());
  $('ceBar').querySelectorAll('[data-q]').forEach(b => b.onclick = () => quick(b.dataset.q));
  $('ceBar').querySelectorAll('[data-move]').forEach(b => b.onclick = () => quick('move', b.dataset.move));
}
document.addEventListener('click', () => { const bar = $('ceBar'); if (bar) bar.querySelectorAll('.cepopbox').forEach(x => x.classList.add('off')); });

// Pictures and live details for the category, read from the portal one product at a time.
async function loadPics() {
  const token = ++loadToken;
  const need = inCat().filter(p => !p.at || Date.now() - p.at > PIC_FRESH);
  let n = 0;
  for (const p of need) {
    if (token !== loadToken || step !== 1) return;
    const note = $('cePicNote'); if (note) note.textContent = `טוען תמונות ופרטים עדכניים מהאתר: ${n} מתוך ${need.length}…`;
    try { await Portal.refreshOne(p.id); } catch (e) { if (e.message === 'SESSION' || e.message === 'NO_NET') break; }
    n++;
    if (token === loadToken && step === 1) drawList();
  }
  const note = $('cePicNote'); if (note && token === loadToken && step === 1) note.textContent = need.length ? 'התמונות והפרטים נקראו עכשיו מהאתר.' : '';
}

// ---------------- editing model ----------------
function fresh(p) {
  const slots = Array.from({ length: 6 }, () => ({ url: '', file: null, preview: '', remove: false, moved: 0 }));
  (p.pics || []).forEach((u, i) => { const n = (p.picSlots && p.picSlots[i]) || i + 1; if (n >= 1 && n <= 6) slots[n - 1].url = u; });
  return { p, e: { name: p.name || '', price: p.price || '', sale: Number(p.sale) > 0 ? String(p.sale) : '', desc: p.descText || '', active: !!p.active, cat: p.category }, slots, del: false };
}
const uploads = r => r.slots.map((x, i) => x.file ? { slot: i + 1, file: x.file } : null).filter(Boolean);
const removes = r => r.slots.map((x, i) => x.remove && x.url && !x.file ? i + 1 : 0).filter(Boolean);
function picNote(r) {
  const s = r.slots, parts = [], nm = n => n === 1 ? 'הראשית' : 'תמונה ' + n;
  const newIn = s.map((x, i) => x.file && !x.moved ? i + 1 : 0).filter(Boolean);
  const oldMainMoved = s.some((x, i) => i > 0 && x.file && x.moved === 1);
  if (s[0].file && s[0].moved) parts.push(`תמונה ${s[0].moved} תהיה הראשית`);
  else if (s[0].file && oldMainMoved) parts.push('התמונה החדשה תהיה הראשית');
  const add = newIn.filter(n => !s[n - 1].url && !(n === 1 && oldMainMoved)), rp = newIn.filter(n => s[n - 1].url && !(n === 1 && oldMainMoved));
  if (add.length) parts.push(add.length === 1 ? 'תמונה חדשה אחת' : `${add.length} תמונות חדשות`);
  if (rp.length) parts.push('הוחלפו: ' + rp.map(nm).join(', '));
  const rm = removes(r); if (rm.length) parts.push('יימחקו: ' + rm.map(nm).join(', '));
  return parts.join(' · ');
}
function changes(r) {
  const p = r.p, e = r.e, out = [];
  if (r.del) return [{ label: 'המוצר יימחק מהאתר', to: p.name }];
  if (e.name.trim() !== (p.name || '')) out.push({ label: 'שם', from: p.name, to: e.name.trim() });
  if (!same(e.price, p.price)) out.push({ label: 'מחיר', from: money(p.price), to: money(e.price) });
  if (!same(e.sale, Number(p.sale) > 0 ? p.sale : 0)) out.push({ label: 'מחיר מבצע', from: money(p.sale), to: money(e.sale) });
  if (e.desc.trim() !== (p.descText || '').trim()) out.push({ label: 'תיאור', from: p.descText || 'ריק', to: e.desc.trim() || 'ריק' });
  if (e.cat !== p.category) out.push({ label: 'קטגוריה', from: p.category, to: e.cat });
  if (e.active !== !!p.active) out.push({ label: 'הצגה באתר', from: p.active ? 'מוצג באתר' : 'מוסתר מהאתר', to: e.active ? 'מוצג באתר' : 'מוסתר מהאתר' });
  const pn = picNote(r); if (pn) out.push({ label: 'תמונות', to: pn });
  return out;
}
const changed = r => changes(r).length > 0;
function problem(r) {
  if (r.del) return '';
  const e = r.e;
  if (!e.name.trim()) return 'צריך שם';
  if (!priceOk(e.price) || !(Number(e.price) > 0)) return 'המחיר צריך להיות מספר';
  if (!priceOk(e.sale)) return 'מחיר המבצע צריך להיות מספר';
  if (e.sale && Number(e.sale) >= Number(e.price)) return 'מחיר המבצע צריך להיות נמוך מהמחיר';
  if (removes(r).length && !r.slots.some(x => x.file || (x.url && !x.remove))) return 'צריך להשאיר לפחות תמונה אחת';
  return '';
}
function roundP(v, how) {
  if (how === '0') return Math.round(v * 100) / 100;
  if (how === '90') { const w = Math.floor(v); return v - w <= 0.9 ? w + 0.9 : w + 1.9; }
  return Math.round(v);
}
// Quick actions on the chosen products go straight to the before-and-after list.
function quick(a, arg) {
  const list = inCat().filter(p => chosen.has(p.id)).map(fresh);
  if (a === 'pct') {
    const pct = Number($('pPct').value), what = $('pWhat').value, how = $('pRound').value;
    if (!pct || !isFinite(pct)) { PD.toast('כדאי לכתוב בכמה אחוזים לשנות, למשל 10 או ‎-15.'); return; }
    if (pct <= -90 || pct > 300) { PD.toast('השינוי גדול מדי. כדאי לבדוק את המספר.'); return; }
    const f = 1 + pct / 100;
    list.forEach(r => {
      if ((what === 'price' || what === 'both') && Number(r.e.price) > 0) r.e.price = String(roundP(Number(r.e.price) * f, how));
      if ((what === 'sale' || what === 'both') && Number(r.e.sale) > 0) r.e.sale = String(roundP(Number(r.e.sale) * f, how));
    });
  }
  if (a === 'hide' || a === 'show') list.forEach(r => r.e.active = a === 'show');
  if (a === 'move') list.forEach(r => r.e.cat = arg);
  if (a === 'del') list.forEach(r => r.del = true);
  E = list; review('list');
}

// ---------------- step 2: edit the chosen products ----------------
function startEdit() { E = inCat().filter(p => chosen.has(p.id)).map(fresh); drawEdit(); }
function slotHtml(r, ri, x, i) {
  const img = x.preview || x.url; if (!img) return '';
  const main = i === 0, fresh = x.file && !x.moved;
  const badges = (main ? '<span class="cebadge main">ראשית</span>' : '') + (fresh ? `<span class="cebadge new">${x.url ? 'מחליפה' : 'חדשה'}</span>` : '');
  const btns = x.remove ? `<button type="button" class="cepb undo" data-a="keep" title="להשאיר">↺</button>`
    : (fresh ? `<button type="button" class="cepb" data-a="undo" title="ביטול התמונה החדשה">✕</button>` : `<button type="button" class="cepb rm" data-a="rm" title="מחיקת התמונה">✕</button>`)
      + `<button type="button" class="cepb rep" data-a="rep" title="החלפה בתמונה אחרת">⟳</button>`
      + (!main ? `<button type="button" class="cepb star" data-a="main" title="לעשות ראשית">★</button>` : '');
  return `<div class="ceslot${main ? ' big' : ''}${x.remove ? ' gone' : ''}" data-r="${ri}" data-s="${i}"><div class="ceimg" style="background-image:url('${esc(img)}')" title="לחיצה מגדילה">${btns}${badges}</div>${x.remove ? '<span class="small no">תימחק בשמירה</span>' : ''}</div>`;
}
function cardHtml(r, ri) {
  const e = r.e, ch = changes(r), bad = problem(r), p = r.p;
  const hasRoom = r.slots.some(x => !x.url && !x.file);
  const field = (label, f, val, cls, was) => `<label class="cefield ${cls}${was ? ' chg' : ''}"><span>${label}</span><input class="cein" data-f="${f}" value="${esc(val)}" ${f !== 'name' ? 'inputmode="decimal"' : ''} ${r.del ? 'disabled' : ''}>${was ? `<small>היה: <s>${esc(was)}</s></small>` : ''}</label>`;
  return `<section class="cecard${r.del ? ' del' : ''}${bad ? ' bad' : ''}" data-r="${ri}">
    <div class="cepics">${r.slots.map((x, i) => slotHtml(r, ri, x, i)).join('')}${hasRoom && !r.del ? `<button type="button" class="ceadd" data-r="${ri}"><b>+</b>גוררים, Ctrl+V<br>או לחיצה</button>` : ''}</div>
    <div class="cemain">
      <div class="cetop">
        <span class="cesku" title="המק״ט הוא המפתח של המוצר ולא משתנה"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>מק"ט ${esc(p.sku)}</span>
        ${ch.length && !r.del ? `<span class="tag blue">${ch.length === 1 ? 'שינוי אחד' : ch.length + ' שינויים'}</span><button type="button" class="linkbtn" data-undoall="1">ביטול השינויים</button>` : ''}
        ${bad ? `<span class="tag warn">${esc(bad)}</span>` : ''}
        <span class="sp"></span>
        ${r.slots.some(x => x.url) ? `<button type="button" class="btn small" data-dl="1" title="שומר במחשב את התמונות שיש היום באתר">⬇ הורדת התמונות</button>` : ''}
        ${r.del ? `<span class="tag bad">יימחק בשמירה</span><button type="button" class="btn small" data-undel="1">ביטול המחיקה</button>` : `<button type="button" class="btn small danger-soft" data-del="1">מחיקת המוצר</button>`}
      </div>
      <div class="cegrid">
        ${field('שם המוצר', 'name', e.name, 'wide', e.name.trim() !== (p.name || '') ? p.name : '')}
        ${field('מחיר (₪)', 'price', e.price, 'num', !same(e.price, p.price) ? money(p.price) : '')}
        ${field('מחיר מבצע (₪)', 'sale', e.sale, 'num', !same(e.sale, Number(p.sale) > 0 ? p.sale : 0) ? money(p.sale) : '')}
        <label class="cefield${e.cat !== p.category ? ' chg' : ''}"><span>קטגוריה</span><select class="cein" data-f="cat" ${r.del ? 'disabled' : ''}>${cats.map(c => `<option${c.text === e.cat ? ' selected' : ''}>${esc(c.text)}</option>`).join('')}</select></label>
        <div class="cefield"><span>באתר</span><button type="button" class="ceswitch${e.active ? ' on' : ''}" data-sw="1" ${r.del ? 'disabled' : ''} role="switch" aria-checked="${e.active}"><i></i>${e.active ? 'מוצג באתר' : 'מוסתר'}</button></div>
        <label class="cefield full${e.desc.trim() !== (p.descText || '').trim() ? ' chg' : ''}"><span>תיאור</span><textarea class="cein" data-f="desc" rows="3" ${r.del ? 'disabled' : ''}>${esc(e.desc)}</textarea></label>
      </div>
    </div>
  </section>`;
}
function drawEdit() {
  step = 2;
  head('עריכת קטגוריה', `${cat} · עורכים ${E.length === 1 ? 'מוצר אחד' : E.length + ' מוצרים'}`);
  $('ceBody').innerHTML = `<div class="note">לחיצה על תמונה מגדילה אותה. ★ הופך תמונה לראשית, ⟳ מחליף אותה, ✕ מוחק, ובמשבצת + גוררים או מדביקים תמונות. המק"ט נעול. שום דבר לא משתנה באתר עד "שמירה".</div>` + E.map(cardHtml).join('');
  wireEdit(); editBar();
}
function editBar() {
  const n = E.filter(changed).length;
  setBar(`<button type="button" class="btn" id="ceBack">חזרה לרשימה</button>
    <span class="muted">${n ? `${n === 1 ? 'מוצר אחד' : n + ' מוצרים'} עם שינויים. לפני השמירה תופיע רשימה של ממה למה.` : 'עוד אין שינויים.'}</span>
    <button type="button" class="btn primary ceprimary" id="ceSave" ${n ? '' : 'disabled'}>${n ? `שמירה: ${n === 1 ? 'מוצר אחד' : n + ' מוצרים'}` : 'שמירה'}</button>`);
  $('ceBack').onclick = async () => { if (E.some(changed) && !await PD.ask('השינויים שעשית כאן יימחקו. לחזור לרשימה?')) return; E = []; drawList(); };
  $('ceSave').onclick = () => review('edit');
}
function redrawCard(ri) {
  const el = $('ceBody').querySelector(`.cecard[data-r="${ri}"]`); if (!el) return drawEdit();
  const act = document.activeElement, f = act && act.dataset ? act.dataset.f : null;
  let pos = null; try { pos = act && act.selectionStart; } catch {}
  const t = document.createElement('div'); t.innerHTML = cardHtml(E[ri], ri); el.replaceWith(t.firstElementChild);
  wireEdit(); editBar();
  if (f) { const n = $('ceBody').querySelector(`.cecard[data-r="${ri}"] [data-f="${f}"]`); if (n) { n.focus(); try { if (pos != null) n.setSelectionRange(pos, pos); } catch {} } }
}
let pickFor = null;
function wireEdit() {
  const body = $('ceBody');
  const idx = el => +el.closest('.cecard').dataset.r;
  body.querySelectorAll('.cein').forEach(inp => {
    inp.oninput = () => { E[idx(inp)].e[inp.dataset.f] = inp.value; };
    inp.onchange = () => { const ri = idx(inp); E[ri].e[inp.dataset.f] = inp.tagName === 'SELECT' ? inp.value : inp.value.trim(); redrawCard(ri); };
  });
  body.querySelectorAll('[data-sw]').forEach(b => b.onclick = () => { const ri = idx(b); E[ri].e.active = !E[ri].e.active; redrawCard(ri); });
  body.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { const ri = idx(b); E[ri].del = true; redrawCard(ri); });
  body.querySelectorAll('[data-undel]').forEach(b => b.onclick = () => { const ri = idx(b); E[ri].del = false; redrawCard(ri); });
  body.querySelectorAll('[data-undoall]').forEach(b => b.onclick = () => { const ri = idx(b); E[ri] = fresh(E[ri].p); redrawCard(ri); });
  body.querySelectorAll('.ceslot .cepb').forEach(b => b.onclick = async ev => {
    ev.stopPropagation();
    const s = b.closest('.ceslot'), ri = +s.dataset.r, i = +s.dataset.s, r = E[ri], x = r.slots[i];
    if (r.del) return;
    if (b.dataset.a === 'rm') { if (x.file) { x.file = null; x.preview = ''; x.moved = 0; } x.remove = !!x.url; }
    else if (b.dataset.a === 'keep') x.remove = false;
    else if (b.dataset.a === 'undo') { x.file = null; x.preview = ''; x.moved = 0; }
    else if (b.dataset.a === 'rep') { pickFor = { ri, slot: i }; $('ceFiles').multiple = false; $('ceFiles').click(); return; }
    else if (b.dataset.a === 'main') { await makeMain(r, i); }
    redrawCard(ri);
  });
  body.querySelectorAll('.ceslot .ceimg').forEach(d => d.onclick = () => {
    const s = d.closest('.ceslot'), r = E[+s.dataset.r], shown = r.slots.filter(x => (x.preview || x.url) && !x.remove);
    const me = r.slots[+s.dataset.s];
    PD.viewPics(shown.map(x => x.preview || x.url), Math.max(0, shown.indexOf(me)));
  });
  body.querySelectorAll('[data-dl]').forEach(b => b.onclick = () => downloadPics(E[idx(b)]));
  body.querySelectorAll('.ceadd').forEach(b => b.onclick = () => { pickFor = { ri: +b.dataset.r, slot: -1 }; $('ceFiles').multiple = true; $('ceFiles').click(); });
  body.querySelectorAll('.cecard').forEach(el => {
    el.onmouseenter = () => { activeCard = +el.dataset.r; };
    el.ondragover = e => { e.preventDefault(); e.stopPropagation(); el.classList.add('over'); };
    el.ondragleave = e => { if (!el.contains(e.relatedTarget)) el.classList.remove('over'); };
    el.ondrop = async e => {
      e.preventDefault(); e.stopPropagation(); el.classList.remove('over');
      const got = Images.readDrop(e.dataTransfer); const d = await Images.fromDrop(got);
      await addFiles(+el.dataset.r, d.files, -1);
      if (d.failed || (!d.files.length && got.urls.length)) PD.toast(Images.DROP_FAIL);
    };
  });
}
// A picture that is on the site today, as a file, so it can move to another place.
const siteFile = (r, x, i) => Portal.pictureFile(x.url, `${r.p.sku || r.p.id}-${i + 1}.jpg`).then(Images.shrink);
// Swaps a picture with the main one. Pictures that are on the site are read from it and uploaded again in their new places.
async function makeMain(r, i) {
  const a0 = r.slots[0], x = r.slots[i];
  if (x.remove || !(x.file || x.url)) return;
  let fx, f0 = null;
  PD.busy(true, 'מכין את התמונות…');
  try {
    fx = x.file || await siteFile(r, x, i);
    if (a0.file) f0 = a0.file; else if (a0.url && !a0.remove) f0 = await siteFile(r, a0, 0);
  } catch (e) {
    PD.busy(false);
    if (e.message !== 'NEEDS_FILE') { PD.toast(PD.errText(e)); return; }
    // The store doesn't let the screens read its picture files. The closest way: save the picture from the browser and bring it back as a file.
    const which = x.file ? a0 : x;
    if (await PD.ask('כדי להפוך לראשית תמונה שכבר באתר, התוכנה צריכה את הקובץ שלה, והאתר לא נותן לה לקרוא אותו. אפשר לפתוח את התמונה בכרום, לשמור אותה, ואז ללחוץ ⟳ על התמונה הראשית ולבחור את הקובץ ששמרת. לפתוח אותה בכרום?')) window.open(which.url, '_blank');
    return;
  }
  PD.busy(false);
  const mx = x.file ? x.moved : i + 1, m0 = a0.file ? a0.moved : (f0 ? 1 : 0);
  const p0 = a0.file ? a0.preview : '';
  a0.file = fx; a0.preview = x.file ? x.preview : URL.createObjectURL(fx); a0.moved = mx; a0.remove = false;
  if (f0) { x.file = f0; x.preview = p0 || URL.createObjectURL(f0); x.moved = m0; x.remove = false; }
  else { x.file = null; x.preview = ''; x.moved = 0; x.remove = !!x.url; }
  // A picture that went back to its own place is simply kept.
  r.slots.forEach((y, k) => { if (y.file && y.moved === k + 1) { y.file = null; y.preview = ''; y.moved = 0; } });
}
// Saves the product's pictures as they are on the site today: one picture as is, more in one zip file.
async function downloadPics(r) {
  const have = r.slots.map((x, i) => x.url ? [x, i] : null).filter(Boolean);
  if (!have.length) return;
  const safe = t => String(t || '').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60);
  const base = safe(r.p.sku) || ('מוצר ' + r.p.id);
  // Names inside a zip stay in English letters, since Windows shows other letters there as gibberish. Picture 1 is the main one.
  const ascii = String(r.p.sku || '').replace(/[^\w.-]+/g, '') || ('product-' + r.p.id);
  PD.busy(true, 'מוריד את התמונות מהאתר…');
  try {
    const files = [];
    for (const [x, i] of have) {
      const f = await Portal.pictureFile(x.url);
      const ext = (f.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
      files.push({ name: `${base}-${i + 1}.${ext}`, inZip: `${ascii}-${i + 1}.${ext}`, f });
    }
    if (files.length === 1) PD.download(files[0].f, files[0].name);
    else {
      const z = XLSX.CFB.utils.cfb_new();
      for (const { inZip, f } of files) XLSX.CFB.utils.cfb_add(z, inZip, new Uint8Array(await f.arrayBuffer()));
      PD.download(new Blob([XLSX.CFB.write(z, { fileType: 'zip', type: 'array' })], { type: 'application/zip' }), `${base} ${safe(r.p.name)} - תמונות.zip`);
    }
  } catch (e) {
    if (e.message === 'NEEDS_FILE') {
      // The store doesn't let the screens read its picture files: open them in the normal browser, where they can be saved.
      PD.busy(false);
      if (await PD.ask(`האתר לא נותן לתוכנה לשמור את התמונות ישירות. אפשר לפתוח ${have.length === 1 ? 'את התמונה' : `את ${have.length} התמונות`} בכרום, ושם לשמור בלחיצה ימנית ו"שמירת התמונה בשם". לפתוח בכרום?`)) have.forEach(([x]) => window.open(x.url, '_blank'));
      return;
    }
    PD.toast(PD.errText(e));
  }
  PD.busy(false);
}
async function addFiles(ri, files, slot) {
  const r = E[ri]; if (!r || r.del) return;
  files = [...files].filter(Images.isImg); if (!files.length) return;
  const targets = slot >= 0 ? [slot] : r.slots.map((x, i) => (!x.url && !x.file) ? i : -1).filter(i => i >= 0);
  const extra = files.length - targets.length; files = files.slice(0, targets.length);
  if (!files.length) { PD.toast('כל 6 המקומות לתמונות תפוסים. אפשר למחוק תמונה או ללחוץ על תמונה כדי להחליף אותה.'); return; }
  PD.busy(true, 'מקטין תמונות…');
  for (let k = 0; k < files.length; k++) {
    try { const out = await Images.shrink(files[k]); const x = r.slots[targets[k]]; x.file = out; x.preview = URL.createObjectURL(out); x.remove = false; x.moved = 0; }
    catch { PD.toast(`לא הצלחתי להשתמש בתמונה ${files[k].name}`); }
  }
  PD.busy(false); redrawCard(ri);
  if (extra > 0) PD.toast(`יש מקום ל־6 תמונות, אז ${extra} לא נכנסו.`);
}
$('ceFiles').onchange = async () => { const f = await Images.expand([...$('ceFiles').files]); $('ceFiles').value = ''; if (pickFor) await addFiles(pickFor.ri, f, pickFor.slot); pickFor = null; };
document.addEventListener('paste', async e => {
  if ($('scrCat').classList.contains('off') || step !== 2) return;
  if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
  const files = Images.fromPaste(e); if (!files.length) return;
  e.preventDefault();
  if (!E[activeCard]) { PD.toast('מצביעים עם העכבר על הכרטיס של המוצר, ואז לוחצים Ctrl+V.'); return; }
  await addFiles(activeCard, files, -1);
});

// ---------------- review and save ----------------
const cut = v => { v = String(v ?? '').trim(); return v.length > 120 ? v.slice(0, 120) + '…' : v; };
function review(from) {
  const list = E.filter(changed), bad = list.filter(problem);
  if (!list.length) { PD.toast('אין שינויים לשמור.'); return; }
  if (bad.length) { PD.toast(`ב${bad.length === 1 ? 'מוצר אחד' : '־' + bad.length + ' מוצרים'} יש משהו לתקן קודם. הוא מסומן בכרטיס.`); if (from === 'edit') drawEdit(); return; }
  step = 3;
  const dels = list.filter(r => r.del).length;
  head('עריכת קטגוריה', `${cat} · ממה למה`);
  $('ceBody').innerHTML = `<div class="note">עד שלוחצים "שמירה באתר" שום דבר לא משתנה. לפני כל מוצר התוכנה בודקת באתר שהוא לא השתנה בינתיים.${dels ? ` <b>${dels === 1 ? 'מוצר אחד יימחק' : dels + ' מוצרים יימחקו'} לגמרי, ואי אפשר להחזיר.</b>` : ''}</div>
    <div class="card"><ul class="celist">${list.map(r => `<li class="${r.del ? 'del' : ''}"><b>${esc(r.p.sku)} · ${esc(r.p.name)}</b>${changes(r).map(c => `<div><span class="muted">${esc(c.label)}:</span> ${c.from != null ? `<s>${esc(cut(c.from))}</s> ← ` : ''}<ins>${esc(cut(c.to))}</ins></div>`).join('')}</li>`).join('')}</ul></div>`;
  setBar(`<button type="button" class="btn" id="ceRevBack">${from === 'edit' ? 'חזרה לעריכה' : 'חזרה לרשימה'}</button><span class="sp"></span>
    <button type="button" class="btn primary ceprimary" id="ceGo">שמירה באתר: ${list.length === 1 ? 'מוצר אחד' : list.length + ' מוצרים'}</button>`);
  $('ceRevBack').onclick = () => { if (from === 'edit') drawEdit(); else { E = []; drawList(); } };
  $('ceGo').onclick = () => save(list);
}
function askTyped(text, word) {
  return new Promise(res => {
    const d = $('dlgType'); $('typeText').textContent = text; $('typeWord').textContent = word; $('typeIn').value = ''; $('typeOk').disabled = true;
    $('typeIn').oninput = () => { $('typeOk').disabled = $('typeIn').value.trim() !== word; };
    $('typeOk').onclick = () => { d.close(); res(true); }; $('typeNo').onclick = () => { d.close(); res(false); };
    d.showModal(); $('typeIn').focus();
  });
}
async function save(list) {
  const dels = list.filter(r => r.del);
  if (!await PD.ask(`לשמור באתר את השינויים ב${list.length === 1 ? 'מוצר אחד' : '־' + list.length + ' מוצרים'}? המוצרים יתעדכנו אחד אחרי השני.`)) return;
  if (dels.length && !await askTyped(`${dels.length === 1 ? 'מוצר אחד יימחק' : dels.length + ' מוצרים יימחקו'} לגמרי מהאתר, ואי אפשר להחזיר. אם רוצים רק להוריד מהאתר, עדיף להסתיר.`, 'מחיקה')) return;
  running = true; stopAsked = false; step = 4;
  list.forEach(r => { r.st = 'wait'; r.msg = ''; r.labels = changes(r).map(c => c.label).join(', '); });
  const draw = () => {
    const done = list.filter(r => ['done', 'fail', 'moved'].includes(r.st)).length, ok = list.filter(r => r.st === 'done').length;
    const tag = r => ({ wait: '<span class="tag skip">ממתין</span>', work: '<span class="tag blue">מעדכן…</span>', done: `<span class="tag ok">${r.del ? 'נמחק' : 'עודכן'} ✓</span>`, fail: '<span class="tag bad">לא עודכן</span>', moved: '<span class="tag warn">השתנה באתר</span>' }[r.st] || '');
    head('עריכת קטגוריה', `${cat} · שומר באתר`);
    $('ceBody').innerHTML = `<div class="card"><h3>${running ? `מעדכן ${done} מתוך ${list.length}…` : `הסתיים: עודכנו ${ok} מתוך ${list.length}`}</h3>
      <div class="pbar"><div style="width:${Math.round(done / list.length * 100)}%"></div></div>
      <div class="bktable" style="margin-top:14px">${list.map(r => `<div class="bkrow bkpub"><b>${esc(r.p.sku)}</b><span>${esc(r.e.name || r.p.name)}</span><span class="small muted">${esc(r.labels)}</span>${tag(r)}<span class="small ${r.st === 'done' ? 'muted' : 'no'}">${esc(r.msg || '')}</span></div>`).join('')}</div></div>`;
    if (running) { setBar(`<button type="button" class="btn" id="ceStop">עצירה</button><span class="muted" id="ceStopMsg">אפשר להשאיר את החלון פתוח ולחכות.</span>`); $('ceStop').onclick = () => { stopAsked = true; $('ceStopMsg').textContent = 'עוצר אחרי המוצר הנוכחי…'; }; }
    else {
      const left = list.filter(r => r.st !== 'done' && !r.del);
      setBar(`${left.length ? `<button type="button" class="btn" id="ceLeft">לערוך שוב את ${left.length === 1 ? 'המוצר שלא עודכן' : left.length + ' שלא עודכנו'}</button>` : ''}<span class="muted">כל השינויים נכנסו גם ל"פעולות אחרונות".</span><span class="sp"></span><button type="button" class="btn primary ceprimary" id="ceDone">חזרה לרשימה</button>`);
      if (left.length) $('ceLeft').onclick = () => { E = left.map(r => ({ ...r, st: '', msg: '' })); drawEdit(); };
      $('ceDone').onclick = () => { E = []; chosen.clear(); drawList(); loadPics(); };
    }
  };
  draw();
  for (const r of list) {
    if (stopAsked) break;
    r.st = 'work'; draw();
    try {
      const { info } = await Portal.readLive(r.p.id);
      const p = r.p;
      if (!info || Portal.norm(info.sku) !== Portal.norm(p.sku)) { r.st = 'fail'; r.msg = 'המוצר לא נמצא באתר במספר הזה'; }
      else if (info.name !== p.name || !same(info.price, p.price) || !same(info.sale, p.sale) || info.category !== p.category || !!info.active !== !!p.active) { r.st = 'moved'; r.msg = 'מישהו שינה אותו באתר בינתיים, לא נגעתי בו'; }
      else if (r.del) { await Portal.deleteProduct(p.id); r.st = 'done'; PD.recent(`${p.name} · נמחק`, '', [{ label: 'המוצר נמחק מהאתר', to: p.name }]); }
      else {
        const e = r.e, f = { sku: p.sku };
        if (e.name.trim() !== p.name) f.name = e.name.trim();
        if (!same(e.price, p.price)) f.price = e.price;
        if (!same(e.sale, Number(p.sale) > 0 ? p.sale : 0)) f.sale = Number(e.sale) > 0 ? e.sale : '0';
        if (e.desc.trim() !== (p.descText || '').trim()) f.description = e.desc.trim();
        if (e.cat !== p.category) f.category = catValue(e.cat);
        if (e.active !== !!p.active) f.active = e.active;
        const ch = changes(r);
        const after = await Portal.editProduct(p.id, f, uploads(r), removes(r));
        const ok = after && (f.name == null || after.name === f.name) && (f.price == null || same(after.price, f.price)) && (f.sale == null || same(after.sale, f.sale))
          && (f.active == null || !!after.active === f.active) && (f.category == null || after.category === e.cat);
        r.st = ok ? 'done' : 'fail'; r.msg = ok ? '' : 'האתר לא שמר את כל השינויים';
        if (after) { const nf = fresh(after); r.p = after; r.slots = nf.slots; if (ok) r.e = nf.e; }
        PD.recent(`${after?.name || p.name} · עודכן`, p.sku, ch);
      }
    } catch (err) { r.st = 'fail'; r.msg = PD.errText(err); }
    draw();
  }
  list.filter(r => r.st === 'work' || r.st === 'wait').forEach(r => { r.st = 'fail'; r.msg = 'נעצר לפני המוצר הזה'; });
  running = false; draw();
}

$('ceTopBack').onclick = async () => {
  if (running) { stopAsked = true; PD.toast('עוצר אחרי המוצר הנוכחי…'); return; }
  if (step === 2 && E.some(changed) && !await PD.ask('השינויים שעשית כאן יימחקו. לצאת?')) return;
  loadToken++; E = []; PD.show('scrHome');
};
$('btnCatEdit').onclick = open;
window.PDCat = { open };
})();
