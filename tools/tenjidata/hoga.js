// 「（動詞・形容詞・た）方が」の手本の読み（ホー・カタ）を、段落ごとに数で照らし合わせて調べる
const fs = require('fs');
const { getTokenizer, engine: E } = require(require('path').join(__dirname, '../../test/harness'));
const bk = c => { const r = E.brailleToKana(c); return typeof r === 'string' ? r : r.kana; };
const dir = (process.env.OUT || 'out') + '/';
getTokenizer().then(tk => {
  const stats = {};
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.a.json'))) {
    const name = f.replace('.a.json', '');
    const paras = fs.readFileSync(dir + name + '.p.jsonl', 'utf8').split('\n').filter(Boolean).map(l => { const o = JSON.parse(l); return typeof o === 'string' ? o : o.text; });
    const ref = fs.readFileSync(dir + name + '.b.jsonl', 'utf8').split('\n').filter(Boolean).map(l => bk(JSON.parse(l).cells)).join(' ');
    const nh = (ref.match(/ホーガ/g) || []).length, nk = (ref.match(/カタガ/g) || []).length;
    for (const t of paras) {
      const toks = tk.tokenize(t || '');
      for (let i = 1; i < toks.length - 1; i++) {
        if (toks[i].surface_form !== '方' || toks[i + 1].surface_form !== 'が') continue;
        const p = toks[i - 1]; if (!/^(動詞|助動詞|形容詞)$/.test(p.pos)) continue;
        const n2 = toks[i + 2] ? toks[i + 2].surface_form : '';
        const key = p.pos + ':' + p.surface_form + '|' + n2;
        stats[key] = stats[key] || { n: 0, docs: new Set() }; stats[key].n++; stats[key].docs.add(name + ` H${nh}K${nk}`);
      }
    }
  }
  for (const [k, v] of Object.entries(stats).sort((a, b) => b[1].n - a[1].n).slice(0, 40)) console.log(v.n, k, [...v.docs].slice(0, 3).join(' '));
});
