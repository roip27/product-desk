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
        const b64 = fs.readFileSync(path.join(__dirname, 'sample.xlsx')).toString('base64');
        const W = ms => `await new Promise(r=>setTimeout(r,${ms}))`;
        const drop = (sel, filesJs) => `(async()=>{ const dt=new DataTransfer(); for (const x of ${filesJs}) dt.items.add(x); document.querySelector('${sel}').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true})); })()`;
        const mkjpg = n => `(async()=>{ const out=[]; for (const name of ${JSON.stringify(n)}) { const c=document.createElement('canvas'); c.width=2400;c.height=1800; const g=c.getContext('2d'); g.fillStyle='#'+Math.floor(Math.random()*16777215).toString(16).padStart(6,'0'); g.fillRect(0,0,2400,1800); for(let i=0;i<4000;i++){g.fillStyle='#'+Math.floor(Math.random()*16777215).toString(16).padStart(6,'0');g.fillRect(Math.random()*2400,Math.random()*1800,30,30);} const b=await new Promise(r=>c.toBlob(r,'image/png')); out.push(new File([b],name,{type:'image/png'})); } return out; })()`;
        await step('open bulk', `(async()=>{ document.getElementById('btnRecheck').click(); ${W(2000)}; document.getElementById('btnBulk').click(); ${W(1500)}; return document.getElementById('bkSub').textContent; })()`);
        await step('drop excel', `(async()=>{ const bin=atob('${b64}'); const u=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i); const f=new File([u],'מוצרים חדשים.xlsx'); await ${drop('#bkXlsDrop', '[f]')}; ${W(4000)}; return [document.getElementById('bkTableTitle').textContent, document.getElementById('bkCounts').textContent, [...document.querySelectorAll('#bkTable .bkrow:not(.head)')].map(r=>r.lastChild.textContent)]; })()`);
        await step('fix category', `(async()=>{ const s=document.querySelector('#bkTable select'); s.value=[...s.options].find(o=>o.text==='בובות').value; s.dispatchEvent(new Event('change')); ${W(2500)}; return [document.getElementById('bkCounts').textContent, document.getElementById('bkBarMsg').textContent]; })()`);
        await step('to pictures', `(async()=>{ document.getElementById('bkNext').click(); ${W(800)}; return document.querySelectorAll('#bkCards .bkcard').length; })()`);
        await step('drop 2 pics on first card', `(async()=>{ const fs=await ${mkjpg(['IMG_1.png','IMG_2.png'])}; await ${drop('#bkCards .bkzone', 'fs')}; ${W(4000)}; return [...document.querySelectorAll('#bkCards .bkcard')[0].querySelectorAll('.sz')].map(e=>e.textContent); })()`);
        await step('make 2nd main', `(async()=>{ document.querySelectorAll('#bkCards .bkcard')[0].querySelectorAll('.st')[1].click(); ${W(800)}; return [...document.querySelectorAll('#bkCards .bkcard')[0].querySelectorAll('.im')].map(e=>e.title); })()`);
        await step('global drop by SKU names', `(async()=>{ const fs=await ${mkjpg(['NEW-12-1.png','NEW-12-2.png','NEW-11.png','other.png'])}; await ${drop('#bk2', 'fs')}; ${W(6000)}; return [document.getElementById('toast').textContent, [...document.querySelectorAll('#bkCards .bkside')].map(e=>e.textContent)]; })()`);
        await step('draft survives reopen', `(async()=>{ document.getElementById('bkBack').click(); ${W(300)}; document.getElementById('btnBulk').click(); ${W(500)}; document.getElementById('askYes').click(); ${W(3000)}; return [document.getElementById('bkSub').textContent, [...document.querySelectorAll('#bkCards .bkside')].map(e=>e.textContent)]; })()`);
        await step('preview', `(async()=>{ document.getElementById('bkNext').click(); ${W(1000)}; return [document.querySelectorAll('#bkPreview .bkpv').length, [...document.querySelectorAll('#bkPreview .n')].map(e=>e.textContent), document.getElementById('bkNext').textContent]; })()`);
        await win.webContents.capturePage().then(img => fs.writeFileSync(path.join(__dirname,'shot-preview.png'), img.toPNG()));
        await step('publish all', `(async()=>{ document.getElementById('bkNext').click(); ${W(400)}; document.getElementById('askYes').click(); for(let i=0;i<60;i++){ ${W(1000)}; if(!/מפרסם/.test(document.getElementById('bkPubTitle').textContent)) break; } return [document.getElementById('bkPubTitle').textContent, [...document.querySelectorAll('#bkPubList .bkpub')].map(r=>r.textContent)]; })()`);
        await win.webContents.capturePage().then(img => fs.writeFileSync(path.join(__dirname,'shot-publish.png'), img.toPNG()));
      } finally {
        console.log('RESULTS\n' + out.map(o => o.join(' | ')).join('\n'));
        console.log('PORTAL LOG\n' + mock.log.filter(l => !/^401/.test(l)).join('\n'));
        console.log('PRODUCTS\n' + JSON.stringify(Object.fromEntries(Object.entries(mock.products).map(([k, v]) => [k, v.pics || []]))));
        app.exit(0);
      }
    });
  });
};
