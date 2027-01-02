// Desktop program for managing store products.
// The window shows the app; this file is the only part that talks to the store portal.
'use strict';
const { app, BrowserWindow, ipcMain, session, safeStorage, shell, Menu, dialog } = require('electron');
const crypto = require('crypto');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

// Portal and store addresses are not in the public code. They come from the full installer (config.json next to this file),
// or, after an update with the general installer, from this computer's own copy (saved the first time, see adoptConfig).
const USER_DIR = app.getPath('userData');
const LOCAL_CONFIG = path.join(USER_DIR, 'config.json');
const CONFIG = (() => {
  for (const p of [process.env.PD_CONFIG, path.join(__dirname, 'config.json'), LOCAL_CONFIG]) {
    if (!p) continue;
    try { const c = JSON.parse(fs.readFileSync(p, 'utf8')); if (c && c.mgmt) return c; } catch {}
  }
  return {};
})();
const MGMT = CONFIG.mgmt || '';
const MGMT_ORIGIN = MGMT ? new URL(MGMT).origin : '';
const WEB_DIR = path.join(__dirname, 'web');
// The screens and their logic load from the app's web address on every start, so fixes arrive without reinstalling.
// If the web address can't be reached, the copy inside the program is used.
const WEB_URL = process.env.PD_WEB_URL || 'https://roip27.github.io/product-desk/app/';
const WEB_ORIGIN = new URL(WEB_URL).origin;
const WEB_PATH = new URL(WEB_URL).pathname;
const fromApp = u => { try { const x = new URL(u); if (x.protocol === 'file:') return decodeURIComponent(x.pathname).replace(/\\/g, '/').includes('/web/'); return x.origin === WEB_ORIGIN && x.pathname.startsWith(WEB_PATH); } catch { return false; } };
// The store's logo and icon: inside the full installer, or this computer's own copy.
const BRAND_DIRS = [path.join(__dirname, 'brand'), path.join(USER_DIR, 'brand')];
const brandFile = n => { for (const d of BRAND_DIRS) { const f = path.join(d, n); if (fs.existsSync(f)) return f; } return null; };
// Updates of the installed part: a small file next to the screens says which version is the newest.
const UPDATE_BASE = new URL('../desk/', WEB_URL).href;
const newerThan = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
// A Windows icon file holding one PNG picture (Windows Vista and later read these).
function icoFromPng(png) {
  const h = Buffer.alloc(22); h.writeUInt16LE(0, 0); h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4);
  h[6] = 0; h[7] = 0; h[8] = 0; h[9] = 0; h.writeUInt16LE(1, 10); h.writeUInt16LE(32, 12); h.writeUInt32LE(png.length, 14); h.writeUInt32LE(22, 18);
  return Buffer.concat([h, png]);
}
// Keeps the store's icon as a Windows icon file on this computer, so shortcuts show it after updates too.
function ensureIcon() {
  try {
    const ico = path.join(USER_DIR, 'brand', 'icon.ico');
    if (fs.existsSync(ico)) return ico;
    const png = brandFile('icon.png'); if (!png) return null;
    fs.mkdirSync(path.dirname(ico), { recursive: true });
    fs.writeFileSync(ico, icoFromPng(fs.readFileSync(png)));
    return ico;
  } catch { return null; }
}
// Points the desktop and start menu shortcuts at the store's icon (only shortcuts that already exist).
function fixShortcuts() {
  const ico = ensureIcon(); if (!ico || process.platform !== 'win32') return;
  const name = 'ניהול מוצרים.lnk';
  const links = [path.join(app.getPath('desktop'), name), path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', name)];
  for (const l of links) { try { if (fs.existsSync(l)) shell.writeShortcutLink(l, 'update', { target: process.execPath, icon: ico, iconIndex: 0 }); } catch {} }
}
const DOWNLOAD_URL = 'https://github.com/roip27/product-desk/releases/latest/download/ProductDesk-Setup.exe';

if (!app.requestSingleInstanceLock()) app.quit();

// ---------- saved login details (encrypted by the computer's own user account) ----------
const credFile = () => path.join(app.getPath('userData'), 'login.bin');
let credCache = null;
function readCreds() {
  if (credCache) return credCache;
  try {
    const buf = fs.readFileSync(credFile());
    const json = safeStorage.isEncryptionAvailable() && buf[0] !== 0x7b ? safeStorage.decryptString(buf) : buf.toString('utf8');
    credCache = JSON.parse(json);
  } catch { credCache = null; }
  return credCache;
}
function writeCreds(c) {
  const json = JSON.stringify(c);
  const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(json) : Buffer.from(json, 'utf8');
  fs.mkdirSync(path.dirname(credFile()), { recursive: true });
  fs.writeFileSync(credFile(), data);
  credCache = c;
}
function forgetCreds() { try { fs.unlinkSync(credFile()); } catch {} credCache = null; }

// ---------- portal requests ----------
const REV = new Map();
{ const d = new TextDecoder('windows-1255'); for (let b = 0x80; b <= 0xff; b++) { const c = d.decode(new Uint8Array([b])); if (c !== '\ufffd') REV.set(c, b); } }

function allowedUrl(u) {
  try { const x = new URL(u); return !!MGMT_ORIGIN && x.origin === MGMT_ORIGIN && x.pathname.startsWith('/mgmt/'); }
  catch { return false; }
}
function basicAuth() {
  const c = readCreds();
  return c?.gateUser ? 'Basic ' + Buffer.from(c.gateUser + ':' + c.gatePass, 'utf8').toString('base64') : null;
}
function decode(buf, contentType) {
  let cs = (contentType || '').match(/charset=([\w-]+)/i)?.[1];
  if (!cs) cs = Buffer.from(buf.slice(0, 4096)).toString('latin1').match(/charset=["']?([\w-]+)/i)?.[1];
  cs = (cs || 'utf-8').toLowerCase();
  if (cs === 'iso-8859-8' || cs === 'iso-8859-8-i') cs = 'windows-1255';
  let text; try { text = new TextDecoder(cs).decode(buf); } catch { text = new TextDecoder().decode(buf); cs = 'utf-8'; }
  return { text, charset: cs };
}
async function doFetch(url, init = {}) {
  if (!allowedUrl(url)) throw new Error('blocked-url');
  const headers = { ...(init.headers || {}) };
  const auth = basicAuth(); if (auth) headers.Authorization = auth;
  let r;
  try { r = await session.defaultSession.fetch(url, { credentials: 'include', cache: 'no-store', ...init, headers }); }
  catch { throw new Error('NO_NET'); }
  const { text, charset } = decode(new Uint8Array(await r.arrayBuffer()), r.headers.get('content-type'));
  return { status: r.status, url: r.url, html: text, charset };
}
const isLoggedIn = p => p.status === 200 && !/\/mgmt\/login/.test(p.url) && /התנתק/.test(p.html);

async function login() {
  const c = readCreds();
  if (!c?.gateUser || !c?.formUser) return { ok: false, reason: 'no-creds' };
  const r1 = await doFetch(MGMT + 'login/');
  if (r1.status === 401) return { ok: false, reason: 'gate' };
  const is1255 = r1.charset.includes('1255');
  const enc = s => [...String(s)].map(ch => /[A-Za-z0-9_.\-*]/.test(ch) ? ch : ch === ' ' ? '+'
    : (is1255 && REV.has(ch)) ? '%' + REV.get(ch).toString(16).toUpperCase() : encodeURIComponent(ch)).join('');
  const body = 'user_name=' + enc(c.formUser) + '&user_password=' + enc(c.formPass);
  const ct = 'application/x-www-form-urlencoded' + (is1255 ? '; charset=windows-1255' : '');
  await doFetch(MGMT + 'login/login.php', { method: 'POST', headers: { 'Content-Type': ct }, body });
  const check = await doFetch(MGMT);
  return isLoggedIn(check) ? { ok: true } : { ok: false, reason: 'form' };
}

// Deleting runs the portal's own delete button in a hidden window, the same way a person would.
async function deleteViaPortal(id) {
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
  try {
    await w.loadURL(MGMT + '?page=products');
    const result = await w.webContents.executeJavaScript(`(() => {
      if (typeof delete_product !== 'function') return 'no-function';
      window.confirm = () => true; window.alert = () => {};
      delete_product(${JSON.stringify(String(id))});
      return 'ok';
    })()`);
    await new Promise(r => setTimeout(r, 3500));
    return { result };
  } finally { if (!w.isDestroyed()) w.destroy(); }
}

const handlers = {
  async config() { return { mgmt: MGMT, portal: CONFIG.portal || (MGMT_ORIGIN + '/'), site: CONFIG.site || '', shopName: CONFIG.shopName || '' }; },
  async ping() { const old = !!process.env.PD_PRETEND_OLD; return { version: old ? '1.2.0' : app.getVersion(), hasCreds: !!readCreds()?.gateUser, configured: !!MGMT, ...(old ? {} : { selfUpdate: true }) }; },
  // After an update with the general installer: the screens hand over this computer's store addresses and logo,
  // which they kept from the program before. Only when this computer has none yet.
  async adoptConfig({ config, logo, icon }) {
    if (MGMT) return { ok: false, reason: 'has-config' };
    const https = u => { try { const x = new URL(u); return x.protocol === 'https:' || (process.env.PD_TEST && x.protocol === 'http:'); } catch { return false; } };
    const c = config || {};
    if (!https(c.mgmt) || !/\/mgmt\/$/.test(new URL(c.mgmt).pathname) || (c.portal && (!https(c.portal) || new URL(c.portal).origin !== new URL(c.mgmt).origin)) || (c.site && !https(c.site))) return { ok: false, reason: 'bad' };
    const out = { mgmt: c.mgmt, portal: c.portal || (new URL(c.mgmt).origin + '/'), site: c.site || '', shopName: String(c.shopName || '').slice(0, 80) };
    fs.mkdirSync(path.join(USER_DIR, 'brand'), { recursive: true });
    fs.writeFileSync(LOCAL_CONFIG, JSON.stringify(out));
    const png = d => { const m = String(d || '').match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/); return m ? Buffer.from(m[1], 'base64') : null; };
    const l = png(logo), i = png(icon);
    if (l && l.length < 3e6) fs.writeFileSync(path.join(USER_DIR, 'brand', 'logo.png'), l);
    if (i && i.length < 3e6) { fs.writeFileSync(path.join(USER_DIR, 'brand', 'icon.png'), i); try { fs.unlinkSync(path.join(USER_DIR, 'brand', 'icon.ico')); } catch {} }
    if (!process.env.PD_TEST) setTimeout(() => { app.relaunch(); app.exit(0); }, 300);
    return { ok: true };
  },
  // Is there a newer version of this installed part? Read from the small file next to the screens.
  async updateCheck() {
    try {
      const r = await session.defaultSession.fetch(UPDATE_BASE + 'latest.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return { newer: false };
      const j = await r.json();
      const ok = typeof j.version === 'string' && /^[\w.-]+\.exe$/.test(j.file || '') && /^[0-9a-f]{64}$/.test(j.sha256 || '');
      return { newer: ok && newerThan(j.version, app.getVersion()), version: j.version, current: app.getVersion() };
    } catch { return { newer: false }; }
  },
  // Downloads the newer version, checks it is exactly the published file, installs it quietly and starts again.
  async updateInstall() {
    const r = await session.defaultSession.fetch(UPDATE_BASE + 'latest.json?t=' + Date.now(), { cache: 'no-store' });
    const j = await r.json();
    if (!(typeof j.version === 'string' && /^[\w.-]+\.exe$/.test(j.file || '') && /^[0-9a-f]{64}$/.test(j.sha256 || '')) || !newerThan(j.version, app.getVersion())) throw new Error('no-update');
    const f = await session.defaultSession.fetch(UPDATE_BASE + j.file, { cache: 'no-store' });
    if (!f.ok) throw new Error('NO_NET');
    const buf = Buffer.from(await f.arrayBuffer());
    if (crypto.createHash('sha256').update(buf).digest('hex') !== j.sha256) throw new Error('bad-file');
    const exe = path.join(app.getPath('temp'), 'ProductDesk-Update-' + j.version.replace(/[^\w.-]/g, '') + '.exe');
    fs.writeFileSync(exe, buf);
    if (process.env.PD_TEST) return { ok: true, test: exe, size: buf.length };
    spawn(exe, ['/S'], { detached: true, stdio: 'ignore' }).unref();
    setTimeout(() => app.quit(), 500);
    return { ok: true };
  },
  async saveCreds({ creds }) {
    if (!creds?.gateUser || !creds?.gatePass || !creds?.formUser || !creds?.formPass) throw new Error('missing');
    writeCreds({ gateUser: String(creds.gateUser), gatePass: String(creds.gatePass), formUser: String(creds.formUser), formPass: String(creds.formPass) });
    await session.defaultSession.clearStorageData({ origin: MGMT_ORIGIN, storages: ['cookies'] }).catch(() => {});
    return { ok: true };
  },
  async forgetCreds() {
    forgetCreds();
    await session.defaultSession.clearStorageData({ origin: MGMT_ORIGIN, storages: ['cookies'] }).catch(() => {});
    return { ok: true };
  },
  async credUsers() { const c = readCreds(); return { gateUser: c?.gateUser || '', formUser: c?.formUser || '' }; },
  async login() { return login(); },
  async get({ url }) { const r = await doFetch(url); return { ...r, loggedIn: isLoggedIn(r) }; },
  async post({ url, body, contentType }) { return doFetch(url, { method: 'POST', headers: { 'Content-Type': contentType }, body }); },
  async postMultipart({ url, fields, file }) {
    const fd = new FormData();
    for (const [k, v] of fields) fd.append(k, v);
    if (file) fd.append(file.field, new Blob([Buffer.from(file.b64, 'base64')], { type: file.type || 'image/jpeg' }), file.name || 'picture.jpg');
    return doFetch(url, { method: 'POST', body: fd });
  },
  async deleteProduct({ id }) { return deleteViaPortal(id); },
  // A product picture from the store, so it can be enlarged, downloaded or made the main picture.
  // Only the store's own product pictures, and only pictures.
  async picture({ url }) {
    let x; try { x = new URL(url); } catch { throw new Error('blocked-url'); }
    if (!MGMT_ORIGIN || x.origin !== MGMT_ORIGIN || !/^\/Shops\/[\w-]+\/products\/\d+\/[^\/]+$/.test(x.pathname)) throw new Error('blocked-url');
    let r; try { r = await session.defaultSession.fetch(x.href, { cache: 'no-store' }); } catch { throw new Error('NO_NET'); }
    const type = (r.headers.get('content-type') || '').split(';')[0].trim();
    if (r.status !== 200 || !/^image\//.test(type)) throw new Error('not-picture');
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 15e6) throw new Error('too-big');
    return { b64: buf.toString('base64'), type };
  },
  // A portal page as the browser shows it after its own scripts ran (read only).
  async rendered({ url, waitMs = 2500 }) {
    if (!allowedUrl(url)) throw new Error('blocked-url');
    const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, javascript: true } });
    try {
      await w.loadURL(url);
      await new Promise(r => setTimeout(r, Math.min(+waitMs || 2500, 8000)));
      const html = await w.webContents.executeJavaScript('document.documentElement.outerHTML');
      return { html, url: w.webContents.getURL() };
    } finally { if (!w.isDestroyed()) w.destroy(); }
  },
  // The store's logo is kept inside the installed program only, not on the public web address.
  async brand() { const f = brandFile('logo.png'); return { logo: f ? 'data:image/png;base64,' + fs.readFileSync(f).toString('base64') : '' }; },
  // Runs one of the portal's own page actions in a hidden window, the same way a person clicking it would.
  // Only actions on the list below are allowed.
  async portalCall({ url, fn, args = [], waitMs = 2500 }) {
    const ALLOWED = ['delete_temp_product_picture', 'delete_product'];
    if (!allowedUrl(url) || !ALLOWED.includes(fn) || !Array.isArray(args) || args.some(a => typeof a !== 'string' && typeof a !== 'number')) throw new Error('blocked');
    const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
    try {
      await w.loadURL(url);
      const result = await w.webContents.executeJavaScript(`(() => {
        if (typeof ${fn} !== 'function') return 'no-function';
        window.confirm = () => true; window.alert = () => {};
        ${fn}(...${JSON.stringify(args)});
        return 'ok';
      })()`);
      await new Promise(r => setTimeout(r, Math.min(+waitMs || 2500, 8000)));
      return { result };
    } finally { if (!w.isDestroyed()) w.destroy(); }
  },
  async saveDiag({ text }) {
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('desktop'), 'בדיקת-חיבור.txt'), filters: [{ name: 'Text', extensions: ['txt'] }] });
    if (r.canceled || !r.filePath) return { saved: false };
    fs.writeFileSync(r.filePath, '\ufeff' + String(text || '').slice(0, 200000), 'utf8');
    return { saved: true };
  },
  // Looks for a newer version on the download page, so the program can offer it.
  async updateInfo() {
    try {
      const r = await session.defaultSession.fetch('https://api.github.com/repos/roip27/product-desk/releases/latest', { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
      if (!r.ok) return { newer: false };
      const j = await r.json();
      const latest = String(j.tag_name || '').replace(/^v/, '');
      const cmp = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; };
      return { newer: !!latest && cmp(latest, app.getVersion()) > 0, latest };
    } catch { return { newer: false }; }
  },
  async openDownload() { await shell.openExternal(DOWNLOAD_URL); return { ok: true }; }
};

