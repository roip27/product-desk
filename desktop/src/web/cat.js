'use strict';
// Edit a whole category: change names, prices, descriptions and add pictures in one table,
// and act on several products at once (hide, show, move, change price by percent, delete).
// Nothing changes on the site until the person confirms the before-and-after table,
// and each product is re-read from the site right before it changes.
(() => {
const $ = id => document.getElementById(id);
const PD = window.PD, esc = PD.esc;
const money = v => (v === '' || v == null || !(Number(v) > 0)) ? '—' : (Math.round(Number(v) * 100) / 100) + ' ₪';
const same = (a, b) => Math.abs(Number(a || 0) - Number(b || 0)) < 0.005;
const priceOk = v => v === '' || /^\d+(\.\d{1,2})?$/.test(String(v).trim());
const unfinished = p => !String(p.sku || '').trim() && !(Number(p.price) > 0);
let C = null; // { cat, rows: [{p (as on site), e (edited), pics: [File], del, sel, open }] }
let cats = [], running = false, stopAsked = false, activeRow = -1;

function head(title, sub) { $('tlTitle').textContent = title; $('tlSub').textContent = sub || ''; }
function bar(next, prev, msg, nextOn = true) {
  const n = $('tlNext'), p = $('tlPrev');
  n.classList.toggle('off', !next); p.classList.toggle('off', !prev);
  if (next) { n.textContent = next.t; n.onclick = next.fn; n.disabled = !nextOn; }
  if (prev) { p.textContent = prev.t; p.onclick = prev.fn; }
  $('tlBarMsg').textContent = msg || '';
}
const catName = v => (cats.find(c => c.value === v) || {}).text || '';
const catValue = t => (cats.find(c => c.text === t) || {}).value || '';

async function open() {
  if (!Portal.loadIndex().complete && !await PD.connectAndIndex()) { PD.toast(PD.NOT_READY); return; }
  try { cats = await PD.cats(); } catch (e) { PD.toast(PD.errText(e)); return; }
  if (C && C.rows.some(changed) && await PD.ask(`יש שינויים שלא נשמרו בקטגוריה "${C.cat}". להמשיך מהם?`)) { PD.show('scrTools'); drawTable(); return; }
  C = null; PD.show('scrTools'); drawPick();
}
function drawPick() {
  const all = Portal.allProducts();
  const list = cats.map(c => ({ ...c, n: all.filter(p => p.category === c.text && !unfinished(p)).length }));
  head('עריכת קטגוריה', 'בוחרים קטגוריה');
  $('tlBody').innerHTML = `<div class="card"><h3>איזו קטגוריה?</h3>
    <div class="chips" id="ceCats">${list.map(c => `<button type="button" data-t="${esc(c.text)}">${esc(c.text)} (${c.n})</button>`).join('')}</div>
    <p class="small muted">בטבלה אפשר לשנות שם, מחיר, מחיר מבצע ותיאור, להוסיף תמונות, ולסמן כמה מוצרים כדי להסתיר, להחזיר לאתר, להעביר קטגוריה, לשנות מחיר באחוזים או למחוק. שום דבר לא משתנה באתר עד שמאשרים.</p></div>`;
  $('ceCats').querySelectorAll('button').forEach(b => b.onclick = () => start(b.dataset.t));
  bar(null, null, '');
}
function start(cat) {
  const ps = Portal.allProducts().filter(p => p.category === cat && !unfinished(p)).sort((a, b) => String(a.name).localeCompare(String(b.name), 'he'));
  C = { cat, rows: ps.map(p => ({ p, e: { name: p.name || '', price: p.price || '', sale: Number(p.sale) > 0 ? String(p.sale) : '', desc: p.descText || '', active: !!p.active, cat: p.category }, pics: [], del: false, sel: false, open: false })) };
  drawTable();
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
  if (r.pics.length) out.push({ label: 'תמונות', to: r.pics.length === 1 ? 'תמונה חדשה אחת' : `${r.pics.length} תמונות חדשות` });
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
  return '';
}

function drawTable() {
  const rows = C.rows, nSel = rows.filter(r => r.sel).length, nCh = rows.filter(changed).length;
  head('עריכת קטגוריה', `${C.cat} · ${rows.length} מוצרים${nCh ? ` · ${nCh} עם שינויים` : ''}`);
  const act = nSel ? `<div class="card ceacts"><b>${nSel} מסומנים:</b>
      <button type="button" class="btn small" data-a="hide">הסתרה</button>
      <button type="button" class="btn small" data-a="show">החזרה לאתר</button>
      <label class="inl">העברה ל<select id="ceMove"><option value="">קטגוריה…</option>${cats.filter(c => c.text !== C.cat).map(c => `<option>${esc(c.text)}</option>`).join('')}</select></label>
      <span class="inl">מחיר <input id="cePct" type="number" step="0.5" placeholder="%" style="width:70px"><select id="ceWhat"><option value="price">רגיל</option><option value="both">רגיל ומבצע</option><option value="sale">מבצע</option></select><select id="ceRound"><option value="1">שקל שלם</option><option value="90">סיום ב־.90</option><option value="0">בלי עיגול</option></select><button type="button" class="btn small" data-a="pct">החלה</button></span>
      <button type="button" class="btn small danger" data-a="del">מחיקה</button>
      <button type="button" class="btn small ghost" data-a="none">ביטול הסימון</button></div>`
    : '<p class="small muted">מסמנים מוצרים בתיבה שבתחילת השורה כדי לפעול על כמה ביחד. גוררים תמונות או zip לשורה, או מצביעים על שורה ולוחצים Ctrl+V. להחלפת תמונה ראשית או מחיקת תמונה לוחצים על שם המוצר.</p>';
  $('tlBody').innerHTML = act + `<div class="card"><div class="bktable cetable">
    <div class="bkrow head"><span><input type="checkbox" id="ceAll" aria-label="סימון הכל" ${nSel === rows.length && rows.length ? 'checked' : ''}></span><span>מק"ט</span><span>שם</span><span>מחיר</span><span>מבצע</span><span>באתר</span><span>תמונות</span><span></span></div>
    ${rows.map((r, i) => rowHtml(r, i)).join('')}</div></div>`;
  wire();
  bar({ t: nCh ? `להציג ממה למה: ${nCh} מוצרים` : 'אין עדיין שינויים', fn: drawReview }, { t: 'קטגוריה אחרת', fn: async () => { if (!nCh || await PD.ask('השינויים שלא נשמרו יימחקו. לעבור לקטגוריה אחרת?')) { C = null; drawPick(); } } }, '', nCh > 0);
}
function rowHtml(r, i) {
  const e = r.e, ch = changed(r), bad = problem(r);
  const moved = e.cat !== C.cat ? `<span class="tag blue">יעבור ל${esc(e.cat)}</span>` : '';
  return `<div class="bkrow cerow${r.del ? ' gone' : ch ? ' chg' : ''}${bad ? ' warn' : ''}" data-i="${i}">
    <span><input type="checkbox" class="cesel" ${r.sel ? 'checked' : ''} aria-label="סימון"></span>
    <b>${esc(r.p.sku)}</b>
    <span><input class="cein" data-f="name" value="${esc(e.name)}" ${r.del ? 'disabled' : ''}><button type="button" class="linkbtn" data-o="1">${r.open ? 'סגירת התיאור' : 'תיאור'}</button> <button type="button" class="linkbtn" data-open="1">פתיחת המוצר</button></span>
    <span><input class="cein num" data-f="price" inputmode="decimal" value="${esc(e.price)}" ${r.del ? 'disabled' : ''}></span>
    <span><input class="cein num" data-f="sale" inputmode="decimal" value="${esc(e.sale)}" placeholder="—" ${r.del ? 'disabled' : ''}></span>
    <span>${r.del ? '<span class="tag bad">יימחק</span>' : e.active ? '<span class="tag ok">מוצג</span>' : '<span class="tag skip">מוסתר</span>'} ${moved}</span>
    <span class="cepics">${r.pics.length ? `<span class="tag blue">+${r.pics.length}</span> <button type="button" class="linkbtn" data-clr="1">ביטול</button>` : '<span class="muted small">גוררים לכאן</span>'}</span>
    <span class="small">${bad ? `<span class="no">${esc(bad)}</span>` : ch ? `<button type="button" class="linkbtn" data-undo="1">ביטול השינויים</button>` : ''}</span>
    ${r.open ? `<textarea class="cein cedesc" data-f="desc" rows="4" ${r.del ? 'disabled' : ''}>${esc(e.desc)}</textarea>` : ''}
  </div>`;
}
function wire() {
  const body = $('tlBody');
  const rowOf = el => C.rows[+el.closest('.cerow').dataset.i];
  body.querySelectorAll('.cesel').forEach(b => b.onchange = () => { rowOf(b).sel = b.checked; drawTable(); });
  const all = $('ceAll'); if (all) all.onchange = () => { C.rows.forEach(r => r.sel = all.checked); drawTable(); };
  body.querySelectorAll('.cein').forEach(inp => {
    inp.oninput = () => { rowOf(inp).e[inp.dataset.f] = inp.value; };
    inp.onchange = () => { const r = rowOf(inp); r.e[inp.dataset.f] = inp.value.trim(); refreshRow(r); };
  });
  body.querySelectorAll('[data-o]').forEach(b => b.onclick = () => { const r = rowOf(b); r.open = !r.open; drawTable(); });
  body.querySelectorAll('[data-undo]').forEach(b => b.onclick = () => { const r = rowOf(b); const p = r.p; r.e = { name: p.name || '', price: p.price || '', sale: Number(p.sale) > 0 ? String(p.sale) : '', desc: p.descText || '', active: !!p.active, cat: p.category }; r.pics = []; r.del = false; drawTable(); });
  body.querySelectorAll('[data-clr]').forEach(b => b.onclick = () => { rowOf(b).pics = []; drawTable(); });
  body.querySelectorAll('[data-open]').forEach(b => b.onclick = async () => {
    const r = rowOf(b);
    if (changed(r) && !await PD.ask('לשורה הזאת יש שינויים שלא נשמרו. הם יישארו כאן, ואפשר לחזור אליהם דרך "עריכת קטגוריה". לפתוח את המוצר?')) return;
    PD.show('scrHome'); $('sku').value = r.p.sku; $('skuForm').requestSubmit();
  });
  body.querySelectorAll('.cerow').forEach(el => {
    el.onmouseenter = () => { activeRow = +el.dataset.i; };
    el.ondragover = e => { e.preventDefault(); e.stopPropagation(); el.classList.add('over'); };
    el.ondragleave = () => el.classList.remove('over');
    el.ondrop = async e => {
      e.preventDefault(); e.stopPropagation(); el.classList.remove('over');
      const got = Images.readDrop(e.dataTransfer); const r = C.rows[+el.dataset.i];
      const d = await Images.fromDrop(got); await addPics(r, d.files);
      if (d.failed || (!d.files.length && got.urls.length)) PD.toast(Images.DROP_FAIL);
    };
  });
  body.querySelectorAll('.ceacts [data-a]').forEach(b => b.onclick = () => bulk(b.dataset.a));
  const mv = $('ceMove'); if (mv) mv.onchange = () => { if (!mv.value) return; C.rows.filter(r => r.sel && !r.del).forEach(r => r.e.cat = mv.value); PD.toast(`המוצרים המסומנים יעברו ל"${mv.value}" כשתשמרו.`); drawTable(); };
}
function refreshRow(r) {
  const i = C.rows.indexOf(r); const el = $('tlBody').querySelector(`.cerow[data-i="${i}"]`);
  if (!el) return drawTable();
  const focus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.f : null;
  const tmp = document.createElement('div'); tmp.innerHTML = rowHtml(r, i); el.replaceWith(tmp.firstElementChild);
  wire(); updateBar();
  if (focus) { const n = $('tlBody').querySelector(`.cerow[data-i="${i}"] [data-f="${focus}"]`); if (n) n.focus(); }
}
function updateBar() {
  const nCh = C.rows.filter(changed).length;
  $('tlSub').textContent = `${C.cat} · ${C.rows.length} מוצרים${nCh ? ` · ${nCh} עם שינויים` : ''}`;
  $('tlNext').textContent = nCh ? `להציג ממה למה: ${nCh} מוצרים` : 'אין עדיין שינויים'; $('tlNext').disabled = !nCh;
}
async function addPics(r, files) {
  files = [...files].filter(Images.isImg);
  if (!files.length) return;
  const room = 6 - r.pics.length; const use = files.slice(0, room);
  PD.busy(true, 'מקטין תמונות…');
  for (const f of use) { try { r.pics.push(await Images.shrink(f)); } catch { PD.toast(`לא הצלחתי להשתמש בתמונה ${f.name}`); } }
  PD.busy(false); drawTable();
  PD.toast(`${use.length} תמונות יתווספו ל${r.e.name} במקומות הפנויים${files.length > use.length ? `. ${files.length - use.length} לא נכנסו, יש מקום ל־6` : ''}.`);
}
function roundP(v, how) {
  if (how === '0') return Math.round(v * 100) / 100;
  if (how === '90') { const w = Math.floor(v); return v - w <= 0.9 ? w + 0.9 : w + 1.9; }
  return Math.round(v);
}
async function bulk(a) {
  const sel = C.rows.filter(r => r.sel);
  if (a === 'none') { sel.forEach(r => r.sel = false); return drawTable(); }
  if (a === 'hide' || a === 'show') sel.forEach(r => { if (!r.del) r.e.active = a === 'show'; });
  if (a === 'pct') {
    const pct = Number($('cePct').value), what = $('ceWhat').value, how = $('ceRound').value;
    if (!pct || !isFinite(pct)) { PD.toast('כדאי לכתוב בכמה אחוזים לשנות, למשל 10 או ‎-15.'); return; }
    if (pct <= -90 || pct > 300) { PD.toast('השינוי גדול מדי. כדאי לבדוק את המספר.'); return; }
    const f = 1 + pct / 100;
    sel.forEach(r => { if (r.del) return;
      if ((what === 'price' || what === 'both') && Number(r.e.price) > 0) r.e.price = String(roundP(Number(r.e.price) * f, how));
      if ((what === 'sale' || what === 'both') && Number(r.e.sale) > 0) r.e.sale = String(roundP(Number(r.e.sale) * f, how)); });
  }
  if (a === 'del') {
    if (!await PD.ask(`לסמן ${sel.length} מוצרים למחיקה? הם יימחקו רק אחרי האישור בסוף, ואפשר לבטל עד אז.`)) return;
    sel.forEach(r => r.del = true);
  }
  drawTable();
}

// ---------- review and save ----------
function drawReview() {
  const list = C.rows.filter(changed), bad = list.filter(problem);
  if (bad.length) { PD.toast(`ב־${bad.length} שורות יש בעיה שצריך לתקן קודם. הן מסומנות בצהוב.`); return; }
  const dels = list.filter(r => r.del).length;
  head('עריכת קטגוריה', `${C.cat} · ממה למה`);
  $('tlBody').innerHTML = `<div class="note">עד שלוחצים "שמירה באתר" שום דבר לא משתנה. לפני כל מוצר התוכנה בודקת באתר שהוא לא השתנה בינתיים.${dels ? ` <b>${dels} מוצרים יימחקו לגמרי, ואי אפשר להחזיר אותם.</b>` : ''}</div>
    <div class="card"><ul class="celist">${list.map(r => `<li class="${r.del ? 'del' : ''}"><b>${esc(r.p.sku)} · ${esc(r.p.name)}</b>${changes(r).map(c => `<div><span class="muted">${esc(c.label)}:</span> ${c.from != null ? `<s>${esc(cut(c.from))}</s> ← ` : ''}<ins>${esc(cut(c.to))}</ins></div>`).join('')}</li>`).join('')}</ul></div>`;
  bar({ t: `שמירה באתר: ${list.length} מוצרים`, fn: save }, { t: 'חזרה לטבלה', fn: drawTable }, '');
}
const cut = v => { v = String(v ?? '').trim(); return v.length > 120 ? v.slice(0, 120) + '…' : v; };
function askTyped(text, word) {
  return new Promise(res => {
    const d = $('dlgType'); $('typeText').textContent = text; $('typeWord').textContent = word; $('typeIn').value = ''; $('typeOk').disabled = true;
    $('typeIn').oninput = () => { $('typeOk').disabled = $('typeIn').value.trim() !== word; };
    $('typeOk').onclick = () => { d.close(); res(true); }; $('typeNo').onclick = () => { d.close(); res(false); };
    d.showModal(); $('typeIn').focus();
  });
}
async function save() {
  const list = C.rows.filter(changed), dels = list.filter(r => r.del);
  if (!await PD.ask(`לשמור באתר את השינויים ב־${list.length} מוצרים? המוצרים יתעדכנו אחד אחרי השני.`)) return;
  if (dels.length && !await askTyped(`${dels.length} מוצרים יימחקו לגמרי מהאתר, ואי אפשר להחזיר אותם. אם רוצים רק להוריד אותם מהאתר, עדיף לחזור ולבחור הסתרה.`, 'מחיקה')) return;
  running = true; stopAsked = false;
  list.forEach(r => { r.st = 'wait'; r.msg = ''; });
  const draw = () => {
    const done = list.filter(r => ['done', 'fail', 'moved'].includes(r.st)).length, ok = list.filter(r => r.st === 'done').length;
    const tag = r => ({ wait: '<span class="tag skip">ממתין</span>', work: '<span class="tag blue">מעדכן…</span>', done: `<span class="tag ok">${r.del ? 'נמחק' : 'עודכן'} ✓</span>`, fail: '<span class="tag bad">לא עודכן</span>', moved: '<span class="tag warn">השתנה באתר</span>' }[r.st] || '');
    head('עריכת קטגוריה', `${C.cat} · שומר באתר`);
    $('tlBody').innerHTML = `<div class="card"><h3>${running ? `מעדכן ${done} מתוך ${list.length}…` : `הסתיים: עודכנו ${ok} מתוך ${list.length} מוצרים`}</h3>
      <div class="pbar"><div style="width:${Math.round(done / list.length * 100)}%"></div></div>
      <div class="bktable" style="margin-top:14px">${list.map(r => `<div class="bkrow bkpub"><b>${esc(r.p.sku)}</b><span>${esc(r.e.name || r.p.name)}</span><span class="small muted">${changes(r).map(c => c.label).join(', ')}</span>${tag(r)}<span class="small ${r.st === 'done' ? 'muted' : 'no'}">${esc(r.msg || '')}</span></div>`).join('')}</div></div>`;
    if (running) bar({ t: 'עצירה', fn: () => { stopAsked = true; $('tlBarMsg').textContent = 'עוצר אחרי המוצר הנוכחי…'; } }, null, 'אפשר להשאיר את החלון פתוח ולחכות.');
    else {
      const left = list.filter(r => r.st !== 'done');
      bar({ t: 'סיום', fn: () => { C = null; PD.show('scrHome'); } }, left.length ? { t: `חזרה לטבלה עם ${left.length} שלא עודכנו`, fn: () => { C.rows = C.rows.filter(r => !(r.st === 'done')); C.rows.forEach(r => { r.st = ''; }); drawTable(); } } : null, 'כל השינויים נכנסו גם ל"פעולות אחרונות".');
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
      else if (r.del) {
        await Portal.deleteProduct(p.id);
        r.st = 'done'; PD.recent(`${p.name} · נמחק`, '', [{ label: 'המוצר נמחק מהאתר', to: p.name }]);
      } else {
        const e = r.e, f = { sku: p.sku };
        if (e.name.trim() !== p.name) f.name = e.name.trim();
        if (!same(e.price, p.price)) f.price = e.price;
        if (!same(e.sale, Number(p.sale) > 0 ? p.sale : 0)) f.sale = Number(e.sale) > 0 ? e.sale : '0';
        if (e.desc.trim() !== (p.descText || '').trim()) f.description = e.desc.trim();
        if (e.cat !== p.category) f.category = catValue(e.cat);
        if (e.active !== !!p.active) f.active = e.active;
        const before = { ...p };
        const after = await Portal.editProduct(p.id, f, r.pics.map(file => ({ slot: 0, file })), []);
        const ok = after && (f.name == null || after.name === f.name) && (f.price == null || same(after.price, f.price)) && (f.sale == null || same(after.sale, f.sale))
          && (f.active == null || !!after.active === f.active) && (f.category == null || after.category === e.cat);
        r.st = ok ? 'done' : 'fail'; r.msg = ok ? '' : 'האתר לא שמר את כל השינויים';
        if (after && after.noRoom) r.msg = `${after.noRoom} תמונות לא נכנסו, אין מקום פנוי`;
        const ch = changes({ ...r, p: before, e: { name: after?.name || '', price: after?.price || '', sale: Number(after?.sale) > 0 ? String(after.sale) : '', desc: after?.descText || '', active: !!after?.active, cat: after?.category || '' }, pics: r.pics, del: false });
        if (ch.length) PD.recent(`${after?.name || p.name} · עודכן`, p.sku, ch);
        if (after) r.p = after;
      }
    } catch (err) { r.st = 'fail'; r.msg = PD.errText(err); }
    draw();
  }
  list.filter(r => r.st === 'work' || r.st === 'wait').forEach(r => { r.st = 'fail'; r.msg = 'נעצר לפני המוצר הזה'; });
  running = false; draw();
}

// Ctrl+V adds a copied picture to the row the mouse is on.
document.addEventListener('paste', async e => {
  if (!C || $('scrTools').classList.contains('off') || !$('tlBody').querySelector('.cetable')) return;
  if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
  const files = Images.fromPaste(e); if (!files.length) return;
  e.preventDefault();
  const r = C.rows[activeRow]; if (!r) { PD.toast('מצביעים עם העכבר על השורה של המוצר, ואז לוחצים Ctrl+V.'); return; }
  await addPics(r, files);
});
$('tlBack').addEventListener('click', e => { if (running) { stopAsked = true; e.stopImmediatePropagation(); PD.toast('עוצר אחרי המוצר הנוכחי…'); } }, true);
$('btnCatEdit').onclick = open;
window.PDCat = { open };
})();
