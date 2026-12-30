// 候補から、1語の固有名詞（人名・地名など）を除く。KEEPN=回数 以上・KEEPW=作品数 以上なら残す
const fs = require('fs');
const { getTokenizer } = require(require('path').join(__dirname, '../../../test/harness'));
const KEEPN = +(process.env.KEEPN || 1e9), KEEPW = +(process.env.KEEPW || 1e9);
(async () => {
  const tk = await getTokenizer();
  const [inp, outp] = process.argv.slice(2);
  const out = []; let drop = 0;
  for (const l of fs.readFileSync(inp, 'utf8').split('\n')) {
    const x = l.split('\t'); if (x.length < 5) continue;
    const t = tk.tokenize(x[0]);
    if (t.length === 1 && t[0].pos_detail_1 === '固有名詞' && !(+x[3] >= KEEPN && +x[5] >= KEEPW)) { drop++; continue; }
    out.push(l);
  }
  fs.writeFileSync(outp, out.join('\n') + '\n');
  console.log(outp, out.length, 'dropped', drop);
})();
