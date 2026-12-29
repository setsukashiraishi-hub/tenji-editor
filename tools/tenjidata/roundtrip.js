// 点字ファイルを読み、行ごとに「点字 → 仮名 → 点字」と戻して、もとの点字と同じになるかを数える
// 同じにならない行から、違いのある部分（前後の数マス）を集める
// 使い方: node roundtrip.js 出力.json ファイル...
const fs = require('fs'), path = require('path');
const E = require(require('path').join(__dirname, '../../js/engine.js'));
global.TenjiEngine = E;
const F = require(require('path').join(__dirname, '../../js/formats.js'));
const [outp, ...files] = process.argv.slice(2);
(async () => {
  let lines = 0, same = 0;
  const pat = new Map();
  for (const f of files) {
    let res;
    try { const b = fs.readFileSync(f); res = await F.readFile(path.basename(f), b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), {}); } catch (e) { continue; }
    const st = {}; // 行をまたぐアドレスの状態（アプリと同じく行から行へ渡す）
    for (const r of (res && res.rows) || []) {
      if (r.pageLine || !r.cells) continue;
      const c = r.cells.replace(/⠀+$/, '').replace(/^⠀+/, '');
      if (!c || !/[^⠀]/.test(c)) continue;
      if (/^([⠿⠛⠶⠒⠤⠉⠭⠐⠂])\1{6,}/.test(c)) continue;
      lines++;
      let k = E.brailleToKana(c, st); if (typeof k !== 'string') k = k.kana || '';
      let back; try { back = E.kanaToBraille(k).cells; } catch (e) { back = ''; }
      if (back === c) { same++; continue; }
      // 違うところ
      let i = 0; while (i < c.length && c[i] === back[i]) i++;
      let j = 0; while (j < c.length - i && j < back.length - i && c[c.length - 1 - j] === back[back.length - 1 - j]) j++;
      const a = c.slice(Math.max(0, i - 2), c.length - j + 2), b = back.slice(Math.max(0, i - 2), back.length - j + 2);
      const key = c.slice(i, c.length - j) + ' → ' + back.slice(i, back.length - j);
      const e = pat.get(key) || { n: 0, files: new Set(), ex: a + ' | ' + b + ' | ' + k.slice(Math.max(0, i - 6), i + 12) };
      e.n++; e.files.add(path.dirname(f).split('/').slice(-2).join('/')); pat.set(key, e);
    }
  }
  const rows = [...pat].map(([k, e]) => ({ k, n: e.n, files: e.files.size, ex: e.ex })).sort((a, b) => b.n - a.n);
  fs.writeFileSync(outp, JSON.stringify({ lines, same, rows }));
  console.log('lines', lines, 'same', same, (same / lines * 100).toFixed(2) + '%', 'patterns', rows.length);
})();
