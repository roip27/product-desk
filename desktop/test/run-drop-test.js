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
      const thumbs = `[...document.querySelectorAll('#thumbs .thumb')].map(t=>t.innerText.replace(/\\s+/g,' ')+(t.querySelector('.st.on')?' [MAIN]':''))`;
      try {
        await step('version', `window.PD_WEB_VERSION`);
        await step('login', `Bridge.call('saveCreds',{creds:{gateUser:'gateuser',gatePass:'gatepw',formUser:'שלום',formPass:'סיסמה 1'}}).then(()=>Bridge.call('login'))`);
        await step('index', `(async()=>{ await Portal.init(); await Portal.updateIndex(null,'full'); document.getElementById('btnRecheck').click(); ${W(1500)}; return Portal.allProducts().length; })()`);
        await step('open new product', `(async()=>{ document.getElementById('btnNew').click(); ${W(800)}; return [document.getElementById('formTitle').textContent, document.getElementById('picHint').textContent]; })()`);
        await step('drop 3 files on the screen', `(async()=>{ const mk=${mk}; const dt=new DataTransfer(); dt.items.add(await mk('front.png','#e11d48')); dt.items.add(await mk('side.png','#2563eb')); dt.items.add(await mk('box.png','#16a34a'));
          const scr=document.getElementById('scrForm'); scr.dispatchEvent(new DragEvent('dragenter',{dataTransfer:dt,bubbles:true})); const over=scr.classList.contains('dropping');
          document.querySelector('#scrForm .formhead').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true})); ${W(3000)}; return [over, scr.classList.contains('dropping'), ${thumbs}]; })()`);
        await step('colors before', `(async()=>{ const out=[]; for (const d of document.querySelectorAll('#thumbs .img')) { const u=getComputedStyle(d).backgroundImage.slice(5,-2); const im=new Image(); im.src=u; await im.decode(); const c=document.createElement('canvas'); c.width=4;c.height=4; const g=c.getContext('2d'); g.drawImage(im,0,0,4,4); const p=g.getImageData(1,1,1,1).data; out.push(p[0]>150?'red':p[2]>150?'blue':p[1]>100?'green':'dark'); } return out; })()`);
        await step('make 3rd main', `(async()=>{ document.querySelectorAll('#thumbs button.st')[1].click(); ${W(600)}; return [${thumbs}, getComputedStyle(document.querySelector('#thumbs .img')).backgroundImage.slice(0,20)]; })()`);
        await step('colors after star', `(async()=>{ const out=[]; for (const d of document.querySelectorAll('#thumbs .img')) { const u=getComputedStyle(d).backgroundImage.slice(5,-2); const im=new Image(); im.src=u; await im.decode(); const c=document.createElement('canvas'); c.width=4;c.height=4; const g=c.getContext('2d'); g.drawImage(im,0,0,4,4); const p=g.getImageData(1,1,1,1).data; out.push(p[0]>150?'red':p[2]>150?'blue':p[1]>100?'green':'dark'); } return out; })()`);
        await step('drop a picture dragged from a web page (data address)', `(async()=>{ const c=document.createElement('canvas'); c.width=400;c.height=300; c.getContext('2d').fillRect(0,0,400,300); const u=c.toDataURL('image/png');
          const dt=new DataTransfer(); dt.setData('text/html','<img src="'+u+'">'); dt.setData('text/uri-list', u);
          document.getElementById('scrForm').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true})); ${W(2500)}; return ${thumbs}; })()`);
        await step('drop a picture that needs a sign-in', `(async()=>{ const dt=new DataTransfer(); dt.setData('text/html','<img src="http://127.0.0.1:8765/mgmt/needs-login.jpg">');
          document.getElementById('scrForm').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true})); ${W(2500)}; return [document.getElementById('toast').textContent, ${thumbs}.length]; })()`);
        await step('reopen new product', `(async()=>{ document.getElementById('btnBack').click(); ${W(300)}; document.getElementById('btnNew').click(); ${W(800)}; return document.querySelectorAll('#thumbs .thumb').length; })()`);
        await step('drop a zip of pictures', `(async()=>{ const mk=${mk}; const cfb=XLSX.CFB.utils.cfb_new(); for (const [n,c] of [['a-1.png','#e11d48'],['a-2.png','#2563eb']]) { const f=await mk(n,c); XLSX.CFB.utils.cfb_add(cfb,'/'+n,new Uint8Array(await f.arrayBuffer())); } XLSX.CFB.utils.cfb_add(cfb,'/readme.txt',new TextEncoder().encode('hi'));
          const z=XLSX.CFB.write(cfb,{fileType:'zip',type:'array'}); const f=new File([z],'attachments.zip',{type:'application/zip'}); const dt=new DataTransfer(); dt.items.add(f);
          document.getElementById('scrForm').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true})); ${W(3000)}; return ${thumbs}; })()`);
        await step('paste a copied picture', `(async()=>{ const mk=${mk}; const dt=new DataTransfer(); dt.items.add(await mk('image.png','#16a34a')); document.body.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true})); ${W(2500)}; return ${thumbs}; })()`);
        await step('drag from mail that needs a sign-in', `(async()=>{ const dt=new DataTransfer(); dt.setData('text/uri-list','http://127.0.0.1:8765/mgmt/mail-attachment'); document.getElementById('scrForm').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true})); ${W(2000)}; return document.getElementById('toast').textContent; })()`);
        await win.webContents.capturePage().then(img => fs.writeFileSync(path.join(__dirname, 'shot-form-drop.png'), img.toPNG()));
        await step('screen after save attempt', `(async()=>{ return 1; })()`);
        if (0) await step('save new product', `(async()=>{ document.getElementById('pSku').value='D-1'; document.getElementById('pSku').dispatchEvent(new Event('input')); document.getElementById('pSku').dispatchEvent(new Event('change')); document.getElementById('pSku').blur(); ${W(2500)};
          document.getElementById('pName').value='מוצר עם גרירה'; document.getElementById('pPrice').value='55'; document.getElementById('cats').querySelector('button').click(); ${W(300)};
          document.getElementById('prodForm').requestSubmit(); ${W(400)}; if(document.getElementById('dlgAsk').open) document.getElementById('askYes').click(); ${W(5000)}; return document.getElementById('toast').textContent; })()`);
      } finally {
        console.log('RESULTS\n' + out.map(o => o.join(' | ')).join('\n'));
        console.log('PORTAL LOG\n' + mock.log.filter(l => /^(create|picture)/.test(l)).join('\n'));
        app.exit(0);
      }
    });
  });
};
