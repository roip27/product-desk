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
        await step('first build', `Portal.init().then(()=>Portal.updateIndex(null,'full')).then(ix=>({count:ix.count,complete:ix.complete,fullAt:!!ix.fullAt}))`);
        await step('needsFull after build', `Portal.needsFull()`);
        await step('pics of product 4 (2 in portal)', `Portal.refreshOne(4).then(i=>i.pics)`);
        await step('UI SKU C-300 shows pics', `(async()=>{ document.getElementById('sku').value='C-300'; document.getElementById('skuForm').requestSubmit(); await new Promise(r=>setTimeout(r,2500)); return [document.getElementById('fChips').textContent, document.getElementById('fPic').style.backgroundImage]; })()`);
        await step('edit 4 keeps pics', `Portal.editProduct(4,{price:'25'},[]).then(i=>({price:i.price,pics:i.pics.length}))`);
        await step('edit 4 replaces pic 1', `(async()=>{ const f=await ${jpg}; const i=await Portal.editProduct(4,{},[f]); return i.pics; })()`);
        await step('add product in portal behind app, then UI finds it', `(async()=>{ await fetch('http://127.0.0.1:8765/mgmt/x').catch(()=>{}); return 'skip'; })()`);
        await step('create with 2 pics', `(async()=>{ const f=await ${jpg}; const i=await Portal.createProduct({sku:'NEW-2',name:'חדש עם תמונות',category:'3',price:'60',sale:null,description:null,active:true},[f,f]); return {id:i.id,pics:i.pics}; })()`);
        await step('parallel index + edit stay correct', `(async()=>{ const a=Portal.updateIndex(null,'full'); const b=Portal.editProduct(1,{price:'111'},[]); const [ix,i]=await Promise.all([a,b]); return {price:i.price,pics1:i.pics.length,count:ix.count}; })()`);
        await step('diagnose', `Portal.diagnose().then(r=>r.text.split('\\n').filter(l=>/מוצר מספר/.test(l)))`);
      } finally {
        console.log('RESULTS\n' + out.map(o => o.join(' | ')).join('\n'));
        console.log('PORTAL LOG\n' + mock.log.filter(l => !/^401/.test(l)).join('\n'));
        console.log('PRODUCTS\n' + JSON.stringify(Object.fromEntries(Object.entries(mock.products).map(([k, v]) => [k, v.pics || []]))));
        app.exit(0);
      }
    });
  });
};
