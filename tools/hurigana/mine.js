// 学習用の文を語ごとに読み、コーパスの読み（点訳の読み）と比べて、語ごとに数える
// 使い方: node mine.js train.jsonl 出力.json 何番目(0/1) 何分割(2)
const fs = require('fs'), readline = require('readline');
const { getTokenizer, engine: E } = require(require('path').join(__dirname, '../../test/harness'));
const [inp, outp, part, parts] = [process.argv[2], process.argv[3], +process.argv[4] || 0, +process.argv[5] || 1];
const kata = s => s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
const HAS_KANJI = /[\u3400-\u9fff\uf900-\ufaff々〆ヶ]/;
(async () => {
  const tk = await getTokenizer();
  const fallback = surf => { let o = ''; for (const ch of surf) { const t = tk.tokenize(ch)[0]; if (t && t.reading && t.reading !== '*') o += t.reading; else return null; } return o; };
  const stat = new Map(); // key → [n, agree, lastWork, works, golds(obj), sample]
  let ln = 0, used = 0, skipped = 0, units = 0;
  const rl = readline.createInterface({ input: fs.createReadStream(inp) });
  const t0 = Date.now();
  for await (const line of rl) {
    if (ln++ % parts !== part) continue;
    const d = JSON.parse(line);
    const segs = d.segs.filter(x => x[2] !== '分かち書き');
    const trace = [];
    try { E.sumijiToKana(d.text, x => tk.tokenize(x), { fallback, trace }); } catch (e) { skipped++; continue; }
    // 字の並びをそろえる（空白は除く）
    const toks = trace.map(t => ({ ...t, s: t.s.replace(/[\s　]/g, '') })).filter(t => t.s);
    const sg = segs.map(x => ({ s: x[0].replace(/[\s　]/g, ''), r: kata(x[1]).replace(/[\s　]/g, ''), ty: x[2] })).filter(x => x.s);
    if (toks.map(t => t.s).join('') !== sg.map(x => x.s).join('')) { skipped++; continue; }
    used++;
    // 語と注釈の切れ目が一致するところまでを1つのまとまりにする
    let i = 0, a = 0, pi = 0, pa = 0;
    while (i < toks.length && a < sg.length) {
      let ti = i, sa = a, lt = toks[i].s.length, ls = sg[a].s.length;
      while (lt !== ls) { if (lt < ls) lt += toks[++ti].s.length; else ls += sg[++sa].s.length; }
      const tt = toks.slice(i, ti + 1), ss = sg.slice(a, sa + 1);
      const surf = tt.map(t => t.s).join('');
      const gold = ss.map(x => x.r).join('');
      const ours = tt.map(t => t.k0.replace(/[\s　]/g, '')).join('');
      // 前後の語が名詞（または接頭語）なら「熟語の中」、そうでなければ「単独」
      const pv = toks[i - 1], nx = toks[ti + 1];
      const comp = (pv && (pv.p === '名詞' || pv.p === '接頭詞') && !pv.num) || (nx && nx.p === '名詞' && !nx.num);
      const ctx = (comp ? 'C' : 'A') + (tt.some(t => t.rule) ? 'R' : '') + ((pv && pv.num) || (nx && nx.num) || tt.some(t => t.num) ? 'N' : '');
      {
        units++;
        const key = tt.length === 1 ? [surf, tt[0].p, tt[0].p1, ours, ctx].join('\t') : [surf, 'MULTI', tt.map(t => t.s).join('|'), ours, ctx].join('\t');
        let st = stat.get(key);
        if (!st) { st = [0, 0, '', 0, null, null]; stat.set(key, st); }
        st[0]++;
        if (gold === ours) st[1]++;
        else { if (!st[4]) st[4] = {}; st[4][gold] = (st[4][gold] || 0) + 1; if (!st[5]) st[5] = d.text.slice(0, 80); }
        if (st[2] !== d.work) { st[2] = d.work; st[3]++; }
      }
      i = ti + 1; a = sa + 1;
    }
    if (used % 50000 === 0) console.error(part, 'used', used, 'skipped', skipped, 'keys', stat.size, ((Date.now() - t0) / 1000).toFixed(0) + 's');
  }
  // 書き出す：誤りのある語と、数の多い語だけ
  const out = [];
  for (const [k, st] of stat) if (st[4] || st[0] >= 3) out.push([k, st[0], st[1], st[3], st[4], st[5]]);
  fs.writeFileSync(outp, JSON.stringify(out));
  console.error('done', part, 'used', used, 'skipped', skipped, 'units', units, 'keys', stat.size, 'written', out.length);
})();
