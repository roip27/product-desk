// Reads and writes products in the store portal, through the helper extension.
// The portal and store addresses come from the helper, which is installed locally.
'use strict';
let PORTAL = '', MGMT = '', SITE = '';

const Portal = (() => {
  let charset = 'utf-8';
  const idbKey = 'pd-sku-index-v2';
  async function init() { const c = await Bridge.call('config'); PORTAL = c.portal; MGMT = c.mgmt; SITE = c.site; return c; }

  async function get(url) {
    const r = await Bridge.call('get', { url });
    charset = r.charset || charset;
    return { ...r, doc: new DOMParser().parseFromString(r.html, 'text/html') };
  }

  // ---- values in the portal's charset (Hebrew is windows-1255 there) ----
  let rev = null;
  function enc(str) {
    str = String(str ?? '');
    if (!/1255/.test(charset)) return encodeURIComponent(str).replace(/%20/g, '+');
    if (!rev) { rev = new Map(); const d = new TextDecoder('windows-1255'); for (let b = 0x80; b <= 0xff; b++) { const c = d.decode(new Uint8Array([b])); if (c !== '\ufffd') rev.set(c, b); } }
    let out = '';
    for (const ch of str) {
      const c = ch.codePointAt(0);
      if (/[A-Za-z0-9_.\-*]/.test(ch)) out += ch;
      else if (ch === ' ') out += '+';
      else if (c < 0x80) out += '%' + c.toString(16).toUpperCase().padStart(2, '0');
      else if (rev.has(ch)) out += '%' + rev.get(ch).toString(16).toUpperCase();
      else out += encodeURIComponent('&#' + c + ';');
    }
    return out;
  }
  const body = pairs => pairs.map(([k, v]) => enc(k) + '=' + enc(v)).join('&');
  const ctype = () => 'application/x-www-form-urlencoded' + (/1255/.test(charset) ? '; charset=windows-1255' : '');

  function serialize(form) {
    const pairs = [];
    for (const el of form.elements) {
      if (!el.name || el.disabled) continue;
      const t = (el.type || '').toLowerCase();
      if (['submit', 'button', 'image', 'reset', 'file'].includes(t)) continue;
      if ((t === 'checkbox' || t === 'radio') && !el.checked) continue;
      if (el.tagName === 'SELECT') {
        const sel = [...el.options].filter(o => o.selected);
        if (sel.length) sel.forEach(o => pairs.push([el.name, o.value]));
        else if (!el.multiple && el.options[0]) pairs.push([el.name, el.options[0].value]);
        continue;
      }
      pairs.push([el.name, el.value]);
    }
    return pairs;
  }
  function setPair(pairs, name, value) {
    const i = pairs.findIndex(p => p[0] === name);
    if (i >= 0) pairs[i][1] = value; else pairs.push([name, value]);
  }
  function actionUrl(doc, action) {
    const base = doc.querySelector('base')?.getAttribute('href') || PORTAL;
    return new URL(action, base).href;
  }

  // ---- session ----
  async function ensureSession() {
    let p = await get(MGMT);
    if (p.loggedIn) return true;
    const r = await Bridge.call('login');
    if (!r.ok) throw new Error(r.reason === 'no-creds' ? 'NO_CREDS' : r.reason === 'gate' ? 'GATE_FAILED' : 'FORM_FAILED');
    return true;
  }
  async function getLogged(url) {
    let p = await get(url);
    if (!p.loggedIn) { await ensureSession(); p = await get(url); }
    if (!p.loggedIn) throw new Error('SESSION');
    return p;
  }

  // ---- reading ----
  function htmlToText(h) {
    const d = new DOMParser().parseFromString('<div>' + String(h).replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>\s*/gi, '\n\n') + '</div>', 'text/html');
    return (d.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
  }
  function parseEdit(doc, id) {
    const form = [...doc.forms].find(f => /edit_product_function/.test(f.getAttribute('action') || ''));
    if (!form) return null;
    const v = n => form.querySelector(`[name="${n}"]`);
    const name = (v('product_name')?.value || '').trim();
    if (!name) return null;
    const sel = n => { const s = v(n); const o = s && [...s.options].find(o => o.selected); return o ? o.textContent.trim() : ''; };
    const pics = [...doc.querySelectorAll('img')].map(i => i.getAttribute('src') || '')
      .filter(s => new RegExp(`/products/${id}/`).test(s)).map(s => new URL(s, PORTAL).href);
    return {
      id, name,
      sku: (v('product_part_number')?.value || '').trim(),
      sku2: (v('product_internal_part_number')?.value || '').trim(),
      price: v('product_shop_price')?.value || '',
      sale: v('product_club_price')?.value || '',
      category: sel('product_category'),
      brand: (() => { const m = v('manufacturer'); if (!m) return ''; if (m.tagName === 'SELECT') { const t = sel('manufacturer'); return /בחר|^-+$|^0$/.test(t) ? '' : t; } return (m.value || '').trim(); })(),
      active: sel('product_active') !== 'לא',
      descText: htmlToText(v('product_description')?.value || ''),
      pics: [...new Set(pics)]
    };
  }
  // The portal keeps "the product being edited" and its pictures in the login session.
  // Opening a product page replaces them, so anything that uses them runs alone, with nothing else reading in between.
  const lock = { readers: 0, writing: false };
  const pause = ms => new Promise(r => setTimeout(r, ms));
  async function shared(fn) { while (lock.writing) await pause(60); lock.readers++; try { return await fn(); } finally { lock.readers--; } }
  async function exclusive(fn) {
    while (lock.writing) await pause(60);
    lock.writing = true;
    try { while (lock.readers > 0) await pause(60); return await fn(); }
    finally { lock.writing = false; }
  }
  async function readProductRaw(id) {
    const page = await getLogged(`${MGMT}?page=edit_product&p_id=${id}`);
    return { info: parseEdit(page.doc, id), page };
  }
  // The pictures of the product whose page was opened last, as the portal's own picture box shows them.
  async function sessionPictures(id) {
    const v = await get(`${MGMT}products/view_product_pictures_upload.php`);
    // Each picture sits next to its own delete button, which names its place (1 to 6).
    const pics = []; const waiting = [];
    for (const el of v.doc.querySelectorAll('img, [onclick*="product_picture_"]')) {
      if (el.tagName === 'IMG') {
        const src = el.getAttribute('src') || '';
        if (!/\.(jpe?g|png|gif|webp)(\?|$)/i.test(src) || /images\/others|mgmt\/images/.test(src)) continue;
        const p = { url: new URL(src.replace(/\/temp\//, `/products/${id}/`), PORTAL).href, slot: 0 };
        pics.push(p); waiting.push(p);
      } else {
        const m = (el.getAttribute('onclick') || '').match(/product_picture_(\d+)/);
        if (m && waiting.length) waiting.shift().slot = +m[1];
      }
    }
    pics.forEach((p, i) => { if (!p.slot) p.slot = i + 1; });
    return pics;
  }
  async function readProductWithPictures(id) {
    const r = await readProductRaw(id);
    if (r.info) { try { const p = await sessionPictures(id); r.info.pics = p.map(x => x.url); r.info.picSlots = p.map(x => x.slot); } catch {} }
    return r;
  }
  const readProduct = id => shared(() => readProductRaw(id));

  function idsIn(doc) {
    const ids = new Set();
    for (const a of doc.querySelectorAll('a[href*="p_id="]')) { const m = a.getAttribute('href').match(/p_id=(\d+)/); if (m) ids.add(+m[1]); }
    for (const el of doc.querySelectorAll('[onclick*="p_id="],[onclick*="delete_product"]')) { const o = el.getAttribute('onclick'); for (const m of o.matchAll(/(?:p_id=|delete_product\(\s*['"]?)(\d+)/g)) ids.add(+m[1]); }
    return ids;
  }
  // The products list may be built by the page's own scripts, so it is read both as sent and as shown.
  async function listIds() {
    const out = { static: 0, rendered: 0, ids: new Set() };
    try { const p = await getLogged(`${MGMT}?page=products`); const s = idsIn(p.doc); out.static = s.size; s.forEach(i => out.ids.add(i)); } catch (e) { if (e.message === 'SESSION') throw e; }
    try {
      const r = await Bridge.call('rendered', { url: `${MGMT}?page=products` });
      const s = idsIn(new DOMParser().parseFromString(r.html, 'text/html')); out.rendered = s.size; s.forEach(i => out.ids.add(i));
    } catch {}
    out.max = out.ids.size ? Math.max(...out.ids) : 0;
    return out;
  }
  async function maxProductId() { return (await listIds()).max; }
  // Which products have at least one picture, from the products list page (each row shows the main picture).
  // Products the list page doesn't show are checked one by one in the portal's picture box.
  function picsInList(doc, out) {
    for (const tr of doc.querySelectorAll('tr')) {
      const m = (tr.innerHTML.match(/delete_product\(\s*['"]?(\d+)/) || tr.innerHTML.match(/p_id=(\d+)/) || [])[1];
      if (!m) continue;
      const id = +m;
      const has = [...tr.querySelectorAll('img')].some(i => new RegExp(`/products/${id}/`).test(i.getAttribute('src') || ''));
      out.set(id, has || out.get(id) === true);
    }
  }
  async function pictureMap(ids, onProgress) {
    const out = new Map();
    try { const p = await getLogged(`${MGMT}?page=products`); picsInList(p.doc, out); } catch (e) { if (e.message === 'SESSION') throw e; }
    try { const r = await Bridge.call('rendered', { url: `${MGMT}?page=products` }); picsInList(new DOMParser().parseFromString(r.html, 'text/html'), out); } catch {}
    const rest = ids.filter(id => !out.has(id));
    let done = 0;
    for (const id of rest) {
      try { const r = await exclusive(() => readProductWithPictures(id)); out.set(id, !!(r.info && r.info.pics.length)); } catch (e) { if (e.message === 'SESSION' || e.message === 'NO_NET') throw e; }
      done++; onProgress && onProgress(done, rest.length);
    }
    return out;
  }
  // Every product in the saved list, once each.
  function allProducts() {
    const seen = new Map();
    for (const it of Object.values(loadIndex().items)) if (!seen.has(it.id)) seen.set(it.id, it);
    return [...seen.values()].sort((a, b) => a.id - b.id);
  }
  async function categories() {
    const p = await getLogged(`${MGMT}?page=new_product`);
    const s = p.doc.querySelector('[name="product_category"]');
    return s ? [...s.options].filter(o => o.value && o.value !== '0' && !/בחר/.test(o.textContent)).map(o => ({ value: o.value, text: o.textContent.trim() })) : [];
  }

  // ---- SKU index, kept in this browser ----
  const norm = s => String(s || '').trim().toLowerCase();
  const emptyIndex = () => ({ items: {}, scannedTo: 0, maxKnown: 0, complete: false, count: 0 });
  function loadIndex() { try { return { ...emptyIndex(), ...JSON.parse(localStorage.getItem(idbKey)) }; } catch { return emptyIndex(); } }
  function saveIndex(ix) { ix.count = new Set(Object.values(ix.items).map(i => i.id)).size; try { localStorage.setItem(idbKey, JSON.stringify(ix)); } catch {} }
  function putInfo(ix, id, info) {
    // A plain read of the product page has no pictures: keep the pictures read earlier, with their time.
    const old = Object.values(ix.items).find(x => x.id === id);
    if (info && old && !info.at && old.at && old.pics) { info.pics = old.pics; info.picSlots = old.picSlots; info.at = old.at; }
    for (const k of Object.keys(ix.items)) if (ix.items[k].id === id) delete ix.items[k];
    if (info) {
      ix.items[norm(info.sku || ('#' + id))] = info;
      if (info.sku2 && norm(info.sku2) !== norm(info.sku)) ix.items[norm(info.sku2)] = info;
      ix.maxKnown = Math.max(ix.maxKnown || 0, id);
    }
  }
  // Reads every product page by number. It keeps going past the last product it knows,
  // and stops only after a long run of numbers with no product, so a short list page can't hide products.
  const GAP = 150;
  // mode: 'full' reads every product again (rare), 'catchup' adds new products using the list page,
  // 'quick' only looks right after the last known product (used before calling a SKU new).
  async function updateIndex(onProgress, mode = 'catchup') {
    if (mode === true) mode = 'full'; if (!mode) mode = 'catchup';
    const startedAt = Date.now();
    const old = loadIndex();
    const full = mode === 'full';
    const ix = full ? { ...emptyIndex(), startedAt: Date.now() } : old;
    const keepOld = full && old.complete;        // the saved list stays in use until the new one is ready
    const list = mode === 'quick' ? { max: 0 } : await listIds();
    const start = (ix.scannedTo || 0) + 1; let next = start;
    const gap = full || !ix.complete ? GAP : mode === 'quick' ? 10 : 25;
    const frontier = () => Math.max(list.max, ix.maxKnown || 0, ix.scannedTo || 0) + gap;
    let done = 0;
    const worker = async () => {
      while (next <= frontier()) {
        const id = next++;
        try { const { info } = await readProduct(id); putInfo(ix, id, info); }
        catch (e) { if (e.message === 'SESSION' || e.message === 'NO_HELPER' || e.message === 'NO_NET') throw e; }
        done++; onProgress && onProgress(done, Math.max(done, frontier() - start + 1));
        if (done % 25 === 0 && !keepOld) { const now = loadIndex(); for (const v of Object.values(now.items)) if (v.at && v.at > startedAt) putInfo(ix, v.id, v); saveIndex(ix); }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    // Products read again (with pictures) while this ran are newer than what this run read: keep them.
    { const now = loadIndex(); for (const v of Object.values(now.items)) if (v.at && v.at > startedAt) putInfo(ix, v.id, v); }
    ix.scannedTo = Math.max(ix.maxKnown || 0, list.max, ix.scannedTo || 0);
    saveIndex(ix);
    ix.complete = ix.count > 0;
    ix.updatedAt = Date.now();
    if (full) ix.fullAt = Date.now();
    saveIndex(ix); return ix;
  }
  const needsFull = () => { const ix = loadIndex(); return !ix.complete || !ix.fullAt || Date.now() - ix.fullAt > 7 * 864e5; };
  async function refreshOneRaw(id) {
    const { info } = await readProductWithPictures(id);
    if (info) info.at = Date.now();
    const ix = loadIndex(); putInfo(ix, id, info); saveIndex(ix); return info;
  }
  const refreshOne = id => exclusive(() => refreshOneRaw(id));
  function findSku(sku) { return loadIndex().items[norm(sku)] || null; }

  // ---- writing ----
  function descHtml(text) {
    const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return String(text || '').split(/\n{2,}/).map(p => '<p>' + esc(p).replace(/\n/g, '<br />') + '</p>').join('');
  }
  function applyFields(pairs, form, f) {
    if (f.name != null) setPair(pairs, 'product_name', f.name);
    if (f.sku != null) setPair(pairs, 'product_part_number', f.sku);
    if (f.category != null) setPair(pairs, 'product_category', f.category);
    if (f.price != null) setPair(pairs, 'product_shop_price', f.price);
    if (f.sale != null) setPair(pairs, 'product_club_price', f.sale);
    if (f.description != null) setPair(pairs, 'product_description', descHtml(f.description));
    if (f.active != null) {
      const s = form.querySelector('[name="product_active"]');
      const opt = s && [...s.options].find(o => o.textContent.trim() === (f.active ? 'כן' : 'לא'));
      if (opt) setPair(pairs, 'product_active', opt.value);
    }
  }
  async function post(doc, form, pairs) {
    const r = await Bridge.call('post', { url: actionUrl(doc, form.getAttribute('action')), body: body(pairs), contentType: ctype() });
    if (r.status >= 400) throw new Error('PORTAL_ERROR');
    return r;
  }
  const toB64 = file => new Promise(res => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(file); });
  // Pictures go into the portal's picture box for the open page, and are kept when that page's form is saved.
  // uploads: [{ slot, file }] where slot is the picture place 1 to 6 (a new picture in a taken place replaces it).
  async function uploadPictures(doc, uploads) {
    if (uploads.length && uploads[0] instanceof Blob) uploads = uploads.map((file, i) => ({ slot: i + 1, file }));
    const forms = [...doc.forms].filter(f => /upload_product_picture_function/.test(f.getAttribute('action') || ''));
    for (const u of uploads) {
      const f = forms.find(x => (x.querySelector('[name="picture_number"]') || {}).value == u.slot) || forms[u.slot - 1];
      if (!f) continue;
      const input = f.querySelector('input[type=file]');
      const r = await Bridge.call('postMultipart', {
        url: actionUrl(doc, f.getAttribute('action')), fields: serialize(f),
        file: { field: input.name, b64: await toB64(u.file), type: 'image/jpeg', name: `picture_${u.slot}.jpg` }
      });
      if (r.status >= 400) throw new Error('PORTAL_ERROR');
    }
  }
  // removeSlots: picture places (1 to 6) to empty. The portal's own delete button for that picture is used.
  function editProduct(id, fields, files, removeSlots = []) {
    return exclusive(async () => {
      const { page } = await readProductRaw(id);
      const form = [...page.doc.forms].find(f => /edit_product_function/.test(f.getAttribute('action') || ''));
      if (!form) throw new Error('NO_FORM');
      if (removeSlots.length) {
        for (const n of removeSlots) {
          let r;
          try { r = await Bridge.call('portalCall', { url: `${MGMT}products/view_product_pictures_upload.php`, fn: 'delete_temp_product_picture', args: [`product_picture_${n}`], waitMs: 2000 }); }
          catch (e) { if (/not-allowed|blocked/.test(e.message)) throw new Error('NEEDS_INSTALL'); throw e; }
          if (r.result !== 'ok') throw new Error('NO_PIC_DELETE');
        }
        const left = await sessionPictures(id);
        if (left.some(p => removeSlots.includes(p.slot))) throw new Error('NO_PIC_DELETE');
      }
      let noRoom = 0;
      if (files?.some(u => u && !(u instanceof Blob) && !u.slot)) {
        const used = new Set((await sessionPictures(id)).map(p => p.slot));
        const free = [1, 2, 3, 4, 5, 6].filter(n => !used.has(n) && !removeSlots.includes(n)).concat(removeSlots.filter(n => n >= 1 && n <= 6));
        files = files.map(u => u.slot ? u : (free.length ? { slot: free.shift(), file: u.file } : (noRoom++, null))).filter(Boolean);
      }
      if (files?.length) await uploadPictures(page.doc, files);
      const pairs = serialize(form); applyFields(pairs, form, fields);
      await post(page.doc, form, pairs);
      const info = await refreshOneRaw(id);
      if (info && noRoom) info.noRoom = noRoom;
      return info;
    });
  }
  function createProduct(fields, files) {
    return exclusive(async () => {
      const ix = loadIndex();
      if (!ix.complete) throw new Error('INDEX_NOT_READY');
      const before = Math.max(ix.maxKnown || 0, ix.scannedTo || 0);
      const page = await getLogged(`${MGMT}?page=new_product`);
      const form = [...page.doc.forms].find(f => /new_product_function/.test(f.getAttribute('action') || ''));
      if (!form) throw new Error('NO_FORM');
      if (files?.length) await uploadPictures(page.doc, files);
      const pairs = serialize(form); applyFields(pairs, form, fields);
      const r = await post(page.doc, form, pairs);
      // Find the new product: from the page the portal sent back, or by checking the next numbers.
      let id = +((r.url || '').match(/p_id=(\d+)/) || [])[1] || 0;
      let info = id ? (await readProductRaw(id)).info : null;
      if (!info || norm(info.sku) !== norm(fields.sku)) {
        info = null;
        for (let i = before + 1; i <= before + 40 && !info; i++) {
          const { info: x } = await readProductRaw(i);
          if (x && norm(x.sku) === norm(fields.sku)) { id = i; info = x; }
        }
      }
      if (!info) throw new Error('NOT_CREATED');
      info = await refreshOneRaw(id);
      const ix2 = loadIndex(); ix2.scannedTo = Math.max(ix2.scannedTo, id); saveIndex(ix2);
      return info;
    });
  }
  const deleteProduct = id => exclusive(() => deleteProductRaw(id));
  async function deleteProductRaw(id) {
    await ensureSession();
    const r = await Bridge.call('deleteProduct', { id });
    if (r.result !== 'ok') throw new Error('NO_DELETE');
    const { info } = await readProductRaw(id);
    if (info) throw new Error('STILL_THERE');
    const ix = loadIndex(); putInfo(ix, id, null); saveIndex(ix);
  }
  function siteLink(info) {
    const slug = t => encodeURIComponent(String(t || '').trim().replace(/\s/g, '-'));
    return `${SITE}product-p-${info.id}/${slug(info.name)}/${slug(info.category)}.html`;
  }
  // A readable check of each step, for a screenshot. Holds no passwords.
  async function diagnose() {
    const L = [], X = [];
    const line = (ok, t) => L.push((ok === true ? '✓ ' : ok === false ? '✗ ' : '• ') + t);
    try { const v = await Bridge.call('ping'); line(null, `גרסת התוכנה ${v.version} · גרסת המסכים ${window.PD_WEB_VERSION || '?'}${location.protocol === 'file:' ? ' (עותק מקומי)' : ''}`); } catch { line(false, 'אין חיבור בין המסכים לחלק שמתחבר לפורטל'); return { text: L.join('\n'), extra: '' }; }
    let home;
    try { home = await get(MGMT); line(home.loggedIn, `דף הבית של הפורטל: קוד ${home.status}, ${home.loggedIn ? 'מחובר' : 'לא מחובר'}, קידוד ${home.charset}`); }
    catch (e) { line(false, 'דף הבית של הפורטל לא נפתח: ' + e.message); }
    if (!home?.loggedIn) {
      try { const r = await Bridge.call('login'); line(r.ok, r.ok ? 'כניסה עם הפרטים השמורים הצליחה' : r.reason === 'gate' ? 'הכניסה הראשונה (החלון הקופץ) נכשלה' : r.reason === 'no-creds' ? 'אין פרטי כניסה שמורים' : 'הכניסה השנייה (הטופס) נכשלה'); }
      catch (e) { line(false, 'הכניסה נכשלה: ' + e.message); }
    }
    let sampleId = 0;
    try {
      const p = await getLogged(`${MGMT}?page=products`);
      const s = idsIn(p.doc), rows = p.doc.querySelectorAll('#contact_table tr').length;
      line(s.size > 0, `רשימת המוצרים כפי שנשלחה: ${rows} שורות, ${s.size} מספרי מוצר${s.size ? ', הגבוה ' + Math.max(...s) : ''}`);
      X.push('--- products table (sent) ---\n' + (p.doc.querySelector('#contact_table')?.outerHTML || p.html).slice(0, 2500));
      if (s.size) sampleId = Math.max(...s);
    } catch (e) { line(false, 'רשימת המוצרים לא נפתחה: ' + e.message); }
    try {
      const r = await Bridge.call('rendered', { url: `${MGMT}?page=products` });
      const d = new DOMParser().parseFromString(r.html, 'text/html'); const s = idsIn(d);
      line(s.size > 0, `רשימת המוצרים כפי שמוצגת: ${d.querySelectorAll('#contact_table tr').length} שורות, ${s.size} מספרי מוצר${s.size ? ', הגבוה ' + Math.max(...s) : ''}`);
      X.push('--- products table (shown) ---\n' + (d.querySelector('#contact_table')?.outerHTML || '').slice(0, 2500));
      if (s.size) sampleId = Math.max(sampleId, ...s);
    } catch (e) { line(false, 'לא הצלחתי להציג את רשימת המוצרים: ' + e.message); }
    if (sampleId) {
      try {
        const { info, page } = await exclusive(() => readProductWithPictures(sampleId));
        const forms = [...page.doc.forms];
        line(!!info, `מוצר מספר ${sampleId}: ${forms.length} טפסים, ${info ? `שם "${info.name}", מק"ט "${info.sku}"${info.sku2 ? `, מק"ט פנימי "${info.sku2}"` : ''}, ${info.pics.length} תמונות` : 'לא הצלחתי לקרוא את פרטי המוצר'}`);
        X.push('--- product page forms ---\n' + forms.map(f => `form action=${f.getAttribute('action')}\n  ` + [...f.elements].filter(e => e.name).map(e => `${e.name}(${e.type})`).join(', ')).join('\n'));
        X.push('--- product page labels near SKU ---\n' + [...page.doc.querySelectorAll('td,label,span,div')].map(e => e.textContent.trim()).filter(t => /מק"?ט|מקט/.test(t) && t.length < 60).slice(0, 15).join(' | '));
      } catch (e) { line(false, `דף מוצר ${sampleId} לא נפתח: ` + e.message); }
    }
    const ix = loadIndex();
    line(ix.complete, `רשימת המק"טים במחשב: ${ix.count} מוצרים, נבדקו מספרים עד ${ix.scannedTo || 0}${ix.updatedAt ? ', עודכנה ' + new Date(ix.updatedAt).toLocaleString('he-IL') : ''}`);
    return { text: L.join('\n'), extra: X.join('\n\n') };
  }
  const readLive = readProduct;
  // A picture from the store as a file.
  // Program 1.3 reads it itself. Without it the screens try to read it straight from the store,
  // at the portal's address and at the site's address; that works only if the store allows it.
  const toFile = (blob, url, name) => new File([blob], name || decodeURIComponent(String(url).split('/').pop()), { type: blob.type || 'image/jpeg' });
  async function pictureFile(url, name) {
    try {
      const r = await Bridge.call('picture', { url });
      const bin = atob(r.b64), a = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
      return new File([a], name || decodeURIComponent(String(url).split('/').pop()), { type: r.type });
    } catch (e) { if (e.message === 'NO_NET') throw e; }
    const tries = [url];
    try { if (SITE) { const u = new URL(url), s = new URL(SITE); if (u.origin !== s.origin) tries.push(s.origin + u.pathname); } } catch {}
    for (const t of tries) {
      try {
        const r = await fetch(t, { mode: 'cors', cache: 'no-store', credentials: 'omit' });
        const b = r.ok ? await r.blob() : null;
        if (b && /^image\//.test(b.type)) return toFile(b, url, name);
      } catch {}
    }
    throw new Error('NEEDS_FILE');
  }
  return { pictureFile, readLive, pictureMap, allProducts, needsFull, diagnose, init, ensureSession, categories, updateIndex, loadIndex, findSku, refreshOne, editProduct, createProduct, deleteProduct, siteLink, norm };
})();
