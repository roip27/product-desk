'use strict';
window.PD_WEB_VERSION = '2.3.0';
{
const $ = id => document.getElementById(id);
const screens = ['scrHelper', 'scrPhone', 'scrSettings', 'scrHome', 'scrForm', 'scrBulk', 'scrTools', 'scrCat'];
const show = id => screens.forEach(s => $(s).classList.toggle('off', s !== id));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ERR = {
  NO_HELPER: 'התוכנה לא הצליחה להתחבר לפורטל. כדאי לבדוק שיש אינטרנט ולנסות שוב.',
  NO_NET: 'אין כרגע חיבור לפורטל. כדאי לבדוק שיש אינטרנט ולנסות שוב.',
  NO_CREDS: 'עוד לא נשמרו פרטי כניסה לפורטל במחשב הזה.',
  GATE_FAILED: 'הכניסה הראשונה (החלון הקופץ) לא הצליחה. כדאי לבדוק את שם המשתמש והסיסמה הראשונים בהגדרות.',
  FORM_FAILED: 'הכניסה השנייה (הטופס) לא הצליחה. כדאי לבדוק את שם המשתמש והסיסמה השניים בהגדרות.',
  SESSION: 'החיבור לפורטל נפל באמצע. כדאי לנסות שוב בעוד רגע.',
  PORTAL_ERROR: 'הפורטל החזיר שגיאה ולא שמר את השינוי.',
  NO_FORM: 'לא מצאתי בפורטל את הטופס של המוצר. ייתכן שהמסך בפורטל השתנה.',
  NOT_CREATED: 'הפורטל לא יצר את המוצר. שום דבר לא השתנה באתר.',
  SKU_MISMATCH: 'נוצר מוצר, אבל המק"ט שלו לא תואם. כדאי לבדוק אותו במסך הבית.',
  NO_DELETE: 'לא מצאתי בפורטל את פעולת המחיקה, והמוצר לא נמחק.',
  STILL_THERE: 'המוצר עדיין קיים בפורטל, המחיקה לא עברה.',
  INDEX_NOT_READY: 'רשימת המק"טים עוד לא מוכנה, ולכן לא יצרתי מוצר חדש.',
  SESSION_LOST: 'החיבור לפורטל נפל. כדאי לנסות שוב.',
  NEEDS_INSTALL: 'מחיקת תמונה צריכה את גרסת התוכנה 1.2 ומעלה. שום דבר לא נשמר.',
  NO_PIC_DELETE: 'הפורטל לא מחק את התמונה, ולכן לא שמרתי את השינויים.',
  NEEDS_FILE: 'האתר לא נותן לתוכנה לקרוא את קובץ התמונה. שום דבר לא השתנה.',
  NO_PICTURE: 'לא הצלחתי לקרוא את התמונה מהאתר. כדאי לנסות שוב.'
};
const errText = e => ERR[e?.message] || 'משהו לא הצליח. כדאי לנסות שוב.';

let toastT;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.remove('off'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.add('off'), 4500); }
function busy(on, text, pct) {
  $('busy').classList.toggle('off', !on);
  if (text) $('busyText').textContent = text;
  $('busyBar').parentElement.classList.toggle('off', pct == null);
  if (pct != null) $('busyBar').style.width = Math.round(pct) + '%';
}
function setConn(kind, text) { const p = $('conn'); p.className = 'pill ' + (kind || ''); p.textContent = text; }
function msg(id, text, kind = '') { const el = $(id); el.textContent = text || ''; el.className = 'msg ' + kind + (id === 'skuMsg' ? ' big' : ''); }
function ask(text) {
  return new Promise(res => {
    $('askText').textContent = text; const d = $('dlgAsk'); d.showModal();
    $('askYes').onclick = () => { d.close(); res(true); }; $('askNo').onclick = () => { d.close(); res(false); };
  });
}

