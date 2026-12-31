// 語の表に足す前に、足したときの読みを確かめる
// node trial.js cand.tsv out.tsv   (cand: 表記<TAB>読み[<TAB>v|a])
// 文脈ごとに、足す前と足したあとの読みを並べる
const fs = require('fs');
const repo = process.env.TENJI_REPO || '/home/claude/tenji-editor';
const H = require(repo + '/test/harness');
const [inp, outp] = process.argv.slice(2);
const cands = fs.readFileSync(inp, 'utf8').trim().split('\n').map(l => l.split('\t'));
const CTX = (process.env.CTX || 'Xは|Xの|3X|三X|Xを').split('|');
const loadEngine = extra => {
  for (const k of Object.keys(require.cache)) if (k.startsWith(repo + '/js/')) delete require.cache[k];
  delete global.TENJI_WORD_MODERN;
  const base = require(repo + '/js/word-modern.js');
  for (const k of Object.keys(require.cache)) if (k.startsWith(repo + '/js/')) delete require.cache[k];
  if (extra) global.TENJI_WORD_MODERN = base + '\n' + extra;
  const E = require(repo + '/js/engine.js');
  delete global.TENJI_WORD_MODERN;
  return E;
};
(async () => {
  const tk = await H.getTokenizer();
  const tok = x => tk.tokenize(x);
  const E0 = loadEngine(null);
  const r0 = cands.map(([s]) => CTX.map(c => E0.sumijiToKana(c.replace('X', s), tok, {}).kana));
  const E1 = loadEngine(cands.map(c => c.join('\t')).join('\n'));
  const r1 = cands.map(([s]) => CTX.map(c => E1.sumijiToKana(c.replace('X', s), tok, {}).kana));
  const out = cands.map((c, i) => [c[0], c[1], ...CTX.map((x, j) => r0[i][j] === r1[i][j] ? '=' + r1[i][j] : r0[i][j] + '→' + r1[i][j])].join('\t'));
  fs.writeFileSync(outp, out.join('\n') + '\n');
})();
