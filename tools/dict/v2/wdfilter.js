// wd_cands.tsv を絞る：部分だけのかな・数字・英字・の の有無・1語の普通の語などを除く
const fs = require('fs');
const N = s => s.replace(/[ 　・＝=]/g, '').replace(/([オコゴソゾトドノホボポモヨロヲョォウクグスズツヅヌフブプムユルュゥヴ])ウ/g, '$1ー').replace(/([オコゴソゾトドノホボポモヨロヲョォ])オ/g, '$1ー').replace(/ヅ/g, 'ズ').replace(/ヂ/g, 'ジ');
const stat = {}; const inc = k => stat[k] = (stat[k] || 0) + 1;
const out = [];
for (const l of fs.readFileSync('wd_cands.tsv', 'utf8').split('\n')) {
  const x = l.split('\t'); if (x.length < 7) continue;
  const [lab, rd, cat, alts, kind, tot, ours] = x;
  if (/[A-Za-zＡ-Ｚａ-ｚ0-9０-９]/.test(lab)) { inc('latin/digit label'); continue; }
  if (/[0-9]/.test(ours) && cat !== 'P') { inc('digits in ours'); continue; }
  const a = N(rd), b = N(ours.replace(/[0-9]+/g, ''));
  if (!/[0-9]/.test(ours)) {
    const ratio = a.length / Math.max(1, b.length);
    if (ratio < 0.75 || ratio > 1.34) { inc('length ratio'); continue; }
  }
  if (a.replace(/ノ/g, '') === b.replace(/ノ/g, '')) { inc('no-diff'); continue; }
  if (kind === 's' && !(cat === 'L' && +tot >= 2)) { inc('single ' + cat); continue; }
  // 町・村の読み（チョウ／マチ、ソン／ムラ）だけが違う地名は、項目が1つなら除く（同じ名前で読みが土地ごとに違う）
  if (cat === 'L' && +tot < 2) {
    const sfx = [['チョー', 'マチ'], ['ソン', 'ムラ'], ['マチ', 'チョー'], ['ムラ', 'ソン']];
    if (sfx.some(([p, q]) => a.endsWith(p) && b.endsWith(q) && a.slice(0, -p.length) === b.slice(0, -q.length))) { inc('suffix only'); continue; }
  }
  inc('keep ' + cat + '/' + kind);
  out.push(l);
}
fs.writeFileSync('wd_keep.tsv', out.join('\n') + '\n');
console.log(stat, out.length);
