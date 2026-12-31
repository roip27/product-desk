// Desktop program for managing store products.
// The window shows the app; this file is the only part that talks to the store portal.
'use strict';
const { app, BrowserWindow, ipcMain, session, safeStorage, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

// Portal and store addresses are added at build time and are not in the public code.
const CONFIG = (() => {
  const p = process.env.PD_CONFIG || path.join(__dirname, 'config.json');
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return {}; }
})();
const MGMT = CONFIG.mgmt || '';
const MGMT_ORIGIN = MGMT ? new URL(MGMT).origin : '';
const WEB_DIR = path.join(__dirname, 'web');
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
  async ping() { return { version: app.getVersion(), hasCreds: !!readCreds()?.gateUser, configured: !!MGMT }; },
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
  const ok = from && from.startsWith('file://') && decodeURIComponent(new URL(from).pathname).replace(/\\/g, '/').includes('/web/');
  if (!ok || !msg || !handlers[msg.type]) return { error: 'not-allowed' };
  try { return { data: await handlers[msg.type](msg) }; }
  catch (err) { return { error: String(err && err.message || err) }; }
});

// ---------- window ----------
let win;
function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 880, minWidth: 380, minHeight: 600,
    title: 'ניהול מוצרים', backgroundColor: '#f3f5fb', autoHideMenuBar: true,
    icon: path.join(__dirname, 'web', 'icons', 'icon-512.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false }
  });
  win.loadFile(path.join(WEB_DIR, 'index.html'));
  // Links (like "see the product on the site") open in the normal browser; the window never leaves the app.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (ev, url) => { if (!url.startsWith("file://")) { ev.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); } });
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  // The portal's first login (the browser popup) is answered with the saved details,
  // also for the hidden window that runs the delete button.
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: [MGMT_ORIGIN ? MGMT_ORIGIN + '/*' : 'https://invalid.invalid/*'] }, (d, cb) => {
    const auth = basicAuth();
    if (auth && allowedUrl(d.url) && !d.requestHeaders.Authorization) d.requestHeaders.Authorization = auth;
    cb({ requestHeaders: d.requestHeaders });
  });
  createWindow();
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
