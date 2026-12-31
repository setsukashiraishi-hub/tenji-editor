// mozc と Sudachi の読みが一致し、エンジンの読みが違う語から、エンジンの語の表の候補を作る
// node gen.js agree.tsv out.tsv
const fs = require('fs');
const H = require('/home/claude/tenji-editor/test/harness');
const E = H.engine;
const KR = JSON.parse(fs.readFileSync('/home/claude/work/packwork/kanjireads.json', 'utf8'));
const KY = JSON.parse(fs.readFileSync('/home/claude/work/packwork/ky.json', 'utf8'));
const UH = JSON.parse(fs.readFileSync('/home/claude/work/packwork/unihan_reads.json', 'utf8'));
for (const [k, v] of Object.entries(UH)) { const st = new Set(v); for (const r of v) { if (r.length >= 3 && /[クスツルムブグウ]$/.test(r)) st.add(r.slice(0, -1)); if (r.length >= 3 && /イ$/.test(r)) st.add(r.slice(0, -1)); } UH[k] = [...st]; }
const kata = s => s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
const lexPron = R => R.replace(/([オコゴソゾトドノホボポモヨロヲョォウクグスズツヅヌフブプムユルュゥヴ])ウ/g, '$1ー');
const VOI = Object.fromEntries([...'カキクケコサシスセソタチツテトハヒフヘホ'].map((c, i) => [c, 'ガギグゲゴザジズゼゾダヂヅデドバビブベボ'[i]]));
const HP = Object.fromEntries([...'ハヒフヘホ'].map((c, i) => [c, 'パピプペポ'[i]]));
const COUNTER = /^[年次丁か所ヶケ時歳人周回台枚球泊軒体話分位号巻作曲列個本匹頭羽杯着足冊部度階番品点種色輪名組戦局勝敗期代等級段層社校店件通便発隻艘基機両棟戸室席票首句行字画線条項章節款円万億兆倍割日月週秒世代]/;
(async () => {
  const tk = await H.getTokenizer();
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
      if (/[ぁ-ゖァ-ヺー]/.test(c)) {
        const hira = /[ぁ-ゖ]/.test(c); let k = i; while (k < ch.length && (hira ? /[ぁ-ゖー]/ : /[ァ-ヺー]/).test(ch[k])) k++;
        const run = kata(ch.slice(i, k).join(''));
        if (R.startsWith(run, j)) { const rest = go(k, j + run.length); if (rest) res = [{ s: ch.slice(i, k).join(''), r: hira ? run : '\u0001' + run }, ...rest]; }
        memo.set(key, res); return res;
      }
      const cands = c === '々' && i > 0 ? kr(ch[i - 1]) : /[ヶケ]/.test(c) ? ['ガ', 'ケ', 'カ'] : kr(c);
      for (const r0 of cands) { for (const r of vars(r0, i === 0)) { if (r && R.startsWith(r, j)) { const rest = go(i + 1, j + r.length); if (rest) { res = [{ s: c, r }, ...rest]; break; } } } if (res) break; }
      memo.set(key, res); return res;
    };
    return go(0, 0);
  };
  const toKanaNorm = s => s.replace(/ /g, '');
  const [inp, outp] = process.argv.slice(2);
  const rows = fs.readFileSync(inp, 'utf8').trim().split('\n').map(l => l.split('\t'));
  const out = []; const why = {};
  const skip = (k, w) => { why[k] = (why[k] || 0) + 1; };
  for (const [cost, surf, eng, mz, br] of rows) {
    if (COUNTER.test(surf) && !process.env.NOCOUNTER) {
      const o = E.sumijiToKana('3' + surf, x => tk.tokenize(x), {}).kana.replace(/^3/, '');
      const segs0 = seg(surf, mz);
      const want = segs0 ? segs0.map(x => x.r[0] === '\u0001' ? x.r.slice(1) : lexPron(x.r)).join('') : lexPron(mz);
      if (toKanaNorm(o) === want) { skip('counter-ok'); continue; }
      if (/^[年次丁時歳人周回台枚球泊軒体話分位号巻曲列個匹頭羽杯冊階番輪名組局級段層件便隻艘基両棟戸室席票字画条項章節款円万億兆倍割日月週秒]/.test(surf) && !/^(色|名|本|作|着|足|部|度|品|点|種|戦|勝|敗|期|代|等|社|校|店|通|発|機|首|句|行|線|世)/.test(surf)) { skip('counter'); continue; }
    }
    if (/[かのはにをがもとでへや]$/.test(surf) || /^[ぁ-ゖ]/.test(surf)) { skip('particle'); continue; }
    if (/[ぁ-ゖ]{2,}/.test(surf.replace(/^[^ぁ-ゖ]+/, '')) && /の/.test(surf)) { skip('phrase'); continue; }
    let s = seg(surf, mz);
    // 字ごとに分けられないとき：読みに ウ がなければ（長音の決めようがないので）読みのまま1語として使う
    if (!s && !/ウ/.test(mz) && !/[ぁ-ゖァ-ヺ]/.test(surf)) { s = [{ s: surf, r: '\u0001' + mz }]; skip('noseg-noU'); }
    // ウ があっても4字までの語は、読み全体を発音の形にする（豆板醤 トーバンジャン、杏仁豆腐 アンニンドーフ）
    if (!s && Array.from(surf).length <= 4 && !/^(超え|内野駅)$/.test(surf)) { s = [{ s: surf, r: mz }]; skip('noseg-U4'); }
    if (!s) { skip('noseg'); if (process.env.SHOWNOSEG) console.log('NOSEG', surf, mz, eng); continue; }
    let kana = s.map(x => x.r[0] === '\u0001' ? x.r.slice(1) : lexPron(x.r)).join('');
    // 空白：エンジンの読みが空白で分かれ、その切れ目が字の境（左右とも2字以上の漢字）で、右の頭が連濁していないときだけ分ける
    const parts = eng.split(' ');
    if (parts.length > 1 && Array.from(surf).length >= 4) {
      const segK = s.map(x => (x.r[0] === '\u0001' ? x.r.slice(1) : lexPron(x.r)));
      const bounds = []; let acc = 0; for (let q = 0; q < s.length; q++) { acc += segK[q].length; bounds.push(acc); }
      const engCuts = []; let a2 = 0; for (let p = 0; p < parts.length - 1; p++) { a2 += parts[p].length; engCuts.push(a2); }
      let res = '', last = 0, lastSeg = 0;
      for (let q = 0; q < s.length - 1; q++) {
        const c = bounds[q];
        if (!engCuts.includes(c)) continue;
        const leftChars = s.slice(lastSeg, q + 1).filter(x => /[一-鿿々]/.test(x.s)).length;
        const rightChars = s.slice(q + 1).filter(x => /[一-鿿々]/.test(x.s)).length;
        if (leftChars < 2 || rightChars < 2) continue;
        const nx = s[q + 1]; const base = kr(nx.s).map(r => r[0]);
        if (/[ガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポ]/.test(nx.r[0]) && !base.includes(nx.r[0])) continue;
        if (kana.slice(0, c) !== parts.slice(0, engCuts.indexOf(c) + 1).join('') && kana.slice(last, c).length < 2) continue;
        res += kana.slice(last, c) + ' '; last = c; lastSeg = q + 1;
      }
      kana = res + kana.slice(last);
    }
    out.push([surf, kana, eng, cost, br]);
  }
  fs.writeFileSync(outp, out.map(r => r.join('\t')).join('\n') + '\n');
  console.error(out.length, JSON.stringify(why));
})();
