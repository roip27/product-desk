'use strict';
// Checks the move from the program before 1.3 to the self-updating one, and the self-update itself.
// PD_STAGE: A = the old program (keeps the store settings, offers the download), B = first start of the general
// installer (takes the settings over), C = the new program (works with them, offers and downloads an update).
const { app } = require('electron');
const http = require('http'); const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const mock = require('./mock-portal');
const STAGE = process.env.PD_STAGE;
const fakeExe = Buffer.from('MZ fake installer ' + 'x'.repeat(5000));
const latest = STAGE === 'A' ? { version: '1.3.0', file: 'ProductDesk-Setup-1.3.0.exe' } : { version: '1.3.1', file: 'ProductDesk-Setup-1.3.1.exe' };
latest.sha256 = crypto.createHash('sha256').update(fakeExe).digest('hex');
let badHash = false;
const web = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/desk/latest.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(badHash ? { ...latest, sha256: '0'.repeat(64) } : latest)); }
  if (u.pathname === '/desk/' + latest.file) { res.writeHead(200, { 'Content-Type': 'application/octet-stream' }); return res.end(fakeExe); }
  const f = path.join(__dirname, '..', 'src', 'web', decodeURIComponent(u.pathname.replace(/^\/app\//, '')) || 'index.html');
  fs.readFile(f, (e, b) => { if (e) { res.writeHead(404); return res.end('nf'); } res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8' }); res.end(b); });
});
module.exports = (win) => {
  web.listen(8766); mock.server.listen(8765, () => {
    win.webContents.once('did-finish-load', async () => {
      await new Promise(r => setTimeout(r, 2500));
      const run = js => win.webContents.executeJavaScript(js);
      const out = []; const W = ms => `await new Promise(r=>setTimeout(r,${ms}))`;
      const step = async (name, js) => { try { const r = await Promise.race([run(js), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 30000))]); out.push(['OK', name, JSON.stringify(r)]); return r; } catch (e) { out.push(['FAIL', name, String(e.message || e)]); } };
      const shot = n => win.webContents.capturePage().then(img => fs.writeFileSync(path.join(__dirname, n), img.toPNG()));
      const ud = app.getPath('userData');
      try {
        if (STAGE === 'A') {
          await step('ping as old program', `Bridge.call('ping')`);
          await step('login', `Bridge.call('saveCreds',{creds:{gateUser:'gateuser',gatePass:'gatepw',formUser:'שלום',formPass:'סיסמה 1'}}).then(()=>Bridge.call('login'))`);
          await step('reload and see the update bar', `(async()=>{ location.reload(); })()`).catch(() => {});
          await new Promise(r => setTimeout(r, 4000));
          await step('bar', `[document.getElementById('updateBar').className, document.getElementById('updateText').textContent, document.getElementById('btnUpdate').textContent]`);
          await step('settings kept on this computer', `(()=>{ const h=JSON.parse(localStorage.getItem('pd-handoff')); return [h.config.mgmt, h.config.shopName, h.logo.slice(0,22), h.icon.slice(0,22), h.icon.length>1000]; })()`);
          await step('button opens the download and the steps', `(async()=>{ const got=[]; const wo=window.open; window.open=u=>got.push(u); document.getElementById('btnUpdate').click(); ${W(300)}; window.open=wo; return [got, document.getElementById('dlgInfo').open, document.querySelector('#dlgInfo h3').textContent]; })()`);
          await shot('shot-update-old.png');
        }
        if (STAGE === 'B') {
          await new Promise(r => setTimeout(r, 1500));
          await step('first start takes the settings over', `[document.getElementById('helperTitle').textContent, document.getElementById('helperText').textContent]`);
          const c = JSON.parse(fs.readFileSync(path.join(ud, 'config.json'), 'utf8'));
          out.push(['INFO', 'saved on this computer', JSON.stringify([c.mgmt, c.shopName, fs.existsSync(path.join(ud, 'brand', 'logo.png')), fs.statSync(path.join(ud, 'brand', 'icon.png')).size])]);
        }
        if (STAGE === 'C') {
          await step('ping as new program', `Bridge.call('ping')`);
          await step('works with the kept settings', `(async()=>{ await Portal.init(); await Portal.ensureSession(); return [document.getElementById('shopName').textContent, document.querySelector('.top .logo img')?.src.slice(0,22)]; })()`);
          await step('update bar', `[document.getElementById('updateBar').className, document.getElementById('updateText').textContent, document.getElementById('btnUpdate').textContent]`);
          await shot('shot-update-new.png');
          await step('update downloads and checks the file', `Bridge.call('updateInstall')`);
          badHash = true;
          await step('a wrong file is refused', `Bridge.call('updateInstall').then(()=> 'installed?!', e => e.message)`);
          await step('the button shows the problem', `(async()=>{ document.getElementById('btnUpdate').click(); ${W(300)}; document.getElementById('askYes').click(); ${W(1500)}; return document.getElementById('toast').textContent; })()`);
          out.push(['INFO', 'icon file for shortcuts', String(fs.existsSync(path.join(ud, 'brand', 'icon.ico')))]);
        }
      } finally {
        console.log('RESULTS\n' + out.map(o => o.join(' | ')).join('\n'));
        app.exit(0);
      }
    });
  });
};
