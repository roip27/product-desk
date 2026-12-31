'use strict';
const { app } = require('electron');
const mock = require('./mock-portal');
module.exports = (win, handlers) => {
  mock.server.listen(8765, () => {
    win.webContents.once('did-finish-load', async () => {
      const run = js => win.webContents.executeJavaScript(js);
      const out = [];
      const step = async (name, js) => { try { const r = await run(js); out.push(['OK', name, JSON.stringify(r)]); return r; } catch (e) { out.push(['FAIL', name, String(e.message || e)]); } };
      try {
        await new Promise(r => setTimeout(r, 800));
        await step('ping', `Bridge.call('ping')`);
        await step('wrong gate', `Bridge.call('saveCreds',{creds:{gateUser:'x',gatePass:'y',formUser:'שלום',formPass:'סיסמה 1'}}).then(()=>Bridge.call('login'))`);
        await step('wrong form', `Bridge.call('saveCreds',{creds:{gateUser:'gateuser',gatePass:'gatepw',formUser:'שלום',formPass:'bad'}}).then(()=>Bridge.call('login'))`);
        await step('right login', `Bridge.call('saveCreds',{creds:{gateUser:'gateuser',gatePass:'gatepw',formUser:'שלום',formPass:'סיסמה 1'}}).then(()=>Bridge.call('login'))`);
        await step('credUsers', `Bridge.call('credUsers')`);
        await step('init+index', `Portal.init().then(()=>Portal.updateIndex(null,true)).then(ix=>Object.keys(ix.items))`);
        await step('find A-100', `Portal.findSku('a-100')`);
        await step('categories', `Portal.categories()`);
        await step('hide B? edit 1', `Portal.editProduct(1,{name:'בובה ורודה',price:'99',active:false,description:'שורה א\\nשורה ב'},[]).then(i=>({name:i.name,price:i.price,active:i.active,desc:i.descText}))`);
        await step('create with picture', `(async()=>{ const c=document.createElement('canvas'); c.width=1800;c.height=1200; const g=c.getContext('2d'); g.fillStyle='#f80'; g.fillRect(0,0,1800,1200); const b=await new Promise(r=>c.toBlob(r,'image/png')); const f=new File([b],'big.png',{type:'image/png'}); const s=await Images.shrink(f); const i=await Portal.createProduct({sku:'D-400',name:'רכבת עץ',category:'3',price:'120',sale:null,description:'רכבת יפה',active:true},[s]); return {id:i.id,sku:i.sku,name:i.name,pics:i.pics.length,shrunkKB:Math.round(s.size/1024)}; })()`);
        await step('delete 2', `Portal.deleteProduct(2).then(()=>Portal.findSku('B-200'))`);
        await step('logout cookies then auto re-login', `(async()=>{ await Bridge.call('saveCreds',{creds:{gateUser:'gateuser',gatePass:'gatepw',formUser:'שלום',formPass:'סיסמה 1'}}); const i=await Portal.refreshOne(4); return i.name; })()`);
        await step('blocked url', `Bridge.call('get',{url:'https://example.com/mgmt/'}).catch(e=>e.message)`);
        await step('ui screen', `[...document.querySelectorAll('.screen')].filter(s=>!s.classList.contains('off')).map(s=>s.id)`);
      } finally {
        console.log('RESULTS\n' + out.map(o => o.join(' | ')).join('\n'));
        console.log('PORTAL LOG\n' + mock.log.join('\n'));
        await win.webContents.capturePage().then(img => require('fs').writeFileSync('/home/claude/desk/test/shot.png', img.toPNG())).catch(()=>{});
        app.exit(0);
      }
    });
  });
};
