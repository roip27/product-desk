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
      const out = []; const W = ms => `await new Promise(r=>setTimeout(r,${ms}))`;
      const step = async (name, js) => { try { const r = await run(js); out.push(['OK', name, JSON.stringify(r)]); return r; } catch (e) { out.push(['FAIL', name, String(e.message || e)]); } };
      const shot = n => win.webContents.capturePage().then(img => fs.writeFileSync(path.join(__dirname, n), img.toPNG()));
      const rows = `[...document.querySelectorAll('#tlBody .bkrow:not(.head)')].map(r=>r.innerText.replace(/\\s+/g,' '))`;
      try {
        await step('version', `window.PD_WEB_VERSION`);
        await step('login', `Bridge.call('saveCreds',{creds:{gateUser:'gateuser',gatePass:'gatepw',formUser:'שלום',formPass:'סיסמה 1'}}).then(()=>Bridge.call('login'))`);
        await step('index', `(async()=>{ await Portal.init(); await Portal.updateIndex(null,'full'); document.getElementById('btnRecheck').click(); ${W(1500)}; return Portal.allProducts().length; })()`);
        await step('export choose', `(async()=>{ XLSX.writeFile=(wb,n)=>{ window._x={n, b64: XLSX.write(wb,{type:'base64',bookType:'xlsx'}), af: wb.Sheets['מוצרים']['!autofilter'], rows: XLSX.utils.sheet_to_json(wb.Sheets['מוצרים'],{header:1})}; }; document.getElementById('btnExport').click(); ${W(800)};
          const s0=document.getElementById('tlSub').textContent; [...document.querySelectorAll('#exCats button')].find(b=>b.dataset.c==='מים וכדורים').click(); ${W(200)}; document.querySelector('#exShown [data-s=on]').click(); ${W(200)};
          const s1=document.getElementById('tlSub').textContent, btn=document.getElementById('tlNext').textContent; document.getElementById('tlNext').click(); ${W(300)}; return [s0, s1, btn, window._x.n, window._x.af, window._x.rows]; })()`);
        await run(`window._x.b64`).then(b => fs.writeFileSync(path.join(__dirname, 'export-test.xlsx'), Buffer.from(b, 'base64'))).catch(() => {});
        await shot('shot-export.png');
        await step('export only unfinished', `(async()=>{ document.querySelector('#exCats [data-c=""]').click(); document.querySelector('#exShown [data-s=all]').click(); document.querySelector('#exUnf [data-u=only]').click(); ${W(200)}; const sub=document.getElementById('tlSub').textContent; document.getElementById('tlNext').click(); ${W(300)}; document.querySelector('#exUnf [data-u=out]').click(); ${W(100)}; return [sub, window._x.n, window._x.rows.map(r=>r.slice(0,2).join('|')+'|'+r[8])]; })()`);
        await step('export all', `(async()=>{ document.querySelector('#exCats [data-c=""]').click(); document.querySelector('#exShown [data-s=all]').click(); ${W(200)}; document.getElementById('tlNext').click(); ${W(300)}; return [window._x.n, window._x.rows.map(r=>r.slice(0,4).join('|'))]; })()`);
        await step('missing', `(async()=>{ document.getElementById('btnMissing').click(); for(let i=0;i<40;i++){ ${W(500)}; if(document.querySelector('#tlBody .chips')) break; } return [document.getElementById('tlSub').textContent, [...document.querySelectorAll('#tlBody .chips button')].map(b=>b.textContent), ${rows}]; })()`);
        await shot('shot-missing.png');
        await step('missing unfinished', `(async()=>{ document.querySelector('#tlBody .chips [data-f=unf]').click(); ${W(300)}; const r=${rows}; document.querySelector('#tlBody .chips [data-f=all]').click(); ${W(200)}; return r; })()`);
        await step('missing filter no pic', `(async()=>{ document.querySelector('#tlBody .chips [data-f=pic]').click(); ${W(300)}; return ${rows}; })()`);
        await step('prices pct preview', `(async()=>{ document.getElementById('btnPrices').click(); ${W(600)}; document.querySelector('#tlBody .tabs [data-m=pct]').click(); ${W(200)}; document.getElementById('prPctVal').value='10'; document.getElementById('tlNext').click(); ${W(500)}; return [document.getElementById('tlSub').textContent, document.getElementById('tlNext').textContent, ${rows}]; })()`);
        await shot('shot-prices.png');
        await step('prices pct publish', `(async()=>{ document.getElementById('tlNext').click(); ${W(400)}; const q=document.getElementById('askText').textContent; document.getElementById('askYes').click(); for(let i=0;i<60;i++){ ${W(500)}; if(/הסתיים/.test(document.querySelector('#tlBody h3')?.textContent||'')) break; } return [q, document.querySelector('#tlBody h3').textContent, ${rows}]; })()`);
        out.push(['INFO', 'prices after pct', JSON.stringify(Object.values(mock.products).map(p => [p.sku, p.price, p.sale]))]);
        await step('prices excel preview', `(async()=>{ document.getElementById('tlNext').click(); ${W(300)}; document.getElementById('btnPrices').click(); ${W(600)}; document.querySelector('#tlBody .tabs [data-m=xls]').click(); ${W(200)};
          const ws=XLSX.utils.aoa_to_sheet([['מק"ט','מחיר לצרכן','מחיר מבצע'],['A-100','100','90'],['B-200','50',''],['X-1','10',''],['C-300','30','25'],['Z-999','abc','']]); const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,ws,'a');
          const buf=XLSX.write(wb,{type:'array',bookType:'xlsx'}); const f=new File([buf],'מחירים.xlsx'); const dt=new DataTransfer(); dt.items.add(f); document.getElementById('prDrop').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true})); ${W(1200)};
          const map=[...document.querySelectorAll('#prMap select')].map(s=>s.options[s.selectedIndex].text); document.getElementById('tlNext').click(); ${W(500)}; return [map, document.getElementById('tlNext').textContent, ${rows}]; })()`);
        mock.products[1].price = '95'; // someone changed it in the portal after the preview
        await step('prices excel publish', `(async()=>{ document.getElementById('tlNext').click(); ${W(400)}; document.getElementById('askYes').click(); for(let i=0;i<60;i++){ ${W(500)}; if(/הסתיים/.test(document.querySelector('#tlBody h3')?.textContent||'')) break; } return [document.querySelector('#tlBody h3').textContent, ${rows}, document.getElementById('tlPrev').textContent]; })()`);
        await shot('shot-prices-done.png');
        out.push(['INFO', 'prices after excel', JSON.stringify(Object.values(mock.products).map(p => [p.sku, p.price, p.sale]))]);
        await step('recent', `(async()=>{ document.getElementById('tlNext').click(); ${W(300)}; return [...document.querySelectorAll('#recent li')].slice(0,6).map(l=>l.textContent); })()`);
      } finally {
        console.log('RESULTS\n' + out.map(o => o.join(' | ')).join('\n'));
        console.log('PORTAL LOG\n' + mock.log.filter(l => /^(edit|create|delete)/.test(l)).join('\n'));
        app.exit(0);
      }
    });
  });
};