// ---------- recent actions (this computer only) ----------
// Shows the last actions done on this computer. A tap shows what changed, from what to what.
function recent(add, sku, changes) {
  let list = []; try { list = JSON.parse(localStorage.getItem('pd-recent')) || []; } catch {}
  if (add) { list.unshift({ t: add, sku: sku || '', at: Date.now(), changes: changes || [] }); list = list.slice(0, 20); try { localStorage.setItem('pd-recent', JSON.stringify(list)); } catch {} }
  const fmt = at => { const d = new Date(at), n = new Date(); return d.toDateString() === n.toDateString() ? d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' }) + ' ' + d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }); };
  $('recent').innerHTML = list.length ? list.slice(0, 10).map((r, i) => `<li data-i="${i}"><span>${esc(r.t)}${r.sku ? ` · מק"ט ${esc(r.sku)}` : ''}</span><time>${fmt(r.at)}</time></li>`).join('')
    : '<li class="empty">כאן יופיעו המוצרים שהוספת, עדכנת, הסתרת או מחקת מהמחשב הזה, עם השעה. לחיצה על שורה מראה מה השתנה.</li>';
  $('recent').querySelectorAll('li[data-i]').forEach(li => li.onclick = () => showChanges(list[+li.dataset.i], fmt));
}
function showChanges(r, fmt) {
  if (!r) return;
  $('chTitle').textContent = r.t; $('chWhen').textContent = `${fmt(r.at)}${r.sku ? ' · מק"ט ' + r.sku : ''}`;
  const cut = v => { v = String(v ?? '').trim(); return v.length > 160 ? v.slice(0, 160) + '…' : v; };
  $('chList').innerHTML = (r.changes && r.changes.length) ? r.changes.map(c => `<li><b>${esc(c.label)}</b>${c.from != null && c.from !== '' ? `<s>${esc(cut(c.from))}</s>` : ''}${c.to != null && c.to !== '' ? `<ins>${esc(cut(c.to))}</ins>` : ''}${c.note ? `<div>${esc(c.note)}</div>` : ''}</li>`).join('')
    : '<li>לפעולה הזאת לא נשמר פירוט. פעולות מעכשיו והלאה יראו בדיוק מה השתנה.</li>';
  $('chOpen').classList.toggle('off', !r.sku || /נמחק/.test(r.t));
  $('chOpen').onclick = () => { $('dlgChanges').close(); show('scrHome'); $('sku').value = r.sku; $('skuForm').requestSubmit(); };
  $('chClose').onclick = () => $('dlgChanges').close();
  $('dlgChanges').showModal();
}
// What changed between the product before and after saving, in plain words.
function diffProducts(before, after, picNote) {
  const out = []; const b = before || {}, a = after || {};
  const yesno = v => v ? 'מוצג באתר' : 'מוסתר מהאתר';
  const money = v => v && Number(v) > 0 ? v + ' ₪' : 'בלי';
  if ((b.name || '') !== (a.name || '')) out.push({ label: 'שם', from: b.name, to: a.name });
  if (Number(b.price || 0) !== Number(a.price || 0)) out.push({ label: 'מחיר', from: money(b.price), to: money(a.price) });
  if (Number(b.sale || 0) !== Number(a.sale || 0)) out.push({ label: 'מחיר מבצע', from: money(b.sale), to: money(a.sale) });
  if ((b.category || '') !== (a.category || '')) out.push({ label: 'קטגוריה', from: b.category, to: a.category });
  if ((b.descText || '') !== (a.descText || '')) out.push({ label: 'תיאור', from: b.descText || 'ריק', to: a.descText || 'ריק' });
  if (before && !!b.active !== !!a.active) out.push({ label: 'הצגה באתר', from: yesno(b.active), to: yesno(a.active) });
  const bp = (b.pics || []).length, ap = (a.pics || []).length;
  if (picNote || bp !== ap) out.push({ label: 'תמונות', from: before ? `${bp} תמונות` : '', to: `${ap} תמונות`, note: picNote || '' });
  return out;
}

// ---------- start ----------
const isPhone = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
let helperOk = false, hasCreds = false;

async function start() {
  recent();
  setConn('', 'בודק חיבור…');
  let r = null;
  try { r = await Bridge.call('ping'); helperOk = true; hasCreds = r.hasCreds; $('verLine').textContent = `גרסת המסכים ${window.PD_WEB_VERSION} · גרסת התוכנה ${r.version}${location.protocol === 'file:' ? ' · עותק מקומי, בלי אינטרנט' : ''}`; }
  catch { helperOk = false; }
  if (!helperOk) { setConn('bad', 'לא מחובר'); show('scrHelper'); return; }
  if (!r.configured) { await firstStartAfterUpdate(); return; }
  if (!r.selfUpdate) keepForUpdate();
  checkProgramUpdate(r);
  Bridge.call('brand').then(b => { if (b && b.logo) { const el = document.querySelector('.top .logo'); el.innerHTML = ''; const img = new Image(); img.src = b.logo; img.alt = ''; el.appendChild(img); el.classList.add('img'); } }).catch(() => {});
  try { const c = await Portal.init(); if (c.shopName) { $('shopName').textContent = c.shopName; document.title = c.shopName + ' · ניהול מוצרים'; } } catch {}
  if (!hasCreds) { setConn('bad', 'חסרים פרטי כניסה'); openSettings(); return; }
  show('scrHome'); $('sku').focus();
  await connectAndIndex();
}

// The SKU list is kept on this computer. On start only new products are added, quietly in the background.
// Every 7 days (or on "רענון מלא") all products are read again, also in the background, while the saved list stays in use.
let bgRunning = false;
async function connectAndIndex(full = false) {
  setConn('', 'מתחבר לפורטל…');
  try { await Portal.ensureSession(); setConn('ok', 'מחובר לפורטל'); }
  catch (e) { setConn('bad', 'לא מחובר'); msg('skuMsg', errText(e), 'err'); return false; }
  const ix = Portal.loadIndex();
  if (!ix.complete) {
    try {
      busy(true, 'בונה רשימה של כל המק"טים מהפורטל. זה קורה רק בפעם הראשונה, ולוקח כמה דקות.', 0);
      await Portal.updateIndex((d, t) => busy(true, `בונה רשימת מק"טים… ${d} מתוך ${t}`, t ? d / t * 100 : 100), 'full');
    } catch (e) { msg('skuMsg', errText(e), 'err'); busy(false); showIndexInfo(); return false; }
    busy(false); showIndexInfo();
    return Portal.loadIndex().complete;
  }
  backgroundRefresh(full ? 'full' : (Portal.needsFull() ? 'full' : 'catchup'));
  showIndexInfo();
  return true;
}
async function backgroundRefresh(mode) {
  if (bgRunning) return; bgRunning = true; showIndexInfo();
  try { await Portal.updateIndex((d, t) => { const el = $('bgInfo'); if (el) el.textContent = mode === 'full' ? `מרענן את כל הרשימה ברקע… ${d} מתוך ${t}` : 'מוסיף מוצרים חדשים ברקע…'; }, mode); }
  catch {}
  finally { bgRunning = false; showIndexInfo(); }
}
function showIndexInfo() {
  const ix = Portal.loadIndex(); const n = Object.keys(ix.items).length;
  const when = ix.updatedAt ? new Date(ix.updatedAt).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  const cnt = ix.count || n;
  $('indexInfo').innerHTML = (cnt ? `<span>${cnt} מוצרים ברשימה</span><span>עודכן ${esc(when)}</span>` + (bgRunning ? '<span id="bgInfo">מעדכן ברקע…</span>' : '<button type="button" id="btnReindex">רענון מלא</button>') : '<span>רשימת המק"טים עוד לא מוכנה</span>') + '<button type="button" id="btnDiagHome">בדיקת חיבור</button>';
  const b = $('btnReindex'); if (b) b.onclick = () => backgroundRefresh('full');
  $('btnDiagHome').onclick = () => { openSettings(); runDiag(); };
}

$('btnRecheck').onclick = start;

// ---------- settings ----------
async function openSettings() {
  show('scrSettings');
  let users = { gateUser: '', formUser: '' };
  try { users = await Bridge.call('credUsers'); } catch {}
  $('gateUser').value = users.gateUser; $('formUser').value = users.formUser;
  $('gatePass').value = ''; $('formPass').value = '';
  $('passHint').textContent = users.gateUser ? 'הסיסמאות כבר שמורות. מקלידים אותן שוב רק כדי לשנות.' : '';
  $('btnCancelSettings').classList.toggle('off', !users.gateUser);
  msg('credMsg', '');
}
$('btnSettings').onclick = () => helperOk ? openSettings() : start();
$('btnCancelSettings').onclick = () => show('scrHome');
$('credForm').onsubmit = async e => {
  e.preventDefault();
  const creds = { gateUser: $('gateUser').value.trim(), gatePass: $('gatePass').value, formUser: $('formUser').value.trim(), formPass: $('formPass').value };
  if (!creds.gateUser || !creds.formUser || !creds.gatePass || !creds.formPass) { msg('credMsg', 'צריך למלא את שני שמות המשתמש ואת שתי הסיסמאות', 'err'); return; }
  $('btnSaveCreds').disabled = true; msg('credMsg', 'שומר ומתחבר…');
  try {
    await Bridge.call('saveCreds', { creds });
    $('gatePass').value = ''; $('formPass').value = '';
    hasCreds = true;
    const r = await Bridge.call('login');
    if (!r.ok) throw new Error(r.reason === 'gate' ? 'GATE_FAILED' : 'FORM_FAILED');
    msg('credMsg', 'החיבור הצליח', 'ok');
    show('scrHome'); await connectAndIndex();
  } catch (err) { msg('credMsg', errText(err), 'err'); }
  finally { $('btnSaveCreds').disabled = false; }
};
$('btnForget').onclick = async () => {
  if (!await ask('למחוק את פרטי הכניסה מהמחשב הזה?')) return;
  try { await Bridge.call('forgetCreds'); hasCreds = false; $('gateUser').value = ''; $('formUser').value = ''; $('passHint').textContent = ''; msg('credMsg', 'הפרטים נמחקו מהמחשב', 'ok'); setConn('bad', 'חסרים פרטי כניסה'); }
  catch (err) { msg('credMsg', errText(err), 'err'); }
};

// ---------- connection check ----------
let diagExtra = '';
async function runDiag() {
  $('diagBox').classList.remove('off'); $('diagOut').textContent = 'בודק את החיבור לפורטל…'; $('btnDiagSave').disabled = true;
  try { const r = await Portal.diagnose(); $('diagOut').textContent = r.text; diagExtra = r.extra; }
  catch (e) { $('diagOut').textContent = 'הבדיקה נעצרה: ' + (e.message || e); }
  $('btnDiagSave').disabled = false;
}
$('btnDiag').onclick = runDiag;
$('btnDiagSave').onclick = async () => {
  try { const r = await Bridge.call('saveDiag', { text: $('diagOut').textContent + '\n\n' + diagExtra }); if (r.saved) toast('הקובץ נשמר בשולחן העבודה'); } catch { toast('לא הצלחתי לשמור את הקובץ'); }
};

// ---------- SKU check ----------
const NOT_READY = 'רשימת המק"טים עוד לא מוכנה, אז אי אפשר לדעת אם המוצר קיים. כדאי ללחוץ "בדיקת חיבור" ולשלוח לי צילום של התוצאה.';
let current = null;
$('skuForm').onsubmit = async e => {
  e.preventDefault();
  const sku = $('sku').value.trim();
  $('found').classList.add('off');
  if (!sku) { msg('skuMsg', 'צריך להקליד מק"ט', 'err'); return; }
  msg('skuMsg', 'בודק…');
  try {
    if (!Portal.loadIndex().complete) { if (!await connectAndIndex()) { if (!$('skuMsg').classList.contains('err')) msg('skuMsg', NOT_READY, 'err'); return; } }
    if (!Portal.loadIndex().complete) { msg('skuMsg', NOT_READY, 'err'); return; }
    await Portal.ensureSession();
    // Each answer is checked live in the portal, so an old list can't give a wrong "new".
    const matches = p => p && (Portal.norm(p.sku) === Portal.norm(sku) || Portal.norm(p.sku2) === Portal.norm(sku));
    let hit = Portal.findSku(sku);
    current = hit ? await Portal.refreshOne(hit.id) : null;
    if (!matches(current)) {
      msg('skuMsg', 'בודק בפורטל אם נוספו מוצרים…');
      await Portal.updateIndex(null, 'quick');
      hit = Portal.findSku(sku);
      current = hit ? await Portal.refreshOne(hit.id) : null;
    }
    if (!matches(current)) {
      const ix = Portal.loadIndex();
      msg('skuMsg', `מק"ט ${sku} לא נמצא בין ${ix.count} המוצרים באתר. אפשר ליצור מוצר חדש.`, 'ok');
      openForm('new', { sku, checked: true }); return;
    }
    msg('skuMsg', '');
    renderFound();
  } catch (err) { msg('skuMsg', errText(err), 'err'); }
};
function renderFound() {
  const p = current;
  $('fId').textContent = `מוצר מספר ${p.id}`;
  $('fName').textContent = p.name;
  const sale = p.sale && Number(p.sale) > 0;
  $('fPrice').innerHTML = sale ? `${esc(p.sale)} ₪<s>${esc(p.price)} ₪</s>` : `${esc(p.price)} ₪`;
  $('fChips').innerHTML = [`<span class="chip">${esc(p.category)}</span>`, p.active ? '<span class="chip ok">מוצג באתר</span>' : '<span class="chip off">מוסתר מהאתר</span>', `<span class="chip">${p.pics.length} תמונות</span>`].join('');
  const pic = $('fPic'); pic.textContent = p.pics[0] ? '' : 'אין תמונה'; pic.style.backgroundImage = p.pics[0] ? `url("${p.pics[0]}")` : '';
  $('fThumbs').innerHTML = p.pics.length > 1 ? p.pics.map((u, i) => `<button type="button" aria-label="תמונה ${i + 1}" aria-pressed="${i === 0}" style="background-image:url('${u}')" data-i="${i}"></button>`).join('') : '';
  $('fThumbs').querySelectorAll('button').forEach(b => b.onclick = () => { pic.style.backgroundImage = `url("${p.pics[+b.dataset.i]}")`; $('fThumbs').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); });
  $('fLink').href = Portal.siteLink(p); $('fLink').classList.toggle('off', !p.active);
  $('btnHide').textContent = p.active ? 'הסתרה מהאתר' : 'החזרה לאתר';
  $('found').classList.remove('off');
}

$('btnHide').onclick = async () => {
  const p = current; if (!p) return;
  const goingHidden = p.active;
  busy(true, goingHidden ? 'מסתיר את המוצר מהאתר…' : 'מחזיר את המוצר לאתר…');
  try {
    const info = await Portal.editProduct(p.id, { active: !p.active }, []);
    if (!info || info.active === p.active) throw new Error('PORTAL_ERROR');
    current = info; renderFound();
    toast(info.active ? 'המוצר מוצג שוב באתר' : 'המוצר הוסתר מהאתר');
    recent(`${info.name} · ${info.active ? 'הוחזר לאתר' : 'הוסתר'}`, info.sku, diffProducts(p, info));
  } catch (err) { msg('skuMsg', errText(err), 'err'); }
  finally { busy(false); }
};

$('btnDelete').onclick = () => {
  const p = current; if (!p) return;
  $('delWhat').textContent = `${p.name} · מק"ט ${p.sku}`;
  $('delSku').value = ''; $('btnDelOk').disabled = true; $('dlgDel').showModal(); $('delSku').focus();
};
$('delSku').oninput = () => { $('btnDelOk').disabled = Portal.norm($('delSku').value) !== Portal.norm(current?.sku); };
$('btnDelCancel').onclick = () => $('dlgDel').close();
$('btnDelHide').onclick = () => { $('dlgDel').close(); if (current?.active) $('btnHide').click(); };
$('btnDelOk').onclick = async () => {
  $('dlgDel').close(); busy(true, 'מוחק את המוצר…');
  try { const name = current.name; await Portal.deleteProduct(current.id); $('found').classList.add('off'); msg('skuMsg', `${name} נמחק מהאתר`, 'ok'); recent(`${name} · נמחק`, '', [{ label: 'המוצר נמחק מהאתר', to: name }]); current = null; }
  catch (err) { msg('skuMsg', errText(err), 'err'); }
  finally { busy(false); }
};

// ---------- product form ----------
// Pictures: 6 places, like in the portal. Each place shows the picture that's there now,
// and a new picture chosen for it replaces it when saving.
let mode = 'new', slots = [], cats = [], catValue = '', replaceSlot = 0, skuOk = false;
const files = { get length() { return slots.filter(x => x.file).length; } };
function freshSlots(data) {
  slots = Array.from({ length: 6 }, () => ({ url: '', file: null, preview: '', shrunk: false }));
  (data.pics || []).forEach((u, i) => { const n = (data.picSlots && data.picSlots[i]) || i + 1; if (n >= 1 && n <= 6) slots[n - 1].url = u; });
}
async function openForm(m, data) {
  mode = m; freshSlots(m === 'edit' ? data : {});
  if (!cats.length) { try { cats = await Portal.categories(); } catch (err) { msg('skuMsg', errText(err), 'err'); return; } }
  $('formTitle').textContent = m === 'new' ? 'מוצר חדש' : 'עריכת מוצר';
  $('formSub').textContent = m === 'new' ? '' : `מק"ט ${data.sku} · מוצר מספר ${data.id}`;
  $('skuCard').classList.toggle('off', m !== 'new');
  $('pSku').value = m === 'new' ? (data.sku || '') : (data.sku || '');
  skuOk = m === 'new' ? !!data.checked : true;
  msg('pSkuMsg', m === 'new' && data.checked ? `המק"ט עוד לא קיים באתר` : '', m === 'new' && data.checked ? 'ok' : '');
  $('pName').value = data.name || '';
  $('pPrice').value = data.price || '';
  $('pSale').value = data.sale && Number(data.sale) > 0 ? data.sale : '';
  $('pDesc').value = data.descText || '';
  $('pActive').checked = data.active !== false;
  catValue = (cats.find(c => c.text === data.category) || {}).value || '';
  renderCats(); renderThumbs(); renderPreview();
  $('picHint').textContent = m === 'edit' && slots.some(x => x.url) ? 'גוררים תמונות או קובץ zip לכל מקום במסך, או מעתיקים תמונה ולוחצים Ctrl+V. לחיצה על תמונה מחליפה אותה, והכוכב על תמונה חדשה הופך אותה לראשית.' : 'גוררים תמונות או קובץ zip לכל מקום במסך, או מעתיקים תמונה (גם ממייל) ולוחצים Ctrl+V. הכוכב בוחר איזו תמונה תהיה הראשית.';
  $('btnPublish').textContent = m === 'new' ? 'פרסום באתר' : 'שמירת השינויים';
  show('scrForm'); scrollTo(0, 0); (m === 'new' && !data.sku ? $('pSku') : $('pName')).focus();
}
// The SKU of a new product is checked live while typing it, so a SKU that already exists can't be created twice.
async function checkNewSku() {
  const sku = $('pSku').value.trim(); skuOk = false;
  if (!sku) { msg('pSkuMsg', ''); return false; }
  msg('pSkuMsg', 'בודק בפורטל…');
  try {
    if (!Portal.loadIndex().complete && !await connectAndIndex()) { msg('pSkuMsg', NOT_READY, 'err'); return false; }
    await Portal.ensureSession();
    const same = p => p && (Portal.norm(p.sku) === Portal.norm(sku) || Portal.norm(p.sku2) === Portal.norm(sku));
    let hit = Portal.findSku(sku); let p = hit ? await Portal.refreshOne(hit.id) : null;
    if (!same(p)) { await Portal.updateIndex(null, 'quick'); hit = Portal.findSku(sku); p = hit ? await Portal.refreshOne(hit.id) : null; }
    if ($('pSku').value.trim() !== sku) return false;
    if (same(p)) {
      $('pSkuMsg').className = 'msg err';
      $('pSkuMsg').innerHTML = `המק"ט הזה כבר קיים באתר: ${esc(p.name)}.<button type="button" class="btn small" id="btnGoEdit">מעבר לעריכה</button>`;
      $('btnGoEdit').onclick = () => { current = p; $('sku').value = sku; openForm('edit', { ...p }); };
      return false;
    }
    skuOk = true; msg('pSkuMsg', `המק"ט עוד לא קיים באתר (נבדקו ${Portal.loadIndex().count} מוצרים)`, 'ok'); renderPreview(); return true;
  } catch (err) { msg('pSkuMsg', errText(err), 'err'); return false; }
}
$('pSku').addEventListener('change', checkNewSku);
$('pSku').addEventListener('input', () => { skuOk = false; renderPreview(); });
function renderCats() {
  $('cats').innerHTML = cats.map(c => `<button type="button" role="radio" aria-checked="${c.value === catValue}" data-v="${esc(c.value)}">${esc(c.text)}</button>`).join('');
  $('cats').querySelectorAll('button').forEach(b => b.onclick = () => { catValue = b.dataset.v; renderCats(); renderPreview(); });
}
function renderThumbs() {
  const items = [];
  slots.forEach((x, i) => {
    const img = x.preview || x.url; if (!img) return;
    const label = x.file ? `<span class="new">${i === 0 ? 'ראשית · ' : ''}${x.url ? 'תחליף את התמונה' : 'חדשה'} · ${x.shrunk ? 'הוקטנה ל־' : ''}${Math.round(x.file.size / 1024)}KB</span>`
      : x.remove ? '<span class="del">תימחק בשמירה</span>' : `<span class="slot">${i === 0 ? 'תמונה ראשית' : 'תמונה ' + (i + 1)}</span>`;
    const btn = x.file ? `<button type="button" class="x" data-s="${i}" data-a="undo" aria-label="ביטול התמונה החדשה">×</button>`
      : x.remove ? `<button type="button" class="x" data-s="${i}" data-a="keep" aria-label="להשאיר את התמונה">↺</button>`
      : `<button type="button" class="x rm" data-s="${i}" data-a="rm" aria-label="מחיקת התמונה">🗑</button>`;
    const star = i > 0 && x.file ? `<button type="button" class="st" data-s="${i}" title="לעשות אותה לתמונה הראשית" aria-label="לעשות אותה לתמונה הראשית">★</button>` : i === 0 && (x.file || x.url) && !x.remove ? '<span class="st on" title="התמונה הראשית">★</span>' : '';
    items.push(`<div class="thumb${x.remove ? ' gone' : ''}"><div class="img" data-s="${i}" title="לחיצה מחליפה את התמונה" style="background-image:url('${img}')">${btn}${star}</div>${label}</div>`);
  });
  if (slots.some(x => !x.url && !x.file)) items.push('<button type="button" class="addpic" id="btnAddPic"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>הוספת תמונות</button>');
  $('thumbs').innerHTML = items.join('');
  $('thumbs').querySelectorAll('.x').forEach(b => b.onclick = async e => {
    e.stopPropagation(); const i = +b.dataset.s, x = slots[i];
    if (b.dataset.a === 'undo') { x.file = null; x.preview = ''; }
    else if (b.dataset.a === 'keep') x.remove = false;
    else if (await ask(`למחוק את ${i === 0 ? 'התמונה הראשית' : 'תמונה ' + (i + 1)}? היא תימחק מהאתר כשתשמרו.`)) x.remove = true;
    renderThumbs(); renderPreview();
  });
  $('thumbs').querySelectorAll('button.st').forEach(b => b.onclick = e => { e.stopPropagation(); makeMain(+b.dataset.s); });
  $('thumbs').querySelectorAll('.img').forEach(d => d.onclick = () => { replaceSlot = +d.dataset.s + 1; $('files').multiple = false; $('files').click(); });
  const add = $('btnAddPic'); if (add) add.onclick = () => { replaceSlot = 0; $('files').multiple = true; $('files').click(); };
}
async function addFiles(picked) {
  picked = [...picked].filter(Images.isImg);
  if (!picked.length) return 0;
  const targets = replaceSlot ? [replaceSlot - 1] : slots.map((x, i) => (!x.url && !x.file) ? i : -1).filter(i => i >= 0);
  const extra = picked.length - targets.length;
  picked = picked.slice(0, targets.length);
  busy(true, 'מקטין תמונות…');
  let n = 0;
  for (let k = 0; k < picked.length; k++) {
    try { const out = await Images.shrink(picked[k]); const x = slots[targets[k]]; x.file = out; x.preview = URL.createObjectURL(out); x.shrunk = out !== picked[k]; n++; }
    catch { toast(`לא הצלחתי להשתמש בתמונה ${picked[k].name}`); }
  }
  replaceSlot = 0; busy(false); renderThumbs(); renderPreview();
  if (extra > 0) toast(`נכנסו ${n} תמונות. לכל מוצר יש מקום ל־6 תמונות, אז ${extra} לא נכנסו.`);
  return n;
}
$('files').onchange = async () => { const picked = [...$('files').files]; $('files').value = ''; await addFiles(await Images.expand(picked)); };
// Ctrl+V on the product screen adds the copied picture, for example after "Copy image" in an email.
document.addEventListener('paste', async e => {
  if ($('scrForm').classList.contains('off')) return;
  if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName) && !(e.clipboardData?.files || []).length) return;
  const files = Images.fromPaste(e);
  if (!files.length) return;
  e.preventDefault();
  if (!slots.some(x => !x.url && !x.file)) { toast('כל 6 המקומות לתמונות תפוסים. אפשר למחוק תמונה או ללחוץ על תמונה כדי להחליף אותה.'); return; }
  replaceSlot = 0; await addFiles(files);
});
// Pictures can be dragged anywhere on the product screen: from a folder, or from a web page.
(() => {
  const scr = $('scrForm'); let depth = 0;
  const on = v => scr.classList.toggle('dropping', v);
  scr.addEventListener('dragenter', e => { if (!e.dataTransfer.types.includes('Files') && !e.dataTransfer.types.includes('text/uri-list')) return; depth++; on(true); });
  scr.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; on(false); } });
  scr.addEventListener('dragover', e => e.preventDefault());
  scr.addEventListener('drop', async e => {
    e.preventDefault(); depth = 0; on(false);
    const got = Images.readDrop(e.dataTransfer);
    if (!slots.some(x => !x.url && !x.file)) { toast('כל 6 המקומות לתמונות תפוסים. אפשר למחוק תמונה או ללחוץ על תמונה כדי להחליף אותה.'); return; }
    replaceSlot = 0;
    const r = await Images.fromDrop(got);
    if (r.files.length) await addFiles(r.files);
    if (r.failed || (!r.files.length && got.urls.length)) toast(Images.DROP_FAIL);
    else if (!r.files.length) toast('מה שנגרר הוא לא תמונה. אפשר לגרור קובצי JPG או PNG, או קובץ zip של תמונות.');
  });
})();
// Makes a picture the main one (place 1). Pictures already on the site stay where they are,
// so in editing only a new picture can become the main one, and it replaces the current main picture.
async function makeMain(i) {
  const a = slots[0], b = slots[i];
  if (a.url && !a.file && !a.remove && !await ask('התמונה הראשית שיש היום באתר תוחלף בתמונה הזאת כשתשמרו. להמשיך?')) return;
  [a.file, b.file] = [b.file, a.file]; [a.preview, b.preview] = [b.preview, a.preview]; [a.shrunk, b.shrunk] = [b.shrunk, a.shrunk];
  if (a.url) a.remove = false;
  renderThumbs(); renderPreview();
}
const uploadsList = () => slots.map((x, i) => x.file ? { slot: i + 1, file: x.file } : null).filter(Boolean);
const removeList = () => slots.map((x, i) => x.remove && x.url && !x.file ? i + 1 : 0).filter(Boolean);
function picNote() { const r = removeList(), u = uploadsList(); const parts = []; const nm = n => n === 1 ? 'הראשית' : n; if (r.length) parts.push('נמחקו: ' + r.map(nm).join(', ')); const rep = u.filter(x => slots[x.slot - 1].url).map(x => x.slot), add = u.filter(x => !slots[x.slot - 1].url).map(x => x.slot); if (rep.length) parts.push('הוחלפו: ' + rep.map(nm).join(', ')); if (add.length) parts.push('נוספו: ' + add.map(nm).join(', ')); return parts.join(' · '); }
function renderPreview() {
  const vis = slots.filter(x => x.preview || (x.url && !x.remove)); const pic = vis[0] ? (vis[0].preview || vis[0].url) : '';
  $('pvPic').style.backgroundImage = pic ? `url("${pic}")` : ''; $('pvPic').textContent = pic ? '' : 'התמונה הראשית';
  $('pvName').textContent = $('pName').value.trim() || 'שם המוצר';
  const price = $('pPrice').value.trim(), sale = $('pSale').value.trim();
  $('pvPrice').innerHTML = sale ? `${esc(sale)} ₪<s>${esc(price)} ₪</s>` : price ? `${esc(price)} ₪` : '';
  $('pvCat').textContent = (cats.find(c => c.value === catValue) || {}).text || '';
  $('pvSku').textContent = `מק"ט ${mode === 'new' ? $('pSku').value.trim() : (current?.sku || '')}`;
  $('pvDesc').textContent = $('pDesc').value.trim();
}
['pName', 'pPrice', 'pSale', 'pDesc'].forEach(id => $(id).addEventListener('input', renderPreview));
const back = () => { show('scrHome'); };
$('btnBack').onclick = back; $('btnCancel').onclick = back;
$('btnEdit').onclick = () => openForm('edit', { ...current });

