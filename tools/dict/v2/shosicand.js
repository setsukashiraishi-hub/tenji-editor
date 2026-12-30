// 書誌データコーパスの語の読み（5回以上・9割以上が同じ読み）と、エンジン（＋パック）の読みを比べる
// 国立国会図書館のヨミは づ・ぢ を ず・じ と書く（てつずき・みかずき）ので、字ごとの読みに分けて ヅ・ヂ に戻す（分けられないものは除く）
const W = process.env.TENJI_WORK || './work', D = process.env.TENJI_DATA || './data';
const fs = require('fs'), zlib = require('zlib');
const { getTokenizer, engine: E } = require(require('path').join(__dirname, '../../../test/harness'));
const KR = JSON.parse(fs.readFileSync(W + '/packwork/kanjireads.json', 'utf8'));
const KY = JSON.parse(fs.readFileSync(W + '/packwork/ky.json', 'utf8'));
const N = s => s.replace(/[ 　]/g, '').replace(/([オコゴソゾトドノホボポモヨロヲョォウクグスズツヅヌフブプムユルュゥヴ])ウ/g, '$1ー').replace(/([オコゴソゾトドノホボポモヨロヲョォ])オ/g, '$1ー').replace(/ヅ/g, 'ズ').replace(/ヂ/g, 'ジ');
const Z = s => s.replace(/ヅ/g, 'ズ').replace(/ヂ/g, 'ジ');
const VOI = Object.fromEntries([...'カキクケコサシスセソタチツテトハヒフヘホ'].map((c, i) => [c, 'ガギグゲゴザジズゼゾダヂヅデドバビブベボ'[i]]));
const HP = Object.fromEntries([...'ハヒフヘホ'].map((c, i) => [c, 'パピプペポ'[i]]));
const MINC = +(process.env.MINC || 5), PACKDIR = process.env.PACKDIR || W + '/packwork/wd2/';
(async () => {
  const tk = await getTokenizer();
  for (const p of ['ja-words', 'ja-places', 'ja-people', 'ja-names']) E.loadLexicon(zlib.gunzipSync(fs.readFileSync(PACKDIR + p + '.tsv.gz')).toString('utf8'), p);
  const cache = new Map();
  const kr = ch => { if (cache.has(ch)) return cache.get(ch); const s = new Set(KR[ch] || []); if (KY[ch]) s.add(KY[ch]); const t = tk.tokenize(ch)[0]; if (t && t.reading && t.reading !== '*') s.add(t.reading); const a = [...s].sort((x, y) => y.length - x.length); cache.set(ch, a); return a; };
  const vars = (r, first) => { const o = [r]; if (!first) { if (VOI[r[0]]) o.push(VOI[r[0]] + r.slice(1)); if (HP[r[0]]) o.push(HP[r[0]] + r.slice(1)); } if (/[ツチクキ]$/.test(r)) o.push(r.slice(0, -1) + 'ッ'); return o; };
  // 字ごとの読みで分け、ヅ・ヂ を字の読みのほうの形で返す
  const fixZ = (lab, R) => {
    const ch = Array.from(lab), RZ = Z(R), memo = new Map();
    const go = (i, j) => {
      if (i === ch.length) return j === RZ.length ? '' : null;
      const key = i * 1000 + j; if (memo.has(key)) return memo.get(key);
      let res = null; const c = ch[i];
      const cands = c === '々' && i > 0 ? kr(ch[i - 1]) : kr(c);
      for (const r0 of cands) { for (const r of vars(r0, i === 0)) { if (r && RZ.startsWith(Z(r), j)) { const rest = go(i + 1, j + r.length); if (rest !== null) { res = r + rest; break; } } } if (res !== null) break; }
      memo.set(key, res); return res;
    };
    return go(0, 0);
  };
  const G = new Map();
  for (const l of fs.readFileSync('shosi_pairs.tsv', 'utf8').split('\n')) {
    const [s, r, c] = l.split('\t'); if (!c) continue;
    let g = G.get(s); if (!g) G.set(s, g = []); g.push([r, +c]);
  }
  const fallback = surf => { let o = ''; for (const ch of surf) { const t = tk.tokenize(ch)[0]; if (t && t.reading && t.reading !== '*') o += t.reading; else return null; } return o; };
  const out = []; let n = 0, agree = 0, zdrop = 0;
  for (const [s, rs] of G) {
    // 長音・ヅ の書き方の違いはまとめて数える
    const m = new Map();
    for (const [r, c] of rs) { const k = N(r); const x = m.get(k) || { r, c: 0 }; x.c += c; m.set(k, x); }
    const a = [...m.values()].sort((x, y) => y.c - x.c), tot = a.reduce((p, q) => p + q.c, 0);
    if (a[0].c < MINC || a[0].c < 0.9 * tot || !/^[ァ-ヺー]+$/.test(a[0].r)) continue;
    n++;
    let ours; try { ours = E.sumijiToKana(s, x => tk.tokenize(x), { fallback }).kana.replace(/[ 　]/g, ''); } catch (e) { continue; }
    if (N(ours) === N(a[0].r)) { agree++; continue; }
    let rd = a[0].r;
    if (/[ズジ]/.test(rd)) { const f = fixZ(s, rd); if (f === null) { zdrop++; continue; } rd = f; }
    const t = tk.tokenize(s);
    const kind = t.length === 1 ? (t[0].word_type === 'KNOWN' ? 's' : 'u') : 'm';
    out.push([s, rd, ours, a[0].c, tot, kind, t.map(x => x.pos_detail_1).join('|')].join('\t'));
  }
  fs.writeFileSync('shosi_cands.tsv', out.join('\n') + '\n');
  console.log('surfaces', G.size, 'checked', n, 'agree', agree, 'zdrop', zdrop, 'candidates', out.length);
})();
