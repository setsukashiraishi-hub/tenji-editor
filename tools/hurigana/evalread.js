// ふりがなコーパスの文を今のエンジンで仮名にして、点訳の読み（金のデータ）と比べる
// 使い方: node evalread.js 入力.jsonl 出力.jsonl [辞書パック.tsv.gz ...]
const fs = require('fs'), zlib = require('zlib'), readline = require('readline');
const { getTokenizer, engine: E } = require(require('path').join(__dirname, '../../test/harness'));
const [inp, outp, ...packs] = process.argv.slice(2);
const kata = s => s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
// 比べる形：仮名・長音・数字・英字と、語の区切り（空白）だけを残す
const norm = s => kata(s).replace(/[\u3000\s]+/g, ' ').replace(/[^ァ-ヶー0-9A-Za-z ]/g, '').replace(/ +/g, ' ').trim();
(async () => {
  const tk = await getTokenizer();
  for (const p of packs) { const t = zlib.gunzipSync(fs.readFileSync(p)).toString('utf8'); console.error('pack', p, E.loadLexicon(t, p)); }
  const fallback = surf => { let o = ''; for (const ch of surf) { const t = tk.tokenize(ch)[0]; if (t && t.reading && t.reading !== '*') o += t.reading; else return null; } return o; };
  const out = fs.createWriteStream(outp);
  const rl = readline.createInterface({ input: fs.createReadStream(inp) });
  let n = 0; const t0 = Date.now();
  for await (const line of rl) {
    const d = JSON.parse(line);
    let ours = '';
    try { ours = E.sumijiToKana(d.text, x => tk.tokenize(x), { fallback }).kana; } catch (e) { ours = '!ERR ' + e.message; }
    out.write(JSON.stringify({ work: d.work, text: d.text, gold: norm(d.read), ours: norm(ours.replace(/⟪[^⟫]*⟫|⟬[^⟭]*⟭/g, '')) }) + '\n');
    if (++n % 5000 === 0) console.error(n, ((Date.now() - t0) / n).toFixed(2), 'ms/sentence');
  }
  out.end();
  console.error('done', n, ((Date.now() - t0) / n).toFixed(2), 'ms/sentence');
})();