function readForm() {
  const num = v => v.trim().replace(',', '.');
  const price = num($('pPrice').value), sale = num($('pSale').value);
  const f = { sku: mode === 'new' ? $('pSku').value.trim() : (current?.sku || ''), name: $('pName').value.trim(), category: catValue, price, active: $('pActive').checked };
  if (mode === 'new' && !f.sku) return [null, 'צריך להקליד מק"ט'];
  if (!f.name) return [null, 'צריך לכתוב שם למוצר'];
  if (!catValue) return [null, 'צריך לבחור קטגוריה'];
  if (!/^\d+(\.\d{1,2})?$/.test(price)) return [null, 'המחיר צריך להיות מספר, למשל 89 או 89.90'];
  if (sale && !/^\d+(\.\d{1,2})?$/.test(sale)) return [null, 'מחיר המבצע צריך להיות מספר'];
  if (sale && Number(sale) >= Number(price)) return [null, 'מחיר המבצע צריך להיות נמוך מהמחיר באתר'];
  f.sale = sale || (mode === 'edit' && Number(current?.sale) > 0 ? '' : null);
  const desc = $('pDesc').value.trim();
  f.description = mode === 'edit' ? (desc === (current?.descText || '') ? null : desc) : (desc || null);
  if (mode === 'new' && !uploadsList().length) return [null, 'צריך לפחות תמונה אחת'];
  if (mode === 'edit' && removeList().length && !slots.some(x => x.file || (x.url && !x.remove))) return [null, 'צריך להשאיר לפחות תמונה אחת'];
  return [f, null];
}

