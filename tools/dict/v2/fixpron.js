// パックの発音の列（長音）を、字ごとの読みに分けて直す（大内 オオーチ → オオウチ、小売 コーリ → コウリ）
// node fixpron.js 入力.tsv.gz 出力.tsv.gz
const W = process.env.TENJI_WORK || './work', D = process.env.TENJI_DATA || './data';
const fs = require('fs'), zlib = require('zlib');
const { getTokenizer } = require(require('path').join(__dirname, '../../../test/harness'));
const KR = JSON.parse(fs.readFileSync(W + '/packwork/kanjireads.json', 'utf8'));
const KY = JSON.parse(fs.readFileSync(W + '/packwork/ky.json', 'utf8'));
// Unicode Unihan の音読み・訓読み（訓は送り仮名を除いた形も）
const UH = JSON.parse(fs.readFileSync(W + '/packwork/unihan_reads.json', 'utf8'));
for (const [k, v] of Object.entries(UH)) { const st = new Set(v); for (const r of v) { if (r.length >= 3 && /[クスツルムブグウ]$/.test(r)) st.add(r.slice(0, -1)); if (r.length >= 3 && /イ$/.test(r)) st.add(r.slice(0, -1)); } UH[k] = [...st]; }
const kata = s => s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
const lexPron = R => R.replace(/([オコゴソゾトドノホボポモヨロヲョォウクグスズツヅヌフブプムユルュゥヴ])ウ/g, '$1ー');
const VOI = Object.fromEntries([...'カキクケコサシスセソタチツテトハヒフヘホ'].map((c, i) => [c, 'ガギグゲゴザジズゼゾダヂヅデドバビブベボ'[i]]));
const HP = Object.fromEntries([...'ハヒフヘホ'].map((c, i) => [c, 'パピプペポ'[i]]));
(async () => {
  const tk = await getTokenizer();
  const cache = new Map();
  const kr = ch => { if (cache.has(ch)) return cache.get(ch); const s = new Set([...(KR[ch] || []), ...(UH[ch] || [])]); if (KY[ch]) s.add(KY[ch]); const t = tk.tokenize(ch)[0]; if (t && t.reading && t.reading !== '*') s.add(t.reading); const a = [...s].sort((x, y) => y.length - x.length); cache.set(ch, a); return a; };
  const vars = (r, first) => { const o = [r]; if (!first) { if (VOI[r[0]]) o.push(VOI[r[0]] + r.slice(1)); if (HP[r[0]]) o.push(HP[r[0]] + r.slice(1)); } if (/[ツチクキ]$/.test(r)) o.push(r.slice(0, -1) + 'ッ'); return o; };
  const seg = (lab, R) => {
    const ch = Array.from(lab), memo = new Map(); let steps = 0;
    const go = (i, j) => {
      if (++steps > 20000) return null;
      if (i === ch.length) return j === R.length ? [] : null;
      const key = i * 1000 + j; if (memo.has(key)) return memo.get(key);
      let res = null; const c = ch[i];
      // かなの続き（ひらがなは発音どおり ちゅう → チュー、カタカナは字のまま）は1つの区切りにする
      if (/[ぁ-ゖァ-ヺー]/.test(c)) {
        const hira = /[ぁ-ゖ]/.test(c); let k = i; while (k < ch.length && (hira ? /[ぁ-ゖー]/ : /[ァ-ヺー]/).test(ch[k])) k++;
        const run = kata(ch.slice(i, k).join(''));
        if (R.startsWith(run, j)) { const rest = go(k, j + run.length); if (rest) res = [hira ? run : '\u0001' + run, ...rest]; }
        memo.set(key, res); return res;
      }
      const cands = c === '々' && i > 0 ? kr(ch[i - 1]) : /[ヶケ]/.test(c) ? ['ガ', 'ケ', 'カ'] : c === '・' ? [''] : kr(c);
      for (const r0 of cands) { for (const r of vars(r0, i === 0)) for (const add of ['', 'ノ']) { const rr = r + add; if (R.startsWith(rr, j) && (rr || c === '・')) { const rest = go(i + 1, j + rr.length); if (rest) { res = [rr, ...rest]; break; } } } if (res) break; }
      memo.set(key, res); return res;
    };
    return go(0, 0);
  };
  const [inp, outp] = process.argv.slice(2);
  const lines = zlib.gunzipSync(fs.readFileSync(inp)).toString('utf8').split('\n');
  let n = 0, segok = 0, changed = 0; const ex = [];
  const out = lines.map(l => {
    if (!l || l.startsWith('#')) return l;
    const f = l.split('\t');
    const [surf, rd] = f; const pron = f[2] || rd;
    n++;
    const R = rd.replace(/ /g, ''), P0 = pron.replace(/ /g, '');
    const s = /ウ/.test(R) ? seg(surf, R) : null;
    let np;
    if (s) { segok++; np = s.map(x => x[0] === '\u0001' ? x.slice(1) : lexPron(x)).join(''); }
    // 分けられないときは、もとの発音の ー のうち、読みの ウ のところだけを残す（UniDic の ケーエー → ケイエイ、オーウチ → オオウチ）
    else if (P0.length === R.length) np = Array.from(R).map((c, k) => (c === 'ウ' && P0[k] === 'ー' ? 'ー' : c)).join('');
    else return l;
    if (rd.indexOf(' ') > 0) { const k = rd.indexOf(' '); np = np.slice(0, k) + ' ' + np.slice(k); }
    if (np === pron) return l;
    changed++; if (ex.length < 60 && Math.random() < 0.02) ex.push(surf + ':' + pron + '→' + np);
    f[2] = np === rd ? '' : np;
    return f.join('\t');
  });
  if (outp) fs.writeFileSync(outp, zlib.gzipSync(out.join('\n'), { level: 9 }));
  console.log(inp.split('/').pop(), 'entries', n, 'segmented', segok, 'changed', changed);
  console.log(ex.join(' '));
})();
