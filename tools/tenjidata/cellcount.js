// 点字ファイルの本文の点字そのものから、書き方の形を数える
const fs = require('fs'), path = require('path');
const E = require(require('path').join(__dirname, '../../js/engine.js'));
global.TenjiEngine = E;
const F = require(require('path').join(__dirname, '../../js/formats.js'));
const files = process.argv.slice(2);
(async () => {
  const pats = {
    '語⠂⠂⠂(点線の前を続ける)': /[^⠀⠂⠤⠦⠴⠶⠐⠰]⠂⠂⠂/g, '語 ⠂⠂⠂(点線の前をあける)': /[^⠀⠂]⠀⠂⠂⠂/g,
    '⠂⠂⠂語(点線のあとを続ける)': /⠂⠂⠂[⠁-⠿&&[^⠂⠲⠤⠴⠀]]/g, '⠂⠂⠂ 語': /⠂⠂⠂⠀[^⠀]/g,
    '点線3マス': /(?<![⠂])⠂⠂⠂(?![⠂])/g, '点線6マス': /(?<![⠂])⠂⠂⠂⠂⠂⠂(?![⠂])/g, '点線4-5マス': /(?<![⠂])⠂{4,5}(?![⠂])/g,
    '数字⠼数字(二三度)': /⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]/g, '数字⠠⠼数字(2、3)': /⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]⠠⠼/g, '数字⠠ ⠼(2、 3)': /⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]⠠⠀⠼/g, '数字⠐⠼(2・3)': /⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]⠐⠼/g,
    '1ポン': /⠼⠁⠠⠮⠴/g, '1ホン': /⠼⠁⠮⠴/g, '30プン': /⠼⠉⠚⠠⠭⠴/g, '30フン': /⠼⠉⠚⠭⠴/g, '3ボン': /⠼⠉⠐⠮⠴/g,
    '⠒⠒ ト(棒線のあとをあける)': /⠒⠒⠀[^⠀⠒]/g, '⠒⠒語(棒線のあとを続ける)': /⠒⠒[^⠀⠒⠲⠰⠤⠴⠶]/g, '語 ⠒⠒': /[^⠀⠒⠤⠦⠶]⠀⠒⠒/g, '語⠒⠒': /[^⠀⠒⠤⠦⠶]⠒⠒/g,
  };
  const cnt = {}; for (const k in pats) cnt[k] = 0;
  for (const f of files) {
    let res;
    try { const b = fs.readFileSync(f); res = await F.readFile(path.basename(f), b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), {}); } catch (e) { continue; }
    for (const r of (res && res.rows) || []) {
      if (r.pageLine || !r.cells) continue;
      for (const [k, re] of Object.entries(pats)) { const m = r.cells.match(re); if (m) cnt[k] += m.length; }
    }
  }
  console.log(cnt);
})();
