// A small fake of the store portal, for testing the desktop program here. Never used in the real program.
'use strict';
const http = require('http');
const REV = new Map(); const FWD = new Map();
{ const d = new TextDecoder('windows-1255'); for (let b = 0x80; b <= 0xff; b++) { const c = d.decode(new Uint8Array([b])); if (c !== '\ufffd') { REV.set(c, b); FWD.set(b, c); } } }
const enc1255 = s => Buffer.from([...s].flatMap(ch => { const c = ch.codePointAt(0); return c < 0x80 ? [c] : REV.has(ch) ? [REV.get(ch)] : [...Buffer.from('&#' + c + ';')]; }));
function dec1255Form(body) {
  const out = {};
  for (const part of body.split('&')) {
    if (!part) continue;
    const [k, v = ''] = part.split('=');
    const d = s => { const bytes = []; s = s.replace(/\+/g, ' '); for (let i = 0; i < s.length; i++) { if (s[i] === '%') { bytes.push(parseInt(s.substr(i + 1, 2), 16)); i += 2; } else bytes.push(s.charCodeAt(i)); } return bytes.map(b => b < 0x80 ? String.fromCharCode(b) : FWD.get(b) || '?').join(''); };
    out[d(k)] = d(v);
  }
  return out;
}
const GATE = ['gateuser', 'gatepw'], FORM = ['שלום', 'סיסמה 1'];
const products = {
  1: { brand: '7', name: 'בובה כחולה', sku: 'A-100', price: '89', sale: '', cat: '2', active: 'כן', desc: '<p>בובה רכה</p>' },
  2: { name: 'פאזל עץ', sku: 'B-200', price: '45', sale: '39', cat: '3', active: 'לא', desc: '' },
  4: { brand: '8', name: 'כדור', sku: 'C-300', price: '20', sale: '', cat: '4', active: 'כן', desc: '' },
  50: { name: 'חניון ענק', sku: '', price: '', sale: '', cat: '2', active: 'כן', desc: '' },
  100: { name: 'סקוצ׳י', sku: 'Z-999', price: '15', sale: '', cat: '4', active: 'כן', desc: '' }
};
const cats = { 2: 'בובות', 3: 'פאזלים', 4: 'מים וכדורים' };
const log = [];
let temp = []; // the portal's picture box for the open page
products[4].pics = ['picture_11.jpg','picture_12.jpg'];
const page = (title, inner) => `<!doctype html><html><head><meta http-equiv="Content-Type" content="text/html; charset=windows-1255"><title>${title}</title></head><body><a href="/mgmt/login/logout.php">התנתק</a>${inner}</body></html>`;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
function productForm(action, p, id) {
  const sel = (n, opts, v) => `<select name="${n}">${opts.map(([val, t]) => `<option value="${val}"${val === v || t === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  return `<form method="post" action="${action}">
    <input type="hidden" name="product_id" value="${id || ''}">
    <input name="product_name" value="${esc(p.name || '')}">
    ${sel('product_category', [['0', 'בחר קטגוריה'], ...Object.entries(cats)], p.cat || '0')}
    <input name="product_part_number" value="${esc(p.sku || '')}">
    ${sel('manufacturer', [['0', 'בחר יצרן'], ['7', 'Melissa & Doug'], ['8', 'Lego']], p.brand || '0')}
    <input name="product_shop_price" value="${esc(p.price || '')}">
    <input name="product_club_price" value="${esc(p.sale || '')}">
    <textarea name="product_description">${esc(p.desc || '')}</textarea>
    ${sel('product_active', [['1', 'כן'], ['0', 'לא']], p.active || 'כן')}
    <input type="checkbox" name="product_products_view_ids_3" value="3">
    <input type="submit" value="שמור"></form>`;
}
function picForms(id) {
  let s = '';
  for (let i = 1; i <= 6; i++) s += `<form method="post" enctype="multipart/form-data" action="/mgmt/products/upload_product_picture_function.php"><input type="hidden" name="product_id" value="${id}"><input type="hidden" name="picture_number" value="${i}"><input type="file" name="picture_${i}"><input type="submit"></form>`;
  return s + '<iframe src="/mgmt/products/view_product_pictures_upload.php"></iframe>';
}
function read(req) { return new Promise(r => { const b = []; req.on('data', c => b.push(c)); req.on('end', () => r(Buffer.concat(b))); }); }

const state = { cors: false };
function pngOf(name) {
  const zlib = require('zlib'); const W = 60, H = 45; let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const rgb = [h & 255, (h >> 8) & 255, (h >> 16) & 255]; const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) rgb.forEach((v, k) => raw[y * (W * 3 + 1) + 1 + x * 3 + k] = v);
  const crcT = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const send = (code, html, headers = {}) => { res.writeHead(code, { 'Content-Type': 'text/html; charset=windows-1255', ...headers }); res.end(enc1255(html)); };
  // Public product pictures: a small picture in a colour that depends on its name.
  { const m = u.pathname.match(/^\/Shops\/shop_1\/products\/(\d+)\/(picture_\d+\.jpg)$/);
    if (m) { const p = products[m[1]]; if (!p || !(p.pics || []).includes(m[2])) return send(404, 'no');
      log.push('picture get ' + m[1] + '/' + m[2]); res.writeHead(200, { 'Content-Type': 'image/png', ...(state.cors ? { 'Access-Control-Allow-Origin': '*' } : {}) }); return res.end(pngOf(m[2])); } }
  if (!u.pathname.startsWith('/mgmt/')) return send(404, 'no');
  const auth = req.headers.authorization || '';
  const [gu, gp] = Buffer.from(auth.replace(/^Basic /, ''), 'base64').toString().split(':');
  if (gu !== GATE[0] || gp !== GATE[1]) { log.push('401 ' + u.pathname); return send(401, 'auth', { 'WWW-Authenticate': 'Basic realm="mgmt"' }); }
  const logged = /sid=ok/.test(req.headers.cookie || '');
  if (u.pathname === '/mgmt/login/') return send(200, page('login', '<form method="post" action="login.php"><input name="user_name"><input type="password" name="user_password"></form>').replace('התנתק', ''));
  if (u.pathname === '/mgmt/login/login.php') {
    const f = dec1255Form((await read(req)).toString('latin1'));
    log.push('login ' + f.user_name);
    if (f.user_name === FORM[0] && f.user_password === FORM[1]) return send(302, '', { Location: '/mgmt/', 'Set-Cookie': 'sid=ok; Path=/mgmt/' });
    return send(302, '', { Location: '/mgmt/login/' });
  }
  if (!logged) return send(302, '', { Location: '/mgmt/login/' });
  if (u.pathname === '/mgmt/products/delete.php') { delete products[u.searchParams.get('id')]; log.push('delete ' + u.searchParams.get('id')); return send(200, 'ok'); }
  if (u.pathname === '/mgmt/products/upload_product_picture_function.php') {
    const raw = await read(req); const ct = req.headers['content-type'] || '';
    const n = (raw.toString('latin1').match(/name="picture_number"\r\n\r\n(\d+)/) || [])[1];
    const id = 'temp';
    const hasJpeg = raw.includes(Buffer.from([0xff, 0xd8, 0xff]));
    log.push(`picture ${id} #${n} ${raw.length}b multipart=${/multipart\/form-data/.test(ct)} jpeg=${hasJpeg}`);
    temp[+n - 1] = `picture_${900 + +n}.jpg`;
    return send(200, '<script>parent.refresh()</script>');
  }
  if (u.pathname === '/mgmt/products/new_product_function.php' || u.pathname === '/mgmt/products/edit_product_function.php') {
    const f = dec1255Form((await read(req)).toString('latin1'));
    const isNew = u.pathname.includes('new_');
    const id = isNew ? Math.max(...Object.keys(products).map(Number), 0) + 1 : +f.product_id;
    const act = f.product_active === '0' ? 'לא' : 'כן';
    products[id] = { ...(products[id] || {}), pics: temp.slice(), name: f.product_name, sku: f.product_part_number, price: f.product_shop_price, sale: f.product_club_price, cat: f.product_category, active: act, desc: f.product_description };
    log.push(`${isNew ? 'create' : 'edit'} ${id} ${f.product_name} ${f.product_part_number} ${f.product_shop_price} active=${act} desc=${f.product_description}`);
    return send(302, '', { Location: `/mgmt/?page=edit_product&p_id=${id}` });
  }
  const pg = u.searchParams.get('page');
  if (u.pathname === '/mgmt/' && !pg) return send(200, page('home', '<h1>ברוכים הבאים</h1>'));
  if (pg === 'products') {
    const rows = Object.keys(products).filter(id => +id <= 2).map(id => `<tr><td>${id}</td><td>${(products[id].pics||[]).length ? `<img src="/Shops/shop_1/products/${id}/${products[id].pics[0]}">` : ''}${products[id].name}</td><td><a href="?page=edit_product&p_id=${id}">ערוך</a></td><td><a href="#" onclick="delete_product('${id}')">מחק</a></td></tr>`).join('');
    return send(200, page('products', `<table id="contact_table">${rows}</table><script>function delete_product(id){ if(confirm('בטוח?')){ fetch('/mgmt/products/delete.php?id='+id); } }</script>`));
  }
  if (u.pathname === '/mgmt/products/delete_temp.php') { const n = +String(u.searchParams.get('p')).replace(/\D/g, ''); temp[n - 1] = undefined; log.push('temp delete #' + n); return send(200, 'ok'); }
  if (u.pathname === '/mgmt/products/view_product_pictures_upload.php') return send(200, page('pics', temp.map((n, i) => n ? `<table><tr><td class="products_picture_border_view"><img src="Shops/shop_1/temp/${n}"></td></tr><tr><td><span onclick="delete_temp_product_picture('product_picture_${i + 1}')">מחק</span></td></tr></table>` : '').join('') + `<script>function delete_temp_product_picture(p){ if(confirm('למחוק?')) fetch('/mgmt/products/delete_temp.php?p='+p); }</script>`));
  if (pg === 'edit_product') { const id = +u.searchParams.get('p_id'); const p = products[id]; temp = [...(p?.pics || [])]; return send(200, page('edit', p ? productForm('/mgmt/products/edit_product_function.php', p, id) + picForms(id) : 'לא נמצא')); }
  if (pg === 'new_product') temp = [];
  if (pg === 'new_product') return send(200, page('new', productForm('/mgmt/products/new_product_function.php', {}, '') + picForms('')));
  send(404, 'nf');
});
module.exports = { server, log, products, GATE, FORM, state };
if (require.main === module) server.listen(8765, () => console.log('mock on 8765'));
