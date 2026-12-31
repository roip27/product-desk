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
        await step('version line', `(async()=>{ await new Promise(r=>setTimeout(r,500)); document.getElementById('btnRecheck').click(); await new Promise(r=>setTimeout(r,2500)); return document.getElementById('verLine').textContent; })()`);
        await step('card shows 2 thumbs', `(async()=>{ document.getElementById('sku').value='C-300'; document.getElementById('skuForm').requestSubmit(); await new Promise(r=>setTimeout(r,2500)); return document.querySelectorAll('#fThumbs button').length; })()`);
        await step('edit screen shows both pictures', `(async()=>{ document.getElementById('btnEdit').click(); await new Promise(r=>setTimeout(r,1500)); return [...document.querySelectorAll('#thumbs .thumb span')].map(e=>e.textContent); })()`);
        await step('add pic goes to place 3 and saves', `(async()=>{ const f=await ${jpg}; const i=await Portal.editProduct(4,{},[{slot:3,file:f}]); return {pics:i.pics.map(u=>u.split('/').pop()), slots:i.picSlots}; })()`);
        await step('recent list', `(()=>{ return document.getElementById('recent').textContent.slice(0,120); })()`);
        await step('new button + existing SKU', `(async()=>{ document.getElementById('btnBack').click(); document.getElementById('btnNew').click(); await new Promise(r=>setTimeout(r,800)); const i=document.getElementById('pSku'); i.value='c-300'; i.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,2500)); return document.getElementById('pSkuMsg').textContent; })()`);
        await step('new button + new SKU', `(async()=>{ const i=document.getElementById('pSku'); i.value='ZZ-1'; i.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,2500)); return document.getElementById('pSkuMsg').textContent; })()`);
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
