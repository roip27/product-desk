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
      const rows = `[...document.querySelectorAll('#ceBody .celrow[data-id]')].map(r=>r.innerText.replace(/\\s+/g,' ').trim()+' pics='+r.querySelectorAll('.cethumb:not(.wait)').length)`;
      const bar = `document.getElementById('ceBar').innerText.replace(/\\s+/g,' ')`;
      const pick = sku => `[...document.querySelectorAll('#ceBody .celrow[data-id]')].find(r=>r.innerText.includes('${sku}')).click()`;
      const card = sku => `[...document.querySelectorAll('#ceBody .cecard')].find(c=>c.innerText.includes('${sku}'))`;
      const setIn = (sku, f, v) => `(()=>{ const i=${card(sku)}.querySelector('[data-f=${f}]'); i.value='${v}'; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); })()`;
      try {
        await step('version', `window.PD_WEB_VERSION`);
        await step('act like program 1.2 (no picture reading)', `(()=>{ const orig=Bridge.call; Bridge.call=(t,p)=> t==='picture'?Promise.reject(new Error('not-allowed')):orig.call(Bridge,t,p); return true; })()`);
        await step('login', `Bridge.call('saveCreds',{creds:{gateUser:'gateuser',gatePass:'gatepw',formUser:'שלום',formPass:'סיסמה 1'}}).then(()=>Bridge.call('login'))`);
        await step('index', `(async()=>{ await Portal.init(); await Portal.updateIndex(null,'full'); document.getElementById('btnRecheck').click(); ${W(1500)}; return Portal.allProducts().length; })()`);
        await step('open and pick category', `(async()=>{ document.getElementById('btnCatEdit').click(); ${W(800)}; [...document.querySelectorAll('.cecats button')].find(b=>b.dataset.c==='מים וכדורים').click(); ${W(4000)}; return [document.getElementById('ceSub').textContent, [...document.querySelectorAll('.cechip')].map(b=>b.textContent), ${rows}, document.getElementById('cePicNote').textContent]; })()`);
        await win.webContents.capturePage().then(img => fs.writeFileSync(path.join(__dirname, 'shot-cat-list.png'), img.toPNG()));
        await step('choose one, quick hide goes to review', `(async()=>{ ${pick('Z-999')}; ${W(200)}; const b=${bar}; document.querySelector('#ceBar [data-q=hide]').click(); ${W(300)}; const li=[...document.querySelectorAll('.celist li')].map(l=>l.innerText.replace(/\\s+/g,' ')); document.getElementById('ceRevBack').click(); ${W(300)}; return [b, li]; })()`);
        await step('percent popover', `(async()=>{ ${pick('Z-999')}; ${W(100)}; ${pick('C-300')}; ${W(100)}; ${pick('Z-999')}; ${W(100)}; document.querySelector('#ceBar [data-pop=popPct]').click(); ${W(200)}; const open=!document.getElementById('popPct').classList.contains('off'); document.body.click(); ${W(100)}; return [open, ${bar}]; })()`);
        await step('list: picture strip opens the viewer, row stays unchosen', `(async()=>{ const row=[...document.querySelectorAll('#ceBody .celrow[data-id]')].find(r=>r.innerText.includes('C-300')); const was=row.classList.contains('on'); row.querySelector('.cestrip').click(); ${W(300)}; const open=document.getElementById('dlgPic').open, c1=document.getElementById('pvCount').textContent, s1=document.getElementById('pvImg').src.split('/').pop(); document.getElementById('pvNext').click(); const s2=document.getElementById('pvImg').src.split('/').pop(); document.getElementById('pvClose').click(); ${W(100)}; const row2=[...document.querySelectorAll('#ceBody .celrow[data-id]')].find(r=>r.innerText.includes('C-300')); return [open,c1,s1,s2,was===row2.classList.contains('on'), document.getElementById('dlgPic').open]; })()`);
        await win.webContents.capturePage().then(img => fs.writeFileSync(path.join(__dirname, 'shot-cat-list.png'), img.toPNG()));
        await step('edit 2 products', `(async()=>{ document.getElementById('ceGoEdit').click(); ${W(500)}; return [document.getElementById('ceSub').textContent, [...document.querySelectorAll('.cecard')].map(c=>c.querySelectorAll('.ceslot').length+' pics, '+c.querySelector('.cesku').textContent)]; })()`);
        await step('card: picture click opens the viewer', `(async()=>{ ${card('C-300')}.querySelectorAll('.ceimg')[1].click(); ${W(300)}; const r=[document.getElementById('dlgPic').open, document.getElementById('pvCount').textContent]; document.getElementById('pvClose').click(); return r; })()`);
        await step('viewer shot', `(async()=>{ ${card('C-300')}.querySelectorAll('.ceimg')[0].click(); ${W(400)}; return 1; })()`);
        await win.webContents.capturePage().then(img => fs.writeFileSync(path.join(__dirname, 'shot-viewer.png'), img.toPNG()));
        await step('viewer close', `(async()=>{ document.getElementById('pvClose').click(); return document.getElementById('dlgPic').open; })()`);
        await step('store blocks reading: download offers to open in Chrome', `(async()=>{ const opened=[]; const wo=window.open; window.open=u=>opened.push(u.split('/').pop()); ${card('C-300')}.querySelector('[data-dl]').click(); ${W(800)}; const q=document.getElementById('askText').textContent; document.getElementById('askYes').click(); ${W(200)}; window.open=wo; return [q, opened]; })()`);
        await step('store blocks reading: star offers the Chrome way', `(async()=>{ const opened=[]; const wo=window.open; window.open=u=>opened.push(u.split('/').pop()); ${card('C-300')}.querySelectorAll('.ceslot')[1].querySelector('.cepb.star').click(); ${W(800)}; const q=document.getElementById('askText').textContent; document.getElementById('askNo').click(); ${W(200)}; window.open=wo; return [q.slice(0,60), opened, [...${card('C-300')}.querySelectorAll('.ceslot .ceimg')].map(d=>d.style.backgroundImage.includes('blob:')?'blob':'site')]; })()`);
        mock.state.cors = true; out.push(['INFO', 'store now allows reading pictures', '']);
        await step('download the pictures as one zip', `(async()=>{ let got=null; const o=PD.download; PD.download=(b,n)=>{ got={b,n}; }; ${card('C-300')}.querySelector('[data-dl]').click(); for(let i=0;i<20&&!got;i++) ${W(200)}; PD.download=o; const z=XLSX.CFB.read(new Uint8Array(await got.b.arrayBuffer()),{type:'array'}); return [got.n, z.FullPaths.filter(n=>!n.endsWith('/')), got.b.size]; })()`);
        await step('star on the 2nd site picture makes it main', `(async()=>{ ${setIn('C-300','name','כדור ים גדול')}; ${W(100)}; ${setIn('C-300','sale','18')}; ${W(100)};
          ${card('C-300')}.querySelectorAll('.ceslot')[1].querySelector('.cepb.star').click(); for(let i=0;i<20;i++){ ${W(200)}; if(${card('C-300')}.querySelector('.ceslot.big .ceimg').style.backgroundImage.includes('blob:')) break; }
          return [[...${card('C-300')}.querySelectorAll('.ceslot')].map(s=>s.innerText.replace(/\\s+/g,' ')+' '+(s.querySelector('.ceimg').style.backgroundImage.includes('blob:')?'blob':'site')), ${card('C-300')}.querySelector('.cetop').innerText.replace(/\\s+/g,' ')]; })()`);
        await step('star again puts them back (no change left)', `(async()=>{ ${card('C-300')}.querySelectorAll('.ceslot')[1].querySelector('.cepb.star').click(); for(let i=0;i<10;i++) ${W(200)}; const a=[...${card('C-300')}.querySelectorAll('.ceslot')].map(s=>s.querySelector('.ceimg').style.backgroundImage.includes('blob:')?'blob':'site'); ${card('C-300')}.querySelectorAll('.ceslot')[1].querySelector('.cepb.star').click(); for(let i=0;i<10;i++) ${W(200)}; return a; })()`);
        await step('paste a new picture and make it main', `(async()=>{ const mk=${mk}; ${card('C-300')}.dispatchEvent(new MouseEvent('mouseenter')); const dt=new DataTransfer(); dt.items.add(await mk('n.png','#16a34a')); document.body.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true})); ${W(2000)};
          const slots=[...${card('C-300')}.querySelectorAll('.ceslot')]; slots[2].querySelector('.cepb.star').click(); for(let i=0;i<10;i++) ${W(200)};
          return [[...${card('C-300')}.querySelectorAll('.ceslot')].map(s=>s.innerText.replace(/\\s+/g,' ')), ${bar}]; })()`);
        await step('mark Z-999 for deletion', `(async()=>{ ${card('Z-999')}.querySelector('[data-del]').click(); ${W(200)}; return [${card('Z-999')}.className, ${bar}]; })()`);
        await win.webContents.capturePage().then(img => fs.writeFileSync(path.join(__dirname, 'shot-cat-edit.png'), img.toPNG()));
        await step('review', `(async()=>{ document.getElementById('ceSave').click(); ${W(400)}; return [...document.querySelectorAll('.celist li')].map(l=>l.innerText.replace(/\\s+/g,' ')); })()`);
        await step('save with typed confirmation', `(async()=>{ document.getElementById('ceGo').click(); ${W(300)}; document.getElementById('askYes').click(); ${W(400)}; const typed=document.getElementById('dlgType').open; document.getElementById('typeIn').value='מחיקה'; document.getElementById('typeIn').dispatchEvent(new Event('input')); document.getElementById('typeOk').click();
          for(let i=0;i<40;i++){ ${W(500)}; if(/הסתיים/.test(document.querySelector('#ceBody h3')?.textContent||'')) break; } return [typed, document.querySelector('#ceBody h3').textContent, [...document.querySelectorAll('#ceBody .bkpub')].map(r=>r.innerText.replace(/\\s+/g,' ')), ${bar}]; })()`);
        out.push(['INFO', 'after save', JSON.stringify(Object.entries(mock.products).map(([id, p]) => [id, p.sku, p.name, p.price, p.sale, p.active, (p.pics || []).filter(Boolean)]))]);
        await step('back to list', `(async()=>{ document.getElementById('ceDone').click(); ${W(3000)}; return ${rows}; })()`);
      } finally {
        console.log('RESULTS\n' + out.map(o => o.join(' | ')).join('\n'));
        console.log('PORTAL LOG\n' + mock.log.filter(l => /^(create|edit|delete|picture|temp)/.test(l)).join('\n'));
        app.exit(0);
      }
    });
  });
};
