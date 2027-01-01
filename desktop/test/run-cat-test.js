'use strict';
const { app } = require('electron');
const http = require('http'); const fs = require('fs'); const path = require('path');
const mock = require('./mock-portal');
const web = http.createServer((req, res) => {
  const f = path.join(__dirname, '..', 'src', 'web', decodeURIComponent(new URL(req.url, 'http://x').pathname.replace(/^\/app\//, '')) || 'index.html');
  fs.readFile(f, (e, b) => { if (e) { res.writeHead(404); return res.end('nf'); } res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8' }); res.end(b); });
});
module.exports = (win) => {
  web.listen(8766); mock.server.listen(8765, () => {
    win.webContents.once('did-finish-load', async () => {
      await new Promise(r => setTimeout(r, 1500));
      const run = js => win.webContents.executeJavaScript(js);
      const out = []; const W = ms => `await new Promise(r=>setTimeout(r,${ms}))`;
      const step = async (name, js) => { try { const r = await Promise.race([run(js), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 20000))]); out.push(['OK', name, JSON.stringify(r)]); return r; } catch (e) { out.push(['FAIL', name, String(e.message || e)]); } };
      const mk = `async (name, color) => { const c=document.createElement('canvas'); c.width=1200;c.height=900; const g=c.getContext('2d'); g.fillStyle=color; g.fillRect(0,0,1200,900); const b=await new Promise(r=>c.toBlob(r,'image/png')); return new File([b],name,{type:'image/png'}); }`;
      const rows = `[...document.querySelectorAll('#tlBody .cerow')].map(r=>[...r.querySelectorAll('input.cein')].map(i=>i.value).join('/')+' | '+r.innerText.replace(/\\s+/g,' ').trim())`;
      const setIn = (sku, f, v) => `(()=>{ const r=[...document.querySelectorAll('#tlBody .cerow')].find(r=>r.innerText.includes('${sku}')); const i=r.querySelector('[data-f=${f}]'); i.value='${v}'; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); })()`;
      const sel = sku => `(()=>{ const r=[...document.querySelectorAll('#tlBody .cerow')].find(r=>r.innerText.includes('${sku}')); const c=r.querySelector('.cesel'); c.checked=true; c.dispatchEvent(new Event('change')); })()`;
      try {
        await step('version', `window.PD_WEB_VERSION`);
        await step('login', `Bridge.call('saveCreds',{creds:{gateUser:'gateuser',gatePass:'gatepw',formUser:'שלום',formPass:'סיסמה 1'}}).then(()=>Bridge.call('login'))`);
        await step('index', `(async()=>{ await Portal.init(); await Portal.updateIndex(null,'full'); document.getElementById('btnRecheck').click(); ${W(1500)}; return Portal.allProducts().length; })()`);
        await step('tools card', `[...document.querySelectorAll('.toolbtn b')].map(b=>b.textContent)`);
        await step('open category', `(async()=>{ document.getElementById('btnCatEdit').click(); ${W(800)}; const chips=[...document.querySelectorAll('#ceCats button')].map(b=>b.textContent); [...document.querySelectorAll('#ceCats button')].find(b=>b.dataset.t==='מים וכדורים').click(); ${W(500)}; return [chips, document.getElementById('tlSub').textContent, ${rows}]; })()`);
        await step('edit name and price, move Z-999', `(async()=>{ ${setIn('Z-999','name','סקוצ׳י רחב')}; ${W(100)}; ${setIn('Z-999','price','19')}; ${W(100)}; ${sel('Z-999')}; ${W(200)}; const m=document.getElementById('ceMove'); m.value='פאזלים'; m.dispatchEvent(new Event('change')); ${W(300)}; document.querySelector('.ceacts [data-a=none]').click(); ${W(200)}; return ${rows}; })()`);
        await step('C-300 +10% and paste a picture', `(async()=>{ ${sel('C-300')}; ${W(200)}; document.getElementById('cePct').value='10'; document.querySelector('.ceacts [data-a=pct]').click(); ${W(300)};
          const mk=${mk}; const r=[...document.querySelectorAll('#tlBody .cerow')].find(r=>r.innerText.includes('C-300')); r.dispatchEvent(new MouseEvent('mouseenter')); const dt=new DataTransfer(); dt.items.add(await mk('x.png','#16a34a')); document.body.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true})); ${W(2000)}; return [${rows}, document.getElementById('tlNext').textContent]; })()`);
        await step('bad sale blocks review', `(async()=>{ ${setIn('C-300','sale','40')}; ${W(200)}; document.getElementById('tlNext').click(); ${W(300)}; const t=document.getElementById('toast').textContent; ${setIn('C-300','sale','')}; ${W(200)}; return t; })()`);
        await step('review', `(async()=>{ document.getElementById('tlNext').click(); ${W(400)}; return [...document.querySelectorAll('.celist li')].map(l=>l.innerText.replace(/\\s+/g,' ')); })()`);
        await win.webContents.capturePage().then(img => fs.writeFileSync(path.join(__dirname, 'shot-cat-review.png'), img.toPNG()));
        await step('save', `(async()=>{ document.getElementById('tlNext').click(); ${W(300)}; document.getElementById('askYes').click(); for(let i=0;i<40;i++){ ${W(500)}; if(/הסתיים/.test(document.querySelector('#tlBody h3')?.textContent||'')) break; } return [document.querySelector('#tlBody h3').textContent, [...document.querySelectorAll('#tlBody .bkpub')].map(r=>r.innerText.replace(/\\s+/g,' '))]; })()`);
        out.push(['INFO', 'after save', JSON.stringify(Object.entries(mock.products).map(([id, p]) => [id, p.sku, p.name, p.price, p.cat, (p.pics || []).length]))]);
        await step('delete in פאזלים', `(async()=>{ document.getElementById('tlNext').click(); ${W(300)}; document.getElementById('btnCatEdit').click(); ${W(800)}; [...document.querySelectorAll('#ceCats button')].find(b=>b.dataset.t==='פאזלים').click(); ${W(500)}; const before=${rows};
          ${sel('B-200')}; ${W(200)}; document.querySelector('.ceacts [data-a=del]').click(); ${W(300)}; document.getElementById('askYes').click(); ${W(300)}; document.getElementById('tlNext').click(); ${W(300)};
          document.getElementById('tlNext').click(); ${W(300)}; document.getElementById('askYes').click(); ${W(400)}; const typed=document.getElementById('dlgType').open; document.getElementById('typeIn').value='מחיקה'; document.getElementById('typeIn').dispatchEvent(new Event('input')); document.getElementById('typeOk').click();
          for(let i=0;i<40;i++){ ${W(500)}; if(/הסתיים/.test(document.querySelector('#tlBody h3')?.textContent||'')) break; } return [before, typed, document.querySelector('#tlBody h3').textContent]; })()`);
        out.push(['INFO', 'after delete', JSON.stringify(Object.keys(mock.products))]);
        await step('recent', `(async()=>{ document.getElementById('tlNext').click(); ${W(300)}; return [...document.querySelectorAll('#recent li')].slice(0,5).map(l=>l.textContent); })()`);
      } finally {
        console.log('RESULTS\n' + out.map(o => o.join(' | ')).join('\n'));
        console.log('PORTAL LOG\n' + mock.log.filter(l => /^(create|edit|delete|picture)/.test(l)).join('\n'));
        app.exit(0);
      }
    });
  });
};
