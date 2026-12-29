// 気になる語だけ、前後の語といっしょに数える（文脈で読みが変わるかを調べる）
// 使い方: node ctxmine.js train.jsonl interest.txt 出力.json 何番目 何分割
const fs = require('fs'), readline = require('readline');
const { getTokenizer, engine: E } = require(require('path').join(__dirname, '../../test/harness'));
const [inp, intf, outp, part, parts] = [process.argv[2], process.argv[3], process.argv[4], +process.argv[5] || 0, +process.argv[6] || 1];
const want = new Set(fs.readFileSync(intf, 'utf8').split('\n').filter(Boolean));
const kata = s => s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
(async () => {
  const tk = await getTokenizer();
  const fallback = surf => { let o = ''; for (const ch of surf) { const t = tk.tokenize(ch)[0]; if (t && t.reading && t.reading !== '*') o += t.reading; else return null; } return o; };
  const stat = new Map();
  let ln = 0, used = 0;
  const rl = readline.createInterface({ input: fs.createReadStream(inp) });
  for await (const line of rl) {
    if (ln++ % parts !== part) continue;
    const d = JSON.parse(line);
    const segs = d.segs.filter(x => x[2] !== '分かち書き');
    const trace = [];
    try { E.sumijiToKana(d.text, x => tk.tokenize(x), { fallback, trace }); } catch (e) { continue; }
    const toks = trace.map(t => ({ ...t, s: t.s.replace(/[\s　]/g, '') })).filter(t => t.s);
    if (!toks.some(t => want.has(t.s))) continue;
    const sg = segs.map(x => ({ s: x[0].replace(/[\s　]/g, ''), r: kata(x[1]).replace(/[\s　]/g, '') })).filter(x => x.s);
    if (toks.map(t => t.s).join('') !== sg.map(x => x.s).join('')) continue;
    used++;
    let i = 0, a = 0;
    while (i < toks.length && a < sg.length) {
      let ti = i, sa = a, lt = toks[i].s.length, ls = sg[a].s.length;
      while (lt !== ls) { if (lt < ls) lt += toks[++ti].s.length; else ls += sg[++sa].s.length; }
      if (ti === i && want.has(toks[i].s)) {
        const t = toks[i], pv = toks[i - 1], p2 = toks[i - 2], nx = toks[i + 1], n2 = toks[i + 2];
        const gold = sg.slice(a, sa + 1).map(x => x.r).join('');
        const comp = (pv && (pv.p === '名詞' || pv.p === '接頭詞') && !pv.num) || (nx && nx.p === '名詞' && !nx.num);
        const ctx = (comp ? 'C' : 'A') + (t.rule ? 'R' : '') + ((pv && pv.num) || (nx && nx.num) || t.num ? 'N' : '');
        const key = [t.s, t.p, t.p1, t.k0.replace(/[\s　]/g, ''), ctx, p2 ? p2.s : '', pv ? pv.s : '', pv ? pv.p : '', nx ? nx.s : '', nx ? nx.p : '', n2 ? n2.s : '', gold].join('\t');
        stat.set(key, (stat.get(key) || 0) + 1);
      }
      i = ti + 1; a = sa + 1;
    }
  }
  fs.writeFileSync(outp, JSON.stringify([...stat]));
  console.error('done', part, 'used', used, 'keys', stat.size);
})();
