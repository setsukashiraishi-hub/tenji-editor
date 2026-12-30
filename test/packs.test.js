// 辞書・言語パックの仕組み：追加の辞書（読み）を重ねて使うこと、外国語の点字（liblouis）のつなぎ方
// 本物のパック（数十MB）はリポジトリに入れないので、ここでは小さな辞書と、点字を返すだけの代わりの関数で確かめる。
// packs/ にパックを置いてあるとき（手元で作ったとき）は、本物の辞書でも確かめる
const assert = require('assert');
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { getTokenizer, engine: E } = require('./harness');

(async () => {
  const tk = await getTokenizer();
  const fallback = surf => { let o = ''; for (const ch of surf) { const t = tk.tokenize(ch)[0]; if (t && t.reading && t.reading !== '*') o += t.reading; else return null; } return o; };
  const kana = s => E.sumijiToKana(s, x => tk.tokenize(x), { fallback }).kana;
  let n = 0;
  const eq = (a, b, m) => { assert.strictEqual(a, b, m); n++; };

  // 辞書がないときは今までどおり
  eq(E.lexIds().length, 0);
  const plain = kana('相模国の任命権者');
  // 小さな辞書を2つ重ねる（見出しの順に並べる。# の行は説明）
  const A = ['# テスト用の地名', '相模国\tサガミノクニ\t\tL\t\tm\t13', '藤原宮\tフジワラノミヤ\t\tL\t\tm\t12'].join('\n') + '\n';
  const B = ['# テスト用の人名と一般の語', '任命権者\tニンメイケンジャ\t\tN\t\tm\t3', '源頼朝\tミナモトノヨリトモ\t\tP\t\tm\t15', '追納\tツイノウ\tツイノー\tN\t\tm\t15'].join('\n') + '\n';
  eq(E.loadLexicon(A, 'test-a'), 2, '説明の行は数えない');
  eq(E.loadLexicon(B, 'test-b'), 3);
  eq(E.lexIds().join(','), 'test-a,test-b');
  eq(E.lexGet('相模国').reading, 'サガミノクニ');
  eq(E.lexGet('なし'), null);

  // 1字の見出しは、お＋名前・名前＋さん のときだけ使う（識 サトル を「知らず識らず」に付けない）。御＋ふつうの語 は人名にしない
  {
    const C = ['# テスト用', '御主人\tミウシ\t\tP\t\tm\t6', 'お延\tオノブ\t\tP\t\tm\t13', '識\tサトル\t\tP\t\tu\t13'].join('\n') + '\n';
    eq(E.loadLexicon(C, 'test-c'), 3);
    eq(kana('あなたは御主人ですから'), 'アナタワ ゴシュジンデスカラ', '御主人 は人名にしない');
    eq(kana('知らず識らず'), 'シラズ シラズ', '1字の名前の読みを ふつうの語に付けない');
    assert.ok(kana('お延の机').startsWith('オノブノ'), 'お＋1字の名前'); n++;
    E.loadLexicon('', 'test-c');
  }
  // 姓と名のあいだに空白のある人名の読み（Wikidata）・漢数字の入る人名・発音の列が空（＝読みと同じ）の見出し
  {
    const D = ['# テスト用', '井上厚史\tイノウエ アツシ\t\tP\t\tm\t4', '大内伸哉\tオオウチシンヤ\t\tP\t\tm\t4', '安倍晋三\tアベ シンゾウ\tアベ シンゾー\tP\t\tm\t4', '安達二十三\tアダチ ハタゾウ\tアダチ ハタゾー\tP\t\tm\t4', '御宿町\tオンジュクマチ\t\tL\t\tm\t4', '三日月\tサンニチゲツ\t\tN\t\tm\t4', '粘度\tネンド\t\tN\t\tm\t5', '導波路\tドウハロ\tドーハロ\tN\t\tm\t5', '十六夜咲夜\tイザヨイ サクヤ\t\tP\t\tm\t4', '二十八\tツチヤ\t\tP\t\tm\t4'].sort().join('\n') + '\n';
    eq(E.loadLexicon(D, 'test-d'), 10);
    eq(kana('十六夜咲夜が'), 'イザヨイ サクヤガ', '漢数字で始まる人名（姓と名のあいだに空白のある読み）');
    eq(kana('平成二十八年'), 'ヘイセイ 28ネン', '漢数字だけの見出しは数に付けない');
  }
  {
    // 切ると接尾語・「ヶ」・1字だけが残る見出しは1語にする。ひらがなだけの語は切らない
    const D = ['御園橋\tミソノバシ\t\tL\t\tm\t4', '姫ヶ池\tヒメガイケ\t\tL\t\tm\t4', '易疲労\tイヒロウ\tイヒロー\tN\t\tm\t5', '水ようかん\tミズヨウカン\tミズヨーカン\tN\t\tm\t5', '受変電設備\tジュヘンデンセツビ\t\tN\t\tm\t5'].sort().join('\n') + '\n';
    eq(E.loadLexicon(D, 'test-e'), 5);
    eq(kana('受変電設備に'), 'ジュヘンデン セツビニ', '頭の1字は、すぐ後ろの語とだけ1語にする');
    eq(kana('御園橋'), 'ミソノバシ', '御園｜橋 を ミソノ バシ にしない');
    eq(kana('姫ヶ池通'), 'ヒメガイケドオリ', '姫｜ヶ池 を切らない');
    eq(kana('易疲労性'), 'イヒローセイ', '易｜疲労 を切らない');
    eq(kana('冷えた水ようかん'), 'ヒエタ ミズヨーカン', 'ひらがなの語を切らない');
    E.loadLexicon('', 'test-e');
    eq(kana('粘度を測る'), 'ネンドヲ ハカル', '辞書が動詞・形容詞の語幹に分けた漢語（粘｜度）');
    eq(kana('導波路の設計'), 'ドーハロノ セッケイ', '発音の列の長音');
    eq(kana('井上厚史さんが来た'), 'イノウエ アツシ サンガ キタ', '姓と名のあいだをあけ、発音の列が空なら読みのまま（イノーエ にしない）');
    eq(kana('大内伸哉の本'), 'オオウチ シンヤノ ホン');
    eq(kana('安倍晋三元首相'), 'アベ シンゾー モト シュショー', '漢数字の入る人名・人名のあとの 元');
    eq(kana('安達二十三の'), 'アダチ ハタゾーノ');
    assert.ok(!/サンニチゲツ/.test(kana('三日月の夜')), '普通名詞の見出しは漢数字の語に付けない'); n++;
    E.loadLexicon(null, 'test-d');
  }
  // 字にない「の」が入る読みは「の」のあとで区切る（公式の点字：サガミノ クニ、フジワラノ ミヤ）
  eq(kana('相模国（神奈川県）に'), 'サガミノ クニ（カナガワケン）ニ');
  eq(kana('藤原宮の跡'), 'フジワラノ ミヤノ アト');
  eq(kana('源頼朝が'), 'ミナモトノ ヨリトモガ');
  // 字の読みが「ノ」で始まるときは区切らない（追納 ツイノー）
  eq(kana('追納する'), 'ツイノー スル');
  // 一部だけを直すときは、接尾語などの品詞のままで、分かち書きを変えない
  assert.ok(!/ニンメイケン ジャ/.test(kana('任命権者の')), '任命権者を区切らない'); n++;
  // 辞書を外すと元に戻る
  E.loadLexicon(null, 'test-a'); E.loadLexicon(null, 'test-b');
  eq(E.lexIds().length, 0);
  eq(kana('相模国の任命権者'), plain);

  // PDF の均等割り付けで1字ずつあいた文は詰める
  eq(kana('こ の ほ か 、 使 用 者 に よ る 障 害 者 虐 待 に つ い て は'), 'コノ ホカ、 シヨーシャニ ヨル ショーガイシャ ギャクタイニ ツイテワ');

  // 外国語の点字：代わりの関数でつなぎ方を確かめる
  const FAKE = { '안녕하세요': '⠣⠒⠉⠻⠚⠠⠝⠬', 'Спасибо': '⠎⠏⠁⠎⠊⠃⠕', 'Bonjour le monde': '⠨⠃⠕⠝⠚⠕⠥⠗⠀⠇⠑⠀⠍⠕⠝⠙⠑' };
  E.setForeign({ forward: (t, table) => FAKE[t] || null, back: (c, table) => Object.keys(FAKE).find(k => FAKE[k] === c) || null,
    scripts: { hangul: 'ko-g2.ctb', cyrillic: 'ru-litbrl.ctb' }, doc: 'fr-bfu-comp6.utb', name: t => t });
  // 日本語の文の中のハングル・キリル文字は、外国語引用符の中にその言語の点字で書く
  eq(E.kanaToBraille(kana('「안녕하세요」と言った')).cells, '⠤⠦⠣⠒⠉⠻⠚⠠⠝⠬⠴⠤⠞⠀⠃⠂⠕');
  eq(E.kanaToBraille('Спасибо').cells, '⠦⠎⠏⠁⠎⠊⠃⠕⠴');
  const fp = E.sumijiToKana('안녕하세요', x => tk.tokenize(x), { fallback }).foreign;
  eq(fp.length, 1); eq(fp[0].table, 'ko-g2.ctb', '外国語の一覧に、使った表を入れる');
  // 文書の言語が外国語のとき：行の頭に DOC_MARK
  eq(E.kanaToBraille(E.DOC_MARK + 'Bonjour le monde').cells, '⠨⠃⠕⠝⠚⠕⠥⠗⠀⠇⠑⠀⠍⠕⠝⠙⠑');
  const nr = E.kanaToBraille(E.DOC_MARK + 'Inconnu');
  eq(nr.cells, ''); eq(nr.unknown.length, 1, '点字にできないときは知らせる');
  E.setForeign(null);
  eq(E.kanaToBraille('안녕').cells, '⠿⠿', 'パックがないときは今までどおり');

  // 本物のパック（packs/ にあるとき）
  const P = path.join(__dirname, '../packs/ja');
  if (fs.existsSync(path.join(P, 'ja-places.tsv.gz'))) {
    for (const id of ['ja-words', 'ja-people', 'ja-places', 'ja-names']) E.loadLexicon(zlib.gunzipSync(fs.readFileSync(path.join(P, id + '.tsv.gz'))).toString('utf8'), id);
    eq(kana('栗東市の金勝で'), 'リットーシノ コンゼデ');
    eq(kana('相模国に'), 'サガミノ クニニ');
    eq(kana('任命権者は'), 'ニンメイケンシャワ', '公式の点字で確かめて、大きな辞書の読み（ケンジャ）を使わない');
    for (const id of E.lexIds()) E.loadLexicon(null, id);
  }
  console.log(`packs: all passed (${n})`);
})().catch(e => { console.error(e); process.exit(1); });
