const fs = require('fs');
const H = require('/home/claude/tenji-editor/test/harness');
const D = require('/home/claude/tenji-editor/js/word-modern.js');
(async () => {
  const tk = await H.getTokenizer();
  const bad = [];
  for (const l of D.split('\n')) {
    const [k, r, f] = l.split('\t');
    const m = /^(.+?)(し|さ|せ|す|しろ|すれ|せよ)$/.exec(k);
    if (!m) continue;
    const t = tk.tokenize(m[1]);
    if (t.length !== 1 || t[0].pos !== '名詞' || !/サ変接続/.test(t[0].pos_detail_1)) continue;
    // 名詞の読みが表の読みの頭と同じなら問題ない（引渡し ヒキワタシ）
    const nr = (t[0].reading || '').replace(/ウ/g, 'ー');
    if (r.replace(/ウ/g, 'ー').startsWith(nr)) continue;
    bad.push(k + '\t' + r + '\t' + m[1] + '/' + t[0].reading);
  }
  fs.writeFileSync('/tmp/wm_bad2.tsv', bad.join('\n') + '\n');
  console.log(bad.length); console.log(bad.join('\n'));
})();
