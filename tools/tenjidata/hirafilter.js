// hirabooks.py で作った一覧（ひらがな → 点字の仮名）から、辞書（IPADIC）にある1語だけを残す。
// 点字図書の「イルヨー」「スルヨーニ」「ソノホー」のような、助詞・助動詞を含む形を取りのぞくため。
// 辞書の語の読み（ウ のままの形）がひらがなの見出しと同じで、発音（長音符の形）が点字の仮名と同じで、
// 名詞（非自立・接尾・数・代名詞をのぞく）・副詞・連体詞・接続詞・感動詞のものと、その語＋接尾の語（障害＋者）を残す。
// 使い方: node hirafilter.js 入力.json 出力.json [plain]
// plain：長音のない語（hiraplain.py）用。辞書の1語の、ふつうの名詞（一般・サ変接続・形容動詞語幹）だけを残す（人名・地名・接尾の組み合わせはのぞく）
const fs = require('fs');
const path = require('path');
const { getTokenizer } = require(path.join(__dirname, '../../test/harness'));
const [inp, outp, mode] = process.argv.slice(2);
const plain = mode === 'plain';
const toKata = s => s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
getTokenizer().then(tk => {
  const dic = tk.token_info_dictionary, n = dic.dictionary.position || dic.dictionary.buffer.length;
  const ok = new Map(), suf = new Map(), noun = new Map(); // 読み → 発音の集合（ふつうの語・接尾の語・名詞）
  for (let off = 0; off + 10 <= n; off += 10) {
    let f; try { f = dic.getFeatures(String(off)); } catch (e) { continue; }
    if (!f) continue;
    const a = f.split(',');
    if (a.length < 10 || a[8] === '*') continue;
    if (a[1] === '名詞' && a[2] === '接尾' && a[3] !== '人名') { if (!suf.has(a[8])) suf.set(a[8], new Set()); suf.get(a[8]).add(a[9]); continue; }
    const good = plain ? (a[1] === '名詞' && /^(一般|サ変接続|形容動詞語幹)$/.test(a[2])) : ((a[1] === '名詞' && !/^(非自立|接尾|数|代名詞)$/.test(a[2])) || /^(副詞|連体詞|接続詞|感動詞)$/.test(a[1]));
    if (!good) continue;
    if (!ok.has(a[8])) ok.set(a[8], new Set());
    ok.get(a[8]).add(a[9]);
    if (a[1] === '名詞') { if (!noun.has(a[8])) noun.set(a[8], new Set()); noun.get(a[8]).add(a[9]); }
  }
  // 辞書の名詞＋接尾の語（しょうがい＋しゃ、けんきゅう＋しつ）も1語と見る
  const has = (m, r, w) => m.has(r) && m.get(r).has(w);
  const okWord = (h, w) => {
    const r = toKata(h);
    if (has(ok, r, w)) return true;
    if (plain) return false;
    // 接尾の語は2字以上で、助動詞などとまぎれる形（よう・そう・ろう・こう・もう・ごう・どう・ぞう）はのぞく。の で終わる前の語（いまの）ものぞく
    for (let k = 2; k <= r.length - 2; k++) {
      const sr = r.slice(k);
      if (/^(ヨウ|ソウ|ロウ|コウ|モウ|ゴウ|ドウ|ゾウ|ナノ|マショウ|タル|イト)$/.test(sr) || /ノ$/.test(r.slice(0, k))) continue;
      if (has(noun, r.slice(0, k), w.slice(0, k)) && has(suf, sr, w.slice(k))) return true;
    }
    return false;
  };
  const H = JSON.parse(fs.readFileSync(inp, 'utf8')), res = {};
  let drop = 0;
  for (const [h, w] of Object.entries(H)) {
    if (okWord(h, w)) res[h] = w; else drop++;
  }
  fs.writeFileSync(outp, JSON.stringify(res, Object.keys(res).sort(), 0));
  console.error('kept', Object.keys(res).length, 'dropped', drop);
});
