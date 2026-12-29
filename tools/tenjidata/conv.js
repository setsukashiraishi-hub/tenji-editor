// 段落（JSON Lines の text）をこのアプリで点訳し、仮名と点字を書く
// 使い方: node conv.js in.jsonl out.jsonl
const fs = require('fs');
const { getTokenizer, engine: E } = require(require('path').join(__dirname, '../../test/harness'));
(async () => {
  const tk = await getTokenizer();
  const [inp, outp] = process.argv.slice(2);
  const out = [];
  for (const line of fs.readFileSync(inp, 'utf8').split('\n')) {
    if (!line) continue;
    const d = JSON.parse(line);
    let kana = '', cells = '';
    try { kana = E.sumijiToKana(d.text, x => tk.tokenize(x), {}).kana; cells = E.kanaToBraille(kana).cells; } catch (e) { kana = '!ERR'; }
    out.push(JSON.stringify({ text: d.text, kana, cells }));
  }
  fs.writeFileSync(outp, out.join('\n') + '\n');
})();
