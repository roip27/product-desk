'use strict';
const { app } = require('electron');
const http = require('http'); const fs = require('fs'); const path = require('path');
const mock = require('./mock-portal');
const web = http.createServer((req, res) => {
  const f = path.join(__dirname, '..', 'src', 'web', decodeURIComponent(new URL(req.url, 'http://x').pathname.replace(/^\/app\//, '')) || 'index.html');
  fs.readFile(f, (e, b) => { if (e) { res.writeHead(404); return res.end('nf'); } res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : f.endsWith('.png') ? 'image/png' : 'text/html; charset=utf-8' }); res.end(b); });
});
module.exports = (win, handlers) => {
  web.listen(8766); mock.server.listen(8765, () => {
    win.webContents.once('did-finish-load', async () => {
      await new Promise(r => setTimeout(r, 1500));
      const run = js => win.webContents.executeJavaScript(js);
      const out = [];
      const step = async (name, js) => { try { const r = await run(js); out.push(['OK', name, JSON.stringify(r)]); return r; } catch (e) { out.push(['FAIL', name, String(e.message || e)]); } };
      try {
        await step('loaded from', `location.href.split('?')[0] + ' v' + window.PD_WEB_VERSION`);
        await step('login', `Bridge.call('saveCreds',{creds:{gateUser:'gateuser',gatePass:'gatepw',formUser:'שלום',formPass:'סיסמה 1'}}).then(()=>Bridge.call('login'))`);
        await step('build index', `Portal.init().then(()=>Portal.updateIndex(null,true)).then(ix=>({keys:Object.keys(ix.items),complete:ix.complete,count:ix.count,scannedTo:ix.scannedTo}))`);
        await step('UI existing SKU z-999', `(async()=>{ document.getElementById('sku').value='z-999'; document.getElementById('skuForm').requestSubmit(); await new Promise(r=>setTimeout(r,3000)); return [document.getElementById('skuMsg').textContent, document.getElementById('fName').textContent, document.getElementById('found').classList.contains('off')]; })()`);
        await step('UI new SKU', `(async()=>{ document.getElementById('sku').value='NEW-1'; document.getElementById('skuForm').requestSubmit(); await new Promise(r=>setTimeout(r,3000)); return [document.getElementById('skuMsg').textContent, document.getElementById('scrForm').classList.contains('off')]; })()`);
        await step('create', `(async()=>{ const c=document.createElement('canvas'); c.width=400;c.height=300; c.getContext('2d').fillRect(0,0,400,300); const b=await new Promise(r=>c.toBlob(r,'image/jpeg')); const i=await Portal.createProduct({sku:'NEW-1',name:'מוצר חדש',category:'3',price:'50',sale:null,description:null,active:true},[new File([b],'a.jpg',{type:'image/jpeg'})]); return {id:i.id,sku:i.sku,pics:i.pics.length}; })()`);
        await step('index after create', `Portal.updateIndex(null).then(ix=>({count:ix.count,found:!!Portal.findSku('new-1')}))`);
        await step('brand', `Bridge.call('brand').then(b=>b.logo.length)`);
        await new Promise(r=>setTimeout(r,500)); await win.webContents.executeJavaScript("document.querySelector('#btnBack') && document.querySelector('#btnBack').click()"); await win.webContents.capturePage().then(img => fs.writeFileSync(path.join(__dirname,'shot.png'), img.toPNG()));
        await step('diagnose', `Portal.diagnose().then(r=>r.text)`);
      } finally {
        console.log('RESULTS\n' + out.map(o => o.join(' | ')).join('\n'));
        console.log('PORTAL LOG\n' + mock.log.filter(l => !/^401/.test(l)).join('\n'));
        app.exit(0);
      }
    });
  });
};
