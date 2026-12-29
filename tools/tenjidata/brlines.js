// 点字ファイルの本文の行（ページ行・飾りの線を除く）を JSON Lines で書く
// 使い方: node brlines.js file.bes out.jsonl
const fs = require('fs'), path = require('path');
const E = require(require('path').join(__dirname, '../../js/engine.js'));
global.TenjiEngine = E;
const F = require(require('path').join(__dirname, '../../js/formats.js'));
(async () => {
  const [f, outp] = process.argv.slice(2);
  const b = fs.readFileSync(f);
  const res = await F.readFile(path.basename(f), b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), {});
  const out = [];
  for (const r of res.rows) {
    if (r.pageLine || !r.cells) continue;
    const c = r.cells.replace(/⠀+$/, '');
    if (!c.replace(/⠀/g, '')) continue;
    if (/^⠀*([⠿⠛⠶⠒⠤⠉⠒⠭⠐⠂])\1{6,}/.test(c) && new Set(c.replace(/⠀/g, '')).size <= 3) continue; // 飾りの線
    const ind = (/^⠀*/.exec(c) || [''])[0].length;
    out.push(JSON.stringify({ ind, cells: c.replace(/^⠀+/, '') }));
  }
  fs.writeFileSync(outp, out.join('\n') + '\n');
})().catch(e => { console.error(f, e.message); process.exit(1); });
