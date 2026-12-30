// 候補の表（cmpwords3.js の出力）から読みのパックを作る：node mklit2.js 候補.tsv 出力.tsv.gz
const fs = require('fs'), zlib = require('zlib');
const { getTokenizer } = require(require('path').join(__dirname, '../../../test/harness'));
(async () => {
  const tk = await getTokenizer();
  const [inp, outp] = process.argv.slice(2);
  const rows = [];
  for (const l of fs.readFileSync(inp, 'utf8').split('\n')) {
    const x = l.split('\t'); if (x.length < 5) continue;
    const [surf, top, ours] = x; const tn = +x[3];
    const t = tk.tokenize(surf);
    const kind = t.length === 1 ? (t[0].word_type === 'KNOWN' ? 's' : 'u') : 'm';
    const pos = t.some(y => y.pos_detail_2 === '人名') && t.every(y => y.pos === '名詞') ? 'P' : 'N';
    rows.push([surf, top, '', pos, ours, kind, 5 + Math.min(tn, 10)]);
  }
  rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const head = '# ja-literary：国立国会図書館「振り仮名注釈コーパス」（青空文庫）で、9割以上が同じ読みで3回以上出てくる語のうち、エディタの読みと違うもの\n';
  fs.writeFileSync(outp, zlib.gzipSync(head + rows.map(r => r.join('\t')).join('\n') + '\n', { level: 9 }));
  console.log(outp, rows.length);
})();
