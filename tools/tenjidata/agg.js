// 比べた結果（*.a.json）をまとめ、違いの種類ごとに多い順に出す
// 使い方: node agg.js 出力.json パターン...（例: out/nihontenji4*.a.json）
const fs = require('fs');
const E = require(require('path').join(__dirname, '../../js/engine.js'));
const [outp, ...files] = process.argv.slice(2);
const bk = c => { const r = E.brailleToKana(c); return typeof r === 'string' ? r : (r.kana || ''); };
const cnt = new Map(); let tot = { ours: 0, ref: 0, equal: 0 };
for (const f of files) {
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  tot.ours += d.ours; tot.ref += d.ref; tot.equal += d.equal;
  for (const x of d.diffs) {
    const a = x.a, b = x.b;
    const A = a.replace(/ /g, ''), B = b.replace(/ /g, '');
    let kind;
    if (A === B) kind = 'space';
    else if (/[⠼]/.test(a + b) && (a.replace(/[^⠼]/g, '') !== b.replace(/[^⠼]/g, '') || /⠼/.test(a + b))) kind = 'number';
    else if (/[⠰⠦⠴⠠]/.test(a + b) && /[⠦⠠]/.test(a + b)) kind = 'alpha';
    else kind = 'other';
    const key = kind + '\t' + bk(a.replace(/ /g, '⠀')) + '\t' + bk(b.replace(/ /g, '⠀'));
    const e = cnt.get(key) || { n: 0, docs: new Set(), ex: x.text, a, b };
    e.n++; e.docs.add(d.name); cnt.set(key, e);
  }
}
const rows = [...cnt].map(([k, e]) => { const [kind, ka, kb] = k.split('\t'); return { kind, ka, kb, n: e.n, docs: e.docs.size, ex: e.ex, a: e.a, b: e.b }; }).sort((x, y) => y.n - x.n);
fs.writeFileSync(outp, JSON.stringify({ tot, rows }, null, 0));
console.log('ref words', tot.ref, 'equal', tot.equal, (tot.equal / tot.ref * 100).toFixed(1) + '%', 'diff kinds', rows.length);
const byKind = {};
for (const r of rows) (byKind[r.kind] = byKind[r.kind] || []).push(r);
for (const [k, rs] of Object.entries(byKind)) console.log(k, rs.length, 'pairs', rs.reduce((s, r) => s + r.n, 0), 'cases');