$('btnPublish').onclick = async () => {
  const [f, problem] = readForm();
  if (problem) { toast(problem); return; }
  if (mode === 'new' && !skuOk && !await checkNewSku()) { toast('צריך מק"ט שעוד לא קיים באתר'); return; }
  const ok = await ask(mode === 'new' ? `לפרסם את "${f.name}" באתר${f.active ? '' : ' (מוסתר)'}?` : `לשמור את השינויים ב"${f.name}"?`);
  if (!ok) return;
  busy(true, mode === 'new' ? 'מפרסם באתר…' : 'שומר את השינויים…');
  const before = mode === 'edit' ? { ...current } : null;
  try {
    let info;
    if (mode === 'new') {
      await Portal.updateIndex(null, 'quick');
      if (!Portal.loadIndex().complete) throw new Error('INDEX_NOT_READY');
      if (Portal.findSku(f.sku)) throw Object.assign(new Error('DUP'), {});
      info = await Portal.createProduct(f, uploadsList());
    } else {
      info = await Portal.editProduct(current.id, f, uploadsList(), removeList());
    }
    if (!info || info.name !== f.name || Number(info.price) !== Number(f.price)) throw new Error('PORTAL_ERROR');
    const changes = mode === 'new' ? [{ label: 'מוצר חדש', to: `${info.name} · ${info.price} ₪ · ${info.category}` }, { label: 'תמונות', to: `${info.pics.length} תמונות` }] : diffProducts(before, info, picNote());
    current = info;
    recent(`${info.name} · ${mode === 'new' ? 'נוסף' : 'עודכן'}`, info.sku, changes);
    show('scrHome'); renderFound();
    msg('skuMsg', mode === 'new' ? 'המוצר פורסם באתר' : 'השינויים נשמרו', 'ok');
  } catch (err) {
    toast(err.message === 'DUP' ? 'המק"ט הזה כבר קיים באתר, אז לא יצרתי מוצר חדש' : errText(err));
  } finally { busy(false); }
};
$('btnNew').onclick = () => { $('found').classList.add('off'); openForm('new', { sku: $('sku').value.trim() && !current ? $('sku').value.trim() : '' }).then(() => { if ($('pSku').value) checkNewSku(); }); };

