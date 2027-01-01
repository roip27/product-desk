const fs = require('fs');
const XLSX = require('/home/claude/desk/node_modules/xlsx'); global.XLSX = XLSX;
global.PD = { busy() {}, toast(t) { console.log('toast', t); }, errText: String, cats: async () => [{ text: 'בובות' }, { text: 'פאזלים' }, { text: 'מים וכדורים' }] };
let blob = null;
global.URL.createObjectURL = b => { blob = b; return 'x'; };
global.URL.revokeObjectURL = () => {};
global.document = { createElement: () => ({ click() {} }), body: { appendChild() {}, removeChild() {} } };
eval(fs.readFileSync('/home/claude/desk/tpl-snippet.js', 'utf8'));
makeTemplate().then(async () => { fs.writeFileSync('/home/claude/desk/test/tpl.xlsx', Buffer.from(await blob.arrayBuffer())); console.log('written'); });
