// Reads and writes products in the store portal, through the helper extension.
// The portal and store addresses come from the helper, which is installed locally.
'use strict';
let PORTAL = '', MGMT = '', SITE = '';

const Portal = (() => {
  let charset = 'utf-8';
  const idbKey = 'pd-sku-index';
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
      price: v('product_shop_price')?.value || '',
      sale: v('product_club_price')?.value || '',
      category: sel('product_category'),
      active: sel('product_active') !== 'לא',
      descText: htmlToText(v('product_description')?.value || ''),
      pics: [...new Set(pics)]
    };
  }
  async function readProduct(id) {
    const page = await getLogged(`${MGMT}?page=edit_product&p_id=${id}`);
    return { info: parseEdit(page.doc, id), page };
  }
  async function maxProductId() {
    const p = await getLogged(`${MGMT}?page=products`);
    let max = 0;
    for (const a of p.doc.querySelectorAll('a[href*="p_id="]')) { const m = a.getAttribute('href').match(/p_id=(\d+)/); if (m) max = Math.max(max, +m[1]); }
    for (const el of p.doc.querySelectorAll('[onclick*="delete_product"]')) { const m = el.getAttribute('onclick').match(/delete_product\('?(\d+)/); if (m) max = Math.max(max, +m[1]); }
    return max;
  }
  async function categories() {
    const p = await getLogged(`${MGMT}?page=new_product`);
    const s = p.doc.querySelector('[name="product_category"]');
    return s ? [...s.options].filter(o => o.value && o.value !== '0' && !/בחר/.test(o.textContent)).map(o => ({ value: o.value, text: o.textContent.trim() })) : [];
  }

  // ---- SKU index, kept in this browser ----
  const norm = s => String(s || '').trim().toLowerCase();
  function loadIndex() { try { return JSON.parse(localStorage.getItem(idbKey)) || { items: {}, scannedTo: 0 }; } catch { return { items: {}, scannedTo: 0 }; } }
  function saveIndex(ix) { try { localStorage.setItem(idbKey, JSON.stringify(ix)); } catch {} }
  function putInfo(ix, id, info) {
    for (const k of Object.keys(ix.items)) if (ix.items[k].id === id) delete ix.items[k];
    if (info) ix.items[norm(info.sku || ('#' + id))] = info;
  }
  async function updateIndex(onProgress, full = false) {
    const ix = full ? { items: {}, scannedTo: 0 } : loadIndex();
    const max = await maxProductId();
    const ids = []; for (let i = (ix.scannedTo || 0) + 1; i <= max; i++) ids.push(i);
    const total = ids.length; let done = 0;
    const worker = async () => {
      while (ids.length) {
        const id = ids.shift();
        try { const { info } = await readProduct(id); putInfo(ix, id, info); }
        catch (e) { if (e.message === 'SESSION' || e.message === 'NO_HELPER') throw e; }
        done++; onProgress && onProgress(done, total);
        if (done % 25 === 0) saveIndex(ix);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    ix.scannedTo = Math.max(ix.scannedTo || 0, max); ix.updatedAt = Date.now();
    saveIndex(ix); return ix;
  }
  async function refreshOne(id) {
    const ix = loadIndex(); const { info } = await readProduct(id);
    putInfo(ix, id, info); ix.scannedTo = Math.max(ix.scannedTo || 0, id); saveIndex(ix); return info;
  }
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
  async function uploadPictures(id, files) {
    const p = await getLogged(`${MGMT}?page=edit_product&p_id=${id}`);
    const forms = [...p.doc.forms].filter(f => /upload_product_picture_function/.test(f.getAttribute('action') || ''));
    for (let i = 0; i < files.length && i < forms.length; i++) {
      const f = forms[i]; const input = f.querySelector('input[type=file]');
      await Bridge.call('postMultipart', {
        url: actionUrl(p.doc, f.getAttribute('action')), fields: serialize(f),
        file: { field: input.name, b64: await toB64(files[i]), type: 'image/jpeg', name: `picture_${i + 1}.jpg` }
      });
    }
  }
  async function editProduct(id, fields, files) {
    const { page } = await readProduct(id);
    const form = [...page.doc.forms].find(f => /edit_product_function/.test(f.getAttribute('action') || ''));
    if (!form) throw new Error('NO_FORM');
    const pairs = serialize(form); applyFields(pairs, form, fields);
    await post(page.doc, form, pairs);
    if (files?.length) await uploadPictures(id, files);
    return refreshOne(id);
  }
  async function createProduct(fields, files) {
    const before = await maxProductId();
    const page = await getLogged(`${MGMT}?page=new_product`);
    const form = [...page.doc.forms].find(f => /new_product_function/.test(f.getAttribute('action') || ''));
    if (!form) throw new Error('NO_FORM');
    const pairs = serialize(form); applyFields(pairs, form, fields);
    await post(page.doc, form, pairs);
    const after = await maxProductId();
    if (after <= before) throw new Error('NOT_CREATED');
    let info = await refreshOne(after);
    if (!info || norm(info.sku) !== norm(fields.sku)) throw new Error('SKU_MISMATCH');
    if (files?.length) { await uploadPictures(after, files); info = await refreshOne(after); }
    return info;
  }
  async function deleteProduct(id) {
    await ensureSession();
    const r = await Bridge.call('deleteProduct', { id });
    if (r.result !== 'ok') throw new Error('NO_DELETE');
    const { info } = await readProduct(id);
    if (info) throw new Error('STILL_THERE');
    const ix = loadIndex(); putInfo(ix, id, null); saveIndex(ix);
  }
  function siteLink(info) {
    const slug = t => encodeURIComponent(String(t || '').trim().replace(/\s/g, '-'));
    return `${SITE}product-p-${info.id}/${slug(info.name)}/${slug(info.category)}.html`;
  }
  return { init, ensureSession, categories, updateIndex, loadIndex, findSku, refreshOne, editProduct, createProduct, deleteProduct, siteLink, norm };
})();
