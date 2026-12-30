// 英語の点字：UEB（統一英語点字）グレード１と、日本語の文中の英語（外字符・外国語引用符）
// 例は文部科学省「点字学習指導の手引」（令和5年）第8章第5節と、日本点字委員会の決まり（2023年）から。
// 大量の英文での確認は liblouis（オープンソースの点訳ソフト）の UEB の表と比べて行った（データはリポジトリに入れない）
const assert = require('assert');
const { getTokenizer, engine: E } = require('./harness');

(async () => {
  const tk = await getTokenizer();
  const fallback = surf => { let o = ''; for (const ch of surf) { const t = tk.tokenize(ch)[0]; if (t && t.reading && t.reading !== '*') o += t.reading; else return null; } return o; };
  const cells = s => E.kanaToBraille(E.sumijiToKana(s, x => tk.tokenize(x), { fallback }).kana).cells;
  let n = 0;
  const eq = (a, b, m) => { assert.strictEqual(a, b, m); n++; };
  const U = t => E.englishBraille(t, true);

  // UEB（手引の例）
  eq(U('lemon cake'), '⠇⠑⠍⠕⠝⠀⠉⠁⠅⠑');
  eq(U('Louis Braille'), '⠠⠇⠕⠥⠊⠎⠀⠠⠃⠗⠁⠊⠇⠇⠑');
  eq(U('NEW YORK'), '⠠⠠⠝⠑⠺⠀⠠⠠⠽⠕⠗⠅', '大文字単語符');
  eq(U('FIR-TREE'), '⠠⠠⠋⠊⠗⠤⠠⠠⠞⠗⠑⠑', 'ハイフンの後も大文字単語符');
  eq(U("BETTY’S HAT"), '⠠⠠⠃⠑⠞⠞⠽⠄⠠⠎⠀⠠⠠⠓⠁⠞', 'アポストロフィの後は大文字符');
  eq(U('THE SOUND OF MUSIC'), '⠠⠠⠠⠞⠓⠑⠀⠎⠕⠥⠝⠙⠀⠕⠋⠀⠍⠥⠎⠊⠉⠠⠄', '3語以上は大文字パッセージ符と大文字終止符');
  eq(U('2023'), '⠼⠃⠚⠃⠉');
  eq(U('3.14'), '⠼⠉⠲⠁⠙', '小数点 ⠲');
  eq(U('50,000'), '⠼⠑⠚⠂⠚⠚⠚', '桁区切り ⠂');
  eq(U('8m 95cm'), '⠼⠓⠍⠀⠼⠊⠑⠰⠉⠍', '数字の後の a〜j に１級記号符');
  eq(U('3D'), '⠼⠉⠠⠙');
  eq(U('“No,” said Paul.'), '⠦⠠⠝⠕⠂⠴⠀⠎⠁⠊⠙⠀⠠⠏⠁⠥⠇⠲');
  eq(U('sandwich(es)'), '⠎⠁⠝⠙⠺⠊⠉⠓⠐⠣⠑⠎⠐⠜');
  eq(U('café'), '⠉⠁⠋⠘⠌⠑', '修飾符');
  eq(U('À La Carte'), '⠠⠘⠡⠁⠀⠠⠇⠁⠀⠠⠉⠁⠗⠞⠑');
  // liblouis と同じになることを確かめた例
  eq(U('SDGs'), '⠠⠠⠎⠙⠛⠠⠄⠎', '大文字の後に小文字が続くときは大文字終止符');
  eq(U('$12.50 50% A/B'), '⠈⠎⠼⠁⠃⠲⠑⠚⠀⠼⠑⠚⠨⠴⠀⠠⠁⠸⠌⠠⠃');
  eq(U('[x] — ok...'), '⠨⠣⠭⠨⠜⠀⠠⠤⠀⠕⠅⠲⠲⠲');
  eq(U('CHAPTER XIV MINA HARKER’S JOURNAL 2'), '⠠⠠⠠⠉⠓⠁⠏⠞⠑⠗⠀⠭⠊⠧⠀⠍⠊⠝⠁⠀⠓⠁⠗⠅⠑⠗⠄⠎⠀⠚⠕⠥⠗⠝⠁⠇⠠⠄⠀⠼⠃', '数字だけの語は大文字の続きを切らない');
  // 点字から英文へ
  for (const t of ['THE SOUND OF MUSIC', 'Louis Braille', '50,000 and 3.14', 'NASA’s 3D map', '“No,” said Paul.', 'café', 'sandwich(es)', 'SDGs'])
    eq(E.englishFromBraille(U(t), true).replace(/’/g, "'"), t.replace(/’/g, "'"), '読み戻し ' + t);

  // 一般の日本語の文章：アクセント符 ⠈（日本点字委員会 2023年）
  eq(E.englishBraille('café', false), '⠉⠁⠋⠈⠑');
  eq(E.englishFromBraille('⠉⠁⠋⠈⠑', false), 'café');

  // 日本語の文中（手引の例）
  eq(cells('new の反意語は old。'), '⠦⠝⠑⠺⠴⠀⠎⠀⠥⠴⠃⠐⠪⠄⠀⠦⠕⠇⠙⠴⠲', '英単語は外国語引用符、閉じの後は1マスあけ');
  eq(cells('経済学（economics）を学んだ。'), '⠫⠃⠐⠱⠃⠐⠡⠩⠶⠦⠑⠉⠕⠝⠕⠍⠊⠉⠎⠴⠶⠔⠀⠵⠅⠴⠐⠕⠲');
  eq(cells('U ターンする'), '⠰⠠⠥⠀⠕⠒⠴⠀⠹⠙', '文字として使うアルファベットは外字符');
  eq(cells('ALT'), '⠰⠠⠠⠁⠇⠞');
  eq(cells('SDGs'), '⠰⠠⠠⠎⠙⠛⠰⠎');
  assert.ok(cells('iPhone を買った').startsWith('⠦⠊⠠⠏⠓⠕⠝⠑⠴⠀'), '公式データ：英単語は1語でも外国語引用符'); n++;
  assert.ok(cells('café に行った').startsWith('⠦⠉⠁⠋⠈⠑⠴'), 'アクセント記号の付いた文字は外字符では書けない'); n++;
  assert.ok(cells('2000kcal').endsWith('⠰⠅⠉⠁⠇'), '単位は外字符'); n++;
  assert.ok(cells('id を入力').startsWith('⠰⠊⠙'), '略語は外字符'); n++;
  // 大文字だけの語：語として読むもの（LINE・WEB・ZUMBA・ローマ字の NAGOYA）は外国語引用符、略語（NHK・URL・FAX・DAISY）は外字符
  // （公式の点字データ：⟪LINE⟫ 283：LINE（外字符）14、⟪WEB⟫ 59：5、⟪ZUMBA⟫ 158：5）
  assert.ok(cells('LINEで予約').startsWith('⠦⠠⠠⠇⠊⠝⠑⠴⠀'), 'LINE'); n++;
  assert.ok(cells('WEB申込').startsWith('⠦⠠⠠⠺⠑⠃⠴⠀'), 'WEB'); n++;
  eq(cells('I LOVE NAGOYA'), '⠦⠠⠊⠀⠠⠠⠇⠕⠧⠑⠀⠠⠠⠝⠁⠛⠕⠽⠁⠴', '英語の語句（1文字の大文字は ⠠）');
  eq(cells('NAGOYA'), '⠦⠠⠠⠝⠁⠛⠕⠽⠁⠴', 'ローマ字の語');
  assert.ok(cells('NHKの番組').startsWith('⠰⠠⠠⠝⠓⠅⠀'), '略語'); n++;
  assert.ok(cells('URLを入力').startsWith('⠰⠠⠠⠥⠗⠇⠀'), '略語'); n++;
  assert.ok(cells('DAISY図書').startsWith('⠰⠠⠠⠙⠁⠊⠎⠽⠀'), '略語（読める形でも略語）'); n++;
  eq(cells('FAX 261-0535'), '⠰⠠⠠⠋⠁⠭⠀⠼⠃⠋⠁⠤⠼⠚⠑⠉⠑', '番号の前の FAX は外字符（手本は FAX のまま 27：1。ファクスにしない）');
  // 番号のハイフン（公式データ：Q１－３－１ は ⠟⠼⠁⠤⠼⠉⠤⠼⠁）は数式にしない
  assert.ok(cells('Q１－３－１．').includes('⠟⠼⠁⠤⠼⠉⠤⠼⠁⠲'), 'Q番号'); n++;
  // 点字から読み戻すとき（公式の点字データで見つかった形）
  const back = (lines) => { const st = {}; return lines.map(l => E.brailleToKana(l, st)).join('\n'); };
  eq(back(['⠔⠔⠀⠪⠒⠻⠃⠀⠦⠠⠏⠗⠑⠎⠎⠀', '⠗⠑⠇⠑⠁⠎⠑⠴⠀⠇⠀⠜⠙⠲']), '⁑ コーセイ ⟪Press ↩⟫\n⟪↪release⟫ ニ ヨル。', '行をまたぐ外国語引用符（続きの印 ↪・閉じていない印 ↩）');
  eq(back(['⠦⠠⠊⠞⠀⠴⠀⠛⠕⠕⠙⠲⠴⠀⠞']), '⟪It was good.⟫ ト', '縮約（グレード２）の was');
  eq(back(['⠦⠠⠧⠊⠝⠑⠇⠯⠤⠠⠠⠊⠊⠴']), '⟪Vineland-II⟫', '縮約 and');
  eq(back(['⠦⠠⠢⠞⠊⠞⠇⠑⠰⠞⠴']), '⟪Entitlement⟫', '縮約 en・ment');
  eq(back(['⠦⠠⠠⠇⠑⠛⠕⠶⠰⠠⠗⠶⠴']), '⟪LEGO(R)⟫', '英語の中の日本語のカッコ');
  // グレード２（liblouis の表で書いた英文を読み戻せる）
  eq(E.englishFromBraille2('⠠⠝⠕⠗⠀⠔⠀⠮⠀⠠⠎⠏⠻⠍⠀⠠⠱⠁⠇⠑⠀⠜⠑⠀⠐⠮⠀⠁⠝⠽⠀⠷⠀⠘⠹⠀⠃⠇⠎⠀⠷⠀⠃⠐⠕⠆'), 'Nor in the Sperm Whale are there any of those blinds of bone;');
  eq(E.englishFromBraille2('⠠⠊⠄⠇⠇⠀⠞⠑⠇⠇⠀⠽⠀⠭⠄⠎⠀⠛⠗⠞⠻⠀⠹⠁⠝⠀⠽⠗⠎⠲'), "I'll tell you it's greater than yours.");
  // グレード２（縮約）：文部科学省の手引の例と、UEB の縮約を使わない決まり
  const U2 = t => E.englishBraille(t, true, true);
  eq(U2('Learn from yesterday'), '⠠⠇⠑⠜⠝⠀⠋⠀⠽⠑⠌⠻⠐⠙', '手引の例');
  eq(U2('sandwich(es)'), '⠎⠯⠺⠊⠡⠐⠣⠑⠎⠐⠜');
  eq(U2('I like traveling.'), '⠠⠊⠀⠇⠀⠞⠗⠁⠧⠑⠇⠬⠲');
  eq(U2('I am in Nara.'), '⠠⠊⠀⠁⠍⠀⠔⠀⠠⠝⠜⠁⠲');
  eq(U2('in,'), '⠊⠝⠂', '下がり記号だけの語が句読符に接するときは縮約しない');
  eq(U2('being better best began'), '⠆⠬⠀⠃⠑⠞⠞⠻⠀⠃⠑⠌⠀⠆⠛⠁⠝', 'be は語の頭の音節のときだけ');
  eq(U2('hear dear'), '⠓⠑⠜⠀⠙⠑⠜', 'マスが同じなら下がり記号の少ない方（ear は e＋ar）');
  eq(U2('prisoner reckoned money'), '⠏⠗⠊⠎⠕⠝⠻⠀⠗⠑⠉⠅⠕⠝⠫⠀⠍⠐⠕⠽', 'one は語の区切りをまたがない');
  eq(U2('disappeared react reach reapply'), '⠲⠁⠏⠏⠑⠜⠫⠀⠗⠑⠁⠉⠞⠀⠗⠂⠡⠀⠗⠑⠁⠏⠏⠇⠽', 'dis＋母音、re-act・re-apply の ea は使わない');
  eq(U2("couldn't friends received quickly"), '⠉⠙⠝⠄⠞⠀⠋⠗⠎⠀⠗⠉⠧⠙⠀⠟⠅⠇⠽', '短形語から作った語');
  eq(U2('blinded goodness'), '⠃⠇⠔⠙⠫⠀⠛⠙⠰⠎', 'blind は母音の前では短形語にしない');
  eq(U2('St. b ab'), '⠠⠎⠞⠲⠀⠰⠃⠀⠰⠁⠃', '縮約語・短形語と同じ形になる文字');
  eq(U2('constructors'), '⠒⠌⠗⠥⠉⠞⠕⠗⠎');
  eq(U2('abbé Château'), '⠁⠆⠘⠌⠑⠀⠠⠡⠘⠩⠁⠞⠂⠥', 'アクセント付きの文字は縮約にふくめない');
  for (const t of ['Learn from yesterday', 'It was the best of times, it was the worst of times.', "I couldn't have said it better myself.", 'THE SOUND OF MUSIC', 'goodness gracious'])
    eq(E.englishFromBraille2(U2(t)), t, '縮約の読み戻し ' + t);
  // liblouis の UEB の試験データで確かめた書き方
  eq(U2('in'), '⠔', '下の縮約語（単独）');
  eq(U2('Come in, stay in.'), '⠠⠉⠕⠍⠑⠀⠊⠝⠂⠀⠌⠁⠽⠀⠊⠝⠲', '下の記号だけの並びにならないよう in, in. は縮約しない');
  eq(U2('mother-in-law'), '⠐⠍⠤⠔⠤⠇⠁⠺', '上の点のあるマスに接する in は縮約');
  eq(U2('Buy meat (enough for 2).'), '⠠⠃⠥⠽⠀⠍⠂⠞⠀⠐⠣⠢⠀⠿⠀⠼⠃⠐⠜⠲', 'カッコの中の enough');
  eq(U2('"Be safe."'), '⠦⠠⠃⠑⠀⠎⠁⠋⠑⠲⠴', '引用符に接する Be は縮約しない');
  eq(U2('B.C.'), '⠠⠃⠲⠠⠉⠲', '略語の文字は単独ではない');
  eq(U2('this/that'), '⠹⠊⠎⠸⠌⠹⠁⠞', 'スラッシュでつないだ語は単独ではない');
  eq(U2('He came 4th in the race.'), '⠠⠓⠑⠀⠉⠁⠍⠑⠀⠼⠙⠞⠓⠀⠔⠀⠮⠀⠗⠁⠉⠑⠲', '数字のあとの英字は縮約しない');
  eq(U2('report3.doc'), '⠗⠑⠏⠕⠗⠞⠼⠉⠲⠰⠙⠕⠉', '数の続きの小数点のあとの a〜j');
  eq(U2('⅜ = .375'), '⠼⠉⠌⠓⠀⠐⠶⠀⠼⠲⠉⠛⠑', '分数と小数点から始まる数');
  eq(U2('section B²'), '⠎⠑⠉⠰⠝⠀⠠⠃⠰⠔⠼⠃', '上付きの数字');
  eq(U2('corn − c + b = born'), '⠉⠕⠗⠝⠀⠐⠤⠀⠰⠉⠀⠐⠖⠀⠰⠃⠀⠐⠶⠀⠃⠕⠗⠝', 'マイナス記号');
  eq(U('αβγ ΠΒΦ'), '⠨⠁⠨⠃⠨⠛⠀⠠⠠⠨⠏⠨⠃⠨⠋', 'ギリシャ文字');
  eq(U('5′10″ ≠ ∞'), '⠼⠑⠶⠼⠁⠚⠶⠶⠀⠐⠶⠈⠱⠀⠼⠿', 'プライム・記号');
  console.log(`english: all passed (${n})`);
})().catch(e => { console.error(e); process.exit(1); });
