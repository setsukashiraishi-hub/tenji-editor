// 姓名＋敬称（さん・氏など）が、点字の手本で続いているか区切られているかを数える
const fs = require('fs');
const { getTokenizer, engine: E } = require(require('path').join(__dirname, '../../test/harness'));
const ref = fs.readFileSync(process.env.REFKANA || 'refkana.txt', 'utf8').replace(/\n/g, ' ');
const files = fs.readdirSync((process.env.OUT || 'out')).filter(f => f.endsWith('.p.jsonl')).map(f => (process.env.OUT || 'out') + '/' + f);
getTokenizer().then(tk => {
  const res = { full: { j: 0, s: 0 }, single: { j: 0, s: 0 } }; const ex = { full: [], single: [] }; const seen = new Set();
  for (const f of files) for (const l of fs.readFileSync(f, 'utf8').split('\n').filter(Boolean)) {
    const o = JSON.parse(l); const t = typeof o === 'string' ? o : o.text; if (!t) continue;
    const toks = tk.tokenize(t);
    for (let i = 1; i < toks.length; i++) {
      const s = toks[i];
      if (!(s.pos_detail_1 === '接尾' && s.pos_detail_2 === '人名')) continue;
      const p1 = toks[i - 1], p2 = toks[i - 2];
      if (!(p1.pos_detail_2 === '人名')) continue;
      const full = p2 && p2.pos_detail_2 === '人名';
      const k = x => (x.pronunciation && x.pronunciation !== '*' ? x.pronunciation : x.reading || '').replace(/ウ(?=)/g, 'ウ');
      const name = (full ? k(p2) + ' ' : '') + k(p1);
      const hon = k(s);
      const key = name + '|' + hon; if (seen.has(key)) continue; seen.add(key);
      const cj = ref.split(name + hon).length - 1, cs = ref.split(name + ' ' + hon).length - 1;
      const kind = full ? 'full' : 'single';
      res[kind].j += cj; res[kind].s += cs;
      if (cj + cs) ex[kind].push(`${(full ? p2.surface_form : '') + p1.surface_form + s.surface_form} j${cj} s${cs}`);
    }
  }
  console.log(JSON.stringify(res));
  console.log('full:', ex.full.join(' / '));
  console.log('single:', ex.single.slice(0, 60).join(' / '));
});
