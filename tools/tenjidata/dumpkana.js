// 点字ファイルの本文を仮名に読み戻して1つのテキストに書く（書き方の数を数えるため）
// 使い方: node dumpkana.js out.txt files...
const fs = require('fs'), path = require('path');
const E = require(require('path').join(__dirname, '../../js/engine.js'));
global.TenjiEngine = E;
const F = require(require('path').join(__dirname, '../../js/formats.js'));
const [outp, ...files] = process.argv.slice(2);
(async () => {
  const out = fs.createWriteStream(outp);
  for (const f of files) {
    let res;
    try { const b = fs.readFileSync(f); res = await F.readFile(path.basename(f), b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), {}); } catch (e) { continue; }
    for (const r of (res && res.rows) || []) {
      if (r.pageLine || !r.cells) continue;
      const k = E.brailleToKana(r.cells); out.write((typeof k === 'string' ? k : k.kana) + '\n');
    }
  }
  out.end();
})();