// ---------- updates of the installed program ----------
// The program before 1.3 keeps the store's addresses and logo inside itself. The screens keep a copy on this computer,
// so the program from 1.3 on (which updates itself) can take them over after it is installed.
const HANDOFF = 'pd-handoff';
async function keepForUpdate() {
  try {
    const c = await Bridge.call('config'), b = await Bridge.call('brand');
    if (!c || !c.mgmt) return;
    let icon = '';
    if (b && b.logo) {
      const img = new Image(); img.src = b.logo; await img.decode();
      const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
      const k = Math.min(232 / img.width, 232 / img.height), w = img.width * k, h = img.height * k;
      g.drawImage(img, (256 - w) / 2, (256 - h) / 2, w, h); icon = cv.toDataURL('image/png');
    }
    localStorage.setItem(HANDOFF, JSON.stringify({ config: { mgmt: c.mgmt, portal: c.portal, site: c.site, shopName: c.shopName }, logo: b?.logo || '', icon, at: Date.now() }));
  } catch {}
}
async function firstStartAfterUpdate() {
  let h = null; try { h = JSON.parse(localStorage.getItem(HANDOFF)); } catch {}
  show('scrHelper');
  if (h && h.config && h.config.mgmt) {
    setConn('', 'מעביר את ההגדרות לגרסה החדשה…');
    $('helperTitle').textContent = 'הגרסה החדשה מוכנה'; $('helperText').textContent = 'מעביר את ההגדרות של החנות לגרסה החדשה. התוכנה תיסגר ותיפתח מחדש בעוד רגע.';
    try { const a = await Bridge.call('adoptConfig', h); if (a && a.ok) return; } catch {}
  }
  setConn('bad', 'חסרות הגדרות');
  $('helperTitle').textContent = 'חסרות הגדרות של החנות';
  $('helperText').textContent = 'בגרסה הזאת עוד לא שמורות במחשב הכתובות של החנות. כדאי להתקין פעם אחת את קובץ ההתקנה המלא שקיבלת ממני.';
}
const upBar = (text, label, fn) => { $('updateText').textContent = text; $('btnUpdate').textContent = label; $('btnUpdate').onclick = fn; $('updateBar').classList.remove('off'); };
const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
async function checkProgramUpdate(r) {
  if (location.protocol === 'file:') return;
  if (r.selfUpdate) {
    // From 1.3 on: the program downloads and installs its own update.
    let u = null; try { u = await Bridge.call('updateCheck'); } catch {}
    if (!u || !u.newer) return;
    upBar(`יש עדכון לתוכנה (גרסה ${u.version}).`, 'לעדכן עכשיו', async () => {
      if (!await ask('לעדכן את התוכנה עכשיו? היא תוריד את העדכון, תיסגר ותיפתח מחדש בעוד דקה בערך.')) return;
      busy(true, 'מוריד ומתקין את העדכון… התוכנה תיסגר ותיפתח מחדש.');
      try { await Bridge.call('updateInstall'); }
      catch (e) { busy(false); toast(e.message === 'bad-file' ? 'הקובץ שירד לא תקין, ולכן לא התקנתי אותו. אפשר לנסות שוב.' : 'לא הצלחתי להוריד את העדכון. כדאי לבדוק שיש אינטרנט ולנסות שוב.'); }
    });
    return;
  }
  // The program before 1.3 can't install by itself: the new version downloads in the normal browser, and opening the file installs it.
  let j = null; try { const x = await fetch(new URL('../desk/latest.json', location.href).href + '?t=' + Date.now(), { cache: 'no-store' }); if (x.ok) j = await x.json(); } catch {}
  if (!j || !/^[\w.-]+\.exe$/.test(j.file || '') || !newer(j.version, r.version)) return;
  upBar('יש גרסה חדשה של התוכנה. זו ההתקנה האחרונה שצריך לעשות בעצמך: אחריה התוכנה תתעדכן לבד.', 'להורדה והתקנה', () => {
    window.open(new URL('../desk/' + j.file, location.href).href, '_blank');
    $('dlgInfo').showModal();
  });
}

