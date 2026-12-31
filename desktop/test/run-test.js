'use strict';
const { app } = require('electron');
const http = require('http'); const fs = require('fs'); const path = require('path');
const mock = require('./mock-portal');
const web = http.createServer((req, res) => {
  const f = path.join(__dirname, '..', 'src', 'web', decodeURIComponent(new URL(req.url, 'http://x').pathname.replace(/^\/app\//, '')) || 'index.html');
  fs.readFile(f, (e, b) => { if (e) { res.writeHead(404); return res.end('nf'); } res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : f.endsWith('.png') ? 'image/png' : 'text/html; charset=utf-8' }); res.end(b); });
});
module.exports = (win) => {
  web.listen(8766); mock.server.listen(8765, () => {
    win.webContents.once('did-finish-load', async () => {
      await new Promise(r => setTimeout(r, 1500));
      const run = js => win.webContents.executeJavaScript(js);
      const out = [];
      const step = async (name, js) => { try { const r = await run(js); out.push(['OK', name, JSON.stringify(r)]); return r; } catch (e) { out.push(['FAIL', name, String(e.message || e)]); } };
      const jpg = `(async()=>{ const c=document.createElement('canvas'); c.width=300;c.height=200; c.getContext('2d').fillRect(0,0,300,200); const b=await new Promise(r=>c.toBlob(r,'image/jpeg')); return new File([b],'a.jpg',{type:'image/jpeg'}); })()`;
      try {
        await step('version', `window.PD_WEB_VERSION`);
        await step('login', `Bridge.call('saveCreds',{creds:{gateUser:'gateuser',gatePass:'gatepw',formUser:'שלום',formPass:'סיסמה 1'}}).then(()=>Bridge.call('login'))`);
        await step('first build', `Portal.init().then(()=>Portal.updateIndex(null,'full')).then(ix=>ix.count)`);
        await step('open C-300 and edit', `(async()=>{ document.getElementById('btnRecheck').click(); await new Promise(r=>setTimeout(r,2000)); document.getElementById('sku').value='C-300'; document.getElementById('skuForm').requestSubmit(); await new Promise(r=>setTimeout(r,2500)); document.getElementById('btnEdit').click(); await new Promise(r=>setTimeout(r,1500)); return document.querySelectorAll('#thumbs .thumb').length; })()`);
        await step('mark picture 2 for delete, change price, save', `(async()=>{ const b=[...document.querySelectorAll('#thumbs .x.rm')][1]; b.click(); await new Promise(r=>setTimeout(r,300)); document.getElementById('askYes').click(); await new Promise(r=>setTimeout(r,300)); const lbl=[...document.querySelectorAll('#thumbs .thumb span')].map(e=>e.textContent); document.getElementById('pPrice').value='33'; document.getElementById('btnPublish').click(); await new Promise(r=>setTimeout(r,300)); document.getElementById('askYes').click(); await new Promise(r=>setTimeout(r,8000)); return {lbl, msg: document.getElementById('skuMsg').textContent, chips: document.getElementById('fChips').textContent}; })()`);
        await step('recent shows changes', `(async()=>{ document.querySelector('#recent li[data-i]').click(); await new Promise(r=>setTimeout(r,300)); const t=document.getElementById('chList').innerText; document.getElementById('chClose').click(); return t; })()`);
        await win.webContents.capturePage().then(img => fs.writeFileSync(path.join(__dirname,'shot.png'), img.toPNG()));
      } finally {
        console.log('RESULTS\n' + out.map(o => o.join(' | ')).join('\n'));
        console.log('PORTAL LOG\n' + mock.log.filter(l => !/^401/.test(l)).join('\n'));
        console.log('PRODUCTS\n' + JSON.stringify(Object.fromEntries(Object.entries(mock.products).map(([k, v]) => [k, v.pics || []]))));
        app.exit(0);
      }
    });
  });
};
