'use strict';
const { app } = require('electron');
const http = require('http'); const fs = require('fs'); const path = require('path'); const { execFileSync } = require('child_process');
const mock = require('./mock-portal');
const web = http.createServer((req, res) => {
  const f = path.join(__dirname, '..', 'src', 'web', decodeURIComponent(new URL(req.url, 'http://x').pathname.replace(/^\/app\//, '')) || 'index.html');
  fs.readFile(f, (e, b) => { if (e) { res.writeHead(404); return res.end('nf'); } res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8' }); res.end(b); });
});
const DL = path.join(__dirname, 'downloaded-template.xlsx');
module.exports = (win) => {
  win.webContents.session.on('will-download', (e, item) => item.setSavePath(DL));
  web.listen(8766); mock.server.listen(8765, () => {
    win.webContents.once('did-finish-load', async () => {
      await new Promise(r => setTimeout(r, 1500));
      const run = js => win.webContents.executeJavaScript(js);
      const out = []; const W = ms => `await new Promise(r=>setTimeout(r,${ms}))`;
      const step = async (name, js) => { try { const r = await run(js); out.push(['OK', name, JSON.stringify(r)]); return r; } catch (e) { out.push(['FAIL', name, String(e.message || e)]); } };
      try {
        await step('version', `window.PD_WEB_VERSION`);
        await step('login', `Bridge.call('saveCreds',{creds:{gateUser:'gateuser',gatePass:'gatepw',formUser:'שלום',formPass:'סיסמה 1'}}).then(()=>Bridge.call('login'))`);
        await step('index', `(async()=>{ await Portal.init(); await Portal.updateIndex(null,'full'); document.getElementById('btnRecheck').click(); ${W(1500)}; return Portal.allProducts().length; })()`);
        await step('template from home', `(async()=>{ document.getElementById('btnTemplate').click(); ${W(2500)}; return document.getElementById('toast').textContent; })()`);
        out.push(['INFO', 'downloaded', String(fs.existsSync(DL) && fs.statSync(DL).size)]);
        // Fill two products the way Excel would, keeping the file's dropdowns.
        const filled = path.join(__dirname, 'filled-template.xlsx');
        execFileSync('python3', ['-c', `import openpyxl,sys
wb=openpyxl.load_workbook(sys.argv[1]); ws=wb['מוצרים']
ws.append(['T-1','רכבת עץ',120,99,'מים וכדורים'])
ws.append(['T-2','בובת בד',60,None,'בובות'])
wb.save(sys.argv[2])`, DL, filled]);
        const b64 = fs.readFileSync(filled).toString('base64');
        await step('bulk reads filled template', `(async()=>{ document.getElementById('btnBulk').click(); ${W(800)}; if(!document.getElementById('dlgAsk').open===false) document.getElementById('askNo').click();
          const bin=atob('${b64}'); const u=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i); const f=new File([u],'תבנית מוצרים חדשים.xlsx');
          const dt=new DataTransfer(); dt.items.add(f); document.getElementById('bkXlsDrop').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true})); ${W(3000)};
          return [document.getElementById('bkCounts').textContent, [...document.querySelectorAll('#bkTable .bkrow:not(.head)')].map(r=>r.innerText.replace(/\\s+/g,' '))]; })()`);
      } finally {
        console.log('RESULTS\n' + out.map(o => o.join(' | ')).join('\n'));
        app.exit(0);
      }
    });
  });
};
