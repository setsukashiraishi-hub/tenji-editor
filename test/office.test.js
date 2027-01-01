// Word・Excel から見出し・表・枠・区切り線・図を取り出せるか
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const F = require('../js/formats.js');
const load = n => { const b = fs.readFileSync(path.join(__dirname, 'fixtures', n)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

(async () => {
  const d = await F.readFile('test.docx', load('test.docx'));
  const lines = d.raw.split('\n');
  const types = new Map(d.types);
  assert.strictEqual(types.get('点字の歴史'), 'h1');
  assert.strictEqual(types.get('日本の点字'), 'h2');
  assert.ok(lines.includes('ここは大切なお知らせです。'));
  assert.ok(lines[lines.indexOf('ここは大切なお知らせです。') - 1].startsWith('┌'), '枠の始まり');
  assert.ok(lines.some(l => /^─+$/.test(l)), '区切り線');
  assert.ok(lines.includes('1825年\tブライユが点字を考案'), '表の行');
  assert.ok(lines.includes('［図：図1］'), '図');
  console.log('OK docx');
  // Word の数式（OMML）：m:t の字と分数・根号・添え字の組み立てを LaTeX の $…$ にして読む（知らせなしに消えないこと）
  {
    const JSZip = require('../vendor/jszip.min.js');
    const zip = new JSZip();
    const M = 'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"';
    const omath = '<m:oMath><m:r><m:t>V=</m:t></m:r><m:f><m:num><m:r><m:t>1</m:t></m:r></m:num><m:den><m:r><m:t>3</m:t></m:r></m:den></m:f><m:r><m:t>π</m:t></m:r><m:sSup><m:e><m:r><m:t>r</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup><m:r><m:t>h</m:t></m:r></m:oMath>';
    const rad = '<m:oMath><m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e><m:r><m:t>2x</m:t></m:r></m:e></m:rad></m:oMath>';
    zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ${M}><w:body>` +
      `<w:p><w:r><w:t>円錐の体積は</w:t></w:r>${omath}<w:r><w:t>で求められる。</w:t></w:r></w:p>` +
      `<w:p><m:oMathPara>${rad}</m:oMathPara></w:p></w:body></w:document>`);
    const buf = await zip.generateAsync({ type: 'arraybuffer' });
    const w = await F.readFile('math.docx', buf);
    assert.ok(w.raw.includes('円錐の体積は') && w.raw.includes('$V=\\frac{1}{3}πr^{2}h$') && w.raw.includes('で求められる。'), 'Word の数式: ' + w.raw);
    assert.ok(w.raw.includes('$\\sqrt{2x}$'), 'Word の根号: ' + w.raw);
    assert.ok(/Word の数式 2 個/.test(w.note || ''), '数式を読んだことを知らせる: ' + w.note);
    console.log('OK docx math');
  }

  const x = await F.readFile('test.xlsx', load('test.xlsx'));
  assert.strictEqual(new Map(x.types).get('時間割'), 'h2');
  assert.ok(x.raw.includes('月\t国語\t算数'));
  console.log('OK xlsx');
  // グラフはデータの表に、日付・パーセントは見たままの形に、画像は図の行に
  const c = await F.readFile('chart.xlsx', load('chart.xlsx'));
  assert.ok(c.raw.includes('2026年11月6日'), '日付');
  assert.ok(c.raw.includes('87.5%'), 'パーセント');
  assert.ok(/図\d+　棒グラフ：貸し出し数/.test(c.raw), 'グラフの見出し');
  assert.ok(c.raw.includes('項目\t点字図書\t録音図書') && c.raw.includes('5月\t18\t25'), 'グラフのデータ');
  assert.ok(/［図：図\d+］/.test(c.raw), '画像');
  console.log('OK xlsx chart');
  console.log('office: all passed');
})().catch(e => { console.error(e); process.exit(1); });