// Shared with the bulk-add screens (bulk.js).
// Pictures shown big, one at a time, with arrows between them.
let pvList = [], pvAt = 0;
function pvDraw() { $('pvImg').src = pvList[pvAt] || ''; $('pvCount').textContent = pvList.length > 1 ? `${pvAt + 1} מתוך ${pvList.length}` : ''; $('pvPrev').hidden = $('pvNext').hidden = pvList.length < 2; }
function viewPics(urls, start = 0) { pvList = (urls || []).filter(Boolean); if (!pvList.length) return; pvAt = Math.max(0, Math.min(start, pvList.length - 1)); pvDraw(); $('dlgPic').showModal(); }
{ const d = $('dlgPic'), step = k => { pvAt = (pvAt + k + pvList.length) % pvList.length; pvDraw(); };
  $('pvNext').onclick = e => { e.stopPropagation(); step(1); }; $('pvPrev').onclick = e => { e.stopPropagation(); step(-1); };
  $('pvClose').onclick = () => d.close(); d.onclick = e => { if (e.target === d) d.close(); };
  d.onkeydown = e => { if (e.key === 'ArrowLeft') step(1); if (e.key === 'ArrowRight') step(-1); }; }
// Saves a file the program made, with the normal "save as" window.
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
window.PD = { viewPics, download, show, toast, busy, ask, esc, errText, recent, NOT_READY, connectAndIndex, async cats() { if (!cats.length) cats = await Portal.categories(); return cats; } };
start();
$('infoOk').onclick = () => $('dlgInfo').close();
}
