'use strict';
window.PD_WEB_VERSION = '1.2.0';
{
const $ = id => document.getElementById(id);
const screens = ['scrHelper', 'scrPhone', 'scrSettings', 'scrHome', 'scrForm'];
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
  SESSION_LOST: 'החיבור לפורטל נפל. כדאי לנסות שוב.'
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
function recent(add) {
  let list = []; try { list = JSON.parse(localStorage.getItem('pd-recent')) || []; } catch {}
  if (add) { list.unshift({ t: add, at: Date.now() }); list = list.slice(0, 8); try { localStorage.setItem('pd-recent', JSON.stringify(list)); } catch {} }
  const fmt = at => { const d = new Date(at), n = new Date(); return d.toDateString() === n.toDateString() ? d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' }); };
  $('recent').innerHTML = list.map(r => `<li><span>${esc(r.t)}</span><time>${fmt(r.at)}</time></li>`).join('');
}

// ---------- start ----------
const isPhone = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
let helperOk = false, hasCreds = false;

async function start() {
  recent();
  setConn('', 'בודק חיבור…');
  try { const r = await Bridge.call('ping'); helperOk = true; hasCreds = r.hasCreds; }
  catch { helperOk = false; }
  if (!helperOk) { setConn('bad', 'לא מחובר'); show('scrHelper'); return; }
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
      openForm('new', { sku }); return;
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
    recent(`${info.name} · ${info.active ? 'הוחזר לאתר' : 'הוסתר'}`);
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
  try { const name = current.name; await Portal.deleteProduct(current.id); $('found').classList.add('off'); msg('skuMsg', `${name} נמחק מהאתר`, 'ok'); recent(`${name} · נמחק`); current = null; }
  catch (err) { msg('skuMsg', errText(err), 'err'); }
  finally { busy(false); }
};

// ---------- product form ----------
let mode = 'new', files = [], cats = [], catValue = '';
async function openForm(m, data) {
  mode = m; files = [];
  if (!cats.length) { try { cats = await Portal.categories(); } catch (err) { msg('skuMsg', errText(err), 'err'); return; } }
  $('formTitle').textContent = m === 'new' ? 'מוצר חדש' : 'עריכת מוצר';
  $('formSub').textContent = m === 'new' ? `מק"ט ${data.sku} · עוד לא קיים באתר` : `מק"ט ${data.sku} · מוצר מספר ${data.id}`;
  $('pName').value = data.name || '';
  $('pPrice').value = data.price || '';
  $('pSale').value = data.sale && Number(data.sale) > 0 ? data.sale : '';
  $('pDesc').value = data.descText || '';
  $('pActive').checked = data.active !== false;
  catValue = (cats.find(c => c.text === data.category) || {}).value || '';
  renderCats(); renderThumbs(); renderPreview();
  $('picHint').textContent = m === 'edit' && data.pics?.length ? `יש למוצר ${data.pics.length} תמונות. תמונות שתוסיפו כאן יחליפו אותן לפי הסדר.` : '';
  $('btnPublish').textContent = m === 'new' ? 'פרסום באתר' : 'שמירת השינויים';
  show('scrForm'); scrollTo(0, 0); $('pName').focus();
}
function renderCats() {
  $('cats').innerHTML = cats.map(c => `<button type="button" role="radio" aria-checked="${c.value === catValue}" data-v="${esc(c.value)}">${esc(c.text)}</button>`).join('');
  $('cats').querySelectorAll('button').forEach(b => b.onclick = () => { catValue = b.dataset.v; renderCats(); renderPreview(); });
}
function renderThumbs() {
  const items = files.map((f, i) => `<div class="thumb"><div class="img" style="background-image:url('${f.url}')"><button type="button" class="x" data-i="${i}" aria-label="הסרת תמונה ${i + 1}">×</button></div><span class="${f.shrunk ? 'warn' : 'okk'}">${f.shrunk ? 'הוקטנה ל־' : ''}${Math.round(f.file.size / 1024)}KB${i === 0 ? ' · ראשית' : ''}</span></div>`);
  if (files.length < 6) items.push('<button type="button" class="addpic" id="btnAddPic"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>הוספת תמונות</button>');
  $('thumbs').innerHTML = items.join('');
  $('thumbs').querySelectorAll('.x').forEach(b => b.onclick = () => { files.splice(+b.dataset.i, 1); renderThumbs(); renderPreview(); });
  const add = $('btnAddPic'); if (add) add.onclick = () => $('files').click();
}
$('files').onchange = async () => {
  const picked = [...$('files').files].slice(0, 6 - files.length); $('files').value = '';
  if (!picked.length) return;
  busy(true, 'מקטין תמונות…');
  for (const f of picked) {
    try { const out = await Images.shrink(f); files.push({ file: out, url: URL.createObjectURL(out), shrunk: out !== f }); }
    catch { toast(`לא הצלחתי להשתמש בתמונה ${f.name}`); }
  }
  busy(false); renderThumbs(); renderPreview();
};
function renderPreview() {
  const pic = files[0]?.url || (mode === 'edit' ? current?.pics?.[0] : '');
  $('pvPic').style.backgroundImage = pic ? `url("${pic}")` : ''; $('pvPic').textContent = pic ? '' : 'התמונה הראשית';
  $('pvName').textContent = $('pName').value.trim() || 'שם המוצר';
  const price = $('pPrice').value.trim(), sale = $('pSale').value.trim();
  $('pvPrice').innerHTML = sale ? `${esc(sale)} ₪<s>${esc(price)} ₪</s>` : price ? `${esc(price)} ₪` : '';
  $('pvCat').textContent = (cats.find(c => c.value === catValue) || {}).text || '';
  $('pvSku').textContent = `מק"ט ${$('sku').value.trim()}`;
  $('pvDesc').textContent = $('pDesc').value.trim();
}
['pName', 'pPrice', 'pSale', 'pDesc'].forEach(id => $(id).addEventListener('input', renderPreview));
const back = () => { show('scrHome'); };
$('btnBack').onclick = back; $('btnCancel').onclick = back;
$('btnEdit').onclick = () => openForm('edit', { ...current });

function readForm() {
  const num = v => v.trim().replace(',', '.');
  const price = num($('pPrice').value), sale = num($('pSale').value);
  const f = { sku: $('sku').value.trim(), name: $('pName').value.trim(), category: catValue, price, active: $('pActive').checked };
  if (!f.name) return [null, 'צריך לכתוב שם למוצר'];
  if (!catValue) return [null, 'צריך לבחור קטגוריה'];
  if (!/^\d+(\.\d{1,2})?$/.test(price)) return [null, 'המחיר צריך להיות מספר, למשל 89 או 89.90'];
  if (sale && !/^\d+(\.\d{1,2})?$/.test(sale)) return [null, 'מחיר המבצע צריך להיות מספר'];
  if (sale && Number(sale) >= Number(price)) return [null, 'מחיר המבצע צריך להיות נמוך מהמחיר באתר'];
  f.sale = sale || (mode === 'edit' && Number(current?.sale) > 0 ? '' : null);
  const desc = $('pDesc').value.trim();
  f.description = mode === 'edit' ? (desc === (current?.descText || '') ? null : desc) : (desc || null);
  if (mode === 'new' && !files.length) return [null, 'צריך לפחות תמונה אחת'];
  return [f, null];
}

$('btnPublish').onclick = async () => {
  const [f, problem] = readForm();
  if (problem) { toast(problem); return; }
  const ok = await ask(mode === 'new' ? `לפרסם את "${f.name}" באתר${f.active ? '' : ' (מוסתר)'}?` : `לשמור את השינויים ב"${f.name}"?`);
  if (!ok) return;
  busy(true, mode === 'new' ? 'מפרסם באתר…' : 'שומר את השינויים…');
  try {
    let info;
    if (mode === 'new') {
      await Portal.updateIndex(null, 'quick');
      if (!Portal.loadIndex().complete) throw new Error('INDEX_NOT_READY');
      if (Portal.findSku(f.sku)) throw Object.assign(new Error('DUP'), {});
      info = await Portal.createProduct(f, files.map(x => x.file));
    } else {
      info = await Portal.editProduct(current.id, f, files.map(x => x.file));
    }
    if (!info || info.name !== f.name || Number(info.price) !== Number(f.price)) throw new Error('PORTAL_ERROR');
    current = info;
    recent(`${info.name} · ${mode === 'new' ? 'נוסף' : 'עודכן'}`);
    show('scrHome'); renderFound();
    msg('skuMsg', mode === 'new' ? 'המוצר פורסם באתר' : 'השינויים נשמרו', 'ok');
  } catch (err) {
    toast(err.message === 'DUP' ? 'המק"ט הזה כבר קיים באתר, אז לא יצרתי מוצר חדש' : errText(err));
  } finally { busy(false); }
};
$('btnNew').onclick = () => { $('sku').focus(); msg('skuMsg', 'מקלידים קודם את המק"ט של המוצר החדש, ואז "בדיקה".'); };

start();
Bridge.call('updateInfo').then(u => { if (u && u.newer) { $('updateBar').classList.remove('off'); $('btnUpdate').onclick = () => Bridge.call('openDownload').catch(() => {}); } }).catch(() => {});
}
