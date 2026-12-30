// cmpwords.js と同じ。MODE=A は作品の半分 A だけで数える（B の作品で公平に試すため）。MINW は読みが出てくる作品の数の下限
const W = process.env.TENJI_WORK || './work', D = process.env.TENJI_DATA || './data';
const fs = require('fs'), zlib = require('zlib');
const { getTokenizer, engine: E } = require(require('path').join(__dirname, '../../../test/harness'));
const MODE = process.env.MODE || 'all', MINW = +(process.env.MINW || 1), OUT = process.argv[2] || 'cand3.tsv';
(async () => {
  const tk = await getTokenizer();
  for (const p of ['ja-words', 'ja-places', 'ja-people', 'ja-names']) E.loadLexicon(zlib.gunzipSync(fs.readFileSync(W + '/packwork/new/' + p + '.tsv.gz')).toString('utf8'), p);
  const W = JSON.parse(fs.readFileSync('furiwords3.json', 'utf8'));
  const N = s => s.replace(/([オコゴソゾトドノホボポモヨロヲョォウクグスズツヅヌフブプムユルュゥヴ])ウ/g, '$1ー').replace(/([オコゴソゾトドノホボポモヨロヲョォ])オ/g, '$1ー').replace(/ヅ/g, 'ズ').replace(/ヂ/g, 'ジ');
  const fallback = surf => { let o = ''; for (const ch of surf) { const t = tk.tokenize(ch)[0]; if (t && t.reading && t.reading !== '*') o += t.reading; else return null; } return o; };
  const out = []; let n = 0, agree = 0, cand = 0;
  for (const [surf, rc] of Object.entries(W)) {
    const cs = Object.entries(rc).map(([k, v]) => [k, MODE === 'A' ? v[0] : v[0] + v[1], MODE === 'A' ? v[2] : v[2] + v[3]]).filter(x => x[1] > 0);
    if (!cs.length) continue;
    const tot = cs.reduce((a, b) => a + b[1], 0);
    const [top, tn, nw] = cs.sort((a, b) => b[1] - a[1])[0];
    if (tn < 3 || tn < 0.9 * tot || nw < MINW || !/^[ァ-ヺー]+$/.test(top)) continue;
    n++;
    let k; try { k = E.sumijiToKana(surf, x => tk.tokenize(x), { fallback }).kana; } catch (e) { continue; }
    const ours = k.replace(/[ 　]/g, '');
    if (N(ours) === N(top)) { agree++; continue; }
    if (/[0-9]/.test(ours)) continue;
    cand++;
    out.push([surf, top, ours, tn, tot, nw].join('\t'));
  }
  fs.writeFileSync(OUT, out.join('\n') + '\n');
  console.log(MODE, 'minw', MINW, 'checked', n, 'agree', agree, 'candidates', cand);
})();