ipcMain.handle('portal', async (e, msg) => {
  const from = e.senderFrame && e.senderFrame.url;
  if (!from || !fromApp(from) || (win && e.sender !== win.webContents) || !msg || !handlers[msg.type]) return { error: 'not-allowed' };
  try { return { data: await handlers[msg.type](msg) }; }
  catch (err) { return { error: String(err && err.message || err) }; }
});

// ---------- window ----------
let win;
function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 880, minWidth: 380, minHeight: 600,
    title: 'ניהול מוצרים', backgroundColor: '#f3f5fb', autoHideMenuBar: true,
    icon: brandFile('icon.png') || path.join(__dirname, 'web', 'icons', 'icon-512.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false }
  });
  let fellBack = false;
  const local = () => { if (!fellBack) { fellBack = true; win.loadFile(path.join(WEB_DIR, 'index.html')); } };
  win.webContents.on('did-fail-load', (ev, code, desc, url, isMain) => { if (isMain && !String(url).startsWith('file:')) local(); });
  win.webContents.on('did-finish-load', async () => {
    if (fellBack) return;
    const ok = await win.webContents.executeJavaScript('typeof window.PD_WEB_VERSION === "string" && !!window.desk').catch(() => false);
    if (!ok) local();
  });
  win.loadURL(WEB_URL + 'index.html?t=' + Date.now(), { extraHeaders: 'pragma: no-cache\n' }).catch(local);
  // Links (like "see the product on the site") open in the normal browser; the window never leaves the app.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (ev, url) => { if (!fromApp(url)) { ev.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); } });
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  // The portal's first login (the browser popup) is answered with the saved details,
  // also for the hidden window that runs the delete button.
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: [MGMT_ORIGIN ? MGMT_ORIGIN + '/*' : 'https://invalid.invalid/*', WEB_ORIGIN + '/*'] }, (d, cb) => {
    const auth = basicAuth();
    if (auth && allowedUrl(d.url) && !d.requestHeaders.Authorization) d.requestHeaders.Authorization = auth;
    if (fromApp(d.url)) { d.requestHeaders['Cache-Control'] = 'no-cache'; d.requestHeaders.Pragma = 'no-cache'; }
    cb({ requestHeaders: d.requestHeaders });
  });
  createWindow();
  fixShortcuts();
  if (process.env.PD_TEST) require(process.env.PD_TEST)(win, handlers);
});

const tried = new Set();
app.on('login', (event, wc, details, authInfo, cb) => {
  const c = readCreds();
  if (authInfo.isProxy || !c?.gateUser || !allowedUrl(details.url) || tried.has(details.url)) return;
  tried.add(details.url); setTimeout(() => tried.delete(details.url), 10000);
  event.preventDefault(); cb(c.gateUser, c.gatePass);
});

app.on('window-all-closed', () => app.quit());
