/*
 * 点訳エンジン
 *  - 墨字（漢字かな交じり）→ 点字仮名遣い・分かち書き（kuromoji の解析結果を使用）
 *  - かな（分かち書き済み）→ 6点点字（Unicode 点字 U+2800〜）
 *  - 6点点字 → かな（墨字起こし）
 * 点字の表記は『日本点字表記法』『点訳のてびき』の基本ルールに沿っています。
 * 特殊音・拗音の対応表は bes2kana-for-checking（MIT License）を参考にしています。
 */
(function (root) {
  'use strict';
  // 設定・辞書・表が変わった回数（画面の側で、行ごとに覚えた変換結果を使ってよいかを見分ける）
  let CONFIG_VER = 0;

  // ---------- 基本の点字表 ----------
  const BASE = { __proto__: null,
    'ア': '⠁', 'イ': '⠃', 'ウ': '⠉', 'エ': '⠋', 'オ': '⠊',
    'カ': '⠡', 'キ': '⠣', 'ク': '⠩', 'ケ': '⠫', 'コ': '⠪',
    'サ': '⠱', 'シ': '⠳', 'ス': '⠹', 'セ': '⠻', 'ソ': '⠺',
    'タ': '⠕', 'チ': '⠗', 'ツ': '⠝', 'テ': '⠟', 'ト': '⠞',
    'ナ': '⠅', 'ニ': '⠇', 'ヌ': '⠍', 'ネ': '⠏', 'ノ': '⠎',
    'ハ': '⠥', 'ヒ': '⠧', 'フ': '⠭', 'ヘ': '⠯', 'ホ': '⠮',
    'マ': '⠵', 'ミ': '⠷', 'ム': '⠽', 'メ': '⠿', 'モ': '⠾',
    'ヤ': '⠌', 'ユ': '⠬', 'ヨ': '⠜',
    'ラ': '⠑', 'リ': '⠓', 'ル': '⠙', 'レ': '⠛', 'ロ': '⠚',
    'ワ': '⠄', 'ヰ': '⠆', 'ヱ': '⠖', 'ヲ': '⠔', 'ン': '⠴',
    'ッ': '⠂', 'ー': '⠒'
  };
  const DAKU_SRC = { __proto__: null,
    'ガ': 'カ', 'ギ': 'キ', 'グ': 'ク', 'ゲ': 'ケ', 'ゴ': 'コ',
    'ザ': 'サ', 'ジ': 'シ', 'ズ': 'ス', 'ゼ': 'セ', 'ゾ': 'ソ',
    'ダ': 'タ', 'ヂ': 'チ', 'ヅ': 'ツ', 'デ': 'テ', 'ド': 'ト',
    'バ': 'ハ', 'ビ': 'ヒ', 'ブ': 'フ', 'ベ': 'ヘ', 'ボ': 'ホ',
    'ヴ': 'ウ'
  };
  const HANDAKU_SRC = { __proto__: null, 'パ': 'ハ', 'ピ': 'ヒ', 'プ': 'フ', 'ペ': 'ヘ', 'ポ': 'ホ' };

  // 2文字の拗音・特殊音（前置符 + 基本の仮名）
  const COMBOS = [
    ['⠈', { // 拗音符
      'キャ': 'カ', 'キュ': 'ク', 'キョ': 'コ', 'シャ': 'サ', 'シュ': 'ス', 'ショ': 'ソ',
      'チャ': 'タ', 'チュ': 'ツ', 'チョ': 'ト', 'ニャ': 'ナ', 'ニュ': 'ヌ', 'ニョ': 'ノ',
      'ヒャ': 'ハ', 'ヒュ': 'フ', 'ヒョ': 'ホ', 'ミャ': 'マ', 'ミュ': 'ム', 'ミョ': 'モ',
      'リャ': 'ラ', 'リュ': 'ル', 'リョ': 'ロ',
      'イェ': 'エ', 'キェ': 'ケ', 'スィ': 'シ', 'シェ': 'セ', 'ティ': 'チ', 'チェ': 'テ',
      'ニェ': 'ネ', 'ヒェ': 'ヘ'
    }],
    ['⠘', { // 拗濁音符
      'ギャ': 'カ', 'ギュ': 'ク', 'ギョ': 'コ', 'ジャ': 'サ', 'ジュ': 'ス', 'ジョ': 'ソ',
      'ヂャ': 'タ', 'ヂュ': 'ツ', 'ヂョ': 'ト', 'ビャ': 'ハ', 'ビュ': 'フ', 'ビョ': 'ホ',
      'ギェ': 'ケ', 'ズィ': 'シ', 'ジェ': 'セ', 'ディ': 'チ', 'ヂェ': 'テ', 'ビェ': 'ヘ'
    }],
    ['⠨', { // 拗半濁音符
      'ピャ': 'ハ', 'ピュ': 'フ', 'ピョ': 'ホ', 'テュ': 'ツ', 'フュ': 'ユ', 'フョ': 'ヨ'
    }],
    ['⠸', { 'デュ': 'ツ', 'ヴュ': 'ユ', 'ヴョ': 'ヨ' }],
    ['⠢', { // 合拗音符
      'ウィ': 'イ', 'ウェ': 'エ', 'ウォ': 'オ', 'クァ': 'カ', 'クィ': 'キ', 'クェ': 'ケ', 'クォ': 'コ',
      'ツァ': 'タ', 'ツィ': 'チ', 'ツェ': 'テ', 'ツォ': 'ト',
      'ファ': 'ハ', 'フィ': 'ヒ', 'フェ': 'ヘ', 'フォ': 'ホ',
      'トゥ': 'ツ' // トゥモロー ⠢⠝⠾⠚⠒（文部科学省『点字学習指導の手引』第6章。手本の点字 ⠢⠝⠒ 8：⠞⠘⠉⠒ 0）
    }],
    ['⠲', { // 合拗濁音符
      'グァ': 'カ', 'グィ': 'キ', 'グェ': 'ケ', 'グォ': 'コ',
      'ヴァ': 'ハ', 'ヴィ': 'ヒ', 'ヴェ': 'ヘ', 'ヴォ': 'ホ',
      'ドゥ': 'ツ' // ヒンドゥー ⠧⠴⠲⠝⠒（トゥ ⠢⠝ の濁り。手本の点字 ⠧⠴⠲⠝ 2：⠧⠴⠐⠞⠘⠉ 0）
    }]
  ];
  // 単独で現れる小書き文字（拗濁音符 + 母音など）
  const SMALL = { __proto__: null, 'ァ': 'ア', 'ィ': 'イ', 'ゥ': 'ウ', 'ェ': 'エ', 'ォ': 'オ', 'ャ': 'ヤ', 'ュ': 'ユ', 'ョ': 'ヨ', 'ヮ': 'ワ' };

  const DIGIT = { __proto__: null, '1': '⠁', '2': '⠃', '3': '⠉', '4': '⠙', '5': '⠑', '6': '⠋', '7': '⠛', '8': '⠓', '9': '⠊', '0': '⠚' };
  // 表（語や記号をキーに引く入れ物）は { __proto__: null, … } で作り、Object の組み込みの名前（valueOf・toString・constructor）を持たせない
  // （「Integer.valueOf(iv1)」の valueOf を語の表で引くと関数が返って止まっていた。Wikipedia の文で見つけた）
  const LETTER = { __proto__: null };
  'abcdefghijklmnopqrstuvwxyz'.split('').forEach((ch, i) => {
    LETTER[ch] = '⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠅⠇⠍⠝⠕⠏⠟⠗⠎⠞⠥⠧⠺⠭⠽⠵'[i];
  });

  const SIGN = { __proto__: null,
    NUM: '⠼', FOREIGN: '⠰', CAP: '⠠', TSUNAGI: '⠤', BLANK: '⠀', UNKNOWN: '⠿'
  };
  // ア行・ラ行（数字と同じ形になる仮名）
  const NUMLIKE_KANA = new Set('アイウエオラリルレロ'.split(''));

  const PUNCT = { __proto__: null,
    '。': '⠲', '．': '⠲', '、': '⠰', '，': '⠰',
    '？': '⠢', '?': '⠢', '！': '⠖', '!': '⠖', '・': '⠐',
    '「': '⠤', '」': '⠤', '『': '⠰⠤', '』': '⠤⠆',
    '（': '⠶', '）': '⠶', '(': '⠶', ')': '⠶',
    '〔': '⠐⠶', '〕': '⠶⠂', '［': '⠐⠶', '］': '⠶⠂', '[': '⠐⠶', ']': '⠶⠂', '【': '⠐⠶', '】': '⠶⠂',
    '⦅': '⠶⠶', '⦆': '⠶⠶', // 点訳者挿入符（点訳のてびき第4版の形）
    '｟': '⠰⠶', '｠': '⠶⠆', // 二重カッコ
    '“': '⠤', '”': '⠤', // “ ” は「」と同じ第1カギ（公式の点字データ）
    '〈': '⠰⠄', '〉': '⠠⠆', '《': '⠰⠄', '》': '⠠⠆', '＜': '⠰⠄', '＞': '⠠⠆',
    // ：は第1小見出し符（⠠⠤＋1マスあけ）。数字のあいだの : だけはコロン（⠐⠂）
    '：': '⠠⠤', ':': '⠐⠂', '※': '⠰⠆', '％': '⠰⠏',
    // 星印（第1 ⠔⠔・第2 ⠢⠢・第3 ⠠⠢）、伏せ字（○ △ □ × その他）、指示符（第1 ⠐⠤ … ⠤⠂）
    '⁂': '⠢⠢', '⁎': '⠠⠢', '○': '⠐⠵', '△': '⠐⠷', '□': '⠐⠽', '╳': '⠐⠿', '◌': '⠐⠾',
    '〖': '⠐⠤', '〗': '⠤⠂', '＆': '⠰⠯', '&': '⠰⠯', '＃': '⠰⠩', '#': '⠰⠩', '-': '⠤', '－': '⠤', '‐': '⠤', '‑': '⠤', '–': '⠤',
    '<': '⠰⠄', '>': '⠠⠆', '⁑': '⠔⠔',
    // 斜線・矢印
    '/': '⠌', '／': '⠌', '→': '⠒⠒⠕', '⇒': '⠒⠒⠕', '←': '⠪⠒⠒', '↔': '⠪⠒⠒⠕',
    // 数式の中の記号（数字にはさまれたときだけ記号のまま残す。ほかは読み替える）
    '+': '⠢', '×': '⠡', '÷': '⠌', '＝': '⠒⠒', '−': '⠔',
    // 英文の句読点
    '.': '⠲', ',': '⠰', ';': '⠆', '；': '⠆'
  };

  // 墨字の1行 → かな（分かち書き）。全角スペースの区切りは2マスあけにする
  // 日本語・英語以外の外国語（点字の書き方が言語ごとに違うので、点訳者に確かめてもらう）
  const FOREIGN = [
    [/[A-Za-zÀ-ÖØ-öø-ɏḀ-ỿ]*[À-ÖØ-öø-ɏḀ-ỿ][A-Za-zÀ-ÖØ-öø-ɏḀ-ỿ]*/g, 'アクセント記号つきの外国語（フランス語・ドイツ語・スペイン語など）', ''],
    [/[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f\ua960-\ua97f\ud7b0-\ud7ff]+/gu, 'ハングル（韓国・朝鮮語）', 'hangul'],
    [/[\u0400-\u052f\u2de0-\u2dff\ua640-\ua69f\u1c80-\u1c8f]+/gu, 'キリル文字（ロシア語など）', 'cyrillic'],
    [/[\u0370-\u03ff\u1f00-\u1fff]{4,}/gu, 'ギリシャ文字（ギリシャ語）', 'greek'],
    [/[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff]+/gu, 'アラビア文字', 'arabic'],
    [/[\u0590-\u05ff\ufb1d-\ufb4f]+/gu, 'ヘブライ文字', 'hebrew'],
    [/[\u0e00-\u0e7f]+/gu, 'タイ文字', 'thai'],
    [/[\u0e80-\u0eff]+/gu, 'ラオ文字', 'lao'],
    [/[\u0900-\u097f\ua8e0-\ua8ff]+/gu, 'デーヴァナーガリー（ヒンディー語など）', 'devanagari'],
    [/[\u0980-\u09ff]+/gu, 'ベンガル文字', 'bengali'],
    [/[\u0a00-\u0a7f]+/gu, 'グルムキー文字（パンジャブ語）', 'gurmukhi'],
    [/[\u0a80-\u0aff]+/gu, 'グジャラート文字', 'gujarati'],
    [/[\u0b00-\u0b7f]+/gu, 'オリヤー文字', 'oriya'],
    [/[\u0b80-\u0bff]+/gu, 'タミル文字', 'tamil'],
    [/[\u0c00-\u0c7f]+/gu, 'テルグ文字', 'telugu'],
    [/[\u0c80-\u0cff]+/gu, 'カンナダ文字', 'kannada'],
    [/[\u0d00-\u0d7f]+/gu, 'マラヤーラム文字', 'malayalam'],
    [/[\u0d80-\u0dff]+/gu, 'シンハラ文字', 'sinhala'],
    [/[\u0f00-\u0fff]+/gu, 'チベット文字', 'tibetan'],
    [/[\u1000-\u109f\uaa60-\uaa7f\ua9e0-\ua9ff]+/gu, 'ビルマ文字（ミャンマー語）', 'myanmar'],
    [/[\u10a0-\u10ff\u2d00-\u2d2f\u1c90-\u1cbf]+/gu, 'ジョージア文字', 'georgian'],
    [/[\u1200-\u139f\u2d80-\u2ddf\uab00-\uab2f]+/gu, 'エチオピア文字（ゲエズ文字）', 'ethiopic'],
    [/[\u13a0-\u13ff\uab70-\uabbf]+/gu, 'チェロキー文字', 'cherokee'],
    [/[\u1400-\u167f\u18b0-\u18ff]+/gu, 'カナダ先住民音節文字（イヌクティトゥット語など）', 'syllabics'],
    [/[\u1780-\u17ff\u19e0-\u19ff]+/gu, 'クメール文字（カンボジア語）', 'khmer'],
    [/[\u1800-\u18af]+/gu, 'モンゴル文字', 'mongolian'],
    [/[\u0531-\u058a\ufb13-\ufb17]+/gu, 'アルメニア文字', 'armenian'],
    [/[\u0700-\u074f\u0860-\u086f]+/gu, 'シリア文字', 'syriac'],
    [/[\u0780-\u07bf]+/gu, 'ターナ文字（ディベヒ語）', 'thaana'],
    [/[\u07c0-\u07ff]+/gu, 'ンコ文字', 'nko'],
    [/[\u2d30-\u2d7f]+/gu, 'ティフィナグ文字（ベルベル語）', 'tifinagh'],
    [/[\u3100-\u312f\u31a0-\u31bf]+/gu, '注音符号（中国語の発音）', 'bopomofo'],
    [/[\ua000-\ua4cf]+/gu, 'イ文字（彝語）', 'yi'],
    [/[\ua500-\ua63f]+/gu, 'ヴァイ文字', 'vai'],
    [/[\u2c80-\u2cff]+/gu, 'コプト文字', 'coptic'],
    [/[\u16a0-\u16ff]+/gu, 'ルーン文字', 'runic'],
    [/[\u1681-\u169c]+/gu, 'オガム文字', 'ogham'],
    [/[\ua980-\ua9df]+/gu, 'ジャワ文字', 'javanese'],
    [/[\u1b00-\u1b7f]+/gu, 'バリ文字', 'balinese'],
    [/[\u1700-\u171f]+/gu, 'バイバイン文字（タガログ語）', 'tagalog'],
  ];
  // ---------- 外国語の点字（「外国語の点字」パック＝liblouis をダウンロードしたとき）----------
  // XL = { forward(text, table) → 点字 | null, back(cells, table) → 文字 | null, doc: 文書全体の言語の表, scripts: { hangul: 表, … }, name(表) → 名前 }
  // 日本語の文の中のハングル・キリル文字などは、その言語の点字で外国語引用符（⠦ … ⠴）の中に書く
  let XL = null;
  const setForeign = x => { XL = x || null; CONFIG_VER++; };
  const DOC_MARK = '\ue0f1'; // 行の頭にあれば、この行は文書の言語（外国語）で書く
  const SCRIPT_RE = { __proto__: null,
    hangul: /[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f\ua960-\ua97f\ud7b0-\ud7ff]/u,
    cyrillic: /[\u0400-\u052f\u2de0-\u2dff\ua640-\ua69f\u1c80-\u1c8f]/u,
    greek: /[\u0370-\u03ff\u1f00-\u1fff]/u,
    arabic: /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/u,
    hebrew: /[\u0590-\u05ff\ufb1d-\ufb4f]/u,
    thai: /[\u0e00-\u0e7f]/u,
    lao: /[\u0e80-\u0eff]/u,
    devanagari: /[\u0900-\u097f\ua8e0-\ua8ff]/u,
    bengali: /[\u0980-\u09ff]/u,
    gurmukhi: /[\u0a00-\u0a7f]/u,
    gujarati: /[\u0a80-\u0aff]/u,
    oriya: /[\u0b00-\u0b7f]/u,
    tamil: /[\u0b80-\u0bff]/u,
    telugu: /[\u0c00-\u0c7f]/u,
    kannada: /[\u0c80-\u0cff]/u,
    malayalam: /[\u0d00-\u0d7f]/u,
    sinhala: /[\u0d80-\u0dff]/u,
    tibetan: /[\u0f00-\u0fff]/u,
    myanmar: /[\u1000-\u109f\uaa60-\uaa7f\ua9e0-\ua9ff]/u,
    georgian: /[\u10a0-\u10ff\u2d00-\u2d2f\u1c90-\u1cbf]/u,
    ethiopic: /[\u1200-\u139f\u2d80-\u2ddf\uab00-\uab2f]/u,
    cherokee: /[\u13a0-\u13ff\uab70-\uabbf]/u,
    syllabics: /[\u1400-\u167f\u18b0-\u18ff]/u,
    khmer: /[\u1780-\u17ff\u19e0-\u19ff]/u,
    mongolian: /[\u1800-\u18af]/u,
    armenian: /[\u0531-\u058a\ufb13-\ufb17]/u,
    syriac: /[\u0700-\u074f\u0860-\u086f]/u,
    thaana: /[\u0780-\u07bf]/u,
    nko: /[\u07c0-\u07ff]/u,
    tifinagh: /[\u2d30-\u2d7f]/u,
    bopomofo: /[\u3100-\u312f\u31a0-\u31bf]/u,
    yi: /[\ua000-\ua4cf]/u,
    vai: /[\ua500-\ua63f]/u,
    coptic: /[\u2c80-\u2cff]/u,
    runic: /[\u16a0-\u16ff]/u,
    ogham: /[\u1681-\u169c]/u,
    javanese: /[\ua980-\ua9df]/u,
    balinese: /[\u1b00-\u1b7f]/u,
    tagalog: /[\u1700-\u171f]/u
  };
  const scriptOf = c => { for (const k in SCRIPT_RE) if (SCRIPT_RE[k].test(c)) return k; return ''; };
  const scriptTable = k => (XL && XL.forward && XL.scripts && k && XL.scripts[k]) || '';
  function foreignParts(text) {
    const out = [];
    for (const [re, kind, script] of FOREIGN) for (const m of text.matchAll(re)) {
      const t = scriptTable(script);
      const approx = script === 'cyrillic' && Array.from(m[0]).some(ch => !CYR[ch] && !CYR[ch.normalize('NFD')[0]] && CYR_APPROX[ch] !== undefined);
      out.push(t ? { text: m[0], kind, table: t, tableName: XL.name ? XL.name(t) : t } : BUILTIN_SCRIPT[script] ? { text: m[0], kind, builtin: BUILTIN_SCRIPT[script].name + (approx ? '（表にない古い字・まれな字は近い字にして）' : '') } : { text: m[0], kind });
    }
    return out;
  }
  // 外国語の点字パックがないときに使う、エディタに入れてある文字の表（キリル文字。ロシア語の点字と、ウクライナ語・ベラルーシ語・セルビア語・マケドニア語などの字）
  // 字の形は liblouis の各言語の表（ru-litbrl・uk・bel・sr・mk）と同じ。大文字の印は付けない（ロシア語の点字の書き方）
  const CYR = { __proto__: null };
  ('а⠁б⠃в⠺г⠛д⠙е⠑ж⠚з⠵и⠊й⠯к⠅л⠇м⠍н⠝о⠕п⠏р⠗с⠎т⠞у⠥ф⠋х⠓ц⠉ч⠟ш⠱щ⠭ъ⠷ы⠮ь⠾э⠪ю⠳я⠫ё⠡' +
    'є⠜і⠽ї⠹ґ⠻ў⠬ћ⠩џ⠻ђ⠹ј⠚љ⠣њ⠫ќ⠌ѓ⠜ѕ⠳ѝ⠯ѣ⠜ѫ⠪ғ⠻қ⠽ҳ⠹' +
    // カザフ語（kk）・タタール語（tt）・バシキール語（ba）・サハ語（sah）の字
    'ә⠜ң⠩ө⠣ұ⠬ү⠌һ⠧җ⠻ҡ⠩ҫ⠌ҙ⠬ҕ⠹ҥ⠽').replace(/(.)(.)/g, (m, a, b) => { CYR[a] = b; CYR[a.toUpperCase()] = b; return ''; });
  // 点字の表にない古い字・まれな字は、近い字で書く（ѳ フィタ → ф、ѵ イジツァ → и、ҷ → ч など）。校正一覧で知らせる
  const CYR_APPROX = { __proto__: null, 'ѡ': 'о', 'ѥ': 'е', 'ѧ': 'я', 'ѩ': 'я', 'ѭ': 'ю', 'ѯ': 'кс', 'ѱ': 'пс', 'ѳ': 'ф', 'ѵ': 'и', 'ѷ': 'и', 'ѹ': 'у', 'ѻ': 'о', 'ѽ': 'о', 'ѿ': 'от',
    'ҁ': 'к', '҂': '', 'ҋ': 'й', 'ҍ': 'ь', 'ҏ': 'р', 'ҝ': 'к', 'ҟ': 'к', 'ҧ': 'п', 'ҩ': 'х', 'ҭ': 'т', 'ҵ': 'тц', 'ҷ': 'ч', 'ҹ': 'ч', 'ҽ': 'ч', 'ҿ': 'ч', 'ӏ': 'і',
    'ӄ': 'к', 'ӆ': 'л', 'ӈ': 'н', 'ӊ': 'н', 'ӌ': 'ч', 'ӎ': 'м', 'ӕ': 'ае', 'ӡ': 'з', 'ӷ': 'г', 'ӻ': 'г', 'ӽ': 'х', 'ӿ': 'х' };
  for (const k of Object.keys(CYR_APPROX)) if (k.toUpperCase() !== k) CYR_APPROX[k.toUpperCase()] = CYR_APPROX[k];
  CYR_APPROX['Ӏ'] = 'і';
  const cyrCells = ch => { const v = CYR[ch] || CYR[ch.normalize('NFD')[0]]; if (v) return v; const a = CYR_APPROX[ch]; return a === undefined ? null : Array.from(a).map(x => CYR[x]).join(''); };
  const BUILTIN_SCRIPT = { __proto__: null, cyrillic: { name: 'ロシア語の点字（エディタに入っている表）', cells: run => { let o = ''; for (const ch of run.normalize('NFC')) { const v = cyrCells(ch); if (v !== null) o += v; else if (/[ \u3000]/.test(ch)) o += '⠀'; else if (ch === '-') o += '⠤'; else if (ch === ',') o += '⠂'; else if (ch === '.') o += '⠲'; else return null; } return o; } } };
  // 外国語の文書の1行
  function foreignLine(text) {
    let cells = null;
    try { cells = XL && XL.forward && XL.doc ? XL.forward(text, XL.doc) : null; } catch (e) { cells = null; }
    if (cells == null) return { cells: '', unknown: text.trim() ? [text] : [], bad: text.trim() ? [0] : [], units: [{ text, cells: '' }], notReady: true };
    cells = cells.replace(/[ \u00a0]/g, '⠀');
    return { cells, unknown: [], bad: [], units: [{ text, cells }] };
  }

  // 行頭の番号・記号（見出しや箇条書きの「ア」「1」「（1）」「第1」）を、点字の書き方にする
  //  （1）→「（1）」＋1マス、ア／ア．→「ア。」＋1マス、1．→「1。」＋1マス、1・第1（後ろに空白）→＋2マス
  function lineLabel(text) {
    const zen = t => t.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
    let m;
    if ((m = /^[ 　]*[（(]([0-9０-９]+|[ア-ン])[）)][ 　]*(?=\S)/.exec(text))) return { kana: '（' + zen(m[1]) + '）', sep: ' ', rest: text.slice(m[0].length) };
    if ((m = /^[ 　]*([ア-ン])(?:[．.、][ 　]*|[ 　]+)(?=\S)/.exec(text))) return { kana: m[1] + '。', sep: ' ', rest: text.slice(m[0].length) };
    // 「1.1 背景」「2.3.1 詳細」：章・節の番号（数.数）のあとに空白があれば見出しの番号として区切る
    if ((m = /^[ 　]*([0-9０-９]+(?:[．.][0-9０-９]+)+)[ 　]+(?=[^ 　0-9０-９+\-−×÷=＝<>＜＞＋－/^√²³%％倍円人回≦≧≤≥≠≒≈≡±∓∈∉⊂∪∩→])/.exec(text)) && !UNIT_AFTER_RE.test(text.slice(m[0].length))) return { kana: zen(m[1]).replace(/．/g, '.'), sep: '  ', rest: text.slice(m[0].length) };
    // 全角の「５．１語の…」「２．2011年度…」「３．６点漢字…」：全角の ． のあとの数に語が続けば項目の番号（日本点字委員会の点字：⠼⠑⠲⠀⠼⠁⠐⠪⠎）
    if ((m = /^[ 　]*([0-9０-９]+)．(?=[0-9０-９]+(?:[一-鿿々ぁ-ゖァ-ヺ]|．))(?![0-9０-９]+[％倍億万円兆])/.exec(text))) return { kana: zen(m[1]) + '。', sep: ' ', rest: text.slice(m[0].length) };
    // 「1.5倍」「3.14」「0.5」のように . のすぐあとが数字なら小数（項目の番号にしない）
    if ((m = /^[ 　]*([0-9０-９]+)[．.](?![0-9０-９])[ 　]*(?=\S)/.exec(text))) return { kana: zen(m[1]) + '。', sep: ' ', rest: text.slice(m[0].length) };
    // 4けた以上の数（「2025 名古屋市」の年）は番号にしない
    // 「1 Pa = 1 N/m²」「1 MPa」：数のあとが2字以上の単位なら量（番号にしない。1字の大文字は「2 A = B」の番号のことがあるのでそのまま）
    if ((m = /^[ 　]*(第?)([0-9０-９]+)[ 　]+(?=\S)(?![+\-−×÷=＝<>＜＞＋－/^√²³≦≧≤≥≠≒≈≡±∓∈∉⊂∪∩→a-zΩΩ℃°%％]|[kMmGμ][ΩΩ]|:[ 　]*[0-9A-Za-zα-ω(])/.exec(text)) && (m[1] || m[2].length <= 3)
      && !(!m[1] && (m.u = UNIT_AFTER_RE.exec(text.slice(m[0].length))) && (m.u[0].length >= 2 || /^[A-Z][ 　]*[=＝][ 　]*[0-9]/.test(text.slice(m[0].length))))) return { kana: (m[1] ? 'ダイ' : '') + zen(m[2]), sep: '  ', rest: text.slice(m[0].length) };
    return null;
  }
  // ---------- 公式の点字データから学んだ分かち書き（js/spacing-data.js）----------
  // split: { 語: '区切った形' }（ホームページ → ホーム ページ）、join: { '語1 語2': 1 }（クルマ イス → クルマイス）
  // 公式の点字（厚生労働省・自治体の広報・日本語能力試験 など 約164万行）で、区切る形と続ける形の数を比べて決めたもの
  let SPACING = null;
  const loadSpacing = d => { SPACING = d ? { split: Object.assign(Object.create(null), d.split || {}), join: Object.assign(Object.create(null), d.join || {}), join2: Object.assign(Object.create(null), d.join2 || {}), split2: Object.assign(Object.create(null), d.split2 || {}), hira: Object.assign(Object.create(null), d.hira || {}) } : null; CONFIG_VER++; };
  loadSpacing(typeof TENJI_SPACING !== 'undefined' ? TENJI_SPACING : (typeof require === 'function' ? (() => { try { return require('./spacing-data.js'); } catch (e) { return null; } })() : null));
  // 日本点字委員会『日本の点字』の点字版で多い形（タイプ ライター、ライト ハウス、…ノミナラズ）
  if (SPACING) {
    Object.assign(SPACING.split, { 'タイプライター': 'タイプ ライター', 'アンダーライン': 'アンダー ライン', 'カセットテープ': 'カセット テープ',
      'コーテーションマーク': 'コーテーション マーク', 'クォーテーションマーク': 'クォーテーション マーク', 'クオーテーションマーク': 'クオーテーション マーク' });
    Object.assign(SPACING.join, { 'ノミ ナラズ': 1, 'テンジ ヨミ': 1, 'ゼン ジンルイ': 1, 'ワイ バーン': 1 }); // 全人類（小説の点字 22：0、全視情協の手本）
    // 名詞＋する の 損する・鍼する は区切る（手引 第6章 ソン□スル、ハリ□スル。点字データ ソン スル 125：23、ソン シナイ 9：0）
    // （存する ソンスル は1語なので、損する は語で分ける：contextReading）
    Object.assign(SPACING.split, { 'ハリスル': 'ハリ スル' });
    // ひらがなの家族の呼び名（「おとうさまおかあさまのお留守に」を おと｜うさ｜まお… と切らない。少年探偵団の点字 オトーサマ オカアサマノ）
    if (SPACING.hira) for (const [w, r] of [['おとうさま', 'オトーサマ'], ['おかあさま', 'オカアサマ'], ['おにいさま', 'オニイサマ'], ['おねえさま', 'オネエサマ'], ['おじいさま', 'オジイサマ'], ['おばあさま', 'オバアサマ']]) if (!SPACING.hira[w]) SPACING.hira[w] = r;
    // 書名のひらがなの語（日視連の点字図書目録：ケンコーノ トビラ、クセモノ、モーカイ コトハジメ、ヒメユリ ガクト、ウサコチャン）
    if (SPACING.hira) for (const [w, r] of [['とびら', 'トビラ'], ['くせもの', 'クセモノ'], ['あおぞら', 'アオゾラ'], ['ことはじめ', 'コトハジメ'], ['ひめゆり', 'ヒメユリ'], ['うさこ', 'ウサコ']]) if (!SPACING.hira[w]) SPACING.hira[w] = r;
  }
  // ---------- 読みの直しの表（js/read-fix.js）----------
  // 国立国会図書館「振り仮名注釈コーパス（青空文庫コーパス）」で、点訳の読みが多くの作品で同じに決まっているのに、
  // 辞書の読みが違う語（云った ユッタ → イッタ、曹操 ソーミサオ → ソーソー、殆んど ホトンドンド → ホトンド など）
  // FIX_W：1語（表記・品詞・細分類・今の読み → 直す読み。文脈 A=単独 C=熟語の中 R=決まりで読んだ語）
  // FIX_N：1字の漢字など（すぐ後ろの字で決める。古い送り仮名の「喰|べる」「怖|ろしい」など）
  // FIX_M：辞書が分けてしまう語（語の並び → 1語の読み）
  const FIX_W = new Map(), FIX_N = new Map(), FIX_M = new Map();
  function loadReadFix(d) {
    FIX_W.clear(); FIX_N.clear(); FIX_M.clear();
    if (d) {
      for (const line of (d.w || '').split('\n')) { const f = line.split('\t'); if (f.length >= 6) FIX_W.set(f.slice(0, 4).join('\t'), { to: f[4], cls: new Set(f[5].split(',')) }); }
      for (const line of (d.n || '').split('\n')) { const f = line.split('\t'); if (f.length >= 6) FIX_N.set(f.slice(0, 5).join('\t'), f[5]); }
      for (const line of (d.m || '').split('\n')) {
        const f = line.split('\t'); if (f.length < 3) continue;
        const parts = f[0].split('|'), joined = parts.join(''), e = { joined, to: f[1], cls: new Set(f[2].split(',')) };
        if (parts.length < 2) continue;
        const c0 = joined[0];
        if (!FIX_M.has(c0)) FIX_M.set(c0, []);
        FIX_M.get(c0).push(e);
      }
      for (const a of FIX_M.values()) a.sort((x, y) => y.joined.length - x.joined.length);
    }
    CONFIG_VER++;
    return FIX_W.size + FIX_N.size + FIX_M.size;
  }
  loadReadFix(typeof TENJI_READ_FIX !== 'undefined' ? TENJI_READ_FIX : (typeof require === 'function' ? (() => { try { return require('./read-fix.js'); } catch (e) { return null; } })() : null));
  // 語の後ろの助詞・助動詞（ネットワークデス → ネット ワークデス のように、前の語を表で引けるように外す）
  const SP_PARTICLE = /(ノデス|ノデ|ノニ|デショー|デシタ|ダッタ|ダロー|カラノ|カラモ|マデノ|マデニ|ヨリモ|ナドノ|ナドヲ|ナドガ|ナドニ|ナドモ|ナドデ|バカリ|クライ|グライ|デス|ナノ|ナラ|ダケ|ホド|シカ|コソ|サエ|ヘノ|トノ|デノ|カラ|マデ|ヨリ|デワ|ニワ|トワ|デモ|ニモ|トモ|ノワ|ナド|ダ|ヲ|ガ|ニ|ノ|ワ|デ|ト|モ|ヘ|ヤ)$/;
  const SP_WORD = /^[ァ-ヺー]+$/;
  function spStem(w) {
    if (SPACING.split[w] !== undefined || !SP_PARTICLE.test(w)) return [w, ''];
    const m = SP_PARTICLE.exec(w), st = w.slice(0, m.index);
    return st.length >= 2 ? [st, m[1]] : [w, ''];
  }
  // 語の前のカッコ・記号と、後ろの句読点・閉じカッコは外して表を引く（「ペットボトル、」も区切る）
  const SP_HEAD = /^[「『（(〔［【⦅｟“〈《⁑]+/, SP_TAIL = /[」』）)〕］】⦆｠”〉》][」』）)〕］】⦆｠”〉》ァ-ヺー、。，．・！？!?…‥]*$|[、。，．・！？!?…‥]+$/;
  // 接頭語のあとで区切った所の印（applySpacing で表を引いて前の語と続けないため。最後に消す）
  const NOJOIN = '\ue0fe';
  const NOSPLIT = '\ue0fd';
  // 点字図書の区切り表（キノカワ → キノ カワ：木の皮）で区切らない語（手引 第6章 キノカワ（紀ノ川））
  const NOSPLIT_WORDS = new Set(['紀ノ川', '紀の川']); // 点字図書の区切り表（SPACING.split）で区切らない語の印（副詞の そのうち ソノウチ）
  // 辞書にない長いカタカナの複合語（コロナウイルスワクチンコールセンター）を、知っているカタカナの語に分ける
  // （点字データ：コール センター 108：0、コロナ ウイルス 296：0、プラグイン ハイブリッド 1：0）
  // 語の候補は、分かち書きの表で区切って書かれている語（約4,300語）と、エディタの辞書（IPA辞書）の1語のカタカナの名詞（3字以上）
  // ひらがなだけで書いた名前（かどのえいこ・なかがわりえこ）を 名字と名前 に分ける（js/name-readings.js：IPADIC の 姓・名 の読み）。
  // 分け方が1つに決まるときだけ [名字, 名前]、決まらないとき（いぬじゅん・ながしんた）は null
  let NAME_READ = null;
  function hiraNameSplit(h) {
    if (!/^[ぁ-ゖー]{4,12}$/.test(h)) return null;
    if (!NAME_READ) {
      const nr = typeof TENJI_NAME_READINGS !== 'undefined' ? TENJI_NAME_READINGS : (typeof require === 'function' ? (() => { try { return require('./name-readings.js'); } catch (e) { return null; } })() : null);
      NAME_READ = nr ? { sei: new Set(nr.sei.split(' ')), mei: new Set(nr.mei.split(' ')) } : { sei: new Set(), mei: new Set() };
    }
    const K = h.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
    const c = []; for (let k = 2; k <= K.length - 2; k++) if (NAME_READ.sei.has(K.slice(0, k)) && NAME_READ.mei.has(K.slice(k))) c.push(k);
    return c.length === 1 ? [h.slice(0, c[0]), h.slice(c[0])] : null;
  }
  // 目録の「かどのえいこ作」「いもとようこ絵」「いしいももこ訳」：ひらがなの名前＋作・絵・訳 など
  const HIRA_AUTH_RE = /^([ぁ-ゖー]{4,12})(作|文|絵|訳|著|編|監修|詩|さく|ぶん|え|やく)(?=[・　 ]|$|[0-9０-９、。，])/;
  const hiraAuthor = s => { const m = HIRA_AUTH_RE.exec(s); return !!(m && (hiraNameSplit(m[1]) || /^(著|訳|監修)$/.test(m[2]))); };
  let KVOCAB = null;
  const kataKnown = new Map();
  function kataSegment(w, tokenize) {
    if (!KVOCAB) {
      KVOCAB = new Set(); if (SPACING) for (const tb of [SPACING.split, SPACING.split2]) for (const v of Object.values(tb || {})) for (const p of String(v).split(' ')) if (/^[ァ-ヺー]{2,}$/.test(p)) KVOCAB.add(p);
      // カタカナの語の表（js/kata-vocab.js：Mozc と SudachiDict の両方にあり、点字データで語の頭に出てくるカタカナの名詞）
      { const kv = typeof TENJI_KATA_VOCAB !== 'undefined' ? TENJI_KATA_VOCAB : (typeof require === 'function' ? (() => { try { return require('./kata-vocab.js'); } catch (e) { return null; } })() : null);
        if (kv) for (const p of kv.split(' ')) if (p) KVOCAB.add(p); }
      // 辞書にない今のカタカナ語（ゲーム・ネットの語）：チートスキル チート スキル、ダンジョンマスター ダンジョン マスター のように分けるため
      for (const p of 'チート ダンジョン ギルド ステータス クエスト ラスボス モンスター ドラゴン ポーション エリクサー アイテム ユニーク レアリティ スキル ジョブ ステージ フラグ ハーレム ヒロイン モブ キャラ アバター プレイヤー ゲーマー ログイン ログアウト アカウント スマホ アプリ ネット サイト ブログ チャンネル フォロワー フォロー ハッシュタグ トレンド インフルエンサー ユーチューバー ブイチューバー ライブ スパチャ コメント リプライ リツイート タイムライン スタンプ アイコン サムネ バズ エモ ガチャ ソシャゲ ネトゲ オンライン オフライン マッチング ランキング ガチ勢 エンジョイ勢 マウント マウンティング ルーティン ルーティーン サブスク テレワーク リモート オンライン ウェビナー ハラスメント パワハラ セクハラ モラハラ カスハラ ブラック ホワイト'.split(' ')) if (p.length >= 2) KVOCAB.add(p);
    }
    const known = x => {
      if (KVOCAB.has(x)) return true;
      if (!tokenize || x.length < 3) return false;
      if (kataKnown.has(x)) return kataKnown.get(x);
      let ok = false; try { const t = tokenize(x); ok = t.length === 1 && t[0].word_type === 'KNOWN' && t[0].pos === '名詞'; } catch (e) { ok = false; }
      kataKnown.set(x, ok); return ok;
    };
    if (w.length < 6 || known(w)) return null;
    // 少ない数の語に分ける（どの語も2字以上）
    const n = w.length, best = new Array(n + 1).fill(null); best[0] = [];
    for (let i = 0; i < n; i++) {
      if (!best[i]) continue;
      for (let j = Math.min(n, i + 14); j >= i + 2; j--) {
        const x = w.slice(i, j);
        if (/^[ーッャュョァィゥェォ]/.test(x)) continue;
        // （2字の語は語の終わりだけ：ルート｜バス。プラグ｜イン のように途中で分けない）
        if (x.length === 2 && j < n) continue;
        if (known(x) && (!best[j] || best[j].length > best[i].length + 1)) best[j] = best[i].concat([x]);
      }
    }
    const r = best[n];
    if (!r || r.length < 2) return null;
    // 分けた語が分かち書きの表で区切る語なら、さらに区切る（イオンモールナゴヤドーム → イオン モール ナゴヤ ドーム）
    for (let k = r.length - 1; k >= 0; k--) { const v = SPACING && SPACING.split[r[k]]; if (v && /^[ァ-ヺー]+( [ァ-ヺー]+)+$/.test(v)) r.splice(k, 1, ...v.split(' ')); }
    // 続けて書く組（表の join）はつなぐ
    const out = [r[0]];
    for (let k = 1; k < r.length; k++) { const pv = out[out.length - 1]; if (SPACING && SPACING.join[pv + ' ' + r[k]]) out[out.length - 1] = pv + r[k]; else out.push(r[k]); }
    return out.length >= 2 ? out.join(' ') : null;
  }
  // 墨字でカタカナだけの、辞書にない長い語（6字以上）を、知っているカタカナの語に分ける
  // あわせて、辞書の1語の「してやる」（シテ ヤル 384：0）と、名字＋官名の人名（大岡越前守 オオオカ エチゼンノカミ、吉良上野介 キラ コーズケノスケ）も分ける
  // 「バリー・メイトランド著」「ロバート・Ｂ・パーカー訳」：・でつないだカタカナの名前のあとが 著・訳・作 など（外国の人名）
  const KNAME_AFTER = /^(?:著|訳|編|作|絵|文|画|監修|編著|訳著|監訳|原作|作曲|作詞|さく|やく|ぶん|え|氏|さん|様|博士|教授|監督|選手|議員|大統領|首相|社長|会長)/;
  let KNAME_NEXT = false; // 今読んでいる部分のすぐあとが 著・訳 など（NAME_GAP で分けた目録の名前）
  function kataNameCtx(tokens, i) {
    const sep = x => x && /^[・＝=]$/.test(x.surface_form || '');
    if (!sep(tokens[i - 1]) && !sep(tokens[i + 1])) return false;
    let j = i + 1;
    while (j < tokens.length && (sep(tokens[j]) || /^[ァ-ヺー]+$/.test(tokens[j].surface_form || ''))) j++;
    if (j < tokens.length && /^[ 　]+$/.test(tokens[j].surface_form || '')) j++;
    // （目録の名前の区切り NAME_GAP で 著・訳 と分けて読むときは、名前の終わりまで来れば名前）
    if (j >= tokens.length) return KNAME_NEXT;
    return KNAME_AFTER.test(tokens[j].surface_form || '');
  }
  // 辞書がカタカナの語を ン・ッ・ー・小さい字 の頭で切ったもの（ショーン → ショー＋ン）は、前の語につなぐ
  function joinKataFragments(tokens) {
    const out = [];
    for (const t of tokens) {
      const pv = out[out.length - 1], sf = t.surface_form || '';
      if (pv && /^[ンッーャュョァィゥェォヮ][ァ-ヺー]*$/.test(sf) && /^[ァ-ヺー]{2,}$/.test(pv.surface_form || '') && !/^(記号|助詞|助動詞)$/.test(t.pos)) {
        const w = pv.surface_form + sf;
        out[out.length - 1] = { ...pv, surface_form: w, basic_form: w, reading: w, pronunciation: w, pos: '名詞', pos_detail_1: pv.pos_detail_1 === '固有名詞' ? '固有名詞' : '一般', word_type: 'KNOWN' };
        continue;
      }
      out.push(t);
    }
    return out;
  }
  function splitKataTokens(tokens0, tokenize) {
    if (!tokenize) return tokens0;
    const tokens = joinKataFragments(tokens0);
    const out = [];
    for (let ti = 0; ti < tokens.length; ti++) {
      const t = tokens[ti];
      const s0 = t.surface_form || '';
      if (t.pos === '動詞' && /^して(や|あげ|くれ|もら)/.test(s0) && /^シテ/.test(t.reading || '') && (t.basic_form || '').startsWith('して')) {
        const rest = s0.slice(2), rr = (t.reading || '').slice(2), rp = (t.pronunciation && t.pronunciation !== '*' ? t.pronunciation : t.reading || '').slice(2);
        out.push({ ...t, surface_form: 'し', basic_form: 'する', pos: '動詞', pos_detail_1: '自立', conjugated_type: 'サ変・スル', conjugated_form: '連用形', reading: 'シ', pronunciation: 'シ' },
          { ...t, surface_form: 'て', basic_form: 'て', pos: '助詞', pos_detail_1: '接続助詞', pos_detail_2: '*', conjugated_type: '*', conjugated_form: '*', reading: 'テ', pronunciation: 'テ' },
          { ...t, surface_form: rest, basic_form: (t.basic_form || '').slice(2), pos: '動詞', pos_detail_1: '非自立', reading: rr, pronunciation: rp });
        continue;
      }
      if (t.pos_detail_2 === '人名' && /^[一-鿿々]{4,6}$/.test(s0) && /[守介頭]$/.test(s0) && /ノ(カミ|スケ)$/.test(t.reading || '')) {
        let done = false;
        for (const k of [2, 3]) {
          let sr = null; try { const x = tokenize(s0.slice(0, k)); if (x.length === 1 && x[0].reading && x[0].reading !== '*') sr = x[0].reading; } catch (e) { sr = null; }
          if (sr && t.reading.startsWith(sr) && t.reading.length > sr.length + 3) {
            const pr = t.pronunciation && t.pronunciation !== '*' ? t.pronunciation : t.reading;
            const lp = r => r.replace(/([オコゴソゾトドノホボポモヨロヲョォウクグスズツヅヌフブプムユルュゥヴ])ウ/g, '$1ー');
            out.push({ ...t, surface_form: s0.slice(0, k), basic_form: s0.slice(0, k), pos_detail_3: '姓', reading: sr, pronunciation: lp(sr) },
              { ...t, surface_form: s0.slice(k), basic_form: s0.slice(k), pos_detail_3: '名', reading: t.reading.slice(sr.length), pronunciation: lp(t.reading.slice(sr.length)) });
            done = true; break;
          }
        }
        // 名字が辞書で1語にならないとき（吉良 → 吉＋良）は、うしろの官名（国名＋守・介：上野介 コーズケノスケ）の読みで分ける
        if (!done) for (const k of [2, 3]) {
          const suf = s0.slice(k), sr2 = WORD_READ[suf];
          const lp = r => r.replace(/([オコゴソゾトドノホボポモヨロヲョォウクグスズツヅヌフブプムユルュゥヴ])ウ/g, '$1ー');
          const full = lp(t.pronunciation && t.pronunciation !== '*' ? t.pronunciation : t.reading);
          if (sr2 && full.endsWith(sr2) && full.length > sr2.length) {
            const pre = full.slice(0, full.length - sr2.length);
            out.push({ ...t, surface_form: s0.slice(0, k), basic_form: s0.slice(0, k), pos_detail_3: '姓', reading: pre, pronunciation: pre },
              { ...t, surface_form: suf, basic_form: suf, pos_detail_3: '名', reading: sr2, pronunciation: sr2 });
            done = true; break;
          }
        }
        if (done) continue;
      }
      if (!SPACING) { out.push(t); continue; }
      const sf = t.surface_form || '';
      if (sf.length >= 6 && /^[ァ-ヺー]+$/.test(sf) && SPACING.split[sf] === undefined && !(SPACING.split2 && SPACING.split2[sf]) && !kataNameCtx(tokens, ti)) {
        const ks = kataSegment(sf, tokenize);
        if (ks) { for (const p of ks.split(' ')) out.push({ ...t, surface_form: p, basic_form: p, reading: p, pronunciation: p, word_type: 'KNOWN', pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', kataSeg: true }); continue; }
      }
      out.push(t);
    }
    return out;
  }
  function applySpacing(kana) {
    if (!SPACING) return kana.split(NOJOIN).join('').split(NOSPLIT).join('');
    const deep = x => x.split(' ').map(y => SPACING.split[y] && y.length >= 4 ? SPACING.split[y] : y).join(' ');
    return kana.split('\n').map(line => {
      const ws = line.split(' ');
      const out = [];
      for (let i = 0; i < ws.length; i++) {
        let raw = ws[i];
        const noJoin = raw.indexOf(NOJOIN) >= 0;
        if (noJoin) raw = raw.split(NOJOIN).join('');
        const noSplit = raw.indexOf(NOSPLIT) >= 0;
        if (noSplit) raw = raw.split(NOSPLIT).join('');
        const hm = SP_HEAD.exec(raw), head = hm ? hm[0] : '';
        const rest = raw.slice(head.length);
        const tm = SP_TAIL.exec(rest), tail = tm ? tm[0] : '';
        let w = rest.slice(0, rest.length - tail.length);
        // 点字図書で1語に書かれている2語（じ ぶんの → ジブンノ、その上、 → ソノウエ、）は、語そのままの形で続ける
        const pv0 = out[out.length - 1];
        if (pv0 && !pv0.tail && !head && !noJoin && SPACING.join2 && SPACING.join2[pv0.core + ' ' + w]) { pv0.core += w; pv0.tail = tail; continue; }
        // 点字図書で区切って書かれている語（ソノコロ → ソノ コロ）
        if (SPACING.split2 && SPACING.split2[w]) { out.push({ head, core: SPACING.split2[w], tail }); continue; }
        if (SP_WORD.test(w)) {
          const [st, pt] = spStem(w);
          // 区切った部分をさらに区切る（マイナンバーカード → マイ ナンバー カード）
          // 「そのうちに」（やがて）は続ける。公式の資料の「そのうち（その中の）」は区切る
          if (noSplit) { /* 区切らない印のある語 */ } else if (SPACING.split[st] && !(st === 'ソノウチ' && pt === 'ニ')) w = deep(deep(SPACING.split[st])) + pt;
          else { // 区切る語に1字の接尾語が付いたもの（バリアフリー法 → バリア フリーホー）
            const sm = /(ホー|シャ|テキ|セイ|カ|ジョー|ケン|カイ|ショ|ヒン|ケイ|バライ|ハライ|ヨー|ベツ|ツキ|イリ|ズミ|マエ)$/.exec(st);
            if (sm && SPACING.split[st.slice(0, -sm[0].length)] && st.length - sm[0].length >= 4) w = deep(deep(SPACING.split[st.slice(0, -sm[0].length)])) + sm[0] + pt;
          }
          // 前の語と続ける（前の語の後ろに句読点がなく、この語の前にカッコがないとき）
          const prev = out[out.length - 1];
          // 接頭語のあとで区切った語（シン セイト カイチョー の セイト）は、前の語と続けない
          if (prev && !prev.tail && !head && !noJoin && SP_WORD.test(prev.core) && SPACING.join[prev.core + ' ' + st]) { prev.core += w; prev.tail = tail; continue; }
        }
        out.push({ head, core: w, tail });
      }
      return out.map(x => x.head + x.core + x.tail).join(' ');
    }).join('\n').split(NOJOIN).join('');
  }

  // prepareSumiji のあとの文を仮名にする。記号・絵文字の説明（\ue0d0…\ue0d1）は点訳者挿入符 ⦅ ⦆ にして、校正箇所の一覧に出す
  // 文の終わりの語を、辞書の解析器が1字ずつの人名に分けたとき（厳正 → 厳｜正 イム タダシ、勇壮 → イサム タケシ。
  // 見出し・表の欄・2マスあけの前）は、終わりに「。」を付けて解析し直し、その部分が人名でない1語になればそれを使う
  function tokenizeEnd(tokenize, s) {
    const r0 = tokenize(s);
    let k = r0.length;
    while (k > 0 && r0[k - 1].surface_form.length === 1 && r0[k - 1].pos_detail_1 === '固有名詞' && r0[k - 1].pos_detail_2 === '人名' && /[一-鿿々]/.test(r0[k - 1].surface_form)) k--;
    if (r0.length - k < 2) return r0;
    let off = 0;
    for (let i = 0; i < k; i++) off += r0[i].surface_form.length;
    const r1 = tokenize(s + '。');
    const last = r1[r1.length - 1];
    if (!last || last.surface_form !== '。') return r0;
    let q = 0, i = 0;
    for (; i < r1.length - 1 && q < off; i++) q += r1[i].surface_form.length;
    const t = r1[i];
    if (q !== off || i !== r1.length - 2 || !t || t.surface_form.length !== s.length - off || t.pos_detail_1 === '固有名詞') return r0;
    r1.pop();
    return r1;
  }

  function symbolsToKana(p, tokenize, opts) {
    const o = Object.assign({}, opts, { tokenize });
    if (p.indexOf(SYM_OPEN) < 0) return tokensToKana(tokenizeEnd(tokenize, p), o);
    const pieces = [];
    let rest = p, m;
    while ((m = SYM_PART_RE.exec(rest))) {
      if (m.index > 0) pieces.push({ text: rest.slice(0, m.index) });
      pieces.push({ src: m[1], kind: m[2], val: m[3] });
      rest = rest.slice(m.index + m[0].length);
    }
    if (rest) pieces.push({ text: rest });
    // 同じ絵文字が続くとき（🎉🎉🎉）は1つにまとめて数を書く
    for (let k = pieces.length - 1; k > 0; k--) {
      const a = pieces[k - 1], b = pieces[k];
      if (a.kind === 'd' && b.kind === 'd' && a.val === b.val) { a.src += b.src; a.n = (a.n || 1) + (b.n || 1); pieces.splice(k, 1); }
    }
    let kana = '';
    const unresolved = [], checks = [];
    for (const pc of pieces) {
      if (pc.text !== undefined) {
        if (!pc.text.trim()) { if (kana && !/ $/.test(kana)) kana += ' '; continue; }
        const r = tokensToKana(tokenizeEnd(tokenize, pc.text), o);
        if (kana && r.kana && !/ $/.test(kana) && !/^[。、，．？！?!」』）)〕］】”〉》]/.test(r.kana) && !/[「『（(〔［【“〈《]$/.test(kana)) kana += ' ';
        kana += r.kana;
        unresolved.push(...r.unresolved); checks.push(...r.checks);
        continue;
      }
      if (pc.kind === 'X') { checks.push({ surface: pc.src, kana: '', options: [], note: pc.val }); continue; }
      const d = '⦅' + pc.val + (pc.n > 1 ? ' ' + pc.n + 'コ' : '') + '⦆';
      if (kana && !/ $/.test(kana) && !/[「『（(〔［【“〈《]$/.test(kana)) kana += ' ';
      kana += d;
      checks.push({ surface: pc.src, kana: d, options: [d, ''], note: '絵文字・記号の名前を点訳者挿入符で書きました。飾りなら消してください' });
    }
    return { kana: kana.replace(/ +$/, ''), unresolved, checks };
  }

  // 行の折り返しの空白のあとに来ても語の頭にはならない接尾語（希望　者は・資料　等）
  const WRAP_BOUND = /^(者|等|性|化|的|中|内|外|用|式|別|毎|費|料|代|分|室|所|員|長|製|産|型|系|派|状|感|権|論|界|版|号|帳|証|券|器|機|具|品|額|率|量|度|点|線|圏|域|場|先|宛|込|済|付|向け|向き|たち|達|ら|さん|様|さま|氏|君|殿|ちゃん|くん|くらい|ぐらい|ごと|ずつ|など|後|前|間|際|側|上|下|頃|ごろ|すぎ|過ぎ|目|回|人|名|件|個|枚|冊|台|歳|才|円|年|月|日|時|秒|週|か月|ヶ月|カ月|か所|カ所|ヶ所|か国|カ国|会|書|表|証明|計|数|館|課|局|署|部|科|校|園|家)$/;
  function joinWrapSpaces(text, tokenize) {
    const re = /(?<=(?:^|[^ 　])[一-鿿々ァ-ヺーぁ-ゖ])[ 　](?=[一-鿿々ァ-ヺーぁ-ゖ][^ 　]|[一-鿿々ァ-ヺーぁ-ゖ]$)/g;
    const cuts = [];
    // 図書目録の行（書名　著者　巻数　出版者：「ディック・ブルーナさく　かどのえいこやく　１巻」）の全角の空白は項目の区切り。詰めない
    // （「第2巻　アジア編　点友会　1990」「全3冊」、出版年で終わる行「桜雲会点字出版部　2017.2」も目録の行）
    const catalog = /(?:^|[ 　])(?:第|全)?[0-9０-９]+(?:巻|冊)(?:[ 　]|$)|[0-9０-９]+時間[0-9０-９]+分|　(?:1[89]|20)[0-9]{2}(?:[.．][0-9]{1,2})?$/.test(text);
    for (const m of text.matchAll(re)) {
      if (catalog && m[0] === '　') continue;
      const a = text.slice(Math.max(0, m.index - 6), m.index), b = text.slice(m.index + 1, m.index + 7);
      if (/[ 　]/.test(a.slice(-2)) || /^[ 　]/.test(b)) continue;
      // 「魔女の宅急便　かどのえいこ作」：空白のあとが ひらがなの名前＋作・訳 なら目録の項目の区切り（か を助詞と見て詰めない）
      if (hiraAuthor(text.slice(m.index + 1, m.index + 18))) continue;
      // 「取組の促進　など②インターネット…」：項目の終わりに離して置いた など・等 は区切り（文部科学省の点字 ソクシン ナド）
      if (/^(など|等)[①-⑳㉑-㉟❶-❿⑴-⒇⒈-⒛（(・■□●○◆◇▼▽▲△※]/.test(b)) continue;
      // 行頭の項目の番号・条の見出し（第六条　国及び…、一　次に掲げる…、（１）　…）のあとの空白は区切り（詰めない）
      const head = text.slice(0, m.index);
      if (/^[ 　]*(第[一二三四五六七八九十百千〇0-9０-９]+[条項号章節款編目](の[一二三四五六七八九十0-9０-９]+)?|[一二三四五六七八九十百〇]{1,3}|[0-9０-９]{1,3}|[（(][^）)]{1,4}[）)]|[ア-ンｱ-ﾝ])$/.test(head) ||
        /第[一二三四五六七八九十百千〇0-9０-９]+[条項号章節款](の[一二三四五六七八九十0-9０-９]+)?$/.test(head)) continue;
      const aw = a.replace(/^.*[ 　]/, ''), bw = b.replace(/[ 　].*$/, '');
      let toks; try { toks = tokenize(aw + bw); } catch (e) { continue; }
      const al = aw.length;
      // 空白の前後をそれぞれ1語として読んだときの、左の最後の語と右の最初の語
      let lt0 = null, rt0 = null;
      try { const la = tokenize(aw); lt0 = la[la.length - 1]; rt0 = tokenize(bw)[0]; } catch (e) { /* */ }
      const lStart = lt0 ? al - lt0.surface_form.length : 0, rEnd = rt0 ? al + rt0.surface_form.length : al;
      const word2 = x => x && x.word_type === 'KNOWN' && x.surface_form.length >= 2 && /[一-鿿ァ-ヺ]/.test(x.surface_form) && /^(名詞|動詞|形容詞)$/.test(x.pos) && !/^(接尾|非自立|数)$/.test(x.pos_detail_1);
      let pos = 0, span = false, prevTok = null;
      for (const x of toks) {
        const e0 = pos + x.surface_form.length;
        // 空白をまたぐ1語（ウェブサ　イト・くだ　さい・通　知）：左の最後の語と右の最初の語をまるごと含むときだけ。
        // 左右がどちらも2字以上の語（カブトムシ　ツノ）や、数＋助数詞のあと（明治４５年　高師家）は、区切りの空白として残す（時間表　明治 の 表明 も残す）
        if (pos < al && e0 > al && (x.word_type === 'KNOWN' || /^[ァ-ヺー]{3,}$/.test(x.surface_form)) && x.surface_form.length >= 2 &&
          pos <= lStart && e0 >= rEnd && !(word2(lt0) && word2(rt0)) && !/[0-9０-９〇一二三四五六七八九十百千][年月日回号条項章節円人歳才枚個本冊台階件]$/.test(aw)) { span = true; break; }
        // 「ないよ　うに」「控　えて」：ひらがなのあいだ・送り仮名の前で切れた語（右の語を辞書が うに・えて と読み違えても）
        // （左の終わりが2字以上のひらがなの名詞で、右の頭が3字以上の語のときは、区切りの空白：「カールさく　くどうなおこやく」の さく｜くどう）
        if (pos < al && e0 > al && x.word_type === 'KNOWN' && x.surface_form.length >= 2 && pos <= lStart && /[ぁ-ゖ一-鿿々]{2}$/.test(aw) && /^[ぁ-ゖ]{2}/.test(bw) &&
          !(lt0 && lt0.word_type === 'KNOWN' && lt0.pos === '名詞' && lt0.pos_detail_1 !== '非自立' && /^[ぁ-ゖ]{2,}$/.test(lt0.surface_form) && rt0 && rt0.word_type === 'KNOWN' && /^(名詞|動詞|形容詞)$/.test(rt0.pos) && rt0.surface_form.length >= 2) &&
          ((/[ぁ-ゖ]$/.test(aw) && /^[ぁ-ゖ]/.test(bw) && /^[ぁ-ゖ]+$/.test(x.surface_form)) ||
           (/[一-鿿]$/.test(aw) && /^[ぁ-ゖ]/.test(bw) && /^(動詞|形容詞)$/.test(x.pos) && /^[一-鿿]+[ぁ-ゖ]+$/.test(x.surface_form)))) { span = true; break; }
        // 空白のあとが助詞・助動詞・語の頭にならない接尾語（希望　者は・40歳　になる）：前の語に続ける
        // （本の「和田　秀樹　著」「宗学院 編」の 著・編・訳 などと、人名のあとは残す。略・村・金 など語の頭にもなる字は残す）
        // （右だけを読むと頭がもっと長い語になるとき（豊かさ　日野原 の 日野）は、区切りの空白）
        if (pos === al && prevTok && prevTok.pos !== '記号' && prevTok.pos_detail_2 !== '人名' && !/^(著|編|訳|作|画|監修|編著|共著|著作|撰|述|筆|原作|脚本|作画|選|編集|発行|監訳|編訳)$/.test(x.surface_form) &&
          !(x.pos === '名詞' && rt0 && rt0.word_type === 'KNOWN' && rt0.surface_form.length > x.surface_form.length && rt0.surface_form.startsWith(x.surface_form) && rt0.pos === '名詞' && rt0.pos_detail_1 !== '接尾') &&
          (x.pos === '助詞' || x.pos === '助動詞' || (x.pos === '名詞' && x.pos_detail_1 === '接尾' && WRAP_BOUND.test(x.surface_form)))) { span = true; break; }
        prevTok = x; pos = e0;
      }
      if (span) cuts.push(m.index);
    }
    if (!cuts.length) return text;
    let out = '', last = 0;
    for (const k of cuts) { out += text.slice(last, k); last = k + 1; }
    return out + text.slice(last);
  }
  // ---------- LaTeX の式（$x^2$・\frac{1}{2}・\sqrt{2}）を、墨字の式の形にする ----------
  // ウェブや論文・AI の答えからコピーした数式は LaTeX で書かれていることが多い。点字の式にするため、ふつうの字の式に直してから数式として扱う
  const TEX_SYM = { __proto__: null,
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'θ', iota: 'ι', kappa: 'κ',
    lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
    Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
    times: '×', div: '÷', pm: '±', mp: '∓', le: '≦', leq: '≦', leqq: '≦', ge: '≧', geq: '≧', geqq: '≧', ne: '≠', neq: '≠', approx: '≒', fallingdotseq: '≒',
    equiv: '≡', to: '→', rightarrow: '→', infty: '∞', in: '∈', notin: '∉', subset: '⊂', cup: '∪', cap: '∩', emptyset: '∅', varnothing: '∅',
    cdot: '·', circ: '∘', cdots: '…', ldots: '…', dots: '…', int: '∫', sum: '∑', prod: '∏', angle: '∠', triangle: '△', prime: '′', mid: '|', lt: '<', gt: '>',
    '|': '‖', Vert: '‖', lVert: '‖', rVert: '‖', vert: '|', lvert: '|', rvert: '|', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉', propto: '∝',
    therefore: '∴', because: '∵', partial: '∂', vdots: '…', nabla: '∇', forall: '∀', exists: '∃', Rightarrow: '⇒', implies: '⇒', Leftrightarrow: '⇔', iff: '⇔', lnot: '¬', neg: '¬', leftarrow: '←', supset: '⊃', subseteq: '⊆', supseteq: '⊇', perp: '⊥', parallel: '∥', ell: 'ℓ',
    sin: 'sin', cos: 'cos', tan: 'tan', log: 'log', ln: 'ln', exp: 'exp', lim: 'lim', max: 'max', min: 'min', bmod: 'mod', mod: 'mod', pmod: 'mod',
    det: 'det', dim: 'dim', deg: 'deg', gcd: 'gcd', sup: 'sup', inf: 'inf', arg: 'arg', iint: '∫∫', iiint: '∫∫∫', sinh: 'sinh', cosh: 'cosh', tanh: 'tanh', arcsin: 'arcsin', arccos: 'arccos', arctan: 'arctan',
    '{': '{', '}': '}', '%': '%', '$': '＄', ',': ' ', ';': ' ', ':': ' ', '!': '', ' ': ' ', quad: ' ', qquad: ' ', left: '', right: '', displaystyle: '', textstyle: '' };
  const TEX_BB = { N: 'ℕ', Z: 'ℤ', Q: 'ℚ', R: 'ℝ', C: 'ℂ' };
  const SUBSCR = { __proto__: null, '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', n: 'ₙ', r: 'ᵣ', k: 'ₖ', m: 'ₘ', i: 'ᵢ', j: 'ⱼ', a: 'ₐ', e: 'ₑ', o: 'ₒ', x: 'ₓ', h: 'ₕ', l: 'ₗ', p: 'ₚ', s: 'ₛ', t: 'ₜ', u: 'ᵤ', v: 'ᵥ' };
  const toSub = x => Array.from(x).every(c => SUBSCR[c]) ? Array.from(x).map(c => SUBSCR[c]).join('') : null;
  const SUPSCR = { __proto__: null, '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', n: 'ⁿ', i: 'ⁱ', m: 'ᵐ', k: 'ᵏ', '+': '⁺', '-': '⁻', '−': '⁻' };
  const toSup = x => Array.from(x).every(c => SUPSCR[c] || SUP_LET[c]) ? Array.from(x).map(c => SUPSCR[c] || SUP_LET[c]).join('') : null;
  function texToLinear(src) {
    let i = 0;
    // 左下の添え字 {}_nC_r・{}_{10}C_{3}（組合せ・順列）：前の空の {} を取り、添え字の小さい字にする（ₙCᵣ と同じ。点字 ⠠⠉⠦⠝⠂⠀⠗⠴）
    // （{} のない $_5C_2$ も同じ：式の頭・演算記号のあとの _n＋C・P・H）
    const t = String(src).replace(/(?<![A-Za-z0-9}\])])_(?=(?:\{[0-9a-z]+\}|[0-9a-z])\s*[CPH]_)/g, '{}_').replace(/\{\s*\}_(?:\{([0-9a-z]+)\}|([0-9a-z]))\s*([CPH])_(?:\{([0-9a-z]+)\}|([0-9a-z]))/g, (m, a, b, c, d, e) => { const L = toSub(a || b), R = toSub(d || e); return L && R ? L + c + R : m; })
      .replace(/\{\s*\}_(?:\{([0-9a-z]+)\}|([0-9a-z]))/g, (m, a, b) => toSub(a || b) || m);
    const group = () => { // { … } か1字
      while (t[i] === ' ') i++;
      if (t[i] === '{') { i++; let d = 1, st = i; while (i < t.length && d > 0) { if (t[i] === '{' && t[i - 1] !== '\\') d++; else if (t[i] === '}' && t[i - 1] !== '\\') d--; i++; } return conv(t.slice(st, i - 1)); }
      if (t[i] === '\\') { const m = /^\\([A-Za-z]+|.)/.exec(t.slice(i)); i += m[0].length; return TEX_SYM[m[1]] !== undefined ? TEX_SYM[m[1]] : m[1]; }
      return t[i++] || '';
    };
    const simple = x => /^(?:[0-9.]+|[A-Za-zα-ωΑ-Ω]|[0-9]+[A-Za-z]|[A-Za-z][²³]?|∂[A-Za-zα-ω])$/.test(x);
    let out = '';
    while (i < t.length) {
      const c = t[i];
      if (c !== '\\') { out += c; i++; continue; }
      const m = /^\\([A-Za-z]+|.)/.exec(t.slice(i)); i += m[0].length; const cmd = m[1];
      // 分数のすぐあとに文字・数・カッコ・根号が続くとき（\frac{1}{2}x・\frac{1}{2}(a+b)h・\frac{d}{dx}f(x)）は、空白で分数を閉じる
      // （1/2x と書くと分母が 2x になる。点字は ⠷⠼⠁⠌⠼⠃⠾⠭：手引 第8章第3節「分数囲み記号」）
      if (/^[dt]?frac$/.test(cmd)) { const a = group(), b = group(); out += (simple(a) ? a : '(' + a + ')') + '/' + (simple(b) ? b : '(' + b + ')'); if (/^\s*(?:[0-9A-Za-zα-ωΑ-Ω({√]|\\(?![,;:! ]|(?:quad|qquad|right|cdot|times|div|pm|mp|le|leq|ge|geq|ne|neq|to|in|cdots|ldots|dots|approx|equiv|end)(?![A-Za-z])))/.test(t.slice(i))) out += ' '; continue; }
      // 場合分けの { と、そろえて書いた式（cases・aligned）：行を「,」でつないで1行の式にする（点字では2次元のカッコを書かず、行ごとの式を並べる）
      // 行列（pmatrix・bmatrix・matrix・vmatrix）：点字の本は2次元に書くが、1行の式では行ごとの組を並べる（((1, 2), (3, 4))）。行列式 vmatrix は det(…)
      if (cmd === 'begin') { const nm = /^\{([pbvBV]?matrix|smallmatrix)\}/.exec(t.slice(i)); if (nm) { i += nm[0].length; const endTag = '\\end{' + nm[1] + '}'; let j = t.indexOf(endTag, i); if (j < 0) j = t.length; const rows = t.slice(i, j).split(/\\\\/).map(r => r.split('&').map(c => conv(c).replace(/[ 　]+/g, ' ').trim()).filter(c => c !== '')).filter(r => r.length); const body = '(' + rows.map(r => '(' + r.join(', ') + ')').join(', ') + ')'; out += /^[vV]matrix$/.test(nm[1]) && !/det\s*$/.test(out) ? 'det' + body : body; i = Math.min(t.length, j + endTag.length); continue; } }
      if (cmd === 'begin') { const nm = /^\{([A-Za-z*]+)\}/.exec(t.slice(i)); if (nm && /^(?:cases|aligned|align\*?|gathered|gather\*?|split|array)$/.test(nm[1])) { i += nm[0].length; if (nm[1] === 'array' && t[i] === '{') { const q = t.indexOf('}', i); if (q > 0) i = q + 1; } const endTag = '\\end{' + nm[1] + '}'; let j = t.indexOf(endTag, i); if (j < 0) j = t.length; const rows = t.slice(i, j).split(/\\\\/).map(r => conv(r.replace(/&/g, ' ')).replace(/[ 　]+/g, ' ').trim()).filter(Boolean); out += rows.join(', '); i = Math.min(t.length, j + endTag.length); continue; } }
      if (cmd === 'binom') { const a = group(), b = group(); out += 'C(' + a + ', ' + b + ')'; continue; } // 点字書の書き方（C(n, k)）
      if (cmd === 'pmod') { const a = group(); out += ' (mod ' + a + ')'; continue; } // 合同式の (mod n)
      // 根号の中は1要素だけ（数・文字・カッコ・分数など）。2x・ab のように2つ以上の要素はブロックカッコ ( ) に入れる（手引 第8章第3節「根号」）。
      // 累乗根 \sqrt[3]{8} は、指数の印 \ue0fb 3 \ue0fc のあとに √（点字は 3 ⠻ 8：筑波技術短期大学テクノレポート No.4「数学点字記号の国際対照表」の日本の ⁿ√ ⠝⠻）
      if (cmd === 'sqrt') { let idx = ''; if (t[i] === '[') { const j = t.indexOf(']', i); idx = t.slice(i + 1, j); i = j + 1; } const a = group(); const ix = idx.replace(/\s+/g, ''); out += (ix && ix !== '2' ? (toSup(ix) || '\ue0fb' + ix + '\ue0fc') : '') + '√' + (/^(?:[0-9.]+|[A-Za-zα-ωΑ-Ω][′']?|\(.*\))$/.test(a) && !/^\(.*\).+\(/.test(a) ? a : '(' + a + ')'); continue; }
      if (cmd === 'mathbb') { const a = group(); out += TEX_BB[a] || a; continue; }
      if (cmd === 'tilde' || cmd === 'widetilde') { const a = group(); out += (Array.from(a).length === 1 ? a : '(' + a + ')') + '\u0303'; continue; } // 上の波線 x̃ ⠈⠒
      if (cmd === 'hat' || cmd === 'widehat') { const a = group(); out += (Array.from(a).length === 1 ? a : '(' + a + ')') + '\u0302'; continue; } // ハット x̂ ⠈⠓
      if (cmd === 'dot') { const a = group(); out += a + '\u0307'; continue; } // 上の点 ẋ ⠈⠄
      if (cmd === 'bar' || cmd === 'overline') { const a = group(); out += (Array.from(a).length === 1 || /^[A-Z]{2,3}$/.test(a) ? a : '(' + a + ')') + '\u0304'; continue; } // 上の横線（平均 x̄・共役 z̄）。線分 AB の上の線は、ベクトルの矢印と同じく文字のあと（ABの上の線 ⠰⠠⠠⠁⠃⠈⠒）
      if (cmd === 'vec' || cmd === 'overrightarrow') { const a = group(); out += a + '\u20d7'; continue; } // ベクトルの矢印（文字のあとに ⠈⠒⠕。『複素数30講』：ベクトル OP→ ⠰⠠⠠⠕⠏⠈⠒⠕）
      if (/^(?:text|mathrm|textrm|mathit|mathbf|boldsymbol|operatorname|mbox)$/.test(cmd)) { out += group(); continue; }
      if (cmd === 'circ' && /\^\s*$/.test(out)) { out = out.replace(/\^\s*$/, '°'); continue; }
      if (/^(?:left|right|big|Big|bigg|Bigg)$/.test(cmd)) { if (t[i] === '\\' && /[{}]/.test(t[i + 1])) { out += t[i + 1]; i += 2; } else if (/[()[\]|.]/.test(t[i] || '')) { if (t[i] !== '.') out += t[i]; i++; } continue; }
      out += TEX_SYM[cmd] !== undefined ? (/^[a-z]{2,}$/.test(TEX_SYM[cmd]) && /[A-Za-z0-9]$/.test(out) ? ' ' : '') + TEX_SYM[cmd] + (/^[a-z]{2,}$/.test(TEX_SYM[cmd]) ? ' ' : '') : cmd;
      if (cmd === 'partial') while (t[i] === ' ') i++; // 記号の命令のあとの空白は LaTeX では読まない（\partial f → ∂f）
      // \angle ABC → ∠ABC・\triangle ABC → △ABC・\pi r^2 → πr^2：文字の記号のあとの空白も、次が文字か数なら詰める
      else if (TEX_SYM[cmd] !== undefined && /^[α-ωΑ-Ω∠△∂]$/.test(TEX_SYM[cmd]) && /^ +[A-Za-z0-9]/.test(t.slice(i))) while (t[i] === ' ') i++;
    }
    return out;
    function conv(x) { return texToLinear(x); }
  }
  // 行の中の LaTeX の式（$…$・$$…$$・\(…\)・\[…\]、$ のない \frac{1}{2}）を直す。お金の $100 は式にしない
  // 全角の英数字で書いた式（１／２＋１／３＝５／６・ａ：ｂ＝２：３・√２≒１．４１４・ｎ＝１，２，３，…）：
  // 等号・演算の記号のある全角の式の中の ／ ： ， ． を半角にして、ふつうの式と同じに扱う（日付の ２／２５、見出しの「日時：」は記号がないのでそのまま）。
  // 「点（１，２）」の座標と、「最小値は－１」のような数学のことばのあとの負の数も
  function fwMath(line) {
    const hw = x => x.replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
    let s = line.replace(/[０-９ａ-ｚＡ-Ｚ（）＝＋－×÷＜＞≦≧≠≒√πθαβ²³ⁿ・／：，．…′]+/g, m => {
      if (!/[０-９ａ-ｚＡ-Ｚ]/.test(m) || !/[／：，．]/.test(m)) return m;
      if (!/[＝＋×÷＜＞≦≧≠≒√ａ-ｚπθ]/.test(m)) return m; // 演算の記号か文字のない並び（２／２５、１：３０）は日付・時刻
      if (/[ぁ-ゖァ-ヺ一-鿿]/.test(m)) return m;
      return hw(m).replace(/-/g, '−').replace(/・/g, '·');
    });
    s = s.replace(/((?:点|座標|頂点|中心|ベクトル)[はをがのも]?[ 　]*[Ａ-Ｚ]?)（([－-]?[０-９]+(?:．[０-９]+)?)，[ 　]*([－-]?[０-９]+(?:．[０-９]+)?)）/g, (m, a, x, y) => a + '(' + hw(x).replace(/-/g, '−') + ', ' + hw(y).replace(/-/g, '−') + ')');
    s = s.replace(/((?:最小値|最大値|値|解|答え|傾き|切片|係数|極小値|極大値)[はがをも][ 　]*)－([０-９]+(?:．[０-９]+)?)(?![０-９])/g, (m, a, d) => a + '−' + hw(d));
    return s;
  }
  function texMath(line) {
    if (!/\$|\\[A-Za-z(\[]/.test(line)) return line;
    // \not = ・\not \in（否定の斜線）は ≠・∉
    line = line.replace(/\\not\s*=/g, '≠').replace(/\\not\s*\\in(?![A-Za-z])/g, '∉').replace(/\\not\s*\\subset(?![A-Za-z])/g, '⊄');
    // LaTeX の式の中の - はマイナス記号。項の頭の -x（場合分けの行の頭・カッコや = のあと）は数学のマイナス − にして、ハイフンと区別する
    const neg = x => x.replace(/(^|[(,=\s])-(?=[0-9A-Za-zα-ω(√])/g, '$1−');
    // （$…$ の中は、短い式（$n$・$a - b$）も式として書く：印 \ue0f1 … \ue0f2 で囲み、数式の範囲を探すところで必ず式にする）
    let s = line.replace(/\$\$([^$]+)\$\$|\\\(([^]*?)\\\)|\\\[([^]*?)\\\]/g, (m, a, b, c) => ' \ue0f1' + neg(texToLinear(a || b || c).trim()) + '\ue0f2 ');
    s = s.replace(/\$([^$\n]+)\$/g, (m, a) => /[ぁ-ゖァ-ヺ一-鿿]/.test(a.replace(/\\(?:text|mbox|mathrm)\{[^{}]*\}/g, '')) || !/[\\^_=+<>]|[A-Za-z]|^\s*[-−][0-9]|^\s*[(\[][^()\[\]]*,[^()\[\]]*[)\]]\s*$|^\s*[0-9]+\s*\/\s*[0-9]+\s*$/.test(a) ? m : '\ue0f1' + neg(texToLinear(a).trim()) + '\ue0f2');
    // $ で囲んでいない \frac{1}{2}・\sqrt{2}・\alpha（コマンドのまとまり）
    s = s.replace(/(?:[0-9A-Za-z^_{}()+\-=<>.,| ]*\\(?:[dt]?frac|sqrt|binom|alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|upsilon|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Phi|Psi|Omega|times|div|pm|mp|cdot|le|leq|ge|geq|neq|ne|not|approx|simeq|sim|equiv|infty|int|sum|prod|lim|log|ln|exp|sin|cos|tan|partial|nabla|cdots|ldots|in|notin|subset|subseteq|cup|cap|to|rightarrow|forall|exists|emptyset)(?![A-Za-z])[0-9A-Za-z^_{}()+\-=<>.,|\\ ]*)+/g, m => /\\/.test(m) ? texToLinear(m) : m);
    return s;
  }
  // ルビ（base《rb》）を辞書の読みと比べる。同じなら ''（ルビを外す）、前後の語が辞書の読みと同じなら、違う部分だけの ｜語《読み》 の形、
  // 使わないときは null（memo：文書のほかの所に使うかどうかを決めるとき。辞書の1語のふつうの語は使わない）
  function rubyNarrow(base, rb0, tokenize, memo) {
    let toks = null; try { toks = tokenize(base); } catch (e) { toks = null; }
    if (!toks || !toks.length || toks.map(t => t.surface_form).join('') !== base) return null;
    const R = rb0.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60)), rd = toks.map(t => t.reading && t.reading !== '*' ? t.reading : '');
    // このアプリの読み（前後の決まりで読んだもの。二人 → フタリ）と、長音をそろえて比べる
    const lv = x => x.replace(/([オコゴソゾトドノホボポモヨロョォ])ウ/g, '$1ー').replace(/([クグスズツヌフブプムユルュゥ])ウ/g, '$1ー').replace(/([エケゲセゼテデネヘベペメレ])イ/g, '$1イ');
    let eng = ''; try { eng = tokensToKana(toks.map(t => ({ ...t })), { tokenize }).kana.replace(/[\s　]/g, ''); } catch (e) { eng = ''; }
    if (eng && lv(eng) === lv(R)) return memo ? null : '';
    if (rd.join('') === R && !memo) return null; // 辞書の語の読みと同じでも、このアプリの読みが違う（二人《ににん》 → フタリ）ときはルビのまま
    if (rd.join('') === R) return null;
    // （辞書にある地名の1語も、ほかの所には広げない：大分《だいぶん》のルビを「大分飲んだ」に使わない。夏目漱石『それから』の点字 ダイブ）
    if (memo && toks.length === 1 && toks[0].word_type === 'KNOWN' && (toks[0].pos_detail_1 !== '固有名詞' || toks[0].pos_detail_2 === '地域')) return null;
    let k = 0, pre = ''; while (k < toks.length - 1 && rd[k] && R.startsWith(pre + rd[k])) { pre += rd[k]; k++; }
    let m = toks.length, suf = ''; while (m - 1 > k && rd[m - 1] && R.slice(pre.length).endsWith(rd[m - 1] + suf) && R.length - pre.length - (rd[m - 1] + suf).length >= 1) { suf = rd[m - 1] + suf; m--; }
    const mid = toks.slice(k, m).map(t => t.surface_form).join(''), midR = R.slice(pre.length, R.length - suf.length);
    if (!mid || !midR) return null;
    // ひらがなのルビはひらがなで返す（長音の扱いを今のルビの処理にまかせる）
    const hira = x => /^[ぁ-ゖー・]+$/.test(rb0) ? x.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60)) : x;
    const head = toks.slice(0, k).map(t => t.surface_form).join(''), tail = toks.slice(m).map(t => t.surface_form).join('');
    // 名字と名前のルビ（保本登《やすもとのぼる》）：文書のほかの所の 保本《やすもと》 で前が切れるなら、名字と名前を分けて書く（ヤスモト ノボル）
    if (RUBY_MAP && mid.length >= 3) {
      for (let L = mid.length - 1; L >= 1; L--) {
        const P = mid.slice(0, L), rp = RUBY_MAP.get(P); if (!rp) continue;
        const RP = rp.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
        if (midR.startsWith(RP) && midR.length > RP.length) return head + '｜' + P + '《' + hira(RP) + '》 ｜' + mid.slice(L) + '《' + hira(midR.slice(RP.length)) + '》' + tail;
      }
    }
    return head + '｜' + mid + '《' + hira(midR) + '》' + tail;
  }
  // 前後の文字と合わせて読んでも、このアプリの読みにルビの読みが出てくるか（何時《いつ》来た：前後と合わせると 何＋時 ナンジ キタ になる）
  function rubyCtxSame(base, rb, before, after, tokenize) {
    const clean = x => x.replace(/[|｜]/g, '').replace(/《[^》]*》/g, '');
    const b = clean(before).slice(-6), a = clean(after).slice(0, 6);
    const R = rb.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
    const lv = x => x.replace(/([オコゴソゾトドノホボポモヨロョォ])ウ/g, '$1ー').replace(/([クグスズツヌフブプムユルュゥ])ウ/g, '$1ー');
    let eng = ''; try { eng = tokensToKana(tokenize(b + base + a).map(t => ({ ...t })), { tokenize }).kana.replace(/[\s　]/g, ''); } catch (e) { return true; }
    return !eng || lv(eng).includes(lv(R));
  }
  function rubyPrepass(text, tokenize) {
    const kat = x => x.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
    return text.replace(/([|｜]?)([一-鿿々〆ヶ]{1,12})《([ぁ-ゖァ-ヺー・]{1,24})》/g, (m, bar, base, rb, off, all) => {
      const after = all.slice(off + m.length);
      // 送り仮名（落《お》として・思《おも》う・微笑《ほほえ》む）：親字と送り仮名を辞書で引いた1語の読みが、ルビで始まりルビより長いときはルビを外す
      const hira = /^[ぁ-ゖ]+/.exec(after);
      if (hira && /^[ぁ-ゖー]+$/.test(rb)) {
        let t0 = null; try { t0 = tokenize(base + hira[0])[0]; } catch (e) { t0 = null; }
        const r0 = t0 && t0.reading && t0.reading !== '*' ? t0.reading : '';
        if (t0 && t0.surface_form.length > base.length && t0.surface_form.startsWith(base) && r0.startsWith(kat(rb)) && r0.length > rb.length) return base;
        // 「近《ちかづ》いて」「遠退《とおの》く」「可《い》い」：ルビと送り仮名を合わせると動詞・形容詞の1語になるとき（親字だけでは 近い と読まれる）は、
        // ルビの読みをそのまま書いて送り仮名と1語にする（チカヅイテ。夏目漱石『それから』の点字）
        let tt1 = null; try { tt1 = tokenize(rb + hira[0]); } catch (e) { tt1 = null; }
        const t1 = tt1 ? tt1[0] : null;
        // 「不可《いけ》ない」「能《よ》く」「此《こ》の」：ルビが動詞の語幹で、送り仮名が ない・た などの助動詞のとき、
        // またはルビと送り仮名で副詞・連体詞の1語になるときも、ルビの読みを送り仮名と続ける（イケナイ・ヨク。『それから』の点字）
        if (t1 && !(t0 && t0.surface_form.length > base.length && t0.surface_form.startsWith(base)) && (
          (t1.surface_form === rb && /^(動詞|形容詞)$/.test(t1.pos) && tt1[1] && (tt1[1].pos === '助動詞' || (tt1[1].pos === '助詞' && tt1[1].pos_detail_1 === '接続助詞')) && hira[0].startsWith(tt1[1].surface_form)) ||
          (/^(副詞|連体詞)$/.test(t1.pos) && t1.surface_form.length > rb.length && t1.surface_form.startsWith(rb) && hira[0].startsWith(t1.surface_form.slice(rb.length))))) return rb;
        if (t1 && /^(動詞|形容詞)$/.test(t1.pos) && t1.surface_form.length > rb.length && t1.surface_form.startsWith(rb) && !(t0 && t0.surface_form.length > base.length && t0.surface_form.startsWith(base) && t0.pos === t1.pos && t0.reading && t1.reading && t0.reading === t1.reading)) return rb;
      }
      // 語の一部だけのルビ（一｜決《けつ》しました・一｜脚《きゃく》）：前の漢字と合わせた語の読みがルビで終わるなら、ルビを外して語として読む（イッケツ）
      const prevK = /[一-鿿々〆ヶ]{1,3}$/.exec(all.slice(0, off));
      if (bar && prevK && /^[ぁ-ゖー]+$/.test(rb)) {
        let tt = null; try { tt = tokenize(prevK[0] + base); } catch (e) { tt = null; }
        const last = tt && tt[tt.length - 1], rl = last && last.reading && last.reading !== '*' ? last.reading : '';
        if (last && last.surface_form.length > base.length && last.surface_form.endsWith(base) && rl.endsWith(kat(rb))) return base;
        // 数＋助数詞（一｜脚《きゃく》）：このアプリの読み（1キャク）がルビで終わるなら外す
        let eng = ''; try { eng = tokensToKana(tt.map(t => ({ ...t })), { tokenize }).kana.replace(/[\s　]/g, ''); } catch (e) { eng = ''; }
        if (eng && eng.endsWith(kat(rb))) return base;
      }
      // 漢数字で始まる語のルビ（一騎《いっき》・三人《さんにん》）が数の読みで始まるときは、ルビを外して数字の書き方にまかせる（点字は 1キ ウチ）
      if (/^[一二三四五六七八九十百千]/.test(base) && /^(いち|いっ|に|さん|さ|し|よん|よっ|よ|ご|ろく|ろっ|しち|なな|はち|はっ|きゅう|く|じゅう|じゅっ|じっ|ひゃく|ひゃっ|せん|ぜん)/.test(rb) && !/^(ひと|ふた|みっ|よっつ|いつ|むっ|なな|やっ|ここの|とお|よったり|よたり|みたり|むたり|いつたり|よつ|みつ|むつ|やつ)/.test(rb)) {
        let tt = null; try { tt = tokenize(base); } catch (e) { tt = null; }
        let eng = ''; try { eng = tt ? tokensToKana(tt.map(t => ({ ...t })), { tokenize }).kana.replace(/[\s　]/g, '') : ''; } catch (e) { eng = ''; }
        if (/^[0-9]/.test(eng)) return base; // このアプリも数字で書く（1キ・3ニン）。二人 → フタリ のように数字にしない語はルビのまま
      }
      if (/^[ぁ-ゖー・]+$/.test(rb) || /^[ァ-ヺー・]+$/.test(rb)) {
        const nr = base.length >= 2 ? rubyNarrow(base, rb, tokenize, false) : null;
        // 「何時《いつ》来た」：1語だけなら イツ でも、前後と合わせると 何＋時（ナンジ）に分かれる語は、ルビを外さない（夏目漱石『それから』の点字 イツ）
        if (nr === '' && rubyCtxSame(base, rb, all.slice(Math.max(0, off - 16), off), all.slice(off + m.length, off + m.length + 24), tokenize)) return base;
        if (nr === '') return '｜' + base + '《' + rb + '》';
        if (nr) return nr;
      }
      return '｜' + base + '《' + rb + '》';
    });
  }
  // ウェブから写した文に残った HTML の文字参照（&minus; &deg; &nbsp; &#8722;）は、その文字にする（数式の − ° を記号の名前で読まない）
  const HTML_ENT = { __proto__: null, minus: '−', deg: '°', nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ', lowast: '∗', times: '×', divide: '÷', plusmn: '±', le: '≤', ge: '≥', ne: '≠', asymp: '≈', equiv: '≡',
    infin: '∞', radic: '√', sum: '∑', prod: '∏', int: '∫', part: '∂', nabla: '∇', isin: '∈', notin: '∉', sub: '⊂', sup: '⊃', sube: '⊆', supe: '⊇', cap: '∩', cup: '∪', and: '∧', or: '∨', not: '¬',
    forall: '∀', exist: '∃', empty: '∅', middot: '·', sdot: '⋅', prime: '′', Prime: '″', hellip: '…', rarr: '→', larr: '←', harr: '↔', rArr: '⇒', hArr: '⇔', lt: '<', gt: '>', amp: '&', quot: '"', apos: "'",
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', omicron: 'ο', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
    Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω', sup2: '²', sup3: '³', frac12: '½', frac14: '¼', frac34: '¾', ndash: '–', mdash: '—', yen: '¥', copy: '©', reg: '®', micro: 'µ', permil: '‰', ang: '∠', perp: '⊥' };
  function decodeHtmlEntities(text) {
    if (!/&(?:[A-Za-z][A-Za-z0-9]{1,7}|#[0-9]{2,7}|#x[0-9A-Fa-f]{2,6});/.test(text)) return text;
    return text.replace(/&([A-Za-z][A-Za-z0-9]{1,7});/g, (m, n) => HTML_ENT[n] !== undefined ? HTML_ENT[n] : m)
      .replace(/&#([0-9]{2,7});/g, (m, d) => { const c = +d; return c >= 32 && c <= 0x10ffff ? String.fromCodePoint(c) : m; })
      .replace(/&#x([0-9A-Fa-f]{2,6});/g, (m, h) => { const c = parseInt(h, 16); return c >= 32 && c <= 0x10ffff ? String.fromCodePoint(c) : m; });
  }
  function sumijiToKana(text, tokenize, opts, noLabel) {
    text = decodeHtmlEntities(String(text));
    // 顔文字（(^_^)・(´・ω・｀)・＼(^o^)／・(>_<)・m(_ _)m）：中の記号を1字ずつ読まず（ω をオメガ、^ を式と読まない）、まとめて「顔文字」の印にする
    if (/[(（]/.test(text) && KAO_HINT.test(text)) text = text.replace(KAOMOJI_RE, m => KAO_EYES.test(m) ? '\ue0c2' : m);
    // 「校長・佐藤一郎」：肩書きと人名のあいだの中点は書かず、二マスあける（手引 第6章 コーチョー□□サトー□イチロー。点字データ カイチョー＋二マス 122：66）
    if (text.includes('・')) { const TT = '校長|教頭|副会長|会長|副理事長|理事長|代表理事|理事|副社長|社長|部長|課長|係長|副委員長|委員長|副市長|市長|町長|村長|区長|副知事|知事|副議長|議長|准教授|教授|講師|教諭|代表|監事|所長|館長|院長|園長|事務局長|局長|室長|主任|総裁|総長|学長|塾長|顧問|相談役|幹事|委員|会計|書記|職員|部員|会員';
      text = text.replace(new RegExp('(' + TT + ')・(?=([一-龯々]{2,6})(?:$|[、。，．（(「 　]|氏|さん|様|先生|君|が|は|の|を|に|と|も|で))', 'g'), (m, a, nm) => {
        if (new RegExp('^(?:' + TT + ')').test(nm) || /[長員事任問計記局課室会庁省協連団]$/.test(nm)) return m;
        // 人名か（辞書で姓・名の語だけからなるか）を確かめる（「司書教諭・学校司書」の 学校司書 は人名でない）
        if (typeof tokenize === 'function') { let tk = null; try { tk = tokenize(nm); } catch (e) { tk = null; } if (!tk || !tk.length || !tk.every(x => x.pos_detail_2 === '人名')) return m; }
        return a + '　　'; }); }
    // 2字の語の繰り返し 次第々々・一歩々々・部分々々 は 次第次第 と同じ（「々々」は前の2字をくり返す。『それから』の点字 シダイ シダイニ）
    if (text.includes('々々')) text = text.replace(/([一-龯〆]{2})々々/g, '$1$1');
    // 筆記体の ℓ（直線 ℓ₁・ℓ = 2πr）は式の文字 l（点字に別の字はない）。数・m・k・d のあとのリットル（2ℓ・500mℓ）はそのまま
    if (text.includes('ℓ')) text = text.replace(/(?<![0-9０-９.,mkdcμＭｍ])ℓ(?=[₀-₉ₙₖᵢⱼₘ]|[ 　]*[∥⊥=＝<>≦≧≠+×·,，)）]|[ 　]+(?:[∥⊥]|と|は|が|を|に|の)[ 　]*[A-Za-zℓ])|(?<=[∥⊥=＝<>≦≧≠+×·(（][ 　]*)ℓ(?![A-Za-z])/g, 'l');
    KYU_DOC = !!(opts && opts.kyu); // 旧仮名の文書（app が文書ごとに決める）
    // 文書のルビ（app が文書ごとに集める）。辞書の1語のふつうの語（二人《ににん》・関係《かかりあい》・出来《しゅったい》）は、その所だけのルビのことが多いので使わない。
    // 名前など（光辰《みつとき》：辞書が 光＋辰 に分ける語、人名・地名の語）だけ、ルビのない所にも使う。辞書の読みと同じ前後の部分（保本登 の 登）はそのまま
    CUR_TOKENIZE = typeof tokenize === 'function' ? tokenize : null;
    if ((opts && opts.rubyMap || null) !== RUBY_MAP) {
      RUBY_MAP = opts && opts.rubyMap || null; RUBY_KEYS = []; PAREN_PAIRS = [];
      if (RUBY_MAP && typeof tokenize === 'function') {
        for (const [base, rb0] of RUBY_MAP) {
          if (base[0] === '\u0003') continue;
          if (base[0] === '\u0001') { const [b, F] = base.slice(1).split('\u0002'); if (parenPairOk(b, rb0, tokenize)) PAREN_PAIRS.push([b, rb0, F || '']); continue; }
          const nr = rubyNarrow(base, rb0, tokenize, true);
          if (nr) RUBY_KEYS.push([base, new RegExp('(?<![|｜])' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![一-鿿々〆ヶ]*《)', 'g'), nr]);
        }
        RUBY_KEYS.sort((a, b) => b[0].length - a[0].length);
      }
    }
    // この行のルビ（明智小五郎《あけちこごろう》・青山墓地《あおやまぼち》）：このアプリの読みと同じなら、ルビを外して辞書の語の切れ目で書く（アケチ コゴロー）。
    // 送り仮名が続く1字のルビ（落《お》として）は、ルビを外して送り仮名ごと読む。残すルビは ｜親字《読み》 の形にして、外した親字をあとのルビの親字に含めない
    if (typeof tokenize === 'function' && /《/.test(text)) text = rubyPrepass(String(text), tokenize);
    // 「富岡宜喜(とみおかのぶき)が対応します。…富岡宜喜相談員」：かっこの読みがなの付いた名前は、同じ文のあとの読みがなのない所も同じ読み
    if (/[（(][ぁ-ゖー]{2,24}[）)]/.test(text)) { const pp = parenRubyPairs(String(text)).filter(([X, rb]) => parenPairOk(X, rb, tokenize)); if (pp.length) text = parenRubyCarry(String(text), pp); }
    if (!noLabel) text = texMath(String(text || ''));
    if (!noLabel && /[０-９ａ-ｚＡ-Ｚ]/.test(text)) text = fwMath(text);
    // PDF からコピーした文字の「部首」の字（⾒・⽂ など）や互換漢字は、ふつうの漢字にする（意⾒書 → 意見書）
    text = String(text || '').replace(/[\u2E80-\u2FDF\uF900-\uFAFF]/g, c => c.normalize('NFKC'));
    // 見えない字・異体字セレクタ・いろいろな空白・踊り字・変体仮名・まれな異体字などを整える
    // 墨字にエンジンの印と同じ字（⟪ ⟫ ⟦ ⟧ など）があれば、同じ働きのかっこにしておく
    if (!noLabel) text = normalizeChars(text).replace(/[⟪⟫⟬⟭⟦⟧⟮⟯]/g, c => ({ '⟪': '《', '⟫': '》', '⟬': '（', '⟭': '）', '⟦': '［', '⟧': '］', '⟮': '（', '⟯': '）' })[c]);
    // 青空文庫の外字（※［＃「土へん＋竒」、第3水準1-15-61］・※［＃「口＋世」、U+546D、67-9］）は、JIS X 0213 の面区点・Unicode の番号から字にもどす。
    // ほかの注記（［＃ここから２字下げ］・［＃「彼は」に傍点］・字にもどせない外字）は読まない（行の頭の ※ を項目の印と見る前に）
    if (!noLabel && /［＃/.test(text)) text = text.replace(/※［＃([^］\n]*)］/g, (m, body) => aozoraGaiji(body) || m).replace(/※?［＃[^］\n]*］/g, '');
    // 「１ ．「する」の切れ続き」：行頭の番号と ． のあいだの空白は詰める（1。 スル。日本点字委員会）
    if (!noLabel) text = text.replace(/^([ 　]*[0-9０-９]{1,3})[ 　]+([．.])(?=[ 　]*[^0-9０-９ 　.．])/, '$1$2');
    // 「10 月8 日」「75 歳以上」：行頭の数と助数詞のあいだの半角空白も、項目の番号と見る前に詰める
    if (!noLabel) text = text.replace(/^([ 　]*第?[0-9０-９]+) (?=(?:か月|カ月|ヶ月|ケ月|か所|カ所|ヶ所|か国|カ国|月|日|歳|才|円|人|回|年|時|分|秒|％|%|件|組|名(?!古屋)|個|枚|本|台|階|号|丁目|番地|番|校|社|点|位|週|割|倍|度|章|条|項|頁|ページ|万|億|千|百|部|冊|匹|頭|羽|杯|軒|戸|期|学年|代|世紀|種類|食|袋|箱|錠|キロ|メートル|センチ|ミリ|グラム|リットル|辺(?=[がのはをとも])|角形|次方程式|次関数|次式|乗)(?![A-Za-z]))/, '$1');
    // PDF の行の折り返しで語の中に入った1つの空白（通　知・ウェブサ　イト・くだ　さい）は、消すと前後の字が辞書の1語に入るときだけ詰める
    // （1字ずつあけた見出し・2つ以上の空白・項目と中身のあいだ（日時　３月）は残す）
    if (!noLabel && tokenize && /[一-鿿々ァ-ヺーぁ-ゖ][ 　][一-鿿々ァ-ヺーぁ-ゖ]/.test(text)) text = joinWrapSpaces(text, tokenize);
    const lb = noLabel ? null : lineLabel(text);
    if (lb) {
      const r = sumijiToKana(lb.rest, tokenize, opts, true);
      return { kana: lb.kana + lb.sep + r.kana, unresolved: r.unresolved, checks: r.checks, foreign: r.foreign };
    }
    // 発音記号（[dʒæ\u0300pəníːz] など）は読まずに ⟦ ⟧ で囲んで残し、点字にするときに発音記号の点字にする
    const segs = [];
    let last = 0, m;
    IPA_RE.lastIndex = 0;
    while ((m = IPA_RE.exec(text))) {
      const inner = m[1] || m[2] || m[3] || m[4];
      if (!isIpaText(inner)) continue;
      if (m.index > last) segs.push({ text: text.slice(last, m.index) });
      segs.push({ ipa: inner.normalize('NFC').trim(), slash: !!(m[3] || m[4]) });
      last = m.index + m[0].length;
    }
    if (last < text.length) segs.push({ text: text.slice(last) });
    // 括弧のない発音記号（「ʃ の音」「ŋ は鼻音」）：IPA に特有の字を含む語
    for (let k = segs.length - 1; k >= 0; k--) {
      if (!segs[k].text || !IPA_STRONG.test(segs[k].text)) continue;
      const t = segs[k].text, parts = [];
      let p0 = 0, mm;
      BARE_IPA_RE.lastIndex = 0;
      while ((mm = BARE_IPA_RE.exec(t))) {
        let w = mm[0], st = mm.index;
        // 後ろに続く長音符・強勢・声調の記号も含める
        let e = st + w.length;
        while (e < t.length && /[ːˑˈˌ˥-˩ʰʷʲˠˤⁿˡ'ʼ]/.test(t[e])) e++;
        w = t.slice(st, e);
        // 指数の上付きの文字（aˣ・eˣ・xʸ）は数式（発音記号ではない）
        // 転置行列の Aᵀ・BᵀAᵀ・ᵗA も数式
        // 指数の aᵐ・aⁿ・2ᵐ も（あとに × ÷ ＝ ⁺ が続くか、前が数・演算の記号のとき）
        if (!IPA_STRONG.test(w) || /^[A-Z][a-z]+$/.test(w) || /^[0-9A-Za-z]?[ˣʸᵏᵐⁿⁱ]+$/.test(w) || /^(?:[A-Z]ᵀ|ᵀ|ᵗ[A-Z])+$/.test(w) ||
          (/^[0-9A-Za-z]?[ᵐⁿᵏˣʸⁱ⁺⁻]+$/.test(w) && (/^[ 　]*[×÷=＝+＋−⁺⁻]/.test(t.slice(e)) || /[0-9×÷=＝+＋−][ 　]*$/.test(t.slice(0, st))))) { BARE_IPA_RE.lastIndex = e; continue; }
        if (st > p0) parts.push({ text: t.slice(p0, st) });
        parts.push({ ipa: w.normalize('NFC') });
        p0 = e; BARE_IPA_RE.lastIndex = e;
      }
      if (!parts.length) continue;
      if (p0 < t.length) parts.push({ text: t.slice(p0) });
      segs.splice(k, 1, ...parts);
    }
    // URL・メールアドレスは読まずに ⟬ ⟭ で囲んで残す（点字ではアドレス囲み符号の中に情報処理用点字で書く）
    for (let k = segs.length - 1; k >= 0; k--) {
      if (!segs[k].text) continue;
      // 全角で書いたアドレス（https：／／www.…、ｈｔｔｐｓ：／／ｗｗｗ．…）も半角にしてアドレスと見る（広報なごやの点字はアドレス囲み符号）
      const t = normalizeInput(segs[k].text).replace(/(?:[hｈ][tｔ][tｔ][pｐ][sｓ]?|[wｗ]{3}[.．])[:：]?[／/]{0,2}[A-Za-z0-9Ａ-Ｚａ-ｚ０-９.．\-－_＿~～:：/／?？#＃&＆=＝%％+＋@＠]+/g, m => /[：／．ｈｔｐｓｗ０-９Ａ-Ｚａ-ｚ]/.test(m) && /^(?:[hｈ][tｔ][tｔ][pｐ][sｓ]?[:：][／/]{2}|[wｗ]{3}[.．])/.test(m) ? m.normalize('NFKC') : m), parts = [];
      let p0 = 0, mm;
      URL_RE.lastIndex = 0;
      while ((mm = URL_RE.exec(t))) {
        let u = mm[0].replace(/[.,;:!?)\]]+$/, ''); // 文の終わりの句読点はアドレスに入れない
        if (mm.index > p0) parts.push({ text: t.slice(p0, mm.index) });
        parts.push({ url: u });
        p0 = mm.index + u.length;
        URL_RE.lastIndex = p0;
      }
      if (!parts.length) continue;
      if (p0 < t.length) parts.push({ text: t.slice(p0) });
      segs.splice(k, 1, ...parts);
    }
    // プログラムの文（int iv = iw.intValue(); // …）：情報処理用点字で書く（手引 第8章第7節「コンピュータープログラムのソースコード」）。
    // 型名＋変数名、または 名前.名前( のあるものの ; までを、アドレスと同じ囲み符号の中に。うしろの // も入れる（あとの日本語の注釈はふつうの文）
    for (let k = segs.length - 1; k >= 0; k--) {
      if (!segs[k].text || !/;/.test(segs[k].text)) continue;
      const t = segs[k].text, parts = [];
      const CODE_RE = /(?<![A-Za-z0-9_$.])(?:(?:[A-Za-z_$][\w$]*(?:<[\w, ]+>)?(?:\[\])?[ ]+)?[A-Za-z_$][\w$.]*(?:\[[^\]]*\])?[ ]*(?:[+\-*\/%&|^]?=)[ ]*[^;\n。、ぁ-ゖァ-ヺ一-鿿]*|[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+\([^;\n。、ぁ-ゖァ-ヺ一-鿿]*);(?:[ ]*\/\/)?/g;
      let p0 = 0, mm;
      while ((mm = CODE_RE.exec(t))) {
        const u = mm[0];
        if (!/^[A-Za-z_$][\w$]*(?:<[\w, ]+>)?(?:\[\])?[ ]+[A-Za-z_$]/.test(u) && !/[A-Za-z_$][\w$]*\.[A-Za-z_$][\w$]*\(/.test(u)) continue; // 型名＋変数名か、名前.名前( のないもの（x = 1; のような式）は除く
        if (mm.index > p0) parts.push({ text: t.slice(p0, mm.index) });
        parts.push({ url: u.replace(/[ ]+$/, '') }); p0 = mm.index + u.length;
      }
      if (!parts.length) continue;
      if (p0 < t.length) parts.push({ text: t.slice(p0) });
      segs.splice(k, 1, ...parts);
    }
    // 数式・単位（m²）は数学点字で書くので、読まずに ⟮ ⟯ で囲んで残す
    for (let k = segs.length - 1; k >= 0; k--) {
      if (!segs[k].text) continue;
      // 式の中の χ（ギリシャ文字のカイ）は、文字の x を取り違えたもののことが多い（日本点字委員会の点字：χ＝１ → ⠰⠭⠒⠒⠼⠁）。χ² や χ2乗 はカイのまま
      const t = normalizeInput(segs[k].text).replace(/[㎡㎥㎠㎤㎢㎦㎟㎣]/g, c => COMPAT_UNIT[c])
        // 式の中の空欄（（　）×4＝20・□＋3＝7）は空欄記号 □（点字教科書編集資料 算数：空欄に入るものの長さに関わらず ⠸⠭⠭⠇）
        .replace(/[（(][ 　]{1,4}[）)](?=[ 　]*[+＋\-−×÷=＝])|(?<=[+＋\-−×÷=＝][ 　]*)[（(][ 　]{1,4}[）)]/g, '□')
        // 上付きの落ちた「326.50km2」「N/m2」「g/cm3」は km²・N/m²・g/cm³（広報なごやの点字：面積／326.50km2 ⠰⠅⠍⠣。手引の単位の表記：ｍ３ 外ｍく）
        .replace(/((?:[0-9０-９][ 　]?|\/)[kcmd]?m)([23])(?![0-9０-９A-Za-z])/g, (x, a, d) => a + (d === '2' ? '²' : '³'))
        .replace(/(?<=^|[0-9０-９=＝+＋\-−－(（,，、 　])χ(?=[ 　]*[=＝+＋\-−－<>＜＞≦≧≠,，)）])/g, 'x')
        // 内積「a⃗・b⃗＝0」「内積a・b＝0」：文字（ベクトル）のあいだの全角の中点は、式の点 ·（⠄）。ベクトルの矢印があるか、あとに等号などが続くか、内積のあと
        .replace(/(?<![A-Za-z])([A-Za-z]\u20d7?)・([A-Za-z]\u20d7?)(?![A-Za-z・])/g, (m, a, b, off, str) => /\u20d7/.test(m) || /^[ 　]*[=＝<>＜＞≦≧≠+＋−]/.test(str.slice(off + m.length)) || /内積[ 　]*$/.test(str.slice(Math.max(0, off - 4), off)) ? a + '·' + b : m)
        // キーボードで書いた比べる記号・矢印（-1 <= x <= 1・x>=0・f:R->R・a != b・p => q）は、数式の記号（≦ ≧ → ≠ ⇒ ⇔）にする（数や文字のあいだだけ）
        // （「n!=n(n−1)!」「0!=1」の ! は階乗：空白のない != は ≠ にしない）
        .replace(/(?<=[0-9A-Za-zα-ωΑ-Ω)\]}′²³ ])[ ]*(<=>|<->|<=|>=|!=|=>|->)[ ]*(?=[−\-]?[0-9A-Za-zα-ωΑ-Ω(\[{√ℝℕℤℚℂ])/g, (m, o) => o === '!=' && !/^ /.test(m) ? m : ' ' + ({ '<=>': '⇔', '<->': '↔', '<=': '≦', '>=': '≧', '!=': '≠', '=>': '⇒', '->': '→' })[o] + ' ')
        // 「xの値は-2である」「-7の絶対値」：半角の - と数だけの負の数（文の頭・助詞や空白のあと）は、数学のマイナス −（つなぎ符にしない）
        .replace(/(?<=^|[ 　、。（(「はがをにでともや])-(?=[0-9]+(?:\.[0-9]+)?(?:[ 　]*[<>≦≧=＝]|[のはがをにでとも、。）)]|である|です|$))/g, '−')
        // 「a-bi」「3-2i」「x-yの値」：1字の文字や虚数のあいだの半角の - は引き算（範囲の [a-z] は除く）
        .replace(/(?<![A-Za-z0-9\-\[])([0-9]*[a-z]|[0-9]+)-([0-9]*[a-z]{1,2}|[0-9]*i)(?![A-Za-z0-9\-\]])/g, (m, a, b) => /^[0-9]+$/.test(a) && !/i$/.test(b) ? m : a + '−' + b);
      // ことばの式「（底辺）×（高さ）÷2」「（面積）=15×12=180」：式の中の日本語はカッコに入れた仮名で、記号と続けて書く
      // （サクセスの数学検定の点字：⠶⠿⠴⠻⠣⠶⠒⠒⠼⠁⠑⠡⠼⠁⠃⠒⠒⠼⠁⠓⠚）
      const WT = '[（(][一-鿿々ぁ-ゖァ-ヺー]{1,12}[）)]', WN = '[0-9０-９]+(?:[.．][0-9０-９]+)?';
      const wfRe = new RegExp('(?:' + WT + '|' + WN + ')(?:[ 　]*[×÷＋－+−=＝][ 　]*(?:' + WT + '|' + WN + '))+', 'g');
      const wf = [];
      for (const m of t.matchAll(wfRe)) {
        if (!new RegExp(WT).test(m[0]) || !/[×÷＋＝=+]|[0-9０-９）)][ 　]*[－−]/.test(m[0])) continue;
        // 注の印・曜日・会社の略などのカッコ（割合（注）＋1％・（株）＋…）は、ことばの式の項でない（国税庁の点字 ワリアイ※1 プラス 1％）
        if (new RegExp(WT, 'g').test(m[0]) && m[0].match(new RegExp(WT, 'g')).some(w => /^[（(](?:注[0-9０-９]*|註|※|続|略|笑|株|有|財|社|祝|休|[月火水木金土日]|税込|税抜|仮称|予定|敬称略|予|案)[）)]$/.test(w))) continue;
        if (typeof tokenize !== 'function') continue;
        const raw = m[0].replace(/[ 　]/g, '').replace(new RegExp(WT, 'g'), w => '（' + toKatakana(symbolsToKana(w.slice(1, -1), tokenize, opts).kana.replace(/[ 　]/g, '')) + '）');
        wf.push({ start: m.index, end: m.index + m[0].length, raw });
      }
      // 日本語の物質名の反応式「水素＋酸素→水」（手引 第8章第4節：日本語の部分は言葉を囲むカッコ、＋・→ の前後は1マスあけ）
      if (typeof tokenize === 'function' && /[→⟶]/.test(t) && /[＋+]/.test(t) && /[一-鿿々ぁ-ゖァ-ヺ][ 　]*[＋+→⟶]/.test(t)) {
        const tk = tokenize(t); let off = 0;
        const T = tk.map(x => { const o = { s: x.surface_form, pos: x.pos, p1: x.pos_detail_1, a: off }; off += x.surface_form.length; o.b = off; return o; });
        const isN = x => x && x.pos === '名詞' && !/非自立|代名詞|数/.test(x.p1) && /^[一-鿿々ぁ-ゖァ-ヺー]+$/.test(x.s);
        for (let k = 0; k < T.length; k++) {
          if (!isN(T[k]) || (k > 0 && isN(T[k - 1]))) continue;
          let e = k; while (isN(T[e])) e++;
          const ands = [[k, e]], ops = [];
          while (T[e] && /^[＋+→⟶]$/.test(T[e].s) && isN(T[e + 1])) { const st = e + 1; let en = st; while (isN(T[en])) en++; ops.push(T[e].s); ands.push([st, en]); e = en; }
          if (!ops.some(o => /[→⟶]/.test(o)) || !ops.some(o => /[＋+]/.test(o)) || (T[e] && isN(T[e]))) continue;
          const a = T[k].a, b = T[e - 1].b;
          if (wf.some(w => w.start < b && a < w.end)) continue;
          const raw = '\ue0f0' + ands.map(([x, y], q) => (q ? ({ '＋': '+', '+': '+', '→': '→', '⟶': '→' })[ops[q - 1]] : '') + '（' + toKatakana(symbolsToKana(T.slice(x, y).map(z => z.s).join(''), tokenize, opts).kana.replace(/[ 　]/g, '')) + '）').join('');
          wf.push({ start: a, end: b, raw, chem: true }); k = e - 1;
        }
      }
      // 括弧のないことばの式「電圧＝抵抗×電流」「速さ＝道のり÷時間」「面積＝縦×横」（手引 第8章第4節 ⠰⠶でんあつ⠶⠒⠒⠶ていこー⠶⠡⠶でんりゅー⠶）：
      // 語の切れ目は形態素解析の名詞のまとまり。＝ と ×・÷ がどちらもあって、語が2つ以上のときだけ式にする。語のあとの［V］は語といっしょにカッコに入れる（電圧［V］ ⠶でんあつ⠀⠰⠠⠧⠶）
      if (typeof tokenize === 'function' && /[＝=]/.test(t) && /[×÷]/.test(t) && /[一-鿿々ぁ-ゖァ-ヺ](?:［[^］]{1,4}］)?[＝=×÷]/.test(t)) {
        const tk = tokenize(t); let off = 0;
        const T = tk.map(x => { const o = { s: x.surface_form, pos: x.pos, p1: x.pos_detail_1, a: off }; off += x.surface_form.length; o.b = off; return o; });
        const isN = x => x && x.pos === '名詞' && !/非自立|代名詞|数/.test(x.p1) && /^[一-鿿々ぁ-ゖァ-ヺー]+$/.test(x.s);
        const operand = k => { // k から始まる語（名詞の並び・形容詞＋接尾の さ）か数。[語の終わり, 種類]
          if (T[k] && /^[0-9０-９]+$/.test(T[k].s) && T[k + 1] && /^[.．]$/.test(T[k + 1].s) && T[k + 2] && /^[0-9０-９]+$/.test(T[k + 2].s)) return [k + 3, 'num']; // 3.14（辞書が 3 . 14 に分けたとき）
          if (T[k] && /^[0-9０-９]+(?:[.．][0-9０-９]+)?$/.test(T[k].s)) return [k + 1, 'num'];
          let e = k;
          while (T[e] && (isN(T[e]) || (T[e].pos === '形容詞' && T[e + 1] && T[e + 1].p1 === '接尾') || (T[e].p1 === '接尾' && e > k) || (T[e].pos === '接頭詞' && isN(T[e + 1])))) e++;
          if (e === k) return null;
          if (T[e] && T[e].s === '［' && T[e + 2] && T[e + 2].s === '］' && /^[A-Za-zΩΩ℃%]{1,4}$/.test(T[e + 1].s)) return [e + 3, 'word'];
          return [e, 'word'];
        };
        for (let k = 0; k < T.length; k++) {
          if (k > 0 && (isN(T[k - 1]) || T[k - 1].pos === '形容詞' || T[k - 1].pos === '接頭詞')) continue; // 語の途中から始めない
          const first = operand(k); if (!first) continue;
          const ops = [], ands = [[k, first[0], first[1]]]; let e = first[0];
          while (T[e] && /^[＝=×÷＋+－−]$/.test(T[e].s)) { const nx = operand(e + 1); if (!nx) break; ops.push(T[e].s); ands.push([e + 1, nx[0], nx[1]]); e = nx[0]; }
          if (!ops.some(o => /[＝=]/.test(o)) || !ops.some(o => /[×÷]/.test(o)) || ands.filter(x => x[2] === 'word').length < 2) continue;
          if (T[e] && (isN(T[e]) || /^[A-Za-z0-9０-９]/.test(T[e].s))) continue;
          const a = T[k].a, b = T[e - 1].b;
          if (wf.some(w => w.start < b && a < w.end)) continue;
          let raw = '';
          ands.forEach(([x, y, kind], q) => {
            if (q) raw += { '＝': '=', '=': '=', '×': '×', '÷': '÷', '＋': '+', '+': '+', '－': '−', '−': '−' }[ops[q - 1]];
            const txt = T.slice(x, y).map(z => z.s).join('');
            if (kind === 'num') { raw += txt.replace(/[０-９．]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)); return; }
            const um = /［([^］]+)］$/.exec(txt), word = um ? txt.slice(0, um.index) : txt;
            raw += '（' + toKatakana(symbolsToKana(word, tokenize, opts).kana.replace(/[ 　]/g, '')) + (um ? ' ' + um[1] : '') + '）';
          });
          wf.push({ start: a, end: b, raw }); k = e - 1;
        }
      }
      // 漢字・仮名の単位の関係式「1メートル＝100センチメートル」「1時間＝60分」（手引 第8章第3節：数１＝めーとる＝：：数１００＝せんちめーとる＝、
      // 式の中の漢字や仮名の単位は言葉を囲むカッコで囲む）。英字の単位とまじる「1カップ＝100mL」は数と単位をまとめて第1カッコ
      // （点字教科書編集資料 算数：⠰⠶⠼⠁⠡⠂⠠⠭⠶⠒⠒⠶⠼⠁⠚⠚⠰⠇⠶）
      if (typeof tokenize === 'function' && /[0-9０-９][ 　]?[一-鿿ァ-ヺ][^＝=]{0,8}[ 　]*[＝=][ 　]*[0-9０-９]/.test(t)) {
        const JU = 'キロメートル|センチメートル|ミリメートル|メートル|キログラム|ミリグラム|グラム|トン|デシリットル|ミリリットル|リットル|カップ|ヘクタール|アール|時間|分|秒|日|週間|か月|ヶ月|年'; // （1回＝500円・1期＝5月 のような値段や区分けは式にしない：度量衡と時間の単位だけ）
        const AU = '[kMGm]?[ΩΩ]|kcal|kWh|mL|dL|kL|ml|dl|kl|' + UNIT_EXPR + '|l|ℓ';
        const QU = '([0-9０-９]+(?:[.．][0-9０-９]+)?)[ 　]?(' + JU + '|' + AU + ')';
        const qre = new RegExp('(?<![0-9０-９.．A-Za-z一-鿿ァ-ヺ])' + QU + '(?:[ 　]*[＝=][ 　]*' + QU + ')+(?![0-9０-９A-Za-z一-鿿ァ-ヺ])', 'g');
        for (const m of t.matchAll(qre)) {
          if (wf.some(w => w.start < m.index + m[0].length && m.index < w.end)) continue;
          const qs = [...m[0].matchAll(new RegExp(QU, 'g'))];
          const ja = qs.filter(q => new RegExp('^(?:' + JU + ')$').test(q[2])).length;
          if (!ja) continue; // 英字の単位だけの式は findMath（数と単位を ⠶ でくくる）
          const num = x => x.replace(/[０-９．]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
          const rd = q => toKatakana(symbolsToKana(num(q[1]) + q[2], tokenize, opts).kana.replace(/[ 　]/g, '')).replace(/^[0-9.]+/, '');
          const raw = qs.map(q => num(q[1]) + (ja === qs.length ? '（' + rd(q) + '）' : '\ue0ee' + (new RegExp('^(?:' + JU + ')$').test(q[2]) ? rd(q) : q[2]) + '\ue0ed')).join('=');
          wf.push({ start: m.index, end: m.index + m[0].length, raw });
        }
      }
      // 地学の経度・緯度と方角（139°46′E・走向 N25°E・傾斜 30°SE）：° は ⠰⠙、′ は ⠤、方角は大文字（手引 第8章第4節
      // ⠼⠁⠉⠊⠰⠙⠀⠼⠙⠋⠤⠠⠑・⠰⠠⠝⠼⠃⠑⠰⠙⠠⠑・⠼⠉⠚⠰⠙⠠⠠⠎⠑）。度と分のあいだは1マスあける
      if (/[°º]/.test(t) && /[NSEW]/.test(t)) {
        const geo = [];
        for (const m of t.matchAll(/(?<![0-9.A-Za-z])([0-9]{1,3}[°º])[ 　]?([0-9]{1,2}(?:\.[0-9]+)?[′'’](?:[0-9]{1,2}(?:\.[0-9]+)?[″"”])?)[ 　]?([NSEW])(?![A-Za-z])/g)) {
          const a = m.index, b = a + m[1].length, c = a + m[0].length - m[3].length - m[2].length - (/[ 　]$/.test(m[0].slice(0, -1)) ? 1 : 0);
          geo.push({ start: a, end: b, raw: m[1].replace('º', '°') }, { start: m.index + m[0].indexOf(m[2], m[1].length), end: a + m[0].length, raw: (m[2] + m[3]).replace(/['’]/, '′').replace(/["”]/, '″') });
        }
        for (const m of t.matchAll(/(?<![0-9.A-Za-z])(?:[NS][ 　]?)?[0-9]{1,2}[°º](?:[NS][EW]|[NSEW])(?![A-Za-z])|(?<![0-9.A-Za-z])[NS][0-9]{1,2}[°º][EW](?![A-Za-z])/g))
          if (!geo.some(g => g.start < m.index + m[0].length && m.index < g.end)) geo.push({ start: m.index, end: m.index + m[0].length, raw: m[0].replace(/[ 　]/g, '').replace('º', '°') });
        for (const g of geo) if (!wf.some(w => w.start < g.end && g.start < w.end)) wf.push(g);
      }
      // LaTeX の $…$ から作った式（印 \ue0f1 … \ue0f2）は必ず式にする
      const forced = [];
      // （中を数式の範囲の探し方で分けられて、式でない字が残らないとき（場合分けの x (x ≧ 0), −x (x < 0)）は、その分け方を使う）
      if (t.includes('\ue0f1')) for (const fm of t.matchAll(/\ue0f1([^\ue0f1\ue0f2]*)\ue0f2/g)) {
        const inner = fm[1], st = fm.index + 1, en = fm.index + fm[0].length;
        if (!inner.trim()) { forced.push({ start: fm.index, end: en, raw: '', empty: true }); continue; }
        // 論理の ⇒ ⇔ をはさむ式（$p \Rightarrow q$）は、矢印の前後で別の式にする（数学の点字書：⠰⠽⠒⠒⠜⠭⠀⠪⠒⠒⠕⠀⠰⠭⠒⠒⠽⠘⠼⠃）
        // （否定の ¬ も式の外に出して ヒテイ と読む：点字の記号を確かめていないので）
        if (/[⇒⇔¬∴∵]/.test(inner)) {
          forced.push({ start: fm.index, end: st, raw: '', empty: true }); let off = st;
          for (const piece of inner.split(/([⇒⇔¬∴∵])/)) {
            if (piece && !/^[⇒⇔¬∴∵]$/.test(piece) && piece.trim()) { const a = off + piece.length - piece.replace(/^[ 　]+/, '').length; forced.push({ start: a, end: a + piece.trim().length, raw: piece.trim() }); }
            off += piece.length;
          }
          forced.push({ start: en - 1, end: en, raw: '', empty: true });
          continue;
        }
        const sub = findMath(inner);
        let rest = '', q = 0; for (const x of sub) { rest += inner.slice(q, x.start); q = x.end; } rest += inner.slice(q);
        if (sub.length && !/[^\s　,，]/.test(rest)) {
          forced.push({ start: fm.index, end: st, raw: '', empty: true });
          for (const x of sub) forced.push({ ...x, start: st + x.start, end: st + x.end });
          forced.push({ start: en - 1, end: en, raw: '', empty: true });
        } else forced.push({ start: fm.index, end: en, raw: inner.trim() });
      }
      const fixed = [...forced, ...wf.filter(w => !forced.some(f => f.start < w.end && w.start < f.end))];
      const sp = [...fixed, ...findMath(t).filter(x => !fixed.some(w => w.start < x.end && x.start < w.end))].sort((a, b) => a.start - b.start);
      if (!sp.length) continue;
      const parts = []; let p0 = 0;
      for (const x of sp) {
        if (x.start > p0) parts.push({ text: t.slice(p0, x.start) });
        if (!x.empty) parts.push({ math: x.raw, unit: !!x.unit });
        p0 = x.end;
      }
      if (p0 < t.length) parts.push({ text: t.slice(p0) });
      segs.splice(k, 1, ...parts);
    }
    let kana = '';
    const unresolved = [], checks = [], foreign = [];
    for (const sg of segs) {
      if (sg.text) foreign.push(...foreignParts(sg.text)); // 発音記号の中は除く
      if (sg.ipa) {
        const ir = ipaToBraille(sg.ipa, sg.slash ? '/' : '[');
        kana += (kana && !/ $/.test(kana) ? ' ' : '') + '⟦' + (sg.slash && ir.full ? IPA_SLASH : '') + sg.ipa + '⟧';
        if (ir.defined && ir.defined.length) {
          const marks = [...new Set(ir.defined.filter(x => /\p{M}/u.test(x)))].map(x => '◌' + x + '＝' + (IPAB_TD[x] || '⠨⠴'));
          checks.push({ surface: sg.ipa, kana: '⟦' + sg.ipa + '⟧', options: [], note: 'IPA Braille の表にない記号を、文書ごとに決める記号で書きました（' + [...(ir.tds || []), ...marks].join('、') + '）。文書の初めに断り書きを入れてください' });
        }
        if (ir.full) checks.push({ surface: sg.ipa, kana: '⟦' + sg.ipa + '⟧', options: [], note: '国際音声記号の点字（IPA Braille）で書きました。英語の発音記号の表にない記号が入っているためです' });
        continue;
      }
      if (sg.url) { kana += (kana && !/ $/.test(kana) ? ' ' : '') + '⟬' + sg.url + '⟭'; continue; }
      // 単位（10m²）は数に続け、数式は前後を1マスあける
      if (sg.math) {
        kana += (sg.unit || !kana || / $/.test(kana) || /[「『（(〔［\[【“〈《＜]$/.test(kana) ? '' : ' ') + '⟮' + sg.math + '⟯';
        continue;
      }
      if (!sg.text.trim()) { if (kana) kana += ' '; continue; }
      // 式のすぐあとの ひらがな・上・内（⟮a+b⟯はいくらか・⟮x＝t⟯とおく・⟮R³⟯上で・⟮R²⟯内の）：前に名詞の「式」を置いて読み、その読みを外す
      // （辞書が式のない「はいくらか」を はい＋くら、「上で」を うえ と読むため。ワ イクラカ・ト オク・ジョーデ・ナイノ）
      const phOk = /[⟯]$/.test(kana) && (/^[ぁ-ゖ]/.test(sg.text) || /^[上内][^一-鿿々]/.test(sg.text) || /^[上内]$/.test(sg.text));
      // 式のすぐあとの助数詞（⟮2n⟯人・⟮3a⟯個）：前に数の「15」を置いて読み、その読みを外す（人 を ヒト と読まない）
      const phNum = !phOk && /[⟯]$/.test(kana) && /^(?:人|個|本|枚|冊|回|倍|歳|台|日|時間|分|秒|通り|円|匹|頭|羽|杯|番|度)(?![一-鿿々])/.test(sg.text);
      const parts = prepareSumiji(normalizeInput((phOk ? '式' : phNum ? '15' : '') + sg.text)).split(WIDE_GAP);
      const res = parts.map(p => {
        if (p.indexOf(NAME_GAP) < 0) return symbolsToKana(p, tokenize, opts);
        // （ひらがなだけの名前（もりうち　すみこ）は1語：モリウチ スミコ。とちぎの目録の点字 スガハラ ヒロクニ）
        const qs = p.split(NAME_GAP);
        const rs = qs.map((q, k) => {
          // （名字　名前　著 の3つに分けたときの部分は8字まで1語：にかいどう・こうしろう。名前と 著 の2つのときは4字まで：いしいももこ は名字と名前）
          const hk = x => toKatakana(x).replace(/([オコゴソゾトドノホボポモヨロョォウクグスズツヅヌフブプムユルュゥヴ])ウ/g, '$1ー');
          // （名字と名前を続けて書いた ひらがなの名前（かどのえいこ作）は、名字と名前の読みの表で分けられれば分ける：カドノ エイコ）
          { const sp = k < qs.length - 1 && qs.length === 2 ? hiraNameSplit(q) : null; if (sp) return { kana: sp.map(hk).join(' '), unresolved: [], checks: [] }; }
          if ((qs.length >= 3 ? /^[ぁ-ゖー]{2,8}$/ : /^[ぁ-ゖー]{2,4}$/).test(q) && !/^(さく|やく|ぶん|ほか)$/.test(q)) return { kana: hk(q), unresolved: [], checks: [] };
          // （名字のあとの漢字1・2字の名前（奈良　勲　編・鈴木　恵　訳）は、よくある名字 山田 をつけて辞書で引き、名前として読めればその読み：イサオ。1字だけだと クン と読む）
          // （1字の名前のうち、名前の読みがほぼ決まっている字だけ：礼 は レイ・アヤ の両方があるので入れない）
          if (k >= 1 && q.length === 1 && /[勲茂進勇実学豊清修隆剛武忠博弘稔仁均薫誠聡崇恵浩宏昇登守治保亨徹透悟覚望緑翼勉努肇旭晃彰栄環操勝繁稔衛満巌巖宏寛]/.test(q) && /^[一-鿿々]{1,3}$/.test(qs[k - 1]) && typeof tokenize === 'function') {
            let tt = null; try { tt = tokenize('山田' + q); } catch (e) { tt = null; }
            if (tt && tt.length >= 2 && tt[0].surface_form === '山田') {
              const rest = tt.slice(1);
              if (rest.map(x => x.surface_form).join('') === q && rest.every(x => x.pos_detail_2 === '人名' && x.pos_detail_3 === '名' && x.pronunciation && x.pronunciation !== '*')) return { kana: rest.map(x => x.pronunciation).join(''), unresolved: [], checks: [] };
            }
          }
          KNAME_NEXT = !!(qs[k + 1] && KNAME_AFTER.test(qs[k + 1]));
          try { return symbolsToKana(q, tokenize, opts); } finally { KNAME_NEXT = false; }
        });
        return { kana: rs.map(r => r.kana).filter(Boolean).join(' '), unresolved: [].concat(...rs.map(r => r.unresolved)), checks: [].concat(...rs.map(r => r.checks)) };
      });
      let k = res.map(r => r.kana).join('  ');
      if (phOk || phNum) { const P = phOk ? 'シキ' : '15'; if (k.startsWith(P)) k = k.slice(P.length).replace(/^ /, ''); else { const r0 = symbolsToKana(prepareSumiji(normalizeInput(sg.text)), tokenize, opts); k = r0.kana; } }
      // 式・アドレスのすぐあとの「は」は助詞（√2は → ⟮√2⟯ ワ。1字だけの「は」を笑い声と読まない）
      if (/[⟯⟭⟧]$/.test(kana) && /^[ 　]*は(?![ぁ-ゖ])/.test(sg.text) && /^ハ/.test(k)) k = 'ワ' + k.slice(1);
      if (kana && k && !/^[。、，．？！?!」』）)〕］\]】”]/.test(k) && !(/^[,.](?![0-9])/.test(k) && /[⟯⟭]$/.test(kana)) && !/ $/.test(kana)) kana += ' ';
      kana += k;
      res.forEach(r => { unresolved.push(...r.unresolved); checks.push(...r.checks); });
    }
    // 〔 〕【 】［ ］は第1カッコ（ ）にする。丸カッコの中や、中に丸カッコがあるときだけそのまま（第2カッコ ⠐⠶ ⠶⠂）
    // （点字の手本：【】→（） 名古屋市会だより 564・愛盲時報 217・厚労省 4、〔〕［］も（）。第2カッコの例 0）
    // 数＋助数詞のあとの 半（1年半・1時間半・1か月半・3時半）は続ける（点字データ 1カゲツハン 16：0・1ジカンハン 8：0・1ネンハン 8：1）
    kana = kana.replace(/([0-9]+(?:ネン|カゲツ|ジカン|ジ|ニチ|シューカン|フン|プン|ビョー|サイ|バイ|セイキ|ネンカン|ニチカン|カネン|ツキ)) ハン(?=ブリ|[^ァ-ヺー]|$)/g, '$1ハン')
      .replace(/([0-9]+(?:ネン|カゲツ|ジカン|ジ|ニチ|シューカン|フン|プン|ビョー|サイ|バイ|ネンカン|ニチカン)) ハン(テイド|グライ|クライ|ホド|アマリ|イジョー|イカ|ミマン|ゴ|マエ)(?=[ヲガワニノデトモヤヘ]|[^ァ-ヺー]|$)/g, '$1ハン $2');
    return { kana: geneMark(sqToParen(kana.replace(/ +$/, '')), text), unresolved, checks, foreign };
  }
  // 遺伝子の記号（AaBb・AABB・aabb）：顕性（大文字）は大文字符、潜性（小文字）は外字符を1字ずつ付ける（手引 第8章第4節 ＡａＢｂ 外大Ａ外Ａ大ｂ外ｂ）。
  // 印 \ue0e9 を語の前に付ける。同じ字の大文字・小文字の組（Aa）があるか、遺伝の話の行だけ
  const GENE_CTX = /遺伝|顕性|潜性|優性|劣性|交配|対立形質|純系|配偶子|受粉|メンデル|表現型|雑種|ホモ接合|ヘテロ接合/;
  function geneMark(kana, src) {
    if (!/[A-Za-z]{2}/.test(kana)) return kana;
    const ctx = GENE_CTX.test(src);
    const geno = w => { if (w.length < 2 || w.length % 2 || w.length > 8) return 0; const ls = new Set(); let mixed = false;
      for (let k = 0; k < w.length; k += 2) { const a = w[k], b = w[k + 1]; if (a.toLowerCase() !== b.toLowerCase() || ls.has(a.toLowerCase())) return 0; ls.add(a.toLowerCase()); if (a !== b) mixed = true; }
      return mixed ? 2 : 1; };
    if (!ctx && !/(?<![A-Za-z])(?:[A-Za-z]{2}){1,4}(?![A-Za-z])/.test(kana.replace(/[⟮⟬⟦][^⟯⟭⟧]*[⟯⟭⟧]/g, ' '))) return kana;
    return kana.split(/([⟮⟬⟦][^⟯⟭⟧]*[⟯⟭⟧])/).map((part, k) => k % 2 ? part : part.replace(/⟪((?:[A-Za-z]{2}){1,4})⟫|(?<![A-Za-z'’ʼ\ue0e9])((?:[A-Za-z]{2}){1,4})(?![A-Za-z'’ʼ])/g, (m, a, b) => {
      const w = a || b, g = geno(w);
      return g === 2 || (g === 1 && ctx) ? '\ue0e9' + w : m;
    })).join('');
  }

  // ---------- 点字に専用の記号がないものの読み替え ----------
  // 点訳のてびきの考え方に合わせて、読みに置き換えるか、飾りなら省く
  const READ = { __proto__: null,
    '℃': 'ド', '℉': 'カシド', '°': 'ド', '%': 'パーセント', '％': 'パーセント', '‰': 'パーミル',
    '&': ' アンド ', '＆': ' アンド ', '@': ' アット ', '＠': ' アット ', '#': 'シャープ', '＃': 'シャープ',
    '§': 'セクション ', '¶': '', '†': '※', '‡': '※', '*': '※', '＊': '※',
    '○': 'マル', '◯': 'マル', '◎': 'ニジューマル', '●': 'クロマル', '△': 'サンカク', '▲': 'クロサンカク',
    '▽': 'ギャクサンカク', '▼': 'クロギャクサンカク', '□': 'シカク', '■': 'クロシカク', '◇': 'ヒシガタ', '◆': 'クロヒシガタ',
    '☆': 'シロボシ', '★': 'クロボシ', '✓': 'チェック', '✔': 'チェック', '☑': 'チェック', '☐': 'シカク', '✕': 'バツ', '✖': 'バツ',
    '¦': ' ', '|': ' ', '｜': ' ', '\\': ' ', '＼': ' ', '^': '', '_': '', '`': '', '＾': '', '＿': '',
    // 〒 は ユー（点字データ ユー 260-0013 2,445：ユービン バンゴー 14）
    '〒': 'ユー ', '☎': 'デンワ ', '☏': 'デンワ ', '№': 'No.', '〃': 'ドージョー', '仝': 'ドージョー', '〆': 'シメ',
    '±': ' プラスマイナス ', '∓': ' マイナスプラス ', '≦': ' ショーナリ イコール ', '≤': ' ショーナリ イコール ', '≧': ' ダイナリ イコール ', '≥': ' ダイナリ イコール ',
    '≠': ' ノット イコール ', '≒': ' ニアリー イコール ', '≈': ' ニアリー イコール ', '∞': 'ムゲンダイ', '√': 'ルート', '∴': 'ユエニ', '∵': 'ナゼナラバ',
    '∑': 'シグマ', '∫': 'インテグラル', '∠': 'カク ', '⊥': 'スイチョク', '∥': 'ヘイコー', '△': 'サンカク',
    '↑': 'ウエムキ ヤジルシ ', '↓': 'シタムキ ヤジルシ ', '⇧': 'ウエムキ ヤジルシ ', '⇩': 'シタムキ ヤジルシ ',
    '¥': 'エン', '￥': 'エン', '$': 'ドル', '＄': 'ドル', '€': 'ユーロ', '£': 'ポンド', '￡': 'ポンド', '¢': 'セント', '￠': 'セント', '₩': 'ウォン',
    'α': 'アルファ', 'β': 'ベータ', 'γ': 'ガンマ', 'δ': 'デルタ', 'ε': 'イプシロン', 'ζ': 'ゼータ', 'η': 'イータ', 'θ': 'シータ',
    'ι': 'イオタ', 'κ': 'カッパ', 'λ': 'ラムダ', 'μ': 'ミュー', 'ν': 'ニュー', 'ξ': 'クシー', 'ο': 'オミクロン', 'π': 'パイ',
    'ρ': 'ロー', 'σ': 'シグマ', 'ς': 'シグマ', 'τ': 'タウ', 'υ': 'ユプシロン', 'φ': 'ファイ', 'χ': 'カイ', 'ψ': 'プサイ', 'ω': 'オメガ',
    'Α': 'アルファ', 'Β': 'ベータ', 'Γ': 'ガンマ', 'Δ': 'デルタ', 'Θ': 'シータ', 'Λ': 'ラムダ', 'Π': 'パイ', 'Σ': 'シグマ', 'Φ': 'ファイ', 'Ψ': 'プサイ', 'Ω': 'オメガ',
    'Ε': 'イプシロン', 'Ζ': 'ゼータ', 'Η': 'イータ', 'Ι': 'イオタ', 'Κ': 'カッパ', 'Μ': 'ミュー', 'Ν': 'ニュー', 'Ξ': 'クシー', 'Ο': 'オミクロン', 'Ρ': 'ロー', 'Τ': 'タウ', 'Υ': 'ユプシロン', 'Χ': 'カイ',
    // ギリシャ文字の別の形・古い字・コプト文字
    'ϐ': 'ベータ', 'ϑ': 'シータ', 'ϒ': 'ユプシロン', 'ϕ': 'ファイ', 'ϖ': 'パイ', 'ϰ': 'カッパ', 'ϱ': 'ロー', 'ϵ': 'イプシロン', 'ϴ': 'シータ', 'ϲ': 'シグマ', 'Ϲ': 'シグマ',
    'ϳ': 'ヨット', 'Ϳ': 'ヨット', 'Ϝ': 'ディガンマ', 'ϝ': 'ディガンマ', 'Ϙ': 'コッパ', 'ϙ': 'コッパ', 'Ϟ': 'コッパ', 'ϟ': 'コッパ', 'Ϛ': 'スティグマ', 'ϛ': 'スティグマ',
    'Ϡ': 'サンピ', 'ϡ': 'サンピ', 'Ͱ': 'ヘータ', 'ͱ': 'ヘータ', 'Ͳ': 'サンピ', 'ͳ': 'サンピ', 'Ͷ': 'ディガンマ', 'ͷ': 'ディガンマ', 'Ϸ': 'ショー', 'ϸ': 'ショー', 'Ϻ': 'サン', 'ϻ': 'サン',
    'Ϗ': 'カイ', 'ϗ': 'カイ', 'ͻ': 'シグマ', 'ͼ': 'シグマ', 'ͽ': 'シグマ', 'Ͻ': 'シグマ', 'Ͼ': 'シグマ', 'Ͽ': 'シグマ', '϶': 'ハンテンシタ イプシロン', 'ϼ': 'ロー',
    'Ϣ': 'シャイ', 'ϣ': 'シャイ', 'Ϥ': 'ファイ', 'ϥ': 'ファイ', 'Ϧ': 'ハイ', 'ϧ': 'ハイ', 'Ϩ': 'ホリ', 'ϩ': 'ホリ', 'Ϫ': 'ジャンジャ', 'ϫ': 'ジャンジャ', 'Ϭ': 'キマ', 'ϭ': 'キマ', 'Ϯ': 'ティ', 'ϯ': 'ティ',
    '͵': '', '΄': '', '΅': '', 'ʹ': '′',
    '·': '・', '•': '・', '◦': '・', '‧': '・', '∙': '・', '･': '・', '〝': '“', '〟': '”', '‘': '“', '’': '”', '＂': '"',
    '〘': '〔', '〙': '〕', '〚': '〔', '〛': '〕', '{': '〔', '}': '〕', '｛': '〔', '｝': '〕',
    // 二重矢印 ⇒ は ⇒ のまま（点字は文の矢印と同じ ⠒⠒⠕。数学の論理の ⇒ も ⠒⠒⠕：筑波技術短期大学テクノレポート No.4 の対照表。
    // → にすると「p → q」が写像の矢印 ⠒⠕ の式になる）
    '⟹': '⇒', '➡': '→', '⟶': '→', '➔': '→', '➜': '→', '➤': '→', '➢': '→', '▶': '→', '►': '→', '▸': '→', '⇨': '→',
    '⇐': '←', '⬅': '←', '⟵': '←', '◀': '←', '◄': '←', '⇦': '←', '⇔': '↔', '⟷': '↔', '⟺': '↔',
    '–': '-', '—': '―', '⸺': '―', '〜': '～', '∼': '～', '゠': '＝', '‼': '!!', '⁉': '!?', '⁈': '?!',
    '\u3000': ' ', '\u00a0': ' ', '\u2002': ' ', '\u2003': ' ', '\u2009': ' '
  };
  // 箇条書きの頭の飾り（点訳では省く）
  // 箇条書きの頭の印。記号の印（○●■◆★▶など）は点字の「⠔⠔」＋マスあけにする（BSEの見本の書き方）。
  // 中点・ハイフンの印は省く
  const MARK_RE = /^[ 　]*(?:[●○〇◎◆◇■□▪▫★☆✓✔✅☐☑☒▲△▼▽►▶▷▸▹➢➤➣➥➧➨➩➪➫➬➭➮➯➱❖◉◯⚫⚪◘◙⦿⊙⊚◈◊❍❏❐❑❒⬛⬜◼◻◾◽⯀⯁⬤✦✧✪✫✬✭✮✯✰❂☛☞➔➜➙➛➝➞➟➠➡]|[\u{1f784}-\u{1f7d8}\u{1f539}\u{1f538}\u{1f536}\u{1f537}\u{1f53a}\u{1f53b}\u{1f518}])\ufe0f?(?![○〇◯△□×を印]|[年月日時分秒](?:[○〇◯△□]|から|まで|ごろ|頃|以[降内]|[～〜、，。 　]|$)|[一-鿿][×✕╳][一-鿿](?![一-鿿]))[ 　]*/u;
  const BULLET_RE = /^[ 　]*(?:[•◦・‣⁃⁌⁍∙⋅]|[-–—*＊][ 　])[ 　]*/;
  const MARK = '⁑'; // 行頭の印（点字では ⠔⠔）
  const WIDE_GAP = '\ue020'; // 全角スペースの区切り（点字では2マスあけ）
  const NAME_GAP = '\ue021'; // 目録の名前の中の全角スペース（太田　京子　作）：1マスあけ。前後は別々に読む
  const CIRCLED = [[0x2460, 0x2473, 1], [0x3251, 0x325f, 21], [0x32b1, 0x32bf, 36], [0x2776, 0x277f, 1], [0x2780, 0x2789, 1], [0x278a, 0x2793, 1], [0x24eb, 0x24f4, 11], [0x24f5, 0x24fe, 1]];
  const circledNumber = cp => { if (cp === 0x24ff || cp === 0x24ea || cp === 0x1f10b || cp === 0x1f10c) return 0; if (cp >= 0x3248 && cp <= 0x324f) return (cp - 0x3247) * 10; for (const [a, b, n] of CIRCLED) if (cp >= a && cp <= b) return n + cp - a; return 0; };
  const isPictograph = c => /\p{Extended_Pictographic}/u.test(c) && !READ[c] && !PUNCT[c];
  // 互換文字（㎝・㈱・Ⅳ・²など）を普通の文字にする
  const COMPAT_RE = /[\u00b2\u00b3\u00b9\u00bc-\u00be\u2070-\u209f\u2100-\u214f\u2150-\u218f\u2474-\u24ea\u3200-\u33ff\ufb00-\ufb06]/g;

  // ---------- 記号・絵文字・まれな文字の表（js/symbols-data.js。tools/symbols/build.js で作る）----------
  // 種類：m 置き換え・r 読み（語として）・o 読み（演算記号・矢印。前後を区切る）・c 通貨（数のあとに読む）
  //       d 説明（点訳者挿入符 ⦅ ⦆ の中に名前を書く）・x 省く・X 省いて校正一覧へ・l 横線（棒線）・i 発音記号の字（IPA Braille）
  let SYM = new Map();   // 1字 → [種類, 値]
  let SYMSEQ = new Map(); // 絵文字の並び（👨\u200d👩\u200d👧・🇯🇵 など）：最初の字 → [[字の配列, 種類, 値], …]（長い順）
  let SYM_DESC = true;   // 絵文字や記号を名前で書く（点訳者挿入符）。false なら省く
  let CUR_RE = null;     // 通貨記号＋数（$5 → 5ドル）
  const curRead = u => READ[u] !== undefined ? READ[u] : (SYM.get(u) || [])[1] || '';
  function loadSymbols(text) {
    CONFIG_VER++;
    SYM = new Map(); SYMSEQ = new Map();
    for (const line of String(text || '').split('\n')) {
      if (!line) continue;
      const f = line.split('\t'), cps = Array.from(f[0]);
      if (cps.length === 1) SYM.set(f[0], [f[1], f[2] === undefined ? '' : f[2]]);
      else { const a = SYMSEQ.get(cps[0]) || []; a.push([cps, f[1], f[2] || '']); SYMSEQ.set(cps[0], a); }
    }
    for (const a of SYMSEQ.values()) a.sort((x, y) => y[0].length - x[0].length);
    const cur = '¥￥$＄€£￡¢￠₩' + [...SYM].filter(([, v]) => v[0] === 'c').map(([k]) => k).join('');
    CUR_RE = new RegExp('([' + cur.replace(/[\]\\^$-]/g, '\\$&') + '])[ 　]?([0-9０-９][0-9０-９,，.．]*)(?:[ 　]?([万億兆]))?', 'gu');
    return SYM.size;
  }
  loadSymbols(typeof TENJI_SYMBOLS !== 'undefined' ? TENJI_SYMBOLS : (typeof require === 'function' ? (() => { try { return require('./symbols-data.js'); } catch (e) { return ''; } })() : ''));
  const setSymbolMode = describe => { SYM_DESC = describe !== false; CONFIG_VER++; };
  // 数式の2乗・3乗・右下の1桁の数字の書き方。ふだんは手引の略記（x² ⠭⠣、x³ ⠭⠩、a₂ ⠁⠠⠆）。
  // full にすると略さない形（x² ⠭⠘⠼⠃、a₂ ⠁⠰⠼⠃。サクセスの『数学30講』シリーズの点字書の書き方）
  let MATH_FULL = false;
  const setMathStyle = full => { MATH_FULL = full === 'full' || full === true; CONFIG_VER++; };
  // 絵文字の並びを cs[i] から探す（異体字セレクタ・肌の色は飛ばして比べる）
  const SKIP_IN_SEQ = c => c === '\ufe0f' || c === '\ufe0e' || (c >= '\u{1f3fb}' && c <= '\u{1f3ff}');
  function symSeqAt(cs, i) {
    const cands = SYMSEQ.get(cs[i]);
    if (!cands) return null;
    for (const [seq, kind, val] of cands) {
      let j = i, k = 0;
      while (k < seq.length && j < cs.length) {
        if (cs[j] === seq[k]) { j++; k++; continue; }
        if (SKIP_IN_SEQ(cs[j])) { j++; continue; }
        break;
      }
      if (k === seq.length) { while (j < cs.length && SKIP_IN_SEQ(cs[j])) j++; return { len: j - i, kind, val, text: cs.slice(i, j).join('') }; }
    }
    return null;
  }
  // 説明（点訳者挿入符）の印：\ue0d0 元の文字 \ue0d2 種類 \ue0d2 値 \ue0d1。仮名にするときに ⦅ ⦆ と校正一覧の項目にする
  const SYM_OPEN = '\ue0d0', SYM_SEP = '\ue0d2', SYM_CLOSE = '\ue0d1';
  const SYM_PART_RE = /\ue0d0([^\ue0d2\ue0d1]*)\ue0d2([^\ue0d2\ue0d1]*)\ue0d2([^\ue0d1]*)\ue0d1/;

  // ---------- 文字の正規化（見えない字・異体字セレクタ・いろいろな空白・踊り字・変体仮名・異体字など）----------
  const INVISIBLE_RE = /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\u3164\ufe00-\ufe0d\ufeff\uffa0\u{1bca0}-\u{1bca3}\u{1d173}-\u{1d17a}\u{e0001}\u{e0100}-\u{e01ef}]/gu;
  const NFKC_RE = /[︐-︙︰-﹏﹐-﹫\u{1d400}-\u{1d7ff}\u{1fbf0}-\u{1fbf9}\u{1f100}-\u{1f10c}\u{1f110}-\u{1f16c}\u{1f190}\u{1f200}-\u{1f2ff}⑴-ⓩ㈀-㈞㉠-㉾]/gu;
  const CHOSEONG = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'; // ᄀ〜ᄒ（組み合わせ用の初声）→ 単独の字母
  const VOICED = { __proto__: null }, UNVOICED = { __proto__: null };
  for (const k in DAKU_SRC) { VOICED[DAKU_SRC[k]] = k; UNVOICED[k] = DAKU_SRC[k]; }
  const voiceOf = (c, v) => {
    const kata = c.replace(/[ぁ-ゖ]/g, x => String.fromCharCode(x.charCodeAt(0) + 0x60));
    const r = (v ? VOICED : UNVOICED)[kata] || kata;
    return /[ぁ-ゖ]/.test(c) ? r.replace(/[ァ-ヶ]/g, x => String.fromCharCode(x.charCodeAt(0) - 0x60)) : r;
  };
  // 旧字体・字の形がちがう字（剝・嚙・醬・學・國 など）は、辞書が読める今の字の形にする（剝がす → 剥がす、學校 → 学校）。
  // 表（symbols-data.js）の置き換えより先に通す（濵 → 浜、繡 → 繍）
  const JP_VAR = new Map();
  { const p = '㕒餌剝剥嚙噛摑掴繫繋搔掻醬醤鹼鹸蠟蝋屛屏繡繍簞箪禱祷潑溌瀆涜焰焔驒騨俠侠俱倶啞唖頰頬軀躯撹攪頸頚萊莱醱醗曽曾濵浜廣広學学實実經経濟済亞亜惡悪圍囲爲為壹壱隱隠營営榮栄衞衛驛駅圓円鹽塩緣縁艷艶歐欧毆殴奧奥櫻桜溫温價価假仮畫画會会壞壊懷懐擴拡殼殻覺覚樂楽卷巻陷陥寬寛關関歡歓觀観氣気歸帰僞偽戲戯犧犠舊旧據拠擧挙峽峡狹狭曉暁區区驅駆勳勲徑径惠恵溪渓莖茎螢蛍輕軽鷄鶏藝芸缺欠儉倹劍剣圈圏檢検權権獻献硏研縣県險険顯顕驗験嚴厳效効恆恒鑛鉱號号國国碎砕齋斎劑剤雜雑參参慘惨棧桟蠶蚕贊賛殘残絲糸齒歯兒児辭辞濕湿寫写釋釈壽寿收収從従澁渋獸獣縱縦肅粛處処敍叙將将稱称燒焼證証奬奨條条狀状乘乗淨浄剩剰疊畳孃嬢讓譲釀醸觸触囑嘱寢寝眞真盡尽圖図粹粋醉酔隨随髓髄數数樞枢聲声靜静齊斉攝摂竊窃專専戰戦淺浅潛潜纖繊踐践錢銭禪禅雙双壯壮搜捜插挿爭争總総聰聡莊荘裝装騷騒藏蔵臟臓卽即屬属續続墮堕體体對対帶帯滯滞臺台瀧滝擇択澤沢單単擔担膽胆團団彈弾斷断癡痴遲遅晝昼蟲虫鑄鋳廳庁聽聴敕勅鎭鎮遞逓鐵鉄轉転點点傳伝黨党盜盗燈灯當当鬪闘德徳獨独讀読屆届繩縄貳弐惱悩腦脳霸覇廢廃拜拝賣売麥麦發発髮髪拔抜蠻蛮祕秘濱浜甁瓶拂払佛仏竝並變変邊辺邉辺辨弁瓣弁辯弁舖舗步歩穗穂寶宝萠萌襃褒豐豊沒没飜翻每毎萬万滿満默黙彌弥譯訳藥薬與与豫予餘余譽誉搖揺樣様謠謡來来賴頼亂乱覽覧兩両獵猟綠緑壘塁淚涙勵励禮礼隸隷靈霊齡齢戀恋爐炉勞労樓楼錄録灣湾黃黄黑黒鷗鴎'; for (let i = 0; i < p.length; i += 2) JP_VAR.set(p[i], p[i + 1]); }
  const JP_VAR_RE = new RegExp('[' + [...JP_VAR.keys()].join('') + ']', 'g');
  const JP_VAR_TEST = new RegExp('[' + [...JP_VAR.keys()].join('') + ']');
  function normalizeChars(s) {
    s = String(s || '');
    if (/[^\u0000-\u024f\u3000-\u30ff\u4e00-\u9fff\uff00-\uffef]/.test(s)) s = s.normalize('NFC');
    // 名の終わりの 廣（戸倉廣 → ヒロシ）はそのまま。廣島・廣瀬 は 広 にする
    // 名のあとの 日記・氏・君・先生 などの前の 廣 もそのまま（戸倉廣日記 トクラ ヒロシ ニッキ）
    if (JP_VAR_TEST.test(s)) s = s.replace(JP_VAR_RE, (c, k) => c === '廣' && (!/[一-鿿]/.test(s[k + 1] || '') || (/[一-鿿]/.test(s[k - 1] || '') && /^(日記|氏|君|様|殿|先生|宛|家|著|編|訳|文書|書簡|夫妻|夫人)/.test(s.slice(k + 1)))) ? c : JP_VAR.get(c));
    if (!/[^ -~、-〄〆-〰ぁ-ゖァ-ヶー一-鿿！-～]/.test(s)) return s; // ふつうの字だけなら何もしない
    s = s.replace(INVISIBLE_RE, '').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '')
      .replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u2028\u2029]/g, ' ')
      .replace(/ゟ/g, 'より').replace(/ヿ/g, 'コト').replace(/\u{1f51f}/gu, '（10）')
      .replace(/([0-9#*])\ufe0f?\u20e3/g, (m, d) => d === '#' ? '＃' : d === '*' ? '＊' : '（' + d + '）') // 囲み数字の絵文字（1\ufe0f\u20e3）
      // 踊り字（こゝろ → こころ、いすゞ → いすず、いよ〳〵 → いよいよ、しみ〴〵 → しみじみ）
      .replace(/([ぁ-ゖァ-ヺ])([ゝゞヽヾ])/g, (m, a, r) => a + voiceOf(a, r === 'ゞ' || r === 'ヾ'))
      .replace(/([ぁ-ゖァ-ヺ一-鿿々]{2})(?:〳〵|〱)/g, '$1$1')
      .replace(/([ぁ-ゖァ-ヺ一-鿿々])([ぁ-ゖァ-ヺ一-鿿々])(?:〴〵|〲)/g, (m, a, b) => a + b + voiceOf(a, true) + b)
      .replace(/[〳〱]〵?/g, '〳').replace(/[〴〲]〵?/g, '〴').replace(/(.)〳/g, '$1$1').replace(/(.)〴/g, (m, a) => a + voiceOf(a, true)) // 1字だけのくの字点
      .replace(/[ヷヸヹヺ]/g, c => ({ 'ヷ': 'ヴァ', 'ヸ': 'ヴィ', 'ヹ': 'ヴェ', 'ヺ': 'ヴォ' })[c])
      // 電報の時刻（㍘ 〜 ㍰ は 0時 〜 24時）
      .replace(/[㍘-㍰]/g, c => (c.charCodeAt(0) - 0x3358) + '時')
      .replace(NFKC_RE, c => /\p{Extended_Pictographic}/u.test(c) ? c : c.normalize('NFKC').replace(/[\u1100-\u1112](?![\u1161-\u11a7])/g, j => CHOSEONG[j.charCodeAt(0) - 0x1100]));
    // 表の「置き換え」（矢印 → →、変体仮名 → 仮名、まれな異体字 → ふつうの漢字 など）
    if (SYM.size) {
      let out = '';
      const A = Array.from(s);
      for (let k = 0; k < A.length; k++) {
        const c = A[k];
        if (c === '⁄' && /[⁰¹²³⁴-⁹]/.test(A[k - 1] || '') && /[₀-₉]/.test(A[k + 1] || '')) { out += c; continue; } // 上付きと下付きの数字の分数 ¹¹⁄₁₃ はそのまま
        // （LaTeX の \lfloor 2.7 \rfloor のように、中に空白があるときも：空白をとばして見る）
        if ((c === '⌊' || c === '⌋') && (() => { let j = k + (c === '⌊' ? 1 : -1); while (A[j] === ' ') j += c === '⌊' ? 1 : -1; return /[0-9A-Za-zα-ω.+\-−]/.test(A[j] || ''); })()) { out += c; continue; } // 床関数 ⌊x⌋ は数式で書く（ガウス記号 [x]）
        const v = SYM.get(c); out += v && v[0] === 'm' ? v[1] : c;
      }
      s = out;
    }
    return s.replace(/([ぁ-ゖァ-ヺ])々/g, '$1$1').replace(/〵/g, ''); // 仮名のあとの 々（あ々 → ああ）、残ったくの字点の下半分
  }
  // 記号1字（または絵文字の並び）を、仮名にする前の文の中での形にする
  function symText(kind, val, src) {
    switch (kind) {
      case 'm': case 'r': case 'c': return val;
      case 'o': return ' ' + val + ' ';
      case 'l': return '―';
      case 'd': return SYM_DESC ? SYM_OPEN + src + SYM_SEP + 'd' + SYM_SEP + val + SYM_CLOSE : '';
      case 'X': return SYM_OPEN + src + SYM_SEP + 'X' + SYM_SEP + val + SYM_CLOSE;
      default: return ''; // x
    }
  }

  // 墨字の1行を、形態素解析の前に整える（記号の読み替え・飾りの除去）
  function sqToParen(s) {
    const OPEN = { __proto__: null, '〔': '〕', '【': '】', '［': '］' };
    let depth = 0, out = '';
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '（' || c === '(') depth++;
      else if ((c === '）' || c === ')') && depth > 0) depth--;
      if (OPEN[c] && depth === 0) {
        const j = s.indexOf(OPEN[c], i + 1);
        if (j > i && !/[（()）〔【［]/.test(s.slice(i + 1, j))) { out += '（' + s.slice(i + 1, j) + '）'; i = j; continue; }
      }
      out += c;
    }
    return out;
  }
  // 仮名の母音（ア イ ウ エ オ）。長音符・ン・ッ は前の字を見ない
  const VOWEL_ROWS = { __proto__: null, ア: 'アカサタナハマヤラワガザダバパァャヮヵ', イ: 'イキシチニヒミリギジヂビピィ', ウ: 'ウクスツヌフムユルグズヅブプゥュヴ', エ: 'エケセテネヘメレゲゼデベペェヶ', オ: 'オコソトノホモヨロヲゴゾドボポォョ' };
  function kanaVowel(ch) {
    const c = toKatakana(ch || '');
    for (const v in VOWEL_ROWS) if (VOWEL_ROWS[v].includes(c)) return v;
    return null;
  }
  let NAME_JOIN_RE = null;
  // 青空文庫の外字の注記の中身（「土へん＋竒」、第3水準1-15-61）から字を取り出す。JIS X 0213 の表（js/jisx0213.js）は初めて使うときに読む
  let JISX0213 = null;
  function aozoraGaiji(body) {
    const u = /U\+([0-9A-Fa-f]{4,6})/.exec(body);
    if (u) { const cp = parseInt(u[1], 16); if (cp > 0x20 && cp <= 0x10ffff) return String.fromCodePoint(cp); }
    const j = /(?:^|[、，,\s]|水準)([12])-(\d{1,2})-(\d{1,2})(?![0-9])/.exec(body);
    if (!j) return null;
    if (JISX0213 === null) {
      const d = typeof TENJI_JISX0213 !== 'undefined' ? TENJI_JISX0213 : (typeof require === 'function' ? (() => { try { return require('./jisx0213.js'); } catch (e) { return null; } })() : null);
      JISX0213 = d || {};
    }
    const row = JISX0213[j[1] + '-' + Number(j[2])], ten = Number(j[3]);
    if (row && ten >= 1 && ten <= 94) { const c = row.split('|')[ten - 1]; if (c) return c; }
    // 第1面の JIS X 0208 の字（1-2-22 など、表にない点）は、そのまま JIS X 0208 として読む（ブラウザの TextDecoder の EUC-JP）
    if (j[1] === '1' && typeof TextDecoder !== 'undefined') {
      try { const c = new TextDecoder('euc-jp', { fatal: true }).decode(new Uint8Array([0xA0 + Number(j[2]), 0xA0 + ten])); if (c && c !== '\ufffd') return c; } catch (e) { /* 字にもどせない */ }
    }
    return null;
  }

  // 昔の男の名前（〜右衛門・〜左衛門・〜兵衛）の頭の字の読み（点字の本・国立国会図書館の青空文庫の点訳の読み：ヤゴエモン、ヨジエモン、ヨリエモン、イナエモン、ブヘエ）
  const NAME_EL = { __proto__: null, 弥: 'ヤ', 与: 'ヨ', 仁: 'ジン', 次: 'ジ', 五: 'ゴ', 依: 'ヨリ', 稲: 'イナ', 庄: 'ショー', 武: 'ブ', 幸: 'コー', 当: 'トー', 源: 'ゲン', 惣: 'ソー', 総: 'ソー', 宗: 'ソー',
    治: 'ジ', 茂: 'モ', 団: 'ダン', 作: 'サク', 勘: 'カン', 半: 'ハン', 九: 'キュー', 又: 'マタ', 七: 'シチ', 嘉: 'カ', 甚: 'ジン', 清: 'セイ', 長: 'チョー', 孫: 'マゴ', 権: 'ゴン',
    喜: 'キ', 太: 'タ', 藤: 'トー', 伊: 'イ', 市: 'イチ', 善: 'ゼン', 伝: 'デン', 六: 'ロク', 八: 'ハチ', 十: 'ジュー', 吉: 'キチ', 久: 'キュー', 金: 'キン', 利: 'リ', 新: 'シン',
    文: 'ブン', 平: 'ヘイ', 佐: 'サ', 儀: 'ギ', 卯: 'ウ', 重: 'ジュー', 忠: 'チュー', 安: 'ヤス', 彦: 'ヒコ', 徳: 'トク', 角: 'カク', 郡: 'グン', 官: 'カン', 助: 'スケ', 瀬: 'セ',
    数: 'カズ', 杢: 'モク', 丈: 'ジョー', 覚: 'カク', 弁: 'ベン', 留: 'トメ', 定: 'サダ', 益: 'マス', 林: 'リン', 熊: 'クマ', 寅: 'トラ', 辰: 'タツ', 亀: 'カメ', 鶴: 'ツル', 松: 'マツ' };
  const NAME_EL2 = { __proto__: null, 源五: 'ゲンゴ', 弥五: 'ヤゴ', 与次: 'ヨジ', 八十: 'ヤソ', 与五: 'ヨゴ', 与三: 'ヨソ', 甚五: 'ジンゴ', 源次: 'ゲンジ', 吉五: 'キチゴ', 弥次: 'ヤジ', 喜三: 'キソ', 茂七: 'モシチ' };
  // ---- 歴史的仮名遣い（旧仮名）の文を現代仮名遣いに直す ----
  // 旧仮名の小説・青空文庫の作品・戦前の文書の口語文は、点訳では現代仮名遣いで書く（国立国会図書館「振り仮名注釈コーパス（青空文庫コーパス）」の
  // 点訳の読み：ゐる→イル 81：0、ゐ・ゑ→イ・エ 187：0、なほ→ナオ 62：5、あはれ→アワレ 20：2、いふ→イウ、やうに→ヨーニ）。
  // 古文の点字（日本点字委員会「古文の表記法」）は和語を歴史的仮名遣いのまま書くが、この直しは旧仮名とはっきり分かる行だけにする
  // 漢字1字＋う の動詞（思ふ・言ふ・違ふ：旧仮名では ふ・ひ・は・へ）と、漢字1字＋える の動詞（考へる・答へる：ヤ行・ワ行の 見え・植ゑ は除く）
  const KYU_HA4 = '乞争云交会伝伴伺使候倣傭償冀労匂匿占厭叶合向吸呪唄唱商問喪喰囲培報失奪奮嫌宣希庇弄弔従思恋患惑想慕憂憩戦払扱抗担拐拭拾掬揃揮撓攫支救敬整斎曰構歌沿洗浚添渫漂潤濯煩犒狂狙疑祓祝窺競笑篩粧糾紛結給綯縫繕纏習能臭舞蔽行衒被装補襲覆言訪詛詠誓誘調諂請諾謂謡謳負貰買賄賜購贖蹲迷追逐這通逢遇違遣適遭遵酔鎧闘集雇震願食飼養随嗤躇';
  const KYU_HE = '与争交仕伝伴伺使例供備傳償具加占叶唄唱問喩喰囲培堪報奪弁弔従応思想愁憂憶戦払扱抑抗抱押担拭拵拾捉捕控揃換携支救教敬数整替構歌洗浚添湛準潰狙疑称窺競笑答紛終縫繕纏習考耐脅與舞蓄行衰被装補覆言訴詠誂誘調謡譬讃讚負貯貰買費賄迎追這通逢違遣適酔銜鍛閊闘雇震頌願食飼養変';
  const KYU_WARU = '交代伝係備具加変拘換携教替給纏賜関終';
  const KYU_HA4X = '休ら|住ま|向か|喰ら|安ら|巣く|振る|損な|移ろ|映ろ|腹ば|荷な|行な|計ら|語ら|逆ら|食ら|戸惑|躊躇|振舞|手伝|間違|気遣|心遣|小遣';
  // ひらがなで書いた動詞（旧仮名で ふ で終わる）の語幹
  const KYU_HSTEM = 'たたか|うしな|やしな|おぎな|ともな|まかな|つぐな|あがな|いざな|うかが|うやま|つくろ|よそほ|うるほ|とむら|ためら|のたま|かたら|さから|はから|あらそ|したが|うたが|ただよ|あつか|からか|とまど|わづら|わずら|かな|はら|つか|むか|ちが|わら|うた|なら|まよ|ねが|そろ|かよ|ひろ|すく|さそ|くる|した|いこ|かこ|やと|ちか|きら|いと|あら|かま|くら|すま|にな|まど|つど|かば|おほ|もら|しま|たま|おも|にほ|いは|ゆか|まか';
  const KYU_HV = { __proto__: null, 'ふ': 'う', 'ひ': 'い', 'は': 'わ', 'へ': 'え' };
  // 旧仮名とはっきり分かる書き方（今の文には出てこないもの）
  const KYU_TEST = new RegExp([
    '[ゐゑ]', '(?:でせう|ませう|だらう|であらう|なからう|よからう|ありませう)(?=[^ぁ-ゖ]|$|[かとがにねなよけもしぞ])', '[てで](?:をり|をる|をら|をれ)',
    // やうに・さうして・かういふ（向かうに・つかうな の かう は今の書き方なので、語の頭の かう だけ）
    '(?<![あうゃ])(?:やう|さう)(?:に|な|だ|で|して|いふ|いう|した|する|ある|あつ|です|でし|なら|だつ|でも)', '(?<=^|[^ぁ-ゖ一-鿿々]|[はもがをにとでへやの])かう(?:に|な|だ|して|いふ|いう|した|する|云|言)',
    '(?<=^|[^ぁ-ゖ]|[はもがをにとでへやの])さう|しさう|たさう|ささう|なさう',
    '(?:と|て|う)(?:いふ(?!く)|云ふ|言ふ|云ひ|言ひ|云は|言は|云へ|言へ)', '(?:と|う)(?:いひ(?![ょゃゅ])|いは(?=[なれせずぬ])|いへ(?=[ばど]))',
    // 思ふ・言ひ・思はない（集合ふるさと・結構ふわっと の 合ふ・構ふ は ふ が次の語の頭）
    '(?:取扱|見舞|振舞|手伝|間違|気遣|心遣|小遣|見習|付合|話合|出会|立会|似合|請負|仕舞)(?:ふ|ひ(?!と[りつ]))',
    '(?<![一-鿿々])[' + KYU_HA4 + ']ふ(?=[^ぁ-ゖ]|$|べ|こと|もの|と|の|に|も|や|か|が|まい|ぞ|よ|ね|は|を|な(?![いくかけ]))', '(?<![一-鿿々])[' + KYU_HA4 + ']ひ(?=[てたまし出込切合付続方、。にのをはもがで])', '(?<![一-鿿々])[' + KYU_HA4 + ']は(?=な[いくかけ]|れ[るたてば]|ず|ぬ|せ[るた])',
    // 考へる・答へ（キリスト教へ・イスラム教へ の 教へ は名詞＋へ）
    '(?<![一-鿿々ァ-ヺーA-Za-zＡ-Ｚａ-ｚ0-9０-９])[' + KYU_HE + ']へ(?=[てたるれろばよ]|ない|ず|ぬ|ま[すせし])', '(?<![一-鿿々ァ-ヺーA-Za-zＡ-Ｚａ-ｚ0-9０-９])[考答与加伝迎押抑構唱称整調震衰訴蓄鍛控拵携揃捕換替違堪耐例備供添]へ',
    'ちよつと|やつぱり|すつかり|はつきり|ぢつと|まつたく|しつかり|うつかり|びつくり|ゆつくり|いつしよに|いつぱい|ちやん|じやない|ぢや|じやあ',
    '(?<![ぁ-ゖ])けふ(?=[はもの])|てふてふ|(?<![ぁ-ゖ])きのふ|たとへば|しやうがな|ちやうど|ありがたう|おめでたう|しづか(?=[にな]|さ)|わづか|(?<![ぁ-ゖ一-鿿々])いづれ|いづこ|ゆゑ|おまへ(?!ん)|かへつて|あはれ|すなはち|(?<![ぁ-ゖ])いは(?:ゆる|ば|く)|おほきな|おほきい|とほく|とほり|いきほひ|にほひ|かんがへ|こたへ|をとこ(?=[のがはをにもでや、。]|たち|ども|らし|まさり)|をんな|をかし(?=く|き|け|さ|い(?!で))|はづかし|すまひ|おもひ|あひだ|ちがひ(?!と[つり])|わらひ|ねがひ|うたがひ|をしへ|おほく|こほり',
  ].join('|'));
  let KYU_DOC = false; // 文書全体が旧仮名のとき（sumijiToKana の opts.kyu）：旧仮名の印のない行も直す
  let RUBY_MAP = null, RUBY_KEYS = [], PAREN_PAIRS = []; // 文書のほかの所のルビ（sumijiToKana の opts.rubyMap）
  let CUR_TOKENIZE = null; // sumijiToKana に渡された辞書（prepareSumiji の中で語かどうかを確かめる）
  // 顔文字：かっこの中が目・口などの記号だけのもの（腕の ＼ ／ ヽ ノ m もいっしょ）
  const KAO_HINT = /[\^＾´｀`ﾟ゜◕≧≦;；・･ω∀Дд>＞<＜TＴ_＿]/;
  const KAOMOJI_RE = /[＼\\ヽヾ┐٩ᕦｍm]?[(（][\^＾´｀`ﾟ゜・･◕≧≦>＞<＜;；∩⊃ωω∀ДдεзЗ∇▽△◇○◯oOxXTＴvw＊*@￣_＿ー\-~〜ｪェ、。,.'"∂ノﾉ艸ヮ 　‿◡ᴗ|’‘”“]{2,14}[)）][／/ﾉノ┌۶ᕤｍm]?/g;
  const KAO_EYES = /[\^＾´｀`ﾟ゜◕≧≦;；]|[・･][ω∀Дд_＿ーεз▽∇][・･]|[>＞][_＿ー・ω]?[<＜]|[TＴ][_＿▽][TＴ]|[xX][_＿][xX]|[(（][_＿][ 　][_＿][)）]/;
  // 「作品 絵画、」「内容 企画・営業」：名前の終わりの1字と 画・作・編 などが辞書の1語（絵画・企画・名作・長編）になるときは、名前＋著・訳 でない
  function authWord(ch, d) {
    if (!CUR_TOKENIZE) return false;
    let tt = null; try { tt = CUR_TOKENIZE(ch + d); } catch (e) { tt = null; }
    return !!(tt && tt.length === 1 && tt[0].surface_form === ch + d && tt[0].word_type === 'KNOWN' && tt[0].pos === '名詞' && tt[0].pos_detail_1 !== '固有名詞');
  }
  // 文書の旧仮名の印の数（app が文書ごとに数えて、多ければ opts.kyu を付ける）
  function kyuDocScore(text) { let n = 0; for (const line of String(text || '').split('\n')) if (KYU_TEST.test(line)) n++; return n; }
  // 文書の中のルビ（青空文庫・ネット小説の 光辰《みつとき》・｜保本登《やすもとのぼる》）を集める。2字以上の漢字の語で、読みが1つに決まるものだけ。
  // 小説では、人の名前などのルビは初めの1・2回だけ付けて、あとは付けないことが多いので、同じ文書のルビのない所もこの読みで読む（collectRubyMap → sumijiToKana の rubyMap）
  // かっこの読みがなの付いた3字以上の漢字の語（名前など）と読みがなの組。漢字の並びの後ろの部分で、文書のほかの所にも（読みがななしで）出るいちばん長いもの
  // （ほかの所に付けるのは かっこの読みがな なので、どこまでが読みがなの語かは、かっこの読みがなの決まり（dropRubyParens）が決める）
  function parenRubyPairs(T) {
    const out = [];
    if (!/[（(][ぁ-ゖー]{2,24}[）)]/.test(T)) return out;
    const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    for (const x of T.matchAll(/([一-鿿々〆ヶ]{2,16})[（(]([ぁ-ゖー]{2,24})[）)]([一-鿿々〆ヶ]{0,6})/g)) {
      const K = x[1], rb = x[2];
      // 読みがなでない ひらがなの語句（契約締結（なりすましなど））は使わない：など・する・こと などを含むもの
      if (/など|なども|とか|する|して|した|こと|ため|から|まで|ます|です|ない|もの|よう|られ|せる|たち/.test(rb)) continue;
      let done = false;
      for (let L = Math.min(K.length, 8); L >= 3 && !done; L--) {
        const X = K.slice(-L);
        if (rb.length < L || rb.length > L * 4) continue;
        if (new RegExp(esc(X) + '(?![（(][ぁ-ゖー]{1,24}[）)])').test(T)) { out.push([X, rb, '']); done = true; }
      }
      // 2字の語（日本(にっぽん)歩行訓練士会）は、あとに続く語と合わせて同じ形で出る所だけ（ほかの 日本 は ニホン のまま）
      if (!done && x[3].length >= 2 && rb.length >= 2 && rb.length <= 8) {
        const X = K.slice(-2), F = x[3];
        if (new RegExp(esc(X) + '(?=' + esc(F) + ')').test(T)) out.push([X, rb, F]);
      }
    }
    return out;
  }
  // かっこの読みがなが、その語の読みらしいか（頭か終わりの音が、辞書の読みと同じ。清音・濁音は同じと見る）。「対象者（こども）」のような言いかえは使わない
  function parenPairOk(X, rb, tokenize) {
    if (typeof tokenize !== 'function') return true;
    let tk = null; try { tk = tokenize(X); } catch (e) { tk = null; }
    if (!tk || !tk.length) return true;
    const R = tk.map(t => t.reading && t.reading !== '*' ? t.reading : '').join('');
    if (!R) return true;
    const uv = c => String(c || '').normalize('NFD').replace(/[\u3099\u309a]/g, '');
    const K = rb.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
    return uv(R[0]) === uv(K[0]) || uv(R[R.length - 1]) === uv(K[K.length - 1]);
  }
  function parenRubyCarry(line, pairs) {
    const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    for (const [X, rb, F] of pairs) {
      if (line.indexOf(X) < 0) continue;
      line = line.replace(new RegExp(esc(X) + (F ? '(?=' + esc(F) + ')' : '') + '(?![（(][ぁ-ゖー]{1,24}[）)])', 'g'), X + '（' + rb + '）');
    }
    return line;
  }
  function litDoc() { return !!(RUBY_MAP && RUBY_MAP.get('\u0003lit')); }
  function collectRubyMap(text) {
    const m = new Map(), bad = new Set();
    // 終わりが っ のルビ（御父《おとっ》さん）はその所だけの話しことばの言い方なので集めない（夏目漱石『それから』の点字：ほかの所は オトーサン）
    const add = (base, rb) => { if (!/^[一-鿿々〆ヶ]{2,12}$/.test(base) || !/^[ぁ-ゖァ-ヺー・]{2,24}$/.test(rb) || /[っッ]$/.test(rb)) return; if (bad.has(base)) return; const r0 = m.get(base); if (r0 !== undefined && r0 !== rb) { m.delete(base); bad.add(base); return; } m.set(base, rb); };
    const T = String(text || '');
    for (const x of T.matchAll(/[|｜]([^|｜《》\n]{1,30})《([ぁ-ゖァ-ヺー・]{1,24})》/g)) add(x[1], x[2]);
    for (const x of T.matchAll(/(?<![|｜一-鿿々〆ヶ])([一-鿿々〆ヶ]{2,12})《([ぁ-ゖァ-ヺー・]{1,24})》/g)) add(x[1], x[2]);
    // かっこの読みがな（富岡宜喜(とみおかのぶき)）：同じ文書のほかの所にも出る名前は、そこにも同じ読みがなを付ける（\u0001 を頭に付けたキーで渡す）
    for (const [b, rb, F] of parenRubyPairs(T)) { const k = '\u0001' + b + '\u0002' + F; if (bad.has(k)) continue; const r0 = m.get(k); if (r0 !== undefined && r0 !== rb) { m.delete(k); bad.add(k); } else m.set(k, rb); }
    // 送り仮名が続く語（思《おも》う）は語の一部なので集めない（あとが ひらがな で、助詞でない）
    // 行列の文書（線形代数の本）：ほかの行の AX=XA も行列の積（大文字を1字ずつ。『線形代数30講』の点字）。\u0003 のキーで渡す
    if ((T.match(/行列|固有値|固有ベクトル|線形写像|線型写像|一次変換|線形変換|線型変換/g) || []).length >= 3) m.set('\u0003matrix', '1');
    // 小説の文書（「〜」と話す行が10行以上、行の5%以上）：「会社の方に」「殺した方が」の 方 は ホー が普通（人の カタ は お・ご のついた語など）。
    // お知らせ・広報では「障害のある方」「利用者の方」の カタ が多いので、文書ごとに決める（夏目漱石『それから』の点字 ホー）
    // （「〜」と云った・答えた が5回以上で行の2%以上か、「〜」だけの行が2割以上。「する」は動詞 のような例を引く文書は入れない）
    const LS = T.split('\n').filter(l => l.trim()); const dl = LS.filter(l => /^\s*「/.test(l) && /」\s*$|」と/.test(l)).length;
    const sp = (T.match(/」と(?:[^。、「」\n]{0,8}?)(?:云|言|い)った|」と(?:答え|こたえ|尋ね|たずね|訊い|叫ん|さけん|呟い|つぶやい|頷い|うなずい|囁い|ささやい|怒鳴っ|どなっ)/g) || []).length;
    const pure = LS.filter(l => /^\s*「[^」]{2,}」\s*$/.test(l)).length;
    if (dl >= 10 && dl >= LS.length * 0.05 && ((sp >= 5 && sp >= LS.length * 0.02) || pure >= LS.length * 0.2)) m.set('\u0003lit', '1');
    return m;
  }
  function modernizeKana(s, full) {
    const hv = c => KYU_HV[c];
    s = s.replace(/ゐ/g, 'い').replace(/ゑ/g, 'え');
    // 小さく書く字を大きく書いたもの（ちよつと・しやう・ぢや・いらつしやる）
    s = s.replace(/([きしちにひみりぎじびぴ])([やゆよ])[つッ](?=[とてた])/g, (m, a, b) => a + { や: 'ゃ', ゆ: 'ゅ', よ: 'ょ' }[b] + 'っ').replace(/ちよい/g, 'ちょい').replace(/ちよつぴり/g, 'ちょっぴり')
      .replace(/さうら([ふひはへ])/g, (m, c) => c === 'ふ' ? 'そうろう' : 'そうら' + hv(c))
      // しやう・ちやうど（拗音）は決まった語だけ。同じやうに・話しやう・ありやう・いひやう は 様（よう）
      .replace(/(?<![ぁ-ゖ一-鿿々])しやう(?=が|ぶ|じ|ち|ね|こ|ば|き|ゆ|と|し|ご|が)|(?:ちやう(?=ど|し)|じやう(?=ず|だん|ぶ|げ|と)|ぢやう(?=ぶ|ず)|きやうだい|にんぎやう|びやう(?=き|にん|ゐん|いん|ど)|ひやうばん|べんきやう|いつしやう|けしやう|みやう(?=に|な|だ)|りやう(?=り|ほう|はう|て))/g, m => m.replace(/([きぎしじちぢにひびぴみり])やう/, (x, c) => (c === 'ぢ' ? 'じ' : c) + 'ょう'))
      .replace(/[じぢ]や(?=ない|なか|あ|ありませ|[。、」』）！？!?\s…―]|$|[ねよなのがかぞっと]|から|けど|けれ|ろ)/g, 'じゃ').replace(/ぢや/g, 'じゃ')
      .replace(/ちやん/g, 'ちゃん').replace(/([いお])[つっ]しや(?=[るりいれらっ])/g, '$1っしゃ').replace(/(?<=[まで])しよう(?=[かねよ。、」』]|$)/g, 'しょう');
    // 促音を大きい つ で書いたもの（もつと・やつぱり・思つた・なつて）
    s = s.replace(/もつと(?!め|ころ|いふ|いう|云|言|き[はに])/g, 'もっと').replace(/(やつぱり|やつぱし|すつかり|はつきり|うつかり|しつかり|びつくり|ゆつくり|がつかり|あつさり|さつぱり|すつぱり|きつぱり|ぴつたり|ぐつすり|こつそり|ひつそり|そつくり|ばつたり|ぱつたり|がつしり|どつしり|ぎつしり|びつしり|めつきり|くつきり|すつきり|まつたく|まつすぐ|まつさお|まつさを|まつさかさ|まつさき|まつしろ|まつくろ|まつくら|まつ白|まつ黒|まつ赤|まつ青|まつ暗|まつ先|まつ直|いつぱい|いつしよに|いつそう|いつそのこと|よつぽど|ばつかり|ばつかし|たつぷり|ちやつかり|きつと|そつと|やつと|ほつと|ふつと|ぱつと|さつと|はつと|ぐつと|じつと|ぢつと|あつと(?=いう|いふ|言|驚|叫|声)|ちつとも|につこり|にやつと|けつきよく|せつかく|せつせと|とつくに|とつさ|はつぱ|ひつくり|ぶつきらぼう|ぼつち|みつとも|やつつけ|うつてつけ|うつすら|いつ杯|ひつか(?=け|か|く)|ひつぱ|ひつこ(?=ん|む|み)|ひつそ)/g, m => m.replace('つ', 'っ'))
      .replace(/([ぁ-ゖ一-鿿々])つ(?=[てた])(?!た(?:め|び|へ|は|ふ|ひ|な[いく]|う|だ(?=[一-鿿])))/g, (m, c, off, str) => {
        if (/[一二三四五六七八九十幾何]/.test(c)) return m;
        // 嘗て（かつて）：語の頭の か のあと
        if (c === 'か' && str[off + 2] === 'て' && (off === 0 || /[^ぁ-ゖ一-鿿々]|[はもがをにでとのへや]/.test(str[off - 1]))) return m;
        // 熱田（あつた）
        if (c === 'あ' && str[off + 2] === 'た' && /^(?:[ァ-ヺ]|堀川|区|神宮|生涯|白鳥|図書館|文化|台地|まつり|祭り|産業|荘|球場|の森|の杜|っ子|っこ|こども|子ども|ぶらり)/.test(str.slice(off + 3))) return m;
        return c + 'っ';
      })
      .replace(/([ぁ-ゖ一-鿿々])つちや/g, '$1っちゃ').replace(/([ぁ-ゖ一-鿿々])つちま/g, '$1っちま')
      // つ＋パ行 はいつも促音（てつぺん・突つぱね）。引つかかる・突つ込む・取つ組む の 引つ・突つ・取つ（漢字1字の接頭語）も
      .replace(/([ぁ-ゖ一-鿿々])つ(?=[ぱぴぷぺぽ])/g, '$1っ').replace(/(?<![一-鿿々])(引|突|取|追|掻|蹴|吹|押|乗|振|ひ)つ(?=[かきくけこさしすせそたちつてと])/g, '$1っ')
      // 小さい ゃ・ゅ・ょ を大きく書いた擬態語・語（しよぼしよぼ・しやべる・しやがむ）
      .replace(/(しよぼ|ちよろ|ひよろ|きよろ|ぎよろ|しよん|ちよこ|ひよい|ぴよん|しやべ|しやが|しやん|しやれ|ぢやれ|じやれ|きやつ|じやぶ|ぢやぶ|くしや|ぐしや|ぺしや|ぴしや|がしや)/g, m => m.replace(/([しちひきぎぴぢじくぐぺが])([やゆよ])/g, (x, a, b) => a + { や: 'ゃ', ゆ: 'ゅ', よ: 'ょ' }[b]))
      // 語の頭の づ・ぢ（づきづき・づかづか・ぢい）は ず・じ（今の語は づ・ぢ で始まらない）
      .replace(/([づぢ])([ぁ-ゖ])\1\2/g, (m, a, b) => { const z = a === 'づ' ? 'ず' : 'じ'; return z + b + z + b; })
      .replace(/(?<=^|[^ぁ-ゖ一-鿿々ァ-ヺー]|[がをにはもとでへやの])づ(?=[ぁ-ゖ])/g, 'ず').replace(/(?<=^|[^ぁ-ゖ一-鿿々ァ-ヺー]|[がをにはもとでへやの])ぢ(?=[ぁ-ゖ])/g, 'じ')
      // カタカナ語の ヂ・ヅ・ヰ・ヱ（ラヂオ・ウヰスキー）
      .replace(/(?<=[ァ-ヺー])ヂ|ヂ(?=[ァ-ヺー])/g, 'ジ').replace(/(?<=[ァ-ヺー])ヅ|ヅ(?=[ァ-ヺー])/g, 'ズ').replace(/(?<=[ァ-ヺー])ヰ|ヰ(?=[ァ-ヺー])/g, 'イ').replace(/(?<=[ァ-ヺー])ヱ|ヱ(?=[ァ-ヺー])/g, 'エ');
    // オ段の長音・拗長音を ア段・エ段＋う で書いたもの（やうに・さうして・だらう・でせう・めうな）。ふ を う にする前に直す
    s = s.replace(/でせう/g, 'でしょう').replace(/ませう/g, 'ましょう')
      .replace(new RegExp('([' + KYU_HA4 + ']|' + KYU_HA4X + '|' + KYU_HSTEM + ')はう', 'g'), '$1おう')
      .replace(/(?<![あう])やう/g, 'よう').replace(/さう/g, 'そう').replace(/だう/g, 'どう')
      .replace(/(?<![ぁ-ゖ])けふ(?=[はもの、。]|こそ|まで|から|より|一日)/g, 'きょう').replace(/てふてふ/g, 'ちょうちょう').replace(/(?<![ぁ-ゖ])きのふ/g, 'きのう')
      // エ段＋う の拗長音は決まった語だけ（〜てうれしい・ねうち の て・ね＋う は直さない）
      .replace(/めう(?=[なにだで])/g, 'みょう').replace(/れう(?=り|けん|かい)/g, 'りょう').replace(/せうせう/g, 'しょうしょう').replace(/てう(?=ど|し[^ぁ-ゖ]|しが|しに|しを|しで|しは|しも)/g, 'ちょう');
    // かう・たう・らう・まう・なう（今の書き方の 使う・歌う・笑う・舞う・行なう と同じ形）は、行そのものが旧仮名と分かるときだけ直す
    // （旧仮名ではこれらの動詞は ふ で終わる：使ふ・歌ふ・笑ふ。かう・らう は かういふ・だらう・行かう・帰らう）
    // 旧仮名の引用を含む今の文（「…といふことだ」と書かれている）の、今の書き方の動詞（向かう・もらう・笑う・違う）は直さない
    if (full) s = s.replace(/(向か|むか|つか|使|たたか|戦|闘|あつか|扱|からか|もら|貰|はら|払|わら|笑|洗|ねら|狙|さら|ちが|違|したが|従|うかが|伺|うた|歌|かな|叶|おこな|行な|うしな|失|ともな|伴|まかな|賄|あらそ|争|すく|救|さそ|誘|ひろ|拾|すま|住ま|かよ|通|まよ|迷|うたが|疑|ねが|願|かば|庇|つど|集|にな|担|しま)う(?=[^ぁ-ゖ]|$|[とのがにもでかよねなべけこ])/g, '$1\ue030').replace(/(?<=[をにがは])かう(?=[^ぁ-ゖ]|$|[とのがにもでかよねなべけこ])/g, 'か\ue030')
      .replace(/(?<=[のる]|^|[^ぁ-ゖ一-鿿々])はう/g, 'ほう').replace(/かう/g, 'こう').replace(/たう/g, 'とう')
      .replace(/らう/g, 'ろう').replace(/(?<!し)まう|しまう(?!ま)/g, m => m === 'しまう' ? m : 'もう').replace(/なう/g, 'のう')
      .replace(/がう/g, 'ごう').replace(/ざう/g, 'ぞう').replace(/ばう/g, 'ぼう').replace(/ぱう/g, 'ぽう').replace(/\ue030/g, 'う');
    // ハ行で書いた語中・語尾の音（思ふ・思ひ・思はない・考へる・なほ・あはれ）
    // 漢字の熟語の終わりの字（募集ひとり・結構ふわっと の 集・構）は除く（取扱ふ・見舞ひ のような2字の動詞は 取扱・見舞 を表に入れる）
    s = s.replace(new RegExp('(?<![一-鿿々])([' + KYU_HA4 + '])(ふ(?![るれわらりろ])|ひ(?!と[りつ]))|(' + KYU_HA4X + '|取扱|見舞|振舞|手伝|間違|気遣|心遣|小遣|立向|差遣|取払|見習|付合|話合|出会|立会|立合|見合|釣合|似合|向合|請負|請合|仕舞|賄|商)(ふ(?![るれわらりろ])|ひ)', 'g'), (m, a, c, b, d) => a ? a + hv(c[0]) : b + hv(d[0]))
      .replace(/([幸災互類勢])ひ/g, '$1い').replace(/([賑味])は([ふひはへ])/g, (m, a, c) => a + 'わ' + hv(c))
      .replace(new RegExp('(?<![一-鿿々])([' + KYU_HA4 + ']|' + KYU_HA4X + ')は(?=な[いくかけ]|れ|せ|ず|ぬ|う|む|ん|ざ|ねば|ば|ゆ|し[いくさめ])', 'g'), '$1わ')
      .replace(new RegExp('(?<![一-鿿々])([' + KYU_HA4 + ']|' + KYU_HA4X + ')へ(?=ば|る|れ|ない|ず|ぬ|ま|て|た|よ|ろ|ら|し|さ|ど)', 'g'), '$1え')
      .replace(new RegExp('(?<![一-鿿々ァ-ヺーA-Za-zＡ-Ｚａ-ｚ0-9０-９])([' + KYU_HE + '])へ', 'g'), '$1え').replace(/(押さ|捕ま|捕ら|掴ま|踏ま|横た|永ら|長ら|混じ|振る)へ/g, '$1え')
      .replace(new RegExp('(?<![一-鿿々])([' + KYU_WARU + ']|横た)は(?=[らりるれろっ])(?!るか)', 'g'), '$1わ').replace(/横は(?=[らりるれろっ])/g, '横たわ')
      .replace(new RegExp('(?<=[てで])(しま|ちま|もら)([ふひはへ])', 'g'), (m, a, c) => a + hv(c))
      .replace(new RegExp('(?<=^|[^ぁ-ゖ一-鿿々]|[をとにがはもでやうの])(' + KYU_HSTEM.split('|').filter(x => x.length === 2).join('|') + ')(ふ(?=[^ぁ-ゖ]|$|[とのべかがもにでやよねぞわはをへ])|ひ(?=[^ぁ-ゖ]|$|[てたまなにのをはもがでと]))', 'g'), (m, a, c) => a + hv(c[0]))
      .replace(new RegExp('(' + KYU_HSTEM.split('|').filter(x => x.length >= 3).join('|') + ')(ふ|ひ|へ(?=[ばるれずぬまてたよろらしさど]|ない)|は(?=[なれせずぬんうむざば]))', 'g'), (m, a, c) => a + hv(c[0]))
      .replace(/(?<=[とうにをも]|^|[^ぁ-ゖ一-鿿々])い([ふひはへ])(?=(?<=ふ)(?![くらふ])|(?<=ひ)|(?<=は)[なれせずぬんうばゆくむ]|(?<=へ)[ばどる])/g, (m, c) => 'い' + hv(c))
      .replace(/(?<=[ぁ-ゖ一-鿿])たま([ふひはへ])/g, (m, c) => 'たま' + hv(c));
    const HW = [['なほ', 'なお'], ['あはれ', 'あわれ'], ['すなはち', 'すなわち'], ['いはゆる', 'いわゆる'], ['いはば', 'いわば'], ['いはく', 'いわく'],
      ['かは(?=い|り|る|ら|れ|っ|く|か|さ|す|し)', 'かわ'], ['まは(?=り|る|っ|さ|し|す)', 'まわ'], ['さは(?=る|り|っ|ら|や|が|ぎ|ぐ)', 'さわ'], ['すは(?=る|っ|ら|り)', 'すわ'],
      ['こは(?=い|が|さ|れ|す|し|く)', 'こわ'], ['あは(?=せ|さ|て|ただし)', 'あわ'], ['くは(?=しい|しく|え|わ|へ)', 'くわ'], ['よは(?=い|く|さ|っ|ま|り)', 'よわ'],
      ['たはむれ', 'たわむれ'], ['ことは(?=る|り|ら|っ)', 'ことわ'], ['おほ(?!ほ)', 'おお'], ['とほ(?=く|い|り|る|っ|さ|す|し|ら)', 'とお'], ['こほ(?=り|ろぎ|ら|っ|る)', 'こお'],
      ['いきほひ', 'いきおい'], ['にほひ', 'におい'], ['にほふ', 'におう'], ['にほは', 'におわ'], ['にほへ', 'におえ'], ['かんがへ', 'かんがえ'], ['こたへ', 'こたえ'], ['かぞへ', 'かぞえ'], ['つたへ', 'つたえ'], ['とらへ', 'とらえ'],
      ['ささへ', 'ささえ'], ['ととのへ', 'ととのえ'], ['をしへ', 'おしえ'], ['おしへ', 'おしえ'], ['むかへ', 'むかえ'], ['あたへ', 'あたえ'], ['そなへ', 'そなえ'],
      ['かへ(?=[るりらすしさせっれろ])', 'かえ'], ['まへ(?!ん)', 'まえ'], ['うへ(?=[にのでをはもへがと])', 'うえ'], ['(?<![ぁ-ゖ一-鿿々])いへ(?=[にのでをはもへがと])', 'いえ'], ['たへ(?=[ずぬなられるろてたま])', 'たえ'],
      ['おもひ', 'おもい'], ['あひ(?=だ|て|に|の|を|は|も|が|か[はわ]|つ|さ|、|。)', 'あい'], ['まよひ', 'まよい'], ['ねがひ', 'ねがい'], ['うたがひ', 'うたがい'], ['さいはひ', 'さいわい'],
      ['わざはひ', 'わざわい'], ['たがひ', 'たがい'], ['たぐひ', 'たぐい'], ['しまひ', 'しまい'], ['すまひ', 'すまい'], ['あつかひ', 'あつかい'], ['ちがひ(?!と[つり])', 'ちがい'], ['わらひ', 'わらい'],
      ['をとこ(?=[のがはをにもでや、。]|たち|ども|らし|まさり)', 'おとこ'], ['をんな', 'おんな'], ['をかし(?=く|き|け|さ|い(?!で))', 'おかし'], ['をさな', 'おさな'], ['かを(?=[りる])', 'かお'], ['しを(?=[りれら])', 'しお'], ['をぢ', 'おじ'], ['をど(?=[りるらっ])', 'おど'],
      ['をととひ', 'おととい'], ['をととし', 'おととし'], ['(?<=[てで])を(?=[らりるれろ])', 'お'], ['(?<![ぁ-ゖ一-鿿々])をり(?=ま|、|。|し|から|をり)', 'おり'],
      ['しづ', 'しず'], ['まづ', 'まず'], ['わづか', 'わずか'], ['いづ', 'いず'], ['はづ', 'はず'], ['あづ', 'あず'], ['めづら', 'めずら'], ['みづ', 'みず'],
      ['くづ', 'くず'], ['けづ', 'けず'], ['ゆづ', 'ゆず'], ['よろづ', 'よろず'], ['うづ', 'うず'], ['たづ', 'たず'], ['おとづれ', 'おとずれ'], ['ひづめ', 'ひずめ'],
      ['ぢつと', 'じっと'], ['ぢき', 'じき'], ['ひぢ', 'ひじ'], ['たとへ', 'たとえ'], ['たましひ', 'たましい'], ['つたふ', 'つたう'], ['つたひ', 'つたい'], ['つたは(?=[なれせずぬんうむざばりるっ])', 'つたわ'], ['たがへ(?=[てたるれずぬまよ])', 'たがえ'], ['たがふ', 'たがう'], ['あぢ', 'あじ'], ['はぢ', 'はじ'], ['もぢもぢ', 'もじもじ'], ['おぢ', 'おじ'], ['よぢ', 'よじ'], ['ねぢ', 'ねじ'], ['なまぢ', 'なまじ']];
    for (const [a, b] of HW) s = s.replace(new RegExp(a, 'g'), b);
    // 漢字のあとの ぢ（恥ぢ・閉ぢ・感ぢ）は じ。先づ・恥づかしい・出づる は ず
    s = s.replace(/([一-鿿々])ぢ/g, '$1じ').replace(/(先|恥|詣|撫|愛|閉|怖)づ/g, '$1ず');
    return s;
  }

  // 語の中の伏せ字（横〇市・山田○子さん・○山×子）：前が1～2字の漢字、あとが1字の漢字で語が終わる ○△□（手引 第6章）
  function fuseInWord(str, j) {
    if (!/[○◯〇△□]/.test(str[j] || '')) return false;
    const H = /[一-鿿々]/;
    const CNT = /[年月日時分秒号番回人個円歳週件本枚台階課係目度位等]/;
    if (!H.test(str[j - 1] || '') && H.test(str[j + 1] || '') && !CNT.test(str[j + 1]) && /^[×✕╳○◯〇△□][一-鿿]/.test(str.slice(j + 2, j + 4)) && !CNT.test(str[j + 3]) && !H.test(str[j + 4] || '')) return true; // ○山×子
    if (!H.test(str[j + 1] || '') || H.test(str[j + 2] || '') || /[〇○◯△□╳×✕]/.test(str[j + 2] || '') || /[印型形式]/.test(str[j + 1]) || /[〇○◯△□]/.test(str[j - 1] || '') || CNT.test(str[j - 1] || '')) return false;
    let k = j - 1; while (k >= 0 && H.test(str[k])) k--;
    return j - 1 - k >= 1 && j - 1 - k <= 2 && !/[〇○◯△□╳×✕0-9０-９]/.test(str[k] || '') && !/^[第毎各約計全]$/.test(str.slice(k + 1, j));
  }
  function prepareSumiji(line) {
    // 「極楽公園カ15（水）」「観音寺ウ14（金）」：地図の印のカタカナ1字のあとに日付が続くもの（PDF の表から取れた並び）は、印を前の語と分ける（区の広報の点字は印を書かない）
    line = line.replace(/([一-鿿々）)])([アイウエオカキクケコサシスセソタチツテト])(?=[0-9０-９]{1,2}[（(][月火水木金土日][）)])/g, '$1 $2 ');
    // 「午前10：00～11：00 西山中公園キ」「藤の木団地（集会所前）ケ」：時刻のある行の終わりの、場所の名前のあとの地図の印（カタカナ1字）は書かない（名東区の広報の点字 ナカ コーエン）
    if (/[0-9０-９]{1,2}[：:][0-9０-９]{2}/.test(line)) line = line.replace(/([公園地寺社所館場院前宮堂）)])([アイウエオカキクケコサシスセソタチツテト])[ 　]*$/, '$1');
    // 「気温は-5℃まで」「マイナス」：文の中の温度の負の数は マイナス と書く（点字データ マイナス 10ド 14：-10ド 0）
    line = line.replace(/(^|[^0-9０-９A-Za-zＡ-Ｚａ-ｚ.．)）\]])[-−－](?=[0-9０-９]+(?:[.．][0-9０-９]+)?(?:℃|°C|°Ｃ|度))/g, '$1マイナス');
    // 同じ文書のほかの所でルビの付いた語（光辰《みつとき》）は、ルビのない所もその読み（opts.rubyMap。長い語から。｜で親字をはっきりさせる）
    if (RUBY_KEYS.length && /[一-鿿々]/.test(line)) {
      for (const [base, re, rep] of RUBY_KEYS) { if (line.indexOf(base) < 0) continue; re.lastIndex = 0; line = line.replace(re, () => rep); }
    }
    // 同じ文書のほかの所でかっこの読みがなの付いた名前（富岡宜喜(とみおかのぶき)）は、読みがなのない所にも読みがなを付けて読む（同じ行の中のものは sumijiToKana が付ける）
    if (PAREN_PAIRS.length && /[一-鿿々]/.test(line)) line = parenRubyCarry(line, PAREN_PAIRS);
    // 書名の目録・奥付の著者の書き方（とちぎ視聴覚障害者情報センター 点字図書館だより・図書目録の点字）：
    // 「春日　みかげ著」「飯田　亮介訳」「齊藤　正高ほか訳」「マッシモ・レカルカーティ著」：人名のあとに続けて書いた 著・訳・編 などは区切る
    // （手引 第6章 テラダ□トラヒコ□チョ・タケヒサ□ユメジ□エ。点字 カスガ ミカゲ チョ、イイダ リョースケ ヤク、マサタカ ホカ ヤク）。
    // 名字と名前のあいだの全角の空白は、下で1マスにする（手引。日視連点字図書館ニュースの点字は ワダ□□ヒデキ□□チョ と2マス）
    const AUTH_SUF = '編著|監修|監訳|編訳|訳注|原作|作画|脚本|共著|写真|著|訳|編|絵|画|作|選';
    // 「魔女の宅急便　かどのえいこ作」「いもとようこ絵」：区切り（空白・』・行頭）のあとの ひらがなの名前＋作・絵・訳 は、名前と 作 を分ける
    // （名前は名字と名前の読みの表で分けて読む。ほしおさなえ のように、え・さく まで入れて名前になるものは分けない）
    if (/[ぁ-ゖー](?:作|文|絵|訳|著|編|監修|詩|さく|ぶん|え|やく)/.test(line))
      line = line.replace(/(^|[ 　\t」』）)\ue020])([ぁ-ゖー]{4,12})(作|文|絵|訳|著|編|監修|詩|さく|ぶん|え|やく)(?=[・　 ]|$|[0-9０-９、。，])/g, (m, pre, nm, d) =>
        (hiraNameSplit(nm) || /^(著|訳|監修)$/.test(d)) && !(/^[ぁ-ゖ]+$/.test(d) && hiraNameSplit(nm + d)) ? pre + nm + NAME_GAP + d : m);
    // 絵本の目録「ディック・ブルーナさく」「シェル・シルヴァスタインさく・え」「ひがしくんぺいえ・ぶん」：カタカナの名前のあとの さく・やく・ぶん・え、
    // ひらがなの名前のあとの さく・え のような組は区切る（日視連の点字図書目録 ブルーナ サク、シルヴァスタイン サク・エ、クンペイ エ・ブン）
    if (/(?:さく|やく|ぶん|え)(?:[ 　]|$)/.test(line) && !/(?:(?:^|[ 　])[^ 　][ 　]){6}/.test(line))
      line = line.replace(/([ァ-ヺー]{2})((?:さく|やく|ぶん|え)(?:・(?:さく|やく|ぶん|え))*)(?=[ 　]|$)/g, '$1' + NAME_GAP + '$2')
        .replace(/([ぁ-ゖ]{3})((?:さく|ぶん|え)・(?:さく|やく|ぶん|え))(?=[ 　]|$)/g, '$1' + NAME_GAP + '$2');
    // 「かみやしん作・絵」「長新太作・絵」「西本鶏介編・文」：名前のあとの 作・絵 のような組は区切る（日視連の目録の点字 シン サク・エ、シンタ サク・エ）
    if (/[作文絵画編著さくぶんえ]・[作文絵画訳編さくやくぶんえ]/.test(line))
      line = line.replace(/([一-鿿々ぁ-ゖァ-ヺー])((?:作|文|絵|画|編|著|さく|ぶん|え)・(?:作|文|絵|画|訳|編|さく|やく|ぶん|え))(?=[ 　]|$)/g, '$1' + NAME_GAP + '$2');
    // （PDF から1字ずつ空白をはさんで取れた文「を 営 む こ と が 著 し く」は除く）
    if (/[著訳編修絵画作選真冊分]/.test(line) && !/(?:(?:^|[ 　])[^ 　][ 　]){6}/.test(line)) {
      const AEND = '(?=[ 　]|$|[、，,。（(／/・]|[0-9０-９])';
      // （「礼　編著」の 編 は名前でない：名前の終わりの字と 著・訳 で2字の 編著・共著・監訳 になるときは分けない）
      line = line.replace(new RegExp('(?<![一-鿿々ぁ-ゖァ-ヺー0-9０-９])([一-鿿々]{1,4}[ 　][一-鿿々ぁ-ゖァ-ヺー]{1,6}?(?:ほか|他)?)(' + AUTH_SUF + ')' + AEND, 'g'), (m, a, d) => /^(?:編著|監修|監訳|編訳|訳注|原作|作画|共著|訳著)$/.test(a.slice(-1) + d) || (d.length === 1 && authWord(a.slice(-1), d)) ? m : a + NAME_GAP + d)
        // （「世界の国々　第2巻　アジア編」の 編 は巻の名前：・のない カタカナ＋編 は続ける（点字 アジアヘン））
        .replace(new RegExp('((?:^|[ 　])[ァ-ヺー][ァ-ヺー・＝=]*[ァ-ヺー](?:ほか|他)?)(' + AUTH_SUF + ')' + AEND, 'g'), (m, a, d) => d === '編' && !/[・＝=]/.test(a) ? m : a + NAME_GAP + d)
        .replace(/(ほか|他)(?=[ 　](?:編著|監修|監訳|編訳|共著|著|訳|編)(?:[ 　]|$))/g, '$1');
      // 「太田　京子　作」「和田　秀樹　著」「もりうち　すみこ　訳」「ウォーレン　アンドレア　著」：名前の中と、名前と 著・訳 のあいだの1つの全角の空白は1マス
      // （手引 第6章 ナツメ□ソーセキ、テラダ□トラヒコ□チョ。とちぎの目録の点字 オオタ キョーコ サク、スガハラ ヒロクニ ヤク。項目を分ける2つの全角の空白は2マスのまま）
      // （項目の区切りは1つの全角の空白のこともある：「ふみきりペンギン　おくはら　ゆめ著・絵」「アンドレア　著　もりうち　すみこ　訳」）
      // （名字は漢字3字・カタカナ・ひらがな5字まで、名前は漢字3字・漢字＋ひらがな・カタカナ・ひらがな5字まで。書名（こねこのおんぶ　長新太作）は除く）
      // 「マイケル・ルイス　著中山　宥　訳」（目録の PDF で項目が続いて取れた行）：・のある外国の名前と 著・訳 のあいだの全角の空白は1マス、
      // 著・訳 のすぐあとに続く次の名前とのあいだは2マス（日盲社協の点字図書目録 マイケル ルイス チョ□□ナカヤマ ユー ヤク）
      // （2人目の名前も同じ形のこと（ファン・ヨンミ　作キム・イネ　訳５：３）があるので2回。数が続くときも2マス）
      for (let k = 0; k < 2; k++) line = line.replace(new RegExp('((?:^|[ 　\\t」』）)\ue020])[ァ-ヺー]+(?:[・＝=][ァ-ヺー]+)+)　(' + AUTH_SUF + '|文)(?=([一-鿿々ぁ-ゖァ-ヺー0-9０-９]?))', 'g'), (m, a, d, nx) => a + NAME_GAP + d + (nx ? WIDE_GAP : ''));
      const NM1 = '[一-鿿々]{1,3}|[ァ-ヺー]{2,8}|[ぁ-ゖ]{2,5}', NM2 = '[一-鿿々]{1,2}[ぁ-ゖ]{1,2}|[一-鿿々]{1,3}|[ァ-ヺー]{2,8}|[ぁ-ゖ]{1,5}';
      line = line.replace(new RegExp('(?<=^|[ 　]|\\t|[」』）)\ue020\ue021])(' + NM1 + ')　(?!　)((?:' + NM2 + ')(?:ほか|他)?)[ 　\ue021]?(' + AUTH_SUF + ')(?=(\\t|[ 　]|$|[、，,。（(／/・]|[0-9０-９]|[一-鿿々]{1,3}　(?!　)[一-鿿々ぁ-ゖァ-ヺー]))', 'g'), (m, x, y, d, nx) => x + NAME_GAP + y + NAME_GAP + d + (/^[0-9０-９一-鿿々]/.test(nx || '') ? WIDE_GAP : ''));
      // 2マスあけた 著・訳 のあとの「５：１０」は録音の長さ（5ジカン 10プン。日視連・日盲社協の点字図書目録）。2マスで分けた所は別々に読むので、ここで 時間・分 にする
      line = line.replace(new RegExp('(' + AUTH_SUF + '|文)\ue020([0-9０-９]{1,2})[:：]([0-5０-５][0-9０-９])(?![0-9０-９:：])', 'g'), (m, d, h, mm) => {
        const H = +h.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)), M = +mm.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
        return d + WIDE_GAP + (H === 0 && M ? M + '分' : H + '時間' + (M ? M + '分' : '')); });
      // 目録の行（人名＋著・訳 のあとに空白、◯冊、◯時間◯分）：書名のあとの巻の 上・中・下 は ジョー・チュー・ゲ（点字図書館の目録：ジョー 6・ゲ 7）
      if (new RegExp('[一-鿿々ァ-ヺーぁ-ゖ]{2}[ 　\ue021](?:' + AUTH_SUF + ')(?:[ 　]|$)|[0-9０-９]+冊|[0-9０-９]+時間[0-9０-９]+分').test(line))
        line = line.replace(/(?<=[^ 　][ 　]+)(上|中|下)(?=[ 　]|$)/g, m => ({ 上: 'ジョー', 中: 'チュー', 下: 'ゲ' })[m]);
    }
    // 青空文庫・ネット小説のルビの書き方（|魔法《マジック》、漢字《かんじ》）：ルビの読みで書く（点訳はルビの読みを使う）。
    // | のあとから《 までが親字。| がなければ《 の前に続く漢字が親字。ルビがかなだけのときだけ
    if (/《[ぁ-ゖァ-ヺー・]{1,24}》/.test(line)) {
      // ひらがなのルビは読み（東京《とうきょう》 トーキョー：オ段・ウ段のあとの う は長音）。カタカナのルビはそのまま（魔法《マジック》）
      const rk = (base, rb) => /^[ぁ-ゖー・]+$/.test(rb) && /^[一-鿿々〆ヶ]+$/.test(base)
        ? rb.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60)).replace(/([オコゴソゾトドノホボポモヨロョォ])ウ/g, '$1ー').replace(/([クグスズツヌフブプムユルュゥ])ウ/g, '$1ー')
        : rb.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
      line = line.replace(/[|｜]([^|｜《》\n]{1,30})《([ぁ-ゖァ-ヺー・]{1,24})》/g, (m, base, rb) => rk(base, rb))
        // 送り仮名が続くとき（思《おも》う・知《し》らない）は、ルビを除いて漢字と送り仮名で読む（ルビのひらがなだけでは語の切れ目を誤る）
        .replace(/([一-鿿々〆ヶ]{1,12})《([ぁ-ゖ]{1,12})》(?=[ぁ-ゖ])(?![はがをにでとのもへやだ])/g, (m, base, rb) => base)
        .replace(/([一-鿿々〆ヶ]{1,12})《([ぁ-ゖァ-ヺー・]{1,24})》/g, (m, base, rb) => rk(base, rb));
    }
    // 旧仮名の行（思ふ・ゐる・やうに・でせう）は現代仮名遣いに直してから読む
    if (KYU_TEST.test(line)) line = modernizeKana(line, true);
    else if (KYU_DOC) line = modernizeKana(line, true);
    // 行頭の「△ABC」は項目の印でなく 三角形（サンカクケイ ABC）
    line = line.replace(/^([ 　]*)[△⊿Δ](?=[A-ZＡ-Ｚ]{3}(?![A-Za-zＡ-Ｚａ-ｚ]))/, '$1三角形 ');
    // 行頭の「★館長コラム★本文…」：同じ印ではさんだ見出しは、印を書かずに見出しのあとを区切る（日視連 点字図書館ニュースの点字版：カンチョー コラム）
    line = line.replace(/^([ 　]*)([★☆])([^★☆\n]{1,40}?[^？?！!。])\2(?=[ 　]*\S)/, (m, sp, c, h) => sp + h + ' ');
    // 「☆ 元気はありますか？☆ 太ったり…」：文の終わりのあとの印は、次の項目の印（星印 ⁑）
    line = line.replace(/([。？！?!])[ 　]*[●■◆◇★☆◎](?=[ 　]*\S)[ 　]*/g, '$1 ' + MARK + ' ');
    let s = MARK_RE.test(line) ? line.replace(MARK_RE, MARK + ' ') : line.replace(BULLET_RE, '');
    // 「8日㈰」：かっこ付きの曜日の1字（㈪〜㈰・㈷・㉁）は、曜日を見分ける前に（日）の形にする（ヨーカ（ニチ）。ビ と読まない）
    s = s.replace(/[\u322a-\u3230\u3237\u3241]/g, c => '（' + c.normalize('NFKC').replace(/[()]/g, '') + '）');
    // 「10 月8 日」「75 歳」「500 円」：PDF からの字では数と助数詞のあいだに空白が入ることがある。数のあとの単位の前の半角空白は詰める（10ガツ、75サイ）
    s = s.replace(/([0-9０-９]) (?=(?:か月|カ月|ヶ月|ケ月|か所|カ所|ヶ所|か国|カ国|月|日|歳|才|円|人|回|年|時|分|秒|％|%|件|組|名(?!古屋)|個|枚|本|台|階|号|丁目|番地|番|校|社|点|位|週|割|倍|度|章|条|項|頁|ページ|万|億|千(?!葉|種|代田|歳)|百|部|冊|匹|頭|羽|杯|軒|戸|期|学年|代|世紀|種類|品目|食|袋|箱|錠|キロ|メートル|センチ|ミリ|グラム|リットル)(?![A-Za-z]))/g, '$1');
    // 「￥3,100 円」：￥ と 円 の両方があるときは 円 だけ読む（3100エン。エンエン にしない）
    s = s.replace(/[￥¥][ 　]?([0-9０-９][0-9０-９,，.．]*)[ 　]?(?=円)/g, '$1');
    // 「551︲0469」「551–0469」：電話番号の数のあいだの ︲ – は ハイフン
    s = s.replace(/([0-9０-９]{2,4})[︲﹣–‒‑](?=[0-9０-９]{3,4}(?![0-9０-９]))/g, '$1-');
    // 「取りにはいってきた」「家にはいる」：に＋はいって・はいる・はいり・はいろう は 入る（ニ ハイッテ。振り仮名コーパス 37：20。
    // 「せずにはいられない」「わけにはいかない」「日にはいなかった」は除く）
    s = s.replace(/(?<!ず|ぬ|わけ|訳)にはい(?=っ[てたちと]|る(?![らり])|り(?!ま)|ろう)/g, 'に入');
    // 「かたまりからはなれて」「入り口からはいる」：から＋はなれ・はいる は 離れ・入る（カラ ハナレテ、カラ ハイル。カラワ ナレテ にしない）
    s = s.replace(/(?<!これ|それ|あれ|今|いま|明日|あす|昨日|来年|今年|今後|今日)からはなれ(?=[てたるずなよま])/g, 'から離れ')
      .replace(/(?<!これ|それ|あれ|今|いま|明日|あす|昨日|来年|今年|今後|今日)からはい(?=っ[てた]|る(?![らり])|り(?!ま))/g, 'から入');
    // 「よろしうございます」：歴史的仮名遣いの しう（ござる・存じる の前）は しゅう（ヨロシュー）
    s = s.replace(/(?<=[ぁ-ゖ])しう(?=ござ|御座|存じ|ぞんじ)/g, 'しゅう');
    // 「落着かない」：送りがなを省いた 落着＋か・き・く・け・こ・い は 落ち着く（オチツカナイ）
    s = s.replace(/落着(?=[かきくけこいいてた])/g, '落ち着');
    // 「陰暦九月」「旧暦九月」：暦の名のあとの月の名は数の月（インレキ 9ガツ）
    s = s.replace(/(陰暦|旧暦|新暦|太陰暦|太陽暦)(?=[一二三四五六七八九十]+月)/g, '$1 ');
    // 「かような」「かように」：斯様 の かよう は カヨー
    s = s.replace(/(^|[^ぁ-ゖ])かよう(?=[なにで])/g, '$1斯様');
    // 「△ABC」「△ABC∽△DEF」：大文字の頂点の名前が続く △ は 三角形（サンカクケイ ABC。項目の印にしない）
    s = s.replace(/[△⊿Δ](?=[A-ZＡ-Ｚ]{3}(?![A-Za-zＡ-Ｚａ-ｚ]))/g, '三角形 ');
    // 「此の島」「其の時」：此の・其の は この・その（コノ シマ。コノノ にしない）
    s = s.replace(/此の(?!度)/g, 'この').replace(/其の(?!度)/g, 'その');
    // 「引ッ張る」「突ッ立つ」：漢字のあいだの カタカナの ッ は 小さい つ（ヒッパル）
    s = s.replace(/([一-鿿々])ッ(?=[一-鿿])/g, '$1っ');
    // 「９:00 ～16:00」：時刻と ～ のあいだの空白は詰める（9ジ～16ジ。広報りっとう点字版）
    s = s.replace(/([0-9０-９]{1,2}[:：][0-9０-９]{2})[ 　]+(?=[～〜])/g, '$1').replace(/([0-9０-９]{1,2}[:：][0-9０-９]{2}[～〜])[ 　]+(?=[0-9０-９]{1,2}[:：][0-9０-９]{2})/g, '$1');
    // 広報紙の項目の見出し（日時・場所・対象…）が、行の頭で中身とつながっているとき（PDF の枠の中の見出し「日時３／19（日）」「場所東山一万歩コース」、
    // 【日時】２／11）は、見出しのあとに ： を入れる（広報なごや 区版 16区のうち11区の点字版：ニチジ： 9万か所、2マスあけは5区）
    // 見出しのあとに全角の空白が1つあるとき（対象　令和４年…）も ： にする（区版の点字 タイショー： 5万か所・2マスあけ 1.5万か所。りっとうは2マスあけが多い）
    // （PDF の枠が1行につながった「…（15分前～受付）場所港保健センター」：閉じカッコのあとの見出しも同じ）
    s = s.replace(/(^|\n|(?<=[）)」』】]))([ 　]*)(?:[【［〔]([^】］〕\n]{2,5})[】］〕][ 　]*|(日時|場所|対象|定員|内容|料金|申込み|申込|問い合わせ|問合せ|問合|期間|受付|費用|日程|講師|持ち物|持物|会場|開催日|締切|時間)(?:[ 　](?=[^ 　]))?)(?=\S)/g, (m, a, sp, br, lb0, off, str) => {
      const lb = lb0;
      const L = br || lb;
      if (!/^(日時|場所|対象|定員|内容|料金|申込み|申込|問い合わせ|問合せ|問合|期間|受付|費用|日程|講師|持ち物|持物|会場|開催日|締切|時間)$/.test(L)) return m;
      const rest = str.slice(off + m.length);
      if (/^[：:・、。]/.test(rest)) return m;
      // ひらがなが続くとき（申込み・問い合わせる・内容が）は、語の続き（送り仮名・助詞）なので見出しにしない
      if (!br && /^[ぁ-ゖ]/.test(rest)) return m;
      // 漢字が続くときは、広報の項目の中身らしい始まり（区内在住・先着・午前…）か、施設の名前（○○センター・○○公園）のときだけ
      // （対象範囲・申込締切・場所手当・費用便益分析・日時計 のような熟語にしない）
      // カタカナが続くときは、場所・会場・講師（会場や人の名前）だけ（定員オーバー・内容モデル・問い合わせフォーム にしない）
      if (!br && /^[ァ-ヺ]/.test(rest) && !/^(場所|会場|講師)$/.test(L)) return m;
      // 問合 は、あとが課・係・センター・区 などの名前のときだけ（問合せ番号・問い合わせ言語 にしない）
      if (!br && /^[一-鿿々]/.test(rest) && /^(問合|問合せ|問い合わせ)$/.test(L)) {
        if (!/^[一-鿿々ァ-ヺー0-9０-９]{1,20}?(?:部門|窓口|担当|事務局|課|係|室|センター|事務所|協会|会|局|部|署|支所|区|役所|役場|組合|法人|本部|事業団|財団|社|館|所)(?![一-鿿々])/.test(rest)) return m;
      } else if (!br && /^[一-鿿々]/.test(rest) && !/^(?:毎|当日|随時|令和|平成|先着|無料|有料|市内|区内|県内|町内|村内|小学|中学|高校|大学生|乳幼児|幼児|児童|一般|未就学|妊婦|親子|保護者|障害|各|全|約|原則|午前|午後|正午|月曜|火曜|水曜|木曜|金曜|土曜|日曜|祝|本人|成人|高齢|在住|在勤|在学)/.test(rest) &&
        !/^[一-鿿々ァ-ヺー0-9０-９]{1,20}?(?:センター|館|ホール|公園|会館|室|役所|学校|体育館|プラザ|広場|駅|ビル|教会|寺|神社|病院|図書館|事務所|局|課|係|署|コース|コート|グラウンド|グランド|球場|プール|アリーナ|スタジオ|緑地|庭園|園|会場|劇場|講堂|ルーム|コーナー)(?:(?![一-鿿々])|(?=(?:日時|場所|対象|定員|内容|料金|申込|問合|問い合わせ|期間|受付|費用|日程|講師|持ち物|持物|会場|開催日|締切|時間)))/.test(rest)) return m; // （「場所港保健センター対象区内在住…」：施設の名のあとに次の見出しが続くときも）
      // 見出しの語で始まる熟語（対象者・内容物・時間帯・期間中・会場内）や、文の中の語（日時は、場所を）は除く
      // （問合先・申込方法・申込受付・申込不要・申込用紙・受付窓口・開催日数 も熟語）
      if (!br && /^(?:[者物帯表中内外等別後前以限額料時費金書欄数分名品期性的化上下先方受不用窓所始状票紙口証割取柄量]|[のをはがにでともやへ])/.test(rest)) return m;
      // 時間 は数・午前・午後が続くときだけ（時間午後２：00～）。会場・期間・受付・日程・開催日・締切 は数・記号が続くときだけ（会場見学、期間限定、日程調整）
      if (!br && L === '時間' && !/^(?:[0-9０-９]|午前|午後|正午)/.test(rest)) return m;
      if (!br && /^(会場|期間|受付|日程|開催日|締切)$/.test(L) && !/^(?:[0-9０-９☎〒（(〈＜※]|午前|午後|毎週|毎月|毎日|随時|当日|令和)/.test(rest)) return m;
      return a + sp + L + '：';
    });
    // 広報紙の項目のアイコン（行頭の 時・所・対・定・申・問・講・持・￥）：日時・場所・対象… の見出しとして読む（ニチジ：。広報りっとう・広報なごやの点字版）
    s = s.replace(/(^|[ 　]+)([時所対定申問講持内受￥¥答])(?=\S)/g, (m, sp, c, off, str) => {
      const rest = str.slice(off + m.length);
      // 議会だよりの 問（問い）・答（答え）：問いの文（〜は。〜か。）の頭の 問 と、答えの頭の 答 は見出しとして区切る（点字版 トイ ジョーレイ…、コタエ シ オヨビ…）
      if (c === '問' && /^(?![題答屋診責合いうわえお0-9０-９])[一-鿿ァ-ヺぁ-ゖ「（]/.test(rest) && /(?:は|か|のか|ですか|ますか)[。？?]?$|[？?]$/.test(rest.split(/\n/)[0])) return sp + '問 ';
      if (c === '答') return /^(?![えられ申弁案礼辞覆])[一-鿿ァ-ヺぁ-ゖ「（]/.test(rest) && (sp || off === 0) && /[。]$|[るたいだ]$/.test(rest.split(/\n/)[0]) ? sp + '答 ' : m;
      const ok = {
        '時': /^(?:[0-9０-９]|令和|毎週|毎月|毎日|平日|[月火水木金土日]曜)/,
        '所': /^(?![属長在得要管有定持感見蔵轄為作以員帯信産領望業謂沢司化番用内論説収にがでをはもへとのやか])(?:[一-鿿ァ-ヺぁ-ゖ][^。]{0,20}(?:市|町|区|村|県|センター|館|ホール|会館|公民館|学校|室|病院|公園|駅|広場|役所|庁舎|会場|施設|寺|神社|教会|ビル|部屋|ルーム|コーナー|集会所|プラザ|グラウンド|グランド|体育館|図書館)|[一-鿿ァ-ヺ][^。]{0,12}[0-9０-９]+[-－‐])/,
        '対': /^(?![象策応話面照立抗戦決価外等処局岸向談比])(?:[一-鿿ァ-ヺ0-9０-９][^。]{0,20}(?:人|方|者|歳|才|生|児|世帯|在住|在勤|在学|家庭|親子|会員|女性|男性|以上|以下|まで))/,
        '定': /^[0-9０-９]/,
        '受': /^(?:[0-9０-９]{1,2}[\/／月（(]|随時|来年|今年|毎月|当日)/,
        '申': /^(?![請告込し出立])(?:[0-9０-９]|当日|不要|電話|窓口|往復|はがき|ハガキ|直接|メール|[一-鿿ァ-ヺ]{2,}(?:へ|で|に|から))/,
        '問': /^(?![題答屋診責合いうわえお])[一-鿿ァ-ヺ][^。]{0,25}(?:課|係|室|センター|館|所|会|局|部|署|協会|団体|TEL|☎|電話|窓口|組合|法人|病院|学校)/,
        '講': /^(?![座演習義師堂話評読和談じ述釈究元中社])[一-鿿ァ-ヺ][^。]{0,15}(?:さん|氏|先生|教授|講師|代表|理事|医師|会長|所長|館長|（)/,
        '持': /^(?![参ちっ続病論久ち物])[一-鿿ァ-ヺぁ-ゖ][^。]{0,20}(?:筆記|タオル|水筒|飲み物|上履|室内履|ハンカチ|エプロン|手袋|帽子|弁当|雨具|マスク|保険証|印鑑|はさみ|老眼鏡|動きやすい)/,
        '内': /^[◦•●○]/,
        '￥': /^(?![0-9０-９])[一-鿿ァ-ヺぁ-ゖ]/, '¥': /^(?![0-9０-９])[一-鿿ァ-ヺぁ-ゖ]/
      }[c];
      if (!ok || !ok.test(rest)) return m;
      return sp + { '時': '日時', '所': '場所', '対': '対象', '定': '定員', '申': '申込', '問': '問合せ', '講': '講師', '持': '持ち物', '内': '内容', '受': '受付', '￥': '料金', '¥': '料金' }[c] + '：';
    });
    // 文の途中のアイコン：「…４人程度申８月29日まで」（申＋数）、「徒歩約30分￥高校生以上500円」（￥＋数でない字）
    s = s.replace(/([^答上具内追甲丙戊庚壬 　\n])申(?=[0-9０-９])/g, '$1 申込：').replace(/([^ 　\n])[￥¥](?=[一-鿿ァ-ヺぁ-ゖ])/g, '$1 料金：');
    // 広報なごやの文中の 受（受付）・問（問合せ）・無料 のアイコン（点字版 ウケツケ： 2,048・トイアワセ： 3,383・（ムリョー） 1,608）
    //  受＋日付（「必要受11/20（月）まで」）、問＋課・センターなどの名前（「まで問新事業支援センター☎」）、無料＋日付（「教室無料7/13（土）」）
    s = s.replace(/([^\s　享甘感拝授伝引借傍収接])受(?=[0-9０-９]{1,2}[\/／月（(]|随時|来年|今年|毎月|当日)/g, '$1 受付：')
      .replace(/([^\s　学質疑訪顧諮尋慰設難愚反下検審喚拷詰弔試発不借自尋])問(?![題答屋診責合いうわえお0-9０-９])(?=[一-鿿ァ-ヺ][^。]{0,25}(?:課|係|室|センター|館|所|会|局|部|署|協会|組合|法人|病院|学校|☎|電話))/g, '$1 問合せ：')
      .replace(/無料(?=[0-9０-９]{1,2}[\/／月])/g, '（無料） ').replace(/([ 　])無料$/gm, '$1（無料）')
      // 「問合☎953-0051」「問い合わせ　☎」：電話番号の前の 問合せ は見出し（広報なごや点字版 トイアワセ： デンワ）
      .replace(/(^|[^お御ご])(問合せ?|問い合わせ|問合わせ)[ 　]*(?=[☎☏℡℻]|TEL|FAX|電話[0-9０-９：:])/g, '$1$2：')
      // 催しの名前のすぐあとの 無料（行の終わり・：の前）もアイコン（広報なごや点字版 キョーシツ（ムリョー） 75・コーザ（ムリョー） 43。入場無料・参加無料 は ムリョー のまま）
      .replace(/(教室|講座|セミナー|募集|講演会|相談会|説明会|ツアー|見学会|シンポジウム|研修|観察会|相談|フォーラム|イベント|プログラム|催し|講習会|上映会|コンサート|ワークショップ|体験会|交流会|発表会|鑑賞会|展示会|大会|まつり|祭り|フェスタ|フェア|の森|公園|教育|講習|検査会|クラブ|サロン|カフェ)無料(?=$|[：:…]|[ 　]*$)/gm, '$1（無料）');
    // 〆切・〆切り は 締切（シメキリ。〆 を シメ に置きかえる前に）
    // 「さんあ～る」「メ～テレ」：かなの語の中の ～ は のばす音（サンアール、メーテレ。広報なごや点字版）。ア～オ のような1字どうしは範囲のまま
    // 短い名前（3字まで～4字まで）で、～ の前後が同じ文字の種類のときだけ（モロッコ～ケニア のような範囲、なんだな～と のような語尾、聞かせて～ブラインド は除く）
    s = s.replace(/(?<![ぁ-ゖァ-ヺー一-鿿々])([ぁ-ゖ]{1,3}[～〜][ぁ-ゖ]{1,4}|[ァ-ヺ]{1,3}[～〜][ァ-ヺ]{1,4})(?![ぁ-ゖァ-ヺー一-鿿々])/g, m => /^[あいうえおぁぃぅぇぉアイウエオァィゥェォ]+[～〜]/.test(m) ? m : m.replace(/[～〜]/, 'ー'));
    // 「もの忘れ」：前に名詞があると辞書が も・の と助詞に切るので、漢字の 物忘れ にしておく（タイショー モノワスレ）
    s = s.replace(/もの忘れ/g, '物忘れ');
    // 「区役所1Fロビー」「本館2F」：建物の階の F は 階（1カイ。広報なごや点字版 1カイ 33：0）
    s = s.replace(/(^|[^0-9０-９A-Za-zＡ-Ｚａ-ｚ.．])([0-9０-９]{1,2})[FＦ](?![A-Za-zＡ-Ｚａ-ｚ0-9０-９])/g, '$1$2階');
    // 文の途中の ※ のあとに注の文が続くとき（筆記用具※通知のない方は…）は、注の始まりとして星印にする（広報なごや点字版 ⁑ ツーチノ）。※1・※や は注の印のまま
    s = s.replace(/([^\s　※（(「『])※(?=[一-鿿々ァ-ヺ「（(])/g, '$1 ' + MARK + ' ');
    // 「電話＝午前8:45～」のように見出しの語のあとに置いた ＝ は 棒線（デンワ ― ゴゼン。広報なごや点字版）。数式（x＝3）はそのまま
    // 外国の人名の ＝（アルセーヌ＝ルパン、ハンナ＝アーレント）は 中点と同じくマスあけ
    s = s.replace(/([ァ-ヺー])＝(?=[ァ-ヺ])/g, '$1 ').replace(/([一-鿿々ぁ-ゖァ-ヺー])＝(?=[一-鿿々ぁ-ゖァ-ヺ0-9０-９])/g, '$1 ― ');
    // 広報の見出しの「問合」のすぐあとに続く問い合わせ先は区切る（問合港保護区… トイアワセ ミナト）
    s = s.replace(/問合(?![せわ先窓番件内方時受対業票])(?=[一-鿿])/g, '問合 ');
    // 「午前10:00～電話で」「（受け付けは午後1:30～）」：時刻のあとで終わりの時刻がない ～ は から と読む（広報なごや点字版 10ジカラ デンワデ）。
    // 終わりの時刻・時の語（～正午、～午後3:00、～翌朝）が続くときは ～ のまま
    s = s.replace(/((?:[0-9０-９]{1,2}[:：][0-9０-９]{2}|[0-9０-９]{1,2}時(?:[0-9０-９]{1,2}分|半)?|[0-9０-９]{1,3}分前)(?:ごろ|頃)?)[～〜](?![ 　]*(?:[0-9０-９〇一二三四五六七八九十]|午前|午後|正午|深夜|未明|翌|夜|夕方|昼|朝|閉館|閉店|閉園|終了|終演|日没|夜明|同日|来年|当日の|お昼|[～〜]|$))/g, '$1から');
    s = s.replace(/〆(?=切)/g, '締');
    // 文の途中の 項目の印（…の催し●出張コンサート、電話可◆えいごでおはなし会）は 次の項目の始まりとしてマスをあける（広報なごや点字版の区版。クロマル と読まない）。
    // ★★★ のような並び・記号のあとの印はそのまま
    s = s.replace(/([一-鿿々ぁ-ゖァ-ヺーA-Za-z0-9０-９）)」』])[●■◆◇★☆◎](?![はがのをやともでに印])(?=[一-鿿々ぁ-ゖァ-ヺA-Za-zＡ-Ｚ「『（(])/g, '$1 ');
    // 行頭が □ の確認の一覧（□預け先を確認　□ペットの用品を準備□名札…）：文の途中の □ も項目の区切り（広報なごや区版の点字は1項目ずつ行を分け、□ は書かない）
    if (/^[ 　]*[□☐]/.test(line)) s = s.replace(/(?<=[^ 　□☐])[ 　]*[□☐](?=[一-鿿々ぁ-ゖァ-ヺA-Za-zＡ-Ｚ「『（(])/g, WIDE_GAP);
    // 「お越しください○会場への入場には」：文の終わりのあとの ○ も項目の区切り
    s = s.replace(/(ください|ません|ます|です|こと|。)[○◯](?=[一-鿿々ァ-ヺ「『（(])/g, '$1 ');
    // 「支えましょう○犯罪や非行」「環境対策〇純正セキュリティ」「〇譲り合って利用する〇ごみは持ち帰る」：文の途中の ○・〇 も項目の区切り（広報なごや区版の点字は ○ を書かない）。
    // ○を付ける・○印・○○さん・数の 〇（二〇二六）はそのまま
    // （伏せ字の ○月○日・○時・○課○担当 のように、あとが数えることばの ○ もそのまま）
    s = s.replace(/([一-鿿々ぁ-ゖァ-ヺー）)」』】])[ 　]*[○◯〇](?![はがのをやともでに印型形×○〇◯一二三四五六七八九十百千万月日時分秒年回人課係号番丁歳才円個件階校組冊枚本台名代位割倍度])(?=[一-鿿々ぁ-ゖァ-ヺ「『（(])/g, (m, a, off, str) => /[〇一二三四五六七八九十百千万]/.test(a) || fuseInWord(str, off + m.length - 1) || /^[一-鿿][○◯〇]/.test(str.slice(off + m.length)) || /[○◯〇][一-鿿]$/.test(str.slice(Math.max(0, off - 1), off + 1)) ? m : a + ' '); // 丸で囲んだ字の代わりの ○支○介（要支援・要介護）はそのまま
    // 「…記載がないもの◦住所の記載がないもの」：文の途中の ◦ • も項目の区切り（広報りっとう点字版）
    s = s.replace(/([一-鿿々ぁ-ゖァ-ヺーA-Za-z0-9０-９）)」』。])[◦•](?=[一-鿿々ぁ-ゖァ-ヺA-Za-zＡ-Ｚ「『（(])/g, '$1 ');
    // 電話番号の区切りの ・（☎939・1171）はハイフン（広報ふじいでらの点字：デンワ： 939-1171）。番号のすぐ前の ☎ の前はあける（3-70☎782-2111 → 3-70 デンワ）
    s = s.replace(/((?:☎|☏|℡|℻|TEL|FAX|電話|ファクス|ファックス)[：:]?[ 　]*)([0-9０-９]{2,5})[・･]([0-9０-９]{2,4})(?:[・･]([0-9０-９]{3,4}))?(?![0-9０-９・･])/g, (m, h, a, b, c) => h + a + '-' + b + (c ? '-' + c : ''))
      .replace(/([0-9０-９])[ 　]*(?=[☎☏℡℻])/g, '$1 ');
    // 申込みの書き方の「〒住所」の 〒 は郵便番号の欄（名古屋市の区の広報の点字：ユービン バンゴー、 ジューショ 42・ユービン バンゴー ジューショ 31 か所）
    s = s.replace(/〒(?=[ 　]?(?:住所|所在地))/g, '郵便番号、');
    // 「事前発行　の二通り」「下の条件　に該当」：PDF の行の折り返しなどで入った、語と助詞のあいだの空白は詰める（区版の広報の墨字 約800か所。点字はつなげて書く）
    // （1字ずつあけた見出し「納　税　の　義　務」は除く：前が2字以上の語で、助詞のあとに空白が続かないときだけ）
    // （「取組の促進　など②…」：項目の終わりに離して置いた など は区切りのまま。文部科学省の点字 ソクシン ナド）
    s = s.replace(/(?<=[^ 　\n])([一-鿿々ァ-ヺーA-Za-zＡ-Ｚａ-ｚ0-9０-９）)」』])(?:[ 　]+(?=(?:には|では|とは|から|まで|より|の|に|で|は|と|が|を|も|へ|や)(?![ぁ-ゖ 　]))|[ 　]+(?=など(?![ぁ-ゖ 　①-⑳㉑-㉟❶-❿⑴-⒇（(・■□●○◆◇▼▽▲△※])))/g, '$1');
    // 「DAISY 版」「CD 版」：英字の語と 版・型・製・用・系 のあいだの空白は詰める（点字データ DAISYバン 183：0、CDバン 94：0）
    s = s.replace(/([A-Za-zＡ-Ｚａ-ｚ]) +(?=[版型製用系](?![一-鿿々]))/g, '$1');
    // 古い送りがな（鋭どい・昔し）：字の読みと重なる送りがなは読まない（スルドイ・ムカシ。夏目漱石『それから』の点字）
    s = s.replace(/鋭ど(?=[いかくけさ])/g, '鋭').replace(/昔し(?=[はもがのにをへと、。,.]|$)/g, '昔');
    // 辞書がひらがなの語を切りちがえるもの：のそりと・蹴ちらす・こよい（今宵）・さすれば・およびませぬ（及ぶ）
    s = s.replace(/のそり(?=と)/g, 'ノソリ').replace(/蹴ちら/g, '蹴散ら').replace(/こよい/g, '今宵').replace(/(?<![ぁ-ゖ])さすれば/g, 'サスレバ').replace(/およびませ/g, '及びませ');
    // 古い書き方：冷い（冷たい）・一ツ（一つ）・一ばん（一番）・夜なか（夜中）・惶しく（慌ただしく）・笑くぼ・書上げる・誦んずる・立廻る・危ねえ・打突かる・〜しうござる（しゅう）・壮んに・慊らない・引添う・攀上る・唆かす・〜が如く・授くる・押片づける・百カ日
    s = s.replace(/冷(?=[いく](?![ぁ-ゖ]*[るれろ]))/g, '冷た').replace(/([一二])ツ(?![ァ-ヺ]|[橋木家谷屋井森山沢島葉矢松池])/g, '$1つ').replace(/一ばん/g, 'いちばん').replace(/夜なか/g, '夜中').replace(/惶し(?=[くいかさ])/g, '慌ただし')
      .replace(/笑くぼ/g, 'えくぼ').replace(/書上(?=[げがぐ])/g, '書き上').replace(/誦んず/g, 'そらんず').replace(/立廻(?=[らりるれろっ])/g, '立ち回').replace(/危ね[えぇ]/g, 'アブネエ')
      .replace(/打(?:突|付)か(?=[っるりらろれ])/g, 'ぶつか').replace(/しう(?=ござ|御座|存じ|存知)/g, 'しゅう').replace(/壮ん(?=[にな])/g, '盛ん').replace(/慊ら(?=[なずぬ])/g, 'あきたら')
      .replace(/引添(?=[うっいわえお])/g, '引き添').replace(/攀上(?=[りるっらろれ])/g, 'よじ登').replace(/唆か(?=[さしすせそ])/g, '唆').replace(/が如(?=[くしき])/g, 'がごと').replace(/授く(?=[るれ])/g, 'サズク')
      .replace(/押片(?=づ|付)/g, '押し片');
    // 古い書き方：欣んで（喜んで）・覘って（狙って）・異った（異なった）・何うする（どうする）・気はい（気配）・驀しぐら（まっしぐら）・遽かに（にわかに）・一疋（一匹）・随いて（付いて）・畏って（畏まって）・確と（しかと）
    s = s.replace(/欣(?=[んびばぶべ])/g, '喜').replace(/覘(?=[っうわいえお])/g, '狙').replace(/異っ(?=[たて])/g, '異なっ').replace(/何う(?=[しすさせだでかもなの、。]|$)/g, 'どう')
      .replace(/気はい(?=[をがはもにの])/g, '気配').replace(/驀しぐら/g, 'まっしぐら').replace(/遽か(?=[にな])/g, 'にわか').replace(/(?<=[一二三四五六七八九十0-9０-９])疋/g, '匹')
      .replace(/随(?=[いくかけこ])(?![い][て]?[^てた])/g, '付').replace(/畏っ(?=[てた])/g, '畏まっ').replace(/(?<![一-鿿々])確と(?=[^ぁ-ゖ]|[しはもう])/g, 'しかと');
    // 古い書き方：報らせ（知らせ）・徐かに（静かに）・静に（静かに）・尾いて（付いて）・一そう（一層）・このごろはやる（流行る）
    s = s.replace(/報ら(?=[せさしす])/g, '知ら').replace(/徐か(?=[になで])/g, '静か').replace(/(?<![一-鿿々])静に(?=[しなさそこあどもまゆ])/g, '静かに')
      .replace(/尾い(?=[てた])/g, '付い').replace(/一そう(?=[一-鿿々ァ-ヺ]|よく|強く|大き|多く|深く|高く)/g, '一層').replace(/(ごろ|頃|近ごろ|このごろ)はや(?=[るっりら])/g, '$1流行');
    // 古い書き方：一しょに（一緒に）・明かに（明らかに）・然う（そう）
    s = s.replace(/一しょ(?=[にのだでな])/g, '一緒').replace(/明か(?=に|な(?![いくかけ]))/g, '明らか').replace(/然う(?=[^ぁ-ゖ]|[しだでいもかな])/g, 'そう');
    // 辞書が前後の語とまぜて切る ひらがなの語（あはき＝あん摩・はり・きゅう、おっかあ）は、片仮名にしておく（点字では同じ仮名。アハキ 143：ア ハキ 0）
    s = s.replace(/(?<![ぁ-ゖ])あはき(?=[^ぁ-ゖ]|[のはがをにともへや]|$)/g, 'アハキ').replace(/おっかあ(?=[^ぁ-ゖ]|[のはがをにともへや]|$)/g, 'オッカア');
    // 「出たりはいったり」：たり のあとの「はいっ・はいる」は 入る（は＋いった ではない）
    s = s.replace(/(たり|たりして|たりする)はい(っ|る|り)/g, '$1入$2');
    // 「６月以内」「12月以上」：月の数のあとの 以内・以上・未満・間 は か月（点字データ カゲツ イナイ 44：0、カゲツ イジョー 237：0）
    s = s.replace(/([0-9０-９]{1,2})月(?=以内|以上|未満|間)/g, '$1か月');
    // 「９月24日生」：生年月日の 日生 は 日生まれ（点字データ ニチ ウマレ 569・カ ウマレ 53：ニッセイ 0）
    s = s.replace(/([0-9０-９]{1,2}日)生(?![まれ活徒産命協息])/g, '$1生まれ');
    // 「5／1～5／14生」「令和2年生」「2020年生」：斜線の日付・元号や4けたの年のあとの 生 も 生まれ（学年の 6年生 は ネンセイ のまま）
    s = s.replace(/((?<![0-9０-９])[0-9０-９]{1,2}[／/][0-9０-９]{1,2})生(?![まれ活徒産命協息])/g, '$1生まれ')
      .replace(/((?:令和|平成|昭和|大正|明治)(?:[0-9０-９]{1,2}|元)年|(?<![0-9０-９])[12][0-9０-９]{3}年)生(?![まれ活徒産命協息])/g, '$1生まれ')
      // 「令和6年1月・2月生のお子さん」：月のあとの 生 も ウマレ（広報なごや区版の点字 2ガツ ウマレノ）
      .replace(/((?<![0-9０-９])(?:[1-9]|1[0-2]|[１-９]|１[０-２])月)生(?=の|まで|から|以降|以前|、|・|）|\)|$)/g, '$1生まれ');
    // 「中心部まで十分　加熱して」：十分 と 加熱 などのあいだの組版の空白は詰める（広報なごや区版の点字 ジューブン カネツ）
    s = s.replace(/(?<![0-9０-９一二三四五六七八九])十分[ 　]+(?=加熱|注意|確認|理解|検討|配慮|乾燥|換気|冷却|消毒|洗浄|殺菌|説明|準備|休養|睡眠|気を)/g, '十分');
    // 「第2・4土曜日」：数のすぐあとの曜日の名前とはマスをあける（点字データ 4 ドヨービ 1,251：2）
    s = s.replace(/([0-9０-９])(?=[月火水木金土日]曜)/g, '$1 ');
    // 番地（3-12-1）のすぐあとの語（建物の名前など）とはマスをあける（3-12-1 ゴキソ ステーション。点字データ 216：24）
    s = s.replace(/((?<![0-9０-９\-－‐])[0-9０-９]{1,4}[-－‐][0-9０-９]{1,4}[-－‐][0-9０-９]{1,4})(?=[一-鿿々ァ-ヺ])(?![一-鿿々ァ-ヺ]*?(?:号室|号館|番地|階))/g, '$1 ');
    // 〒の番号のあとはマスをあける（ユー 260-0013 チバシ。千葉県文書館の点字）
    s = s.replace(/((?:〒|ユー )[ 　]*[0-9０-９]{3}[-－‐][0-9０-９]{4})(?=[^\s　0-9０-９])/g, '$1 ');
    // 段落の頭の【見出し】だけの行や、あとに『書名』・番号が続く【分類】は見出しとしてカッコを書かない（【文学】『…』 → ブンガク 『…』。日視連・日本点字委員会の点字 167：31）
    // あとに文が続く【質問】【答弁】はカッコのまま（名古屋市会だより）
    s = s.replace(/^([ 　]*)【([^【】『』「」]{1,20})】(?=[ 　]*$|[ 　]*『|[ 　]*[0-9０-９]{1,2}[．.](?![0-9０-９])|[ 　]*[(（][0-9０-９]{1,2}[)）])/, (m, sp, h) => sp + h + ' ');
    // 行頭の ※・＊ は星印（⠔⠔＋マスあけ）。「※1 」のような注の番号だけは注記符のまま（公式の点字データの書き方）
    if (/^[ 　]*[※＊*](?![ 　]?[0-9０-９]{1,2}(?![0-9０-９一-鿿々（(.．,，]))/.test(s)) s = s.replace(/^[ 　]*[※＊*][ 　]*/, MARK + ' ');
    // 文中で棒線として使われた「－」（前置き － 私と点字、について－、－』）は棒線（⠒⠒）にする（日本点字委員会『日本の点字』の点字版）。
    // 数字・英字のあいだ（1－2、JR－東）や、片仮名のあと（センタ－ のような長音の代わり）はそのまま
    s = s.replace(/([一-鿿々ぁ-ゖ])－(?=[一-鿿々ぁ-ゖ][^－\n]{0,40}－(?:[ 　]|$|[』」）)]))/g, '$1―'); // 対になった － の始まり（「視覚障害－その研究と情報－」）
    s = s.replace(/(^|[ 　])－(?=[ 　]|$|[』」）)])/g, '$1―').replace(/([^ 　0-9０-９A-Za-zＡ-Ｚａ-ｚ－\-ァ-ヺー])－(?=[ 　]|$|[』」）)])/g, '$1―');
    // 漢字の語と語のあいだの中点（小・中学校）は、中点のあとをあける（公式：ショー・ チューガッコー 257：0）
    s = s.replace(/([一-鿿々])・(?=[一-鿿々])/g, (m, a, o, str) => /[〇一二三四五六七八九十百千]/.test(a) && /[〇一二三四五六七八九十]/.test(str[o + 2] || '') ? m : a + '・ ');
    // PDF の均等割り付けで、1字ずつあいた文（こ の ほ か 、 使 用 者 に よ る）は、あきを詰める（3字以上続くときだけ）
    s = s.replace(/(?:[一-鿿々〆ヵヶぁ-ゖァ-ヺー、。・，．][ ]){2,}[一-鿿々〆ヵヶぁ-ゖァ-ヺー、。・，．]/g, m => m.replace(/ /g, ''));
    // 読みを登録した名前の、姓と名のあいだのあき（久田 邦博、藤野　克己）は詰めて、名前の読みを使う
    if (!NAME_JOIN_RE) NAME_JOIN_RE = new RegExp([...NAME_WORDS].filter(w => w.length >= 3 && WORD_READ[w]).map(w => [...w].join('[ 　]?')).join('|'), 'g');
    s = s.replace(NAME_JOIN_RE, m => m.replace(/[ 　]/g, ''));
    // PDF の組版で1字の漢字と送り仮名のあいだに入った半角のあき（掲 げる、関 する）は詰める。漢字どうし（必 要）は辞書で確かめてから詰める（joinSpacedKanji）
    s = s.replace(/(^|[^一-鿿々0-9０-９A-Za-zＡ-Ｚａ-ｚ])([一-鿿])[ ](?=[ぁ-ゖ]{2})/g, (m, a, k) => /[章条節項号編款目回年月日部]/.test(k) ? m : a + k);
    // PDF の組版で入った字間のあき（障 害者）、古い書き方の「なかつた」、「長又は」（姓の長又と読まない）
    s = s.replace(/〇・([一二三四五六七八九])/g, (m, d) => '0.' + ('一二三四五六七八九'.indexOf(d) + 1)).replace(/障[ 　]+害/g, '障害').replace(/なかつ(?=[てた])/g, 'なかっ').replace(/長又(?=は)/g, '長 又');
    // ひらがなの家族の呼び名（とうちゃん・かあちゃん・おにいさん）は辞書が切りそこなうので、片仮名にしておく（トーチャント カアチャンガ。ア・イ・エ段の長音は母音の字：オカアサン、ニイサン、ネエサン）
    s = s.replace(/(^|[^ぁ-ゖァ-ヺー]|[のとがはにをもやへで])(お?)(とう|かあ|にい|ねえ|じい|ばあ)(ちゃん|さん)(?=$|[^ぁ-ゖァ-ヺー]|[とがのはにをもやへでかよねだたっ])/g,
      (m, a, o, k, c) => a + (o ? 'オ' : '') + { 'とう': 'トー', 'かあ': 'カア', 'にい': 'ニイ', 'ねえ': 'ネエ', 'じい': 'ジイ', 'ばあ': 'バア' }[k] + (c === 'ちゃん' ? 'チャン' : 'サン'));
    // 読みを辞書に任せると誤る書き方（公式の点字データ：障がい → ショーガイ、聾話 → ローワ、1人 → ヒトリ）
    // 「1人目」「2人分」：数字の 1人・2人 に 目・分 が続くときも ヒトリメ・フタリブン（点字データ ヒトリメ 15：0、フタリブン 52：1）
    s = s.replace(/(^|[^0-9０-９.,，．])([12１２])人(?=目|分)/g, (m, a, d) => a + (/[1１]/.test(d) ? '一' : '二') + '人');
    // 「問合先」「問合せ」は辞書が「問・合（ゴウ）」と読むので、送り仮名を補う（公式：トイアワセサキ）
    s = s.replace(/問い?合わ?せ?(?=先|窓口|番号|$|[^せわういえおっ])/g, '問い合わせ').replace(/問い合わせわせ/g, '問い合わせ');
    // 小説の古い送り仮名（新らしい → 新しい、伴れて → 連れて、違ない → 違いない）。辞書が シン＋ラシイ、トモ＋レ と分けて読むのを防ぐ
    s = s.replace(/新らし(?=[いくかけさ])/g, '新し').replace(/伴れ(?=[てたるらりれろよずまな])/g, '連れ').replace(/(?<!相)違(?=ない|ねえ|なかっ)/g, '違い') // 相違ない はそのまま（ソーイ ナイ）
      .replace(/仰っ?しゃ/g, 'おっしゃ').replace(/横わ(?=[っらりるれろ])/g, '横たわ').replace(/美くし(?=[いくかきけさ])/g, '美し')
      .replace(/(?<![正明的精確])確に/g, '確かに').replace(/加之も/g, 'しかも').replace(/うす暗/g, '薄暗').replace(/たち止ま/g, '立ち止ま')
      .replace(/賑か(?=[なにでさだ])/g, '賑やか').replace(/恥かし/g, '恥ずかし').replace(/矢っ張り/g, 'やっぱり').replace(/随って/g, '従って')
      .replace(/為め(?=[にの])/g, '為').replace(/改って/g, '改まって').replace(/何ん(?=[とでだのに])/g, '何')
      .replace(/ずにはいら(?=[れな])/g, 'ずには居ら').replace(/(?<=[てで])下すっ/g, 'くだすっ').replace(/呆っ気/g, 'あっけ').replace(/ぶら下(?=[っらりるれろ])/g, 'ぶら下が')
      .replace(/(^|[^ぁ-ゖ])([あかさたなはまやらわがざだばぱ])行(?=[のをがにはでと、。\s]|$)/g, (m, a, k) => a + String.fromCharCode(k.charCodeAt(0) + 0x60) + '行')
      // 木へん・手へん（偏）
      .replace(/(^|[^一-鿿])([木手人言糸金日月火水土石目口女心米竹山弓馬魚虫貝足車食衣示禾耳肉舟歯骨革王牛犬方矢田立酉豆里門雨頁風鳥麦黒])へん(?=[のをがにはでと、。\s]|$)/g, '$1$2偏')
      .replace(/([一二三四五六七八九十0-9０-９]日)間違(?=[えっいう])/g, '$1 間違').replace(/入らずんば/g, 'いらずんば')
      .replace(/(?<=[ぁ-ゖ一-鿿])ッ(?=[ぁ-ゖ])/g, 'っ').replace(/ぞくっと/g, 'ゾクッと').replace(/水出し/g, '水だし').replace(/煌びやか/g, 'きらびやか').replace(/癒や(?=[さしすせそ])/g, '癒').replace(/失く(?=[さしすせそ])/g, 'なく').replace(/獲れ/g, '捕れ').replace(/籠も(?=[らりるれろっ])/g, '籠')
      .replace(/現わ(?=[さしすせそ])/g, '現').replace(/明くる/g, 'あくる').replace(/己れ/g, '己').replace(/案のじょう/g, '案の定').replace(/何あに/g, 'なあに').replace(/何う(?=[しかもだでな])/g, 'どう')
      .replace(/然う(?=[でだしいか])/g, 'そう').replace(/確め(?=[るたてらりれずなま])/g, '確かめ').replace(/冠っ(?=[てた])/g, 'かぶっ').replace(/腰を下(?=[しさすせ])/g, '腰を下ろ').replace(/一月(?=(ばかり|ほど|程|あまり|余り|ぐらい|くらい|足らず|近く))/g, 'ひと月');
    // 時刻（9:00、8:30）は「9時」「8時30分」と書く（公式の点字データ：9ジ 30プン 17887・9：00 1）
    // （「日時：10:30」「受付：9：00」の見出しのコロンのあとも時刻。数のあとのコロン 1:2:3 は除く）
    s = s.replace(/(?<![0-9０-９.]|[0-9０-９][:：])([0-9０-９]{1,2})[:：]([0-5０-５][0-9０-９])(?![0-9０-９:：])/g, (m, h, mm, off, str) => {
      const H = +h.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)), M = +mm.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
      // 図書目録の「〜著５：１０」は録音の長さ（5ジカン 10プン。日視連の点字図書目録）
      // （「内閣府　編集１２：３７」「青木　柚　出演０：５２」：編集・出演・音楽・脚本 などのあとも録音の長さ）
      if (/(著|作|訳|編|監修|脚色|原作|絵|写真|文|朗読|共著|編著|編集|出演|音楽|脚本|演出|構成|作曲|語り|翻訳|監訳|編訳|訳注|作画|画)[ 　\ue020\ue021]*$/.test(str.slice(Math.max(0, off - 6), off))) return H === 0 && M ? M + '分' : H + '時間' + (M ? M + '分' : ''); // ０：４３ は 43プン（日盲社協の目録）
      return H > 24 ? m : H + '時' + (M ? M + '分' : '');
    });
    s = s.replace(/[☎☏](?![ 　]*[0-9０-９])/g, '電話');
    // 天気の言い方（曇り一時雨 → クモリ イチジ アメ、晴後曇 → ハレノチ クモリ。絵文字の名前 🌥 曇り一時晴れ にも出る）
    s = s.replace(/(?:晴れ?|曇り?|雨|雪|雷雨|みぞれ|霧)(?:[ 　]?(?:一時|時々|ときどき|のち|後)[ 　]?(?:晴れ?|曇り?|雨|雪|雷雨|みぞれ|霧))+/g, run =>
      run.replace(/晴れ?/g, '晴れ').replace(/曇り?/g, '曇り').replace(/一時|時々|ときどき|のち|後/g, c => ' ' + ({ '一時': 'イチジ', '時々': 'トキドキ', 'ときどき': 'トキドキ' }[c] || 'ノチ') + ' '));
    // 「前年中次のいずれかに」：〜中 のあとの 次の は ツギノ（中次 ジ と読まない）
    s = s.replace(/(?<=[年間期学]中)次の(?=[いず一-鿿ぁ-ゖ])/g, ' 次の');
    // 目途 は メド（点字データ メドニ 12：モクトニ 4）。法令の文（施行後3年を目途として検討を加え）は モクト のまま
    if (/目途/.test(s) && !/施行|法律|政令|省令|附則|検討を加え|条例/.test(s)) s = s.replace(/目途(?=[にをとがでのは])/g, 'めど');
    // 「直通電話☎961－1479」「電話：☎052-…」：電話 のすぐあとの ☎ は読まない（デンワ デンワ にしない。点字データ 0 か所）
    s = s.replace(/(電話(?:番号)?|TEL|Tel|ＴＥＬ|Ｔｅｌ)([：:]?[ 　]*)[☎☏℡]/g, '$1$2').replace(/[☎☏℡][ 　]*(?=電話)/g, '')
      .replace(/(ファクス(?:番号)?|ファックス(?:番号)?|FAX|Fax|ＦＡＸ)([：:]?[ 　]*)℻/g, '$1$2').replace(/℻[ 　]*(?=ファクス|ファックス|FAX)/g, '')
      // 「愛知県警察」：県名＋県警察 は 〜ケン ケイサツ（点字データ アイチケン ケイサツ 169：0）
      .replace(/(?<=[一-鿿]{1,3}[都道府県])警察/g, ' 警察');
    // 「対象 ： 平成17年…」「日時 ： 5/10」：見出しの語と ： のあいだの空白は詰める（区の広報の点字 タイショー：）
    s = s.replace(/([一-鿿ぁ-ゖァ-ヺー）)])[ 　]+：/g, '$1：');
    // 送りがなを省いた「単身者向の住宅」「高齢者向の施設」は 〜向けの（ムケ。辞書は 向 を地名 ムコウ と読む）
    s = s.replace(/([者人児生用])向(?=の[一-鿿ァ-ヺ])/g, '$1向け')
      // 表の「全等級主に視覚障害」：等級・種類などのすぐあとの 主に は副詞 オモニ（等級主 ヌシ と読まない）
      .replace(/(?<=[級類種型])主に(?=[一-鿿ァ-ヺ])/g, ' 主に');
    // 「400円/回」「500円／1日」：1回あたりの料金は「1回 400円」と書きかえる（点字の手本：1カイ 400エン・1ニチ 500エン・1トー 5400エン。広報つくば・区の広報・広島県）
    // 「34ヶ所／47ヶ所」「12人/20人」：同じ助数詞の 数／数 は「47カ所中 34カ所」と書きかえる（日本盲人会連合の点字 47カショチュー 34カショ）
    s = s.replace(/([0-9０-９]+)[ 　]?(ヶ所|か所|カ所|ヵ所|箇所|人|件|校|社|団体|施設|名|個|回|本|枚|冊|問|点|台|市|町|村|区|県)[ 　]*[/／][ 　]*([0-9０-９]+)[ 　]?\2(?![一-鿿ぁ-ゖァ-ヺ])/g, '$3$2中 $1$2');
    // （「先着15人/回」「2回/週」も「1回 15人」「1週 2回」：広報つくばの点字 1カイ 15ニン）
    s = s.replace(/([0-9０-９][0-9０-９,，]*(?:[.．][0-9０-９]+)?)[ 　]?(円|人|組|名|個|枚|本|冊|点|食|回)[ 　]?[/／][ 　]?([0-9０-９]*)(回|日|人|組|頭|月|年|時間|枚|個|本|冊|部|食|泊|台|件|世帯|名|杯|袋|箱|点|コース|期|週|室|区画|枠|講座|セット|家族|ケース|コマ|か月|カ月|ヶ月|ヵ月|kg|ｋｇ|匹|羽|足|着|缶|包|錠|クラス|チーム|団体)(?!(?!以上|以下|未満|まで|程度|前後|ずつ|ほど)[一-鿿ぁ-ゖァ-ヺ])/g,
      (m, n, c, k, u) => c === u ? m : (k || '1') + u + ' ' + n + c);
    // 広報の項目の見出しのあとのスラッシュ（●持ち物／室内シューズ・●講師／○○さん・●主催／瑞穂区役所）は ：（区の広報の点字 モチモノ： シツナイ シューズ）
    s = s.replace(/(^|[\s●○◎◆◇■□▼▽▶▷►・※＊*]|(?<=[）)」』】]))(日時|場所|対象|対象者|定員|内容|料金|費用|参加費|入場料|受講料|申込み|申込|申込方法|応募方法|問い合わせ|問合せ|問合|問合先|問い合わせ先|期間|受付|日程|講師|持ち物|持物|会場|開催日|締切|主催|共催|後援|協力|協賛|出演|編集|発行|編集・発行|編集発行)[ 　]*[/／][ 　]*(?=\S)/g, '$1$2：');
    // 日本語の語と語のあいだのスラッシュ（年中無休/午前8:00・パソコン/エクセル・吸う／お酒）は1マスあけ
    // （点字の手本：ムキュー ゴゼン・パソコン エクセル・スウ オサケヲ。手引のスラッシュ ⠌ は英字や数字のあいだ：DOS/V・125/85）
    s = s.replace(/(?<=[ぁ-ゖァ-ヺー一-鿿々）」』〕】)])[ 　]*[/／][ 　]*(?=[ぁ-ゖァ-ヺ一-鿿々（「『【〔(A-Za-zＡ-Ｚａ-ｚ0-9０-９])|(?<=[A-Za-zＡ-Ｚａ-ｚ0-9０-９])[ 　]*[/／][ 　]*(?=[ぁ-ゖァ-ヺ一-鿿々（「『【〔])/g, ' ');
    // 曜日の1字（公式の点字データ：（モク）13719・（スイ）12524 … （キ）2・（ミズ）0）
    // 曜日の付いた「1/4（木）」は「1月4日（木）」（公式：1ガツ ヨッカ（モク））
    const toHalfDigits = x => x.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)), WD = WEEKDAY;
    const WDP = '[ 　]?[（(][ 　]?[月火水木金土日祝休](?:[ 　]?[・･、～〜][ 　]?[月火水木金土日祝休])*[ 　]?[）)]';
    s = s.replace(new RegExp('(?<![0-9０-９.,，．/／]|[0-9０-９][:：])([0-9０-９]{1,2})[/／]([0-9０-９]{1,2})(?![0-9０-９/／])(?=' + WDP + ')', 'g'), (m, mo, d) => {
      const M = +toHalfDigits(mo), D = +toHalfDigits(d);
      return M >= 1 && M <= 12 && D >= 1 && D <= 31 ? M + '月' + D + '日' : m;
    }).replace(new RegExp('(?<=日' + WDP + '[ 　]?[～〜][ 　]?)([0-9０-９]{1,2})(?![0-9０-９])(?=' + WDP + ')', 'g'), (m, d) => +toHalfDigits(d) <= 31 ? d + '日' : m)
      // 曜日のない「4/1～4/30」「11/23を除く」「8/4まで」も日付（広報の点字：M/D の形は 0、Mガツ Dニチ。墨字の M/D 曜日なし 3,000 か所あまり）。
      // 分数らしいもの（1/2以上・約1/3・2/3の人・1/10の縮尺）、時刻・番号の続き（2025/4/1 は年月日）は除く
      .replace(/(?<![0-9０-９.,，．A-Za-zＡ-Ｚａ-ｚ\-－]|[0-9０-９][:：])(?:([0-9０-９]{4})[\/／])?([0-9０-９]{1,2})[\/／]([0-9０-９]{1,2})(?![0-9０-９\/／.．:：%％A-Za-z])/g, (m, y, mo, d, off, str) => {
        const M = +toHalfDigits(mo), D = +toHalfDigits(d);
        const before = str.slice(Math.max(0, off - 6), off), after = str.slice(off + m.length, off + m.length + 8);
        // 分数らしいもの（使用水量の1/2・約1/3・1/2玉）：一般の文の分数は、読む順に分母から「2分の1」と書く（文部科学省『点字学習指導の手引』：分数は一般書では読み上げる順に分母から書き、一マスあけて分子を書く 3ブンノ□2。広報の点字 2ブンノ 1） // 料理の分量（小さじ1/2・玉ねぎ1/2個）も分数
        // 「7/9時間」「1/2周」「5/2倍」：分数のあとの 時間・周・倍 などは日付でない（文部科学省 中学部点字教科書（数学）編集資料 ７／９□時間・５／２□倍）
        if (!y && M >= 1 && D >= 1 && D <= 1000 && (/^倍/.test(after) || (M < D && /^(?:時間(?![ 　]?[：:])|周(?!年)|回転|分間|秒間?|週間|[かヶカケ]月(?!\d)|年間|日分|人分|人前)/.test(after))) && !/[+＋×÷=＝]$/.test(before)) return toHalfDigits(d) + '分の' + toHalfDigits(mo);
        if (!y && M >= 1 && M < D && D <= 1000 && (/^[のが]?(?:以上|以下|程度|未満|超|ほど|くらい|ぐらい|相当|強|弱|ずつ)|^の(?:確率|割合|量|人|面積|時間|大きさ|長さ|重さ|縮尺|スケール|速さ|値段|料金|価格|負担)|^に(?:減|増|縮|な|改定|引き?下げ|軽減|割引|相当)|^(?:個|本|枚|片|株|束|袋|缶|カップ|切れ|玉|房|かけ|丁|尾|パック|杯|節|株分)/.test(after) || /(?:約|およそ|全体の|残りの|うちの?|その|さじ|サジ|匙|カップ|ｃｃ|cc|(?:水量|使用量|金額|額|料金|費用|税額|価格|人数|面積|容量|重量|総量|全量)の)[ 　]?$/.test(before)) && !/[+＋×÷=＝]/.test(after.slice(0, 1)) && !/[+＋×÷=＝]$/.test(before)) return toHalfDigits(d) + '分の' + toHalfDigits(mo);
        if (M < 1 || M > 12 || D < 1 || D > 31) return m;
        if (/[+＋×÷=＝]/.test(after.slice(0, 1)) || /[+＋×÷=＝]$/.test(before)) return m; // 式
        if (/^日(?=[付現まか以号時頃ごにのはを締〆発])/.test(after)) return (y ? toHalfDigits(y) + '年' : '') + M + '月' + D; // 「4/1日付」の 日 は日付の日
        return (y ? toHalfDigits(y) + '年' : '') + M + '月' + D + '日';
      })
      // かっこのない曜日「9/13日」「10/18 土」「11/13 木16:00」は（）に入れる（PDF でかっこが抜けたもの）
      .replace(/([0-9]月[0-9]{1,2}日)[ 　]?([月火水木金土日])(?=$|[ 　、。・･～〜）)]|午前|午後|[0-9０-９])/g, '$1（$2）')
      // 日付のあとの「～30」「・11（日）」の日だけの数も日（受付は9/2～30 → 9ガツ フツカ～30ニチ）
      // （3つ以上並んだ日「９／11・18・25、」も、続けて日を付ける。かっこの中の 各＋曜日「（各金）」の前も）
      .replace(new RegExp('(?<=[0-9]月[0-9]{1,2}日(?:' + WDP + ')?(?:[ 　]?[・･、][ 　]?[0-9０-９]{1,2}(?:日)?)*[ 　]?[～〜・･、][ 　]?)([0-9０-９]{1,2})(?![0-9０-９月日時分:：.．,，])(?=$|[ 　、。・･～〜）)]|' + WDP + '|[ 　]?[（(](?:各|毎週|いずれも|すべて)[月火水木金土日]|[ 　]?(?:いずれも|の|まで|は|から|に|ともに|とも)(?![0-9０-９]))', 'g'), (m, d) => +toHalfDigits(d) >= 1 && +toHalfDigits(d) <= 31 ? d + '日' : m)
      .replace(/([0-9０-９日～〜][ 　]?)?[（(][ 　]?([月火水木金土日祝休祭](?:[ 　]?[・･、～〜][ 　]?[月火水木金土日祝休祭])*)[ 　]?[）)]/g, (m, pre, body, off, str) => {
        // 日付のあと・曜日の並び・「（月）～（金）」の形のときだけ曜日と見る（飲み物（水）は読みのまま）
        if (!pre && !/[・･、～〜]/.test(body) && !/^[祝休]$/.test(body) && !new RegExp('^[ 　]?[～〜][ 　]?' + WDP).test(str.slice(off + m.length))) return m;
        return (pre || '') + '（' + body.replace(/[ 　]/g, '').replace(/[月火水木金土日祝休祭]/g, c => '\ue066' + c).replace(/・/g, '・ ') + '）';
      })
      // かっこのない曜日の並び（土・日・祝 → ド・ニチ・シュク、月～金 → ゲツ～キン、土・日曜日 → ド・ニチヨービ）
      // （時刻のあとの「6:00火～金」も。数のあとの 日・月 は日付の字なので除く）
      .replace(/(?<=^|[^一-鿿々ァ-ヺ0-9０-９]|週|(?:[0-9０-９]|[0-9０-９]時|[0-9０-９]分)(?=[火水木金土][～〜]))[月火水木金土日](?:[・･～〜][ 　]?[月火水木金土日祝])+(?:曜日?)?/g, (run, off, str) => {
        const parts = run.split(/([・･～〜][ 　]?)/), last = parts.length - 1;
        // （あとの 午前・午後 は曜日の語に付かない：日・月午前10時 → ニチ・ゲツ ゴゼン）
        const nextKanji = /^[一-鿿々]/.test(str.slice(off + run.length)) && !/^(午前|午後|正午)/.test(str.slice(off + run.length));
        return parts.map((x, k) => k % 2 ? x : (k === last && (/曜/.test(x) || nextKanji)) ? x : WD[x] ? '\ue066' + x : x).join('');
      });
    s = s.replace(/障(?:がい|碍)/g, '障害').replace(/聾(唖|話|学校|者|児|教育)/g, (m, x) => 'ろう' + ({ '唖': 'あ', '話': 'わ' }[x] || x)).replace(/聾/g, 'ろう')
      .replace(/(?<![0-9０-９.,．，])[1１]人(?![目称前分組])/g, '一人').replace(/(?<![0-9０-９.,．，])[2２]人(?![目称前分組])/g, '二人');
    // 日本語の文の半角の「!」「?」「!!」「!?」は全角にする（辞書が名詞にして、あとの 水 を接尾語 スイ と読むのを防ぐ。点字はどちらも ⠖ ⠢）
    s = s.replace(/‼/g, '！！').replace(/⁉/g, '！？').replace(/⁈/g, '？！').replace(/(?<=[ぁ-ゖァ-ヺ一-鿿々ー」』）〕】])[!?]{1,4}|^[!?]{1,4}(?=[ぁ-ゖァ-ヺ一-鿿々「『（])/g, m => m.replace(/!/g, '！').replace(/\?/g, '？'));
    // 空欄（　）・（＿＿）→ 空欄符号（全角スペースの2マスあけより先に）
    s = s.replace(/[（(][ 　_＿]*[）)]/g, '\ue062');
    // 組版の都合で入ったスペース（第 36 条・13 ページ・第一項 の）は詰める（全角スペースは区切りとして残す）
    s = s.replace(/([一-鿿々ぁ-ゖァ-ヺ]) +(?=[0-9０-９])/g, '$1').replace(/(?<![0-9０-９]{3}[-－‐][0-9０-９]{3})(?<![0-9０-９][-－‐][0-9０-９]{1,4}[-－‐][0-9０-９]{0,3})(?<!(?:問|問題|例題|設問|課題|練習|類題|演習|Q|Ｑ)[0-9０-９]{0,2})([0-9０-９]) +(?=[一-鿿々ぁ-ゖァ-ヺ])(?!名古屋|東京都|大阪府|京都府|愛知県|千葉県|株式会社|[月火水木金土日]曜|大[一-鿿々]{2})/g, '$1') // 郵便番号のあとのあきは残す。「©2025 名古屋市」の地名・会社名の前も残す
      .replace(/([一-鿿々0-9０-９）)]) +(?=[のにをがでとへはも][^ 　、。]?)/g, '$1');
    // 数の前のマイナス（気温は－3度）：－・- も − と同じく「マイナス」と読む（番地・電話番号の 3－1 は数のあいだなのでそのまま）
    // 注の印「（※1）」は、点字では注記符だけにする（日視連「将来ビジョン」の点字：※1 8 か所）
    // 「(*1)」「（＊1）」の ＊ も注の印（読書バリアフリー基本計画の点字：※1）
    s = s.replace(/[（(][※＊*]([0-9０-９]{1,2})[）)]/g, '※$1');
    // 数の位取りの全角コンマ（１，５００円）は半角と同じ（読点にしない）
    s = s.replace(/([0-9０-９])，(?=[0-9０-９]{3}(?![0-9０-９]))/g, '$1,');
    // 書名の副題を囲む波線「～仏典童話～』」は棒線（日視連点字図書館ニュース 15 か所・千葉県文書館：― テガミガ カタル … ―）。
    // 閉じの ～ のあとがカッコの閉じ・行末のときだけ（東京～大阪～名古屋 の区間や 10時～12時 は波線のまま）
    // （時刻の範囲「火～金午前10:00～」は除く）
    s = s.replace(/(^|[^0-9０-９～〜])[～〜]([^～〜0-9０-９\s　][^～〜\n]*?[^～〜0-9０-９\s　])[～〜](?=[』」）)"]|[\s　]*$)/g, (m, a, b) => /午前|午後|正午|[0-9０-９][時分:：]/.test(b) ? m : a + '―' + b + '―');
    // 法令の条の範囲「第一条―第六条」の ― は波線（厚生労働省の点字：ジョー～ダイ 31・棒線 0）
    s = s.replace(/([条項号章節款目編])[―—](?=第)/g, '$1～');
    // 前が文の頭・空白・カッコ・句読点・助詞のときだけ（①－1・1月－3月 のような番号や範囲はそのまま。－1－ のページ番号も除く）
    s = s.replace(/(^|[\s　「『（(、。，,：:＝=はがをにでともへやの])[－](?=[0-9０-９])(?![0-9０-９]+\s*[－\-])/g, '$1−');
    // 法令の号の番号（行頭の「一　」「二　」）は（1）（2）と書く（厚生労働省の点字：（2） 89 か所・2 0）
    s = s.replace(/^([ 　]*)([一二三四五六七八九]|十[一二三四五六七八九]?|[二三四五六七八九]十[一二三四五六七八九]?)[ 　]+(?=[^ 　0-9０-９一二三四五六七八九十〇])/, (m, sp, k) => {
      const n = k.length === 1 ? (k === '十' ? 10 : '一二三四五六七八九'.indexOf(k) + 1) : (k[0] === '十' ? 10 + '一二三四五六七八九'.indexOf(k[1]) + 1 : ('一二三四五六七八九'.indexOf(k[0]) + 1) * 10 + (k[2] ? '一二三四五六七八九'.indexOf(k[2]) + 1 : 0));
      return sp + '（' + n + '） ';
    });
    // 法律の引用の前のあき（法律 （平成二十五年…））は詰める（公式の点字：ホーリツ（ヘイセイ）
    s = s.replace(/([一-鿿々])[ 　]+(?=[（(](?:明治|大正|昭和|平成|令和)[〇一二三四五六七八九十元0-9０-９]+年)/g, '$1');
    // 法令の古い書き方の大きい「つ」（あつて・もつて・支払つた）→ 促音
    // （名古屋の ひらがなの地名「あつた」（熱田）：あつたボッチャ・あつた堀川 は除く）
    // （持つため・打つたび・立つただ一株 は 持つ＋ため。漢字のあとの つて は、数（一つ・幾つ）のほかは促音：却つて・斬つて）
    s = s.replace(/([あもたな払従伴至限代係行使立持待言思守因よ図拠依沿違異去測計量謀諮打売買争戦勝貼張経発作知取乗切入送追移渡当合拾撃撮蹴笑酔祈洗習贈残負祝扱誘疑会降帰返願黙云却斬断絶保育放討伐擦走減怒困握払揃])つ(?=て|た(?!め|び|だ(?=[一-鿿])|へ|は|ふ|ひ|な[いく]|く|ち))(?<!あつ(?=た(?:[ァ-ヺ]|堀川|区|神宮|生涯|白鳥|図書館|文化|台地|まつり|祭り|紙芝居|の森|宿|魅力|ふれあい|こども|子ども|災害|防災|地域|まち|探検|散策|歴史|産業|荘|球場|の杜|っ子|っこ|ぶらり|学区|女性|男女|未来|元気|応援)))/g, '$1っ')
      .replace(/([一-鿿])つて/g, (m, c) => /[一二三四五六七八九十幾何曾嘗]/.test(c) ? m : c + 'って').replace(/附[ 　]+則/g, '附則')
      .replace(/([）)])[ 　]*抄(?=[（(]|[ 　]|$|この)/g, '$1 （抄） ') // 附則の「抄」は（ショー）
      .replace(/([0-9０-９])．(?=[0-9０-９])/g, '$1.')
      .replace(/([項条号]) +(?=中)/g, '$1');
    // 日付の漢数字は数字にする（四月一日 → 4月1日、十二月二十五日 → 12月25日）
    const kn = k => { let n = 0, cur = 0; for (const ch of k) { const d = '〇一二三四五六七八九'.indexOf(ch); if (d >= 0) cur = cur * 10 + d; else if (ch === '十') { n += (cur || 1) * 10; cur = 0; } } return n + cur; };
    s = s.replace(/(来月|今月|先月|毎月|翌月|前月|同月)一日/g, '$1ついたち');
    s = s.replace(/(^|[^一-鿿〇]|年)([一二三四五六七八九十]{1,3})月(?!雨|晴|蝿|闇|人形|病)/g, (m, a, k) => { const n = kn(k); return n >= 1 && n <= 12 ? a + n + '月' : m; })
      .replace(/月([〇一二三四五六七八九十]{1,3})日/g, (m, k) => { const n = kn(k); return n >= 1 && n <= 31 ? '月' + n + '日' : m; })
      // 「経過後三月以内」「六月を経過」のような期間の月も数字に（3ゲツ イナイ）
      .replace(/(?<![年第0-9０-９〇一二三四五六七八九十])([一二三四五六七八九十]{1,3})月(?=以内|以上|未満|を経過|を超え|ごと|当たり|間)/g, (m, k) => kn(k) + '月');
    s = s.replace(/[〇一二三四五六七八九]{2,}/g, m => /[一二三四五六七八九]/.test(m) ? m.replace(/〇/g, '0') : m); // 漢数字の中の 〇（一九〇四、〇五）。〇〇市 は伏せ字
    // 行全体が1字ずつ全角で空けた見出し（納　税　の　義　務、私　た　ち　の　税　金）は詰める（国税庁の点字：ノーゼイノ ギム）
    if (/^[ 　]*(?:[一-鿿々ぁ-ゖァ-ヺー]　){2,}[一-鿿々ぁ-ゖァ-ヺー](?=[ 　]*(?:$|[〔［【（(「]))/.test(s)) s = s.replace(/^([ 　]*)((?:[一-鿿々ぁ-ゖァ-ヺー]　){2,}[一-鿿々ぁ-ゖァ-ヺー])/, (m, sp, w) => sp + w.replace(/　/g, ''));
    // 字と字のあいだを空けて組んだ2字の語（電　話・住　所・氏　名）は詰める（広報の点字：デンワ。前後が漢字でなく、続けて並んでいないもの）
    // （名前のあとの「瓜生　崇　著」「中山　宥　訳」は詰めない：行の頭かカッコ・コロンのあとの2字だけ）
    s = s.replace(/(?<=^[ 　]*|[「『（(【〔：:])([一-鿿])　([一-鿿])(?=$|[ 　」』）)】〕：:0-9０-９])(?![ 　][一-鿿々])/g, (m, a, b) => /[著訳編作画絵監撰述]/.test(b) ? m : a + b);
    // 「うつ病の疑いの　ある方」「これは　ペンです」：文の途中の助詞のあとの全角スペースは PDF の行の折り返しの名残り。詰める
    //（2マスあけにしない。あけたままだと「ある」が連体詞になって 方 を ホー と読む）
    //（あとが ある・ない・いる などの述語のときだけ。「点字を手に　日本点字…」のような書名の並び・詩の区切りの全角スペースはそのまま：日本点字委員会の点字）
    s = s.replace(/([一-鿿々ァ-ヺー][ぁ-ゖ]{0,3}(?:の|が|は|も))　+(?=(?:ある|あり|あっ|ない|なく|なかっ|いる|いない|おり|おら|多い|多く|少ない|少なく)(?![ぁ-ゖ]{0,1}[ 　]*[：:]))/g, '$1');
    // 語と語の間の全角スペース（「第1　趣旨」「資料1　（福）…」）は2マスあけ
    s = s.replace(/([^ 　])　+(?=[^ 　])/g, '$1' + WIDE_GAP);
    // 丸数字 → （1）
    // 点字の点の番号（③の点、④⑥の点、①②③の点）は数字だけを中点でつないで書く（日本点字委員会の点字：3ノ テン、4・6ノ テン）
    s = s.replace(/([\u2460-\u2465]+)(?=の点(?![字訳数検図線滴]))/g, run => [...run].map(c => circledNumber(c.codePointAt(0))).join('・'));
    // 「地域力推進課㉝番窓口」：丸数字のすぐあとの 番 は、ふつうの数（33バン）
    s = s.replace(/([\u2460-\u2473\u3251-\u325F\u32B1-\u32BF])(?=番)/g, c => String(circledNumber(c.codePointAt(0))));
    s = s.replace(/[\u2460-\u2473\u24ea\u3251-\u325f\u32b1-\u32bf\u2776-\u2793\u24eb-\u24ff\u3248-\u324f]/g, c => '（' + circledNumber(c.codePointAt(0)) + '）');
    s = s.replace(/℃|℉/g, m => READ[m]); // NFKC で °C にならないよう先に読む
    // ℻・℡ の記号は NFKC で FAX・TEL にせず、☎ と同じように読む（広報の点字：℻ は ファクス 2,100 か所余り、FAX と書いたものは 0）
    s = s.replace(/℻(?=[：:])/g, 'ファクス').replace(/℡(?=[：:])/g, 'デンワ').replace(/℻[ 　]*/g, 'ファクス ').replace(/℡[ 　]*/g, 'デンワ ');
    s = s.replace(COMPAT_RE, c => { const v = SYM.get(c); return v && v[0] !== 'm' ? c : c.normalize('NFKC'); });
    // 通貨記号は数のあとに読む（¥1,000 → 1,000エン）
    CUR_RE.lastIndex = 0;
    s = s.replace(CUR_RE, (m, u, n, b) => n + (b || '') + curRead(u));
    // 角度・時間の分と秒（35°30′15″ → 35ド 30フン 15ビョー）、Ω（100Ω → 100オーム）、µ の付いた単位（10µm → 10マイクロメートル）
    s = s.replace(/([0-9０-９])[′']{2}|([0-9０-９])″/g, (m, a, b) => (a || b) + 'ビョー').replace(/([0-9０-９])′/g, '$1フン')
      .replace(/([0-9０-９])[ 　]?([kMmG])[ΩΩ]/g, (m, d, p) => d + { k: 'キロ', M: 'メガ', m: 'ミリ', G: 'ギガ' }[p] + 'オーム').replace(/([0-9０-９])[ 　]?[ΩΩ]/g, '$1オーム').replace(/([0-9０-９])[ 　]?Å/g, '$1オングストローム').replace(/(^|[ 　])Å(?=[ 　、。,.）)]|$)/g, '$1オングストローム')
      .replace(/[µμ](?=(?:m|g|l|L|s|Sv|F|A|V|W|mol|Pa)(?![A-Za-z]))(m|g|l|L|s|Sv|F|A|V|W|mol|Pa)/g, (m, u) => 'マイクロ' + ({ m: 'メートル', g: 'グラム', l: 'リットル', L: 'リットル', s: 'ビョー', Sv: 'シーベルト', F: 'ファラド', A: 'アンペア', V: 'ボルト', W: 'ワット', mol: 'モル', Pa: 'パスカル' })[u]);
    // 数式：数字にはさまれた演算記号は記号のまま、ほかは読む
    // （閉じカッコは、中が数や文字の式のときだけ：（2＋3）＋4 は式、割合（注）＋1％ の ＋ は プラス）
    const D = '(?:[0-9０-９]|(?<=[0-9０-９A-Za-z])[）)])', N = '(?=[ 　]?[0-9０-９(（])';
    const MATH = { __proto__: null, '＝': '\ue001', '+': '\ue002', '×': '\ue003', '÷': '\ue004', '−': '\ue005' };
    s = s.replace(new RegExp(`(${D})[ 　]?[=＝][ 　]?${N}`, 'g'), '$1\ue001')
      .replace(new RegExp(`(${D})[ 　]?[+＋][ 　]?${N}`, 'g'), '$1\ue002')
      .replace(new RegExp(`(${D})[ 　]?[×xX＊*][ 　]?${N}`, 'g'), '$1\ue003')
      .replace(new RegExp(`(${D})[ 　]?÷[ 　]?${N}`, 'g'), '$1\ue004')
      .replace(new RegExp(`(${D})[ 　]?[−ー－][ 　]?(?=[0-9０-９(（][^0-9０-９]*[\ue001=＝])`, 'g'), '$1\ue005');
    s = s.replace(/([0-9０-９])[ 　]?−[ 　]?(?=[0-9０-９])/g, '$1-'); // 2020−2026 のような範囲
    s = s.replace(/[=＝]/g, ' イコール ').replace(/[+＋]/g, ' プラス ').replace(/÷/g, 'ワル').replace(/−/g, 'マイナス')
      .replace(/[×✕]{2,}/g, m => '╳'.repeat(Array.from(m).length)).replace(/(?<=[○◯〇△□][一-鿿])[×✕](?=[一-鿿](?![一-鿿]))/g, '╳') // 伏せ字の ××・○山×子（手引 第6章）
      .replace(/(?<=[○◯〇])×|×(?=[印式])/g, 'バツ').replace(/×/g, ' カケル '); // ○×・×印はバツ、語と語のあいだ（縦×横）はカケル
    for (const k in MATH) s = s.split(MATH[k]).join(k);
    // 行全体が ≪ドラマ≫ の見出し（分類の見出し）はカッコを書かない（日本点字図書館の点字：⠐⠞⠑⠵）
    s = s.replace(/^([ 　]*)≪[ 　]*([^≪≫]+?)[ 　]*≫[ 　]*$/, '$1$2');
    // ≪お知らせ≫ のように語句を囲む ≪ ≫ は二重山カッコ《 》（数式の a≪b はそのまま）
    s = s.replace(/≪([^≪≫]*[^≪≫\x00-\x7f][^≪≫]*)≫/g, '《$1》');
    // 不等号：対になっていれば山カッコ、数の比較なら読み、それ以外は矢印として扱う
    const paired = /[<＜][^<＜>＞]+[>＞]/.test(s) && !/\d[ 　]*[<＜>＞][ 　]*\d/.test(s);
    if (paired) s = s.replace(/<([^<＜>＞]+)>/g, '＜$1＞'); // 半角の <注> も山カッコ（＜注＞ と同じ）
    if (!paired) {
      s = s.replace(/([0-9０-９])[ 　]*[<＜][ 　]*(?=[0-9０-９])/g, '$1 ショーナリ ').replace(/([0-9０-９])[ 　]*[>＞][ 　]*(?=[0-9０-９])/g, '$1 ダイナリ ')
        .replace(/[>＞]/g, '→').replace(/[<＜]/g, '←');
    }
    // ：は小見出し符。数字のあいだ（10:30・1:2）の : だけはコロンのまま
    s = s.replace(/([0-9０-９])[:：](?=[0-9０-９])/g, '$1\ue060').replace(/:/g, '：').replace(/\ue060/g, ':');
    // ％は数のあとだけ記号（⠰⠏）。ほかは「パーセント」と読む
    s = s.replace(/([0-9０-９])[ 　]?[%％]/g, '$1\ue061').replace(/[%％]/g, 'パーセント').replace(/\ue061/g, '％');
    // 注記符：※1・※ 2 → ⠰⠼⠁⠆
    s = s.replace(/[※＊*][ 　]?(?=[0-9０-９]{1,2}(?![0-9０-９一-鿿々]))/g, '※');
    // 伏せ字：○○市・△△さん・□年□月のような、語の代わりの印。○をつける・○×式は読む
    // 伏せ字は「○○市」「△△さん」「××年」のように印が2つ以上続くときと、○年○月・○様のように数や名前の代わりになっているときだけ。
    // ×が1つのとき（縦×横、a×b）はかけ算の記号（⠡）
    // 語の中の伏せ字は前後につなぎ符（ヨコ⠤○⠤シ・○⠤ヤマ ╳⠤コ：手引 第6章）
    s = s.replace(/[○◯〇△□]/g, (c, off, str) => {
      if (!fuseInWord(str, off)) return c;
      const H = /[一-鿿々]/, mk = '\ue063' + ({ '◯': '○', '〇': '○' }[c] || c);
      return (H.test(str[off - 1] || '') ? '‐' : '') + mk + '‐';
    }).replace(/(?<=[○△□]‐[一-鿿])╳(?=[一-鿿])/g, ' ╳‐');
    s = s.replace(/[○◯〇△□×✕╳]{2,}|[○◯〇△□╳](?=[年月日時分秒市町村区県都道府さん様氏君号番回人個円歳])|(?<=日[ 　]?[（(])[○◯〇△□](?=[）)])/g,
      m => Array.from(m).map(c => ({ '○': '\ue063○', '◯': '\ue063○', '〇': '\ue063○', '△': '\ue063△', '□': '\ue063□', '×': '╳', '✕': '╳', '╳': '╳' })[c]).join(''));
    // 英単語の中のアポストロフィ（don't）
    s = s.replace(/([A-Za-z])[’'](?=[A-Za-z])/g, '$1\u02bc');
    s = s.replace(/([A-Za-z]) *[&＆] *(?=[A-Za-z])/g, '$1 \ue030 '); // 英語のあいだの & は英語の点字で書く
    // ギリシャ文字：1字ずつ名前で読む（αβ → アルファ ベータ）。外国語の点字パックがあれば、4字以上の語はギリシャ語の点字にする
    s = s.replace(/[\u0370-\u03ff\u1f00-\u1fff]+/g, run => {
      const n = Array.from(run).filter(ch => /\p{L}/u.test(ch)).length;
      if (n >= 4 && scriptTable('greek')) return run;
      const names = [];
      for (const ch of run) { const b = ch.normalize('NFD')[0]; const r = READ[ch] !== undefined ? READ[ch] : READ[b]; if (r) names.push(r); }
      return names.length > 1 ? ' ' + names.join(' ') + ' ' : names.join('');
    });
    // 残りの記号を1字ずつ読み替える。絵文字などの飾りは省く
    let out = '', prevMark = '';
    const cs = Array.from(s);
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i];
      // 絵文字の並び（👨\u200d👩\u200d👧・🇯🇵・❤\ufe0f\u200d🔥 など）
      if (c === '\ue0c2') { out += symText('d', 'カオモジ', '(^_^)'); prevMark = ''; continue; } // 顔文字（sumijiToKana で印にしたもの）
      const sq = SYMSEQ.size ? symSeqAt(cs, i) : null;
      if (sq) { out += symText(sq.kind, sq.val, sq.text); i += sq.len - 1; prevMark = ''; continue; }
      if (c === '\u200d' || c === '\ufe0f' || c === '\ufe0e' || (c >= '\u{1f3fb}' && c <= '\u{1f3ff}') || (c >= '\u{e0020}' && c <= '\u{e007f}')) continue;
      if (c === '〇' && prevMark !== '\ue063') { prevMark = c; out += 'マル'; continue; } // 数でない 〇 は ○ と同じ
      // ☎・〒 の前の語とはマスをあける（スポーツ センター デンワ 723…。点字データ：数字のあと 73：0、閉じカッコのあと 15：1。ソーダンジョ ユー にする）
      if ((c === '☎' || c === '☏' || c === '〒') && /[^\s　（(「『【〔［〈《]$/.test(out)) out += ' ';
      // 数の前の ＃（＃7119・#8000 の電話相談）は記号のまま（点字データ ＃7119 282：シャープ 6）
      if ((c === '＃' || c === '#') && /^[0-9０-９]/.test(cs[i + 1] || '')) { prevMark = c; out += c; continue; }
      if (READ[c] !== undefined && (!PUNCT[c] || (c === '○' || c === '△' || c === '□') && prevMark !== '\ue063')) { prevMark = c; out += READ[c]; continue; }
      prevMark = c;
      if (c === '\ue063') continue;
      if (!PUNCT[c]) {
        const sy = SYM.get(c);
        if (sy && sy[0] !== 'i') { out += symText(sy[0], sy[1], c); continue; }
        // 結合文字（字に付けるアクセントなど）：英字の後ろなら NFC で1字に（できなければアクセントは省く）。ほかは省く
        if (/\p{M}/u.test(c)) { if (/[A-Za-z\u00c0-\u024f\u1e00-\u1eff]\p{M}*$/u.test(out)) out += c; continue; }
        if (isPictograph(c)) { out += symText('d', 'エモジ', c); continue; } // 名前のわからない絵文字
      }
      out += c;
    }
    // ⇒ は前後をあけて1語にする（辞書は「：⇒」をひとつの名詞にしてしまう）
    if (out.includes('⇒')) out = out.replace(/[ 　]*⇒[ 　]*/g, ' ⇒ ');
    return out.replace(/[ 　]{2,}/g, ' ').replace(/^ | $/g, '').replace(/\ue030/g, '&').replace(/\ue062/g, '（＿）');
  }

  // ---------- 文字種ユーティリティ ----------
  function toKatakana(s) {
    return s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
  }
  function toHiragana(s) {
    return s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
  }
  // 全角英数字を半角に、半角カタカナを全角に
  function normalizeInput(s) {
    return s
      .replace(/[０-９Ａ-Ｚａ-ｚ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
      .replace(/[｡-ﾟ]+/g, m => m.normalize('NFKC'))
      .replace(/\t+/g, '　') // タブ（表や目録の欄の区切り）は2マス
      // 累乗根 ∛8・∜16 は 左肩の小さい数の ³√8・⁴√16 と同じ（数式の点字で 3 ⠻ 8）
      .replace(/∛/g, '³√').replace(/∜/g, '⁴√');
  }
  const isKana = c => /[ァ-ヺー]/.test(c);
  const isDigit = c => c >= '0' && c <= '9';
  // アクセント記号つきのラテン文字（é ü ñ ō など）。点字ではアクセント符（4の点 ⠈）を文字の前に付ける
  const ACC_RE = /[À-ÖØ-öø-ɏ\u1e00-\u1eff]/;
  const accBase = c => { const d = c.normalize('NFD'); return /^[A-Za-z]/.test(d) && d.length > 1 ? d[0] : null; };
  const isLatin = c => /[A-Za-z]/.test(c) || (ACC_RE.test(c) && !!accBase(c));
  const isSpace = c => c === ' ' || c === '　' || c === '⠀';
  const SMALL_KANA = new Set('ァィゥェォャュョヮ'.split(''));

  function moraCount(kana) {
    let n = 0;
    for (const c of kana) if (!SMALL_KANA.has(c)) n++;
    return n;
  }

  const O_ROW = new Set('オコソトノホモヨロヲゴゾドボポョォ'.split(''));
  const U_ROW = new Set('ウクスツヌフムユルグズヅブプュゥヴ'.split(''));

  // ---------- かな → 点字 ----------
  // ---------- 発音記号 ----------
  // 書き方は2つ。
  // 1. 英語の発音記号（英和辞典・英語の教科書の記号だけのとき）：日本点字表記法 2018年版・文部科学省「点字学習指導の手引」の表による。
  //    発音記号符 ⠰ … ⠆ で囲む。英字と同じ形の記号は英字の点字（外字符は付けない）。
  //    第1ストレス符 ⠸（4 5 6の点）・第2ストレス符 ⠘（4 5の点）は、その母音の前に置く。長音符 ː は ⠒
  // 2. 国際音声記号（英語の発音記号の表にない記号が入っているとき）：IPA Braille（国際英語点字協議会 ICEB, 2025年 第2版。CC0）。
  //    [ ] は ⠘⠷ … ⠘⠾、/ / は ⠘⠌ … ⠘⠌ で囲む。補助記号は字の後ろに、下 → 同じ高さ → 上 の順に書く
  //    （⠠ 下・⠐ 同じ高さ・⠈ 上 が頭に付く）。ˈ ⠸⠃・ˌ ⠸⠆ は書いてある位置に置く。
  const IPA_OPEN = '⠰', IPA_CLOSE = '⠆', STRESS1 = '⠸', STRESS2 = '⠘';
  const IPA = { __proto__: null,
    a: '⠁', b: '⠃', c: '⠉', d: '⠙', e: '⠑', f: '⠋', g: '⠛', h: '⠓', i: '⠊', j: '⠚', k: '⠅', l: '⠇', m: '⠍',
    n: '⠝', o: '⠕', p: '⠏', q: '⠟', r: '⠗', s: '⠎', t: '⠞', u: '⠥', v: '⠧', w: '⠺', x: '⠭', y: '⠽', z: '⠵',
    'ɑ': '⠡', 'æ': '⠩', 'ʌ': '⠬', 'ɛ': '⠜', 'ɔ': '⠣', 'ə': '⠢', 'ɪ': '⠌', 'ᴜ': '⠷', 'ʊ': '⠷',
    'ŋ': '⠫', 'θ': '⠹', 'ð': '⠻', 'ʃ': '⠱', 'ʒ': '⠮', 'ː': '⠒', ':': '⠒',
    // 英語の発音記号の表にない記号（英和辞典に出てくるもの）は、IPA Braille の形で書く
    'ɡ': '⠛', 'ɒ': '⠖⠡', 'ɜ': '⠖⠜', 'ɚ': '⠢⠐⠗', 'ɝ': '⠖⠜⠐⠗', 'ɐ': '⠖⠁', 'ʤ': '⠙⠮', 'ʧ': '⠞⠱',
    '(': '⠶', ')': '⠶', '-': '⠤', ' ': '⠀'
  };
  const IPA_VOWEL = /[aeiouyɑæʌɛɔəɪʊᴜɒɜɚɝɐ]/;
  // IPA Braille（ICEB 2025）の表。子音・母音・修飾記号など
  const IPAB = { __proto__: null,
    p: '⠏', b: '⠃', t: '⠞', d: '⠙', 'ʈ': '⠲⠞', 'ɖ': '⠲⠙', c: '⠉', 'ɟ': '⠔⠚', k: '⠅', 'ɡ': '⠛', g: '⠛', q: '⠟', 'ɢ': '⠔⠛', 'ʔ': '⠆',
    m: '⠍', 'ɱ': '⠖⠍', n: '⠝', 'ɳ': '⠲⠝', 'ɲ': '⠿', 'ŋ': '⠫', 'ɴ': '⠔⠝', 'ʙ': '⠔⠃', r: '⠗', 'ʀ': '⠔⠗', 'ⱱ': '⠖⠧', 'ɾ': '⠖⠗', 'ɽ': '⠲⠗',
    'ɸ': '⠨⠋', 'β': '⠨⠃', f: '⠋', v: '⠧', 'θ': '⠨⠹', 'ð': '⠻', s: '⠎', z: '⠵', 'ʃ': '⠱', 'ʒ': '⠮', 'ʂ': '⠲⠎', 'ʐ': '⠲⠵',
    'ç': '⠖⠉', 'ʝ': '⠦⠚', x: '⠭', 'ɣ': '⠨⠛', 'χ': '⠨⠯', 'ʁ': '⠔⠼', 'ħ': '⠖⠓', 'ʕ': '⠖⠆', h: '⠓', 'ɦ': '⠦⠓',
    'ɬ': '⠦⠇', 'ɮ': '⠇⠐⠮', 'ʋ': '⠦⠧', 'ɹ': '⠼', 'ɻ': '⠲⠼', j: '⠚', 'ɰ': '⠦⠍', l: '⠇', 'ɭ': '⠲⠇', 'ʎ': '⠦⠽', 'ʟ': '⠔⠇',
    'ɓ': '⠦⠃', 'ɗ': '⠦⠙', 'ʄ': '⠦⠔⠚', 'ɠ': '⠦⠛', 'ʛ': '⠦⠔⠛', 'ʘ': '⠯⠏', 'ǀ': '⠯⠹', 'ǃ': '⠯⠞', 'ǂ': '⠯⠱', 'ǁ': '⠯⠇',
    'ʍ': '⠖⠺', w: '⠺', 'ɥ': '⠲⠓', 'ʜ': '⠔⠓', 'ʡ': '⠦⠆', 'ʢ': '⠔⠆', 'ɧ': '⠦⠫', 'ɺ': '⠦⠼', 'ɕ': '⠦⠉', 'ʑ': '⠦⠵', 'ɫ': '⠖⠇',
    i: '⠊', e: '⠑', 'ɛ': '⠜', a: '⠁', 'ɑ': '⠡', 'ɔ': '⠣', o: '⠕', u: '⠥', y: '⠽', 'ø': '⠳', 'œ': '⠪', 'ɶ': '⠔⠪', 'ɒ': '⠖⠡',
    'ʌ': '⠬', 'ɤ': '⠖⠕', 'ɯ': '⠖⠥', 'ɨ': '⠴⠊', 'ʉ': '⠴⠥', 'ɪ': '⠌', 'ʏ': '⠔⠽', 'ʊ': '⠷', 'ə': '⠢', 'ɵ': '⠴⠕', 'ɐ': '⠖⠁',
    'æ': '⠩', 'ɜ': '⠖⠜', 'ɚ': '⠢⠐⠗', 'ɝ': '⠖⠜⠐⠗', 'ɞ': '⠦⠜', 'ɘ': '⠖⠑', 'ᴜ': '⠷',
    // 字の後ろに付く修飾記号・長さ・区切り・強勢・声調・抑揚
    'ʼ': '⠐⠄', 'ˀ': '⠈⠆', 'ˁ': '⠈⠖⠆', 'ʰ': '⠈⠓', '˞': '⠐⠗', 'ʷ': '⠈⠺', 'ʲ': '⠈⠚', 'ˠ': '⠈⠨⠛', 'ˤ': '⠈⠖⠆', 'ⁿ': '⠈⠝', 'ˡ': '⠈⠇',
    'ː': '⠒', ':': '⠒', 'ˑ': '⠐⠂', '.': '⠄', '|': '⠸⠳', '‖': '⠸⠿', '‿': '⠸⠇', ',': '⠂', '-': '⠤', '→': '⠸⠕', ' ': '⠀',
    'ˈ': '⠸⠃', "'": '⠸⠃', 'ˌ': '⠸⠆', '˥': '⠸⠈⠉', '˦': '⠸⠉', '˧': '⠸⠒', '˨': '⠸⠤', '˩': '⠸⠠⠤',
    '↓': '⠸⠮', '↑': '⠸⠫', '↗': '⠸⠙', '↘': '⠸⠴', 'ꜜ': '⠸⠮', 'ꜛ': '⠸⠫',
    // 字をつないだ形の破擦音（もとの IPA の記号。つなぎは ⠐）
    'ʦ': '⠞⠐⠎', 'ʣ': '⠙⠐⠵', 'ʧ': '⠞⠐⠱', 'ʤ': '⠙⠐⠮', 'ʨ': '⠞⠐⠦⠉', 'ʥ': '⠙⠐⠦⠵'
  };
  // 補助記号（字の後ろに書く。頭の点が位置：⠠ 下・⠐ 同じ高さ・⠈ 上）
  const IPAB_MARK = { __proto__: null,
    '\u0325': '⠠⠫', '\u030a': '⠈⠫', '\u032c': '⠠⠦', '\u0324': '⠠⠒', '\u0330': '⠠⠻', '\u033c': '⠠⠯', '\u032a': '⠠⠹', '\u033a': '⠠⠖⠹',
    '\u033b': '⠠⠶', '\u0339': '⠠⠕', '\u031c': '⠠⠪', '\u031f': '⠠⠬', '\u0320': '⠠⠤', '\u0308': '⠈⠒', '\u033d': '⠈⠭', '\u0318': '⠠⠱',
    '\u0319': '⠠⠎', '\u0303': '⠈⠻', '\u031a': '⠈⠙', '\u0334': '⠐⠻', '\u031d': '⠠⠜', '\u031e': '⠠⠣', '\u0329': '⠠⠆', '\u032f': '⠠⠾',
    '\u0306': '⠈⠷', '\u030b': '⠈⠠⠌', '\u0301': '⠈⠌', '\u0304': '⠈⠉', '\u0300': '⠈⠡', '\u030f': '⠈⠠⠡', '\u030c': '⠈⠦', '\u0302': '⠈⠩',
    '\u1dc4': '⠈⠊', '\u1dc5': '⠈⠔', '\u1dc8': '⠈⠲', '\u0361': '⠐', '\u035c': '⠐', '\u0322': '⠐⠗'
  };
  // 声調の棒の組み合わせ（上がり・下がり）
  const IPAB_TONE = { __proto__: null, '˩˥': '⠸⠌', '˥˩': '⠸⠡', '˧˥': '⠸⠊', '˩˧': '⠸⠔', '˨˧': '⠸⠔', '˨˥˨': '⠸⠲' };
  // 表にない補助記号は、文書ごとに決める記号（⠨⠂ など）で書き、校正箇所の一覧に何の記号かを出す
  const IPAB_TD = { __proto__: null, '\u0323': '⠨⠂', '\u0307': '⠨⠆', '\u0331': '⠨⠒', '\u0332': '⠨⠒', '\u0327': '⠨⠲', '\u0328': '⠨⠢', '\u0311': '⠨⠖', '\u032e': '⠨⠖', '\u0313': '⠨⠶', '\u0326': '⠨⠶' };
  const markLevel = m => {
    if (m === '\u0361' || m === '\u035c') return 9; // 字と字のつなぎは最後（次の字の前）
    const b = IPAB_MARK[m];
    if (b) return { '⠠': 1, '⠐': 2, '⠈': 3 }[b[0]] || 3;
    return /[\u0316-\u0333\u0339-\u033c\u0345\u0347-\u034e\u0353-\u0356\u0359\u035a\u1dc2\u1dca\u1dcf\u1dfd\u1dff]/.test(m) ? 1 : /[\u0334-\u0338]/.test(m) ? 2 : 3;
  };
  // 英語の発音記号だけで書いてあるか（そうでなければ国際音声記号として書く）
  const IPA_EN = /^[a-zɑæʌɛɔəɪʊᴜŋθðʃʒːɡɒɜɚɝɐʤʧˈˌ'\u0300\u0301 ().:\-]*$/;
  // IPA に特有の字（[ ] / / の中にこれがあれば発音記号。括弧がなくても、これを含む語は発音記号として書く）
  const IPA_STRONG = /[ɐ-ʯʰ-ʸˀˁˈˌˎˏː-˗˞-˿ᴀ-ᵡᵫ-ᶿŋɸꜛ-ꜟꞈⱱ]/; // 下付きの文字（ᵢ ᵣ ᵤ ᵥ ᵦ…）は数式の添え字なので除く
  const IPA_MARK = /[ɐ-ʯʰ-ʸˀˁˈˌː-˗˞-˿ᴀ-ᶿŋɸꜛ-ꜟꞈⱱæðθβχøœçħ\u0300\u0301\u0303\u0325\u032a\u0329\u032f\u0361áéíóúàèìòùǽ]/;
  const IPA_CHARS = /^[a-zA-ZÀ-ɏɐ-˿\u0300-\u036fᴀ-ᶿ\u1dc0-\u1dffⱠ-Ɀ꜀-ꟿꬰ-꭯βθχ().ˑ' :,;|‖‿↗↘↑↓→\-⁰-₟0-9]+$/;
  const ipaGen = c => { const v = SYM && SYM.get(c); return v && v[0] === 'i' ? v[1] : null; }; // 音声学の字の拡張（記号の表の種類 i）
  function ipaToBraille(text, bracket) {
    const t = String(text).normalize('NFC');
    if (IPA_EN.test(t.normalize('NFD').toLowerCase())) return ipaMext(t);
    return ipaFull(t, bracket);
  }
  // 1. 英語の発音記号（文部科学省の書き方）
  function ipaMext(text) {
    const chars = Array.from(text.normalize('NFD'));
    let out = IPA_OPEN, pending = '';
    const unknown = [];
    for (let i = 0; i < chars.length; i++) {
      const c = chars[i].toLowerCase();
      if (c === 'ˈ' || c === "'") { pending = STRESS1; continue; } // 音節の頭のストレス記号は、次の母音の前に移す
      if (c === 'ˌ') { pending = STRESS2; continue; }
      if (/[\u0300-\u036f.ˑ]/.test(c)) continue; // アクセント記号は母音の前に出したので飛ばす。音節の区切りの点も書かない
      // 母音の上のアクセント記号（í ＝ 第1、æ\u0300 ＝ 第2）
      let mark = '';
      for (let k = i + 1; k < chars.length && /[\u0300-\u036f]/.test(chars[k]); k++) {
        if (chars[k] === '\u0301') mark = STRESS1;
        if (chars[k] === '\u0300') mark = STRESS2;
      }
      if (IPA[c] === undefined) { unknown.push(chars[i]); out += SIGN.UNKNOWN; continue; }
      if (IPA_VOWEL.test(c) && (mark || pending)) { out += mark || pending; pending = ''; }
      out += IPA[c];
    }
    return { cells: out.replace(/⠀+$/, '') + IPA_CLOSE, unknown, defined: [] };
  }
  // 2. 国際音声記号（IPA Braille）
  // 字の後ろに書く修飾文字（˔ ˕ ˖ ˗ など）は、同じ働きの補助記号と同じに書く
  const IPA_SPACING = { __proto__: null, 'ˎ': 'U0316', 'ˏ': 'U0317', '˔': 'U031d', '˕': 'U031e', '˖': 'U031f', '˗': 'U0320', '˒': 'U0339', '˓': 'U031c', 'ˬ': 'U032c', '˳': 'U0325', '˷': 'U0330', '˜': 'U0303', '˘': 'U0306', '˚': 'U030a', '˙': 'U0307', 'ˉ': 'U0304', 'ˊ': 'U0301', 'ˋ': 'U0300', 'ˆ': 'U0302', 'ˇ': 'U030c', '˝': 'U030b' };
  for (const k in IPA_SPACING) IPA_SPACING[k] = String.fromCharCode(parseInt(IPA_SPACING[k].slice(1), 16));
  const TD_LETTERS = ['⠨⠂', '⠨⠆', '⠨⠒', '⠨⠲', '⠨⠢', '⠨⠖', '⠨⠶', '⠨⠦', '⠨⠔', '⠨⠴']; // IPA Braille の文書ごとに決める記号（1〜10）
  function ipaFull(text, bracket) {
    const chars = Array.from(text);
    const open = bracket === '/' ? '⠘⠌' : '⠘⠷', close = bracket === '/' ? '⠘⠌' : '⠘⠾';
    let out = open;
    const unknown = [], defined = [], tdMap = new Map();
    const sym = c => {
      if (IPAB[c] !== undefined) return IPAB[c];
      if (IPA_SPACING[c]) { const m = IPA_SPACING[c]; return IPAB_MARK[m] || '⠈' + (IPAB_TD[m] || '⠨⠴'); }
      const g = ipaGen(c);
      if (g) return g;
      if (/[A-Z]/.test(c) && IPAB[c.toLowerCase()]) return '⠰⠠' + IPAB[c.toLowerCase()]; // 大文字は一時的に日本の点字で（大文字符）
      // 上付き・下付きの字（ᵊ ₐ など）：⠈（上）・⠠（下）＋字
      const k = c.normalize('NFKC');
      if (k !== c && k.length === 1 && IPAB[k] !== undefined && /[ʰ-˿ᴬ-ᵪᶛ-ᶿⁱⁿₐ-ₜ]/.test(c)) return (/[ᵢ-ᵪₐ-ₜ]/.test(c) ? '⠠' : '⠈') + IPAB[k];
      return null;
    };
    for (let i = 0; i < chars.length;) {
      const c = chars[i];
      // 声調の棒（˩˥ など、続けて書いたもの）
      if (/[˥-˩]/.test(c)) {
        let j = i; while (j < chars.length && /[˥-˩]/.test(chars[j])) j++;
        const seq = chars.slice(i, j).join('');
        out += IPAB_TONE[seq] || Array.from(seq).map(x => IPAB[x]).join('');
        i = j; continue;
      }
      // 数字（声調の数字など）：一時的に日本の点字で（⠰ のあとに数符）
      if (/[0-9⁰¹²³⁴-⁹₀-₉]/.test(c)) {
        let j = i, d = '';
        while (j < chars.length && /[0-9⁰¹²³⁴-⁹₀-₉]/.test(chars[j])) d += chars[j++].normalize('NFKC');
        out += '⠰' + SIGN.NUM + Array.from(d).map(x => DIGIT[x]).join('');
        i = j; continue;
      }
      if (c === '(' || c === ')') { out += '⠰⠶'; i++; continue; } // 丸カッコ（音が落ちることがある所）は一時的に日本の点字で
      if (c === ';') { out += '⠰⠆'; i++; continue; }
      let marks = [];
      let base = sym(c);
      if (base === null) { // é などは、字と補助記号に分ける
        const d = Array.from(c.normalize('NFD'));
        if (d.length > 1 && sym(d[0]) !== null) { base = sym(d[0]); marks = d.slice(1); }
      }
      let j = i + 1;
      while (j < chars.length && /\p{M}/u.test(chars[j])) { marks.push(...Array.from(chars[j].normalize('NFD'))); j++; }
      // 長音符の後ろに書いてある補助記号（rː\u0329\u0302）は、前の字のもの。長音符はそのあとに書く
      let post = '';
      if (/[ːˑ]/.test(chars[j] || '') && /\p{M}/u.test(chars[j + 1] || '')) {
        post = IPAB[chars[j]]; j++;
        while (j < chars.length && /\p{M}/u.test(chars[j])) { marks.push(...Array.from(chars[j].normalize('NFD'))); j++; }
      }
      if (base === null && /[\p{L}\p{Sk}]/u.test(c)) { // 表にない音声学の字：文書ごとに決める記号（⠨⠂ など）で書いて、校正一覧で知らせる
        if (!tdMap.has(c)) tdMap.set(c, TD_LETTERS[Math.min(tdMap.size, TD_LETTERS.length - 1)]);
        base = (/\p{Lm}|\p{Sk}/u.test(c) ? '⠈' : '') + tdMap.get(c);
        defined.push(c);
      }
      if (base === null) { unknown.push(c); out += SIGN.UNKNOWN; } else out += base;
      marks = marks.map((m, k) => ({ m, k, lv: markLevel(m) })).sort((a, b) => a.lv - b.lv || a.k - b.k);
      for (const { m, lv } of marks) {
        if (IPAB_MARK[m]) { out += IPAB_MARK[m]; continue; }
        out += (lv === 1 ? '⠠' : lv === 2 ? '⠐' : '⠈') + (IPAB_TD[m] || '⠨⠴');
        defined.push(m);
      }
      out += post;
      i = j;
    }
    return { cells: out.replace(/⠀+$/, '') + close, unknown, defined, tds: [...tdMap].map(([c, b]) => b + '＝' + c), full: true };
  }
  // 墨字の [ ] や / / の中の発音記号を見つける（英字だけの [ ] は発音記号とみなさない）
  const IPA_RE = /\[([^\[\]\n]{1,80})\]|［([^［］\n]{1,80})］|\/([^\/\n]{1,80})\/|／([^／\n]{1,80})／/g;
  const isIpaText = t => { const n = t.normalize('NFC'); return IPA_MARK.test(n) && IPA_CHARS.test(n) && !/^\s|\s$/.test(n); };
  // 括弧のない発音記号（「ʃ の音」）：IPA に特有の字を含む語
  const BARE_IPA_RE = /[A-Za-zÀ-ÖØ-öø-ɏɐ-˿\u0300-\u036fᴀ-ᶿ\u1dc0-\u1dffⱠ-Ɀ꜀-ꟿꬰ-꭯]+/g; // （× ÷ は字でない：aᵐ×aⁿ は式）
  const IPA_SLASH = '\ue0f2'; // ⟦ ⟧ の中の頭にあれば / / で囲んであった発音記号（国際音声記号のとき ⠘⠌ … ⠘⠌）

  // ---------- 英語の語句（2語以上）：外国語引用符 ⠦ … ⠴ で囲み、中は英語の点字で書く ----------
  // 1語だけのときは、今までどおり外字符 ⠰ を前に付ける
  const EN_LETTER = { __proto__: null, a: '⠁', b: '⠃', c: '⠉', d: '⠙', e: '⠑', f: '⠋', g: '⠛', h: '⠓', i: '⠊', j: '⠚', k: '⠅', l: '⠇', m: '⠍', n: '⠝', o: '⠕', p: '⠏', q: '⠟', r: '⠗', s: '⠎', t: '⠞', u: '⠥', v: '⠧', w: '⠺', x: '⠭', y: '⠽', z: '⠵' };
  const EN_DIGIT = { __proto__: null, 1: '⠁', 2: '⠃', 3: '⠉', 4: '⠙', 5: '⠑', 6: '⠋', 7: '⠛', 8: '⠓', 9: '⠊', 0: '⠚' };
  // 英語の点字（UEB 統一英語点字・グレード１）。日本で今の教科書が使う書き方（文部科学省「点字学習指導の手引」令和5年 第8章第5節）。
  // 大文字符 ⠠、大文字単語符 ⠠⠠、3語以上の大文字は大文字パッセージ符 ⠠⠠⠠ … 大文字終止符 ⠠⠄。
  // 数字は数符 ⠼、小数点 ⠲・桁区切り ⠂ は数字の続き。数字のすぐ後の a〜j の前に１級記号符 ⠰。
  // アクセント記号は修飾符（é ⠘⠌e など）を文字の前に。句読符は UEB の形（( ) ⠐⠣ ⠐⠜、“ ” ⠦ ⠴ など）。
  const EN_PUNCT = { __proto__: null, ',': '⠂', '.': '⠲', ';': '⠆', ':': '⠒', '!': '⠖', '?': '⠦', '-': '⠤', '‐': '⠤', '‑': '⠤', '—': '⠠⠤', '–': '⠠⠤', '―': '⠐⠠⠤',
    '…': '⠲⠲⠲', '/': '⠸⠌', '(': '⠐⠣', ')': '⠐⠜', '[': '⠨⠣', ']': '⠨⠜', '{': '⠸⠣', '}': '⠸⠜', '“': '⠦', '”': '⠴', '‘': '⠠⠦',
    "'": '⠄', 'ʼ': '⠄', '&': '⠈⠯', '%': '⠨⠴', '$': '⠈⠎', '@': '⠈⠁', '#': '⠸⠹', '*': '⠐⠔', '+': '⠐⠖', '=': '⠐⠶', '×': '⠐⠦',
    '÷': '⠐⠌', '<': '⠈⠣', '>': '⠈⠜', '£': '⠈⠇', '€': '⠈⠑', '¥': '⠈⠽', '°': '⠘⠚', '~': '⠈⠔', '_': '⠨⠤', '\\': '⠸⠡', '|': '⠸⠳', '•': '⠸⠲', '©': '⠘⠉', '®': '⠘⠗', '™': '⠘⠞', '§': '⠘⠎', '¶': '⠘⠏',
    '±': '⠸⠖', '´': '⠘⠌', '¨': '⠘⠒', '¯': '⠈⠤', '♭': '⠼⠣', '♮': '⠼⠡', '♯': '⠼⠩', '½': '⠼⠁⠌⠃', '¼': '⠼⠁⠌⠙', '¾': '⠼⠉⠌⠙',
    // マイナス・プライム・同じく記号・分数（liblouis の UEB の試験データ）
    '−': '⠐⠤', '′': '⠶', '″': '⠶⠶', '〃': '⠐⠂', '⅓': '⠼⠁⠌⠉', '⅔': '⠼⠃⠌⠉', '⅛': '⠼⠁⠌⠓', '⅜': '⠼⠉⠌⠓', '⅝': '⠼⠑⠌⠓', '⅞': '⠼⠛⠌⠓',
    '⅕': '⠼⠁⠌⠑', '⅖': '⠼⠃⠌⠑', '⅗': '⠼⠉⠌⠑', '⅘': '⠼⠙⠌⠑', '⅙': '⠼⠁⠌⠋', '⅚': '⠼⠑⠌⠋', '⅐': '⠼⠁⠌⠛', '⅑': '⠼⠁⠌⠊', '⅒': '⠼⠁⠌⠁⠚' };
  // UEB の記号（liblouis の UEB の記号一覧の試験データで確かめたもの）。書くときだけに使い、読み戻しには使わない
  const EN_SYM = { __proto__: null, '^': '⠈⠢', '`': '⠨⠡', '¡': '⠘⠰⠖', '¢': '⠈⠉', '¦': '⠨⠳', '«': '⠸⠦', '¬': '⠈⠹', '»': '⠸⠴', '¿': '⠘⠰⠦', '†': '⠈⠠⠹', '‡': '⠈⠠⠻',
    '₣': '⠈⠋', '₦': '⠈⠝', '∞': '⠼⠿', '≠': '⠐⠶⠈⠱', '≤': '⠸⠈⠣', '≥': '⠸⠈⠜', '≈': '⠘⠔', '∴': '⠠⠡', '∵': '⠈⠌', '√': '⠐⠩', '∑': '⠠⠨⠎', '∏': '⠠⠨⠏',
    '∈': '⠘⠑', '∉': '⠘⠑⠈⠱', '⊂': '⠘⠣', '⊃': '⠘⠜', '⊆': '⠸⠘⠣', '⊇': '⠸⠘⠜', '∩': '⠨⠦', '∪': '⠨⠖', '∫': '⠮', '∠': '⠸⠪', '⊥': '⠼⠤', '∥': '⠼⠇',
    '∓': '⠸⠤', '∗': '⠐⠔', '∘': '⠐⠴', '⋅': '⠐⠲', '∝': '⠸⠐⠶', '≡': '⠸⠿', '∀': '⠘⠁', '∃': '⠘⠢', '∅': '⠈⠚', '∂': '⠈⠙', '∇': '⠘⠙', '∆': '⠠⠨⠙',
    '≃': '⠸⠔', '≅': '⠐⠸⠔', '≪': '⠨⠈⠣', '≫': '⠨⠈⠜', '∣': '⠸⠳', '∼': '⠈⠔', '∶': '⠒', '∷': '⠒⠒', '⇌': '⠘⠸⠶', '✓': '⠈⠩', '✔': '⠈⠩',
    '♀': '⠘⠭', '♂': '⠘⠽', '○': '⠫⠿', '■': '⠸⠫⠼⠙', '□': '⠫⠼⠙', '▲': '⠸⠫⠼⠉', '△': '⠫⠼⠉', '〈': '⠈⠣', '〉': '⠈⠜', '⟨': '⠈⠣', '⟩': '⠈⠜' };
  for (const k in EN_SYM) if (!EN_PUNCT[k]) EN_PUNCT[k] = EN_SYM[k];
  // 修飾符（アクセント記号）：結合文字 → 点字
  const EN_MOD = { __proto__: null, '\u0301': '⠘⠌', '\u0300': '⠘⠡', '\u0302': '⠘⠩', '\u0308': '⠘⠒', '\u0327': '⠘⠯', '\u0303': '⠘⠻', '\u030a': '⠘⠫', '\u0304': '⠈⠤', '\u0306': '⠈⠬', '\u030c': '⠘⠬' };
  // 合字・特別な文字
  const EN_SPECIAL = { __proto__: null, 'œ': '⠕⠘⠖⠑', 'æ': '⠁⠘⠖⠑', 'ß': '⠨⠮', 'ø': '⠈⠡⠕', 'ð': '⠼⠫', 'þ': '⠼⠮',
    // ギリシャ文字（⠨＋対応する英字）・線の付いた文字（UEB。liblouis の試験データ）
    'α': '⠨⠁', 'β': '⠨⠃', 'γ': '⠨⠛', 'δ': '⠨⠙', 'ε': '⠨⠑', 'ζ': '⠨⠵', 'η': '⠨⠱', 'θ': '⠨⠹', 'ι': '⠨⠊', 'κ': '⠨⠅', 'λ': '⠨⠇', 'μ': '⠨⠍',
    'ν': '⠨⠝', 'ξ': '⠨⠭', 'ο': '⠨⠕', 'π': '⠨⠏', 'ρ': '⠨⠗', 'σ': '⠨⠎', 'ς': '⠨⠎', 'τ': '⠨⠞', 'υ': '⠨⠥', 'φ': '⠨⠋', 'χ': '⠨⠯', 'ψ': '⠨⠽', 'ω': '⠨⠺',
    'đ': '⠈⠒⠙', 'ħ': '⠈⠒⠓', 'ł': '⠈⠡⠇', 'ŧ': '⠈⠒⠞', 'ƀ': '⠈⠒⠃', 'ƶ': '⠈⠒⠵', 'ǥ': '⠈⠒⠛', 'ȼ': '⠈⠡⠉', 'ɇ': '⠈⠡⠑', 'ɉ': '⠈⠒⠚', 'ɍ': '⠈⠒⠗',
    'ɏ': '⠈⠒⠽', 'ᵽ': '⠈⠒⠏', 'ⱥ': '⠈⠡⠁', 'ⱦ': '⠈⠡⠞', 'ɨ': '⠈⠒⠊', 'ŋ': '⠘⠝', 'ə': '⠸⠢', 'ĳ': '⠊⠘⠖⠚', 'ƿ': '⠼⠺', 'ȝ': '⠼⠽' };
  const LAT = 'A-Za-zÀ-ÖØ-öø-ɏḀ-ỿ';
  // 語のあいだは1マスだけ（2マスあけた「ADHD  LD」は別々の項目なので、ひとつの語句にしない）
  const EN_PHRASE_RE = new RegExp(`(?<!\ue0e9)[${LAT}][${LAT}0-9'’ʼ.\\-]*(?:,? (?:&|[${LAT}0-9][${LAT}0-9'’ʼ.\\-]*))+[.?!]?`, 'g');
  // 日本語の文中の英単語：外国語引用符で囲む語か、外字符で書く語（略語・単位・ローマ数字）か
  // 公式の点字データ（厚生労働省・自治体の広報など）では、小文字を含む4文字以上の英単語は外国語引用符（2766例 対 81例）、
  // 大文字だけの略語（NPO・ALT）は外字符。2〜3文字は、ふつうの英単語（new・the・in など）は引用符、略語（id・hp・vs）は外字符。
  // アクセント記号の付いた文字は外字符では書けない（文部科学省「点字学習指導の手引」）ので引用符。
  const EN_SHORT = new Set('act add age ago aid air all an and any are arm art as ask at ate awe bad bag bar be bed beg bet big bit bow box boy bus but buy by bye cab can cap car cat cry cup cut day den die dig do dog dry due ear eat end eye fan far fat fee few fin fit fix fly fog for fun get go got gun ha had has hat he her hid him his hip hit hop hot how ice if in inn is it its jaw jet job joy key lad law lay led leg let lie lip lit log lot low mad man map may me men met mix mud my net new no nor not now odd of off oh oil old on one or our out own pay pen pet pop put ran red rid row run sad sat saw say sea see set she sir sit six sky so son spy sum sun tax tea ten the to too top toy try two up us use war was way we web wet who why win won yes yet you zoo app'.split(' '));
  const EN_NOT_WORD = /^(?:m{0,3}(?:cm|cd|d?c{0,3})(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})|kcal|mmhg|kwh|mah|mbps|kbps|gbps|kbyte|mbyte|gbyte|ppm|ppb|dpi|fps|rpm|vol|ver|etc|fig|tel|fax|feat)$/i;
  // 大文字だけで書いた語のうち、略語でなく語として読むもの（LINE・NEWS・WEB・NAGOYA）は外国語引用符で囲む（公式の点字データ：⟪LINE⟫ 402：11、⟪ZUMBA⟫ 158：5、⟪WEB⟫ 59：5。
  // NHK・URL・FAX・NPO のような略語は外字符のまま。データで引用符の方が多かった語と、よく使う英語の語）
  const EN_CAPS_WORDS = new Set('LINE ZUMBA NAGOYA WEB MAP LEBER JAZZ CHIKUSA MIZUHO STOP GRUS DAY FUJI HOPE YES NEW JAPAN NISHI HOMEX BOX KITA ZOOM ESSE WIND RUN SHOW THE BODYART TSUKUBA KADOKAWA DECO BOOK PREMIUM SACHIA FROG FACE MIRAI LOOP BALANCE DAIKI ONDO TADOKU YUTAKURA RION PIRIKA PUPPY HASTA MODE START NATO HELP VERY OFF TOPICS FINAL KADAN TERU COLORS DOORS OPEN GET CHECK KIDS KOHARU HOPPA NEWS YOGA TSUTAYA TIVONA WAON BAKA COSMO HOKA LIVE BUNSHUNPLAZA GOAL ZOO NAVI COME KONOMACHI TEAM ALWAYS RAILWAYS LOVEKNOW TOPIC BRUNCH WASSE KATAMINO JOYFIT BIKE INPUT WAMNET SMASH FOUR MARUKI BETSUBARA PALET OBATA LEAGUE BLUE BEAMS WONDER HOME WALKING TOP STEP YUMIKA ZINE FLY DANCE LOVOT WAZZ INDEPENDENT STRINGS SEIJINSHIKI SHIBA PUENTE WEST SHIDAMU TENPAKU STANLEY SWIFT GOTHAM ORIGINESS GRAVO ACADEMIA CORIS KASAMA ZOZO KURIHARA KAGAYA OMOSHIRO JOKER OUTPUT SALE FREE SHOP CAFE CLUB CITY PARK STAR BEST LIFE TIME HOUSE FOOD PLAY GAME MUSIC ART FESTA FESTIVAL MARKET GARDEN NIGHT SPORTS HEALTH POWER SMILE HAPPY PEACE WORLD GLOBAL LOCAL ONLINE MOVIE CINEMA STORY STUDIO STAGE CHALLENGE FUTURE DREAM HEART FRIENDS FAMILY ENJOY MEET TALK COFFEE KITCHEN DESIGN STYLE FASHION BEAUTY WORK CAREER GUIDE NOTE PLUS SPECIAL SUMMER WINTER SPRING AUTUMN MORNING EVENING WELCOME THANK THANKS PARTY FIGHT SUPPORT SUPER STANDARD CLASS SCHOOL COLLEGE CAMPUS LIBRARY MUSEUM THEATER CONCERT CHURCH STATION CENTER CENTRE SQUARE STREET TOWN VILLAGE ISLAND OCEAN RIVER MOUNTAIN FOREST GREEN BLACK WHITE GREY GRAY PINK ORANGE PURPLE YELLOW SILVER CRYSTAL DIAMOND ROSE FLOWER TREE LIGHT SOUND VOICE WORDS WORD BOOKS PAPER LETTER CARD GIFT PRESENT SPACE PLACE ROOM HALL STAFF MEMBER MEMBERS PEOPLE PERSON CHILD CHILDREN BABY MAMA PAPA FRIEND STUDENT TEACHER LEADER MASTER CHAMPION WINNER HERO'.split(' '));
  function enQuoteWord(w) {
    const letters = w.replace(/[^\p{L}]/gu, '');
    if (!letters || EN_NOT_WORD.test(letters)) return false;
    if (/^[A-Z]{3,}$/.test(letters) && EN_CAPS_WORDS.has(letters)) return true;
    if (/[^A-Za-z]/.test(letters)) return true; // アクセント記号などの付いた文字
    if (!/[a-z]{2}/.test(w)) return false; // 大文字だけ・1文字ずつの大文字小文字（SDGs・iOS）
    if (letters.length >= 4) return true;
    return EN_SHORT.has(letters.toLowerCase());
  }
  const EN_WORD_RE = new RegExp(`(?<![${LAT}0-9⟪'’ʼ\\-.\ue0e9])[${LAT}](?:[${LAT}'’ʼ\\-]*[${LAT}])?(?![${LAT}0-9'’ʼ\\-]|\\.[${LAT}0-9])`, 'gu');
  const isUpperL = ch => ch !== ch.toLowerCase() && ch === ch.toUpperCase();
  const isLowerL = ch => ch !== ch.toUpperCase() && ch === ch.toLowerCase();
  const isEnLetter = ch => /\p{L}/u.test(ch) && (isUpperL(ch) || isLowerL(ch));
  // ---------- 英語の点字 グレード２（縮約）：英文 → 点字 ----------
  // UEB の決まり（Rules of Unified English Braille 第10章）にそって、縮約を使える所だけ縮約にする。
  // ・縮約語（but・can… / child・shall… / be・in・was…）と短形語（about・could…）は、単独で立つ語だけ
  // ・be・con・dis は語の頭の音節だけ、ea・bb・cc・ff・gg は語の途中だけ、ing と語尾の縮約（tion・ment…）は語の頭には使わない
  // ・形の上で縮約語と同じになる文字（単独の b など）には１級記号符 ⠰
  // ・語の区切り（複合語・接頭辞）をまたぐ縮約は使わない（例外の語は UEB_G2_WORDS に）
  const G2F = (() => {
    const C = []; // [文字, 点字, 位置]
    const add = (pos, o) => { for (const k in o) C.push([k, o[k], pos]); };
    add('any', { and: '⠯', for: '⠿', of: '⠷', the: '⠮', with: '⠾', ch: '⠡', gh: '⠣', sh: '⠩', th: '⠹', wh: '⠱', ed: '⠫', er: '⠻', ou: '⠳', ow: '⠪', st: '⠌', ar: '⠜', en: '⠢', in: '⠔' });
    add('notstart', { ing: '⠬' });
    add('start', { be: '⠆', con: '⠒', dis: '⠲' });
    add('mid', { ea: '⠂', bb: '⠆', cc: '⠒', ff: '⠖', gg: '⠶' });
    add('any', { day: '⠐⠙', ever: '⠐⠑', father: '⠐⠋', here: '⠐⠓', know: '⠐⠅', lord: '⠐⠇', mother: '⠐⠍', name: '⠐⠝', one: '⠐⠕', part: '⠐⠏', question: '⠐⠟',
      right: '⠐⠗', some: '⠐⠎', time: '⠐⠞', under: '⠐⠥', work: '⠐⠺', young: '⠐⠽', there: '⠐⠮', character: '⠐⠡', through: '⠐⠹', where: '⠐⠱', ought: '⠐⠳',
      upon: '⠘⠥', word: '⠘⠺', these: '⠘⠮', those: '⠘⠹', whose: '⠘⠱', cannot: '⠸⠉', had: '⠸⠓', many: '⠸⠍', spirit: '⠸⠎', world: '⠸⠺', their: '⠸⠮' });
    add('notstart', { ound: '⠨⠙', ance: '⠨⠑', sion: '⠨⠝', less: '⠨⠎', ount: '⠨⠞', ence: '⠰⠑', ong: '⠰⠛', ful: '⠰⠇', tion: '⠰⠝', ness: '⠰⠎', ment: '⠰⠞', ity: '⠰⠽' });
    const BY_FIRST = Object.create(null); for (const x of C) (BY_FIRST[x[0][0]] = BY_FIRST[x[0][0]] || []).push(x);
    const enc = w => [...w].map(ch => EN_LETTER[ch] || ch).join('');
    const ALPHA_WS = { __proto__: null, but: 'b', can: 'c', do: 'd', every: 'e', from: 'f', go: 'g', have: 'h', just: 'j', knowledge: 'k', like: 'l', more: 'm', not: 'n',
      people: 'p', quite: 'q', rather: 'r', so: 's', that: 't', us: 'u', very: 'v', will: 'w', it: 'x', you: 'y', as: 'z' };
    const WS = Object.create(null); for (const k in ALPHA_WS) WS[k] = EN_LETTER[ALPHA_WS[k]];
    Object.assign(WS, { child: '⠡', shall: '⠩', this: '⠹', which: '⠱', out: '⠳', still: '⠌' });
    const LOWER_WS = Object.assign(Object.create(null), { be: '⠆', enough: '⠢', were: '⠶', his: '⠦', in: '⠔', was: '⠴' });
    const SFW = Object.create(null);
    const sfList = 'about:ab above:abv according:ac across:acr after:af afternoon:afn afterward:afw again:ag against:ag⠌ almost:alm already:alr also:al although:al⠹ altogether:alt always:alw because:⠆c before:⠆f behind:⠆h below:⠆l beneath:⠆n beside:⠆s between:⠆t beyond:⠆y blind:bl braille:brl children:⠡n conceive:⠒cv conceiving:⠒cvg could:cd deceive:dcv deceiving:dcvg declare:dcl declaring:dclg either:ei first:f⠌ friend:fr good:gd great:grt herself:h⠻f him:hm himself:hmf immediate:imm its:xs itself:xf letter:lr little:ll much:m⠡ must:m⠌ myself:myf necessary:nec neither:nei oneself:⠐⠕f ourselves:⠳rvs paid:pd perceive:p⠻cv perceiving:p⠻cvg perhaps:p⠻h quick:qk receive:rcv receiving:rcvg rejoice:rjc rejoicing:rjcg said:sd should:⠩d such:s⠡ themselves:⠮mvs thyself:⠹yf today:td together:tgr tomorrow:tm tonight:tn would:wd your:yr yourself:yrf yourselves:yrvs';
    for (const x of sfList.split(' ')) { const [w, b] = x.split(':'); SFW[w] = enc(b); }
    const SF_CELLS = new Set(Object.values(SFW));
    // 短形語は長い語の中でも使える（UEB 10.9.3：goodday・quicksand・afterhours・blindfold）。使えない所は例外の文脈で除く
    for (const w in SFW) if (/^(about|after|against|again|blind|braille|children|first|friend|good|great|letter|little|quick|receive|perceive|deceive|conceive|declare|rejoice|immediate|necessary|today|together|tomorrow|tonight)$/.test(w)) {
      const x = [w, SFW[w], 'sf']; C.push(x); (BY_FIRST[w[0]] = BY_FIRST[w[0]] || []).push(x);
    }
    const WS_CELLS = new Set([...Object.values(WS), ...Object.values(LOWER_WS)]);
    const VOW = /[aeiouy]/;
    // 音節の頭になれる子音のならび（英語）
    const ONSET = new Set('b c d f g h j k l m n p q r s t v w x z bl br ch cl cr dr dw fl fr gl gr kn ph pl pr qu sc sch scr sh sk sl sm sn sp sph spl spr st str sw th thr tr tw wh wr'.split(' '));
    const LOWER_CELLS = /^[⠂⠆⠒⠲⠢⠖⠶⠦⠔⠴]+$/;
    // 例外：語の区切り（音節・複合語）をまたぐので縮約しない形（js/ueb-g2-rules.js）
    // forbid: { 縮約: [[前の文字, 後の文字], …] }（^ は語の頭、$ は語の終わり）、allow: 同じ形で、位置の決まりより優先して使う所、words: { 語: 点字 }
    let RULES = { forbid: Object.create(null), allow: Object.create(null), words: Object.create(null) };
    const nullProto = o => Object.assign(Object.create(null), o || {});
    const loadRules = r => { if (r) RULES = { forbid: nullProto(r.forbid), allow: nullProto(r.allow), words: nullProto(r.words) }; };
    loadRules(typeof UEB_G2_RULES !== 'undefined' ? UEB_G2_RULES : (typeof require === 'function' ? (() => { try { return require('./ueb-g2-rules.js'); } catch (e) { return null; } })() : null));
    const ctxHit = (list, w, i, l) => {
      if (!list) return false;
      const W = '^' + w + '$', a = i + 1, b = i + 1 + l.length;
      return list.some(([L, R]) => W.slice(Math.max(0, a - L.length), a) === L && W.slice(b, b + R.length) === R);
    };
    function ok(w, i, x, cont) {
      const [l, , pos] = x, n = w.length, e = i + l.length;
      if (!cont && ctxHit(RULES.forbid[l], w, i, l)) return false;
      if (!cont && ctxHit(RULES.allow[l], w, i, l)) return true;
      return okBase(w, i, x, cont);
    }
    function okBase(w, i, x, cont) {
      const [l, , pos] = x, n = w.length, e = i + l.length;
      if (pos === 'sf' && l === 'blind' && /[aeiouy]/.test(w[e] || '')) return false; // blinded・blinder
      if (pos === 'start' && (i !== 0 || cont)) return false;
      if (pos === 'mid' && ((i === 0 && !cont) || e >= n)) return false;
      if (pos === 'notstart' && i === 0 && !cont) return false;
      if (pos === 'start') { // be・con・dis は、語の頭の音節のときだけ（be-gan・be-tray・con-tain・dis-tance。bed・best・bell・bet-ter・cone・dish は×）
        const rest = w.slice(e);
        if (l === 'be' && rest === 'ing') return true; // being
        const m = /^([^aeiouy]+)(?=[aeiouy])/.exec(rest);
        if (!m) return false;
        if (!ONSET.has(m[1])) return false;
      }
      return true;
    }
    // 語の中を縮約して書く（DP：マスがいちばん少なく、同じなら前の縮約が長いもの）
    // w の中の大文字でない特別な文字（アクセント付きなど）は、点字を ext[位置] に入れて渡す（縮約にふくめない）
    function body(w, noBreak, cont, ext) {
      const n = w.length, best = new Array(n + 1);
      best[n] = { cost: 0, low: 0, cells: '', units: [] };
      for (let i = n - 1; i >= 0; i--) {
        const one = ext && ext[i] !== undefined ? ext[i] : EN_LETTER[w[i]];
        let b = { cost: 1 + best[i + 1].cost, low: best[i + 1].low, cells: one + best[i + 1].cells, len: 1, units: best[i + 1].units };
        if (ext && ext[i] !== undefined) { best[i] = b; continue; }
        for (const x of BY_FIRST[w[i]] || []) {
          const l = x[0];
          if (!w.startsWith(l, i) || !ok(w, i, x, cont)) continue;
          if (ext && [...Array(l.length).keys()].some(k => ext[i + k] !== undefined)) continue;
          if (noBreak && [...Array(l.length - 1).keys()].some(k => noBreak.has(i + k + 1))) continue;
          const r = best[i + l.length];
          const cost = [...x[1]].length + r.cost;
          // マスが同じなら、下がり記号の少ないもの（ear は e＋ar）、それも同じなら前の縮約が長いもの
          const low = (LOWER_CELLS.test(x[1]) ? 1 : 0) + r.low;
          if (cost < b.cost || (cost === b.cost && (low < b.low || (low === b.low && l.length > b.len)))) b = { cost, low, cells: x[1] + r.cells, len: l.length, units: [[i, l], ...r.units] };
        }
        best[i] = b;
      }
      body.units = best[0].units;
      return best[0].cells;
    }
    // w：小文字の語。alone：単独で立つ（前後が空白・ハイフン・句読符）。bare：前後に記号が何もない
    // 短形語から作った語（UEB 10.9.3）：friends・received・quickly・greater・afterwards・besides、couldn't の cdn
    const SF_NO_EXT = new Set(['its', 'him', 'said', 'paid', 'oneself', 'itself', 'myself', 'herself', 'himself', 'yourself', 'yourselves', 'ourselves', 'themselves', 'thyself', 'either', 'neither', 'much', 'such', 'must', 'also', 'almost', 'already', 'always', 'although', 'altogether', 'today', 'tonight', 'tomorrow', 'again', 'against', 'across', 'about', 'above', 'according', 'after', 'before', 'behind', 'below', 'beneath', 'between', 'beyond', 'could', 'would', 'should']);
    const SF_SUF = /^(s|es|d|ed|er|ers|est|ly|ness|ship|hood|ful)$/;
    function sfDerived(w, next) {
      for (let e = w.length - 1; e >= 2; e--) {
        const base = w.slice(0, e), rest = w.slice(e);
        if (!SFW[base]) continue;
        if (/^(could|would|should|must)$/.test(base) && rest === 'n' && /^['’]/.test(next || '')) return SFW[base] + EN_LETTER.n;
        if (/^(your|according|before|behind)$/.test(base) && /^(s|ly|hand)$/.test(rest)) return SFW[base] + body(rest, null, true);
        if (/^(could|would|should)$/.test(base) && rest === 'st') return SFW[base] + body(rest, null, true);
        if (SF_NO_EXT.has(base)) {
          if (/^(afterward|beside|across|after)$/.test(base) && rest === 's') return SFW[base] + body(rest, null, true);
          if (base === 'after' && false) return null;
          continue;
        }
        if (base === 'blind' && /^[aeiouy]/.test(rest)) continue; // blinded・blinder は短形語にしない（bled と読める）
        if (SF_SUF.test(rest) && !(rest[0] === 'e' && /e$/.test(base))) return SFW[base] + body(rest, null, true);
        if (/^(your|according|before|behind)$/.test(base) && /^(s|ly|hand)$/.test(rest)) return SFW[base] + body(rest, null, true);
      }
      // 前に語が付いた短形語（hereafter・unnecessary・inasmuch・befriend）
      const pm = /^(here|there|where|un|in|as|be|re)(after|necessary|much|friend|paid|about)$/.exec(w);
      if (pm) return (pm[1] === 'be' ? '⠆' : body(pm[1], null, false)) + SFW[pm[2]];
      // -e で終わる短形語＋d（received・declared・perceived）
      if (/d$/.test(w) && SFW[w.slice(0, -1)] && /e$/.test(w.slice(0, -1))) return SFW[w.slice(0, -1)] + EN_LETTER.d;
      return null;
    }
    function word(w, alone, bare, next, ext) {
      if (RULES.words[w] && !ext) return RULES.words[w];
      if (alone) {
        if (WS[w]) return WS[w];
        if (bare && LOWER_WS[w]) return LOWER_WS[w];
        if (SFW[w]) return SFW[w];
      }
      const sf = ext ? null : sfDerived(w, next);
      if (sf) return sf;
      const nb = null;
      let cells = body(w, nb, false, ext);
      const lit = ext ? [...w].map((c, k) => ext[k] !== undefined ? ext[k] : EN_LETTER[c]).join('') : enc(w);
      // 下がり記号だけの語が記号に接するとき（in, ・“In）は縮約しない
      if (alone && LOWER_CELLS.test(cells)) cells = lit;
      // 縮約語・短形語と同じ形になってしまうとき（St.・ab）は、縮約しないで書き、それでも同じなら１級記号符
      if (alone && (WS_CELLS.has(cells) || SF_CELLS.has(cells)) && !(WS[w] || SFW[w] || LOWER_WS[w])) {
        cells = lit;
        if (WS_CELLS.has(cells) || SF_CELLS.has(cells)) return '⠰' + cells;
      }
      return cells;
    }
    return { word, body: (w, cont, ext) => body(w, null, cont, ext), loadRules, C, okBase, rawBody: body, SFW, WS, LOWER_WS, sfDerived };
  })();

  // 一般の日本語の文章の中の英語は、日本点字委員会の決まり（2023年）で、アクセント記号の付いた文字は
  // アクセント符 ⠈ を前に置くだけにする（UEB の修飾符は使わない）。英語の教科書の書き方（UEB）にもできる
  let EN_UEB = false, EN_G2 = false;
  function setEnglishMode(ueb, g2) { EN_UEB = !!ueb || !!g2; EN_G2 = !!g2; CONFIG_VER++; }
  function englishBraille(text, ueb = EN_UEB, g2 = EN_G2 && ueb, quoted = false) {
    text = String(text).normalize('NFC').replace(/[ 　\t]+/g, ' ').trim();
    const words = text.split(' ');
    // 大文字だけの語（文字を1つ以上含み、小文字を含まない）
    const capsTok = words.map(w => /\p{L}/u.test(w) && ![...w].some(isLowerL));
    const pStart = new Set(), pEnd = new Set();
    // 文字を含まない語（数字・記号だけ）は大文字の続きを切らない
    const neutral = words.map(w => !/\p{L}/u.test(w));
    for (let i = 0; i < words.length;) {
      if (!capsTok[i]) { i++; continue; }
      let j = i, n = 0, last = i;
      while (j < words.length && (capsTok[j] || neutral[j])) { if (capsTok[j]) { n++; last = j; } j++; }
      if (n >= 3 && ueb) { pStart.add(i); pEnd.add(last); } // 一般の書き方では語ごとに ⠠⠠（点字の手本：3語以上の大文字 117 か所、パッセージ符 1）
      i = last + 1;
    }
    let out = '', inPassage = false, sqOpen = 0, allowLower = true;
    // 下がり記号だけの並び（in. be? “Be）にならないよう、下の縮約語（be・enough・were・his・in・was）は、
    // 語の前後の記号もふくめた並びに上の点（1・4の点）のあるマスがあるときだけ使う（UEB の lower sign rule。liblouis の試験データ）
    const hasUpper = x => [...x].some(c => { const b = c.charCodeAt(0) - 0x2800; return b > 0 && (b & 0x09); });
    words.forEach((w, wi) => {
      const mark = out.length, st0 = [inPassage, sqOpen];
      allowLower = true;
      for (let pass = 0; pass < 2; pass++) {
        if (pass) { out = out.slice(0, mark); [inPassage, sqOpen] = st0; allowLower = false; }
        wordCells(w, wi);
        const seg = out.slice(mark).replace(/^⠀/, '');
        if (!/[^A-Za-z]/.test(w) || hasUpper(seg) || !/[⠆⠢⠶⠦⠔⠴]/.test(seg)) break;
      }
    });
    function wordCells(w, wi) {
      if (wi) out += '⠀';
      if (pStart.has(wi)) { out += '⠠⠠⠠'; inPassage = true; }
      const ch = [...w];
      let num = false;
      for (let i = 0; i < ch.length; i++) {
        const c = ch[i];
        if (/[0-9]/.test(c)) { if (!num) out += '⠼'; num = true; out += EN_DIGIT[c]; continue; }
        // 数の中の小数点・位取り：あとが数字か英字なら数の続き（4.b ⠼⠙⠲⠰⠃、report3.doc。liblouis の UEB の試験データ）
        if (num && (c === '.' || c === ',') && /[0-9A-Za-z]/.test(ch[i + 1] || '')) { out += c === '.' ? '⠲' : '⠂'; continue; }
        // .7 ,7：数符のあとに小数点
        if (!num && (c === '.' || c === ',') && /[0-9]/.test(ch[i + 1] || '') && !/[0-9A-Za-z.]/.test(ch[i - 1] || '')) { out += '⠼' + (c === '.' ? '⠲' : '⠂'); num = true; continue; }
        // 上付きの数字（B² ⠠⠃⠰⠔⠼⠃）：上付き符号 ⠔ と数符。グレード２では前に１級記号符
        if (SUP[c]) { let d = ''; while (SUP[ch[i]]) d += SUP[ch[i++]]; i--; out += (g2 ? '⠰⠔' : '⠔') + '⠼' + [...d].map(x => EN_DIGIT[x]).join(''); num = false; continue; }
        if (isEnLetter(c)) {
          // 文字が続く部分をまとめて、大文字の書き方を決める
          let j = i; while (j < ch.length && isEnLetter(ch[j])) j++;
          const run = ch.slice(i, j);
          // 数字のすぐ後の英字（1st・4th・shopping4you）は縮約しない（liblouis の UEB の試験データ）
          if (g2 && !num && run.every(x => /[A-Za-z]/.test(x) || (x.normalize('NFD')[0].match(/[A-Za-z]/) && [...x.normalize('NFD').slice(1)].every(m => EN_MOD[m])) || EN_SPECIAL[x.toLowerCase()])) {
            // グレード２：語ごとに縮約（アクセント付きの文字は縮約にふくめない）
            let ext = null;
            const lowW = run.map((x, k) => {
              const lo = x.toLowerCase();
              if (/[a-z]/.test(lo)) return lo;
              ext = ext || {};
              if (EN_SPECIAL[lo]) { ext[k] = EN_SPECIAL[lo]; return '#'; }
              const d = lo.normalize('NFD'); ext[k] = [...d.slice(1)].map(m => EN_MOD[m]).join('') + EN_LETTER[d[0]];
              return '#';
            }).join('');
            const prev = ch[i - 1] || '', next = ch[j] || '';
            const after = ch.slice(j + 1).join('');
            const aposOk = /['’]/.test(next) ? (!/^[A-Za-z]/.test(after) || /^(s|d|ll|re|ve|t|m)(?![A-Za-z])/i.test(after)) : true;
            // スラッシュでつないだ語（this/that）は「単独」ではない（UEB 2.6）
            // 記号のあとがまた文字・数字のとき（B.C.・M.D.・p.7・idea(s)・friend(s)）は単独ではない（liblouis の UEB の試験データ）
            let pa = i; while (pa > 0 && /[(\[{“‘"]/.test(ch[pa - 1])) pa--;
            let na = j; while (na < ch.length && /[)\]}”’".,;:!?]/.test(ch[na])) na++;
            const edgeOk = (pa === 0 || /[-–—]/.test(ch[pa - 1])) && (na === ch.length || /[-–—]/.test(ch[na]) || (/['’]/.test(ch[na]) && na === j));
            const alone = (i === 0 || /[-–—(\[{“‘"]/.test(prev)) && (j === ch.length || /[-–—)\]}”’"'.,;:!?]/.test(next)) && aposOk && edgeOk;
            const bare = (i === 0 && j === ch.length && !(quoted && (wi === 0 || wi === words.length - 1))) || allowLower;
            const allUp = run.every(isUpperL), lead = isUpperL(run[0]) && run.slice(1).every(isLowerL);
            if (allUp || lead || run.every(isLowerL)) {
              let pre = '';
              if (!inPassage && allUp) pre = run.length >= 2 ? '⠠⠠' : '⠠';
              else if (!inPassage && lead) pre = '⠠';
              let cells = G2F.word(lowW, alone, bare, next + (ch[j + 1] || ''), ext);
              if (num && !pre && /^[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]/.test(cells)) cells = '⠰' + cells;
              if (pre && cells[0] === '⠰') { out += '⠰' + pre + cells.slice(1); } else out += pre + cells;
            } else {
              // 大文字と小文字がまじる語（McDonald・iPhone・SDGs）：大文字・小文字の部分ごとに
              for (let k = 0; k < run.length;) {
                const up = isUpperL(run[k]);
                let e = k; while (e < run.length && isUpperL(run[e]) === up) e++;
                if (up && !inPassage) out += e - k >= 2 ? '⠠⠠' : '⠠';
                out += G2F.body(lowW.slice(k, e), k > 0, ext && Object.fromEntries(Object.entries(ext).filter(([q]) => q >= k && q < e).map(([q, v]) => [q - k, v])));
                if (up && !inPassage && e - k >= 2 && e < run.length) out += '⠠⠄';
                k = e;
              }
            }
            num = false; i = j - 1; continue;
          }
          for (let k = 0; k < run.length;) {
            const up = isUpperL(run[k]);
            let e = k; while (e < run.length && isUpperL(run[e]) === up) e++;
            // 小文字が続く大文字の続き（VTuber）は、一般の書き方では1字ずつ ⠠（点字の手本 68：3）。UEB では ⠠⠠ … ⠠⠄
            const sgl = !ueb && e - k >= 2 && e < run.length;
            if (up && !inPassage) {
              if (e - k >= 2 && !sgl) { out += '⠠⠠'; }
            }
            for (let m = k; m < e; m++) {
              const L = run[m];
              const low = L.toLowerCase();
              if (up && !inPassage && (e - k < 2 || sgl)) out += '⠠';
              const d = low.normalize('NFD');
              const base = d[0];
              if (num && m === 0 && /[a-j]/.test(base) && !up && d.length === 1) out += '⠰';
              num = false;
              if (!ueb && /[œæßø]/.test(low)) { out += ({ 'œ': '⠕⠑', 'æ': '⠁⠑', 'ß': '⠎⠎', 'ø': '⠈⠕' })[low]; continue; }
              if (!ueb && d.length > 1) { out += '⠈' + (EN_LETTER[base] || ''); continue; }
              if (EN_SPECIAL[low]) { out += (up && !inPassage && (e - k < 2 || sgl) && /^.⠘⠖/.test(EN_SPECIAL[low])) ? EN_SPECIAL[low].replace('⠘⠖', '⠠⠘⠖') : EN_SPECIAL[low]; continue; }
              for (const mk of d.slice(1)) out += EN_MOD[mk] || '';
              out += EN_LETTER[base] || '';
            }
            // 2文字以上の大文字のすぐ後に小文字が続くときは大文字終止符（UEB）
            if (up && !inPassage && e - k >= 2 && e < run.length && !sgl) out += '⠠⠄';
            k = e;
          }
          num = false;
          i = j - 1;
          continue;
        }
        num = false;
        if (c === '"') { out += ((i === 0 || /[(\[{“‘]/.test(ch[i - 1])) && i < ch.length - 1) ? '⠦' : '⠴'; continue; }
        if (c === '‘') { sqOpen++; out += '⠠⠦'; continue; }
        if (c === '’') {
          // 閉じのシングルコーテーション（開きがあり、すぐ後が文字でない）か、アポストロフィか
          if ((sqOpen > 0 && !isEnLetter(ch[i + 1] || '')) || (/[.,!?;:]/.test(ch[i - 1] || '') && !isEnLetter(ch[i + 1] || ''))) { sqOpen = Math.max(0, sqOpen - 1); out += '⠠⠴'; } else out += '⠄';
          continue;
        }
        out += EN_PUNCT[c] || '';
      }
      if (pEnd.has(wi)) { out += '⠠⠄'; inPassage = false; }
    }
    return out;
  }

  // 英語の点字（外国語引用符の中）→ 英文
  const EN_BACK = (() => {
    const m = {};
    for (const k in EN_PUNCT) if (!(EN_PUNCT[k] in m) && !/[‐‑–―“”‘…'ʼ−′″〃⅓⅔⅛⅜⅝⅞⅕⅖⅗⅘⅙⅚⅐⅑⅒]/.test(k) && !EN_SYM[k]) m[EN_PUNCT[k]] = k; // 書くときだけの記号は読み戻しに使わない
    m['⠠⠤'] = '—'; m['⠲⠲⠲'] = '...'; m['⠄'] = "'"; m['⠠⠦'] = '‘'; m['⠠⠴'] = '’';
    return m;
  })();
  const EN_MOD_BACK = { __proto__: null }; for (const k in EN_MOD) EN_MOD_BACK[EN_MOD[k]] = k;
  function englishFromBraille(cells, ueb = EN_UEB) {
    const L = { __proto__: null }, D = { __proto__: null };
    for (const k in EN_LETTER) L[EN_LETTER[k]] = k;
    for (const k in EN_DIGIT) D[EN_DIGIT[k]] = k;
    const c = [...cells];
    let out = '', passage = false, capWord = false, capNext = false, num = false, mod = '';
    const atWordStart = () => !out || /[ (\[{“‘"]$/.test(out);
    for (let i = 0; i < c.length; i++) {
      const x = c[i], two = x + (c[i + 1] || ''), three = two + (c[i + 2] || '');
      if (x === '⠀') { out += ' '; capWord = false; num = false; capNext = false; continue; }
      if (three === '⠠⠠⠠') { passage = true; i += 2; continue; }
      if (two === '⠠⠄') { passage = false; capWord = false; i++; continue; }
      if (two === '⠠⠠') { capWord = true; num = false; i++; continue; }
      if (x === '⠠' && !['⠤', '⠦', '⠴'].includes(c[i + 1])) { capNext = true; num = false; continue; }
      if (x === '⠼') { num = true; continue; }
      if (x === '⠰') { num = false; continue; }
      if (num && D[x]) { out += D[x]; continue; }
      if (num && (x === '⠲' || x === '⠂') && D[c[i + 1]]) { out += x === '⠲' ? '.' : ','; continue; }
      if (!ueb && x === '⠈' && L[c[i + 1]] && (/\p{L}$/u.test(out) || L[c[i + 2]])) { // アクセント符（どのアクセントかは分からないので、よく使う形にする）
        mod = { a: '\u0300', e: '\u0301', i: '\u0308', o: '\u0308', u: '\u0308', c: '\u0327', n: '\u0303' }[L[c[i + 1]]] || ''; continue;
      }
      if (EN_MOD_BACK[two]) { mod = EN_MOD_BACK[two]; i++; continue; }
      if (two === '⠘⠖' && L[c[i + 2]]) { // 合字
        const prev = out.slice(-1), nx = L[c[i + 2]];
        const lig = { oe: 'œ', ae: 'æ' }[prev.toLowerCase() + nx];
        if (lig) { out = out.slice(0, -1) + (isUpperL(prev) ? lig.toUpperCase() : lig); i += 2; continue; }
      }
      if (L[x]) {
        num = false;
        let ch = L[x] + mod; mod = '';
        ch = ch.normalize('NFC');
        out += (passage || capWord || capNext) ? ch.toUpperCase() : ch;
        capNext = false; continue;
      }
      // 記号（長いものから）
      num = false;
      if (EN_BACK[three]) { out += EN_BACK[three]; i += 2; capWord = false; continue; }
      if (EN_BACK[two]) { out += EN_BACK[two]; i++; capWord = false; continue; }
      if (x === '⠶') { const open = (out.match(/\(/g) || []).length <= (out.match(/\)/g) || []).length; out += open ? '(' : ')'; capWord = false; continue; } // 日本語のカッコ（LEGO(R)）
      if (x === '⠦') {
        // 開きのダブルコーテーション（すぐ後に語が続き、前が文字・数字でない）か疑問符か
        const nx = c[i + 1];
        const opens = nx && !['⠀', '⠴', '⠦', '⠲', '⠂', '⠖', '⠆', '⠒'].includes(nx) && !/[\p{L}0-9]$/u.test(out);
        out += opens || atWordStart() && nx && nx !== '⠀' ? '“' : '?'; capWord = false; continue;
      }
      if (x === '⠴') { out += /^$| $/.test(out) && (!c[i + 1] || c[i + 1] === '⠀') ? '〓' : '”'; capWord = false; continue; } // 前後があいた ⠴ は縮約の was（グレード２で読む）
      if (EN_BACK[x]) { out += EN_BACK[x]; capWord = false; continue; }
      out += '〓';
    }
    return out;
  }

  // ---------- 数式（数学点字）：文部科学省「点字学習指導の手引」（令和5年）の書き方 ----------
  // ・数式は前後を続けて書く（記号の前後をあけない）。数字で始まらない式の頭には数式指示符 ⠰
  // ・＋ ⠢、－ ⠔、× ⠡、÷ ⠌⠌、＝ ⠒⠒、＜ ⠔⠔、＞ ⠢⠢、小カッコ ⠦ … ⠴、小数点 ⠂
  // ・文字（x, a など）は外字符なしで書き、数字のすぐ後の a〜j の前だけ ⠰。大文字は ⠠
  // ・分数は ⠷ 分子 ⠌ 分母 ⠾（帯分数は整数のすぐ後に続ける）、根号 √ は ⠜（中が2つ以上の要素ならカッコで囲む）
  // ・2乗 ⠣、3乗 ⠩、ほかの累乗は ⠘＋要素、右下の1桁の添え字は ⠠＋下がり数字、それ以外の添え字は ⠰＋要素
  const VULGAR = { __proto__: null, '½': [1, 2], '⅓': [1, 3], '⅔': [2, 3], '¼': [1, 4], '¾': [3, 4], '⅕': [1, 5], '⅖': [2, 5], '⅗': [3, 5], '⅘': [4, 5],
    '⅙': [1, 6], '⅚': [5, 6], '⅛': [1, 8], '⅜': [3, 8], '⅝': [5, 8], '⅞': [7, 8], '⅐': [1, 7], '⅑': [1, 9], '⅒': [1, 10] };
  const SUP = { __proto__: null, '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };
  const SUB = { __proto__: null, '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9' };
  const LOW_DIGIT = { __proto__: null, '1': '⠂', '2': '⠆', '3': '⠒', '4': '⠲', '5': '⠢', '6': '⠖', '7': '⠶', '8': '⠦', '9': '⠔', '0': '⠴' };
  const MATH_OP = { __proto__: null, '+': '⠢', '＋': '⠢', '-': '⠔', '−': '⠔', '–': '⠔', '－': '⠔', '×': '⠡', '÷': '⠌⠌', '=': '⠒⠒', '＝': '⠒⠒',
    '<': '⠔⠔', '＜': '⠔⠔', '>': '⠢⠢', '＞': '⠢⠢',
    // ± は「＋の下に－」の1つの記号（文部科学省 中学部点字教科書編集資料）なので ⠢⠔。
    // ≦ ⠖⠖・≧ ⠲⠲・≠ ⠨⠒・≒ ⠐⠒（点字数学記号解説の表、数学の点字書：⠖⠖ 331・⠲⠲ 129・⠨⠒ 322・⠐⠒ 14、⠔⠔⠒⠒ の形 0）
    '±': '⠢⠔', '∓': '⠔⠢', '≦': '⠖⠖', '≤': '⠖⠖', '≧': '⠲⠲', '≥': '⠲⠲', '≠': '⠨⠒', '≒': '⠐⠒', '≈': '⠐⠒',
    '≡': '⠶⠶', // 合同 ≡ ⠶⠶（数学検定の点字：△ABD≡△ACD）
    // 集合の記号（サクセスの数学の点字書『集合への30講』：x∈M ⠰⠭⠖⠠⠍ 15、a∉M ⠰⠁⠨⠖⠠⠍、N⊂M ⠰⠠⠝⠖⠂⠠⠍、M∪N ⠰⠠⠍⠬⠠⠝ 20、M∩N ⠰⠠⠍⠩⠠⠝ 16）
    // 矢印（『微分積分30講』：lim の下の x→a ⠦⠭⠀⠒⠕⠀⠁⠴ 100 か所。前後を1マスあける）
    '∈': '⠖', '∉': '⠨⠖', '⊂': '⠖⠂', '∪': '⠬', '∩': '⠩', '→': '⠀⠒⠕⠀', ':': '⠐⠂',
    // 式の中に入った論理の ⇒ ⇔（LaTeX の \( p \Rightarrow q \)）は、数学の点字書と同じく前後をあけた矢印（⠀⠒⠒⠕⠀・⠀⠪⠒⠒⠕⠀）
    '⇒': '⠀⠒⠒⠕⠀', '⇔': '⠀⠪⠒⠒⠕⠀',
    // 全称・存在・ナブラ（筑波技術短期大学 テクノレポート No.4 の対照表 85 ∀ ⠨⠄・86 ∃ ⠨⠢・83 ∇ ⠨⠚。同じ表の Σ ⠨⠎・Π ⠨⠏ で点の位置を確かめた）
    '∀': '⠨⠄', '∃': '⠨⠢', '∇': '⠨⠚',
    // かけ算・内積の点 ·（『微分積分30講』：(x²·x)′ ⠦⠭⠘⠼⠃⠄⠭⠴⠤、(f·gh)′ ⠦⠋⠄⠛⠓⠴⠤。筑波技短テクノレポートの対照表も ⠄）
    '·': '⠄', '⋅': '⠄',
    '∘': '⠂', // 写像の合成 g∘f（『集合への30講』：⠰⠛⠂⠋⠦⠭⠴⠒⠒⠛⠦⠋⠦⠭⠴⠴）
    // 平行・垂直・⊃・⊇・同型（筑波技術短期大学テクノレポート No.4 の対照表 24 ∥ ⠰⠆・25 ⊥ ⠴⠄・29 ⊃ ⠐⠲・31 ⊇ ⠒⠲・35 ≃ ⠐⠤⠒。
    //   人の点訳の数学書でも l∥m ⠰⠇⠰⠆⠍（数学検定）・M⊃N ⠰⠠⠍⠐⠲⠠⠝（『集合への30講』）・≃ ⠐⠤⠒ 41 か所（『線形代数30講』）。
    //   ⇒ ⇔ は式に入れない：数学の点字書は「f′(p)>0 ⇒ (…)」を ⠰⠋⠤⠦⠏⠴⠢⠢⠼⠚⠀⠒⠒⠕⠀⠶⠰⠋…、「y=√x ⇔ x=y²」を ⠰⠽⠒⠒⠜⠭⠀⠪⠒⠒⠕⠀⠰⠭⠒⠒⠽⠘⠼⠃ と、矢印の両側を別の式として書く）
    //   ≅ ⠐⠤⠒⠒ も表と同じ（『線形代数30講』：𝕍≅𝕎 ⠰⠸⠠⠧⠐⠤⠒⠒⠸⠠⠺）。表は ∼ ⠐⠤・≃ ⠐⠤⠒・≅ ⠐⠤⠒⠒ と、∼ に線を足して組み立てる。
    //   ⊆ ⠖⠒・⊇ ⠒⠲・⊥ ⠴⠄ は表で確かめた（⊂ ⠖⠂・⊃ ⠐⠲ と同じ組み立て）
    //   相似 ∽ ⠠⠄（筑波技短テクノレポート No.8「日本数学点字記号の歴史的変遷」表6-1 の 1981年の記号 78。数学検定の点字：△OAP∽△OBQ ⠰⠬⠠⠠⠕⠁⠏⠠⠄⠬⠠⠠⠕⠃⠟）
    '∥': '⠰⠆', '⊥': '⠴⠄', '⊃': '⠐⠲', '⊇': '⠒⠲', '⊆': '⠖⠒', '≃': '⠐⠤⠒', '≅': '⠐⠤⠒⠒', '∽': '⠠⠄' };
  // ギリシャ文字：小文字は ⠈、大文字は ⠨ に続けて対応する英字（数学の点字書：α ⠈⠁・β ⠈⠃・θ ⠈⠹・π ⠈⠏・Δ ⠨⠙・Σ ⠨⠎）
  const GREEK_LETTER = { __proto__: null, 'α': '⠁', 'β': '⠃', 'γ': '⠛', 'δ': '⠙', 'ε': '⠑', 'ζ': '⠵', 'η': '⠱', 'θ': '⠹', 'ι': '⠊', 'κ': '⠅', 'λ': '⠇', 'μ': '⠍',
    'ν': '⠝', 'ξ': '⠭', 'ο': '⠕', 'π': '⠏', 'ρ': '⠗', 'σ': '⠎', 'ς': '⠎', 'τ': '⠞', 'υ': '⠥', 'φ': '⠋', 'ϕ': '⠋', 'χ': '⠯', 'ψ': '⠽', 'ω': '⠺' };
  const greekCells = c => { const lc = c.toLowerCase(); return GREEK_LETTER[lc] ? (c === lc ? '⠈' : '⠨') + GREEK_LETTER[lc] : null; };
  // 関数の名前（sin・log）は英字を続けて書き、あとの文字にも続ける（y=sinx ⠰⠽⠒⠒⠎⠊⠝⠭。数学の点字書）
  const MATH_FUNC_RE = /arcsin|arccos|arctan|sinh|cosh|tanh|sin|cos|tan|sec|csc|cot|log|ln|exp|lim|max|min|mod|det|dim|deg|gcd|lcm|sup|inf|arg|rank|ker|grad|div|rot|sgn|span|diag/g;
  // ---------- 化学式：化学式の指示符 ⠰⠠ から書き、元素記号に大文字符を付けず、右下の数は下がり数字、カッコは ⠣ ⠜（点字学習指導の手引 理科） ----------
  const ELEMENTS = new Set('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pt Au Hg Pb Bi Rn Ra U Pu'.split(' '));
  const CHEM_RE = /(?<![A-Za-z0-9\-₀-₉ₙₖᵣₘ])([0-9]*)((?:\(?(?:[A-Z][a-z]?[0-9₀-₉]*)+\)?[0-9₀-₉]*)+(?:[¹²³⁴-⁹]?[⁺⁻]+)?)(?![A-Za-z0-9])/g;
  const isChem = body => {
    const els = body.match(/[A-Z][a-z]?/g) || [];
    if (!els.length || !els.every(e => ELEMENTS.has(e))) return false;
    if (els.some((e, k) => k && e === els[k - 1]) && !/[₀-₉⁺⁻]/.test(body)) return false; // 同じ元素が続く F6F（飛行機の型番）は化学式にしない
    if (/^[A-GI-MO-Z]2[A-Z]$/.test(body)) return false; // V2H・B2C（〜 to 〜 の略）は化学式にしない（H2O・H2S・N2O は化学式）
    // 「NaCl水溶液」「HClを加える」「NaOH」：数のない式でも、2つ以上の元素記号で、2字の元素記号（Na・Cl）を含むものは化学式（手引の理科：化学式は化学式の点字で書く）
    if (els.length >= 2 && els.length <= 4 && els.some(e => e.length === 2) && /^(?:[A-Z][a-z]?)+$/.test(body) && !/^(HeLa|NaN|LiPo|BiCo|ScAn|InSb)$/.test(body) && !/^[A-Z]{2,}s$/.test(body)) return true; // PCs・ICs（英語の複数）は除く
    return /[₀-₉⁺⁻]/.test(body) || (els.length >= 2 && /[A-Za-z)][0-9]/.test(body)); // H₂O・CO2・H2SO4・Na⁺（A4・B5 は化学式にしない）
  };
  function chemBraille(raw) {
    // 示性式の中の二重結合 ＝（CH₂=CH₂）は点字価標記号 ⠐⠣（手引 第8章第4節 ⠰⠠⠉⠓⠆⠐⠣⠉⠓⠆）。
    // 前後をあけない ＝ で、反応式の →・＋ の区切りでないもの（2H₂+O₂=2H₂O の ＝ は反応の ＝）
    raw = String(raw);
    if (/[→⟶]/.test(raw) || !/[+＋]/.test(raw)) raw = raw.replace(/(?<=[A-Za-z₀-₉)])=(?=[A-Z(])/g, '\u2550');
    // 反応式：＋と→は前後を1マスあける。式の頭は ⠰⠠、係数があれば ⠼2⠠、2つめからの化学式は係数がなければそのまま（⠕⠆）
    const parts = String(raw).split(/[ 　]*([+＋]|→|⟶|=)[ 　]*/);
    if (parts.length > 1) return parts.map((p, k) => k % 2 ? (p === '→' || p === '⟶' ? '⠀⠒⠕⠀' : p === '=' ? '⠀⠒⠒⠀' : '⠀⠢⠀') : chemBraille1(p, k === 0)).join('');
    return chemBraille1(raw, true);
  }
  function chemBraille1(raw, first) {
    // 日本語の物質名（水素＋酸素→水）：言葉を囲むカッコ ⠶…⠶（手引 第8章第4節 ⠰⠶すいそ⠶⠀⠢⠀⠶さんそ⠶⠀⠒⠕⠀⠶みず⠶）
    const wm = /^[（(]([^（）()]+)[）)]$/.exec(String(raw).trim());
    if (wm) return (first ? SIGN.FOREIGN : '') + '⠶' + kanaToBraille(wm[1]).cells + '⠶';
    const m = /^([0-9]*)(.*)$/.exec(raw);
    let out = m[1] ? numCells(m[1]) + SIGN.CAP : first ? SIGN.FOREIGN + SIGN.CAP : ''; // 係数のあとは ⠠ から（2H₂O → ⠼⠃⠠⠓⠆⠕）
    // イオンの価数（右上の ＋・－）は ⠄ のあとに ⠢・⠔ を価数の数だけ（Ca²⁺ → ⠉⠁⠄⠢⠢）
    const ion = /([¹²³⁴-⁹]?)([⁺⁻]+)$/.exec(m[2]);
    if (ion) {
      const n = ion[1] ? +SUP[ion[1]] : ion[2].length, sign = ion[2][0] === '⁺' ? '⠢' : '⠔';
      return chemBraille1(raw.slice(0, raw.length - ion[0].length), first) + '⠄' + (n <= 3 ? sign.repeat(n) : numCells(n) + sign);
    }
    for (const ch of m[2]) {
      if (/[A-Za-z]/.test(ch)) out += LETTER[ch.toLowerCase()];
      else if (SUB[ch] !== undefined) out += LOW_DIGIT[SUB[ch]];
      else if (isDigit(ch)) out += LOW_DIGIT[ch];
      else if (ch === '(') out += '⠣';
      else if (ch === ')') out += '⠜';
      else if (ch === '\u2550') out += '⠐⠣';
    }
    return out;
  }
  const numCells = n => SIGN.NUM + Array.from(String(n)).map(d => d === '.' ? '⠂' : DIGIT[d]).join('');
  // 上付き・下付きの英字や符号は ^ と _ の形にしてから読む（xⁿ → x^n、x⁻¹ → x^(-1)、aₙ → a_n）
  const SUPX = { __proto__: null, 'ⁿ': 'n', 'ⁱ': 'i', '⁺': '+', '⁻': '-', '⁼': '=', '⁽': '(', '⁾': ')', 'ˣ': 'x', 'ʸ': 'y', 'ᵏ': 'k', 'ᵐ': 'm', 'ᵀ': 'T', 'ᵗ': 't' }; // 転置 Aᵀ・ᵗA（『線形代数30講』：det(ᵗA) ⠰⠙⠑⠞⠦⠘⠞⠠⠁⠴）
  const SUBX = { __proto__: null, 'ₐ': 'a', 'ₑ': 'e', 'ₒ': 'o', 'ₓ': 'x', 'ₕ': 'h', 'ₖ': 'k', 'ₗ': 'l', 'ₘ': 'm', 'ₙ': 'n', 'ₚ': 'p', 'ₛ': 's', 'ₜ': 't', 'ᵢ': 'i', 'ⱼ': 'j', 'ᵣ': 'r', 'ᵤ': 'u', 'ᵥ': 'v', '₊': '+', '₋': '-', '₌': '=', '₍': '(', '₎': ')' };
  const SUPX_RE = /[ⁿⁱ⁺⁻⁼⁽⁾⁰¹²³⁴-⁹ˣʸᵏᵐᵀᵗ]*[ⁿⁱ⁺⁻⁼⁽⁾ˣʸᵏᵐᵀᵗ][ⁿⁱ⁺⁻⁼⁽⁾⁰¹²³⁴-⁹ˣʸᵏᵐᵀᵗ]*/g, SUBX_RE = /[ₐₑₒₓₕₖₗₘₙₚₛₜᵢⱼᵣᵤᵥ₊₋₌₍₎₀-₉]*[ₐₑₒₓₕₖₗₘₙₚₛₜᵢⱼᵣᵤᵥ₊₋₌₍₎][ₐₑₒₓₕₖₗₘₙₚₛₜᵢⱼᵣᵤᵥ₊₋₌₍₎₀-₉]*/g;
  // 左肩の数（質量数 ¹⁴C・²³⁵U）は、左肩の t（ᵗA ⠘⠞⠠⠁。『線形代数30講』）と同じく ⠘＋数 を文字の前に書く（印 \ue0ec 数 \ue0ea）
  const SUP_LET = { __proto__: null, a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', f: 'ᶠ', g: 'ᵍ', h: 'ʰ', i: 'ⁱ', j: 'ʲ', k: 'ᵏ', l: 'ˡ', m: 'ᵐ', n: 'ⁿ', o: 'ᵒ', p: 'ᵖ', r: 'ʳ', s: 'ˢ', t: 'ᵗ', u: 'ᵘ', v: 'ᵛ', w: 'ʷ', x: 'ˣ', y: 'ʸ', z: 'ᶻ', '+': '⁺', '-': '⁻', '(': '⁽', ')': '⁾' };
  const SUP_LET_REV = Object.fromEntries(Object.entries(SUP_LET).map(([a, b]) => [b, a]));
  // 累乗根の左肩の指数（ⁿ√x・³√8・∫⁴√x dx・lim ⁿ√n）：√ のすぐ前の上付きの字は、前に底になる字がない（または ∫・lim のあと）とき指数の印 \ue0fb … \ue0fc
  // （数学の点字書の書き方：ⁿ√x ⠝⠻⠭（『微分積分30講』）、∫⁴√x dx ⠮⠼⠙⠻⠭⠙⠭、x=³√… ⠼⠉⠻（『複素数30講』））
  const rootIdx = t => /√/.test(t) ? t.replace(/([⁰¹²³⁴-⁹ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ⁺⁻⁽⁾]+)(?=√)/g, (m, d, off, str) => {
    const pre = str.slice(0, off);
    if (/[0-9A-Za-zα-ωΑ-Ω)\]}′'!]$/.test(pre) && !/(?:lim|sup|inf|max|min|sin|cos|tan|log|ln|exp)\u0304?$/.test(pre)) return m;
    return '\ue0fb' + Array.from(d).map(c => SUP_LET_REV[c] || String('⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c))).join('') + '\ue0fc';
  }) : t;
  const supSubToCaret = t0 => rootIdx(t0).replace(/(?<![0-9A-Za-z)\]}⁰¹²³⁴-⁹])([⁰¹²³⁴-⁹]+)(?=[A-Z])/g, (m, d) => '\ue0ec' + Array.from(d).map(c => SUP[c]).join('') + '\ue0ea').replace(/ᵗ(?=[A-Z])/g, '\ue0fa').replace(SUPX_RE, m => { const x = Array.from(m).map(c => SUPX[c] || SUP[c]).join(''); return '^' + (Array.from(x).length > 1 ? '(' + x + ')' : x); })
    .replace(SUBX_RE, m => { const x = Array.from(m).map(c => SUBX[c] || SUB[c]).join(''); return '_' + (Array.from(x).length > 1 ? '(' + x + ')' : x); });
  // 組み立て単位（m/s²・kg·m/s²・J/(mol·K)・s⁻¹）：外字符のあとに単位記号を続け、/ は ⠌、· は ⠄、² ⠣・³ ⠩（文部科学省の手引 第8章 外ｍ／ｓ・外ｍく）
  // （μ・Ω を含む単位は マイクロ・オーム と読みで書く（点字データの書き方）ので、ここには入れない）
  const UNIT_ATOM = '(?:[kMGmnpcdh]?(?:mol|cal|Pa|Hz|Wb|Bq|Gy|Sv|eV|lx|cd|m|g|s|N|J|W|V|A|K|L|T|F|C)|min|h|t)';
  const UNIT_POW = '(?:[²³]|⁻[¹²³])?';
  const UNIT_TERM = UNIT_ATOM + UNIT_POW;
  const UNIT_EXPR = UNIT_TERM + '(?:[·⋅/](?:\\(' + UNIT_TERM + '(?:[·⋅]' + UNIT_TERM + ')*\\)|' + UNIT_TERM + '))*';
  const UNIT_FULL_RE = new RegExp('^(?=[^/·⋅²³⁻]*[/·⋅²³⁻])' + UNIT_EXPR + '$');
  // 「9.8 m/s²」の 9.8 は見出しの番号でなく量（数のあとが単位）
  const UNIT_AFTER_RE = new RegExp('^(?:' + UNIT_EXPR + ')(?![A-Za-z0-9])');
  const UNIT_ANY_RE = new RegExp('^(?:' + UNIT_EXPR + '|kcal|kWh|ppm|dB|mL|dL|kL|ml|dl|kl|l|ℓ|atm|[kMGmμ]?Ω|℃|°)$');
  const SIMPLE_UNIT_RE = /^(?:km|kg|cm|mm|mg|ml|mL|dL|kL|kW|kWh|MW|Wh|Hz|kHz|MHz|GHz|kcal|cal|mol|hPa|kPa|MPa|Pa|dB|kJ|kN|mA|mV|kV|nm|ppm|mSv|Bq|eV|keV|MeV|m|g|s|N|J|W|V|A|K|L)$/;
  // 点字の単位（⠠⠚⠌⠦⠍⠕⠇⠄⠠⠅⠴）を字にする（読めなければ null）
  function unitFromCells(cells) {
    const B = Array.from(cells); let txt = '';
    for (let k = 0; k < B.length; k++) {
      const b = B[k];
      if (b === '⠘') { const d = { '⠁': '¹', '⠃': '²', '⠉': '³' }[B[k + 4]]; if (!d) return null; txt += '⁻' + d; k += 5; }
      else if (b === '⠠') { const L = REV_LETTER[B[k + 1]]; if (!L) return null; txt += L.toUpperCase(); k++; }
      else if (b === '⠨' && B[k + 1] === '⠺') { txt += 'Ω'; k++; }
      else if (b === '⠙' && B[k + 1] === '⠠' && B[k + 2] === '⠉' && k + 3 === B.length) { txt += '℃'; k += 2; } // ℃ 外ｄ大ｃ
      else if (b === '⠈' && B[k + 1] === '⠍') { txt += 'μ'; k++; }
      else if (b === '⠌') txt += '/'; else if (b === '⠄') txt += '·'; else if (b === '⠣') txt += '²'; else if (b === '⠩') txt += '³';
      else if (b === '⠦') txt += '('; else if (b === '⠴') txt += ')';
      else if (REV_LETTER[b]) txt += REV_LETTER[b]; else return null;
    }
    return txt;
  }
  function unitBraille(u) {
    if (/^[ァ-ヺー]+$/.test(u)) return kanaToBraille(u).cells; // 仮名の単位（1カップ ⠼⠁⠡⠂⠠⠭）
    let out = SIGN.FOREIGN;
    const A = Array.from(u);
    for (let k = 0; k < A.length; k++) {
      const c = A[k];
      if (c === '/') out += '⠌';
      else if (c === '·' || c === '⋅') out += '⠄';
      else if (c === '²') out += '⠣';
      else if (c === '³') out += '⠩';
      // s⁻¹：負の指数は「－１」が複数の要素なのでブロックカッコで囲む（文部科学省の手引 第8章 算数・数学）
      else if (c === '⁻') { const d = { '¹': '⠁', '²': '⠃', '³': '⠉' }[A[k + 1]] || '⠁'; out += '⠘⠦⠔⠼' + d + '⠴'; k++; }
      else if (c === '(') out += '⠦';
      else if (c === ')') out += '⠴';
      else if (c === 'Ω' || c === 'Ω') out += '⠨⠺'; // オーム（手引 第8章第4節：30Ω ⠼⠉⠚⠰⠨⠺）
      else if (c === 'μ' || c === 'µ') out += '⠈⠍';
      else if (c === '℃') out += '⠙⠠⠉'; // ℃ 外ｄ大ｃ（手引 第8章第4節）
      else if (/[A-Z]/.test(c)) out += SIGN.CAP + LETTER[c.toLowerCase()];
      else if (LETTER[c]) out += LETTER[c];
    }
    return out;
  }
  function mathBraille(raw) {
    if (String(raw).startsWith('\ue0f0')) return chemBraille(String(raw).slice(1));
    if (String(raw).startsWith('\ue0ef')) return unitBraille(String(raw).slice(1));
    if (UNIT_FULL_RE.test(String(raw))) return unitBraille(String(raw));
    const matCtx = String(raw).startsWith('\ue0f5'); if (matCtx) raw = String(raw).slice(1);
    // 上付きと下付きの数字の分数（¹¹⁄₁₃。帯分数 2¹¹⁄₁₃）は分数の文字と同じに書く（数学検定の点字：⠼⠃⠷⠼⠁⠁⠌⠼⠁⠉⠾）
    raw = String(raw).replace(/([⁰¹²³⁴-⁹]+)⁄([₀-₉]+)/g, (m, a, b) => '\ue0f1' + Array.from(a).map(c => SUP[c]).join('') + ',' + Array.from(b).map(c => SUB[c]).join('') + '\ue0f2');
    // ことばの式のカッコの中の仮名（（テイヘン）・（1ペン））と、全角カッコの単位（8（km）・（cm²））は第1カッコ ⠶…⠶（数学検定の点字 ⠼⠓⠶⠰⠅⠍⠶）
    // 空欄の番号「MA=（1）□」は第1カッコ ⠶⠼⠁⠶⠸⠭⠭⠇（数学検定の点字）
    raw = String(raw).replace(/[（(]([0-9０-９]{1,3})[）)](?=□)/g, '\ue0f3$1\ue0f4');
    raw = String(raw).replace(/（([^（）⟮⟯]*[ァ-ヺ][^（）⟮⟯]*|⟮[^⟯]*⟯|km|cm|mm|m|kg|mg|g|L|mL|dL|ha|km²|cm²|m²|cm³|m³)）/g, (m, x) => '\ue0f3' + x.replace(/[⟮⟯]/g, '').replace(/ (?=[A-Za-zΩΩμ℃%]{1,4}$)/, '\ue0eb') + '\ue0f4');
    // 組合せ・順列の数 ₅C₃・nCr・ₙPᵣ は C(5, 3)・P(n, r) と書く（サクセスの点字書：記号 ₙCₖ を ⠰⠠⠉⠦⠝⠂⠀⠅⠴）
    const SUBN = { __proto__: null, '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', 'ₙ': 'n', 'ₖ': 'k', 'ᵣ': 'r', 'ₘ': 'm' };
    raw = String(raw).replace(/(?<![A-Za-z0-9])([₀-₉ₙₖᵣₘ]+)([CPH])([₀-₉ₙₖᵣₘ]+)/g, (m, a, k, b) => k + '(' + Array.from(a).map(c => SUBN[c]).join('') + ', ' + Array.from(b).map(c => SUBN[c]).join('') + ')')
      .replace(/(?<![A-Za-z0-9.])([0-9]+|[nmk])([CP])([0-9]+|[rk])(?![A-Za-z0-9])/g, '$2($1, $3)');
    // 上の横線・波線・ハット・点の付いた字（Ā・ã・ŷ・ẋ・ᾱ）は字＋記号に分ける（点字は字のあとに ⠈⠉・⠈⠒・⠈⠓・⠈⠄）
    // 床関数 ⌊x⌋ はガウス記号 [x] と同じもの（高校の数学の書き方）。点字の数式の大カッコで書く（⠠⠷ … ⠾⠄）
    raw = String(raw).replace(/⌊/g, '[').replace(/⌋/g, ']');
    raw = supSubToCaret(String(raw)).replace(/[À-ɏḀ-ỿᾱ]/g, c => { const d = c.normalize('NFD'); return /^[A-Za-zα][\u0302\u0303\u0304\u0307]$/.test(d) || /^[xyzrsθ]\u0308$/.test(d) ? d : c; }); // 上の横線の付いた字 ā → a＋横線
    raw = raw.replace(/∬/g, '∫∫').replace(/∭/g, '∫∫∫'); // 二重積分・三重積分は積分の記号 ⠮ を重ねる
    // 文字の前に書いた矢印（→a・|→b|・→AB）はベクトル（極限の x→0・写像の A→B のように前に文字や数がある → は矢印のまま）
    raw = raw.replace(/(^|[ 　|(（,，=＝+＋\-−])→([A-Za-z]{1,2})(?![A-Za-z0-9(₀-₉])/g, '$1$2\u20d7');
    // ( のあと、同じ深さで , をはさみ ] で閉じるもの（半開区間 (0, 1]）
    const halfOpenAt = k => { const A = Array.from(raw); let d = 0, comma = false; for (let j = k + 1; j < A.length && j < k + 60; j++) { const ch = A[j]; if ('([{'.includes(ch)) d++; else if (ch === ')' || ch === '}') { if (d === 0) return false; d--; } else if (ch === ']') { if (d === 0) return comma; d--; } else if (ch === ',' && d === 0) comma = true; } return false; };
    // 位取りの「,」（1,000）は区切りの「,」（(1, 2)）と分ける。「...」は「…」。^{n+1}・_{k=1} の中カッコはまとまりのカッコ
    raw = String(raw).replace(/(?<=\d),(?=\d{3}(?!\d))/g, '\ue0f7').replace(/\.{3}/g, '…')
      .replace(/([\^_])\{([^{},]*)\}/g, (m, op, x) => op + (Array.from(x.replace(/[ 　]/g, '')).length > 1 ? '(' + x + ')' : x)) // 「,」の入った {1, 2} は集合
      .replace(/(?<![A-Za-z])mod(?![A-Za-z])/g, '\ue0f8')
      .replace(/[ 　]+\/[ 　]+/g, '\ue0fa') // 前後をあけた「 / 」（sin θ / cos θ）は、両側の項全体の分数
      // 項と項のあいだの空白（1/2 x・sin x）は、分数の分母・分子のまとまりの切れ目
      .replace(/(?<=[0-9A-Za-zα-ωΑ-Ω)²³′!½¼¾⅐-⅞])[ 　]+(?=[0-9A-Za-zα-ωΑ-Ω(√½¼¾⅐-⅞])/g, '\ue0f9');
    const s = Array.from(String(raw).replace(/[ 　]/g, '').replace(/（/g, '(').replace(/）/g, ')').replace(/⁄/g, '/'));
    let i = 0, last = '', fnEl = false, bigEl = false, unitEl = false; // bigEl：lim・∑・∏・∫（あとの「 / 」の分子に入れない）、unitEl：式の中の単位
    // 文字の積（V=RI）のある式と、極限・矢印・関数のある解析の式（|XY − AB|、XY → AB）は大文字を1字ずつ ⠠（『解析入門30講』：⠠⠭⠠⠽）
    const capVars = matCtx || /(?<![A-Z△∠])[A-Z](?![A-Z])/.test(s.join('').replace(MATH_FUNC_RE, '')) || /→|lim|∫|∑|Σ|[a-z]\(/.test(s.join(''));
    const vul = c => '⠷' + numCells(VULGAR[c][0]) + '⠌' + numCells(VULGAR[c][1]) + '⠾';
    const supFrac = () => { // \ue0f1 分子 , 分母 \ue0f2
      i++; let a = ''; while (i < s.length && s[i] !== ',') a += s[i++]; i++;
      let b = ''; while (i < s.length && s[i] !== '\ue0f2') b += s[i++]; i++;
      return '⠷' + numCells(a) + '⠌' + numCells(b) + '⠾';
    };
    // カッコの中が1要素（分数1つ・数1つ・文字1つ）ならカッコを外す
    const oneEl = x => {
      const m = /^⠦(.*)⠴$/.exec(x); if (!m) return x;
      const inner = m[1];
      let d = 0; const A = Array.from(inner);
      if (A[0] === '⠷') { for (let k = 0; k < A.length; k++) { if (A[k] === '⠷') d++; else if (A[k] === '⠾') { d--; if (d === 0) return k === A.length - 1 ? inner : x; } } return x; }
      if (/^⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠂⠄]+$/.test(inner) || /^(?:⠠|[⠈⠨])?[⠁-⠿]$/.test(inner)) return inner;
      // ((n)) → (n)：f⁽ⁿ⁾ のカッコは墨字のカッコ（⠋⠘⠦⠝⠴）。f⁽ⁿ⁻¹⁾ は ⠋⠘⠦⠦⠝⠔⠼⠁⠴⠴ のまま（累乗 f^(n−1) ⠋⠘⠦⠝⠔⠼⠁⠴ と分ける。『微分積分30講』）
      if (A[0] === '⠦' && /^⠦(?:⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠂⠄]+|(?:⠠|[⠈⠨])?[⠁-⠿])⠴$/.test(inner)) return inner;
      if (/^⠜(?:⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠂⠄]+|(?:⠠|[⠈⠨])?[⠁-⠵⠹⠺⠽⠿])$/.test(inner)) return inner; // a^√2 ⠁⠘⠜⠼⠃（『微分積分30講』）
      if (/^⠶[^⠶]+⠶$/.test(inner)) return inner; // ことばの式のカッコも1要素（θ^(弧度) ⠈⠹⠘⠶⠪⠐⠞⠶。『複素数30講』）
      return x;
    };
    function post(e) { // 累乗・添え字
      for (;;) {
        const c = s[i];
        if (c === '°' && last === 'num') { e += SIGN.FOREIGN + LETTER.d; i++; last = 'let'; continue; } // 式の中の角度 30° は 30d（数学検定の点字：∠CAB=30° ⠒⠒⠼⠉⠚⠰⠙）
        // 添え字・累乗の数のすぐあとの a〜j は数の続きと読まれないよう外字符 ⠰ を付ける（『微分積分30講』：x²dx ⠭⠘⠼⠃⠰⠙⠭、x²eˣ ⠭⠘⠼⠃⠰⠑⠘⠭）
        // ⠣・⠩・下がり数字は数字の点ではないので、そのあとは付けない
        // （10²³ のように上付きの数字が2つ以上続くときは1つの数 ⠘⠼⠃⠉。⠣⠩ と書くと (10²)³ になる）
        if (c === '²' && !MATH_FULL && !SUP[s[i + 1]]) { e += '⠣'; i++; last = 'let'; continue; }
        if (c === '³' && !MATH_FULL && !SUP[s[i + 1]]) { e += '⠩'; i++; last = 'let'; continue; }
        if (SUP[c]) { let d = ''; while (SUP[s[i]]) d += SUP[s[i++]]; e += '⠘' + numCells(d); last = 'num'; continue; }
        if (SUB[c]) { let d = ''; while (SUB[s[i]]) d += SUB[s[i++]]; const sh = d.length === 1 && !MATH_FULL; e += sh ? SIGN.CAP + LOW_DIGIT[d] : SIGN.FOREIGN + numCells(d); last = sh ? 'let' : 'num'; continue; }
        // 添え字・根号は直後の1要素。分数1つ・数1つ・文字1つをカッコで囲んだもの（x^(3/2)）はカッコを書かない（手引：分数は1要素。『微分積分30講』 x^(3/2) ⠭⠘⠷⠼⠉⠌⠼⠃⠾）
        if (c === '^') {
          i++;
          // x^2 は ⠘⠼⠃ のまま（² と書いたときだけ手引の短い形 ⠣。点字の ⠘⠼⠃ を読み戻した形もこれ）
          last = ''; e += '⠘' + oneEl(element() || ''); continue;
        }
        // a_1（_ のあとの1桁の数字）は ₁ と同じ手引の略記 ⠠⠂
        if (c === '_' && isDigit(s[i + 1] || '') && !isDigit(s[i + 2] || '') && s[i + 2] !== '.' && !MATH_FULL) { e += SIGN.CAP + LOW_DIGIT[s[i + 1]]; i += 2; last = 'let'; continue; }
        if (c === '_') { i++; last = ''; e += SIGN.FOREIGN + oneEl(element() || ''); continue; }
        // ダッシュ f′(x) ⠋⠤⠦⠭⠴・f″ ⠋⠤⠤（『微分積分30講』 39：18）、階乗 n! ⠝⠰⠖・5! ⠼⠑⠰⠖（数学の点字書 17 か所）
        if (c === '′' || c === "'") { e += '⠤'; i++; last = 'let'; continue; }
        if (c === '″') { e += '⠤⠤'; i++; last = 'let'; continue; }
        // 文字の上の記号（筑波技短テクノレポート No.8 の表 6-1・6-3、1981年の記号。2000年の改訂でも変わっていない）：
        //   上の横線 x̄ ⠈⠉（『複素数30講』の共役 ᾱ ⠈⠁⠈⠉ 14 か所、『集合への30講』の二重の横線 m̿ ⠍⠈⠉⠈⠉）、上の波線 x̃ ⠈⠒（数学書の M̃・Φ̃・D̃ 160 か所）、
        //   上の点 ẋ ⠈⠄、ハット x̂ ⠈⠓
        if (c === '\u0304' || c === '\u0305') { e += '⠈⠉'; i++; last = 'let'; continue; }
        if (c === '\u0303') { e += '⠈⠒'; i++; last = 'let'; continue; }
        if (c === '\u0307') { e += '⠈⠄'; i++; last = 'let'; continue; }
        if (c === '\u0308') { e += '⠈⠄⠈⠄'; i++; last = 'let'; continue; } // 2つの点 ẍ（上の点を2つ。二重の横線 m̿ ⠈⠉⠈⠉ と同じ組み立て）
        if (c === '\u0302') { e += '⠈⠓'; i++; last = 'let'; continue; }
        if (c === '\u20d7') { e += '⠈⠒⠕'; i++; last = 'let'; continue; } // ベクトルの矢印 a⃗・AB⃗ は文字のあとに ⠈⠒⠕（『複素数30講』：ベクトル AB→ ⠰⠠⠠⠁⠃⠈⠒⠕）
        if (c === '!') { e += '⠰⠖'; i++; last = 'let'; continue; }
        return e;
      }
    }
    function element() {
      const c = s[i];
      if (c === undefined) return null;
      // 左肩の t（転置行列 ᵗA）は ⠘⠞ を文字の前に（『線形代数30講』：det(ᵗA) ⠰⠙⠑⠞⠦⠘⠞⠠⠁⠴）
      if (c === '\ue0fa') { i++; last = ''; const r = element(); return '⠘⠞' + (r || ''); }
      if (c === '□') { i++; last = 'let'; return '⠸⠭⠭⠇'; } // 空欄記号（点字教科書編集資料 算数：□＋3＝5 ⠰⠸⠭⠭⠇⠢⠼⠉⠒⠒⠼⠑）
      if (c === '\ue0ec') { i++; let d = ''; while (i < s.length && s[i] !== '\ue0ea') d += s[i++]; i++; last = ''; const r = element(); return '⠘' + numCells(d) + (r || ''); } // 左肩の数 ¹⁴C ⠘⠼⠁⠙⠠⠉
      if (isDigit(c)) {
        let d = '';
        while (i < s.length && (isDigit(s[i]) || (s[i] === '.' && isDigit(s[i + 1] || '')) || s[i] === '\ue0f7')) d += s[i++];
        let e = numCells(d.replace(/\ue0f7/g, ''));
        if (d.includes('\ue0f7')) e = SIGN.NUM + Array.from(d).map(x => x === '.' ? '⠂' : x === '\ue0f7' ? '⠄' : DIGIT[x]).join(''); // 位取りの点 1,000 ⠼⠁⠄⠚⠚⠚
        // 帯分数 3½。分数囲み ⠾ のあとの a〜j には外字符を付けない（⅔ab² → ⠷⠼⠃⠌⠼⠉⠾⠁⠃⠣。数学検定の点字）
        if (VULGAR[s[i]]) { e += vul(s[i++]); last = 'let'; return post(e); }
        if (s[i] === '\ue0f1') { e += supFrac(); last = 'let'; return post(e); }
        last = 'num'; return post(e);
      }
      if (VULGAR[c]) { i++; last = 'let'; return post(vul(c)); }
      if (c === '\ue0f1') { const e = supFrac(); last = 'let'; return post(e); }
      if (c === '\ue0f3') { // ことばの式の日本語・単位（第1カッコ ⠶…⠶ の中に仮名・単位）
        i++; let k = ''; while (i < s.length && s[i] !== '\ue0f4') k += s[i++]; i++;
        last = '';
        // 語のあとの単位（電圧［V］→ ⠶でんあつ⠀⠰⠠⠧⠶：手引 第8章第4節）は1マスあけて外字符＋単位記号
        if (k.includes('\ue0eb')) { const [kw, ku] = k.split('\ue0eb'); return '⠶' + kanaToBraille(kw).cells + '⠀' + unitBraille(ku) + '⠶'; }
        const inner = /[ァ-ヺ]/.test(k) ? kanaToBraille(k).cells : /^[A-Za-z]+[²³]?$/.test(k) ? SIGN.FOREIGN + Array.from(k).map(x => x === '²' ? '⠣' : x === '³' ? '⠩' : (x !== x.toLowerCase() ? SIGN.CAP : '') + LETTER[x.toLowerCase()]).join('') : kanaToBraille(k).cells;
        return '⠶' + inner + '⠶';
      }
      // 大文字が2字以上続くとき（図形の点の名前 AB・BC など）は二重大文字符 ⠠⠠（数学検定の点字：BC=4 ⠰⠠⠠⠃⠉⠒⠒⠼⠙。⠠⠠ 440：1字ずつ ⠠ 2）。
      // 1字の大文字の項がある式（V=RI、A²+AB=D²）は文字の積なので1字ずつ ⠠（文部科学省の手引：V=RI ⠰⠠⠧⠒⠒⠠⠗⠠⠊）
      // （2点の名前のベクトル OP⃗ は、文字の積の式でも ⠠⠠⠕⠏⠈⠒⠕。『線形代数30講』の点字）
      if (/[A-Z]/.test(c) && /[A-Z]/.test(s[i + 1] || '') && (!capVars || (() => { let j = i; while (j < s.length && /[A-Z]/.test(s[j])) j++; return j - i === 2 && /^[\u20d7\u20d1]$/.test(s[j] || ''); })())) {
        let j = i; while (j < s.length && /[A-Z]/.test(s[j])) j++;
        if (!/[a-z]/.test(s[j] || '')) {
          const run = s.slice(i, j).join('').toLowerCase(); i = j; last = 'let';
          return post(SIGN.CAP + SIGN.CAP + Array.from(run).map(x => LETTER[x]).join(''));
        }
      }
      if (c === '\ue0ee') { let j = i + 1, u = ''; while (j < s.length && s[j] !== '\ue0ed') u += s[j++]; i = j + 1; last = 'let'; unitEl = true; return unitBraille(u); } // 式の中の単位（外字符＋単位記号）
      if (c === '∂') { i++; last = 'let'; return post('⠫'); } // 偏微分の記号（『解析入門30講』：∂f/∂x ⠷⠫⠋⠌⠫⠭⠾）
      if (c === '\ue0f8') { const afterOpen = i > 0 && /[(（]/.test(s[i - 1]); i++; last = ''; return afterOpen ? '⠍⠕⠙⠀' : '⠀⠍⠕⠙⠀'; } // 合同式の mod は前後を1マスあける（『集合への30講』：⠝⠶⠶⠼⠚⠀⠍⠕⠙⠀⠼⠑）。「(mod 3)」のカッコのすぐあとはあけない
      // 関数の名前（sin・log・lim）はひとまとまり。分数の分子・分母はその前後で切れる
      { const fm = /^(?:arcsin|arccos|arctan|sinh|cosh|tanh|sin|cos|tan|sec|csc|cot|log|ln|exp|lim|max|min)/.exec(s.slice(i, i + 6).join(''));
        if (fm) { const pre = last === 'num' && 'abcdefghij'.includes(fm[0][0]) ? SIGN.FOREIGN : ''; i += fm[0].length; last = 'let'; const r = post(pre + Array.from(fm[0]).map(x => LETTER[x]).join('')); fnEl = true; if (fm[0] === 'lim') bigEl = true; return r; } } // 2cos x ⠼⠃⠰⠉⠕⠎⠭（『微分積分30講』）
      if (/[A-Za-z]/.test(c)) {
        i++; const lc = c.toLowerCase();
        // 数字のすぐあとの小文字 a〜j だけ外字符（手引）。大文字は ⠠ があるので要らない（3A²B ⠼⠉⠠⠁⠘⠼⠃⠠⠃。『微分積分30講』）
        const e = (last === 'num' && c === lc && 'abcdefghij'.includes(lc) ? SIGN.FOREIGN : '') + (c !== lc ? SIGN.CAP : '') + LETTER[lc];
        last = 'let'; return post(e);
      }
      if (greekCells(c)) { i++; last = 'let'; const r = post(greekCells(c)); if (c === 'Σ' || c === 'Π') { fnEl = true; bigEl = true; } return r; }
      // 三角形 △ABC ⠬⠠⠠⠁⠃⠉・角 ∠A ⠹⠠⠁（数学の点字書：△KDF ⠰⠬⠠⠠⠅⠙⠋、∠CAB ⠰⠹⠠⠠⠉⠁⠃）
      if ((c === '△' || c === '∠') && /[A-Z]/.test(s[i + 1] || '')) {
        i++; let lab = ''; while (i < s.length && /[A-Z]/.test(s[i])) lab += s[i++];
        last = 'let';
        return post((c === '△' ? '⠬' : '⠹') + (lab.length > 1 ? SIGN.CAP + SIGN.CAP : SIGN.CAP) + Array.from(lab.toLowerCase()).map(x => LETTER[x]).join(''));
      }
      if (c === '∞') { i++; last = 'let'; return post('⠿'); }
      // 空集合 ∅ ⠨⠼⠚（『集合への30講』：M∩N=∅ ⠒⠒⠨⠼⠚）、数の集合 ℕ ⠸⠠⠝（太字の大文字）
      if (c === '∅') { i++; last = 'let'; return post('⠨⠼⠚'); }
      if ('ℕℤℚℝℂ'.includes(c)) { i++; last = 'let'; return post('⠸⠠' + LETTER[{ 'ℕ': 'n', 'ℤ': 'z', 'ℚ': 'q', 'ℝ': 'r', 'ℂ': 'c' }[c]]); }
      // 太字の大文字（ベクトル空間 𝐕・行列 𝐀）は ⠸⠠＋字（『線形代数30講』の点字：dimV ⠰⠙⠊⠍⠸⠠⠧）
      { const cp = c && c.codePointAt(0); if (cp >= 0x1D400 && cp <= 0x1D419) { i++; last = 'let'; return post('⠸⠠' + LETTER[String.fromCharCode(0x61 + cp - 0x1D400)]); } }
      // 中カッコ（集合 {1, 2, 3} ⠠⠣⠼⠁⠂⠀⠼⠃⠂⠀⠼⠉⠜⠄）・角カッコ（区間 [0, 1] ⠠⠷⠼⠚⠂⠀⠼⠁⠾⠄）
      if (c === '{') { // 集合 {x | x ≦ −2} の縦線は ⠸ のあとを1マスあける（『集合への30講』：⠠⠣⠭⠸⠀⠭⠖⠖⠔⠼⠃⠜⠄）
        i++; last = ''; let inner = expr('}|');
        if (s[i] === '|') { i++; last = ''; inner += '⠸⠀' + expr('}'); }
        if (s[i] === '}') i++; last = 'let'; return post('⠠⠣' + inner + '⠜⠄');
      }
      // 区間 [0, 1] ⠠⠷…⠾⠄。半開区間 [0, 1) は ⠠⠷…⠴、(0, 1] は ⠦…⠾⠄（『集合への30講』などの点字書：⠠⠷⠼⠚⠂⠀⠼⠁⠴ 20、⠦⠼⠚⠂⠀⠼⠁⠾⠄ 17）
      if (c === '[') { i++; last = ''; const inner = expr('])'); const cl = s[i]; if (cl === ']' || cl === ')') i++; last = 'let'; return post('⠠⠷' + inner + (cl === ')' ? '⠴' : '⠾⠄')); }
      if (c === '(' && halfOpenAt(i)) { i++; last = ''; const inner = expr(']'); if (s[i] === ']') i++; last = 'let'; return post('⠦' + inner + '⠾⠄'); }
      if (c === '∑' || c === '∏' || c === '∫') { i++; last = 'let'; const r = post({ '∑': '⠨⠎', '∏': '⠨⠏', '∫': '⠮' }[c]); fnEl = true; bigEl = true; return r; } // 和 Σ ⠨⠎・積分 ∫ ⠮（数学の点字書）。分数の分子はその後ろから
      if (c === '|') { i++; last = ''; const inner = expr('|'); if (s[i] === '|') i++; last = 'let'; return post('⠳' + inner + '⠳'); } // 絶対値
      if (c === '‖') { i++; last = ''; const inner = expr('‖'); if (s[i] === '‖') i++; last = 'let'; return post('⠳⠳' + inner + '⠳⠳'); } // ノルム ‖v‖（筑波技術短期大学テクノレポート No.4 の対照表：‖ は ⠳⠳。絶対値 | | の ⠳ を重ねたもの）
      // 条件付き確率 P(B|A)：縦線は集合の {x | …} と同じ ⠸ のあと1マスあけ（P(B|A) の点字の手本は見つけていない。集合の縦線の書き方にそろえた）
      if (c === '(' && s[i - 1] === 'P' && !/[A-Za-z]/.test(s[i - 2] || '') && /^\([^()|]+\|[^()|]+\)/.test(s.slice(i, i + 40).join(''))) {
        i++; last = ''; let inner = expr(')|');
        if (s[i] === '|') { i++; last = ''; inner += '⠸⠀' + expr(')'); }
        if (s[i] === ')') i++; last = 'let'; return post('⠦' + inner + '⠴');
      }
      if (c === '(') { i++; last = ''; const inner = expr(')'); if (s[i] === ')') i++; last = 'let'; return post('⠦' + inner + '⠴'); }
      // 累乗根（印 \ue0fb 指数 \ue0fc √）：指数のあとに ⠻、そのあとに中の1要素（∛8 ⠼⠉⠻⠼⠓。筑波技術短期大学テクノレポート No.4 の対照表の日本の ⁿ√ ⠝⠻）
      const supIdx = () => { let j = i; while (j < s.length && (/[⁰¹²³⁴-⁹]/.test(s[j]) || SUP_LET_REV[s[j]])) j++; return j > i && s[j] === '√' ? j : -1; };
      if (c === '\ue0fb' || ((/[⁰¹²³⁴-⁹]/.test(c) || SUP_LET_REV[c]) && (last === '' || last === 'op') && supIdx() > 0)) {
        let d = '';
        if (c === '\ue0fb') { i++; while (i < s.length && s[i] !== '\ue0fc') d += s[i++]; i++; }
        else { const j = supIdx(); d = Array.from(s.slice(i, j).join('')).map(x => SUP_LET_REV[x] || String('⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(x))).join(''); i = j; }
        const ix = (d.match(/[0-9]+|./g) || []).map(x => /^[0-9]+$/.test(x) ? numCells(x) : /[A-Za-z]/.test(x) ? (x !== x.toLowerCase() ? SIGN.CAP : '') + LETTER[x.toLowerCase()] : x === '+' ? '⠢' : x === '-' || x === '−' ? '⠔' : x === '(' ? '⠦' : x === ')' ? '⠴' : '').join('');
        if (s[i] === '√') i++;
        last = ''; const e = element(); return ix + '⠻' + oneEl(e || '');
      }
      if (c === '√') { i++; last = ''; const e = element(); return '⠜' + oneEl(e || ''); } // 中が数で終わるとき（√2 a）は、あとの a〜j に外字符が要る（⠜⠼⠃⠰⠁）。√(a/b) は ⠜⠷⠁⠌⠃⠾（数学検定の点字）
      return null;
    }
    const unwrap = x => { // (a+b)/2 の外側のカッコは分数囲みが代わる（中にカッコがあっても、外側の組が全体を囲むときだけ）
      if (!/^⠦/.test(x) || !/⠴$/.test(x)) return x;
      let d = 0; const A = Array.from(x);
      for (let k = 0; k < A.length; k++) { if (A[k] === '⠦') d++; else if (A[k] === '⠴') { d--; if (d === 0 && k < A.length - 1) return x; } }
      return A.slice(1, -1).join('');
    };
    function expr(end) {
      const parts = [];
      while (i < s.length && !(end && end.includes(s[i]))) {
        const c = s[i];
        if (c === '/' && parts.length && parts[parts.length - 1].el !== undefined) { // 分数
          // 分子は前の演算記号からの項のまとまり、分母はあとの演算記号までの項のまとまり（数学の点字書：n(n+1)/2 ⠷⠝⠦⠝⠢⠼⠁⠴⠌⠼⠃⠾、b/2a ⠷⠃⠌⠼⠃⠰⠁⠾、dy/dx ⠷⠙⠽⠌⠙⠭⠾）
          // 空白（1/2 x）と関数の名前（sin x/x の sin）のところで切れる
          i++; last = '';
          // 数どうしの分数のあとの文字（V＝1/3πr²h・1/3x³）は分母に入れない：教科書の 1/3 は係数の分数（⠷⠼⠁⠌⠼⠉⠾⠈⠏⠗⠣⠓）。文字の分子（b/2a）は分母が 2a
          const numOnly = parts[parts.length - 1].el !== undefined && /^⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠂]+$/.test(parts[parts.length - 1].el) && (parts.length === 1 || parts[parts.length - 2].el === undefined);
          let den = element() || '';
          if (numOnly && /^⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠂]+$/.test(den)) { parts.push({ el: post('⠷' + parts.pop().el + '⠌' + den + '⠾') }); last = 'let'; continue; }
          while (i < s.length && s[i] !== '/' && s[i] !== '\ue0f9' && !MATH_OP[s[i]] && !(end && end.includes(s[i])) && /[0-9A-Za-zα-ωΑ-Ωℕℤℚℝℂ(√]/.test(s[i]) && !/^(?:arcsin|arccos|arctan|sinh|cosh|tanh|sin|cos|tan|sec|csc|cot|log|ln|exp|lim|max|min)/.test(s.slice(i, i + 6).join(''))) {
            const save = i, sl = last; const e2 = element(); if (e2 === null) { i = save; last = sl; break; } den += e2;
          }
          // （続けて書いた関数の名前 sinθ/cosθ・logx/x の sin・log は分子に入れる：⠷⠎⠊⠝⠈⠹⠌⠉⠕⠎⠈⠹⠾。∑・∫・lim は入れない）
          let k = parts.length - 1;
          while (k > 0 && parts[k - 1].el !== undefined && !parts[k - 1].big && !(parts[k].fn && parts[k].big)) k--;
          const num = parts.splice(k).map(p => p.el).join('');
          parts.push({ el: post('⠷' + unwrap(num) + '⠌' + unwrap(den) + '⠾') }); last = 'let'; continue;
        }
        if (c === '\ue0f9') { parts.push({ op: '', sep: true }); i++; continue; } // 項のあいだの空白（点字では続ける）
        if (c === '\ue0fa' && parts.length && parts[parts.length - 1].el !== undefined) { // 前後をあけた「 / 」：前の演算記号からあとの演算記号までの分数（sin θ / cos θ）
          i++; last = '';
          // （lim_{x→0} sin x / x の lim、∑ k / n の ∑ は分子に入れない：lim (sin x)/x）
          let k = parts.length; while (k > 0 && (parts[k - 1].el !== undefined || parts[k - 1].sep) && !parts[k - 1].big) k--;
          while (k < parts.length && parts[k].sep) k++;
          const num = parts.splice(k).map(p => p.el !== undefined ? p.el : '').join('');
          let den = '';
          while (i < s.length && !MATH_OP[s[i]] && s[i] !== '/' && s[i] !== '\ue0fa' && s[i] !== ',' && !(end && end.includes(s[i]))) {
            if (s[i] === '\ue0f9') { i++; continue; }
            const save = i; const e2 = element(); if (e2 === null) { i = save; break; } den += e2;
          }
          parts.push({ el: post('⠷' + unwrap(num) + '⠌' + unwrap(den) + '⠾') }); last = 'let'; continue;
        }
        if (MATH_OP[c]) { parts.push({ op: MATH_OP[c] }); i++; last = 'op'; continue; }
        if (c === ',' || c === '，') { parts.push({ op: '⠂⠀' }); i++; last = ''; continue; } // 座標 (3, 4)：区切りの点のあとを1マスあける（小数点 ⠂ と分ける）
        if (c === '…' || c === '⋯') { parts.push({ op: '⠂⠂⠂' }); i++; last = ''; continue; } // 1×2×…×n ⠡⠂⠂⠂⠡（数学の点字書）
        if (c === '.' && isDigit(s[i + 1] || '') && parts.length && parts[parts.length - 1].el !== undefined) { // 文字のあとの小数点 c.35…（『解析入門30講』：⠉⠼⠂⠉⠑）
          i++; let d = '.'; while (i < s.length && isDigit(s[i])) d += s[i++]; parts.push({ el: numCells(d) }); last = 'num'; continue;
        }
        fnEl = false;
        const e = element();
        if (e === null) { parts.push({ op: SIGN.UNKNOWN }); i++; continue; }
        parts.push({ el: e, fn: fnEl, big: bigEl, unit: unitEl }); fnEl = false; bigEl = false; unitEl = false;
      }
      // 単位を含む関係式は、数と単位をまとめて第1カッコ ⠶…⠶ でくくる（手引 第8章第4節 3V＝30Ω×0.1A ⠰⠶⠼⠉⠰⠠⠧⠶⠒⠒⠶⠼⠉⠚⠰⠨⠺⠶⠡…、
      // 点字教科書編集資料 算数・数学「単位を含む関係式の表記では，単位を含めて第１かっこでくくって表す」1カップ＝100ｌ ⠰⠶⠼⠁⠡⠂⠠⠭⠶⠒⠒⠶⠼⠁⠚⠚⠰⠇⠶）
      for (let k = parts.length - 1; k > 0; k--) if (parts[k].unit && parts[k - 1].el !== undefined && parts[k - 1].el.startsWith(SIGN.NUM)) {
        // 3.6 × 10⁶ J は 3.6 から（⠶⠼⠉⠂⠋⠡⠼⠁⠚⠘⠼⠋⠰⠠⠚⠶）
        let f = k - 1;
        if (f >= 2 && /^⠼⠁⠚⠘/.test(parts[f].el) && parts[f - 1].op === '⠡' && parts[f - 2].el !== undefined && parts[f - 2].el.startsWith(SIGN.NUM)) f -= 2;
        const g = parts.slice(f, k + 1).map(p => p.el !== undefined ? p.el : p.op).join('');
        parts.splice(f, k + 1 - f, { el: '⠶' + g + '⠶' }); k = f;
      }
      return parts.map(p => p.el !== undefined ? p.el : p.op).join('');
    }
    let body = expr();
    if (/,$/.test(String(raw).trim()) && body.endsWith('⠂⠀')) body = body.slice(0, -1); // 式のあとの「,」で次の式に続くとき（x = 1, y = 2 → ⠂⠀⠰⠽。空白は文の側で入る）
    return (body.startsWith(SIGN.NUM) || /^(?:⠒⠒|⠢⠢|⠔⠔|⠖⠖|⠲⠲|⠨⠒|⠐⠒|⠌⠌|⠡|⠢(?!⠢))/.test(body) && /^[=<>≦≧≠≒×÷+]/.test(String(raw)) ? '' : SIGN.FOREIGN) + body; // 数字で始まらない式は数式指示符から（ことばの式・単位の式のカッコ ⠶ で始まるときも付ける：手引 第8章 ⠰⠶でんあつ⠶⠒⠒…・⠰⠶すいそ⠶⠀⠢⠀…、「数符から始まる場合を除き、数式には数式指示符を前置する」）
  }
  // 文の中の数式・単位（m² など）を探す。戻り値 [{ start, end, raw, unit }]
  const UNIT_POW_RE = /(?<![A-Za-z/])(km|cm|mm|dm|m)([²³])/g; // 「N/mm²」の mm² だけを切り出さない（単位全体を外字符ひとつで書く：手引 外ｍ／ｓ）
  const COMPAT_UNIT = { __proto__: null, '㎡': 'm²', '㎥': 'm³', '㎠': 'cm²', '㎤': 'cm³', '㎢': 'km²', '㎦': 'km³', '㎟': 'mm²', '㎣': 'mm³' };
  const FORMULA_RUN_RE = /[\ue0fb\ue0fc0-9A-Za-z.:·⋅∘‖∬∭□⌊⌋+\-−–×÷=＝<>＜＞()（）\/⁄^_√∂\u20d7²³¹⁰⁴-⁹₀-₉ⁿⁱ⁺⁻⁼⁽⁾ₐₑₒₓₕₖₗₘₙₚₛₜᵢⱼᵣᵤᵥ₊₋₌₍₎½⅓⅔¼¾⅐-⅞ ＋－±∓≦≤≧≥≠≒≈≡∞α-ωΑ-Ω△∠°|∑∏∫,{}\[\]′″'!…⋯∈∉⊂∪∩∅→ℕℤℚℝℂˣʸᵏᵐᵀᵗ\u0304ĀāĒēĪīŌōÃãẼẽĨĩÕõŨũỸỹẋẏẍᾱŶŷ\u0302\u0303\u0305\u0307\u0308ŪūȲȳ∇∀∃⊆⊇⊃⊥∥≃≅∽]+/g;
  // 文字式：英字はどれも1字ずつの小文字で、係数のあとの文字（4x・3y・)x）か、文字と数の引き算（x−3）がある
  const isAlgebra = t => {
    const u = t.replace(/[ 　]/g, '').replace(/（/g, '(').replace(/）/g, ')');
    // 数学のマイナス記号 −（U+2212）でつないだ1〜2字の文字（a − bi・x − y）は文字式
    if (/−/.test(t) && !/[A-Za-z]{3,}/.test(u) && /^(?:[0-9]*[a-z]{1,2}|[0-9]+)(?:[−+][0-9]*[a-z]{1,2}|[−+][0-9]+)+$/.test(u) && /[a-z]/.test(u)) return true;
    // 「分散は np(1 − p)」：2字の文字の積にカッコの式が続くもの（単位 km・cm などは除く）
    if (/^[0-9]*[a-z]{2}\((?:[0-9]+|[a-z])[−+](?:[0-9]+|[a-z])\)$/.test(u) && !/^[0-9]*(?:km|cm|mm|kg|mg|ml|dl|kl|ha|ms|ns|kb|mb|gb|tb|ok|ng|pc|tv|cd|dj)\(/.test(u)) return true;
    if (/[A-Za-z]{2,}/.test(u) || /[A-Z]/.test(u) || !/[a-z]/.test(u)) return false;
    if (/[0-9a-z)][−－–][0-9a-z(]/.test(u)) return /[0-9)][a-z]|[a-z][(]|[a-z][−－–][0-9(]|[−－–][0-9]*[a-z]/.test(u) && !/^(?:[0-9.]+[mgl][−－–])+[0-9.]+[mgl]$/.test(u) && !/^[0-9]+[−－–][0-9]+\([a-z]\)$/.test(u);
    // 半角の - は番号（3-2a・a-1 棟・p-3）にも使うので、係数のついた文字が2つ以上か、カッコの中に文字のある式だけ
    if (!/[0-9a-z)]-[0-9a-z(]/.test(u)) return false;
    return (u.match(/[0-9)][a-z]/g) || []).length >= 2 || /[0-9]\([^)]*[a-z]/.test(u);
  };
  function findMath(text) {
    const spans = [];
    let m;
    // 数のあとの組み立て単位（9.8 m/s²・8.31 J/(mol·K)・1 kg·m/s²）は数に続けて単位として書く（数と単位のあいだはあけない。点字データ 4894：2）
    { const CU = new RegExp('(?<=[0-9])([ 　]?)(' + UNIT_EXPR + ')(?![A-Za-z0-9²³⁻])', 'g');
      while ((m = CU.exec(text))) if (UNIT_FULL_RE.test(m[2])) spans.push({ start: m.index, end: m.index + m[0].length, raw: '\ue0ef' + m[2], unit: true }); }
    // 数と単位のあいだの空白（2.0 kg・5 m の）も詰める（文部科学省の手引 第8章の 数８外ｃｍき、点字データ kg 183：0、cm 1729：0）
    // （大文字1字の単位 N・V・A・W・J・K・L は、小数のあとか式の中（F = 2 N）だけ。「2 A・B」「3 F」は組や階のことがある）
    { const SU = /(?<=[0-9])[ 　](km|kg|cm|mm|mg|ml|mL|dL|kL|kW|kWh|MW|Wh|Hz|kHz|MHz|GHz|kcal|mol|hPa|kPa|MPa|Pa|dB|kJ|kN|mA|mV|kV|nm|ppm|mSv|Bq|eV|keV|MeV|m|g|s|N|J|W|V|A|K|L)(?=$|[ 　、。，．,)）」』]|[.．](?![0-9A-Za-z])|[ぁ-ゖ一-鿿々ァ-ヺ])/g;
      while ((m = SU.exec(text))) {
        if (/^[NJWVAKL]$/.test(m[1])) { const pre = text.slice(Math.max(0, m.index - 16), m.index); if (!/[0-9][.．][0-9]+$/.test(pre) && !/[=＝]/.test(pre)) continue; }
        if (/[ 　]$/.test(m[0]) || spans.some(sp => sp.start < m.index + m[0].length && m.index < sp.end)) continue;
        spans.push({ start: m.index, end: m.index + m[0].length, raw: '\ue0ef' + m[1], unit: true });
      } }
    UNIT_POW_RE.lastIndex = 0;
    while ((m = UNIT_POW_RE.exec(text))) if (!spans.some(sp => sp.start <= m.index && m.index < sp.end)) spans.push({ start: m.index, end: m.index + m[0].length, raw: m[0], unit: true });
    CHEM_RE.lastIndex = 0;
    const chem = [];
    while ((m = CHEM_RE.exec(text))) if (isChem(m[2])) chem.push({ start: m.index, end: m.index + m[0].length });
    // 反応式の中の元素記号1つだけの物質（C + O₂ → CO₂ の C・Fe + S → FeS）：化学式と ＋・→ でつながっていれば化学式（手引 第8章第4節 ⠰⠠⠉⠀⠢⠀⠕⠆⠀⠒⠕⠀⠉⠕⠆）
    for (let changed = true; changed && chem.length;) {
      changed = false; chem.sort((a, b) => a.start - b.start);
      for (const c of [...chem]) {
        const bm = /(?<![A-Za-z0-9])([0-9]*)([A-Z][a-z]?)[ 　]*(?:[+＋]|→|⟶)[ 　]*$/.exec(text.slice(Math.max(0, c.start - 12), c.start));
        if (bm && ELEMENTS.has(bm[2])) { const st = c.start - bm[0].length; if (!chem.some(x => x.start <= st && st < x.end)) { chem.push({ start: st, end: st + bm[1].length + bm[2].length }); changed = true; } }
        const am = /^[ 　]*(?:[+＋]|→|⟶)[ 　]*([0-9]*)([A-Z][a-z]?)(?![A-Za-z0-9₀-₉])/.exec(text.slice(c.end, c.end + 12));
        if (am && ELEMENTS.has(am[2])) { const st = c.end + am[0].length - am[1].length - am[2].length; if (!chem.some(x => x.start <= st && st < x.end)) { chem.push({ start: st, end: st + am[1].length + am[2].length }); changed = true; } }
      }
    }
    chem.sort((a, b) => a.start - b.start);
    // 化学反応式（2H₂ + O₂ → 2H₂O）は1つにまとめる
    for (let k = 0; k < chem.length; k++) {
      let a = chem[k];
      while (k + 1 < chem.length && /^[ 　]*(?:[+＋]|→|⟶|=)[ 　]*$/.test(text.slice(a.end, chem[k + 1].start))) { a = { start: a.start, end: chem[k + 1].end }; k++; }
      spans.push({ start: a.start, end: a.end, raw: '\ue0f0' + text.slice(a.start, a.end), chem: true });
    }
    // 写像 f: X → Y：写像の名前とコロンで1つ、定義域 → 値域 でもう1つの式（『集合への30講』φ: M → N ⠰⠈⠋⠐⠂⠀⠰⠠⠍⠀⠒⠕⠀⠠⠝、
    // 『線形代数30講』T: ℝ² → … ⠰⠠⠞⠐⠂⠀⠰⠸⠠⠗⠘⠼⠃⠀⠒⠕⠀⠠…）。大文字どうしの → だけでは文の矢印 ⠒⠒⠕ と区別できないので、名前とコロンのあるときだけ
    // 線形代数の dimV・rankA・KerT・Ker f・ImT（関数の名前と1字の文字）は式（『線形代数30講』の点字：⠰⠙⠊⠍⠸⠠⠧・⠰⠗⠁⠝⠅⠠⠁・⠰⠠⠅⠑⠗⠠⠞）
    { const DIM_RE = /(?<![A-Za-z])(?:dim|rank|Ker|ker|Im|det|tr|deg|span|Span)(?:[A-Z]|[ 　][A-Za-z])(?![A-Za-z])/g; let dm;
      // （あとに等号などが続くとき（det A = ad − bc）は、式全体をふつうの探し方にまかせる）
      while ((dm = DIM_RE.exec(text))) if (!spans.some(sp => sp.start < dm.index + dm[0].length && dm.index < sp.end) && !/^[ 　]*[=＝+＋\-−×÷<>≦≧≠·(]/.test(text.slice(dm.index + dm[0].length)) && !/[=＝+＋\-−×÷<>≦≧≠][ 　]*$/.test(text.slice(0, dm.index))) spans.push({ start: dm.index, end: dm.index + dm[0].length, raw: dm[0] }); }
    // 多項式環 Z[x]・K[x]・ℝ[x, y]（大文字のすぐあとの角カッコの文字）は式（点字 ⠰⠠⠵⠠⠷⠭⠾⠄）
    { const POLY_RE = /(?<![A-Za-z0-9])[A-Zℝℚℤℂ]\[[a-z](?:[ 　]*,[ 　]*[a-z])*\](?![A-Za-z0-9\]])/g; let pm;
      while ((pm = POLY_RE.exec(text))) if (!spans.some(sp => sp.start < pm.index + pm[0].length && pm.index < sp.end)) spans.push({ start: pm.index, end: pm.index + pm[0].length, raw: pm[0] }); }
    const MAP_RE = /(?<![A-Za-z0-9])([A-Za-zα-ωΑ-Ω][₀-₉′]?)[ 　]*[:：][ 　]*([A-Zℝℕℤℚℂ](?:[²³ⁿ]|\^\{?[0-9n]\}?)?)[ 　]*(?:→|⟶)[ 　]*([A-Zℝℕℤℚℂ](?:[²³ⁿ]|\^\{?[0-9n]\}?)?)(?![A-Za-z0-9])/g;
    while ((m = MAP_RE.exec(text))) {
      const ci = m[0].search(/[:：]/), ds = ci + 1 + m[0].slice(ci + 1).search(/[^ 　]/);
      if (spans.some(sp => sp.start < m.index + m[0].length && m.index < sp.end)) continue;
      spans.push({ start: m.index, end: m.index + ci + 1, raw: m[1] + ':' });
      spans.push({ start: m.index + ds, end: m.index + m[0].length, raw: text.slice(m.index + ds, m.index + m[0].length) });
    }
    FORMULA_RUN_RE.lastIndex = 0;
    while ((m = FORMULA_RUN_RE.exec(text))) {
      // カッコの外の「,」（x = 1, y = 2）で式を分ける。カッコの中（座標 (1, 2)・集合 {1, 2, 3}・区間 [0, 1]）と位取りの「,」（1,000）は式の中
      {
        let d = 0, cut = -1;
        for (let k = 0; k < m[0].length; k++) {
          const ch = m[0][k];
          if ('(（[{'.includes(ch)) d++;
          else if (')）]}'.includes(ch)) d = Math.max(0, d - 1);
          else if (ch === ',' && d === 0 && !(/[0-9]/.test(m[0][k - 1] || '') && /^[0-9]{3}(?![0-9])/.test(m[0].slice(k + 1)))
            // 値を並べた x = −1, 0, 1 は1つの式（数学の点字書：⠰⠭⠒⠒⠔⠼⠁⠂⠀⠼⠚⠂⠀⠼⠁）
            && !(/[=＝]/.test(m[0].slice(0, k)) && /^[ 　]*(?:[-−]?[0-9]+(?:\.[0-9]+)?|…|⋯|\.\.\.)[ 　]*(?:,|$)/.test(m[0].slice(k + 1)))
            // 添え字の付いた文字を … で並べたもの x₁, x₂, …, xₙ も1つの式（点字書：⠭⠰⠼⠁⠂⠀⠭⠰⠼⠃⠂⠀⠂⠂⠂⠂⠀⠭⠰⠝）
            && !(/…|⋯|\.\.\./.test(m[0]) && /^[ 　]*(?:(?:[A-Za-zα-ω](?:_\{?[0-9A-Za-z+\-]+\}?|[₀-₉ₙₖᵢⱼₘ₊₋]+)?|[0-9]+|…|⋯|\.\.\.)[ 　]*,[ 　]*)+(?:[A-Za-zα-ω](?:_\{?[0-9A-Za-z+\-]+\}?|[₀-₉ₙₖᵢⱼₘ₊₋]+)?|[0-9]+|…|⋯|\.\.\.)[ 　]*$/.test(m[0]))) { cut = k; break; }
        }
        if (cut >= 0) { FORMULA_RUN_RE.lastIndex = m.index + cut + 1; m = { 0: m[0].slice(0, cut), index: m.index }; }
      }
      // 問題の番号「(1) x² − x − 6 = 0 (2) 2x² + …」の (1)・(2) は式に入れない（番号は日本語のカッコの数）。
      // 式のあとに1字あけて書いた条件「y = 2x + 1 (x ≧ 0)」は、かけ算と読まれないよう別の式にする
      {
        // 「炭素14（¹⁴C）」「ウラン235 (²³⁵U)」：語に付いた数のあとのカッコは日本語のカッコ（中だけを式にする）
        { const nm = /^([0-9]+)([ 　]?[（(])([^（）()]+)([）)])[ 　]*$/.exec(m[0]);
          if (nm && /[一-鿿々ァ-ヺー]/.test(text[m.index - 1] || '') && !/[=＝+＋×÷<>−-]/.test(nm[3])) m = { 0: nm[3], index: m.index + nm[1].length + nm[2].length }; }
        const lab = /^([ 　]*)\([0-9]{1,2}\)[ 　]+(?=\S)/.exec(m[0]);
        if (lab && /[=<>≦≧≤≥≠+\-−×÷^²³]/.test(m[0].slice(lab[0].length))) m = { 0: m[0].slice(lab[0].length), index: m.index + lab[0].length };
        const mid = /[ 　]+\([0-9]{1,2}\)[ 　]+(?=\S)/.exec(m[0]);
        if (mid && /[=<>≦≧≤≥≠]/.test(m[0].slice(0, mid.index))) { FORMULA_RUN_RE.lastIndex = m.index + mid.index + mid[0].length; m = { 0: m[0].slice(0, mid.index), index: m.index }; }
        // 「∀x P(x)」：1字の文字のあとに1字あけて関数の記号 P(x) が続くものは、別の式にする
        const fa = /^([ 　]*[A-Za-zα-ω])[ 　]+(?=[fghFGPQRV]\([ 　]*[A-Za-zα-ω0-9](?:[ 　]*,[ 　]*[A-Za-zα-ω0-9])*[ 　]*\)[ 　]*$)/.exec(m[0]);
        if (fa) { FORMULA_RUN_RE.lastIndex = m.index + fa[0].length; m = { 0: fa[1], index: m.index }; }
        const cond = /[ 　]+(\([^()]*[≦≧<>≤≥≠][^()]*\))[ 　]*$/.exec(m[0]);
        // 場合分けの「−x (x < 0)」のように等号のない項のあとの条件も別の式にする
        if (cond && (/[=＝]/.test(m[0].slice(0, cond.index)) || /[0-9A-Za-zα-ω²³)][ 　]*$/.test(m[0].slice(0, cond.index)))) { FORMULA_RUN_RE.lastIndex = m.index + cond.index + cond[0].indexOf('('); m = { 0: m[0].slice(0, cond.index), index: m.index }; }
      }
      let lead = m[0].length - m[0].trimStart().length;
      let t = m[0].trim();
      // 対になっていない前後のカッコは式に入れない（（x＝1，2，3）の （ は日本語のカッコ。日本点字委員会の点字：⠶⠰⠭⠒⠒⠼⠁）
      const depth = u => { let d = 0, minD = 0; for (const ch of u.replace(/\[[^\[\]()]*,[^\[\]()]*\)|\([^\[\]()]*,[^\[\]()]*\]/g, 'I')) { if (ch === '(' || ch === '（') d++; else if (ch === ')' || ch === '）') { d--; minD = Math.min(minD, d); } } return [d, minD]; };
      for (;;) {
        const [d, minD] = depth(t);
        if (d > 0 && /^[(（]/.test(t)) { t = t.slice(1).trimStart(); lead = m[0].length - m[0].trimStart().length + (m[0].trim().length - t.length); continue; }
        if ((d < 0 || minD < 0) && /[)）]$/.test(t)) { t = t.slice(0, -1).trimEnd(); continue; }
        // 途中で開いたまま閉じないカッコ（… + C（C は積分定数））から後ろは式に入れない
        if (d > 0) { const st = []; for (let k = 0; k < t.length; k++) { if (t[k] === '(' || t[k] === '（') st.push(k); else if ((t[k] === ')' || t[k] === '）') && st.length) st.pop(); } if (st.length && st[0] > 0) { t = t.slice(0, st[0]).trimEnd(); continue; } }
        if (/(?<!\.)\.$/.test(t)) { t = t.slice(0, -1).trimEnd(); continue; } // 文の終わりの「.」（x = 5. また）は式に入れない
        // 前後の「:」（例: x = 1、x = 1: のとき）と、「Q: 」「A: 」のような見出しの「:」は式に入れない
        if (/^:/.test(t)) { t = t.slice(1).trimStart(); lead = m[0].length - m[0].trimStart().length + (m[0].trim().length - t.length); continue; }
        if (/:$/.test(t)) { t = t.slice(0, -1).trimEnd(); continue; }
        { const lb = /^[A-Za-z0-9]{1,3}:[ 　]+/.exec(t); if (lb && !/^[0-9]+:[ 　]+[0-9]/.test(t)) { t = t.slice(lb[0].length); lead = m[0].length - m[0].trimStart().length + (m[0].trim().length - t.length); continue; } }
        // 式の終わりの、数のあとに空白をはさんだ単位（3.0 × 10⁸ m/s、ΔH = −286 kJ/mol、1.0 × 10⁻³ mol/L）は式に入れない（単位として書く）
        { const um = /^(.*[0-9⁰-⁹¹²³)])[ 　]+((?:[kcmμnMG]?(?:m|g|s|L|l|mol|J|W|N|Pa|Hz|V|A|h|min|cal|eV|K|Ω))(?:[²³]|⁻[¹²³])?(?:\/(?:[kcmμ]?(?:m|g|s|L|l|mol|J|h|min|K))(?:[²³])?)*)$/.exec(t);
          if (um && /[=＝<>≦≧≠≒×÷+]/.test(um[1])) { t = um[1].trimEnd(); continue; } }
        // 対になっていない [ ] { }、行の頭の注の番号 [1] は式に入れない
        const HO = u => u.replace(/\[[^\[\]()]*,[^\[\]()]*\)|\([^\[\]()]*,[^\[\]()]*\]/g, 'I'); // 半開区間 [0, 1)・(0, 1] は対になったカッコと見る
        const cnt = (u, ch) => HO(u).split(ch).length - 1;
        if (/^[\[{]/.test(t) && (cnt(t, t[0]) > cnt(t, t[0] === '[' ? ']' : '}') || /^\[[0-9]+\](?=[ 　]*[A-Za-z0-9(])/.test(t))) { const k0 = /^\[[0-9]+\]/.test(t) && cnt(t, '[') <= cnt(t, ']') ? t.indexOf(']') + 1 : 1; const t2 = t.slice(k0).trimStart(); lead += t.length - t2.length; t = t2; continue; }
        if (/[\]}]$/.test(t) && cnt(t, t[t.length - 1]) > cnt(t, t[t.length - 1] === ']' ? '[' : '{')) { t = t.slice(0, -1).trimEnd(); continue; }
        // 「4倍（9×4=36）…と」：全角のカッコのあとの … は文の …（カッコの中だけを式に）
        if (/^（.*）[…⋯]+$/.test(t)) { t = t.replace(/[…⋯]+$/, ''); continue; }
        // 全体を囲む全角のカッコ「答え（x=2）」は日本語のカッコ（（x＋1）（x−2） のように中で閉じるものは式のカッコ）
        if (/^（/.test(t) && /）$/.test(t) && t.length > 2 && depth(t.slice(1, -1))[1] >= 0 && depth(t.slice(1, -1))[0] === 0) { t = t.slice(1, -1).trim(); lead = m[0].length - m[0].trimStart().length + 1; continue; }
        break;
      }
      if (!t) continue;
      const start = m.index + lead; let end = start + t.length;
      // 式のあとの単位（3² m² の m²）とぶつかるときは、単位の前までを式にする
      { const u = spans.find(sp => sp.unit && sp.start > start && sp.start < end && sp.end >= end - 1);
        if (u) { t = text.slice(start, u.start).trimEnd(); end = start + t.length; if (!t) continue; } }
      // 「pH = −log₁₀[H⁺]」「[H⁺] = 10⁻⁷」：式の中の [ ] で囲んだイオン（濃度）は、化学式でなく式の一部（等号・不等号・log のある式）
      {
        const inner = spans.filter(sp => sp.chem && sp.start >= start && sp.end <= end && text[sp.start - 1] === '[' && text[sp.end] === ']');
        if (inner.length && /[=＝<>≦≧≤≥]|log|ln/.test(t) && !spans.some(sp => !inner.includes(sp) && sp.start < end && start < sp.end)) for (const sp of inner) spans.splice(spans.indexOf(sp), 1);
      }
      if (spans.some(sp => sp.start < end && start < sp.end)) continue;
      // 数式のしるし：根号・累乗・添え字・分数の文字・÷、または「数か文字 演算記号 数か文字」（- だけの 2026-11-08・03-1234 は数式にしない）
      // 絶対値 |x|（数学の点字書：|x|<π ⠰⠳⠭⠳⠔⠔⠈⠏）。表の区切りの | は除く
      // 中に空白のある |x − 3| も、文字・数と演算の記号があり、外に不等号・等号があれば絶対値
      const tb = t.replace(/\{[^{}|]*\|[^{}|]*\}/g, x => x.replace('|', '¦')).replace(/(?<![A-Za-z])P\([^()|]+\|[^()|]+\)/g, x => x.replace('|', '¦')); // 集合の {x | x > 0} の縦線・条件付き確率 P(B|A) の縦線は絶対値でない
      const absv = /\|[^|\s]*[A-Za-zα-ω][^|\s]*\|/.test(tb) || /\|[ 　]*[0-9A-Za-zα-ω(][^|]{0,40}[+\-−×÷][^|]{0,40}[0-9A-Za-zα-ω)²³][ 　]*\|/.test(tb) || /\|[^|\s]+\|[ 　]*[<>=≦≧≠＜＞＝]|[<>=≦≧≠＜＞＝][ 　]*\|[^|\s]+\|/.test(t) ||
        /\|[ 　]*[0-9A-Za-zα-ω][^|]{0,20}[+\-−－×÷][^|]{0,20}\|[ 　]*[<>=≦≧≠＜＞＝≤≥]/.test(tb);
      if (/\|/.test(tb) && (!absv || (tb.match(/\|/g) || []).length % 2)) continue;
      // 集合の記号（A ∩ B、x ∈ ℕ、A ∪ B = ∅）・ダッシュ（f′(x)）・階乗（5! = 120）も数式のしるし（∀ ∃ ⊃ ⊆ は点字の記号を確かめていないので名前で読む）
      // 座標・組 (2, −1)・A(1, 3)：負の数か文字があるか、前が「点・座標…」のとき
      const tuple = /^[A-Z]?\([ 　]*[-−]?(?:[0-9.]+|[a-z])(?:[ 　]*,[ 　]*[-−]?(?:[0-9.]+|[a-z]))+[ 　]*\)$/.test(t) && (/[-−A-Za-z]/.test(t) || /(?:点|頂点|座標|中心|ベクトル|位置|成分)[はをがのも]?[ 　]*$/.test(text.slice(Math.max(0, start - 8), start)));
      // 関数・確率の記号 f(x)・g(t)・P(A)・f′(x)（1字の関数の名前と、1字ずつの引数）
      // 期待値・分散 E(X)・V(X)・E[X] も
      const fapp = /^[fghFGPV][′″']?\([ 　]*[A-Za-zα-ω0-9](?:[ 　]*,[ 　]*[A-Za-zα-ω0-9])*[ 　]*\)$/.test(t) || /^[EV](?:\([ 　]*[A-Z](?:[ 　]*[+\-−][ 　]*[A-Z])?[ 　]*\)|\[[ 　]*[A-Z](?:[ 　]*[+\-−][ 　]*[A-Z])?[ 　]*\])$/.test(t);
      // 集合を並べて書いたもの {1, 2, 3}・{a, b}
      const setLit = /^\{[ 　]*[-−]?[0-9A-Za-zα-ω…∅{}][^{}]*,[^{}]*\}$/.test(t);
      // 数と1字の文字の分数 1/x・1/n・x/2（日付 1/2 は数どうしなので入らない）
      // 負の分数 −1/2（日付は負にならない）と、「傾き 1/2」「確率は 1/6」のように数学のことばのあとの数どうしの分数も式
      // 「答えは3/4である」「確率は(1/2)である」：答え・値・解 などのあとの数どうしの分数（カッコに入れたものも）も式。あとに まで・から・曜日 などが続く日付は除く
      // 「(1/2)xを微分する」：カッコの分数に文字が続くものは式
      // 「1/(2x)を計算する」：カッコに入れた文字式の分母・分子の分数も式
      const fracL = /^(?:[0-9]+\/[a-zα-ω]|[a-zα-ω]\/[0-9]+)$/.test(t) || /^(?:[0-9]+|[a-zα-ω])\/\([0-9]*[a-zα-ω][^()]*\)$|^\([0-9]*[a-zα-ω][^()]*\)\/(?:[0-9]+|[a-zα-ω])$/.test(t) || /^[−\-－][0-9]+\/[0-9]+$/.test(t) || /^\([0-9]+\/[0-9]+\)[a-zα-ω(√]/.test(t) ||
        (/^\(?[0-9]+\/[0-9]+\)?$/.test(t) && /(?:傾き|係数|確率|分数|約分|通分|切片|比の値|答え|答|解|値|割合|比率|倍率|平均|期待値|分散|商|比)[はがをのもで]?[ 　]*$/.test(text.slice(Math.max(0, start - 8), start)) &&
          !/^[ 　]*(?:まで|から|～|〜|[（(][月火水木金土日祝]|の(?:午前|午後|朝|夜|日)|締|必着|消印|[0-9０-９]{1,2}[:：時])/.test(text.slice(end, end + 6)));
      // 比の「:」（2 : 3 = x : 12、x : y = 3 : 4）：等号のある比例式か、文字の比。時刻 10:30・得点 2:1 のような数だけのものは入れない
      //（比の記号は ⠐⠂。筑波技術短期大学テクノレポート No.4「数学点字記号の国際対照表」：比を示す記号 : は ⑤② の2マス）
      // 「相似比は 2 : 3」「面積の比が 4 : 9」：比 のあとの 数 : 数 も比（時刻 10:30 は 比 のあとにこない）
      const ratio = /:/.test(t) && !/:\/\//.test(t) && (/[=＝]/.test(t) || /[A-Za-zα-ω][ 　]*:[ 　]*[A-Za-zα-ω0-9]|[0-9A-Za-zα-ω)][ 　]*:[ 　]*[A-Za-zα-ω]/.test(t) ||
        (/^[0-9]+(?:\.[0-9]+)?(?:[ 　]*:[ 　]*[0-9]+(?:\.[0-9]+)?)+$/.test(t) && /比(?:は|が|を|で|も|の)?[ 　]*$|比率(?:は|が)?[ 　]*$/.test(text.slice(Math.max(0, start - 6), start))));
      if (/:/.test(t) && !ratio) continue;
      // 数と π（9π・2π）・π/2：円周率の π は式（9パイ と読まない）
      const piW = /[0-9]π|π[\/0-9a-z²³]|^π$/.test(t);
      // 区間 [0, 1]・[0, 1)・(0, 1]・(−∞, a)：半開区間（カッコの形がちがう）、または前が「区間」などのとき、中に文字・∞・負の数があるとき
      const ivl = /^[\[(][ 　]*[-−]?(?:[0-9.]+|[a-z]|∞)[ 　]*,[ 　]*[-−+]?(?:[0-9.]+|[a-z]|∞)[ 　]*[\])]$/.test(t) && (!/^\(.*\)$/.test(t) || /∞/.test(t)) &&
        (/^\[.*\)$|^\(.*\]$/.test(t) || /[a-z∞−-]/.test(t) || /(?:区間|閉区間|開区間|半開区間|定義域|値域|範囲)[はがをのもで]?[ 　]*$/.test(text.slice(Math.max(0, start - 8), start)));
      const vecW = /[A-Za-z]\u20d7|(?:^|[ 　|(（,，=＝+＋\-−])→[A-Za-z]{1,2}(?![A-Za-z0-9(₀-₉])/.test(t); // ベクトル a⃗・→a（z→z₁→w のような写像の矢印は除く）
      // 数学のマイナス記号 −（U+2212）を付けた文字の項 −x・−2a（場合分けの「−x (x < 0)」）
      const negT = /^−[0-9]*[a-zα-ω][²³]?$/.test(t);
      // 「最小値は−1」「傾きが−2」：数学のことばのあとの負の数も式
      // （「−7の絶対値」「−3の2乗」：あとに 絶対値・平方根・逆数・乗 などが続く負の数も）
      // （「行列式は −2 である」「内積は −1」「和は −5」：数学の量の名前のあとの負の数も式）
      const negN = /^−[0-9]+(?:\.[0-9]+)?$/.test(t) && (/(?:最小値|最大値|値|解|答え|傾き|切片|係数|極小値|極大値|行列式|判別式|定数項|内積|外積|和|差|積|商|平均|期待値|極限|座標|実部|虚部|指数|次数|余り|剰余|増減|変化量|増分)[はがをも][ 　]*$/.test(text.slice(Math.max(0, start - 8), start)) ||
        /^[ 　]*の?(?:絶対値|平方根|逆数|[2-9２-９二三]乗|倍数|約数|符号)/.test(text.slice(end, end + 6)));
      const trans = /[A-Z]ᵀ|ᵗ[A-Z]/.test(t); // 転置行列 Aᵀ・ᵗA
      const comp = /[A-Za-zα-ωΑ-Ω)][ 　]*∘[ 　]*[A-Za-zα-ωΑ-Ω(]/.test(t); // 写像の合成 g∘f・ψ∘φ
      const norm = /‖[^‖\s]*[A-Za-zα-ω][^‖]*‖/.test(t) && (t.match(/‖/g) || []).length % 2 === 0; // ノルム ‖v‖
      const trigA = /(?:^|[^A-Za-z])(?:sin|cos|tan)[ 　]?(?:[A-Z]|∠[A-Z]{1,3})(?![A-Za-z])/.test(t); // 三角形の角の cos B・sin A
      // 「代金は120x円」「3a個」「2n人」：数と1字の文字の積に、助数詞・単位が続くもの（文字式。点字 ⠼⠁⠃⠚⠭⠀⠋⠴）
      const coefVar = /^[0-9]+[a-z]$/.test(t) && /^(?:円|個|本|人|枚|冊|回|倍|歳|台|日|時間|分|秒|ページ|点|通り|[kcm]?m(?![a-z])|k?g(?![a-z])|m?L)/.test(text.slice(end, end + 3));
      const strong = coefVar || tuple || fapp || setLit || fracL || ratio || piW || vecW || ivl || negT || negN || trans || comp || norm || trigA || /⌊[^⌋]+⌋/.test(t) || /∂[A-Za-zα-ω]/.test(t) || /∇[ 　]*[·⋅×]?[ 　]*[A-Za-zα-ωΑ-Ω(]/.test(t) || /^[ℕℤℚℝℂ∅]$/.test(t) || /(?<![A-Za-z])[A-Za-z]_(?:[0-9A-Za-z](?![A-Za-z])|\{|\()/.test(t) || /(?<![A-Za-z])(?:[A-Za-zα-ωΑ-Ω]|[A-Z]{2,3})[\u0302\u0303\u0304\u0305\u0307]|\)[\u0303\u0304\u0305]|(?<![A-Za-zĀ-ſ])[ĀāĒēĪīŌōŪūȲȳÃãẼẽĨĩÕõŨũỸỹẋẏẍᾱŶŷ](?![A-Za-zĀ-ſ])/.test(t) || /[√^²³¹⁰⁴-⁹₀-₉ⁿⁱ⁺⁻⁼⁽⁾ₐₑₒₓₕₖₗₘₙₚₛₜᵢⱼᵣᵤᵥ₊₋₌₍₎½¼¾⅐-⅞÷∈∉⊂∪∩∅ℕℤℚℝℂˣʸᵏᵐ]/.test(t) || /[A-Za-z][′″']\(/.test(t) || /[0-9a-z)]!{1,2}[ 　]*[=＝+×<>≦≧]/.test(t) ||
        // 「n! は n の階乗」「(n − 1)! 通り」：1字の文字・カッコのあとの 階乗 だけの式。数の階乗（5! 通り）は 階乗・通り・並べ などの話のとき
        (/^(?:[a-z]|\([^()]+\))!{1,2}$/.test(t) || (/^[0-9]+!{1,2}$/.test(t) && /階乗|通り|並べ|順列|組合せ|組み合わせ/.test(text))) && !/^[A-Za-z0-9]/.test(text.slice(end, end + 1)) || /(?<![A-Za-z])[a-z][ 　]*→[ 　]*(?:[-−+]?[0-9]|∞|[a-z](?![A-Za-z]))|→[ 　]*[-−+]?∞/.test(t) || /\{[^{}|]+\|[^{}|]+\}/.test(t) || /(?<![A-Za-z])(?:arcsin|arccos|arctan|sinh|cosh|tanh|sin|cos|tan|cot|log|ln|exp)[ 　]?(?:[a-zθα-ω]|[0-9]+[a-zθα-ω])(?![A-Za-z])/.test(t) || /[∑∏∫∬∭][ 　]*[0-9A-Za-z(_^]/.test(t) || /△[A-Z]{3}(?![A-Za-z])|∠[A-Z](?:[A-Z]{2})?(?![A-Za-z])/.test(t) || absv;
      const binary = /[0-9A-Za-z)\]}²³½¼¾⅐-⅞α-ωΑ-Ω∞°\u20d7…⋯□][+×·⋅∘=＝<>＜＞÷＋－±∓≦≤≧≥≠≒≈≡∥⊥⊃⊇⊆≃≅∽][-−－±∓]?[0-9A-Za-z(\[{√½¼¾⅐-⅞α-ωΑ-Ω∞△∠|□]/.test(t.replace(/[ 　]/g, '').replace(/（/g, '(').replace(/）/g, ')'));
      const alg = !strong && isAlgebra(t);
      if (!strong && !binary && !alg) continue;
      // 引き算の記号だけでつながったもの（Q４－１－５・1－2－3 番地）は番号なので数式にしない
      // ただし文字式（13x−10y・3(5x−8)−5(2x−5)・x−3）は数式（数学検定の点字：⠼⠁⠉⠭⠔⠼⠁⠚⠽）
      if (!strong && !/[+×=＝<>＜＞÷＋±∓≦≤≧≥≠≒≈≡∥⊥⊃⊇⊆≃≅∽]/.test(t) && !alg) continue;
      if (/[A-Za-z]{3,}/.test(t.replace(MATH_FUNC_RE, '\u0391').replace(/[△∠][A-Z]+/g, '\u0391').replace(/(?<![A-Za-z])[nmk][CP][rk](?![A-Za-z])/g, '\u0391').replace(/(?<![A-Za-z])(?:d[a-z]){2,3}(?![A-Za-z])/g, '\u0391').replace(/(?<![A-Za-z])(?:[b-df-hj-np-tv-z]{3,6}|abcd?|[a-z](?:ij|ik|jk|kl|mn))(?![A-Za-z])/g, '\u0391'))) continue; // 英単語の入った語句は数式にしない（母音のない文字の積 xyx・xyz・pqr と abc も除く）（重積分の dxdy・dxdydz は除く）（関数の名前 sin・log、図形の名前 △ABC は除く）
      if (/^\+\d/.test(t)) continue; // 国際電話番号
      // 「水2L×6本×4箱」「米2kg×2袋」：かけ算の数のすぐあとに日本語の助数詞が続けば、式でなく ことば（カケル）でそろえる（広報の点字：2.5m カケル 1m イナイ）
      if (!strong && /×/.test(t) && /[0-9]$/.test(t) && /[0-9][ 　]?(?:k?[gL]|m?L|ml|cc)[ 　]*×/.test(t) && /^[本箱袋個枚人回台組缶杯皿食ケパセ]/.test(text.slice(end, end + 1))) continue;
      if (!/[0-9A-Za-z½¼¾⅐-⅞α-ωΑ-Ωℕℤℚℝℂ∅ĀāĒēĪīŌōŪūȲȳÃãẼẽĨĩÕõŨũỸỹẋẏẍᾱŶŷ]/.test(t) && !/[⁰¹²³⁴-⁹]⁄[₀-₉]/.test(t)) continue;
      spans.push({ start, end, raw: t });
    }
    // 「,」で並べた1字の文字（実数 a, b について・点 A, B）は1字ずつ式にして「,」を数学の区切り ⠂ にする（数学の点字書：⠰⠁⠂⠀⠰⠃）
    // （「,」のあとをあけたものだけ。文の中の「体操A,B,C」のような詰めた並びは日本語の読点として書く）
    const LIST_RE = /(?<![A-Za-z0-9.'’\-])[A-Za-zα-ω](?:[ 　]*,[ 　]+[A-Za-zα-ω])+(?![A-Za-z0-9'’])/g;
    while ((m = LIST_RE.exec(text))) {
      const st = m.index;
      for (const lm of m[0].matchAll(/[A-Za-zα-ω]/g)) {
        const a = st + lm.index, b = a + 1;
        if (!spans.some(sp => sp.start < b && a < sp.end)) spans.push({ start: a, end: b, raw: lm[0] });
      }
    }
    // 1字のギリシャ文字（角 θ を・定数 λ は・母平均 μ の）：ほかに数式のある文や、数学のことばのあとでは式の文字（⠰⠈⠹。数学の点字書：⟮α⟯ ノ キョーヤク）
    // （γ線・α波・βカロテンのように語に続くもの、10 Ω の単位は名前のまま）
    // （「固有値λを」「角θの」のように漢字・かなのすぐあとのものも）
    { const GS = /(?<=^|[ 　、，,（(「]|[一-鿿々ぁ-ゖァ-ヺー])[α-ωΑ-Ω](?=[ 　]|[のをはがにとでもや、，,。）)」]|$)/g;
      const MN = /(?:角|定数|変数|係数|偏角|固有値|平均|分散|偏差|波長|周波数|確率|比率|割合|角度|パラメーター|パラメータ|実数|複素数|整数|母数|位相|半径|密度|速度|角速度|加速度|応力|ひずみ|誤差|有意水準|信頼係数|回転角|中心角|定数項)[ 　]*$/;
      const hasMath = spans.some(sp => !sp.unit && !sp.chem);
      while ((m = GS.exec(text))) {
        const a = m.index, b = a + 1;
        if (spans.some(sp => sp.start < b && a < sp.end) || /[0-9０-９][ 　]*$/.test(text.slice(Math.max(0, a - 3), a))) continue;
        if (hasMath || MN.test(text.slice(Math.max(0, a - 8), a))) spans.push({ start: a, end: b, raw: m[0] });
      }
    }
    // 単位つきの数の計算（93.3 km + 100 km = 193.3 km、1 kcal = 4.184 kJ、2.0m×2.0m）は1つの式にして、単位は外字符で書く
    // （手引 第8章 理科：Ｖ＝８ｃｍ２×４ｃｍ＝３２ｃｍ３。式の中の単位は印 \ue0ee 単位 \ue0ed）
    { const UX = '(?:[kMGm]?[ΩΩ]|℃|atm|kcal|kWh|ppm|dB|mL|dL|kL|' + UNIT_EXPR + ')';
      // 数（10 の累乗の付いた 3.6 × 10⁶ も）＋単位
      const NU = '[0-9]+(?:[.．][0-9]+)?(?:[ 　]*[×][ 　]*10[⁰¹²³⁴-⁹⁻]+)?[ 　]?' + UX;
      const CH = new RegExp('(?<![0-9A-Za-z.．])' + NU + '(?:[ 　]*[+＋×÷=＝≒<>≦≧−][ 　]*' + NU + ')+(?![0-9A-Za-z²³⁻ΩΩ])', 'g');
      let m2;
      while ((m2 = CH.exec(text))) {
        let a = m2.index; const b = a + m2[0].length;
        // 前の「v = 」「W = Fs = 」「ΔT = 」も同じ式（速度 v = 72 km/h = 20 m/s）
        const pre = /(?:^|[^0-9A-Za-zα-ωΑ-Ω])((?:[A-Za-zα-ωΑ-ΩΔ][A-Za-z0-9α-ω]{0,3}[ 　]*[=＝][ 　]*)+)$/.exec(text.slice(Math.max(0, a - 40), a));
        if (pre) a -= pre[1].length;
        if (spans.some(sp => !sp.unit && (sp.start < a || sp.end > b) && sp.start < b && a < sp.end)) continue; // ほかの式とまたがるものはそのまま
        const us = [];
        const raw = (pre ? pre[1] : '') + m2[0].replace(new RegExp('([0-9⁰¹²³⁴-⁹])[ 　]?(' + UX + ')(?=$|[ 　]*[+＋×÷=＝≒<>≦≧−])', 'g'), (x, d, u) => { us.push(u); return d + '\ue0ee' + u.replace(/Ω/g, 'Ω') + '\ue0ed'; });
        if (!us.length) continue;
        // 大文字1字の単位だけの式（3V = 2A）は文字の式のこともあるので、2字以上の単位か Ω のあるときだけ（3V = 30Ω × 0.1A：手引 第8章第4節）
        if (us.every(u => /^[A-Z]$/.test(u)) && !/[ 　]/.test(m2[0].replace(/[ 　]*[+＋×÷=＝≒<>≦≧−][ 　]*/g, ''))) continue;
        for (let k = spans.length - 1; k >= 0; k--) if (spans[k].start < b && a < spans[k].end) spans.splice(k, 1);
        spans.push({ start: a, end: b, raw });
      } }
    // 「□＋3＝7 の□にあてはまる数」：空欄記号の式のある文の、ほかの □ も空欄記号（文の中では ⠰⠸⠭⠭⠇ のあと1マスあけ）
    if (/□[ 　]*[+＋\-−×÷=＝]|[+＋\-−×÷=＝][ 　]*□/.test(text)) { const BX = /□/g; let mb;
      while ((mb = BX.exec(text))) if (!spans.some(sp => sp.start <= mb.index && mb.index < sp.end)) spans.push({ start: mb.index, end: mb.index + 1, raw: '□' }); }
    // 「CPS≧10」「BMI ≧ 25」「PSA<4」：大文字の略語と数の大小の比べ（不等号だけ。「NHK=日本放送協会」の = は式にしない）
    { const AC = /(?<![A-Za-z0-9])([A-Z]{2,5})[ 　]*([≧≦≥≤<>＜＞])[ 　]*([0-9]+(?:\.[0-9]+)?)(?![0-9A-Za-z])/g; let ma;
      while ((ma = AC.exec(text))) if (!spans.some(sp => sp.start < ma.index + ma[0].length && ma.index < sp.end)) spans.push({ start: ma.index, end: ma.index + ma[0].length, raw: ma[0] }); }
    // 点 A'・直線 l'・メッセージ m'（1字の文字のダッシュ）：日本語が続くときは式（A′ ⠰⠠⠁⠤）。英語のアポストロフィ（don't・I'm）は字が続くので除く
    { const PR = /(?<![A-Za-z0-9'’′])([A-Za-z])(['’′]{1,2}|″)(?=[ぁ-ゖァ-ヺ一-鿿々、。，．,)）」』 　]|$)/g; let mp;
      while ((mp = PR.exec(text))) if (!spans.some(sp => sp.start < mp.index + mp[0].length && mp.index < sp.end)) spans.push({ start: mp.index, end: mp.index + mp[0].length, raw: mp[1] + mp[2].replace(/['’]/g, '′') }); }
    // 対になる開きカッコのない閉じカッコで始まる式（割合（注）＋1％ の「）＋1」）は、閉じカッコを式に入れない。残りが符号つきの数だけなら式にしない
    for (let k = spans.length - 1; k >= 0; k--) {
      const sp = spans[k], r = String(sp.raw);
      if (!/^[）)]/.test(r) || sp.unit || sp.chem) continue;
      const rest = r.replace(/^[）)][ 　]*/, '');
      if (/^[+＋\-−－±]?[ 　]*[0-9]+(?:[.．][0-9]+)?$/.test(rest) || !rest) { spans.splice(k, 1); continue; }
      sp.start += r.length - rest.length; sp.raw = rest;
    }
    spans.sort((a, b) => a.start - b.start);
    // 式のすぐあとの単位（g = 9.8 m/s²・R = 8.31 J/(mol·K)・F = 2.0 N）は式の中の単位にする（単位を含む関係式。手引 第8章第4節）
    for (let k = 0; k + 1 < spans.length; k++) {
      const a = spans[k], b = spans[k + 1];
      if (a.unit || a.chem || !b.unit || !String(b.raw).startsWith('\ue0ef') || !/^[ 　]*$/.test(text.slice(a.end, b.start))) continue;
      if (!/[0-9]$/.test(a.raw) || !/[=＝≒<>＜＞≦≧≤≥+＋×÷−]/.test(a.raw) || /[\ue0f0\ue0f5]/.test(a.raw)) continue;
      a.raw += '\ue0ee' + String(b.raw).slice(1) + '\ue0ed'; a.end = b.end; spans.splice(k + 1, 1); k--;
    }
    // 「,」で続く2つの式（x = 1, y = 2）は、前の式に「,」を入れる（数学の点字書：⠰⠭⠒⠒⠼⠉⠂⠀⠰⠽⠒⠒⠼⠛）
    for (let k = 0; k + 1 < spans.length; k++) {
      const a = spans[k], b = spans[k + 1];
      if (a.unit || a.chem || b.unit || b.chem) continue;
      if (/^,[ 　]*$/.test(text.slice(a.end, b.start))) { a.raw += ','; a.end += 1; }
    }
    // 行列の文（行列 A, B について AB ≠ BA）：大文字の並びは文字の積なので1字ずつ大文字符（『線形代数30講』：⠰⠠⠁⠠⠃⠨⠒⠠⠃⠠⠁）。印 \ue0f5 を付ける
    if (/行列|固有値|固有ベクトル|線形写像|線型写像|一次変換|線形変換|線型変換/.test(text) || (RUBY_MAP && RUBY_MAP.get('\u0003matrix'))) for (const sp of spans) if (!sp.unit && !sp.chem && /[A-Z]{2}/.test(sp.raw)) sp.raw = '\ue0f5' + sp.raw;
    return spans;
  }

  // ---------- URL・メールアドレス：アドレス囲み符号 ⠠⠦ … ⠠⠴ の中を情報処理用点字で書く ----------
  // 英字は外字符なし、数字は数符から。数字のあとの a〜j は ⠰ で英字に戻す。続きの行は ⠈ から書く
  // （記号は文部科学省『点字学習指導の手引』表 8-7-1「英字系のキャラクターの点字記号」を図から1マスずつ読んだもの）
  const INFO_SYM = { __proto__: null, ':': '⠐⠂', '/': '⠌', '.': '⠲', '-': '⠤', '_': '⠐⠤', '@': '⠪', '?': '⠐⠦', '=': '⠒⠒', '#': '⠩', '&': '⠯',
    '+': '⠬', '%': '⠻', '~': '⠐⠉', ',': '⠂', '!': '⠖', '*': '⠡', "'": '⠄', '(': '⠦', ')': '⠴', '"': '⠶', '$': '⠹', ';': '⠆', '<': '⠔⠔', '>': '⠢⠢',
    '[': '⠷', '\\': '⠫', '¥': '⠫', ']': '⠾', '^': '⠘', '`': '⠐⠑', '{': '⠣', '|': '⠳', '}': '⠜', ' ': '⠀' };
  const REV_INFO = { __proto__: null }; for (const k in INFO_SYM) if (!REV_INFO[INFO_SYM[k]]) REV_INFO[INFO_SYM[k]] = k;
  const URL_RE = /(?:https?:\/\/|www\.)[A-Za-z0-9\-._~:/?#\[\]@!$&'()*+,;=%]+|[A-Za-z0-9._%+\-]+@[A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)+/g;
  // 1文字ずつの点字（折り返しのため）
  // 大文字が2字以上続き、英字の小文字が続かないところは二重大文字符 ⠠⠠（点字の手本：⠠⠠ 1,866・1字ずつ 7）。
  // 小文字が続くところは1字ずつ ⠠（210）。数字のあとの大文字は外字符なしで ⠠ から（680：42）
  function infoUnits(str) {
    const units = []; let num = false, capRun = 0;
    const a = Array.from(str);
    for (let i = 0; i < a.length; i++) {
      const ch = a[i];
      let c = '';
      if (isDigit(ch)) { if (!num) c += SIGN.NUM; num = true; capRun = 0; c += DIGIT[ch]; }
      else if (/[A-Za-z]/.test(ch)) {
        const lc = ch.toLowerCase(), up = ch !== lc;
        if (num && !up && 'abcdefghij'.includes(lc)) c += SIGN.FOREIGN;
        num = false;
        if (up && !capRun) {
          let j = i; while (j < a.length && /[A-Z]/.test(a[j])) j++;
          if (j - i >= 2 && !/[a-z]/.test(a[j] || '')) { c += SIGN.CAP + SIGN.CAP; capRun = j - i; }
          else c += SIGN.CAP;
        } else if (up && capRun) { /* ⠠⠠ の続き */ }
        if (capRun) capRun--;
        c += LETTER[lc];
      } else { c += INFO_SYM[ch] || SIGN.UNKNOWN; capRun = 0; if (ch !== '.' && ch !== ',') num = false; }
      units.push({ text: ch, cells: c });
    }
    return units;
  }
  // s[i] から読み、⠠⠴（または ⠴）で閉じる。戻り値 [文字列, 次の位置, 閉じたか]
  function infoFromBraille(s, i) {
    let out = '', num = false, cap = false, capAll = false;
    // 囲みの閉じ ⠠⠴ が同じ行のあとにあれば、あいだの1マスあけは半角の間隔（プログラムの文 int x = 1;）
    let close = -1; for (let k = i; k < s.length && k < i + 400; k++) { if (s[k] === '⠠' && s[k + 1] === '⠦') break; if (s[k] === '⠠' && s[k + 1] === '⠴') { close = k; break; } }
    for (; i < s.length; i++) {
      const c = s[i], n1 = s[i + 1];
      if (c === '⠴' && !((out.match(/\(/g) || []).length > (out.match(/\)/g) || []).length)) return [out, i + 1, true]; // 開いた ( があれば ⠴ は )
      if (c === '⠠' && n1 === '⠴') return [out, i + 2, true];
      if (c === '⠀') { if (close > i) { out += ' '; num = false; cap = false; capAll = false; continue; } return [out, i, false]; }
      if (c === '⠼') { num = true; capAll = false; continue; }
      if (c === '⠰') { num = false; capAll = false; continue; }
      if (c === '⠠' && n1 === '⠠') { capAll = true; num = false; i++; continue; } // 二重大文字符：英字の続くかぎり大文字
      if (c === '⠠') { cap = true; num = false; continue; } // 大文字符のあとは数字でなく英字（4B）
      if (num && REV_DIGIT[c] !== undefined) { out += REV_DIGIT[c]; continue; }
      const two = c + (n1 || '');
      if (REV_INFO[two] && two.length === 2 && (c === '⠐' || c === '⠒' || c === '⠔' || c === '⠢')) { out += REV_INFO[two]; i++; capAll = false; if (REV_INFO[two] !== '.') num = false; continue; }
      if (REV_LETTER[c]) { out += cap || capAll ? REV_LETTER[c].toUpperCase() : REV_LETTER[c]; cap = false; num = false; continue; }
      if (REV_INFO[c]) { out += REV_INFO[c]; capAll = false; if (c !== '⠲' && c !== '⠂') num = false; continue; }
      out += c; // 読めない点はそのまま
    }
    return [out, i, false];
  }

  function kanaToBraille(line) {
    // かなを手で直すときに [ ] や / / で発音記号を書いても、発音記号の点字にする
    // （すでに ⟪ ⟫・⟬ ⟭・⟦ ⟧ で囲んだところはそのまま）
    // かなを直接直したときも、数式（y=2x+1）は数学点字にする
    // 外国語の文書の行（行の頭に DOC_MARK）は、その言語の点字にする
    if (line && String(line).charCodeAt(0) === 0xe0f1) return foreignLine(String(line).slice(1));
    const wrapMath = t => { const sp = findMath(t); let o = '', p0 = 0; for (const x of sp) { o += t.slice(p0, x.start) + '⟮' + x.raw + '⟯'; p0 = x.end; } return o + t.slice(p0); };
    line = String(line || '').split(/(⟪[^⟫]*⟫|⟬[^⟭]*⟭?|⟦[^⟧]*⟧|⟮[^⟯]*⟯)/).map((part, k) => k % 2 ? part : (/https?:|www\.|@/.test(part) ? part : wrapMath(part))
      .replace(URL_RE, m => { const t = /[.,;:!?)\]]+$/.exec(m); const tail = t ? t[0] : ''; return '⟬' + m.slice(0, m.length - tail.length) + '⟭' + tail; }) // アドレス（手で書いたときも）
      .replace(IPA_RE, (m, a, b, c, d) => { const t = a || b || c || d; return isIpaText(t) ? '⟦' + (c || d ? IPA_SLASH : '') + t + '⟧' : m; })
      // 2文字以上の英語の語が2つ以上ある語句は外国語引用符（A B C・FAX 261 は1語ずつ外字符）
      // （数字で始まる語 1053kHz は英語の語に数えない：AM 1053kHz は外字符で書く。名古屋市会だより）
      .replace(EN_PHRASE_RE, m => m.split(/ +/).filter(w => !/^[0-9]/.test(w) && (w.match(/[A-Za-zÀ-ÖØ-öø-ɏḀ-ỿ]/g) || []).length >= 2).length >= 2 ? '⟪' + m + '⟫' : m)
      // 1語でも、英単語なら外国語引用符（略語・単位は外字符のまま）
      .split(/(⟪[^⟫]*⟫)/).map((q, j) => j % 2 ? q : q.replace(EN_WORD_RE, w => enQuoteWord(w) ? '⟪' + w + '⟫' : w)).join('')).join('');
    // 前の行から続くアドレスの印 ↪ は、記号の読み替えで矢印にならないように先に置き換える
    // 式の中の太字の大文字（𝐕：点字 ⠸⠠⠧ から読んだもの）は、文字をそろえる直しで V にしない（\ue0c1＋字 にして、あとで戻す）
    const bold = x => x.replace(/⟮[^⟯]*⟯/g, m => m.replace(/[\u{1d400}-\u{1d419}]/gu, c => '\ue0c1' + String.fromCharCode(0x41 + c.codePointAt(0) - 0x1d400)));
    const s = Array.from(normalizeInput(toKatakana(normalizeChars(bold(line).replace(/⟬↪/g, '⟬\ue0f2').replace(/⟪↪/g, '⟪\ue0f3').replace(/↩⟫/g, '\ue0f4⟫')))).replace(/\ue0c1([A-Z])/g, (m, c) => String.fromCodePoint(0x1d400 + c.charCodeAt(0) - 0x41)));
    let out = '';
    const unknown = [];
    const bad = []; // 変換できなかった文字の、点字列での位置
    let inNum = false, inLatin = false, latinCapAll = false, latinCapEnd = -1, latinCapStart = -1;
    const parens = []; // 開いている丸カッコ（true＝カッコの中のカッコ）
    // 表示用：かなの1単位（1文字、拗音なら2文字）と、それに対応する点字のマスの組
    const units = [];
    let ui = 0, uo = 0;
    const flush = upto => {
      if (upto > ui) units.push({ text: s.slice(ui, upto).join(''), cells: out.slice(uo) });
      ui = upto; uo = out.length;
    };
    for (let i = 0; i < s.length; i++) {
      flush(i);
      const c = s[i];
      const next = s[i + 1];
      if (c === '⟪') { // 英語の語句（⟪ ⟫ の中）
        let j = i + 1;
        while (j < s.length && s[j] !== '⟫') j++;
        let inner = s.slice(i + 1, j).join('');
        const contQ = inner[0] === '\ue0f3', openQ = inner.slice(-1) === '\ue0f4';
        inner = inner.replace(/[\ue0f3\ue0f4]/g, '');
        out += (contQ ? '' : '⠦') + englishBraille(inner, EN_UEB, EN_G2, true) + (openQ ? '' : '⠴');
        // 閉じの ⠴ のあとに仮名（助詞など）が続くときは1マスあける（公式の点字データ：あける 986・続ける 17）
        if (s[j + 1] && isKana(s[j + 1])) out += SIGN.BLANK;
        inNum = false; inLatin = false;
        i = j;
        continue;
      }
      if (c === '⟮') { // 数式（⟮ ⟯ の中）
        let j = i + 1;
        while (j < s.length && s[j] !== '⟯') j++;
        const cells = mathBraille(s.slice(i + 1, j).join(''));
        units.push({ text: s.slice(i, j + 1).join(''), cells });
        out += cells;
        inNum = false; inLatin = false;
        i = j; ui = j + 1; uo = out.length;
        continue;
      }
      if (c === '⟬') { // URL・メールアドレス（⟬ ⟭ の中）
        let j = i + 1;
        while (j < s.length && s[j] !== '⟭') j++;
        const cont = s[i + 1] === '↪' || s[i + 1] === '\ue0f2'; // 前の行から続くアドレス（行頭に ⠈）
        units.push({ text: cont ? '⟬↪' : '⟬', cells: cont ? '⠈' : '⠠⠦' });
        out += cont ? '⠈' : '⠠⠦';
        let inner = s.slice(i + (cont ? 2 : 1), j).join(''), trail = '';
        if (s[j] !== '⟭') { const m = /[ 　⠀]+$/.exec(inner); if (m) { trail = m[0]; inner = inner.slice(0, -trail.length); } } // 閉じていないアドレスの行末のあきは、ふつうのあき
        for (const u of infoUnits(inner)) { units.push({ text: u.text, cells: u.cells, url: true }); out += u.cells; }
        if (s[j] === '⟭') { units.push({ text: '⟭', cells: '⠠⠴' }); out += '⠠⠴'; }
        if (trail) { units.push({ text: trail, cells: '⠀'.repeat(trail.length) }); out += '⠀'.repeat(trail.length); }
        inNum = false; inLatin = false;
        i = j; ui = j + 1; uo = out.length;
        continue;
      }
      if (c === '⟦') { // 発音記号（⟦ ⟧ の中）
        let j = i + 1;
        while (j < s.length && s[j] !== '⟧') j++;
        const inner = s.slice(i + 1, j).join('');
        const r = inner[0] === IPA_SLASH ? ipaToBraille(inner.slice(1), '/') : ipaToBraille(inner, '[');
        if (r.unknown.length) { unknown.push(i); bad.push(Array.from(out).length); }
        out += r.cells;
        inNum = false; inLatin = false;
        i = j;
        continue;
      }
      // 日本語の文の中の外国の文字（ハングル・キリル文字など）：外国語の点字パックがあれば、その言語の点字を外国語引用符で囲む
      const sc = scriptOf(c);
      if (sc && (scriptTable(sc) || BUILTIN_SCRIPT[sc])) {
        let j = i + 1;
        while (j < s.length && (scriptOf(s[j]) === sc || /\p{M}/u.test(s[j]) || (/[ \u3000,.'!?\-]/.test(s[j]) && j + 1 < s.length && scriptOf(s[j + 1]) === sc))) j++;
        const run = s.slice(i, j).join('');
        let fc = null;
        if (sc !== 'greek' || Array.from(run.replace(/[^\p{L}]/gu, '')).length >= 4) { // ギリシャ文字は4字以上の語だけ（1〜3字は文字の名前で読む）
          if (scriptTable(sc)) { try { fc = XL.forward(run, scriptTable(sc)); } catch (e) { fc = null; } }
          else if (BUILTIN_SCRIPT[sc]) fc = BUILTIN_SCRIPT[sc].cells(run);
        }
        if (fc === '' && BUILTIN_SCRIPT[sc] && !scriptTable(sc)) { units.push({ text: run, cells: '' }); i = j - 1; ui = j; uo = out.length; continue; } // ҂ だけ：省く
        if (fc) {
          fc = '⠦' + fc.replace(/[ \u00a0]/g, '⠀') + '⠴' + (s[j] && isKana(s[j]) ? SIGN.BLANK : '');
          units.push({ text: run, cells: fc });
          out += fc;
          inNum = false; inLatin = false;
          i = j - 1; ui = j; uo = out.length;
          continue;
        }
      }
      if (isSpace(c)) { out += SIGN.BLANK; inNum = false; inLatin = false; continue; }
      if (c === '\ue0e9') { // 遺伝子の記号：1字ずつ大文字符か外字符（⠰⠠⠁⠰⠁⠠⠃⠰⠃）
        let j = i + 1; while (j < s.length && /[A-Za-z]/.test(s[j])) j++;
        out += SIGN.FOREIGN + s.slice(i + 1, j).map((ch, k) => (ch !== ch.toLowerCase() ? SIGN.CAP : k ? SIGN.FOREIGN : '') + LETTER[ch.toLowerCase()]).join('');
        if (s[j] && isKana(s[j])) out += SIGN.TSUNAGI;
        inLatin = true; inNum = false; i = j - 1; continue;
      }
      // 年号の略（'80年代）：数符のあとにアポストロフィ（⠼⠄⠓⠚。日本点字委員会『日本の点字』）
      if ((c === "'" || c === '’') && next && isDigit(next) && !inNum && !inLatin) { out += SIGN.NUM + '⠄'; inNum = true; continue; }
      if (c === '.' && next && isDigit(next) && !inNum && !inLatin && !isDigit(s[i - 1] || '')) { out += SIGN.NUM + '⠂'; inNum = true; continue; } // .5（⠼⠂⠑）
      if (isDigit(c)) {
        if (!inNum) out += SIGN.NUM;
        inNum = true;
        out += DIGIT[c];
        continue;
      }
      if (inNum && (c === ',' || c === '.') && next && isDigit(next)) {
        out += c === ',' ? '⠄' : '⠂';
        continue;
      }
      if (c === '・' && inNum && next && isDigit(next)) { inNum = false; continue; } // 2・3 → 数2数3
      if (isLatin(c)) {
        // 英字の語の中でも、数字のあとの英字は外字符から（G221AKS ⠰⠠⠛⠼⠃⠃⠁⠰⠠⠠⠁⠅⠎、F6F、WKT41S。日点図の用具カタログ・千葉県文書館）
        if ((!inLatin || inNum) && s[i - 1] !== '\u02bc') {
          let j = i;
          while (j < s.length && isLatin(s[j])) j++;
          const run = s.slice(i, j).join('');
          latinCapAll = run.length > 1 && run === run.toUpperCase();
          // 頭の大文字の続き＋小文字（SDGs）：⠰⠠⠠ SDG ⠰ s
          // （小文字が複数形の s でないとき（MHz・GHz）は1字ずつの大文字符：⠰⠠⠍⠠⠓⠵。名古屋市会だより）
          const pm = /^([A-Z]{2,})(s)$/.exec(run);
          latinCapEnd = pm ? i + pm[1].length : -1;
          if (pm) latinCapAll = true;
          // 小文字のあとの語末の大文字の続き（eGFR・iOS）は、そこから二重大文字符（点字の手本 70：0）
          const tm = !pm && !latinCapAll && /^(.*[a-z])([A-Z]{2,})$/.exec(run);
          latinCapStart = tm ? i + tm[1].length : -1;
          out += SIGN.FOREIGN + (latinCapAll ? SIGN.CAP + SIGN.CAP : '');
        }
        if (i === latinCapEnd) { out += SIGN.FOREIGN; latinCapAll = false; }
        if (i === latinCapStart) { out += SIGN.CAP + SIGN.CAP; latinCapAll = true; latinCapStart = -1; }
        inLatin = true; inNum = false;
        const upper = c !== c.toLowerCase();
        const base = /[A-Za-z]/.test(c) ? c : accBase(c);
        let accMark = base !== c;
        while (s[i + 1] && /\p{M}/u.test(s[i + 1])) { accMark = true; i++; } // 1字にできないアクセント（q\u0307 など）も、アクセント符を前に
        out += (upper && !latinCapAll ? SIGN.CAP : '') + (accMark ? '⠈' : '') + LETTER[base.toLowerCase()];
        if (s[i + 1] === '\u02bc') continue;
        if (next && !isLatin(next) && isKana(next)) out += SIGN.TSUNAGI; // 英字と仮名の間はつなぎ符
        continue;
      }
      if (isKana(c)) {
        if (inNum && NUMLIKE_KANA.has(c) && !/^[ャュョァィゥェォヮ]$/.test(next || '')) out += SIGN.TSUNAGI; // 拗音・特殊音（1リョー ⠼⠁⠈⠚⠒）は前置の点で始まるので、つなぎ符はいらない
        inNum = false; inLatin = false;
        const pair = c + (next || '');
        let done = false;
        for (const [prefix, table] of COMBOS) {
          if (table[pair]) { out += prefix + BASE[table[pair]]; i++; done = true; break; }
        }
        if (done) continue;
        if (BASE[c]) { out += BASE[c]; continue; }
        if (DAKU_SRC[c]) { out += '⠐' + BASE[DAKU_SRC[c]]; continue; }
        if (HANDAKU_SRC[c]) { out += '⠠' + BASE[HANDAKU_SRC[c]]; continue; }
        // 前の字と同じ母音の小書きの ァィゥェォ（ねぇ・わぁ・ああぁ）は、のばす音なのでふつうの仮名で書く（点字の手本：ネエ 5,667・ネ＋小書きのエ 0）。
        // テゥ・メァのような音を表す小書きは、日本点字委員会の資料のとおり ⠘＋母音
        if (/^[ァィゥェォ]$/.test(c) && i > 0 && kanaVowel(s[i - 1]) === SMALL[c]) { out += BASE[SMALL[c]]; continue; }
        if (SMALL[c]) { out += '⠘' + BASE[SMALL[c]]; continue; }
        if (c === 'ヵ') { out += BASE['カ']; continue; }
        if (c === 'ヶ') { out += BASE['ケ']; continue; }
      }
      // 数字のあいだのスラッシュは前に外字符（血圧は125/85 ⠼⠁⠃⠑⠰⠌⠼⠓⠑。手引 第6章）
      if ((c === '/' || c === '／') && inNum && next && isDigit(next)) { out += SIGN.FOREIGN + '⠌'; inNum = false; continue; }
      // mg/dl・L/C・DOS/V：英字のあいだのスラッシュは ⠌ で、外字符を書き直さない（点字の手本 18：0）
      if ((c === '/' || c === '／') && inLatin && next && isLatin(next)) {
        out += '⠌';
        let j = i + 1; while (j < s.length && isLatin(s[j])) j++;
        const run = s.slice(i + 1, j).join('');
        latinCapAll = run.length > 1 && run === run.toUpperCase(); latinCapEnd = -1;
        if (latinCapAll) out += SIGN.CAP + SIGN.CAP;
        continue;
      }
      inNum = false; inLatin = false;
      // 点線：「……」は ⠂⠂⠂。目次などの長い点線（3字以上）は長さをそのまま残す
      if (c === '…' || c === '‥') {
        let k = 1;
        while (s[i + 1] === '…' || s[i + 1] === '‥') { i++; k++; }
        // 「…………」も ⠂⠂⠂（点字の手本：3マス 44,221・4〜5マス 359）。目次のようにあとにページの数が来る点線と、6字以上の点線は長さを残す
        let q = i + 1; while (s[q] === ' ' || s[q] === '　' || s[q] === '⠀') q++;
        out += k >= 6 || (k > 3 && isDigit(s[q] || '')) ? '⠂'.repeat(k) : '⠂⠂⠂'; continue;
      }
      if (c === '―' || c === '─' || c === '—') {
        while (s[i + 1] === '―' || s[i + 1] === '─' || s[i + 1] === '—') i++;
        out += '⠒⠒'; continue;
      }
      if (c === '━') { out += '⠒'; continue; } // 線（点字を読み込んだときの長い棒線・枠線）
      // 注記符：※1 → ⠰⠼⠁⠆
      if (c === '※' && next && isDigit(next)) { // 注の番号は1〜2桁（※2018 は注記符にしない）
        let j = i + 1, d = '';
        while (j < s.length && isDigit(s[j])) d += DIGIT[s[j++]];
        if (d.length <= 2) { out += '⠰⠼' + d + '⠆'; i = j - 1; continue; }
      }
      // 空欄符号：（ ）
      if (c === '（' || c === '(') {
        let j = i + 1;
        while (j < s.length && (s[j] === '＿' || s[j] === '_')) j++;
        if (s[j] === '）' || s[j] === ')') { out += '⠸⠭⠭⠇'; i = j; continue; }
      }
      if (c === '～' || c === '〜' || c === '~') { out += '⠤⠤'; continue; }
      if (c === '"') { out += '⠰⠄'; continue; }
      // 丸カッコ：カッコの中のカッコは第2の形（⠰⠶ … ⠶⠆）にする
      if (c === '（' || c === '(') { out += parens.length ? '⠰⠶' : '⠶'; parens.push(parens.length > 0); inNum = false; inLatin = false; continue; }
      if (c === '）' || c === ')') { out += parens.pop() ? '⠶⠆' : '⠶'; inNum = false; inLatin = false; continue; }
      if (PUNCT[c]) { out += PUNCT[c]; continue; }
      if (c >= '⠀' && c <= '⣿') { out += c; continue; } // すでに点字
      if (c === '\u02bc' || c === "'") { out += '⠄'; inLatin = /[A-Za-z]/.test(next || ''); continue; } // アポストロフィ
      if (READ[c] !== undefined) { // かなを直接直したときも、記号は読みに置き換える
        const r = kanaToBraille(READ[c]);
        out += r.cells; continue;
      }
      if (/[\u0370-\u03ff\u1f00-\u1fff]/.test(c) && READ[c.normalize('NFD')[0]] !== undefined) { out += kanaToBraille(READ[c.normalize('NFD')[0]]).cells; continue; } // ά など
      // 記号・絵文字の表（かなを直接直して記号を入れたとき）
      const sq = SYMSEQ.size ? symSeqAt(s, i) : null;
      const sy = sq ? [sq.kind, sq.val] : SYM.get(c);
      if (sy && sy[0] !== 'i') {
        if (sq) i += sq.len - 1;
        const [kind, val] = sy;
        if (kind === 'd') { if (SYM_DESC) out += '⠶⠶' + kanaToBraille(val).cells + '⠶⠶'; continue; }
        if (kind === 'l') { out += '⠒⠒'; continue; }
        if (kind === 'x' || kind === 'X') continue;
        out += kanaToBraille(kind === 'o' ? ' ' + val + ' ' : val).cells.replace(/^⠀+|⠀+$/g, m => kind === 'o' ? '⠀' : '');
        continue;
      }
      if (/\p{M}/u.test(c) || c === '\u200d' || (c >= '\u{e0020}' && c <= '\u{e007f}') || (c >= '\u{1f3fb}' && c <= '\u{1f3ff}')) continue; // 前の字に付く記号・絵文字の部品は省く
      if (isPictograph(c)) { if (SYM_DESC) out += '⠶⠶' + kanaToBraille('エモジ').cells + '⠶⠶'; continue; } // 名前のわからない絵文字
      if (c === '\u200d' || c === '\ufe0f') continue;
      if (/[\u2460-\u2473\u3251-\u325f\u32b1-\u32bf\u2776-\u2793\u24eb-\u24ff\u3248-\u324f]/.test(c)) { out += kanaToBraille('（' + circledNumber(c.codePointAt(0)) + '）').cells; continue; }
      // 発音記号の字（ʃ・ᵊ など、文の中に1字だけ残ったもの）
      if (IPAB[c] !== undefined || ipaGen(c) || IPA_STRONG.test(c)) { const r = ipaToBraille(c, '['); out += r.cells; if (r.unknown.length) { unknown.push(i); bad.push(Array.from(out).length); } continue; }
      if (c === '〇') { out += PUNCT['○']; continue; } // 読めなかった 〇 は丸の伏せ字
      const nk = c.normalize('NFKC');
      if (nk !== c && nk.length <= 4) { out += kanaToBraille(nk).cells; continue; }
      unknown.push(i);
      bad.push(Array.from(out).length);
      out += SIGN.UNKNOWN;
    }
    flush(s.length);
    return { cells: out, unknown: unknown.map(i => s[i]), bad, units };
  }

  // ---------- 点字 → かな ----------
  const REV_BASE = { __proto__: null };
  for (const k in BASE) REV_BASE[BASE[k]] = k;
  const REV_COMBO = { __proto__: null }; // prefix -> {baseCell: kana2}
  for (const [prefix, table] of COMBOS) {
    REV_COMBO[prefix] = {};
    for (const k in table) REV_COMBO[prefix][BASE[table[k]]] = k;
  }
  const REV_DAKU = { __proto__: null }; for (const k in DAKU_SRC) REV_DAKU[BASE[DAKU_SRC[k]]] = k;
  const REV_HANDAKU = { __proto__: null }; for (const k in HANDAKU_SRC) REV_HANDAKU[BASE[HANDAKU_SRC[k]]] = k;
  const REV_SMALL = { __proto__: null }; for (const k in SMALL) REV_SMALL[BASE[SMALL[k]]] = k;
  const REV_DIGIT = { __proto__: null }; for (const k in DIGIT) REV_DIGIT[DIGIT[k]] = k;
  const REV_LETTER = { __proto__: null }; for (const k in LETTER) REV_LETTER[LETTER[k]] = k;

  // 数学点字の語を墨字の式に戻す（w は1語の点字の配列）
  const REV_LOW = { __proto__: null }; for (const k in LOW_DIGIT) REV_LOW[LOW_DIGIT[k]] = k;
  const SUB_OF = d => String.fromCharCode(0x2080 + +d);
  const SUP_OF = d => ({ '1': '¹', '2': '²', '3': '³' })[d] || String.fromCharCode(0x2070 + +d);
  const VULGAR_OF = { __proto__: null }; for (const k in VULGAR) VULGAR_OF[VULGAR[k].join('/')] = k;
  const REV_GREEK = { __proto__: null }; for (const k in GREEK_LETTER) if (!REV_GREEK[GREEK_LETTER[k]] && k !== 'ς' && k !== 'ϕ') REV_GREEK[GREEK_LETTER[k]] = k;
  function mathFromBraille(w) {
    let i = w[0] === '⠰' ? 1 : 0;
    mathFromBraille.stop = -1;
    function element(numMode) {
      const c = w[i];
      // ∀ ⠨⠄・∃ ⠨⠢・∇ ⠨⠚（筑波技短の対照表）：あとの要素の前につく記号
      // 発散・回転 ∇·F・∇×F は ∇ のあとが演算の記号（· ⠄・× ⠡）なので ∇ だけで1つの要素
      if (c === '⠨' && /[⠄⠢⠚]/.test(w[i + 1] || '')) { const sym = { '⠄': '∀', '⠢': '∃', '⠚': '∇' }[w[i + 1]]; i += 2; if (sym === '∇' && /[⠄⠡]/.test(w[i] || '')) return sym; const r = element(numMode); return r === null ? null : sym + r; }
      // 左肩の t（転置行列 ᵗA ⠘⠞⠠⠁。『線形代数30講』）
      if (c === '⠸' && w[i + 1] === '⠭' && w[i + 2] === '⠭' && w[i + 3] === '⠇') { i += 4; return '□'; } // 空欄記号
      // 左肩の数（質量数 ¹⁴C ⠘⠼⠁⠙⠠⠉）
      if (c === '⠘' && w[i + 1] === '⠼' && /^⠘⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]+⠠[⠁-⠵]/.test(w.slice(i, i + 10).join(''))) {
        i += 2; let d = ''; while (REV_DIGIT[w[i]] !== undefined) d += REV_DIGIT[w[i++]];
        const r = element(numMode); return r === null ? null : Array.from(d).map(x => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+x]).join('') + r;
      }
      if (c === '⠘' && w[i + 1] === '⠞' && w[i + 2] === '⠠' && /[⠁-⠵]/.test(w[i + 3] || '')) { i += 2; const r = element(numMode); return r === null ? null : 'ᵗ' + r; }
      if (c === '⠼') {
        i++; let d = '';
        for (;;) {
          if (REV_DIGIT[w[i]] !== undefined) d += REV_DIGIT[w[i++]];
          else if (w[i] === '⠂' && REV_DIGIT[w[i + 1]] !== undefined) { d += '.'; i++; }
          else break;
        }
        // 帯分数 1⠷1⠌7⠾：分数の文字（⅐）がなければ上付きと下付きの数字で書く（1¹⁄₇。11/7 と続けて読まない）
        if (w[i] === '⠷' && /^\d+$/.test(d)) {
          const save = i; const f = element();
          const m = /^(\d+)\/(\d+)$/.exec(f || '');
          if (m) return d + Array.from(m[1]).map(x => '⁰¹²³⁴⁵⁶⁷⁸⁹'[x]).join('') + '⁄' + Array.from(m[2]).map(x => '₀₁₂₃₄₅₆₇₈₉'[x]).join('');
          if (f && VULGAR[f]) return d + f;
          i = save;
        }
        return d;
      }
      if (c === '⠦') { // 半開区間 (0, 1] は ⠾⠄ で閉じる（中に ⠂⠀ があり、⠴ より先に ⠾⠄ が来るとき）
        let d = 0, comma = false, ho = false;
        for (let j = i + 1; j < w.length && j < i + 60; j++) { if (w[j] === '⠦') d++; else if (w[j] === '⠴') { if (d === 0) break; d--; } else if (w[j] === '⠂' && w[j + 1] === '⠀' && d === 0) comma = true; else if (w[j] === '⠾' && w[j + 1] === '⠄' && d === 0) { ho = comma; break; } }
        i++; const t = seq(ho ? '⠾⠄' : '⠴'); if (ho && w[i] === '⠾' && w[i + 1] === '⠄') { i += 2; return '(' + t + ']'; }
        if (w[i] === '⠴') i++; return '(' + t + ')';
      }
      if (c === '⠶' && w.indexOf('⠶', i + 1) > i + 1) { // ことばの式の日本語（⠶ 仮名 ⠶）
        const j = w.indexOf('⠶', i + 1); const inner = w.slice(i + 1, j).join('');
        // 単位を含む関係式の数と単位（⠶⠼⠉⠰⠠⠧⠶ 3V。手引 第8章第4節）：数のあとに単位の印を付けて読む（書くときにまた ⠶ でくくる）
        const q = /^⠼([⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]+(?:⠂[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]+)?)⠰(.+)$/.exec(inner);
        if (q) { const u = unitFromCells(q[2]); if (u && (UNIT_FULL_RE.test(u) || SIMPLE_UNIT_RE.test(u) || UNIT_ANY_RE.test(u))) { i = j + 1; return Array.from(q[1]).map(x => x === '⠂' ? '.' : REV_DIGIT[x]).join('') + '\ue0ee' + u + '\ue0ed'; } }
        // 10 の累乗の付いた数と単位（⠶⠼⠉⠂⠋⠡⠼⠁⠚⠘⠼⠋⠰⠠⠚⠶ 3.6 × 10⁶ J）
        const qe = /^⠼([⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]+(?:⠂[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]+)?)⠡⠼⠁⠚⠘⠼([⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]+)⠰(.+)$/.exec(inner);
        if (qe) { const u = unitFromCells(qe[3]); if (u && (UNIT_FULL_RE.test(u) || SIMPLE_UNIT_RE.test(u) || UNIT_ANY_RE.test(u))) { i = j + 1; const dg = x => Array.from(x).map(c => c === '⠂' ? '.' : REV_DIGIT[c]).join(''); return dg(qe[1]) + '×10' + Array.from(dg(qe[2])).map(x => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+x]).join('') + '\ue0ee' + u + '\ue0ed'; } }
        const qk = /^⠼([⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]+(?:⠂[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]+)?)([^⠰⠼⠀].*)$/.exec(inner);
        if (qk && !/[⠼⠰⠀]/.test(qk[2])) { const k = brailleToKana(qk[2]), kk = (typeof k === 'string' ? k : k.kana); if (/^[ァ-ヺー]+$/.test(kk)) { i = j + 1; return Array.from(qk[1]).map(x => x === '⠂' ? '.' : REV_DIGIT[x]).join('') + '\ue0ee' + kk + '\ue0ed'; } }
        // 語と単位（⠶でんあつ⠀⠰⠠⠧⠶ 電圧［V］）
        const wu = /^(.+)⠀⠰((?:⠠?[⠁-⠵]|⠨⠺|⠈⠍|[⠌⠄⠣⠩])+)$/.exec(inner);
        if (wu) { const u = unitFromCells(wu[2]); if (u && !/⠀/.test(wu[1])) { i = j + 1; const k = brailleToKana(wu[1]); return '（' + (typeof k === 'string' ? k : k.kana).replace(/[⟮⟯]/g, '') + ' ' + u + '）'; } }
        i = j + 1;
        const k = brailleToKana(inner); return '（' + (typeof k === 'string' ? k : k.kana).replace(/[⟮⟯]/g, '') + '）';
      }
      if (c === '⠷') { // 分数
        i++; const a = seq('⠌'); if (w[i] === '⠌') i++; const b = seq('⠾'); if (w[i] === '⠾') i++;
        if (VULGAR_OF[a + '/' + b]) return VULGAR_OF[a + '/' + b];
        // 分子・分母が1つの数・文字（2乗も）でなければカッコに入れる（⠷⠼⠃⠽⠌⠭⠾ は (2y)/x。2y/x と書くと 2×y/x になる）
        const g = x => /^(?:\d+(?:\.\d+)?|[A-Za-zα-ωΑ-Ω])(?:[²³]|\^\d+)?$/.test(x) ? x : '(' + x + ')';
        return g(a) + '/' + g(b);
      }
      if (c === '⠜') { i++; const x = element() || ''; return '√' + (/^(?:\d+(?:\.\d+)?|[A-Za-zα-ωΑ-Ω])$|^\(.*\)$|^\|.*\|$/.test(x) ? x : '(' + x + ')'); } // √(a/b)
      if ((c === '⠈' || c === '⠨') && REV_GREEK[w[i + 1]]) { i += 2; const g = REV_GREEK[w[i - 1]]; return c === '⠨' ? g.toUpperCase() : g; } // ギリシャ文字
      if (c === '⠿') { i++; return '∞'; }
      if (c === '⠫') { i++; return '∂'; } // 偏微分の記号
      if (c === '⠨' && w[i + 1] === '⠼' && w[i + 2] === '⠚') { i += 3; return '∅'; } // 空集合
      if (c === '⠮') { i++; return '∫'; } // 積分
      if (c === '⠸' && w[i + 1] === '⠠' && REV_LETTER[w[i + 2]] && 'nzqrc'.includes(REV_LETTER[w[i + 2]])) { i += 3; return { n: 'ℕ', z: 'ℤ', q: 'ℚ', r: 'ℝ', c: 'ℂ' }[REV_LETTER[w[i - 1]]]; } // 数の集合（太字の大文字）
      if (c === '⠸' && w[i + 1] === '⠠' && REV_LETTER[w[i + 2]]) { i += 3; return String.fromCodePoint(0x1D400 + REV_LETTER[w[i - 1]].charCodeAt(0) - 0x61); } // 太字の大文字 𝐕（線形代数のベクトル空間）
      if (c === '⠠' && w[i + 1] === '⠣') { // 集合の中カッコ ⠠⠣ … ⠜⠄（縦線 ⠸⠀）
        i += 2; let t = seq('⠜⠄'); if (w[i] === '⠜' && w[i + 1] === '⠄') i += 2; return '{' + t + '}';
      }
      if (c === '⠠' && w[i + 1] === '⠷') { i += 2; const t = seq('⠾⠄|⠴'); let cl = ']'; if (w[i] === '⠾' && w[i + 1] === '⠄') i += 2; else if (w[i] === '⠴') { i++; cl = ')'; } return '[' + t + cl; } // 角カッコ（区間）。半開区間 [0, 1) は ⠴ で閉じる
      // ノルム ‖v‖ ⠳⠳ … ⠳⠳（筑波技術短期大学テクノレポート No.4 の対照表）。中身のある ⠳⠳ で始まり、あとに ⠳⠳ があるとき
      if (c === '⠳' && w[i + 1] === '⠳' && w[i + 2] !== '⠳' && w.join('').indexOf('⠳⠳', i + 3) > i + 2) { i += 2; const t = seq('⠳⠳'); if (w[i] === '⠳' && w[i + 1] === '⠳') i += 2; return '‖' + t + '‖'; }
      if (c === '⠳' && w.indexOf('⠳', i + 1) > i + 1) { i++; const t = seq('⠳'); if (w[i] === '⠳') i++; return '|' + t + '|'; } // 絶対値
      if ((c === '⠬' || c === '⠹') && w[i + 1] === '⠠' && (REV_LETTER[w[i + 2]] || (w[i + 2] === '⠠' && REV_LETTER[w[i + 3]]))) { // △ABC・∠A
        const sym = c === '⠬' ? '△' : '∠'; i += 2; if (w[i] === '⠠') i++;
        let lab = ''; while (REV_LETTER[w[i]]) lab += REV_LETTER[w[i++]].toUpperCase();
        return sym + lab;
      }
      if (c === '⠰' && REV_LETTER[w[i + 1]]) { i++; return element(); } // 数字のあとの a〜j
      if (c === '⠠' && w[i + 1] === '⠠' && REV_LETTER[w[i + 2]]) { i += 2; let lab = ''; while (REV_LETTER[w[i]]) lab += REV_LETTER[w[i++]].toUpperCase(); return lab; } // 点の名前 BC（⠠⠠⠃⠉）
      if (c === '⠠' && REV_LETTER[w[i + 1]]) { i += 2; return REV_LETTER[w[i - 1]].toUpperCase(); }
      if (REV_LETTER[c]) { i++; return REV_LETTER[c]; }
      return null;
    }
    function post(e) {
      for (;;) {
        const c = w[i];
        if (c === '⠣') { e += '²'; i++; continue; }
        // ⠩ は 3乗（手引の短い形）。集合（大文字・中カッコ）のあとで集合が続くときは ∩（『集合への30講』）
        // （集合の記号 ∪ ∈ ⊂ {…} ∅ ℕ のある式で、集合の名前・カッコのあとに集合が続くとき）
        if (c === '⠩' && (/^[A-Z][\u0302-\u0308]?(?:_.*)?$|\}$/.test(e) || (/^[A-Z]|[)}′]$/.test(e) && /⠬|⠖|⠠⠣|⠨⠼⠚|⠸⠠/.test(w.join('')))) && /[⠠⠦⠨⠸]/.test(w[i + 1] || '')) return e;
        if (c === '⠩') { e += '³'; i++; continue; }
        if (c === '⠤') { e += w[i + 1] === '⠤' ? '″' : '′'; i += w[i + 1] === '⠤' ? 2 : 1; continue; } // ダッシュ f′(x)
        if (c === '⠈' && w[i + 1] === '⠒' && w[i + 2] === '⠕') { e += '\u20d7'; i += 3; continue; } // ベクトルの矢印 a⃗
        if (c === '⠈' && w[i + 1] === '⠉') { e += '\u0304'; i += 2; continue; } // 上の横線 x̄ ⠈⠉
        if (c === '⠈' && w[i + 1] === '⠒') { e += '\u0303'; i += 2; continue; } // 上の波線 x̃ ⠈⠒
        if (c === '⠈' && w[i + 1] === '⠓') { e += '\u0302'; i += 2; continue; } // ハット x̂ ⠈⠓
        if (c === '⠈' && w[i + 1] === '⠄' && w[i + 2] === '⠈' && w[i + 3] === '⠄') { e += '\u0308'; i += 4; continue; } // 2つの点 ẍ
        if (c === '⠈' && w[i + 1] === '⠄') { e += '\u0307'; i += 2; continue; } // 上の点 ẋ ⠈⠄
        if (c === '⠰' && w[i + 1] === '⠖') { e += '!'; i += 2; continue; } // 階乗
        // 下付きの文字 aₙ ⠁⠰⠝・lim の下 ⠇⠊⠍⠰⠦⠭⠀⠒⠕⠀⠁⠴（数のあとの ⠰a〜j と、式のあとの単位は除く）
        // 積分の下の大文字の範囲 ∫_D ⠮⠰⠠⠙（重積分の領域）も
        if (c === '⠰' && (w[i + 1] === '⠦' || (REV_LETTER[w[i + 1]] && w[i + 2] !== '⠀' && i + 2 < w.length || REV_LETTER[w[i + 1]] && /^[a-z]$/.test(e)) || (w[i + 1] === '⠠' && REV_LETTER[w[i + 2]] && (/∫$/.test(e) || /^[A-Za-zα-ωΑ-Ω]$/.test(e)))) && /[A-Za-zα-ωΑ-Ω∫]$/.test(e) && !/^[0-9]/.test(e)) {
          i++; const x = element() || ''; e += '_' + (x.length > 1 && !/^\(/.test(x) ? '(' + x + ')' : x); continue;
        }
        if (c === '⠰' && w[i + 1] === '⠙' && /^[0-9.]+$/.test(e) && !REV_LETTER[w[i + 2]] && !(w[i + 2] === '⠠' && !/[⠉⠋]/.test(w[i + 3] || '') && !/^⠠(?:[⠑⠝⠎⠺]|⠠[⠝⠎][⠑⠺])$/.test(w.slice(i + 2).join('')))) { e += '°'; i += 2; continue; } // 30° ⠼⠉⠚⠰⠙（30°C ⠰⠙⠠⠉。1dL ⠰⠙⠠⠇ は単位）
        if (c === '⠘') { i++; const x = element() || ''; e += /^[0-9]+$/.test(x) && x !== '2' && x !== '3' ? Array.from(x).map(SUP_OF).join('') : '^' + (x.length > 1 && !/^[({[]/.test(x) || /^\((?:[0-9]+|[A-Za-zα-ωΑ-Ω])\)$/.test(x) ? '(' + x + ')' : x); continue; } // ⠘⠼⠃ は ^2（² の ⠣ と分ける）。f⁽ⁿ⁾ の ⠘⠦⠝⠴ は ^((n))
        if (c === '⠠' && REV_LOW[w[i + 1]] !== undefined) { e += SUB_OF(REV_LOW[w[i + 1]]); i += 2; continue; }
        if (c === '⠰' && w[i + 1] === '⠼') { i++; const x = element() || ''; e += Array.from(x).map(SUB_OF).join(''); continue; }
        return e;
      }
    }
    const OPS = [['⠔⠔⠒⠒', '≦'], ['⠢⠢⠒⠒', '≧'], ['⠖⠖', '≦'], ['⠲⠲', '≧'], ['⠨⠒', '≠'], ['⠐⠒', '≒'], ['⠶⠶', '≡'], ['⠒⠒', '='], ['⠌⠌', '÷'], ['⠔⠔', '<'], ['⠢⠢', '>'], ['⠢⠔', '±'], ['⠔⠢', '∓'], ['⠢', '+'], ['⠔', '-'], ['⠡', '×'], ['⠐⠂', ':'], ['⠄', '·'],
      ['⠨⠖', '∉'], ['⠨⠄', '∀'], ['⠨⠢', '∃'], ['⠨⠚', '∇'], ['⠖⠂', '⊂'], ['⠖⠒', '⊆'], ['⠖', '∈'], ['⠬', '∪'], ['⠩', '∩'], ['⠀⠒⠕⠀', '→'], ['⠀⠍⠕⠙⠀', ' mod '],
      ['⠰⠆', '∥'], ['⠴⠄', '⊥'], ['⠐⠲', '⊃'], ['⠒⠲', '⊇'], ['⠐⠤⠒⠒', '≅'], ['⠐⠤⠒', '≃'], ['⠠⠄', '∽']]; // 集合の記号・矢印（『集合への30講』『微分積分30講』）・∀ ∃ ∇（筑波技短の対照表）
    const atEnd = end => end !== undefined && end.split('|').some(e => w.slice(i, i + e.length).join('') === e); // 「|」で区切った終わりのどれか（半開区間）
    // 関数の名前のあとに文字が続くとき（sinx・cosxcosx）は空白をはさむ（sinh と読まない。分数のまとまりも切れる）
    const fnSpace = t => t.replace(/(arcsin|arccos|arctan|sinh|cosh|tanh|sin|cos|tan|cot|log|ln|exp)(?=[a-zα-ωA-Z])/g, '$1 ').replace(/(?<=[a-zα-ω])(?<!arc|ar)(arcsin|arccos|arctan|sinh|cosh|tanh|sin|cos|tan|cot|log|exp)(?= )/g, ' $1');
    function seq(end) {
      let out = '', prevOp = true, lastFrac = false, lastSt = -1;
      while (i < w.length && !atEnd(end)) {
        if (w[i] === '⠂' && w[i + 1] === '⠂' && w[i + 2] === '⠂') { out += '…'; i += 3; prevOp = true; continue; } // 1+2+…+n
        if (w[i] === '⠸' && w[i + 1] === '⠀' && out) { out += ' | '; i += 2; prevOp = true; continue; } // 集合 {x | …}
        if (w[i] === '⠍' && w[i + 1] === '⠕' && w[i + 2] === '⠙' && w[i + 3] === '⠀' && (/\($/.test(out) || w[i - 1] === '⠦')) { out += 'mod '; i += 4; prevOp = true; continue; } // (mod 3)
        // 式のあとの単位（2⅖m の ⠾⠰⠍）：要らないところの外字符からは式の外（数字のあとの a〜j は式の文字）
        // 式の中の単位（93.3km+100km=193.3km の ⠼⠊⠉⠂⠉⠰⠅⠍⠢…）：数のあとの ⠰＋単位のあとに演算記号が続けば、単位として式に入れる（印 \ue0ee 単位 \ue0ed）
        // 単位カッコ ⠐⠶ ⠶⠂ で囲んだ単位（V = 8cm² × 4cm ⠰⠠⠧⠒⠒⠼⠓⠐⠶⠉⠍⠣⠶⠂⠡⠼⠙⠐⠶⠉⠍⠶⠂。手引 第8章第4節「単位の表記」）
        if (out && w[i] === '⠐' && w[i + 1] === '⠶' && /[0-9]$/.test(out)) {
          const rest = w.slice(i + 2, i + 30).join(''), ub = /^([^⠶⠀]{1,20})⠶⠂/.exec(rest), txt = ub && unitFromCells(ub[1]);
          if (txt && (UNIT_FULL_RE.test(txt) || SIMPLE_UNIT_RE.test(txt) || UNIT_ANY_RE.test(txt))) { out += '\ue0ee' + txt + '\ue0ed'; i += 2 + Array.from(ub[0]).length; prevOp = false; continue; }
        }
        if (end === undefined && out && w[i] === '⠰' && /[0-9]$/.test(out)) {
          const rest = w.slice(i + 1, i + 40).join(''), um = /^((?:⠠?[⠁-⠵]|[⠌⠄⠣⠩]|⠘⠦⠔⠼[⠁⠃⠉]⠴)+?)(?=⠢|⠔|⠡|⠌⠌|⠒⠒|⠐⠒|⠔⠔|⠢⠢|⠖⠖|⠲⠲|⠀|$)/.exec(rest);
          const txt = um && unitFromCells(um[1]);
          if (txt && (UNIT_FULL_RE.test(txt) || SIMPLE_UNIT_RE.test(txt)) && !(txt.length === 1 && 'abcdefghij'.includes(txt))) { out += '\ue0ee' + txt + '\ue0ed'; i += 1 + Array.from(um[1]).length; prevOp = false; continue; }
        }
        if (end === undefined && out && w[i] === '⠰' && REV_LETTER[w[i + 1]] && !(/[0-9⁰¹²³⁴-⁹₀-₉]$/.test(out) && 'abcdefghij'.includes(REV_LETTER[w[i + 1]]))) { mathFromBraille.stop = i; break; }
        // 数のあとの大文字の単位（R = 8.31 J/(mol·K) の ⠼⠓⠂⠉⠁⠰⠠⠚…。式の中の 2A は ⠼⠃⠠⠁ で外字符を付けない）
        if (end === undefined && out && w[i] === '⠰' && w[i + 1] === '⠠' && REV_LETTER[w[i + 2]] && /[0-9]$/.test(out) && /^⠰(?:⠠?[⠁-⠵]|[⠌⠄⠣⠩⠦⠴]|⠘⠦⠔⠼[⠁⠃⠉]⠴)+$/.test(w.slice(i).join(''))) { mathFromBraille.stop = i; break; }
        if (w[i] === '⠂' && w[i + 1] === '⠀' && out) { out += ', '; i += 2; prevOp = true; continue; } // 座標の区切り
        if (w[i] === '⠂' && i === w.length - 1 && out) { out += ','; i++; continue; } // 次の式に続く「,」（x = 1, y = 2）
        // 写像の合成 g∘f ⠰⠛⠂⠋・ψ∘φ ⠰⠈⠽⠂⠈⠋（『集合への30講』）：文字のあとの ⠂ に文字が続く
        if (w[i] === '⠂' && out && !prevOp && /[A-Za-zα-ωΑ-Ω)]$/.test(out) && (REV_LETTER[w[i + 1]] || (/[⠈⠨⠠]/.test(w[i + 1] || '') && /[⠁-⠿]/.test(w[i + 2] || '')))) { out += '∘'; i++; prevOp = true; continue; }
        // 累乗根：指数の要素のあとの ⠻ と中の1要素（⠼⠉⠻⠼⠓ は ³√8。筑波技術短期大学テクノレポート No.4 の対照表の日本の ⁿ√ ⠝⠻）
        if (w[i] === '⠻' && out && !prevOp && lastSt >= 0) {
          const ix = out.slice(lastSt), sup = Array.from(ix).every(x => /[0-9]/.test(x) || SUP_LET[x]) ? Array.from(ix).map(x => SUP_LET[x] || '⁰¹²³⁴⁵⁶⁷⁸⁹'[+x]).join('') : '(' + ix + ')';
          i++; const x = element() || '';
          out = out.slice(0, lastSt) + sup + '√' + (/^(?:\d+(?:\.\d+)?|[A-Za-zα-ωΑ-Ω])$|^\(.*\)$|^\|.*\|$/.test(x) ? x : '(' + x + ')'); prevOp = false; continue;
        }
        const op = OPS.find(([b]) => w.slice(i, i + b.length).join('') === b && !((b === '⠬' || b === '⠩' || b === '⠖') && prevOp));
        if (op && out) { out += op[1]; i += op[0].length; prevOp = true; continue; }
        if (op && !out && (op[1] === '-' || op[1] === '+' || op[1] === '±')) { out += op[1]; i += op[0].length; continue; } // 符号（-3・(+1)・±）
        const st = i;
        const e = element();
        if (e === null) { out += '〓'; i++; continue; }
        // 分数のすぐあとの項（d/dx (x²)）と、項のすぐあとの分数（f(x(t)) dx/dt）は空白で分ける（続けて書くと分子・分母の続きになる）
        const sp = !prevOp && out && !/[ (]$/.test(out) && ((lastFrac && /^[0-9A-Za-z(√α-ωΑ-Ω∫]/.test(e)) || w[st] === '⠷');
        out += (sp ? ' ' : ''); lastSt = out.length; out += post(e); prevOp = false;
        lastFrac = w[i - 1] === '⠾';
      }
      return out;
    }
    return fnSpace(seq());
  }
  // 化学式・化学反応式を読む。s[i] が ⠰⠠。戻り値 [文字列, 次の位置] か null
  const CHEM_PREFER2 = new Set(['Si', 'Sn', 'Hg', 'Hf', 'Nb', 'Bi']); // 2文字の元素として読むもの（S と I などより多い）
  const REV_LOW_CHEM = { __proto__: null, '⠂': '1', '⠆': '2', '⠒': '3', '⠲': '4', '⠢': '5', '⠖': '6', '⠶': '7', '⠦': '8', '⠔': '9', '⠴': '0' };
  function chemFromBraille(s, i0, inParen) {
    let i = i0 + 2, out = '\ue0f0', seenLow = false, seenCharge = false, seenBond = false;
    if (s[i0] === '⠼') { // 係数から始まる（2H₂ + O₂ → 2H₂O）
      i = i0 + 1; let d = '';
      while (REV_DIGIT[s[i]] !== undefined) d += REV_DIGIT[s[i++]];
      if (!d || s[i] !== '⠠' || !REV_LETTER[s[i + 1]]) return null;
      out += d; i++;
    }
    const compound = () => {
      let t = '', any = false;
      while (i < s.length) {
        const c = s[i];
        if (REV_LETTER[c]) { // 元素記号：2文字の元素が成り立てば2文字目は小文字
          const a = REV_LETTER[c].toUpperCase(), b = REV_LETTER[s[i + 1]];
          // 点字では大文字・小文字の区別がないので、CO（C と O）と Co のように両方ありうるものは1文字ずつに読む
          if (b && ELEMENTS.has(a + b) && !(ELEMENTS.has(a) && ELEMENTS.has(b.toUpperCase()) && !CHEM_PREFER2.has(a + b))) { t += a + b; i += 2; }
          else if (ELEMENTS.has(a)) { t += a; i++; }
          else return null; // 元素記号でない字（30プン ⠼⠉⠚⠠⠭⠴ の ⠠⠭ を X と読まない）
          any = true; continue;
        }
        // カッコの中の化学式のあとの ⠶ は閉じカッコ（エチレン（C₂H₄） ⠶⠰⠠⠉⠆⠓⠲⠶。K₂Cr₂O₇） は ⠕⠶⠶）
        if (c === '⠶' && inParen) {
          const nx = s[i + 1], a1 = nx && REV_LETTER[nx] ? REV_LETTER[nx].toUpperCase() : '', b1 = REV_LETTER[s[i + 2]] || '';
          // 区切りか、行のあとに ⠶ がないか、次が元素記号でも ⠶ でもないときは閉じカッコ（（K₂Cr₂O₇）は ⠕⠶⠶⠄：はじめの ⠶ は ₇）
          if (i + 1 >= s.length || /[⠀⠲⠂⠆]/.test(nx) || !s.slice(i + 1).includes('⠶') || (nx !== '⠶' && !ELEMENTS.has(a1) && !ELEMENTS.has(a1 + b1))) break;
        }
        if (REV_LOW_CHEM[c] !== undefined && any) { t += SUB_OF(REV_LOW_CHEM[c]); i++; seenLow = true; continue; }
        if (c === '⠐' && s[i + 1] === '⠣' && any && REV_LETTER[s[i + 2]]) { t += '='; i += 2; seenBond = true; continue; } // 二重結合の価標記号（CH₂=CH₂）
        // イオンの電荷：元素記号のあとの ⠄ ＋ ⠢（＋）・⠔（－）を価数だけ（Fe³⁺ ⠋⠑⠄⠢⠢⠢、SO₄²⁻ ⠎⠕⠲⠄⠔⠔。手引 第8章）
        if (c === '⠄' && any && /[⠢⠔]/.test(s[i + 1] || '')) {
          const sg = s[i + 1]; let n = 0, j = i + 1; while (s[j] === sg && n < 4) { n++; j++; }
          t += (n > 1 ? '⁰¹²³⁴'[n] : '') + (sg === '⠢' ? '⁺' : '⁻'); i = j; seenCharge = true; continue;
        }
        if (c === '⠣') { t += '('; i++; continue; }
        if (c === '⠜') { t += ')'; i++; continue; }
        break;
      }
      return any ? t : null;
    };
    const first = compound();
    if (!first) return null;
    out += first;
    for (;;) { // ＋ → の続き
      let sym = null;
      if (s.slice(i, i + 3).join('') === '⠀⠢⠀') sym = ' + ';
      else if (s.slice(i, i + 4).join('') === '⠀⠒⠕⠀') sym = ' → ';
      else if (s.slice(i, i + 4).join('') === '⠀⠒⠒⠀' && /^⠀⠒⠒⠀(?:⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]+⠠)?[⠁-⠵]/.test(s.slice(i, i + 12).join(''))) sym = ' = '; // 反応の ＝（2H₂ + O₂ = 2H₂O）
      if (!sym) break;
      const save = i; i += sym === ' + ' ? 3 : 4;
      let coef = '';
      if (s[i] === '⠼') { i++; while (REV_DIGIT[s[i]] !== undefined) coef += REV_DIGIT[s[i++]]; if (s[i] === '⠠') i++; }
      const c2 = compound();
      if (!c2) { i = save; break; }
      out += sym + coef + c2;
    }
    if (!seenLow && !seenCharge && !seenBond && !out.includes(' → ')) return null; // （下がり数字のない反応式 Fe + S → FeS は、矢印でつながっていれば化学式）
    if (/(?<![₀-₉])[₀₁](?![₀-₉])/.test(out)) return null; // 化学式に1字だけの右下の 0・1 は書かない（C(n, r) の ⠦⠝⠂ を C₈N₁、30プン を 30X₀ と読まない）
    if (/(?<![₀-₉])₀/.test(out)) return null; // 右下の数は 0 で始まらない（1便。⠼⠁⠠⠧⠴⠲ を 1V₀₄ と読まない）
    if ((out.match(/\(/g) || []).length !== (out.match(/\)/g) || []).length) return null; // カッコが対にならない（10匹（※ を 10V(₇₉ と読まない）
    if (i < s.length && !/[⠀⠲⠰⠴⠤]/.test(s[i]) && !(s[i] === '⠶' && inParen) && !(s[i] === '⠠' && i === s.length - 1 && /[⠆⠒⠲⠢⠖⠶⠦⠔⠴⠂⠜]/.test(s[i - 1] || ''))) return null; // （行末の ⠠ は式継続符） // 化学式のあとは区切りか句読点（V=RI の ⠒⠒ を下がり数字と読まない）
    return [out, i];
  }
  // 数式の語か（演算記号・分数・根号が、数や文字のあいだに使われている）
  function isMathWord(w) {
    const t = w.join('');
    // 累乗根（⠰⠝⠻⠁ は ⁿ√a。指数の文字のあとの ⠻）
    if (/^⠰⠠?[⠁-⠵]⠻(?:⠼|⠰|⠠?[⠁-⠵]|⠦)/.test(t)) return true;
    // 線形代数の dimV・rankA・KerT（関数の名前と大文字1字。『線形代数30講』の点字 ⠰⠙⠊⠍⠸⠠⠧・⠰⠗⠁⠝⠅⠠⠁・⠰⠠⠅⠑⠗⠠⠞）
    if (/^⠰(?:⠙⠊⠍|⠗⠁⠝⠅|⠠?⠅⠑⠗|⠠⠊⠍|⠙⠑⠞|⠙⠑⠛)⠸?⠠[⠁-⠵]$/.test(t)) return true;
    // 数の階乗だけの語（5! 通り ⠼⠑⠰⠖・7!! ⠼⠛⠰⠖⠰⠖）
    if (/^⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]+(?:⠰⠖){1,2}$/.test(t)) return true;
    // 数と単位カッコの単位（⠼⠓⠐⠶⠉⠍⠣⠶⠂ = 8cm²。手引 第8章第4節）
    { const ub = /^⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠂]+⠐⠶([^⠶⠀]{1,20})⠶⠂$/.exec(t); if (ub) { const u = unitFromCells(ub[1]); if (u && (UNIT_FULL_RE.test(u) || SIMPLE_UNIT_RE.test(u))) return true; } }
    // 経度・緯度と方角（⠼⠁⠉⠊⠰⠙・⠼⠙⠋⠤⠠⠑・⠰⠠⠝⠼⠃⠑⠰⠙⠠⠑・⠼⠉⠚⠰⠙⠠⠠⠎⠑。手引 第8章第4節）
    if (/^(?:⠰⠠[⠝⠎])?⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]+(?:⠰⠙(?:⠠[⠑⠝⠎⠺⠉⠋]|⠠⠠[⠝⠎][⠑⠺])?|⠤(?:⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]+⠤⠤)?(?:⠠[⠑⠝⠎⠺]|⠠⠠[⠝⠎][⠑⠺]))$/.test(t) && !/^⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]+⠤$/.test(t)) return true;
    // 「−(−8)」「−3x」：⠔（マイナス）で始まる式（語の頭の ヲ のあとに数符・カッコ・外字符は来ない）
    if (/^⠔[⠼⠦⠰⠷⠜]/.test(t) && !/⠴$/.test(t.replace(/^⠔⠦[^⠴]*⠴$/, '')) ) return true;
    // 「(−3)×2」「(2+3)×4」：カッコで始まる式（外国語引用符ではない）
    if (/^⠦(?:⠔[⠼⠰]|⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]+[⠢⠔⠡⠌]|⠰[⠁-⠵][⠢⠔⠡⠌])/.test(t)) return true;
    // ことばの式（⠶ 仮名 ⠶ ＝ 数 …）
    if (/^⠶[^⠶⠀]{1,24}⠶(?:⠒⠒|⠢|⠔|⠡|⠌⠌)(?:⠼|⠶)/.test(t)) return true;
    // 分数で始まる式（⠷ 分子 ⠌ 分母 ⠾。仮名の ミ のあとに数符・外字符は来ない）
    if (/^⠷[⠼⠰⠔⠦⠜][^⠀]*⠌[^⠀]*⠾/.test(t)) return true;
    if (!/^[⠰⠼]/.test(t)) return false;
    // 数式指示符のあとの第1カッコで始まる式：ことばの式（⠰⠶でんあつ⠶⠒⠒…）と単位を含む関係式（⠰⠶⠼⠉⠰⠠⠧⠶⠒⠒…）。手引 第8章第4節
    if (/^⠰⠶[^⠶⠀]{1,24}(?:⠀⠰(?:⠠|⠨)?[⠁-⠵⠺]{1,4})?⠶(?:⠒⠒|⠢|⠔|⠡|⠌⠌|⠐⠒|⠔⠔|⠢⠢|⠖⠖|⠲⠲)/.test(t)) return true;
    if (/^⠰(?:⠮|⠨⠎⠰⠦|⠠⠣|⠠⠷)/.test(t)) return true;
    if (/^⠰⠘(?:⠞|⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]+)⠠[⠁-⠵]/.test(t)) return true; // 左肩の t・数で始まる式（ᵗA・¹⁴C）
    if (/^⠰⠸⠭⠭⠇(?:⠢|⠔|⠡|⠌⠌|⠒⠒|$)/.test(t) || /^⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠂]+(?:⠢|⠔|⠡|⠌⠌|⠒⠒)⠸⠭⠭⠇/.test(t)) return true; // 空欄記号のある式（□＋3＝7・3×□＝12） // 積分 ∫・和 Σ・集合 {…}・区間 […] で始まる式
    if (/^⠰⠨[⠄⠢⠚]/.test(t)) return true; // ∀ ∃ ∇ で始まる式（ギリシャ大文字の ⠨＋文字 にない組）
    // 数の集合 ℕ・ℝ²・ℝⁿ と、写像の定義域 → 値域（ℝ² → ℝ³、V → ℝ。『線形代数30講』⠰⠸⠠⠗⠘⠼⠃⠀⠒⠕⠀⠠…）
    { const BB = '⠸⠠[⠝⠵⠟⠗⠉](?:⠣|⠩|⠘⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]+|⠘[⠁-⠵])?', SET = '(?:' + BB + '|⠠[⠁-⠵])';
      if (new RegExp('^⠰(?:' + BB + '(?:⠀⠒⠕⠀' + SET + ')?|⠠[⠁-⠵]⠀⠒⠕⠀' + BB + ')⠂?$').test(t)) return true; } // （「f: ℝ → ℝ, x ↦ x²」の , ⠂ も）
    if (/^⠰[⠈⠨][⠁-⠵⠹⠺⠽⠯](?:⠠[⠂⠆⠒⠲⠢⠖⠶⠦⠔⠴])?⠐⠂$/.test(t)) return true; // 写像の名前 φ:（『集合への30講』φ: M → N ⠰⠈⠋⠐⠂）
    // 写像の合成 g∘f ⠰⠛⠂⠋・ψ∘φ ⠰⠈⠽⠂⠈⠋（『集合への30講』）：1字の文字 ⠂ 1字の文字
    if (/^⠰(?:[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠅⠇⠍⠝⠕⠏⠟⠗⠎⠞⠥⠧⠺⠭⠽⠵]|[⠈⠨][⠁-⠿])⠂(?:[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠅⠇⠍⠝⠕⠏⠟⠗⠎⠞⠥⠧⠺⠭⠽⠵]|[⠈⠨][⠁-⠿])(?:$|⠦|⠒⠒|⠨⠒|⠂(?:[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠅⠇⠍⠝⠕⠏⠟⠗⠎⠞⠥⠧⠺⠭⠽⠵]|[⠈⠨][⠁-⠿]))/.test(t)) return true; // 大文字の A,B は英語の「,」のことがあるので入れない
    // 「sin x」「log x」「arctan x」「ln x」：関数の名前＋変数1字（x・y・z・θ）だけの語（英語の語 cost・logs・sine にならない字だけ）
    if (/^⠰(?:⠁⠗⠉)?(?:⠎⠊⠝|⠉⠕⠎|⠞⠁⠝)⠓?(?:⠭|⠽|⠵|⠈⠹|⠈⠁|⠈⠃|⠠[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠅⠇⠍⠝⠕⠏⠟⠗⠎⠞⠥⠧⠺⠭⠽⠵])$|^⠰(?:⠇⠕⠛|⠇⠝|⠑⠭⠏)(?:⠭|⠽|⠵|⠈⠹)$/.test(t)) return true; // 三角形の角の cos B も
    // 「傾き ⠰⠈⠁ の直線」：ギリシャ文字1字だけの語（外字符＋⠈・⠨＋字）も式として読む（数学の点字の本）
    if (/^⠰[⠈⠨][⠁⠃⠛⠙⠑⠵⠱⠹⠊⠅⠇⠍⠝⠭⠕⠏⠗⠎⠞⠥⠋⠯⠽⠺]$/.test(t)) return true;
    // 「2a²+ab」：数のあとの外字符＋a〜j の文字に、累乗・演算記号が続く
    if (/^⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]+⠰[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚](?:[⠁-⠵]*)(?:[⠣⠩]|⠘⠼|[⠢⠔⠡](?:⠼|[⠁-⠵])|⠒⠒|⠌⠌)/.test(t)) return true;
    // 「a·b」「x²·x」：外字符で始まる語の中の、文字のあとの ⠄（かけ算・内積の点）。は（⠄）なら あとを区切る
    // （英語の短縮形 don't・it's・we're・I'll の アポストロフィ ⠄ は除く：2字以上の語のあとの t・s・m・d・ll・re・ve で終わる語）
    if (/^⠰(?:⠠?[⠁-⠵]){2,}⠄(?:⠞|⠎|⠍|⠙|⠇⠇|⠗⠑|⠧⠑)$/.test(t) || /^⠰⠠⠊⠄(?:⠍|⠇⠇|⠙|⠧⠑)$/.test(t)) return false;
    if (/^⠰[^⠀]*[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠅⠇⠍⠝⠕⠏⠟⠗⠎⠞⠥⠧⠺⠭⠽⠵⠣⠩⠴⠾⠕]⠄(?:[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠅⠇⠍⠝⠕⠏⠟⠗⠎⠞⠥⠧⠺⠭⠽⠵]|⠠[⠁-⠵]|⠦|⠷)/.test(t) && /⠒⠒|⠄[⠁-⠵][^⠀]*$/.test(t)) return true;
    // 「3 = x」「2 : 3 = x : 12」：数で始まり、等号・比の記号のあとに x・y・z が続く（仮名の文に 数＋⠒⠒＋フ の形はまずない）
    if (/^⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠂⠄]+(?:⠐⠂⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠂⠄]+)?(?:⠒⠒|⠐⠂)(?:[⠭⠽⠵]|⠰[⠁-⠵])/.test(t)) return true;
    // 「2⠘100」：数のあとの ⠘＋数 は累乗（仮名に ⠘⠼ の形はない。数学の点字の本 2⠘100）
    if (/^⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠂⠄]+⠘(?:⠼|⠦)/.test(t)) return true; // 2⁻ⁿ ⠼⠃⠘⠦⠔⠝⠴（数のあとの ⠘⠦ は仮名にない）
    // 「2ⁿ」「2ˣ」：数のあとの ⠘＋n・x・k・m（ヂュ・ビュ などの拗濁音はまず数のあとに来ない。ビュー の ⠒ は除く）
    if (/^⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠂⠄]+⠘[⠝⠭⠅⠍](?:$|⠒⠒|[⠢⠔⠡⠌⠴⠦⠘⠰])/.test(t)) return true;
    // 「88か所」「2か所に」：数のあとの ⠡⠈⠺（カショ）は仮名（88×ω と読まない）。ほかに演算記号のない語だけ
    if (/^⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠂⠄]+⠡⠈[⠺⠹⠱]/.test(t) && !/⠒⠒|⠌⠌|⠼|⠰|⠷|⠦/.test(t.replace(/^⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠂⠄]+⠡⠈[⠺⠹⠱]/, ''))) return false; // 12か所を ⠔（ヲ）も仮名
    if (/(⠒⠒|⠌⠌|⠔⠔|⠢⠢|⠖⠖|⠲⠲|⠨⠒|⠐⠒|⠶⠶|[⠢⠔⠡])[⠼⠦⠷⠜⠈⠬⠹]/.test(t) || /⠷[^⠀]*⠌[^⠀]*⠾/.test(t) || /^⠰[⠜⠷⠦]/.test(t) || /^⠰[⠬⠹]⠠/.test(t) || /^⠰⠳[^⠳⠀]+⠳/.test(t) || /^⠰⠳⠳[^⠳⠀]+⠳⠳/.test(t)) return true;
    // ⠰ で始まる語で、英字（ギリシャ文字）のすぐ後に演算記号・累乗・添え字がある（一般の外字の語にはない形）
    if (/^⠰(?:⠠{0,2}[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠅⠇⠍⠝⠕⠏⠟⠗⠎⠞⠥⠧⠺⠭⠽⠵]|[⠈⠨][⠁⠃⠛⠙⠑⠵⠱⠹⠊⠅⠇⠍⠝⠭⠕⠏⠗⠎⠞⠥⠋⠯⠽⠺])/.test(t)) {
      const L = '[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠅⠇⠍⠝⠕⠏⠟⠗⠎⠞⠥⠧⠺⠭⠽⠵⠹⠱⠯]';
      return new RegExp(L + '(⠒⠒|⠌⠌|⠖⠖|⠲⠲|⠨⠒|⠐⠒|⠶⠶|⠰⠆|⠴⠄|⠐⠲|⠒⠲|⠖⠒|⠐⠤⠒|⠠⠄|[⠢⠔⠡⠘⠣⠩⠖⠬]|⠤(?:⠦|⠤|⠒⠒|$)|⠨⠖|⠰[⠖⠦⠼]|⠀⠒⠕⠀|⠈[⠒⠉⠓⠄]|⠠[⠂⠆⠒⠲⠢⠖⠶⠦⠔⠴]⠂$|⠠[⠂⠆⠒⠲⠢⠖⠶⠦⠔⠴]|⠦[⠼⠔⠢⠁-⠵⠠]|⠠⠷[⠼⠔⠁-⠵⠠])').test(t) || /^⠰⠠⠣/.test(t); // f(x)・C(−3, 4)・集合 x∈A・{1, 2} も式
    }
    return false;
  }

  // st：行をまたぐ状態（アドレス囲みの続きの行など）。同じオブジェクトを続けて渡す
  // ---------- 英語の点字 グレード２（縮約）の読み戻し ----------
  // 公式の点字データには、外国語引用符の中を縮約（and → ⠯、ment → ⠰⠞ など）で書いたものもある。
  // グレード１で読めないときはこちらで読む（liblouis の UEB グレード２の表で確かめた）
  const G2 = (() => {
    const L = { __proto__: null }; for (const k in EN_LETTER) L[EN_LETTER[k]] = k;
    const enc = w => [...w].map(ch => EN_LETTER[ch] || ch).join('');
    const ALPHA_WS = { __proto__: null, b: 'but', c: 'can', d: 'do', e: 'every', f: 'from', g: 'go', h: 'have', j: 'just', k: 'knowledge', l: 'like', m: 'more', n: 'not',
      p: 'people', q: 'quite', r: 'rather', s: 'so', t: 'that', u: 'us', v: 'very', w: 'will', x: 'it', y: 'you', z: 'as' };
    const STRONG = { __proto__: null, '⠯': 'and', '⠿': 'for', '⠷': 'of', '⠮': 'the', '⠾': 'with' };
    const GROUP = { __proto__: null, '⠡': 'ch', '⠣': 'gh', '⠩': 'sh', '⠹': 'th', '⠱': 'wh', '⠫': 'ed', '⠻': 'er', '⠳': 'ou', '⠪': 'ow', '⠌': 'st', '⠬': 'ing', '⠜': 'ar' };
    const STRONG_WS = { __proto__: null, '⠡': 'child', '⠩': 'shall', '⠹': 'this', '⠱': 'which', '⠳': 'out', '⠌': 'still' };
    const LOWER_WS = { __proto__: null, '⠆': 'be', '⠢': 'enough', '⠶': 'were', '⠦': 'his', '⠔': 'in', '⠴': 'was' };
    const INIT = { __proto__: null,
      '⠐': { d: 'day', e: 'ever', f: 'father', h: 'here', k: 'know', l: 'lord', m: 'mother', n: 'name', o: 'one', p: 'part', q: 'question', r: 'right', s: 'some', t: 'time', u: 'under', w: 'work', y: 'young', '⠮': 'there', '⠡': 'character', '⠹': 'through', '⠱': 'where', '⠳': 'ought' },
      '⠘': { u: 'upon', w: 'word', '⠮': 'these', '⠹': 'those', '⠱': 'whose' },
      '⠸': { c: 'cannot', h: 'had', m: 'many', s: 'spirit', w: 'world', '⠮': 'their' }
    };
    const FINAL = { __proto__: null, '⠨': { d: 'ound', e: 'ance', n: 'sion', s: 'less', t: 'ount' }, '⠰': { e: 'ence', g: 'ong', l: 'ful', n: 'tion', s: 'ness', t: 'ment', y: 'ity' } };
    const keyOf = c => L[c] || c;
    // 短形語（shortform）：点字 → 語
    const SF = Object.create(null);
    const sfList = 'about:ab above:abv according:ac across:acr after:af afternoon:afn afterward:afw again:ag against:ag⠌ almost:alm already:alr also:al although:al⠹ altogether:alt always:alw because:⠆c before:⠆f behind:⠆h below:⠆l beneath:⠆n beside:⠆s between:⠆t beyond:⠆y blind:bl braille:brl children:⠡n conceive:⠒cv conceiving:⠒cvg could:cd deceive:dcv deceiving:dcvg declare:dcl declaring:dclg either:ei first:f⠌ friend:fr good:gd great:grt herself:h⠻f him:hm himself:hmf immediate:imm its:xs itself:xf letter:lr little:ll much:m⠡ must:m⠌ myself:myf necessary:nec neither:nei oneself:⠐of ourselves:⠳rvs paid:pd perceive:p⠻cv perceiving:p⠻cvg perhaps:p⠻h quick:qk receive:rcv receiving:rcvg rejoice:rjc rejoicing:rjcg said:sd should:⠩d such:s⠡ themselves:⠮mvs thyself:⠹yf today:td together:tgr tomorrow:tm tonight:tn would:wd your:yr yourself:yrf yourselves:yrvs';
    for (const x of sfList.split(' ')) { const [w, b] = x.split(':'); SF[enc(b)] = w; }
    const SF_SUFFIX = /^(great|quick|immediate|receive|conceive|deceive|perceive|declare|rejoice|friend|letter|little|blind|braille|good|beside|afterward|according|first|after|children|your)$/;
    const LETTERISH = new Set([...Object.values(EN_LETTER), ...Object.keys(STRONG), ...Object.keys(GROUP)]);
    const OPEN2 = ['⠠⠦', '⠘⠦', '⠐⠣', '⠨⠣', '⠸⠣'], CLOSE2 = ['⠠⠴', '⠘⠴', '⠐⠜', '⠨⠜', '⠸⠜'];
    const PUNCT1 = { __proto__: null, '⠂': ',', '⠆': ';', '⠒': ':', '⠲': '.', '⠖': '!', '⠦': '?', '⠴': '”', '⠄': "'", '⠤': '-' };
    const cap = (w, st) => st.all ? w.toUpperCase() : st.next ? w[0].toUpperCase() + w.slice(1) : w;
    // 1つの部分（ハイフン・アポストロフィで区切った中）を読む
    function part(c, st, noWs, cont) {
      let out = '';
      // 大文字・１級記号符を前から外して、単独で立つ語（縮約語・短形語）を調べる
      let k = 0, g1 = false;
      const pre = { next: false, all: false };
      while (k < c.length && !cont) {
        if (c[k] === '⠠' && c[k + 1] === '⠠') { pre.all = true; k += 2; continue; }
        if (c[k] === '⠠') { pre.next = true; k++; continue; }
        if (c[k] === '⠰' && c[k + 1] !== '⠰') { g1 = true; k++; continue; }
        break;
      }
      const body = c.slice(k), b = body.join('');
      const st2 = { next: pre.next, all: pre.all || st.passage };
      if (body.length === 1 && !g1 && !noWs) {
        const x = body[0];
        const w = ALPHA_WS[L[x]] || STRONG_WS[x] || STRONG[x] || LOWER_WS[x];
        if (w) return cap(w, st2);
      }
      if (!g1 && !noWs && SF[b]) return cap(SF[b], st2);
      // 短形語＋語尾（greater・received・quickly・friends・wouldn't の wdn）
      if (!g1 && !noWs) {
        for (let e = body.length - 1; e >= 2; e--) {
          const w = SF[body.slice(0, e).join('')];
          if (!w) continue;
          const rest = part(body.slice(e), { passage: false }, true, true);
          const okSuffix = (SF_SUFFIX.test(w) && /^(s|ly|er|ers|est|ed|d|ing|ness|ful|ship|hood|ment|ments|ity|hand|less|liness|en|ening|ened)$/.test(rest) && !(/^(friend|blind)$/.test(w) && /^[aeiouy]|^d$/.test(rest))) ||
            (/^(could|would|should|must|need)$/.test(w) && rest === 'n');
          if (okSuffix) return cap(w.replace(/e$/, /^(d|ed)$/.test(rest) ? 'e' : 'e') + (rest === 'ed' && /e$/.test(w) ? 'd' : rest), st2);
        }
      }
      if (!g1 && body.length > 1 && SF[body.slice(0, -1).join('')] && body[body.length - 1] === '⠎' && !/[⠎]$/.test(SF[body.slice(0, -1).join('')])) {
        const w = SF[body.slice(0, -1).join('')]; if (/^(friend|letter|blind|braille|child|good|great|little|quick)/.test(w)) return cap(w + 's', st2);
      }
      // 前に語が付いた短形語（hereafter・thereabouts・inasmuch・unnecessary・repaid）
      if (!g1 && !noWs) {
        for (let e = 1; e <= body.length - 2; e++) {
          const w = SF[body.slice(e).join('')];
          if (!w || !/^(after|about|much|paid|friend|necessary|above|hand)$/.test(w)) continue;
          const head = e === 1 && body[0] === '⠆' ? 'be' : part(body.slice(0, e), { passage: false }, true);
          if (/^(here|there|where|in|un|re|be|se|im|ever|for|what|hither|thither)$/.test(head)) return cap(head + w, st2);
        }
      }
      // ふつうに1マスずつ読む
      let capNext = pre.next, capAll = pre.all || st.passage, num = false;
      const emit = w => { if (capAll) out += w.toUpperCase(); else if (capNext) { out += w[0].toUpperCase() + w.slice(1); capNext = false; } else out += w; };
      for (let j = 0; j < c.length; j++) {
        if (j < k) continue;
        const x = c[j], nx = c[j + 1], first = j === k && !cont, last = j === c.length - 1;
        if (x === '⠠' && nx === '⠠') { capAll = true; j++; continue; }
        if (x === '⠠' && nx === '⠄') { capAll = st.passage = false; j++; continue; }
        if (x === '⠠') { capNext = true; num = false; continue; }
        if (x === '⠼') { num = true; continue; }
        if (num && EN_DIGIT_REV[x]) { out += EN_DIGIT_REV[x]; continue; }
        if (num && (x === '⠲' || x === '⠂') && EN_DIGIT_REV[nx]) { out += x === '⠲' ? '.' : ','; continue; }
        if (num && PUNCT1[x]) { num = false; out += PUNCT1[x]; continue; }
        if (x === '⠰' && !first && FINAL['⠰'][keyOf(nx)] && !num) { emit(FINAL['⠰'][keyOf(nx)]); j++; continue; }
        if (x === '⠨' && !first && FINAL['⠨'][keyOf(nx)]) { emit(FINAL['⠨'][keyOf(nx)]); j++; continue; }
        if (x === '⠰') { num = false; if (L[nx]) { emit(L[nx]); j++; } continue; }
        num = false;
        if (INIT[x] && INIT[x][keyOf(nx)]) { emit(INIT[x][keyOf(nx)]); j++; continue; }
        if (x === '⠘' && nx === '⠖' && L[c[j + 2]]) { const p2 = out.slice(-1).toLowerCase() + L[c[j + 2]]; const lg = { ae: 'æ', oe: 'œ' }[p2]; if (lg) { out = out.slice(0, -1) + lg; j += 2; continue; } }
        if (EN_MOD_BACK[x + nx]) { const m = EN_MOD_BACK[x + nx]; j += 2; const y = L[c[j]] || ''; emit((y + m).normalize('NFC')); continue; }
        if (L[x]) { emit(L[x]); continue; }
        if (STRONG[x]) { emit(STRONG[x]); continue; }
        if (GROUP[x]) { emit(GROUP[x]); continue; }
        const mid = !first && !last;
        if (x === '⠔') { emit('in'); continue; }
        if (x === '⠢') { emit('en'); continue; }
        if (x === '⠆') { emit(first && !last ? 'be' : mid ? 'bb' : ';'); continue; }
        if (x === '⠒') { emit(first && !last ? 'con' : mid ? 'cc' : ':'); continue; }
        if (x === '⠲') { emit(first && !last ? 'dis' : '.'); continue; }
        if (x === '⠂' && mid) { emit('ea'); continue; }
        if (x === '⠖' && mid) { emit('ff'); continue; }
        if (x === '⠶' && mid) { emit('gg'); continue; }
        const two = x + (nx || ''), three = two + (c[j + 2] || '');
        if (EN_BACK[three]) { out += EN_BACK[three]; j += 2; continue; }
        if (EN_BACK[two]) { out += EN_BACK[two]; j++; continue; }
        if (PUNCT1[x]) { out += PUNCT1[x]; continue; }
        out += '〓';
      }
      return out;
    }
    function word(c, st) {
      // ハイフン・ダッシュで区切って、それぞれの前後の句読符を外す（this?--Was・man—“this）
      const pieces = []; let cur = [], seps = [];
      for (let j = 0; j < c.length; j++) {
        if (c[j] === '⠠' && c[j + 1] === '⠤') { pieces.push(cur); seps.push('—'); cur = []; j++; continue; }
        if (c[j] === '⠤' && !/[⠨⠈⠸⠐]/.test(c[j - 1] || '')) { pieces.push(cur); seps.push('-'); cur = []; continue; }
        cur.push(c[j]);
      }
      pieces.push(cur);
      let out = '';
      pieces.forEach((p, k) => { out += (p.length === 1 && p[0] === '⠦' && k > 0 ? '?' : piece(p, st)) + (seps[k] || ''); });
      return out;
    }
    function piece(c, st) {
      if (!c.length) return '';
      // 大文字パッセージの終わり（⠠⠄）は最後に
      let endPassage = false;
      if (c.length >= 2 && c[c.length - 2] === '⠠' && c[c.length - 1] === '⠄') { c = c.slice(0, -2); endPassage = true; }
      let a = 0, z = c.length, head = '', tail = '';
      for (;;) {
        const two = c.slice(z - 2, z).join('');
        if (z - a > 2 && CLOSE2.includes(two)) { tail = EN_BACK[two] + tail; z -= 2; continue; }
        if (z - a > 3 && c.slice(z - 3, z).join('') === '⠲⠲⠲') { tail = '...' + tail; z -= 3; continue; }
        if (z - a > 1 && /[⠂⠆⠒⠲⠖⠦⠴]/.test(c[z - 1]) && !/[⠨⠠⠘⠐⠸⠈]/.test(c[z - 2] || '')) { tail = PUNCT1[c[z - 1]] + tail; z--; continue; }
        break;
      }
      for (;;) {
        const two = c.slice(a, a + 2).join('');
        if (z - a > 2 && OPEN2.includes(two)) { head += EN_BACK[two]; a += 2; continue; }
        if (z - a > 1 && c[a] === '⠦') { head += '“'; a++; continue; }
        if (z - a > 2 && c[a] === '⠠' && c[a + 1] === '⠴') { head += '’'; a += 2; continue; }
        break;
      }
      const core = c.slice(a, z);
      if (core[0] === '⠠' && core[1] === '⠠' && core[2] === '⠠') { st.passage = true; core.splice(0, 3); }
      // アポストロフィで区切る
      // アポストロフィで区切る。前の部分が縮約語になれるのは、後ろが 's 'd 'll 're 've 't 'm のときだけ（d'ye・t'other は文字）
      const segs = [[]];
      for (const x of core) { if (x === '⠄') segs.push([]); else segs[segs.length - 1].push(x); }
      let out = '';
      segs.forEach((g, k) => {
        if (k) out += "'";
        if (!g.length) return;
        const nextSeg = segs[k + 1];
        const suffixOk = !nextSeg || /^(s|d|ll|re|ve|t|m)$/.test(nextSeg.map(x => L[x] || '?').join(''));
        out += part(g, st, k > 0 || !suffixOk);
      });
      if (endPassage) st.passage = false;
      return head + out + tail;
    }
    return function (cells) {
      const st = { passage: false };
      return Array.from(cells).join('').split('⠀').map(w => w ? word(Array.from(w), st) : '').join(' ');
    };
  })();
  const EN_DIGIT_REV = { __proto__: null }; for (const k in EN_DIGIT) EN_DIGIT_REV[EN_DIGIT[k]] = k;
  function englishFromBraille2(cells) { return G2(cells); }

  // 外国語引用符の中の点字を英文に。英語として読めないとき（〓 が出るとき）は null
  function enFromCells(cells) {
    const arr = Array.from(cells);
    if (!arr.length) return '';
    if (EN_G2) { const t0 = englishFromBraille2(arr); if (!/〓/.test(t0)) return t0; } // 縮約を使う設定なら、まず縮約として読む
    const t = englishFromBraille(arr);
    if (!/〓/.test(t)) return t;
    const t2 = englishFromBraille2(arr); // 縮約（グレード２）
    if (!/〓/.test(t2)) return t2;
    return null;
  }
  function brailleToKana(cellsLine, st) {
    const s = Array.from(cellsLine.replace(/ /g, '⠀'));
    let out = '';
    st = st || {};
    let i0 = 0;
    if (st.url) { // 前の行から続くアドレス（行頭の ⠈ は続きの印）
      st.url = false;
      if (s[0] === '⠈') {
        const [t, j, closed] = infoFromBraille(s, 1);
        out += '⟬↪' + t + (closed ? '⟭' : '');
        if (!closed && j >= s.length) st.url = true;
        i0 = j;
      }
    }
    // 前の行から続く外国語引用符（⠦ が前の行にあって、閉じの ⠴ がまだ来ていない）
    if (st.en) {
      st.en = false;
      let j = i0; while (j < s.length && s[j] === '⠀') { out += ' '; j++; }
      const end = s.indexOf('⠴', j);
      const body = s.slice(j, end < 0 ? s.length : end);
      const t = enFromCells(body);
      if (t != null) {
        out += '⟪↪' + t + (end < 0 ? '↩' : '') + '⟫';
        if (end < 0) st.en = true;
        i0 = end < 0 ? s.length : end + 1;
      } else i0 = j;
    }
    let kagi = false, kakko = false, ins = false, inner = 0, shiji = 0;
    const innerTop = [];
    // 語の頭：行の頭・マスあけのあと・日本語のカッコの開き（⠶ が行の中で奇数個め：「（⟮x = 3⟯）」の式）のあと
    const atStart = j => j === 0 || s[j - 1] === '⠀' || (s[j - 1] === '⠶' && s[j - 2] !== '⠶' && s.slice(0, j).filter(x => x === '⠶').length % 2 === 1);
    const blank = j => j >= s.length || s[j] === '⠀';
    const closer = j => j >= s.length || s[j] === '⠀' || s[j] === '⠤' || s[j] === '⠶';
    for (let i = i0; i < s.length; i++) {
      const c = s[i], n1 = s[i + 1];
      if (c === '⠀') { out += ' '; continue; }
      if (c < '⠀' || c > '⣿') { out += c; continue; }
      if (c === '⠰') { // 単位の2乗・3乗（10m²、100cm³）
        const um = /^⠰([⠅⠉⠍⠙]?⠍)([⠣⠩])(?=$|[⠀⠰⠲⠶⠴⠤])/.exec(s.slice(i, i + 5).join(''));
        if (um) { out += '⟮' + Array.from(um[1]).map(x => REV_LETTER[x]).join('') + (um[2] === '⠣' ? '²' : '³') + '⟯'; i += Array.from(um[0]).length - 1; continue; }
        // 組み立て単位（m/s²・J/(mol·K)・kg·m/s²・s⁻¹）
        const uw = /^⠰((?:⠠?[⠁-⠵]|[⠌⠄⠣⠩⠦⠴]|⠘⠦⠔⠼[⠁⠃⠉]⠴)+?)(?=$|⠀|[⠰⠲⠶⠤⠆⠖⠐](?![⠁-⠵⠠⠌⠄⠣⠩⠦⠴⠘]))/.exec(s.slice(i, i + 40).join(''));
        // （数のすぐあとだけ。語の頭の ⠰⠠⠞⠘⠦⠔⠼⠁⠴ は式の T⁻¹）
        let nb = i - 1; while (nb >= 0 && /[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠂]/.test(s[nb])) nb--;
        if (uw && /[⠄⠣⠩⠘⠦]/.test(uw[1]) && nb < i - 1 && s[nb] === '⠼') {
          const txt = unitFromCells(uw[1]);
          if (txt && UNIT_FULL_RE.test(txt)) { out += '⟮' + txt + '⟯'; i += Array.from(uw[0]).length - 1; continue; }
        }
        // 数のない単位の名前「応力の単位は N/mm² よりも」「kg/m³ で表す」（⠰⠠⠝⠌⠍⠍⠣）：斜線か中点があって、仮名では読めない ²・³・（・· を含むときだけ
        if (uw && /[⠌⠄]/.test(uw[1]) && /[⠄⠣⠩⠦]/.test(uw[1]) && !uw[1].includes('⠘') && (i === 0 || s[i - 1] === '⠀') && /^(?:[⠀⠲⠂⠆⠶]|$)/.test(s[i + Array.from(uw[0]).length] || '')) {
          const txt = unitFromCells(uw[1]);
          if (txt && UNIT_FULL_RE.test(txt)) { out += '⟮' + txt + '⟯'; i += Array.from(uw[0]).length - 1; continue; }
        }
      }
      // 日本語の物質名の反応式（⠰⠶すいそ⠶⠀⠢⠀⠶さんそ⠶⠀⠒⠕⠀⠶みず⠶：手引 第8章第4節）
      if (c === '⠰' && n1 === '⠶' && atStart(i)) {
        let j = i + 1, raw = '', ok = false;
        for (let q = 0; ; q++) {
          if (s[j] !== '⠶') break; const e = s.indexOf('⠶', j + 1); if (e < 0 || e - j > 30 || s.slice(j + 1, e).includes('⠀')) break;
          const k = brailleToKana(s.slice(j + 1, e).join('')); raw += '（' + (typeof k === 'string' ? k : k.kana) + '）'; j = e + 1;
          const op = s.slice(j, j + 4).join('');
          if (op.startsWith('⠀⠢⠀') && s[j + 3] === '⠶') { raw += '+'; j += 3; continue; }
          if (op === '⠀⠒⠕⠀' && s[j + 4] === '⠶') { raw += '→'; ok = true; j += 4; continue; }
          break;
        }
        if (ok && /\+/.test(raw)) { out += '⟮\ue0f0' + raw + '⟯'; i = j - 1; continue; }
      }
      // 数字のあいだのスラッシュ ⠰⠌（125/85 ⠼⠁⠃⠑⠰⠌⠼⠓⠑。手引 第6章）
      if (c === '⠰' && n1 === '⠌' && s[i + 2] === '⠼' && /[0-9]$/.test(out)) { out += '/'; i += 1; continue; }
      // 遺伝子の記号（⠰⠠⠁⠰⠁⠠⠃⠰⠃ = AaBb）：英字の語の中の ⠰ のあとの字は小文字、⠠ のあとは大文字（手引 第8章第4節）
      if (c === '⠰' && atStart(i)) {
        const gm = /^⠰(?:⠠?[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠅⠇⠍⠝⠕⠏⠟⠗⠎⠞⠥⠧⠺⠭⠽⠵])(?:[⠠⠰][⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠅⠇⠍⠝⠕⠏⠟⠗⠎⠞⠥⠧⠺⠭⠽⠵]){1,7}(?=⠀|⠤|$|[⠲⠂⠆⠖⠶])/.exec(s.slice(i, i + 20).join(''));
        // 語の中の ⠰ のあとの字（潜性）か、1字ずつの大文字符（AABB ⠰⠠⠁⠠⠁⠠⠃⠠⠃。ふつうの書き方は ⠰⠠⠠⠁⠁⠃⠃）
        if (gm && (/.⠰[⠁-⠿]/.test(gm[0].slice(1)) || /^⠰(?:⠠[⠁-⠿])+$/.test(gm[0]))) {
          const B = Array.from(gm[0]); let w = '';
          for (let q = 1; q < B.length; q++) { if (B[q] === '⠠') { w += REV_LETTER[B[++q]].toUpperCase(); continue; } if (B[q] === '⠰') { w += REV_LETTER[B[++q]]; continue; } w += REV_LETTER[B[q]]; }
          // 同じ字の組（AA・Aa・aa）が並ぶものだけ（数式の aₙ ⠰⠁⠰⠝ は遺伝子でない）
          if (w.length % 2 === 0 && [...Array(w.length / 2)].every((_, q) => w[2 * q].toLowerCase() === w[2 * q + 1].toLowerCase() && !w.slice(0, 2 * q).toLowerCase().includes(w[2 * q].toLowerCase()))) { out += '\ue0e9' + w; i += B.length - 1; if (s[i + 1] === '⠤') i++; continue; }
        }
      }
      if (((c === '⠰' && n1 === '⠠') || (c === '⠼' && /^⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]+⠠[⠁-⠵]/.test(s.slice(i, i + 8).join('')))) && atStart(i)) { // 化学式（⠰⠠ か 係数⠠ から。右下の数は下がり数字）
        const r = chemFromBraille(s, i, kakko);
        if (r) { out += '⟮' + r[0] + '⟯'; i = r[1] - 1; if (s[r[1]] === '⠠' && r[1] === s.length - 1) { out += '⠠'; st.chemCont = true; i = r[1]; } continue; }
      }
      // 前の行の式の続き（行末 ⠠ のあと、記号で始まる行）：⠒⠒⠼⠁⠋⠭… を ⟮=16x…⟯ と読む
      if (st.mathCont && atStart(i) && /^(?:⠒⠒|⠢⠢|⠔⠔|⠖⠖|⠲⠲|⠨⠒|⠐⠒|⠢|⠔|⠡|⠌⠌)[⠼⠰⠦⠷⠜⠶⠔⠁-⠵]/.test(s.slice(i, i + 4).join(''))) {
        let j = i; while (j < s.length && s[j] !== '⠀') j++;
        let w = s.slice(i, j), tail = '';
        if (w.length > 2 && w[w.length - 1] === '⠠' && w[w.length - 2] !== '⠠') { tail = '⠠'; w = w.slice(0, -1); }
        const mt = mathFromBraille(['⠼', '⠚', ...w]);
        if (!/〓/.test(mt) && mt.startsWith('0') && mathFromBraille.stop < 0) {
          out += '⟮' + mt.slice(1) + '⟯' + tail; st.mathCont = !!tail && j >= s.length; i = j - 1; continue;
        }
      }
      if (i === 0) st.mathCont = false;
      // 前の行の化学反応式の続き（行末 ⠠ のあと、＋・→ で始まる行。手引 第8章第4節）
      if (st.chemCont && i === 0 && /^(?:⠢|⠒⠕|⠒⠒)⠀/.test(s.slice(0, 3).join(''))) {
        const fake = ['⠰', '⠠', '⠓', '⠆', '⠀', ...s.slice(i)], r = chemFromBraille(fake, 0, kakko);
        if (r && r[0].startsWith('\ue0f0H₂ ')) {
          out += '⟮\ue0f0' + r[0].slice(4) + '⟯'; i = r[1] - 5 - 1; const e = r[1] - 5;
          st.chemCont = false; if (s[e] === '⠠' && e === s.length - 1) { out += '⠠'; st.chemCont = true; i = e; } continue;
        }
      }
      if (i === 0) st.chemCont = false;
      if ((c === '⠰' || c === '⠼' || (c === '⠶' && /^⠶[^⠶⠀]{1,24}⠶(?:⠒⠒|⠢|⠔|⠡|⠌⠌)(?:⠼|⠶)/.test(s.slice(i, i + 30).join(''))) || (c === '⠷' && /[⠼⠰⠔⠦⠜]/.test(n1 || '')) || (c === '⠔' && /[⠼⠦⠰⠷⠜]/.test(n1 || '')) || (c === '⠦' && /^⠦(?:⠔[⠼⠰]|⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]+[⠢⠔⠡⠌]|⠰[⠁-⠵][⠢⠔⠡⠌])/.test(s.slice(i, i + 12).join('')))) && (atStart(i) || (c === '⠰' && /^⠰(?:⠦[⠔⠼]|⠷[⠼⠰]|⠜[⠼⠰])/.test(s.slice(i, i + 3).join(''))))) { // 「座標が⠰⠦⠔⠼⠃…」：語の途中でも ⠰（読点ならあとはあく）＋カッコ・分数・根号は式 // 数式（1語まるごと。⠷ で始まる分数 ⠷⠼⠙⠰⠁⠌⠼⠉⠾ も）
        let j = i; while (j < s.length && s[j] !== '⠀') j++;
        // C(−3.4, 0)・{1, 2, 3}・[0, 1]：カッコの中の「, 」と集合の縦線「⠸ 」のあとも式の続き。矢印 ⠀⠒⠕⠀・mod ⠀⠍⠕⠙⠀ をはさんでも続く
        for (;;) {
          const part = s.slice(i, j).join(''); const cnt = re => (part.match(re) || []).length;
          const open = cnt(/⠦/g) - cnt(/⠴/g) + cnt(/⠠⠣/g) - cnt(/⠜⠄/g) + cnt(/⠠⠷/g) - cnt(/⠾⠄/g);
          // ことばの式のカッコの中の語と単位のあいだの1マス（⠰⠶⠐⠟⠴⠁⠝⠀⠰⠠⠧⠶⠒⠒…：手引 第8章第4節 電圧［V］＝…）
          if (/^⠰?⠶/.test(part) && cnt(/⠶/g) % 2 === 1 && s[j] === '⠀' && /^⠰(?:⠠|⠨)?[⠁-⠵⠺]+⠶/.test(s.slice(j + 1, j + 8).join(''))) { j++; while (j < s.length && s[j] !== '⠀') j++; continue; }
          if (open > 0 && (s[j - 1] === '⠂' || s[j - 1] === '⠸') && s[j] === '⠀' && /[⠁-⠿]/.test(s[j + 1] || '')) { j++; while (j < s.length && s[j] !== '⠀') j++; continue; }
          // 「(mod 3)」：カッコの中の mod のあとの1マスも式の続き
          if (open > 0 && /⠦⠍⠕⠙$/.test(part) && s[j] === '⠀' && /[⠼⠁-⠵]/.test(s[j + 1] || '')) { j++; while (j < s.length && s[j] !== '⠀') j++; continue; }
          // カッコの外でも、式の「, 」のあとが数式指示符なしの項（x₁, x₂, …, xₙ ⠭⠠⠂⠂⠀⠭⠠⠆⠂⠀⠂⠂⠂⠂⠀⠭⠰⠝）なら同じ式の続き
          if (s[j - 1] === '⠂' && s[j] === '⠀' && (isMathWord(s.slice(i, j - 1)) || /⠂⠂⠂⠂$/.test(s.slice(i, j).join(''))) && /^(?:⠂⠂⠂|⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]|⠔⠼|[⠁-⠵⠺⠽](?:⠠[⠂⠆⠒⠲⠢⠖⠶⠦⠔⠴]|⠰[⠼⠁-⠵]|⠂(?:⠀|$)|$))/.test(s.slice(j + 1, j + 5).join('').replace(/⠀.*$/, ''))) { j++; while (j < s.length && s[j] !== '⠀') j++; continue; }
          const ahead = s.slice(j, j + 5).join('');
          if (/^⠀⠒⠕⠀[⠼⠰⠔⠢⠦⠁-⠵⠿⠈⠨⠷⠜⠳⠠⠽⠺⠸]/.test(ahead) || /^⠀⠍⠕⠙⠀/.test(ahead) && /[⠼⠁-⠵]/.test(s[j + 5] || '')) { j += ahead.startsWith('⠀⠒') ? 4 : 5; while (j < s.length && s[j] !== '⠀') j++; continue; }
          break;
        }
        let w = s.slice(i, j), tail = '';
        if (w.length > 1 && (w[w.length - 1] === '⠰' || w[w.length - 1] === '⠲')) { tail = w[w.length - 1] === '⠰' ? '、' : '。'; w = w.slice(0, -1); } // 式のあとの読点・句点
        else if (w.length > 2 && w[w.length - 1] === '⠠' && w[w.length - 2] !== '⠠') { tail = '⠠'; w = w.slice(0, -1); } // 次の行に続く式の行末の ⠠ は点のまま
        // 「（温度 ⟮T = 3.7K⟯）、」：式のすぐあとの日本語のカッコの閉じ（⠶）も式に入れない（式の中で ⠶ が対にならないとき）
        if (w.length > 2 && w[w.length - 1] === '⠶' && w[w.length - 2] !== '⠶' && w.filter(x => x === '⠶').length % 2 === 1 && tail !== '⠠') { tail = '）' + tail; w = w.slice(0, -1); }
        // 「（⟮¹⁴C⟯）ワ」：カッコの閉じ ⠶ のあとに助詞が続くときも、閉じの前までを式にする
        else if (tail !== '⠠' && w.filter(x => x === '⠶').length % 2 === 1) { const k = w.lastIndexOf('⠶'); if (k > 1 && w[k - 1] !== '⠶' && /^[⠁-⠿]+$/.test(w.slice(k + 1).join('')) && !/[⠼⠰]/.test(w.slice(k + 1).join('')) && isMathWord(w.slice(0, k))) { j = i + k; w = w.slice(0, k); } }
        // 「,」で並べた1字の文字 ⠰⠁⠂⠀⠰⠃（a, b）
        if (/^⠰(?:⠠|[⠈⠨])?[⠁-⠿]⠂$/.test(w.join('')) && s[j] === '⠀' && s[j + 1] === '⠰') {
          const mt = mathFromBraille(w);
          if (!/〓/.test(mt) && mathFromBraille.stop < 0) { out += '⟮' + mt + '⟯'; i = j - 1; continue; }
        }
        if (isMathWord(w)) {
          const mt = mathFromBraille(w), stop = mathFromBraille.stop;
          if (!/〓/.test(mt) && stop > 0) { out += '⟮' + mt + '⟯'; i = i + stop - 1; continue; } // 式のあとの単位は外字の語として読む
          if (!/〓/.test(mt)) { out += '⟮' + mt + '⟯' + tail; if (tail.startsWith('）') && kakko) kakko = false; if (tail === '⠠' && j >= s.length) st.mathCont = true; i = j - 1; continue; } // 行末の ⠠：式が次の行に続く（式のあとのカッコの閉じは、開いていた第1カッコを閉じる）
          // 「3+1=4（回）」：式のすぐあとの日本語のカッコ（⠶…⠶）は式に入れない
          const k = w.indexOf('⠶');
          if (k > 1 && w[k + 1] !== '⠶' && w[k - 1] !== '⠶' && w.lastIndexOf('⠶') > k && isMathWord(w.slice(0, k))) {
            const mt2 = mathFromBraille(w.slice(0, k));
            if (!/〓/.test(mt2) && mathFromBraille.stop < 0) { out += '⟮' + mt2 + '⟯'; i = i + k - 1; continue; }
          }
        }
      }
      if (c === '⠠' && n1 === '⠦') { // アドレス囲み符号
        const [t, j, closed] = infoFromBraille(s, i + 2);
        out += '⟬' + t + (closed ? '⟭' : '');
        if (!closed && j >= s.length) st.url = true;
        i = j - 1; continue;
      }
      if (c === '⠶' && n1 === '⠶' && !kakko) { out += ins ? '⦆' : '⦅'; ins = !ins; i++; continue; } // 点訳者挿入符
      // 数符
      if (c === '⠼') {
        let j = i + 1, num = '';
        if (s[j] === '⠄' && REV_DIGIT[s[j + 1]] !== undefined) { num = "'"; j++; } // 年号の略 ⠼⠄⠓⠚ → '80
        while (j < s.length) {
          if (REV_DIGIT[s[j]] !== undefined) { num += REV_DIGIT[s[j]]; j++; continue; }
          if (s[j] === '⠂' && REV_DIGIT[s[j + 1]] !== undefined) { num += '.'; j++; continue; }
          // 位取りの点 ⠄（1,000 ⠼⠁⠄⠚⠚⠚）：あとがちょうど3けたの数字のときだけ。「2割の」⠼⠃⠄⠓⠎ の ⠄⠓ は ワリ（2,8 と読まない）
          if (s[j] === '⠄' && [1, 2, 3].every(k => REV_DIGIT[s[j + k]] !== undefined) && REV_DIGIT[s[j + 4]] === undefined) { num += ','; j++; continue; }
          // 時刻の略記 ⠼⠁⠚⠒⠙⠚（10:40）：数の中の ⠒ はコロン。あとの2けたには数符を付けない（文部科学省『点字学習指導の手引』の略記法）
          if (s[j] === '⠒' && /^[0-9]{1,2}$/.test(num) && REV_DIGIT[s[j + 1]] !== undefined && REV_DIGIT[s[j + 2]] !== undefined && REV_DIGIT[s[j + 3]] === undefined) { num += ':' + REV_DIGIT[s[j + 1]] + REV_DIGIT[s[j + 2]]; j += 3; break; }
          break;
        }
        if (!num) { // 数字の続かない数符（前付けのページ番号 ⠼⠂ などの下がり数字）は、点のまま残す
          let k = j; while (k < s.length && /[⠂⠆⠒⠲⠢⠖⠶⠦⠔⠴]/.test(s[k])) k++;
          out += s.slice(i, k).join(''); i = k - 1; continue;
        }
        if (/[0-9]$/.test(out) && /^[0-9]/.test(num)) out += '・'; // 数符を書き直した数（⠼⠃⠼⠉ 二三日）→ 2・3
        out += num;
        if (s[j] === '⠤' && REV_BASE[s[j + 1]] && NUMLIKE_KANA.has(REV_BASE[s[j + 1]])) j++; // つなぎ符
        else if (s[j] === '⠤' && s[j + 1] === '⠼') { out += '-'; j++; } // 3-1（番地・電話番号）
        i = j - 1; continue;
      }
      // 外字符・読点・ふたえカギ・第2カギ・注記符
      if (c === '⠰') {
        if (blank(i + 1)) { out += '、'; continue; }
        if (n1 === '⠼') { // 注記符 ⠰⠼⠁⠆ → ※1
          let j = i + 2, d = '';
          while (REV_DIGIT[s[j]] !== undefined) d += REV_DIGIT[s[j++]];
          if (d && s[j] === '⠆') { out += '※' + d; i = j; continue; }
        }
        if (n1 === '⠏' && /[0-9]$/.test(out)) { out += '％'; i++; continue; }
        if (n1 === '⠯') { out += '＆'; i++; continue; }
        if (n1 === '⠩') { out += '＃'; i++; continue; }
        if (n1 === '⠤') { out += '『'; i++; continue; }
        if (n1 === '⠄') { out += '〈'; i++; continue; } // 第2カギ
        if (n1 === '⠆') { out += '※'; i++; continue; }
        if (n1 === '⠶') { const top = !kakko; out += top ? '｟' : '（'; innerTop.push(top); inner++; i++; continue; } // カッコの中のカッコ（外なら二重カッコ）
        let j = i + 1, word = '', capAll = false, capNext = false;
        while (j < s.length && s[j] !== '⠀') {
          const d = s[j];
          if (d === '⠠' && s[j + 1] === '⠤') break; // 小見出し符
          if (d === '⠠' && s[j + 1] === '⠠') { capAll = true; j += 2; continue; }
          if (d === '⠰' && capAll && REV_LETTER[s[j + 1]]) { capAll = false; j++; continue; } // 大文字の終わり（SDGs）
          if (d === '⠠' && !REV_LETTER[s[j + 1]]) break; // 大文字符でない ⠠（〈Q〉 の閉じ ⠠⠆ など）
          if (d === '⠠') { capNext = true; j++; continue; }
          if (d === '⠤') {
            if (j + 1 >= s.length || s[j + 1] === '⠀' || s[j + 1] === '⠲' || (s[j + 1] === '⠰' && blank(j + 2))) break; // あとが区切り・句読点なら閉じカギ
            if (s[j + 1] === '⠆' || s[j + 1] === '⠤') break; // ⠤⠆ は二重カギの閉じ（『M37』）、⠤⠤ は波線（A～E）
            if (s[j + 1] === '⠼' && word) { word += '-'; j++; continue; } // II-1・LV-1・A-014：英字のあとの ⠤⠼ はハイフン
            if (s[j + 1] === '⠰' && word && (REV_LETTER[s[j + 2]] || (s[j + 2] === '⠠' && (REV_LETTER[s[j + 3]] || s[j + 3] === '⠠')))) { word += '-'; capAll = false; j += 2; continue; } // CS-G221・IHK-WKT
            // 「BASIC」や・「L/C」と：カギの中が英字だけで、あとが助詞1つなら閉じカギ（行の残りのカギが対になるときだけ）
            if (kagi && word && s[i - 1] === '⠤') {
              let k = 0; for (let m = j + 1; m < s.length; m++) if (s[m] === '⠤' && s[m - 1] !== '⠤' && s[m + 1] !== '⠤') k++;
              if (k % 2 === 0 && /^([⠞⠌⠎⠔⠄⠇⠾⠯⠡]|⠐[⠡⠟]|⠅⠐⠞)(⠀|$)/.test(s.slice(j + 1, j + 5).join(''))) break;
            }
            j++; break; // つなぎ符：ここから仮名
          }
          if (d === '⠌' && word && (REV_LETTER[s[j + 1]] || s[j + 1] === '⠠')) { word += '/'; capAll = false; j++; continue; } // mg/dl・L/C・DOS/V
          if (d === '⠌' && word && /[A-Za-z]$/.test(word) && s[j + 1] === '⠶') { word += '/'; j++; break; } // m/（秒）：英字のすぐあとの ⠌ は仮名ではない
          if (d === '⠼') { // 英字の中の数字
            j++;
            while (REV_DIGIT[s[j]] !== undefined) { word += REV_DIGIT[s[j]]; j++; }
            if (s[j] === '⠤' && s[j + 1] === '⠼') { word += '-'; j++; continue; } // fig-02-06
            if (s[j] === '⠤' && s[j + 1] === '⠰' && (REV_LETTER[s[j + 2]] || (s[j + 2] === '⠠' && REV_LETTER[s[j + 3]]))) { word += '-'; j += 2; continue; } // 01-p044・KD369-A-M
            if (s[j] === '⠤') { if (s[j + 1] === '⠆' || s[j + 1] === '⠤' || blank(j + 1) || s[j + 1] === '⠲') break; j++; break; } // ⠤⠆ は 』
            if (s[j] === '⠰' && (REV_LETTER[s[j + 1]] || s[j + 1] === '⠠')) { j++; continue; } // 数字のあとも英字（a〜j）。⠰⠀ は読点
            break; // 数字のあとは仮名（H17ネン）
          }
          if (d === '⠲') { word += '.'; j++; continue; }
          // 英語の短縮形のアポストロフィ（don't ⠰⠙⠕⠝⠄⠞・we're・I'll）：英字の語のあとの ⠄ に t・s・m・d・ll・re・ve が続いて語が終わるとき
          if (d === '⠄' && /[A-Za-z]$/.test(word) && /^(?:⠞|⠎|⠍|⠙|⠇⠇|⠗⠑|⠧⠑)(?:⠀|$|⠲|⠂|⠰⠀|⠖)/.test(s.slice(j + 1, j + 5).join(''))) { word += "'"; j++; continue; }
          if (REV_LETTER[d]) {
            const ch = REV_LETTER[d];
            word += (capAll || capNext) ? ch.toUpperCase() : ch;
            capNext = false; j++; continue;
          }
          break;
        }
        if (j === i + 1) { out += '⠰'; continue; } // 何も続かない外字符は、点のまま残す
        if (word && s[j] === '⠰' && (REV_LETTER[s[j + 1]] || (s[j + 1] === '⠠' && REV_LETTER[s[j + 2]])) && !/[0-9]$/.test(word)) { out += '⟮' + word + '⟯'; i = j - 1; continue; } // xkm・yL（⠰⠭⠰⠅⠍：文字と単位）
        out += word;
        i = j - 1; continue;
      }
      // 外国語引用符 ⠦ … ⠴：中は英語の点字
      if (c === '⠦' && s.indexOf('⠴', i + 1) > i) {
        // 閉じの ⠴ は語の後ろにあるもの（前があいている ⠴ は縮約の was）
        let end = i; do { end = s.indexOf('⠴', end + 1); } while (end > 0 && s[end - 1] === '⠀');
        if (end < 0) end = s.indexOf('⠴', i + 1);
        const body = s.slice(i + 1, end);
        const t = enFromCells(body);
        // 英語として読めないもの（⠦ を別の意味で使った日本語の行など）は、外国語引用符にしない
        if (t != null) { out += '⟪' + t + '⟫'; i = end; continue; }
      }
      // 閉じの ⠴ が次の行にある外国語引用符（英語が行をまたぐ）
      if (c === '⠦' && /^[⠠⠼⠁-⠵⠈⠘⠸⠐⠨⠰⠦]/.test(n1 || '') && (i === 0 || /[⠀⠶⠤⠷⠾⠄⠆⠒⠲⠂⠔]/.test(s[i - 1]))) {
        const t = enFromCells(s.slice(i + 1));
        if (t != null) { out += '⟪' + t + '↩⟫'; st.en = true; break; }
      }
      if (c === '⠤') {
        if (n1 === '⠂' && shiji > 0) { out += '〗'; shiji--; i++; continue; }
        if (n1 === '⠆') { out += '』'; i++; continue; }
        if (n1 === '⠤') { out += '～'; i++; continue; }
        // 語の中の伏せ字の前のつなぎ符（ヨコ⠤○⠤シ：手引 第6章「横〇市」）
        if (n1 === '⠐' && /^[⠵⠷⠽⠿⠾]$/.test(s[i + 2] || '') && /[ァ-ヺー]$/.test(out)) { out += '‐'; continue; }
        out += kagi ? '」' : '「'; kagi = !kagi; continue;
      }
      if (c === '⠶' && n1 === '⠄' && ins) { out += '⦆'; ins = false; i++; continue; }
      if (c === '⠶') {
        if (n1 === '⠆' && inner > 0) { out += innerTop.pop() ? '｠' : '）'; inner--; i++; continue; }
        if (n1 === '⠂') { out += '〕'; i++; continue; }
        out += kakko ? '）' : '（'; kakko = !kakko; continue;
      }
      if (c === '⠐') {
        if (blank(i + 1)) { out += '・'; continue; }
        if (n1 === '⠰' && /[A-Za-z]$/.test(out)) { out += '・'; continue; } // T・P・O：英字のあとの中点（すぐ外字符が続く）
        if (n1 === '⠤') { out += '〖'; shiji++; i++; continue; } // 第1指示符
        const fuse = { '⠵': '○', '⠷': '△', '⠽': '□', '⠿': '╳', '⠾': '◌' }[n1]; // 伏せ字
        if (fuse) { out += fuse; i++; if (s[i + 1] === '⠤' && /^[⠁-⠿]$/.test(s[i + 2] || '') && s[i + 2] !== '⠤') { out += '‐'; i++; } continue; } // ○○⠤カ（伏せ字のあとのつなぎ符）
        if (n1 === '⠶') { out += '〔'; i++; continue; }
        if (n1 === '⠂') { out += ':'; i++; continue; }
        if (REV_DAKU[n1]) { out += REV_DAKU[n1]; i++; continue; }
      }
      if (c === '⠠' && n1 === '⠶') { out += '⦅'; ins = true; i++; continue; }
      if (c === '⠠' && n1 === '⠤') { out += '：'; i++; continue; } // 第1小見出し符
      if (c === '⠸' && s.slice(i, i + 4).join('') === '⠸⠭⠭⠇') { out += '（＿）'; i += 3; continue; } // 空欄符号
      // 星印（行頭の印）
      // （カッコの中の米印「（※）」⠶⠔⠔⠶ も印。ヲヲ と読まない）
      // 米印＋注の番号「※1」⠔⠔⠼⠁・カッコのあいだの「）※（」も印（仮名の ヲヲ は日本語にない）
      if (c === '⠔' && n1 === '⠔' && s[i + 2] !== '⠔' && (((atStart(i) || s[i - 1] === '⠶') && (blank(i + 2) || s[i + 2] === '⠶' || s[i + 2] === '⠼' || /[⠡-⠿]/.test(s[i + 2] || ''))) || (REV_DIGIT[s[i - 1]] !== undefined && s.slice(0, i).join('').match(/⠼[⠁-⠚⠛⠂⠄]*$/) && (blank(i + 2) || s[i + 2] === '⠶')))) { out += '⁑'; i++; continue; } // 「※写真」「3※」も印
      if ((blank(i + 2) || (s[i + 2] === '⠶' && c === '⠔')) && ((atStart(i) && ((c === '⠔' && n1 === '⠔') || (c === '⠢' && n1 === '⠢'))) || (c === '⠠' && n1 === '⠢'))) {
        out += c === '⠔' ? '⁑' : c === '⠢' ? '⁂' : '⁎'; i++; continue;
      }
      if (c === '⠠') {
        if (n1 === '⠆') { out += '〉'; i++; continue; }
        if (REV_HANDAKU[n1]) { out += REV_HANDAKU[n1]; i++; continue; }
      }
      // 「キマル!!」「エッ!?」：語のあとの ⠖⠖・⠖⠢・⠢⠖・⠢⠢ は続けた感嘆符・疑問符（点字の手本 ⠣⠵⠙⠖⠖。ヱヱ とは読まない）
      if ((c === '⠖' || c === '⠢') && (n1 === '⠖' || n1 === '⠢') && i > 0 && !blank(i - 1)) {
        let j = i; while (j < s.length && j - i < 4 && (s[j] === '⠖' || s[j] === '⠢')) j++;
        if (closer(j)) { for (let k = i; k < j; k++) out += s[k] === '⠖' ? '！' : '？'; i = j - 1; continue; }
      }
      if (c === '⠢' && closer(i + 1)) { out += '？'; continue; }
      if (c === '⠲' && closer(i + 1)) { out += '。'; continue; }
      if (c === '⠖' && closer(i + 1)) { out += '！'; continue; }
      if (REV_COMBO[c] && REV_COMBO[c][n1]) { out += REV_COMBO[c][n1]; i++; continue; }
      if (c === '⠘' && REV_SMALL[n1]) { out += REV_SMALL[n1]; i++; continue; }
      if (c === '⠒' || c === '⠂') { // 長い棒線・点線は長さを残す
        let j = i; while (s[j] === c) j++;
        const n = j - i;
        if (c === '⠒' && n >= 4) { out += '━'.repeat(n); i = j - 1; continue; }
        if (c === '⠂' && n >= 4) { out += '…'.repeat(n); i = j - 1; continue; }
      }
      // 矢印 ⠒⠒⠕（前後ろを一マスあける。手引 第6章 トーキョー□…□ーーた□ナガノ）：1語の ⠒⠒⠕ は →（―タ と読まない）
      // 式と式（小文字の文字）のあいだの ⠒⠒⠕ は論理の ⇒（『微分積分30講』f′(p)>0 ⇒ …。→ と読むと写像の矢印 ⠒⠕ に書き戻ってしまう）
      if (c === '⠒' && n1 === '⠒' && s[i + 2] === '⠕' && atStart(i) && blank(i + 3)) { out += /(?:^|[ 　])(?:[a-z]|⟮[^⟯]*⟯) $/.test(out) && s[i + 4] === '⠰' && /[⠁-⠵⠦⠷⠔⠈]/.test(s[i + 5] || '') ? '⇒' : '→'; i += 2; continue; }
      // 式と式のあいだの ⠪⠒⠒⠕ は論理の ⇔（数学の点字書：y=√x ⇔ x=y² ⠰⠽⠒⠒⠜⠭⠀⠪⠒⠒⠕⠀⠰⠭⠒⠒⠽⠘⠼⠃）
      if (c === '⠪' && n1 === '⠒' && s[i + 2] === '⠒' && s[i + 3] === '⠕' && atStart(i) && blank(i + 4) && /⟯ $/.test(out) && s[i + 5] === '⠰') { out += '⇔'; i += 3; continue; }
      if (c === '⠒' && n1 === '⠒') { out += '―'; i++; continue; }
      if (c === '⠂' && n1 === '⠂' && s[i + 2] === '⠂') { out += '…'; i += 2; continue; }
      if (REV_BASE[c]) { out += REV_BASE[c]; continue; }
      out += c; // 読めない点はそのまま残す（かなを手直しして書き直しても、元の点に戻る）
    }
    return out;
  }

  // ---------- 墨字 → かな分かち書き（kuromoji トークン列から） ----------
  const KANJI_DIGIT = { __proto__: null, '〇': 0, '零': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
  const KANJI_UNIT = { __proto__: null, '十': 10, '百': 100, '千': 1000 };
  const BIG_UNIT = { __proto__: null, '万': 'マン', '億': 'オク', '兆': 'チョー' };
  // 1字の名字としてよく使う字（林三郎 → ハヤシ サブロー。宗一郎・慎一郎 のように1字＋一郎で一つの名にはしない）。平 は名の字（平二郎 ヘイジロー：青べか物語の点字 22：タイラ ジロー 0）
  const SURNAME1 = new Set([...'林森原東西南北関堀辻岡谷沢島嶋杉松梅桜竹星泉浜岩石柳菊萩藤畑畠牧宮坂峰岸塚滝沼池室青黒白赤鈴秋浅本前内市']);
  // 行く といっしょに使う語（旅行に行く・散歩も行った）。行う（オコナウ）の手がかりにしない
  const IKU_MOVE = /^(旅行|出張|散歩|観光|留学|見学|参拝|遠足|買い物|買物|通学|通勤|通院|見物|見舞い|お見舞い|登山|釣り|旅|ドライブ|ハイキング|キャンプ|墓参り|お参り|初詣|花見|迎え|お迎え|応援|遊び|食事|飲み|散策|帰省|外出|外食|海外|ピクニック|スキー|海水浴|祭り|お祭り|ショッピング|デート|コンサート|ライブ|映画|美容院|床屋|トイレ|お手洗い|手洗い|旅先|里帰り|研修旅行|修学旅行|社員旅行|家族旅行|新婚旅行|墓参|偵察|迎|見送り|お見送り|お使い|使い|用事|仕事|バイト|アルバイト|稽古|お稽古|練習|塾|授業|学校|会社|病院)$/;
  const WAGO_HITO = { __proto__: null, 箱: 'ハコ', 袋: 'フクロ', 切れ: 'キレ', 皿: 'サラ', 株: 'カブ', 房: 'フサ', 束: 'タバ' };
  const WAGO_TSU = ['', 'ヒトツ', 'フタツ', 'ミッツ', 'ヨッツ', 'イツツ', 'ムッツ', 'ナナツ', 'ヤッツ', 'ココノツ'];

  function parseSmallNumber(part) {
    if (/^[0-9.,]+$/.test(part)) return part;
    if (!/[十百千]/.test(part)) {
      let r = '';
      for (const ch of part) {
        if (KANJI_DIGIT[ch] !== undefined) r += KANJI_DIGIT[ch];
        else if (isDigit(ch)) r += ch;
        else return null;
      }
      return r;
    }
    let total = 0, num = 0;
    for (const ch of part) {
      if (KANJI_DIGIT[ch] !== undefined) num = num * 10 + KANJI_DIGIT[ch];
      else if (isDigit(ch)) num = num * 10 + Number(ch);
      else if (KANJI_UNIT[ch]) { total += (num || 1) * KANJI_UNIT[ch]; num = 0; }
      else return null;
    }
    return String(total + num);
  }
  // 公式の点字の数の書き方：位取りのカンマは書かず、1万以上は「マン・オク」で区切り、千の位で端数がなければ「セン」
  // （3,000円 → 3ゼンエン、28,000円 → 2マン 8センエン、16,520 → 1マン 6520、2,234 → 2234。公式の点字データ：セン・ゼン 4286、,000 0）
  function bigNumber(d) {
    if (d.length > 16 || /^0/.test(d)) return d;
    const g = [];
    for (let e = d.length; e > 0; e -= 4) g.unshift(d.slice(Math.max(0, e - 4), e));
    const units = ['', 'マン', 'オク', 'チョー'];
    const parts = [];
    g.forEach((x, k) => {
      const v = +x, u = units[g.length - 1 - k];
      if (!v) return;
      // 1,000万円 → 1センマンエン、3,000万 → 3ゼンマン（点字データ：1センマン 203・1000マン 29、3ゼンマン 58・3000マン 13）
      if (v >= 1000 && v % 1000 === 0) parts.push((v / 1000) + (v === 3000 ? 'ゼン' : 'セン') + u);
      else parts.push(v + u);
    });
    return parts.join(' ') || '0';
  }
  // 数の語（例：二十七、３兆２４００万、28,000）→ 「27」「3チョー 2400マン」「2マン 8セン」
  function numberToKana(surface) {
    if (surface === '千' && !numberToKana.numCtx) return 'セン';
    if (surface === '百' && !numberToKana.numCtx) return 'ヒャク';
    if (/^[0-9]{1,3}(?:,[0-9]{3})+$/.test(surface)) return bigNumber(surface.replace(/,/g, ''));
    const groups = surface.match(/[^万億兆]+[万億兆]?|[万億兆]/g) || [];
    const parts = [];
    for (let k = 0; k < groups.length; k++) {
      const g = groups[k];
      const unit = BIG_UNIT[g.slice(-1)] ? g.slice(-1) : '';
      const body = unit ? g.slice(0, -1) : g;
      let n = body ? parseSmallNumber(body.replace(/^([0-9]{1,3}(?:,[0-9]{3})+)$/, x => x.replace(/,/g, ''))) : '1';
      if (n === null) return null;
      // 「2万4千」の最後の千の位（端数なし）は「4セン」
      // 「194万9,000円」のように カンマの千 も同じ（国税庁の点字：194マン 9センエン）
      if (!unit && groups.length > 1 && (/千$/.test(body) || /^[1-9],?000$/.test(body)) && /^[1-9]000$/.test(n)) n = n[0] + (n[0] === '3' ? 'ゼン' : 'セン');
      // 「五千円」「5千人」：漢字の 千 で終わる数（端数なし）も「5セン」（手引 第6章の例 数５せん（五千）。点字データ Nセン 5069：N000 1169、NDL の小説 22：0）
      else if (!unit && groups.length === 1 && /千$/.test(body) && /^[1-9]000$/.test(n)) n = n[0] + (n[0] === '3' ? 'ゼン' : 'セン');
      // 1,000万・3千万 → 1センマン・3ゼンマン
      if (unit && /^[1-9]000$/.test(n)) n = n[0] + (n[0] === '3' ? 'ゼン' : 'セン');
      parts.push(n + (unit ? BIG_UNIT[unit] : ''));
    }
    return parts.join(' ');
  }

  function longVowel(R, P, isVerb) {
    const r = Array.from(R), p = Array.from(P || R);
    const out = r.slice();
    for (let i = 1; i < r.length; i++) {
      if (r[i] !== 'ウ') continue;
      if (isVerb && i === r.length - 1) continue; // 動詞の活用語尾は「ウ」のまま
      if (p.length === r.length) {
        if (p[i] === 'ー') out[i] = 'ー';
      } else if (O_ROW.has(r[i - 1]) || U_ROW.has(r[i - 1])) {
        out[i] = 'ー';
      }
    }
    return out.join('');
  }

  const OPEN_BRACKETS = new Set('「『（(〔［[【“〈《＜'.split(''));
  const CLOSE_BRACKETS = new Set('」』）)〕］]】”〉》＞'.split(''));
  const PUNCTS = new Set('。、，．？！?!・…‥'.split(''));
  const UNITS = new Set(['ド', 'エン', 'ドル', 'パーセント', 'パーミル', 'ユーロ', 'ポンド', 'セント', 'ウォン', 'カシド', 'ネン', 'ガツ', 'ニチ', 'ジ', 'フン', 'ビョー']);
  // ローマ数字・英字のあとの1字の助数詞（Ⅲ章 → III ショー）。辞書が人名などに読むのを防ぐ
  const COUNTER = { __proto__: null, '躯': 'ク', '章': 'ショー', '節': 'セツ', '条': 'ジョー', '項': 'コー', '号': 'ゴー', '巻': 'カン', '部': 'ブ', '話': 'ワ', '回': 'カイ', '位': 'イ', '世': 'セイ', '型': 'ガタ', '組': 'クミ', '期': 'キ', '類': 'ルイ', '式': 'シキ', '段': 'ダン', '級': 'キュー', '箇': 'コ' };
  const SPACED = new Set(['→', '⇒', '←', '↔', '＝']); // 前後を1マスあける記号
  // 1字の接頭語で、あとを区切るもの（約・満は数の前：ヤク 2000ニン 1731：1、マン 1サイ 4479：1。翌：ヨク エイギョービ 35：8）
  // 新・両・前・全・総・元 は続ける（点字図書：シンセイド 54：1、シンキロク 14：0、リョーチーム 3：0、ゼンセイキ 8：1、ゼンシセツ 9：0、ゼンコーモク 5：0、
  // ソーヒヨー 154：0、ソーメンセキ 11：0。点訳ナビゲーター（全視情協、『点訳のてびき』準拠）：ゼンシャイン、ゼンジチタイ、ソーシューニュー、リョーチョシャ、シンシャチョー）
  // ただし、あとが数・固有名詞・2語以上の複合語のとき（ゼン 5カン、シン シコク、ゼン シカク ショーガイシャ、ソー コテイ シサンゼイ）と、
  // 前・元 のあとが役職や人のとき（ゼン コーチョー、モト シャチョー：点訳ナビゲーター。点字データ ゼン カイチョー 3：0、モト シュショー 4：0）は区切る
  const SEP_PREFIX = new Set(['各', '旧', '毎', '現', '故', '約', '満', '翌', '同', '貴', '当', '要']); // 要予約 ヨー ヨヤク 280：0、要証明 ヨー ショーメイ 164：0（要介護・要支援・要援護者・要注意 は続ける） // 当法人 トー ホージン（愛盲時報） // 同議員 ドー ギイン・同規定 ドー キテイ（愛盲時報）、貴自治体 キ ジチタイ（厚労省 14：0）
  const PREFIX_PERSON = /^(会長|副会長|社長|副社長|校長|副校長|教頭|園長|学長|総長|館長|所長|署長|院長|局長|部長|課長|係長|室長|店長|支店長|頭取|理事長|理事|監事|専務|常務|取締役|顧問|相談役|議長|副議長|議員|委員長|委員|代表|首相|総理|副総理|大臣|副大臣|長官|次官|知事|副知事|市長|副市長|町長|村長|区長|首長|大統領|副大統領|総裁|副総裁|幹事長|党首|首脳|大使|総領事|領事|監督|主将|選手|横綱|大関|王者|主席|国王|天皇|皇帝|将軍|藩主|職員|社員|教員|教諭|教授|准教授|講師|会員|役員|部員|隊員|団員|行員|館員|所員|局員|担当者|編集長|事務局長|事務総長|夫|妻|政権|内閣|執行部)$/;
  // 旧 のあとでも、1語になっている語は続ける（点訳ナビゲーター：キューセイド、キューセカイ、キュータイリク、キューシャカイ。点字データ キュージタイ 5：0）
  const KYU_JOIN = /^(制度|世界|大陸|社会|住民|街道|国道|市街|市街地|地区|字体|漢字|仮名|仮名遣い|かなづかい|正月|石器|暦)$/;
  // 現 のあとでも、1語になっている語は続ける（点訳ナビゲーター：ゲンジテン、ゲンジューショ、ゲンダンカイ。点字データ ゲンダンカイ 26：2）
  const GEN_JOIN = /^(段階|時点|住所|存在)$/;
  // 同 のあとでも、1語になっている語は続ける（点字データ ドーセダイ 34：2、ドーテイド 49：4、ドージキ 58：2、ドーネンダイ 57：0、ドーネンレイ 17：3、ドーガクネン 10：0）
  const DOU_JOIN = /^(世代|程度|時期|年代|年齢|学年)$/;
  const ATTACH = new Set(['/', '／', '+', '×', '÷', '−', '-', '－', '‐', '\u02bc', '※', '～', '〜', '~']); // 前後を続ける記号（※1 は注記符、波線 ～ は公式 107704：14）
  const isKanji2 = s => /^[一-鿿々]{2}$/.test(s);
  const isLatinWord = s => /^[A-Za-zÀ-ÖØ-öø-ɏḀ-ỿ][A-Za-zÀ-ÖØ-öø-ɏḀ-ỿ0-9.]*$/.test(s);

  // 1字の漢字の読みの表（辞書が1字だけでは読めない漢字）
  let KANJI_YOMI = null;
  const kyText = typeof TENJI_KANJI_YOMI !== 'undefined' ? TENJI_KANJI_YOMI : (typeof require === 'function' ? (() => { try { return require('./kanji-yomi.js'); } catch (e) { return ''; } })() : '');
  // まれな漢字の読み（js/kanji-unihan.js。Unicode の Unihan データベースから。ページでは後から読み込む）
  let KANJI_UNIHAN = null;
  const kuText = () => typeof root !== 'undefined' && root.TENJI_KANJI_UNIHAN ? root.TENJI_KANJI_UNIHAN : typeof TENJI_KANJI_UNIHAN !== 'undefined' ? TENJI_KANJI_UNIHAN : (typeof require === 'function' ? (() => { try { return require('./kanji-unihan.js'); } catch (e) { return ''; } })() : '');
  // 漢字の音読み・訓読み（js/kanji-reads.js。Unihan の kJapanese。カッコの読みがなが前の漢字の読みでできているかを見る）
  let KANJI_READS = null;
  const krText = () => typeof root !== 'undefined' && root.TENJI_KANJI_READS ? root.TENJI_KANJI_READS : typeof TENJI_KANJI_READS !== 'undefined' ? TENJI_KANJI_READS : (typeof require === 'function' ? (() => { try { return require('./kanji-reads.js'); } catch (e) { return ''; } })() : '');
  const VOICE1 = { __proto__: null, カ: 'ガ', キ: 'ギ', ク: 'グ', ケ: 'ゲ', コ: 'ゴ', サ: 'ザ', シ: 'ジ', ス: 'ズ', セ: 'ゼ', ソ: 'ゾ', タ: 'ダ', チ: 'ヂ', ツ: 'ヅ', テ: 'デ', ト: 'ド', ハ: 'バ', ヒ: 'ビ', フ: 'ブ', ヘ: 'ベ', ホ: 'ボ' };
  const HALF1 = { __proto__: null, ハ: 'パ', ヒ: 'ピ', フ: 'プ', ヘ: 'ペ', ホ: 'ポ' };
  // 漢字の並び surf の読みを、字ごとの読み（連濁・促音・送りがなを除いた訓読み・字のあいだの ノ・ガ・ツ）でつないで R にできるか
  // 1字の漢字の音読み（Unihan の読みのうち、はじめの音読みらしい読み：ソウ・シン・ケイ）。名の「聡一郎」の 聡 など
  function kanjiOn1(c) {
    if (!KANJI_READS) { const t = krText(); if (!t) return null; KANJI_READS = new Map(); for (const x of t.split(',')) if (x) { const c0 = Array.from(x)[0]; KANJI_READS.set(c0, x.slice(c0.length).split('|')); } }
    const rs = KANJI_READS.get(c); if (!rs) return null;
    for (const r of rs) if (/^[ァ-ヺ][ャュョ]?[ンウイキクツチ]?$/.test(r)) return r;
    return null;
  }
  // 1字の漢字の訓読み（名の「増さん」の 増 → マス。音読みらしくない2〜3字の読みのうちはじめのもの。なければ音読み）
  function kanjiKun1(c) {
    if (!KANJI_READS) { const t = krText(); if (!t) return null; KANJI_READS = new Map(); for (const x of t.split(',')) if (x) { const c0 = Array.from(x)[0]; KANJI_READS.set(c0, x.slice(c0.length).split('|')); } }
    const rs = KANJI_READS.get(c); if (!rs) return null;
    for (const r of rs) if (/^[ァ-ヺー]{2,3}$/.test(r) && !/^[ァ-ヺ][ャュョ]?[ンウイキクツチ]?$/.test(r)) return r;
    return kanjiOn1(c);
  }
  function rubyFits(surf, R, voiceFirst) {
    if (!KANJI_READS) { const t = krText(); if (!t) return false; KANJI_READS = new Map(); for (const x of t.split(',')) if (x) { const c = Array.from(x)[0]; KANJI_READS.set(c, x.slice(c.length).split('|')); } }
    const ch = Array.from(surf); if (!ch.length || ch.length > 8) return false;
    const opts = [];
    for (let k = 0; k < ch.length; k++) {
      const base = ch[k] === '々' && k ? opts[k - 1].base : KANJI_READS.get(ch[k]);
      if (!base) return false;
      const set = new Set();
      for (const r of base) {
        const vs = [r];
        if (r.length >= 3) vs.push(r.slice(0, -1)); // 訓読みの送りがな（ノゾム → ノゾ）
        if (r.length >= 4) vs.push(r.slice(0, -2));
        for (const v of vs) {
          set.add(v);
          if ((k > 0 || voiceFirst) && VOICE1[v[0]]) set.add(VOICE1[v[0]] + v.slice(1)); // 連濁（藤川 フジガワ）
          if ((k > 0 || voiceFirst) && HALF1[v[0]]) set.add(HALF1[v[0]] + v.slice(1)); // 半濁（一本 イッポン）
          if (k < ch.length - 1 && v.length >= 2 && /[ツチキクフ]$/.test(v)) set.add(v.slice(0, -1) + 'ッ'); // 促音（日記 ニッキ）
        }
      }
      opts.push({ base, set: [...set] });
    }
    const memo = new Map();
    const go = (k, p) => {
      if (k === ch.length) return p === R.length;
      const key = k * 1000 + p; if (memo.has(key)) return memo.get(key);
      let ok = false;
      for (const v of opts[k].set) {
        if (R.startsWith(v, p)) {
          if (go(k + 1, p + v.length)) { ok = true; break; }
          // 字のあいだの ノ・ガ・ツ（山辺 ヤマノベ、関ヶ原）
          if (k < ch.length - 1 && /^[ノガツ]$/.test(R[p + v.length] || '') && go(k + 1, p + v.length + 1)) { ok = true; break; }
        }
      }
      memo.set(key, ok); return ok;
    };
    return go(0, 0);
  }
  const parseKy = (text, map) => { for (const x of String(text || '').split(',')) if (x) { const c = Array.from(x)[0]; map.set(c, x.slice(c.length)); } return map; };
  function kanjiYomi(surf) {
    if (!KANJI_YOMI) KANJI_YOMI = parseKy(kyText, new Map());
    if (!KANJI_UNIHAN) { const t = kuText(); if (t) KANJI_UNIHAN = parseKy(t, new Map()); }
    let out = '';
    for (const ch of surf) {
      if (/[ぁ-ゖァ-ヺー]/.test(ch)) { out += toKatakana(ch); continue; }
      const r = KANJI_YOMI.get(ch) || (KANJI_UNIHAN && KANJI_UNIHAN.get(ch));
      if (!r) return null;
      out += r;
    }
    return out ? lexPron(out) : null;
  }
  // kuromoji のトークンを語に整える（数の連続をまとめる）
  // ---------- 追加の辞書（読み）：ダウンロードして使う ----------
  // UniDic（国立国語研究所）・SudachiDict・mecab-ipadic-NEologd・日本郵便の住所と事業所の読みから、
  // 今の辞書（kuromoji の IPA 辞書）にない語と、今の辞書の組み合わせでは読みが違う語だけを集めたもの。
  // 1行：見出し \t 読み \t 発音 \t 品詞（N 普通名詞・P 人名・L 地名・O 組織・G 固有名詞）\t ほかの読み \t 種類（u・m・s）\t 点数
  // 公式の点字データ（約164万行）に出てくる読みで確かめた語は、点数に10を足してある。
  // 辞書はいくつでも重ねて使える（一般の語・人名・地名…を別々にダウンロードする）。見出しの順に並べておく
  const LEXES = new Map(); // id → { text, offs }
  function loadLexicon(text, id = 'main') {
    CONFIG_VER++;
    if (!text) { LEXES.delete(id); return 0; }
    const offs = [];
    let o = 0;
    while (o < text.length) {
      const e = text.indexOf('\n', o);
      if (text.charCodeAt(o) !== 35 && (e < 0 ? text.length : e) > o) offs.push(o); // # で始まる行（説明）と空行は飛ばす
      if (e < 0) break;
      o = e + 1;
    }
    LEXES.set(id, { text, offs: Int32Array.from(offs) });
    return offs.length;
  }
  const lexIds = () => [...LEXES.keys()];
  function lexGet1(L, surf) {
    let lo = 0, hi = L.offs.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1, o = L.offs[mid], k = L.text.slice(o, L.text.indexOf('\t', o));
      if (k === surf) {
        const e = L.text.indexOf('\n', o);
        const f = L.text.slice(o, e < 0 ? undefined : e).split('\t');
        return { surface: f[0], reading: f[1], pron: f[2] || '', pos: f[3] || 'N', alts: f[4] ? f[4].split(',') : [], kind: f[5] || 'm', score: +f[6] || 0 };
      }
      if (k < surf) lo = mid + 1; else hi = mid - 1;
    }
    return null;
  }
  function lexGet(surf) {
    let best = null;
    for (const L of LEXES.values()) {
      const e = lexGet1(L, surf);
      if (e && (!best || e.score > best.score)) best = e;
    }
    return best;
  }
  const LEX_KANJI = /[一-鿿々〆ヶ㐀-䶿豈-鶴]/;
  // 発音のない部分の読み：オ段・ウ段のあとの「ウ」を長音にする（コウ → コー、チュウ → チュー）
  const lexPron = R => R.replace(/([オコゴソゾトドノホボポモヨロヲョォウクグスズツヅヌフブプムユルュゥヴ])ウ/g, '$1ー');
  // パックの発音の列の長音は、読みの「ウ」のところだけ使う（UniDic の発音 ケーエー・オーウチ は、点字では ケイエイ・オオウチ）
  const lexPronFrom = (R, P) => { let o = ''; for (let k = 0; k < R.length; k++) o += R[k] === 'ウ' && P[k] === 'ー' ? 'ー' : R[k]; return o; };
  const lexNounOk = t => (t.pos === '名詞' && !['非自立', '代名詞', '数'].includes(t.pos_detail_1) && !t.isNumber) || t.pos === '接頭詞' || t.word_type === 'UNKNOWN';
  const lexStemOk = t => /^[一-鿿々]+$/.test(t.surface_form) && ((t.pos === '動詞' && t.conjugated_form === '体言接続特殊２') || (t.pos === '形容詞' && t.conjugated_form === 'ガル接続'));
  const lexNumKan = t => t.pos === '名詞' && t.pos_detail_1 === '数' && !t.isNumber && /^[一二三四五六七八九十百千万〇]+$/.test(t.surface_form);
  const LEX_POS = { __proto__: null, P: ['固有名詞', '人名'], L: ['固有名詞', '地域'], O: ['固有名詞', '組織'], G: ['固有名詞', '一般'], N: ['一般', '*'] };
  // 今の辞書の区切りに沿って、追加の辞書の語に合うところを探し、読みを直す。
  // 区切りの前後で読みが合う語はそのまま残し（日本｜赤十字社 の分かち書きを保つ）、読みの違う部分だけを1語にまとめる
  function applyLexicon(tokens) {
    if (!LEXES.size || !tokens.length) return tokens;
    const out = [];
    for (let i = 0; i < tokens.length;) {
      let hit = null, hitJ = -1, s = '';
      const spans = [];
      for (let j = i; j < tokens.length && j < i + 6; j++) {
        const t = tokens[j];
        if (!t.surface_form || /\s/.test(t.surface_form)) break;
        s += t.surface_form;
        if (s.length > 16) break;
        spans.push([j, s]);
      }
      for (let k = spans.length - 1; k >= 0; k--) {
        const [j, surf] = spans[k];
        if (!LEX_KANJI.test(surf)) continue;
        const single = j === i;
        const t0 = tokens[i];
        const unknown = t0.word_type === 'UNKNOWN' || !t0.reading || t0.reading === '*';
        if (single && !unknown) {
          // 1語：今の辞書が知っている2字以上の名詞で、大きな辞書どうしが同じ読みで一致するもの（点数5以上）だけ、読みだけ直す
          // （者・中 のような1字の語は、前後で読みが変わるので、このエディタの決まりに任せる）
          if (Array.from(surf).length < 2 || !lexNounOk(t0) || t0.pos_detail_1 === '接尾') continue;
          const e = lexGet(surf);
          if (e && e.kind === 's' && e.score >= 5) {
            out.push({ ...t0, reading: e.reading, pronunciation: e.pron || e.reading, lex: true, lexAlts: e.alts.length ? e.alts : null });
            hit = 'done'; hitJ = j; break;
          }
          continue;
        }
        // 漢数字の語（安倍晋三・安達二十三・田中経一）は、姓で始まる人名の見出しのときだけ含める（二十八 ツチヤ・第四 ダイシ のような見出しを数に付けない）
        const numIn = !single && tokens.slice(i, j + 1).some(t => !lexNounOk(t) && lexNumKan(t));
        // 辞書が知らない漢語を、動詞・形容詞の語幹に分けたもの（粘｜度 ネバ タビ、不｜織｜布 フ オ ヌノ、探｜傷）は、漢字だけの見出しなら合わせる
        const stemIn = !single && /^[一-鿿々]+$/.test(surf) && tokens.slice(i, j + 1).some(lexStemOk);
        const strictOk = !(!single && (!tokens.slice(i, j + 1).every(t => lexNounOk(t) || lexNumKan(t) || (stemIn && (lexStemOk(t) || (t.pos === '名詞' && t.pos_detail_1 === '非自立')))) || tokens[i].pos_detail_1 === '接尾' || tokens[j].pos === '接頭詞' || (stemIn && lexStemOk(tokens[j]))));
        let e = lexGet(surf);
        if (!e) continue;
        // 種類 x（SudachiDict の、今の辞書が2語以上に分ける語：あと払い・すげ笠・こけら葺き）は、名詞でない語（払い・葺き）を含んでもよい。
        // ただし、最後の語が動詞・形容詞で、あとに ます・た・て などが続く（あと払いました）ときや、句読点・記号をはさむときは使わない
        if (!strictOk) {
          if (e.kind !== 'x') { let ex = null; for (const L of LEXES.values()) { const e2 = lexGet1(L, surf); if (e2 && e2.kind === 'x') { ex = e2; break; } } if (ex) e = ex; }
          const nx = tokens[j + 1], last = tokens[j];
          // （名詞・接頭詞・動詞・形容詞だけの並び。この｜方・唯｜我 のような 連体詞・副詞・助詞 を含む並びには使わない）
          const xOk = e.kind === 'x' && !single && tokens.slice(i, j + 1).every(t => (/^(名詞|接頭詞|動詞|形容詞)$/.test(t.pos) || (t.pos === '副詞' && /^[一-鿿]$/.test(t.surface_form) && !/^[唯只又尚猶但殊甚頗稍予既未嘗曾最専偏将方俄頻屢漸直全皆]$/.test(t.surface_form))) && !/\s/.test(t.surface_form)) &&
            !(/^(動詞|形容詞|助動詞)$/.test(last.pos) && nx && (/^(助動詞|動詞)$/.test(nx.pos) || (nx.pos === '助詞' && /^(て|で|ば|たり|ながら|つつ|ちゃ|じゃ)$/.test(nx.surface_form)))) &&
            !(last.pos === '動詞' && !/^連用/.test(last.conjugated_form || ''));
          if (!xOk) continue;
        }
        // （漢数字で始まる人名は、姓と名のあいだに空白のある読みで、漢数字でない字を含む見出しだけ：十六夜咲夜 イザヨイ サクヤ）
        if (numIn && !(e.pos === 'P' && ((tokens[i].pos_detail_2 === '人名' && !lexNumKan(tokens[i])) || (/ /.test(e.reading) && /[^一二三四五六七八九十百千万〇]/.test(surf))))) continue;
        if (!single && e.pos === 'V') continue;
        // 1字の見出し（識 サトル・吏 オサム・曹 トモガラ）は、名前の読みがふつうの語の字に付いてしまうので、
        // 「お延」「お勢」のように お のあとか、さん・様 などが続くときの人名だけ使う（振り仮名コーパスで確かめた）
        if (Array.from(surf).length < 2) {
          const pv = tokens[i - 1], nx = tokens[j + 1];
          if (e.pos !== 'P' || !((pv && /^(お|御)$/.test(pv.surface_form)) || (nx && /^(さん|様|さま|殿|どの|君|くん|ちゃん|氏)$/.test(nx.surface_form)))) continue;
        }
        if (!single && e.pos === 'P') {
          const seg = tokens.slice(i, j + 1), nx = tokens[j + 1];
          // 「御主人」「御縁」：御＋ふつうの語 は人名にしない
          if (seg.length === 2 && seg[0].pos === '接頭詞' && (/^(御|ご)$/.test(seg[0].surface_form) || (seg[0].surface_form === 'お' && Array.from(seg[1].surface_form).length >= 2)) && seg[1].pos_detail_1 !== '固有名詞') continue;
          // 「清朗なる」：形容動詞の語尾が続くときは人名にしない
          if (nx && /^(なる|な|たる)$/.test(nx.surface_form) && seg.every(t => t.pos_detail_1 !== '固有名詞')) continue;
        }
        hit = e; hitJ = j; break;
      }
      if (!hit) { out.push(tokens[i]); i++; continue; }
      if (hit === 'done') { i = hitJ + 1; continue; }
      // 前と後ろで読みが合う語は残す。姓と名のあいだに空白のある人名の読み（Wikidata：井上厚史 イノウエ アツシ）は、切らずに1語にする
      // 発音の列が空のときは読みと同じ（パックの決まり）。読みと同じ長さなら、前後を切るときに発音も同じだけ切る
      let a = i, b = hitJ, R = hit.reading, PR = hit.pron || hit.reading;
      const spaced = R.indexOf(' ') >= 0, sameLen = PR.length === R.length;
      const rd = t => (t.reading && t.reading !== '*' ? t.reading : null);
      const head = [], tail = [];
      // （ひらがなだけの語は切らない：水よう｜かん ミズヨーカン）
      const trimOk = t => rd(t) && !/^[ぁ-ゖー]+$/.test(t.surface_form);
      // （種類 x の語で、切ったあとが連濁で始まる（取り｜皿 トリ｜ザラ）ときは切らない：連濁する複合語は1語に書く）
      const VOIC = { __proto__: null, ガ: 'カ', ギ: 'キ', グ: 'ク', ゲ: 'ケ', ゴ: 'コ', ザ: 'サ', ジ: 'シ', ズ: 'ス', ゼ: 'セ', ゾ: 'ソ', ダ: 'タ', ヂ: 'チ', ヅ: 'ツ', デ: 'テ', ド: 'ト', バ: 'ハ', ビ: 'ヒ', ブ: 'フ', ベ: 'ヘ', ボ: 'ホ', パ: 'ハ', ピ: 'ヒ', プ: 'フ', ペ: 'ヘ', ポ: 'ホ' };
      const rendakuAt = (rest, nt) => hit.kind === 'x' && nt && rd(nt) && VOIC[rest[0]] && rd(nt)[0] === VOIC[rest[0]];
      while (!spaced && a < b && trimOk(tokens[a]) && R.startsWith(rd(tokens[a])) && R.length > rd(tokens[a]).length && !rendakuAt(R.slice(rd(tokens[a]).length), tokens[a + 1])) { head.push(tokens[a]); PR = PR.slice(rd(tokens[a]).length); R = R.slice(rd(tokens[a]).length); a++; }
      while (!spaced && b > a && trimOk(tokens[b]) && R.endsWith(rd(tokens[b])) && R.length > rd(tokens[b]).length) { tail.unshift(tokens[b]); PR = PR.slice(0, PR.length - rd(tokens[b]).length); R = R.slice(0, R.length - rd(tokens[b]).length); b--; }
      // 固有名詞で、前を切ると残りが「ノ」＋濁った音（御園｜橋 ミソ｜ノバシ）や「ヶ」で始まる（姫｜ヶ池）ときは、前を切らずに1語にする（ミソノバシ、ヒメガイケ）
      // （中区｜栄 ナカク サカエ、児童｜相談所 ジドー ソーダンジョ のような区切りは残す）
      if (head.length && hit.pos !== 'N' && (/^ノ[ガギグゲゴザジズゼゾダヂヅデドバビブベボ]/.test(R) || /^[ヶケヵノの之]$/.test(tokens[a].surface_form))) {
        a = i; head.length = 0; R = hit.reading; PR = hit.pron || hit.reading;
        for (const t of tail) { PR = PR.slice(0, PR.length - rd(t).length); R = R.slice(0, R.length - rd(t).length); }
      }
      // ふつうの語で、後ろを切ると頭の1字だけが残る（易｜疲労 イ｜ヒロー）ときは、すぐ後ろの語と1語にする（イヒローセイ、受変電｜設備 ジュヘンデン セツビ）
      if (hit.pos === 'N' && !head.length && tail.length && Array.from(tokens.slice(a, b + 1).map(t => t.surface_form).join('')).length === 1) {
        const t1 = tail.shift(), r1 = rd(t1); b++;
        R += r1; const fp = hit.pron || hit.reading; PR = fp.length === hit.reading.length ? fp.slice(0, R.length) : R;
      }
      const whole = a === i && b === hitJ;
      const mid = tokens.slice(a, b + 1);
      const midSurf = mid.map(t => t.surface_form).join('');
      // 字にない「の」が読みに入る固有名詞（相模国 サガミノクニ、藤原宮 フジワラノミヤ）は、
      // 「の」までを前の語に付けて、あとを区切る（公式：サガミノ クニ、フジワラノ ミヤ）
      let noBreak = false;
      // （追納 ツイノウ のように、字の読みが「ノ」で始まるときは除く）
      if (head.length && /^ノ[^ウー]./.test(R) && !/[の之乃ノ]/.test(midSurf) && !/^ノ/.test(rd(mid[0]) || '') && !/^[野能濃農脳納延登望残喉飲乗伸述宣罵則法暖遁]/.test(midSurf)) {
        const h = head[head.length - 1], hr = rd(h);
        head[head.length - 1] = { ...h, reading: hr + 'ノ', pronunciation: (h.pronunciation && h.pronunciation !== '*' ? h.pronunciation : hr) + 'ノ', lex: true };
        R = R.slice(1); PR = PR.slice(1); noBreak = true;
      }
      const p = LEX_POS[hit.pos] || null;
      // 一部だけを直すとき（普通名詞）は、今の辞書の品詞（接尾語など）のままにして、分かち書きを変えない（任命権者）
      const keepPos = !whole && hit.pos === 'N';
      const merged = {
        ...mid[0],
        surface_form: midSurf, basic_form: midSurf,
        reading: R, pronunciation: sameLen ? lexPronFrom(R, PR) : whole ? (hit.pron || lexPron(R)) : lexPron(R),
        pos: p && !keepPos ? '名詞' : mid[0].pos, pos_detail_1: p && !keepPos ? p[0] : mid[0].pos_detail_1, pos_detail_2: p && !keepPos ? p[1] : mid[0].pos_detail_2,
        word_type: 'KNOWN', lex: true, lexAlts: whole && hit.alts.length ? hit.alts : null, lexBreak: noBreak
      };
      if (!p && hit.pos === 'V' && mid.length === 1) Object.assign(merged, { pos: mid[0].pos });
      // 人名で、字にない「の」が読みの中にある（源頼朝 ミナモトノヨリトモ）ときは、「の」のあとで区切る
      const pm = whole && !spaced && hit.pos === 'P' && !/[の之乃ノ]/.test(midSurf) ? /^(.{2,}?ノ)(.{2,})$/.exec(merged.pronunciation) : null;
      if (pm && moraCount(pm[1]) >= 3 && moraCount(pm[2]) >= 2) Object.assign(merged, { reading: pm[1] + ' ' + pm[2], pronunciation: pm[1] + ' ' + pm[2] });
      out.push(...head, merged, ...tail);
      i = hitJ + 1;
      // 漢数字で終わる人名のあとの 元（安倍晋三元首相）：辞書が数＋元（ゲン）にしたものは 元（モト）
      const nx = tokens[i];
      if (hit.pos === 'P' && nx && nx.surface_form === '元' && nx.pos_detail_2 === '助数詞') tokens[i] = { ...nx, pos: '接頭詞', pos_detail_1: '名詞接続', pos_detail_2: '*', reading: 'モト', pronunciation: 'モト' };
    }
    return out;
  }

  const WEEKDAY = { __proto__: null, '月': 'ゲツ', '火': 'カ', '水': 'スイ', '木': 'モク', '金': 'キン', '土': 'ド', '日': 'ニチ', '祝': 'シュク', '休': 'キュー', '祭': 'サイ' };
  // 記号と波線などがつながった語（）～ など）は1字ずつに分ける。曜日の印（\ue066）の付いた字は曜日の語にする
  function splitMarks(tokens) {
    const out = []; let pending = false;
    const isMark = c => OPEN_BRACKETS.has(c) || CLOSE_BRACKETS.has(c) || ATTACH.has(c) || PUNCTS.has(c);
    const symTok = c => /^[ 　]$/.test(c) ? { surface_form: c, pos: '記号', pos_detail_1: '空白', reading: '*' }
      : { surface_form: c, pos: '記号', pos_detail_1: OPEN_BRACKETS.has(c) ? '括弧開' : CLOSE_BRACKETS.has(c) ? '括弧閉' : '一般', reading: c };
    for (const t of tokens) {
      let sf = t.surface_form;
      if (!pending && !sf.includes('\ue066')) {
        const cs = Array.from(sf);
        if (cs.length > 1 && cs.every(c => isMark(c) || /^[―—─‐]$/.test(c)) && cs.some(c => ATTACH.has(c) || OPEN_BRACKETS.has(c) || CLOSE_BRACKETS.has(c))) { for (const c of cs) out.push(symTok(c)); continue; } // ")【" も分ける（読みがなのカッコを見つけるため）
        out.push(t); continue;
      }
      while (sf) {
        if (pending) {
          pending = false;
          const ch = Array.from(sf)[0];
          if (WEEKDAY[ch]) { out.push({ surface_form: ch, pos: '名詞', pos_detail_1: '一般', reading: WEEKDAY[ch], pronunciation: WEEKDAY[ch], wd: true }); sf = sf.slice(ch.length); }
          continue;
        }
        const k = sf.indexOf('\ue066'), part = k < 0 ? sf : sf.slice(0, k);
        if (part) {
          if (part === t.surface_form) out.push(t);
          else if (Array.from(part).every(c => isMark(c) || /[ 　]/.test(c))) for (const c of part) out.push(symTok(c));
          else out.push({ ...t, surface_form: part, reading: '*', pronunciation: '*' });
        }
        if (k < 0) break;
        pending = true; sf = sf.slice(k + 1);
      }
    }
    return out;
  }
  const FUSE_SUFFIX = /^(年|月|日|時|分|秒|号|番|回|人|個|円|歳|週|件|本|枚|台|階|丁目|番地|か月|ヶ月|カ月|ケ月|年度|年生|回目|号室|号線|月号|市|町|村|区|県|都|道|府|郡|さん|様|さま|氏|君|くん|ちゃん|殿|駅|課|係|社|家|寺|川|線|丁)$/;
  const FUSE_READ = { __proto__: null, '年': 'ネン', '月': 'ガツ', '日': 'ニチ', '時': 'ジ', '分': 'フン', '秒': 'ビョー', '号': 'ゴー', '番': 'バン', '回': 'カイ', '人': 'ニン', '個': 'コ', '円': 'エン', '歳': 'サイ', '週': 'シュー', '件': 'ケン',
    '本': 'ホン', '枚': 'マイ', '台': 'ダイ', '階': 'カイ', '市': 'シ', '町': 'チョー', '村': 'ソン', '区': 'ク', '県': 'ケン', '都': 'ト', '道': 'ドー', '府': 'フ', '郡': 'グン', '駅': 'エキ', '課': 'カ', '係': 'ガカリ', '社': 'シャ', '家': 'ケ', '寺': 'ジ', '川': 'ガワ', '線': 'セン', '丁': 'チョー' };
  // 「竹下義樹（たけしたよしき）」：漢字の語のすぐ後の、ひらがなだけのカッコは読みがな。点字では読みがなを書かない
  // （日視連「愛盲時報」の点字：人名のあとの読みがな 100 か所以上をすべて省いている）。読みが違うときは読みがなの読みにする
  // 読みがなの外に出ることのある、地名などの終わりの字とその読み（鹿野戸村(かのと) の 村）
  const RUBY_SUF = { __proto__: null, '村': ['ムラ', 'ソン'], '町': ['マチ', 'チョー'], '郡': ['グン'], '郷': ['ゴー'], '庄': ['ショー', 'ジョー'], '宿': ['ジュク', 'シュク'],
    '寺': ['ジ', 'デラ', 'テラ'], '院': ['イン'], '城': ['ジョー', 'シロ'], '藩': ['ハン'], '浦': ['ウラ'], '島': ['ジマ', 'シマ'], '橋': ['バシ', 'ハシ'], '川': ['ガワ', 'カワ'], '家': ['ケ'] };
  function dropRubyParens(tokens) {
    const unvoice = c => String.fromCharCode(...[...(c || '').normalize('NFD')].filter(x => !/[\u3099\u309a]/.test(x)).map(x => x.charCodeAt(0))).normalize('NFC');
    const KAN = /^[一-鿿々ヶ〆]+$/;
    const norm = x => (x || '').replace(/[\s　]/g, '').replace(/ー/g, '');
    // （竹之内・堀之内 の のうち は ノ＋ウチ なので長音にしない：竹内美津子(たけのうちみつこ) タケノウチ）
    const nameKana = r => r.replace(/ノウチ/g, '\ue0e0').replace(/([オコソトノホモヨロゴゾドボポョ])ウ/g, '$1ー').replace(/([ウクスツヌフムユルグズヅブプュ])ウ/g, '$1ー').replace(/\ue0e0/g, 'ノウチ');
    for (let i = 1; i < tokens.length; i++) {
      if (!/^[（(]$/.test(tokens[i].surface_form)) continue;
      let j = i + 1, rd = '';
      while (j < tokens.length && !/^[）)]$/.test(tokens[j].surface_form)) {
        if (!/^[ぁ-ゖー\s　]+$/.test(tokens[j].surface_form)) { rd = null; break; }
        rd += tokens[j].surface_form; j++;
      }
      if (!rd || j >= tokens.length) continue;
      const R = toKatakana(rd.replace(/[\s　]/g, ''));
      if (R.length < 2) continue;
      const kan = []; for (let k = i - 1; k >= 0 && kan.length < 8 && KAN.test(tokens[k].surface_form); k--) kan.unshift(tokens[k]);
      if (!kan.length) continue;
      // 読みがなと同じ読みになる、直前の漢字の語の並び（後ろから）
      let hit = false;
      for (let n = 1; n <= kan.length && !hit; n++) {
        const part = kan.slice(kan.length - n);
        const rs = part.map(t => t.reading && t.reading !== '*' ? t.reading : '').join('');
        const ps = part.map(t => t.pronunciation && t.pronunciation !== '*' ? t.pronunciation : '').join('');
        if (norm(rs) === norm(R) || norm(ps) === norm(R) || norm(nameKana(rs)) === norm(nameKana(R))) {
          hit = true;
          // 「日本(にっぽん)」：読みがなと同じ読みの1語は、あとの決まり（日本 → ニホン）で読みを変えない
          if (n === 1 && !part[0].fixKana) { const x = nameKana(R); Object.assign(part[0], { reading: x, pronunciation: x, fixKana: x }); }
        }
      }
      // 「鹿野戸村(かのと)」：読みがなが 村・町・寺 などの前までのとき。その前までが読みがなと同じ読みなら、地名1語にまとめる
      if (!hit) {
        const last = kan[kan.length - 1].surface_form, sc = last[last.length - 1], sr = RUBY_SUF[sc];
        if (sr && !sr.some(x => norm(R).endsWith(x))) {
          for (let n = 1; n <= kan.length && !hit; n++) {
            const part = kan.slice(kan.length - n);
            const rs = norm(part.map(t => t.reading && t.reading !== '*' ? t.reading : '').join(''));
            const x = sr.find(y => rs === norm(R) + y);
            if (!x) continue;
            const from = i - n, surf = part.map(t => t.surface_form).join('');
            const kana = nameKana(R) + x;
            tokens.splice(from, n, { ...part[0], surface_form: surf, basic_form: surf, reading: kana, pronunciation: kana, fixKana: kana, pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '地域', pos_detail_3: '一般' });
            i -= n - 1; j -= n - 1; hit = true;
          }
        }
      }
      // 「日本視覚障害者団体連合(にほん…)」：1語だけ辞書の読みと違う（ニッポン → ニホン）。前後の語の読みが合えば、その語を読みがなの読みにする
      if (!hit && kan.length >= 2) {
        const X = nameKana(R), rk = kan.map(t => nameKana(t.reading && t.reading !== '*' ? t.reading : ''));
        for (let n = 2; n <= kan.length && !hit; n++) {
          const part = kan.slice(kan.length - n), pr = rk.slice(kan.length - n);
          if (pr.some(x => !x)) continue;
          for (let m = 0; m < n && !hit; m++) {
            const pre = pr.slice(0, m).join(''), suf = pr.slice(m + 1).join('');
            if (!X.startsWith(pre) || !X.endsWith(suf) || X.length <= pre.length + suf.length) continue;
            const mid = X.slice(pre.length, X.length - suf.length);
            if (mid === pr[m] || mid.length > 3 * part[m].surface_form.length || 2 * mid.length < pr[m].length || unvoice(mid[0]) !== unvoice(pr[m][0])) continue;
            Object.assign(part[m], { reading: mid, pronunciation: mid, fixKana: mid }); hit = true;
          }
        }
      }
      if (!hit && kan.some(t => t.pos_detail_2 === '人名')) {
        // 人名：前（姓）の読みが読みがなの頭と合えば、残りの語をまとめて読みがなの残りで読む（仮屋暢聡 → カリヤ ノブアキ）。後ろが合えば前を
        const rd0 = t => t.reading && t.reading !== '*' ? t.reading : '';
        const first = i - kan.length;
        // （前の姓で合わせるほうを先に見る：富岡宜喜(とみおかのぶき) は トミオカ＋ノブキ。後ろの 喜 キ で合わせると トミオカノブ＋キ になる）
        for (let pass = 0; pass < 2 && !hit; pass++) for (let m = kan.length - 1; m >= 1 && !hit; m--) {
          const head = kan.slice(0, m).map(rd0).join(''), tail = kan.slice(m).map(rd0).join('');
          let x = null, from = -1, cnt = 0;
          if (pass === 0 && head && R.startsWith(head) && R.length > head.length) { x = nameKana(R.slice(head.length)); from = first + m; cnt = kan.length - m; }
          else if (pass === 1 && tail && R.endsWith(tail) && R.length > tail.length) { x = nameKana(R.slice(0, -tail.length)); from = first; cnt = m; }
          if (x) {
            const merged = { ...tokens[from], surface_form: tokens.slice(from, from + cnt).map(t => t.surface_form).join(''), reading: x, pronunciation: x, fixKana: x, pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '人名' };
            tokens.splice(from, cnt, merged); i -= cnt - 1; j -= cnt - 1; hit = true;
          }
        }
        if (!hit && kan.length === 1) { const x = nameKana(R); Object.assign(kan[0], { reading: x, pronunciation: x, fixKana: x }); hit = true; }
        // 「柴山典(てん)」：名の1字だけの読みがな（読みの長さが近いとき）
        const lt = kan[kan.length - 1];
        if (!hit && lt.pos_detail_2 === '人名' && lt.pos_detail_3 !== '姓' && lt.surface_form.length <= 2 && Math.abs(norm(rd0(lt)).length - norm(R).length) <= 1) { const x = nameKana(R); Object.assign(lt, { reading: x, pronunciation: x, fixKana: x }); hit = true; }
        // 名だけが2語に分かれたもの（暢＋聡）は、まとめて読みがなで読む
        if (!hit && kan.length === 2 && kan.every(t => t.pos_detail_2 === '人名') && !kan.some(t => t.pos_detail_3 === '姓')) {
          const x = nameKana(R), from = i - 2;
          tokens.splice(from, 2, { ...tokens[from], surface_form: kan[0].surface_form + kan[1].surface_form, reading: x, pronunciation: x, fixKana: x });
          i -= 1; j -= 1; hit = true;
        }
      }
      // 「宮谷(みやざく)県」：辞書の読みと合わない読みがなは、長さの近い直前の名詞（の並び）の読みにする
      if (!hit && !kan.some(t => t.pos_detail_2 === '人名')) {
        const rd0 = t => t.reading && t.reading !== '*' ? t.reading : '';
        let best = 0, bd = 1e9;
        for (let n = 1; n <= Math.min(kan.length, 4); n++) {
          const part = kan.slice(kan.length - n);
          if (part.some(t => t.pos !== '名詞' && t.pos !== '接頭詞')) break;
          // 辞書に読みのない字（棋友館 の 棋）は1字2音と見る
          const pr = norm(part.map(rd0).join('')), plen = part.reduce((a, t) => a + (rd0(t) ? norm(rd0(t)).length : 2 * t.surface_form.length), 0);
          // 頭の音が同じときだけ（「氏名（ふりがな）」の ふりがな は読みがなではない）
          if (rd0(part[0]) && (!pr || unvoice(pr[0]) !== unvoice(norm(R)[0]))) continue;
          // 長さの差が同じなら、頭の音が読みで確かめられるほう（食品残渣(ざんさ) の 残渣）を選ぶ
          const d = Math.abs(plen - norm(R).length) - (rd0(part[0]) ? 0.5 : 0);
          if (d < bd) { bd = d; best = n; }
        }
        if (best && bd <= 2) {
          const from = i - best, part = kan.slice(kan.length - best), surf = part.map(t => t.surface_form).join('');
          const r0 = rd0(part[0]), x = nameKana(R);
          // 「福岡資麿(ふくおかたかまろ)」：頭の固有名詞の読みが読みがなの頭と同じなら、姓と名に分ける
          if (best >= 2 && part[0].pos_detail_1 === '固有名詞' && r0 && x.startsWith(r0) && x.length - r0.length >= 2) {
            const rest = part.slice(1).map(t => t.surface_form).join(''), y = x.slice(r0.length);
            tokens.splice(from, best, { ...part[0], pos_detail_2: '人名', pos_detail_3: '姓', fixKana: r0 },
              { ...part[1], surface_form: rest, basic_form: rest, reading: y, pronunciation: y, fixKana: y, pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '人名', pos_detail_3: '名' });
            i -= best - 2; j -= best - 2; hit = true;
          } else {
            tokens.splice(from, best, { ...part[0], surface_form: surf, basic_form: surf, reading: x, pronunciation: x, fixKana: x, pos: '名詞', pos_detail_1: part[0].pos_detail_1 === '固有名詞' ? '固有名詞' : '一般' });
            i -= best - 1; j -= best - 1; hit = true;
          }
        }
      }
      // 「藻原寺(そうげんじ)」「御鷹場（おたかば）」：ほかの決め方で決まらず、読みがなが前の漢字の字ごとの読み（Unihan）でできていれば、その語の読みにする
      // 4字までは1語にまとめ、長いもの（いくつかの語の並び）は語ごとに読みを分けて区切りはそのまま。人名は上の人名の決め方に任せる
      if (!hit) {
        const RR = norm(R).replace(/ー/g, '');
        for (let n = kan.length; n >= 1 && !hit; n--) {
          const part = kan.slice(kan.length - n), surf = part.map(t => t.surface_form).join('');
          if (Array.from(surf).length <= 4 && !(n >= 2 && part.some(t => t.pos_detail_2 === '人名'))) {
            if (!rubyFits(surf, RR)) continue;
            const from = i - n, x = nameKana(R);
            tokens.splice(from, n, { ...part[0], surface_form: surf, basic_form: surf, reading: x, pronunciation: x, fixKana: x, pos: '名詞', pos_detail_1: part.some(t => t.pos_detail_1 === '固有名詞') ? '固有名詞' : '一般', pos_detail_2: part.length === 1 ? part[0].pos_detail_2 : '*' });
            i -= n - 1; j -= n - 1; hit = true; break;
          }
          const split = (ti, p) => {
            if (ti === part.length) return p === RR.length ? [] : null;
            for (let q = RR.length - (part.length - ti - 1); q > p; q--) {
              if (!rubyFits(part[ti].surface_form, RR.slice(p, q), ti > 0)) continue;
              const rest = split(ti + 1, q); if (rest) return [RR.slice(p, q), ...rest];
            }
            return null;
          };
          const sp = split(0, 0);
          if (!sp) continue;
          part.forEach((t, k) => { const x = nameKana(sp[k]); Object.assign(t, { reading: x, pronunciation: x, fixKana: x }); });
          hit = true;
        }
      }
      if (hit) { tokens.splice(i, j - i + 1); i--; }
    }
    return tokens;
  }
  // 「ははあ」「ははは」「あはは」：笑い声・感動詞は1語にまとめる（ハハア、ハハハ。助詞の ワ にしない。振り仮名注釈コーパス）
  function mergeLaughter(tokens) {
    const res = [];
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i], nx = tokens[i + 1];
      const isHa = x => x && x.surface_form === 'は' && x.pos === '助詞';
      if (isHa(t) && nx && (isHa(nx) || (nx.pos === '感動詞' && /^は/.test(nx.surface_form)))) {
        let j = i, w = '';
        while (j < tokens.length && (isHa(tokens[j]) || (j > i && tokens[j].pos === '感動詞' && /^は/.test(tokens[j].surface_form)))) { w += tokens[j].surface_form; j++; if (tokens[j - 1].pos === '感動詞') break; }
        const pv = res[res.length - 1];
        if (pv && pv.pos === 'フィラー' && /^(あ|わ|う|え)$/.test(pv.surface_form)) { res.pop(); w = pv.surface_form + w; }
        const rd = toKatakana(w);
        res.push({ ...t, surface_form: w, pos: '感動詞', pos_detail_1: '*', reading: rd, pronunciation: rd, basic_form: w, laugh: true }); i = j - 1; continue;
      }
      // 「は、は、は」：句読点にはさまれた1字の は も笑い声（ハ）
      const pv = tokens[i - 1];
      if (isHa(t) && (!pv || /^[、。「『（(！？!?…―\s]+$/.test(pv.surface_form)) && (!nx || /^[、。」』）)！？!?…―]+$/.test(nx.surface_form))) {
        res.push({ ...t, pos: '感動詞', pos_detail_1: '*', reading: 'ハ', pronunciation: 'ハ', laugh: true }); continue;
      }
      res.push(t);
    }
    return res;
  }
  // 時や数の語のあとに助詞なしで続く短い名詞（明日家に、毎朝パンを、一度家に、当時金が、今日駅で）は、ひとつの語として区切り、
  // 1語のときの読みにする（家 カ → イエ、店 テン → ミセ。国立国会図書館のデータで 311回のうち310回が区切り）
  const TIME_WORDS = new Set(('明日 明後日 あした あす 今日 今朝 今夜 今晩 今年 今度 今回 今週 今月 昨日 昨夜 昨晩 昨年 去年 一昨日 一昨年 毎朝 毎晩 毎日 ' +
    '毎週 毎月 毎年 毎回 毎度 毎夜 当時 以前 最近 先日 先週 先月 先年 午前 午後 夕方 翌日 翌朝 翌年 翌週 翌月 結局 実際 全員 全部 普段 現在 長年 ' +
    '近年 例年 今後 前日 後日 当日 終日 早朝 深夜 夜中 日中 夜間 昼間 朝方 夕刻 正午 週末 その後 そのころ その頃 先ほど 先程 さっき 後ほど 毎朝晩').split(' '));
  const TIME_KEEP = /^(業|帯|勤|割|料|枠|食|部|会|祭|線|手当|勤務|作業|労働|番組|料金|割増|中|的|性|来|分|版|頃|ごろ|以降|以来|限り|限|付|付け|後|前|内|間|期|末|初|明け|ぶり|ごと|毎|様|号|目|度|回|番|方|時|便|過ぎ|すぎ|以前|以後|以内|程度|前後|現在|時点|段階|刊|発|着|迄|等|達|側|用|製|産|式|型|系|風|流|外|上|下|頭|半ば|生|戦|暮れ|中旬|上旬|下旬|号車|休み|生まれ|限定|予定|一杯|いっぱい)$/;
  const TIME_PERSON = /^(母|父|妻|夫|姉|兄|弟|妹|子|娘|息子|彼|彼女|私|僕|俺|皆|祖母|祖父|孫|主人|家族|友人|客)$/;
  function splitAfterTime(tokens, tokenize) {
    if (typeof tokenize !== 'function') return tokens;
    // 「熊太くん」「亀太さん」：1字の名詞＋太＋敬称 は名前の 〜タ（クマタ クン。全視情協の問題集。辞書は 熊＋太（フト））
    for (let i = 1; i + 1 < tokens.length; i++) {
      let t = tokens[i], n = tokens[i + 1];
      const p = tokens[i - 1];
      // 辞書が 太く＋ん と切った「熊太くん」も同じ
      if (t.surface_form === '太く' && t.pos === '形容詞' && n.surface_form === 'ん' && p.pos === '名詞' && /^[一-鿿]$/.test(p.surface_form) && p.reading && p.reading !== '*' && !(tokens[i + 2] && /^[ぁ-ゖ]/.test(tokens[i + 2].surface_form || '') && !/^[はがのにをもとやへ]/.test(tokens[i + 2].surface_form))) {
        tokens.splice(i, 2, { ...t, surface_form: '太', basic_form: '太', pos: '名詞', pos_detail_1: '一般', reading: 'フト', pronunciation: 'フト' }, { ...n, surface_form: 'くん', basic_form: 'くん', pos: '名詞', pos_detail_1: '接尾', pos_detail_2: '人名', reading: 'クン', pronunciation: 'クン' });
        t = tokens[i]; n = tokens[i + 1];
      }
      if (t.surface_form === '太' && /^フト/.test(t.reading || '') && /^(くん|君|さん|ちゃん|様|さま)$/.test(n.surface_form) && p.pos === '名詞' && /^[一-鿿]$/.test(p.surface_form) && p.reading && p.reading !== '*' && !(tokens[i - 2] && /^[一-鿿々]$/.test((tokens[i - 2].surface_form || '').slice(-1)))) {
        const rd = p.reading + 'タ', pr = (p.pronunciation && p.pronunciation !== '*' ? p.pronunciation : p.reading) + 'タ';
        tokens.splice(i - 1, 2, { ...p, surface_form: p.surface_form + '太', basic_form: p.surface_form + '太', pos_detail_1: '固有名詞', pos_detail_2: '人名', pos_detail_3: '名', reading: rd, pronunciation: pr });
        i--;
      }
    }
    // 「今二つ」「今一歩」：数の前の 接頭詞 今 は イマ（コン ではない）。数とは区切る
    for (let i = 0; i + 1 < tokens.length; i++) {
      const t = tokens[i], n = tokens[i + 1];
      if (t.surface_form === '今' && t.pos === '接頭詞' && /^[一二三四五六七八九十0-9０-９]/.test(n.surface_form)) {
        tokens[i] = { ...t, pos: '名詞', pos_detail_1: '副詞可能', reading: 'イマ', pronunciation: 'イマ' };
        tokens[i + 1] = { ...n, timeSep: true };
      }
    }
    // 辞書の読みを、話しことばの文でよく誤る形だけ直す（Tatoeba の人が直したふりがなで確かめた）
    const KON = /^(シーズン|大会|国会|総会|定期総会|通常総会|臨時総会|通常国会|臨時国会|特別国会|定例会|定例議会|議会|臨時会|世紀|会期|年度|学期|学年|場所|節|号|展|企画|企画展|特別展|公演|ツアー|特集|調査|計画|改正|改定|選挙|総選挙|予算|決算|定例|臨時|通常|特別|試合|作品|番組|事件|事故|災害|震災|地震|台風|大雨|豪雨|騒動|案件|議題|会合|会議|研修|講座|講演|講演会|展示|展示会|展覧会|イベント|フェア|キャンペーン|プロジェクト|事業|制度|施策|政策|方針|条例|法案|議案|提案|答申|報告|報告書|研究|実験|検討|協議|審議|交渉|訪問|来日|任期|政権|内閣|体制|期|季|夏|冬|春|秋|朝|晩|夕|夜|宵|週|月|年|回|次|般|大戦|シリーズ|リーグ|戦|作|演奏会|定期演奏会|総代会|理事会|委員会|審議会|部会|分科会|クール|ステージ|土)$/;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i], n = tokens[i + 1], p = tokens[i - 1], n2 = tokens[i + 2];
      if (!t) continue;
      // 「今雨が」「今ボストンに」「トムは今入院中だ」：接頭詞 今（コン）は、会議・時期などの決まった語の前だけ。ほかは イマ（今大会 コン タイカイ、今シーズン）
      if (t.surface_form === '今' && t.pos === '接頭詞' && t.reading === 'コン' && n && (!KON.test(n.surface_form) || (n2 && /^(中|ちゅう)$/.test(n2.surface_form)))) { tokens[i] = { ...t, pos: '名詞', pos_detail_1: '副詞可能', reading: 'イマ', pronunciation: 'イマ' }; if (!/^[ァ-ヺー]+$/.test(n.surface_form) || n.pos_detail_1 === '固有名詞') tokens[i + 1] = { ...n, timeSep: true }; continue; }
      // 「たくさん金を使う」：量のことばのあとの 金 は接尾語ではない（あとで カネ・キン を決める）
      if (t.surface_form === '金' && t.pos_detail_1 === '接尾' && p && /^(たくさん|沢山|いっぱい|もっと|少し|すこし|多少|かなり|随分|ずいぶん|大量|結構|けっこう|全部|全て|すべて|大分|だいぶ|ちょっと|まだ|もう|そんなに|こんなに|あんなに)$/.test(p.surface_form)) { tokens[i] = { ...t, pos_detail_1: '一般', reading: 'キン', timeSep: true, pronunciation: 'キン' }; continue; }
      // 「一日中家にいた」「いつ家に帰ったの」：副詞などのあとの 家（辞書が接尾語 カ にする）は イエ
      if (t.surface_form === '家' && t.pos_detail_1 === '接尾' && p && (/^(副詞|連体詞)$/.test(p.pos) || /^(副詞可能|代名詞)$/.test(p.pos_detail_1) || /^(一日中|1日中|日中|年中|一日|毎日|毎晩|毎朝|週末|夕方|夜|朝|昼|今日|昨日|明日|すぐ|まっすぐ|早く|遅く)$/.test(p.surface_form)) && n && /^(に|を|で|から|へ|の|まで|は|も|が)$/.test(n.surface_form)) { tokens[i] = { ...t, pos_detail_1: '一般', reading: 'イエ', timeSep: true, pronunciation: 'イエ' }; continue; }
      // 「いい人です」「若い時」「あまり日が当たらない」「万一車の」「今君と」：名詞でない語のあとの1字の接尾語は、ひとつの語として訓で読む
      if (t.pos === '名詞' && t.pos_detail_1 === '接尾' && SOLO_KUN[t.surface_form] && p && n && !/^[ァ-ヺー]+$/.test(p.surface_form) &&
        (/^(形容詞|副詞|連体詞|助詞|助動詞)$/.test(p.pos) || (p.pos === '動詞' && !/^連用/.test(p.conjugated_form || '')) || /^(副詞可能|代名詞)$/.test(p.pos_detail_1) || (p.pos_detail_1 === '接尾' && /^(時間|分|日間|年間|週間|か月|ヶ月|カ月|秒)$/.test(p.surface_form)) ||
         /^(あまり|余り|全然|まだ|もう|よく|すぐ|もっと|ほとんど|たまに|時々|ときどき|万一|万が一|むしろ|やはり|やっぱり|ずっと|ただ|特に|とくに|結局|本当は|実は)$/.test(p.surface_form) || (p.surface_form === '一' && tokens[i - 2] && tokens[i - 2].surface_form === '万')) &&
        !(p.pos === '助詞' && p.surface_form === 'の' && /^(人|者|子)$/.test(t.surface_form) && tokens[i - 2] && tokens[i - 2].pos_detail_2 === '地域') &&
        !(/^[かヵヶカケ箇]$/.test(p.surface_form) && /^(所|国|月|条)$/.test(t.surface_form)) && // 「か所」「か国」：数が抜けた助数詞（ハローワーク　か所で実施）

        (n.pos === '助詞' || n.pos === '助動詞' || n.pos === '記号' || /^(です|でし|だ|だっ|で)$/.test(n.surface_form))) {
        const k = SOLO_KUN[t.surface_form]; tokens[i] = { ...t, pos_detail_1: '一般', reading: k, pronunciation: k, timeSep: true }; continue;
      }
      // 「値段が高すぎる」：辞書が 名詞の 高（コウ）＋すぎ に分けたものは 形容詞の語幹（タカスギル）
      if (t.pos === '名詞' && n && (/^すぎ/.test(n.surface_form) || (n.surface_form === 'そう' && (n.pos_detail_1 === '接尾' || n.pos_detail_2 === '助動詞語幹'))) && ADJ_STEM[t.surface_form] && /^(コウ|アン|チョウ|ソウ|ジュウ|ケイ|タ|テイ|キョウ|ジャク|コウ|キョウ|シン|セン|カン|ショ|ネツ|ジャク|コ|シン|ダイ|ショウ|サイ|タイ|ハク|キン|エン|ナン|イ)$/.test(t.reading || '')) { const k = ADJ_STEM[t.surface_form]; tokens[i] = { ...t, pos: '形容詞', pos_detail_1: '自立', conjugated_form: 'ガル接続', reading: k, pronunciation: k }; continue; }
      // 「一番頭がいい」：辞書が 一＋番頭（バンガシラ）に分けたものは 一番＋頭
      if (t.surface_form === '番頭' && p && /^[一1１]$/.test(p.surface_form) && n && /^(が|は|も|の)$/.test(n.surface_form) && n2 && /^(いい|良|よ|悪|わる|切れ|固|かた|柔らか|やわらか|おかし|変)/.test(n2.surface_form)) { tokens.splice(i, 1, { ...t, surface_form: '番', basic_form: '番', pos: '名詞', pos_detail_1: '接尾', pos_detail_2: '助数詞', reading: 'バン', pronunciation: 'バン' }, { ...t, surface_form: '頭', basic_form: '頭', pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', reading: 'アタマ', pronunciation: 'アタマ', timeSep: true }); continue; }
      // 「いい奴」：奴 は ヤツ（冷奴・奴さん・奴凧 は ヤッコ）
      if (t.surface_form === '奴' && t.reading === 'ヤッコ' && !(p && /^(冷|冷や|ひや)$/.test(p.surface_form)) && !(n && /^(さん|凧|豆腐|だこ)$/.test(n.surface_form))) { tokens[i] = { ...t, reading: 'ヤツ', pronunciation: 'ヤツ' }; continue; }
      // 「兵士が戦いで」：戦い・戦う は タタカウ（風に 戦ぐ ソヨグ のときだけ ソヨ）
      if (/^戦[いうわえおっ]/.test(t.surface_form) && /^ソヨ/.test(t.reading || '') && !/(風|葉|草|木|稲|穂|梢|柳|竹|芦|葦|すすき|ススキ)/.test(tokens.slice(Math.max(0, i - 5), i).map(x => x.surface_form).join(''))) { const k = t.reading.replace(/^ソヨ(イ|グ|ガ|ゲ|ゴ|イ)/, (m, c) => 'タタカ' + ({ 'イ': 'イ', 'グ': 'ウ', 'ガ': 'ワ', 'ゲ': 'エ', 'ゴ': 'オ' })[c]); tokens[i] = { ...t, basic_form: '戦う', reading: k, pronunciation: k }; continue; }
      // 「午後七時着の予定」：時刻のあとの 着（辞書が ギ と読む）は チャク
      if (t.surface_form === '着' && t.pos_detail_1 === '接尾' && t.reading !== 'チャク' && p && /^(時|分|時半|日|便)$/.test(p.surface_form)) { tokens[i] = { ...t, reading: 'チャク', pronunciation: 'チャク' }; continue; }
      // 「お風呂をお召しください」：お＋1字＋し＋ください の し は送り仮名（お話しください と同じ）
      if (/^お[召話出返渡貸探越示残申]$/.test(t.surface_form) && n && n.surface_form === 'し' && n.basic_form === 'する' && n2 && /^(ください|下さい|くださ|下さ|くだされ|下され|になる|になり|になっ|になれ|になら)/.test(n2.surface_form + (tokens[i + 3] ? tokens[i + 3].surface_form : ''))) { tokens.splice(i, 2, { ...t, surface_form: t.surface_form + 'し', basic_form: t.surface_form + 'し', pos: '名詞', pos_detail_1: '一般' }); continue; }
      // 「文字化けしていた」：辞書が 文字＋化＋けし（消し）に分けたものは 文字化け＋し
      if (t.surface_form === '化' && p && p.surface_form === '文字' && n && /^け(し|す|る|た|て)?$/.test(n.surface_form)) { const rest = n.surface_form.slice(1); const parts = [{ ...t, surface_form: '化け', basic_form: '化け', pos: '名詞', pos_detail_1: '接尾', reading: 'バケ', pronunciation: 'バケ' }]; if (rest) parts.push({ ...n, surface_form: rest, basic_form: 'する', pos: '動詞', pos_detail_1: '自立', reading: toKatakana(rest), pronunciation: toKatakana(rest) }); tokens.splice(i, 2, ...parts); continue; }
      // 「４つの同じ長さ」：辞書が 数＋つの（動詞）に分けたものは つ＋の
      // 「まだ十分の時が在る」：十＋分の＋時（辞書は 時 を接尾語の ジ）は ジューブンノ トキ（走れメロスの点字）
      if (t.surface_form === '十' && t.pos_detail_1 === '数' && n && n.surface_form === '分の' && n2 && ((n2.surface_form === '時' && n2.pos_detail_1 === '接尾') || n2.surface_form === '時間') && !(p && (p.isNumber || p.pos_detail_1 === '数' || /^(約|およそ|ほぼ|わずか|僅か|たった|毎|各|～|〜|－)$/.test(p.surface_form)))) {
        tokens.splice(i, 3, { ...t, surface_form: '十分', basic_form: '十分', pos: '名詞', pos_detail_1: '形容動詞語幹', pos_detail_2: '*', reading: 'ジュウブン', pronunciation: 'ジューブン' },
          { ...n, surface_form: 'の', basic_form: 'の', pos: '助詞', pos_detail_1: '連体化', pos_detail_2: '*', reading: 'ノ', pronunciation: 'ノ' },
          n2.surface_form === '時' ? { ...n2, surface_form: '時', basic_form: '時', pos: '名詞', pos_detail_1: '非自立', pos_detail_2: '副詞可能', reading: 'トキ', pronunciation: 'トキ' } : n2);
        continue;
      }
      // 「午後５：00の間」：時刻（5時）のあとの 時の間（辞書は トキノマ の1語）は 時＋の＋間（ジノ アイダ）
      if (t.surface_form === '時の間' && p && (p.isNumber || p.pos_detail_1 === '数')) {
        tokens.splice(i, 1, { ...t, surface_form: '時', basic_form: '時', pos: '名詞', pos_detail_1: '接尾', pos_detail_2: '助数詞', reading: 'ジ', pronunciation: 'ジ' },
          { ...t, surface_form: 'の', basic_form: 'の', pos: '助詞', pos_detail_1: '連体化', pos_detail_2: '*', reading: 'ノ', pronunciation: 'ノ' },
          { ...t, surface_form: '間', basic_form: '間', pos: '名詞', pos_detail_1: '非自立', pos_detail_2: '副詞可能', reading: 'アイダ', pronunciation: 'アイダ' });
        continue;
      }
      // 「例の如く日が高く」「平生の如く水を」：辞書が 如く を名詞にして、あとの 日・水・着 を接尾語（ビ・スイ・ギ）にしたものは、あとの語を1語として引き直す
      if (/^(如く|如き|ごとく|ごとき)$/.test(t.surface_form) && t.pos === '名詞' && n && n.pos === '名詞' && n.pos_detail_1 === '接尾') {
        let rest = n.surface_form, k = i + 2; while (tokens[k] && tokens[k].pos === '名詞' && (tokens[k].pos_detail_1 === '接尾' || tokens[k].pos_detail_1 === 'サ変接続') && /^[一-鿿々]+$/.test(tokens[k].surface_form) && rest.length < 4) { rest += tokens[k].surface_form; k++; }
        let x = null; try { x = tokenize(rest); } catch (e) { x = null; }
        if (x && x.length >= 1 && x.length <= 2 && x.every(y => y.word_type === 'KNOWN') && x[0].pos !== '記号') { tokens.splice(i + 1, k - i - 1, ...x); continue; }
      }
      // 「ナゴヤドーム前(東区)」「ナゴヤドーム前セントラルコート」：カタカナの名前のあとの 前（辞書は接頭詞の ゼン）は、前の語に続ける マエ（点字の広報 ナゴヤ ドームマエ 38：0）。あとの語とは続けない
      if (t.surface_form === '前' && t.pos === '接頭詞' && p && /^[ァ-ヺー]{2,}$/.test(p.surface_form)) { tokens[i] = { ...t, pos: '名詞', pos_detail_1: '接尾', pos_detail_2: '一般', reading: 'マエ', pronunciation: 'マエ' }; continue; }
      // 「しょっ引ける」：しょっ＋引け は1語の ショッピケル
      if (t.surface_form === 'しょっ' && n && /^引[かきくけこい]/.test(n.surface_form) && n.reading && /^ヒ/.test(n.reading)) {
        const rd = 'ショッピ' + n.reading.slice(1);
        tokens.splice(i, 2, { ...n, surface_form: 'しょっ' + n.surface_form, basic_form: 'しょっ引く', reading: rd, pronunciation: rd }); continue;
      }
      // 「溺れ死んだ」「焼け死んだ」：辞書が 溺れ死（ジニ）＋ん＋だ に分けたものは 溺れ死ん＋だ（オボレシンダ）
      if (/[ぁ-ゖ]死$/.test(t.surface_form) && t.reading && /ジニ$/.test(t.reading) && n && n.surface_form === 'ん' && tokens[i + 2] && /^(だ|で)$/.test(tokens[i + 2].surface_form)) {
        const rd = t.reading.slice(0, -2) + 'シン';
        tokens.splice(i, 2, { ...t, surface_form: t.surface_form + 'ん', basic_form: t.surface_form + 'ぬ', pos: '動詞', pos_detail_1: '自立', conjugated_form: '連用タ接続', reading: rd, pronunciation: rd }); continue;
      }
      // 「吹奏楽器」「高音楽器」：辞書が 吹奏楽＋器・音楽＋器 に分けたものは 吹奏＋楽器（ガッキ）
      if (t.surface_form === '器' && p && /^[一-鿿]+楽$/.test(p.surface_form) && p.reading && /ガク$/.test(p.reading)) {
        const head = p.surface_form.slice(0, -1), hr = p.reading.slice(0, -2), hp = (p.pronunciation && p.pronunciation !== '*' ? p.pronunciation : p.reading).slice(0, -2);
        tokens.splice(i - 1, 2, { ...p, surface_form: head, basic_form: head, reading: hr, pronunciation: hp }, { ...t, surface_form: '楽器', basic_form: '楽器', pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', reading: 'ガッキ', pronunciation: 'ガッキ' });
        continue;
      }
      // 「中心部まで十分加熱」：辞書が 十＋分 に分けた 十分 のあとが「加熱・注意・確認」などなら ジューブン（十分に）
      if (t.surface_form === '分' && t.pos_detail_2 === '助数詞' && p && p.surface_form === '十' && p.pos_detail_1 === '数' && n && /^(加熱|注意|確認|理解|検討|配慮|乾燥|換気|冷却|消毒|洗浄|殺菌|説明|準備|対策|議論|審議|考慮|留意|納得|満足|把握|活用|発揮|浸透|周知|反映|監視|管理|気をつけ|気を付け|楽しめ|楽しん|休養|睡眠|補給|摂取|可能)$/.test(n.surface_form) && !(tokens[i - 2] && /^(時|時間|毎時|午前|午後|から|～|〜)$/.test(tokens[i - 2].surface_form))) {
        tokens.splice(i - 1, 2, { ...t, surface_form: '十分', basic_form: '十分', pos: '名詞', pos_detail_1: '形容動詞語幹', pos_detail_2: '*', reading: 'ジュウブン', pronunciation: 'ジューブン' }); i--; continue;
      }
      // 「1つまで」「1つもらえます」：辞書が 1＋つま＋で・1＋つも（ら）＋え に分けたものは 1つ＋まで・1つ＋も・1つ＋もらえ
      if (/^つ(ま|も|もら)$/.test(t.surface_form) && p && /^[1-9１-９一二三四五六七八九]$/.test(p.surface_form) && (p.pos_detail_1 === '数' || /^[1-9１-９]$/.test(p.surface_form)) && !(t.surface_form === 'つま' && !(n && n.surface_form === 'で'))) {
        const tsu = { ...t, surface_form: 'つ', basic_form: 'つ', pos: '名詞', pos_detail_1: '接尾', pos_detail_2: '助数詞', reading: 'ツ', pronunciation: 'ツ' };
        if (t.surface_form === 'つま') { tokens.splice(i, 2, tsu, { ...n, surface_form: 'まで', basic_form: 'まで', pos: '助詞', pos_detail_1: '副助詞', pos_detail_2: '*', reading: 'マデ', pronunciation: 'マデ' }); continue; }
        if (t.surface_form === 'つも') { tokens.splice(i, 1, tsu, { ...t, surface_form: 'も', basic_form: 'も', pos: '助詞', pos_detail_1: '係助詞', pos_detail_2: '*', conjugated_type: '*', conjugated_form: '*', reading: 'モ', pronunciation: 'モ' }); continue; }
        if (n && /^(え|え[るれ]|え[まな])$/.test(n.surface_form)) { const v = 'もら' + n.surface_form; const rd = 'モラ' + toKatakana(n.surface_form); tokens.splice(i, 2, tsu, { ...n, surface_form: v, basic_form: 'もらえる', pos: '動詞', pos_detail_1: '自立', reading: rd, pronunciation: rd }); continue; }
      }
      // 「宗一郎」「慎一郎」「聡一郎」「敬一朗」「敬二郎」：1字＋一郎・二郎（辞書が 宗＋一郎・敬＋一＋朗 に分けたもの）は一つの名（ソーイチロー）。
      // 1字が名字（林一郎 → ハヤシ イチロー）のときは分けたまま。1字の読みは「宗一」などの名の読みか、音読み
      if (/^\p{Script=Han}$/u.test(t.surface_form) && t.pos_detail_1 !== '数' && n && !SURNAME1.has(t.surface_form) && !(p && /^\p{Script=Han}+$/u.test(p.surface_form) && p.pos === '名詞' && p.pos_detail_2 !== '人名' && !/^(非自立|副詞可能)$/.test(p.pos_detail_1))) {
        let B = null, k = 2;
        if (/^([一二三四五六七八九十次]郎|[一二三]朗)$/.test(n.surface_form) && n.pos_detail_2 === '人名') B = n.surface_form;
        else if (/^[一二三]$/.test(n.surface_form) && n.pos_detail_1 === '数' && n2 && /^[郎朗]$/.test(n2.surface_form)) { B = n.surface_form + n2.surface_form; k = 3; }
        if (B) {
          const NUMR = { __proto__: null, 一: 'イチ', 二: 'ジ', 次: 'ジ', 三: 'サブ', 四: 'シ', 五: 'ゴ', 六: 'ロク', 七: 'シチ', 八: 'ハチ', 九: 'ク', 十: 'ジュウ' };
          let ra = null;
          try { const r = tokenize(t.surface_form + B[0]); if (r.length === 1 && r[0].pos_detail_3 === '名' && r[0].reading && r[0].reading.endsWith(NUMR[B[0]])) ra = r[0].reading.slice(0, -NUMR[B[0]].length); } catch (e) { ra = null; }
          if (ra && !/^[ァ-ヺ][ャュョ]?[ンウイキクツチ]?$/.test(ra)) ra = null;
          if (!ra && t.surface_form === '又') ra = 'マタ';
          if (!ra && t.pos_detail_3 !== '姓' && /^(名詞|形容詞)$/.test(t.pos)) ra = kanjiOn1(t.surface_form);
          if (ra) {
            const full = ra + NUMR[B[0]] + 'ロウ';
            const pr = Array.from(full).map((c, j, a) => c === 'ウ' && j > 0 && (O_ROW.has(a[j - 1]) || U_ROW.has(a[j - 1])) ? 'ー' : c).join('');
            tokens.splice(i, k, { ...t, surface_form: t.surface_form + B, basic_form: t.surface_form + B, pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '人名', pos_detail_3: '名', word_type: 'KNOWN', reading: full, pronunciation: pr });
            continue;
          }
        }
      }
      // 「中田ちづこ議員」「山田はなこが」：名字のあとの ひらがなの名（辞書が ち＋づこ・は＋なこ に分けたもの）は一つの名（チヅコ。名古屋市会だよりの点字）
      // （あとの助詞 が・は・も… は名に入れない。名の終わりは こ・み・え・よ・の・か・な・り・ほ・ね・き など）
      // （名字は2字以上：辞書が名字ともする 藩 などの1字の語のあとの「藩のほか」は名にしない）
      if (t.pos_detail_2 === '人名' && t.pos_detail_3 === '姓' && Array.from(t.surface_form).length >= 2 && n && /^[ぁ-ゖ]+$/.test(n.surface_form) && !(n.pos_detail_2 === '人名' && n.pos_detail_3 === '名')) {
        let k = i + 1, run = '';
        while (k < tokens.length && /^[ぁ-ゖ]+$/.test(tokens[k].surface_form) && run.length < 8) { run += tokens[k].surface_form; k++; }
        const nxt = tokens[k];
        let name = run, part = '';
        const pm = /^(.{2,4}?)(が|は|も|の|に|を|と|へ|や)$/.exec(run);
        if (pm && run.length > 3) { name = pm[1]; part = pm[2]; }
        // （の・を・に で始まる並び「のほか」は、あとに 議員・さん・氏 などか（ が続くときだけ名）
        const title = nxt && /^(議員|さん|氏|様|さま|先生|委員|会長|理事|選手|監督|代表|君|くん|ちゃん|（|\()/.test(nxt.surface_form);
        // （助詞で始まる並びでも、行の終わり・空白の前で、助詞のあとが辞書の1語にならないもの「大田とみひこ」（と＋み＋ひこ）は名）
        const runToks = tokens.slice(i + 1, k);
        const pEnd = (!nxt || /^[\s　、。]/.test(nxt.surface_form)) && !part && name.length >= 3 && runToks.length >= 3 && runToks[0].pos === '助詞' &&
          runToks.slice(1).every(x => x.pos !== '名詞' && Array.from(x.surface_form).length <= 2);
        if (name.length >= 2 && name.length <= 4 && /[こみえよのかなりほねきやゆ]$/.test(name) && !/^(さん|ちゃん|くん|さま|たち|ども|ら)/.test(name) && (!/^[のをにへとでがはもや]/.test(name) || title || pEnd) &&
          (!nxt || /^[\p{Script=Han}（(、。「」・\s　]/u.test(nxt.surface_form) || part)) {
          // （ウ段・オ段の う は長音：たかはしこうこ → タカハシ コーコ。大阪府立図書館の目録の点字）
          const rd = toKatakana(name), pr = rd.replace(/([オコゴソゾトドノホボポモヨロョォウクグスズツヅヌフブプムユルュゥヴ])ウ/g, '$1ー');
          const nt = [{ ...n, surface_form: name, basic_form: name, pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '人名', pos_detail_3: '名', conjugated_type: '*', conjugated_form: '*', word_type: 'KNOWN', reading: rd, pronunciation: pr }];
          if (part) nt.push({ ...n, surface_form: part, basic_form: part, pos: '助詞', pos_detail_1: part === 'の' ? '連体化' : part === 'は' || part === 'も' ? '係助詞' : '格助詞', pos_detail_2: '一般', pos_detail_3: '*', conjugated_type: '*', conjugated_form: '*', word_type: 'KNOWN', reading: toKatakana(part), pronunciation: part === 'は' ? 'ワ' : part === 'へ' ? 'エ' : toKatakana(part) });
          tokens.splice(i + 1, k - i - 1, ...nt); continue;
        }
      }
      // 「出来のいい方じゃなかった」：辞書が いい方（言い方）にしたもので、あとが じゃ・では・で・が なら いい＋方（比べる・傾向の ホー）
      if (/^(いい|良い|よい)方$/.test(t.surface_form) && t.pos === '名詞' && n && /^(じゃ|では|で|が|は)$/.test(n.surface_form) && !(p && /^(を|の)$/.test(p.surface_form) && p.surface_form === 'を')) {
        const a0 = t.surface_form.slice(0, -1), ra = a0 === 'いい' ? 'イイ' : 'ヨイ';
        tokens.splice(i, 1, { ...t, surface_form: a0, basic_form: a0 === 'いい' ? 'いい' : '良い', pos: '形容詞', pos_detail_1: '自立', pos_detail_2: '*', conjugated_type: '形容詞・イイ', conjugated_form: '基本形', reading: ra, pronunciation: ra },
          { ...t, surface_form: '方', basic_form: '方', pos: '名詞', pos_detail_1: '非自立', pos_detail_2: '一般', conjugated_type: '*', conjugated_form: '*', reading: 'ホウ', pronunciation: 'ホー' });
        continue;
      }
      // 「改修のため一時移転します」：辞書が 一＋時（1時）に分けたもので、あとがサ変の名詞（移転・休止・閉鎖…）なら 一時（イチジ。しばらくの間）
      // （「一時預かり」「一時保護」「一時停止」の 預かり・保護・停止 のような語も同じ）
      if (t.surface_form === '一' && t.pos_detail_1 === '数' && n && n.surface_form === '時' && n2 && ((n2.pos === '名詞' && n2.pos_detail_1 === 'サ変接続') || /^(預かり|預り|あずかり|払い|帰国|帰宅|金|借り)$/.test(n2.surface_form)) &&
        !(p && /^(午前|午後|朝|夜|夕方|未明|深夜|明朝|今朝|毎朝|毎晩|毎日|前|後|約|およそ)$/.test(p.surface_form))) {
        tokens.splice(i, 2, { ...t, surface_form: '一時', basic_form: '一時', pos: '名詞', pos_detail_1: '副詞可能', pos_detail_2: '*', isNumber: false, reading: 'イチジ', pronunciation: 'イチジ' });
        continue;
      }
      // 「留さんは」「源さん」：1字の呼び名＋さん・ちゃん・どん は続けて書く（点字データ トメサン 90：0、ゲンサン 4：1。熊さん クマサン と同じ）。
      // 1字の名字によく使う字（林・森 など）や、名字のあと（田中留さん）は 名字＋敬称 なので区切る
      // （女の人の名前によくある 春・菊・花・松・梅 などは 名前＋敬称 なので区切る：ハル サン 26：1、キク サン 17：0、ハナ サン 30：7、マツ サン 9：0）
      if (/^\p{Script=Han}$/u.test(t.surface_form) && t.pos === '名詞' && t.pos_detail_1 === '固有名詞' && (t.pos_detail_3 !== '姓' || t.surface_form === '源') && !SURNAME1.has(t.surface_form) && n && /^(さん|ちゃん|どん|やん)$/.test(n.surface_form) &&
        !(n.surface_form === 'さん' && /^(春|菊|花|松|梅|雪|鶴|亀|竹子|千|里|富|福|幸|光|静|節|清|秋|夏|冬|桃|桜|藤|萩|蘭|愛|恵|和|昌|美|久|乃|玉|君|艶|貞|操|園|綾|文|雅|順|敏|恭|孝)$/.test(t.surface_form)) &&
        !(p && p.pos === '名詞' && (p.pos_detail_1 === '固有名詞' || /^\p{Script=Han}+$/u.test(p.surface_form)))) {
        const r0 = t.surface_form === '源' ? 'ゲン' : (t.reading && t.reading !== '*' ? t.reading : kanjiKun1(t.surface_form));
        if (r0 && /^[ァ-ヺー]{1,4}$/.test(r0)) {
          const rn = n.surface_form === 'さん' ? 'サン' : n.surface_form === 'ちゃん' ? 'チャン' : n.surface_form === 'どん' ? 'ドン' : 'ヤン';
          tokens.splice(i, 2, { ...t, surface_form: t.surface_form + n.surface_form, basic_form: t.surface_form + n.surface_form, pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '人名', pos_detail_3: '名', reading: r0 + rn, pronunciation: r0 + rn });
          continue;
        }
      }
      // 「そのうち分かる」「そのうちに」：近いうちに の意味の そのうち は1語（ソノウチ。点字データ ソノウチ 718：399）。
      // 「そのうち1台が」「その内の」「その内で」（その中の）は区切る（ソノ ウチ 1ダイガ）
      if (/^その(うち|内)$/.test(t.surface_form) && t.pos === '副詞' && !t.noSplit && !(n && (n.pos_detail_1 === '数' || /^[0-9０-９一二三四五六七八九十何半約]/.test(n.surface_form) || /^(の|で|から|より|訳|わけ)/.test(n.surface_form)))) { tokens[i] = { ...t, noSplit: true }; continue; }
      if (t.surface_form === 'その' && t.pos === '連体詞' && n && /^(うち|内)$/.test(n.surface_form) && !(n2 && (n2.pos_detail_1 === '数' || /^[0-9０-９一二三四五六七八九十何半約]/.test(n2.surface_form) || /^(の|で|から|より|訳|わけ)/.test(n2.surface_form)))) {
        tokens.splice(i, 2, { ...t, surface_form: 'その' + n.surface_form, basic_form: 'その' + n.surface_form, pos: '副詞', pos_detail_1: '一般', pos_detail_2: '*', pos_detail_3: '*', reading: 'ソノウチ', pronunciation: 'ソノウチ', noSplit: true });
        continue;
      }
      // 「倉なあこが」「助なあこは」：1字の呼び名のあとの なあこ（兄貴のような意味の呼び方。山本周五郎『青べか物語』）は1語で区切る（クラ ナアコ）
      if (t.surface_form === 'なあ' && n && n.surface_form === 'こ' && p && /^\p{Script=Han}$/u.test(p.surface_form) && p.pos === '名詞') {
        tokens.splice(i, 2, { ...n, surface_form: 'なあこ', basic_form: 'なあこ', pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', pos_detail_3: '*', reading: 'ナアコ', pronunciation: 'ナアコ', lexBreak: true });
        continue;
      }
      // 「ピッポちゃん」：辞書が短いカタカナに分けた名前（ピッ＋ポ）＋ちゃん・くん は1語の名前
      if (/^[ァ-ヺー]{1,4}$/.test(t.surface_form) && n && /^[ァ-ヺー]{1,3}$/.test(n.surface_form) && (t.pos === '副詞' || t.pos === '感動詞' || t.word_type === 'UNKNOWN' || n.surface_form.length === 1) && n2 && /^(ちゃん|くん|君)$/.test(n2.surface_form)) {
        const rd = t.surface_form + n.surface_form;
        tokens.splice(i, 2, { ...t, surface_form: rd, basic_form: rd, pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '人名', pos_detail_3: '名', reading: rd, pronunciation: rd });
        continue;
      }
      // 「春さんは」「菊さんが」：女の人の名前にもなる1字の名詞（季節の 春 など）＋さん は 名前＋敬称（ハル サン 26：1、キク サン 17：0、ハナ サン 30：7）
      if (/^(春|菊|花|松|梅|雪|鶴|桜|桃|藤|萩|蘭|秋|夏|冬|光|幸|静|節|園|綾|文|玉|君|里|富|福|恵|愛)$/.test(t.surface_form) && t.pos === '名詞' && t.pos_detail_1 !== '固有名詞' && n && n.surface_form === 'さん' &&
        !(p && (/^(お|御|ご)$/.test(p.surface_form) || (p.pos === '名詞' && /^\p{Script=Han}+$/u.test(p.surface_form))))) {
        tokens[i] = { ...t, pos_detail_1: '固有名詞', pos_detail_2: '人名', pos_detail_3: '名' };
      }
      // 「歯のみがき方と実習」：辞書が のみ（助詞）＋が＋き に分けたものは の＋みがき（磨き）
      if (t.surface_form === 'のみ' && t.pos === '助詞' && n && n.surface_form === 'が' && n2 && n2.pos === '動詞' && /^[かきくけこい]/.test(n2.surface_form) && n2.surface_form.length <= 2) {
        tokens.splice(i, 3, { ...t, surface_form: 'の', basic_form: 'の', pos: '助詞', pos_detail_1: '連体化', pos_detail_2: '*', reading: 'ノ', pronunciation: 'ノ' },
          { ...n2, surface_form: 'みが' + n2.surface_form, basic_form: 'みがく', reading: 'ミガ' + toKatakana(n2.surface_form), pronunciation: 'ミガ' + toKatakana(n2.surface_form) });
        continue;
      }
      // 「上総国武射郡」：辞書が 上総＋国武＋射 に分けたものは、旧国名＋国 のあとで分け直す（カズサノ クニ ムシャグン）
      if (/^(上総|下総|安房|武蔵|相模|常陸|上野|下野|甲斐|信濃|越後|越中|越前|加賀|能登|美濃|尾張|三河|遠江|駿河|伊豆|伊勢|伊賀|志摩|近江|山城|大和|河内|和泉|摂津|紀伊|播磨|但馬|丹波|丹後|備前|備中|備後|美作|出雲|石見|伯耆|因幡|安芸|周防|長門|讃岐|阿波|伊予|土佐|筑前|筑後|豊前|豊後|肥前|肥後|日向|大隅|薩摩|陸奥|出羽|若狭|飛騨|佐渡|隠岐|対馬|壱岐|淡路)$/.test(t.surface_form) &&
        n && /^国[一-鿿]+$/.test(n.surface_form)) {
        const rest = n.surface_form.slice(1), kr = WORD_READ[t.surface_form + '国'];
        if (kr) {
          // あとの語：表の語（武射郡）になるところまで、つづく語とまとめる
          let k2 = 0, rr = null;
          for (let k = 3; k >= 0 && !rr; k--) { const key = rest + tokens.slice(i + 2, i + 2 + k).map(x => x.surface_form).join(''); if (WORD_READ[key]) { rr = WORD_READ[key]; k2 = k; } }
          const restTok = rr ? { ...n, surface_form: rest + tokens.slice(i + 2, i + 2 + k2).map(x => x.surface_form).join(''), pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '地域', reading: rr, pronunciation: rr } :
            { ...n, surface_form: rest, basic_form: rest, pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '地域', reading: kanjiOn1(rest) || '*', pronunciation: kanjiOn1(rest) || '*' };
          tokens.splice(i, 2 + k2, { ...t, surface_form: t.surface_form + '国', basic_form: t.surface_form + '国', pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '地域', reading: kr, pronunciation: kr, wordRead: true }, restTok);
          continue;
        }
      }
      // 「臥床から復た這出して」：復＋た（辞書は サ変の名詞＋助動詞）は副詞の 復た（マタ。国立国会図書館の点字）
      if (t.surface_form === '復' && n && n.surface_form === 'た' && n.pos === '助動詞' && n2 && (/^(動詞|形容詞|副詞)$/.test(n2.pos) || (n2.pos === '名詞' && !(i > 0 && /^(回|往|反|修|報|光|克|恢|快|本|旧)$/.test(tokens[i - 1].surface_form))))) {
        tokens.splice(i, 2, { ...t, surface_form: '復た', basic_form: '復た', pos: '副詞', pos_detail_1: '一般', pos_detail_2: '*', conjugated_type: '*', conjugated_form: '*', reading: 'マタ', pronunciation: 'マタ' });
        continue;
      }
      // 「出来のいい方じゃない」：辞書が いい（言う の連用形）＋方 にしたもので、前が の・が・も、あとが 方じゃ・方では・方で なら 形容詞 いい
      if (t.surface_form === 'いい' && t.pos === '動詞' && p && (/^(の|が|も)$/.test(p.surface_form) || p.pos === '副詞') && n && n.surface_form === '方' && n2 && /^(じゃ|では|で)$/.test(n2.surface_form)) {
        tokens[i] = { ...t, basic_form: 'いい', pos: '形容詞', pos_detail_1: '自立', pos_detail_2: '*', conjugated_type: '形容詞・イイ', conjugated_form: '基本形', reading: 'イイ', pronunciation: 'イイ' };
        tokens[i + 1] = { ...n, pos: '名詞', pos_detail_1: '非自立', pos_detail_2: '一般' };
      }
      // 「たいせつなお父さま」：辞書が たいせ（動詞）＋つ＋なお（接続詞）＋父さま に分けたものは たいせつ＋な＋お父さま
      if (t.surface_form === 'たいせ' && t.pos === '動詞' && n && n.surface_form === 'つ') {
        tokens.splice(i, 2, { ...t, surface_form: 'たいせつ', basic_form: 'たいせつ', pos: '名詞', pos_detail_1: '形容動詞語幹', pos_detail_2: '*', conjugated_type: '*', conjugated_form: '*', reading: 'タイセツ', pronunciation: 'タイセツ' });
        continue;
      }
      if (t.surface_form === 'なお' && p && p.pos === '名詞' && p.pos_detail_1 === '形容動詞語幹' && n && /^[父母兄姉]/.test(n.surface_form)) {
        tokens.splice(i, 1, { ...t, surface_form: 'な', basic_form: 'だ', pos: '助動詞', pos_detail_1: '*', pos_detail_2: '*', conjugated_type: '特殊・ダ', conjugated_form: '体言接続', reading: 'ナ', pronunciation: 'ナ' },
          { ...t, surface_form: 'お', basic_form: 'お', pos: '接頭詞', pos_detail_1: '名詞接続', pos_detail_2: '*', conjugated_type: '*', conjugated_form: '*', reading: 'オ', pronunciation: 'オ' });
        continue;
      }
      // 「その時代助は」：時代＋助 のあとに助詞が続くのは 時＋代助（夏目漱石『それから』の 代助）
      if (t.surface_form === '時代' && n && n.surface_form === '助' && n2 && /^(は|が|の|を|に|も|と|へ)$/.test(n2.surface_form)) {
        tokens.splice(i, 2, { ...t, surface_form: '時', basic_form: '時', pos: '名詞', pos_detail_1: '非自立', pos_detail_2: '副詞可能', reading: 'トキ', pronunciation: 'トキ' },
          { ...n, surface_form: '代助', basic_form: '代助', pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '人名', pos_detail_3: '名', reading: 'ダイスケ', pronunciation: 'ダイスケ' });
        continue;
      }
      // 「手の届かない目立つ場所」：辞書が 届（名詞 トドケ）＋かない（動詞）に分けたものは 届かない（動詞）
      if (t.surface_form === '届' && t.pos === '名詞' && n && n.pos === '動詞' && /^か(ない|なかっ|ず|せ|れ|な)/.test(n.surface_form)) {
        const rest = n.surface_form.slice(1);
        const v = { ...n, surface_form: '届か', basic_form: '届く', conjugated_type: '五段・カ行イ音便', conjugated_form: '未然形', reading: 'トドカ', pronunciation: 'トドカ' };
        if (/^ない$/.test(rest)) tokens.splice(i, 2, v, { ...n, surface_form: 'ない', basic_form: 'ない', pos: '助動詞', pos_detail_1: '*', conjugated_type: '特殊・ナイ', conjugated_form: '基本形', reading: 'ナイ', pronunciation: 'ナイ' });
        else tokens.splice(i, 2, { ...n, surface_form: '届' + n.surface_form, basic_form: '届く', reading: 'トド' + (n.reading || toKatakana(n.surface_form)), pronunciation: 'トド' + (n.pronunciation || n.reading || toKatakana(n.surface_form)) });
        continue;
      }
      // 「この方たちが」：辞書が この方（このかた＝それ以来）にしたものは、生まれて この方 のような て・で のあとでなければ この＋方（人。コノ カタタチ）
      if (/^(この|あの|その)方$/.test(t.surface_form) && t.pos === '名詞' && !(p && /^(て|で)$/.test(p.surface_form)) && n && /^(たち|達|々|が|は|を|に|の|も|と|へ|から|より|です|でし|だ|や)$/.test(n.surface_form)) {
        const d0 = t.surface_form.slice(0, 2), r0 = toKatakana(d0);
        tokens.splice(i, 1, { ...t, surface_form: d0, basic_form: d0, pos: '連体詞', pos_detail_1: '*', pos_detail_2: '*', pos_detail_3: '*', reading: r0, pronunciation: r0 },
          { ...t, surface_form: '方', basic_form: '方', pos: '名詞', pos_detail_1: '非自立', pos_detail_2: '一般', pos_detail_3: '*', reading: 'カタ', pronunciation: 'カタ' });
        continue;
      }
      // 「呉市⇒坂町⇒広島市」：市町の名前を並べた中の 坂町（広島県安芸郡）は サカチョー
      if (t.surface_form === '坂' && n && n.surface_form === '町' && n.reading !== 'チョウ') {
        const nb = k => { while (tokens[k] && /^[\s　]+$/.test(tokens[k].surface_form)) k += k < i ? -1 : 1; return tokens[k]; };
        const pa = nb(i - 1), pb = pa ? nb(tokens.indexOf(pa) - 1) : null, na = nb(i + 2);
        if ((pa && /^[⇒→、・]$/.test(pa.surface_form) && pb && /[市町村]$/.test(pb.surface_form)) || (na && /^[⇒→]$/.test(na.surface_form) && pa && /^[⇒→]$/.test(pa.surface_form))) tokens[i + 1] = { ...n, reading: 'チョウ', pronunciation: 'チョー' };
      }
      // 「被害が出た坂町小屋浦地区」：地名のはじめの1字（辞書の 坂 ザカ・崎 ザキ）は、前が名詞でなければ濁らない（サカチョー。ひろしま県民だよりの点字）
      if (/^[坂崎沢島川橋田谷原瀬関畑]$/.test(t.surface_form) && t.pos_detail_1 === '固有名詞' && t.pos_detail_2 === '地域' && /^[ガギグゲゴザジズゼゾダヂヅデドバビブベボ]/.test(t.reading || '') &&
        (!p || !/^(名詞|接頭詞)$/.test(p.pos) || /^(記号)$/.test(p.pos)) && n && n.pos === '名詞' && /^(接尾|固有名詞)$/.test(n.pos_detail_1)) {
        const dv = { ガ: 'カ', ギ: 'キ', グ: 'ク', ゲ: 'ケ', ゴ: 'コ', ザ: 'サ', ジ: 'シ', ズ: 'ス', ゼ: 'セ', ゾ: 'ソ', ダ: 'タ', ヂ: 'チ', ヅ: 'ツ', デ: 'テ', ド: 'ト', バ: 'ハ', ビ: 'ヒ', ブ: 'フ', ベ: 'ヘ', ボ: 'ホ' };
        const r0 = dv[t.reading[0]] + t.reading.slice(1);
        tokens[i] = { ...t, reading: r0, pronunciation: r0 };
        // 坂町（広島県安芸郡）は サカチョー
        // （「呉市⇒坂町⇒広島市」のように市町の名前を並べた中の 坂町 も サカチョー）
        if (t.surface_form === '坂' && n.surface_form === '町' && ((n2 && /^(小屋浦|役場|議会|長|民|内|の)$/.test(n2.surface_form)) || (p && /^[⇒→、・]$/.test(p.surface_form) && tokens[i - 2] && /[市町村]$/.test(tokens[i - 2].surface_form)) || (n2 && /^[⇒→]$/.test(n2.surface_form)))) tokens[i + 1] = { ...n, reading: 'チョウ', pronunciation: 'チョー' };
      }
      // 「誠吾は」「健吾が」：1字＋吾 は名（セイゴ。夏目漱石『それから』の点字）。辞書が 誠＋吾（ワレ）に分けたもの。1字の読みは音読み
      if (/^\p{Script=Han}$/u.test(t.surface_form) && t.pos === '名詞' && t.pos_detail_1 !== '数' && n && n.surface_form === '吾' && !SURNAME1.has(t.surface_form) &&
        !(p && /^\p{Script=Han}+$/u.test(p.surface_form)) && (!n2 || /^(は|が|も|の|に|と|を|へ|から|さん|君|くん|氏|様|、|。|」|）)$/.test(n2.surface_form))) {
        const ra = kanjiOn1(t.surface_form);
        if (ra) { tokens.splice(i, 2, { ...t, surface_form: t.surface_form + '吾', basic_form: t.surface_form + '吾', pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '人名', pos_detail_3: '名', word_type: 'KNOWN', reading: ra + 'ゴ', pronunciation: ra + 'ゴ' }); continue; }
      }
      // 「増さんは年のころ五十くらいで」：辞書が動詞（増さん＝増さない）にした 1字＋さん で、文の頭にあって助詞が続くものは、名前＋さん（マスサン。山本周五郎『青べか物語』の点字）
      // 「それは増さんの舟だ」：辞書が 増さ＋ん（動詞＋打ち消し）に分けたものも、許さん・話さん などのよく使う動詞の字でなければ同じ
      if (t.pos === '動詞' && /^\p{Script=Han}さ$/u.test(t.surface_form) && n && n.surface_form === 'ん' && n.pos === '助動詞' && n2 && /^(は|が|も|の|に|と|を|から|だ|です)$/.test(n2.surface_form) &&
        !/^[許話出渡貸返戻直消起帰落殺逃離済満試越移押探足指]$/.test(t.surface_form[0]) && (!p || /^[「『（(、。\s　]$/.test(p.surface_form) || /^(は|も|と|の|に|へ|が)$/.test(p.surface_form))) {
        const ra = kanjiKun1(t.surface_form[0]);
        if (ra && /^[ァ-ヺー]{2,4}$/.test(ra)) { tokens.splice(i, 2, { ...t, surface_form: t.surface_form + 'ん', basic_form: t.surface_form + 'ん', pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '人名', pos_detail_3: '名', conjugated_type: '*', conjugated_form: '*', word_type: 'KNOWN', reading: ra + 'サン', pronunciation: ra + 'サン' }); continue; }
      }
      if (t.pos === '動詞' && /^\p{Script=Han}さん$/u.test(t.surface_form) && (!p || /^[「『（(、。\s　]$/.test(p.surface_form)) && n && /^(は|が|も|の|に|と|を|から|だ|です)$/.test(n.surface_form)) {
        const ra = kanjiKun1(t.surface_form[0]);
        // （1字の呼び名＋さん は続けて書く：マスサン 52：0。熊さん クマサン と同じ）
        if (ra && /^[ァ-ヺー]{2,4}$/.test(ra)) { tokens.splice(i, 1, { ...t, surface_form: t.surface_form, basic_form: t.surface_form, pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '人名', pos_detail_3: '名', conjugated_type: '*', conjugated_form: '*', word_type: 'KNOWN', reading: ra + 'サン', pronunciation: ra + 'サン' }); continue; }
      }
      if (t.surface_form === 'つの' && t.pos === '動詞' && p && (p.pos_detail_1 === '数' || /^[0-9０-９]+$/.test(p.surface_form))) { tokens.splice(i, 1, { ...t, surface_form: 'つ', basic_form: 'つ', pos: '名詞', pos_detail_1: '接尾', pos_detail_2: '助数詞', reading: 'ツ', pronunciation: 'ツ' }, { ...t, surface_form: 'の', basic_form: 'の', pos: '助詞', pos_detail_1: '連体化', pos_detail_2: '*', reading: 'ノ', pronunciation: 'ノ' }); continue; }
      // 「心配しすぎ」：辞書が 心＋配し に分けたものは 心配＋し
      if (t.surface_form === '心' && n && n.surface_form === '配し') { tokens.splice(i, 2, { ...t, surface_form: '心配', basic_form: '心配', pos: '名詞', pos_detail_1: 'サ変接続', reading: 'シンパイ', pronunciation: 'シンパイ' }, { ...n, surface_form: 'し', basic_form: 'する', pos: '動詞', pos_detail_1: '自立', reading: 'シ', pronunciation: 'シ' }); continue; }
      // 「電車が停まるまで」：辞書が 停＋まる（丸い）に分けたものは 停まる（トマル）
      if (t.surface_form === '停' && t.pos === '動詞' && n && /^ま[らりるれろっ]$/.test(n.surface_form)) { const k = 'トマ' + toKatakana(n.surface_form.slice(1)); tokens.splice(i, 2, { ...t, surface_form: '停' + n.surface_form, basic_form: '停まる', pos: '動詞', pos_detail_1: '自立', reading: k, pronunciation: k }); continue; }
      // 「ぶっ殺して」：ブッコロシテ（辞書の ブットバシ は誤り）
      if (/^ぶっ殺/.test(t.surface_form) && /^ブットバ/.test(t.reading || '')) { const k = 'ブッコロ' + toKatakana(t.surface_form.slice(3)); tokens[i] = { ...t, reading: k, pronunciation: k }; continue; }
      // 「何人お持ちですか」：数をたずねる 何人 は ナンニン（何人も は 法令の ナニビトモ のことがある）
      if (t.surface_form === '何人' && /^(ナニビト|ナンピト)$/.test(t.reading || '') && !(n && n.surface_form === 'も')) { tokens[i] = { ...t, reading: 'ナンニン', pronunciation: 'ナンニン' }; continue; }
      // 「いつか風のように」：副詞などのあとの 風（辞書が接尾語 フウ にする）は カゼ
      if (t.surface_form === '風' && t.pos_detail_1 === '接尾' && p && (/^(副詞|連体詞)$/.test(p.pos) || /^(副詞可能|代名詞)$/.test(p.pos_detail_1)) && n && /^(が|は|も|の|に|を)$/.test(n.surface_form)) { tokens[i] = { ...t, pos_detail_1: '一般', reading: 'カゼ', timeSep: true, pronunciation: 'カゼ' }; continue; }
      // 「植物はみな水と光を」：かなの語のあとの 水（辞書が接尾語 スイ にする）は ミズ
      if (t.surface_form === '水' && t.pos_detail_1 === '接尾' && p && /^[ぁ-ゖ]{2,}$/.test(p.surface_form) && n && /^(と|が|は|も|の|に|を|で)$/.test(n.surface_form)) { tokens[i] = { ...t, pos_detail_1: '一般', reading: 'ミズ', timeSep: true, pronunciation: 'ミズ' }; continue; }
      // 「何回鏡で」：数のあとの 鏡（辞書が接尾語 キョウ にする）は カガミ
      if (t.surface_form === '鏡' && t.pos_detail_1 === '接尾' && p && /^(回|度|個|枚|日|毎日)$/.test(p.surface_form) && n && /^(で|を|に|が|は|も|の)$/.test(n.surface_form)) { tokens[i] = { ...t, pos_detail_1: '一般', reading: 'カガミ', timeSep: true, pronunciation: 'カガミ' }; continue; }
      // 「何個手に入れる」：数のあとの 手（辞書が接尾語 シュ にする）で、に入れる・を取る が続くものは テ
      if (t.surface_form === '手' && t.pos_detail_1 === '接尾' && p && /^(個|つ|回|度|人|枚|本)$/.test(p.surface_form) && n && /^(に|を)$/.test(n.surface_form) && n2 && /^(入|取|持|握|渡|はい|いれ)/.test(n2.surface_form)) { tokens[i] = { ...t, pos_detail_1: '一般', reading: 'テ', timeSep: true, pronunciation: 'テ' }; continue; }
      // 「沢山雨が降る」：量のことばのあとの 雨（接尾語 ウ）も アメ
      if (t.surface_form === '雨' && t.pos_detail_1 === '接尾' && p && /^(沢山|たくさん|大量|いっぱい|少し|すこし)$/.test(p.surface_form) && n && /^(が|は|も|の|に|で|を)$/.test(n.surface_form)) { tokens[i] = { ...t, pos_detail_1: '一般', reading: 'アメ', timeSep: true, pronunciation: 'アメ' }; continue; }
      // 「一晩中本を読んだ」：辞書が 一晩＋中本（人名）に分けたものも 一晩中＋本
      if (t.surface_form === '中本' && p && /^(一晩|一日|一年|夜|晩|一週間)$/.test(p.surface_form) && n && /^(を|が|は|も|の)$/.test(n.surface_form)) { tokens.splice(i, 1, { ...t, surface_form: '中', basic_form: '中', pos: '名詞', pos_detail_1: '接尾', pos_detail_2: '*', reading: 'ジュウ', pronunciation: 'ジュー' }, { ...t, surface_form: '本', basic_form: '本', pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', reading: 'ホン', pronunciation: 'ホン', timeSep: true }); continue; }
      // 「一晩中風が吹いた」：辞書が 一晩＋中風（チューブ）に分けたものは 一晩中＋風
      if (t.surface_form === '中風' && p && /^(一晩|一日|一年|夜|晩|一週間|一日じゅう)$/.test(p.surface_form) && n && /^(が|は|も|の)$/.test(n.surface_form)) { tokens.splice(i, 1, { ...t, surface_form: '中', basic_form: '中', pos: '名詞', pos_detail_1: '接尾', reading: 'ジュウ', pronunciation: 'ジュー' }, { ...t, surface_form: '風', basic_form: '風', pos: '名詞', pos_detail_1: '一般', reading: 'カゼ', pronunciation: 'カゼ', timeSep: true }); continue; }
      // 「誰か家にいますか」：誰か・何か のあとの 家 も イエ
      if (t.surface_form === '家' && t.pos_detail_1 === '接尾' && p && /^(誰か|何か|どこか|みんな|皆)$/.test(p.surface_form) && n && /^(に|を|で|から|へ|の|まで|は|も|が)$/.test(n.surface_form)) { tokens[i] = { ...t, pos_detail_1: '一般', reading: 'イエ', timeSep: true, pronunciation: 'イエ' }; continue; }
      // 「とても上手いって」：辞書が 上手＋いっ（言う）＋て に分けたものは 上手い（ウマイ）＋って
      if (t.surface_form === '上手' && n && n.surface_form === 'いっ' && n.basic_form === 'いう' && n2 && n2.surface_form === 'て') { tokens.splice(i, 3, { ...t, surface_form: '上手い', basic_form: '上手い', pos: '形容詞', pos_detail_1: '自立', conjugated_form: '基本形', reading: 'ウマイ', pronunciation: 'ウマイ' }, { ...n2, surface_form: 'って', basic_form: 'って', pos: '助詞', pos_detail_1: '格助詞', pos_detail_2: '引用', reading: 'ッテ', pronunciation: 'ッテ' }); continue; }
      // 「得した気がする」：得＋する の 得 は トク（得る エル ではない）
      if (t.surface_form === '得' && t.basic_form === '得る' && n && n.basic_form === 'する') { tokens[i] = { ...t, pos: '名詞', pos_detail_1: 'サ変接続', basic_form: '得', reading: 'トク', pronunciation: 'トク' }; continue; }
      // 「明日は一日家にいます」：一日 のあとの 家 も イエ
      if (t.surface_form === '家' && t.pos_detail_1 === '接尾' && p && p.surface_form === '日' && tokens[i - 2] && /^[一1１]$/.test(tokens[i - 2].surface_form) && n && /^(に|を|で|から|へ|の|まで|は|も|が)$/.test(n.surface_form)) { tokens[i] = { ...t, pos_detail_1: '一般', reading: 'イエ', timeSep: true, pronunciation: 'イエ' }; continue; }
      // 「4つ星ホテル」「3つ星」：ヨツボシ・ミツボシ（ヨッツ・ミッツ ではない）
      if (/^[1-5１-５]$/.test(t.surface_form) && n && n.surface_form === 'つ' && n2 && n2.surface_form === '星') { const k = ['ヒトツボシ', 'フタツボシ', 'ミツボシ', 'ヨツボシ', 'イツツボシ'][+t.surface_form.replace(/[１-５]/, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)) - 1]; tokens.splice(i, 3, { surface_form: t.surface_form + 'つ星', basic_form: t.surface_form + 'つ星', pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', reading: k, pronunciation: k, fixKana: k }); continue; }
      // 「ゆっくりお話しください」：お話＋し＋ください の し は送り仮名（オハナシ クダサイ。お話しします は オハナシ シマス）
      if (t.surface_form === 'お話' && n && n.surface_form === 'し' && n.basic_form === 'する' && n2 && /^(ください|下さい|くださ|下さ|くだされ|下され|になる|になり|になっ|になれ|になら)/.test(n2.surface_form)) { tokens.splice(i, 2, { ...t, surface_form: 'お話し', basic_form: 'お話し', pos: '名詞', pos_detail_1: '一般' }); continue; }
      // 「５日間雨が続いた」「一週間雨が降り続いた」：期間のあとの 雨（辞書が接尾語 ウ にする）は アメ
      if (t.surface_form === '雨' && t.pos_detail_1 === '接尾' && p && /(間|日|週|夜|朝|晩|中)$/.test(p.surface_form) && n && /^(が|は|も|の|に|で|を)$/.test(n.surface_form)) { tokens[i] = { ...t, pos_detail_1: '一般', reading: 'アメ', timeSep: true, pronunciation: 'アメ' }; continue; }
      // 「公園にはたくさん人がいた」：量のことばのあとの 人（辞書が接尾語 ジン にする）は ヒト
      if (t.surface_form === '人' && t.pos_detail_1 === '接尾' && p && /^(たくさん|沢山|大勢|いっぱい|大量|多く|結構|けっこう|かなり|すごく|色んな|いろんな)$/.test(p.surface_form) && n && /^(が|は|も|を|に|で|の)$/.test(n.surface_form)) { tokens[i] = { ...t, pos_detail_1: '一般', reading: 'ヒト', timeSep: true, pronunciation: 'ヒト' }; continue; }
      // 「ガタガタ音を立てていた」：音まねの語のあとの 音（辞書が接尾語 オン にする）は オト
      if (t.surface_form === '音' && t.pos_detail_1 === '接尾' && p && /^([ぁ-ゖ]{2,}|[ァ-ヺー]{2,})$/.test(p.surface_form) && /^(.{1,2})\1/.test(p.surface_form) && n && /^(を|が|も|は|に|の)$/.test(n.surface_form)) { tokens[i] = { ...t, pos_detail_1: '一般', reading: 'オト', timeSep: true, pronunciation: 'オト' }; continue; }
      // 「いつ来るのか」「早く来るべきだった」「来る前に」：日付などが続かない 来る は クル（来る10日・来るべき時代 は キタル）
      if (t.surface_form === '来る' && t.reading === 'キタル') {
        const dateNext = n && (n.isNumber || n.pos_detail_1 === '数' || /^[0-9０-９一二三四五六七八九十〇]/.test(n.surface_form) || /^(年|月|日|週|春|夏|秋|冬|総選挙|選挙|大会|決戦|本番|べき)$/.test(n.surface_form));
        const bekiNoun = n && n.surface_form === 'べき' && n2 && n2.pos === '名詞';
        // 連体詞の 来る＋名詞（来る選挙・来る穀物価格の下落）は キタル のまま。前・時・人・の などは クル
        const kitaruNoun = t.pos === '連体詞' && n && n.pos === '名詞' && !/^(前|時|とき|タイミング|人|途中|頃|ころ|度|たび|ついで|方|ほう|まで|はず|こと|事|もの|の|ん|予定|気|場所|ところ|所|道|道中|理由|わけ|訳|順番|番|時間|頃合い|客|お客|人たち|人々|子|車|電車|バス|便|手紙|知らせ|連絡|かな|か|よう|様)$/.test(n.surface_form);
        if (!kitaruNoun && !(dateNext && !(n && n.surface_form === 'べき' && !bekiNoun))) tokens[i] = { ...t, pos: '動詞', pos_detail_1: '自立', basic_form: '来る', conjugated_type: 'カ変・来ル', conjugated_form: '基本形', reading: 'クル', pronunciation: 'クル' };
      }
    }
    // 「放送日時」「開催日時」：辞書が 日（ビ）＋時（ジ）と切る 日時 は ニチジ（ひとつの語）
    for (let i = 1; i + 1 < tokens.length; i++) {
      const t = tokens[i], n = tokens[i + 1], p = tokens[i - 1];
      if (t.surface_form === '日' && n.surface_form === '時' && t.pos_detail_1 === '接尾' && n.pos_detail_1 === '接尾' && p.pos === '名詞' && !p.isNumber && p.pos_detail_1 !== '数' && !/^[0-9０-９〇一二三四五六七八九十百]+$/.test(p.surface_form))
        tokens.splice(i, 2, { ...t, surface_form: '日時', basic_form: '日時', pos_detail_1: '一般', pos_detail_2: '*', reading: 'ニチジ', pronunciation: 'ニチジ' });
    }
    // 「1日（水）」：曜日のカッコが続く 1日 に日付の印を付ける（tokenKana で ツイタチ と読む）
    for (let i = 0; i + 3 < tokens.length; i++) {
      if (/^(1|１|一)$/.test(tokens[i].surface_form) && tokens[i + 1].surface_form === '日' && /^[(（]$/.test(tokens[i + 2].surface_form) && /^[日月火水木金土]/.test(tokens[i + 3].surface_form) && !(tokens[i - 1] && /^(月|第|数)$/.test(tokens[i - 1].surface_form))) tokens[i] = { ...tokens[i], dateDay: true };
    }
    // 「三次ならではの」「三次工業団地」：第・数のつかない 三次 に ならでは・工業・地域 などが続くものは広島県の地名 ミヨシ（ひろしま県民だよりの点字）
    for (let i = 0; i + 2 < tokens.length; i++) {
      if (tokens[i].surface_form === '三' && tokens[i + 1].surface_form === '次' && !(tokens[i - 1] && /^(第|約|数|ほぼ)$/.test(tokens[i - 1].surface_form)) &&
        /^(ならでは|工業|市|町|駅|インター|地域|地方|盆地|高校|高等|の街|のまち|ワイナリー|もののけ|鵜飼|運動公園|きんさい|中央|商工|観光)/.test(tokens[i + 2].surface_form + (tokens[i + 3] ? tokens[i + 3].surface_form : ''))) {
        tokens.splice(i, 2, { ...tokens[i], surface_form: '三次', basic_form: '三次', pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '地域', pos_detail_3: '一般', isNumber: false, word_type: 'KNOWN', reading: 'ミヨシ', pronunciation: 'ミヨシ' });
      }
    }
    // 「20歳を迎える」「20歳のつどい」：成人の 20歳 は ハタチ（点字データ ハタチヲ 18：20サイヲ 13、ハタチノ 30：5）
    for (let i = 0; i + 3 < tokens.length; i++) {
      if (/^(20|２０|二十)$/.test(tokens[i].surface_form) && tokens[i + 1].surface_form === '歳' && ((tokens[i + 2].surface_form === 'を' && /^(迎え|むかえ)/.test(tokens[i + 3].surface_form)) || (tokens[i + 2].surface_form === 'の' && /^(つどい|集い|記念|誕生日|祝い|お祝い|成人|節目|式典)/.test(tokens[i + 3].surface_form)))) {
        tokens.splice(i, 2, { ...tokens[i + 1], surface_form: tokens[i].surface_form + '歳', basic_form: '二十歳', pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', pos_detail_3: '*', isNumber: false, word_type: 'KNOWN', reading: 'ハタチ', pronunciation: 'ハタチ' });
      }
    }
    // 「（期限となる）月の１日から」「毎月の1日」：月の のあとの 1日 も日付の ツイタチ（文京区の点字）
    for (let i = 2; i + 1 < tokens.length; i++) {
      if (/^(1|１|一)$/.test(tokens[i].surface_form) && tokens[i + 1].surface_form === '日' && tokens[i - 1].surface_form === 'の' && /^(月|毎月|翌月|来月|今月|前月|当月|同月)$/.test(tokens[i - 2].surface_form) && !(tokens[i + 2] && /^(間|中|当たり|あたり|分)$/.test(tokens[i + 2].surface_form))) tokens[i] = { ...tokens[i], dateDay: true };
    }
    // 「1月下旬」：辞書が 月下＋旬 と切る。数のあとでは 月（ガツ）＋下旬（ゲジュン）（点字データ 1ガツ ゲジュン 36：0）
    for (let i = 1; i + 1 < tokens.length; i++) {
      const t = tokens[i];
      if (t.surface_form === '月下' && tokens[i + 1].surface_form === '旬' && (tokens[i - 1].isNumber || tokens[i - 1].pos_detail_1 === '数' || /^[0-9０-９〇一二三四五六七八九十]+$/.test(tokens[i - 1].surface_form))) {
        tokens.splice(i, 2, { ...t, surface_form: '月', basic_form: '月', pos_detail_1: '接尾', pos_detail_2: '助数詞', reading: 'ガツ', pronunciation: 'ガツ' },
          { ...tokens[i + 1], surface_form: '下旬', basic_form: '下旬', pos: '名詞', pos_detail_1: '副詞可能', reading: 'ゲジュン', pronunciation: 'ゲジュン' });
      }
    }
    // 「数年前妻と」：年・日などのあとの 前妻 は 前（マエ）＋妻（ツマ）
    for (let i = 1; i < tokens.length; i++) {
      if (tokens[i].surface_form === '前妻' && tokens[i - 1].pos_detail_1 === '接尾' && /^(日|年|月|週間|か月|ヶ月|カ月)$/.test(tokens[i - 1].surface_form)) {
        const t = tokens[i];
        tokens.splice(i, 1, { ...t, surface_form: '前', basic_form: '前', pos_detail_1: '副詞可能', reading: 'マエ', pronunciation: 'マエ' },
          { ...t, surface_form: '妻', basic_form: '妻', pos_detail_1: '一般', reading: 'ツマ', pronunciation: 'ツマ', timeSep: true });
      }
    }
    // 「犬猫を飼う前教室」：動詞（終止・連体形）や た のあとの 接頭詞 前 は 名詞 マエ。次の語とは区切る
    for (let i = 1; i < tokens.length - 1; i++) {
      const t = tokens[i], p = tokens[i - 1];
      const nn = tokens[i + 1];
      if (t.surface_form === '前' && t.pos === '接頭詞' && p.pos === '動詞' && p.conjugated_form === '基本形' && nn.pos === '名詞' && !PREFIX_PERSON.test(nn.surface_form) && nn.pos_detail_1 !== '固有名詞') {
        tokens[i] = { ...t, pos: '名詞', pos_detail_1: '副詞可能', reading: 'マエ', pronunciation: 'マエ' };
        tokens[i + 1] = { ...tokens[i + 1], timeSep: true };
      }
      // 「期日前投票」「入学前段階」：サ変の名詞・期日 などのあとの 前 は前の語に付く（キジツゼン トーヒョー、ニューガク マエ ダンカイ）。役職の前（同社前社長）は除く
      if (t.surface_form === '前' && t.pos === '接頭詞' && p.pos === '名詞' && /^[一-鿿々]{2,}$/.test(p.surface_form) && nn.pos === '名詞' && !PREFIX_PERSON.test(nn.surface_form) && nn.pos_detail_1 !== '固有名詞' &&
        (p.pos_detail_1 === 'サ変接続' || /^(期日|紀元|開票日|投票日|締切日|期限|大戦|震災|維新)$/.test(p.surface_form))) {
        tokens[i] = { ...t, pos: '名詞', pos_detail_1: '接尾', pos_detail_2: '一般', reading: 'ゼン', pronunciation: 'ゼン' };
        tokens[i + 1] = { ...nn, timeSep: true };
      }
      // 「京都駅前周辺」：駅＋接頭詞の 前 は 駅前（エキマエ）。次の語とは区切る
      if (t.surface_form === '前' && t.pos === '接頭詞' && p.surface_form === '駅' && tokens[i + 1].pos === '名詞') {
        const rd = (p.reading && p.reading !== '*' ? p.reading : 'エキ') + 'マエ';
        tokens.splice(i - 1, 2, { ...p, surface_form: '駅前', basic_form: '駅前', reading: rd, pronunciation: rd });
        tokens[i] = { ...tokens[i], timeSep: true }; i--; continue;
      }
      // 「〜したい旨説明」：旨（ムネ）のあとのサ変の名詞は区切る
      if (t.surface_form === '旨' && t.pos === '名詞' && p.pos !== '接頭詞' && tokens[i + 1].pos === '名詞' && tokens[i + 1].pos_detail_1 === 'サ変接続') tokens[i + 1] = { ...tokens[i + 1], timeSep: true };
    }
    for (let i = 1; i < tokens.length - 1; i++) {
      const t = tokens[i], p = tokens[i - 1], n = tokens[i + 1];
      if (t.pos !== '名詞' || /^(非自立|数|代名詞)$/.test(t.pos_detail_1) || t.isNumber || t.wd || t.fixKana) continue;
      if (!/^([一-鿿々]{1,2}|[ァ-ヺー]{1,4})$/.test(t.surface_form) || TIME_KEEP.test(t.surface_form)) continue;
      if (!(n.pos === '助詞' && /^(に|を|が|は|で|と|も|へ|の|や|から|まで|より|だけ|しか|でも|には|では|とは)$/.test(n.surface_form))) continue;
      const ps = p.surface_form, p2 = tokens[i - 2], p3 = tokens[i - 3];
      // 時の語・数のあとの 度 頃（一度家に、三時頃家を）・「次の日」・1字の時の語のあとの人（朝母に、夜父が）
      const time = TIME_WORDS.has(ps) || /^[一二三四五六七八九十何数]+度$/.test(ps) || (/^(度|頃|ごろ)$/.test(ps) && p2 && (p2.isNumber || p2.pos === '名詞' && p2.pos_detail_1 === '数' || /^[一二三四五六七八九十何数]+時$/.test(p2.surface_form) || p2.pos_detail_1 === '接尾')) ||
        (ps === '日' && p2 && p2.surface_form === 'の' && p3 && /^(次|翌|前|あくる|明くる)$/.test(p3.surface_form)) ||
        (/^(朝|昼|夜|晩)$/.test(ps) && TIME_PERSON.test(t.surface_form) && !(p2 && /^(の|な)$/.test(p2.surface_form)));
      if (!time) continue;
      const r = tokenize(t.surface_form);
      if (r.length !== 1 || r[0].pos !== '名詞' || /^(接尾|非自立|数)$/.test(r[0].pos_detail_1)) continue;
      const rd = r[0].pronunciation && r[0].pronunciation !== '*' ? r[0].pronunciation : r[0].reading;
      if (!rd || rd === '*') continue;
      tokens[i] = { ...t, pos_detail_1: r[0].pos_detail_1, pos_detail_2: r[0].pos_detail_2, reading: r[0].reading, pronunciation: rd, timeSep: true };
    }
    return tokens;
  }
  // 辞書が知らないひらがなのかたまり（き｜ゅうりとほうれんそうととうふ、とうき｜ょうのびょういん：小さい字から始まる知らない語）は、
  // ひらがなの一覧（hira）の語を点字の仮名（キューリ）に置きかえて、そのひらがなの続きだけを解析し直す。
  // 一覧の語の選び方は、長い語ほどよい（語の字数の2乗の和がいちばん大きい分け方）。3字以上の語だけを使う
  // 「必 要な」「厚 生労働」：PDF の組版で1字の漢字のあとに入ったあき。詰めると辞書の1語（必要・厚生）になるときだけ詰める（表の区切りの「図 慶應義塾」は詰めない）
  // 辞書が姓と名をひとつの語にしている人名（樋口銅牛、郭沫若、三遊亭円朝、桂歌丸）は、姓と名に分ける（ヒグチ ドーギュー、サンユーテイ エンチョー。
  // 国立国会図書館の目録の点字、点字データ リュー ホー 63：0、マサオカ シキ 26：0）。姓は辞書の姓の語で確かめる。
  // 2字の名は中国・朝鮮の1字の姓のときだけ（劉邦 リュー ホー。日蓮・孔子 は分けない）。昔の人名（藤原公任）は contextReading で ノ のあとを区切る
  const CN_SEI = /^[劉李王張陳楊趙黄周呉孫朱胡郭何高林羅鄭梁謝宋唐許韓馮鄧曹彭曾蕭董袁潘蔡蔣余杜葉程魏蘇呂丁任沈姚盧姜崔鍾譚陸汪范金石廖賈夏韋方白鄒孟熊秦邱江尹薛閻段雷侯龍史陶黎賀顧毛郝龔邵銭厳戴莫孔向湯朴洪柳全権申玄卞禹魯荘荀項諸]$/;
  const CN_SEI_READ = { __proto__: null, 金: ['キム', 'キン'], 李: ['リ', 'イ'], 朴: ['パク', 'ボク'], 崔: ['サイ', 'チェ'], 鄭: ['テイ', 'チョン'], 王: ['オー', 'ワン'], 張: ['チョー', 'チャン'], 陳: ['チン', 'チェン'],
    黄: ['コー', 'ファン'], 胡: ['コ'], 洪: ['コー', 'ホン'], 高: ['コー', 'コ'], 韓: ['カン', 'ハン'], 呉: ['ゴ', 'オ'], 康: ['コー', 'カン'], 安: ['アン'], 尹: ['イン', 'ユン'], 姜: ['キョー', 'カン'],
    宋: ['ソー', 'ソン'], 孫: ['ソン'], 劉: ['リュー'], 楊: ['ヨー'], 趙: ['チョー'], 周: ['シュー'], 郭: ['カク'], 許: ['キョ', 'ホ'], 曹: ['ソー'], 蔡: ['サイ'], 魏: ['ギ'], 呂: ['リョ', 'ロ'],
    沈: ['チン', 'シム'], 全: ['ゼン', 'チョン'], 権: ['ケン', 'クォン'], 申: ['シン'], 徐: ['ジョ', 'ソ'], 孔: ['コー'], 毛: ['モー'], 江: ['コー'], 汪: ['オー'], 鄧: ['トー'], 蔣: ['ショー'], 葉: ['ヨー'] };
  // 昔の人名の名（点字データで「藤原ノ 名」のように 氏ノ のあとに書かれることの多い 名 の読み。IPADIC の名の読みから選んだもの）
  const CLASSIC_MEI = new Set('アキミチ アキミツ アリツネ イエナリ カネタ キミマサ キミヨシ キヨタカ キヨモリ クニカ コレチカ コレトキ コレマサ コレヨシ サダアキ サダイエ サダナガ シゲアキ シゲモリ シゲヨシ スケナリ スケマサ タカスケ タダアキ タダキヨ タダザネ タダツネ タダノリ タダヒラ タダマサ タダミチ タダモリ タダヨシ タダヨリ タメトモ チカタダ チカモト ツネタカ ツネトモ ツネナガ ツネハル ツネマサ トキムネ トシミチ ナオカタ ナガヨシ ナリヒラ ノブタダ ノブナリ ノブミチ ノリカネ ノリミチ ヒサノリ ヒロツグ ヒロナリ マサカド マサスケ マサヒラ マサユキ マヒト ミチザネ ミチナガ ミチノリ ミツトシ ミツナリ ミツマサ ミツヨシ ムネタダ モトスケ ユキナリ ユキノブ ヨシカ ヨシカネ ヨシチカ ヨシツグ ヨシツネ ヨシト ヨシトモ ヨシノリ ヨシブミ ヨシマサ ヨシムネ ヨリチカ ヨリトモ ヨリノブ ヨリマサ ヨリミチ ヨリミツ'.split(' '));
  const FULLNAME_SPLIT = new Map();
  // 「正三君も」：辞書が 正（接頭詞）＋三（数）＋君 に分けた、数の字を含む名前を1語の人名に戻す（セイ3キミ にしない）
  function joinNumeralNames(tokens, tokenize) {
    if (!tokenize) return tokens;
    for (let k = 0; k + 2 < tokens.length; k++) {
      const a = tokens[k], b = tokens[k + 1], c = tokens[k + 2];
      if (/^[一-鿿]$/.test(a.surface_form) && !/^[一二三四五六七八九十百千万第約計全各毎]$/.test(a.surface_form) && /^[一二三四五六七八九十]$/.test(b.surface_form) && b.pos_detail_1 === '数' && /^(君|さん|くん|ちゃん|氏|様|さま|殿)$/.test(c.surface_form)) {
        let t2 = null; try { t2 = tokenize(a.surface_form + b.surface_form); } catch (e) { t2 = null; }
        if (t2 && t2.length === 1 && t2[0].pos_detail_2 === '人名') tokens = [...tokens.slice(0, k), { ...t2[0], word_position: a.word_position }, ...tokens.slice(k + 2)];
      }
    }
    return tokens;
  }
  function splitFullNames(tokens, tokenize) {
    if (typeof tokenize !== 'function') return tokens;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i], s = t.surface_form, pron = t.pronunciation, rd = t.reading;
      if (t.pos_detail_2 !== '人名' || t.pos_detail_3 !== '一般' || t.word_type !== 'KNOWN' || !/^[一-鿿々]{2,}$/.test(s) || !pron || pron === '*' || !rd || rd === '*') continue;
      let r = FULLNAME_SPLIT.get(s);
      if (r === undefined) {
        r = null;
        for (let k = s.length - 1; k >= 1 && !r; k--) {
          const pre = s.slice(0, k), rest = s.slice(k);
          if (s.length === 2 && !(CN_SEI.test(pre) && !/^[子氏公帝王后]$/.test(rest))) continue;
          // 長屋王 ナガヤオー、順徳院、厩戸皇子：王・院・皇子 などは分けない
          if (/^(院|門院|王|女王|皇子|皇女|上皇|法皇|宮|姫|命|尊|丸)$/.test(rest)) continue;
          let P, RD;
          if (/亭$/.test(pre) && k >= 2) {
            const j = pron.indexOf('テイ', 1), jr = rd.indexOf('テイ', 1);
            if (j < 0 || jr < 0) continue;
            P = pron.slice(0, j + 2); RD = rd.slice(0, jr + 2);
          } else {
            const a = tokenize(pre);
            if (a.length === 1 && ((a[0].pos_detail_2 === '人名' && a[0].pos_detail_3 === '姓') || (a[0].pos_detail_2 === '地域' && k >= 2))) { P = a[0].pronunciation; RD = a[0].reading; }
            else if (k === 1 && s.length === 3 && CN_SEI_READ[pre]) {
              // 金洪仁 キン コージン：辞書が姓と知らない 中国・朝鮮の1字の姓は、よくある読みで確かめる
              P = CN_SEI_READ[pre].find(x => pron.startsWith(x) && pron.length - x.length >= 2);
              RD = P && [P.replace(/ー/g, 'ウ'), P.replace(/ー/g, 'オ'), P].find(x => rd.startsWith(x));
              if (!P || !RD) continue;
            } else continue;
          }
          if (!P || !RD || !pron.startsWith(P) || pron.length <= P.length || !rd.startsWith(RD) || rd.length <= RD.length) continue;
          // 氏のあとの ノ（蘇我馬子 ソガノ ウマコ、平清盛）は分けない
          if (/ノ/.test(pron.slice(P.length)) && !/[之乃野]/.test(rest)) break;
          r = [{ ...t, surface_form: pre, basic_form: pre, pos_detail_3: '姓', reading: RD, pronunciation: P },
            { ...t, surface_form: rest, basic_form: rest, pos_detail_3: '名', reading: rd.slice(RD.length), pronunciation: pron.slice(P.length) }];
        }
        FULLNAME_SPLIT.set(s, r);
      }
      if (r) { tokens.splice(i, 1, { ...t, ...r[0] }, { ...t, ...r[1] }); i++; }
    }
    return tokens;
  }
  function joinSpacedKanji(tokens, tokenize) {
    if (typeof tokenize !== 'function') return tokens;
    for (let i = 1; i + 1 < tokens.length; i++) {
      const a = tokens[i - 1], sp = tokens[i], b = tokens[i + 1], a0 = tokens[i - 2];
      if (!(/^[ 　]$/.test(sp.surface_form) && /^[一-鿿]$/.test(a.surface_form) && /^[一-鿿]/.test(b.surface_form))) continue; // 「電　話」の全角のあきも
      if (a0 && /[一-鿿々0-9０-９A-Za-z]$/.test(a0.surface_form)) continue;
      if (/[章条節項号編款目回年月日部]/.test(a.surface_form)) continue;
      const r = tokenize(a.surface_form + b.surface_form);
      if (!r.length || r[0].word_type !== 'KNOWN' || r[0].surface_form.length < 2 || r[0].pos !== a.pos && r[0].pos !== '名詞' && r[0].pos !== '動詞' || r[0].pos_detail_1 === '固有名詞' || r[0].pos_detail_1 === '数') continue;
      // 詰めた語が あとの語をまたぐときだけ（必＋要な → 必要＋な）
      if (r.reduce((q, t) => q + t.surface_form.length, 0) !== a.surface_form.length + b.surface_form.length) continue;
      tokens.splice(i - 1, 3, ...r); i += r.length - 2;
    }
    return tokens;
  }
  // 「ぜいぜい言いながら」「がしがし仕事して」「もふもふ感」：同じ2字をくり返す擬態語を、辞書が助詞などに切ったときは1語（副詞）にする
  // （まだ｜まだ・いる｜いる のように同じ語を2つ並べたものはそのまま）。擬態語のあとにはみ出したかけら（ぜい言 の 言）は読み直す
  function fixRedup(tokens, tokenize) {
    if (typeof tokenize !== 'function') return tokens;
    const out = [];
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i], sf = t.surface_form || '';
      if (!/^[ぁ-ゖ]/.test(sf) || t.pos === '記号') { out.push(t); continue; }
      let str = '', j = i, ends = [];
      while (j < tokens.length && str.length < 4) { str += tokens[j].surface_form || ''; ends.push(str.length); j++; }
      const m = /^([ぁ-ゖ]{2})\1/.exec(str);
      if (!m || m[1][0] === m[1][1]) { out.push(t); continue; } // はははは（笑い声）は mergeLaughter にまかせる
      const W = m[0];
      if (ends[0] >= 4) { out.push(t); continue; } // 辞書の1語がくり返しをまるごと含む（とんとん拍子 トントンビョーシ）
      const pv = out[out.length - 1];
      // 前が ひらがな で終わる語（書い｜て｜い｜て）や、きれいに2語に分かれたもの（まだ｜まだ）はそのまま
      const aligned = ends.includes(2) && ends.includes(4) && ends.indexOf(2) === 0;
      // 前は 文の頭・句読点・格助詞（が・は・を などのあと）だけ（「していないなど」の て のあと、「内容のものも」の名詞のあとは除く）
      const atStart = !pv || pv.pos === '記号' || /^[ 　]+$/.test(pv.surface_form || '') || (pv.pos === '助詞' && /^(格助詞|係助詞|副助詞)$/.test(pv.pos_detail_1) && pv.pos_detail_2 !== '連語') || pv.pos === '副詞';
      // あとに語が続くとき（がしがし仕事・もふもふ感・ぜいぜい言い）だけ。「じっじっ」だけの行（鳥の声）は分けたまま
      const kEnd = ends.indexOf(4), after = kEnd >= 0 ? tokens[i + kEnd + 1] : tokens[j - 1];
      if (kEnd >= 0 && (!after || after.pos === '記号' || /^[ 　]+$/.test(after.surface_form || ''))) { out.push(t); continue; }
      const bad = !ends.includes(4) || (!aligned && (t.pos === '助詞' || t.pos === '助動詞' || (t.surface_form.length === 1 && t.pos !== '名詞')));
      if (!atStart || !bad || (pv && /[ぁ-ゖ]$/.test(pv.surface_form || '') && pv.pos !== '助詞' && pv.pos !== '副詞')) { out.push(t); continue; }
      // 最初の語が名詞・動詞のまともな語（まだ・いる）で、2字めで切れているならそのまま。前半と後半が同じ並びの語（い｜た｜い｜た）もそのまま
      if (aligned && /^(名詞|動詞|形容詞|副詞|感動詞|連体詞)$/.test(t.pos) && t.word_type === 'KNOWN') { out.push(t); continue; }
      if (ends.includes(2) && ends.includes(4) && /^(名詞|動詞|形容詞|副詞|感動詞|連体詞)$/.test(t.pos)) {
        const k2 = ends.indexOf(2), h1 = tokens.slice(i, i + k2 + 1).map(x => x.surface_form + x.pos).join('|'), h2 = tokens.slice(i + k2 + 1, i + ends.indexOf(4) + 1).map(x => x.surface_form + x.pos).join('|');
        if (h1 === h2) { out.push(t); continue; }
      }
      const k4 = ends.indexOf(4);
      const rd = toKatakana(W);
      out.push({ ...t, surface_form: W, basic_form: W, pos: '副詞', pos_detail_1: '一般', pos_detail_2: '*', pos_detail_3: '*', conjugated_type: '*', conjugated_form: '*', reading: rd, pronunciation: rd, word_type: 'KNOWN', redup: true });
      if (k4 >= 0) { i = i + k4; continue; }
      // 擬態語のあとのかけら＋句読点までの語を読み直す
      let rest = str.slice(4), e = j;
      while (e < tokens.length && tokens[e].pos !== '記号' && !/[ 　]/.test(tokens[e].surface_form || '')) { rest += tokens[e].surface_form; e++; }
      let rt; try { rt = tokenize(rest); } catch (er) { rt = null; }
      if (!rt || !rt.length) { out.pop(); out.push(t); continue; }
      out.push(...rt);
      i = e - 1;
    }
    return out;
  }
  // ひらがなの文（昔話・絵本）のかけらを分け直すときに使う、2字のよく出る名詞（おばあさんは｜かわへ｜せんたくに）
  const KANA2_NOUN = new Set(['かわ', 'やま', 'うみ', 'そら', 'いえ', 'みち', 'はな', 'とり', 'いぬ', 'ねこ', 'くさ', 'もり', 'いけ', 'ふね', 'くも', 'ほし', 'つき', 'あめ', 'ゆき', 'かぜ', 'かお', 'みみ', 'くち', 'あし', 'むら', 'まち', 'いし', 'すな', 'なみ', 'しま', 'たに', 'おか', 'はし', 'にわ', 'へや', 'まど', 'もも', 'くり', 'かき', 'さる', 'かに', 'うし', 'うま', 'しか', 'くま']);
  function fixHiraBlobs(tokens, tokenize) {
    const H = SPACING && SPACING.hira;
    if (!H || typeof tokenize !== 'function') return tokens;
    const isH = t => /^[ぁ-ゖー]+$/.test(t.surface_form || '');
    // 句の頭（文の頭・読点や開きかっこのあと・大きな などのあと）。ここに助詞・助動詞・非自立の名詞が来るのはおかしい
    const phraseStart = pv => !pv || (pv.pos === '記号' && !/^[」』）)〕］】”〉》々〃ゝゞヽヾ…‥―]+$/.test(pv.surface_form)) || pv.pos === 'フィラー' || // …のなかで の の は助詞
      (pv.pos === '連体詞' && !/^(この|その|あの|どの|こんな|そんな|あんな|どんな|こういう|そういう|ああいう|どういう|こうした|そうした|ああした|同じ|おなじ)$/.test(pv.surface_form)); // 同じでしょう、組々へ
    // 辞書がおかしく切ったかけらの字数（知らない語・小さい字で始まる語・1字の名詞や形容詞・ありえない1字の動詞・名詞の前でない接頭詞・
    // 数のない助数詞・を や「がある」の前の動詞・句の頭の助詞など）。置きかえた語（カタカナ）はかけらにしない
    const junkOf = (toks, pv, after) => {
      let j = 0;
      for (let k = 0; k < toks.length; k++) {
        const t = toks[k], sf = t.surface_form, prev = k ? toks[k - 1] : pv, nx = toks[k + 1] || after, nx2 = toks[k + 2];
        if (!/^[ぁ-ゖー]+$/.test(sf) || t.hiraLex) continue;
        const bad = (t.word_type === 'UNKNOWN' && sf.length >= 2) || /^[ゃゅょぁぃぅぇぉゎ]/.test(sf) ||
          (sf.length === 1 && ((t.pos === '名詞' && !/^(非自立|接尾|代名詞|数)$/.test(t.pos_detail_1)) || t.pos === '形容詞' || (t.pos === '動詞' && !/^[しさせすいきこくみえねでにへひ]$/.test(sf) && !(t.pos_detail_1 === '接尾' && prev && /^(動詞|助動詞)$/.test(prev.pos))))) ||
          (t.pos === '接頭詞' && ((sf.length === 1 && !/^[おご]$/.test(sf)) || !nx || nx.pos !== '名詞')) ||
          (t.pos === '名詞' && t.pos_detail_2 === '助数詞' && !(prev && (prev.isNumber || prev.pos_detail_1 === '数'))) ||
          (t.pos === '動詞' && t.pos_detail_1 === '自立' && nx && ((nx.surface_form === 'を' && !(sf.length >= 3 && /^連用/.test(t.conjugated_form || ''))) || (nx.surface_form === 'が' && nx2 && /^(ある|あり|あっ|ない|なかっ|いる|でき)|^い$/.test(nx2.surface_form)))) ||
          (t.pos === '動詞' && nx && nx.pos === '名詞' && /^(さま|さん|くん|ちゃん)$/.test(nx.surface_form)) ||
          // 未然形の動詞のすぐあとに自立の動詞（かわ｜へせん｜たくに）、体言接続特殊の動詞（へせん）はかけら
          (t.pos === '動詞' && t.pos_detail_1 === '自立' && /^未然/.test(t.conjugated_form || '') && nx && nx.pos === '動詞' && /^(自立|非自立)$/.test(nx.pos_detail_1) && /^[ぁ-ゖー]+$/.test(nx.surface_form || '')) ||
          (t.pos === '動詞' && t.pos_detail_1 === '自立' && /^体言接続特殊/.test(t.conjugated_form || '') && /^[ぁ-ゖー]{2,}$/.test(sf) && !(nx && nx.pos === '名詞') && !(prev && prev.pos === '動詞')) ||
          // 終助詞の わ のすぐあとの格助詞（か｜わ｜へ｜せんたく の かわ＝川）はかけら
          (t.pos === '助詞' && ((sf === 'わ' && nx && nx.pos === '助詞' && /^[へでにをがのと]$/.test(nx.surface_form)) || (sf === 'か' && nx && nx.pos === '助詞' && nx.surface_form === 'わ'))) ||
          // 名詞のあとの、助詞の字で始まるひらがなの地名・人名（おじいさん｜はやま｜へ の はやま）は は＋やま
          (t.pos === '名詞' && t.pos_detail_1 === '固有名詞' && sf.length >= 3 && /^[はがをにでともへ]/.test(sf) && prev && prev.pos === '名詞' && /[ぁ-ゖァ-ヺー一-鿿]$/.test(prev.surface_form || '')) ||
          // 非自立の動詞の で（かわ｜で｜せん｜たく）はかけら
          (t.pos === '動詞' && sf === 'で' && t.pos_detail_1 === '非自立') ||
          (sf === 'ん' && t.pos === '名詞' && prev && prev.pos === '名詞' && !/^(な|の)$/.test(prev.surface_form)) ||
          (t.pos === '助動詞' && nx && nx.pos === '助詞' && nx.pos_detail_1 === '格助詞' && ((sf === 'だ' && /^(を|が)$/.test(nx.surface_form)) || (sf === 'た' && nx.surface_form === 'を'))) || // やっと｜から｜だ｜を（からだ を）。いたが の が は接続助詞
          (t.pos === '感動詞' && k > 0 && sf.length <= 3 && !/^(おい|ああ|ええ|まあ|はい|いや|いいえ|うん|ほら|ねえ|さあ|あれ|おや|あら|へえ|ほう|やあ|よし|おお|うわ|わあ|えっ|あっ|そう|どう|こう|ね|な|よ|さ)$/.test(sf)) || (t.pos_detail_1 === '終助詞' && nx && /^(の|を|が|に)$/.test(nx.surface_form)) ||
          (k === 0 && (phraseStart(pv) || (pv && /^[…‥]+$/.test(pv.surface_form) && !/^(の|を|が|に|は|と|も|で|へ|や|か|から|まで|より)$/.test(sf))) && !(t.pos === '助詞' && sf.length >= 3) && (/^(助詞|助動詞)$/.test(t.pos) || (t.pos === '名詞' && /^(非自立|接尾)$/.test(t.pos_detail_1))));
        if (bad) j += sf.length;
      }
      return j;
    };
    // 助詞の字で始まり、残りがよく使う1語になる語（の｜うち、と｜うら）は、助詞＋語 と見る
    const one = new Map();
    const isWord = w => {
      if (!one.has(w)) { const r = tokenize(w); one.set(w, r.length === 1 && r[0].word_type !== 'UNKNOWN' && r[0].pos_detail_1 !== '固有名詞' && /^(名詞|動詞|形容詞)$/.test(r[0].pos)); }
      return one.get(w);
    };
    const out = [];
    for (let i = 0; i < tokens.length;) {
      if (!isH(tokens[i])) { out.push(tokens[i]); i++; continue; }
      let j = i;
      while (j < tokens.length && isH(tokens[j])) j++;
      // 名詞のすぐあとの1字の助詞（おばあさん｜は｜かわへ…）は、かけらを分け直す並びに入れない（は＋かわ を はか＋わ にしない）
      // （助詞のあとが、昔話によく出る2字の名詞＋助詞の字のときだけ：としょかん・ももちゃん の と・も は助詞でない）
      if (j - i > 1 && tokens[i].pos === '助詞' && /^[はがを]$/.test(tokens[i].surface_form) && tokens[i - 1] && tokens[i - 1].pos === '名詞') {
        const rest = tokens.slice(i + 1, j).map(t => t.surface_form).join('');
        if (KANA2_NOUN.has(rest.slice(0, 2)) && /^[へでにをがのとはもや]/.test(rest.slice(2, 3))) { out.push(tokens[i]); i++; continue; }
      }
      const run = tokens.slice(i, j), pv = tokens[i - 1], after = tokens[j];
      i = j;
      let origJunk = junkOf(run, pv, after);
      const s = run.map(t => t.surface_form).join(''), n = s.length;
      // 家族の呼び名（おとうさま・おかあさま…）の途中で切れていれば、その語で分けて、あいだを別々に解析する（おと｜うさ｜まお｜か｜あ｜さま → おとうさま｜おかあさま）
      if (/お(?:とう|かあ|にい|ねえ|じい|ばあ)さま/.test(s)) {
        const cut = new Set(); { let q = 0; for (const t of run) { q += t.surface_form.length; cut.add(q); } }
        const KIN = /お(?:とう|かあ|にい|ねえ|じい|ばあ)さま/g;
        if ([...s.matchAll(KIN)].some(m => { for (let q = m.index + 1; q < m.index + m[0].length; q++) if (cut.has(q)) return true; return false; })) {
          const nt = []; let q = 0;
          // 呼び名のあとのかけらは、名詞のあとの形で解析する（おばあさま｜はいいました を はい｜いい にしない）
          const tokAfter = x => { if (!q) return tokenize(x); const r = tokenize('人' + x); return r.length && r[0].surface_form === '人' ? r.slice(1) : tokenize(x); };
          for (const m of s.matchAll(KIN)) {
            if (m.index > q) nt.push(...tokAfter(s.slice(q, m.index)));
            const r = SPACING.hira[m[0]] || toKatakana(m[0]);
            nt.push({ ...run[0], surface_form: m[0], basic_form: m[0], pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', pos_detail_3: '*', conjugated_type: '*', conjugated_form: '*', reading: r, pronunciation: r, word_type: 'KNOWN', hiraLex: true });
            q = m.index + m[0].length;
          }
          if (q < n) nt.push(...tokAfter(s.slice(q)));
          out.push(...nt); continue;
        }
      }
      if (!origJunk) { out.push(...run); continue; }
      // 「むりをしないほうがいい」：辞書が頭の知らない語（むり）ごと1語にしたもの。頭の語＋助詞で始まるふつうの並び に分けられれば分ける
      if (run[0].word_type === 'UNKNOWN' && run[0].surface_form.length >= 4) {
        let pre = null;
        for (let k = 2; k <= Math.min(4, run[0].surface_form.length - 2) && !pre; k++) {
          const A = s.slice(0, k), B = s.slice(k);
          if (!/^[をがにはでともへのや]/.test(B)) continue;
          const tb = tokenize(B);
          if (!tb.length || tb.some(t => t.word_type === 'UNKNOWN')) continue;
          const ra = H[A] || toKatakana(A);
          const cand = [{ ...run[0], surface_form: A, basic_form: A, pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', reading: ra, pronunciation: ra, word_type: 'KNOWN', hiraLex: true }, ...tb];
          if (junkOf(cand, pv, after) === 0) pre = cand;
        }
        if (pre) { out.push(...pre); continue; }
      }
      // もとの解析で助詞・助動詞などだった並び（し｜まし｜た の まし＋た）を、ちょうどおおう語には置きかえない
      const fwTok = t => /^(助詞|助動詞)$/.test(t.pos) || (t.pos === '動詞' && t.pos_detail_1 === '非自立') || (t.pos === '名詞' && /^(非自立|接尾)$/.test(t.pos_detail_1));
      const bounds = []; { let q = 0; run.forEach((t, k) => { const jk = junkOf([t], k ? run[k - 1] : pv, run[k + 1] || after) > 0; bounds.push({ st: q, en: q + t.surface_form.length, fw: fwTok(t) && !jk, junk: jk, noun: t.pos === '名詞' && !fwTok(t) }); q += t.surface_form.length; }); }
      // 置きかえる語は、かけらの語に重なるものだけ（なりましょう の しょう、いたすがいい の すがい にしない）。かけらでない語の途中では切らない
      const anyJunk = bounds.some(b => b.junk);
      // 名詞の途中で切るのはよい（にんぎょう：に｜ん｜ぎょうが、くうき：く｜うきは）。動詞・形容詞・助詞などの途中では切らない（おそろしい｜たくらみ）
      const localOK = (p0, p1) => { if (!anyJunk) return true; const ov = bounds.filter(b => b.en > p0 && b.st < p1); return ov.some(b => b.junk) && ov.every(b => b.junk || b.noun || (b.st >= p0 && b.en <= p1)); };
      const funcSpan = (p0, p1) => { const ov = bounds.filter(b => b.en > p0 && b.st < p1); return ov.length && ov[0].st === p0 && ov[ov.length - 1].en === p1 && ov.every(b => b.fw); };
      const ban = new Set();
      let best = null;
      for (let iter = 0; iter < 6; iter++) {
        // 長い語ほどよい分け方（語の字数の2乗の和がいちばん大きい分け方）を選ぶ。3字以上の語だけ
        const dp = new Array(n + 1).fill(-1), back = new Array(n + 1).fill(null);
        dp[0] = 0;
        for (let p = 0; p < n; p++) {
          if (dp[p] < 0) continue;
          if (dp[p] > dp[p + 1]) { dp[p + 1] = dp[p]; back[p + 1] = { from: p, w: null }; }
          for (let L = 2; L <= 12 && p + L <= n; L++) {
            const w = s.slice(p, p + L);
            // 2字の語は、昔話や絵本によく出る名詞（かわ・やま・うみ…）で、助詞の字にはさまれたものだけ（べんきょうしました の しま にしない）
            if (L === 2 && (!KANA2_NOUN.has(w) || !(p + L < n && /[へでにをがのとはもや]/.test(s[p + L])) || !(p === 0 || /[へでにをがのとはもや]/.test(s[p - 1])))) continue;
            if (!(H[w] || L === 2) || ban.has(p + ':' + L) || funcSpan(p, p + L) || !localOK(p, p + L)) continue;
            if (/^[のをがにとではもへやか]/.test(w) && !(p === 0 && phraseStart(pv)) && isWord(w.slice(1))) continue;
            if (p > 0 && /^(そう|よう|ろう)/.test(w) && !/[のをがにとではもへや]/.test(s[p - 1])) continue; // 〜そうだ・〜ようす・〜たろう
            // 促音のあと・小さい字や長音の前では語を分けない（といっ｜たような を 多様 にしない、また｜たき にしない）
            if ((p > 0 && s[p - 1] === 'っ') || /^[ゃゅょぁぃぅぇぉゎっー]/.test(w) || (p + L < n && /^[ゃゅょぁぃぅぇぉゎー]/.test(s[p + L]))) continue;
            const sc = dp[p] + L * L;
            if (sc > dp[p + L]) { dp[p + L] = sc; back[p + L] = { from: p, w: H[w] || toKatakana(w) }; }
          }
        }
        const segs = [];
        for (let p = n; p > 0;) { const b = back[p]; segs.unshift({ st: b.from, en: p, w: b.w }); p = b.from; }
        const words = segs.filter(x => x.w);
        if (!words.length) break;
        let txt = '';
        for (const x of segs) txt += x.w || s.slice(x.st, x.en);
        const nt = tokenize(txt);
        // 置きかえた語の位置にぴったり合う語は、ひらがなの語（読みは一覧の形）に戻す。2語以上がひとつになったら分ける
        const cand = [], spans = [];
        let pos = 0;
        let cover = null; // 辞書が2語以上に分けた置きかえ語（アリ｜サマ）は1語にまとめる
        for (const t of nt) {
          const st = pos, en = pos + t.surface_form.length;
          pos = en;
          if (cover) { if (en === cover.en) { cand.push({ ...cover.t, surface_form: s.slice(cover.st, cover.en), basic_form: s.slice(cover.st, cover.en), pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', reading: cover.w, pronunciation: cover.w, word_type: 'KNOWN', hiraLex: true }); spans.push({ st: cover.st, en: cover.en }); cover = null; } continue; }
          const wx = words.find(x => x.st === st && x.en > en);
          if (wx && nt.length) { let q = en, ok = false; for (const u of nt.slice(nt.indexOf(t) + 1)) { q += u.surface_form.length; if (q === wx.en) { ok = true; break; } if (q > wx.en) break; } if (ok) { cover = { ...wx, t }; continue; } }
          const inside = words.filter(x => x.st >= st && x.en <= en);
          if (inside.length && inside[0].st === st && inside[inside.length - 1].en === en && inside.every((x, k) => k === 0 || inside[k - 1].en === x.st)) {
            for (const x of inside) { cand.push({ ...t, surface_form: s.slice(x.st, x.en), basic_form: s.slice(x.st, x.en), pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', reading: x.w, pronunciation: x.w, word_type: 'KNOWN', hiraLex: true }); spans.push({ st: x.st, en: x.en }); }
            continue;
          }
          // もとの解析と同じ位置・同じ字の語は、もとの語（品詞）を使う（自分｜が の が を、分け直した文の頭の接続詞にしない）
          const keep = st === 0 && run[0] && run[0].surface_form.length === en && /^(助詞|助動詞)$/.test(run[0].pos) && t.pos !== run[0].pos;
          cand.push(keep ? run[0] : { ...t, surface_form: s.slice(st, en) }); spans.push({ st, en });
        }
        const junk = junkOf(cand, pv, after);
        // 置きかえた語を元のひらがなに戻すと、助詞・助動詞などの並びになる語（ベンキョーし｜ました）は置きかえない
        const funcW = words.filter(x => {
          let t2 = '';
          for (const y of segs) t2 += (y.w && y !== x) ? y.w : s.slice(y.st, y.en);
          let q = 0; const ov = [];
          for (const t of tokenize(t2)) { const st = q; q += t.surface_form.length; if (q > x.st && st < x.en) ov.push({ t, st, en: q }); }
          return ov.length && ov[0].st === x.st && ov[ov.length - 1].en === x.en && ov.every(o => fwTok(o.t)) && !bounds.some(b => b.junk && b.en > x.st && b.st < x.en && !(b.st === 0 && phraseStart(pv))); // かけらを含むとき（から｜だ｜を の だ）は置きかえてよい。句の頭のかけら（行の頭の じていない）は除く
        });
        if (funcW.length) { for (const x of funcW) ban.add(x.st + ':' + (x.en - x.st)); continue; }
        if (!best || junk < best.junk) best = { toks: cand, junk };
        if (!junk) break;
        // 置きかえた語のとなりにかけらがあれば、その語をやめてやり直す
        const junkPos = [];
        cand.forEach((t, k) => { if (!t.hiraLex && junkOf([t], k ? cand[k - 1] : pv, cand[k + 1] || after)) junkPos.push(spans[k]); });
        const near = words.filter(x => junkPos.some(q => x.en === q.st || x.st === q.en));
        if (!near.length) break;
        for (const x of near) ban.add(x.st + ':' + (x.en - x.st));
      }
      out.push(...(best && best.junk < origJunk ? best.toks : run));
    }
    return out;
  }
  // ひらがなで書かれた漢語など（じぎょう・とうふ・きゅうり）：辞書が細かく切ったり、長音のない読みを付けたりする語を、
  // 点字図書の書き方（ジギョー・トーフ・キューリ）の1語にする（js/spacing-data.js の hira）
  function applyHiraLex(tokens) {
    const H = SPACING && SPACING.hira;
    if (!H || !tokens.length) return tokens;
    const out = [];
    for (let i = 0; i < tokens.length;) {
      const ends = [];
      let s = '';
      for (let j = i; j < tokens.length && j < i + 6; j++) {
        const sf = tokens[j].surface_form || '';
        if (!/^[ぁ-ゖー]+$/.test(sf)) break;
        s += sf;
        if (s.length > 12) break;
        if (H[s]) ends.push([j, s]);
      }
      // 長い語から順に、まとめてよいかを見る
      let done = false;
      for (let e = ends.length - 1; e >= 0 && !done; e--) {
      const [best, bestS] = ends[e];
      const span = tokens.slice(i, best + 1), W = H[bestS];
      let ok;
      if (span.length === 1) {
        // 1語のときは読みだけを直す（品詞はそのまま）
        const t = span[0], pr = t.pronunciation && t.pronunciation !== '*' ? t.pronunciation : (t.reading || '');
        if (/^(名詞|副詞|連体詞|感動詞|接続詞)$/.test(t.pos) && pr !== W) { out.push({ ...t, reading: W, pronunciation: W, hiraLex: true }); i++; done = true; continue; }
        ok = false;
      } else if (span[0].pos === '助詞') {
        // 助詞で始まる形（ひまわり｜のよう）は、語のあとならまとめない。文の頭・記号のあと（が｜いとう）や、
        // 小さい字で始まるかけら（に｜ゅうしょ）・知らない語を含むときはまとめる
        const pv = out[out.length - 1], rest = span.slice(1);
        const common = rest.length === 1 && rest[0].word_type !== 'UNKNOWN' && rest[0].pos_detail_1 !== '固有名詞' && /^(名詞|動詞|形容詞)$/.test(rest[0].pos);
        ok = bestS.length >= 3 && !common && (!pv || pv.pos === '記号' || /^[\s　]+$/.test(pv.surface_form || '') || span.some(t => /^[ゃゅょっぁぃぅぇぉゎー]/.test(t.surface_form) || t.word_type === 'UNKNOWN'));
      } else if (span[0].pos === '動詞' && span[0].pos_detail_1 === '接尾' && out.length && /^(動詞|助動詞)$/.test(out[out.length - 1].pos)) {
        // 「認知さ｜せ｜たい」：動詞のあとの せ・させ・れ・られ（使役・受け身）は語の一部。ひらがなの語（せたい＝世帯）にまとめない
        ok = false;
      } else {
        // 辞書が切った形がおかしいとき（感動詞・フィラーのかけら、知らない語、動詞の接尾、動詞＋名詞、1字の名詞、よう｜す の1字の動詞）か、
        // 4字以上で、間に助詞・助動詞をはさまない形（とう｜きょう、こう｜どう）をまとめる
        // 動詞のあとの せ・れ（見あわ｜せ｜て、いわ｜れ）は語の一部なので、かけらと見ない。よく使う副詞どうし（もう｜そう）はまとめない
        const pvo = out[out.length - 1];
        ok = bestS.length >= 3 && !(span.length === 2 && span.every(t => t.pos === '副詞' && t.word_type !== 'UNKNOWN') && /^(もう|まだ|また|すぐ|よく|ずっと|もっと|とても|ちょっと|そう|こう|ああ|どう|さっそく|やはり|やっぱり)$/.test(span[0].surface_form)) &&
          ((bestS.length >= 4 && span.length >= 3 && span[0].pos === 'フィラー') || span.some((t, k) => (k > 0 && /^(感動詞|フィラー)$/.test(t.pos)) || t.word_type === 'UNKNOWN' || (t.pos === '動詞' && t.pos_detail_1 === '接尾' && !(k > 0 ? /^(動詞|助動詞)$/.test(span[k - 1].pos) : !!(pvo && /^(動詞|助動詞)$/.test(pvo.pos))))) ||
          span.some((t, k) => t.pos === '動詞' && span[k + 1] && span[k + 1].pos === '名詞' && !/^(非自立|接尾)$/.test(span[k + 1].pos_detail_1)) ||
          span.some(t => t.pos === '名詞' && t.surface_form.length === 1 && t.pos_detail_1 === '一般') ||
          span.some((t, k) => k > 0 && t.pos === '動詞' && /^[うくぐすつぬぶむゆる]$/.test(t.surface_form)) ||
          (bestS.length >= 4 && span.every(t => !/^(助詞|助動詞|動詞|連体詞|接続詞)$/.test(t.pos) && !/^(非自立|接尾)$/.test(t.pos_detail_1))));
      }
      // 漢字・カタカナ・記号にはさまれたひらがなの並びが、まるごと表の語（福祉くせものキーワード、盲界ことはじめ、元ひめゆり学徒）なら、まとめる
      // 「健康のとびら」：の のあとの と＋びら は とびら（の｜と｜びら と切らない）
      if (!ok && span.length >= 2) {
        const hiraOnly = x => !!x && /^[ぁ-ゖー]+$/.test(x.surface_form || '');
        const pvx = out[out.length - 1], nxx = tokens[best + 1];
        // （名詞で始まり、動詞・助動詞・形容詞をふくまない並びだけ：どう｜した、し｜ながら、そう｜だ｜し はまとめない）
        // （辞書が あ（フィラー）＋おぞ＋ら と切った あおぞら のように、フィラー・感動詞のかけらで始まる並びもまとめる）
        if (bestS.length >= 4 && !hiraOnly(pvx) && !hiraOnly(nxx) && ((/^(名詞|接頭詞)$/.test(span[0].pos) && !span.some(t => /^(動詞|助動詞|形容詞)$/.test(t.pos))) || /^(フィラー|感動詞)$/.test(span[0].pos))) ok = true;
        else if (pvx && pvx.surface_form === 'の' && span[0].surface_form === 'と' && span[0].pos_detail_1 === '並立助詞' && bestS.length >= 3 && !hiraOnly(nxx) && span.slice(1).every(t => t.pos === '名詞')) ok = true;
      }
      if (!ok) continue;
      out.push({ ...span[0], surface_form: bestS, basic_form: bestS, pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', reading: W, pronunciation: W, word_type: 'KNOWN', hiraLex: true });
      i = best + 1; done = true;
      }
      if (!done) { out.push(tokens[i]); i++; }
    }
    return out;
  }
  // 「角三は」「壮二君」「佐八の」「平二郎は」：1字＋漢数字の名前（小説の人物）。数にせず、名前として読む
  // （頭の字の読みは SudachiDict の人名（1字＋漢数字）の頭の読みで、6割以上が同じもの。数・方角・問 などの字は除く）
  const NAME_FIRST = new Map('丈ジョウ,与ヨ,丙ヘイ,久キュウ,乾ケン,亀カメ,了リョウ,交コウ,亨コウ,享キョウ,京キョウ,亮リョウ,仁ニ,介カイ,仙セン,令レイ,仲ナカ,伊イ,会アイ,伝デン,伴バン,伶レイ,伸シン,佐サ,佑ユウ,作サク,佳ケイ,侑ユウ,俊シュン,保ヤス,信シン,修シュウ,倉クラ,倖コウ,倫リン,健ケン,僚リョウ,儀ギ,優ユウ,光コウ,克カツ,公コウ,兵ヘイ,兼ケン,冬フユ,凉リョウ,凌リョウ,利リ,剣ケン,創ソウ,力リキ,功コウ,加カ,助スケ,勇ユウ,勘カン,勝カツ,勢セイ,勤キン,勧カン,勲クン,匠ショウ,匡キョウ,升マス,卓タク,協キョウ,博ヒロ,卯ウ,厚コウ,原ゲン,又マタ,友トモ,収シュウ,叡エイ,古コ,史フミ,叶キョウ,合アイ,吉キチ,周シュウ,和ワ,哲テツ,唐トウ,啓ケイ,善ゼン,喜キ,喬キョウ,嘉カ,國クニ,在ザイ,圭ケイ,城ジョウ,基モト,堂ドウ,堅ケン,塔トウ,増マス,壮ソウ,壯ソウ,壱イチ,夏ナツ,天テン,奇キ,奎ケイ,奏ソウ,好コウ,孔コウ,孝コウ,孫マゴ,宅タク,宇ウ,守モリ,安ヤス,完カン,宏コウ,宗ソウ,官カン,宙チュウ,定サダ,宣セン,宥ユウ,宮ミヤ,容ヨウ,寅トラ,富トミ,寛カン,寺テラ,専セン,将ショウ,尚ショウ,山ヤマ,岩イワ,峻シュン,嶺レイ,巌イワ,巖イワ,川カワ,州シュウ,巧コウ,希キ,帝テイ,常ツネ,平ヘイ,幸コウ,幹カン,庄ショウ,庚コウ,庸ヨウ,廉レン,廣コウ,建ケン,弓キュウ,弘コウ,弥ヤ,弦ゲン,強キョウ,彌ヤ,彦ヒコ,彪ヒョウ,彰ショウ,影エイ,征セイ,径ケイ,得トク,徳トク,徹テツ,心シン,忠チュウ,快カイ,怜レイ,恒ツネ,恪カク,恭キョウ,恵ケイ,悌テイ,悠ユウ,悦エツ,悳トク,惇ジュン,惠ケイ,惣ソウ,想ソウ,愛アイ,愼シン,慎シン,慧ケイ,慶ケイ,憲ケン,成セイ,房フサ,拓タク,拡コウ,振シン,捨ステ,捷ショウ,揆キ,揚ヨウ,揺ヨウ,操ソウ,政マサ,敏トシ,教キョウ,敢カン,敬ケイ,整セイ,斉セイ,旬シュン,旺オウ,昇ショウ,昌ショウ,映エイ,春ハル,昭ショウ,晃コウ,晋シン,晟セイ,普シン,景ケイ,晴セイ,晶ショウ,智トモ,暉キ,曜ヨウ,朔サク,松マツ,林リン,柊シュウ,染ソメ,柳リュウ,栄エイ,桂ケイ,桐トウ,梅ウメ,梧ゴ,椋ケイ,楠ナン,榮エイ,槇シン,権ゴン,樹キ,欣キン,欽キン,正ショウ,武タケ,毅キ,民タミ,水ミズ,氷ヒョウ,永エイ,江コウ,汰タ,治ジ,泉セン,法ホウ,泰タイ,泳エイ,洋ヨウ,洪コウ,洵ジュン,洸コウ,流リュウ,浅アサ,浩コウ,浪ナミ,海カイ,涼リョウ,淳ジュン,清セイ,渉ショウ,渓ケイ,港コウ,湊ソウ,源ゲン,滉コウ,滋シゲ,潤ジュン,澄スミ,為タメ,煕キ,照テル,熊クマ,爽ソウ,牧マキ,狂キョウ,猪イ,猿エン,玄ゲン,玉タマ,玖キュウ,玲レイ,理リ,琉リュウ,琢タク,瑛エイ,瑶ヨウ,璃アキ,甚ジン,由ユウ,甲コウ,申シン,留トメ,登トウ,皐コウ,皓コウ,益マス,盛モリ,直ナオ,相アイ,省ショウ,眞シン,真シン,瞬シュン,矢ヤ,知トモ,研ケン,礼レイ,祐ユウ,祥ショウ,禎テイ,福フク,禮レイ,稀キ,稔ネン,稜リョウ,種タネ,穣ジョウ,竜リュウ,竹タケ,笙ショウ,範ハン,篤トク,籐トウ,米ヨネ,精セイ,紀キ,紋モン,純ジュン,紘コウ,素ソ,紳シン,経ケイ,統トウ,練レン,繁シゲ,習シュウ,翔ショウ,耀ヨウ,考コウ,耕コウ,聖セイ,聡ソウ,育イク,脩シュウ,與ヨ,興コウ,舜シュン,航コウ,艮コン,良リョウ,芝シバ,芯シン,芳ホウ,英エイ,草ソウ,荘ソウ,菊キク,萬マン,蒼ソウ,蓮レン,蔵ゾウ,薫クン,藍アイ,藤トウ,虎トラ,虹コウ,蝶チョウ,衆シュウ,衛エイ,衡コウ,裕ユウ,襄ジョウ,要ヨウ,見ケン,覚カク,角カク,詔ショウ,詠エイ,誓セイ,誠セイ,諄ジュン,諒リョウ,諭ユ,謙ケン,講コウ,謹キン,譲ジョウ,谷タニ,豊トヨ,象ショウ,豪ゴウ,豹ヒョウ,貞テイ,貢コウ,貫カン,貴キ,賛サン,賢ケン,越エツ,輝テル,辰タツ,退タイ,連レン,進シン,逸イツ,達タツ,遥ヨウ,遼リョウ,邦クニ,郁イク,郷ゴウ,量リョウ,釼ケン,鉄テツ,鉦ショウ,鉱コウ,銀ギン,銑セン,鋭エイ,鋼コウ,錠ジョウ,錦キン,錬レン,鎌ケン,鎗ソウ,鐐リョウ,鐘ショウ,鐵テツ,鑑カン,鑛コウ,長チョウ,門モン,開カイ,闇ヤミ,陵リョウ,陸リク,陽ヨウ,隆リュウ,隣リン,雄ユウ,雅マサ,雷ライ,靖セイ,静セイ,音オト,響キョウ,順ジュン,領リョウ,頼ライ,顕ケン,風フウ,養ヨウ,香コウ,馨ケイ,駿シュン,鬼キ,魁カイ,鴻コウ,鶴ツル,鷹タカ,麗レイ,麟リン,黎レイ,龍リュウ'.split(',').map(x => [x[0], x.slice(1)]));
  const NAME_NUM = { __proto__: null, 一: 'イチ', 二: 'ジ', 三: 'ゾウ', 四: 'シ', 五: 'ゴ', 六: 'ロク', 七: 'シチ', 八: 'ハチ', 九: 'ク', 十: 'ジュウ' };
  const JO0 = { __proto__: null, '一': 'イチ', '二': 'ニ', '三': 'サン', '四': 'シ', '五': 'ゴ', '六': 'ロク', '七': 'シチ', '八': 'ハチ', '九': 'ク', '十': 'ジュー' };
  const JO_NX0 = /^(市|町|村|区|通|通り|駅|大橋|橋|河原町|河原|大路|小路|坊|城|家|院|天皇|宮|殿|大宮|烏丸|堀川|京極|西洞院|東洞院|高倉|寺|川|線|口|畷|新地|大将|大納言|中納言|関白|摂政|左大臣|右大臣|太政大臣|内大臣|堀|油小路|室町|新町|富小路|麩屋町|寺町)$/;
  function prepareTokens(tokens) {
    tokens = dropRubyParens(splitMarks(tokens));
    // 「はなこさん」：辞書が はな＋こさ（越す）＋ん に分けたものを、はなこ（名前）＋さん に直す
    for (let k = 1; k + 1 < tokens.length; k++) {
      if (tokens[k].surface_form === 'こさ' && tokens[k].pos === '動詞' && tokens[k + 1].surface_form === 'ん' && tokens[k - 1].pos === '名詞' && /^[ぁ-ゖ]{1,3}$/.test(tokens[k - 1].surface_form) && !(tokens[k + 2] && /^(だ|です|じゃ|で)$/.test(tokens[k + 2].surface_form))) {
        const nm = tokens[k - 1].surface_form + 'こ', rd = toKatakana(nm);
        tokens = [...tokens.slice(0, k - 1), { ...tokens[k - 1], surface_form: nm, basic_form: nm, pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '人名', reading: rd, pronunciation: rd },
          { ...tokens[k + 1], surface_form: 'さん', basic_form: 'さん', pos: '名詞', pos_detail_1: '接尾', pos_detail_2: '人名', reading: 'サン', pronunciation: 'サン' }, ...tokens.slice(k + 2)];
      }
    }
    // 「はなこさんが」：辞書が はな（人名）＋こ＋さん に分けたものは、はなこ（名前）＋さん にまとめる
    for (let k = 1; k + 1 < tokens.length; k++) {
      if (/^[こみえよなり]$/.test(tokens[k].surface_form) && tokens[k].pos === '名詞' && tokens[k - 1].pos_detail_2 === '人名' && /^[ぁ-ゖ]{1,3}$/.test(tokens[k - 1].surface_form) && /^(さん|ちゃん|くん|さま|様)$/.test(tokens[k + 1].surface_form)) {
        const nm = tokens[k - 1].surface_form + tokens[k].surface_form, rd = toKatakana(nm);
        tokens = [...tokens.slice(0, k - 1), { ...tokens[k - 1], surface_form: nm, basic_form: nm, reading: rd, pronunciation: rd }, ...tokens.slice(k + 1)];
      }
    }
    for (let k = 1; k < tokens.length; k++) {
      const m = /^([こみえよなり])(さん|ちゃん|くん|さま)$/.exec(tokens[k].surface_form || '');
      if (m && tokens[k - 1].pos_detail_2 === '人名' && /^[ぁ-ゖ]{1,3}$/.test(tokens[k - 1].surface_form)) {
        const nm = tokens[k - 1].surface_form + m[1], rd = toKatakana(nm), hk = toKatakana(m[2]);
        tokens = [...tokens.slice(0, k - 1), { ...tokens[k - 1], surface_form: nm, basic_form: nm, reading: rd, pronunciation: rd },
          { ...tokens[k], surface_form: m[2], basic_form: m[2], pos: '名詞', pos_detail_1: '接尾', pos_detail_2: '人名', reading: hk, pronunciation: hk }, ...tokens.slice(k + 1)];
      }
    }
    // 「とお書きになった」：辞書が と＋お を形容詞「とお」にしてしまう（とお＋書き〔ガキ〕）。と（助詞）＋お（接頭）＋書き（カキ）に直す
    for (let k = 0; k + 1 < tokens.length; k++) {
      if (tokens[k].surface_form === 'とお' && tokens[k].pos === '形容詞' && /^[一-鿿][ぁ-ゖ]{0,2}$/.test(tokens[k + 1].surface_form) && /^(名詞|動詞)$/.test(tokens[k + 1].pos)) {
        const nx = tokens[k + 1], VO = { ガ: 'カ', ギ: 'キ', グ: 'ク', ゲ: 'ケ', ゴ: 'コ', ザ: 'サ', ジ: 'シ', ズ: 'ス', ゼ: 'セ', ゾ: 'ソ', ダ: 'タ', ヂ: 'チ', ヅ: 'ツ', デ: 'テ', ド: 'ト', バ: 'ハ', ビ: 'ヒ', ブ: 'フ', ベ: 'ヘ', ボ: 'ホ' };
        const rd = (nx.reading || '').replace(/^[ガギグゲゴザジズゼゾダヂヅデドバビブベボ]/, c => VO[c]);
        tokens = [...tokens.slice(0, k), { ...tokens[k], surface_form: 'と', basic_form: 'と', pos: '助詞', pos_detail_1: '格助詞', pos_detail_2: '引用', reading: 'ト', pronunciation: 'ト' },
          { ...tokens[k], surface_form: 'お', basic_form: 'お', pos: '接頭詞', pos_detail_1: '名詞接続', pos_detail_2: '*', reading: 'オ', pronunciation: 'オ' },
          { ...nx, pos: '名詞', pos_detail_1: '一般', reading: rd, pronunciation: rd }, ...tokens.slice(k + 2)];
      }
    }
    // 「字でお書きになった」：お（接頭）のあとの 書き を辞書が接尾語（ガキ）にする。お のあとは連濁しない（オカキ）
    for (let k = 0; k + 1 < tokens.length; k++) {
      const nx = tokens[k + 1];
      if (/^(お|御)$/.test(tokens[k].surface_form) && tokens[k].pos === '接頭詞' && nx.pos === '名詞' && nx.pos_detail_1 === '接尾' && /^[一-鿿][ぁ-ゖ]{1,2}$/.test(nx.surface_form) && /^[ガギグゲゴザジズゼゾダヂヅデドバビブベボ]/.test(nx.reading || '')) {
        const VO = { ガ: 'カ', ギ: 'キ', グ: 'ク', ゲ: 'ケ', ゴ: 'コ', ザ: 'サ', ジ: 'シ', ズ: 'ス', ゼ: 'セ', ゾ: 'ソ', ダ: 'タ', ヂ: 'チ', ヅ: 'ツ', デ: 'テ', ド: 'ト', バ: 'ハ', ビ: 'ヒ', ブ: 'フ', ベ: 'ヘ', ボ: 'ホ' };
        const rd = nx.reading.replace(/^./, c => VO[c]);
        tokens[k + 1] = { ...nx, pos_detail_1: '一般', reading: rd, pronunciation: rd };
      }
    }
    // 「はなこちゃんと遊ぶ」：文の頭の は（助詞）＋なこ＋ちゃんと（副詞）は、はなこ（名前）＋ちゃん＋と（文の頭に助詞の は は来ない）
    for (let k = 0; k + 2 < tokens.length; k++) {
      if (tokens[k].surface_form === 'は' && tokens[k].pos === '助詞' && (k === 0 || tokens[k - 1].pos === '記号') && /^[ぁ-ゖ]{1,3}$/.test(tokens[k + 1].surface_form) && /^(ちゃん|さん|くん)(と|は|が|の|に|も|を|)$/.test(tokens[k + 2].surface_form)) {
        const m = /^(ちゃん|さん|くん)(.*)$/.exec(tokens[k + 2].surface_form), nm = 'は' + tokens[k + 1].surface_form, rd = toKatakana(nm), hk = toKatakana(m[1]);
        const rep = [{ ...tokens[k + 1], surface_form: nm, basic_form: nm, pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '人名', reading: rd, pronunciation: rd },
          { ...tokens[k + 2], surface_form: m[1], basic_form: m[1], pos: '名詞', pos_detail_1: '接尾', pos_detail_2: '人名', reading: hk, pronunciation: hk }];
        if (m[2]) rep.push({ ...tokens[k + 2], surface_form: m[2], basic_form: m[2], pos: '助詞', pos_detail_1: '格助詞', pos_detail_2: '一般', reading: toKatakana(m[2]), pronunciation: toKatakana(m[2]) });
        tokens = [...tokens.slice(0, k), ...rep, ...tokens.slice(k + 3)];
      }
    }
    // 「ぽつりぽつり」「ぱちりぱちり」：3拍以上の語をくり返した語は区切る（手引 第6章 パチリ□パチリ□ウツス、点字データ ポツリ ポツリ 23：1。2拍の ゴロゴロ は続ける）
    for (let k = 0; k < tokens.length; k++) {
      const m = /^([ぁ-ゖァ-ヺー]{3,})\1$/.exec(tokens[k].surface_form || '');
      if (!m || m[1].replace(/[ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ]/g, '').length < 3) continue;
      const half = m[1], rh = toKatakana(half);
      tokens = [...tokens.slice(0, k), { ...tokens[k], surface_form: half, basic_form: half, reading: rh, pronunciation: rh }, { ...tokens[k], surface_form: half, basic_form: half, reading: rh, pronunciation: rh, splitRepeat: true }, ...tokens.slice(k + 1)];
      k++;
    }
    // 「ギヤマンなんていう」：辞書の1語の ていう（助詞）は て＋いう に分ける（点字データ ナンテ イウ 267：0）
    for (let k = 0; k < tokens.length; k++) if (tokens[k].surface_form === 'ていう' && tokens[k].pos === '助詞') {
      tokens = [...tokens.slice(0, k), { ...tokens[k], surface_form: 'て', basic_form: 'て', pos_detail_1: '格助詞', pos_detail_2: '引用', reading: 'テ', pronunciation: 'テ' },
        { ...tokens[k], surface_form: 'いう', basic_form: 'いう', pos: '動詞', pos_detail_1: '自立', pos_detail_2: '*', conjugated_type: '五段・ワ行促音便', conjugated_form: '基本形', reading: 'イウ', pronunciation: 'イウ' }, ...tokens.slice(k + 1)];
    }
    // 「見えない見えにくい人」：辞書が 見え（名詞）＋に＋くい（食い）＋人（ジン）に分けたものを、見え＋にくい＋人（ヒト）に直す
    for (let k = 1; k + 1 < tokens.length; k++) {
      const a = tokens[k - 1], b = tokens[k], c = tokens[k + 1];
      if (b.surface_form === 'に' && /^く(い|く|かっ|けれ)$/.test(c.surface_form) && c.pos === '動詞' && /[えけせてねへめれげぜでべぺいきしちにひみりぎじびぴ]$/.test(a.surface_form) && /^(名詞|動詞)$/.test(a.pos)) {
        const nx = tokens[k + 2];
        const rep = [{ ...b, surface_form: 'に' + c.surface_form, basic_form: 'にくい', pos: '形容詞', pos_detail_1: '非自立', pos_detail_2: '*', reading: 'ニ' + toKatakana(c.surface_form), pronunciation: 'ニ' + toKatakana(c.surface_form), word_type: 'KNOWN' }];
        if (nx && nx.surface_form === '人' && nx.pos_detail_1 === '接尾') rep.push({ ...nx, pos_detail_1: '一般', reading: 'ヒト', pronunciation: 'ヒト' });
        tokens = [...tokens.slice(0, k - 1), { ...a, pos: '動詞', pos_detail_1: '自立' }, ...rep, ...tokens.slice(k + 2 + (rep.length - 1))];
      }
    }
    // 「誠吾が」：辞書が 誠＋吾が（ワガ）に分けた名前は、吾＋が に分け直して名前の表の語（誠吾 セイゴ）にする
    for (let k = 1; k < tokens.length; k++) if (tokens[k].surface_form === '吾が' && WORD_READ[tokens[k - 1].surface_form + '吾']) {
      tokens = [...tokens.slice(0, k), { ...tokens[k], surface_form: '吾', basic_form: '吾', pos: '名詞', pos_detail_1: '一般', reading: 'ゴ', pronunciation: 'ゴ' },
        { surface_form: 'が', basic_form: 'が', pos: '助詞', pos_detail_1: '格助詞', pos_detail_2: '一般', pos_detail_3: '*', reading: 'ガ', pronunciation: 'ガ', word_type: 'KNOWN' }, ...tokens.slice(k + 1)];
    }
    const res = [];
    for (let i = 0; i < tokens.length; i++) {
      // 「何時来た」「もう何時死ぬか分らない」「何時となく」「何時、雨戸を引いて」：辞書が 何＋時（ナンジ）に分けた 何時 でも、動詞・副詞・読点や、
      // 時刻の語でない名詞が続くときは イツ（夏目漱石『それから』の点字）。小説の文書の 何時に・何時から も イツ。今何時・何時頃・何時発 は ナンジ
      if (tokens[i].surface_form === '何' && tokens[i + 1] && tokens[i + 1].surface_form === '時' && tokens[i + 1].reading === 'ジ' && !(res.length && /^(今|いま|毎朝|毎晩|明朝|明晩|午前|午後|朝|夜|夕方|昼)$/.test(res[res.length - 1].surface_form))) {
        const nx = tokens[i + 2], nx2 = tokens[i + 3];
        // （「何時起きですか」：連用形の名詞（〜起き・〜寝）＋です は時刻の ナンジ）
        const itsu = !!nx && ((nx.pos === '動詞' && !(/^連用/.test(nx.conjugated_form || '') && nx2 && /^(です|でし|だ|だっ|の|に)$/.test(nx2.surface_form))) || nx.pos === '副詞' || nx.surface_form === '、' || (nx.surface_form === 'と' && nx2 && /^(なく|無く|は|も)$/.test(nx2.surface_form)) ||
          (nx.surface_form === 'に' && nx2 && /^(ない|無い|なく|無く|なっ|なる|なれ|なら)$/.test(nx2.surface_form)) ||
          (nx.pos === '名詞' && nx.pos_detail_1 !== '接尾' && nx.pos_detail_1 !== '数' && !/^(頃|ごろ|過ぎ|すぎ|半|間|発|着|分|ちょうど|丁度|開始|開演|開場|集合|出発|到着|閉店|開店|以降|以前|前|後|現在|時点|終了|まで|スタート|開館|閉館|受付|予定|便|起き|寝|就寝|起床|上がり|あがり|終わり|始まり|閉め|開き|出|入り|帰り|頃合い)$/.test(nx.surface_form)) ||
          (litDoc() && /^(に|から)$/.test(nx.surface_form)));
        if (itsu) { res.push({ ...tokens[i], surface_form: '何時', basic_form: '何時', pos: '名詞', pos_detail_1: '副詞可能', pos_detail_2: '*', reading: 'イツ', pronunciation: 'イツ' }); i++; continue; }
      }
      // 「それから紙で」「書きに関しては」：接続詞のあと・文の頭の 紙・書き は、接尾語（シ・ガキ）でなく カミ・カキ（全視情協の報告書の点字）
      if ((tokens[i].surface_form === '紙' || tokens[i].surface_form === '書き') && tokens[i].pos_detail_1 === '接尾' && (!res.length || /^(接続詞|記号|感動詞)$/.test(res[res.length - 1].pos))) {
        const rd = tokens[i].surface_form === '紙' ? 'カミ' : 'カキ';
        res.push({ ...tokens[i], pos_detail_1: '一般', reading: rd, pronunciation: rd }); continue;
      }
      // 「今高3の生徒」：高＋学年の数（高1〜高3）は 高校の コー（コー3）
      if (tokens[i].surface_form === '高' && tokens[i].pos_detail_1 === '接尾' && tokens[i + 1] && /^[1-3１-３]$/.test(tokens[i + 1].surface_form || '') && !(res.length && res[res.length - 1].isNumber)) {
        res.push({ ...tokens[i], pos: '接頭詞', pos_detail_1: '名詞接続', reading: 'コウ', pronunciation: 'コー' }); continue;
      }
      // 「障害者差別解消法って知っていますか」：名詞のあとの 法っ＋て（辞書は 法る ノットル）は、法律の 法（ホー）＋って（内閣府のリーフレットの点字 カイショーホーッテ）
      if (tokens[i].basic_form === '法る' && tokens[i].surface_form === '法っ' && res.length && res[res.length - 1].pos === '名詞' && tokens[i + 1] && tokens[i + 1].surface_form === 'て') {
        res.push({ ...tokens[i], surface_form: '法', basic_form: '法', pos: '名詞', pos_detail_1: '接尾', pos_detail_2: '一般', conjugated_type: '*', conjugated_form: '*', reading: 'ホウ', pronunciation: 'ホー' },
          { ...tokens[i + 1], surface_form: 'って', basic_form: 'って', pos: '助詞', pos_detail_1: '格助詞', pos_detail_2: '連語', reading: 'ッテ', pronunciation: 'ッテ' });
        i++; continue;
      }
      // 「第３土曜はいーらサロン」：名詞のあとの はい（感動詞）＋ー は、助詞の は＋ー のついたひらがなの名前（ドヨーワ イーラ。静岡県 EYEサポートニュースの点字）
      if (tokens[i].surface_form === 'はい' && tokens[i].pos === '感動詞' && res.length && res[res.length - 1].pos === '名詞' && tokens[i + 1] && /^ー/.test(tokens[i + 1].surface_form || '')) {
        res.push({ ...tokens[i], surface_form: 'は', basic_form: 'は', pos: '助詞', pos_detail_1: '係助詞', pos_detail_2: '*', reading: 'ハ', pronunciation: 'ワ' });
        let w = 'い', j = i + 1;
        while (j < tokens.length && /^[ぁ-ゖー]+$/.test(tokens[j].surface_form || '') && w.length < 8) { w += tokens[j].surface_form; j++; }
        const k = toKatakana(w);
        res.push({ ...tokens[i], surface_form: w, basic_form: w, pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '一般', reading: k, pronunciation: k, word_type: 'KNOWN' });
        i = j - 1; continue;
      }
      // 「前の方は…、後の方は…」：文・読点の頭の 後（辞書は接尾の ゴ）＋の は アト
      if (tokens[i].surface_form === '後' && tokens[i].pos_detail_1 === '接尾' && (!res.length || res[res.length - 1].pos === '記号') && tokens[i + 1] && tokens[i + 1].surface_form === 'の') {
        res.push({ ...tokens[i], pos_detail_1: '副詞可能', reading: 'アト', pronunciation: 'アト' }); continue;
      }
      // 「掛川城御殿」「大阪城」：地名のあとの 城 は ジョー（続ける）
      if (tokens[i].surface_form === '城' && tokens[i].pos === '名詞' && tokens[i].pos_detail_1 === '一般' && res.length && /^(地域|人名)$/.test(res[res.length - 1].pos_detail_2 || '') && res[res.length - 1].pos_detail_3 !== '名') {
        res.push({ ...tokens[i], pos_detail_1: '接尾', reading: 'ジョウ', pronunciation: 'ジョー', attachPrev: true }); continue;
      }
      // 「楽に生きる術」「なす術もない」：動詞のあとの 術 は スベ
      if (tokens[i].surface_form === '術' && tokens[i].pos === '名詞' && res.length && res[res.length - 1].pos === '動詞' && /^(基本形|連体形)$/.test(res[res.length - 1].conjugated_form || '')) {
        res.push({ ...tokens[i], reading: 'スベ', pronunciation: 'スベ' }); continue;
      }
      // 「空のＳＤカード」「空の箱」：入れ物の前の 空の は カラ
      if (tokens[i].surface_form === '空' && tokens[i].pos === '名詞' && tokens[i + 1] && tokens[i + 1].surface_form === 'の' && tokens[i + 2] &&
        /^(SD|ＳＤ|カード|箱|容器|ボトル|ペットボトル|袋|缶|瓶|びん|ビン|コップ|グラス|部屋|状態|まま|ケース|バケツ|タンク|皿|茶碗|財布|封筒|ファイル|フォルダ|ディスク|メモリ|USB|ＵＳＢ)/.test(tokens[i + 2].surface_form)) {
        res.push({ ...tokens[i], reading: 'カラ', pronunciation: 'カラ' }); continue;
      }
      // 「万人のための点字力入門」「万人に」：数のつかない 万人 は、すべての人の バンニン（1万人 は マンニン）
      if (tokens[i].surface_form === '万' && tokens[i].pos_detail_1 === '数' && tokens[i + 1] && tokens[i + 1].surface_form === '人' && tokens[i + 2] && /^(の|に|が|を|は|も|受け|向け|共通)$/.test(tokens[i + 2].surface_form) &&
        !(res.length && (res[res.length - 1].isNumber || /^(数|何|幾|十|百|千|一|二|三|四|五|六|七|八|九|〇)$/.test(res[res.length - 1].surface_form) || res[res.length - 1].pos_detail_1 === '数'))) {
        res.push({ ...tokens[i], surface_form: '万人', basic_form: '万人', pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', reading: 'バンニン', pronunciation: 'バンニン', isNumber: false });
        i++; continue;
      }
      if (/^(あと|後)$/.test(tokens[i].surface_form) && tokens[i].pos === '名詞' && res.length && /^(この|その|あの)$/.test(res[res.length - 1].surface_form) && tokens[i + 1] && tokens[i + 1].pos === '名詞') { res.push({ ...tokens[i], afterKono: true }); continue; }
      // 「うわっ」「ふふっ」「えへへ」「きゃあああ」「えぇ」：前後が記号・文の切れ目のひらがなだけの短い並びで、小さい字・っ で終わるか
      // 同じ字をくり返すものは、感動詞1語（ウワッ・フフッ・エヘヘ。ウ ワッ と区切ったり へ を エ と読んだりしない）
      {
        const isEdge = x => !x || x.pos === '記号' || /^[\s　、。！？!?…‥「」『』（）()―－〜～♪☆★♡♥]+$/.test(x.surface_form);
        if (isEdge(res[res.length - 1]) && /^[ぁ-ゖ]+$/.test(tokens[i].surface_form)) {
          let j = i, sf = '';
          while (j < tokens.length && j < i + 5 && /^[ぁ-ゖー]+$/.test(tokens[j].surface_form)) { sf += tokens[j].surface_form; j++; }
          const rep = /^(.)(\1)+[っッぁぃぅぇぉ]?$|^(..)(\3)+[っぁぃぅぇぉ]?$|^(.)(.)\6+[っ]?$/.test(sf) || /([あいうえおぁぃぅぇぉ])\1{1,}$/.test(sf);
          if (j - i >= 2 && sf.length <= 7 && isEdge(tokens[j]) && (/[っぁぃぅぇぉゎ]$/.test(sf) || (/[ゃゅょ]$/.test(sf) && !/[じちぢ]ゃ$/.test(sf)) || rep) && !/^(です|ます|でした|ました|だった|でしょ|ません|ではない|じゃない|だよ|だね|かな|よね|ので|から|けど|のに|ても|でも|ってば|ったら|って|たっ|だっ|ちゃっ|しまっ|いっ|おっ|そうっ)$/.test(sf) && !tokens.slice(i, j).some(x => /^(動詞|形容詞|助動詞)$/.test(x.pos) && x.surface_form.length >= 2 && !/っ$/.test(x.surface_form))) {
            const rd = toKatakana(sf).replace(/([オコゴソゾトドノホボポモヨロョォ])ウ/g, '$1ー').replace(/([クグスズツヌフブプムユルュゥ])ウ/g, '$1ー');
            res.push({ ...tokens[i], surface_form: sf, basic_form: sf, pos: '感動詞', pos_detail_1: '*', pos_detail_2: '*', conjugated_form: '*', reading: rd, pronunciation: rd, word_type: 'KNOWN' });
            i = j - 1; continue;
          }
        }
        // 「熱っ！」「寒っ」「怖っ」：形容詞の語幹の漢字1字＋っ（言いさし）は アツッ・サムッ
        const KS = { __proto__: null, '熱': 'アツ', '暑': 'アツ', '寒': 'サム', '痛': 'イタ', '怖': 'コワ', '恐': 'コワ', '臭': 'クサ', '重': 'オモ', '遅': 'オソ', '早': 'ハヤ', '速': 'ハヤ', '高': 'タカ', '安': 'ヤス', '甘': 'アマ', '辛': 'カラ', '苦': 'ニガ', '硬': 'カタ', '固': 'カタ', '軽': 'カル', '長': 'ナガ', '汚': 'キタナ', '細': 'ホソ', '狭': 'セマ', '広': 'ヒロ', '深': 'フカ', '浅': 'アサ', '暗': 'クラ', '眩': 'マブシ', '冷': 'ツメタ', '温': 'ヌル', '危': 'アブナ', '凄': 'スゴ', '酷': 'ヒド', '旨': 'ウマ', '美味': 'ウマ', '弱': 'ヨワ', '強': 'ツヨ', '近': 'チカ', '遠': 'トオ', '多': 'オオ', '少': 'スクナ', '薄': 'ウス', '厚': 'アツ', '黒': 'クロ', '白': 'シロ', '赤': 'アカ', '青': 'アオ', '暗': 'クラ', '狡': 'ズル', '可愛': 'カワイ' };
        const m0 = /^([一-鿿]{1,2})っ$/.exec(tokens[i].surface_form || '');
        const kz = m0 ? KS[m0[1]] : (KS[tokens[i].surface_form] && tokens[i + 1] && tokens[i + 1].surface_form === 'っ' ? KS[tokens[i].surface_form] : null);
        if (kz && isEdge(res[res.length - 1]) && isEdge(tokens[m0 ? i + 1 : i + 2])) {
          const sf = m0 ? tokens[i].surface_form : tokens[i].surface_form + 'っ';
          res.push({ ...tokens[i], surface_form: sf, basic_form: sf, pos: '感動詞', pos_detail_1: '*', pos_detail_2: '*', conjugated_form: '*', reading: kz + 'ッ', pronunciation: kz + 'ッ', word_type: 'KNOWN' });
          if (!m0) i++;
          continue;
        }
      }
      // 「ボランティア養成について行っていない」：辞書が1語にした ついて行っ（付いて行く）が 〜に のあとなら、について（〜に関して）＋行っ に分ける。
      // 前が 養成・支援・調査 のような事柄の語なら 行う（オコナッテ。全視情協の報告書の点字 ツイテ オコナッテ）、人や場所なら 行く（ツイテ イッタ）
      { const T = tokens[i], pv = res[res.length - 1], pv2 = res[res.length - 2];
        const m = T && T.pos === '動詞' && /^(ついて|付いて)(行|い)([かきくけこっ])$/.exec(T.surface_form || '');
        if (m && pv && pv.surface_form === 'に' && pv.pos === '助詞') {
          const act = !!(pv2 && pv2.pos === '名詞' && (pv2.pos_detail_1 === 'サ変接続' || /(事業|活動|取組|取り組み|業務|作業|講習|研修|調査|支援|養成|貸出|提供|製作|制作|点検|対応|相談|広報|募集|配布|運営)$/.test(pv2.surface_form)));
          if (act) {
            const stem = m[2] + m[3], vr = 'オコナ' + (m[3] === 'っ' ? 'ッ' : toKatakana(m[3] === 'か' ? 'わ' : m[3]));
            // （について を 連語 から分けたときと同じ形：に ＋ ついて（動詞の部分。ニ ツイテ と区切る））
            res.push({ surface_form: 'ついて', pos: '動詞', pos_detail_1: '自立', pos_detail_2: '*', reading: 'ツイテ', pronunciation: 'ツイテ', basic_form: 'ついて', fromRengo: true },
              { ...T, surface_form: stem, basic_form: '行う', pos: '動詞', pos_detail_1: '自立', reading: vr, pronunciation: vr, keepRead: true });
            continue;
          }
        }
      }
      // 「だーいすき」「ほんとーに」「いーよ」：語の中に長音の印 ー を入れたひらがなの並びは、ー を除いた形（だいすき）をこのアプリが1語に読むなら、
      // ー のまま1語にする（ダーイスキ。辞書は だ＋ー＋いす＋き と切る）
      if (CUR_TOKENIZE && /^[ぁ-ゖ]{1,3}$/.test(tokens[i].surface_form || '') && tokens[i].pos !== '記号' && tokens[i + 1] && /^ー+$/.test(tokens[i + 1].surface_form) && tokens[i + 2] && /^[ぁ-ゖー]+$/.test(tokens[i + 2].surface_form)) {
        let j = i, run = ''; while (tokens[j] && /^[ぁ-ゖー]+$/.test(tokens[j].surface_form) && run.length < 12) run += tokens[j++].surface_form;
        const de = run.replace(/ー/g, '');
        let dk = null; try { dk = tokensToKana(CUR_TOKENIZE(de).map(t => ({ ...t })), { tokenize: CUR_TOKENIZE }).kana; } catch (e) { dk = null; }
        if (dk && de.length >= 3 && !/[\s　]/.test(dk) && /[ぁ-ゖ]ー+[ぁ-ゖ]/.test(run)) {
          const rd = toKatakana(run);
          res.push({ ...tokens[i], surface_form: run, basic_form: run, pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', conjugated_type: '*', conjugated_form: '*', reading: rd, pronunciation: rd, word_type: 'KNOWN', hiraLex: true });
          i = j - 1; continue;
        }
      }
      // 「すげー」「まじかー」「かわいー」「すごーい」：ひらがなのあとの長音の印 ー は前の語に続ける（スゲー。スゲ ー と区切らない）
      if (tokens[i + 1] && /^ー+[ぁ-ゖ]{0,2}$/.test(tokens[i + 1].surface_form) && /[ぁ-ゖ]$/.test(tokens[i].surface_form || '') && tokens[i].pos !== '記号' &&
        !(tokens[i + 2] && /^ー/.test(tokens[i + 2].surface_form))) {
        const a = tokens[i], b = tokens[i + 1];
        // 「すごーい」：形容詞の語幹（ガル接続）＋ー＋い は形容詞1語（スゴーイ）
        const adjI = a.pos === '形容詞' && /ガル接続/.test(a.conjugated_form || '') && tokens[i + 2] && tokens[i + 2].surface_form === 'い' && b.surface_form === 'ー';
        const bs = b.surface_form + (adjI ? 'い' : ''), br = toKatakana(bs);
        const ar = a.reading && a.reading !== '*' ? a.reading : toKatakana(a.surface_form), ap = a.pronunciation && a.pronunciation !== '*' ? a.pronunciation : ar;
        if (adjI) tokens.splice(i + 2, 1);
        tokens[i + 1] = { ...a, surface_form: a.surface_form + bs, reading: ar + br, pronunciation: ap + br, basic_form: a.basic_form && a.basic_form !== '*' ? a.basic_form : a.surface_form + bs, conjugated_form: adjI ? '基本形' : a.conjugated_form };
        continue;
      }
      // 「ウザい」「エモかった」「ヤバくて」：辞書にないカタカナの語幹＋い・かっ・く は形容詞1語（ウザイ、エモカッタ。ウザ イ と区切らない）
      {
        const T = tokens[i], N = tokens[i + 1];
        if (T && N && /^[ァ-ヺー]{2,6}$/.test(T.surface_form) && (T.word_type === 'UNKNOWN' || !T.reading || T.reading === '*') &&
          /^(い|かっ|く|けれ|かろ|さ|すぎ|そう)$/.test(N.surface_form) && N.pos !== '記号' &&
          !(N.surface_form === 'い' && tokens[i + 2] && /^(て|た|ます|まし|ない|なかっ|られ|させ|ちゃ|たら|たり)$/.test(tokens[i + 2].surface_form))) {
          const af = { 'い': '基本形', 'かっ': '連用タ接続', 'く': '連用テ接続', 'けれ': '仮定形', 'かろ': '未然ウ接続' }[N.surface_form];
          const rd = T.surface_form + toKatakana(N.surface_form).replace(/ソウ$/, 'ソー');
          if (af) res.push({ ...T, surface_form: T.surface_form + N.surface_form, pos: '形容詞', pos_detail_1: '自立', pos_detail_2: '*', conjugated_type: '形容詞・アウオ段', conjugated_form: af, basic_form: T.surface_form + 'い', reading: rd, pronunciation: rd, word_type: 'KNOWN' });
          else res.push({ ...T, surface_form: T.surface_form + N.surface_form, pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', reading: rd, pronunciation: rd, word_type: 'KNOWN' });
          i++; continue;
        }
      }
      // 相撲の番付の 十両（十両に昇進・十両優勝）は ジューリョー。十両目・十両編成・十両連結 は数のまま
      if (tokens[i].surface_form === '十' && tokens[i].pos_detail_1 === '数' && tokens[i + 1] && tokens[i + 1].surface_form === '両' && !(res.length && (res[res.length - 1].pos_detail_1 === '数' || /^[第約全各計]$/.test(res[res.length - 1].surface_form))) &&
        tokens[i + 2] && /^(に|で|は|が|を|の|へ|から|まで|と|も|昇進|昇格|陥落|優勝|力士|入り|土俵入り|在位|格|以上|筆頭|最下位|経験|復帰|返り咲き|転落|残留)$/.test(tokens[i + 2].surface_form) && !(tokens[i + 2].surface_form === 'の' && tokens[i + 3] && /^(電車|列車|車両|編成|バス|客車|貨車)/.test(tokens[i + 3].surface_form)) &&
        /(相撲|力士|番付|場所|昇進|横綱|大関|関取|幕内|幕下|優勝|部屋|土俵|勝ち越|負け越|白星|黒星|親方)/.test(tokens.slice(Math.max(0, i - 15), i + 15).map(x => x.surface_form).join(''))) {
        res.push({ ...tokens[i], surface_form: '十両', basic_form: '十両', pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', reading: 'ジュウリョウ', pronunciation: 'ジューリョー' }); i++; continue;
      }
      // 「何千もの人」「幾千もの」「百もの」：数のあとの もの（辞書が名詞としたもの）は も＋の（ナンゼンモノ ヒト）
      if (tokens[i].surface_form === 'もの' && tokens[i].pos === '名詞' && /^(非自立|一般)$/.test(tokens[i].pos_detail_1) && res.length && (res[res.length - 1].pos_detail_1 === '数' || res[res.length - 1].isNumber || res[res.length - 1].numWord || /^(何|幾|数)?[〇一二三四五六七八九十百千万億]+$/.test(res[res.length - 1].surface_form) || /^[人個本枚回年日時間件軒台冊匹頭羽杯種類点部]$/.test(res[res.length - 1].surface_form))) {
        res.push({ ...tokens[i], surface_form: 'も', basic_form: 'も', pos: '助詞', pos_detail_1: '係助詞', pos_detail_2: '*', reading: 'モ', pronunciation: 'モ' },
          { ...tokens[i], surface_form: 'の', basic_form: 'の', pos: '助詞', pos_detail_1: '連体化', pos_detail_2: '*', reading: 'ノ', pronunciation: 'ノ' });
        if (tokens[i + 1] && tokens[i + 1].surface_form === '人' && tokens[i + 1].pos_detail_1 === '接尾') tokens[i + 1] = { ...tokens[i + 1], pos_detail_1: '一般', pos_detail_2: '*', reading: 'ヒト', pronunciation: 'ヒト' };
        continue;
      }
      // 「やってらんない」「見てらんねえ」：て のあとの らん＋ない・ねえ は いられない を縮めた形（ヤッテランナイ。辞書が らん を名詞にしたもの）
      if (tokens[i].surface_form === 'らん' && tokens[i].pos === '名詞' && res.length && /^[てで]$/.test(res[res.length - 1].surface_form) && tokens[i + 1] && /^(ない|ねえ|ねー|ね|なかっ|ねぇ)$/.test(tokens[i + 1].surface_form)) {
        res.push({ ...tokens[i], surface_form: 'らん' + tokens[i + 1].surface_form, basic_form: 'られる', pos: '動詞', pos_detail_1: '非自立', reading: 'ラン' + toKatakana(tokens[i + 1].surface_form), pronunciation: 'ラン' + toKatakana(tokens[i + 1].surface_form), attachPrev: true });
        i++; continue;
      }
      // 九｜条｜家 のように分かれたときも同じ
      if (JO0[tokens[i].surface_form] && tokens[i].pos_detail_1 === '数' && !(res.length && /^(第|法|令|則|約|規程|規定|条例|憲章|憲法)$|(法|令|則|約)$/.test(res[res.length - 1].surface_form)) && tokens[i + 1] && tokens[i + 1].surface_form === '条' && tokens[i + 2] && (JO_NX0.test(tokens[i + 2].surface_form) || tokens[i + 2].pos_detail_2 === '人名' || (tokens[i + 2].surface_form === '兼' && tokens[i + 3] && tokens[i + 3].surface_form === '実'))) {
        const fam = tokens[i + 2].pos_detail_2 === '人名' || /^(家|院|天皇|宮|殿|大将|大納言|中納言|関白|摂政|左大臣|右大臣|太政大臣|内大臣|兼)$/.test(tokens[i + 2].surface_form);
        res.push({ ...tokens[i], surface_form: tokens[i].surface_form + '条', pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: fam ? '人名' : '地域', pos_detail_3: fam ? '姓' : '一般', reading: JO0[tokens[i].surface_form] + 'ジョウ', pronunciation: JO0[tokens[i].surface_form] + 'ジョー', jo: true });
        i++; continue;
      }
      // 辞書の発音の列に長音のない漢語（多重 タジュウ）：ュウ・ョウ は長音にする（タジュー）
      if (tokens[i].pronunciation && tokens[i].pronunciation === tokens[i].reading && /[ュョ]ウ/.test(tokens[i].reading) && /^[一-鿿々]+$/.test(tokens[i].surface_form) && tokens[i].pos === '名詞') tokens[i] = { ...tokens[i], pronunciation: tokens[i].reading.replace(/([ュョ])ウ/g, '$1ー') };
      // 「動詞のて形」：動詞のあとでない て＋形 は文法の語 て形（テケイ）
      if (tokens[i].surface_form === 'て' && tokens[i + 1] && tokens[i + 1].surface_form === '形' && !(res.length && /^(動詞|形容詞|助動詞)$/.test(res[res.length - 1].pos))) {
        res.push({ ...tokens[i + 1], surface_form: 'て形', basic_form: 'て形', pos: '名詞', pos_detail_1: '一般', reading: 'テケイ', pronunciation: 'テケイ' }); i++; continue;
      }
      // 「緩くり君に相談」：緩く＋り は ゆっくり（副詞）
      if (tokens[i].surface_form === '緩く' && tokens[i + 1] && tokens[i + 1].surface_form === 'り') {
        res.push({ ...tokens[i], surface_form: '緩くり', basic_form: '緩くり', pos: '副詞', pos_detail_1: '一般', conjugated_form: '*', reading: 'ユックリ', pronunciation: 'ユックリ' }); i++; continue;
      }
      // 「初詣でとは」：初詣（ハツモーデ）のあとの送り仮名の で は語に含める（助詞の デ ではない）
      if (tokens[i].surface_form === '初詣' && tokens[i + 1] && tokens[i + 1].surface_form === 'で' && (!tokens[i + 2] || /^(助詞|記号|助動詞)$/.test(tokens[i + 2].pos))) {
        res.push({ ...tokens[i], surface_form: '初詣で', basic_form: '初詣で' }); i++; continue;
      }
      // 「角三は」「壮二君の」「平二郎は」：1字の名前の字＋漢数字（＋郎）のあとに は・が・君 などが続けば、人の名前（カクゾー・ソージ・ヘイジロー）
      {
        const A = tokens[i], B = tokens[i + 1], C = tokens[i + 2];
        if (A && B && NAME_FIRST.has(A.surface_form) && (A.pos === '名詞' || (A.pos === '動詞' && A.surface_form.length === 1)) && B.pos === '名詞' && B.pos_detail_1 === '数' && NAME_NUM[B.surface_form] &&
          !(res.length && (res[res.length - 1].isNumber || res[res.length - 1].pos_detail_1 === '数' || /^[第約毎各全計総同翌]$/.test(res[res.length - 1].surface_form)))) {
          const ro = C && C.surface_form === '郎';
          const F = ro ? tokens[i + 3] : C;
          if (!F || /^(は|が|の|を|に|と|も|へ|や|か|さん|君|くん|様|さま|殿|どの|どん|ちゃん|兄|あにい|少年|少女|青年|、|。|」|』|！|？|…|―|，|．)$/.test(F.surface_form)) {
            const RO = { __proto__: null, 一: 'イチロウ', 二: 'ジロウ', 三: 'サブロウ', 四: 'シロウ', 五: 'ゴロウ', 六: 'ロクロウ', 七: 'シチロウ', 八: 'ハチロウ', 九: 'クロウ', 十: 'ジュウロウ' };
            const fr = NAME_FIRST.get(A.surface_form);
            // 〜三郎・〜八郎 は サブロー・ハチロー（ン のあとは ザブロー・パチロー：甚三郎 ジンザブロー）
            const r = fr + (ro ? (/ン$/.test(fr) ? RO[B.surface_form].replace(/^サ/, 'ザ').replace(/^ハ/, 'パ') : RO[B.surface_form]) : NAME_NUM[B.surface_form]);
            res.push({ ...A, surface_form: A.surface_form + B.surface_form + (ro ? '郎' : ''), basic_form: A.surface_form + B.surface_form + (ro ? '郎' : ''), pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '人名', pos_detail_3: '名', reading: r, pronunciation: r.replace(/([オコゴソゾトドノホボポモヨロョウクグスズツヌフブプムユルュ])ウ/g, '$1ー'), word_type: 'KNOWN' });
            i += ro ? 2 : 1; continue;
          }
        }
      }
      // 「壮太郎氏」「誠太郎は」：1字の名前の字＋太郎（辞書が 姓＋名 に分ける）は1つの名前（ソータロー・セイタロー）。〜二郎 も、名字によく使う字（林・森 など）でなければ1つの名前（平二郎 ヘイジロー：青べか物語の点字 22：0）
      {
        const A = tokens[i], B = tokens[i + 1], F = tokens[i + 2];
        // 姓のあと（多門伝八郎 タモン デンパチロー）は 〜二郎・〜八郎 も名前
        const afterSei = res.length && res[res.length - 1].pos_detail_2 === '人名' && res[res.length - 1].pos_detail_3 === '姓';
        // （「誠太郎の」：辞書が 太郎 を地名にしたときも）
        if (A && B && A.surface_form.length === 1 && NAME_FIRST.has(A.surface_form) && A.pos === '名詞' && B.pos === '名詞' && (B.pos_detail_2 === '人名' || (B.pos_detail_1 === '固有名詞' && /郎$/.test(B.surface_form))) &&
          ((B.surface_form === '太郎' && B.reading === 'タロウ') || (((afterSei || !SURNAME1.has(A.surface_form)) && /^(次郎|二郎|三郎|四郎|五郎|六郎|七郎|八郎|九郎|十郎)$/.test(B.surface_form) || (afterSei && B.surface_form === '一郎')) && /ロウ$/.test(B.reading || ''))) &&
          (afterSei || !(res.length && /[一-鿿々]$/.test(res[res.length - 1].surface_form))) &&
          (!F || /^(は|が|の|を|に|と|も|へ|や|か|さん|君|くん|様|さま|殿|どの|どん|ちゃん|氏|兄|あにい|、|。|」|』|！|？|…|―|，|．)$/.test(F.surface_form))) {
          const fr = NAME_FIRST.get(A.surface_form);
          const br = /ン$/.test(fr) ? B.reading.replace(/^サブ/, 'ザブ').replace(/^ハチ/, 'パチ') : B.reading;
          const r = fr + br;
          res.push({ ...A, surface_form: A.surface_form + B.surface_form, basic_form: A.surface_form + B.surface_form, pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '人名', pos_detail_3: '名', reading: r, pronunciation: r.replace(/([オコゴソゾトドノホボポモヨロョ])ウ/g, '$1ー').replace(/([ュ])ウ/g, '$1ー').replace(/([エケセテネヘメレゲゼデベペ])イ(?=.)/g, '$1イ') });
          i += 1; continue;
        }
      }
      // 「もう一返呼んで」：数のあとの 返（動詞と読んだもの）は 遍（ヘン）と同じ助数詞
      if (tokens[i].surface_form === '返' && tokens[i].pos === '動詞' && res.length && res[res.length - 1].pos_detail_1 === '数' && /^[一二三四五六七八九十何幾]$/.test(res[res.length - 1].surface_form)) {
        res.push({ ...tokens[i], surface_form: '遍', basic_form: '遍', pos: '名詞', pos_detail_1: '接尾', pos_detail_2: '助数詞', conjugated_form: '*', reading: 'ヘン', pronunciation: 'ヘン' }); continue;
      }
      // 「麹町三番町」：数＋番＋町 は 〜バンチョー（東京の番町）
      if (/^[一二三四五六七八九十]番$/.test(tokens[i].surface_form) && tokens[i + 1] && tokens[i + 1].surface_form === '町' && tokens[i + 1].reading === 'マチ') {
        const d = tokens[i].surface_form[0];
        tokens.splice(i, 2, { ...tokens[i], surface_form: d, basic_form: d, pos: '名詞', pos_detail_1: '数', pos_detail_2: '*', reading: toKatakana(d), pronunciation: toKatakana(d) }, { ...tokens[i + 1], surface_form: '番町', basic_form: '番町', pos: '名詞', pos_detail_1: '接尾', pos_detail_2: '助数詞', reading: 'バンチョウ', pronunciation: 'バンチョー' });
      }
      // 「第一、寒くってたまらねえ」：文の頭の 第一、 は ダイイチ（数ではない。点字データ ダイイチ、 141：25）
      // 「第一このギヤマンなんていうやつが」：あとが この・その・お前 などのときも 第一（まず何よりも）の ダイイチ（振り仮名注釈コーパス）
      if (tokens[i].surface_form === '第' && tokens[i + 1] && tokens[i + 1].surface_form === '一' && tokens[i + 2] && (/^[、，]$/.test(tokens[i + 2].surface_form) || tokens[i + 2].pos === '連体詞' || tokens[i + 2].pos_detail_1 === '代名詞') && (!res.length || res[res.length - 1].pos === '記号')) {
        res.push({ ...tokens[i], surface_form: '第一', basic_form: '第一', pos: '名詞', pos_detail_1: '副詞可能', pos_detail_2: '*', reading: 'ダイイチ', pronunciation: 'ダイイチ' }); i++; continue;
      }
      // 「清水一学が」「吉田一学の」：姓のあとの 一＋1字の名詞 は名前（イチガク）
      if (tokens[i].surface_form === '一' && tokens[i].pos_detail_1 === '数' && res.length && res[res.length - 1].pos_detail_1 === '固有名詞' && /^(人名|地域|組織)$/.test(res[res.length - 1].pos_detail_2) && tokens[i + 1] && /^[一-鿿]$/.test(tokens[i + 1].surface_form) && tokens[i + 1].pos === '名詞' && tokens[i + 1].pos_detail_2 !== '助数詞' && tokens[i + 1].reading && tokens[i + 1].reading !== '*' && tokens[i + 2] && /^(は|が|の|を|に|と|も|へ|や|さん|殿|様|どの)$/.test(tokens[i + 2].surface_form)) {
        const r = 'イチ' + tokens[i + 1].reading;
        res.push({ ...tokens[i], surface_form: '一' + tokens[i + 1].surface_form, basic_form: '一' + tokens[i + 1].surface_form, pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '人名', pos_detail_3: '名', reading: r, pronunciation: r, isNumber: false }); i++; continue;
      }
      // 「全然気付けない」：辞書が 気付け（キツケ・名詞）＋ない（形容詞）に読んだものは 気付ける（キヅケル）＋ない
      if (tokens[i].surface_form === '気付け' && tokens[i].pos === '名詞' && tokens[i + 1] && /^(ない|ませ|ず|なかっ|られ|ます|まし|ば|なく)$/.test(tokens[i + 1].surface_form)) {
        res.push({ ...tokens[i], basic_form: '気付ける', pos: '動詞', pos_detail_1: '自立', conjugated_type: '一段', conjugated_form: '未然形', reading: 'キヅケ', pronunciation: 'キズケ' });
        if (tokens[i + 1].pos === '形容詞') { res.push({ ...tokens[i + 1], pos: '助動詞', pos_detail_1: '*', conjugated_type: '特殊・ナイ' }); i++; }
        continue;
      }
      // 「百数えよ」：辞書が 数（助数詞）＋え（フィラー）に切ったものは 数える（カゾエル）
      if (tokens[i].surface_form === '数' && tokens[i].pos_detail_2 === '助数詞' && tokens[i + 1] && tokens[i + 1].surface_form === 'え' && tokens[i + 1].pos === 'フィラー') {
        res.push({ ...tokens[i], surface_form: '数え', basic_form: '数える', pos: '動詞', pos_detail_1: '自立', pos_detail_2: '*', conjugated_type: '一段', conjugated_form: '連用形', reading: 'カゾエ', pronunciation: 'カゾエ', timeSep: true });
        i++; continue;
      }
      // 「お家建てたんだって」：辞書が 〜建て（二階建て）と読んだ 建て に た・て などが続くときは 建てる（タテル）
      if (tokens[i].surface_form === '建て' && tokens[i].pos_detail_1 === '接尾' && tokens[i + 1] && /^(た|たん|たら|たり|て|ます|まし|ない|なかっ|よう|ろ|られ|させ|ちゃっ|とい)$/.test(tokens[i + 1].surface_form) && res.length && !res[res.length - 1].isNumber && res[res.length - 1].pos_detail_1 !== '数') {
        res.push({ ...tokens[i], basic_form: '建てる', pos: '動詞', pos_detail_1: '自立', pos_detail_2: '*', conjugated_type: '一段', conjugated_form: '連用形', reading: 'タテ', pronunciation: 'タテ', timeSep: true });
        if (tokens[i + 1].surface_form === 'たん') { res.push({ ...tokens[i + 1], surface_form: 'た', basic_form: 'た', pos: '助動詞', pos_detail_1: '*', reading: 'タ', pronunciation: 'タ' }, { ...tokens[i + 1], surface_form: 'ん', basic_form: 'ん', pos: '名詞', pos_detail_1: '非自立', reading: 'ン', pronunciation: 'ン' }); i++; }
        continue;
      }
      // 「異様な出立ちと」：辞書が 出立＋ちと に切ったものは 出立ち（イデタチ）＋残り
      if (tokens[i].surface_form === '出立' && tokens[i + 1] && /^ち/.test(tokens[i + 1].surface_form) && tokens[i + 1].surface_form.length <= 3) {
        res.push({ ...tokens[i], surface_form: '出立ち', basic_form: '出立ち', pos: '名詞', pos_detail_1: '一般', reading: 'イデタチ', pronunciation: 'イデタチ' });
        const r = tokens[i + 1].surface_form.slice(1);
        if (r) res.push({ ...tokens[i + 1], surface_form: r, basic_form: r, pos: '助詞', pos_detail_1: r === 'と' ? '格助詞' : '係助詞', reading: toKatakana(r), pronunciation: toKatakana(r) });
        i++; continue;
      }
      // 「みすず書房」「ミネルヴァ書房」：辞書の1語の出版社の名は、名前と 書房 を区切る（ミスズ ショボー 27、ミネルヴァ ショボー 25）
      if (/^.{2,}書房$/.test(tokens[i].surface_form) && tokens[i].pos_detail_1 === '固有名詞' && tokens[i].reading && /ショボウ$/.test(tokens[i].reading)) {
        const t0 = tokens[i], nr = t0.reading.slice(0, -4), np = (t0.pronunciation && t0.pronunciation !== '*' ? t0.pronunciation : t0.reading).replace(/ショボ[ウー]$/, '');
        res.push({ ...t0, surface_form: t0.surface_form.slice(0, -2), basic_form: t0.surface_form.slice(0, -2), reading: nr, pronunciation: np },
          { ...t0, surface_form: '書房', basic_form: '書房', pos_detail_1: '一般', pos_detail_2: '*', reading: 'ショボウ', pronunciation: 'ショボー' });
        continue;
      }
      // 「入所一時的に」：辞書が 一（数）＋時＋的 に分けたものは 一時的（イチジテキ）
      if (tokens[i].surface_form === '一' && tokens[i].pos_detail_1 === '数' && tokens[i + 1] && tokens[i + 1].surface_form === '時' && tokens[i + 2] && tokens[i + 2].surface_form === '的') {
        res.push({ ...tokens[i], surface_form: '一時的', basic_form: '一時的', pos: '名詞', pos_detail_1: '形容動詞語幹', pos_detail_2: '*', reading: 'イチジテキ', pronunciation: 'イチジテキ' });
        i += 2; continue;
      }
      // 「もうこの」：辞書が もうこ（蒙古）＋の に分けたひらがなは、もう＋この（モー コノ 54：6）
      if (tokens[i].surface_form === 'もうこ' && tokens[i + 1] && tokens[i + 1].surface_form === 'の' && !(tokens[i + 2] && /^(人|国|族|語|軍|帝国|高原|斑)/.test(tokens[i + 2].surface_form))) {
        res.push({ ...tokens[i], surface_form: 'もう', basic_form: 'もう', pos: '副詞', pos_detail_1: '一般', pos_detail_2: '*', reading: 'モウ', pronunciation: 'モー' },
          { ...tokens[i + 1], surface_form: 'この', basic_form: 'この', pos: '連体詞', pos_detail_1: '*', pos_detail_2: '*', reading: 'コノ', pronunciation: 'コノ' });
        i++; continue;
      }
      // 「千葉県知事」「大阪府知事」：辞書の1語 県知事・府知事 は、前の地名に 県・府 を付けて 知事 と区切る（チバケン チジ。点字データ 74：1、アイチケン チジ 9：0）
      if (/^(県知事|府知事)$/.test(tokens[i].surface_form) && res.length && res[res.length - 1].pos_detail_2 === '地域' && /^[一-鿿々]+$/.test(res[res.length - 1].surface_form)) {
        const pv = res.pop(), k = tokens[i].surface_form[0], kr = k === '県' ? 'ケン' : 'フ';
        const pr = x => (x.pronunciation && x.pronunciation !== '*' ? x.pronunciation : x.reading);
        res.push({ ...pv, surface_form: pv.surface_form + k, basic_form: pv.surface_form + k, reading: pv.reading + kr, pronunciation: pr(pv) + kr },
          { ...tokens[i], surface_form: '知事', basic_form: '知事', pos: '名詞', pos_detail_1: '一般', reading: 'チジ', pronunciation: 'チジ' });
        continue;
      }
      // 「広島市立大学」：辞書の1語の 〜市立大学・〜県立病院 などは、地名・市立・大学 に分ける（ナゴヤ シリツ ダイガク 54：0）
      {
        const m = /^([一-鿿々]{1,6}?)(市立|県立|府立|都立|町立|村立|区立)(大学|短期大学|高等学校|高校|中学校|小学校|病院|図書館|美術館|博物館|動物園|植物園|体育館)$/.exec(tokens[i].surface_form);
        const RT = { __proto__: null, 市立: 'シリツ', 県立: 'ケンリツ', 府立: 'フリツ', 都立: 'トリツ', 町立: 'チョウリツ', 村立: 'ソンリツ', 区立: 'クリツ' };
        const RS = { __proto__: null, 大学: 'ダイガク', 短期大学: 'タンキダイガク', 高等学校: 'コウトウガッコウ', 高校: 'コウコウ', 中学校: 'チュウガッコウ', 小学校: 'ショウガッコウ', 病院: 'ビョウイン', 図書館: 'トショカン', 美術館: 'ビジュツカン', 博物館: 'ハクブツカン', 動物園: 'ドウブツエン', 植物園: 'ショクブツエン', 体育館: 'タイイクカン' };
        const rd0 = tokens[i].reading || '';
        if (m && rd0.endsWith(RT[m[2]] + RS[m[3]]) && rd0.length > (RT[m[2]] + RS[m[3]]).length) {
          const xr = rd0.slice(0, rd0.length - (RT[m[2]] + RS[m[3]]).length);
          const lp = r => r.replace(/([オコゴソゾトドノホボポモヨロヲョォウクグスズツヅヌフブプムユルュゥヴ])ウ/g, '$1ー');
          const base = { ...tokens[i], pos: '名詞', word_type: 'KNOWN' };
          res.push({ ...base, surface_form: m[1], basic_form: m[1], pos_detail_1: '固有名詞', pos_detail_2: '地域', reading: xr, pronunciation: lp(xr) },
            { ...base, surface_form: m[2], basic_form: m[2], pos_detail_1: '一般', pos_detail_2: '*', reading: RT[m[2]], pronunciation: lp(RT[m[2]]) },
            { ...base, surface_form: m[3], basic_form: m[3], pos_detail_1: '一般', pos_detail_2: '*', reading: RS[m[3]], pronunciation: lp(RS[m[3]]) });
          continue;
        }
      }
      // 「姥ケ崎」「鶴ケ丘」：漢字と漢字のあいだの ケ・ヶ（数のあとは除く）は ガ と読み、地名として1語にする
      if (/^[ケヶ]$/.test(tokens[i].surface_form) && i > 0 && tokens[i + 1] && /^[一-鿿々]$/.test(tokens[i + 1].surface_form) && /[一-鿿々]$/.test(tokens[i - 1].surface_form) &&
        !/[一二三四五六七八九十百千〇何数幾]$/.test(tokens[i - 1].surface_form) && tokens[i - 1].pos === '名詞' && tokens[i - 1].pos_detail_1 !== '数' && res.length && res[res.length - 1] === tokens[i - 1] &&
        tokens[i + 1].reading && tokens[i + 1].reading !== '*' && tokens[i - 1].reading && tokens[i - 1].reading !== '*' && !/^(月|所|国|条|年|日|村|町)$/.test(tokens[i + 1].surface_form)) {
        const pv = res.pop(), nx = tokens[i + 1];
        const pr = x => (x.pronunciation && x.pronunciation !== '*' ? x.pronunciation : x.reading);
        res.push({ ...pv, surface_form: pv.surface_form + tokens[i].surface_form + nx.surface_form, basic_form: pv.surface_form + tokens[i].surface_form + nx.surface_form, pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: '地域', pos_detail_3: '一般', word_type: 'KNOWN',
          reading: pv.reading + 'ガ' + nx.reading, pronunciation: pr(pv) + 'ガ' + pr(nx) });
        i++; continue;
      }
      // 「保護者席」「傍聴者席」：接尾語（者）のあとの 席・欄・枠・票・簿・券 も接尾語として続ける（点字データ ホゴシャセキ。室・名 は辞書が接尾語にしている）
      if (tokens[i].pos === '名詞' && tokens[i].pos_detail_1 === '一般' && /^(席|欄|枠|票|簿|券)$/.test(tokens[i].surface_form) && i > 0 && tokens[i - 1].pos === '名詞' && tokens[i - 1].pos_detail_1 === '接尾' && /^[一-鿿]$/.test(tokens[i - 1].surface_form)) tokens[i] = { ...tokens[i], pos_detail_1: '接尾', pos_detail_2: '一般' };
      const t = tokens[i];
      // 「県内外から」「市内外の人」：県内＋外 は 県＋内外 として区切る（ケン ナイガイ。点字データ 14：1）
      if (/^(県内|市内|区内|町内|村内|都内|府内|道内|国内)$/.test(t.surface_form) && tokens[i + 1] && tokens[i + 1].surface_form === '外' && !(tokens[i + 2] && /^[一-鿿]/.test(tokens[i + 2].surface_form))) {
        const head = t.surface_form[0], hr = { 県: 'ケン', 市: 'シ', 区: 'ク', 町: 'チョー', 村: 'ソン', 都: 'ト', 府: 'フ', 道: 'ドー', 国: 'コク' }[head];
        res.push({ ...t, surface_form: head, basic_form: head, reading: hr, pronunciation: hr, pos: '名詞', pos_detail_1: '一般' }, { ...tokens[i + 1], surface_form: '内外', basic_form: '内外', reading: 'ナイガイ', pronunciation: 'ナイガイ', pos: '名詞', pos_detail_1: '一般' });
        i++; continue;
      }
      // 「埋立て」「手当て」：送りがなを省いた形の語（埋立 ウメタテ）に続く送りがなの1字は、読みに入っているので語に含める（ウメタテテ にしない）
      if (t.pos === '名詞' && /^[一-鿿々]{2,}$/.test(t.surface_form) && t.reading && t.reading !== '*' && tokens[i + 1] && /^[てみきけげいりちえせれめべびぎじずつくうるむぶすぐ]$/.test(tokens[i + 1].surface_form) && tokens[i + 1].pos !== '動詞' &&
        t.reading.slice(-1) === toKatakana(tokens[i + 1].surface_form) && !(tokens[i + 2] && /^[ぁ-ゖ]/.test(tokens[i + 2].surface_form) && tokens[i + 2].pos !== '助詞' && tokens[i + 2].pos !== '助動詞')) {
        res.push({ ...t, surface_form: t.surface_form + tokens[i + 1].surface_form, basic_form: t.surface_form + tokens[i + 1].surface_form });
        i++; continue;
      }
      // 「この ABC は、」：英字の語のあとの空白に続く は・へ を、辞書が感動詞にすることがある。名詞のあとの は・へ は助詞（ワ・エ）
      if (/^(は|へ)$/.test(t.surface_form) && t.pos === '感動詞' && tokens[i + 1] && /^(、|,|，|。|の|も)$/.test(tokens[i + 1].surface_form)) {
        let k = res.length - 1; while (k >= 0 && res[k].pos === '記号' && res[k].pos_detail_1 === '空白') k--;
        if (k >= 0 && res[k].pos === '名詞') { const pr = t.surface_form === 'は' ? 'ワ' : 'エ'; res.push({ ...t, pos: '助詞', pos_detail_1: '係助詞', pos_detail_2: '*', reading: t.surface_form === 'は' ? 'ハ' : 'ヘ', pronunciation: pr }); continue; }
      }
      // 歴史的仮名遣いの 云ふ・言ふ・云ひ・云へ・云は（辞書は 云＋ふ に分けて ウン フ と読む）。口語文は現代の読みで書く
      // （千葉県文書館の点字：「云ふのに」イウノニ。読みの表も 思ふ → オモウ）
      if (/^(云|言)$/.test(t.surface_form) && t.pos === '名詞' && tokens[i + 1] && /^(ふ|ひ|へ|は)$/.test(tokens[i + 1].surface_form) &&
        (t.surface_form === '云' || tokens[i + 1].surface_form !== 'は' || (tokens[i + 2] && /^(な|ず|ぬ|れ|せ|う|む)/.test(tokens[i + 2].surface_form)))) {
        const k = tokens[i + 1].surface_form, rd = { ふ: 'イウ', ひ: 'イイ', へ: 'イエ', は: 'イワ' }[k], cf = { ふ: '基本形', ひ: '連用形', へ: '仮定形', は: '未然形' }[k];
        const n2 = tokens[i + 2];
        // 云ひ出した：あとの動詞（出す・切る…）と1語にする（イイダシタ）
        if (k === 'ひ' && n2 && n2.pos === '動詞' && n2.pos_detail_1 === '非自立') {
          const r2 = n2.reading && n2.reading !== '*' ? n2.reading : toKatakana(n2.surface_form), p2 = n2.pronunciation && n2.pronunciation !== '*' ? n2.pronunciation : r2;
          res.push({ ...n2, surface_form: t.surface_form + k + n2.surface_form, pos_detail_1: '自立', reading: rd + r2, pronunciation: rd + p2 }); i += 2; continue;
        }
        res.push({ ...t, surface_form: t.surface_form + k, basic_form: '言う', pos: '動詞', pos_detail_1: '自立', pos_detail_2: '*', conjugated_type: '五段・ワ行促音便', conjugated_form: cf, reading: rd, pronunciation: rd }); i++;
        // 云はない：ない は助動詞（イワナイ）
        if (k === 'は' && n2 && n2.surface_form === 'ない' && n2.pos === '形容詞') { res.push({ ...n2, pos: '助動詞', pos_detail_1: '*', reading: 'ナイ', pronunciation: 'ナイ', basic_form: 'ない' }); i++; }
        continue;
      }
      // 「斯う」（こう）・「宜い」（いい）：辞書が 斯＋うい・宜＋いわ に分ける
      if (t.surface_form === '斯' && tokens[i + 1] && /^う/.test(tokens[i + 1].surface_form)) {
        const rest = tokens[i + 1].surface_form.slice(1) + (tokens[i + 2] && tokens[i + 2].surface_form === 'う' && tokens[i + 1].surface_form === 'うい' ? 'う' : '');
        res.push({ ...t, surface_form: '斯う', basic_form: '斯う', pos: '副詞', pos_detail_1: '一般', pos_detail_2: '*', reading: 'コウ', pronunciation: 'コー' });
        if (rest === 'し') res.push({ ...tokens[i + 1], surface_form: 'し', basic_form: 'する', pos: '動詞', pos_detail_1: '自立', pos_detail_2: '*', reading: 'シ', pronunciation: 'シ' });
        else if (rest === 'いう' || rest === 'いふ') { res.push({ ...tokens[i + 1], surface_form: 'い' + rest.slice(1), basic_form: 'いう', pos: '動詞', pos_detail_1: '自立', pos_detail_2: '*', reading: 'イウ', pronunciation: 'イウ' }); i++; }
        else if (rest) res.push({ ...tokens[i + 1], surface_form: rest, reading: toKatakana(rest), pronunciation: toKatakana(rest) });
        i++; continue;
      }
      if (t.surface_form === '宜' && tokens[i + 1] && /^い/.test(tokens[i + 1].surface_form) && !/^いう/.test(tokens[i + 1].surface_form)) {
        const rest = tokens[i + 1].surface_form.slice(1);
        res.push({ ...t, surface_form: '宜い', basic_form: '宜い', pos: '形容詞', pos_detail_1: '自立', pos_detail_2: '*', reading: 'イイ', pronunciation: 'イイ' });
        if (rest) res.push({ ...tokens[i + 1], surface_form: rest, basic_form: rest, pos: '助詞', pos_detail_1: '終助詞', pos_detail_2: '*', reading: toKatakana(rest), pronunciation: toKatakana(rest) });
        i++; continue;
      }
      // 歴史的仮名遣いの やう（様）は ヨー（点訳ナビゲーター：青みたるやうに アヲミタルヨーニ）
      if (t.surface_form === 'やう' && t.pos === '名詞') { res.push({ ...t, reading: 'ヨウ', pronunciation: 'ヨー' }); continue; }
      // 歴史的仮名遣いの さう・かう（そう・こう）：さうして ソーシテ、かうして コーシテ（辞書は さ＋うし＋て、かう（買う）に分ける）
      if (t.surface_form === 'さ' && tokens[i + 1] && /^う/.test(tokens[i + 1].surface_form) && !(res.length && /[ぁ-ゖ]$/.test(res[res.length - 1].surface_form) && !/^(助詞|助動詞)$/.test(res[res.length - 1].pos))) {
        const rest = tokens[i + 1].surface_form.slice(1), pv = res[res.length - 1];
        // 文の頭の「さうして」（そして）は1語（ソーシテ：点訳ナビゲーター）
        if (rest === 'し' && tokens[i + 2] && tokens[i + 2].surface_form === 'て' && (!pv || pv.pos === '記号') && !(tokens[i + 3] && /^(動詞|助動詞)$/.test(tokens[i + 3].pos))) {
          res.push({ ...t, surface_form: 'さうして', basic_form: 'さうして', pos: '接続詞', pos_detail_1: '*', pos_detail_2: '*', reading: 'ソウシテ', pronunciation: 'ソーシテ' }); i += 2; continue;
        }
        // 寒さうに：形容詞・動詞のあとは 様子の そう（サムソーニ）
        const after = !!(pv && (/^(形容詞|動詞|助動詞)$/.test(pv.pos) || pv.pos_detail_1 === '形容動詞語幹'));
        res.push({ ...t, surface_form: 'さう', basic_form: 'さう', pos: after ? '名詞' : '副詞', pos_detail_1: after ? '接尾' : '一般', pos_detail_2: after ? '助動詞語幹' : '*', reading: 'ソウ', pronunciation: 'ソー' });
        if (rest === 'に' || rest === 'な') { res.push({ ...tokens[i + 1], surface_form: rest, basic_form: rest, pos: '助詞', pos_detail_1: '副詞化', pos_detail_2: '*', reading: toKatakana(rest), pronunciation: toKatakana(rest) }); i++; continue; }
        if (rest === 'し') res.push({ ...tokens[i + 1], surface_form: 'し', basic_form: 'する', pos: '動詞', pos_detail_1: '自立', pos_detail_2: '*', reading: 'シ', pronunciation: 'シ' });
        else if (rest) res.push({ ...tokens[i + 1], surface_form: rest, reading: toKatakana(rest), pronunciation: toKatakana(rest) });
        i++; continue;
      }
      // 歴史的仮名遣いの いふ（言う）：イウ
      if (t.surface_form === 'いふ' && t.pos === '名詞') { res.push({ ...t, basic_form: 'いう', pos: '動詞', pos_detail_1: '自立', pos_detail_2: '*', reading: 'イウ', pronunciation: 'イウ' }); continue; }
      if (t.surface_form === 'かう' && t.pos === '動詞' && tokens[i + 1] && /^(し|して|いふ|云|言|なる|なっ|なれ|する|まで|も|は|だ|で|いう)/.test(tokens[i + 1].surface_form)) {
        res.push({ ...t, basic_form: 'かう', pos: '副詞', pos_detail_1: '一般', pos_detail_2: '*', reading: 'コウ', pronunciation: 'コー' }); continue;
      }
      // 値する・恋する は 名詞＋する に分ける（アタイ スル、コイ スル：点訳ナビゲーター。点字データ アタイ スル 60：17、コイ シテ 35：16）
      // 「恋してしまった」：辞書は 恋し（形容詞）＋て に分けるが、恋＋して
      if ((t.pos === '動詞' && /^(値する|恋する)$/.test(t.basic_form) && /^(値|恋)[さしすせ]/.test(t.surface_form)) ||
        (t.pos === '形容詞' && t.surface_form === '恋し' && tokens[i + 1] && /^(て|た|ちゃ|たり)$/.test(tokens[i + 1].surface_form))) {
        const head = t.surface_form[0], rest = t.surface_form.slice(1), hr = head === '値' ? 'アタイ' : 'コイ', rr = toKatakana(rest);
        res.push({ ...t, surface_form: head, basic_form: head, pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', reading: hr, pronunciation: hr });
        res.push({ ...t, surface_form: rest, basic_form: 'する', pos: '動詞', pos_detail_1: '自立', pos_detail_2: '*', reading: rr, pronunciation: rr });
        continue;
      }
      // 「一大発見」「一大事業」：一＋大〜 は 1ダイ＋〜（数1ダイ■ハッケン：点訳ナビゲーター）。一大事 は イチダイジ
      if (t.surface_form === '一' && t.pos_detail_1 === '数' && tokens[i + 1] && tokens[i + 1].pos === '名詞' && /^大[一-鿿]{2,}$/.test(tokens[i + 1].surface_form) && /^ダイ/.test(tokens[i + 1].reading || '') &&
        !(res.length && res[res.length - 1].pos_detail_1 === '数')) {
        const nx = tokens[i + 1], rd = nx.reading.slice(2), pr = (nx.pronunciation && nx.pronunciation !== '*' ? nx.pronunciation : nx.reading).slice(2);
        res.push({ ...t, surface_form: '一大', basic_form: '一大', pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', reading: 'イチダイ', pronunciation: 'イチダイ' });
        res.push({ ...nx, surface_form: nx.surface_form.slice(1), basic_form: nx.surface_form.slice(1), reading: rd, pronunciation: pr });
        i++; continue;
      }
      // 「障害児・者」：・のあとの 者 は シャ（ショーガイジ・シャ。厚労省の点字）
      const rq = res.filter(x => !(x.pos === '記号' && x.pos_detail_1 === '空白'));
      if (t.surface_form === '者' && t.pos === '名詞' && rq.length >= 2 && rq[rq.length - 1].surface_form === '・' && /児$/.test(rq[rq.length - 2].surface_form)) {
        res.push({ ...t, pos_detail_1: '一般', reading: 'シャ', pronunciation: 'シャ', fixKana: 'シャ' }); continue;
      }
      // 「仲のいい者」：辞書は いい（言い）＋者（シャ）に分けるが、形容詞 いい＋者（モノ）
      if (t.surface_form === '者' && t.pos_detail_1 === '接尾' && res.length && res[res.length - 1].surface_form === 'いい' && res[res.length - 1].pos === '動詞') {
        const pv = res[res.length - 1]; res[res.length - 1] = { ...pv, pos: '形容詞', pos_detail_1: '自立', basic_form: 'いい' };
        res.push({ ...t, pos_detail_1: '非自立', pos_detail_2: '一般', reading: 'モノ', pronunciation: 'モノ' }); continue;
      }
      // 「親同士」「女同士」：同士 の前の 親・女・男 は オヤ・オンナ・オトコ（辞書は シン・ジョ に読む）
      if (/^(親|女|男)$/.test(t.surface_form) && tokens[i + 1] && /^(同士|どうし)$/.test(tokens[i + 1].surface_form)) {
        const rd = { 親: 'オヤ', 女: 'オンナ', 男: 'オトコ' }[t.surface_form];
        res.push({ ...t, pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', reading: rd, pronunciation: rd }); continue;
      }
      // 「東京行き」「博物館行き」：行き先の 行き は ユキ（ハクブツカンユキ、アノヨユキ：点訳ナビゲーター。点字データ トーキョーユキ 7：2）
      if (/^行き?$/.test(t.surface_form) && t.pos_detail_1 === '接尾' && t.pos_detail_2 === '地域') { res.push({ ...t, reading: 'ユキ', pronunciation: 'ユキ' }); continue; }
      // 「絵を描く」の 描く は カク（点字データ エヲ カク・カイ 94：54）。思い描く・力強く描く は エガク
      if (t.pos === '動詞' && t.basic_form === '描く' && /^エガ/.test(t.reading || '') && res.length >= 2 && res[res.length - 1].surface_form === 'を' &&
        /^(絵|漫画|マンガ|まんが|イラスト|似顔絵|挿絵|油絵|版画|水彩画|日本画|図|線|円|丸|地図|グラフ|字|文字|落書き|らくがき|設計図|図面|絵本|眉|まゆ|弧|曲線|直線|四角|三角)$/.test(res[res.length - 2].surface_form)) {
        const rd = 'カ' + t.reading.slice(2), pr = 'カ' + ((t.pronunciation && t.pronunciation !== '*' ? t.pronunciation : t.reading).slice(2));
        res.push({ ...t, reading: rd, pronunciation: pr }); continue;
      }
      // 「議会だより」「市政だより」：名詞＋だ＋より は広報の名前（ギカイダヨリ。辞書は だ＋より に分ける）
      if (t.surface_form === 'だ' && t.pos === '助動詞' && tokens[i + 1] && tokens[i + 1].surface_form === 'より' && res.length && res[res.length - 1].pos === '名詞' && !res[res.length - 1].isNumber) {
        res.push({ ...tokens[i + 1], surface_form: 'だより', pos: '名詞', pos_detail_1: '接尾', pos_detail_2: '一般', reading: 'ダヨリ', pronunciation: 'ダヨリ', basic_form: 'だより' }); i++; continue;
      }
      // 「なって了った」：て・で のあとの 了 は しまう（シマッタ。振り仮名注釈コーパス）。辞書は 了＋っ に分けるので1語にまとめる
      if (t.surface_form === '了' && res.length && /^(て|で)$/.test(res[res.length - 1].surface_form) && tokens[i + 1] && /^[っわいうえお]/.test(tokens[i + 1].surface_form)) {
        const nx = tokens[i + 1], rd = 'シマ' + toKatakana(nx.surface_form);
        res.push({ ...nx, surface_form: '了' + nx.surface_form, pos: '動詞', pos_detail_1: '非自立', reading: rd, pronunciation: rd, basic_form: '了う' }); i++; continue;
      }
      // 「一日中本を読む」：日・年のあとの人名の 中本・中村 などは 中（ジュー）＋ 残り に分ける
      if (t.pos_detail_2 === '人名' && /^中[一-鿿]$/.test(t.surface_form) && res.length && /^(日|年)$/.test(res[res.length - 1].surface_form) && res[res.length - 1].pos_detail_2 === '助数詞') {
        const w2 = res.length >= 2 ? res[res.length - 2].surface_form + res[res.length - 1].surface_form + '中' : '';
        if (w2 && WORD_READ[w2]) { res.splice(res.length - 2, 2); res.push({ surface_form: w2, pos: '名詞', pos_detail_1: '一般', reading: WORD_READ[w2], numWord: true }); } // 一日中 は読みの表の形に
        else res.push({ ...t, surface_form: '中', basic_form: '中', pos_detail_1: '接尾', pos_detail_2: '副詞可能', reading: 'ジュウ', pronunciation: 'ジュー' });
        const rest = t.surface_form.slice(1), RD = { 本: 'ホン', 村: 'ムラ', 田: 'タ', 山: 'ヤマ', 川: 'カワ', 野: 'ノ', 島: 'シマ', 井: 'イ', 西: 'ニシ', 谷: 'タニ', 畑: 'ハタケ', 原: 'ハラ', 森: 'モリ', 林: 'ハヤシ', 沢: 'サワ', 浜: 'ハマ', 道: 'ミチ', 寺: 'テラ', 宮: 'ミヤ', 根: 'ネ', 江: 'エ', 尾: 'オ' };
        const rr = RD[rest] || SOLO_KUN[rest] || rest;
        res.push({ ...t, surface_form: rest, basic_form: rest, pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', reading: rr, pronunciation: rr });
        continue;
      }
      // 「数万」「何万」「数百人」：数・何・幾＋十・百・千・万… は1語（スーマン、ナンマン。点字の手本 スーマン 28：11、ナンマン 64：0、スーセン 97：0）
      // 十 は数字で書く（スー10ニン 260：10、ナン10ネン 318：39、スー10マン 11：0）。数・何・幾 は後ろの数字に続ける
      if (/^(数|何|幾)$/.test(t.surface_form) && t.pos === '名詞' && tokens[i + 1] && tokens[i + 1].pos_detail_1 === '数' && tokens[i + 1].surface_form === '十') {
        const head = { 数: 'スー', 何: 'ナン', 幾: 'イク' }[t.surface_form];
        res.push({ ...t, pos: '名詞', pos_detail_1: '一般', reading: head, pronunciation: head, numPrefix: true }); continue;
      }
      if (/^(数|何|幾)$/.test(t.surface_form) && t.pos === '名詞' && tokens[i + 1] && tokens[i + 1].pos_detail_1 === '数' && /^[百千万億兆]$/.test(tokens[i + 1].surface_form)) {
        let j = i + 1, w = t.surface_form;
        const head = { 数: 'スー', 何: 'ナン', 幾: 'イク' }[t.surface_form];
        let rd = head;
        while (j < tokens.length && tokens[j].pos_detail_1 === '数' && /^[百千万億兆]$/.test(tokens[j].surface_form)) {
          const c = tokens[j].surface_form, first = j === i + 1;
          rd += c === '十' ? 'ジュー' : c === '百' ? (first && t.surface_form === '何' ? 'ビャク' : 'ヒャク') : c === '千' ? (first && t.surface_form === '何' ? 'ゼン' : 'セン') : c === '万' ? 'マン' : c === '億' ? 'オク' : 'チョー';
          w += c; j++;
        }
        // あとの助数詞の音（何百本 ナンビャッポン、何千本 ナンゼンボン）
        const lastC = w.slice(-1), cnt = tokens[j] && tokens[j].pos_detail_1 === '接尾' && COUNTER_SOUND[tokens[j].surface_form];
        const numTail = lastC === '百' ? 6 : /^[千万]$/.test(lastC) ? 3 : null;
        if (cnt && numTail === 6) rd = rd.replace(/ク$/, 'ッ');
        res.push({ ...t, surface_form: w, pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', reading: rd, pronunciation: rd, basic_form: w, numTail: cnt ? numTail : null }); i = j - 1; continue;
      }
      // 「名古屋市議会」「愛知県議会」：地名＋市議会 は 地名市＋議会 に分ける（ナゴヤシ ギカイ。点字の手本 ケン ギカイ 36：6、ク ギカイ 46：2）
      const mg = /^([市県区都府])議会$/.exec(t.surface_form);
      if (mg && res.length && res[res.length - 1].pos_detail_2 === '地域' && res[res.length - 1].pos === '名詞') {
        const pv = res[res.length - 1], rd = { 市: 'シ', 県: 'ケン', 区: 'ク', 都: 'ト', 府: 'フ' }[mg[1]];
        res[res.length - 1] = { ...pv, surface_form: pv.surface_form + mg[1], reading: (pv.reading || '') + rd, pronunciation: (pv.pronunciation || pv.reading || '') + rd, basic_form: pv.surface_form + mg[1] };
        res.push({ ...t, surface_form: '議会', reading: 'ギカイ', pronunciation: 'ギカイ', basic_form: '議会' }); continue;
      }
      // 「市長一行」：人や役職のあとの 一行 は イッコー（点字の手本 イッコー 512）
      if (t.surface_form === '一' && t.pos_detail_1 === '数' && tokens[i + 1] && tokens[i + 1].surface_form === '行' && res.length) {
        const pv = res[res.length - 1];
        if (pv.pos === '名詞' && !pv.isNumber && (pv.pos_detail_2 === '人名' || /(長|者|団|員|人|氏|様|さん|殿|臣|領|相|事|妻|家|表|使|陛下|殿下|ら|匠|王|皇|公|卿|君|僧|師|士|官|守|隊|軍|衆|奉行|巡見|大名|親王)$/.test(pv.surface_form))) {
          res.push({ ...t, surface_form: '一行', pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', reading: 'イッコウ', pronunciation: 'イッコー', basic_form: '一行' }); i++; continue;
        }
      }
      // 漢数字で始まる語（一晩中・一コマ・百人一首）は読みの表を先に見る（読みの直しの表の「一晩」より長い語を優先）
      if (t.pos === '名詞' && t.pos_detail_1 === '数' && /^[〇一二三四五六七八九十百千万]/.test(t.surface_form)) {
        let w0 = null, n0 = 0;
        for (const n of [4, 3, 2]) {
          if (i + n > tokens.length) continue;
          const w = tokens.slice(i, i + n).map(x => x.surface_form).join('');
          if (WORD_READ[w]) { w0 = w; n0 = n; break; }
        }
        if (w0) {
          let rd = WORD_READ[w0];
          // 「何人も、〜してはならない」（法令）は ナニビトモ。「友人が何人もいる」「何人もの」は ナンニンモ
          if (w0 === '何人も') { const pv = res[res.length - 1], nx = tokens[i + n0]; rd = (!pv || pv.pos === '記号') && !(nx && /^(の|いる|い|来|集|並)/.test(nx.surface_form)) ? 'ナニビトモ' : 'ナンニンモ'; }
          res.push({ surface_form: w0, pos: '名詞', pos_detail_1: '一般', reading: rd, numWord: true }); i += n0 - 1; continue;
        }
      }
      // 辞書が分けてしまう語（曹＋操 → ソーソー、振＋向い → フリムイ）は、読みの直しの表（FIX_M）の読みの1語にまとめる
      const fm = FIX_M.size ? FIX_M.get(t.surface_form[0]) : null;
      if (fm) {
        let hit = null, k = 0;
        for (const e of fm) {
          // 2語以上で、字の並びがちょうど同じになるところ（漢数字は1字ずつの語に分かれていることがある：二＋十＋歳）
          let acc = '';
          for (k = i; k < tokens.length && acc.length < e.joined.length; k++) acc += tokens[k].surface_form;
          k -= i;
          if (acc !== e.joined || k < 2) continue;
          // エンジンの語の表に決めた読みのある語（薬室 ヤクシツ）は、小説の読みの表より表のほうを使う
          if (Object.prototype.hasOwnProperty.call(WORD_READ, e.joined)) continue;
          const pv = res[res.length - 1], nx = tokens[i + k];
          const num = x => !!x && (x.isNumber || (x.pos === '名詞' && x.pos_detail_1 === '数'));
          if (num(pv) || num(nx)) continue;
          const comp = (pv && (pv.pos === '名詞' || pv.pos === '接頭詞')) || (nx && nx.pos === '名詞');
          if (e.cls.has(comp ? 'C' : 'A')) { hit = e; break; }
        }
        // エンジンの語の表にもっと長い語があるとき（看＋視＋人 の 看視人 カンシニン）は、そちらを使う
        if (hit) for (const n of [5, 4, 3]) if (n > k && i + n <= tokens.length && Object.prototype.hasOwnProperty.call(WORD_READ, tokens.slice(i, i + n).map(x => x.surface_form).join(''))) { hit = null; break; }
        if (hit) {
          const last = tokens[i + k - 1];
          // 動詞・形容詞で終わる語（振＋向い）は終わりの語の品詞のまま。名詞などは1つの名詞にする（百人＋町 の「接尾」は引き継がない）
          const pos = /^(動詞|形容詞)$/.test(last.pos) ? {} : { pos: '名詞', pos_detail_1: (t.pos_detail_1 === '固有名詞' || last.pos_detail_1 === '固有名詞') ? '固有名詞' : '一般' };
          res.push({ ...last, ...pos, surface_form: hit.joined, reading: hit.to, pronunciation: hit.to, fixKana: hit.to, word_type: 'KNOWN' });
          i += k - 1; continue;
        }
      }
      const isNum = t.pos === '名詞' && t.pos_detail_1 === '数';
      // 二重・三重は数字（2ジュー・3ジュー。日本点字委員会『日本の点字』：2ジュー 16・ニジュー 0）。一重・八重・二重まぶた（ヒトエ・ヤエ・フタエ）は仮名
      if (isNum && /^[一二三八]$/.test(t.surface_form) && tokens[i + 1] && /^重/.test(tokens[i + 1].surface_form) && (/^[二三]$/.test(t.surface_form) || tokens[i + 1].surface_form === '重')) {
        const n1 = tokens[i + 1], n2 = tokens[i + 2], d = t.surface_form;
        const futae = n1.surface_form === '重' && (d === '一' || d === '八' || (d === '二' && n2 && /^(まぶた|瞼|あご|顎)/.test(n2.surface_form)));
        const tail = n1.pronunciation && n1.pronunciation !== '*' ? n1.pronunciation : n1.reading && n1.reading !== '*' ? n1.reading : 'ジュー';
        const rd = futae ? { '一': 'ヒトエ', '二': 'フタエ', '八': 'ヤエ' }[d] : (d === '二' ? '2' : '3') + tail;
        res.push({ surface_form: d + n1.surface_form, pos: '名詞', pos_detail_1: '一般', reading: rd, pronunciation: rd });
        i++; continue;
      }
      if (isNum && /^[0-9〇零一二三四五六七八九十百千万億兆.,]+$/.test(t.surface_form)) {
        let surf = t.surface_form;
        for (;;) {
          const n1 = tokens[i + 1], n2 = tokens[i + 2];
          const isNumTok = t2 => t2 && t2.pos === '名詞' && t2.pos_detail_1 === '数' && /^[0-9〇零一二三四五六七八九十百千万億兆.,]+$/.test(t2.surface_form);
          if (isNumTok(n1)) { i++; surf += n1.surface_form; continue; }
          // 1,000 や 3.14 のように、カンマ・小数点で分かれた数をつなぐ
          if (n1 && /^[,.]$/.test(n1.surface_form) && n2 && /^[0-9]+$/.test(n2.surface_form) && /[0-9]$/.test(surf)) { i += 2; surf += n1.surface_form + n2.surface_form; continue; }
          break;
        }
        // 概数：となりあう1けたの漢数字（二三・四五・十五六・二三十）は、2つの数に分けて数符を書き直す（点字の手本：⠼⠃⠼⠉ 1,660）。
        // 一九四五 のような位取りの書き方（3字以上つづく）は分けない
        const KD = '一二三四五六七八九';
        let sp = -1;
        const pv0 = res[res.length - 1], nx0 = tokens[i + 1];
        if (!/[〇零0-9]/.test(surf) && !(pv0 && /^(明治|大正|昭和|平成|令和|第|号|西暦)$/.test(pv0.surface_form)) && !(nx0 && /^(号|条|項|款|号の)$/.test(nx0.surface_form))) {
          for (let p = 1; p < surf.length; p++) {
            const a = KD.indexOf(surf[p - 1]), b = KD.indexOf(surf[p]);
            if (a < 0 || b !== a + 1) continue;
            if (p >= 2 && KD.includes(surf[p - 2])) continue;
            if (!/^[一二三四五六七八九][十百千万]?$/.test(surf.slice(p))) continue;
            sp = p; break;
          }
        }
        if (sp > 0) {
          res.push({ surface_form: surf.slice(0, sp), pos: '名詞', pos_detail_1: '数', isNumber: true, reading: '*', word_position: t.word_position });
          res.push({ surface_form: '・', pos: '記号', pos_detail_1: '一般', approxSep: true, reading: '・' });
          res.push({ surface_form: surf.slice(sp), pos: '名詞', pos_detail_1: '数', isNumber: true, approxNum: true, reading: '*' });
          continue;
        }
        // 「二、三日」「十四、五」「五、六十人」「七、八万」：読点でつないだ およその数（となりあう数）は、読点を書かずに
        // それぞれに数符を書いて続ける（重ね数字 2・3ニチ）。文部科学省『点字学習指導の手引』第6章「およその数など」：
        // 数２数３（二、三）・数１４数５（十四、五）・数７数８マン（七、八万）・数３数４カ（三、四日）。
        // 点字データ 2・3ニチ 29：2、2・3ド 13：0、2・3ネン 9：0、2・3ニン 8：0、2・3ポ 4：0、3・4カ 6：1。
        // 「小学1、2年生」「1、2歳児」「地下1、2階」「第一、二条」「6月1、2日」は並べた数（およその数でない）なので読点のまま（1、 2ネンセイ 3：0）
        const r1 = res[res.length - 1], r2 = res[res.length - 2], r3 = res[res.length - 3];
        let ap = false;
        if (r1 && /^[、，]$/.test(r1.surface_form) && r2 && r2.isNumber && /^[0-9一二三四五六七八九十百千万]+$/.test(r2.surface_form)) {
          const dv = c => '一二三四五六七八九'.indexOf(c) + 1 || (/[0-9]/.test(c) ? +c : c === '十' ? 10 : -1);
          const a = dv(r2.surface_form.slice(-1)), b = dv(surf[0]);
          const arabic = /^[0-9]+$/.test(surf);
          const consec = a > 0 && b > 0 && (b === a + 1 || (a === 9 && /^(十|10)$/.test(surf))) && !(arabic && surf.length > 1 && surf !== '10');
          const nx = tokens[i + 1], nxs = nx ? nx.surface_form + ((tokens[i + 2] && tokens[i + 2].surface_form) || '') : '';
          const listy = /^(年生|歳児|才児|階|番|号|条|項|章|節|問|丁目|月|期|区|学年|類|級|段|部|編|巻|面|位|等|女|男)/.test(nxs) || (nx && /^[女男]/.test(nx.surface_form)) ||
            (r3 && /^(第|月|\/|／|No|NO|問|号|条)$/.test(r3.surface_form)) || r2.dateDay;
          // 算用数字（2、3回）は、およその数によく使う助数詞が続くときだけ
          const cnt = /^(回|人|日|度|歩|件|個|本|枚|杯|匹|頭|台|冊|軒|名|分|時間|週間|か月|カ月|ヶ月|ヵ月|箇月|年|倍|割|万|千|百|十|円|キロ|メートル|センチ|ミリ|秒|粒|切れ|口|行|ページ|頁|カ所|か所|箇所|ヶ所|往復|周|種類|品|曲|社|校|軒|語|歳|才)/.test(nxs) && !/^年生/.test(nxs);
          ap = consec && !listy && (!arabic || cnt) && !/[0-9]$/.test(r2.surface_form) === !arabic;
        }
        if (ap) {
          res[res.length - 1] = { surface_form: '・', pos: '記号', pos_detail_1: '一般', approxSep: true, reading: '・' };
          // 「四百五、六十人」：百・千のあとの およその数は、百・千を仮名で書いて区切る（数４ヒャク□数５数６０ニン。文部科学省の手引）
          const hm = /^([一二三四五六七八九]?)([百千])([一二三四五六七八九])$/.exec(r2.surface_form);
          if (hm && (hm[2] === '百' ? /十/.test(surf) : /百/.test(surf))) {
            const d = hm[1] ? '一二三四五六七八九'.indexOf(hm[1]) + 1 : 0;
            const unit = hm[2] === '百' ? ({ 3: 'ビャク', 6: 'ピャク', 8: 'ピャク' }[d] || 'ヒャク') : ({ 3: 'ゼン' }[d] || 'セン');
            const hk = (d ? String(d) : '') + unit;
            res.splice(res.length - 2, 1, { surface_form: hm[1] + hm[2], pos: '名詞', pos_detail_1: '一般', reading: hk, pronunciation: hk },
              { ...r2, surface_form: hm[3], lexBreak: true });
          }
        }
        res.push({ surface_form: surf, pos: '名詞', pos_detail_1: '数', isNumber: true, approxNum: ap, reading: '*', word_position: t.word_position });
        continue;
      }
      // 伏せ字（○○課 → ○○⠤カ、○月○日 → ○⠤ガツ ○⠤ニチ、○○が → ○○ ガ）：伏せ字は1語として前後を区切り、
      // すぐあとの接尾語・助数詞はつなぎ符でつなぐ（公式の点字データ：○○⠤カ・○○⠤バン・○○⠤チョー、○○ ガ・○○ ノ）
      if (/^[○△□╳]+$/.test(t.surface_form) && (t.pos === '記号' || t.pos === '名詞')) {
        let surf = t.surface_form;
        while (tokens[i + 1] && /^[○△□╳]+$/.test(tokens[i + 1].surface_form)) surf += tokens[++i].surface_form;
        // 姓のあとの名の伏せ字（山田○子）は、姓とつなぎ符でつながない（ヤマダ ○‐コ）
        if (res.length >= 2 && res[res.length - 1].surface_form === '‐' && res[res.length - 2].pos_detail_2 === '人名') res.pop();
        res.push({ surface_form: surf, pos: '名詞', pos_detail_1: '固有名詞', reading: '*', fuse: true });
        const n1 = tokens[i + 1];
        if (n1 && FUSE_SUFFIX.test(n1.surface_form)) { res.push({ ...n1, pos: '名詞', pos_detail_1: '接尾', fuseSuffix: true }); i++; }
        continue;
      }
      // 辞書で分かれてしまう語（対償 → 対＋償）を、決まった読みの1語にまとめる
      let joined = false;
      // 「労働省令」は辞書が「労働省＋令」に分けるので「ロードー ショーレイ」に直す
      if (/^.+省$/.test(t.surface_form) && t.surface_form.length >= 3 && tokens[i + 1] && tokens[i + 1].surface_form === '令') {
        const rd = (t.reading || '').replace(/ショウ$/, '');
        res.push({ ...t, surface_form: t.surface_form.slice(0, -1), reading: rd });
        res.push({ surface_form: '省令', pos: '名詞', pos_detail_1: '一般', reading: 'ショーレイ' });
        i++; continue;
      }
      // 「をもって」は助詞＋動詞に分ける（ヒトリヲ モッテ）
      if (t.surface_form === 'をもって' || t.surface_form === 'をもつて') {
        res.push({ surface_form: 'を', pos: '助詞', pos_detail_1: '格助詞', pos_detail_2: '一般', reading: 'ヲ', basic_form: 'を' });
        res.push({ surface_form: 'もって', pos: '動詞', pos_detail_1: '自立', reading: 'モッテ', basic_form: 'もって', fromRengo: true });
        continue;
      }
      // 「機関の長」「市町村長」の長（辞書が形容詞の語幹と見ることがある）はチョー
      if (t.surface_form === '長' && t.pos === '形容詞' && !(tokens[i + 1] && /^(い|く|かっ|さ|すぎ|けれ|き)/.test(tokens[i + 1].surface_form))) {
        const pn = res.length && res[res.length - 1].pos === '名詞' && !/^(の|その|この|当該)$/.test(res[res.length - 1].surface_form);
        res.push({ surface_form: '長', pos: '名詞', pos_detail_1: pn ? '接尾' : '一般', reading: 'チョウ', pronunciation: 'チョー' }); continue;
      }
      // 「或る夜」：辞書が 或＋る に分けるので1語（アル）にする
      if (t.surface_form === '或' && tokens[i + 1] && tokens[i + 1].surface_form === 'る') {
        res.push({ ...t, surface_form: '或る', pos: '連体詞', pos_detail_1: '*', reading: 'アル', pronunciation: 'アル' }); i++; continue;
      }
      // 「云うとおり」：辞書が と＋おり（居り）に分けるので、とおり（トオリ）にする
      if (t.surface_form === 'と' && t.pos === '助詞' && tokens[i + 1] && tokens[i + 1].surface_form === 'おり' && tokens[i + 1].pos === '動詞' && res.length && /^(動詞|助動詞)$/.test(res[res.length - 1].pos)) {
        const n2 = tokens[i + 2];
        if (!n2 || /^(、|。|だ|です|に|の|で|じゃ|でしょ|だっ|」)$/.test(n2.surface_form)) { res.push({ surface_form: 'とおり', pos: '名詞', pos_detail_1: '非自立', reading: 'トオリ', pronunciation: 'トオリ' }); i++; continue; }
      }
      // 「という日の」：辞書が 日 を固有名詞（ニチ）にすることがある。文の中の「〜日の・日に」はヒ
      if (t.surface_form === '日' && t.pos_detail_1 === '固有名詞' && res.length && /^(という|いう|た|る|だ|の)$/.test(res[res.length - 1].surface_form) && tokens[i + 1] && /^(の|に|は|が|を|も|、)$/.test(tokens[i + 1].surface_form)) {
        res.push({ ...t, pos_detail_1: '一般', reading: 'ヒ', pronunciation: 'ヒ' }); continue;
      }
      // 「一度声をかける」：数のあとの 声 は、辞書が接尾（ゴエ）にしても コエ と読んで区切る
      if (t.surface_form === '声' && t.pos_detail_1 === '接尾' && res.length && (res[res.length - 1].isNumber || /^[一二三四五六七八九十][度回]$/.test(res[res.length - 1].surface_form))) {
        res.push({ ...t, pos_detail_1: '一般', reading: 'コエ', pronunciation: 'コエ' }); continue;
      }
      // 「A君」「太郎君」の 君 は敬称のクン（辞書が キミ と読むことがある）
      if (t.surface_form === '君' && t.pos_detail_1 !== '接尾' && res.length && (isLatinWord(res[res.length - 1].surface_form) || res[res.length - 1].pos_detail_2 === '人名')) {
        res.push({ ...t, pos: '名詞', pos_detail_1: '接尾', pos_detail_2: '人名', reading: 'クン', pronunciation: 'クン' }); continue;
      }
      // 「開催し次の事項」：動詞のあとの 次 は接尾語でなく ツギ（日本点字委員会：カイサイシ ツギノ）
      if (t.surface_form === '次' && t.pos_detail_1 === '接尾' && res.length && res[res.length - 1].pos === '動詞') {
        res.push({ ...t, pos_detail_1: '一般', reading: 'ツギ', pronunciation: 'ツギ' }); continue;
      }
      // 代数の「環R」「体K」：辞書が接頭詞にした 環・体 のあとに大文字の名前が続くときは名詞（カン R と区切る）
      if (/^(?:環|体|群)$/.test(t.surface_form) && t.pos === '接頭詞' && tokens[i + 1] && /^[A-ZＡ-Ｚ]{1,2}$/.test(tokens[i + 1].surface_form)) { res.push({ ...t, pos: '名詞', pos_detail_1: '一般' }); continue; }
      // 「x＝tとおく」「aとおき」「bとおいて」：名詞・式のあとの ひらがなの とおく（遠い）は と＋おく（置く。数学の本にとても多い）
      if (t.basic_form === 'とおい' && t.pos === '形容詞' && /^とお[くきい]$/.test(t.surface_form) && res.length && res[res.length - 1].pos === '名詞') {
        const rest = t.surface_form.slice(1), cf = rest === 'おく' ? '基本形' : rest === 'おき' ? '連用形' : '連用タ接続';
        res.push({ ...t, surface_form: 'と', basic_form: 'と', pos: '助詞', pos_detail_1: '格助詞', pos_detail_2: '引用', conjugated_type: '*', conjugated_form: '*', reading: 'ト', pronunciation: 'ト' });
        res.push({ ...t, surface_form: rest, basic_form: 'おく', pos: '動詞', pos_detail_1: '自立', pos_detail_2: '*', conjugated_type: '五段・カ行イ音便', conjugated_form: cf, reading: toKatakana(rest), pronunciation: toKatakana(rest) });
        continue;
      }
      // 「三大改革」「３大緑地」「十大昔話」「三大都市」：数のあとの 大 は数に続けて、うしろの語と区切る（点字データ 3ダイ カイカクト、3ダイ リョクチ）
      // （「証拠物6 大福帳」のように数と 大 のあいだが空いているときは除く）
      if (/^大/.test(t.surface_form) && res.length && (res[res.length - 1].isNumber || res[res.length - 1].pos_detail_1 === '数') && !/^(第|何)$/.test((res[res.length - 2] || {}).surface_form || '') &&
        !(t.word_position && res[res.length - 1].word_position && t.word_position !== res[res.length - 1].word_position + (res[res.length - 1].surface_form || '').length)) {
        const nx = tokens[i + 1];
        if (t.surface_form === '大' && t.pos === '接頭詞' && nx && nx.pos === '名詞' && (nx.surface_form || '').length >= 2) {
          res.push({ ...t, pos: '名詞', pos_detail_1: '接尾', pos_detail_2: '助数詞', reading: 'ダイ', pronunciation: 'ダイ', attachPrev: true });
          tokens[i + 1] = { ...nx, lexBreak: true }; continue;
        }
        const rd0 = t.reading || '';
        if (t.pos === '名詞' && /^大[一-鿿]{2,}$/.test(t.surface_form) && /^ダイ/.test(rd0) && rd0.length >= 4) {
          const pr0 = t.pronunciation && t.pronunciation !== '*' ? t.pronunciation : rd0;
          res.push({ ...t, surface_form: '大', basic_form: '大', pos_detail_1: '接尾', pos_detail_2: '助数詞', reading: 'ダイ', pronunciation: 'ダイ', attachPrev: true },
            { ...t, surface_form: t.surface_form.slice(1), basic_form: t.surface_form.slice(1), pos_detail_1: '一般', reading: rd0.slice(2), pronunciation: pr0.slice(2), lexBreak: true });
          continue;
        }
      }
      // 「世直し帖」「楽隊帖」「あやし絵帖」：名詞のあとの 帖 は書き付けの チョー（日視連の目録の点字 ヨナオシチョー、ガクタイチョー、アヤシエチョー）。数のあとは ジョー（一帖）
      // （「つれづれ帖」「味くらべ帖」「謎解き帖」：ひらがなの語・動詞のあとも）
      if (t.surface_form === '帖' && t.pos === '名詞' && t.pos_detail_1 !== '接尾' && res.length && !res[res.length - 1].isNumber && res[res.length - 1].pos_detail_1 !== '数' &&
        (res[res.length - 1].pos === '名詞' || /^[ぁ-ゖ]{2,}$/.test(res[res.length - 1].surface_form || '') || res[res.length - 1].pos === '動詞')) {
        res.push({ ...t, pos_detail_1: '接尾', reading: 'チョウ', pronunciation: 'チョー', attachPrev: true }); continue;
      }
      // 「感謝し心より」：動詞のあとの 心 は接尾語（シン）でなく ココロ（愛盲時報の点字 カンシャシ ココロヨリ）
      // 「被災視覚障害者心のケア」：者 のあとの 心 も ココロ（日視連の目録の点字 ショーガイシャ ココロノ）
      if (t.surface_form === '心' && t.pos_detail_1 === '接尾' && res.length && (res[res.length - 1].pos === '動詞' || (res[res.length - 1].surface_form === '者' && res[res.length - 1].pos_detail_1 === '接尾' && tokens[i + 1] && tokens[i + 1].surface_form === 'の'))) {
        res.push({ ...t, pos_detail_1: '一般', reading: 'ココロ', pronunciation: 'ココロ' }); continue;
      }
      // 名詞のあとの「元」は接尾語（派遣元 ハケンモト）
      if (t.surface_form === '元' && t.pos === '接頭詞' && res.length && res[res.length - 1].pos === '名詞' && res[res.length - 1].pos_detail_2 !== '人名' &&
        !(res[res.length - 1].pos_detail_1 === '接尾' && res[res.length - 2] && res[res.length - 2].pos_detail_2 === '人名' && tokens[i + 1] && tokens[i + 1].pos === '名詞')) {
        res.push({ ...t, pos: '名詞', pos_detail_1: '接尾' }); continue;
      }
      // 「一条」「二項」のように1語になった漢数字＋条・項・号は、数字と分ける（ダイ1ジョー）
      const cm = /^([〇一二三四五六七八九十百千]+)([条項号章節款])$/.exec(t.surface_form);
      // 京都の通り・地名・家の名の 三条・四条・九条（三条通 サンジョードオリ、三条市、九条家、三条実美）は数にしない
      const JO = { __proto__: null, '一': 'イチ', '二': 'ニ', '三': 'サン', '四': 'シ', '五': 'ゴ', '六': 'ロク', '七': 'シチ', '八': 'ハチ', '九': 'ク', '十': 'ジュー' };
      const JO_NX = /^(市|町|村|区|通|通り|駅|大橋|橋|河原町|河原|大路|小路|坊|城|家|院|天皇|宮|殿|大宮|烏丸|堀川|京極|西洞院|東洞院|高倉|寺|川|線|口|畷|新地|大将|大納言|中納言|関白|摂政|左大臣|右大臣|太政大臣|内大臣|堀|油小路|室町|新町|富小路|麩屋町|寺町|兼実|道家|良経|教実|頼経|実美|実万|西実隆|為世|為定|為明|良基|師良|政嗣|尚経|稙通|晴良|昭実|政平)$/;
      const joPrevOk = !(res.length && /^(第|法|令|則|約|規程|規定|条例|憲章|憲法)$|(法|令|則|約)$/.test(res[res.length - 1].surface_form));
      if (cm && cm[2] === '条' && JO[cm[1]] && joPrevOk && tokens[i + 1] && (JO_NX.test(tokens[i + 1].surface_form) || tokens[i + 1].pos_detail_2 === '人名') && ![4, 3, 2].some(n => WORD_READ[tokens.slice(i, i + n).map(x => x.surface_form).join('')])) {
        const fam = tokens[i + 1].pos_detail_2 === '人名' || /^(家|院|天皇|宮|殿|大将|大納言|中納言|関白|摂政|左大臣|右大臣|太政大臣|内大臣)$/.test(tokens[i + 1].surface_form);
        res.push({ ...t, pos: '名詞', pos_detail_1: '固有名詞', pos_detail_2: fam ? '人名' : '地域', pos_detail_3: fam ? '姓' : '一般', reading: JO[cm[1]] + 'ジョウ', pronunciation: JO[cm[1]] + 'ジョー', jo: true });
        continue;
      }

      if (cm && ![4, 3, 2].some(n => i + n <= tokens.length && WORD_READ[tokens.slice(i, i + n).map(x => x.surface_form).join('')])) {
        res.push({ surface_form: cm[1], pos: '名詞', pos_detail_1: '数', isNumber: true, reading: '*' });
        res.push({ surface_form: cm[2], pos: '名詞', pos_detail_1: '接尾', reading: { '条': 'ジョウ', '項': 'コウ', '号': 'ゴウ', '章': 'ショウ', '節': 'セツ', '款': 'カン' }[cm[2]] });
        continue;
      }
      // 「引落口座が」：辞書が 引｜落口｜座が と、語の終わりの字と助詞を1語にしてしまったときは、表の語（引落口座）と助詞に分け直す
      if (/^[一-鿿々]$/.test(t.surface_form[0] || '')) {
        let split = null;
        for (const n of [4, 3, 2]) {
          if (i + n > tokens.length) continue;
          const lt = tokens[i + n - 1], m = /^(.+?)(が|は|を|に|の|も|と|で|へ|や)$/.exec(lt.surface_form);
          if (!m || !/^[一-鿿々]+$/.test(m[1]) || lt.pos === '助詞') continue;
          const w = tokens.slice(i, i + n - 1).map(x => x.surface_form).join('') + m[1];
          if (w.length >= 3 && WORD_READ[w] && !WORD_READ[w + m[2]]) { split = { n, w, part: m[2] }; break; }
        }
        if (split) {
          const rd = WORD_READ[split.w];
          res.push({ surface_form: split.w, pos: '名詞', pos_detail_1: '一般', pos_detail_2: '*', basic_form: split.w, reading: rd, pronunciation: rd });
          tokens[i + split.n - 1] = { ...tokens[i + split.n - 1], surface_form: split.part, basic_form: split.part, pos: '助詞', pos_detail_1: split.part === 'の' ? '連体化' : /^(は|も)$/.test(split.part) ? '係助詞' : split.part === 'や' ? '並立助詞' : '格助詞', pos_detail_2: '一般', pos_detail_3: '*', conjugated_type: '*', conjugated_form: '*', reading: toKatakana(split.part), pronunciation: split.part === 'は' ? 'ワ' : split.part === 'へ' ? 'エ' : toKatakana(split.part) };
          i += split.n - 2; continue;
        }
      }
      for (const n of [5, 4, 3, 2]) {
        const w = tokens.slice(i, i + n).map(x => x.surface_form).join('');
        if (i + n <= tokens.length && WORD_READ[w]) {
          if (NUM_GUARD.has(w) && res.length && res[res.length - 1].pos_detail_1 === '数') continue;
          // 「っていう」は って（助詞。前の語に続ける）＋ いう に分ける（断わろうっていう コトワローッテ イウ）
          if (w === 'っていう') {
            res.push({ surface_form: 'って', pos: '助詞', pos_detail_1: '格助詞', pos_detail_2: '引用', reading: 'ッテ', pronunciation: 'ッテ', basic_form: 'って' });
            res.push({ surface_form: 'いう', pos: '動詞', pos_detail_1: '自立', reading: 'イウ', pronunciation: 'イウ', basic_form: 'いう', conjugated_form: '基本形', fromRengo: true });
            i += n - 1; joined = true; break;
          }
          const nm = NAME_WORDS.has(w); // 人名として読む語は、あとの敬称を区切れるように人名の印をつける
          let rd = WORD_READ[w];
          // 「何人も、〜してはならない」（法令）は ナニビトモ。「友人が何人もいる」「何人もの」は ナンニンモ
          if (w === '何人も') { const pv = res[res.length - 1], nx = tokens[i + n]; rd = (!pv || pv.pos === '記号') && !(nx && /^(の|いる|い|来|集|並)/.test(nx.surface_form)) ? 'ナニビトモ' : 'ナンニンモ'; }
          // 「今何時か分かる？」「駐車場は何時まで開いてますか」：時刻をたずねる 何時 は ナンジ（何時までも・何時か必ず は イツ）
          let tsep = false;
          if (w === '何時まで' || w === '何時か') {
            const pv = res[res.length - 1], nx = tokens[i + n];
            tsep = !!(pv && /^(今|いま)$/.test(pv.surface_form));
            const rest = tokens.slice(i + n, i + n + 14).map(x => x.surface_form).join('').split(/[。！!]/)[0];
            if ((pv && /^(今|いま)$/.test(pv.surface_form)) || (w === '何時か' && nx && /^(分か|わか|知|教え|聞|訊|確かめ|言っ|調べ)/.test(nx.surface_form)) ||
              (w === '何時まで' && !(nx && /^(も|経|たっ|待)/.test(nx.surface_form)) && /(ですか|ますか|でしょうか|開|営業|やって|受付|受け付け|閉)/.test(rest))) rd = w === '何時まで' ? 'ナンジマデ' : 'ナンジカ';
          }
          // 形容詞で終わる語（幸多い）は形容詞のまま（あとの名詞と続けない：サチ オオイ トシ）
          const lt = tokens[i + n - 1], adj = !nm && lt && (lt.pos === '形容詞' || (/^(大らかな)$/.test(w)));
          // 辞書が動詞と分けなかった活用形（名の｜ら＋ない）：終わりの字から活用形を決め、あとの ない は助動詞にする（ナノラナイ）
          if (!adj && lt && lt.pos !== '動詞' && VERB_FORMS.has(w)) {
            const e = w[w.length - 1];
            const cf = /[らかさたなまわがば]/.test(e) ? '未然形' : /[りきしちにみぎび]/.test(e) ? '連用形' : /[っん]/.test(e) ? '連用タ接続' : /[れけせてねめえげべ]/.test(e) ? '仮定形' : '基本形';
            res.push({ surface_form: w, pos: '動詞', pos_detail_1: '自立', pos_detail_2: '*', conjugated_type: '五段', conjugated_form: cf, basic_form: w, reading: rd, pronunciation: rd });
            if (cf === '未然形' && tokens[i + n] && /^(ない|なかっ|なく|ず|ぬ|なきゃ|なけれ)$/.test(tokens[i + n].surface_form) && tokens[i + n].pos !== '助動詞') tokens[i + n] = { ...tokens[i + n], pos: '助動詞', pos_detail_1: '*' };
            i += n - 1; joined = true; break;
          }
          // 動詞＋た で終わる語（疲れ果てた）は動詞のまま（あとの名詞と続けない：ツカレハテタ ヒト）
          if (!adj && !nm && lt && lt.pos === '助動詞' && /^(た|だ)$/.test(lt.surface_form) && tokens[i + n - 2] && tokens[i + n - 2].pos === '動詞') {
            res.push({ surface_form: w, pos: '動詞', pos_detail_1: '自立', pos_detail_2: '*', conjugated_type: tokens[i + n - 2].conjugated_type, conjugated_form: '基本形', basic_form: w, reading: rd, pronunciation: rd });
            i += n - 1; joined = true; break;
          }
          if (!adj && lt && lt.pos === '動詞' && VERB_FORMS.has(w)) {
            res.push({ surface_form: w, pos: '動詞', pos_detail_1: '自立', pos_detail_2: '*', conjugated_type: lt.conjugated_type, conjugated_form: lt.conjugated_form, basic_form: w.slice(0, w.length - lt.surface_form.length) + lt.basic_form, reading: rd, pronunciation: rd });
            i += n - 1; joined = true; break;
          }
          res.push({ surface_form: w, pos: adj ? '形容詞' : '名詞', pos_detail_1: adj ? '自立' : nm ? '固有名詞' : '一般', pos_detail_2: nm ? '人名' : '*', conjugated_form: adj ? lt.conjugated_form : undefined, basic_form: adj ? w : undefined, nameWord: nm, reading: rd, wdr: rd !== WORD_READ[w] ? rd : undefined }); if (tsep) res[res.length - 1].timeSep = true; if (lt && lt.pos === '助詞' && tokens[i + n] && tokens[i + n].pos === '名詞') tokens[i + n] = { ...tokens[i + n], timeSep: true }; if (!adj && tokens[i + n] && /^(が|は|を|に|で|と|も|の|へ)$/.test(tokens[i + n].surface_form) && /^(接続詞|フィラー|感動詞)$/.test(tokens[i + n].pos)) tokens[i + n] = { ...tokens[i + n], pos: '助詞', pos_detail_1: '格助詞', pos_detail_2: '一般' }; i += n - 1; joined = true; break;
        }
      }
      if (joined) continue;
      // 連語の格助詞（に対して・について・として・という・による など）は、助詞と動詞の部分に分ける
      // （点字では「ニ タイシテ」「ト シテ」のように、動詞の部分を区切って書く）
      if (t.pos === '助詞' && t.pos_detail_2 === '連語') {
        // 「高いとかいう話」：とか＋いう（ト カイウ にしない）
        const mt = /^(とか)(いう|言う|いった|言った|いって|言って)$/.exec(t.surface_form);
        if (mt) {
          res.push({ surface_form: 'とか', pos: '助詞', pos_detail_1: '副助詞', pos_detail_2: '*', reading: 'トカ', pronunciation: 'トカ', basic_form: 'とか' });
          const rd2 = toKatakana(mt[2]).replace(/^ユ/, 'イ');
          res.push({ surface_form: mt[2], pos: '動詞', pos_detail_1: '自立', reading: rd2, pronunciation: rd2, basic_form: 'いう', fromRengo: true });
          continue;
        }
        const m = /^(に|と|を)(.+)$/.exec(t.surface_form);
        if (m && !/^(の|は|も|が|で|へ|から|まで|ほど|だけ|など|って|か|て)+$/.test(m[2]) && !(m[1] === 'を' && m[2] === 'して')) { // 「障害者をして」（させる相手）は続ける
          const rd = t.reading && t.reading !== '*' ? t.reading : toKatakana(t.surface_form);
          res.push({ surface_form: m[1], pos: '助詞', pos_detail_1: '格助詞', pos_detail_2: '一般', reading: rd.slice(0, 1), basic_form: m[1] });
          const pr = t.pronunciation && t.pronunciation !== '*' ? t.pronunciation.slice(1) : undefined;
          res.push({ surface_form: m[2], pos: '動詞', pos_detail_1: '自立', reading: rd.slice(1), pronunciation: pr, basic_form: m[2], fromRengo: true });
          continue;
        }
      }
      res.push(t);
    }
    return res;
  }

  // 漢数字の小さな数（三 → 3、十四 → 14、二十 → 20）。それ以外は NaN
  function smallKanjiNum(s) {
    const D = '一二三四五六七八九';
    if (s.length === 1 && D.includes(s)) return D.indexOf(s) + 1;
    const m = /^([二三四五六七八九]?)十([一二三四五六七八九]?)$/.exec(s);
    return m ? (m[1] ? D.indexOf(m[1]) + 1 : 1) * 10 + (m[2] ? D.indexOf(m[2]) + 1 : 0) : NaN;
  }
  function tokenKana(t, prev, next, opts) {
    const surf = t.surface_form;
    if (t.fixKana) return { kana: t.fixKana };
    // 「何の」「何と」「何で」「何人」「何種類」はナン（日本点字委員会：ナンノ 12・ナニノ 0）
    if (surf === '何' && t.reading === 'ナニ' && next && (/^(の|と|で|だ|です|でしょう|て|ぞ|なり|ら|でし|でしょ|なら|だっ|だろ|だい|な|だって|ていう|てい|って)$/.test(next.surface_form) || next.pos_detail_1 === '助数詞' ||
      /^(種類|人|回|度|年|日|時|時間|個|枚|本|冊|台|歳|才|月|週|か月|カ月|ヶ月|倍|番|階|件|分|秒|色|通り|割|点|位|社|校|曲|杯|匹|頭|羽|足|千|百|万|十|曜日|曜|時頃|名|組|軒|部|首|周|機|隻|錠|粒)$/.test(next.surface_form))) return { kana: 'ナン' };
    // 行（クダリ）は、文書の「行」（ツギノ ギョー、サ ギョー）。辞書のクダリはほとんど誤り（振り仮名注釈コーパス：ギョー 58・クダリ 0）
    if (surf === '行' && (t.reading === 'クダリ' || (prev && /^[ぁ-ゖァ-ヺ]$/.test(prev.surface_form)))) return { kana: 'ギョー' };
    // 盲は、熟語・並べた語の中ではモー（盲・ろう、大阪市盲、附属盲。日本点字委員会）。単独（盲の）は辞書の読みのまま
    if (surf === '盲' && ((prev && /^(名詞|接頭詞)$/.test(prev.pos) && !prev.isNumber) || (next && next.pos === '名詞' && next.pos_detail_1 !== '数') || (prev && /^[・、]$/.test(prev.surface_form)) || (next && /^[・、]$/.test(next.surface_form)))) return { kana: 'モー' };
    // 仮名はカナ。名前のあとの「（仮名）」だけカメイ
    if (surf === '仮名' && t.pos === '名詞') return { kana: prev && /^[（(]$/.test(prev.surface_form) && next && /^[）)]$/.test(next.surface_form) ? 'カメイ' : 'カナ' };
    // 「屡々」「愈々」が 屡＋々 に分かれて 屡 が シバシバ と読まれたとき：々 は読まない（シバシバシバシバ にしない）
    if (surf === '々' && prev && prev._kana && /^\p{Script=Han}$/u.test(prev.surface_form) && prev._kana.length >= 4 && prev._kana.length % 2 === 0 && prev._kana.slice(0, prev._kana.length / 2) === prev._kana.slice(prev._kana.length / 2)) return { kana: '' };
    if (surf === '々' && prev && prev._kana && /^\p{Script=Han}$/u.test(prev.surface_form)) return { kana: prev._kana };
    if (t.wd) return { kana: WEEKDAY[surf] };
    if (t.fuse) return { kana: surf };
    if (t.fuseSuffix) {
      const R0 = t.reading && t.reading !== '*' ? t.reading : null;
      return { kana: '‐' + (FUSE_READ[surf] || (R0 ? longVowel(R0, t.pronunciation && t.pronunciation !== '*' ? t.pronunciation : R0, false) : surf)) };
    }
    if (t.isNumber) {
      // 和語の数え方（一つ、二つ…）は仮名で書く
      if (next && next.surface_form === 'つ' && /^[一二三四五六七八九1-9]$/.test(surf)) return { kana: WAGO_TSU[KANJI_DIGIT[surf] || Number(surf)], eatNext: true };
      if (next && next.surface_form === '人' && (surf === '一' || surf === '二')) return { kana: surf === '一' ? 'ヒトリ' : 'フタリ', eatNext: true };
      // 「1組」「2組」はヒトクミ・フタクミ（公式：ヒトクミ 1311・1クミ 59）。「1年1組」（学級）は数字のまま
      if (next && next.surface_form === '組' && /^[一二12]$/.test(surf) && !(prev && /^(年|学年)$/.test(prev.surface_form))) return { kana: /^[一1]$/.test(surf) ? 'ヒトクミ' : 'フタクミ', eatNext: true };
      if (next && next.surface_form === '口' && /^[一二12]$/.test(surf)) return { kana: /^[一1]$/.test(surf) ? 'ヒトクチ' : 'フタクチ', eatNext: true };
      // 「1箱」「1袋」「1切れ」「1皿」「1株」「1房」「1束」は和語の ヒトハコ・ヒトフクロ…（点字データ ヒトハコ 25：1ハコ 0、ヒトフクロ 8：2、ヒトサラ 7：1、ヒトカブ 5：0、ヒトキレ 2：0）
      if (next && /^[一1]$/.test(surf) && WAGO_HITO[next.surface_form] && !(prev && /^([0-9０-９.．]|第)$/.test(prev.surface_form))) return { kana: 'ヒト' + WAGO_HITO[next.surface_form], eatNext: true };
      // 「1マス」「2マス」はヒトマス・フタマス（日本点字委員会の点字：ヒトマス 24・1マス 0）
      if (next && next.surface_form === 'マス' && /^[一二12]$/.test(surf)) return { kana: /^[一1]$/.test(surf) ? 'ヒトマス' : 'フタマス', eatNext: true };
      // 「4月1日」の日：1〜10日・20日は和語（ツイタチ・フツカ…ハツカ）、14日・24日は「14カ」、ほかは「15ニチ」
      if (next && next.surface_form === '日' && prev && prev.surface_form === '月' && /^[0-9]{1,2}$/.test(surf)) {
        const n = +surf;
        const W = { __proto__: null, 1: 'ツイタチ', 2: 'フツカ', 3: 'ミッカ', 4: 'ヨッカ', 5: 'イツカ', 6: 'ムイカ', 7: 'ナノカ', 8: 'ヨーカ', 9: 'ココノカ', 10: 'トオカ', 20: 'ハツカ' };
        return { kana: W[n] || (n === 14 || n === 24 ? n + 'カ' : n + 'ニチ'), eatNext: true, day: true };
      }
      // 月のない「5日」（週5日・5日間）も、2〜10日・20日は和語（イツカ）、14日・24日は「14カ」。漢数字（三日・十日・二十日）も同じ
      const dn = /^[0-9]{1,3}$/.test(surf) ? +surf : smallKanjiNum(surf);
      // 「1日（水）から」「毎月1日」：曜日の付いた・月ごとの 1日 は日付の ツイタチ（点字データ ツイタチ（曜日 1,856、マイツキ ツイタチ 12：2）。印は splitAfterTime で付ける
      if (dn === 1 && next && next.surface_form === '日' && (t.dateDay || (prev && /^(毎月|翌月|来月|今月|先月|同月)$/.test(prev.surface_form)))) return { kana: 'ツイタチ', eatNext: true, day: true };
      // 「第三日」「二、三日」「両三日」は数のまま（ダイ3ニチ、2、3ニチ）。「5日～6日」はイツカ～ムイカ
      // 概数（二三日 → 2・3ニチ）も数のまま。「三日め」の め は 目 と同じ
      // 「三、四日」：およその数のあとの 四日 は ヨッカ（数３数４カ。文部科学省の手引。点字データ 3・4カ 6：3・4ニチ 0）
      if (next && /^日間?$/.test(next.surface_form) && dn > 0 && dn % 10 === 4 && (t.approxNum || (prev && prev.approxSep))) return { kana: dn + 'カ' + (next.surface_form === '日間' ? 'カン' : ''), eatNext: true, day: true };
      if (next && /^日間?$/.test(next.surface_form) && dn > 0 && !t.approxNum && !(prev && (prev.approxSep || /^(月|第|両|数|幾)$/.test(prev.surface_form)))) {
        const n = dn, kan = next.surface_form === '日間' ? 'カン' : '';
        const W = { __proto__: null, 2: 'フツカ', 3: 'ミッカ', 4: 'ヨッカ', 5: 'イツカ', 6: 'ムイカ', 7: 'ナノカ', 8: 'ヨーカ', 9: 'ココノカ', 10: 'トオカ', 20: 'ハツカ' };
        if (W[n]) return { kana: W[n] + kan, eatNext: true, day: true };
        if (n === 14 || n === 24 || (n > 30 && n % 10 === 4)) return { kana: n + 'カ' + kan, eatNext: true, day: true }; // 34日間 34カカン（名古屋市会だより）
      }
      // 「第百号」「百分の一」の 百 は数字（ダイ100ゴー、100ブンノ 1。公式の点字）
      // 「百人」「百円」：ひとつだけの 百 も助数詞の前では数字（点字の手本：100ニン 324・ヒャクニン 8、100エン 359・ヒャクエン 1）。千円 はセンエン（名古屋 270：101）
      numberToKana.numCtx = /^[百千]$/.test(surf) && ((prev && prev.surface_form === '第') || (next && /^(号|分|分の|条|項)$/.test(next.surface_form)) ||
        (surf === '百' && next && next.pos === '名詞' && next.pos_detail_1 === '接尾' && /^(人|円|年|件|回|日|個|本|枚|歳|才|冊|匹|頭|台|点|名|社|校|種|戸|軒|度|周年|倍|通り)$/.test(next.surface_form)) ||
        // 百メートル・百キロ・百グラム も数字（点字データ 100メートル 132：16、100キロ 59：6、100グラム 10：0）
        (surf === '百' && next && /^(メートル|キロ|キロメートル|キログラム|グラム|リットル|センチ|センチメートル|ミリ|トン|ヘクタール|ページ|パーセント|ドル|ポンド|マイル|ヤード|フィート|インチ|カロリー|キロカロリー|ワット|ボルト|ミリリットル|メーター)$/.test(next.surface_form)));
      const k = numberToKana(surf);
      numberToKana.numCtx = false;
      if (k !== null) return { kana: k };
    }
    if (isLatinWord(surf) || /^[0-9.,]+$/.test(surf) || surf === '&') return { kana: surf };
    if (scriptOf(Array.from(surf)[0]) && Array.from(surf).every(ch => scriptOf(ch) || /\p{M}/u.test(ch))) return { kana: surf }; // 外国の文字（外国語として校正一覧に出す）
    if (Array.from(surf).every(c => PUNCT[c] || c === '\u02bc')) return { kana: surf }; // 記号（辞書が名詞と見ることもある）
    if (t.pos === '記号' || PUNCTS.has(surf) || OPEN_BRACKETS.has(surf) || CLOSE_BRACKETS.has(surf)) {
      // 辞書が記号と見た漢字（𩸽 など、拡張領域のまれな漢字）は、1字の読みの表で読む（要確認）
      if (/^\p{Script=Han}+$/u.test(surf)) { const ky = kanjiYomi(surf); return { kana: ky || surf, unresolved: true }; }
      if (/^[ァ-ヺーぁ-ゖ]+$/.test(surf)) return { kana: toKatakana(surf) };
      if (Array.from(surf).every(c => PUNCT[c] || c === '\u02bc')) return { kana: surf };
      if (t.reading && t.reading !== '*' && !PUNCT[surf] && !/[…‥―─—～〜]/.test(surf)) return { kana: t.reading };
      return { kana: surf };
    }
    if (COUNTER[surf] && prev && (isLatinWord(prev.surface_form) || prev.isNumber)) return { kana: COUNTER[surf] };
    // 数字のあとの「月」はガツ
    // 数のあとの「行」は行数（2行目 → 2ギョーメ、1行あける → 1ギョー アケル）
    if (surf === '行' && ((prev && prev.isNumber) || (next && next.surface_form === '目'))) return { kana: 'ギョー' };
    // 「3月を経過」「6月以内」のような期間はゲツ
    // 「11月を『あいさつ月間』」「3月をもって」は暦の月（ガツ）。を のあとが 経過・超え・要する などの期間のときだけゲツ（contextReading。点字データ 11ガツヲ 9：0、6ゲツヲ ケイカ）
    // 「k日かかる」「n人」：数を表す1字の文字のあとの 日・人 は助数詞（kニチ・nニン。数学の文章題）
    if (prev && /^[a-zA-Z]$/.test(prev.surface_form) && (surf === '日' || surf === '人') && !(next && /^[一-鿿]/.test(next.surface_form) && next.pos === '名詞' && !/^(間|後|前|目|分|以内|以上|ずつ)$/.test(next.surface_form))) return { kana: surf === '日' ? 'ニチ' : 'ニン' };
    if (prev && prev.isNumber && surf === '月') return { kana: next && /^(以内|以上|未満|間|後|ごと|毎|当たり|当り|あたり|超|経過)$/.test(next.surface_form) ? 'ゲツ' : 'ガツ' };
    // 数字のあとの助数詞は、最後の数字で読みが変わる（30分 → 30プン、3本 → 3ボン）
    // 漢数字（一本・三十分）も、数字に直した形で決める（点字の手本：1ポン 762・1ホン 0、30プン 524・30フン 0）
    const pnum = prev && prev.isNumber ? (/[0-9]$/.test(prev._kana || '') ? prev._kana : prev.surface_form) : '';
    // 音符・休符の「8分音符」「16分休符」は ブ（ハチブ オンプ。日本点字委員会の点字 8ブ・16ブ）
    if (prev && prev.isNumber && surf === '分' && next && /^(音符|休符|音|休|の音符|の休符)$/.test(next.surface_form)) return { kana: 'ブ' };
    if (prev && prev.isNumber && !prev._ate && COUNTER_SOUND[surf] && /[0-9]$/.test(pnum)) {
      const pn = pnum.replace(/[,，]/g, '');
      // 「0歩」：数の 0（ゼロ）は音が変わらない（ゼロホ。広報なごやの点字 0ホノ）。「1,000本」「3000本」：千で終わる数は 千 と同じ（センボン。点字データ 1センボン）
      if (/^0+$/.test(pn)) return { kana: COUNTER_SOUND[surf](2, false) };
      if (/[1-9]000$/.test(pn)) return { kana: COUNTER_SOUND[surf](3, false) };
      const d = +pnum.slice(-1), tens = /[0-9]0$/.test(pnum) && pnum.length > 1;
      return { kana: COUNTER_SOUND[surf](d, tens) };
    }
    if (prev && prev.numTail && COUNTER_SOUND[surf] && t.pos_detail_1 === '接尾') return { kana: COUNTER_SOUND[surf](prev.numTail, false) };
    // 何・万・千 のあとは 3 と同じ音（何本 ナンボン、何歩 ナンポ、一万本 1マンボン、千票 は手本どおり）
    if (prev && COUNTER_SOUND[surf] && t.pos_detail_1 === '接尾' && (prev.surface_form === '何' || (prev.isNumber && /(万|千|マン|セン)$/.test(prev._kana || prev.surface_form)) || (prev.pos_detail_1 === '数' && /^(万|千)$/.test(prev.surface_form)))) {
      return { kana: COUNTER_SOUND[surf](3, false) };
    }
    // 推量・意志の助動詞「う」は長音符（書こう → カコー）
    if (t.pos === '助動詞' && surf === 'う' && prev && prev._kana && (O_ROW.has(prev._kana.slice(-1)) || U_ROW.has(prev._kana.slice(-1)))) return { kana: 'ー' };
    if (t.pos === '助詞') {
      if (surf === 'は') return { kana: 'ワ' };
      if (surf === 'へ') return { kana: 'エ' };
    }
    // サ変名詞のあとの「人」はニン（相続人・代理人・申請人。公式 ソーゾクニン 22：0）、「済」はズミ（納付済）
    if (surf === '人' && t.pos_detail_1 === '接尾' && prev && prev.pos_detail_1 === 'サ変接続') return { kana: 'ニン' };
    if (surf === '済' && prev && prev.pos === '名詞') return { kana: 'ズミ' };
    if (surf === '歯茎' && ((next && /^(音|破裂|摩擦|鼻音|ふるえ|側面|接近|硬|閉鎖|吸着|弾音|破擦|接近音)/.test(next.surface_form)) || (prev && /^(後部|有声|無声|前部)$/.test(prev.surface_form)))) return { kana: 'シケイ' };
    if (t.wdr) return { kana: t.wdr }; // 前後で決めた読み（何人も）
    if (WORD_READ[surf] && !(NUM_GUARD.has(surf) && prev && prev.pos_detail_1 === '数')) return { kana: WORD_READ[surf] };
    // カタカナで書いてある語は、書いてあるとおり（ボウル → ボウル。辞書の発音 ボール にしない）
    if (/^[ァ-ヺ][ァ-ヺー]*$/.test(surf) && t.pos !== '助動詞') return { kana: surf.replace(/ヮ/g, 'ワ') };
    const R = t.reading && t.reading !== '*' ? t.reading : null;
    // 接続詞・あいさつ・副詞の「は」はワ（又は → マタワ、こんにちは → コンニチワ、さては → サテワ、時には → トキニワ）
    if (R && !t.laugh && (/^(接続詞|感動詞)$/.test(t.pos) || (t.pos === '副詞' && /ハ$/.test(R))) && /は$/.test(surf)) return { kana: longVowel(R, t.pronunciation && t.pronunciation !== '*' ? t.pronunciation : R, false).replace(/ハ$/, 'ワ') };
    if (R) {
      const P = t.pronunciation && t.pronunciation !== '*' ? t.pronunciation : R;
      // 辞書の発音に長音がない接尾語（一定量 の 量 リョウ）は、オ段・ウ段のあとのウを長音にする（公式：イッテイリョー）
      if (P === R && t.pos === '名詞' && t.pos_detail_1 === '接尾' && /^[一-鿿]$/.test(surf)) return { kana: lexPron(R) };
      return { kana: longVowel(R, P, t.pos === '動詞') };
    }
    // 辞書にない語（カタカナ語の区切りの中点はマスあけにする：ルイ・ブライユ → ルイ ブライユ。並べた語の中点は残す：アジア・ アジアパラ）
    if (/^[ぁ-ゖァ-ヺー・]+$/.test(surf)) { const ps = toKatakana(surf).split('・'); return { kana: ps.map((x, k) => k < ps.length - 1 ? x + (kataDotKeep(x, ps[k + 1]) ? '・ ' : ' ') : x).join('') }; }
    if (/^[A-Za-z0-9.,\u02bc]+$/.test(surf)) return { kana: surf };
    if (opts && opts.fallback) { const k = opts.fallback(surf); if (k) return { kana: k, unresolved: true }; }
    // それでも読めない字は、1字の漢字の読みの表（js/kanji-yomi.js）で読む（泳力 → エイリョク）。要確認に残す
    const ky = kanjiYomi(surf);
    if (ky) return { kana: ky, unresolved: true };
    return { kana: surf, unresolved: true };
  }

  function needsBreak(t, prev, ctx) {
    if (!prev) return false;
    if (t.surface_form === '一押し' && /^(あと|もう|後)$/.test(prev.surface_form || '')) return true; // あと 一押し（アト ヒトオシ）
    // 「＃なごやを歩こう」「#千種区みちくさフォトコン」：＃ のあとの語はあける（点字データ ＃ ナゴヤ 89：4）。ほかの決まりより先に見る
    if (/^[「『（(【〔［〈《]*[＃#]$/.test(prev.surface_form || '') && /^[ぁ-ゖァ-ヺ一-鿿々]/.test(t.surface_form || '')) return true;
    // 「あと半分」「あと半年で卒業」「あと半刻ぐらい」「あと少し」：残りの量を言う あと のあとは区切る（アト ハンブン。山本周五郎『赤ひげ診療譚』の点字 アト ハントキ）
    if (prev.surface_form === 'あと' && prev.pos === '名詞' && /^(半|数|何|幾)/.test(t.surface_form || '') && (t.pos === '名詞' || t.pos === '接頭詞')) return true;
    // 「元県点字図書館館長」「元職場の」「元ひめゆり学徒」：以前の、の意味の 元（モト）のあとは区切る（点字データ モト ケン、モト ショクバノ、モト カイコーシキヲ 19：元町 などの名前を除いて 0）
    // （元通り・元々 は1語。「元助が」のように1字の漢字のあとが助詞なら名前。の で始まる ひらがな（元のべか舟 の のべ）は区切らない）
    if (prev.surface_form === '元' && prev.pos === '接頭詞' && (prev.reading === 'モト' || prev.pronunciation === 'モト') && (t.pos === '名詞' || t.pos === '接頭詞' || (t.pos === '動詞' && /^[ぁ-ゖ]+$/.test(t.surface_form || ''))) && !/^(接尾|代名詞|数|非自立|固有名詞)$/.test(t.pos_detail_1) && !/^[ァ-ヺー]{1,2}$/.test(t.surface_form || '') &&
      !/^(通り|通|どおり|々|来|より|栓)$/.test(t.surface_form || '') && !/^の/.test(t.surface_form || '') && !(/^[一-鿿]$/.test(t.surface_form || '') && /^(が|は|を|に|の|から|も|と|へ|で|や)$/.test(ctx.nextSurf || ''))) return true;
    // 名前のあとの 他（ホカ）と、他（ホカ）のあとの数は区切る（日視連の目録の点字 モリスン ホカ、ホカ 2ヘン）
    if (t.surface_form === '他' && (/^[ァ-ヺー]{2,}$/.test(prev.surface_form || '') || prev.pos_detail_2 === '人名' || prev.nameWord) && (!ctx.nextSurf || /^(?:[―－—）)」』、。・ 　]|[0-9０-９〇一二三四五六七八九十]+$)/.test(ctx.nextSurf))) return true;
    if (prev.surface_form === '他' && !(ctx.pp && /^(その|この)$/.test(ctx.pp.surface_form)) && (t.pos_detail_1 === '数' || t.isNumber) && (!ctx.nextSurf || /^(編|篇|作|作品|冊|名|人|点|件|曲|話)/.test(ctx.nextSurf))) return true;
    if (/^[っッ]/.test(t.surface_form || '') && t.pos !== '記号' && prev.pos !== '記号' && !/[ 　]$/.test(prev.surface_form || '')) return false;
    // 「ざまぁ展開」「やばぁ案件」：小さい ぁ・ぃ… で終わる話し言葉の語のあとの漢字の名詞は区切る
    if (/[ぁぃぅぇぉ]$/.test(prev.surface_form || '') && /^[一-鿿]/.test(t.surface_form || '') && t.pos === '名詞') return true;
    // 小さい ゃ・ゅ・ょ・ぁ… で始まる語（辞書が しゅ・にょ・はっちゅ～ぶ を し＋ゅ に分けたもの）は、前の字と続ける（小さい字は語の頭にならない）
    if (/^[ぁぃぅぇぉゃゅょゎァィゥェォャュョヮ]/.test(t.surface_form || '') && t.pos !== '記号' && prev.pos !== '記号' && !/[ 　]$/.test(prev.surface_form || '')) return false;
    // ％（⠰⠏）のあとの語は区切る：外字符の続きと読まれないように（点字データ：％ のあとにかなが続く 1842：10。10％ ニ、3％ ゾー、50％ イジョー）
    if (/^[%％]$/.test(prev.surface_form || '') && !/^[、。，．・」』）)\]］〕】！？!?…‥ー～〜]/.test(t.surface_form || '') && t.pos !== '記号') return true;
    // 「1分の差」「3分の2の量」：辞書の1語「分の」（ブンノ・プンノ）のあとの名詞は区切る（の のあと）
    if (prev._wkDai) return true; // 「第１木 午前」：第＋数のあとの曜日の1字のあとは区切る
    // 「例の如く日が」：ごとく・ごとき（助動詞。辞書は名詞にすることがある）のあとの語は区切る
    if (/^(如く|如き|ごとく|ごとき)$/.test(prev.surface_form) && /^(名詞|動詞|形容詞|副詞|連体詞|接頭詞)$/.test(t.pos)) return true;
    if (prev.surface_form === '分の' && t.pos === '名詞' && !t.isNumber && t.pos_detail_1 !== '数' && !/^[0-9０-９一二三四五六七八九十百千]/.test(t.surface_form || '')) return true;
    // ＃7119・（#8000）：# のあとの数は続ける（点字データ：＃7119 282・# 7119 17）
    if (/[#＃]$/.test(prev.surface_form || '') && /^[0-9０-９]/.test(t.surface_form || '')) return false;
    // およそ 3分の1：およそ のあとは区切る（数の接頭詞でも）
    if (prev.surface_form === 'およそ' && prev.pos === '接頭詞' && /^(三分|半分|[一二三四五六七八九十百千]分)/.test((t.surface_form || '') + (ctx.nextSurf || ''))) return true;
    // 「このあと会議」「そのあとランチ」：この・その・あの＋あと のあとの名詞は区切る（コノ アト カイギ。後片付け アトカタヅケ のような1語ではない）
    if (prev.afterKono && t.pos === '名詞' && !['接尾', '非自立'].includes(t.pos_detail_1)) return true;
    // 「二人きり」「あれきり」「一度きり」：きり（だけ）は前の語に続ける（点字データ フタリキリ 154：1）
    if (t.surface_form === 'きり' && t.pos === '名詞' && t.pos_detail_1 === '非自立' && /^(名詞|代名詞|連体詞)$/.test(prev.pos)) return false;
    if (t.attachPrev) return false;
    // 「最高すぎる」「神すぎる」「天才すぎる」：名詞のあとの すぎる（度が過ぎる意味）は前に続ける（静かすぎる シズカスギル と同じ）
    if (/^すぎ/.test(t.surface_form || '') && t.pos === '動詞' && prev.pos === '名詞' && prev.pos_detail_1 !== '数' && !(prev.pos_detail_1 === '接尾' && /^(時|分|秒|日|年|月|歳|才|時間|時半|週|代|過ぎ)$/.test(prev.surface_form)) && !prev.isNumber) return false;
    // 「待っておったのじゃ」「わしじゃ」：文の中の じゃ（辞書が接続詞としたもの）は だ と同じで前に続ける。文の頭の じゃ（じゃあ行こう）は区切る
    if (/^じゃ[あぁー]?$/.test(t.surface_form || '') && t.pos === '接続詞' && prev.pos !== '記号' && !/^[\s　、。「『（]+$/.test(prev.surface_form || '')) return false;
    // 「黙れっつって」：っ のあとの つっ・つう（と言って を縮めた形）は続ける
    if (/[っッ]$/.test(prev.surface_form || '') && /^(つっ|つう|つー|つった|つーの|つうの)/.test(t.surface_form || '')) return false;
    if (prev.numPrefix) return false; // 数十・何十（スー10、ナン10）
    if (ctx.attachNext) return false;
    if (t.approxSep || prev.approxSep) return false; // 概数（2・3ニチ）
    if (prev.numWord && t.pos === '名詞' && !['接尾', '非自立'].includes(t.pos_detail_1)) return true; // 一度 声（1ド コエ）
    // 「今一度」：数で始まる語（一度 1ド）は、前の名詞と区切る（イマ 1ド。広報なごや点字版）。第・毎・約 などの数の接頭は続ける
    if (t.numWord && /^[0-9]/.test(t.reading || '') && prev.pos === '名詞' && !prev.isNumber && !['数', '接尾'].includes(prev.pos_detail_1) && !/^(第|約|毎|各|全|計|総|同|翌|前|満|数|何|十数|数十)$/.test(prev.surface_form)) return true;
    if (t.timeSep) return true; // 時の語のあとの短い名詞（アシタ イエニ）
    // 量のことば（たくさん・少し・みんな など）のあとの名詞は区切る（タクサン ユキガ、スコシ マエ、ミンナ ゲンキ）
    if (prev.pos === '名詞' && /^(たくさん|沢山|いっぱい|少し|すこし|ちょっと|全部|みんな|大勢|多少|結構|かなり|随分|ずいぶん|大分|だいぶ|ほとんど|大抵|たいてい|全然)$/.test(prev.surface_form) && t.pos === '名詞' && !['接尾', '非自立'].includes(t.pos_detail_1) && !t.isNumber) return true;
    if (prev.surface_form === 'と' && (!ctx.pp || ctx.pp.pos === '記号') && /^同時/.test(t.surface_form)) return true; // 文の頭の「と同時に」 ト ドージニ
    if (/^(ごと|毎)$/.test(t.surface_form) && t.pos === '名詞' && prev.pos === '動詞') return false; // 重ねるごとに カサネルゴトニ
    // 同士：2字までの語のあとは続ける（オヤドーシ 44：4、クニドーシ 4：0：点訳ナビゲーター）。前に動詞・形容詞があるとき（ハタラク オヤ ドーシ）と、
    // 長い語のあと（コドモ ドーシ 13：1、ナカマ ドーシ 11：0）は区切る
    if (/^(同士|どうし)$/.test(t.surface_form) && t.pos === '名詞' && prev.pos === '名詞' && !prev.isNumber) {
      // 前の語に連体修飾（隣の 国、働く 親）があれば区切る（トナリノ クニ ドーシ）。点字データの「続ける」表でも続けない
      const mod = !!(ctx.pp && (/^(動詞|形容詞|助動詞|連体詞)$/.test(ctx.pp.pos) || (ctx.pp.pos === '助詞' && ctx.pp.pos_detail_1 === '連体化')));
      const brk = !(Math.max(ctx.segMora || 0, ctx.prevMora || 0) <= 2 && !mod); // 視覚障害者 同士 は区切る（ショーガイシャ ドーシ）
      if (brk) ctx.markNoJoin = true;
      return brk;
    }
    // 名詞のあとの いっぱい・しだい は区切る（クチ イッパイ、ウン シダイ。点訳の間違い一覧）
    if (/^(いっぱい|一杯|しだい|次第)$/.test(t.surface_form) && t.pos_detail_1 === '接尾' && prev.pos === '名詞' && !prev.isNumber && !/^(精|目|手)$/.test(prev.surface_form) &&
      !(/^(しだい|次第)$/.test(t.surface_form) && (/^[一-鿿々]+[ぁ-ゖ]+$/.test(prev.surface_form) || /^(出来|到着|完成|終了|決定|確認|入手|判明|回復|準備)$/.test(prev.surface_form)))) return true; // 晴れしだい・到着次第 は続ける
    // 動詞のあとの 分（ブン）は区切る（タリナイ ブン）
    if (t.surface_form === '分' && t.pos_detail_1 === '接尾' && (prev.pos === '動詞' || prev.pos === '助動詞')) return true;
    // 「島社長さん」：1字の姓（辞書が普通名詞と見るもの）と肩書きは区切る（手引 第6章 シマ□シャチョーサン）
    if (/^(島|原|谷|関|堀|岡|坂|浜|星|泉|沢|柳|辻|宮|畑|寺|宗|堤)$/.test(prev.surface_form) && prev.pos_detail_1 === '一般' && /^(社長|副社長|会長|副会長|部長|課長|係長|校長|教頭|先生|監督|選手|議員|教授|准教授|理事長|理事|委員長|店長|所長|館長|院長|園長|局長|室長|主任|博士|署長|知事|市長|町長|村長|議長)$/.test(t.surface_form) && (!ctx.pp || !/^(名詞|接頭詞)$/.test(ctx.pp.pos) || ctx.pp.pos_detail_1 === '数')) return true;
    // 繰り返し言い聞かせた：副詞のように使う 繰り返し のあとは区切る
    if (/^(繰り返し|くりかえし)$/.test(prev.surface_form) && t.pos === '動詞') return true;
    // 事務室兼実験室：兼 のあとも区切る
    if (prev.surface_form === '兼' && prev.pos_detail_1 === '接続詞的' && !/^(助詞|助動詞)$/.test(t.pos)) return true;
    if (t.surface_form === '兼' && t.pos_detail_1 === '接続詞的' && prev.pos === '名詞' && prev.surface_form.length >= 2 && prev.pos_detail_1 !== '固有名詞') return true; // 室長兼地域… シツチョー ケン チイキ（データ） // お兼は オカネワ（名前のあとの助詞は続ける）
    // 死後何十年：時の語のあとの 何十・数十 は区切る
    if (prev.pos === '名詞' && prev.pos_detail_1 === '副詞可能' && t.numPrefix) return true;
    if (t.surface_form === '前' && t.pos === '名詞' && (/^(数|何|幾)(日|年|月|週|週間|か月|ヶ月|カ月|時間|分|秒|世紀|代|回|度)$/.test(prev.surface_form) ||
      (prev.pos_detail_1 === '接尾' && /^(日|年|月|週|週間|か月|ヶ月|カ月|時間|分|秒|世紀|代|回|度)$/.test(prev.surface_form) && ctx.pp && /^(数|何|幾)$/.test(ctx.pp.surface_form)))) return true; // 数日 前（スージツ マエ）
    if (TIME_WORDS.has(prev.surface_form) && /^(動詞|形容詞|副詞)$/.test(t.pos) && t.pos_detail_1 !== '非自立' && t.pos_detail_1 !== '接尾') return true; // 長年 悩んで
    // 「そのうちに」（やがて）は続ける（手本 ソノウチニ 189：12）。「そのうちの1人」「そのうち3人」（その中の）は区切る
    if (prev.surface_form === 'その' && /^(うち|内)$/.test(t.surface_form) && ctx.nextSurf === 'に') return false;
    // 文の終わりの「〜ですもの」「〜だもの」は続ける（点字の手本 ンデスモノ 287：1、ダモノ 820：218）
    if (t.surface_form === 'もの' && t.pos_detail_1 === '非自立' && prev.pos === '助動詞' && ((/^(です|ます|だ)$/.test(prev.surface_form) && (!ctx.nextSurf || /^[。」』）)！？!?…―]/.test(ctx.nextSurf))) ||
      (/^(ない|たい)$/.test(prev.surface_form) && (!ctx.nextSurf || /^[。！？!?]/.test(ctx.nextSurf))))) return false;
    // 点線（……）は前後を1マスあける（点字の手本：前をあける 41,929・続ける 20）。カッコの内側・句読点の前は続ける
    if (/^[…‥]+$/.test(t.surface_form) && !OPEN_BRACKETS.has(prev.surface_form) && !/^[…‥]+$/.test(prev.surface_form)) return true;
    // 語頭の省略の点線のあとの接尾語（…的考え → ⠂⠂⠂テキ：手引 第6章）は続ける
    if (/^[…‥]+$/.test(prev.surface_form) && !/^[…‥]+$/.test(t.surface_form) && !CLOSE_BRACKETS.has(t.surface_form) && !PUNCTS.has(t.surface_form) && !(/^(的|式|流|風|型|製)$/.test(t.surface_form) && t.pos_detail_1 === '接尾')) return true;
    // 棒線（――）のあとも1マスあける（点字の手本：あける 32,190・続ける 1,151）
    if (/^[―─—]+$/.test(prev.surface_form) && !/^[―─—]+$/.test(t.surface_form) && !CLOSE_BRACKETS.has(t.surface_form) && !PUNCTS.has(t.surface_form)) return true;
    const surf = t.surface_form, p = t.pos, d1 = t.pos_detail_1;
    const ps = prev.surface_form;
    // 「FAX252-0742」「TEL052-…」「ID123456」：見出しの略語のあとの番号は区切る（点字データ FAX 0 132：0、TEL 0 42：0、ID 1 185：1）
    if (t.isNumber && /^(FAX|Fax|fax|TEL|Tel|tel|ID)$/.test(ps)) return true;
    // A4・B5 のように英字にすぐ続く数字は続ける
    if (t.isNumber && /^[A-Za-z]+$/.test(ps) && prev.word_position && t.word_position === prev.word_position + ps.length) return false;
    if (CLOSE_BRACKETS.has(surf) || PUNCTS.has(surf)) return false;
    if (t.fuseSuffix) return false;
    if (t.surface_form === 'い' && t.pos === '動詞' && /^(くれ|呉れ)$/.test(prev.surface_form)) return false; // 出してくれい（命令の くれい は1語）
    if (t.surface_form === 'なら' && /^(容易|尋常|ただ|只)$/.test(prev.surface_form) && ctx.nextSurf === 'ぬ') return false; // 容易ならぬ・尋常ならぬ（1語：点字データ ヨーイナラヌ 5：0）
    if (prev.fuse) return surf !== '‐'; // 伏せ字のあとの助詞なども区切る（○○ ガ）。語の中の伏せ字のつなぎ符（○‐ヤマ）は続ける
    if (t.fuse && !OPEN_BRACKETS.has(ps) && !PUNCTS.has(ps) && !ATTACH.has(ps) && prev.pos !== '接頭詞' && !prev.isNumber) return true;
    if (t.wd && !prev.wd && /^(名詞|接頭詞)$/.test(prev.pos) && !prev.isNumber && !OPEN_BRACKETS.has(ps) && !PUNCTS.has(ps) && !ATTACH.has(ps)) return true;
    // 法令の「附則（平成二十五年…）」「附則（抄）」：附則 のあとのカッコは1マスあける（厚生労働省の点字：フソク （ 183：0）
    if (ps === '附則' && /^[（(]$/.test(surf)) return true;
    // 「子供みたいに」「行くみたいだ」：みたい は前に続ける（モビール 名詞のあと 3,297：112・動詞のあと 748：8）
    if (surf === 'みたい' && p === '名詞' && d1 === '非自立' && !OPEN_BRACKETS.has(ps) && !PUNCTS.has(ps) && !/^[\s　]+$/.test(ps)) return false;
    if (prev.pos === '連体詞' && p === '名詞' && !/^(よう|ほか|他)$/.test(surf)) return true;
    if (/^(その他|その外)$/.test(surf)) return true;
    // 一族を表す氏名（うじな）のあとの 氏 は続ける（手引 第6章 フジワラシ（藤原氏）。点字データ フジワラシ 35：2、トクガワシ 12：0、ナカトミシ 19：0、タチバナシ 34：1）
    // （安倍・細川・三浦・千葉 のような、今の人の「…氏」にもよく使う名字は入れない）
    if (surf === '氏' && /^(藤原|橘|蘇我|物部|中臣|大伴|菅原|在原|清原|坂上|葛城|平群|巨勢|和気|秦|紀|織田|豊臣|徳川|北条|足利|今川|武田|上杉|毛利|島津|伊達|尼子|大内|長宗我部|朝倉|浅井|六角|京極|赤松|新田|楠木|佐竹|里見|宇喜多|龍造寺|大友|畠山|斯波|山名|三好|小笠原|後北条|源|平)$/.test(ps)) return false;
    // 人名のあとの敬称・肩書き（さん・様・氏・君・ちゃん・著）は区切る（トーヤマ サン、コバヤシ カズヒロ サン、フクイ テツヤ チョ。
    // 日本点字委員会の点字：姓名のあと 区切り 420・続け 2、姓・名だけのあと 区切り 858・続け 37）。お母さん・八百屋さんのような普通の名詞のあとは続ける
    // （うさぎさん ウサギサン：手引 第6章。辞書が人名にする動物の名前のあとも続ける。点字データ ウサギサン 11：0）
    if (d1 === '接尾' && t.pos_detail_2 === '人名' && !/^(ちゃん|チャン)$/.test(surf) && prev.pos === '名詞' && !prev.fuse && !isLatinWord(ps) && !/屋$/.test(ps) && !(ctx.pp && ctx.pp.pos === '接頭詞') &&
      !/^(うさぎ|きつね|たぬき|りす|かえる|ぶた|こぶた|ひよこ|あひる|さる|ぞう|きりん|ことり|こねこ|こいぬ|からす|すずめ|はと|かめ|へび|おおかみ|らいおん|ライオン|パンダ|ゴリラ)$/.test(ps) &&
      (prev.pos_detail_1 === '固有名詞' || prev.nameWord || (/^[ァ-ヺー]+$/.test(ps) && ctx.pp && ctx.pp.pos_detail_2 === '人名') || (/^[ァ-ヺー]{2,}$/.test(ps) && prev.word_type === 'UNKNOWN'))) return true; // 辞書にないカタカナの名前（ロイ サン。日本点字委員会）
    // 名詞のあとの英字の語は区切る（オンセイ DAISY、バリア フリー DVD。点字の手本：区切る 1,579・続ける 26）
    // 1字の英字（支援B、点P、ビタミンC、公式X）も区切る（点字データ 区切る 6,515・続ける 187）。第I部 の 第 のあとは続ける
    if (isLatinWord(surf) && (surf.length >= 2 || (/^[A-Za-z]$/.test(surf) && !(/^[ァ-ヺー]+$/.test(ps) && moraCount(ps) <= 2))) && prev.pos === '名詞' && !prev.isNumber && /[ぁ-ゖァ-ヺー一-鿿々]$/.test(ps) && prev.pos_detail_1 !== '接頭' && ps !== '第') return true; // オバQ・ミニS は続ける
    // 英字のあとの敬称（A クン、M サマ）・自立する名詞（K センセイ、CD ジショ、PDF ケイシキ）は区切る。1拍の 氏 や接尾語（A氏、Aガタ、Rオン）はつなぎ符で続ける
    if (isLatinWord(ps) && p === '名詞' && /[一-鿿]/.test(surf) && moraCount(t.reading && t.reading !== '*' ? t.reading : surf) >= 2 &&
      ((d1 === '接尾' && t.pos_detail_2 === '人名') || (/^(一般|サ変接続|形容動詞語幹|固有名詞)$/.test(d1) && (/^[一-鿿々]{2,}/.test(surf) || moraCount(t.reading && t.reading !== '*' ? t.reading : surf) >= 3)))) return true;
    // 名詞＋ない（問題ない、間違いない、申し訳ない）は区切る（モンダイ ナイ 15：0、マチガイ ナイ 8：0。仕方ない シカタナイ は続ける）
    if (prev.pos_detail_1 === 'ナイ形容詞語幹' && /^な(い|く|かっ|けれ|さ)/.test(surf) && !/^(仕方|しかた|とんでも|しょう|しよう|他愛|たわい|味気|あじけ|素っ気|そっけ|勿体|もったい|頼り|たより|何気|なにげ|さりげ|大人気|おとなげ|心許|こころもと|面目|めんぼく|滅相|めっそう|拠所|よんどころ|やるせ|せわし|ぎこち|おぼつか|あっけ|えげつ|かたじけ|はした|つまら|切|せつ)$/.test(ps)) return true;
    // 名詞のあとの「ほか」は区切る（カイチョー ホカ。日本点字委員会 351：1、公式の点字データも センター ホカ）
    if (/^(ほか|外)$/.test(surf) && p === '名詞' && d1 === '副詞可能' && prev.pos === '名詞') return true;
    if (/^(ほか|外)$/.test(ps) && prev.pos_detail_1 === '副詞可能' && p === '名詞' && !['接尾', '非自立'].includes(d1)) return true; // 会長ほか 委員（ホカ イイン）
    // 人名のあとの 元・故・前 などは区切る（アサ ヒロシ モト カイチョー）
    if (p === '接頭詞' && /^(元|故|前|現|旧)$/.test(surf) && (prev.pos_detail_2 === '人名' || prev.nameWord)) return true;
    // 「認知症の人おでかけ保険」「市お知らせ」：名詞のあとの お・ご で始まる語は区切る（ヒト オデカケ。広報なごや点字版）
    if (((p === '接頭詞' && /^(お|ご)$/.test(surf)) || (p === '名詞' && d1 !== '接尾' && !/^おき/.test(surf) && (/^お[一-鿿々ぁ-ゖ]/.test(surf) || (/^ご[一-鿿々]{2,}$/.test(surf) && !/^ご(馳走|ちそう|先祖|本尊|神体|利益|一行|子息|令嬢)/.test(surf))))) && prev.pos === '名詞' && !prev.isNumber && !['数', '接頭', '非自立'].includes(prev.pos_detail_1) && /^[一-鿿々ァ-ヺー]+$/.test(prev.surface_form) && /[一-鿿々ァ-ヺ]/.test(prev.surface_form) && !(p === '名詞' && /ー$/.test(prev.surface_form) && /^お[ぁ-ゖ]/.test(surf))) return true;
    // 「いいじゃないか」の ない は区切る（ジャ ナイ。点字の手本 10,109：75）
    if (ps === 'じゃ' && prev.pos === '助詞' && t.basic_form === 'ない') return true;
    // 「それっきり」「近よって」「覗き込む」「落ち着き払う」は続ける（手本 ソレッキリ 53：0、チカヨ 259：0、ノゾキコ 614：0）
    if (/^っきり/.test(surf)) return false;
    if (ps === '近' && prev.pos === '形容詞' && /^よ/.test(surf)) return false;
    if (p === '動詞' && /^込/.test(surf) && prev.pos === '名詞' && /[きぎしちみりいえけせてめれびに]$/.test(ps) && /^[一-鿿]/.test(ps)) return false;
    if (p === '動詞' && /^(払|はら)/.test(surf) && /(着き|付き|つき)$/.test(ps)) return false;
    // 「血液サラサラ」：名詞のあとの繰り返しの擬態語は区切る（全視情協 点訳問題集）
    if (p === '名詞' && surf === ctx.nextSurf && /^([ァ-ヺー]{2}|[ぁ-ゖー]{2})$/.test(surf) && prev.pos === '名詞' && prev.surface_form !== surf) return true;
    // 「コショウ挽きを買う」：名詞＋2拍の動詞の連用形＋助詞は1つの名詞（コショウヒキヲ。全視情協 点訳問題集）
    if (p === '動詞' && /^連用/.test(t.conjugated_form || '') && !/タ接続/.test(t.conjugated_form || '') && prev.pos === '名詞' && !prev.isNumber && /^[ァ-ヺー]{2,}$|^[一-鿿]{2,}$/.test(ps) &&
      /^[一-鿿][ぁ-ゖ]$/.test(surf) && !/[んっ]$/.test(surf) && /^(を|が|に|は|も|で|と|の)$/.test(ctx.nextSurf)) return false; // 複数並んで は区切る（音便の形は名詞にならない）
    // 「20メートル先」：数と単位のあとの 先 は区切る（20メートル サキ。全視情協 点訳問題集）
    if (surf === '先' && d1 === '接尾' && prev.pos === '名詞' && prev.pos_detail_1 === '接尾' && ctx.pp && ctx.pp.isNumber) return true;
    // 同じ副詞の繰り返し（よくよく）は続ける（手本 83：4）
    if (p === '副詞' && surf === ps && prev.pos === '副詞' && moraCount(prev._kana || ps) <= 2) return false;
    // 話し言葉の長音（おらあ・おめえ・こたあ）：辞書が分けた1字のあ・えは前に続ける（手本 オラア 17：3、オメエ 53：0）
    if (p === 'フィラー' && /^[あいうえおぁぃぅぇぉ]$/.test(surf) && /[ぁ-ゖ]$/.test(ps)) return false;
    // 副詞として使う「一番」のあとは区切る（イチバン スキナ、イチバン キニ ナル。日本点字委員会）
    if (/^(一番|いちばん)$/.test(ps) && prev.pos_detail_1 === '副詞可能' && p === '名詞' && (d1 === '形容動詞語幹' || surf === '気')) return true;
    // 「1マスあけ」の あけ は区切る（ヒトマス アケ 141：59）
    if (/ヒトマス$/.test(prev._kana || ps) && /^(あけ|空け|明け)/.test(surf)) return true;
    // 英字のあとの3拍以上の片仮名の語は区切る（L サイズ、E メール。日本点字委員会『日本の点字』）。2拍以下はつなぎ符で続ける
    if (isLatinWord(ps) && p === '名詞' && !['接尾', '数'].includes(d1) && /^[ァ-ヺー]+$/.test(surf) && moraCount(surf) >= 3) return true;
    // 「G7サミット」「G20大阪」：英字＋数の語（G7・B2）のあとの語も区切る（ひろしま県民だよりの点字：G7 サミット、G7 ヒロシマ）
    if (prev.pos_detail_1 === '数' && /^[0-9]+$/.test(ps) && ctx.pp && /^[A-Z][A-Za-z]*$/.test(ctx.pp.surface_form) && p === '名詞' && !['接尾', '数'].includes(d1) &&
      ((/^[ァ-ヺー]+$/.test(surf) && moraCount(surf) >= 2) || (/^[一-鿿々]{2,}/.test(surf)))) return true;
    // 「A.フランス」「Q.何を」：項目の英字＋ピリオドのあとは区切る（続けると ⠭⠑ を英字と読む。点字では A. のあとをあける）
    if (ps === '.' && ctx.pp && /^[A-Za-z]$/.test(ctx.pp.surface_form) && /^[ァ-ヺー一-鿿々ぁ-ゖ]/.test(surf)) return true;
    // 「違いない」の ない、「〜てもよい」の よい は区切る（チガイ ナイ、シテモ ヨイ。日本点字委員会）
    if (ps === '違い' && t.basic_form === 'ない') return true;
    if (/^(よい|良い|いい)$/.test(surf) && ps === 'も' && prev.pos === '助詞') return true;
    // 数のあいだの 対 は前後を区切る（1 タイ 1）
    if ((surf === '対' && prev.isNumber) || (ps === '対' && t.isNumber && prev.pos === '名詞')) return true;
    // 「のみならず」は続ける（ユーザーノミナラズ）。「何種類」「何人」の 何（ナン）のあとは続ける
    if (ps === 'のみ' && /^なら/.test(surf)) return false;
    if (ps === '何' && prev._kana === 'ナン' && p === '名詞') return false;
    // 年号の略（'80年代）は、アポストロフィのあとの数を続ける
    if (/^['’‘]$/.test(ps) && t.isNumber) return false;
    // 「日本点字委員会編」の 編 は区切る（イインカイ ヘン）
    // 「通史編」「資料編」のような巻の名前は続ける（ツーシヘン。千葉県文書館の点字）
    if (surf === '編' && d1 === '接尾' && prev.pos === '名詞' && !prev.isNumber && prev.pos_detail_1 !== '数' &&
      // （「世界の国々　アジア編」「近畿編」：地名＋編 は巻の名前なので続ける（点字 アジアヘン）。県・市 などで終わるものは区切る）
      ((prev.pos_detail_1 === '固有名詞' && prev.pos_detail_2 !== '地域') || prev.nameWord || /(会|委員会|協会|協議会|連盟|連合|部|局|課|室|所|社|館|センター|研究会|学会|団|機構|省|庁|府|県|市|町|村|区|大学|学校|者|氏)$/.test(ps))) return true;
    // 「ないものの」の ものの は区切る（公式 ナイ モノノ 68：0）
    if (surf === 'ものの' && p === '助詞') return true;
    if ((surf === '（' || surf === '(') && !PUNCTS.has(ps) && !OPEN_BRACKETS.has(ps) && prev.pos !== '助詞') return false; // 補足のカッコは前の語に続ける（ハイリョ（ホー…）
    if (OPEN_BRACKETS.has(surf)) return true;
    if (ATTACH.has(surf) || ATTACH.has(ps)) return false;
    if (SPACED.has(surf) || SPACED.has(ps)) return true;
    // 「2・3人」「7・8月」「4・6の点」：1〜2けたの数を中点でつないで、あとに助数詞や「の点」が続くときは区切らない（点字データ 2・3ニン、7・8ガツ。日本点字委員会 4・6ノ テン）
    // 「2・3人」「4・5日」（2〜3人というおおよその数）は続ける。「5・6年生」「3・4月」（並べた数）は区切る（点字データ 2・3ニン 6：0、5・ 6ネン 27：2）
    if (ps === '・' && t.isNumber && ctx.pp && ctx.pp.isNumber && /^[0-9]$/.test(ctx.pp.surface_form) && /^[0-9]$/.test(surf) &&
      ((+surf === +ctx.pp.surface_form + 1 && /^(人|回|本|枚|個|度|歳|才|件|名|台|冊|軒|頭|匹|羽|杯|割|倍|センチ|メートル|キロ|ページ|行|語|言|歩|口|粒|滴)/.test(ctx.nextSurf)) || (ctx.nextSurf === 'の' && ctx.next2Surf === '点'))) return false;
    // 「5・15事件」「2・26事件」：月・日を中点でつないだ事件の名は続けて書き、事件 の前で区切る（点訳問題の手本 5・15 ジケン）
    if (ps === '・' && /^[0-9〇一二三四五六七八九十]{1,3}$/.test(surf) && ctx.pp && /^[0-9〇一二三四五六七八九十]{1,3}$/.test(ctx.pp.surface_form) && /^(事件|事変|テロ|運動|宣言|闘争|政変|ショック)$/.test(ctx.nextSurf || '')) return false;
    if (/^(事件|事変|テロ|運動|宣言|闘争|政変|ショック)$/.test(surf) && prev.isNumber && ctx.pp && ctx.pp.surface_form === '・') return true;
    // 「T・P・O」「U・S・A」：1字の英字を中点でつないだ略語は区切らない（点訳問題の手本 T・P・O）
    if (ps === '・' && /^[A-Za-z]$/.test(surf) && ctx.pp && /^[A-Za-z]$/.test(ctx.pp.surface_form)) return false;
    if (PUNCTS.has(ps) && ps !== '…' && ps !== '‥') return true;
    // 「金山」駅・「のぞみ」号：カギのあとの 駅・号・線 などの1字の語も続ける（点字データ 」エキ 235：3。「…」登は のような人は区切る）
    if (CLOSE_BRACKETS.has(ps)) return !(p === '助詞' || p === '助動詞' || (p === '名詞' && d1 === '接尾') || (/^[」』]$/.test(ps) && p === '名詞' && /^(駅|号|線|店|館|展|賞|丸|町|村|市|区|県|寺|橋|港|園|座|社|版|編|杯|戦|祭|節|派|流|式|型|系|調|風|作|集|会|部|課|局|室|屋|亭|堂|院|殿|宮|城|湖|池|沼|島|峠|岬|通)$/.test(surf))); // （ヘイセイ 30）ネン
    if (ATTACH.has(surf) || ATTACH.has(ps)) return false;
    if (SPACED.has(surf) || SPACED.has(ps)) return true;
    if (prev.isNumber && (UNITS.has(surf) || (/^[A-Za-z]{1,3}$/.test(surf) && /^[a-zA-Z]+$/.test(surf) && /^(?:mm|cm|m|km|g|kg|mg|t|ml|l|L|kl|dl|cc|a|ha|W|kW|V|A|Hz|kHz|MHz|GHz|B|KB|MB|GB|TB|px|pt|dB|K)$/.test(surf)))) return false;
    if (p === '記号') return /[…‥―─—]/.test(surf);
    // 「である」「でない」の ある・ない は補助用言なので区切る（デ アル、デ ナイ）
    if (p === '助動詞' && ps === 'で' && prev.pos === '助動詞' && /^(ある|ない)$/.test(t.basic_form || '')) return true;
    // 「ではない」「もない」「美しくない」の ない は区切る（デワ ナイ、ウツクシク ナイ）
    if (t.basic_form === 'ない' && ((prev.pos === '助詞' && /^(は|も|こそ|さえ|しか)$/.test(ps)) || (prev.pos === '形容詞' && /く$/.test(ps)) || (prev.pos === '助動詞' && /^(たく|らしく)$/.test(ps)))) return true;
    // 「ありがとう ございます」「左様で ございます」「よろしゅう ございます」の ござい は補助用言なので区切る
    // （公式 586：0、点字の手本 デ ゴザイ 1,578：0、ー ゴザイ 1,322：5）
    if (/^(ござ|御座)/.test(surf)) return true;
    // 「ルピック氏」：カタカナの名前のあとの 氏 も区切る（ルピック シ）
    if (surf === '氏' && d1 === '接尾' && /^[ァ-ヺー・]+$/.test(ps)) return true;
    // 「ものじゃ ありません」「違い ありません」の ある も区切る（点字の手本 ジャ アリマセン 673：0、ガイ アリマセン 128：0）
    if (t.basic_form === 'ある' && /^(で|では|じゃ|じゃあ|でも|は|も|こそ|さえ|違い|ちがい|相違|間違い)$/.test(ps)) return true;
    // 「および・又は・並びに・若しくは・かつ」は辞書が助詞と見ても、1語として区切る（6カゲツジ オヨビ 3サイジ）
    if (/^(および|及び|並びに|ならびに|又は|または|若しくは|もしくは|かつ|且つ)$/.test(surf)) return true;
    // 英字の語（外字符の略語など）のあとの助詞・助動詞は1マスあける（公式の点字データ：マスあけ 2637・つなぎ符 1。CD ヲ）
    if ((p === '助詞' || p === '助動詞') && isLatinWord(ps) && /[A-Za-z]$/.test(ps)) return true;
    if (p === '助詞' || p === '助動詞') return false;
    // 「1人当たり」「1月当たり」は続ける（公式 ヒトリアタリ 428：2）
    if (/^(当たり|当り|あたり)$/.test(surf) && (prev.isNumber || prev.pos_detail_1 === '接尾' || prev.pos_detail_1 === '助数詞' || /^(一人|二人|人|月|日|年|回|件|世帯)$/.test(ps))) return false;
    // 「＃なごやを歩こう」：＃ のあとはあける（点字データ ＃ ナゴヤ 89：4）
    if (/^[＃#]$/.test(ps) && /^[ぁ-ゖァ-ヺ一-鿿々]/.test(surf)) return true;
    // 「☎#7119」：＃ と番号は続け、前の語とは区切る（デンワ ＃7119。広報なごや点字版）
    if (/^[＃#]$/.test(ps) && (t.isNumber || /^[0-9０-９]/.test(surf))) return false;
    if (/^[＃#]$/.test(surf) && /[ぁ-ゖァ-ヺ一-鿿々]$/.test(ps)) return true;
    if (p === '名詞') {
      // 「等（とう）」と「以上・以下・未満・以内・以外」は区切る（テアテ トー、50サイ ミマン）
      // 「1等」「2等賞」：数のあとの 等（順位）は数に続ける（1トー・ ゼンゴショー。広報なごや点字版）
      if ((surf === '等' && !((prev.isNumber || /^[0-9０-９〇一二三四五六七八九十]+$/.test(ps)) && !(ctx.pp && /^[※*＊(（]$/.test(ctx.pp.surface_form)))) || /^(以上|以下|未満|以内|以外|以降|以前|以後)$/.test(surf)) return true;
      // 「あん摩師等法」：等 のあとの1字の 法 は続ける（アンマシ トーホー。愛盲時報 39）
      if (ps === '等' && prev.reading === 'トウ' && !(surf === '法' && t.pos_detail_1 === '接尾') && !(ctx.pp && (ctx.pp.isNumber || ctx.pp.pos_detail_1 === '数') && /^[一-鿿]$/.test(surf))) return true;
      // 2字以上の接尾語で、前もあとも3拍以上なら区切る（ショーガイ テイド、ジギョー ネンド）
      if (d1 === '接尾' && /^[一-鿿]{2,}$/.test(surf) && prev.pos === '名詞' && !prev.isNumber && ctx.curMora >= 3 && Math.max(ctx.prevMora, ctx.segMora || 0) >= 3) return true;
      // 「資格喪失届」「転出届」：漢語のあとの 届（トドケ）は区切る（点字データ 区切る 1,139・続ける 74。テンシュツ トドケ）
      if (surf === '届' && /^トドケ/.test(t.reading || '') && prev.pos === '名詞' && !prev.isNumber && /^[一-鿿々]{2,}$/.test(ps) && moraCount(prev._kana || prev.reading || ps) >= 3) return true;
      // 「参加可」「申込可」の可は区切る（公式：サンカ カ 82：0）
      if (surf === '可' && ((prev.pos === '名詞' && !prev.isNumber && prev.pos_detail_1 !== '接頭') || (prev.pos === '動詞' && /^連用/.test(prev.conjugated_form || '')))) return true;
      // 「市長はじめ市当局」：ひらがなの語のあとの 市（接尾）は区切る（ハジメ シ トーキョク）
      if (surf === '市' && d1 === '接尾' && /^[ぁ-ゖ]+$/.test(ps) && prev.pos_detail_2 !== '地域') return true; // つくば市・さいたま市 は続ける
      // 「全国盲女性」：盲 は後ろの語に続け、前の語とは区切る（ゼンコク モージョセイ。愛盲時報）
      if (surf === '盲' && prev.pos === '名詞' && !prev.isNumber && ctx.nextSurf && /^[一-鿿]/.test(ctx.nextSurf)) return true;
      if (ps === '盲' && prev.pos === '名詞' && /^[一-鿿]/.test(surf)) return false;
      // 「名実ともに」：名詞のあとの ともに は区切る（点字の手本 トモニ の前をあける 4,823：388）
      if (/^(とも|共)$/.test(surf) && d1 === '接尾' && ctx.nextSurf === 'に') return true;
      // 「障害ゆえに」：ゆえ は区切る（モビール ユエニ の前をあける 259：1）
      if (/^(ゆえ|故)$/.test(surf) && d1 === '接尾' && prev.pos_detail_1 !== '代名詞' && !/^(何|なに|それ|これ)$/.test(ps)) return true; // それゆえに は続ける（37：3）
      // 「全国どこでも」：名詞のあとの「どこ・だれ・なに」は区切る（点字の手本 ゼンコク ドコ 25：0）
      if (d1 === '代名詞' && /^(どこ|だれ|誰|なに|何|いつ)$/.test(surf) && prev.pos === '名詞' && !prev.isNumber && prev.pos_detail_1 !== '接頭') return true;
      // 助詞のあとの「接尾」の語（指圧を業とする の 業）は、ひとつの語として区切る
      if (d1 === '接尾' && prev.pos === '助詞' && /^[一-鿿]+$/.test(surf)) return true;
      // 「モニターの募集年1～3回程度」：名詞のあとの 年 に数が続けば「1年に」の意味なので区切る（ボシュー ネン 1～3カイ。点字データ ネン 1カイ 63）
      if (surf === '年' && d1 === '接尾' && prev.pos === '名詞' && !prev.isNumber && prev.pos_detail_1 !== '数' && /^[0-9０-９一二三四五六七八九十数]/.test(ctx.nextSurf || '')) return true;
      // 「教材費込み」「材料費込み」：3拍以上の語のあとの 込み は区切る（キョーザイヒ コミ 249：0。税込み ゼイコミ は続ける）
      if (d1 === '接尾' && /^込み?$/.test(surf) && Math.max(ctx.prevMora || 0, ctx.segMora || 0) >= 3) return true;
      if (d1 === '接尾' && /^(好き|嫌い|ずき|ぎらい)$/.test(surf) && /^(一番|いちばん)$/.test(prev.surface_form)) return true; // 一番好きだ イチバン スキダ（点訳ナビゲーター）
      if (d1 === '接尾') return false;
      // 「ように」「そうだ」などの「よう・そう」は前に続ける（デキルヨーニ、ソチノヨーニ）
      if ((d1 === '非自立' || d1 === '特殊') && t.pos_detail_2 === '助動詞語幹') return false;
      if (d1 === '非自立') return !(surf === 'の' || surf === 'ん');
      if (prev.pos === '接頭詞') return false;
      // 「市ホームページ」「県ウェブサイト」「市電子申請」「区情報」：1字の市・県・区などのあとの語は区切る
      // （公式：シ ホーム ページ 1067：1、シ デンシ 818：0、ク ジョーホー 171：3、ケン チジ 573：4。区民・市役所のような1語は辞書が1語にする）
      if (surf === '内外' && /^[市県区町村都府国道]$/.test(ps)) return true; // 山形県内外 ヤマガタケン ナイガイ
      if (/^[市県区町村都府国道]$/.test(ps) && prev.pos === '名詞' && (/^[ァ-ヺー]{2,}$/.test(surf) || (ps === '市' && /^[ぁ-ゖ]{3,}/.test(surf) && !/^(じゅう|ぢゅう|ちゅう|はずれ|ぐるみ|ごと|ぜんたい|ない|うち)/.test(surf) && p === '名詞' && !['接尾', '非自立', '数', '代名詞'].includes(d1)) || (/^[一-鿿々]{2,}/.test(surf) && !['接尾', '非自立', '数'].includes(d1)))) return true;
      // 「☎269－7155子育て総合相談」：電話番号（3〜4けた－4けた）のあとの語は区切る（269-7155 コソダテ。広報なごや点字版）
      if (prev.isNumber && /^[0-9]{4}$/.test(ps) && ctx.pp && /^[－\-‐−]$/.test(ctx.pp.surface_form) && /^[一-鿿々ぁ-ゖァ-ヺ]/.test(surf) && !UNITS.has(surf)) return true;
      // 数字のあとの名詞は続ける（1カイジョー 63：12、2キョーシツ 70：6、3シセツ 355：2）。「第2 小学校」のように「第」の付いた数のあとは区切る
      if (prev.isNumber && ctx.numBare && !ctx.numDai && (/^[0-9][0-9.,]*$/.test(ps) || (/^[〇一二三四五六七八九十百千]+$/.test(ps) && /^[0-9]/.test(prev._kana || '') && /^(世紀|段階|世代|重奏|楽章|種類|年代|学年|部作|部構成|連勝|連敗|連覇|年生|期生|次元|拍子|等分|分野|部門|項目|要素|大陸|大洋|三脚|重唱|部合唱|重塔|角形|辺形|面体)$/.test(surf))) && !['非自立', '代名詞'].includes(d1) && !t.isNumber) return false;
      if (prev.pos === '名詞' && !['接尾', '非自立', '数', '代名詞'].includes(prev.pos_detail_1) && !prev.isNumber && !t.isNumber) {
        if (prev.pos_detail_3 === '姓' && t.pos_detail_3 === '名') return true;
        if (isLatinWord(ps) || isLatinWord(surf)) return false;
        // 2拍以下の地名・人名のあとの3拍以上の語も区切る（パリ モーガッコー 18：0、パリ クンモーイン、チバ ダイガク。日本点字委員会）
        if ((prev.pos_detail_1 === '固有名詞' || prev.nameWord) && ctx.curMora >= 3 && /^[一-鿿々ァ-ヺー]/.test(surf)) return true;
        // 1字の名詞＋2字のサ変名詞は区切る（ホー イハン、ガク カイテイ）
        if (/^[一-鿿]$/.test(ps) && prev.pos_detail_1 === '一般' && d1 === 'サ変接続' && /^[一-鿿]{2}$/.test(surf) && !(ctx.segMora > ctx.prevMora) && /^[ァ-ヺ][ャュョ]?(ー|ン|ク|キ|ツ|チ|イ|ウ)?$/.test(prev._kana || '')) return true;
        // 「直接指で触れる」：副詞にもなる語（直接・今日）のあとの体の部分は区切る（チョクセツ ユビデ。日本点字委員会）
        if (prev.pos_detail_1 === '副詞可能' && /^(手|指|目|口|足|肌|耳|鼻|顔|体|頭|腕|膝|胸|腹|背中|首|肩|舌|唇)$/.test(surf) && /^(で|を|に|が|は|も|の|から)$/.test(ctx.nextSurf || '')) return true;
        // 「右斜め上」「斜め前」「斜め後ろ」：斜め と向きの語は区切る（点訳ナビゲーター ナナメ■ウエ、点字データ ナナメ マエ 19：0・ナナメ ウシロ 20：0・ナナメ ムカイ 6：0・ミギ ナナメ 1：0）
        if ((/^(斜め|ななめ)$/.test(surf) && /^(右|左)$/.test(ps)) || (/^(斜め|ななめ)$/.test(ps) && /^(前|後ろ|後|向かい|向い|横|上|下|右|左|奥|手前)$/.test(surf))) return true;
        // 「先日彼に会った」「この間僕は」：代名詞（彼・僕・私・君）は複合語の一部にならないので区切る（センジツ カレニ。文部科学省の手引 コノアイダ□カレニ）
        if (d1 === '代名詞' && /^(彼|彼女|僕|私|俺|君|あなた|貴方|自分|我|われ|わし|あたし|わたし|ぼく|おれ|きみ|かれ|かのじょ|これ|それ|あれ|どれ|ここ|そこ|あそこ|こちら|そちら|あちら|こっち|そっち|あっち)$/.test(surf)) return true;
        // 「株式会社サン工芸」「有限会社エム」：会社の種類のあとの社名は短くても区切る（愛盲時報の点字 カブシキガイシャ サン コーゲイ）
        if ((/^(株式|有限|合同|合資|合名)会社$/.test(ps) || (ps === '会社' && ctx.pp && /^(株式|有限|合同|合資|合名)$/.test(ctx.pp.surface_form))) && /^[ァ-ヺ一-鿿々]/.test(surf)) return true;
        return Math.max(ctx.prevMora, ctx.segMora || 0) >= 3 && ctx.curMora >= 3; // 複合語の切れ続き（ザイエン キカン）
      }
      if (prev.isNumber && !prev._ate && (d1 === '接尾' || d1 === '助数詞' || /^[\u4e00-\u9fff]$/.test(surf) || UNITS.has(surf))) return false;
      // 比の「3:2」は続ける（点字データ：（15） 2:1・4:3。あける形 0）
      // （年:ページ の 1976:21 や JIS の 0921:2017 は 4けたなので除く。日本点字委員会の点字：1976 21～22）
      if (/^[:：]$/.test(ps) && /^[0-9０-９]{1,3}(?![0-9０-９])/.test(surf) && ctx.pp && /^[0-9０-９]{1,3}$/.test(ctx.pp.surface_form)) return false;
      return true;
    }
    if (p === '動詞') {
      if (d1 === '接尾') return false;
      // 一夜にして・今にして・名前からして・労せずして：して は前に続ける（点訳の間違い一覧）
      if ((surf === 'して' || (surf === 'し' && ctx.nextSurf === 'て')) && t.basic_form === 'する' && ((ps === 'に' && ctx.pp && (/^(一夜|一瞬|今|不幸|一日|瞬時|一挙|一朝|幸い|居|年少|一瞬間|一夕|たちまち|若く)$/.test(ctx.pp.surface_form) || /ながら$/.test(ctx.pp.surface_form))) || (ps === 'から' && !/^(い|いる|いた|います|おり|おる|おく|おき|おい|しまう|しまっ|くれ|もらう|もらっ|ほしい|欲しい|みる|みた|き|くる|いく|いき)$/.test(surf === 'して' ? ctx.nextSurf : ctx.next2Surf)) || (ps === 'ず' && prev.pos === '助動詞'))) return false;
      // 安過ぎる・慎重すぎる：形容詞・形容動詞のあとの すぎる は続ける
      if (/^(過ぎ|すぎ)/.test(surf) && (prev.pos === '形容詞' || prev.pos_detail_1 === '形容動詞語幹' || prev.pos_detail_1 === 'ナイ形容詞語幹')) return false;
      // 好まれ続ける・言われ続ける：れる・られる のあとの 続ける は続ける
      if (/^(続け|つづけ)/.test(surf) && prev.pos === '動詞' && prev.pos_detail_1 === '接尾') return false;
      // 名詞＋動詞の連用形で1つの名詞になっているもの（切り欠きを）は続ける
      if (prev.pos === '名詞' && /^連用/.test(t.conjugated_form || '') && ctx.nextIsCase && /[りきしちみぎびい]$/.test(ps)) return false;
      // 1字の漢語＋する は続ける（愛する）。前に漢字が付いた2字以上の語（来庁する）は区切る
      if (t.basic_form === 'する' && prev.pos === '名詞' && prev.pos_detail_1 !== '接尾' && /^[一-鿿]$/.test(ps) && !/^(旅|恋|夢|噂|真似|得|損|値)$/.test(ps) && !((ctx.segMora || 0) > (ctx.prevMora || 0))) return false; // 愛する（多様化 シテ は区切る）
      // 「ください」は区切る（オモーシコミ クダサイ 198：0）。「お受けできません」の できる も区切る
      if (/^(くださ|下さ)/.test(surf)) return true;
      if (/^(できる|する|いたす|致す|いただく|頂く|いただける|頂ける|願う|ねがう)$/.test(t.basic_form || '') && prev.pos === '動詞' && ctx.honorific) return true; // オウケ デキル、オススメ シマス、オモチ イタダク（公式 31：0）
      // 「申し込みできる」：動詞の連用形（名詞のように使う形）のあとの できる は区切る（公式：モーシコミ デキ 97：0）
      if (/^(できる|いただく|頂く)$/.test(t.basic_form || '') && prev.pos === '動詞' && /^連用/.test(prev.conjugated_form || '') && prev.pos_detail_1 === '自立' && Array.from(ps).length >= 2 && /[一-鿿]/.test(ps)) return true;
      if (['てる', 'でる', 'とく', 'どく', 'ちゃう', 'じゃう', 'ちまう'].includes(t.basic_form)) return false;
      if (t.basic_form === 'なさる' && prev.pos === '動詞') return false;
      // 複合動詞（混み合う・歩き続ける）は続ける
      if (prev.pos === '動詞' && /^連用/.test(prev.conjugated_form || '') && prev.pos_detail_1 === '自立') return false;
      return true;
    }
    if (p === '形容詞') {
      if (d1 === '接尾') return false;
      if (d1 === '非自立') return ps === 'て' || ps === 'で' || ps === 'ば' || ps === 'も' || (ps === 'と' && /^(よい|良い|いい|よかっ|良かっ)/.test(surf)); // 〜てほしい・〜すればよかった（クレレバ ヨカッタ）・寝るとよい
      return true;
    }
    return true; // 副詞・連体詞・接続詞・感動詞・接頭詞など
  }

  function moraOf(t, kana) {
    if (isKanji2(t.surface_form)) return 3; // 2字漢語は3拍扱い
    return moraCount(kana);
  }

  // 数字＋助数詞の読み（最後の数字 d、10・20… のときは tens）
  const COUNTER_SOUND = { __proto__: null,
    // 8分 は 8フン（点字データ 8フン 37：8プン 2、18〜58フン 68：10。ハチフン と読む書き方）
    '分': d => [1, 3, 4, 6, 0].includes(d) ? 'プン' : 'フン',
    '本': d => [1, 6, 8, 0].includes(d) ? 'ポン' : d === 3 ? 'ボン' : 'ホン',
    '杯': d => [1, 6, 8, 0].includes(d) ? 'パイ' : d === 3 ? 'バイ' : 'ハイ',
    '匹': d => [1, 6, 8, 0].includes(d) ? 'ピキ' : d === 3 ? 'ビキ' : 'ヒキ',
    '発': d => [1, 3, 6, 8, 0].includes(d) ? 'パツ' : 'ハツ', // 三発 サンパツ
    '票': d => [1, 6, 8, 0].includes(d) ? 'ピョー' : d === 3 ? 'ビョー' : 'ヒョー', // 一票 イッピョー、三票 サンビョー
    '俵': d => [1, 6, 8, 0].includes(d) ? 'ピョー' : d === 3 ? 'ビョー' : 'ヒョー',
    '敗': d => [1, 3, 6, 8, 0].includes(d) ? 'パイ' : 'ハイ', // 一敗 イッパイ、三敗 サンパイ
    '品': d => [1, 3, 6, 8, 0].includes(d) ? 'ピン' : 'ヒン', // 一品 イッピン、何品 ナンピン
    '石': d => d === 3 ? 'ゴク' : 'コク', // 百万石 100マンゴク、千石 1000ゴク、百石 100コク（米の量。振り仮名注釈コーパス）
    '泊': d => [1, 3, 4, 6, 8, 0].includes(d) ? 'パク' : 'ハク',
    '拍': d => [1, 3, 6, 8, 0].includes(d) ? 'パク' : 'ハク', // 3拍 → 3パク（日本点字委員会）、4拍 → 4ハク（点字データ リズムワ 4ハクデ ほか。4泊 は 4パク）
    '版': d => [1, 3, 6, 8, 0].includes(d) ? 'パン' : 'ハン', // 第3版 → ダイ3パン
    '編': d => [1, 3, 6, 8, 0].includes(d) ? 'ペン' : 'ヘン', // 第1編 → ダイ1ペン
    '波': d => [1, 3, 6, 8, 0].includes(d) ? 'パ' : 'ハ', // 第3波 → ダイ3パ（点字データ ダイ3パ・ダイ6パ。第7波 ダイ7ハ）
    '遍': d => [1, 3, 6, 8, 0].includes(d) ? 'ペン' : 'ヘン',
    '辺': d => [1, 3, 6, 8, 0].includes(d) ? 'ペン' : 'ヘン', // 1辺 イッペン・3辺 サンペン（点字の広報 3ペンノ ゴーケイ）
    '歩': d => [1, 3, 6, 8, 0].includes(d) ? 'ポ' : 'ホ', // 三歩 サンポ
    '藩': d => [1, 6, 8, 0].includes(d) ? 'パン' : 'ハン', // 一藩 イッパン（国立国会図書館の点字 1パン）
    '分間': d => ([1, 3, 4, 6, 0].includes(d) ? 'プン' : 'フン') + 'カン',
    '階': d => d === 3 ? 'ガイ' : 'カイ'
  };
  // 辞書の読みが、点訳のふつうの読みと違う語
  // 人名として読む語（日本の点字の歴史に出てくる人など）
  const NAME_WORDS = new Set(['松坂桃李', '安倍晋三', '谷川俊太郎', '日野原重明', '江原啓之', '曽野綾子', '曾野綾子', '正宗白鳥', '童門冬二', '松谷みよ子', '長新太', '降矢なな', '小熊英二', '上田閑照', '奥村三策', '和久峻三', '恵介', '野々宮', '野々村', '野々山', 'お銀', '竹久夢二', '春日局', 'お照', 'お延', '吉良', '吾助', '一学', 'お三輪', '千坂兵部', '加藤一登', '誠吾', '保家彩良', '柴原和', '大高善兵衛', '代助', '河内清彦', '菅野亜紀', '千種創一', '鳥居亮', '佐藤雅紀', '福和伸夫', '小寺政職', '白井道也', '宇津木兵馬', '山勢松韻', '杉原千畝', '石川倉次', '小西信八', '左近允孝之進', '鳥居篤治郎', '本間一夫', '阿佐博', '中村京太郎', '好本督', '岩橋武夫', '熊谷鉄太郎', '阿佐', '直居鉄', '直居', '当山啓', '塩谷治', '長岡英司', '南谷和範', '指田忠司', '加藤三保子', '橋井正喜', '吉泉豊晴', '愼英弘', '慎英弘', '木塚泰弘', '田中徹二', '藤野克己', '下澤仁', '加藤善徳', '後藤静香', '尾関育三', '高岡裕', '坂井忠裕', '川村智子', '佐藤将朗', '高橋秀治', '土井幸輝', '大墳聡', '木塚', '久田邦博', '神ひろし', 'くずや利枝', '大島英勲', '浅井正仁', 'うえぞの晋介', 'おくむら文悟', '木下優', '浅野有', '西川学', '中村しゅうへい', '菅野博之', '田口一登', '盛山正仁', '田村憲久', '富田清邦', '伊能忠敬', '白土貞夫', '久野美穂', '佐々木宗雅', '田中里佳', '広瀬浩二郎', '渡辺勇喜三', '辰巳公子']); // 点字関係者の名前（日本点字委員会・日視連の点字資料の読み）
  // 名詞でない語のあとに来た1字の接尾語を、ひとつの語として読むときの訓（いい人 ヒト、若い時 トキ、あまり日が ヒ）
  // 辞書が名詞の1字にした形容詞の語幹（高すぎる タカスギル）
  const ADJ_STEM = { __proto__: null, '高': 'タカ', '安': 'ヤス', '長': 'ナガ', '早': 'ハヤ', '速': 'ハヤ', '重': 'オモ', '軽': 'カル', '多': 'オオ', '遅': 'オソ', '低': 'ヒク', '強': 'ツヨ', '弱': 'ヨワ', '広': 'ヒロ', '狭': 'セマ', '深': 'フカ', '浅': 'アサ', '寒': 'サム', '暑': 'アツ', '熱': 'アツ', '甘': 'アマ', '若': 'ワカ', '古': 'フル', '細': 'ホソ', '太': 'フト', '厚': 'アツ', '薄': 'ウス', '近': 'チカ', '遠': 'トオ', '短': 'ミジカ', '暗': 'クラ', '明': 'アカル', '固': 'カタ', '硬': 'カタ', '濃': 'コ', '痛': 'イタ', '辛': 'カラ', '怖': 'コワ', '汚': 'キタナ', '少': 'スクナ', '大': 'オオキ', '小': 'チイサ' };
  const SOLO_KUN = { __proto__: null, '人': 'ヒト', '車': 'クルマ', '日': 'ヒ', '時': 'トキ', '所': 'トコロ', '米': 'コメ', '君': 'キミ', '家': 'イエ', '雨': 'アメ', '水': 'ミズ', '風': 'カゼ', '音': 'オト', '鏡': 'カガミ', '手': 'テ', '店': 'ミセ', '町': 'マチ', '道': 'ミチ', '山': 'ヤマ', '川': 'カワ', '海': 'ウミ', '空': 'ソラ', '花': 'ハナ', '石': 'イシ', '声': 'コエ', '顔': 'カオ', '口': 'クチ', '足': 'アシ', '力': 'チカラ', '心': 'ココロ', '者': 'モノ', '子': 'コ', '本': 'ホン', '夜': 'ヨル', '朝': 'アサ', '昼': 'ヒル', '色': 'イロ', '形': 'カタチ', '味': 'アジ', '歌': 'ウタ', '話': 'ハナシ', '国': 'クニ', '村': 'ムラ', '島': 'シマ', '森': 'モリ', '犬': 'イヌ', '猫': 'ネコ', '鳥': 'トリ', '魚': 'サカナ', '馬': 'ウマ', '虫': 'ムシ', '窓': 'マド', '箱': 'ハコ', '紙': 'カミ', '星': 'ホシ', '月': 'ツキ', '雪': 'ユキ' };
  const WORD_READ = { __proto__: null,
    // 〜茶碗 は連濁して1語（手引 第6章 ユノミヂャワン（湯飲み茶わん）。点字データ ユノミヂャワン 25、チャノミヂャワン 4、コーヒーヂャワン 4、メオトヂャワン 2）
    '湯飲み茶わん': 'ユノミヂャワン', '湯飲み茶碗': 'ユノミヂャワン', '湯呑み茶碗': 'ユノミヂャワン', '湯呑茶碗': 'ユノミヂャワン', '湯のみ茶わん': 'ユノミヂャワン', '湯のみ茶碗': 'ユノミヂャワン',
    '茶飲み茶碗': 'チャノミヂャワン', '茶飲み茶わん': 'チャノミヂャワン', 'コーヒー茶碗': 'コーヒーヂャワン', '紅茶茶碗': 'コーチャヂャワン', '夫婦茶碗': 'メオトヂャワン', '夫婦茶わん': 'メオトヂャワン',
    '飯茶碗': 'メシヂャワン', 'ご飯茶碗': 'ゴハンヂャワン', 'ご飯茶わん': 'ゴハンヂャワン', '抹茶茶碗': 'マッチャヂャワン',
    '野々宮': 'ノノミヤ', '軟木': 'ナンボク', '引組ん': 'ヒックン', '引組む': 'ヒックム', '兎にかく': 'トニカク', '古へ': 'イニシエ', '僅の': 'ワズカノ', '僅に': 'ワズカニ', '照し': 'テラシ', '照す': 'テラス', '照さ': 'テラサ', '照し出さ': 'テラシダサ', '照し出し': 'テラシダシ', '照し出す': 'テラシダス',
    '主殿頭': 'トノモノカミ', '鮮か': 'アザヤカ', '吩咐け': 'イイツケ', '吩咐': 'イイツケ', 'さい前': 'サイゼン', 'はあ': 'ハア', 'はあはあ': 'ハアハア', '因て': 'ヨッテ', 'はあい': 'ハアイ', 'わははは': 'ワハハハ', 'あははは': 'アハハハ', '田原町': 'タワラマチ', '侍い': 'カシズイ', '侍く': 'カシズク', '佇立んで': 'タタズンデ', '佇立む': 'タタズム',
    '凝ッとして': 'ジット シテ', '凝っとして': 'ジット シテ', '冷笑うのみ': 'アザワラウノミ', '冷笑って': 'アザワラッテ', 'とうから': 'トーカラ', '祖父さん': 'オジイサン', '祖母さん': 'オバアサン', '大山猫': 'オオヤマネコ', 'この辺': 'コノヘン', 'おばあさま': 'オバアサマ', 'おかあさま': 'オカアサマ', 'おとうさま': 'オトーサマ', 'おじいさま': 'オジイサマ', 'おにいさま': 'オニイサマ', 'おねえさま': 'オネエサマ',
    '物馴れ': 'モノナレ', '物慣れ': 'モノナレ', '気ちがい': 'キチガイ', '心易い': 'ココロヤスイ', '心易く': 'ココロヤスク', '歯がみ': 'ハガミ', 'ばけもの': 'バケモノ', 'みかど': 'ミカド', 'ようがす': 'ヨーガス', '押しいただい': 'オシイタダイ', '押しいただく': 'オシイタダク', '押し頂い': 'オシイタダイ', '押し頂く': 'オシイタダク', '灸業': 'キューギョー', '内方線': 'ナイホーセン', '内方線付き': 'ナイホーセンツキ', '内方線付': 'ナイホーセンツキ', '内方線付き点状': 'ナイホーセンツキ テンジョー', '内方線付点状': 'ナイホーセンツキ テンジョー', '早や': 'ハヤ', 'いやはや': 'イヤハヤ', '蓬左': 'ホーサ', '蓬左文庫': 'ホーサ ブンコ', '野々村': 'ノノムラ', '野々山': 'ノノヤマ', 'お銀': 'オギン', 'このさい': 'コノサイ', '大土木事業': 'ダイ ドボク ジギョー', '名事務総長': 'メイ ジム ソーチョー', '加茂茄子': 'カモナス', '年平均': 'ネン ヘイキン', '雨雨': 'アメ アメ', '昔々': 'ムカシ ムカシ', '春日局': 'カスガノ ツボネ', '竹久夢二': 'タケヒサ ユメジ', '紀ノ川': 'キノカワ', '北海道庁': 'ホッカイドーチョー', '武蔵野国': 'ムサシノ クニ', '北保健所': 'キタ ホケンジョ', '南保健所': 'ミナミ ホケンジョ', '東保健所': 'ヒガシ ホケンジョ', '西保健所': 'ニシ ホケンジョ', '中保健所': 'ナカ ホケンジョ', '関東一円': 'カントー イチエン', '関西一円': 'カンサイ イチエン', '県内一円': 'ケンナイ イチエン', '市内一円': 'シナイ イチエン', '漸々': 'ゼンゼン', '漸々に': 'ダンダンニ', '愈よ': 'イヨイヨ', '文華': 'ブンカ', '文華堂': 'ブンカドー', '夜も日も': 'ヨモ ヒモ', '一せい': 'イッセイ', '一せいに': 'イッセイニ', 'お照': 'オテル', 'お延': 'オノブ', '遽に': 'ニワカニ', '遽か': 'ニワカ', '退がっ': 'サガッ', '退がる': 'サガル', '退がり': 'サガリ', '独乙': 'ドイツ', '独逸': 'ドイツ', '白髪': 'シラガ', '吉良': 'キラ', '吉良家': 'キラケ', '吾助': 'ゴスケ', '一学': 'イチガク', 'お三輪': 'オミワ', '千坂兵部': 'チザカ ヒョーブ', 'お箏': 'オコト', '視機能': 'シキノー', '医学会': 'イガクカイ', '米国医学会': 'ベイコク イガクカイ', '名は体を表す': 'ナワ タイヲ アラワス', '日視連': 'ニチシレン', '日視連関東': 'ニチシレン カントー', 'お局': 'オツボネ', 'お局様': 'オツボネサマ', 'はまっ子': 'ハマッコ', '脳原性': 'ノーゲンセイ', '両耳': 'リョーミミ', '母平均': 'ボヘイキン', '母分散': 'ボブンサン', '母比率': 'ボヒリツ', '母標準偏差': 'ボヒョージュン ヘンサ', '母相関係数': 'ボソーカン ケイスー', '正の数': 'セイノ スー', '負の数': 'フノ スー', '合葬墓': 'ガッソーボ', '分限処分': 'ブンゲン ショブン', '分限免職': 'ブンゲン メンショク', '分限休職': 'ブンゲン キューショク', '職員の分限': 'ショクインノ ブンゲン', '下戸山': 'シモトヤマ', '経堂ケ池': 'キョードーガイケ', '経堂ヶ池': 'キョードーガイケ', '一時金': 'イチジキン', '水上交通': 'スイジョー コーツー', '水上バス': 'スイジョー バス', '待期': 'タイキ', '待期期間': 'タイキ キカン', '被膜殻': 'ヒマクカク', '千音寺': 'センノンジ', '共創': 'キョーソー', '水処理': 'ミズショリ', '福祉司': 'フクシシ', '心理司': 'シンリシ', '局用地': 'キョク ヨーチ', '白鳥地区': 'シロトリ チク', '加藤一登': 'カトー カズト', '床の中': 'トコノ ナカ', '突を': 'ツキヲ', '這入て': 'ハイッテ', '快よい': 'ココロヨイ', '快よく': 'ココロヨク', '快よさ': 'ココロヨサ', '快よかっ': 'ココロヨカッ', '吾が輩': 'ワガハイ', '我が輩': 'ワガハイ', '誘かい': 'ユーカイ', '全たく': 'マッタク', '知り合': 'シリアイ', '日糖': 'ニットー', '日糖事件': 'ニットー ジケン', '構やしない': 'カマヤ シナイ', '構やしません': 'カマヤ シマセン', '一つ所': 'ヒトツ トコロ', '着京': 'チャッキョー', '自から': 'ミズカラ', '誠吾': 'セイゴ', '彼れ': 'カレ', 'べか舟': 'ベカブネ', 'ぶっくれ舟': 'ブックレブネ', '海苔漉き小屋': 'ノリスキゴヤ', '廻り道': 'マワリミチ', 'お父っさん': 'オトッサン', '看視人': 'カンシニン', '保家彩良': 'ホケ アヤミ', '神辺': 'カンナベ', '神辺町': 'カンナベチョー', '間ばつ材': 'カンバツザイ', '間ばつ': 'カンバツ', '坂路': 'ハンロ', '坂路コース': 'ハンロ コース', '掘立柱': 'ホッタテバシラ', '掘立柱建物': 'ホッタテバシラ タテモノ', '末梢血': 'マッショーケツ', '末梢血幹細胞': 'マッショーケツ カンサイボー', '幹細胞': 'カンサイボー', '造血幹細胞': 'ゾーケツ カンサイボー', '底泥': 'テイデイ', '焼畑': 'ヤキハタ', 'マンホール蓋': 'マンホールフタ', '鈎の陣': 'マガリノ ジン', '農作物': 'ノーサクブツ', '入封': 'ニューホー', '二の丸': '2ノマル', '三の丸': '3ノマル', '一戸建て': '1コダテ', '一戸建': '1コダテ', '八景': '8ケイ', '七所神社': 'ナナショ ジンジャ', '縁の下': 'エンノシタ', '池上': 'イケガミ', '燗徳利': 'カンドクリ', '上中層': 'ジョーチューソー', '二桁': 'フタケタ', '晶系': 'ショーケイ', '文の京': 'フミノ ミヤコ', '願さん': 'ガンサン', '鉄筋コンクリート造': 'テッキン コンクリートヅクリ', '鉄骨鉄筋コンクリート造': 'テッコツ テッキン コンクリートヅクリ', '二枚貝': '2マイガイ', '七味唐辛子': '7ミ トーガラシ', '七味': '7ミ', '湖南': 'コナン', '瀬谷': 'セヤ', '葉山東': 'ハヤマ ヒガシ', '里内': 'サトウチ', '謄抄本': 'トーショーホン', '原木栽培': 'ゲンボク サイバイ', '三方晶系': 'サンポー ショーケイ', '斜方晶系': 'シャホー ショーケイ', '立方晶系': 'リッポー ショーケイ', '正方晶系': 'セイホー ショーケイ', '単斜晶系': 'タンシャ ショーケイ', '三斜晶系': 'サンシャ ショーケイ', '六方晶系': 'ロッポー ショーケイ', '一桁': 'ヒトケタ', '塩谷': 'シオノヤ', '塩谷町': 'シオヤマチ', '塩谷郡': 'シオヤグン', '納田': 'ノーダ', '柴原和': 'シバハラ ヤワラ', '権令': 'ゴンレイ', '国文学会': 'コクブンガクカイ', '露崎': 'ツユザキ', '大高善兵衛': 'オオタカ ゼンベエ', '代助': 'ダイスケ', '三組町': 'ミクミチョー', '芦畑': 'アシバタケ', '吉田屋': 'ヨシダヤ', '就学前': 'シューガク マエ', 'めいとう': 'メイトー', '神田公園': 'ジンデン コーエン', '高坂公園': 'タカサカ コーエン', '鳥居亮': 'トリイ リョー', '佐藤雅紀': 'サトー マサキ', '充放電': 'ジューホーデン', '県警察': 'ケン ケイサツ', '県警察本部': 'ケン ケイサツ ホンブ', '水のう': 'スイノー', '水嚢': 'スイノー', '福和伸夫': 'フクワ ノブオ', '八雲町': 'ヤクモチョー', '名城公園北園': 'メイジョー コーエン キタエン', '野崎': 'ノザキ', '野崎白菜': 'ノザキ ハクサイ', '高田松原': 'タカタ マツバラ', '浸水深': 'シンスイシン', '山吹谷': 'ヤマブキダニ', '隅櫓': 'スミヤグラ', '西南隅櫓': 'セイナン スミヤグラ', '東南隅櫓': 'トーナン スミヤグラ', '西北隅櫓': 'セイホク スミヤグラ', '桂新堂': 'ケイシンドー', '幹神宮': 'カン ジングー', '名興中駒ビル': 'メイコー ナカコマ ビル', '斜め読み': 'ナナメヨミ', '縁の下の力持ち': 'エンノシタノ チカラモチ', '湧水': 'ユースイ', '湧水湿地': 'ユースイ シッチ', '同祭': 'ドーサイ', '弥次ヱ町': 'ヤジエチョー', '市場本場': 'シジョー ホンジョー', '卸売市場本場': 'オロシウリ シジョー ホンジョー', '精華町': 'セイカチョー', '武射郡': 'ムシャグン', '武射': 'ムシャ', '真忠組': 'シンチューグミ', '仮名手本': 'カナデホン', '仮名手本忠臣蔵': 'カナデホン チューシングラ', '通信掛': 'ツーシンガカリ', '継立': 'ツギタテ', '谷津': 'ヤツ', '大区小区制': 'ダイク ショークセイ', '小区': 'ショーク', '大区': 'ダイク', '文字瓦': 'モジガワラ', '川蒸汽': 'カワジョーキ', '川蒸気': 'カワジョーキ', '階建': 'カイダテ', '冷暖': 'レイダン', '無人': 'ムジン', 'まほう': 'マホー', '同時間': 'ドージカン', '同時間内': 'ドージカンナイ', '赤塚町': 'アカツカチョー', '二通り': 'フタトオリ', '千種創一': 'チグサ ソーイチ', '小田井': 'オタイ', '河内清彦': 'カワウチ キヨヒコ', '菅野亜紀': 'スガノ アキ', '山勢': 'ヤマセ', '山勢松韻': 'ヤマセ ショーイン', '音列記号': 'オンレツ キゴー', '音列': 'オンレツ', '兵馬': 'ヒョーマ', '兵馬俑': 'ヘイバヨー', '宇津木兵馬': 'ウツキ ヒョーマ', '宇津木': 'ウツキ', 'お葉': 'オヨー', '玉目': 'タマメ', '豊世': 'トヨセ', '八束': 'ヤツカ', '於通': 'オツー', '小寺政職': 'オデラ マサモト', '道也先生': 'ドーヤ センセイ', '白井道也': 'シライ ドーヤ', '名市大東部': 'メイシダイ トーブ', '温室前館': 'オンシツ ゼンカン', '聴松閣': 'チョーショーカク', '三笑亭': 'サンショーテイ', '短詩型': 'タンシケイ', '思い出話': 'オモイデバナシ', '矢田': 'ヤダ', '控えの間': 'ヒカエノ マ', '次の間': 'ツギノ マ', '永井民部': 'ナガイ ミンブ', '堀東': 'ホリヒガシ', '謁見の間': 'エッケンノ マ', '鏡の間': 'カガミノ マ', '客の間': 'キャクノ マ', '奥の間': 'オクノ マ', '仏の間': 'ホトケノ マ', '松の間': 'マツノ マ', '竹の間': 'タケノ マ', '梅の間': 'ウメノ マ', '桜の間': 'サクラノ マ', '鶴の間': 'ツルノ マ', '孔雀の間': 'クジャクノ マ', '大広間': 'オオヒロマ', '二之丸': '2ノマル', '中堀橋': 'ナカホリバシ', '伊部村': 'イベムラ', '宿直の間': 'トノイノ マ', 'すうと': 'スート', 'すうっと': 'スーット', '佐八': 'サハチ', '佐八町': 'ソーチチョー', '幸山': 'ユキヤマ', '百万坪': 'ヒャクマンツボ', '堀南': 'ホリミナミ', '浦粕町': 'ウラカスチョー', '浦粕': 'ウラカス', '昔し': 'ムカシ', '瓠': 'フクベ', '目見医': 'メミエイ', '前借': 'マエガリ', '前借り': 'マエガリ', '東湾': 'トーワン', '石灰粉': 'セッカイフン', '新川堀': 'シンカワボリ', 'お秀': 'オヒデ', '長イス': 'ナガイス', 'おとし戸': 'オトシド', '落とし戸': 'オトシド', '考げえ': 'カンゲエ', '考げえて': 'カンゲエテ', '当もなく': 'アテモ ナク', '当もない': 'アテモ ナイ', '頭を垂れ': 'コーベヲ タレ', '頭を垂れる': 'コーベヲ タレル', '頭を垂れた': 'コーベヲ タレタ', '頭を垂れて': 'コーベヲ タレテ', '食用油': 'ショクヨー アブラ', '誕生月': 'タンジョーヅキ', '引落口座': 'ヒキオトシ コーザ', '引落': 'ヒキオトシ', '引落し': 'ヒキオトシ', '口座引落': 'コーザ ヒキオトシ', '口座引落し': 'コーザ ヒキオトシ', '初乗運賃': 'ハツノリ ウンチン', '初乗り運賃': 'ハツノリ ウンチン', '初乗': 'ハツノリ', '描き下ろし': 'カキオロシ', '描き下ろす': 'カキオロス', '描き下ろさ': 'カキオロサ', '描き下ろした': 'カキオロシタ', '描きおろし': 'カキオロシ', '辛國神社': 'カラクニ ジンジャ', '辛国神社': 'カラクニ ジンジャ', '辛國': 'カラクニ', '松水苑': 'ショースイエン', '美陵': 'ミササギ', '成弥': 'セイヤ', '旭翠': 'キョクスイ', '盛土': 'モリド', '盛り土': 'モリド', '共存': 'キョーソン', '共存共栄': 'キョーソン キョーエイ', '集積所': 'シューセキジョ', 'ごみ集積所': 'ゴミ シューセキジョ', 'ゴミ集積所': 'ゴミ シューセキジョ', '資源集積所': 'シゲン シューセキジョ', '給水所': 'キュースイジョ', '豊里': 'トヨサト', '六斗': 'ロクト', '上郷': 'カミゴー', '唎酒師': 'キキザケシ', '唎き酒': 'キキザケ', '百名山': '100メイザン', '日本百名山': 'ニホン 100メイザン', '高山性': 'コーザンセイ', '睡蓮鉢': 'スイレンバチ', '傷病人': 'ショービョーニン', '宝幢院': 'ホードーイン', '下大角豆': 'シモササギ', '上大角豆': 'カミササギ', '学園東大通り': 'ガクエン ヒガシ オオドオリ', '学園西大通り': 'ガクエン ニシ オオドオリ', '東大通り': 'ヒガシ オオドオリ', '西大通り': 'ニシ オオドオリ', '便潜血': 'ベン センケツ', '便潜血検査': 'ベン センケツ ケンサ', '大腸がん便潜血検査': 'ダイチョーガン ベン センケツ ケンサ', '草戸千軒': 'クサド センゲン', '二葉の里': 'フタバノ サト', '二葉': 'フタバ', '松ケ迫': 'マツガサコ', '松ヶ迫': 'マツガサコ', '土路生': 'トロブ', '比良': 'ヒラ', '一時滞在': 'イチジ タイザイ', '一時滞在施設': 'イチジ タイザイ シセツ', '白金高輪': 'シロカネ タカナワ', 'ゆうパック': 'ユーパック', 'ゆうメール': 'ユーメール', 'ゆうちょ': 'ユーチョ', '操向': 'ソーコー', '操向装置': 'ソーコー ソーチ', '乾皮症': 'カンピショー', '貼布': 'チョーフ', '市区町村長等': 'シクチョーソンチョー トー', '市町村長等': 'シチョーソンチョー トー', '常況': 'ジョーキョー', '安全靴': 'アンゼングツ', '続き部屋': 'ツヅキベヤ', '中手指節': 'チューシュ シセツ', '中手指節関節': 'チューシュ シセツ カンセツ', '残遺': 'ザンイ', '温水': 'オンスイ', '前々月': 'ゼンゼンゲツ', '前々年': 'ゼンゼンネン', '前々日': 'ゼンゼンジツ', '前々年度': 'ゼンゼンネンド', '他眼': 'タガン', '一眼の視力': '1ガンノ シリョク', '駅務室': 'エキムシツ', '駅務': 'エキム', '湯島': 'ユシマ', '補助杖': 'ホジョヅエ', '歩行補助杖': 'ホコー ホジョヅエ', '電動板': 'デンドーバン', '人工鼻': 'ジンコーバナ', '収尿器': 'シューニョーキ', 'マル障': 'マルショー', '小日向': 'コヒナタ', '顔写真': 'カオジャシン', '名市大': 'メイシダイ', '名市大生': 'メイシダイセイ', '開閉会式': 'カイヘイカイシキ', '千畝': 'チウネ', '杉原千畝': 'スギハラ チウネ', '声なき声': 'コエ ナキ コエ', '鯱城': 'コジョー', '鯱城学園': 'コジョー ガクエン', '馬出': 'ウマダシ', '大江川': 'オオエガワ', '汎太平洋': 'ハンタイヘイヨー', '此間': 'コノ アイダ', '難有う': 'アリガトー', '難有い': 'アリガタイ', '難有く': 'アリガタク', '難有かっ': 'アリガタカッ', '難有さ': 'アリガタサ', '難有がっ': 'アリガタガッ', '難有がる': 'アリガタガル', '振甫町': 'シンポチョー', '振甫': 'シンポ', '人とペット': 'ヒトト ペット', 'アメリカ大使館': 'アメリカ タイシカン', 'アメリカ領事館': 'アメリカ リョージカン', 'アメリカ総領事館': 'アメリカ ソーリョージカン', '大戦': 'タイセン', '大戦中': 'タイセンチュー', '大戦後': 'タイセンゴ', '小悪魔': 'コアクマ', '八つ橋': 'ヤツハシ', '八ツ橋': 'ヤツハシ', '古今和歌集': 'コキン ワカシュー', '古今集': 'コキンシュー', '嫡出子': 'チャクシュツシ', '非嫡出子': 'ヒチャクシュツシ', '読本': 'トクホン', 'ロン毛': 'ロンゲ', '悪名高い': 'アクミョーダカイ', '悪名高く': 'アクミョーダカク', '雨露': 'アメツユ', '明後日': 'アサッテ', '大気圧': 'タイキアツ', '下述': 'カジュツ', '地溝帯': 'チコータイ', '大地溝帯': 'ダイチコータイ', '防振': 'ボーシン', '砲丸投': 'ホーガンナゲ', '砲丸投げ': 'ホーガンナゲ', '円盤投': 'エンバンナゲ', 'やり投': 'ヤリナゲ', 'ハンマー投': 'ハンマーナゲ', '同一直線': 'ドーイツ チョクセン', '同一直線上': 'ドーイツ チョクセンジョー', '静やか': 'シズヤカ', '女真': 'ジョシン', '女真族': 'ジョシンゾク', '飛鳥': 'アスカ', '藤原京': 'フジワラキョー', '東南部': 'トーナンブ', '西南部': 'セイナンブ', '西北部': 'セイホクブ', '東北部': 'トーホクブ', '落葉高木': 'ラクヨー コーボク', '常緑高木': 'ジョーリョク コーボク', '真菌': 'シンキン', '真菌類': 'シンキンルイ', '真菌症': 'シンキンショー', '外燃機関': 'ガイネン キカン', '内燃機関': 'ナイネン キカン', '持出品': 'モチダシヒン', '非常持出品': 'ヒジョー モチダシヒン', '持ち出し品': 'モチダシヒン', '非常持出袋': 'ヒジョー モチダシブクロ', '持出袋': 'モチダシブクロ', '忍びない': 'シノビナイ', '物足らない': 'モノタラナイ', '物足らなさ': 'モノタラナサ', '物足りない': 'モノタリナイ', '物足りなさ': 'モノタリナサ', '百カ日': 'ヒャッカニチ', '百か日': 'ヒャッカニチ', '百箇日': 'ヒャッカニチ', '心遣': 'ココロヅカイ', '葉洩日': 'ハモレビ', '葉洩れ日': 'ハモレビ', '木洩れ日': 'コモレビ', '木洩日': 'コモレビ', '一仕事': 'ヒトシゴト', '一廻り': 'ヒトマワリ', '四つ手駕籠': 'ヨツデカゴ', '尼さん': 'アマサン', '縫取物': 'ヌイトリモノ', '縫取り': 'ヌイトリ', 'お供': 'オトモ', '矢張': 'ヤハリ', '矢張り': 'ヤハリ', '北国街道': 'ホッコク カイドー', '八幡神社': 'ハチマン ジンジャ', 'お住居': 'オスマイ', '一週': '1シュー', '中山間': 'チューサンカン', '中山間地域': 'チューサンカン チイキ', '小雨決行': 'ショーウ ケッコー', '二元代表制': '2ゲン ダイヒョーセイ', '猪高緑地': 'イタカ リョクチ', '百俵': '100ピョー', '伝統玩具': 'デントー ガング', '郷土玩具': 'キョード ガング', '木曽三川': 'キソ 3セン', '第一線': 'ダイ1セン', '脱衣所': 'ダツイジョ', '骨密度': 'コツミツド', '大津波': 'オオツナミ', '大津波警報': 'オオツナミ ケイホー', '近所付き合い': 'キンジョヅキアイ', '近所付合い': 'キンジョヅキアイ', 'ご近所付き合い': 'ゴキンジョヅキアイ', '夏の夜の夢': 'ナツノ ヨノ ユメ', '個躰': 'コタイ', '船躰': 'センタイ', '五体': 'ゴタイ', '紙パック': 'カミパック', '骨粗しょう症': 'コツ ソショーショー', '骨粗鬆症': 'コツ ソショーショー', '比婆牛': 'ヒバギュー', '頸腕': 'ケイワン', '頸肩腕症候群': 'ケイケンワン ショーコーグン', '手頸': 'テクビ', '手頚': 'テクビ', '足頸': 'アシクビ', '足頚': 'アシクビ', 'うしろ頸': 'ウシロクビ', '後ろ頸': 'ウシロクビ', '襟頸': 'エリクビ', '猪頸': 'イクビ', '御前さん': 'オマエサン', '色分': 'イロワケ', '郵便函': 'ユービンバコ', '無きが如し': 'ナキガゴトシ', '無きが如く': 'ナキガゴトク', '無きが如き': 'ナキガゴトキ', '無きがごとし': 'ナキガゴトシ', '無きがごとく': 'ナキガゴトク', '無きがごとき': 'ナキガゴトキ', '子宮頸がん': 'シキュー ケイガン', '子宮頸癌': 'シキュー ケイガン', '頸がん': 'ケイガン', '子宮頸部': 'シキュー ケイブ', '頸椎': 'ケイツイ', '頸動脈': 'ケイドーミャク', '頸部': 'ケイブ', '頸髄': 'ケイズイ', '頸肩腕': 'ケイケンワン', '頸静脈': 'ケイジョーミャク', '基町': 'モトマチ', '点譜': 'テンプ', '墨字楽譜': 'スミジ ガクフ', '重症筋無力症': 'ジューショー キンムリョクショー', '筋無力症': 'キンムリョクショー', '一工夫': 'ヒトクフー', '一手間': 'ヒトテマ', '一苦労': 'ヒトクロー', '一安心': 'ヒトアンシン', '茂原': 'モバラ', '黙然': 'モクネン', '黙然と': 'モクネント', '毎年': 'マイトシ', '如何': 'イカン', '上方': 'ジョーホー', '車いす': 'クルマイス', '車椅子': 'クルマイス',
    // 日本点字委員会『日本の点字』（27〜45号）・日本点字図書館の資料の点字版と比べて分かった読み（点字・視覚障害の分野の語など）
    '日点委': 'ニッテンイ', '日点': 'ニッテン', '日点研': 'ニッテンケン', '墨字': 'スミジ', '墨字版': 'スミジバン', '墨点字': 'スミテンジ',
    '図形': 'ズケイ', '盲教育': 'モーキョーイク', '盲教育界': 'モーキョーイクカイ', '盲教育史': 'モーキョーイクシ', '盲学生': 'モーガクセイ', '盲界': 'モーカイ', '盲生': 'モーセイ',
    '盲ろう': 'モーロー', '盲聾': 'モーロー', '盲ろう者': 'モーローシャ', '盲聾者': 'モーローシャ', '盲字': 'モージ', '盲児': 'モージ', '盲唖': 'モーア', '盲啞': 'モーア',
    '訓盲': 'クンモー', '訓盲院': 'クンモーイン', '訓盲点字': 'クンモー テンジ', '全日盲研': 'ゼンニチモーケン', '日盲委': 'ニチモーイ', '日盲連': 'ニチモーレン', '日盲社協': 'ニチモーシャキョー',
    '触読': 'ショクドク', '触読者': 'ショクドクシャ', '触図': 'ショクズ', '触地図': 'ショクチズ', '触知': 'ショクチ', '触察': 'ショクサツ',
    '語': 'ゴ', '語種': 'ゴシュ', '語例': 'ゴレイ', '点字仮名': 'テンジガナ', '仮名交じり': 'カナマジリ', '仮名交じり文': 'カナマジリブン', '仮名文字': 'カナモジ',
    '中点': 'ナカテン', '行替え': 'ギョーガエ', '行移し': 'ギョーウツシ', '詩行符': 'シギョーフ', '大文字': 'オオモジ', '大文字符': 'オオモジフ', '小文字符': 'コモジフ',
    '長音符': 'チョーオンフ', '撥音符': 'ハツオンフ', '数符': 'スーフ', '閉じ符号': 'トジフゴー', '点筆': 'テンピツ', '点字本': 'テンジボン', '点毎': 'テンマイ', '出版所': 'シュッパンジョ',
    '白杖': 'ハクジョー', '鍼灸': 'シンキュー', '鍼灸師': 'シンキューシ', '鍼按': 'シンアン', '短形語': 'タンケイゴ', '可読性': 'カドクセイ',
    '英米': 'エイベイ', '亜鉛板': 'アエンバン', '街中': 'マチナカ', '特化': 'トッカ', '論文集': 'ロンブンシュー', '高等学校長': 'コートー ガッコーチョー',
    '日本点字図書館': 'ニッポン テンジ トショカン', '東日本': 'ヒガシ ニホン', '西日本': 'ニシ ニホン', '大日本': 'ダイニッポン',
    '五十音': '50オン', '五線譜': '5センフ', '百年': '100ネン', 'もう一度': 'モー 1ド', '我が国': 'ワガクニ', '関西学院': 'カンセイ ガクイン',
    '毎日新聞': 'マイニチ シンブン', '毎日新聞社': 'マイニチ シンブンシャ', '東京教育大学': 'トーキョー キョーイク ダイガク',
    'そういった': 'ソー イッタ', 'こういった': 'コー イッタ', 'ああいった': 'アー イッタ', 'どういった': 'ドー イッタ', 'それにしても': 'ソレニ シテモ', 'いずれにしても': 'イズレニ シテモ',
    'お変わりありません': 'オカワリ アリマセン', '言うまでもなく': 'イウマデモ ナク', '異穴': 'イケツ', '経穴': 'ケイケツ', '各氏': 'カク シ', 'あはき': 'アハキ', 'あはき師': 'アハキシ',
    '両先生': 'リョーセンセイ', '両氏': 'リョーシ', '六つ星': 'ムツボシ', '全視情協': 'ゼンシジョーキョー', '非営利': 'ヒ エイリ', '日本シリーズ': 'ニッポン シリーズ',
    '日本放送出版協会': 'ニッポン ホーソー シュッパン キョーカイ', '日本点訳奉仕団': 'ニッポン テンヤク ホーシダン', '直居': 'ナオイ', '訓盲院': 'クンモーイン', 'てびき': 'テビキ', '前置': 'ゼンチ', '一文': '1ブン', 'N響': 'Nキョー', '日本国': 'ニホンコク', '百人一首': '100ニン 1シュ', 'まちづくり': 'マチヅクリ', '街づくり': 'マチヅクリ', '根付い': 'ネヅイ', '根付く': 'ネヅク', '根付き': 'ネヅキ', '根付か': 'ネヅカ', '大通': 'オオドオリ', '視標': 'シヒョー', '補助犬': 'ホジョケン', '牛丼': 'ギュードン', '豚丼': 'ブタドン', '親子丼': 'オヤコドン', '中華丼': 'チューカドン', '旧字体': 'キュージタイ', '新字体': 'シンジタイ', '東金': 'トーガネ', '東金市': 'トーガネシ', '一番星': 'イチバンボシ', '数多く': 'カズ オオク', '数多い': 'カズ オオイ', '大活字本': 'ダイカツジボン', 'みなサーチ': 'ミナサーチ', '切れ続き': 'キレツヅキ',
    // 日視連点字図書館ニュース（点字版とテキスト版）で確かめた読みと区切り
    '今号': 'コンゴー', '日視連': 'ニチシレン', '日視連点図': 'ニチシレン テント', '東京都知事': 'トーキョート チジ', '勝海舟': 'カツ カイシュー',
    '川辺': 'カワベ', '広聴': 'コーチョー', '斜塔': 'シャトー', '高脂血症': 'コーシケツショー', '釣り好き': 'ツリズキ', '釣好き': 'ツリズキ',
    '磯場': 'イソバ', '薬膳': 'ヤクゼン', '胸焼け': 'ムネヤケ', '胸やけ': 'ムネヤケ', '薬草風呂': 'ヤクソーブロ',
    // 元号（千葉県文書館の点字：寛文 カンブン、享保 キョーホー、延享 エンキョー、宝暦 ホーレキ。辞書が人名に読むものを直す）
    '元和': 'ゲンナ', '承応': 'ジョーオー', '万治': 'マンジ', '寛文': 'カンブン', '延宝': 'エンポー', '天和': 'テンナ', '貞享': 'ジョーキョー', '享保': 'キョーホー', '元文': 'ゲンブン', '寛保': 'カンポー',
    '延享': 'エンキョー', '寛延': 'カンエン', '宝暦': 'ホーレキ', '安永': 'アンエイ', '享和': 'キョーワ', '弘化': 'コーカ', '嘉永': 'カエイ', '元治': 'ゲンジ', '元亀': 'ゲンキ', '明応': 'メイオー',
    '永正': 'エイショー', '大永': 'タイエイ', '享禄': 'キョーロク', '応永': 'オーエイ', '正長': 'ショーチョー', '永享': 'エイキョー', '嘉吉': 'カキツ', '文安': 'ブンアン', '享徳': 'キョートク', '康正': 'コーショー',
    '寛正': 'カンショー', '文正': 'ブンショー', '長享': 'チョーキョー', '延徳': 'エントク', '文亀': 'ブンキ', '暦応': 'リャクオー', '康永': 'コーエイ', '観応': 'カンノー', '延文': 'エンブン', '康安': 'コーアン',
    '応安': 'オーアン', '康暦': 'コーリャク', '至徳': 'シトク', '承久': 'ジョーキュー', '建武': 'ケンム', '元弘': 'ゲンコー', '文永': 'ブンエイ', '弘安': 'コーアン', '治承': 'ジショー', '寿永': 'ジュエイ',
    '建久': 'ケンキュー', '貞永': 'ジョーエイ', '宝治': 'ホージ', '建長': 'ケンチョー', '嘉禎': 'カテイ', '寛元': 'カンゲン', '正応': 'ショーオー', '永仁': 'エイニン', '嘉元': 'カゲン', '文保': 'ブンポー',
    '元亨': 'ゲンコー', '嘉暦': 'カリャク', '元徳': 'ゲントク', '保元': 'ホーゲン', '天慶': 'テンギョー', '承平': 'ジョーヘイ', '寛弘': 'カンコー', '正暦': 'ショーリャク', '天暦': 'テンリャク', '昌泰': 'ショータイ',
    '寛平': 'カンピョー', '仁和': 'ニンナ', '元慶': 'ガンギョー', '貞観': 'ジョーガン', '弘仁': 'コーニン', '延暦': 'エンリャク', '宝亀': 'ホーキ', '神亀': 'ジンキ', '和銅': 'ワドー', '霊亀': 'レイキ',
    '白雉': 'ハクチ',
    // 千葉県文書館の点字で確かめた読みと区切り
    '弘法大師': 'コーボー ダイシ', '駐日': 'チューニチ', '一晩中': 'ヒトバンジュー', '一日中': '1ニチジュー', '一年中': '1ネンジュー', '一コマ': 'ヒトコマ', '一こま': 'ヒトコマ',
    'ほんもの': 'ホンモノ', '生き証人': 'イキショーニン', '連合国軍': 'レンゴーコクグン', '大網白里町': 'オオアミ シラサトマチ', '大網白里市': 'オオアミ シラサトシ', '文書群': 'モンジョグン',
    // 日視連「愛盲時報」（点字版とテキスト版）で確かめた読みと区切り
    '皆様方': 'ミナサマガタ', '皆さん方': 'ミナサンガタ', '接遇': 'セツグー', '旧年中': 'キューネンチュー', '公私共に': 'コーシ トモニ', '公私ともに': 'コーシ トモニ',
    '中途失聴者': 'チュート シッチョーシャ', '失聴者': 'シッチョーシャ', '委任払い': 'イニンバライ', '駅ホーム': 'エキ ホーム', '関係府省庁': 'カンケイ フショーチョー',
    '府省庁': 'フショーチョー', '施術': 'セジュツ', 'ゆうちょ銀行': 'ユーチョ ギンコー', 'ゆうちょ': 'ユーチョ', 'ロービジョン': 'ロービジョン', '西日本': 'ニシニホン',
    '東日本': 'ヒガシ ニホン', '減災': 'ゲンサイ', '眼疾患': 'ガン シッカン', '左右眼': 'サユーガン', '暗点': 'アンテン', '中心暗点': 'チューシン アンテン',
    '当道': 'トードー', '当道座': 'トードーザ', '視覚リハ': 'シカク リハ', 'ブロック塀': 'ブロックベイ',
    'タッチパネル': 'タッチ パネル', 'ラジオドラマ': 'ラジオ ドラマ', 'セクシャルハラスメント': 'セクシャル ハラスメント', 'セクシュアルハラスメント': 'セクシュアル ハラスメント',
    'ホームヘルプサービス': 'ホーム ヘルプ サービス', 'ホームヘルプ': 'ホーム ヘルプ', 'ホームヘルパー': 'ホーム ヘルパー', 'リンクワーカー': 'リンク ワーカー', '顔認証': 'カオニンショー',
    '紐付け': 'ヒモヅケ', '紐づけ': 'ヒモヅケ', 'ひも付け': 'ヒモヅケ', 'ひもづけ': 'ヒモヅケ', 'きめ細かい': 'キメ コマカイ', 'きめ細かな': 'キメ コマカナ', 'きめ細かく': 'キメ コマカク',
    'きめ細やか': 'キメ コマヤカ', '非会員': 'ヒ カイイン', 'わが国': 'ワガ クニ',
    '四捨五入': '4シャ 5ニュー', '公欠': 'コーケツ', 'スクールロイヤー': 'スクール ロイヤー',
    '正副議長': 'セイフク ギチョー', '正副委員長': 'セイフク イインチョー', '地産地消': 'チサン チショー', '肺疾患': 'ハイ シッカン', '中高一貫': 'チューコー イッカン',
    '中高一貫校': 'チューコー イッカンコー', '終活': 'シューカツ', 'アクリル板': 'アクリルバン', '選挙区内': 'センキョクナイ', '司令塔': 'シレイトー',
    // 依存 イソン（点字の手本 443：43）、全都道府県 ゼントドーフケン（16：1）
    '依存': 'イソン', '全市町村': 'ゼンシチョーソン', '全市区町村': 'ゼンシクチョーソン', '全都道府県': 'ゼントドーフケン',
    // 小説の古い書き方（名古屋点訳ネットワークの点字図書）
    '三千代': 'ミチヨ', '二十面相': '20メンソー', '已むを得ず': 'ヤムヲ エズ', '已むを得ない': 'ヤムヲ エナイ', '已むを得': 'ヤムヲ エ', '能く': 'ヨク', '凝と': 'ジット', '固より': 'モトヨリ',
    'お父さま': 'オトーサマ', 'お父様': 'オトーサマ', 'おとうさま': 'オトーサマ', 'お兄様': 'オニイサマ', 'お兄さま': 'オニイサマ', 'お姉様': 'オネエサマ', 'お姉さま': 'オネエサマ',
    'この期': 'コノゴ', 'あなた方': 'アナタガタ', '貴方方': 'アナタガタ', '一たい': 'イッタイ', '何月': 'ナンガツ', '真っ二つ': 'マップタツ', '六波羅': 'ロクハラ',
    // 広報つくば の点字から（点字データ 1ガンレフ 13：0、ダイ1シュ 65：0、ビョージ 280：0、タイソセイ 27、コーシツ 164）
    // 日本点字事情かわら版（横浜市立盲特別支援学校点字研究部）の点字から：一語 1ゴ（イチゴ はくだもの）、波線 ナミセン（67：26）、縮字・改ページ・小問・同一行・全日盲・晴盲
    '一語': '1ゴ', '一語一語': '1ゴ 1ゴ', '開拗音': 'カイヨーオン', '合拗音': 'ゴーヨーオン', '拗音系': 'ヨーオンケイ', '丸印': 'マルジルシ', 'バツ印': 'バツジルシ', '星印': 'ホシジルシ', '米印': 'コメジルシ',
    '関視研': 'カンシケン', '姿形': 'スガタカタチ', 'ページ替え': 'ページガエ', '点消し棒': 'テンケシボー', '入り混ざっ': 'イリマザッ', '入り混ざる': 'イリマザル', '入り混ざり': 'イリマザリ',
    '角カッコ': 'カクカッコ', '角かっこ': 'カクカッコ', '小カッコ': 'ショーカッコ', '小かっこ': 'ショーカッコ', '大カッコ': 'ダイカッコ', '中カッコ': 'チューカッコ', '亀甲カッコ': 'キッコーカッコ', '二重カギ': 'フタエカギ', '二重かぎ': 'フタエカギ',
    '何行': 'ナンギョー', '下画面': 'シタガメン', '上画面': 'ウエガメン', '各行': 'カクギョー', '墨訳': 'スミヤク', '波線': 'ナミセン', '縮字': 'シュクジ', '改ページ': 'カイページ', '小問': 'ショーモン', '大問': 'ダイモン', '小テスト': 'ショーテスト',
    '同一行': 'ドーイツギョー', '全日盲': 'ゼンニチモー', '晴盲': 'セイモー', '活用形': 'カツヨーケイ', '一切抜き': 'イッサイ ヌキ',
    '筑穂': 'ツクホ', '読取': 'ヨミトリ', '淡海': 'オーミ', '湖国': 'ココク', '低山': 'テイザン', '下処理': 'シタショリ', '小体型': 'ショータイガタ', 'リンパ節': 'リンパセツ', 'お茶のみ話': 'オチャノミバナシ', '福来みかん': 'フクレ ミカン',
    '一眼レフ': '1ガンレフ', '油売り口上': 'アブラウリ コージョー', '売り口上': 'ウリコージョー', '第一種': 'ダイ1シュ', '第二種': 'ダイ2シュ', '第三種': 'ダイ3シュ', '病児': 'ビョージ', '病児保育': 'ビョージ ホイク', '申請月': 'シンセイヅキ',
    '体組成': 'タイソセイ', '体組成計': 'タイソセイケイ', '公室': 'コーシツ', '洞峰': 'ドーホー', '洞峰公園': 'ドーホー コーエン', '五浦': 'イヅラ', '骨強度': 'コツ キョード', '口上': 'コージョー',
    '一寸': 'チョット', '一図に': 'イチズニ', '果し合': 'ハタシアイ', '果し合い': 'ハタシアイ', '一図な': 'イチズナ', '第一番': 'ダイ1バン', '第一等': 'ダイ1トー', '一流': '1リュー', '第一流': 'ダイ1リュー', '一朝一夕': '1チョー 1セキ', '一刀流': '1トーリュー',
    '一世一代': '1セ 1ダイ', '第一人者': 'ダイ1ニンシャ', '一等賞': '1トーショー', '一等': '1トー', 'くだすっ': 'クダスッ', '何月何日': 'ナンガツ ナンニチ',
    'ひょっとしたら': 'ヒョット シタラ', 'ひょっとすると': 'ヒョット スルト', '懐中電灯': 'カイチュー デントー', '懐中電燈': 'カイチュー デントー', 'どういたしまして': 'ドー イタシマシテ',
    '真二つ': 'マップタツ', '願わく': 'ネガワク', '一度に': 'イチドニ', '万一': 'マンイチ', '腹の中': 'ハラノ ナカ', 'お腹の中': 'オナカノ ナカ', '御腹の中': 'オナカノ ナカ', '兎に角': 'トニカク',
    '而して': 'ソシテ', '万更': 'マンザラ', 'まっ蒼': 'マッサオ', '真っ蒼': 'マッサオ', '昨夕': 'ユーベ', '上り框': 'アガリガマチ', '上がり框': 'アガリガマチ', 'ほの白': 'ホノジロ',
    'ほの白い': 'ホノジロイ', 'ほの白く': 'ホノジロク', '悪口': 'ワルクチ', '三角形': '3カクケイ', '四角形': '4カクケイ', '五角形': '5カクケイ', '六角形': '6カクケイ', 'もう一遍': 'モー 1ペン', 'おっ母さん': 'オッカサン', 'おっ母': 'オッカ', '薄ら': 'ウスラ', '見惚れ': 'ミトレ', '見惚れる': 'ミトレル', '河原': 'カワラ', '無頓着': 'ムトンチャク',
    '可い': 'イイ', '俄か': 'ニワカ', 'まっ赤': 'マッカ', 'まっ青': 'マッサオ', 'まっ白': 'マッシロ', 'まっ黒': 'マックロ',
    '某日': 'ボージツ', '何だい': 'ナンダイ', '与うる': 'アタウル', '何時でも': 'イツデモ', '何時も': 'イツモ', '何時か': 'イツカ', '何時の間にか': 'イツノマニカ', '些とも': 'チットモ', '些か': 'イササカ',
    '本部会': 'ホン ブカイ', '効果音': 'コーカオン', 'デイジーデータ': 'デイジー データ', 'デイジープレイヤー': 'デイジー プレイヤー', 'デイジー図書': 'デイジー トショ', '紙市場': 'カミ シジョー',
    '一行目': '1ギョーメ', '二行目': '2ギョーメ', '三行目': '3ギョーメ', '地方裁判所': 'チホー サイバンショ', '高等裁判所': 'コートー サイバンショ', '家庭裁判所': 'カテイ サイバンショ',
    '最高裁判所': 'サイコー サイバンショ', '簡易裁判所': 'カンイ サイバンショ', '非該当': 'ヒ ガイトー', '非認定': 'ヒ ニンテイ', 'クラスター': 'クラスター',
    '初春': 'ハツハル',
    // 厚生労働省の点字（障害者の等級表・法令）で確かめた読みと区切り
    '体幹': 'タイカン', '心疾患': 'シン シッカン', '前各号': 'ゼン カク ゴー', '前各項': 'ゼン カク コー', '各省各庁': 'カクショー カクチョー',
    '一上肢': '1ジョーシ', '一下肢': '1カシ', '両上肢': 'リョージョーシ', '両下肢': 'リョーカシ', '非進行性': 'ヒ シンコーセイ',
    // 小説の点字（名古屋点訳ネットワーク・モビールの点字図書）で確かめた読みと区切り
    '躯': 'カラダ', '軀': 'カラダ', '脛': 'スネ', '伝通院': 'デンズーイン', '二言三言': 'フタコト ミコト', '一夜': '1ヤ', '一夜漬け': 'イチヤヅケ', '一夜漬': 'イチヤヅケ',
    '二度と': '2ドト', '一度': '1ド', 'いちど': '1ド', 'もういちど': 'モー 1ド', '一人前': 'イチニンマエ', '明くる日': 'アクル ヒ', 'あくる日': 'アクル ヒ', '暢びり': 'ノンビリ', '暢気': 'ノンキ',
    'そんなふうに': 'ソンナ フーニ', 'こんなふうに': 'コンナ フーニ', 'あんなふうに': 'アンナ フーニ', 'どんなふうに': 'ドンナ フーニ',
    '遠慮なく': 'エンリョ ナク', '遠慮なし': 'エンリョ ナシ', '容赦なく': 'ヨーシャ ナク', '後ろ姿': 'ウシロ スガタ', 'うしろ姿': 'ウシロ スガタ', '力任せ': 'チカラ マカセ',
    '何もかも': 'ナニモ カモ', 'なにもかも': 'ナニモ カモ', 'たった今': 'タッタ イマ', 'たったいま': 'タッタ イマ', '一室': '1シツ', '先刻': 'サッキ',
    '我が身': 'ワガ ミ', 'わが身': 'ワガ ミ', '木の下': 'キノ シタ', '手の甲': 'テノ コー', '足の甲': 'アシノ コー', '夜が明け': 'ヨガ アケ', '夜が明ける': 'ヨガ アケル', '両界': 'リョーカイ',
    '日本盲人図書館': 'ニッポン モージン トショカン', '日本ライトハウス': 'ニッポン ライトハウス',
    // 点字の歴史の人名（姓と名のあいだは区切る）
    '石川倉次': 'イシカワ クラジ', '小西信八': 'コニシ ノブハチ', '左近允孝之進': 'サコンジョー コーノシン', '鳥居篤治郎': 'トリイ トクジロー', '本間一夫': 'ホンマ カズオ',
    '阿佐博': 'アサ ヒロシ', '中村京太郎': 'ナカムラ キョータロー', '好本督': 'ヨシモト タダス', '岩橋武夫': 'イワハシ タケオ', '熊谷鉄太郎': 'クマガイ テツタロー', '阿佐': 'アサ', '直居鉄': 'ナオイ テツ',
    // 音声学の用語（国際音声記号の表の名前：両唇 リョーシン・硬口蓋 コーコーガイ・反り舌 ソリジタ・前舌 ゼンゼツ・強勢 キョーセイ）
    '両唇': 'リョーシン', '両唇音': 'リョーシンオン', '唇歯': 'シンシ', '唇歯音': 'シンシオン', '円唇': 'エンシン', '非円唇': 'ヒエンシン', '唇音': 'シンオン', '唇音化': 'シンオンカ',
    '硬口蓋': 'コーコーガイ', '硬口蓋音': 'コーコーガイオン', '硬口蓋化': 'コーコーガイカ', '口蓋化': 'コーガイカ', '軟口蓋化': 'ナンコーガイカ', '咽頭化': 'イントーカ',
    '反り舌': 'ソリジタ', '反り舌音': 'ソリジタオン', '前舌': 'ゼンゼツ', '中舌': 'チューゼツ', '後舌': 'コーゼツ', '舌端': 'ゼッタン', '舌尖': 'ゼッセン', '舌背': 'ゼッパイ', '舌根': 'ゼッコン',
    '狭母音': 'セマボイン', '広母音': 'ヒロボイン', '半狭母音': 'ハンセマボイン', '半広母音': 'ハンヒロボイン', '二重母音': 'ニジューボイン', '三重母音': 'サンジューボイン',
    '有声': 'ユーセイ', '有声音': 'ユーセイオン', '無声音': 'ムセイオン', '有声化': 'ユーセイカ', '無声化': 'ムセイカ', '無気音': 'ムキオン',
    'はじき音': 'ハジキオン', 'ふるえ音': 'フルエオン', '弾音': 'ダンオン', '入破音': 'ニューハオン', '破擦音': 'ハサツオン', '閉鎖音': 'ヘイサオン',
    '強勢': 'キョーセイ', '第一強勢': 'ダイ1 キョーセイ', '第二強勢': 'ダイ2 キョーセイ',
    '歯音': 'シオン', '歯間音': 'シカンオン', '歯茎音': 'シケイオン', '後部歯茎': 'コーブ シケイ', '歯茎硬口蓋': 'シケイ コーコーガイ', '歯茎はじき音': 'シケイ ハジキオン',
    '調音点': 'チョーオンテン', '調音法': 'チョーオンホー', '調音者': 'チョーオンシャ',
    // 々 で辞書が分けてしまうときの読み（雨時々晴れ → 時＋々）
    '時々': 'トキドキ', '日々': 'ヒビ', '人々': 'ヒトビト', '我々': 'ワレワレ', '色々': 'イロイロ', '様々': 'サマザマ', '少々': 'ショーショー', '度々': 'タビタビ', '次々': 'ツギツギ',
    '各々': 'オノオノ', '個々': 'ココ', '徐々': 'ジョジョ', '近々': 'チカヂカ', '早々': 'ソーソー', '年々': 'ネンネン', '月々': 'ツキヅキ', '続々': 'ゾクゾク', '段々': 'ダンダン', '別々': 'ベツベツ',
    '数々': 'カズカズ', '国々': 'クニグニ', '家々': 'イエイエ', '山々': 'ヤマヤマ', '木々': 'キギ', '島々': 'シマジマ', '品々': 'シナジナ', '点々': 'テンテン', '転々': 'テンテン', '刻々': 'コクコク',
    // 公式の点字データ全体の数で決めた読み（日本 ニホン 3912：ニッポン 376、本市 ホンシ）。毎年は発行元で割れる（厚労省 マイネン、名古屋市 マイトシ）ので候補に出す
    '日本': 'ニホン', '日本年金機構': 'ニッポン ネンキン キコー', '日本郵便': 'ニッポン ユービン', '日本赤十字社': 'ニホン セキジュージシャ', '日本銀行': 'ニッポン ギンコー', '日本放送協会': 'ニッポン ホーソー キョーカイ', '本市': 'ホンシ', '本県': 'ホンケン', '本町': 'ホンチョー', '本区': 'ホンク', '本村': 'ホンソン', '本学': 'ホンガク', '本校': 'ホンコー', '本会': 'ホンカイ', '本件': 'ホンケン', '本書': 'ホンショ', '本法': 'ホンポー', '本省': 'ホンショー', '本庁': 'ホンチョー', '本制度': 'ホンセイド', '本事業': 'ホンジギョー', '各課': 'カク カ', '各月': 'カク ツキ', '款': 'カン', '対償': 'タイショー',
    // 公式の点字データ（厚生労働省）と比べて分かった、辞書の読みが違う・ない語
    '令和': 'レイワ', '令': 'レイ', '附則': 'フソク', '事業主': 'ジギョーヌシ', '届出': 'トドケデ', '獣医師': 'ジューイシ', '獣医': 'ジューイ', '被毛': 'ヒモー',
    '毎年度': 'マイネンド', '各省各庁': 'カク ショー カク チョー', '第三者': 'ダイ3シャ', '差し支えない': 'サシツカエ ナイ', '差支えない': 'サシツカエ ナイ', '差し支えなく': 'サシツカエ ナク', '差支えなく': 'サシツカエ ナク', '母犬': 'ボケン', '関係会社': 'カンケイガイシャ', '親事業主': 'オヤジギョーヌシ', '安定所': 'アンテイジョ',
    '前号': 'ゼンゴー', '前項': 'ゼンコー', '前条': 'ゼンジョー', '次条': 'ジジョー', '次項': 'ジコー', '次号': 'ジゴー', '上欄': 'ジョーラン', '下欄': 'カラン',
    '介助犬': 'カイジョケン', '聴導犬': 'チョードーケン', '両眼': 'リョーガン', '市区町村': 'シクチョーソン', '市町村民税': 'シチョーソンミンゼイ', '等': 'トー',
    'やむを得ない': 'ヤムヲ エナイ', 'やむを得ず': 'ヤムヲ エズ', '止むを得ない': 'ヤムヲ エナイ', '止むを得ず': 'ヤムヲ エズ', '付則': 'フソク', '抄': 'ショー', '申出': 'モーシデ', 'ただし書': 'タダシガキ', '但し書': 'タダシガキ', '但書': 'タダシガキ',
    // 広報なごやの墨字と点字（約5900文）を照らし合わせて分かった語（公式の点字データの数：ブンベツ 819・フンベツ 0、ケンシン 5887、タダシク 281・マサシク 3、カク ク 249・カック 0）
    '分別': 'ブンベツ', '健診': 'ケンシン', '正しく': 'タダシク', '各区': 'カク ク', '各市': 'カク シ', '各町': 'カク チョー', '雑がみ': 'ザツガミ', '雑紙': 'ザツガミ',
    'フッ化物': 'フッカブツ', 'フッ素': 'フッソ', '何でも': 'ナンデモ', 'この度': 'コノタビ', '此の度': 'コノタビ', '鶏肉': 'トリニク', '重複': 'チョーフク', 'ボウフラ': 'ボーフラ',
    '原動機付': 'ゲンドーキツキ', '隙': 'スキ', '寝たばこ': 'ネタバコ', '寝タバコ': 'ネタバコ', '持込': 'モチコミ', '持込み': 'モチコミ', '同一': 'ドーイツ', '相談所': 'ソーダンジョ', '避難所': 'ヒナンジョ', '内視鏡': 'ナイシキョー', '便中': 'ベンチュー', '中区': 'ナカク', '次亜塩素酸': 'ジアエンソサン',
    '戸建': 'コダテ', '戸建て': 'コダテ', '吐物': 'トブツ', '嘔吐物': 'オートブツ', '飼い犬': 'カイイヌ', '飼犬': 'カイイヌ', '飼い猫': 'カイネコ', '飼猫': 'カイネコ', '長ズボン': 'ナガズボン', '長袖': 'ナガソデ', '半袖': 'ハンソデ',
    '引取': 'ヒキトリ', '引取り': 'ヒキトリ', '幸多き年': 'サチ オオキ トシ', '日中': 'ニッチュー', '白黒': 'シロクロ', '日清': 'ニッシン', '立会人': 'タチアイニン', '立ち会い人': 'タチアイニン', 'X線': 'エックスセン', 'エックス線': 'エックスセン', 'たまり水': 'タマリミズ', '溜まり水': 'タマリミズ', '施工': 'セコー',
    // 利用者の報告と、点訳の間違い一覧（2026年12月）で分かった読み
    '山道': 'ヤマミチ',
    // 訓読みの語・連濁（点訳の間違い一覧 2026年12月）
    'みそ汁': 'ミソシル', '子馬': 'コウマ', '母馬': 'ハハウマ', '親馬': 'オヤウマ', '床石': 'ユカイシ', '満ち引き': 'ミチヒキ', 'てんとう虫': 'テントームシ', '傷薬': 'キズグスリ', '飲み薬': 'ノミグスリ', '塗り薬': 'ヌリグスリ', '丼物': 'ドンブリモノ', '創業家': 'ソーギョーケ', '女運': 'オンナウン', '手ぶり': 'テブリ', '身ぶり': 'ミブリ', '水先案内人': 'ミズサキ アンナイニン', '案内人': 'アンナイニン', '猛獣使い': 'モージュー ツカイ', '平べったい': 'ヒラベッタイ', '獣道': 'ケモノミチ', '畔道': 'アゼミチ', '砂利道': 'ジャリミチ', '一切れ': 'ヒトキレ', '一塊': 'ヒトカタマリ', '一括り': 'ヒトククリ', '一粒': 'ヒトツブ', '一坪': 'ヒトツボ', '一房': 'ヒトフサ', '一押し': 'ヒトオシ', '一握り': 'ヒトニギリ', '一突き': 'ヒトツキ', '一針': 'ヒトハリ', '一粒一粒': 'ヒトツブ ヒトツブ', '大所帯': 'オオジョタイ', '大丼': 'オオドンブリ', '小径': 'コミチ', '釣り人': 'ツリビト', '一目惚れ': 'ヒトメボレ', '子狸': 'コダヌキ', '深掘り': 'フカボリ', '鉤針': 'カギバリ', 'かぎ針': 'カギバリ', '色取り': 'イロドリ', '雑巾掛け': 'ゾーキンガケ', '雨除け': 'アマヨケ', '雨避け': 'アマヨケ', '古時計': 'フルドケイ', '奇数月': 'キスーヅキ', '偶数月': 'グースーヅキ', '後ろ盾': 'ウシロダテ', '戸田橋': 'トダバシ', '朝取り': 'アサドリ', '米酢': 'コメズ', '綿菓子': 'ワタガシ', '自己啓発本': 'ジコ ケイハツボン', '自撮り': 'ジドリ', 'かまど炊き': 'カマドダキ', '釜炊き': 'カマダキ', '印刷所': 'インサツジョ', '集会所': 'シューカイジョ', '直売所': 'チョクバイジョ', '喫煙所': 'キツエンジョ', '投票所': 'トーヒョージョ', '料金所': 'リョーキンジョ', '案内所': 'アンナイジョ', '療養所': 'リョーヨージョ', '出張所': 'シュッチョージョ', '待合所': 'マチアイジョ', '停留所': 'テイリュージョ', '保健所': 'ホケンジョ', '診療所': 'シンリョージョ', '派出所': 'ハシュツジョ', '託児所': 'タクジジョ', '休憩所': 'キューケイジョ', '救護所': 'キューゴジョ', '洗面所': 'センメンジョ', '観測所': 'カンソクジョ', '宿泊所': 'シュクハクジョ', '干物': 'ヒモノ', '緑色': 'ミドリイロ', '黄金色': 'コガネイロ',
    // 干支
    '子年': 'ネドシ', '丑年': 'ウシドシ', '寅年': 'トラドシ', '卯年': 'ウドシ', '辰年': 'タツドシ', '巳年': 'ミドシ', '午年': 'ウマドシ', '未年': 'ヒツジドシ', '申年': 'サルドシ', '酉年': 'トリドシ', '戌年': 'イヌドシ', '亥年': 'イドシ',
    // 熟語の読み（点訳の間違い一覧 2026年12月）
    '夜中': 'ヨナカ', '食感': 'ショッカン', '一目で': 'ヒトメデ', '犬種': 'ケンシュ', '一定数': 'イッテイスー', '両岸': 'リョーガン', '何人も': 'ナニビトモ', '床板': 'ユカイタ', '建屋': 'タテヤ', '町工場': 'マチコーバ', '疫病': 'エキビョー', '縁取り': 'フチドリ', '語り草': 'カタリグサ', '豚骨': 'トンコツ', '修業': 'シュギョー', '声部': 'セイブ', '天照大神': 'アマテラス オオミカミ', '書き初め': 'カキゾメ', '杜甫': 'トホ', '筐体': 'キョータイ', '維管束': 'イカンソク', '西夏': 'セイカ', '遡上': 'ソジョー', '除染': 'ジョセン', '霊芝': 'レイシ', '魚卵': 'ギョラン', '鹿鳴館': 'ロクメイカン', 'もち米': 'モチゴメ', '一手に': 'イッテニ', '中押し': 'チューオシ', '今作': 'コンサク', '体当たり': 'タイアタリ', '体色': 'タイショク', '光量': 'コーリョー', '内見': 'ナイケン', '前処理': 'マエショリ', '古木': 'コボク', '品揃え': 'シナゾロエ', '品ぞろえ': 'シナゾロエ', '四分音符': '4ブ オンプ', '八分音符': '8ブ オンプ', '二分音符': '2ブ オンプ', '十六分音符': '16ブ オンプ', '山手線': 'ヤマノテセン', '平地': 'ヘイチ', '日用品': 'ニチヨーヒン', '星々': 'ホシボシ', '東端': 'トータン', '西端': 'セイタン', '南端': 'ナンタン', '北端': 'ホクタン', '極秘裏': 'ゴクヒリ', '消臭': 'ショーシュー', '私事': 'ワタクシゴト', '空メール': 'カラメール', '粉雪': 'コナユキ', '緑化': 'リョッカ', '芋畑': 'イモバタケ', '転封': 'テンポー', '金星': 'キンセイ', '防潮堤': 'ボーチョーテイ', '靴擦れ': 'クツズレ', '靴ずれ': 'クツズレ', '修道尼': 'シュードーニ', '倭寇': 'ワコー', '入山': 'ニューザン', '冠雪': 'カンセツ', '前かご': 'マエカゴ', '龍馬': 'リョーマ', '坂本龍馬': 'サカモト リョーマ', '塩湖': 'エンコ', '大国主': 'オオクニヌシ', '大国主命': 'オオクニヌシノ ミコト', '天王星': 'テンノーセイ', '孫子の兵法': 'ソンシノ ヘイホー', '宇宙船': 'ウチューセン', '常磐線': 'ジョーバンセン', '托卵': 'タクラン', '日韓': 'ニッカン', '明代': 'ミンダイ', '最寄': 'モヨリ', '柚餅子': 'ユベシ', '殺陣': 'タテ', '水餃子': 'スイギョーザ', '海の幸': 'ウミノ サチ', '山の幸': 'ヤマノ サチ', '清水の舞台': 'キヨミズノ ブタイ', '現世': 'ゲンセ', '生活環': 'セイカツカン', '発根': 'ハッコン', '着慣れ': 'キナレ', '着慣れる': 'キナレル', '着慣れない': 'キナレナイ', '立入': 'タチイリ', '立入調査': 'タチイリ チョーサ', '立入検査': 'タチイリ ケンサ', '竹馬の友': 'チクバノ トモ', '血流': 'ケツリュー', '金目鯛': 'キンメダイ', '金運': 'キンウン', '雲梯': 'ウンテイ', '飛沫': 'ヒマツ', '鳥海山': 'チョーカイサン', '麻婆豆腐': 'マーボードーフ', '麻婆': 'マーボー', '不治の病': 'フジノ ヤマイ', '両刃の剣': 'モロハノ ツルギ', '諸刃の剣': 'モロハノ ツルギ', '五月雨': 'サミダレ', '仏陀': 'ブッダ', '初見': 'ショケン', '刻々': 'コッコク', '性根': 'ショーネ', '空地': 'アキチ', '肉塊': 'ニクカイ', '荒らげ': 'アララゲ', '荒らげる': 'アララゲル', '荒らげた': 'アララゲタ', '陰陽師': 'オンミョージ',
    // 1字・2字の語（点訳の間違い一覧 2026年12月）
    '乳母': 'ウバ', 'お経': 'オキョー', 'それ故': 'ソレユエ', 'それ故に': 'ソレユエニ',
    // 数のあとの読み（点訳の間違い一覧 2026年12月）
    '一本道': '1ポンミチ', '一敗': '1パイ', '何着': 'ナンチャク', '何百本': 'ナンビャッポン', '何百匹': 'ナンビャッピキ', '何百杯': 'ナンビャッパイ', '何百万': 'ナンビャクマン', '何千本': 'ナンゼンボン', '何万本': 'ナンマンボン',
    // は・へ の書き方（点訳の間違い一覧 2026年12月）
    'ならでは': 'ナラデワ', 'からには': 'カラニワ',
    // 大へん
    '大へん': 'タイヘン',
    // 動詞・形容詞（点訳の間違い一覧 2026年12月）
    '入り混じっ': 'イリマジッ', '入り混じる': 'イリマジル', '入り混じり': 'イリマジリ', '入り混じら': 'イリマジラ', '入り混じれ': 'イリマジレ', '入りまじっ': 'イリマジッ', '入りまじる': 'イリマジル', '不安が': 'フアンガ', '辿り着い': 'タドリツイ', '辿り着く': 'タドリツク', '辿り着き': 'タドリツキ', '辿り着け': 'タドリツケ', '辿り着か': 'タドリツカ', '辿りつい': 'タドリツイ', '辿りつく': 'タドリツク', '手強い': 'テゴワイ', '手強く': 'テゴワク', '手強かっ': 'テゴワカッ', '手強さ': 'テゴワサ', '易々': 'ヤスヤス', '来る日も来る日も': 'クル ヒモ クル ヒモ', '架け替え': 'カケカエ', '架け替え工事': 'カケカエ コージ', '水出し': 'ミズダシ', '煌びやか': 'キラビヤカ', '物心': 'モノゴコロ', '脂っこい': 'アブラッコイ', '脂っこく': 'アブラッコク', '脂っこさ': 'アブラッコサ', '足しげく': 'アシシゲク', '足繁く': 'アシシゲク', '露わ': 'アラワ', '大人気ない': 'オトナゲナイ', '大人気なく': 'オトナゲナク', '大人げない': 'オトナゲナイ', '大人げなく': 'オトナゲナク', '通い詰め': 'カヨイツメ',
    // 前後で読みが変わる語（点訳の間違い一覧 2026年12月）
    '後側': 'ウシロガワ', '夜ごと': 'ヨゴト', '夜毎': 'ヨゴト', '早々と': 'ハヤバヤト', '虎子': 'コジ', '来月一日': 'ライゲツ ツイタチ', '今月一日': 'コンゲツ ツイタチ', '先月一日': 'センゲツ ツイタチ', '毎月一日': 'マイツキ ツイタチ', '翌月一日': 'ヨクゲツ ツイタチ', '一対': '1ツイ',
    // 文禄
    '文禄': 'ブンロク',
    // マスあけ（点訳の間違い一覧 2026年12月）
    'やる気': 'ヤル キ', '力いっぱい': 'チカラ イッパイ', '腹いっぱい': 'ハラ イッパイ', '胸いっぱい': 'ムネ イッパイ', '色濃く': 'イロ コク', '色濃い': 'イロ コイ', 'とかいう': 'トカ イウ', 'っていう': 'ッテ イウ', '間一髪': 'カン イッパツ', 'うつらうつら': 'ウツラ ウツラ', 'しどろもどろ': 'シドロ モドロ', '万国博覧会': 'バンコク ハクランカイ', '出生届': 'シュッショー トドケ', '時として': 'トキト シテ', '一人娘': 'ヒトリ ムスメ', '一人息子': 'ヒトリ ムスコ', '互い違い': 'タガイ チガイ', '打つ手': 'ウツ テ', '朝な夕な': 'アサナ ユーナ', '畑違い': 'ハタケ チガイ', '見て取っ': 'ミテ トッ', '見て取る': 'ミテ トル', '見て取れ': 'ミテ トレ', '見て取れる': 'ミテ トレル', '類まれ': 'タグイ マレ', 'そぞろ歩き': 'ソゾロ アルキ', 'ふとした': 'フト シタ', '中央アジア': 'チューオー アジア', 'カメラアプリ': 'カメラ アプリ', 'サウンドトラック': 'サウンド トラック', 'バターロール': 'バター ロール', '女主人': 'オンナ シュジン', '女子供': 'オンナ コドモ', '女一人': 'オンナ ヒトリ', '曲全体': 'キョク ゼンタイ', 'スポーツジム': 'スポーツ ジム',
    // データセット
    'データセット': 'データ セット',
    // 旧正月
    '旧正月': 'キューショーガツ',
    // 余分なマスあけ（点訳の間違い一覧 2026年12月）
    '何世代': 'ナンセダイ', '部活動': 'ブカツドー', '惜しみない': 'オシミナイ', '惜しみなく': 'オシミナク', '惜しみなさ': 'オシミナサ', 'まま母': 'ママハハ', 'まま子': 'ママコ', 'まま父': 'ママチチ', '一人旅': 'ヒトリタビ', '宿探し': 'ヤドサガシ', '家探し': 'イエサガシ', '羊飼い': 'ヒツジカイ', '牛飼い': 'ウシカイ', '今大会': 'コンタイカイ', '商取引': 'ショートリヒキ', '旅慣れ': 'タビナレ', '旅慣れた': 'タビナレタ', '瓦屋根': 'カワラヤネ', '良し悪し': 'ヨシアシ', '善し悪し': 'ヨシアシ', '貴方がた': 'アナタガタ', 'あなたがた': 'アナタガタ', 'こんなの': 'コンナノ', 'そんなの': 'ソンナノ', 'あんなの': 'アンナノ', 'どんなの': 'ドンナノ', '座り心地': 'スワリゴコチ', '住み心地': 'スミゴコチ', '乗り心地': 'ノリゴコチ', '寝心地': 'ネゴコチ', '着心地': 'キゴコチ', '核反応': 'カクハンノー', '疲れ果て': 'ツカレハテ', '疲れ果てる': 'ツカレハテル', '疲れ果てた': 'ツカレハテタ', '蹴散らす': 'ケチラス', '蹴散らし': 'ケチラシ', '蹴散らさ': 'ケチラサ', '夢の如く': 'ユメノゴトク', '夢の如し': 'ユメノゴトシ',
    // 数字で書く語（点訳ナビゲーター（『点訳のてびき』準拠）：数4キ、数4ハンキ、数12シ、数2サンカ■タンソ、数1ダイ■イベント、数1シュー、数1テキ、コー数1ツイ、数1■タイ■数1。点字データ ダイ1ポ 86：1、1パク 100：1）。同士（オヤドーシ 44：4、ニタモノ ドーシ）
    '第一歩': 'ダイ1ポ', '四季': '4キ', '四季報': '4キホー', '四半期': '4ハンキ', '十二支': '12シ', '十干': '10カン', '二酸化炭素': '2サンカ タンソ', '一酸化炭素': '1サンカ タンソ', '二酸化': '2サンカ', '一酸化': '1サンカ', '一大': '1ダイ', '一周': '1シュー', '一周年': '1シューネン', '一滴': '1テキ', '好一対': 'コー1ツイ', '一対一': '1 タイ 1', '似た者同士': 'ニタモノ ドーシ',
    // 理数系の文章の英字と漢字のあいだは、つなぎ符でなく1マスあける（手引 第8章第4節 Ｎ極 外大Ｎ□‘こく）
    'N極': 'N キョク', 'S極': 'S キョク',
    // 化学物質名の数（四塩化炭素・五酸化二リン・アデノシン三リン酸）は数字で、あとの語に続ける（手引 第8章第4節 二酸化炭素 数２さんか□たんそ）
    '二塩化': '2エンカ', '二硫化': '2リューカ', '二フッ化': '2フッカ', '二臭化': '2シューカ', '二ヨウ化': '2ヨーカ', '二窒化': '2チッカ', '三酸化': '3サンカ', '三塩化': '3エンカ', '三硫化': '3リューカ', '三フッ化': '3フッカ', '三臭化': '3シューカ', '三ヨウ化': '3ヨーカ', '三窒化': '3チッカ', '四酸化': '4サンカ', '四塩化': '4エンカ', '四フッ化': '4フッカ', '五酸化': '5サンカ', '五塩化': '5エンカ', '五フッ化': '5フッカ', '六酸化': '6サンカ', '六塩化': '6エンカ', '六フッ化': '6フッカ', '七酸化': '7サンカ', '十酸化': '10サンカ', '一酸化二窒素': '1サンカ 2チッソ', '五酸化二リン': '5サンカ 2リン', '十酸化四リン': '10サンカ 4リン', '四酸化三鉄': '4サンカ 3テツ', '三酸化二鉄': '3サンカ 2テツ', '四酸化二窒素': '4サンカ 2チッソ', '三酸化二窒素': '3サンカ 2チッソ', '五酸化二窒素': '5サンカ 2チッソ', '七酸化二塩素': '7サンカ 2エンソ', '三酸化二ヒ素': '3サンカ 2ヒソ', '三酸化二ホウ素': '3サンカ 2ホーソ', '三酸化二クロム': '3サンカ 2クロム', '二クロム酸': '2クロムサン', '一リン酸': '1リンサン', '二リン酸': '2リンサン', '三リン酸': '3リンサン', '過酸化水素': 'カサンカ スイソ', '南国土佐': 'ナンゴク トサ', '骨董市': 'コットーイチ', '本品': 'ホンピン', 'みかん山': 'ミカンヤマ', 'ミカン山': 'ミカンヤマ', 'かすうどん': 'カスウドン', '皆減': 'カイゲン', '皆増': 'カイゾー', '方書': 'カタガキ', '里の幸': 'サトノ サチ', '竹内街道': 'タケノウチ カイドー', '竹内峠': 'タケノウチ トーゲ', '万灯': 'マンドー', '万灯会': 'マンドーエ', '日本特殊陶業': 'ニホン トクシュ トーギョー', '両耳': 'リョーミミ', '葛井寺': 'フジイデラ', '観音開眼': 'カンノン カイゲン', '大仏開眼': 'ダイブツ カイゲン', '開眼供養': 'カイゲン クヨー', '開眼法要': 'カイゲン ホーヨー', '金バサミ': 'カナバサミ', '金ばさみ': 'カナバサミ', '金鋏': 'カナバサミ', '馬形': 'ウマガタ', '誉田八幡宮': 'コンダ ハチマングー', '誉田御廟山': 'コンダ ゴビョーヤマ', '前年中': 'ゼンネンチュー', '減税日本': 'ゲンゼイ ニッポン', 'なごや学': 'ナゴヤガク', 'お二方': 'オフタカタ', '視障協': 'シショーキョー', '全視協': 'ゼンシキョー', '水沢': 'ミズサワ', '元年度': 'ガンネンド', '令和元年度': 'レイワ ガンネンド', '平成元年度': 'ヘイセイ ガンネンド', '昭和元年度': 'ショーワ ガンネンド', '大正元年度': 'タイショー ガンネンド', '明治元年度': 'メイジ ガンネンド', '春日': 'カスガ', '真部分集合': 'シンブブン シューゴー', '単位元': 'タンイゲン', '逆元': 'ギャクゲン', '零元': 'レイゲン', '生成元': 'セイセイゲン', '代表元': 'ダイヒョーゲン', '最大元': 'サイダイゲン', '最小元': 'サイショーゲン', '極大元': 'キョクダイゲン', '極小元': 'キョクショーゲン', '可換環': 'カカンカン', '部分環': 'ブブンカン', '剰余環': 'ジョーヨカン', '部分体': 'ブブンタイ', '拡大体': 'カクダイタイ', '有限体': 'ユーゲンタイ', '素体': 'ソタイ', '商体': 'ショータイ', '分解体': 'ブンカイタイ', 'さいころ': 'サイコロ', 'ハウスドルフ': 'ハウスドルフ', '金田城': 'コンダジョー', '金田住宅': 'コンダ ジュータク', '金田官衙': 'コンダ カンガ', '地先': 'ジサキ', '下戸山地先': 'シモトヤマ ジサキ', '西目川': 'ニシメガワ', '西目川村': 'ニシメガワムラ', '和中散': 'ワチューサン', '田楽茶屋': 'デンガクヂャヤ', '馬事業': 'ウマジギョー', '守山市立入': 'モリヤマシ タテイリ', '栄に浴': 'エイニ ヨク', '栄に浴し': 'エイニ ヨクシ', '栄に浴す': 'エイニ ヨクス', '栄に浴する': 'エイニ ヨクスル', 'なごや学マイスター': 'ナゴヤガク マイスター', 'ナゴヤ学': 'ナゴヤガク', '名古屋学': 'ナゴヤガク', '持去り': 'モチサリ', '持ち去り': 'モチサリ', '推せん': 'スイセン', '申込口数': 'モーシコミ クチスー', '上限口数': 'ジョーゲン クチスー',
    // 日視連の点字図書目録（2006～2015年度）に出てくる語・名前（点字：オーウンカイ、カミナリ、ジューセイシ、テンノーケ、シュカンセツ、サンショー、イワツキ…）
    '元日視連': 'モト ニチシレン', '元日点': 'モト ニッテン', '元日盲連': 'モト ニチモーレン', '万人受け': 'バンニンウケ', '安倍晋三': 'アベ シンゾー', '九条ネギ': 'クジョー ネギ', '九条葱': 'クジョー ネギ', '懐かれ': 'ナツカレ', '懐かれる': 'ナツカレル', '可かろう': 'ヨカロー', '可かろ': 'ヨカロ', '可かった': 'ヨカッタ', '入れ替わり立ち替わり': 'イレカワリ タチカワリ', '入れ代わり立ち代わり': 'イレカワリ タチカワリ', '茶封筒': 'チャブートー', 'ワンランク上': 'ワンランク ウエ', '清見寺': 'セイケンジ', '颯人': 'ハヤト', '静岡第一テレビ': 'シズオカ ダイ1 テレビ', '菊川市': 'キクガワシ', '観察眼': 'カンサツガン', '浅間神社': 'センゲン ジンジャ', 'そり舌': 'ソリジタ', '棺': 'ヒツギ', 'なす術': 'ナス スベ', '岡っ引': 'オカッピキ', '岡っ引き': 'オカッピキ', '犬神家': 'イヌガミケ', '発受': 'ハツジュ', '松坂桃李': 'マツザカ トーリ', '端っこ': 'ハシッコ', '印刷本': 'インサツボン', '浮き出し': 'ウキダシ', '浮出し': 'ウキダシ', '浮き出し文字': 'ウキダシ モジ', '表点訳': 'ヒョーテンヤク', '拙編著': 'セツヘンチョ', '拙著': 'セッチョ', '汐文社': 'チョーブンシャ', '衣生活': 'イセイカツ', '運転手不足': 'ウンテンシュブソク', '見る間に': 'ミルマニ', '見る見る間に': 'ミルミル マニ', 'みるみる間に': 'ミルミル マニ', '御城印': 'ゴジョーイン', '水かけ': 'ミズカケ', '城とり合戦': 'シロトリガッセン', '城取り合戦': 'シロトリガッセン', '点友会': 'テンユーカイ', '尚子': 'ナオコ', '桜雲会': 'オーウンカイ', '神鳴り': 'カミナリ', '柔整師': 'ジューセイシ', '柔整': 'ジューセイ', '天皇家': 'テンノーケ', '五島': 'ゴトー', '中宮寺': 'チューグージ',
    '手関節': 'シュカンセツ', '足関節': 'ソクカンセツ', '肘関節': 'チューカンセツ', '膝関節': 'シツカンセツ', '肩関節': 'ケンカンセツ', '三焦': '3ショー', '岩槻': 'イワツキ',
    '捕物帖': 'トリモノチョー', '絵帖': 'エチョー', '手帖': 'テチョー', '修行帖': 'シュギョーチョー', '縮尻': 'シクジリ', '姉小路': 'アネコージ', '春灯': 'シュントー',
    '鬼竜院': 'キリューイン', '鬼龍院': 'キリューイン', '風花': 'カザハナ', '瓜子姫': 'ウリコヒメ', '中医学': 'チューイガク', '中医': 'チューイ', '弁証': 'ベンショー',
    '町奉行': 'マチブギョー', '町奉行所': 'マチブギョーショ', '集学的': 'シューガクテキ',
    'アメリカ大陸': 'アメリカ タイリク', 'ユーラシア大陸': 'ユーラシア タイリク', 'アフリカ大陸': 'アフリカ タイリク', 'オーストラリア大陸': 'オーストラリア タイリク', '南極大陸': 'ナンキョク タイリク',
    '谷川俊太郎': 'タニカワ シュンタロー', '日野原': 'ヒノハラ', '日野原重明': 'ヒノハラ シゲアキ', '江原啓之': 'エハラ ヒロユキ', '曽野綾子': 'ソノ アヤコ', '正宗白鳥': 'マサムネ ハクチョー',
    '童門冬二': 'ドーモン フユジ', '松谷みよ子': 'マツタニ ミヨコ', '長新太': 'チョー シンタ', '降矢なな': 'フリヤ ナナ', '小熊英二': 'オグマ エイジ', '上田閑照': 'ウエダ シズテル',
    '奥村三策': 'オクムラ サンサク', '和久峻三': 'ワク シュンゾー', '和久田': 'ワクダ', '江国': 'エクニ', '江國': 'エクニ', '茂吉': 'モキチ', '恵介': 'ケイスケ', 'アンソニー': 'アンソニー',
    // 区切り（点字データ ヨー ホゴ 27：1・ミナミ カワチ 18：0・シガイカ クイキ 10：0・ミライ シャカイ 4：0・チューホール 32：0・ダイホール 65：0・ショーホール 54：0）
    '要保護': 'ヨー ホゴ', '市街化区域': 'シガイカ クイキ', '市街化調整区域': 'シガイカ チョーセイ クイキ', '未来社会': 'ミライ シャカイ', '本市議会': 'ホン シギカイ', '中ホール': 'チューホール', '大ホール': 'ダイホール', '小ホール': 'ショーホール', '塩化ナトリウム': 'エンカ ナトリウム', '塩化カリウム': 'エンカ カリウム', '硫酸アンモニウム': 'リューサン アンモニウム', '硝酸カリウム': 'ショーサン カリウム', '硝酸アンモニウム': 'ショーサン アンモニウム', '亜硝酸': 'アショーサン', 'リン酸カルシウム': 'リンサン カルシウム', 'チオ硫酸アンモニウム': 'チオリューサン アンモニウム', 'シアン化カリウム': 'シアンカ カリウム', 'リン酸二水素': 'リンサン 2スイソ', 'リン酸水素二': 'リンサン スイソ 2', '亜硝酸カリウム': 'アショーサン カリウム', '亜硝酸アンモニウム': 'アショーサン アンモニウム', 'リン酸水素二ナトリウム': 'リンサン スイソ 2ナトリウム', 'リン酸水素二カリウム': 'リンサン スイソ 2カリウム', 'リン酸二水素ナトリウム': 'リンサン 2スイソ ナトリウム', 'リン酸二水素カリウム': 'リンサン 2スイソ カリウム', '四塩化炭素': '4エンカ タンソ', '二硫化炭素': '2リューカ タンソ', '六フッ化硫黄': '6フッカ イオー', '三酸化硫黄': '3サンカ イオー', '二酸化硫黄': '2サンカ イオー', '二酸化窒素': '2サンカ チッソ', '二酸化ケイ素': '2サンカ ケイソ', '二酸化マンガン': '2サンカ マンガン',
    // 読み（点字データ ヨクトシ 315：148、ソバニ、心疾患 シンシッカン、点訳ナビゲーター 今日明日 キョー アス）。点字関係者の名前（日本点字委員会・日視連の点字資料の読み）
    '傍': 'ソバ', '心機能': 'シンキノー', '心血管': 'シンケッカン', '今日明日': 'キョー アス', '舵輪': 'ダリン', '当山啓': 'トーヤマ ヒラク', '塩谷治': 'シオノヤ オサム', '長岡英司': 'ナガオカ ヒデジ', '南谷和範': 'ミナタニ カズノリ', '指田忠司': 'サシダ チュージ', '加藤三保子': 'カトー ミオコ', '橋井正喜': 'ハシイ マサキ', '吉泉豊晴': 'ヨシイズミ トヨハル', '愼英弘': 'シン ヨンホン', '慎英弘': 'シン ヨンホン', '木塚泰弘': 'キヅカ ヤスヒロ', '田中徹二': 'タナカ テツジ',
    // X部＋活動 は 部活動 と読まない（セイネンブ カツドー：日視連の点字）
    '青年部活動': 'セイネンブ カツドー', '女性部活動': 'ジョセイブ カツドー', '婦人部活動': 'フジンブ カツドー', '学生部活動': 'ガクセイブ カツドー', '支部活動': 'シブ カツドー', '本部活動': 'ホンブ カツドー',
    // 読み（国勢調査の辞書の読みに長音がない）・点字関係者の名前（日本点字委員会・日視連の点字資料）
    '国勢調査': 'コクセイ チョーサ', '顔だち': 'カオダチ', '藤野克己': 'フジノ カツヨシ', '下澤仁': 'シモザワ マサシ', '加藤善徳': 'カトー ヨシノリ', '木塚': 'キヅカ',
    // 昔の書き方・読み（振り仮名注釈コーパス）
    'かの女': 'カノジョ', '其時': 'ソノトキ', '其の時': 'ソノトキ', '宜い': 'イイ', '禍い': 'ワザワイ', '頻に': 'シキリニ', '髪毛': 'カミノケ', '斯う': 'コー', '最早や': 'モハヤ',
    // 辞書の区切りの誤り（記入＋部＋署名 → 記入＋部署名）
    '部署名': 'ブショメイ', '部署': 'ブショ',
    // 読みと区切り（日本点字委員会の点字。点字データ ブックレット 20：4、ビッグ イベント 14：0）
    '生薬': 'ショーヤク', '小委員会': 'ショーイインカイ', '現代かなづかい': 'ゲンダイ カナヅカイ', 'かなづかい': 'カナヅカイ', 'ブックレット': 'ブックレット', 'ビッグイベント': 'ビッグ イベント', '後藤静香': 'ゴトー セイコー', '尾関育三': 'オゼキ イクゾー', '高岡裕': 'タカオカ ユタカ', '坂井忠裕': 'サカイ タダヒロ', '川村智子': 'カワムラ トモコ', '佐藤将朗': 'サトー マサアキ', '高橋秀治': 'タカハシ ヒデハル', '土井幸輝': 'ドイ コーキ', '大墳聡': 'オオツカ サトシ',
    // 読み（振り仮名注釈コーパス）
    '血飛沫': 'チシブキ', '水飛沫': 'ミズシブキ', '頬っぺた': 'ホッペタ', '頬ッぺた': 'ホッペタ',
    // 〜しのぎ（点字データ ソノバ シノギ 9：0、トーザ シノギ 1：0）
    'その場しのぎ': 'ソノバ シノギ', 'その場凌ぎ': 'ソノバ シノギ', '一時しのぎ': 'イチジ シノギ', '一時凌ぎ': 'イチジ シノギ', '当座しのぎ': 'トーザ シノギ', '当座凌ぎ': 'トーザ シノギ',
    // 救護所（データ キューゴショ 10:0）
    '救護所': 'キューゴショ',
    // 三種の神器（数符で書く）
    '三種の神器': '3シュノ ジンギ', '新三種の神器': 'シン 3シュノ ジンギ',
    // 修業証書・修業年限 シューギョー
    '修業証書': 'シューギョー ショーショ', '修業年限': 'シューギョー ネンゲン', '修業年数': 'シューギョー ネンスー',
    // 北総・収公・大曽根（名古屋）
    '北総': 'ホクソー', '北総鉄道': 'ホクソー テツドー', '北総線': 'ホクソーセン', '収公': 'シューコー', '大曽根': 'オオゾネ', '当時者': 'トージシャ',
    // 大曾根（曽 は 曾 にそろえてから引く）
    '大曾根': 'オオゾネ',
    // 旧国名＋国 は 〜ノ クニ（千葉県文書館の点字 カズサノ クニ 551、シモーサノ クニ 554）
    '山城国': 'ヤマシロノ クニ', '大和国': 'ヤマトノ クニ', '河内国': 'カワチノ クニ', '和泉国': 'イズミノ クニ', '摂津国': 'セッツノ クニ', '伊賀国': 'イガノ クニ', '伊勢国': 'イセノ クニ', '志摩国': 'シマノ クニ', '尾張国': 'オワリノ クニ', '三河国': 'ミカワノ クニ', '遠江国': 'トオトーミノ クニ', '駿河国': 'スルガノ クニ', '伊豆国': 'イズノ クニ', '甲斐国': 'カイノ クニ', '相模国': 'サガミノ クニ', '武蔵国': 'ムサシノ クニ', '安房国': 'アワノ クニ', '上総国': 'カズサノ クニ', '下総国': 'シモーサノ クニ', '常陸国': 'ヒタチノ クニ', '近江国': 'オーミノ クニ', '美濃国': 'ミノノ クニ', '飛騨国': 'ヒダノ クニ', '信濃国': 'シナノノ クニ', '上野国': 'コーズケノ クニ', '下野国': 'シモツケノ クニ', '陸奥国': 'ムツノ クニ', '出羽国': 'デワノ クニ', '若狭国': 'ワカサノ クニ', '越前国': 'エチゼンノ クニ', '加賀国': 'カガノ クニ', '能登国': 'ノトノ クニ', '越中国': 'エッチューノ クニ', '越後国': 'エチゴノ クニ', '佐渡国': 'サドノ クニ', '丹波国': 'タンバノ クニ', '丹後国': 'タンゴノ クニ', '但馬国': 'タジマノ クニ', '因幡国': 'イナバノ クニ', '伯耆国': 'ホーキノ クニ', '出雲国': 'イズモノ クニ', '石見国': 'イワミノ クニ', '隠岐国': 'オキノ クニ', '播磨国': 'ハリマノ クニ', '美作国': 'ミマサカノ クニ', '備前国': 'ビゼンノ クニ', '備中国': 'ビッチューノ クニ', '備後国': 'ビンゴノ クニ', '安芸国': 'アキノ クニ', '周防国': 'スオーノ クニ', '長門国': 'ナガトノ クニ', '紀伊国': 'キイノ クニ', '淡路国': 'アワジノ クニ', '阿波国': 'アワノ クニ', '讃岐国': 'サヌキノ クニ', '伊予国': 'イヨノ クニ', '土佐国': 'トサノ クニ', '筑前国': 'チクゼンノ クニ', '筑後国': 'チクゴノ クニ', '豊前国': 'ブゼンノ クニ', '豊後国': 'ブンゴノ クニ', '肥前国': 'ヒゼンノ クニ', '肥後国': 'ヒゴノ クニ', '日向国': 'ヒューガノ クニ', '大隅国': 'オオスミノ クニ', '薩摩国': 'サツマノ クニ', '壱岐国': 'イキノ クニ', '対馬国': 'ツシマノ クニ', '陸前国': 'リクゼンノ クニ', '陸中国': 'リクチューノ クニ', '磐城国': 'イワキノ クニ', '岩代国': 'イワシロノ クニ', '羽前国': 'ウゼンノ クニ', '羽後国': 'ウゴノ クニ',
    // 撥く ハジク（撥 バチ ではない）
    '撥いて': 'ハジイテ', '撥いた': 'ハジイタ', '撥く': 'ハジク', '撥き': 'ハジキ', '撥かれ': 'ハジカレ', '撥ねる': 'ハネル', '撥ねた': 'ハネタ', '撥ねて': 'ハネテ', '撥ね': 'ハネ',
    // 名古屋市会の名前・近場・大会旗
    '金庭宜雄': 'カネニワ ヨシオ', '近場': 'チカバ', '大会旗': 'タイカイキ',
    // 名前・昔の数え方（お兼 オカネ、二た間 フタマ）
    'お兼': 'オカネ', '二た間': 'フタマ', '三た間': 'ミタマ',
    // 兼 の入る名前（松兼功・弘兼憲史）
    '松兼功': 'マツカネ イサオ', '弘兼憲史': 'ヒロカネ ケンシ', '弘兼': 'ヒロカネ',
    // 名古屋市会議員・最高裁判事の名前（市会だより・日視連の点字の読み）
    '久田邦博': 'ヒサダ クニヒロ', '神ひろし': 'ジン ヒロシ', 'くずや利枝': 'クズヤ トシエ', '大島英勲': 'オオシマ ヒデヒロ', '浅井正仁': 'アサイ マサヒト', 'うえぞの晋介': 'ウエゾノ シンスケ', 'おくむら文悟': 'オクムラ ブンゴ', '木下優': 'キノシタ マサル', '浅野有': 'アサノ タモツ', '西川学': 'ニシカワ ヒサシ', '中村しゅうへい': 'ナカムラ シューヘイ', '菅野博之': 'スガノ ヒロユキ',
    // 名古屋市の局名
    '緑政土木局': 'リョクセイ ドボクキョク', '緑政土木局長': 'リョクセイ ドボク キョクチョー', '緑政': 'リョクセイ',
    // 名古屋市会の会派名
    '陽向': 'ヒナタ',
    // 区有文書・村有文書（千葉県文書館の点字 クユー モンジョ 12）
    '区有文書': 'クユー モンジョ', '村有文書': 'ソンユー モンジョ', '町有文書': 'チョーユー モンジョ', '区有': 'クユー',
    // 我が国・規則正しく・思う存分・並々ならぬ（点字データ ワガ クニ 325：138、キソク タダシク 25：2、オモウ ゾンブン 27：0、ナミナミナラヌ 14：1）
    '我が国': 'ワガ クニ', 'わが国': 'ワガ クニ', '規則正しく': 'キソク タダシク', '規則正しい': 'キソク タダシイ', '思う存分': 'オモウ ゾンブン', '並々ならぬ': 'ナミナミナラヌ', '並々ならない': 'ナミナミナラナイ',
    // 一番＋名詞（点訳ナビゲーター：1バン デシ、1バンダシ、1バンボシ）
    '一番弟子': '1バン デシ', '一番出汁': '1バンダシ', '一番星': '1バンボシ', '一番乗り': '1バンノリ', '一番茶': '1バンチャ', '一番手': '1バンテ', '一番目': '1バンメ', '一番列車': '1バン レッシャ', '一番線': '1バンセン', '田口一登': 'タグチ カズト',
    // 一画 イッカク（206：19）
    '一画': 'イッカク',
    // 名前（手本の点字の読み。金庭宜雄 は コンバ ノブオ）
    '金庭宜雄': 'コンバ ノブオ', '久野美穂': 'クノ ミホ', '佐々木宗雅': 'ササキ ムネマサ', '田中里佳': 'タナカ リカ', '広瀬浩二郎': 'ヒロセ コージロー', '渡辺勇喜三': 'ワタナベ ユキゾー', '辰巳公子': 'タツミ トモコ',
    // 幸多い サチ オオイ（点字データ）
    '幸多い': 'サチ オオイ', '幸多き': 'サチ オオキ', '浩二郎': 'コージロー',
    // 准＋名詞は1語（准 が前の語に付いていた：トーダイジュン キョージュ）
    '准教授': 'ジュンキョージュ', '准看護師': 'ジュンカンゴシ', '准看護婦': 'ジュンカンゴフ', '准会員': 'ジュンカイイン', '准決勝': 'ジュンケッショー', '准優勝': 'ジュンユーショー', '准急': 'ジュンキュー', '准職員': 'ジュンショクイン',
    // 点字日本（雑誌名 テンジ ニッポン）
    '点字日本': 'テンジ ニッポン',
    // 千葉県文書館の点字（展示図録 2005〜2022年、国立国会図書館 WARP に保存されたもの）で見つけた読み
    '鷹場': 'タカバ', '御鷹場': 'オタカバ', '鷹狩り': 'タカガリ', '鷹狩': 'タカガリ', '成田山': 'ナリタサン', '香取': 'カトリ', '香取郡': 'カトリグン', '香取市': 'カトリシ', '香取神宮': 'カトリ ジングー', '海上郡': 'ウナカミグン', '新治県': 'ニイハリケン', '新治': 'ニイハリ', '生実': 'オユミ', '生実藩': 'オユミハン', '知県事': 'チケンジ', '諸家': 'ショケ', '村内': 'ソンナイ', '新田開発': 'シンデン カイハツ', '取締出役': 'トリシマリ シュツヤク', '関東取締出役': 'カントー トリシマリ シュツヤク', '右上': 'ミギウエ', '左上': 'ヒダリウエ', '右下': 'ミギシタ', '左下': 'ヒダリシタ', '宮城家文書': 'ミヤシロケ モンジョ', '神保家': 'ジンボケ', '神保家文書': 'ジンボケ モンジョ', '伏姫': 'フセヒメ', '伊能忠敬': 'イノー タダタカ', '白土貞夫': 'シラト サダオ', '辻内': 'ツジウチ', '喜多嶌': 'キタジマ', '千葉県庁文書': 'チバ ケンチョー モンジョ',
    // 千葉県文書館の点字（続き）
    '千葉県庁採集文書': 'チバ ケンチョー サイシュー モンジョ', '華頭窓': 'カトーマド', '御請書': 'オウケショ',
    // 千葉県文書館の点字（続き）：古い地名・役職、氏族名＋氏 は続ける（ホージョーシ 7：3、トクガワシ 16：9）、縦書き
    '縦書き': 'タテガキ', '横書き': 'ヨコガキ', '東葛飾': 'ヒガシ カツシカ', '東葛飾郡': 'ヒガシ カツシカグン', '漢数字': 'カンスージ', '順天堂': 'ジュンテンドー', '関八州': 'カンハッシュー', '椿海': 'ツバキノ ウミ', '椿新田': 'ツバキ シンデン', '地曳網': 'ジビキ アミ', '地引網': 'ジビキ アミ', '地引き網': 'ジビキ アミ', '下総': 'シモーサ', '鳥猟': 'チョーリョー', '虎列剌': 'コレラ', '虎列刺': 'コレラ', '両国橋': 'リョーゴクバシ', '東京両国': 'トーキョー リョーゴク', '浅間神社': 'センゲン ジンジャ', '釣場': 'ツリバ', '釣り場': 'ツリバ', '宮谷県': 'ミヤザクケン', '知藩事': 'チハンジ', '天羽郡': 'アマハグン', '御備場': 'オソナエバ', '里見義頼': 'サトミ ヨシヨリ', '北条氏': 'ホージョーシ', '徳川氏': 'トクガワシ', '千葉氏': 'チバシ', '里見氏': 'サトミシ', '足利氏': 'アシカガシ', '武田氏': 'タケダシ', '上杉氏': 'ウエスギシ', '豊臣氏': 'トヨトミシ', '今川氏': 'イマガワシ', '結城氏': 'ユーキシ', '佐竹氏': 'サタケシ', '正木氏': 'マサキシ', '原氏': 'ハラシ', '酒井氏': 'サカイシ',
    // 〆切 シメキリ
    '〆切': 'シメキリ', '〆切り': 'シメキリ',
    // 三方 3ポー（13：3）ほか
    '三方': '3ポー', '三国通覧': 'サンゴク ツーラン', '三国通覧図説': 'サンゴク ツーラン ズセツ', '十太郎': 'ジュータロー',
    // 日本点字委員会の点字（電子情報通信学会・むつぼし）
    '電子情報通信学会': 'デンシ ジョーホー ツーシン ガッカイ', 'むつぼし': 'ムツボシ', '六つ星': 'ムツボシ',
    // 小説で見つけた読み（已む・大ぜい・お繁・おっかあ・監視人・何時の間に・河岸）
    '已む': 'ヤム', '已むを得ず': 'ヤムヲ エズ', '已むを得ない': 'ヤムヲ エナイ', '大ぜい': 'オオゼイ', 'お繁': 'オシゲ', 'おっかあ': 'オッカア', '監視人': 'カンシニン', '何時の間に': 'イツノマニ', '何時の間にか': 'イツノマニカ', '何時まで': 'イツマデ', '何時でも': 'イツデモ', '何時か': 'イツカ', '蒸気河岸': 'ジョーキガシ', '魚河岸': 'ウオガシ',
    // 小説の人名（赤ひげ診療譚）
    '保本登': 'ヤスモト ノボル',
    // 1989（平成元）年：元号のあとの 元 は ガン（日本点字委員会の点字）
    '明治元': 'メイジ ガン', '大正元': 'タイショー ガン', '昭和元': 'ショーワ ガン', '平成元': 'ヘイセイ ガン', '令和元': 'レイワ ガン',
    // 日視連・愛盲の点字で見つけた読み（大臣名・封筒の長形・入店・貴省）
    '盛山': 'モリヤマ', '盛山正仁': 'モリヤマ マサヒト', '田村憲久': 'タムラ ノリヒサ', '富田清邦': 'トミタ セイホー', '長形': 'ナガガタ', '角形': 'カクガタ', '入店': 'ニューテン', '入店拒否': 'ニューテン キョヒ', '貴省': 'キショー', '貴庁': 'キチョー', '貴局': 'キキョク', '貴職': 'キショク',
    // 盛山文部科学大臣（辞書が 盛｜山文｜部 に分ける）
    '盛山文部科学大臣': 'モリヤマ モンブ カガク ダイジン',
    // 国立国会図書館の目録の点字から：宗学（シューガク）、翻案物（ホンアンモノ）、中央委員会社会科学研究所（委員会＋社会。辞書は 委員・会社・会 と切る）
    '宗学': 'シューガク', '宗学院': 'シューガクイン', '翻案物': 'ホンアンモノ', '委員会社会': 'イインカイ シャカイ',
    // 平安時代の人名（辞書が 名 をうまく読めないもの）：藤原ノ のあとで区切る（点字データ フジワラノ ヒデサト 16、サネスケ 15、トキヒラ。ミチツナノ ハハ 2：0、タカスエノ ムスメ 4：0）
    '藤原秀郷': 'フジワラノ ヒデサト', '藤原純友': 'フジワラノ スミトモ', '藤原時平': 'フジワラノ トキヒラ', '藤原実資': 'フジワラノ サネスケ', '藤原良房': 'フジワラノ ヨシフサ', '藤原冬嗣': 'フジワラノ フユツグ', '藤原兼家': 'フジワラノ カネイエ', '藤原泰衡': 'フジワラノ ヤスヒラ', '藤原基衡': 'フジワラノ モトヒラ', '藤原頼長': 'フジワラノ ヨリナガ', '藤原忠通': 'フジワラノ タダミチ', '藤原忠平': 'フジワラノ タダヒラ', '藤原彰子': 'フジワラノ ショーシ', '藤原定子': 'フジワラノ テイシ', '藤原広嗣': 'フジワラノ ヒロツグ', '藤原種継': 'フジワラノ タネツグ', '藤原薬子': 'フジワラノ クスコ', '藤原実頼': 'フジワラノ サネヨリ', '藤原師輔': 'フジワラノ モロスケ', '藤原道隆': 'フジワラノ ミチタカ', '藤原道兼': 'フジワラノ ミチカネ', '藤原公任': 'フジワラノ キントー', '藤原行成': 'フジワラノ ユキナリ', '藤原隆家': 'フジワラノ タカイエ', '藤原教通': 'フジワラノ ノリミチ', '藤原信頼': 'フジワラノ ノブヨリ', '藤原通憲': 'フジワラノ ミチノリ', '藤原道綱母': 'フジワラノ ミチツナノ ハハ', '菅原孝標女': 'スガワラノ タカスエノ ムスメ', '聖徳太子': 'ショートク タイシ',
    // 広報なごやの点字：市税事務所（問合市税事務所 のように前に語が付いても 市税）、大門横丁 オオモン（中村区）、中務敏宏 ナカツカ
    '市税事務所': 'シゼイ ジムショ', '大門横丁': 'オオモン ヨコチョー', '中務敏宏': 'ナカツカ トシヒロ',
    // 広報なごや点字版（PDF と点字版 45号）で見つけた読み：納期限 ノーキゲン（点字データ 85）、盗撮、採用月 サイヨーヅキ、相手方 アイテカタ（40：6）、鶴舞公園 ツルマ（127：0）、薬務課（77）、取替、誤配、多子世帯 タシ、豊田市 トヨタシ（31：0）、検査所 ケンサジョ（20：2）、南保健センター、入ろう
    '納期限': 'ノーキゲン', '盗撮': 'トーサツ', '採用月': 'サイヨーヅキ', '相手方': 'アイテカタ', '鶴舞公園': 'ツルマ コーエン', '薬務': 'ヤクム', '薬務課': 'ヤクムカ', '取替': 'トリカエ', '取替工事': 'トリカエ コージ', '誤配': 'ゴハイ', '多子': 'タシ', '多子世帯': 'タシ セタイ', '豊田市': 'トヨタシ', '検査所': 'ケンサジョ', '名身連': 'メイシンレン', '南保健': 'ミナミ ホケン', '入ろう': 'ハイロー',
    // 今一歩（イマ 1ポ。辞書は 今一＋歩 と切る）、市県民税、乗り放題、市役所の 西庁舎 など
    '今一歩': 'イマ 1ポ', '市県民税': 'シケンミンゼイ', '乗り放題': 'ノリホーダイ', '見放題': 'ミホーダイ', '西庁舎': 'ニシチョーシャ', '東庁舎': 'ヒガシチョーシャ', '北庁舎': 'キタチョーシャ', '南庁舎': 'ミナミチョーシャ', '本庁舎': 'ホンチョーシャ', '新庁舎': 'シンチョーシャ',
    // 鐚一文 ビタイチモン
    '鐚一文': 'ビタイチモン',
    // 広報なごや点字版から（2）：保佐人、東山（ヒガシヤマ。東山道 トーサンドー）、隣居、白鳥庭園 シロトリ、名フィル、志段味 シダミ、殺処分、毅然、複数人、四つ切、御霊屋 ゴレイヤ、豊山町、米作り、開庁日、若干人、納屋橋、須田亜香里
    '保佐人': 'ホサニン', '東山': 'ヒガシヤマ', '東山道': 'トーサンドー', '隣居': 'リンキョ', '白鳥庭園': 'シロトリ テイエン', '名フィル': 'メイフィル', '志段味': 'シダミ', '殺処分': 'サツショブン', '毅然': 'キゼン', '複数人': 'フクスーニン', '四つ切': 'ヨツギリ', '八つ切': 'ヤツギリ', '御霊屋': 'ゴレイヤ', '豊山町': 'トヨヤマチョー', '米作り': 'コメヅクリ', '開庁日': 'カイチョービ', '若干人': 'ジャッカンニン', '大そうじ': 'オオソージ', '富田支所': 'トミダ シショ', '親自身': 'オヤ ジシン', '日本一': 'ニホン1', '世界一': 'セカイ1', '全国一': 'ゼンコク1', '県内一': 'ケンナイ1', '市内一': 'シナイ1', '県内一円': 'ケンナイ イチエン', '市内一円': 'シナイ イチエン', '全国一円': 'ゼンコク イチエン', '裏表紙': 'ウラビョーシ', '三次人形': 'ミヨシ ニンギョー', '堪能': 'タンノー', '千里': 'センリ', '悪事千里': 'アクジ センリ', '千里眼': 'センリガン', '日本人形': 'ニホン ニンギョー', '気色悪い': 'キショク ワルイ', '気色悪く': 'キショク ワルク', '気色悪さ': 'キショク ワルサ', '気色悪': 'キショク ワル', '眠気覚まし': 'ネムケザマシ', '眠気ざまし': 'ネムケザマシ', '夜更かし': 'ヨフカシ', '夜ふかし': 'ヨフカシ', 'ずる賢い': 'ズルガシコイ', 'ずる賢く': 'ズルガシコク', 'ずる賢さ': 'ズルガシコサ', '狡賢い': 'ズルガシコイ', '引っ叩い': 'ヒッパタイ', '引っ叩く': 'ヒッパタク', '引っ叩か': 'ヒッパタカ', '引っ叩き': 'ヒッパタキ', '引っ叩け': 'ヒッパタケ', '否が応でも': 'イヤガオーデモ', '否が応にも': 'イヤガオーニモ', 'いつ何時': 'イツ ナンドキ', '何時何時': 'イツ ナンドキ', '否定形': 'ヒテイケイ', '肯定形': 'コーテイケイ', 'ご当地': 'ゴトーチ', '御当地': 'ゴトーチ', '犬小屋': 'イヌゴヤ', '二人部屋': 'フタリベヤ', '一人部屋': 'ヒトリベヤ', '子供部屋': 'コドモベヤ', '子ども部屋': 'コドモベヤ', '身を粉に': 'ミヲ コニ', '初心忘るべからず': 'ショシン ワスルベカラズ', '急いては事': 'セイテワ コト', '雨降って地固まる': 'アメ フッテ ジ カタマル', '備えあれば患いなし': 'ソナエ アレバ ウレイ ナシ', '備えあれば憂いなし': 'ソナエ アレバ ウレイ ナシ', '泣きっ面': 'ナキッツラ', '蛙の面': 'カエルノ ツラ', '風の吹き回し': 'カゼノ フキマワシ', '知った風': 'シッタ フー', '恩を仇で': 'オンヲ アダデ', '陸に上がった河童': 'オカニ アガッタ カッパ', 'もの勝ち': 'モノガチ', '者勝ち': 'モノガチ', '凍え死に': 'コゴエジニ', '凍え死ぬ': 'コゴエシヌ', '凍え死ん': 'コゴエシン', '笑い死に': 'ワライジニ', '笑い死ぬ': 'ワライジヌ', '話し好き': 'ハナシズキ', '赤ちゃん返り': 'アカチャンガエリ', 'ホタテ貝': 'ホタテガイ', 'ムール貝': 'ムールガイ', '私宛': 'ワタシアテ', '私宛て': 'ワタシアテ', '明朝体': 'ミンチョータイ', 'ただ今': 'タダイマ', '只今': 'タダイマ', '何か国語': 'ナンカコクゴ', '何色': 'ナニイロ', '何か国': 'ナンカコク', '何カ国語': 'ナンカコクゴ', '何カ国': 'ナンカコク', '何ヶ国語': 'ナンカコクゴ', '何ヶ国': 'ナンカコク', '何か月': 'ナンカゲツ', '何ヶ月': 'ナンカゲツ', '何カ月': 'ナンカゲツ', '何か所': 'ナンカショ', '何ヶ所': 'ナンカショ', '何カ所': 'ナンカショ', '何箇所': 'ナンカショ', '床につい': 'トコニ ツイ', '床に就い': 'トコニ ツイ', '床につく': 'トコニ ツク', '床に就く': 'トコニ ツク', '信仰深い': 'シンコーブカイ', '手当たり次第に': 'テアタリ シダイニ', '自ら助くる者': 'ミズカラ タスクル モノ', '怪談話': 'カイダンバナシ', '物言え': 'モノイエ', '物言う': 'モノイウ', '物言わ': 'モノイワ', '物言い': 'モノイイ', '農作物': 'ノーサクブツ', '高跳び': 'タカトビ', '走り高跳び': 'ハシリタカトビ', '棒高跳び': 'ボータカトビ', '受取人': 'ウケトリニン', '受け取り人': 'ウケトリニン', '差出人': 'サシダシニン', '成り上がり者': 'ナリアガリモノ', '成り上り者': 'ナリアガリモノ', '悪どい': 'アクドイ', '悪どく': 'アクドク', '毛繕い': 'ケヅクロイ', '改むる': 'アラタムル', 'うがい薬': 'ウガイグスリ', '度を超し': 'ドヲ コシ', '度を越し': 'ドヲ コシ', '度を超え': 'ドヲ コエ', '度を越え': 'ドヲ コエ', '度を過ご': 'ドヲ スゴ', '最高値': 'サイコーチ', '最低値': 'サイテイチ', '文字化け': 'モジバケ', '末弟': 'マッテイ', '直播き': 'ジカマキ', '一たび': 'ヒトタビ', '二たび': 'フタタビ', '三たび': 'ミタビ', '四たび': 'ヨタビ', '五たび': 'イツタビ', '六たび': 'ムタビ', '七たび': 'ナナタビ', '八たび': 'ヤタビ', '九たび': 'ココノタビ', '随う': 'シタガウ', 'へど': 'ヘド', 'あつた': 'アツタ', '癩': 'ライ', '随い': 'シタガイ', '随わ': 'シタガワ', '随え': 'シタガエ', '随っ': 'シタガッ', '随って': 'シタガッテ', '随いて': 'ツイテ', '随った': 'シタガッタ', '曾つて': 'カツテ', '嘗つて': 'カツテ', '尋ぬ': 'タズヌ', '尋ぬる': 'タズヌル', '尋ぬれ': 'タズヌレ', '出づ': 'イズ', '出づる': 'イズル', '出づれ': 'イズレ', '出でて': 'イデテ', '出でた': 'イデタ', '出でぬ': 'イデヌ', '出でず': 'イデズ', '候処': 'ソーロー トコロ', '候節': 'ソーロー セツ', '候間': 'ソーロー アイダ', '候得共': 'ソーラエドモ', '候得ば': 'ソーラエバ', '候由': 'ソーロー ヨシ', '譲渡申': 'ユズリワタシ モース', '候え': 'ソーラエ', '候わ': 'ソーラワ', '候い': 'ソーライ', '候う': 'ソーロー', '笑笑': 'ワラワラ', '後漢書': 'ゴカンジョ', '前漢書': 'ゼンカンジョ', '内航海運': 'ナイコー カイウン', '外航海運': 'ガイコー カイウン', '農機': 'ノーキ', '農振': 'ノーシン', '農振法': 'ノーシンホー', '場周': 'ジョーシュー', '低入': 'テイニュー', '産競法': 'サンキョーホー', '組換え': 'クミカエ', '遺伝子組換え': 'イデンシ クミカエ', '湛水': 'タンスイ', '徴取': 'チョーシュ', '公拡法': 'コーカクホー', '歩車': 'ホシャ', '原職': 'ゲンショク', '高承': 'コーショー', '修文': 'シューブン', '陸山会': 'リクザンカイ', '金集め': 'カネアツメ', '親魚': 'シンギョ', '病像': 'ビョーゾー', '下物': 'シタモノ', '日本公庫': 'ニッポン コーコ', '李強': 'リ キョー', '誤判定': 'ゴハンテイ', '電測': 'デンソク', '電測車': 'デンソクシャ', '観音町': 'カンノンマチ', 'そなた': 'ソナタ', 'そなたは': 'ソナタワ', '眠たげ': 'ネムタゲ', '初音ミク': 'ハツネ ミク', '翔平': 'ショーヘイ', '一煮立ち': 'ヒトニタチ', '小口切り': 'コグチギリ', '落とし蓋': 'オトシブタ', '落としぶた': 'オトシブタ', '隠し包丁': 'カクシボーチョー', 'ポイ活': 'ポイカツ', '妊活': 'ニンカツ', '終活': 'シューカツ', '朝活': 'アサカツ', '腸活': 'チョーカツ', '菌活': 'キンカツ', '涙活': 'ルイカツ', '寝活': 'ネカツ', '保活': 'ホカツ', '坊ちゃま': 'ボッチャマ', '坊っちゃま': 'ボッチャマ', 'こやつめ': 'コヤツメ', 'あやつめ': 'アヤツメ', 'そやつめ': 'ソヤツメ', '陰キャ': 'インキャ', '陽キャ': 'ヨーキャ', '腐女子': 'フジョシ', '腐男子': 'フダンシ', 'あやつ': 'アヤツ', 'こやつ': 'コヤツ', 'そやつ': 'ソヤツ', 'どやつ': 'ドヤツ', 'とりま': 'トリマ', 'おけまる': 'オケマル', '唐楽': 'トーガク', '高麗楽': 'コマガク', '林邑楽': 'リンユーガク', '三重点': 'サンジューテン', '三国峠': 'ミクニ トーゲ', '三国街道': 'ミクニ カイドー', '三国山': 'ミクニヤマ', '三国町': 'ミクニチョー', '三国港': 'ミクニコー', '三国湊': 'ミクニミナト', '上毛': 'ジョーモー', '鼻母音': 'ビボイン', '起終点': 'キシューテン', '白豪主義': 'ハクゴー シュギ', '氾濫原': 'ハンランゲン', '原疾患': 'ゲンシッカン', '三国': 'サンゴク', '当町': 'トーチョー', '五大湖': 'ゴダイコ', '斃さ': 'タオサ', '斃し': 'タオシ', '斃す': 'タオス', '斃せ': 'タオセ', '国立駅': 'クニタチエキ', '甘粛': 'カンシュク', '新安城': 'シンアンジョー', '生口島': 'イクチジマ', '野岩鉄道': 'ヤガン テツドー', '屯倉': 'ミヤケ', '慶應': 'ケイオー', '店鋪': 'テンポ', '武周': 'ブシュー', '王太子': 'オータイシ', '従魔': 'ジューマ', '拳聖': 'ケンセイ', '詩聖': 'シセイ', '画聖': 'ガセイ', '書聖': 'ショセイ', '楽聖': 'ガクセイ', '茶聖': 'チャセイ', '槍聖': 'ソーセイ', '弓聖': 'キューセイ', '大賢者': 'ダイケンジャ', '獣人': 'ジュージン', '白金貨': 'ハッキンカ', '聖獣': 'セイジュー', '聖剣': 'セイケン', '推し活': 'オシカツ', '推しメン': 'オシメン', '推し色': 'オシイロ', '太政官符': 'ダジョーカンプ', '頼盛': 'ヨリモリ', '太上皇': 'タイジョーコー', '正倉': 'ショーソー', '李世民': 'リ セイミン', '公暁': 'クギョー', '得宗': 'トクソー', '普仏': 'フフツ', '終声': 'シューセイ', '初声': 'ショセイ', '中声': 'チューセイ', '造卵': 'ゾーラン', '亀茲': 'キジ', '伊邪那岐': 'イザナギ', '伊邪那美': 'イザナミ', '体心立方': 'タイシン リッポー', '面心立方': 'メンシン リッポー', '公族': 'コーゾク', '内温': 'ナイオン', '外温': 'ガイオン', '分国': 'ブンコク', '創祀': 'ソーシ', '南縁': 'ナンエン', '北縁': 'ホクエン', '東縁': 'トーエン', '西縁': 'セイエン', '単于': 'ゼンウ', '台枠': 'ダイワク', '各島': 'カクトー', '呂后': 'リョコー', '唐書': 'トージョ', '旧唐書': 'クトージョ', '新唐書': 'シントージョ', '国常立尊': 'クニノトコタチノ ミコト', '天児屋命': 'アメノコヤネノ ミコト', '天手力男': 'アメノタヂカラオ', '官符': 'カンプ', '堆砂': 'タイサ', '在沖': 'ザイチュー', '在沖米軍': 'ザイチュー ベイグン', '在韓米軍': 'ザイカン ベイグン', '罰ゲーム': 'バツゲーム', '日高町': 'ヒダカチョー', '増頭': 'ゾートー', '肉用牛': 'ニクヨーギュー', '子実': 'シジツ', '実体験': 'ジッタイケン', '親世代': 'オヤセダイ', '墨つき': 'スミツキ', '墨付き': 'スミツキ', '集乳': 'シューニュー', '畜安法': 'チクアンホー', '多収': 'タシュー', '単収': 'タンシュー', '嚥下': 'エンゲ', '油種': 'ユシュ', '小中高': 'ショーチューコー', '管財人': 'カンザイニン', '空だき': 'カラダキ', '空焚き': 'カラダキ', '人流': 'ジンリュー', '日本政策金融公庫': 'ニッポン セイサク キンユー コーコ', '百歩': 'ヒャッポ', '少のう': 'スクノー', 'カキ殻': 'カキガラ', 'ホタテ殻': 'ホタテガラ', 'カニ殻': 'カニガラ', 'エビ殻': 'エビガラ', '暴い': 'アバイ', '打合': 'ウチアワセ', '大涌谷': 'オオワクダニ', '額賀': 'ヌカガ', '蓮舫': 'レンホー', '世耕': 'セコー', '教示': 'キョージ', '目詰まり': 'メヅマリ', '労働力不足': 'ロードーリョクブソク', '横串': 'ヨコグシ', '利益相反': 'リエキ ソーハン', '随契': 'ズイケイ', '中食': 'ナカショク', '不払': 'フバライ', '酒米': 'サカマイ', '啓開': 'ケイカイ', '道路啓開': 'ドーロ ケイカイ', '乱高下': 'ランコーゲ', '習近平': 'シュー キンペイ', '安衛法': 'アンエイホー', '継戦': 'ケイセン', '学協会': 'ガッキョーカイ', '文科省': 'モンカショー', '文科相': 'モンカショー', '文科大臣': 'モンカ ダイジン', '文科副大臣': 'モンカ フクダイジン', '文科委員会': 'モンカ イインカイ', '厚労': 'コーロー', '公教育': 'コーキョーイク', '榛葉': 'シンバ', '上振れ': 'ウワブレ', '下振れ': 'シタブレ', '線引き': 'センビキ', '間税': 'カンゼイ', '原薬': 'ゲンヤク', '重徳': 'シゲトク', '建替': 'タテカエ', '地理志': 'チリシ', '芸文志': 'ゲイモンシ', '食貨志': 'ショッカシ', '律暦志': 'リツレキシ', '五行志': 'ゴギョーシ', '刑法志': 'ケイホーシ', '百官志': 'ヒャッカンシ', '周南市': 'シューナンシ', '欧陽脩': 'オーヨー シュー', '欧陽修': 'オーヨー シュー', '篠山口': 'ササヤマグチ', '郡上八幡': 'グジョー ハチマン', '西神': 'セイシン', '首里': 'シュリ', '名阪': 'メイハン', '亀頭': 'キトー', '門司港': 'モジコー', '韓非': 'カンピ', '韓非子': 'カンピシ', '南信': 'ナンシン', '東信': 'トーシン', '殷墟': 'インキョ', '遣使': 'ケンシ', '家宰': 'カサイ', '兼続': 'カネツグ', '磐越': 'バンエツ', '鳥羽駅': 'トバエキ', '岳南': 'ガクナン', '米坂線': 'ヨネサカセン', '神奈中': 'カナチュー', '呂尚': 'リョショー', '入曽': 'イリソ', '辛酉': 'シンユー', '扶蘇': 'フソ', '三笠宮': 'ミカサノミヤ', '閑院宮': 'カンインノミヤ', '朝香宮': 'アサカノミヤ', '伏見宮': 'フシミノミヤ', '有栖川宮': 'アリスガワノミヤ', '久邇宮': 'クニノミヤ', '桂宮': 'カツラノミヤ', '北白川宮': 'キタシラカワノミヤ', '竹田宮': 'タケダノミヤ', '梨本宮': 'ナシモトノミヤ', '賀陽宮': 'カヤノミヤ', '山階宮': 'ヤマシナノミヤ', '華頂宮': 'カチョーノミヤ', '小松宮': 'コマツノミヤ', '東伏見宮': 'ヒガシフシミノミヤ', '八条宮': 'ハチジョーノミヤ', '筑肥線': 'チクヒセン', '越中国分': 'エッチュー コクブ', '王安石': 'オー アンセキ', '近江町': 'オーミチョー', '阮朝': 'ゲンチョー', '鄭和': 'テイワ', '楽浪': 'ラクロー', '太尉': 'タイイ', '北涼': 'ホクリョー', '南涼': 'ナンリョー', '朱元璋': 'シュ ゲンショー', '朝青龍': 'アサショーリュー', '上関町': 'カミノセキチョー', '郡上': 'グジョー', '異る': 'コトナル', '築地市場': 'ツキジ シジョー', '大国町': 'ダイコクチョー', '胡亥': 'コガイ', '佐久平': 'サクダイラ', '班固': 'ハンコ', '武丁': 'ブテイ', '篠山': 'ササヤマ', '南砺': 'ナント', '顔真卿': 'ガン シンケイ', '常総': 'ジョーソー', '三遊亭': 'サンユーテイ', '武寧': 'ブネイ', '陳勝': 'チン ショー', '西魏': 'セイギ', '入鹿': 'イルカ', '荀子': 'ジュンシ', '臼杵': 'ウスキ', '象印': 'ゾージルシ', '南洲': 'ナンシュー', '慶尚': 'ケイショー', '欠缺': 'ケンケツ', '人麻呂': 'ヒトマロ', '周南': 'シューナン', '特牛': 'コットイ', '筑西': 'チクセイ', '南昌': 'ナンショー', '南三陸町': 'ミナミサンリクチョー', '東御': 'トーミ', '欧陽': 'オーヨー', '康煕': 'コーキ', '先島': 'サキシマ', '足底': 'ソクテイ', '東スポ': 'トースポ', '左伝': 'サデン', '小江戸': 'コエド', '道銀': 'ドーギン', '洗足池': 'センゾクイケ', '蒙恬': 'モーテン', '湯檜曽': 'ユビソ', '阿部野橋': 'アベノバシ', '阿頼耶識': 'アラヤシキ', '東濃': 'トーノー', '湯王': 'トーオー', '比干': 'ヒカン', '行願寺': 'ギョーガンジ', '白居易': 'ハク キョイ', '進研': 'シンケン', '遼河': 'リョーガ', '品切': 'シナギレ', '嘉峪関': 'カヨクカン', '玄瑞': 'ゲンズイ', '蕭統': 'ショートー', '白海': 'ハッカイ', '東葛': 'トーカツ', '優波離': 'ウパリ', '宗瑞': 'ソーズイ', '尹錫悦': 'ユン ソンニョル', '瑩山': 'ケイザン', '北杜': 'ホクト', '南家': 'ナンケ', '黒煙': 'コクエン', '連祷': 'レントー', '何晏': 'カアン', '日奈久': 'ヒナグ', '昭帝': 'ショーテイ', '元帝': 'ゲンテイ', '恵帝': 'ケイテイ', '成帝': 'セイテイ', '宣帝': 'センテイ', '明帝': 'メイテイ', '懐帝': 'カイテイ', '順帝': 'ジュンテイ', '霊帝': 'レイテイ', '哀帝': 'アイテイ', '平帝': 'ヘイテイ', '章帝': 'ショーテイ', '和帝': 'ワテイ', '安帝': 'アンテイ', '質帝': 'シツテイ', '桓帝': 'カンテイ', '少帝': 'ショーテイ', '殤帝': 'ショーテイ', '恭帝': 'キョーテイ', '廃帝': 'ハイテイ', '愍帝': 'ビンテイ', '孝武帝': 'コーブテイ', '孝文帝': 'コーブンテイ', '嘉慶帝': 'カケイテイ', '道光帝': 'ドーコーテイ', '咸豊帝': 'カンポーテイ', '同治帝': 'ドーチテイ', '万暦帝': 'バンレキテイ', '崇禎帝': 'スーテイテイ', '建文帝': 'ケンブンテイ', '正徳帝': 'セイトクテイ', '嘉靖帝': 'カセイテイ', '太武帝': 'タイブテイ', '孝明帝': 'コーメイテイ', '宣武帝': 'センブテイ', '道武帝': 'ドーブテイ', '英宗': 'エイソー', '仁宗': 'ジンソー', '僖宗': 'キソー', '徽宗': 'キソー', '章宗': 'ショーソー', '孝宗': 'コーソー', '中宗': 'チューソー', '神宗': 'シンソー', '睿宗': 'エイソー', '粛宗': 'シュクソー', '代宗': 'ダイソー', '徳宗': 'トクソー', '順宗': 'ジュンソー', '憲宗': 'ケンソー', '穆宗': 'ボクソー', '敬宗': 'ケイソー', '文宗': 'ブンソー', '武宗': 'ブソー', '宣宗': 'センソー', '懿宗': 'イソー', '昭宗': 'ショーソー', '哀宗': 'アイソー', '寧宗': 'ネイソー', '理宗': 'リソー', '度宗': 'タクソー', '欽宗': 'キンソー', '哲宗': 'テッソー', '端宗': 'タンソー', '成宗': 'セイソー', '光宗': 'コーソー', '世宗': 'セイソー', '玄宗': 'ゲンソー', '熹宗': 'キソー', '毅宗': 'キソー', '世祖': 'セイソ', '聖祖': 'セイソ', '高祖': 'コーソ', '千曲市': 'チクマシ', '六ヶ所村': 'ロッカショムラ', '六ケ所村': 'ロッカショムラ', '千曲': 'チクマ', '十津川': 'トツカワ', '三条実美': 'サンジョー サネトミ', '妲己': 'ダッキ', '遺領': 'イリョー', '国立音楽大学': 'クニタチ オンガク ダイガク', '鳩摩羅什': 'クマラジュー', '蘇軾': 'ソショク', '淡黄色': 'タンコーショク', '御用掛': 'ゴヨーガカリ', '瑞山': 'ズイザン', '内殻': 'ナイカク', '道南': 'ドーナン', '道北': 'ドーホク', '麦汁': 'バクジュー', '閩南': 'ビンナン', '左之助': 'サノスケ', '法体系': 'ホータイケイ', '越国': 'コシノ クニ', '上面': 'ジョーメン', '台南': 'タイナン', '王仁三郎': 'オニサブロー', '董仲舒': 'トーチュージョ', '東洲斎': 'トーシューサイ', '振動子': 'シンドーシ', '暦注': 'レキチュー', '箕子': 'キシ', '商鞅': 'ショーオー', '脂肪肝': 'シボーカン', '木津': 'キヅ', '渡島': 'オシマ', '河越': 'カワゴエ', '李淵': 'リエン', '鎌足': 'カマタリ', '領邦': 'リョーホー', '温湿度': 'オンシツド', '赤方偏移': 'セキホー ヘンイ', '青方偏移': 'セイホー ヘンイ', '心停止': 'シンテイシ', '孫臏': 'ソンピン', '幕藩': 'バクハン', '晴宗': 'ハルムネ', '稙宗': 'タネムネ', '黄巣': 'コーソー', '登戸': 'ノボリト', '在日米軍': 'ザイニチ ベイグン', '江蘇': 'コーソ', '談志': 'ダンシ', '神功': 'ジングー', '魏志': 'ギシ', '音価': 'オンカ', '樹種': 'ジュシュ', '黒水靺鞨': 'コクスイ マッカツ', '国性爺': 'コクセンヤ', '仙石線': 'センセキセン', '守護神': 'シュゴシン', '赤城山': 'アカギサン', '引上線': 'ヒキアゲセン', '阿含': 'アゴン', '正倉院': 'ショーソーイン', '漏洩': 'ローエイ', '偏移': 'ヘンイ', '細胞壁': 'サイボーヘキ', '橋上': 'キョージョー', '脱灰': 'ダッカイ', '譲受': 'ジョージュ', '電留線': 'デンリューセン', '速弾き': 'ハヤビキ', '秀元': 'ヒデモト', '包接': 'ホーセツ', '伊勢崎': 'イセサキ', '李斯': 'リシ', '天草': 'アマクサ', '現生': 'ゲンセイ', '幹細胞': 'カンサイボー', '鴨緑江': 'オーリョッコー', '鴻章': 'コーショー', '公任': 'キントー', '吐蕃': 'トバン', '樹洞': 'ジュドー', '隆元': 'タカモト', '改軌': 'カイキ', '在家': 'ザイケ', '実休': 'ジッキュー', '後肢': 'コーシ', '右方': 'ウホー', '高潮': 'タカシオ', '現示': 'ゲンジ', '蘆名': 'アシナ', '近畿日本鉄道': 'キンキ ニッポン テツドー', '近畿日本ツーリスト': 'キンキ ニッポン ツーリスト', '西日本鉄道': 'ニシニッポン テツドー', '薬室': 'ヤクシツ', '端部': 'タンブ', '総力戦': 'ソーリョクセン', '元代': 'ゲンダイ', '後漢': 'ゴカン', '超弦': 'チョーゲン', '弦理論': 'ゲン リロン', '太学': 'タイガク', '丹生都比売': 'ニウツヒメ', '泰時': 'ヤストキ', '突厥': 'トッケツ', '壬申': 'ジンシン', '辛亥': 'シンガイ', '甲申': 'コーシン', '乙巳': 'イッシ', '壬午': 'ジンゴ', '甲午': 'コーゴ', '壬辰': 'ジンシン', '丙子': 'ヘイシ', '丁酉': 'テイユー', '乙未': 'イツビ', '辛未': 'シンミ', '丙寅': 'ヘイイン', '戊戌': 'ボジュツ', '戊午': 'ボゴ', '己巳': 'キシ', '丁卯': 'テイボー', '軍乱': 'グンラン', '高国': 'タカクニ', '東晋': 'トーシン', '西晋': 'セイシン', '晋書': 'シンジョ', '黄帝': 'コーテイ', '阪堺': 'ハンカイ', '硬券': 'コーケン', '分枝': 'ブンシ', '石室': 'セキシツ', '筑紫国': 'ツクシノ クニ', '背側': 'ハイソク', '腹側': 'フクソク', '薬師池': 'ヤクシイケ', '素戔嗚': 'スサノオ', '回転翼': 'カイテンヨク', '固定翼': 'コテイヨク', '後退翼': 'コータイヨク', '前進翼': 'ゼンシンヨク', 'デルタ翼': 'デルタヨク', '乳突筋': 'ニュートツキン', '胸鎖乳突筋': 'キョーサ ニュートツキン', '客体': 'キャクタイ', '冊封': 'サクホー', '本貫': 'ホンガン', '大株主': 'オーカブヌシ', '掛布': 'カケフ', '日本武尊': 'ヤマトタケルノ ミコト', '倭建命': 'ヤマトタケルノ ミコト', '本種': 'ホンシュ', '文公': 'ブンコー', '穆公': 'ボクコー', '襄公': 'ジョーコー', '献公': 'ケンコー', '孝公': 'コーコー', '恵公': 'ケイコー', '景公': 'ケイコー', '霊公': 'レイコー', '簡公': 'カンコー', '平公': 'ヘイコー', '荘公': 'ソーコー', '僖公': 'キコー', '宣公': 'センコー', '昭公': 'ショーコー', '定公': 'テイコー', '哀公': 'アイコー', '武公': 'ブコー', '悼公': 'トーコー', '厲公': 'レイコー', '恵王': 'ケイオー', '懐王': 'カイオー', '昭襄王': 'ショージョーオー', '成王': 'セイオー', '康王': 'コーオー', '幽王': 'ユーオー', '厲王': 'レイオー', '平王': 'ヘイオー', '昭王': 'ショーオー', '武霊王': 'ブレイオー', '夫差': 'フサ', '孟嘗君': 'モーショークン', '平原君': 'ヘイゲンクン', '春申君': 'シュンシンクン', '周公旦': 'シューコータン', '新羅': 'シラギ', '可換環': 'カカンカン', '単位環': 'タンイカン', '部分環': 'ブブンカン', '剰余環': 'ジョーヨカン', '多項式環': 'タコーシキカン', '整数環': 'セースーカン', '留置線': 'リューチセン', '行先表示': 'ユキサキ ヒョージ', '行先表示器': 'ユキサキ ヒョージキ', '忠敬': 'タダタカ', '安禄山': 'アンロクザン', '渤海': 'ボッカイ', '秀次': 'ヒデツグ', '豊臣秀次': 'トヨトミ ヒデツグ', '清長': 'キヨナガ', '鳥居清長': 'トリイ キヨナガ', '楚': 'ソ', '手榴弾': 'シュリューダン', '義時': 'ヨシトキ', '北条義時': 'ホージョー ヨシトキ', '球果': 'キューカ', '上信越道': 'ジョーシンエツドー', '上信越': 'ジョーシンエツ', '上信越自動車道': 'ジョーシンエツ ジドーシャドー', '中臣': 'ナカトミ', '中臣鎌足': 'ナカトミノ カマタリ', '倭国': 'ワコク', '靺鞨': 'マッカツ', '種牡馬': 'シュボバ', '吾妻鏡': 'アズマカガミ', '頼家': 'ヨリイエ', '源頼家': 'ミナモトノ ヨリイエ', '下越': 'カエツ', '張作霖': 'チョー サクリン', '北宋': 'ホクソー', '北魏': 'ホクギ', '北周': 'ホクシュー', '北斉': 'ホクセイ', '時政': 'トキマサ', '北条時政': 'ホージョー トキマサ', '陳寿': 'チンジュ', '大雪山': 'タイセツザン', '公議': 'コーギ', '公議政体': 'コーギ セイタイ', '方面行き': 'ホーメンユキ', '昭和刀': 'ショーワトー', '疑問詞': 'ギモンシ', '関係詞': 'カンケイシ', '後置詞': 'コーチシ', '不定詞': 'フテイシ', '武帝': 'ブテイ', '光武帝': 'コーブテイ', '煬帝': 'ヨーダイ', '文帝': 'ブンテイ', '景帝': 'ケイテイ', '献帝': 'ケンテイ', '洪武帝': 'コーブテイ', '永楽帝': 'エイラクテイ', '康熙帝': 'コーキテイ', '雍正帝': 'ヨーセイテイ', '乾隆帝': 'ケンリューテイ', '光緒帝': 'コーショテイ', '宣統帝': 'セントーテイ', '順治帝': 'ジュンチテイ', '太祖': 'タイソ', '太宗': 'タイソー', '高宗': 'コーソー', '百済': 'クダラ', '百済観音': 'クダラ カンノン', '時系列': 'ジケイレツ', '三宮': 'サンノミヤ', '神戸三宮': 'コーベ サンノミヤ', '三宮駅': 'サンノミヤエキ', '橋上駅': 'キョージョーエキ', '橋上駅舎': 'キョージョー エキシャ', '鯨類': 'ゲイルイ', '現生人類': 'ゲンセイ ジンルイ', '現生鯨類': 'ゲンセイ ゲイルイ', '現生種': 'ゲンセイシュ', '現生生物': 'ゲンセイ セイブツ', '現生動物': 'ゲンセイ ドーブツ', '現生霊長類': 'ゲンセイ レイチョールイ', '長安': 'チョーアン', '大久保長安': 'オオクボ ナガヤス', '拓銀': 'タクギン', '古河公方': 'コガ クボー', '上科': 'ジョーカ', '操縦輪': 'ソージューリン', '武則天': 'ブソクテン', '忍城': 'オシジョー', '湖龍斎': 'コリューサイ', '女性形': 'ジョセイケイ', '男性形': 'ダンセイケイ', '中性形': 'チューセイケイ', '疑問形': 'ギモンケイ', '明末': 'ミンマツ', '明初': 'ミンショ', '明末清初': 'ミンマツ シンショ', '明清': 'ミンシン', '法の下': 'ホーノ モト', 'お光': 'オミツ', 'お京': 'オキョー', 'お角': 'オカク', '多門伝八郎': 'オカド デンパチロー', '向う両国': 'ムコー リョーゴク', '向こう両国': 'ムコー リョーゴク', '薄口醤油': 'ウスクチジョーユ', '濃口醤油': 'コイクチジョーユ', '山深く': 'ヤマフカク', '山深い': 'ヤマフカイ', '山深き': 'ヤマフカキ', '明早朝': 'ミョーソーチョー', '大日本印刷': 'ダイニッポン インサツ', '日本ハム': 'ニッポンハム', '北海道日本ハムファイターズ': 'ホッカイドー ニッポンハム ファイターズ', '日本ハムファイターズ': 'ニッポンハム ファイターズ', '西日本新聞': 'ニシニッポン シンブン', '南日本新聞': 'ミナミニッポン シンブン', '日本電気': 'ニッポン デンキ', '日本武道館': 'ニッポン ブドーカン', '日本体育大学': 'ニッポン タイイク ダイガク', '全日本空輸': 'ゼンニッポン クーユ', '日本通運': 'ニッポン ツーウン', '日本製鉄': 'ニッポン セイテツ', '日本郵船': 'ニッポン ユーセン', '日本生命': 'ニッポン セイメイ', '日本水産': 'ニッポン スイサン', '日本郵政': 'ニッポン ユーセイ', '日本電信電話': 'ニッポン デンシン デンワ', '日本経済新聞': 'ニホン ケイザイ シンブン', '日本経済新聞社': 'ニホン ケイザイ シンブンシャ', '日本テレビ': 'ニホン テレビ', '日本テレビ放送網': 'ニホン テレビ ホーソーモー', '日本精工': 'ニッポン セイコー', '日本新薬': 'ニッポン シンヤク', '日本触媒': 'ニッポン ショクバイ', '日本ペイント': 'ニッポン ペイント', '中河内': 'ナカ カワチ', '北河内': 'キタ カワチ', '南河内': 'ミナミ カワチ', '柳田國男': 'ヤナギタ クニオ', '柳田国男': 'ヤナギタ クニオ', '一方言': 'イチ ホーゲン', '重祚': 'チョーソ', '隧道': 'ズイドー', '主原料': 'シュゲンリョー', '無駄死に': 'ムダジニ', 'より好み': 'ヨリゴノミ', 'ずわい蟹': 'ズワイガニ', 'ズワイ蟹': 'ズワイガニ', '麻ひも': 'アサヒモ', '麻紐': 'アサヒモ', '組替': 'クミカエ', '組替え': 'クミカエ', '倍増し': 'バイマシ', '巻き道': 'マキミチ', '秒殺': 'ビョーサツ', 'からし菜': 'カラシナ', 'もずく酢': 'モズクス', '毛がに': 'ケガニ', '毛ガニ': 'ケガニ', '代返': 'ダイヘン', '不寝番': 'フシンバン', 'さお竹': 'サオダケ', '竿竹': 'サオダケ', '層状雲': 'ソージョーウン', '年払い': 'ネンバライ', '本問': 'ホンモン', 'たとえ話': 'タトエバナシ', 'ただ働き': 'タダバタラキ', 'おいらせ町': 'オイラセチョー', '後白河': 'ゴシラカワ', '分祀': 'ブンシ', '寛やか': 'ユルヤカ', '煆焼': 'カショー', '聞知': 'ブンチ', '怠い': 'ダルイ', '怠く': 'ダルク', '怠さ': 'ダルサ', '怠かっ': 'ダルカッ', '頑な': 'カタクナ', '頑なに': 'カタクナニ', '円環': 'エンカン', '猿人': 'エンジン', '花畑': 'ハナバタケ', 'お花畑': 'オハナバタケ', '軽んじる': 'カロンジル', '軽んじ': 'カロンジ', '軽んずる': 'カロンズル', '軽んぜ': 'カロンゼ', '点ける': 'ツケル', '点けて': 'ツケテ', '点けた': 'ツケタ', '点けっ': 'ツケッ', '労る': 'イタワル', '労り': 'イタワリ', '労っ': 'イタワッ', '労ら': 'イタワラ', '労れ': 'イタワレ', '彷徨う': 'サマヨウ', '彷徨っ': 'サマヨッ', '彷徨い': 'サマヨイ', '彷徨わ': 'サマヨワ', '彷徨え': 'サマヨエ', '今日この頃': 'キョー コノゴロ', '弱き者': 'ヨワキ モノ', '生返る': 'イキカエル', '生き返る': 'イキカエル', '著わす': 'アラワス', '著わし': 'アラワシ', '動もすれば': 'ヤヤモ スレバ', '熱する': 'ネッスル', '印象付ける': 'インショーヅケル', '印象付け': 'インショーヅケ', '言付ける': 'コトヅケル', '言付け': 'コトヅケ', 'しきい値': 'シキイチ', '閾値': 'イキチ', '俯せ': 'ウツブセ', '千切れる': 'チギレル', '挟殺': 'キョーサツ', '詠み人知らず': 'ヨミビト シラズ', '総花': 'ソーバナ', '横組み': 'ヨコグミ', '縦組み': 'タテグミ', '寄り合い所帯': 'ヨリアイジョタイ', '押し目買い': 'オシメガイ', '弱含み': 'ヨワフクミ', '強含み': 'ツヨフクミ', '右四つ': 'ミギヨツ', '左四つ': 'ヒダリヨツ', '言過ぎる': 'イイスギル', '預貸率': 'ヨタイリツ', '熱延': 'ネツエン', '読み上げ算': 'ヨミアゲザン', '未だしも': 'マダシモ', '柳刃包丁': 'ヤナギバ ボーチョー', '何時に無く': 'イツニ ナク', '何時になく': 'イツニ ナク', '大っきい': 'オッキイ', '大っきな': 'オッキナ', '一味違う': 'ヒトアジ チガウ', '一味違っ': 'ヒトアジ チガッ', '各各': 'オノオノ', '否々': 'イヤイヤ', '限り限り': 'ギリギリ', 'これ等': 'コレラ', 'それ等': 'ソレラ', '大水': 'オオミズ', '頭骨': 'トーコツ', '伝法': 'デンポー', '風邪気': 'カゼケ', '大所': 'オオドコロ', '上伸': 'ジョーシン', '拙守': 'セッシュ', '沢地': 'サワチ', '高麗': 'コーライ', '高麗神社': 'コマ ジンジャ', '高麗駅': 'コマエキ', '高麗郷': 'コマゴー', '高麗本郷': 'コマホンゴー', '買い手市場': 'カイテ シジョー', '売り手市場': 'ウリテ シジョー', '製油所': 'セイユジョ', '川魚': 'カワザカナ', '引き時': 'ヒキドキ', '前著': 'ゼンチョ', '兄姉': 'ケイシ', '沼沢地': 'ショータクチ', '漢人': 'カンジン', '中中': 'ナカナカ', '高徳な': 'コートクナ', '深山幽谷': 'シンザン ユーコク', '観月': 'カンゲツ', 'すぐ側': 'スグ ソバ', '園庭': 'エンテイ', '雪沓': 'ユキグツ', '巨きな': 'オオキナ', '巨きい': 'オオキイ', '巨きく': 'オオキク', '冷笑う': 'アザワラウ', '冷笑っ': 'アザワラッ', '低げ': 'サゲ', '迷惑千万': 'メイワク センバン', '奇怪千万': 'キカイ センバン', '笑止千万': 'ショーシ センバン', '無礼千万': 'ブレイ センバン', '残念千万': 'ザンネン センバン', '遺憾千万': 'イカン センバン', '失礼千万': 'シツレイ センバン', '心外千万': 'シンガイ センバン', '僭越千万': 'センエツ センバン', '一寸法師': 'イッスンボーシ', '一昨夜': 'イッサクヤ', 'お民': 'オタミ', '内儀さん': 'オカミサン', 'お内儀': 'オカミ', '隠し戸': 'カクシド', '大鹿': 'オオジカ', '六さん': 'ロクサン', '八さん': 'ハチサン', '西国': 'サイゴク', '運搬係': 'ウンパンガカリ', '運搬係り': 'ウンパンガカリ', '万燈': 'マントー', '万灯': 'マントー', '八の字': 'ハチノジ', '五色揚': 'ゴシキアゲ', '五色': 'ゴシキ', '一と足': 'ヒトアシ', '一と言': 'ヒトコト', '一と晩': 'ヒトバン', '一と月': 'ヒトツキ', '一と口': 'ヒトクチ', '一と目': 'ヒトメ', '一と息': 'ヒトイキ', '一と通り': 'ヒトトオリ', '一と眠り': 'ヒトネムリ', '一と休み': 'ヒトヤスミ', '一と時': 'ヒトトキ', '一と間': 'ヒトマ', '一と晩中': 'ヒトバンジュー', '枇杷島': 'ビワジマ', '西枇杷島': 'ニシビワジマ', '新川枇杷島': 'シンカワ ビワジマ', '奇数日生': 'キスービ ウマレ', '偶数日生': 'グースービ ウマレ', '梅森荘': 'ウメモリソー', '森荘': 'モリソー', '蒙古': 'モーコ', '蒙古人': 'モーコジン', '凡兆': 'ボンチョー', '一人坊っち': 'ヒトリボッチ', '独り坊っち': 'ヒトリボッチ', '一人ぼっち': 'ヒトリボッチ', '三四郎': 'サンシロー', '煙にまか': 'ケムニ マカ', '煙にまかれ': 'ケムニ マカレ', '比丘尼寺': 'ビクニデラ', '坊っち': 'ボッチ', '煙に巻か': 'ケムニ マカ', '煙に巻い': 'ケムニ マイ', '煙に巻く': 'ケムニ マク', '比丘尼': 'ビクニ', 'お妾': 'オメカケ', '嚇し': 'オドシ', '嚇す': 'オドス', '嚇さ': 'オドサ', '連れ立っ': 'ツレダッ', '連れ立ち': 'ツレダチ', '連れ立つ': 'ツレダツ', '喞え': 'クワエ', '焼きつく': 'ヤキツク', '焼きつい': 'ヤキツイ', '焼きつけ': 'ヤキツケ', 'とんぼ返り': 'トンボガエリ', 'トンボ返り': 'トンボガエリ', '蜻蛉返り': 'トンボガエリ', '已を得ない': 'ヤムヲ エナイ', '已を得ず': 'ヤムヲ エズ', '已を得な': 'ヤムヲ エナ', '已を得': 'ヤムヲ エ', '余っ程': 'ヨッポド', '此方': 'コチラ', '其方': 'ソチラ', '強張る': 'コワバル', '強張っ': 'コワバッ', '強張り': 'コワバリ', '強張ら': 'コワバラ', '強張れ': 'コワバレ', '燥ぐ': 'ハシャグ', '燥い': 'ハシャイ', '燥が': 'ハシャガ', '燥ぎ': 'ハシャギ', '小狡い': 'コズルイ', '小狡く': 'コズルク', '小狡さ': 'コズルサ', '験を担ぐ': 'ゲンヲ カツグ', '験を担い': 'ゲンヲ カツイ', '験担ぎ': 'ゲンカツギ', '縦縞': 'タテジマ', '縦縞柄': 'タテジマガラ', '艶やかな': 'ツヤヤカナ', '横縞': 'ヨコジマ', '小っちゃい': 'チッチャイ', '小っちゃく': 'チッチャク', '小っちゃな': 'チッチャナ', '声の主': 'コエノ ヌシ', '駄弁り': 'ダベリ', '駄弁っ': 'ダベッ', '駄弁る': 'ダベル', '駄弁ら': 'ダベラ', '虚を突か': 'キョヲ ツカ', '虚を突い': 'キョヲ ツイ', '虚を突く': 'キョヲ ツク', '虚を衝か': 'キョヲ ツカ', '虚を衝い': 'キョヲ ツイ', '虚を衝く': 'キョヲ ツク', '夜も更け': 'ヨモ フケ', '蛇の道は蛇': 'ジャノ ミチワ ヘビ', '馬主': 'バヌシ', '着帽': 'チャクボー', '音を奏で': 'オトヲ カナデ', '梃子摺っ': 'テコズッ', '梃子摺る': 'テコズル', '梃子摺ら': 'テコズラ', '梃子摺り': 'テコズリ', '踵を返し': 'キビスヲ カエシ', '踵を返す': 'キビスヲ カエス', '踵を返さ': 'キビスヲ カエサ', '牛骨': 'ギューコツ', '業前': 'ワザマエ', '相通じる': 'アイツージル', '相通じた': 'アイツージタ', '相通じて': 'アイツージテ', 'むだ使い': 'ムダヅカイ', '無駄使い': 'ムダヅカイ', 'あり金': 'アリガネ', '有り金': 'アリガネ', '立食': 'リッショク', '鈍ちん': 'ドンチン', '鈍チン': 'ドンチン', '緑色植物': 'リョクショク ショクブツ', '相伴う': 'アイトモナウ', '相伴っ': 'アイトモナッ', '相伴わ': 'アイトモナワ', '相伴い': 'アイトモナイ', '曝け出す': 'サラケダス', '曝け出し': 'サラケダシ', '曝け出さ': 'サラケダサ', '曝け出せ': 'サラケダセ', '曝け出': 'サラケダ', '曝け': 'サラケ', '釣魚島': 'チョーギョトー', '釣魚台': 'チョーギョダイ', '二言はない': 'ニゴンワ ナイ', '二言は無い': 'ニゴンワ ナイ', '男に二言': 'オトコニ ニゴン', '一声': 'ヒトコエ', '爆睡中': 'バクスイチュー', 'とり憑き': 'トリツキ', '取り憑き': 'トリツキ', 'とり憑か': 'トリツカ', '取り憑か': 'トリツカ', 'とり憑い': 'トリツイ', '取り憑い': 'トリツイ', 'とり憑く': 'トリツク', '取り憑く': 'トリツク', '憑き': 'ツキ', '憑か': 'ツカ', '憑い': 'ツイ', '憑く': 'ツク', '憑け': 'ツケ', '五十歩百歩': 'ゴジッポ ヒャッポ', '栄えある': 'ハエアル', '高音': 'コーオン', '去々年': 'キョキョネン', '去去年': 'キョキョネン', 'ボロ家': 'ボロヤ', 'ぼろ家': 'ボロヤ', 'べた褒め': 'ベタボメ', 'ベタ褒め': 'ベタボメ', '基肥': 'モトゴエ', 'ひと際': 'ヒトキワ', '一際': 'ヒトキワ', '小洒落': 'コジャレ', '頬肉': 'ホホニク', '千切れ': 'チギレ', '千切っ': 'チギッ', '千切ら': 'チギラ', '千切る': 'チギル', '紅の豚': 'クレナイノ ブタ', '振り飛車': 'フリビシャ', '居飛車': 'イビシャ', '中飛車': 'ナカビシャ', '四間飛車': 'シケンビシャ', '三間飛車': 'サンケンビシャ', '向かい飛車': 'ムカイビシャ', '不治': 'フジ', '百均': 'ヒャッキン', 'しょっ引け': 'ショッピケ', 'しょっ引い': 'ショッピイ', 'しょっ引く': 'ショッピク', 'しょっ引か': 'ショッピカ', '出歯亀': 'デバガメ', '鬼太郎': 'キタロー', '相通じ': 'アイツージ', '相通ずる': 'アイツーズル', '後が怖い': 'アトガ コワイ', '分が悪い': 'ブガ ワルイ', '分が悪く': 'ブガ ワルク', '分が悪かっ': 'ブガ ワルカッ', '唯唯諾諾': 'イイダクダク', '唯々諾々': 'イイダクダク', '黒白': 'コクビャク', '弛まぬ': 'タユマヌ', '弛まず': 'タユマズ', '端から見れ': 'ハタカラ ミレ', '端から見る': 'ハタカラ ミル', '端から見て': 'ハタカラ ミテ', '端から見た': 'ハタカラ ミタ', '手札': 'テフダ', '憂い事': 'ウレイゴト', '松阪牛': 'マツサカギュー', '神戸牛': 'コーベギュー', '米沢牛': 'ヨネザワギュー', '近江牛': 'オーミギュー', '飛騨牛': 'ヒダギュー', '前沢牛': 'マエサワギュー', '開かずの': 'アカズノ', '我が輩': 'ワガハイ', '我輩': 'ワガハイ', '沸々': 'フツフツ', '沸沸': 'フツフツ', 'インスタ映え': 'インスタバエ', '音を上げ': 'ネヲ アゲ', '傅く': 'カシズク', '傅い': 'カシズイ', '傅か': 'カシズカ', '傅き': 'カシズキ', '計らい': 'ハカライ', '結論付け': 'ケツロンヅケ', '兵ども': 'ツワモノドモ', '悪戯': 'イタズラ', '鳩尾': 'ミゾオチ', '六つ子': 'ムツゴ', '三つ子': 'ミツゴ', '四つ子': 'ヨツゴ', '五つ子': 'イツツゴ', '爆買い': 'バクガイ', '骨を埋め': 'ホネヲ ウズメ', '神懸っ': 'カミガカッ', '神懸かっ': 'カミガカッ', '神懸り': 'カミガカリ', '神懸かり': 'カミガカリ', '造作もない': 'ゾーサモ ナイ', '造作もなく': 'ゾーサモ ナク', '造作なく': 'ゾーサナク', '造作無く': 'ゾーサナク', '流々': 'リューリュー', 'コミュ障': 'コミュショー', '只管': 'ヒタスラ', '八極拳': 'ハッキョクケン', '父っつぁん': 'トッツァン', 'ゴム鉄砲': 'ゴムデッポー', 'ちょん切': 'チョンギ', '選り抜き': 'ヨリヌキ', '選りすぐ': 'ヨリスグ', 'ぎゅうぎゅう詰め': 'ギューギューヅメ', '背比べ': 'セイクラベ', 'そこら中': 'ソコラジュー', 'そこいら中': 'ソコイラジュー', 'ぐうの音': 'グーノ ネ', 'ぐぅの音': 'グゥノ ネ', '氏より育ち': 'ウジヨリ ソダチ', '白鼻芯': 'ハクビシン', '親子共々': 'オヤコ トモドモ', '共々': 'トモドモ', '抱き加減': 'ダキカゲン', '抱き心地': 'ダキゴコチ', '抱き枕': 'ダキマクラ', 'くも膜下出血': 'クモマッカ シュッケツ', 'くも膜下': 'クモマッカ', 'クモ膜下': 'クモマッカ', '流し斬り': 'ナガシギリ', '日常食': 'ニチジョーショク', '出立ち': 'イデタチ', '相反': 'アイハン', 'いさり火': 'イサリビ', '漁り火': 'イサリビ', '膝蹴り': 'ヒザゲリ', 'ひざ蹴り': 'ヒザゲリ', '回し蹴り': 'マワシゲリ', '飛び蹴り': 'トビゲリ', '跳び蹴り': 'トビゲリ', '前蹴り': 'マエゲリ', '横蹴り': 'ヨコゲリ', '後ろ蹴り': 'ウシロゲリ', '二段蹴り': 'ニダンゲリ', '力尽く': 'チカラズク', '出来事故': 'デキゴト ユエ', '骨幹部': 'コッカンブ', '骨幹': 'コッカン', '天端': 'テンバ', 'めんどり': 'メンドリ', 'おんどり': 'オンドリ', '我社': 'ワガシャ', '管領': 'カンレイ', '三管領': 'サンカンレイ', '書き味': 'カキアジ', '熔かし': 'トカシ', '熔かす': 'トカス', '熔け': 'トケ', '熔ける': 'トケル', '熔かさ': 'トカサ', '対を成す': 'ツイヲ ナス', '調弦': 'チョーゲン', '対をなす': 'ツイヲ ナス', '対を成し': 'ツイヲ ナシ', '対をなし': 'ツイヲ ナシ', '対になる': 'ツイニ ナル', '対になっ': 'ツイニ ナッ', '鎖状': 'サジョー', '網状': 'モージョー', '本節': 'ホンセツ', '前節': 'ゼンセツ', '次節': 'ジセツ', '同節': 'ドーセツ', '青緑色': 'アオミドリイロ', '黄緑色': 'キミドリイロ', '捕手': 'ホシュ', '捕手術': 'トリテジュツ', '正捕手': 'セイホシュ', '小アジア': 'ショーアジア', '小アンティル': 'ショーアンティル', '通字': 'トオリジ', '藩主家': 'ハンシュケ', '下目': 'カモク', '亜目': 'アモク', '短尾': 'タンビ', '蒙古国': 'モーココク', '令制国': 'リョーセイコク', '令制': 'リョーセイ', '距離走': 'キョリソー', '短距離走': 'タンキョリソー', '中距離走': 'チューキョリソー', '長距離走': 'チョーキョリソー', '中南部': 'チューナンブ', '中北部': 'チューホクブ', '中東部': 'チュートーブ', '中西部': 'チューセイブ', 'やり投': 'ヤリナゲ', 'やり投げ': 'ヤリナゲ', '槍投げ': 'ヤリナゲ', '対概念': 'ツイガイネン', '列し': 'レッシ', '列する': 'レッスル', '列せ': 'レッセ', '私田': 'シデン', '名田': 'ミョーデン', '家譜': 'カフ', '南伝': 'ナンデン', '北伝': 'ホクデン', '慶雲': 'ケイウン', '皇極': 'コーギョク', '斉明': 'サイメイ', 'その間中': 'ソノ アイダジュー', 'この間中': 'コノアイダジュー', '緒口': 'イトグチ', '凝視め': 'ミツメ', '凝視める': 'ミツメル', '凝視めた': 'ミツメタ', '凝視めて': 'ミツメテ', 'あの間中': 'アノ アイダジュー', '朝食前': 'チョーショク マエ', '夕食前': 'ユーショク マエ', '昼食前': 'チューショク マエ', '一時の恥': 'イットキノ ハジ', '話し振り': 'ハナシブリ', '話しぶり': 'ハナシブリ', '怖じ気づい': 'オジケヅイ', '怖じ気づく': 'オジケヅク', '怖気づい': 'オジケヅイ', '怖気づく': 'オジケヅク', '怒りっぽい': 'オコリッポイ', '怒りっぽく': 'オコリッポク', '怒りっぽかっ': 'オコリッポカッ', '抉じ開け': 'コジアケ', 'しかめ面': 'シカメツラ', 'しかめっ面': 'シカメッツラ', 'のたれ死に': 'ノタレジニ', '野垂れ死に': 'ノタレジニ', '一寸先': 'イッスン サキ', '薄暮れ': 'ウスグレ', '熱気球': 'ネッキキュー', '刺殺': 'シサツ', '怠け癖': 'ナマケグセ', '泣き癖': 'ナキグセ', '照り返し': 'テリカエシ', '憚る': 'ハバカル', '憚ら': 'ハバカラ', '憚り': 'ハバカリ', '憚っ': 'ハバカッ', '親の心子知らず': 'オヤノ ココロ コ シラズ', '心中お察し': 'シンチュー オサッシ', '笑う門には福来る': 'ワラウ カドニワ フク キタル', '電場': 'デンバ', '重力場': 'ジューリョクバ', '目され': 'モクサレ', '目される': 'モクサレル', 'その節は': 'ソノ セツワ', '日曜日毎': 'ニチヨービゴト', 'あがり性': 'アガリショー', '上がり性': 'アガリショー', '心配性': 'シンパイショー', '苦労性': 'クローショー', '凝り性': 'コリショー', '飽き性': 'アキショー', '貧乏性': 'ビンボーショー', '人工乳': 'ジンコーニュー', '大地震': 'オオジシン', '大らか': 'オオラカ', '大らかな': 'オオラカナ', '大らかで': 'オオラカデ', '大らかさ': 'オオラカサ', '大らかに': 'オオラカニ', 'お米': 'オコメ', '米不足': 'コメブソク', 'ここら辺': 'ココラヘン', 'あそこら辺': 'アソコラヘン', 'この辺り': 'コノ アタリ', '収容所': 'シューヨージョ', '強制収容所': 'キョーセイ シューヨージョ', '一晩中': 'ヒトバンジュー', '爆睡': 'バクスイ', '敵う': 'カナウ', '敵わ': 'カナワ', '敵い': 'カナイ', '敵わない': 'カナワナイ', 'お注ぎ': 'オツギ', '外出て': 'ソト デテ', '何着て': 'ナニ キテ', '何着た': 'ナニ キタ', '何着たら': 'ナニ キタラ', '何着よう': 'ナニ キヨー', '気取られ': 'ケドラレ', '暖い': 'アタタカイ', '現在形': 'ゲンザイケイ', '過去形': 'カコケイ', '未来形': 'ミライケイ', '進行形': 'シンコーケイ', '完了形': 'カンリョーケイ', '命令形': 'メイレイケイ', '受身形': 'ウケミケイ', '可能形': 'カノーケイ', '使役形': 'シエキケイ', '辞書形': 'ジショケイ', '丁寧形': 'テイネイケイ', '普通形': 'フツーケイ', '複数形': 'フクスーケイ', '単数形': 'タンスーケイ', '原形': 'ゲンケイ', 'ます形': 'マスケイ', '意向形': 'イコーケイ', '連用形': 'レンヨーケイ', '終止形': 'シューシケイ', '連体形': 'レンタイケイ', '仮定形': 'カテイケイ', '未然形': 'ミゼンケイ', '已然形': 'イゼンケイ', '過去分詞': 'カコ ブンシ', '現在分詞': 'ゲンザイ ブンシ', '実を取る': 'ジツヲ トル', '名を捨てて実を取る': 'ナヲ ステテ ジツヲ トル', '明日中': 'アシタジュー', '居ぬ間に': 'イヌマニ', '鬼の居ぬ間': 'オニノ イヌマ', '愛おしい': 'イトオシイ', '愛おしく': 'イトオシク', '愛おしさ': 'イトオシサ', '愛おしか': 'イトオシカ', '一枚上手': '1マイ ウワテ', '悩みの種': 'ナヤミノ タネ', '種なし': 'タネナシ', '種無し': 'タネナシ', '灯台下暗し': 'トーダイ モト クラシ', '歯磨い': 'ハ ミガイ', '歯磨く': 'ハ ミガク', '歯磨か': 'ハ ミガカ', 'ご当地ビール': 'ゴトーチ ビール', '三つ星': 'ミツボシ', '四つ星': 'ヨツボシ', '3つ星': 'ミツボシ', '4つ星': 'ヨツボシ', '一つ星': 'ヒトツボシ', '二つ星': 'フタツボシ', '五つ星': 'イツツボシ', '意地悪く': 'イジワルク', '意地悪な': 'イジワルナ', '底知れぬ': 'ソコシレヌ', '底知れない': 'ソコシレナイ', '行ったきり': 'イッタキリ', '連れてって': 'ツレテッテ', '跳ね起き': 'ハネオキ', '跳ね起きて': 'ハネオキテ', '跳ね起きた': 'ハネオキタ', '限りなく': 'カギリナク', '限りない': 'カギリナイ', '何しに': 'ナニ シニ', '否応なしに': 'イヤオー ナシニ', '否応なく': 'イヤオー ナク', '取って返し': 'トッテ カエシ', '取って返す': 'トッテ カエス', '取って返そ': 'トッテ カエソ', 'お目にかかっ': 'オメニ カカッ', 'お目にかかる': 'オメニ カカル', 'お目にかかり': 'オメニ カカリ', 'お目にかかれ': 'オメニ カカレ', 'お目にかから': 'オメニ カカラ', 'お目にかけ': 'オメニ カケ', 'お目にかける': 'オメニ カケル', '隅から隅まで': 'スミカラ スミマデ', 'すみからすみまで': 'スミカラ スミマデ', 'ごめんなさい': 'ゴメンナサイ', 'おやすみなさい': 'オヤスミナサイ', 'お休みなさい': 'オヤスミナサイ', 'おかえりなさい': 'オカエリナサイ', 'お帰りなさい': 'オカエリナサイ', 'さもなければ': 'サモ ナケレバ', 'さもないと': 'サモ ナイト', 'その辺': 'ソノヘン', '心ない': 'ココロナイ', '心無い': 'ココロナイ', '事業所内': 'ジギョーショナイ', 'この前の': 'コノマエノ', 'この前は': 'コノマエワ', 'この前も': 'コノマエモ', 'もしかして': 'モシカ シテ', 'そうしたら': 'ソー シタラ', '数少ない': 'カズ スクナイ', '数少なく': 'カズ スクナク', '数少なかった': 'カズ スクナカッタ', '末永く': 'スエ ナガク', '右左': 'ミギ ヒダリ', '吉川弘文館': 'ヨシカワ コーブンカン', '国書刊行会': 'コクショ カンコーカイ', '築地口': 'ツキジグチ', '高次脳': 'コージノー', '市町立': 'シチョーリツ', '脳性マヒ': 'ノーセイ マヒ', '脳性まひ': 'ノーセイ マヒ', '脳性麻痺': 'ノーセイ マヒ', '高次脳機能障害': 'コージノー キノー ショーガイ', '預け入れ': 'アズケイレ', '預入れ': 'アズケイレ', '預入': 'アズケイレ', 'よこはま': 'ヨコハマ', '御器所': 'ゴキソ', '手あそび': 'テアソビ', '虫よけ剤': 'ムシヨケザイ', '虫除け剤': 'ムシヨケザイ', '市がん検診': 'シ ガン ケンシン', '後日取り': 'ゴジツ トリ', '膝上': 'ヒザウエ', 'いけ花': 'イケバナ', '受変電': 'ジュヘンデン', '逆上がり': 'サカアガリ', '露橋': 'ツユハシ', '三吉公園': 'ミヨシ コーエン', '富田北': 'トミダ キタ', '内水': 'ナイスイ', '内水氾濫': 'ナイスイ ハンラン', '名南': 'メイナン', '東山荘': 'トーザンソー', '課題本': 'カダイボン', '宝南': 'ホーナン', '志賀公園': 'シガ コーエン', '富川町': 'トミカワチョー', '新瑞橋': 'アラタマバシ', 'せん定枝': 'センテイシ', '剪定枝': 'センテイシ', '矢作': 'ヤハギ', '花道連盟': 'カドー レンメイ', '館内': 'カンナイ', '館外': 'カンガイ', '豊胸': 'ホーキョー', '吉津': 'ヨシヅ', '包里': 'カノサト', '植田焼山': 'ウエダ ヤキヤマ', '東谷山': 'トーゴクサン', '栄生': 'サコー', '七ヶ宿': 'シチカシュク', '七ケ宿': 'シチカシュク', '納屋橋': 'ナヤバシ', '須田亜香里': 'スダ アカリ',
    // 東山魁夷（日本画家）
    '東山魁夷': 'ヒガシヤマ カイイ',
    // 広報なごや点字版から（3）：祝休日 シュクキュージツ（593：4）、同水準（19：2）、根上がり、アンバサダー、期末（平均期末 ヘイキン キマツ）
    '祝休日': 'シュクキュージツ', '同水準': 'ドースイジュン', '根上がり': 'ネアガリ', 'アンバサダー': 'アンバサダー', '期末': 'キマツ',
    // 広報なごや点字版（区版）から：卒乳、運動靴、未就園児、筋系、稲永、ルブラ王山、鶴舞図書館、折戸町、手をつなぐ、名古屋の学区名（常安・戸笠・浦里・大清水・東丘・南陽）、じゃ口、にじいろ
    '卒乳': 'ソツニュー', '運動靴': 'ウンドーグツ', '未就園児': 'ミシューエンジ', '未就園': 'ミシューエン', '筋系': 'キンケイ', '稲永': 'イナエ', 'ルブラ王山': 'ルブラ オーザン', '鶴舞図書館': 'ツルマ トショカン', '折戸町': 'オリドチョー', '手をつなぐ': 'テヲ ツナグ', '常安': 'ジョーアン', '戸笠': 'トガサ', '浦里': 'ウラサト', '大清水': 'オオシミズ', '東丘': 'ヒガシガオカ', '南陽': 'ナンヨー', 'じゃ口': 'ジャグチ', 'にじいろ': 'ニジイロ',
    // アルセーヌ（アル＋セーヌ に分けない）
    'アルセーヌ': 'アルセーヌ',
    // 大会議室・小会議室（6階大会議室 6カイ ダイカイギシツ）
    '大会議室': 'ダイカイギシツ', '小会議室': 'ショーカイギシツ', '中会議室': 'チューカイギシツ',
    // 近所付き合い（1語。点訳問題の手本）
    '近所付き合い': 'キンジョツキアイ',
    // 広報なごや点字版から（4）：心と身体 カラダ、共育、フッ化物、大高緑地 オオダカ、浩養園
    '心と身体': 'ココロト カラダ', '共育': 'キョーイク', 'フッ化物': 'フッカブツ', '大高緑地': 'オオダカ リョクチ', '浩養園': 'コーヨーエン',
    // 揚輝荘（名古屋市千種区）
    '揚輝荘': 'ヨーキソー',
    // 各省各庁、受取人名、カナ氏名（厚労省・日視連の点字）
    '各省各庁': 'カクショー カクチョー', '受取人名': 'ウケトリニンメイ', 'カナ氏名': 'カナ シメイ',
    // ひらがなの てんやく（てんやく絵本）
    'てんやく': 'テンヤク',
    // 小劇場 ショーゲキジョー（文化小劇場 ブンカ ショーゲキジョー。点字データ 938）
    '小劇場': 'ショーゲキジョー',
    // 広報りっとう・広報つくばから（開庁 カイチョー、里道 リドー 27、現在高、周辺地下水、地方創生 チホー ソーセイ 9：0、長寿命化、お手数 オテスー 38：0）
    '開庁': 'カイチョー', '閉庁': 'ヘイチョー', '里道': 'リドー', '現在高': 'ゲンザイダカ', '周辺地下水': 'シューヘン チカスイ', '地方創生': 'チホー ソーセイ', '地域おこし': 'チイキ オコシ', '長寿命': 'チョージュミョー', 'お手数': 'オテスー', 'なんでも': 'ナンデモ',
    // 広報りっとうから（はみがき、振り仮名 フリガナ 506：4、遮水、（公財）コーザイ、口腔 コークー 703、協働、利活用 リカツヨー 69、西館 ニシカン、県内外 ケン ナイガイ 14：1）
    'はみがき': 'ハミガキ', '振り仮名': 'フリガナ', '振仮名': 'フリガナ', '遮水': 'シャスイ', '遮水工': 'シャスイコー', '公財': 'コーザイ', '一財': 'イチザイ', '一社': 'イッシャ', '口腔': 'コークー', '協働': 'キョードー', '利活用': 'リカツヨー', '西館': 'ニシカン', '東館': 'ヒガシカン', '南館': 'ミナミカン', '北館': 'キタカン',
    // 広報ふじいでら・広報りっとうから（誘客 ユーキャク、被害木、船出 フナデ、調乳、同志会、意義深い イギブカイ 17：0、子宮体がん シキュー タイガン、美装化、雑損失、りっとう）
    '誘客': 'ユーキャク', '被害木': 'ヒガイボク', '船出': 'フナデ', '調乳': 'チョーニュー', '同志会': 'ドーシカイ', '意義深い': 'イギブカイ', '意義深く': 'イギブカク', '子宮体がん': 'シキュー タイガン', '子宮体癌': 'シキュー タイガン', '美装': 'ビソー', '美装化': 'ビソーカ', '雑損失': 'ザツソンシツ', '雑損控除': 'ザツソン コージョ', 'りっとう': 'リットー',
    // 日点委通信から（正副会長 セイフク カイチョー 5：0、撰定 センテイ、点字関係者の名字）
    '正副会長': 'セイフク カイチョー', '正副議長': 'セイフク ギチョー', '正副委員長': 'セイフク イインチョー', '撰定': 'センテイ', '撰定会': 'センテイカイ', '道村': 'ミチムラ', '米島': 'ヨネシマ', '藤芳': 'フジヨシ',
    // 点字の研究者（藤芳衛）
    '藤芳衛': 'フジヨシ マモル',
    // 振り仮名コーパスから（此の コノ、婆や バアヤ、蹄 ヒヅメ（現代仮名遣いで づ）、伸子 ノブコ、野々宮）
    '婆や': 'バアヤ', '爺や': 'ジイヤ', '蹄': 'ヒヅメ', '伸子': 'ノブコ', 'おくんなさい': 'オクンナサイ',
    // 銭形平次のガラッ八
    'ガラッ八': 'ガラッパチ',
    // 振り仮名コーパスから（恐るる、組合わせ、念の入った、うしろ暗い、〜千万 センバン、一よう、というて イウテ）
    '恐るる': 'オソルル', '組合わせ': 'クミアワセ', '組合せ': 'クミアワセ', '念の入った': 'ネンノ イッタ', 'うしろ暗い': 'ウシログライ', '後ろ暗い': 'ウシログライ', '迷惑千万': 'メイワク センバン', '気の毒千万': 'キノドク センバン', '笑止千万': 'ショーシ センバン', '無礼千万': 'ブレイ センバン', '遺憾千万': 'イカン センバン', '心外千万': 'シンガイ センバン', '残念千万': 'ザンネン センバン', '不届き千万': 'フトドキ センバン', '卑怯千万': 'ヒキョー センバン', '失礼千万': 'シツレイ センバン', '一よう': 'イチヨー', 'いうて': 'イウテ', '斯様': 'カヨー',
    // 蹄の付く語（装蹄師 ソーテイシ、蹄跡 テイセキ）
    '装蹄師': 'ソーテイシ', '装蹄': 'ソーテイ', '蹄跡': 'テイセキ', '蹄鉄': 'テイテツ',
    // 算数・数学のことば（点字データ：2ジョー 1466：16、3カク カンスー 75、2シンホー 48、10シンホー 65、セイ3カクケイ 19、2トーヘン 23、ヘイコー 4ヘンケイ 55：0、3カクチュー 14）
    '三角関数': '3カク カンスー', '三角比': '3カクヒ', '二乗': '2ジョー', '二進法': '2シンホー', '十進法': '10シンホー', '十六進法': '16シンホー', '八進法': '8シンホー', '二進数': '2シンスー', '十進数': '10シンスー', '十六進数': '16シンスー', '三角錐': '3カクスイ', '四角錐': '4カクスイ', '三角柱': '3カクチュー', '四角柱': '4カクチュー', '六角柱': '6カクチュー', '正四面体': 'セイ4メンタイ', '正六面体': 'セイ6メンタイ', '正八面体': 'セイ8メンタイ', '正十二面体': 'セイ12メンタイ', '正二十面体': 'セイ20メンタイ', '四面体': '4メンタイ', '六面体': '6メンタイ', '八面体': '8メンタイ', '正三角形': 'セイ3カクケイ', '正四角形': 'セイ4カクケイ', '正五角形': 'セイ5カクケイ', '正六角形': 'セイ6カクケイ', '正八角形': 'セイ8カクケイ', '正十角形': 'セイ10カクケイ', '正十二角形': 'セイ12カクケイ', '二等辺三角形': '2トーヘン 3カクケイ', '直角二等辺三角形': 'チョッカク 2トーヘン 3カクケイ', '平行四辺形': 'ヘイコー 4ヘンケイ', '四辺形': '4ヘンケイ', '三平方': '3ヘイホー',
    // 算数・数学のことば（点字データ：ドーカンスー 221・ゼンカシキ 110・サイダイ コーヤクスー 16・キョクケイシキ 12・テイメンセキ 10・ルイジョーコン 1・4ブンイ 1）
    '導関数': 'ドーカンスー', '第2次導関数': 'ダイ2ジ ドーカンスー', '漸化式': 'ゼンカシキ', '最大公約数': 'サイダイ コーヤクスー', '極形式': 'キョクケイシキ', '底面積': 'テイメンセキ', '底面': 'テイメン', '累乗根': 'ルイジョーコン', '最頻値': 'サイヒンチ', '四分位数': '4ブンイスー', '四分位範囲': '4ブンイ ハンイ', '第1四分位数': 'ダイ1 4ブンイスー', '第2四分位数': 'ダイ2 4ブンイスー', '第3四分位数': 'ダイ3 4ブンイスー', '箱ひげ図': 'ハコヒゲズ', '第1四分位': 'ダイ1 4ブンイ', '第3四分位': 'ダイ3 4ブンイ',
    // 単位（点字データ：マイクログラム 1・マイクロメートル 3、あけた形 0）
    'キロオーム': 'キロオーム', 'メガオーム': 'メガオーム', 'ミリオーム': 'ミリオーム', 'ギガオーム': 'ギガオーム', 'マイクログラム': 'マイクログラム', 'マイクロメートル': 'マイクロメートル', 'マイクロリットル': 'マイクロリットル', 'マイクロシーベルト': 'マイクロシーベルト', 'マイクロ秒': 'マイクロビョー', 'ミリシーベルト': 'ミリシーベルト', 'ナノメートル': 'ナノメートル', 'マイクロファラド': 'マイクロファラド', 'マイクロアンペア': 'マイクロアンペア', 'マイクロボルト': 'マイクロボルト', 'マイクロワット': 'マイクロワット', 'マイクロモル': 'マイクロモル', 'マイクロパスカル': 'マイクロパスカル',
    // 地名・施設・決まった言い方（広報の点字：右記→カキ 34 か所・左記→ジョーキ 25 か所（点字は上から下に読むので 下記・上記 にする）、ツルマ チューオー 285、コンゼ 70、ダイホー ジンジャ 17 か所、モーシコミ ホーホーガ ナイ・トイアワセデ 各 17 か所）
    '右記': 'カキ', '左記': 'ジョーキ', '鶴舞中央図書館': 'ツルマ チューオー トショカン', '鶴舞図書館': 'ツルマ トショカン', '金勝': 'コンゼ', '金勝川': 'コンゼガワ', '金勝寺': 'コンショージ', '大宝神社': 'ダイホー ジンジャ', '大宝西': 'ダイホー ニシ', '大宝東': 'ダイホー ヒガシ', '大宝小学校': 'ダイホー ショーガッコー', '大宝学区': 'ダイホー ガック', '大宝芸能': 'ダイホー ゲイノー', 'いこう会': 'イコーカイ', '申がない記事': 'モーシコミ ホーホーガ ナイ キジ', '会計不足': 'カイケイ フソク',
    // 地名・人名・寺社（点字データ：チクサ 1624、オオダカ 190、イナエイ 21、ワタクシリツ 168（市立 シリツ と分ける）、ホーリツジョー 123 ほか）
    '千種': 'チクサ', '千種区': 'チクサク', '千種消防署': 'チクサ ショーボーショ', '大高': 'オオダカ', '大高町': 'オオダカチョー', '大高緑地': 'オオダカ リョクチ', '稲永': 'イナエ', '相生山': 'アイオイヤマ', '相生山線': 'アイオイヤマセン', '栗東町': 'リットーチョー', '市場橋': 'イチババシ', '下澤仁': 'シモザワ マサシ', '舟崎': 'フナザキ', '本寿寺': 'ホンジュジ', '土気': 'トケ', '法律上': 'ホーリツジョー', '制度上': 'セイドジョー', '業務上': 'ギョームジョー', '会計上': 'カイケイジョー', '税法上': 'ゼイホージョー', '手続上': 'テツヅキジョー', '安全上': 'アンゼンジョー', '衛生上': 'エイセイジョー', '教育上': 'キョーイクジョー', '経営上': 'ケイエイジョー', '構造上': 'コーゾージョー', '便宜上': 'ベンギジョー',
    // 日本点字委員会の文書の点字から（ネンゲツ 148：トシツキ 18、マスカズ 33：18、シュト ナル 15・シュト シテ 77：0 など）
    '年月': 'ネンゲツ', 'マス数': 'マスカズ', '主となる': 'シュト ナル', '主となって': 'シュト ナッテ', '主として': 'シュト シテ', '省略形': 'ショーリャクケイ', '墨字書': 'スミジショ', '受彰': 'ジュショー', '山吹町': 'ヤマブキチョー', '虚点': 'キョテン', 'きゆう師': 'キューシ', 'マツサージ': 'マッサージ', '点写': 'テンシャ', '次行': 'ジギョー', '姓と名': 'セイト メイ', '汎く': 'ヒロク', '各節': 'カクセツ', '各界': 'カッカイ', '版を重ね': 'ハンヲ カサネ', '版を重ねる': 'ハンヲ カサネル', '版を重ねて': 'ハンヲ カサネテ',
    // 法令の点字から（ツキスー 38：ゲッスー 6、法令の古い書き方 そしやく → ソシャク）
    '月数': 'ツキスー', 'そしやく': 'ソシャク', '両耳の聴力': 'リョージノ チョーリョク',
    // 事件の名（点字データ：2・26 ジケン 6・5・15 ジケン 4）
    '二・二六事件': '2・26 ジケン', '五・一五事件': '5・15 ジケン', '三・一五事件': '3・15 ジケン', '四・一六事件': '4・16 ジケン',
    // 人名
    '伊与原': 'イヨハラ', '伊与原新': 'イヨハラ シン',
    // 私立の学校・施設は 市立 と分けて ワタクシリツ（広報・千葉県文書館の点字。私立探偵 などは シリツ）／大高源吾 オオタカ
    '私立学校': 'ワタクシリツ ガッコー', '私立大学': 'ワタクシリツ ダイガク', '私立高校': 'ワタクシリツ コーコー', '私立高等学校': 'ワタクシリツ コートー ガッコー', '私立中学': 'ワタクシリツ チューガク', '私立中学校': 'ワタクシリツ チューガッコー', '私立小学校': 'ワタクシリツ ショーガッコー', '私立幼稚園': 'ワタクシリツ ヨーチエン', '私立保育園': 'ワタクシリツ ホイクエン', '私立病院': 'ワタクシリツ ビョーイン', '私立の学校': 'ワタクシリツノ ガッコー', '私立女学校': 'ワタクシリツ ジョガッコー', '私立盲学校': 'ワタクシリツ モーガッコー', '大高源吾': 'オオタカ ゲンゴ',
    // 幾年月（振り仮名コーパス）
    '幾年月': 'イク トシツキ',
    // 広報なごや 区版（港・千種など）の点字から：学区・施設・ことば
    '成章': 'セイショー', '正保': 'ショーホ', '港西': 'コーセイ', '東築地': 'ヒガシツキジ', '大高菜': 'オオダカナ', '西福田': 'ニシフクタ', '福田学区': 'フクタ ガック', '福田学童保育所': 'フクタ ガクドー ホイクショ', '大字': 'オオアザ', '来庁': 'ライチョー', '都まつり': 'ミヤコ マツリ', '内訳書': 'ウチワケショ', '収支内訳書': 'シューシ ウチワケショ', '直接話を': 'チョクセツ ハナシヲ', '防鳥': 'ボーチョー', '防鳥ネット': 'ボーチョー ネット', '排水溝': 'ハイスイコー', '筋難病': 'キンナンビョー', '表情筋': 'ヒョージョーキン', 'みなと祭': 'ミナト マツリ', '西区山田町': 'ニシク ヤマダチョー', 'お家に': 'オウチニ', 'お家で': 'オウチデ', 'お家の': 'オウチノ', 'お家時間': 'オウチ ジカン',
    // 元号
    '正保年間': 'ショーホー ネンカン',
    // 国税庁「私たちの税金」点字版（令和8年度版）から
    '大穂': 'オオホ', // つくば市の地名（大穂庁舎・カスミ大穂店。広報つくばの点字）
    '一にする': 'イツニ スル', '一にし': 'イツニ シ', '白色申告': 'シロイロ シンコク', '白色申告者': 'シロイロ シンコクシャ', '税務署長': 'ゼイム ショチョー', '累進税率': 'ルイシン ゼイリツ', '仕入': 'シイレ', '仕入れ': 'シイレ', '仕入税額': 'シイレ ゼイガク', '仕入率': 'シイレリツ', 'みなし仕入率': 'ミナシ シイレリツ', '仕入割引': 'シイレ ワリビキ', '雑損': 'ザッソン', '雑損控除': 'ザッソン コージョ', '負ふ': 'オウ', '増改築': 'ゾーカイチク', '農林漁業': 'ノーリンギョギョー',
    // 国税庁「私たちの税金」点字版から（2）
    '白色事業専従者': 'シロイロ ジギョー センジューシャ', '青色事業専従者': 'アオイロ ジギョー センジューシャ', '税抜': 'ゼイヌキ', '税抜き': 'ゼイヌキ', '税抜価格': 'ゼイヌキ カカク', '税込': 'ゼイコミ', '税込み': 'ゼイコミ', '税込価格': 'ゼイコミ カカク', 'その年中': 'ソノ トシチュー', '三大義務': '3ダイ ギム',
    // 名古屋の南山（南山大学・南山高校・南山中学校）は ナンザン（点字データ ナンザン ショーガッコー・ナンザンチュー ジョシブ）
    '南山高校': 'ナンザン コーコー', '南山中学校': 'ナンザン チューガッコー', '南山中': 'ナンザンチュー', '南山学園': 'ナンザン ガクエン', '南山小学校': 'ナンザン ショーガッコー', '南山国際': 'ナンザン コクサイ', '南山女子部': 'ナンザン ジョシブ',
    // りっとう議会だより（点字版）から：栗東水口道路 ミナクチ、側道 ソクドー、金勝山 コンゼヤマ、物損 ブッソン、新都心
    '水口道路': 'ミナクチ ドーロ', '栗東水口': 'リットー ミナクチ', '側道': 'ソクドー', '金勝山': 'コンゼヤマ', '物損': 'ブッソン', '物損事故': 'ブッソン ジコ', '新都心': 'シントシン',
    // 名古屋市区版（12区）から：占用（道路占用 センヨー）、名北（学区 メイホク）、味鋺（アジマ）
    '占用': 'センヨー', '道路占用': 'ドーロ センヨー', '名北': 'メイホク', '味鋺': 'アジマ',
    // 名古屋市区版（12区）から：公所 コーショ、発疹 ホッシン（点字データ 32：0）、産休明、名古屋の公園・寺（白鳥 シロトリ、神野 ジンノ、建中寺、北川原 キタカワハラ）、前山、生肉、ひとり親
    '公所': 'コーショ', '発疹': 'ホッシン', '産休明': 'サンキューアケ', '白鳥公園': 'シロトリ コーエン', '神野公園': 'ジンノ コーエン', '建中寺': 'ケンチュージ', '北川原公園': 'キタカワハラ コーエン', '前山': 'マエヤマ', '生肉': 'ナマニク', 'ひとり親': 'ヒトリオヤ', '一人親': 'ヒトリオヤ',
    // ひろしま県民だより・横浜市から：市町 シマチ（村のない県の 市と町。点字版 33：0。市長 と分ける）、市区町 シクチョー、公助、県北、備北、達川、菅茶山、留め金、操法、標章、摘粒、里海、大学校 ダイガッコー
    '市町': 'シマチ', '市区町': 'シクチョー', '公助': 'コージョ', '県北': 'ケンホク', '備北': 'ビホク', '達川': 'タツカワ', '菅茶山': 'カン チャザン', '留め金': 'トメガネ', '操法': 'ソーホー', '標章': 'ヒョーショー', '摘粒': 'テキリュー', '里海': 'サトウミ', '大学校': 'ダイガッコー',
    // 大学校（だいがっこう）：防衛大学校・短期大学校 など（辞書が 防衛大｜学校 に分ける）
    '防衛大学校': 'ボーエイ ダイガッコー', '短期大学校': 'タンキ ダイガッコー', '農業大学校': 'ノーギョー ダイガッコー', '水産大学校': 'スイサン ダイガッコー', '気象大学校': 'キショー ダイガッコー', '海上保安大学校': 'カイジョー ホアン ダイガッコー', '消防大学校': 'ショーボー ダイガッコー', '警察大学校': 'ケイサツ ダイガッコー', '自治大学校': 'ジチ ダイガッコー', '能力開発大学校': 'ノーリョク カイハツ ダイガッコー', '職業能力開発大学校': 'ショクギョー ノーリョク カイハツ ダイガッコー',
    // 新しいパック（Wikidata・書誌データコーパス）で読みが点字版と合ったもののうち、パックなしでも誤るもの（名古屋・広島・横浜の広報の点字版で確かめた）
    '朝日橋': 'アサヒバシ', '三河一色': 'ミカワ イッシキ', '八竜神社': 'ハチリュー ジンジャ', '大桑村': 'オオクワムラ', '香積院': 'コージャクイン', '妙行寺': 'ミョーギョージ', '高座結御子神社': 'タカクラムスビ ミコ ジンジャ', '御深井焼': 'オフケヤキ', '鉢花': 'ハチバナ', '愛岐': 'アイギ', '池泉': 'チセン', '腎友会': 'ジンユーカイ', '駅務員': 'エキムイン', '新棟': 'シントー', '御鍬祭': 'オクワマツリ', '外気温': 'ガイキオン', '御真骨': 'ゴシンコツ', '古人骨': 'コジンコツ', '館蔵品': 'カンゾーヒン', '飛込': 'トビコミ', '豊公': 'ホーコー', '防火衣': 'ボーカイ', '鈴鏡': 'レイキョー', '山草': 'サンソー', '水防災': 'スイボーサイ', '初妊婦': 'ショニンプ', '上汐田': 'カミシオタ', '貯筋': 'チョキン', '乳輪': 'ニューリン', '卒煙': 'ソツエン', '体表面': 'タイヒョーメン', '腱板断裂': 'ケンバン ダンレツ', '腱板': 'ケンバン', '姿勢筋': 'シセイキン', '後付型': 'アトヅケガタ', '九番町': 'クバンチョー', '夜神楽': 'ヨカグラ', '発災後': 'ハッサイゴ', '発災': 'ハッサイ', '紙屋町': 'カミヤチョー', '京急': 'ケイキュー', '三尖弁': 'サンセンベン', '付添人': 'ツキソイニン', '膝関節': 'シツカンセツ', '壱番館': 'イチバンカン', '膿皮症': 'ノーヒショー', '偽性': 'ギセイ', '多巣性': 'タソーセイ', '流動床': 'リュードーショー', '有収率': 'ユーシューリツ', '飛灰': 'ヒカイ', '評定値': 'ヒョーテイチ', '緩傾斜': 'カンケイシャ', '防護柵': 'ボーゴサク', '値上': 'ネアゲ', '廃川': 'ハイセン',
    // JMdict（EDRDG）のよく使う語で、エディタの辞書が訓読みなどに分けて誤る語（重篤 ジューアツシ、生協 ナマキョー、膠原病 ニカワハラビョー、既製品 スンデ セイヒン、植栽 ウエサイ など）
    '其れ程': 'ソレホド', '握り寿司': 'ニギリズシ', 'にぎり寿司': 'ニギリズシ', 'ひと時': 'ヒトトキ', '卸問屋': 'オロシドンヤ', '下っ腹': 'シタッパラ', '下手投げ': 'シタテナゲ', '上手投げ': 'ウワテナゲ', '内掛け': 'ウチガケ', '何時頃': 'ナンジゴロ', 'いつ頃': 'イツゴロ', '加齢': 'カレイ', '滑落': 'カツラク', '環濠': 'カンゴー', '甘味料': 'カンミリョー', '仇討ち': 'アダウチ', '原付': 'ゲンツキ', '原付き': 'ゲンツキ', '後追い': 'アトオイ', '荒城': 'コージョー', '高品質': 'コーヒンシツ', '国慶節': 'コッケイセツ', '刺し網': 'サシアミ', '試着': 'シチャク', '歯垢': 'シコー', '自賠責': 'ジバイセキ', '終刊': 'シューカン', '縦書': 'タテガキ', '重篤': 'ジュートク', '真菌': 'シンキン', '親バカ': 'オヤバカ', '生協': 'セイキョー', '他店': 'タテン', '大家族': 'ダイカゾク', '淡紅色': 'タンコーショク', 'ひとり言': 'ヒトリゴト', '一人相撲': 'ヒトリズモー', '内航': 'ナイコー', '日ソ': 'ニッソ', '被告人': 'ヒコクニン', '百景': 'ヒャッケイ', '米粉': 'コメコ', '捕逸': 'ホイツ', '捕球': 'ホキュー', '亡き後': 'ナキアト', '無造作': 'ムゾーサ', '羊肉': 'ヨーニク', '卵管': 'ランカン', '膠原病': 'コーゲンビョー', '凸凹': 'デコボコ', '美男子': 'ビダンシ', '延々': 'エンエン', '隅々': 'スミズミ', '上々': 'ジョージョー', '高々': 'タカダカ', '包み紙': 'ツツミガミ', '話し中': 'ハナシチュー', '風邪薬': 'カゼグスリ', '爪切り': 'ツメキリ', 'ガラス戸': 'ガラスド', '日替り': 'ヒガワリ', '日替わり': 'ヒガワリ', '着床': 'チャクショー', '忠犬': 'チューケン', '人減らし': 'ヒトベラシ', '送稿': 'ソーコー', '繰入': 'クリイレ', '技監': 'ギカン', '毎分': 'マイフン', '空室': 'クーシツ', '後輪': 'コーリン', '痛打': 'ツーダ', '私文書': 'シブンショ', '四つ切り': 'ヨツギリ', '小人数': 'コニンズー', '町政': 'チョーセイ', '利き酒': 'キキザケ', '巻き網': 'マキアミ', '魔女狩り': 'マジョガリ', '減塩': 'ゲンエン', '続刊': 'ゾッカン', '排煙': 'ハイエン', '配球': 'ハイキュー', '誤射': 'ゴシャ', '村有': 'ソンユー', '社章': 'シャショー', '速読': 'ソクドク', '走法': 'ソーホー', '走塁': 'ソールイ', '走力': 'ソーリョク', '好走': 'コーソー', '除湿': 'ジョシツ', '野手': 'ヤシュ', '豊胸': 'ホーキョー', '水耕': 'スイコー', '渡仏': 'トフツ', '渡欧': 'トオー', '笑い者': 'ワライモノ', '相似形': 'ソージケイ', '教則本': 'キョーソクボン', '引揚者': 'ヒキアゲシャ', '死海': 'シカイ', '製陶': 'セイトー', '既製品': 'キセイヒン', '既製': 'キセイ', '内発': 'ナイハツ', '長征': 'チョーセイ', '知日': 'チニチ', '進塁': 'シンルイ', '熱波': 'ネッパ', '岩壁': 'ガンペキ', '白百合': 'シラユリ', '役立たず': 'ヤクタタズ', '植栽': 'ショクサイ', '翌春': 'ヨクシュン', '織布': 'ショクフ', '道議会': 'ドーギカイ', '冬鳥': 'フユドリ', '遠投': 'エントー', '喜望峰': 'キボーホー', '建学': 'ケンガク', '黒鳥': 'コクチョー', '他人様': 'ヒトサマ', '年休': 'ネンキュー', '陰イオン': 'インイオン', '小女子': 'コーナゴ', '水頭症': 'スイトーショー', '内科学': 'ナイカガク', '就活': 'シューカツ', '美白': 'ビハク', '厚労省': 'コーローショー', 'どれ位': 'ドレクライ', 'そこら辺': 'ソコラヘン', '拡張子': 'カクチョーシ', '表計算': 'ヒョーケイサン', '中越': 'チューエツ', '対中': 'タイチュー', '西南西': 'セイナンセイ', '北北東': 'ホクホクトー', '北北西': 'ホクホクセイ', '送り仮名': 'オクリガナ', '八つ当たり': 'ヤツアタリ', '代わる代わる': 'カワルガワル', '明々後日': 'シアサッテ', '卸売市場': 'オロシウリ シジョー', '梅雨前線': 'バイウ ゼンセン', '灯火管制': 'トーカ カンセイ', '百家争鳴': 'ヒャッカ ソーメイ', '順風満帆': 'ジュンプー マンパン', '手練手管': 'テレン テクダ', '手当たり次第': 'テアタリ シダイ', '起き上がり小法師': 'オキアガリ コボシ', '歌会始': 'ウタカイ ハジメ',
    // 煮干し（辞書は 煮干｜し に分けて ニボシ シ と読む）
    '煮干し': 'ニボシ',
    // 地質時代（白亜紀 ハクアキ・三畳紀・石炭紀・第三紀・第四紀）
    '白亜紀': 'ハクアキ', '三畳紀': 'サンジョーキ', '石炭紀': 'セキタンキ', '第三紀': 'ダイサンキ', '第四紀': 'ダイヨンキ' };

  // 位階 正三位 ショー3ミ・従四位下 ジュ4イノゲ（三位は サンミ。小説の振り仮名注釈コーパス：正三位 ショー3ミ）
  { const D = { 一: '1', 二: '2', 三: '3', 四: '4', 五: '5', 六: '6', 七: '7', 八: '8' };
    for (const [p, r] of [['正', 'ショー'], ['従', 'ジュ']]) for (const k in D) { const base = r + D[k] + (k === '三' ? 'ミ' : 'イ'); if (!WORD_READ[p + k + '位']) WORD_READ[p + k + '位'] = base; WORD_READ[p + k + '位上'] = base + 'ノジョー'; WORD_READ[p + k + '位下'] = base + 'ノゲ'; } }
  // 江戸時代の官名 国名＋守・介（甲斐守 カイノカミ・上野介 コーズケノスケ。辞書にない国の名も同じ書き方に。小説の振り仮名注釈コーパス）
  { const KUNI = { __proto__: null, 甲斐: 'カイ', 摂津: 'セッツ', 壱岐: 'イキ', 対馬: 'ツシマ', 伊豆: 'イズ', 相模: 'サガミ', 武蔵: 'ムサシ', 上野: 'コーズケ', 下野: 'シモツケ', 常陸: 'ヒタチ',
      上総: 'カズサ', 下総: 'シモーサ', 安房: 'アワ', 越前: 'エチゼン', 越中: 'エッチュー', 越後: 'エチゴ', 加賀: 'カガ', 能登: 'ノト', 若狭: 'ワカサ', 美濃: 'ミノ', 尾張: 'オワリ', 三河: 'ミカワ',
      遠江: 'トートーミ', 駿河: 'スルガ', 伊勢: 'イセ', 伊賀: 'イガ', 志摩: 'シマ', 近江: 'オーミ', 山城: 'ヤマシロ', 大和: 'ヤマト', 河内: 'カワチ', 和泉: 'イズミ', 紀伊: 'キイ', 淡路: 'アワジ',
      阿波: 'アワ', 讃岐: 'サヌキ', 伊予: 'イヨ', 土佐: 'トサ', 播磨: 'ハリマ', 備前: 'ビゼン', 備中: 'ビッチュー', 備後: 'ビンゴ', 美作: 'ミマサカ', 因幡: 'イナバ', 伯耆: 'ホーキ', 出雲: 'イズモ',
      石見: 'イワミ', 隠岐: 'オキ', 安芸: 'アキ', 周防: 'スオー', 長門: 'ナガト', 筑前: 'チクゼン', 筑後: 'チクゴ', 豊前: 'ブゼン', 豊後: 'ブンゴ', 肥前: 'ヒゼン', 肥後: 'ヒゴ', 日向: 'ヒューガ',
      大隅: 'オオスミ', 薩摩: 'サツマ', 丹波: 'タンバ', 丹後: 'タンゴ', 但馬: 'タジマ', 信濃: 'シナノ', 飛騨: 'ヒダ', 陸奥: 'ムツ', 出羽: 'デワ', 佐渡: 'サド' };
    for (const k in KUNI) { if (!WORD_READ[k + '守']) WORD_READ[k + '守'] = KUNI[k] + 'ノカミ'; if (!WORD_READ[k + '介']) WORD_READ[k + '介'] = KUNI[k] + 'ノスケ'; NAME_WORDS.add(k + '守'); NAME_WORDS.add(k + '介'); } }
  // 天皇の名前（〜天皇・上皇・法皇・院）：辞書が字ごとに訓で読む（成務 ナル ツトム、持統 ジミツル、欽明天皇 キンメイテン スメラギ）。点字は「ケイコー テンノー」と区切る
  for (const x of '神武ジンム 綏靖スイゼイ 安寧アンネイ 懿徳イトク 孝昭コーショー 孝安コーアン 孝霊コーレイ 孝元コーゲン 開化カイカ 崇神スジン 垂仁スイニン 景行ケイコー 成務セイム 仲哀チューアイ 応神オージン 仁徳ニントク 履中リチュー 反正ハンゼイ 允恭インギョー 安康アンコー 雄略ユーリャク 清寧セイネイ 顕宗ケンゾー 仁賢ニンケン 武烈ブレツ 継体ケイタイ 安閑アンカン 宣化センカ 欽明キンメイ 敏達ビダツ 用明ヨーメイ 崇峻スシュン 推古スイコ 舒明ジョメイ 皇極コーギョク 孝徳コートク 斉明サイメイ 齊明サイメイ 天智テンジ 弘文コーブン 天武テンム 持統ジトー 文武モンム 元明ゲンメイ 元正ゲンショー 聖武ショーム 孝謙コーケン 淳仁ジュンニン 称徳ショートク 光仁コーニン 桓武カンム 平城ヘイゼイ 嵯峨サガ 淳和ジュンナ 仁明ニンミョー 文徳モントク 清和セイワ 陽成ヨーゼイ 光孝コーコー 宇多ウダ 醍醐ダイゴ 朱雀スザク 村上ムラカミ 冷泉レイゼイ 円融エンユー 花山カザン 一条イチジョー 三条サンジョー 後一条ゴイチジョー 後朱雀ゴスザク 後冷泉ゴレイゼイ 後三条ゴサンジョー 白河シラカワ 堀河ホリカワ 鳥羽トバ 崇徳ストク 近衛コノエ 後白河ゴシラカワ 二条ニジョー 六条ロクジョー 高倉タカクラ 安徳アントク 後鳥羽ゴトバ 土御門ツチミカド 順徳ジュントク 仲恭チューキョー 後堀河ゴホリカワ 四条シジョー 後嵯峨ゴサガ 後深草ゴフカクサ 亀山カメヤマ 後宇多ゴウダ 伏見フシミ 後伏見ゴフシミ 後二条ゴニジョー 花園ハナゾノ 後醍醐ゴダイゴ 後村上ゴムラカミ 長慶チョーケイ 後亀山ゴカメヤマ 後小松ゴコマツ 称光ショーコー 後花園ゴハナゾノ 後土御門ゴツチミカド 後柏原ゴカシワバラ 後奈良ゴナラ 正親町オーギマチ 後陽成ゴヨーゼイ 後水尾ゴミズノオ 明正メイショー 後光明ゴコーミョー 後西ゴサイ 霊元レイゲン 東山ヒガシヤマ 中御門ナカミカド 桜町サクラマチ 桃園モモゾノ 後桜町ゴサクラマチ 後桃園ゴモモゾノ 光格コーカク 仁孝ニンコー 孝明コーメイ 明治メイジ 大正タイショー 昭和ショーワ 光厳コーゴン 光明コーミョー 崇光スコー 後光厳ゴコーゴン 後円融ゴエンユー'.split(' ')) {
    const m = /^([一-鿿]+)([ァ-ヺー]+)$/.exec(x); if (!m) continue;
    for (const [suf, r] of [['天皇', 'テンノー'], ['上皇', 'ジョーコー'], ['法皇', 'ホーオー'], ['院', 'イン'], ['朝', 'チョー']]) {
      const k = m[1] + suf; if (/^(院|朝)$/.test(suf) && m[1].length < 2) continue;
      if (suf === '朝' && /^(明治|大正|昭和|一条|二条|三条|四条|六条|村上|白河|鳥羽|近衛|高倉|亀山|伏見|花園|東山|桜町|桃園|中御門|堀河)$/.test(m[1])) continue;
      if (!Object.prototype.hasOwnProperty.call(WORD_READ, k)) WORD_READ[k] = m[2] + (/^(院|朝)$/.test(suf) ? '' : ' ') + r;
    }
    // 後〜（後醍醐・後白河）と、ほかの語や地名と同じ字でない名前（応神天皇陵 → 応神｜天皇陵）は名前だけでも同じ
    if ((/^後/.test(m[1]) || !/^(仁徳|文武|花山|冷泉|村上|白河|堀河|鳥羽|近衛|一条|二条|三条|四条|六条|高倉|亀山|伏見|花園|東山|中御門|桜町|桃園|明治|大正|昭和|平城|嵯峨|宇多|朱雀|光明|開化|安寧|安康|清和|醍醐|円融|反正|皇極|天武|元正)$/.test(m[1])) && !Object.prototype.hasOwnProperty.call(WORD_READ, m[1])) WORD_READ[m[1]] = m[2];
  }
  // 字の形のちがう字を含む見出し（入曽・両國・湯檜曽）は、入力の字の形（曾・国）でも引けるようにする
  for (const k of Object.keys(WORD_READ)) if (JP_VAR_TEST.test(k)) { const k2 = normalizeChars(k); if (k2 !== k && !Object.prototype.hasOwnProperty.call(WORD_READ, k2)) WORD_READ[k2] = WORD_READ[k]; }
  // 動詞の活用した形（苛つい・紐付け）：まとめた語も動詞のまま（あとの名詞と続けない）
  const VERB_FORMS = new Set(), NUM_GUARD = new Set();
  // 今の文章の語の読み（js/word-modern.js：Mozc と SudachiDict の辞書で読みが同じなのに、エディタの読みが違った語）。
  // 上の表にある語は上の表のまま
  (() => {
    const d = typeof TENJI_WORD_MODERN !== 'undefined' ? TENJI_WORD_MODERN : (typeof require === 'function' ? (() => { try { return require('./word-modern.js'); } catch (e) { return null; } })() : null);
    if (!d) return;
    for (const l of d.split('\n')) {
      const f = l.split('\t'); if (f.length < 2 || !f[0]) continue;
      // 字の形のちがう字（曽 → 曾、條 → 条）は、入力の字と同じ形にそろえてから引く（木曽岬町・下條村）
      if (JP_VAR_TEST.test(f[0])) f[0] = normalizeChars(f[0]);
      if (Object.prototype.hasOwnProperty.call(WORD_READ, f[0])) continue;
      WORD_READ[f[0]] = f[1];
      if (f[2] === 'v') VERB_FORMS.add(f[0]);
      // 助数詞の字で始まる語（日払い・月初・人食い）は、数のすぐあとでは使わない（15日払い ジューゴニチ バライ、3日朝 ミッカ アサ）
      if (/^[年次丁時歳人周回台枚球泊軒体話分位号巻作曲列個本匹頭羽杯着足冊部度階番品点種色輪名組戦局勝敗期代等級段層社校店件通便発隻艘基機両棟戸室席票首句行字画線条項章節款円万億兆倍割日月週秒世]/.test(f[0])) NUM_GUARD.add(f[0]);
    }
  })();
  // 読みが割れる語（候補を出して、点訳者に選んでもらう）
  const AMBIG = { __proto__: null,
    '毎年': ['マイトシ', 'マイネン'], '翌年': ['ヨクネン', 'ヨクトシ'], '如何': ['イカン', 'イカガ'], '上方': ['ジョーホー', 'カミガタ'],
    'この間': ['コノカン', 'コノアイダ'], '博士': ['ハカセ', 'ハクシ'], '一人前': ['イチニンマエ', '1ニンマエ'], '一度': ['1ド', 'イチド'], '先刻': ['サッキ', 'センコク'], '塩谷': ['シオヤ', 'シオノヤ', 'エンヤ'], '克己': ['コッキ', 'カツミ', 'カツヨシ'],
    '英司': ['エイジ', 'ヒデジ'], '色紙': ['イロガミ', 'シキシ'], '菅野': ['カンノ', 'スガノ'], '南谷': ['ミナミタニ', 'ミナタニ'], '大勢': ['オオゼイ', 'タイセイ'], '身体': ['シンタイ', 'カラダ'],
    'その後': ['ソノゴ', 'ソノ アト', 'ソノ ノチ'], 'その他': ['ソノ ホカ', 'ソノタ'],
    '一日': ['イチニチ', 'ツイタチ'], '今日': ['キョー', 'コンニチ'], '明日': ['アシタ', 'アス', 'ミョーニチ'],
    '昨日': ['キノー', 'サクジツ'], '日本': ['ニホン', 'ニッポン'], '上手': ['ジョーズ', 'ウワテ', 'カミテ'],
    '下手': ['ヘタ', 'シモテ', 'シタテ'], '人気': ['ニンキ', 'ヒトケ'], '生物': ['セイブツ', 'ナマモノ'],
    '色紙': ['シキシ', 'イロガミ'], '市場': ['イチバ', 'シジョー'], '大家': ['オーヤ', 'タイカ'],
    '一行': ['イチギョー', 'イッコー'], '風車': ['フーシャ', 'カザグルマ'], '最中': ['サイチュー', 'モナカ'],
    '何人': ['ナンニン', 'ナニジン'], '私立': ['シリツ', 'ワタクシリツ'], '市立': ['シリツ', 'イチリツ'], '年月': ['ネンゲツ', 'トシツキ'], '足跡': ['アシアト', 'ソクセキ'], '大高': ['オオダカ', 'オオタカ'], '稲永': ['イナエ', 'イナエイ'], '便': ['ビン', 'ベン', 'タヨリ'], '印': ['シルシ', 'イン'], '相談所': ['ソーダンジョ', 'ソーダンショ'],
    '今月末': ['コンゲツマツ', 'コンゲツ スエ'], '一番': ['イチバン', 'イチ バン'], '行方': ['ユクエ', 'ギョーホー', 'イクエ'], '一時': ['イチジ', 'イットキ', 'イチ ジ']
  };

  // 前後を見ないと読みが決まらない語。読みの候補を出す
  // 法令・公文書らしい文か（当該・規定・算定・端数 などの語や「第〇条」がある）
  function legalText(tokens) {
    if (tokens._legal !== undefined) return tokens._legal;
    let hit = false;
    for (let k = 0; k < tokens.length && !hit; k++) {
      const s0 = tokens[k].surface_form;
      if (/^(当該|規定|算定|端数|乗じ|未満|政令|省令|法律|附則|施行|において|に係る|に規定|雇用率|事業主|都道府県|市町村|地方公共団体|並びに|若しくは|雇入れ)$/.test(s0)) hit = true;
      else if (s0 === '第' && tokens[k + 2] && /^(条|項|号)$/.test(tokens[k + 2].surface_form)) hit = true;
    }
    tokens._legal = hit;
    return hit;
  }
  // カタカナ語・カタカナ語の中点：人名や一つの語（ルイ・ブライユ、デジタル・デバイド）はマスあけ、並べた語（テレビ・ ラジオ、アメリカ・ イギリス）は中点を残す
  // （点字の手本：残す 64・省く 127。国名どうし、同じ仲間の語、頭や終わりの3字が同じ語（オリンピック・ パラリンピック）は並べた語とみる）
  const KATA_PARALLEL = new Set(['テレビ', 'ラジオ', 'パソコン', 'スマートフォン', 'スマホ', 'タブレット', 'メール', 'ファックス', 'ファクス', 'バス', 'タクシー', 'ハイヤー',
    'ポスター', 'パンフレット', 'チラシ', 'リーフレット', 'リユース', 'リサイクル', 'リデュース', 'オン', 'オフ', 'インターネット', 'ネット', 'ホームページ', 'ウェブ',
    'テープ', 'デイジー', 'ガラス', 'セメント', 'エレベーター', 'エスカレーター', 'スポーツ', 'レクリエーション', 'ゲーム', 'アニメ', 'マンガ', 'ドラマ', 'ビデオ', 'カメラ',
    'アクセシビリティ', 'コミュニケーション', 'ユーザビリティ']); // 情報アクセシビリティ・ コミュニケーション施策推進法（16：2）
  function kataDotKeep(a, b, ta, tb, runA, listLike) {
    if (!a || !b) return false;
    if (ta && tb && ta.pos_detail_3 === '国' && tb.pos_detail_3 === '国') return true;
    if ((KATA_PARALLEL.has(a) || KATA_PARALLEL.has(runA || '')) && KATA_PARALLEL.has(b)) return true;
    // 「ブース・ステージなど」「オンス・リットル等」：など・等 が続く ふつうの名詞は並べた語（中点を残す。広報なごや点字版）。
    // 人名（ルイ）や辞書にない語が入るときはマスあけ
    if (ta && tb && listLike && [ta, tb].every(t => t.word_type === 'KNOWN' && t.pos === '名詞' && t.pos_detail_1 !== '数') && [ta, tb].some(t => t.pos_detail_2 !== '人名')) return true;
    const n = Math.min(a.length, b.length);
    if (n >= 3 && (a.slice(0, 3) === b.slice(0, 3) || a.slice(-3) === b.slice(-3)) && a !== b) return true;
    return false;
  }
  // 「〜の方が多く」「〜の方がより大きい」「〜の方が読みやすい」：が のあとが比べる言い方か（方 はホー。日本点字委員会：ホーガ）
  // 文がふつうの体（です・ます・お〜・ご〜・様 などのない、述語で終わる文）か：小説の「の方」「〜した方」は ホー が多い（NDL の文学の点字：ホー 118 件をカタと誤る）
  function plainSent(tokens, i) {
    const B = /^[。！？!?「」『』\n]$/;
    let a = i, b = i;
    while (a > 0 && !B.test(tokens[a - 1].surface_form)) a--;
    while (b < tokens.length - 1 && !B.test(tokens[b + 1].surface_form)) b++;
    let last = b; while (last > a && /^[、，\s　…―─]+$/.test(tokens[last].surface_form)) last--;
    const lt = tokens[last];
    if (!lt || !/^(動詞|形容詞|助動詞|助詞)$/.test(lt.pos) || /^(です|ます|でし|まし|ませ|でしょ|ましょ|ござい|ござる|ください|下さい)$/.test(lt.surface_form)) return false;
    if (lt.pos === '助詞' && !/^(か|ね|よ|な|ぞ|ぜ|わ|さ|の|が|けれど|けれども|から|ので|のに|て|で)$/.test(lt.surface_form)) return false;
    for (let k = a; k <= b; k++) {
      const x = tokens[k], f = x.surface_form;
      if (/^(です|ます|でし|まし|ませ|でしょ|ましょ|ござい|ござる|ください|下さい|いらっしゃ|おいで|なさ|様|さま|殿|皆さん|皆様|みなさん|みなさま|方々|かたがた|いただ|頂|願い|参加|申込|申し込|希望|対象|利用|ご|お)$/.test(f) || /^(いらっしゃ|おっしゃ|なさい|なさる|なさっ|いただ|くださ|下さ)/.test(f)) return false;
      if (x.pos === '接頭詞' && /^(お|ご|御)$/.test(f)) return false;
    }
    return true;
  }
  function cmpAfterGa(n2, n3) {
    if (!n2) return false;
    const w = n2.surface_form;
    if (/^(より|ずっと|はるかに|むしろ|もっと|断然|圧倒的)/.test(w)) return true;
    // 「〜している方が多くいます」「来られる方が多くおいでに」は人（カタ）
    if (/^(多く|少なく)$/.test(w) && n3 && /^(い|いる|いらっしゃ|おら|おいで|見られ|みられ|お見え|参加|来|集|訪)/.test(n3.surface_form)) return false;
    if (/^(多く|少なく|大きく|小さく|強|弱|高く|低|長|短|早く|遅く|速|優れ|勝|上回|下回|好まし|望まし|適し|向い|重要|大切|大事|有効|効率|自然|適切|楽しい|面白|おもしろ)/.test(w)) return true;
    if (n3 && /^(やすい|やすく|にくい|にくく|づらい|づらく)/.test(n3.surface_form) && n2.pos === '動詞') return true;
    return false;
  }
  // 比べる言い方の述語（〜の方が 安い・利口だ・孤独だ・高かった）：形容詞の終わる形、形容動詞＋だ・です・な・で
  function predAdj(n2, n3, n4) {
    if (!n2) return false;
    if (n2.pos === '形容詞' && n2.pos_detail_1 === '自立' && !/テ接続/.test(n2.conjugated_form || '') && !(/く$/.test(n2.surface_form) && n3 && n3.pos === '動詞')) return true;
    if (n2.pos === '名詞' && n2.pos_detail_1 === '形容動詞語幹' && n3 && /^(だ|です|な|だっ|でし|で|じゃ|。|なら|だろ|でしょ|とも|と|かも|だけ)$/.test(n3.surface_form)) return true;
    // 「夜の方が活動的」「こちらの方が効果的です」：名詞＋的 の述語
    // （「ひとり親の方が経済的に自立し」の 〜的に・〜的な は述語でない：人）
    if (n2.pos === '名詞' && n3 && n3.surface_form === '的' && n3.pos_detail_1 === '接尾' && !(n4 && /^(に|な)$/.test(n4.surface_form))) return true;
    // 「濃いめの方が◎」：評価の印
    if (/^(?:[◎○◯]|ニジューマル)$/.test(n2.surface_form)) return true;
    return false;
  }
  function contextReading(tokens, i) {
    const t = tokens[i], surf = t.surface_form, p1 = tokens[i - 1], p2 = tokens[i - 2], n1 = tokens[i + 1];
    // 候文の 候（申し候・存じ候・群り候うち）はソーロー。補助動詞なので区切って書く（千葉県文書館の点字：ツカマツラズ ソーロー、トオリカネ ソーロー、オモーシ ソーロー）。気候・天候・候補 は辞書が1語にする
    if (surf === '候' && t.pos === '名詞' && p1 && (/^(動詞|助動詞|形容詞)$/.test(p1.pos) || /[ぁ-ゖ]$/.test(p1.surface_form)) && !(n1 && /^(補|鳥|文)/.test(n1.surface_form))) return { surface: surf, kana: n1 && /^[えわいへはひ]/.test(n1.surface_form) ? 'ソーラ' : n1 && n1.surface_form === 'て' ? 'ソーライ' : 'ソーロー', attach: false };
    {
      // 空の語・空白（・のあとに入れたもの）をとばした前後の語
      const nb = (d, n) => { let k = i; for (let c = 0; c < n; c++) { k += d; while (tokens[k] && /^[\s　]*$/.test(tokens[k].surface_form)) k += d; } return tokens[k]; };
      // 「（各火）」「（各水・金）」：かっこの中の 各（毎）＋曜日の1字と、それに・で続く曜日の1字（カク カ、カク スイ・キン）
      if (/^[月火水木金土日]$/.test(surf) && t.pos === '名詞') {
        let k = 1, ok = false;
        while (nb(-1, k) && /^[・、]$/.test(nb(-1, k).surface_form) && nb(-1, k + 1) && /^[月火水木金土日]$/.test(nb(-1, k + 1).surface_form)) k += 2;
        const EACH = /^(各|毎|毎週|いずれも|すべて|全て)$/, OPEN = /^[（(]$/;
        if (nb(-1, k) && EACH.test(nb(-1, k).surface_form) && nb(-1, k + 1) && OPEN.test(nb(-1, k + 1).surface_form)) ok = true;
        else if (nb(-1, k) && nb(-1, k + 1) && EACH.test(nb(-1, k + 1).surface_form + nb(-1, k).surface_form) && nb(-1, k + 2) && OPEN.test(nb(-1, k + 2).surface_form)) ok = true;
        if (ok && nb(1, 1) && /^[）)・、]$/.test(nb(1, 1).surface_form)) return { surface: surf, kana: WEEKDAY[surf] };
      }
      // 「土、日、月の午前10時から」：かっこのない曜日の1字の並び（3つ以上）も曜日の読み（ド、ニチ、ゲツ）
      if (/^[月火水木金土日]$/.test(surf) && t.pos === '名詞') {
        let L = 1, k = 1; while (nb(-1, k) && /^[、・]$/.test(nb(-1, k).surface_form) && nb(-1, k + 1) && /^[月火水木金土日]$/.test(nb(-1, k + 1).surface_form)) { L++; k += 2; }
        k = 1; while (nb(1, k) && /^[、・]$/.test(nb(1, k).surface_form) && nb(1, k + 1) && /^[月火水木金土日]$/.test(nb(1, k + 1).surface_form)) { L++; k += 2; }
        if (L >= 3) return { surface: surf, kana: WEEKDAY[surf] };
      }
      // 「（各月・水・金）」：辞書が1語にする 各月 も、曜日が続くときは カク ゲツ
      if (surf === '各月' && nb(-1, 1) && /^[（(]$/.test(nb(-1, 1).surface_form) && nb(1, 1) && /^[・、]$/.test(nb(1, 1).surface_form) && nb(1, 2) && /^[火水木金土日]$/.test(nb(1, 2).surface_form)) return { surface: surf, kana: 'カク ゲツ' };
      // 往復はがきの「裏面」「表面」：ウラメン・オモテメン（名古屋市の区の広報の点字 70 か所。往信・返信・はがき の近く）
      if (/^(裏面|表面)$/.test(surf) && /(往信|返信|はがき|ハガキ|葉書|往復)/.test(tokens.slice(Math.max(0, i - 4), i + 4).map(x => x.surface_form).join(''))) return { surface: surf, kana: surf === '裏面' ? 'ウラメン' : 'オモテメン', options: surf === '裏面' ? ['ウラメン', 'リメン'] : ['オモテメン', 'ヒョーメン'] };
      // 「国立・私立の」「公立・私立保育所」：並べた 私立 はワタクシリツ（市立 と分ける。名古屋市の区の広報の点字）。同じ文に 私立 のある 市立 はイチリツ
      if (surf === '私立' && ((nb(-1, 1) && /^[・、]$/.test(nb(-1, 1).surface_form) && nb(-1, 2) && /^(国立|公立|県立|市立|府立|都立|道立|区立|町立|村立|国|公|県)$/.test(nb(-1, 2).surface_form)) || (nb(1, 1) && /^[・、]$/.test(nb(1, 1).surface_form) && nb(1, 2) && /立$/.test(nb(1, 2).surface_form)))) return { surface: surf, kana: 'ワタクシリツ', options: ['ワタクシリツ', 'シリツ'] };
      if (surf === '市立' && tokens.some(x => x.surface_form === '私立')) return { surface: surf, kana: 'イチリツ', options: ['イチリツ', 'シリツ'] };
      // 「山菜狩り」「いちご狩り」：名詞のあとの 狩り はガリ
      if (/^(狩り|狩)$/.test(surf) && p1 && p1.pos === '名詞' && p1.pos_detail_1 !== '数' && /[一-鿿々ぁ-ゖァ-ヺ]$/.test(p1.surface_form)) return { surface: surf, kana: 'ガリ', options: ['ガリ', 'カリ'], attach: true };
      // 「下校後から」「帰宅後に」：サ変の名詞のすぐあとの 後 はゴ（アト にしない）
      if (surf === '後' && t.pos === '名詞' && p1 && p1.pos === '名詞' && p1.pos_detail_1 === 'サ変接続' && /^[一-鿿]{2}$/.test(p1.surface_form) && n1 && /^(から|に|は|も|の|、)$/.test(n1.surface_form)) return { surface: surf, kana: 'ゴ', options: ['ゴ', 'アト'], attach: true };
      // 「お待ちなさい」「お読みなさい」：お＋動詞の連用形 のあとの なさい は区切る（オマチ ナサイ 11：2。寝なさい ネナサイ は続ける。あいさつの おかえりなさい・おやすみなさい・ごめんなさい は1語：日本点字委員会の点字）
      if (/^なさ[いるれっ]/.test(surf) && t.pos === '動詞' && t.pos_detail_1 === '非自立' && p1 && p1.pos === '動詞' && p2 && p2.pos === '接頭詞' && /^(お|御)$/.test(p2.surface_form)) return { surface: surf, kana: t.reading || toKatakana(surf), brk: true };
      // 「謎めいた」「春めく」「冗談めかして」：名詞のあとの めく・めかす は続ける（ナゾメイタ 30：0、ジョーダンメカシ 40：0）
      if (/^(めく|めかす)$/.test(t.basic_form) && t.pos === '動詞' && p1 && p1.pos === '名詞' && /^め[いかきくけこっさしすせそ]/.test(surf)) return { surface: surf, kana: t.reading || toKatakana(surf), attach: true };
      // 「全国初の」「史上初の」：初めてを言う 初 は区切る（ゼンコク ハツノ、シジョー ハツ。点字データ 3：0・8：1）
      if (surf === '初' && t.pos_detail_1 === '接尾' && p1 && /^(全国|史上|日本|世界|県内|国内|市内|区内|町内|東海|中部|地域|業界|県|市|区|当社|わが国|我が国|アジア|国|東日本|西日本|関西|関東|九州)$/.test(p1.surface_form) && n1 && /^(の|と|で|に|を)$/.test(n1.surface_form)) return { surface: '初', kana: 'ハツ', options: ['ハツ', 'ショ'], brk: true };
      // 「年少・年中・年長」：幼稚園の学年の 年中 はネンチュー（年中無休 はネンジュー）
      if (surf === '年中' && ((nb(1, 1) && /^[・、]$/.test(nb(1, 1).surface_form) && nb(1, 2) && /^(年長|年少)/.test(nb(1, 2).surface_form)) || (nb(-1, 1) && /^[・、]$/.test(nb(-1, 1).surface_form) && nb(-1, 2) && /^(年長|年少)/.test(nb(-1, 2).surface_form)))) return { surface: '年中', kana: 'ネンチュー', options: ['ネンチュー', 'ネンジュー'] };
    }
    // 「竹下：視覚障害者に…」「加藤大臣：おはようございます」：話し手の名前のあとの：はコロン（⠐⠂。日視連の点字 120 か所）。見出しのあとの：は小見出し符のまま
    if (surf === '：' && p1 && (p1.pos_detail_2 === '人名' || p1.nameWord || /(会長|副会長|大臣|理事長|理事|委員長|記者|局長|部長|教授|准教授|先生|議員|市長|知事|社長|室長|館長|所長|座長|議長|講師|アナウンサー|聞き手|話し手)$/.test(p1.surface_form)) &&
      (!p2 || p2.pos === '記号' || p2.pos_detail_2 === '人名' || p2.nameWord || (p2.pos === '名詞' && (!tokens[i - 3] || tokens[i - 3].pos === '記号'))) && n1 && n1.pos !== '記号' &&
      // 広報の項目の「講師：山田花子さん（○○大学教授）」は見出し（小見出し符）。あとに さん・氏・先生 などが続き、文の終わりがないとき
      !(/講師$/.test(p1.surface_form) && /^[^。！？]{0,24}?(さん|氏|先生|教授|講師|代表|医師|准教授|会長|理事長|所長|館長)/.test(tokens.slice(i + 1, i + 14).map(x => x.surface_form).join('')) && !/。/.test(tokens.slice(i + 1, i + 14).map(x => x.surface_form).join('')))) return { surface: '：', kana: ':', options: [':', '：'] };
    // 元号と同じ形のふつうの語（文化・天文・延長・治安…）は、あとに年の数が続くときだけ元号の読み
    if (n1 && (n1.isNumber || /^(元年|元|[〇一二三四五六七八九十]+)$/.test(n1.surface_form))) {
      const ERA = { __proto__: null, '文化': 'ブンカ', '文明': 'ブンメイ', '天文': 'テンブン', '正徳': 'ショートク', '明和': 'メイワ', '天明': 'テンメイ', '大同': 'ダイドー',
        '延長': 'エンチョー', '治安': 'ジアン', '永久': 'エイキュー', '保安': 'ホーアン', '正和': 'ショーワ', '養老': 'ヨーロー', '正中': 'ショーチュー', '正保': 'ショーホー',
        '長和': 'チョーワ', '承和': 'ジョーワ', '大化': 'タイカ', '大宝': 'タイホー', '慶雲': 'ケイウン', '平治': 'ヘイジ', '文治': 'ブンジ', '弘治': 'コージ', '明徳': 'メイトク' };
      if (ERA[surf] && (n1.surface_form === '元年' || (tokens[i + 2] && /^(年|元年)$/.test(tokens[i + 2].surface_form)) || /年/.test(n1.surface_form))) return { surface: surf, kana: ERA[surf], options: [ERA[surf]] };
    }
    // ハ行・カ行 の 行 は ギョー
    if (surf === '行' && p1 && /^[アカサタナハマヤラワガザダバパ]$/.test(p1.surface_form)) return { surface: '行', kana: 'ギョー', options: ['ギョー'], attach: true };
    // 3割8分（打率・割合）の 分 は ブ、厘 は リン
    if (surf === '分' && p1 && (p1.isNumber || p1.pos_detail_1 === '数') && p2 && /^(割|両|金|銀)$/.test(p2.surface_form)) return { surface: '分', kana: 'ブ', options: ['ブ', 'プン', 'フン'], attach: true };
    // ---- 前後で読みが変わる語（点訳の間違い一覧 2026年12月）----
    {
      const n2 = tokens[i + 2], n2s = n2 ? n2.surface_form : '';
      const R = (k, alt, extra) => Object.assign({ surface: surf, kana: k, options: [k, alt || t.reading || surf] }, extra || {});
      // 「私的には問題ない」：話しことばの 私的には は ワタシテキニワ（私的な理由 は シテキ）
      if (surf === '私的' && n1 && n1.surface_form === 'に' && n2 && n2.surface_form === 'は') return R('ワタシテキ', 'シテキ');
      // 「忠順の誓い」：名前（小栗忠順 タダマサ）のほかは チュージュン
      if (surf === '忠順' && !(p1 && (p1.pos_detail_2 === '人名' || p1.nameWord)) && n1 && n1.pos === '助詞') return R('チュージュン', t.reading);
      // 「父の名代として」：代わりの 名代 は ミョーダイ（名代の店 は ナダイ）
      if (surf === '名代' && ((n1 && n1.surface_form === 'として') || (n1 && n1.surface_form === 'を' && /^(務|つと)/.test(n2s)) || (p1 && p1.surface_form === 'の' && p2 && /(父|母|兄|姉|弟|妹|主君|殿|主人|社長|会長|藩主|王|親|師匠|当主|家元|夫|妻)$/.test(p2.surface_form)))) return R('ミョーダイ', 'ナダイ');
      // 「親の仇」：仇 は カタキ（辞書の キュー は 仇敵 などの音）
      if (surf === '仇' && t.reading === 'キュウ' && n1 && (n1.pos === '助詞' || n1.pos === '記号' || n1.pos === '助動詞') && !(n1.surface_form === 'に' && /^(なる|なっ|なり|なら)/.test(n2s)) && !(n1.surface_form === 'で' && /^(返|かえ)/.test(n2s))) return R('カタキ', 'キュー');
      // 「立派な蔵を譲り受けた」：1字の 蔵 は クラ
      if (surf === '蔵' && t.reading === 'ゾウ' && n1 && n1.pos === '助詞' && !(p1 && (p1.isNumber || p1.pos_detail_1 === '数' || p1.pos === '名詞' || p1.pos === '接頭詞'))) return R('クラ', 'ゾー');
      // 「品の良さ」「品がいい」「品のない」：人柄の 品 は ヒン
      if (surf === '品' && t.reading === 'シナ' && n1 && /^(の|が)$/.test(n1.surface_form) && /^(良|よ|い[いく]|悪|わる|な[いく]|無|あ[るり])/.test(n2s) && !(p1 && /^(を|に|この|その|あの|どの)$/.test(p1.surface_form))) return R('ヒン', 'シナ');
      // 「ゾボリが素で歌う」：素で は スデ
      if (surf === '素' && n1 && n1.surface_form === 'で' && !(p1 && (p1.isNumber || p1.pos_detail_1 === '数'))) return R('ス', 'ソ');
      // 「学びの園」「エデンの園」：の のあとの1字の 園 は ソノ
      // 「のぞみの園法」（国立のぞみの園）：〜の園 のあとの 法 も ソノ（園庭 エンテイ・園長 は語の表）
      // （「第一希望の園の受付日」「お子さんの園の」「在籍する園の」：保育・入園の話の 園 は エン。広報なごや区版の点字 エンノ ウケツケビ）
      if (surf === '園' && p2 && /^(希望|第一希望|第二希望|第1希望|第2希望|在籍|入所|入園|お子さん|子ども|子供|お子様|同じ|他|その他|近く|近隣|近所|各|ほか|別|利用|通園|転園|現在)$/.test(p2.surface_form) && p1 && p1.surface_form === 'の') return R('エン', 'ソノ');
      if (surf === '園' && p1 && p1.surface_form === 'の' && t.pos === '名詞' && t.pos_detail_1 !== '接尾' && (!n1 || n1.pos === '助詞' || n1.pos === '記号' || n1.pos === '助動詞' || /^(法|施設|事業)$/.test(n1.surface_form))) return R('ソノ', 'エン');
      // 「殿と将棋」：1字の 殿 は トノ（殿を務める は シンガリ）
      if (surf === '殿' && t.reading === 'シンガリ' && !(n1 && n1.surface_form === 'を' && /^(務|つと)/.test(n2s))) { let k = i - 1; while (tokens[k] && /^[\s　]+$/.test(tokens[k].surface_form)) k--; return tokens[k] && tokens[k].pos_detail_2 === '人名' ? R('ドノ', 'トノ') : R('トノ', 'シンガリ'); } // 「赤羽一嘉　殿」（宛名）は ドノ
      // 「ドラマを観た例が無い」：た 例 が無い は タメシ
      if (surf === '例' && p1 && p1.surface_form === 'た' && p2 && p2.surface_form !== 'し' && p2.pos === '動詞' && n1 && /^(が|も)$/.test(n1.surface_form) && /^(な|無)/.test(n2s)) return R('タメシ', 'レイ');
      // 「キュルキュル音が鳴る」「ビル風が吹く」：くり返しの擬音のあとの 音 は オト、吹く 風 は カゼ
      if (surf === '音' && p1 && /^([ァ-ヺー]{2,4})\1$/.test(p1.surface_form)) return R('オト', 'オン', { brk: false });
      // 「艶やかな音を奏でる」：な・い で終わる語のあとの 音（辞書が接尾語 オン と読んだもの）は オト
      if (surf === '音' && t.pos_detail_1 === '接尾' && p1 && /[ない]$/.test(p1.surface_form) && p1.surface_form.length >= 2 && n1 && n1.pos === '助詞') return R('オト', 'オン', { brk: true });
      if (surf === '風' && /フウ$/.test(t.reading || '') && n1 && n1.surface_form === 'が' && /^(吹|ふ[いくかけ])/.test(n2s)) return R('カゼ', 'フー');
      // 「ものの十分で」「わずか十分で」：時間の 十分 は 10プン
      if (surf === '十分' && p1 && (/^(ものの|わずか|僅か|たった|ほんの|約|およそ|ほぼ|ざっと|残り)$/.test(p1.surface_form) || (p1.surface_form === 'の' && p2 && p2.surface_form === 'もの'))) return R('10プン', 'ジューブン');
      // 「桜の下で、」：辞書が モト（指導の下で）と読んだ 下 も、木・机 などの物のあとは シタ
      if (surf === '下' && t.reading === 'モト' && p1 && p1.surface_form === 'の' && p2 && /^(木|桜|松|杉|梅|柳|花|机|橋|屋根|軒|傘|テーブル|椅子|いす|ベッド|布団|床|縁|岩|石|雲|街灯|電灯|ランプ|窓|木陰|大木|樹|枝|葉|棚|台|鼻|目|顎|あご|首|脇|膝|足|腕|手|服|シャツ|スカート|コート|地面|土|雪|水|水面|海|波|川|池|湖|崖|丘|坂|階段|ドア|扉|門|塀|壁|看板|ポスト|車|自転車|線路|高架|鉄橋|桟橋|トンネル|こたつ|炬燵|机の上|ソファ|ソファー)$/.test(p2.surface_form)) return R('シタ', 'モト');
      // 「泣くのは後！」：〜のは後 は アト
      if (surf === '後' && t.reading === 'ゴ' && p1 && p1.surface_form === 'は' && p2 && p2.surface_form === 'の' && n1 && /^(！|!|。|だ|で|に|です|よ|ね|でいい|、)$/.test(n1.surface_form)) return R('アト', 'ゴ');
      // 「これは一押しのレストラン」：一押し は イチオシ（もう一押し は ヒトオシ）
      // （「一押しサービス」「一押し商品」：すぐあとに名詞が続くときも イチオシ。静岡県 EYEサポートニュースの点字）
      if (surf === '一押し' && !(p1 && /^(もう|あと|後)$/.test(p1.surface_form)) && !(p2 && /^(最後|最終|あと|もう)$/.test(p2.surface_form)) && n1 && ((n1.surface_form === 'の' && tokens[i + 2] && tokens[i + 2].pos === '名詞') || (n1.pos === '名詞' && !/^(非自立|接尾|数)$/.test(n1.pos_detail_1)))) return R('イチオシ', 'ヒトオシ');
      // 「光の方に来ない」：光・闇・音 などの 方 は ホー
      if (surf === '方' && p1 && p1.surface_form === 'の' && p2 && /^(光|闇|暗がり|明かり|灯|音|声|匂い|におい|煙|炎|火|水|風|波|物音|音楽|歌声|叫び声)$/.test(p2.surface_form)) return R('ホー', 'カタ');
      // 「大変骨を折った」：大変・相当 のあとの 骨（辞書が 〜骨 ボネ と読んだもの）は ホネ
      if (surf === '骨' && /ボネ$/.test(t.reading || '') && p1 && /^(大変|たいへん|相当|随分|ずいぶん|かなり|非常に|とても|少し|一|ひと)$/.test(p1.surface_form)) return R('ホネ', 'ボネ', { brk: !/^(一|ひと)$/.test(p1.surface_form) });
      // 「葡萄の房」「藤の房」：房 は フサ
      if (surf === '房' && t.reading === 'ボウ' && p1 && p1.surface_form === 'の' && p2 && /(葡萄|ぶどう|ブドウ|バナナ|藤|ふじ|フジ|花|稲|穂|髪|毛|飾り|房)$/.test(p2.surface_form)) return R('フサ', 'ボー');
      // 「件の嫗」：文の頭・読点のあとの 件の は クダンノ（その件の は ケン）
      if (surf === '件' && n1 && n1.surface_form === 'の' && (!p1 || p1.pos === '記号') && tokens[i + 2] && tokens[i + 2].pos === '名詞') return R('クダン', 'ケン');
      // 「バス通です」：乗り物＋通 は ツー（〜通り ではない）
      if (surf === '通' && p1 && /^(バス|電車|自転車|チャリ|徒歩|マイカー|車|地下鉄|JR|私鉄)$/.test(p1.surface_form) && n1 && /^(です|でし|だ|だっ|の|で|に|を|が|は|も|して|し)$/.test(n1.surface_form)) return R('ツー', 'ドオリ', { brk: false });
      // 「卯兵衛は」「重太夫は」：1字の名前の字のあとの 兵衛・太夫 は ヘエ（ン・ウ のあとは ベエ）・ダユー（人の名前。続けて書く）
      if (surf === '兵衛' && /ヒョウエ/.test(t.reading || '') && p1 && /^[一-鿿]$/.test(p1.surface_form) && p1.pos !== '接頭詞' && n1 && (n1.pos === '助詞' || n1.pos === '記号' || /^(さん|どん|殿|様)$/.test(n1.surface_form))) {
        const pr = NAME_EL2[p1.surface_form] || NAME_EL[p1.surface_form] || ((p1.reading && p1.reading !== '*') ? p1.reading : '');
        return R(/ン$/.test(pr) || (pr.length >= 2 && /[イウークチツ]$/.test(pr)) ? 'ベエ' : 'ヘエ', 'ヒョーエ', { attach: true });
      }
      if (surf === '太夫' && p1 && /^[一-鿿]$/.test(p1.surface_form) && !/^(義|大|女|小|芸|若)$/.test(p1.surface_form) && n1 && (n1.pos === '助詞' || n1.pos === '記号' || /^(さん|どの|殿|様)$/.test(n1.surface_form))) return R('ダユー', 'タユー', { attach: true });
      // 「鞍馬は、力よりもバランス感覚」：体操の 鞍馬 は アンバ（京都の鞍馬 は クラマ）
      if (surf === '鞍馬' && /(体操|跳馬|つり輪|吊り輪|平行棒|鉄棒|床運動|演技|種目|選手|バランス|旋回|あん馬)/.test(tokens.slice(Math.max(0, i - 8), i + 10).map(x => x.surface_form).join(''))) return R('アンバ', 'クラマ');
      // 「紺三郎」「伝八郎」：ン で終わる1字の名前の字のあとの 三郎・八郎 は ザブロー・パチロー（続けて書く）
      if (/^(三郎|八郎)$/.test(surf) && p1 && /^[一-鿿]$/.test(p1.surface_form) && p1.pos === '名詞' && /ン$/.test(p1.reading || '') && n1 && (n1.pos === '助詞' || n1.pos === '記号' || /^(さん|君|様|殿|どの)$/.test(n1.surface_form))) return R(surf === '三郎' ? 'ザブロー' : 'パチロー', t.reading, { attach: true });
      // 「郡右衛門」「条右衛門」：1字の名前の字＋右＋衛門 は 〜エモン（右 ミギ ではない）
      if (surf === '右' && n1 && n1.surface_form === '衛門' && p1 && /^[一-鿿]$/.test(p1.surface_form) && (p1.pos === '名詞' || NAME_EL[p1.surface_form])) return R('', 'ミギ', { attach: true });
      // 昔の男の名前の頭の字（弥五右衛門 ヤゴエモン・与次右衛門 ヨジエモン・依右衛門 ヨリエモン・稲右衛門 イナエモン・武兵衛 ブヘエ・幸兵衛 コーベエ）。
      // 名字の終わりの字は取らない（名字のあとの1字か、決まった2字だけ）。名前は続けて書く（点字の本：サブローエモン、ハンエモン、シンエモン）
      {
        const sufAt = k => { const a = tokens[k], b = tokens[k + 1]; if (!a) return null; if (a.surface_form === '右' && b && b.surface_form === '衛門') return 'エモン'; if (/^(右衛門|左衛門|兵衛)$/.test(a.surface_form)) return a.surface_form; if (/^[五七八九十三]右衛門$/.test(a.surface_form)) return 'X'; return null; };
        // 名字のあとの名前の頭は区切る（ゴカン ブヘエ、センパイ イナエモン）
        const brk = !!(p1 && p1.pos === '名詞' && !/^[ 　]+$/.test(p1.surface_form));
        // 与＋次右衛門（辞書が 次右衛門 を1語にしたとき）
        if (/^[一-鿿]$/.test(surf) && n1 && /^[一-鿿](右衛門|左衛門|兵衛)$/.test(n1.surface_form) && NAME_EL2[surf + n1.surface_form[0]]) return R(NAME_EL[surf] || NAME_EL2[surf + n1.surface_form[0]].slice(0, 1), t.reading, { attachNext: true, brk });
        if (/^[一-鿿](右衛門|左衛門|兵衛)$/.test(surf) && p1 && NAME_EL2[p1.surface_form + surf[0]]) { const e2 = NAME_EL2[p1.surface_form + surf[0]], h = NAME_EL[p1.surface_form] || e2.slice(0, 1); return R(e2.slice(h.length) + (/右衛門$/.test(surf) ? 'エモン' : /左衛門$/.test(surf) ? 'ザエモン' : (/[ンイーウチクツ]$/.test(e2) ? 'ベエ' : 'ヘエ')), t.reading, { attach: true }); }
        if (surf === '衛門' && p1 && p1.surface_form === '右' && p2 && /^[一-鿿]$/.test(p2.surface_form) && (NAME_EL[p2.surface_form] || p2.pos === '名詞')) return R('エモン', 'エモン', { attach: true });
        const el = NAME_EL2[surf] || (/^[一-鿿]$/.test(surf) ? NAME_EL[surf] : null);
        if (el && sufAt(i + 1) && !(p1 && /^[一-鿿]$/.test(p1.surface_form) && NAME_EL[p1.surface_form] && !NAME_EL2[p1.surface_form + surf])) return R(el, t.reading, { attachNext: true, brk });
        // 2字の名前の頭（与＋次＋右衛門）の1字め
        if (/^[一-鿿]$/.test(surf) && n1 && NAME_EL2[surf + n1.surface_form] && sufAt(i + 2)) return R(NAME_EL2[surf + n1.surface_form].slice(0, NAME_EL[surf] ? NAME_EL[surf].length : 1), t.reading, { attachNext: true, brk });
        if (/^[一-鿿]$/.test(surf) && p1 && NAME_EL2[p1.surface_form + surf] && sufAt(i + 1)) return R(NAME_EL2[p1.surface_form + surf].slice(NAME_EL[p1.surface_form] ? NAME_EL[p1.surface_form].length : 1), t.reading, { attachNext: true });
        // 名前の字・〜郎 のあとの 左衛門 はザエモン、五右衛門 などはそのまま続ける
        if (surf === '左衛門' && p1 && ((/^[一-鿿]$/.test(p1.surface_form) && NAME_EL[p1.surface_form]) || /郎$/.test(p1.surface_form) || NAME_EL2[p1.surface_form])) return R('ザエモン', 'サエモン', { attach: true });
        if (/^[五七八九十三]右衛門$/.test(surf) && p1 && /^[一-鿿]$/.test(p1.surface_form) && NAME_EL[p1.surface_form]) return R(t.reading && t.reading !== '*' ? t.reading.replace(/ウエモン$/, 'エモン') : surf, t.reading, { attach: true });
        if (surf === '兵衛' && p1 && (NAME_EL2[p1.surface_form] || (/^[一-鿿]$/.test(p1.surface_form) && NAME_EL[p1.surface_form]))) {
          const pr = NAME_EL2[p1.surface_form] || NAME_EL[p1.surface_form];
          return R(p1.surface_form === '与三' ? 'ベエ' : /[ンイーウチクツ]$/.test(pr) ? 'ベエ' : 'ヘエ', 'ヒョーエ', { attach: true });
        }
      }
      // 「照之助」「龍之介」：名前の 之 のあとの 助・介・丞・進 は ノスケ・ノジョー・ノシン
      if (/^[一-鿿]之$/.test(surf) && /ユキ$/.test(t.reading || '') && t.pos_detail_2 === '人名' && n1 && /^(助|介|丞|進|輔|允|亮|佑|祐)$/.test(n1.surface_form)) return R(t.reading.replace(/ユキ$/, 'ノ'), t.reading, { attachNext: true });
      // 「正三君」：辞書が サン と読む 〜三 の名前は ゾー（正三 ショーゾー、健三 ケンゾー）
      if (/^[一-鿿]三$/.test(surf) && t.pos_detail_2 === '人名' && /[^ン]サン$/.test(t.reading || '')) return R(((t.pronunciation && t.pronunciation !== '*') ? t.pronunciation : t.reading).replace(/サン$/, 'ゾー'), t.reading);
      // 「トラック小屋」「山小屋」：名詞のあとの 小屋 は ゴヤ（続けて書く）
      if (surf === '小屋' && t.reading === 'コヤ' && p1 && p1.pos === '名詞' && !p1.isNumber && !/^(数|代名詞|副詞可能|非自立)$/.test(p1.pos_detail_1) && !/^(の|小|みんな|皆|全部|全員|自分|一同|各自)$/.test(p1.surface_form)) return R('ゴヤ', 'コヤ', { attach: true });
      // 「久之進」「源之丞」：名前の 之 のあとの 進・丞 は シン・ジョー
      if (/^(進|丞)$/.test(surf) && p1 && /之$/.test(p1.surface_form) && p1.pos_detail_2 === '人名') return R(surf === '進' ? 'シン' : 'ジョー', t.reading, { attach: true });
      // 「主人は身上を誰に譲る」：財産の 身上 は シンショー（身上書 は シンジョー）
      if (surf === '身上' && n1 && /^(を|が|は)$/.test(n1.surface_form) && /(譲|潰|つぶ|築|きず|傾|持ち崩|もちくず|こしら|拵|残|作|つく)/.test(tokens.slice(i + 2, i + 6).map(x => x.surface_form).join(''))) return R('シンショー', 'シンジョー');
      // 「両国の薬種屋」「両国橋」：江戸の地名の 両国 は リョーゴク（日米両国 は リョーコク）
      if (surf === '両国' && !(p1 && p1.pos === '名詞') && n1 && (/^(橋|駅|国技館|川開き|広小路|回向院|界隈|辺|近辺|あたり|辺り)$/.test(n1.surface_form) || (n1.surface_form === 'の' && /^(国技館|回向院|薬種|店|料亭|茶屋|川|花火|見世物|芝居|旦那|親分|宿|橋|盛り場|小屋)/.test(n2s)))) return R('リョーゴク', 'リョーコク');
      // 「富田支所」「富田分室」：名古屋市中川区の 富田 は トミダ（区版の点字）
      if (surf === '富田' && n1 && /^(支所|分室|地区|学区|公園|図書館|保健|コミュニティ|地域|小学校|中学校|高校|会館|出張所|荘)/.test(n1.surface_form)) return R('トミダ', 'トミタ');
      // 「一途に」「一途な」：イチズ（増加の一途 は イット）
      if (surf === '一途' && n1 && /^(に|な|で|だ|です|さ)$/.test(n1.surface_form)) return R('イチズ', 'イット');
      // 「第一、寒い」：文の頭の 第一、 は ダイイチ（点字データ ダイイチ、 141：25）
      if (surf === '第一' && n1 && /^[、，]$/.test(n1.surface_form) && (!p1 || p1.pos === '記号')) return R('ダイイチ', 'ダイ1');
      // 「その外には何でもない」：その・この のあとの 外 は ホカ（ソト ではない）
      if (surf === '外' && t.reading === 'ソト' && p1 && /^(その|この|其の|此の)$/.test(p1.surface_form) && n1 && /^(に|の|は|も|、|が|で)$/.test(n1.surface_form)) return R('ホカ', 'ソト');
      // 「あッと云う間に」：云う・言う のあとの 間 は マ
      if (surf === '間' && p1 && /^(云う|言う|いう|ゆう)$/.test(p1.surface_form) && p2 && p2.surface_form === 'と' && n1 && /^(に|も)$/.test(n1.surface_form)) return R('マ', 'アイダ');
      // 「能登ノ介」：ノ・之 のあとの 介 は スケ（官名・名前）
      if (surf === '介' && p1 && /^(ノ|之|の)$/.test(p1.surface_form) && p2 && p2.pos === '名詞') return R('スケ', 'カイ', { attach: true });
      // 「顔を埋めて」：顔・頭・身 を 埋める は ウズメル
      if (/^埋め/.test(surf) && p1 && p1.surface_form === 'を' && p2 && /^(顔|頭|身|胸|体|からだ|躯|骨|顔面|額)$/.test(p2.surface_form)) return R(toKatakana('うずめ' + surf.slice(2)), t.reading);
      // 「暑さの所為で」「誰の所為だ」：〜のせい は セイ（「議員の所為は」（ふるまい）は ショイ）
      if (surf === '所為' && n1 && /^(で|だ|か|に|じゃ|です|でし|だっ|では|よ|、|。)$/.test(n1.surface_form)) return R('セイ', 'ショイ');
      // 「小人が住む」：料金の話でない 小人 は コビト（辞書の コドモ は料金表の読み）
      if (surf === '小人' && t.reading === 'コドモ' && !/(料金|入場料|運賃|大人|円|無料|未満|以下|歳|才|中学生|小学生|幼児|乗車|入館|拝観|料|割引)/.test(tokens.slice(Math.max(0, i - 8), i + 8).map(x => x.surface_form).join(''))) return R('コビト', 'コドモ');
      // 「天網恢恢疎にして」「疎になる」：疎に は ソニ（疎い ウトイ ではない）
      if (surf === '疎' && n1 && n1.surface_form === 'に') return R('ソ', 'ウト');
      // 「その屍を」「生ける屍」：屍 は シカバネ（点字データ シカバネ 31）
      if (surf === '屍' && t.reading === 'カバネ') return R('シカバネ', 'カバネ');
      // 「理想に他ならない」「他でもない」：ホカ（点字データ ホカナラナイ 131：タ ナラナイ 0）
      if (surf === '他' && n1 && (/^(なら|ならぬ|ならず)$/.test(n1.surface_form) || (n1.surface_form === 'で' && n2s === 'も' && tokens[i + 3] && /^(な|無)/.test(tokens[i + 3].surface_form)))) return R('ホカ', 'タ');
      // 「矢が的に当たる」「矢が的以外」：助詞のあとの 的 は マト（〜的 テキ ではない）
      if (surf === '的' && t.reading === 'テキ' && p1 && p1.pos === '助詞' && /^(が|を|に|は|も|の|へ)$/.test(p1.surface_form)) return R('マト', 'テキ', { brk: true });
      // 「1番上の欄」「1番下の段」：数＋番＋上・下 は イチバン ウエ・シタ（点字データ イチバン ウエ 88）
      if ((surf === '上' || surf === '下') && t.pos_detail_1 === '接尾' && p1 && p1.surface_form === '番' && p2 && (p2.isNumber || p2.pos_detail_1 === '数')) return R(surf === '上' ? 'ウエ' : 'シタ', surf === '上' ? 'ジョー' : 'カ', { brk: true });
      // 「お菊を供にして」「供の者」：お供の 供 は トモ（用に供する は キョー）
      if (surf === '供' && t.reading === 'キョウ' && n1 && ((n1.surface_form === 'に' && /^(し|して|する|連れ)/.test(n2s) && p1 && p1.surface_form === 'を') || (n1.surface_form === 'の' && /^(者|侍|人|女|男|衆|列)$/.test(n2s)))) return R('トモ', 'キョー');
      // 「上方との商い」「上方の文化」：江戸に対する 上方 は カミガタ（上方修正・上方に は ジョーホー）
      if (surf === '上方' && /(商|江戸|大坂|大阪|京都|京や|落語|歌舞伎|浄瑠璃|文化|町人|浮世|元禄|言葉|ことば|方言|漫才|芸人|商人|下り|贅六)/.test(tokens.slice(Math.max(0, i - 8), i + 8).filter((x, k) => k !== Math.min(8, i)).map(x => x.surface_form).join(''))) return R('カミガタ', 'ジョーホー');
      // 「クロンクヴィスト家の私生児」「ハプスブルク家」：カタカナの家名の 家 は ケ（マンガ家 は カ）
      if (surf === '家' && t.pos_detail_1 === '接尾' && /カ$/.test(t.reading || '') && p1 && /^[ァ-ヺー]{3,}$/.test(p1.surface_form) && !/^(マンガ|イラスト|エッセイ)$/.test(p1.surface_form) && n1 && /^(の|を|に|が|は|と|へ|で|から|出身|当主|一族)$/.test(n1.surface_form)) return R('ケ', 'カ');
      // 「銀杏の臭気」「銀杏を拾う」：実の 銀杏 は ギンナン（銀杏並木 は イチョー）
      // 「千手観音開眼1300年」「大仏開眼」：仏像の 開眼 は カイゲン（広報ふじいでらの点字）
      if (surf === '開眼' && p1 && /(観音|如来|菩薩|仏|仏像|本尊|明王)$/.test(p1.surface_form)) return R('カイゲン', 'カイガン');
      if (surf === '銀杏' && /(臭|実|拾|食|炒|殻|茶碗蒸し|串|煎|むい|剥|おいし|美味)/.test(tokens.slice(i + 1, i + 6).map(x => x.surface_form).join(''))) return R('ギンナン', 'イチョー');
      // 「集落の小さな社」：神をまつる 社 は ヤシロ
      if (surf === '社' && t.pos === '名詞' && t.pos_detail_1 === '一般' && !(p1 && /^(当|弊|御|貴|本|各|同|他|自|わが|我が)$/.test(p1.surface_form)) && /(神|鳥居|境内|祀|まつ[らりるれ]|参拝|祠|ご利益|御利益|縁結び|鎮守|氏神|稲荷|集落|村の|森の|お参り)/.test(tokens.slice(Math.max(0, i - 8), i + 12).filter((x, k) => k !== Math.min(8, i)).map(x => x.surface_form).join(''))) return R('ヤシロ', 'シャ');
      // 「彼が間に入って」「間に挟まる」：間 は アイダ（間に合う は マニアウ）
      if (surf === '間' && t.reading === 'マ' && n1 && n1.surface_form === 'に' && /^(入|はい|挟|はさ|立っ|立ち|立つ|割って|割り)/.test(n2s)) return R('アイダ', 'マ');
      // 「この間トムと」：この・その・あの のあとの 間（名前の ハザマ と読んだもの）は アイダ
      if (surf === '間' && t.reading === 'ハザマ' && p1 && /^(この|その|あの)$/.test(p1.surface_form)) return R('アイダ', 'ハザマ');
      // 「どうも性に合わない」：性に合う は ショー（点字データ ショーニ アワ 10）
      if (surf === '性' && t.pos_detail_1 !== '接尾' && !(p1 && p1.pos === '名詞') && n1 && n1.surface_form === 'に' && /^(合|あ[わいうえっ])/.test(n2s)) return R('ショー', 'セイ');
      // 「３角形」「5角形」：数のあとの 角形 は カクケイ（点字データ 3カクケイ 333：3カクガタ 1）
      if (surf === '角形' && p1 && (p1.isNumber || p1.pos_detail_1 === '数' || /^[0-9０-９一二三四五六七八九十多]+$/.test(p1.surface_form))) return R('カクケイ', 'カクガタ');
      // 「子たる者」「親たる者」：たる のあとの 者 は モノ
      if (surf === '者' && p1 && /^(たる|である)$/.test(p1.surface_form)) return R('モノ', 'シャ', { brk: true });
      // 「バイトで細細と暮らす」：暮らし向きの 細細 は ホソボソ
      if (/^(細細|細々)$/.test(surf) && n1 && n1.surface_form === 'と' && /^(暮ら|生き|営|続|食いつな|食いつ|生計|商|灯)/.test(n2s)) return R('ホソボソ', 'コマゴマ');
      // 「アメリカ中で」「ヨーロッパ中に」：国・地域の名のあとの 中 は ジュー
      if (surf === '中' && p1 && p1.pos_detail_2 === '地域' && /^[ァ-ヺー]{2,}$|^(日本|中国|韓国|世界|全国|県|市|町|村|国)$/.test(p1.surface_form) && n1 && /^(で|に|を|の|から|が|へ)$/.test(n1.surface_form)) return R('ジュー', 'チュー');
      // 「家中のものに挨拶」「家中の面々」：藩の 家中 は カチュー（点字データ カチューノ 22。家中の侍 は辞書もカチュー）
      if (surf === '家中' && n1 && n1.surface_form === 'の' && /^(もの|者|士|面々|一同|若者|若侍|老臣|重臣|人々|武士|侍|奥女中)/.test(n2s)) return R('カチュー', 'イエジュー');
      // 「家中が力を合わせて」「家中の電灯」：うちじゅうの 家中 は イエジュー（藩の 家中 は カチュー）
      if (surf === '家中' && n1 && /^(が|の|を|に|で)$/.test(n1.surface_form) && !(p1 && p1.surface_form === 'の' && p2 && ((p2.surface_form === '家' && p2.pos_detail_1 === '接尾') || (/.家$/.test(p2.surface_form) && p2.surface_form.length >= 2 && p2.surface_form !== '自家' && p2.surface_form !== '実家' && p2.surface_form !== '一家'))) && !/(藩|家老|侍|武士|殿|城|大名|士|御家|主君|奉公|家臣|重臣|御用|浪人|老臣|主家|お家)/.test(tokens.slice(Math.max(0, i - 10), i + 8).map(x => x.surface_form).join(''))) return R('イエジュー', 'カチュー');
      // 「総数 79,756内点字触読者数 24,415」「494,915内自館製作」：統計の表で、大きな数のすぐあとの 内＋名詞 は うち（そのうちの。全視情協の報告書の点字 9756 ウチ）
      if (surf === '内' && t.reading === 'ナイ' && p1 && (p1.isNumber || p1.pos_detail_1 === '数') && /[0-9０-９]{3}$/.test(p1.surface_form) && n1 && n1.pos !== '助詞' && n1.pos !== '記号' && /^[一-鿿々ァ-ヺ]/.test(n1.surface_form)) return R('ウチ', 'ナイ', { brk: true });
      // 「源平合戦」「水鉄砲合戦」「大合戦」：の のない名詞＋合戦 は連濁して1語（ゲンペイガッセン・ミズデッポーガッセン。点字データ。手引 連濁を生じた語は続ける）。
      // 地名＋合戦（関ヶ原合戦・桶狭間合戦）と 〜の合戦 は カッセン
      if (surf === '合戦' && t.pos === '名詞' && p1 && (p1.pos === '名詞' || p1.pos === '接頭詞') && p1.pos_detail_2 !== '地域' && p1.pos_detail_1 !== '固有名詞' && !/^[ァ-ヺー]+$/.test(p1.surface_form)) return R('ガッセン', 'カッセン', { attach: true });
      // 「奈良勲」「奈良　勲　編」：名字・地名のあとの1字の 勲 は名前の イサオ（日視連の点字図書目録 ナラ イサオ。勲一等・勲章 は クン）
      if (surf === '勲' && t.pos === '名詞' && t.reading === 'クン' && p1 && (p1.pos_detail_2 === '人名' || p1.pos_detail_2 === '地域') && !(n1 && /^[一二三四五六七八等位章記]/.test(n1.surface_form))) return R('イサオ', 'クン', { brk: true });
      // 「彼の人」「彼の二人」「彼の衆」：彼の＋人・衆 は かの・あの の意味（振り仮名注釈コーパス 彼の人 かの 17・あの 16：かれ 6、彼の衆 あの 7：かの 1）
      // （「彼の人の扱い方」：彼の 人の〜 は かれの のまま）
      if (surf === '彼' && t.pos === '名詞' && n1 && n1.surface_form === 'の' && /^(人|二人|衆|連中|人々)$/.test(n2s) && !(tokens[i + 3] && /^(生|柄|格|間|物|影|の)/.test(tokens[i + 3].surface_form))) return R(/^(衆|連中)$/.test(n2s) ? 'ア' : 'カ', 'カレ');
      // 小説の文書の「未だ眠らなかった」「未だ来ない」：未だ は マダ（振り仮名注釈コーパス マダ 555：イマダ 405）。未だに・未だかつて は イマダ
      if (surf === '未だ' && litDoc() && !(n1 && /^(に|かつて|嘗て|曾て|曽て)$/.test(n1.surface_form))) return R('マダ', 'イマダ');
      // 「何時発ですか」「何時頃」：時刻の 何時 は ナンジ
      if (surf === '何時' && t.reading === 'イツ' && n1 && (/^(発|着|頃|ごろ|過ぎ|半|ちょうど|ぴったり|ジャスト|開始|開演|開場|集合|出発|到着|閉店|開店|からの)$/.test(n1.surface_form) || (n1.surface_form === 'に' && /^(着|到着|出|戻|帰|来|始|終|開|閉|起|寝|集合|待ち合わせ|会|迎え|伺|出発|行|なる|なっ|なり)/.test(n2s) && !litDoc() && !(n2s === 'なっ' && tokens[i + 3] && tokens[i + 3].surface_form === 'たら')) ||
        (n1.surface_form === 'が' && /^(集合|開始|出発|到着|待ち合わせ|始まり|終わり|締め切り|締切)/.test(n2s)))) return R('ナンジ', 'イツ');
      // 「罰を受ける」：罰 は バツ（罰が当たる は バチ）
      if (surf === '罰' && t.reading === 'バチ' && n1 && /^(を|は)$/.test(n1.surface_form) && /^(受け|うけ|与え|あたえ|科|課|免|逃れ|まぬが)/.test(n2s)) return R('バツ', 'バチ');
      // 「罰として」「罰の重さ」「罰を与える」も バツ（点字データ バツノ 20：2、バツヲ 27：4、バツト 9：0）。罰が当たる・罰が下る・罰を当てる は バチ
      if (surf === '罰' && t.reading === 'バチ' && n1 && /^(として|に|の|と|を|が|は|も|や|で)$/.test(n1.surface_form) && !/^(当|あた|あて|下|くだ)/.test(n2s)) return R('バツ', 'バチ');
      // 「それが仇になった」：仇 になる は アダ（仇を討つ は カタキ）
      if (surf === '仇' && n1 && n1.surface_form === 'に' && /^(なる|なっ|なり|なら)/.test(n2s)) return R('アダ', 'カタキ');
      // 「箱を開けてみたら空だった」：入れ物の 空 は カラ
      if (surf === '空' && t.reading === 'ソラ' && n1 && n1.surface_form === 'の' && /^(インク|インキ|カートリッジ|ボンベ|ペットボトル|ボトル|ケース|カップ|コップ|グラス|容器|タンク|水槽|缶|瓶|箱|袋|財布|弁当箱|ジョッキ|段ボール|ダンボール)/.test(n2s)) return R('カラ', 'ソラ');
      if (surf === '空' && t.reading === 'ソラ' && n1 && /^(だ|だっ|です|でし|っぽ|に|の|で)$/.test(n1.surface_form) && /(箱|瓶|ビン|財布|袋|コップ|グラス|容器|タンク|冷蔵庫|ポケット|皿|缶|バケツ|かご|カゴ|引き出し|ボトル|ペットボトル|お腹|胃)/.test(tokens.slice(Math.max(0, i - 8), i).map(x => x.surface_form).join(''))) return R('カラ', 'ソラ');
      // 「楽な方に流される」：楽・簡単 などな 方 は ホー（人 ではない）
      if (surf === '方' && p1 && p1.surface_form === 'な' && p2 && /^(楽|簡単|便利|得|有利|不利|無難|確実|妥当|適当|安全|安易|手軽|身軽|気楽|まし|マシ)$/.test(p2.surface_form) && n1 && /^(に|を|が|へ|で|は|も)$/.test(n1.surface_form)) return R('ホー', 'カタ');
      // 「その噂は町中に広がった」：町じゅう の 町中 は マチジュー（町中の店 マチナカ）
      if (/^(町中|街中)$/.test(surf) && n1 && n1.surface_form === 'に' && /^(広|知れ|響|あふ|溢|鳴り|轟|伝わ|ひろま|広ま|知らせ|触れ回)/.test(n2s)) return R('マチジュー', 'マチナカ');
      // 「町中飲み歩いて」：町じゅうを 歩き回る は マチジュー
      if (/^(町中|街中)$/.test(surf) && n1 && /^(飲み歩|歩き回|探し回|駆け回|走り回|捜し回|聞き回)/.test(n1.surface_form + n2s)) return R('マチジュー', 'マチナカ');
      if (/^(町中|街中)$/.test(surf) && n1 && n1.surface_form === 'で' && /^(大評判|評判|噂|うわさ|話題|持ちきり)/.test(n2s)) return R('マチジュー', 'マチナカ');
      // 「楽して指導計画を作る」：楽＋して は ラク シテ（辞書は 楽す タノシ）
      if (surf === '楽し' && /^(動詞|形容詞)$/.test(t.pos) && n1 && n1.surface_form === 'て') return R('ラク シ', 'タノシ');
      // 「一文字にしか」「一文字ずつ」：字の数の 一文字 は 1モジ（点字データ 1モジ 30。真一文字 は マイチモンジ）
      // （「一文字に森をめがけて」のように まっすぐ の 一文字に は イチモンジ）
      if (surf === '一文字' && !(p1 && p1.surface_form === '真') && n1 && (/^(ずつ|目|分|だけ|しか)$/.test(n1.surface_form) || (n1.surface_form === 'に' && /^(しか|書|入|収|まとめ)/.test(n2s)))) return R('1モジ', 'イチモンジ');
      // 「一行に書ききれない」「一行ずつ」：行の数の 一行 は 1ギョー（点字データ 252。旅の 一行 は イッコー）
      if (surf === '一行' && n1 && (/^(ずつ|目|おき|分|あけ|空け)$/.test(n1.surface_form) || (/^(に|で)$/.test(n1.surface_form) && /^(書|収|入|おさま|まとめ|納)/.test(n2s)))) return R('1ギョー', 'イッコー');
      // 「50音」「1音ずつ」：数のあとの 音 は オン
      if (surf === '音' && p1 && (p1.isNumber || p1.pos_detail_1 === '数')) return R('オン', 'オト');
      // 「年数が長ければ」：形容詞の 長けれ は ナガケレ（辞書は 長ける タケレ。「語学に長ければ」の に のあとは タケレ）
      if (surf === '長けれ' && t.pos === '動詞' && !(p1 && p1.surface_form === 'に')) return R('ナガケレ', 'タケレ');
      // 「行末処理」「行末の語」：点字・文書の行の 行末 は ギョーマツ（点字データ 104：ユクスエ 32。子の行末を案じる は ユクスエ）
      if (surf === '行末' && (n1 && /^(処理|記号|揃|そろ|位置|マス|まで|では|から)/.test(n1.surface_form) || /(行頭|改行|行移し|行替え|マス|点字|文字|行の)/.test(tokens.slice(Math.max(0, i - 10), i + 10).map(x => x.surface_form).join('')))) return R('ギョーマツ', 'ユクスエ');
      // 「裏面をご覧ください」「通知の裏面」：紙の うら の 裏面 は ウラメン（点字データ ウラメン 239：リメン 93。裏面工作・裏面史 は リメン）
      // （「その裏面には」「経済問題の裏面に潜んでいる」のような かくれた面 は リメン：小説の点字）
      if (surf === '裏面' && t.reading !== 'ウラメン' && !(n1 && /^(工作|史|事情|交渉)/.test(n1.surface_form)) &&
        ((p1 && p1.surface_form === 'の' && p2 && /(通知|用紙|紙|はがき|葉書|ハガキ|カード|証|書|票|券|帳|表|チラシ|ページ|封筒|写真|ラベル|パンフレット|リーフレット|案内|このページ|本紙|冊子|ポスター)$/.test(p2.surface_form)) ||
         /(ご覧|参照|記入|記載|印刷|署名|押印)/.test(tokens.slice(i + 1, i + 6).map(x => x.surface_form).join('')))) return R('ウラメン', 'リメン');
      // 「自分好みの味」「あなた好みの」：名詞＋好み は ゴノミ（点字データ ゴノミ 59）
      if (surf === '好み' && t.pos === '名詞' && p1 && p1.pos === '名詞' && /^(自分|あなた|貴方|大人|子供|子ども|女性|男性|女|男|通|玄人|素人|日本人|万人|好き|わたし|私|僕|彼|彼女|家族|若者|年寄り|お年寄り)$/.test(p1.surface_form)) return R('ゴノミ', 'コノミ', { attach: true });
      // 「農地の地力」：土の 地力 は チリョク（自分の力の 地力 は ジリキ）
      if (surf === '地力' && ((p1 && p1.surface_form === 'の' && p2 && /(農地|土|土壌|田|畑|田畑|圃場|水田|耕地|地)$/.test(p2.surface_form)) || (n1 && /^(の向上|増進|維持|回復)/.test(n1.surface_form + (n2s || ''))))) return R('チリョク', 'ジリキ');
      // 「あきらめる外はない」「する外に道がない」：動詞のあとの 外 は ホカ（点字データ ホカワ ナイ 58：ソトワ ナイ 0、スル ホカ 139：4）
      if (surf === '外' && t.reading === 'ソト' && p1 && (p1.pos === '動詞' || (p1.pos === '助動詞' && /^(た|だ|ない|ぬ|ん|れる|られる|せる|させる)$/.test(p1.surface_form))) && n1 && /^(は|に|も|ない|無い|なら|なかっ|なく)$/.test(n1.surface_form)) return R('ホカ', 'ソト');
      // 「うつむいた額の下に」「額の汗」：顔の 額 は ヒタイ（点字データ ヒタイノ 127）
      // （「夫人の額の下に坐り」の 額 は絵の額：の下・の上 だけでは決めない）
      if (surf === '額' && t.reading === 'ガク' && ((p1 && /^(うつむい|うつむけ|広い|狭い|汗ばん|白い|秀で|青白い|蒼白い|冷たい)/.test(p1.surface_form)) || (p1 && /^(た|だ)$/.test(p1.surface_form) && p2 && /^(うつむい|うつむけ|汗ばん|秀で|伏せ)/.test(p2.surface_form)) || (n1 && n1.surface_form === 'の' && n2s && /^(汗|髪|皺|しわ|傷|真ん中|生え際)/.test(n2s)))) return R('ヒタイ', 'ガク');
      // 「自ら明らかである」「自ら異なる」：おのずから の 自ら は オノズカラ（自ら進んで は ミズカラ）
      if (surf === '自ら' && n1 && /^(明らか|異な|違|定ま|決ま|備わ|生じ|現れ|あらわ|分か|わか|然る)/.test(n1.surface_form)) return R('オノズカラ', 'ミズカラ');
      // 「溜の間にいた」「蘇鉄の間の北の隅」：部屋の名前の 間 は マ
      if (surf === '間' && p1 && p1.surface_form === 'の' && p2 && /^(溜|溜り|蘇鉄|松|竹|梅|桐|菊|萩|桜|鶴|鷹|虎|竜|龍|柳|楓|紅葉|山吹|芙蓉|雁|帝鑑|白書院|黒書院|柳|檜|桧|杉|葵|孔雀|鳳凰)$/.test(p2.surface_form) && n1 && /^(に|で|へ|から|まで|を|の|は|が|と|へと)$/.test(n1.surface_form)) return R('マ', 'アイダ');
      // 「灯をともし」：灯をともす・灯を消す の 灯 は ヒ（点字データ ヒヲ トモ 29：アカリヲ トモ 11）
      // 「数を含む語の書き表し方」「数の書き方」：点字の表記の話の 数 は スー（日点委通信の点字 スーヲ フクム ゴ 5・スーノ カキカタ 10：カズ 0）
      if (surf === '数' && t.pos === '名詞' && !(p1 && (p1.pos === '名詞' || p1.surface_form === 'の')) && n1 && ((n1.surface_form === 'を' && n2 && /^(含|ふく)/.test(n2.surface_form) && [tokens[i + 3], tokens[i + 4]].some(x => x && /^(語|ことば|言葉)$/.test(x.surface_form))) || (n1.surface_form === 'の' && n2 && /^(書き方|書き表し方|表し方|書き表わし方|点字|表記)$/.test(n2.surface_form)))) return R('スー', 'カズ');
      // 「前二マスあけ」「前1マスあけ」：マスの数の前の 前 は マエ（日本点字事情かわら版の点字 マエ 2マスアケ）
      if (surf === '前' && t.pos === '接頭詞' && n1 && /^[一二三四五六七八九十1-9１-９]$/.test(n1.surface_form) && n2 && /^(マス|ます)$/.test(n2.surface_form)) return R('マエ', 'ゼン', { brk: true });
      // （室内灯を点灯し のような 〜灯 と、名詞の 点灯 は除く）
      if (surf === '灯' && n1 && n1.surface_form === 'を' && /^(とも|点|つけ|付け|消|け[しさす])/.test(n2s) && n2 && n2.pos === '動詞' && !(p1 && p1.pos === '名詞')) return R('ヒ', 'アカリ');
      // 「表に待たせて」「表で遊ぶ」：外の 表 は オモテ
      if (surf === '表' && t.reading === 'ヒョウ' && n1 && /^(に|で|へ|から)$/.test(n1.surface_form) && /^(待|出|立|呼|連れ|行|遊|走|飛び出|駆け|停|止|置|干|回|まわ)/.test(n2s) && !(p1 && /^(この|その|上の|下の|次の|左の|右の|別|付|以下の)$/.test(p1.surface_form))) return R('オモテ', 'ヒョー');
      // 「この訳合ってますか」「その単語の訳は不適切だ」：訳文の 訳 は ヤク（理由の 訳 は ワケ）
      if (surf === '訳' && t.reading === 'ワケ' && (n1 && (/^(合っ|正し|間違|まちが|不適切|適切|自然|不自然|変|おかし|直)/.test(n1.surface_form) || (/^(が|は|も)$/.test(n1.surface_form) && /^(合っ|正し|間違|まちが|不適切|適切|自然|不自然|おかし|直)/.test(n2s))) || (p1 && p1.surface_form === 'の' && p2 && /^(単語|文|文章|英文|和文|原文|黒板|トム|メアリー|聖書|詩|歌詞|台詞|せりふ|タイトル|題)$/.test(p2.surface_form)))) return R('ヤク', 'ワケ');
      // 「終わり頃」「夕方頃」：名詞のあとの 頃 は ゴロ（続ける。点字データ オワリゴロ 30：1、ナカゴロ 168：0）
      if (surf === '頃' && /^コロ/.test(t.reading || '') && p1 && (p1.pos === '名詞' || (p1.pos === '動詞' && /^連用/.test(p1.conjugated_form || '') && /^(終わり|終り|始め|初め|明け|暮れ|入り|過ぎ)$/.test(p1.surface_form))) && !p1.isNumber && p1.pos_detail_1 !== '数' && !/^(この|その|あの|どの)$/.test(p1.surface_form)) return R('ゴロ', 'コロ', { attach: true });
      // 「正方形の辺」「辺の長さ」：図形の 辺 は ヘン（その辺り は アタリ）
      if (surf === '辺' && t.pos === '名詞' && /^アタリ/.test(t.reading || '') && /(正方形|長方形|三角形|四角形|多角形|角形|図形|長さ|対角線|斜辺|底辺|垂直|平行|等しい|頂点|角|面|本|辺)/.test(tokens.slice(Math.max(0, i - 6), i + 6).filter((x, k) => k !== Math.min(6, i)).map(x => x.surface_form).join(''))) return R('ヘン', 'アタリ');
      // 「球の体積」「地球は球ではない」：数学・図形の 球 は キュー（タマ ではない）
      if (surf === '球' && t.pos === '名詞' && t.reading === 'タマ' && (/(体積|表面積|半径|直径|中心|方程式|面積|内部|外部|中心角)/.test(n2s) || /(体積|半径|直径|円|立体|図形|地球|面積|中心|方程式|座標)/.test(tokens.slice(Math.max(0, i - 8), i + 6).map(x => x.surface_form).join('')))) return R('キュー', 'タマ');
      // 「大戦後の世界」「終戦後から」：出来事の名詞のあとの 後 は ゴ（続ける）。「古代より後」「時代より後の」は アト
      if (surf === '後' && t.pos === '名詞' && p1 && (/^(より|よりも)$/.test(p1.surface_form) || (p1.surface_form === 'も' && p2 && p2.surface_form === 'より'))) return R('アト', 'ゴ');
      if (surf === '後' && t.pos === '名詞' && p1 && p1.pos === '名詞' && /^(戦|大戦|終戦|敗戦|開戦|戦争|事件|震災|地震|災害|革命|維新|独立|統一|合併|開業|開通|設立|創立|創業|建国|即位|退位|崩御|死去|没|誕生|結婚|離婚|出産|卒業|退職|入学|入社|就任|退任|返還|解散|分裂|滅亡|改正|改革|発足|成立|施行|開港|開国|上陸|占領|降伏)$/.test(p1.surface_form) && n1 && /^(の|から|に|は|も|、|まで|で|には)$/.test(n1.surface_form)) return R('ゴ', 'アト', { attach: true });
      // 「RC造」「鉄骨造」：構造の 造 は ゾー（国造 クニノミヤツコ のときだけ ミヤツコ）
      if (surf === '造' && t.reading === 'ミヤツコ' && !(p1 && /^(国|くに)$/.test(p1.surface_form))) return R('ゾー', 'ミヤツコ', { attach: !!(p1 && /[A-Za-zＡ-Ｚａ-ｚ一-鿿ァ-ヺ]$/.test(p1.surface_form)) });
      // 「南西端に位置する」：方角のあとの 端 は タン（続ける。左端・右端 は ハシ）
      if (surf === '端' && t.pos === '名詞' && p1 && /^(東|西|南|北|南西|南東|北西|北東|西南|西北|東南|東北|最北|最南|最東|最西|最北東|最南西)$/.test(p1.surface_form)) return R('タン', 'ハシ', { attach: true });
      // 「健康時の便と比較」：体から出る 便 は ベン（便利・郵便・飛行機の便 は ビン）
      if (surf === '便' && t.pos === '名詞' && t.reading === 'ビン' && /(下痢|消化|排便|腸|血便|水様|硬い|軟らか|やわらか|潜血|便秘|おむつ|オムツ|肛門|うんち|大便|小便|尿|病気|症状|色|におい|臭い|採取|検査|検体|血液|容器|がん検診|大腸)/.test(tokens.slice(Math.max(0, i - 8), i + 8).map(x => x.surface_form).join(''))) return R('ベン', 'ビン');
      // 「乳・卵・小麦を使わない」「乳および卵を除去した給食」：食物アレルギーの原因の 乳 はニュー（名古屋市の広報の点字 ニュー・ タマゴ 2：チチ 0）
      if (surf === '乳' && t.pos === '名詞' && /(卵|小麦|そば|ソバ|えび|エビ|かに|カニ|落花生|ピーナッツ|くるみ|アレルギー|アレルゲン|除去)/.test(tokens.slice(Math.max(0, i - 4), i + 5).map(x => x.surface_form).join(''))) return R('ニュー', 'チチ');
      // 「HbA1c）値」：英字・かっこのあとの 値 は チ（続ける）
      if (surf === '値' && t.pos === '名詞' && t.reading === 'ネ' && p1 && /[A-Za-zＡ-Ｚａ-ｚ0-9０-９）)]$/.test(p1.surface_form)) return R('チ', 'ネ', { attach: true });
      // 「とびとびな値」「球では値が0」：ひとつの語の 値 は、値段の話（値が上がる・円・価格）でなければ アタイ
      if (surf === '値' && t.pos === '名詞' && t.pos_detail_1 === '一般' && t.reading === 'ネ' && !(p1 && p1.pos === '名詞' && p1.pos_detail_1 !== '代名詞' && !/^(の)$/.test(p1.surface_form)) && !(n1 && /^(が|を|も)$/.test(n1.surface_form) && /^(上が|下が|付|つけ|張|下げ|上げ|崩|動|高|安|打)/.test(n2s)) && !/([0-9０-９千万百]円|価格|株|相場|売|買|値段|ドル|商品|品物|魚|野菜|米|物価|値上|値下)/.test(tokens.slice(Math.max(0, i - 8), i + 8).map(x => x.surface_form).join(''))) return R('アタイ', 'ネ');
      // 「一部の種は」「野生動植物の種」：生き物の分類の 種 は シュ（種をまく・種を運ぶ は タネ）
      if (surf === '種' && t.pos === '名詞' && t.reading === 'タネ' && !(n1 && n1.surface_form === 'を' && /^(まく|蒔|植え|播|取|採|運|飛ば|集め|まい|撒)/.test(n2s)) && /(動物|植物|生物|絶滅|分布|亜種|属|科|綱|生息|野生|固有|外来|在来|個体|進化|新種|学名|分類|食用|昆虫|哺乳|魚類|鳥類|爬虫|両生|甲殻|サメ|クジラ|海洋)/.test(tokens.slice(Math.max(0, i - 10), i + 8).map(x => x.surface_form).join(''))) return R('シュ', 'タネ');
      // 「十脚目」「霊長目は」：生き物の分類の 目 は モク
      if (surf === '目' && t.pos_detail_1 === '接尾' && /(科|綱|門|属|亜目|下目|哺乳|分類|動物|昆虫|魚類|鳥類|甲殻|爬虫|両生)/.test(tokens.slice(Math.max(0, i - 10), i + 10).filter((x, k) => k !== Math.min(10, i)).map(x => x.surface_form).join(''))) return R('モク', 'メ', { attach: true });
      // 「漢字の音を借りる」：字の読みの 音 は オン
      if (surf === '音' && t.pos === '名詞' && t.reading === 'オト' && p1 && p1.surface_form === 'の' && p2 && /^(漢字|字|呉|漢|唐|宋|字音|中国語|日本語|仮名|かな)$/.test(p2.surface_form)) return R('オン', 'オト');
      // 「アニメーションを主とした」「主の晩餐」：主 と する・キリスト教の 主 は シュ
      if (surf === '主' && t.pos === '名詞' && ((n1 && n1.surface_form === 'と' && /^(し|する|した|して|せ)/.test(n2s)) || (n1 && n1.surface_form === 'の' && /^(晩餐|祈り|御名|恵み|名|教え|言葉|十字架)/.test(n2s)))) return R('シュ', 'オモ');
      // 「オルレアン公」：カタカナの名前のあとの 公 は コー
      if (surf === '公' && p1 && /^[ァ-ヺー・]{2,}$/.test(p1.surface_form)) return R('コー', 'オオヤケ', { brk: true });
      // 「御支払いします」「御届け」「御知らせ」：送り仮名のある和語の前の 御 は オ（御案内 は ゴ）
      if (surf === '御' && t.pos === '接頭詞' && t.reading === 'ゴ' && n1 && /^[一-鿿]{1,2}[ぁ-ゖ]{1,3}$/.test(n1.surface_form) && (n1.pos === '名詞' || (n1.pos === '動詞' && /^連用/.test(n1.conjugated_form || '') && !/^(存|覧|座|坐|尤|免)/.test(n1.surface_form)))) return R('オ', 'ゴ');
      // 「気に入ろうが」：辞書が 入牢（ニューロー）と読んだ 入ろう は ハイロー（気に のあとは イロー）
      if (surf === '入ろう' && /^ニュウロウ$/.test(t.reading || '')) return R(p1 && p1.surface_form === 'に' && p2 && p2.surface_form === '気' ? 'イロー' : 'ハイロー', 'ニューロー');
      // 「御社のお考え」「御社に」：会社の 御社 は オンシャ（神社の 御社 は ミヤシロ）
      if (surf === '御社' && t.reading === 'ミヤシロ' && !/(神|神社|祭|参拝|鳥居|境内|社殿|宮司|氏子)/.test(tokens.slice(Math.max(0, i - 8), i + 8).map(x => x.surface_form).join(''))) return R('オンシャ', 'ミヤシロ');
      // 「５歳未満の小人は、入場料は要りません」：料金の 小人 は ショーニン（こびと ではない）
      if (surf === '小人' && /(料金|入場料|運賃|大人|円|無料|未満|以下|歳|才|中学生|小学生|幼児|乗車|入館|拝観|料)/.test(tokens.slice(Math.max(0, i - 8), i + 8).filter((x, k) => k !== Math.min(8, i)).map(x => x.surface_form).join(''))) return R('ショーニン', 'コビト');
      // 「羊の群」「鳥の群れ」：生き物の 群 は ムレ
      if (surf === '群' && t.reading === 'グン' && p1 && p1.surface_form === 'の' && p2 && /^(羊|鳥|魚|牛|馬|鹿|イワシ|鰯|蜂|ハチ|アリ|蟻|狼|象|イルカ|クジラ|鯨|カモ|鴨|雁|渡り鳥|動物|群衆|人)$/.test(p2.surface_form)) return R('ムレ', 'グン');
      // 「角のガソリンスタンド」：角の＋カタカナの店などは カド（角のサイン・角の大きさ は カク）
      if (surf === '角' && t.pos === '名詞' && n1 && n1.surface_form === 'の' && /^[ァ-ヺー]{3,}$/.test(n2s) && !/^(サイン|コサイン|タンジェント|ラジアン)$/.test(n2s)) return R('カド', 'カク');
      // 「松平元康（後の徳川家康）」「（後の太閤）」：後の＋人名・位の名 は のちの（ノチノ。広報なごや区版の点字 モトヤス （ノチノ トクガワ イエヤス））
      // （「鉄道省（後の国鉄、JR）」「東山道（後の中山道）」：カッコのすぐあとの 後の は、何でも ノチノ。栗東市の点字）
      if (surf === '後' && n1 && n1.surface_form === 'の' && n2 && ((p1 && /^[（(]$/.test(p1.surface_form) && !/^(祭り|まつり|始末|こと|事)$/.test(n2s)) ||
        ((n2.pos_detail_2 === '人名' || n2.nameWord || /^(太閤|将軍|天皇|上皇|法皇|首相|総理|大統領|横綱|大関|名人|関白|皇帝|国王|女王|王妃|皇后|夫人|妻|大将|藩主|城主|家元)$/.test(n2s)) &&
        (!p1 || /^[（(「『、。 　]$/.test(p1.surface_form))))) return R('ノチ', 'アト');
      // 「…けど、後の犬は」：文のはじめの 後の は アト
      if (surf === '後' && t.pos === '名詞' && n1 && n1.surface_form === 'の' && p1 && /^[、。！？]$/.test(p1.surface_form) && !/^(世|世代|時代)$/.test(n2s)) return R('アト', 'ゴ');
      // 「何世紀にもわたって」：ナン
      if (surf === '何' && n1 && /^(世紀|世代|学年|年生|万|億)$/.test(n1.surface_form)) return R('ナン', 'ナニ');
      // 「16を底とし」「対数の底」：数学の 底 は テイ（川の底 は ソコ）
      if (surf === '底' && t.pos === '名詞' && t.reading === 'ソコ' && ((n1 && n1.surface_form === 'と' && /^(し|する|した|して|せ)/.test(n2s)) || /(冪|累乗|べき乗|対数|真数|log|進法|指数|自然対数|常用対数)/.test(tokens.slice(Math.max(0, i - 14), i + 10).map(x => x.surface_form).join('')))) return R('テイ', 'ソコ');
      // 「金属と反応して塩を生じる」「脂肪酸の塩」：化学の 塩 は エン（料理の塩 は シオ）
      if (surf === '塩' && t.pos === '名詞' && t.reading === 'シオ' && !(n1 && /^(抜|漬|焼|味|辛|気|水|分|加減|昆布|鮭|サケ|ラーメン|こしょう|胡椒)/.test(n1.surface_form)) && /(塩基|中和|イオン|化合物|金属|カリウム|カルシウム|アンモニウム|反応|結晶|硫酸|塩酸|硝酸|炭酸|酢酸|酸性|酸と|酸の|陽イオン|陰イオン)/.test(tokens.slice(Math.max(0, i - 8), i + 8).filter((x, k) => k !== Math.min(8, i)).map(x => x.surface_form).join('')) && !/(料理|味|調味|しょうゆ|醤油|砂糖|こしょう|胡椒|振|ふり|塩分|食塩|塩辛|塩味|小さじ|大さじ|少々|適量|海水|岩塩|塩田|製塩|採掘|梅干|酸っぱ)/.test(tokens.slice(Math.max(0, i - 8), i + 8).map(x => x.surface_form).join(''))) return R('エン', 'シオ');
      // 「ガラス板」「スキー板」：カタカナの語のあとの 板 は イタ（続ける。黒板・甲板 などの熟語は別）
      if (surf === '板' && t.reading === 'バン' && p1 && /^[ァ-ヺー]{2,}$/.test(p1.surface_form)) return R('イタ', 'バン', { attach: true });
      // 「弦を弓で擦る」「調弦された弦」：楽器の 弦 は ゲン（弓の弦 は ツル）
      if (surf === '弦' && t.pos === '名詞' && t.reading === 'ツル' && /(楽器|調弦|バイオリン|ヴァイオリン|チェロ|ギター|ビオラ|ヴィオラ|コントラバス|ハープ|琴|三味線|音|演奏|弦楽|ピアノ)/.test(tokens.slice(Math.max(0, i - 8), i + 8).filter((x, k) => k !== Math.min(8, i)).map(x => x.surface_form).join(''))) return R('ゲン', 'ツル');
      // 「位置を表す値」「ある値に近づく」：動詞・連体詞のあとの 値 も アタイ（値が上がる・値を付ける は ネ）
      if (surf === '値' && t.pos === '名詞' && t.pos_detail_1 !== '接尾' && t.reading === 'ネ' && p1 && (p1.pos === '動詞' || (p1.pos === '助動詞' && /^(た|だ)$/.test(p1.surface_form)) || /^(ある|その|この|同じ|どの|ほか|他)$/.test(p1.surface_form)) && !(n1 && /^(が|を)$/.test(n1.surface_form) && /^(上が|下が|付|つけ|張|下げ|上げ|崩|動|高|安)/.test(n2s)) && !/(円|価格|株|相場|売|買|値段|ドル)/.test(tokens.slice(Math.max(0, i - 6), i + 6).map(x => x.surface_form).join(''))) return R('アタイ', 'ネ');
      // 「接ベクトル」「接平面」：名詞の前の 接 は セツ（接する は セッスル）
      if (surf === '接' && t.reading === 'セッ' && n1 && n1.pos === '名詞' && /^[ァ-ヺー]+$/.test(n1.surface_form)) return R('セツ', 'セッ');
      // 「輸出港」「貿易港」：漢語のあとの 港 は コー（神戸の港 は ミナト）
      if (surf === '港' && t.reading === 'ミナト' && p1 && p1.pos === '名詞' && /^[一-鿿]{2,}$/.test(p1.surface_form) && p1.pos_detail_1 !== '固有名詞' && /^(サ変接続|一般)$/.test(p1.pos_detail_1)) return R('コー', 'ミナト', { attach: true });
      // 「変数の値」「関数の値」「最大値を」：数学・プログラムの 値 は アタイ（値が上がる は ネ）
      if (surf === '値' && t.pos === '名詞' && t.pos_detail_1 !== '接尾' && t.reading !== 'アタイ' && !(p1 && p1.pos === '名詞' && !/^(の)$/.test(p1.surface_form)) && ((p1 && p1.surface_form === 'の' && p2 && (/^[A-Za-zＡ-Ｚａ-ｚα-ωΑ-Ω]+$/.test(p2.surface_form) || /^(変数|関数|定数|係数|数|式|数式|整数|実数|配列|要素|引数|パラメータ|パラメーター|入力|出力|戻り|返り|初期|測定|理論|実測|近似|期待|固有|左辺|右辺|両辺|各項|項|極限|微分|積分|導関数)$/.test(p2.surface_form))) || (n1 && /^(を|が)$/.test(n1.surface_form) && /^(求め|代入|返|計算|入力|出力|設定|格納|比較|保持|取り出)/.test(n2s)))) return R('アタイ', 'ネ');
      // 「君が側にいて」：人のそばの 側 は ソバ
      if (surf === '側' && t.pos === '名詞' && t.pos_detail_1 !== '接尾' && n1 && /^(に|で)$/.test(n1.surface_form) && /^(い|置|寄|来|座|立|付|つい|居)/.test(n2s) && p1 && /^(が|の)$/.test(p1.surface_form) && p2 && ((p2.pos_detail_1 === '代名詞' && !/^(どっち|どちら|こちら|そちら|あちら|こっち|そっち|あっち|どこ|ここ|そこ|あそこ)$/.test(p2.surface_form)) || p2.pos_detail_2 === '人名' || /^(母|父|子供|子ども|赤ちゃん|家族|友達|恋人|妻|夫|彼氏|みんな|皆|母親|父親|息子|娘)$/.test(p2.surface_form))) return R('ソバ', 'ガワ');
      // 「大分マシになった」「大分慣れた」：だいぶ の 大分 は ダイブ（大分県・大分市 は オオイタ）
      // 楽器の 箏 は コト（箏曲 ソーキョク は辞書のまま。視覚障害者団体の資料：箏や三絃 コトヤ）
      if (surf === '箏' && !(n1 && /^(曲|曲家|曲界)/.test(n1.surface_form))) return { surface: surf, kana: 'コト' };
      // 「区・局の人事担当課」：1字の 局 は キョク（お局 オツボネ のときだけ ツボネ）
      if (surf === '局' && /^ツボネ/.test(toKatakana(t.reading || '')) && !(p1 && /^(お|御)$/.test(p1.surface_form))) return { surface: surf, kana: 'キョク' };
      // 「よく分別して答えい」：よく・思慮・無 のあとの 分別 は フンベツ（ごみの分別 ブンベツ）
      if (surf === '分別' && p1 && /^(よく|よう|能く|無|思慮|大人の|年相応の|少しは|少し)$/.test(p1.surface_form)) return R('フンベツ', 'ブンベツ');
      // 「命をさずけた」：命を 授ける・受ける・奉じる・下す の 命 は メイ
      if (surf === '命' && n1 && n1.surface_form === 'を' && /^(授け|さずけ|受け|うけ|奉じ|ほうじ|下し|くだし|伝え|つたえ|帯び|おび|拝し|はいし|承|うけたまわ)/.test(n2s)) return R('メイ', 'イノチ');
      // 「昼飯を認めていると」「手紙を認めた」：食事・手紙を 認める は シタタメル
      if (/^認め/.test(surf) && p1 && p1.surface_form === 'を' && p2 && /(飯|食事|朝餉|夕餉|膳|弁当|手紙|書状|一書|書面|遺書|一筆|文|ふみ|返事|願書|証文|日記)$/.test(p2.surface_form)) return { surface: surf, kana: 'シタタメ' + toKatakana(surf.slice(2) ? (t.reading || '').slice(2) : ''), options: ['シタタメ', 'ミトメ'] };
      // 「戸棚の方へ起って行った」：〜へ 起って 行く・来る は タツ（立ち上がる）
      if (surf === '起っ' && p1 && /^(へ|に)$/.test(p1.surface_form) && n1 && n1.surface_form === 'て' && n2 && /^(行|い[っくき]|来|き[たて])/.test(n2.surface_form)) return R('タッ', 'オコッ');
      // 「角の蕎麦屋」：角の＋店・家 は カド（角の大きさ カク）
      if (surf === '角' && n1 && n1.surface_form === 'の' && n2 && /(屋|店|家|ビル|ポスト|交番|電柱|煙草屋|たばこ屋|薬屋|酒屋|八百屋|本屋|銀行|郵便局|ところ|所|辻|宿)$/.test(n2.surface_form + (tokens[i + 3] ? tokens[i + 3].surface_form : ''))) return R('カド', 'カク');
      // 「訊けば直に判る」：直に＋判る・来る・帰る は スグニ（直に触れる ジカニ）
      if (surf === '直に' && n1 && /^(判|分か|わか|知れ|来|く[るれ]|き[たて]|帰|かえ|戻|もど|済|す[むみん]|治|なお|行|い[くっき]|着|つ[くい]|始ま|はじま|出来|でき)/.test(n1.surface_form)) return R('スグニ', 'ジカニ');
      // 「羽柴家の家中に」：〜家の 家中 は家来たち（カチュー）
      if (surf === '家中' && p1 && p1.surface_form === 'の' && p2 && ((/.家$/.test(p2.surface_form) && p2.surface_form.length >= 2 && !/^(自家|実家|一家|農家|商家|民家|人家|生家|旧家|大家)$/.test(p2.surface_form)) || (p2.surface_form === '家' && tokens[i - 3] && tokens[i - 3].pos === '名詞' && /固有名詞/.test(tokens[i - 3].pos_detail_1)))) return R('カチュー', 'イエジュー');
      // 「竹久夢二絵」「夏目漱石作」：人名のあとの 絵・作・訳・編 などは区切る（手引 第6章 タケヒサ□ユメジ□エ、テラダ□トラヒコ□チョ）
      if (/^(絵|作|訳|編|画|文|監修|編著|作詞|作曲|作画|原作|脚本|撮影|写真|談|述|口述|選|編集|翻訳|共著|共編)$/.test(surf) && p1 && (p1.pos_detail_2 === '人名' || p1.nameWord) && !(n1 && /^(の|を|が|は|に|も|と)$/.test(n1.surface_form) && surf.length === 1 && /^(絵|作|文)$/.test(surf) && false)) return { surface: surf, kana: toKatakana(t.pronunciation && t.pronunciation !== '*' ? t.pronunciation : (t.reading || surf)), brk: true };
      // 「λ は正」「x が負のとき」：数の符号の 正・負 は セイ・フ（辞書は人名 タダシ・負け マケ）
      if ((surf === '正' || surf === '負') && p1 && /^(は|が|も)$/.test(p1.surface_form) && (!n1 || /^(。|、|，|．|で|であ|だ|です|の|と|に|なら|ならば|か|とき|または|かつ)$/.test(n1.surface_form) || n1.pos === '記号')) return { surface: surf, kana: surf === '正' ? 'セイ' : 'フ' };
      // 辞書が1語にする数の語で、点字では数字で書くもの（点字データ：3カクキン 150：4、3ナン 19：0、4ナン 8：0、1ジキ 50：22）
      { const NW = { __proto__: null, '三角巾': '3カクキン', '三男': '3ナン', '一時期': '1ジキ' }; if (NW[surf] && t.pos !== '動詞') return { surface: surf, kana: NW[surf] }; }
      // 「〜の四男として」：数＋男（辞書は 男 オトコ）は兄弟の順の ナン（点字データ 4ナン 8：0）
      if (surf === '男' && p1 && /^[二三四五六七八九十]$/.test(p1.surface_form) && p1.pos_detail_1 === '数' && p2 && /^(の|・|、)$/.test(p2.surface_form) && n1 && /^(と|として|で|に|が|は|の|を)$/.test(n1.surface_form)) return { surface: surf, kana: 'ナン' };
      // 四男・五男（辞書は人名 ヨツオ・イツオ）：兄弟の順の あとに 〜として・〜の・〜で が続くときは 4ナン
      if (/^[四五六七八九]男$/.test(surf) && t.pos_detail_1 === '固有名詞' && n1 && /^(と|の|で|に|が|は|として)$/.test(n1.surface_form) && p1 && /^(の|・|、|夫妻|夫婦)$/.test(p1.surface_form)) return { surface: surf, kana: { 四: '4', 五: '5', 六: '6', 七: '7', 八: '8', 九: '9' }[surf[0]] + 'ナン' };
      // 一元化・一元的・一元管理：一元 は数字で書く（点字データ 1ゲン 326：イチゲン 5。辞書は 一元化 を1語にするので数の語にならない）
      if (/^一元/.test(surf) && /^イチゲン/.test(toKatakana(t.reading || ''))) return { surface: surf, kana: '1ゲン' + toKatakana(t.reading).slice(4) };
      // 「親しく口をきく」：形容詞の 〜く のあとの 口 は クチ で区切る（辞書が 親しく＋口 グチ にする。点字データ シタシク クチ 4）
      if (surf === '口' && t.reading === 'グチ' && p1 && /^[一-龯々]+[しかたいやよさ]?く$/.test(p1.surface_form) && n1 && /^(を|が|も|に|は)$/.test(n1.surface_form)) return { surface: surf, kana: 'クチ', options: ['クチ', 'グチ'], brk: true };
      // 思う様（副詞 おもうさま）の う は動詞の終わりなので長音にしない（点字データ オモウサマ 10：0）。「思う様に」は 思うように（オモウヨーニ 224：0）
      if (surf === '思う様') return n1 && n1.surface_form === 'に' ? R('オモウヨー', 'オモウサマ') : R('オモウサマ', 'オモウヨー');
      // 「大分気に掛っている」「もう大分になる」も ダイブ（『それから』の点字）
      if (surf === '大分' && n1 && ((n1.surface_form === '気' && tokens[i + 2] && /^(に|が|を)$/.test(tokens[i + 2].surface_form)) || (p1 && /^(もう|もう|まだ)$/.test(p1.surface_form) && n1.surface_form === 'に' && tokens[i + 2] && /^な[るりっ]/.test(tokens[i + 2].surface_form)))) return R('ダイブ', 'オオイタ');
      if (surf === '大分' && n1 && (/^(マシ|まし|楽|良く|よく|前|違|減|増|経|慣|疲|遅|早|上達|上手|回復|変わ|変化|改善|進|昔|冷え|暖か|暑|寒|少な|多)/.test(n1.surface_form) || /^(形容詞|動詞|副詞)$/.test(n1.pos))) return R('ダイブ', 'オオイタ');
      // 「二つ下です」「２コ下の後輩」：年の差の 下 は シタ
      if (surf === '下' && t.pos_detail_1 === '接尾' && p1 && (/^([一二三四五六七八九十]|[0-9０-９]+)つ$/.test(p1.surface_form) || (/^(個|コ|歳|才|学年)$/.test(p1.surface_form) && p2 && (p2.isNumber || p2.pos_detail_1 === '数'))) && !(n1 && n1.pos === '名詞')) return R('シタ', 'カ', { brk: true });
      // 「１年中」：1年 のあとの 中 は ジュー（1年じゅう）。「イギリス中に」：国・地名のあとの 中 も ジュー
      if (surf === '中' && t.pos_detail_1 === '接尾' && p1 && ((p1.surface_form === '年' && p2 && /^[1１一]$/.test(p2.surface_form)) || (p1.pos_detail_2 === '地域' && n1 && /^(に|で|を|の|が|から)$/.test(n1.surface_form)))) return R('ジュー', 'チュー', { attach: true });
      // 「２コ上」も ウエ（コ は 個）
      if (surf === '上' && t.pos_detail_1 === '接尾' && p1 && p1.surface_form === 'コ' && p2 && (p2.isNumber || p2.pos_detail_1 === '数')) return R('ウエ', 'ジョー', { brk: true });
      // 「身体にいい」「身体を動かす」：体のことの 身体 は カラダ（身体障害・身体検査 は シンタイ）
      // 「心も身体も健康に」「身体とこころの発達」「身体づくり」「身体を支えながら」「身体の片側に」「身体が大きいのに」：心と並べた 身体、体をつくる・支える・大きさの 身体 は カラダ
      // （広報なごや・ひろしま県民だより・藤井寺市の点字 カラダ 50 か所。「身体に障害のある」「身体の機能」「身体を拘束」などは シンタイ のまま）
      if (surf === '身体' && t.pos === '名詞' && !/(障害|障がい|機能|拘束|危害|生命|財産|名誉|自由|損害|検査|測定|状況|現状|錯覚|活動|能力|計測|保護|安全)/.test(tokens.slice(Math.max(0, i - 4), i + 5).map(x => x.surface_form).join(''))) {
        const nx = tokens.slice(i + 1, i + 4).map(x => x.surface_form).join(''), pv = tokens.slice(Math.max(0, i - 3), i).map(x => x.surface_form).join('');
        // 「いつでも動ける身体を目指して」：動ける・丈夫な などの あとの 身体 も カラダ（広報なごや区版の点字）
        if (/^(づくり|作り|づくる)/.test(nx) || /(心|こころ|ココロ)(も|と|や|・)$/.test(pv) || /^(も|と|や|・)(心|こころ|ココロ)/.test(nx) || /(動ける|動かせる|丈夫な|健康な|元気な|しなやかな|柔らかい|やわらかい|疲れにくい|若々しい)$/.test(pv) ||
          /^(を|で)(支え|ささえ|動か|うごか|ほぐ|伸ば|のば|使っ|つかっ|張っ|はっ)/.test(nx) || /^の(片側|かたがわ|一部|あちこち|中|なか|向き|バランス|ケア|芯|奥|変化)/.test(nx) ||
          /^が(大き|小さ|弱|丈夫|硬|柔らか|重|軽|動か|疲れ|だる|温ま|冷え|元気)/.test(nx) || /^に(気を|良い|よい|いい|悪い|やさし|優し|負担)/.test(nx)) return R('カラダ', 'シンタイ');
      }
      // 「身体をくっつける様にして」「身体に附いて離れない」：を・に・が のすぐあとが動詞・形容詞の文の 身体 は、法令・福祉のことばがなければ カラダ（国立国会図書館の点字 カラダヲ）
      if (surf === '身体' && t.pos === '名詞' && n1 && /^(に|が|を|は|も)$/.test(n1.surface_form) && tokens[i + 2] && /^(動詞|形容詞)$/.test(tokens[i + 2].pos) &&
        !/(障害|障がい|拘束|危害|保護|検査|安全|生命|財産|自由|名誉|損害|測定|計測|機能|能力|状況|医療|福祉|法|条|規定|条例|精神|知的|身体的|治療|手術|負担|負荷|症状|診断|疾患|病気|リハビリ|虐待|暴力|暴行|拘禁)/.test(tokens.slice(Math.max(0, i - 12), i + 8).map(x => x.surface_form).join(''))) return R('カラダ', 'シンタイ');
      if (surf === '身体' && n1 && /^(に|が|を|は|も|の)$/.test(n1.surface_form) && /^(いい|良い|よい|悪い|わるい|心配|硬|かた|大事|大切|気をつけ|休め|壊|こわ|動か|鍛え|温め|冷や|洗|拭|ため|調子|具合|疲れ|痛|弱|丈夫|楽|だる|重い|重く|重た|軽い|軽く|柔らか|やわらか|触|さわ|冷え|あたた|温ま)/.test(n2s) && !/(生命|財産|名誉|自由|危害|障害|損害|安全|健康診断|検査)/.test(tokens.slice(Math.max(0, i - 6), i + 6).map(x => x.surface_form).join(''))) return R('カラダ', 'シンタイ');
      // 「身体が菎蒻のように成っちゃった」「骨を噛まれるような身体の」：小説の 身体 は カラダ（NDL の文学の点字 52：0）。
      // 法令・福祉・医療のことばが近くになく、です・ます・ください の文でもないときだけ（広報の「身体の状況」「身体障害」は シンタイ）
      if (surf === '身体' && t.pos === '名詞' && n1 && /^(が|を|に|は|も|の|で|から|まで|じゅう|中)$/.test(n1.surface_form) &&
        !/(障害|障がい|拘束|危害|保護|検査|安全|生命|財産|自由|名誉|損害|測定|計測|機能|能力|状況|医療|福祉|法|条|規定|条例|精神|知的|身体的|治療|手術|負担|負荷|症状|診断|疾患|病気|リハビリ|虐待|暴力|暴行|拘禁|手帳|介護|支援|サービス|施設|制度|情報|記録|特徴|部位|活動|運動|健康|教育|発達|状態|確認|要件|保険|審査|認定|等級|判定|身辺|体育|スポーツ|構造|組織|器官|成長|反応|仕組み|しくみ|科学|医学|生物|研究|ご|お|方|者|児|です|ます|ください|下さい)/.test(tokens.slice(Math.max(0, i - 15), i + 12).map(x => x.surface_form).join('')) && plainSent(tokens, i)) return R('カラダ', 'シンタイ');
      // 「水牛は大きな角をもっている」：角を 持つ・生やす は ツノ。「角に銀行がある」「角の家」「角を曲がる」は カド（数学の 角 は カク）
      if (surf === '角' && t.pos === '名詞' && n1) {
        if (n1.surface_form === 'を' && /^(持|もっ|もつ|もち|生や|はや|振り|ふり|立て)/.test(n2s)) return R('ツノ', 'カク');
        if ((n1.surface_form === 'を' && /^(曲が|まが)/.test(n2s)) || (n1.surface_form === 'に' && /^(ある|あり|あっ|銀行|店|郵便局|交番|コンビニ|立|建|本屋|喫茶店|ポスト|信号|公園)/.test(n2s)) || (n1.surface_form === 'の' && /^(家|店|テーブル|劇場|銀行|部屋|席|ビル|建物|ところ|所|郵便局|交番|コンビニ|本屋|喫茶店|たばこ屋|八百屋|家々)$/.test(n2s)) || (n1.surface_form === 'から' && !/^[A-ZＡ-Ｚ]/.test(n2s))) return R('カド', 'カク');
      }
      // 「二つ上です」「３個上だよ」：年の差の 上 は ウエ
      if (surf === '上' && t.pos_detail_1 === '接尾' && p1 && (/^([一二三四五六七八九十]|[0-9０-９]+)つ$/.test(p1.surface_form) || (/^(個|歳|才|学年)$/.test(p1.surface_form) && p2 && (p2.isNumber || p2.pos_detail_1 === '数'))) && !(n1 && n1.pos === '名詞')) return R('ウエ', 'ジョー', { brk: true });
      // 「実のところ」：ジツノ トコロ。「この実は食べられる」「実はならない」の 実は は ミワ
      if (surf === '実' && n1 && n1.surface_form === 'の' && /^(ところ|所|とこ)$/.test(n2s)) return R('ジツ', 'ミ');
      if (surf === '実は' && t.pos === '接続詞' && ((p1 && /^(この|その|あの|どの|木の|花の)$/.test(p1.surface_form)) || (n1 && /^(なら|なる|なり|熟|赤|食べ|甘|酸|渋|落ち|つけ|付け)/.test(n1.surface_form)))) return R('ミワ', 'ジツワ');
      // 「明朝９時に」「明朝お伺いします」：あしたの朝の 明朝 は ミョーチョー（明朝体・明の王朝 は ミンチョー）
      if (surf === '明朝' && /^ミンチョ/.test(t.reading || '') && !(() => { let k = i + 1; while (tokens[k] && /^[\s　]*$/.test(tokens[k].surface_form)) k++; return tokens[k] && /^[0-9０-９.]+$/.test(tokens[k].surface_form) && tokens[k + 1] && /^[（(]$/.test(tokens[k + 1].surface_form); })() && !(n1 && (/^[\s　]+$/.test(n1.surface_form) || /^(体|活字|フォント|書体|時代|皇帝|政府|王朝|期|末|初|中期|後期|前期|系|PRO|Pro|ProN|Std|StdN|W[0-9])$/i.test(n1.surface_form))) && !(p1 && /^(小塚|MS|ＭＳ|ヒラギノ|游|源ノ|IPA|ＩＰＡ|BIZ|ＢＩＺ|UD|ＵＤ|大|元|清|中国|明|宋|隋|唐|漢|の)$/.test(p1.surface_form))) return R('ミョーチョー', 'ミンチョー');
      // 「後は任せた」「後でね」：文のはじめの 後は・後で は アト
      if (surf === '後' && n1 && /^(は|で)$/.test(n1.surface_form) && (!p1 || /^[。、！？!?「『（(　 ]$/.test(p1.surface_form))) return R('アト', 'ゴ');
      // 「我思う、故に我あり」「我ながら」：ひとつの 我 は ワレ（我を通す・我を張る は ガ）
      if (surf === '我' && t.reading === 'ワガ' && !(n1 && /^(が|輩|等|々|ら)$/.test(n1.surface_form))) return n1 && /^(を|の|が)$/.test(n1.surface_form) && /^(通|張|強|出|折|はっ|とお)/.test(n2s) ? R('ガ', 'ワレ') : R('ワレ', 'ガ');
      // 「夜が明ける」：ヨガ アケル
      if (surf === '夜' && n1 && n1.surface_form === 'が' && /^(明け|あけ)/.test(n2s)) return R('ヨ', 'ヨル');
      // 「分別を持つ」「分別がある」：わきまえの 分別 は フンベツ（ごみの分別 は ブンベツ）
      if (surf === '分別' && n1 && /^(を|が|の|も)$/.test(n1.surface_form) && /^(持|もっ|もて|もた|ある|あり|あっ|ない|なく|なかっ|つか|付か|わきま|弁|欠|失|働|足り)/.test(n2s)) return R('フンベツ', 'ブンベツ');
      // 「額に包帯」「額の汗」：体の 額 は ヒタイ（額に入れる は ガク）
      // 「権利を有っていない」：〜を 有って は モッテ（持って の古い書き方）
      if (/^有っ$/.test(surf) && t.pos === '動詞' && p1 && p1.surface_form === 'を') return R('モッ', 'アッ');
      // 「垣根を潜って」：門・垣根・のれん などを 潜る は クグル（水に潜る は モグル）
      if (/^潜[っらりるれろ]/.test(surf) && /^モグ/.test(t.reading || '') && p1 && p1.surface_form === 'を' && p2 && /(垣根|門|戸|木戸|暖簾|のれん|鳥居|改札|トンネル|穴|下|網|輪|関門|難関|修羅場|くぐり戸|ゲート|生垣|柵|間|隙間|すきま|枝|腕)$/.test(p2.surface_form)) return R((t.reading || '').replace(/^モグ/, 'クグ'), t.reading);
      // 「手紙を認めて」：手紙・書状などを 認める は シタタメル（書く）
      if (/^認め/.test(surf) && /^ミトメ/.test(t.reading || '') && p1 && p1.surface_form === 'を' && p2 && /^(手紙|書状|一筆|返事|返書|礼状|紹介状|手簡|書簡|一書|遺書|詩|短歌|一首|一句|文)$/.test(p2.surface_form)) return R((t.reading || '').replace(/^ミトメ/, 'シタタメ'), t.reading);
      // 「開いた口がふさがらない」：アイタ
      if (surf === '開い' && n1 && n1.surface_form === 'た' && tokens[i + 2] && tokens[i + 2].surface_form === '口') return R('アイ', 'ヒライ');
      // 「咽喉を突き刺され」：1語の 咽喉 は ノド（耳鼻咽喉科 は インコー）
      if (surf === '咽喉' && n1 && /^(を|に|が|の|から|も|へ|まで|は|で|と)$/.test(n1.surface_form) && !(p1 && /耳鼻$/.test(p1.surface_form))) return R('ノド', 'インコー');
      // 「四人を供に」「供の者」：1字の 供 は トモ（用に供する は キョー）
      if (surf === '供' && !(n1 && /^(す|し|さ|せ)/.test(n1.surface_form)) && !(p1 && /^[一-鿿]$/.test(p1.surface_form) && p1.pos === '名詞' && p1.pos_detail_1 !== '数')) return R('トモ', 'キョー');
      // 「大分充血している」：大分＋動きの語は ダイブ（大分県・大分市 は オオイタ）
      if (surf === '大分' && n1 && (n1.pos === '動詞' || n1.pos === '形容詞' || n1.pos === '副詞' || (n1.pos_detail_1 === 'サ変接続' && tokens[i + 2] && /^(し|す|さ|せ|して|した)/.test(tokens[i + 2].surface_form)) || /^(前|後|遅れ|違|良く|よく|悪く|楽|上手|慣れ|疲れ|暖か|寒く|古|昔|遠|長)/.test(n1.surface_form)) && !/^(県|市|駅|空港|大学|港|県立|市立|銀行|放送|合同|川|郡|平野|自動車道|道|線|トリニータ)/.test(n1.surface_form)) return R('ダイブ', 'オオイタ', { brk: true });
      // 「金の如く」「かくの如き」「述ぶるが如く」：助動詞の ごとし は前に続ける（点字データ ノゴトク 89：5、ノゴトキ 19：0、ガゴトク 6：0）
      if (/^(如く|如き|如し|如|ごとく|ごとき|ごとし)$/.test(surf) && p1 && /^(の|が)$/.test(p1.surface_form)) return R(/如$/.test(surf) ? 'ゴト' : toKatakana(surf.replace(/^如/, 'ごと')), null, { attach: true });
      // 「やり甲斐」「働き甲斐」：動詞の連用形のあとの 甲斐 は ガイ（1語。生き甲斐 イキガイ と同じ）
      if (surf === '甲斐' && p1 && p1.pos === '動詞' && /連用/.test(p1.conjugated_form || '') && /[いきぎしちにびみりえけげせてねべめれ]$/.test(p1.surface_form)) return R('ガイ', 'カイ', { attach: true });
      // 「エチル基」「ヒドロキシ基」：片仮名のすぐあとの 基 は 化学の キ
      if (surf === '基' && p1 && /^[ァ-ヺー]{2,}$/.test(p1.surface_form) && !(n1 && /^[一-鿿]/.test(n1.surface_form) && n1.pos === '名詞' && /^(金|地|盤|本|準|礎|調|軸|幹|点|線)$/.test(n1.surface_form))) return R('キ', 'モト', { attach: true });
      // 「秩序立てて」「系統立てて」：まとまりの語＋立てる は ダテル（筋道立てる）
      if (/^立て/.test(surf) && t.pos === '動詞' && p1 && /^(秩序|系統|順序|筋道|理論|論理|体系|順番|組|目的|項目|段取り)$/.test(p1.surface_form)) return R((t.reading || 'タテ').replace(/^タテ/, 'ダテ'), t.reading, { attach: true });
      // 「フィリピン海」「アラビア海」：片仮名の地名のすぐあとの 海 は カイ（カリブ海 カリブカイ と同じ）
      if (surf === '海' && p1 && /^[ァ-ヺー]{2,}$/.test(p1.surface_form) && (p1.pos_detail_2 === '地域' || p1.word_type === 'UNKNOWN' || p1.pos_detail_1 === '固有名詞') && t.reading === 'ウミ') return R('カイ', 'ウミ', { attach: true });
      // 「ナゴヤドーム前矢田」：片仮名の語のすぐあとの 前 は マエ（駅名・停留所名。辞書は接頭詞の ゼン）
      // 「王さん」「王氏」：中国の姓の 王 は ワン（王様 は オーサマ）
      if (surf === '王' && n1 && /^(さん|君|くん|ちゃん)$/.test(n1.surface_form) && !(p1 && /^[一-鿿々]$/.test(p1.surface_form))) return R('ワン', 'オー');
      // 「纓が断れて」：〜が 断れる は キレル（紐・糸が切れる の古い書き方）
      if (/^断れ/.test(surf) && /^コトワレ/.test(t.reading || '') && p1 && p1.surface_form === 'が' && p2 && /(纓|紐|ひも|糸|綱|縄|鎖|弦|緒|帯|鼻緒|袋|堤|腸|はらわた)$/.test(p2.surface_form)) return R((t.reading || '').replace(/^コトワレ/, 'キレ'), t.reading);
      // 「笛の音」「琴の音」：楽器の 音 は ネ（鐘の音・虫の音・鈴の音 は今の話しことばでは オト が多い。Tatoeba）
      // 「太鼓や笛の音が」：ほかの鳴り物と並べた 笛の音 は オト（青べか物語の点字 タイコヤ フエノ オトガ）
      if (surf === '音' && p1 && p1.surface_form === 'の' && p2 && /^(笛|横笛|篠笛|琴|琵琶|尺八|胡弓|ほら貝|法螺貝|笙|篳篥|鼓|小鼓|大鼓|松風)$/.test(p2.surface_form) && !(n1 && n1.surface_form === 'が' && tokens[i + 2] && /^(鳴|なる|なっ|なり|なら|なれ)/.test(tokens[i + 2].surface_form)) && !(tokens[i - 3] && /^(や|と|、|・)$/.test(tokens[i - 3].surface_form) && tokens[i - 4] && /^(太鼓|鐘|鉦|鈴|三味線|囃子|祭囃子|拍子木|大太鼓|小太鼓|木魚|ラッパ|喇叭|鳴り物|鳴物)$/.test(tokens[i - 4].surface_form))) return R('ネ', 'オト');
      // 「お上りください」：お＋上り＋ください は オアガリ（家に上がる）
      if (surf === '上り' && p1 && p1.surface_form === 'お' && n1 && /^(くださ|下さ|なさ|遊ば)/.test(n1.surface_form)) return R('アガリ', 'ノボリ');
      // 「この節は」：この・その・あの＋節 は セツ（このごろ）
      if (surf === '節' && p1 && /^(この|その|あの|此の|其の)$/.test(p1.surface_form) && n1 && /^(は|も|の|、|に|まで|から)$/.test(n1.surface_form)) return R('セツ', 'フシ');
      // 「おいでの節は」「ご来訪の節は」：〜の折に の 節 は セツ
      if (surf === '節' && p1 && p1.surface_form === 'の' && p2 && /(おいで|お越し|来訪|上京|帰省|立ち寄り|利用|来店|来場|出張|旅行|ご入用|入用|際|折)$/.test(p2.surface_form) && n1 && /^(は|には|に|の|も)$/.test(n1.surface_form)) return R('セツ', 'フシ');
      // 「使を走らせ」：1字の 使 は ツカイ（大使・特使 は シ）
      if (surf === '使' && t.pos_detail_1 === '接尾' && (!p1 || !/^[一-鿿々]/.test(p1.surface_form)) && n1 && /^(を|が|に|の|は|も|と|で)$/.test(n1.surface_form)) return R('ツカイ', 'シ');
      // 「その実、」：その実 は ソノジツ（じつは）
      if (surf === '実' && p1 && p1.surface_form === 'その' && n1 && /^(、|は|を|に)$/.test(n1.surface_form)) return R('ジツ', 'ミ');
      // 「館へ帰らせ」：1字の 館 は ヤカタ
      // （図書館・施設の話の文「障害者サービスを実施している館が」「各館で」の 館 は カン。全視情協の報告書の点字 カンガ 13：0）
      if (surf === '館' && t.pos === '名詞' && t.pos_detail_1 !== '接尾' && (!p1 || !/^[一-鿿々ァ-ヺ]/.test(p1.surface_form)) && n1 && /^(へ|に|を|の|から|で|は|も|が|まで)$/.test(n1.surface_form)) {
        const line = tokens.map(x => x.surface_form).join('');
        if (/図書館|館数|各館|当館|本館|実施館|製作館|博物館|美術館|公民館|資料館|記念館|館長|開館|休館|障害者サービス|サービスを実施|を行って/.test(line)) return R('カン', 'ヤカタ');
        return R('ヤカタ', 'カン');
      }
      // 「こう急いているんですから」：急いて（急ぐ なら 急いで）は セク
      if (surf === '急い' && /^イソイ/.test(t.reading || '') && n1 && n1.surface_form === 'て') return R('セイ', 'イソイ');
      // 「そのまま放ってある」「放っておく」：放っ＋て＋ある・おく は ホーッテ
      if (surf === '放っ' && /^ハナッ/.test(t.reading || '') && n1 && n1.surface_form === 'て' && tokens[i + 2] && /^(ある|あり|あっ|おく|おい|おか|おけ|おこ|置)/.test(tokens[i + 2].surface_form)) return R('ホーッ', 'ハナッ');
      // 「一足さきに」「一足遅れて」：ヒトアシ（1足の靴 は 1ソク）
      if (surf === '一足' && n1 && /^(さき|先|遅れ|おくれ|早く|はやく|早|違い|ちがい|ごと)/.test(n1.surface_form)) return R('ヒトアシ', '1ソク');
      // 「お暇を」：お暇＋を（いたす・申し上げる）は オイトマ
      if (surf === '暇' && p1 && p1.surface_form === 'お' && n1 && n1.surface_form === 'を' && !(tokens[i + 2] && /^(持て|もて|見|みつけ|見つけ|作|つく|もら|貰|くださ|下さ)/.test(tokens[i + 2].surface_form))) return R('イトマ', 'ヒマ');
      // 「異な土産物」：異＋な＋名詞 は イナ（異なる は コトナル）
      if (surf === '異' && t.pos === '名詞' && n1 && n1.surface_form === 'な' && tokens[i + 2] && tokens[i + 2].pos === '名詞') return R('イ', 'コト');
      // 「露のひぬまに」：ひらがなが続く 露の・露が は ツユ（日露・露語 の ロ は国の名）
      if (surf === '露' && t.reading === 'ロ' && n1 && /^(の|が|を|に|と|も|は)$/.test(n1.surface_form) && tokens[i + 2] && /^[ぁ-ゖ]/.test(tokens[i + 2].surface_form) && !(p1 && /^[一-鿿々]/.test(p1.surface_form))) return R('ツユ', 'ロ');
      // 「戦も熄んだ」：1字の 戦 は イクサ
      if (surf === '戦' && t.pos === '名詞' && t.pos_detail_1 === '一般' && (!p1 || !/^[一-鿿々0-9]/.test(p1.surface_form)) && n1 && /^(も|は|が|を|に|の|で)$/.test(n1.surface_form)) return R('イクサ', 'セン');
      // 「それから後は」：それから・これから＋後 は アト
      if (surf === '後' && t.reading === 'ゴ' && p1 && /^(それから|これから|あれから|それより|これより)$/.test(p1.surface_form)) return R('アト', 'ゴ', { brk: true });
      // 「思慮分別」：フンベツ
      if (surf === '分別' && p1 && /^(思慮|無|大人の)$/.test(p1.surface_form)) return R('フンベツ', 'ブンベツ');
      // 「御前は、どう云うものか」「誠太郎、御前は」「御前さんが？」：相手を呼ぶ 御前（お前）は オマエ（漱石『それから』の点字 オマエ 28：ゴゼン 0）。
      // 「天皇の御前に進み」「御前会議」「御前様」は ゴゼン
      if (surf === '御前' && n1 && !(p1 && (/^(の|が|殿|様|大|姫|静|母|父)$/.test(p1.surface_form) || (p1.pos === '名詞' && /^[一-鿿々]+$/.test(p1.surface_form) && !/^(今日|今|又|また)$/.test(p1.surface_form)))) && (/^(は|が|も|を|だって|など|なんか|なんぞ|こそ|達|たち|方|ら|等|や|よ|には|にも|から|まで|より|さん|だ|！|？|」)$/.test(n1.surface_form) || (n1.surface_form === 'の' && !(tokens[i + 2] && /^(前|御|命|御前|仰せ|お召し|音楽|管弦|宴|遊び|席|言いつけ|言い付け|沙汰|試合|会議|使|お使|儀|取り|お取り|お引き|お許し|お声|お言葉|おそば|お側|ご|お成り)/.test(tokens.slice(i + 2, i + 4).map(x => x.surface_form).join(''))))) && !(n1.surface_form === 'は' && tokens[i + 2] && /^(ご|御)/.test(tokens[i + 2].surface_form))) return R('オマエ', 'ゴゼン');
      if (surf === '月' && p1 && p1.isNumber && n1 && n1.surface_form === 'を') {
        const pn = +(String(p1._kana || p1.surface_form).replace(/[^0-9]/g, '') || 0), nn = tokens[i + 2] ? tokens[i + 2].surface_form : '';
        if (pn > 12 || /^(経過|超|経|過ぎ|過|要|限度|目途|めど|単位|上限|下回|上回|待|延長|短縮|猶予)/.test(nn)) return R('ゲツ', 'ガツ');
      }
      // 「10月頃に」：数のあとの 月頃（辞書は ツキゴロ の1語）は ガツゴロ
      if (surf === '月頃' && p1 && p1.isNumber) return R('ガツゴロ', 'ツキゴロ');
      // 「段ボール･紙パック」：記号のあとの 紙（辞書は接尾語の シ）は カミ
      if (surf === '紙' && t.pos_detail_1 === '接尾' && p1 && p1.pos === '記号') return R('カミ', 'シ');
      // 「第１木午前10：00」「第４水午後」：第＋数 のあとの曜日の1字は曜日の読み（広報なごや区版の点字 ダイ1 モク、ダイ4 スイ）
      if (/^[月火水木金土日]$/.test(surf) && p1 && (p1.isNumber || p1.pos_detail_1 === '数') && p2 && p2.surface_form === '第' && n1 && (/^(午前|午後)$/.test(n1.surface_form) || (surf !== '日' && (/^(曜|曜日|・|、|～|〜|[\s　]+|[0-9０-９]+)$/.test(n1.surface_form) || n1.isNumber)))) { t._wkDai = true; return R(WEEKDAY[surf], null, { brk: true }); }
      // 「大量の雨水が下水管に」「雨水ます」「雨水タンク」：下水・排水の話の 雨水 は ウスイ（広報なごや区版の点字）
      // 「震度５強」「震度６弱」：キョー・ジャク
      // （数のあとは区切る：点字データ 6 ジャク 10：0、5 キョー 3：5キョー 5）
      if (/^[強弱]$/.test(surf) && p1 && (p1.isNumber || p1.pos_detail_1 === '数') && p2 && p2.surface_form === '震度') return R(surf === '強' ? 'キョー' : 'ジャク', t.reading || surf, { brk: true });
      // 「春日１・２丁目」「春日町」：数・丁目・町 が続く 春日 は地名 カスガ（文京区の点字）
      if (surf === '春日' && n1 && (n1.isNumber || n1.pos_detail_1 === '数' || /^(丁目|町|駅|通り|通|井|部|局|台|山|野|大社|神社|小学校|中学校|公園)/.test(n1.surface_form))) return R('カスガ', 'シュンジツ');
      // 「浴槽への入水」「プールへの入水」：水に入る 入水 は ニュースイ（文京区の点字。身投げ の ジュスイ は小説など）
      if (surf === '入水' && /(浴槽|浴室|風呂|湯船|プール|水中|入浴|水泳|水槽)/.test(tokens.slice(Math.max(0, i - 6), i + 4).map(x => x.surface_form).join(''))) return R('ニュースイ', 'ジュスイ');
      // 「ビニール等の管を通して」：の のあとの1字の 管 に助詞が続くものは クダ（文京区の点字）
      if (surf === '管' && t.pos === '名詞' && p1 && p1.surface_form === 'の' && n1 && /^(を|が|に|で|は|も|の|から|へ)$/.test(n1.surface_form)) return R('クダ', 'カン');
      // 「500円増」：金額のあとの 増 は マシ（点字データ エンマシ 13：エンゾー 0）
      if (surf === '増' && p1 && /^(円|割)$/.test(p1.surface_form) && p2 && (p2.isNumber || p2.pos_detail_1 === '数') && !(n1 && /^(加|額|税|収|量|員|設|築|便|刷|資)/.test(n1.surface_form))) return R('マシ', 'ゾー', { attach: true });
      // 「ストーリーテリング声だけで」：カタカナの語のあとの 声 は区切って コエ（歌声・鳴き声 のような1語にしない。広報なごや区版の点字）
      if (surf === '声' && t.pos_detail_1 === '接尾' && p1 && /^[ァ-ヺー]{4,}$/.test(p1.surface_form)) return R('コエ', t.reading || 'ゴエ', { brk: true });
      // 「解き明かされない真理…」：人の名前でない 真理 は シンリ（さん・ちゃん が続くもの、名字のあとは名前の マリ）
      if (surf === '真理' && /^マリ$/.test(t.reading || '') && !(n1 && /^(さん|ちゃん|様|さま|子|氏|君|くん)$/.test(n1.surface_form)) && !(p1 && p1.pos_detail_2 === '人名') && (!n1 || /^(…|。|、|が|は|の|に|も|と|へ|を|で|だ|です|である|！|？)/.test(n1.surface_form)) && p1 && /^(動詞|助動詞|形容詞|助詞)$/.test(p1.pos)) return R('シンリ', 'マリ');
      // 「大宝エリア」「大宝東小学校」：栗東市の地区の 大宝 は ダイホー（広報りっとうの点字。大宝律令 は タイホー）
      if (surf === '大宝' && n1 && /^(エリア|学区|小学校|東|西|地区|公民館|コミュニティ|まちづくり|自治会|学童|保育園|幼稚園|小)/.test(n1.surface_form)) return R('ダイホー', 'タイホー');
      // 「６回/日」：/ のあとの 日 は ニチ（1日あたり）
      if (surf === '日' && p1 && /^[\/／]$/.test(p1.surface_form)) return R('ニチ', t.reading || 'ヒ');
      // 「この版では」「新しい版」：本の 版 は ハン（点字の手本 コノ ハンデワ。1字の 版 を辞書は バン と読む）
      if (surf === '版' && t.pos === '名詞' && t.reading === 'バン' && p1 && /^(この|その|あの|どの|同じ)$/.test(p1.surface_form)) return R('ハン', 'バン'); // 改訂版 カイテイバン（日本点字委員会）
      // 「倉庫代わりに利用」「名刺代わりに」：名詞のすぐあとの 代わり（〜の代わりとして）は連濁して続ける（ソーコガワリ。親代わり オヤガワリ と同じ。日本盲人会連合の点字）
      if (/^(代わり|代り|替わり|替り)$/.test(surf) && t.pos === '名詞' && p1 && p1.pos === '名詞' && !/^(数|代名詞|接尾)$/.test(p1.pos_detail_1) && !p1.isNumber && /^[一-鿿々ァ-ヺー]+$/.test(p1.surface_form) && n1 && /^(に|の|と|として|で)$/.test(n1.surface_form)) return R('ガワリ', 'カワリ', { attach: true });
      // 「不安を感じ声を出す」：目的語（を・が・に）のある動詞の連用形のあとの 声 は、複合語（叫び声）でなく 声（コエ。区切る）
      if (surf === '声' && t.pos_detail_1 === '接尾' && p1 && p1.pos === '動詞' && p2 && /^(を|が|に)$/.test(p2.surface_form) && !/^(叫び|呼び|話し|笑い|泣き|歌い|鳴き|囁き|呟き|怒鳴り|掛け|唸り|喚き|うめき|呻き|ささやき|つぶやき)$/.test(p1.surface_form)) return R('コエ', 'ゴエ', { brk: true });
      // 「生物はお早めにお召し上がりください」：食べ物の話の 生物 は ナマモノ（セイブツ でない）
      if (surf === '生物' && t.pos === '名詞' && /(食べ|召し上が|冷蔵|冷凍|傷み|腐|持ち帰|土産|賞味|消費期限|お早めに|早めに|鮮度|刺身|魚介)/.test(tokens.slice(Math.max(0, i - 6), i + 10).map(x => x.surface_form).join(''))) return R('ナマモノ', 'セイブツ');
      // 「酒の勢で」「代助の考も」：昔の書き方の1字の 勢・考 は イキオイ・カンガエ（点字データ イキオイデ 273。ゼイデ は 税で）
      if (/^(勢|考)$/.test(surf) && t.pos === '名詞' && t.pos_detail_1 !== '接尾' && n1 && /^(で|が|に|を|は|も|の|と|から|まで|だ|です|では|には|でも)$/.test(n1.surface_form) &&
        (!p1 || p1.pos === '記号' || /^(の|この|その|あの|どの|同じ|ある|いい|よい|悪い|妙な|変な)$/.test(p1.surface_form) || p1.pos === '連体詞')) return surf === '勢' ? R('イキオイ', 'ゼイ') : R('カンガエ', 'コー');
      // 「下飯田町字池上」：町・村のあとの 字 は アザ（あとの地名と区切る。広報なごや アザ イケガミ）
      if (surf === '字' && t.pos === '名詞' && p1 && (/[町村]$/.test(p1.surface_form) || p1.surface_form === '大字') && n1 && /^[一-鿿]/.test(n1.surface_form) && !/^(数|幕|体|画|形|面|義|句|典|母|音|間|下|目|余|以|程|通|幅|順|列|型)/.test(n1.surface_form)) return { surface: '字', kana: 'アザ', options: ['アザ', 'ジ'], brk: true, brkNext: true };
      // 「開催時間は日により異なる」：日＋により・によって・ごとに は ヒ（ニチ でない）
      if (surf === '日' && t.pos === '名詞' && t.pos_detail_1 !== '接尾' && !(p1 && (p1.isNumber || p1.pos_detail_1 === '数' || (p1.pos === '名詞' && p1.pos_detail_1 !== '副詞可能'))) && n1 && /^(により|によって|ごとに|ごと|に)$/.test(n1.surface_form) && (n1.surface_form !== 'に' || (tokens[i + 2] && /^(より|よっ|よる)/.test(tokens[i + 2].surface_form)))) return R('ヒ', 'ニチ');
      // 「申告次の方は」：接尾の 次（ジ）のあとに の＋方・とおり・ような などが続くときは ツギ（見出しの語のあと）
      if (surf === '次' && t.pos_detail_1 === '接尾' && n1 && n1.surface_form === 'の' && tokens[i + 2] && /^(方|かた|とおり|通り|ような|ように|事項|もの|場合|日|人|者)/.test(tokens[i + 2].surface_form)) return R('ツギ', 'ジ', { brk: true });
      // 「夜は明けたけれども」「夜が明ける」：明ける の前の 夜 は ヨ（国立国会図書館の点字 ヨワ アケタ）
      if (surf === '夜' && n1 && /^(は|が|も)$/.test(n1.surface_form) && tokens[i + 2] && /^(明け|あけ)/.test(tokens[i + 2].surface_form)) return R('ヨ', 'ヨル');
      // 「暫くする中に」「歩く中に」：動詞の終止形のすぐあとの 中に は ウチニ（〜しているうちに。国立国会図書館の点字）
      if (surf === '中' && t.pos === '名詞' && t.pos_detail_1 === '非自立' && p1 && p1.pos === '動詞' && p1.conjugated_form === '基本形' && n1 && n1.surface_form === 'に') return R('ウチ', 'ナカ', { brk: true });
      // 「「へ。」：かぎの初めのひとつだけの へ は感動詞の ヘ（助詞の エ ではない）
      // （「ワ」「エ」のように かぎの中に へ だけのもの（助詞の名前）は エ のまま）
      if (surf === 'へ' && t.pos === '助詞' && p1 && /^[「『（(]$/.test(p1.surface_form) && n1 && /^[。、！？…]/.test(n1.surface_form)) return R('ヘ', 'エ');
      // 「大に論じている」「大に喜ぶ」：大＋に＋動詞 は オオイニ（大いに。小から大に・最大に は除く）
      if (surf === '大' && t.pos === '名詞' && n1 && n1.surface_form === 'に' && tokens[i + 2] && (tokens[i + 2].pos === '動詞' || tokens[i + 2].pos_detail_1 === 'サ変接続') && !(p1 && (/^(から|より|小|中|最|拡|巨|強|重|過|増)$/.test(p1.surface_form) || (p1.pos === '名詞' && !/^(副詞可能)$/.test(p1.pos_detail_1)) || p1.isNumber))) return R('オオイ', 'ダイ'); // 「一口大にちぎる」「実物大に」は ダイ
      // 「名で通っていた」：名・名前・通称 のあとの 通って は トオッテ（知られている）
      if (/^通っ$/.test(surf) && t.pos === '動詞' && p1 && p1.surface_form === 'で' && p2 && /^(名|名前|通称|あだ名|仇名|渾名|異名|愛称)$/.test(p2.surface_form)) return R('トオッ', 'カヨッ');
      // 「家中の異分子」「家中から選ばれた」：武家の話（藩・家臣・重臣・殿 など）の 家中 は カチュー（家の中じゅう は イエジュー）
      if (surf === '家中' && /(藩|家臣|重臣|殿|城|御用|奉公|家老|主君|侍|武士|浪人|老臣|大名|主家|御家|お家)/.test(tokens.slice(Math.max(0, i - 15), i + 15).map(x => x.surface_form).join(''))) return R('カチュー', 'イエジュー');
      // （助詞が続く「雨水が下水管に流れ込む」は アマミズ：点字データ アマミズガ 41・ウスイガ 7）
      if (surf === '雨水' && /^(ます|桝|枡|管|タンク|貯留|浸透|排水|処理|幹線|ポンプ|流出|利用|対策)/.test(n1 ? n1.surface_form : '')) return R('ウスイ', 'アマミズ');
      // 「汚水と雨水を別々の管で流す分流式」「雨水は雨水管を経由して」：汚水 と並べた下水道のことば・雨水管 のある文の 雨水 も ウスイ（つくば市の広報の点字）
      if (surf === '雨水' && /(汚水|分流式|合流式|雨水管|下水道)/.test(tokens.slice(Math.max(0, i - 6), i + 8).map(x => x.surface_form).join(''))) return R('ウスイ', 'アマミズ');
      // 「（全5回）木午前10：00」「月・木午後」：曜日の1字のあとが 午前・午後 なら曜日の読み（広報なごや区版の点字 モク ゴゼン）
      if (/^[月火水木金土日]$/.test(surf) && n1 && /^(午前|午後)$/.test(n1.surface_form) && (!p1 || p1.pos === '記号' || /^[\s　]+$/.test(p1.surface_form) || /^[・、）)]$/.test(p1.surface_form))) { t._wkDai = true; return R(WEEKDAY[surf], null, { brk: true }); }
      // 「普段は入れないところ」「同伴で入れるトイレ」：を のない文で、場所を言う語の前の 入れる・入れない は 入る の可能（ハイレル。広報なごやの点字）
      if (t.pos === '動詞' && t.basic_form === '入れる' && /^入れ/.test(surf)) {
        let k = i + 1; if (tokens[k] && /^(ない|ず|ぬ|ません|ませ)$/.test(tokens[k].surface_form)) k++; if (tokens[k] && tokens[k].surface_form === 'ん') k++;
        const nx = tokens[k];
        const clause = []; for (let j = i - 1; j >= 0 && j >= i - 10; j--) { const sf = tokens[j].surface_form; if (/^[、。,，「」『』（）()！？!?]$/.test(sf)) break; clause.push(sf); }
        // （「普段はなかなか入れない議場や部屋に入り」：議場・本会議場・ホール なども場所。名古屋市会の点字 ハイレナイ ギジョー）
        if (nx && /^(ところ|所|場所|エリア|部屋|トイレ|施設|建物|区域|店|お店|空間|ゾーン|スペース|範囲|部分|議場|本会議場|委員会室|ホール|会場|場内|館内|院内|構内|庁舎|舞台|裏側|舞台裏|バックヤード|敷地)$/.test(nx.surface_form) && !clause.includes('を') && clause.some(x => /^(は|で|も|でも|なら|には|へ|まで|なかなか)$/.test(x))) return R((t.reading && t.reading !== '*' ? t.reading : toKatakana(surf.replace(/^入/, 'い'))).replace(/^イレ/, 'ハイレ'), t.reading);
      }
      // 「金千早コミュニティセンター」「木上野小学校」：行の頭の曜日の1字のすぐあとに施設の名が続く表（広報なごや区版の点字 キン チハヤ コミュニティ センター）
      // 「火親子ふれあい体操教室」「水いきいき元気アップ教室」「金ボッチャ広場Ⅲ」：曜日の欄のある表（曜日 教室名 時間 …）で、前の行の金額などに続く曜日の1字（広報なごや中区版の点字 カ オヤコ・スイ イキイキ・キン ボッチャ）
      if (/^[月火水木金土日]$/.test(surf) && (!p1 || /^[\s　]+$/.test(p1.surface_form) || /^[・、）)]$/.test(p1.surface_form) || /^(円|人|名|組|歳)$/.test(p1.surface_form)) && n1 && /^(名詞|副詞|接頭詞|形容詞)$/.test(n1.pos) && n1.pos_detail_1 !== '接尾' && !(surf === '月' && n1 && (n1.isNumber || n1.pos_detail_1 === '数'))) { // 数のあとの 8月 は日付 // 「日視センター」の 視 のような接尾の字が続くものは除く
        let w = ''; for (let k = i + 1; k < tokens.length && k < i + 9; k++) { const sf = tokens[k].surface_form; if (/^[\s　、。（(）)]/.test(sf) || tokens[k].pos === '助詞') break; w += sf; }
        if (((/(センター|コミセン|会館|公民館|集会所|小学校|中学校|学校|図書館|公園|ホール|プラザ|児童館|ふれあい館|福祉会館|支所|出張所|体育館|スポーツセンター)$/.test(w) && !/^[ぁ-ゖ]/.test(n1.surface_form)) ||
          /^[^ぁ-ゖ]*(?:[ぁ-ゖ]+[^ぁ-ゖ]*)?(?:教室|広場|ひろば|体操|サロン|講座|クラブ)/.test(w)) && w.length >= 4) { t._wkDai = true; return R(WEEKDAY[surf], null, { brk: true }); }
      }
      // 「杯には拘りがある」：数のあとでない1字の 杯 に助詞が続くときは サカズキ（ITA コーパス。3杯・乾杯 は そのまま）
      // （名詞のあとの 杯 は賞杯：天皇杯・皇后杯・知事杯 ハイ。滋賀県の広報の点字 コーゴーハイヲ）
      if (surf === '杯' && t.pos === '名詞' && !(p1 && (p1.isNumber || p1.pos_detail_1 === '数' || p1.pos === '名詞' || /^(何|数|乾|祝|賜|天皇|優勝)$/.test(p1.surface_form))) && n1 && /^(は|には|に|を|が|も|で|と|の)$/.test(n1.surface_form)) return R('サカズキ', 'ハイ');
      // 「チューリップ畑」「トマト畑」：カタカナの名詞のあとの 畑 は バタケ（続けて書く）
      if (surf === '畑' && t.pos === '名詞' && p1 && /^[ァ-ヺー]{2,}$/.test(p1.surface_form) && p1.pos === '名詞') return R('バタケ', 'ハタケ', { attach: true });
      // 「細長い頸を包む」：1字で助詞が続く 頸 は クビ（子宮頸がん・頸椎 は ケイ）
      if (/^[頸頚]$/.test(surf) && !(n1 && /^[一-鿿々]/.test(n1.surface_form)) && !(p1 && /^[一-鿿々]+$/.test(p1.surface_form) && !/^[手足]$/.test(p1.surface_form))) return R('クビ', 'ケイ');
      // 「ました故」：用言のあとの 故（辞書は接頭詞の コ）は ユエ（〜のため）
      if (surf === '故' && t.pos === '接頭詞' && p1 && /^(助動詞|動詞|形容詞)$/.test(p1.pos) && !(n1 && (n1.pos_detail_2 === '人名' || n1.pos_detail_1 === '固有名詞'))) return R('ユエ', 'コ', { brk: true }); // 「なった故長谷川さん」の 故 は コ（亡くなった人）
      // 「はり紙」「ふところ紙」：ひらがなの語のあとの接尾語の 紙 は ガミ（張り紙 ハリガミ。辞書は シ）
      if (surf === '紙' && t.pos_detail_1 === '接尾' && p1 && /^[ぁ-ゖ]{2,}$/.test(p1.surface_form) && p1.pos === '名詞') return R('ガミ', 'シ', { attach: true });
      if (surf === '額' && t.pos_detail_1 !== '接尾' && n1 && /^(に|を|の|から|が)$/.test(n1.surface_form) && /^(包帯|汗|手|しわ|皺|傷|当て|あて|キス|冷や汗|ぶつけ|こぶ|絆創膏|ばんそうこう|垂|にじ|滲|髪|前髪|触|押し付け|押しつけ)/.test(n2s) && !(p1 && /^(金|総|差|全|定|同|半|多|少|巨|高|低)$/.test(p1.surface_form))) return R('ヒタイ', 'ガク');
      // 「たまねぎ味」「バニラ味」：かなの名前のあとの 味 は アジ（人間味・うま味 は ミ）
      if (surf === '味' && t.pos_detail_1 === '接尾' && p1 && p1.pos === '名詞' && p1.pos_detail_1 !== '形容動詞語幹' && /^([ぁ-ゖ]{3,}|[ァ-ヺー]{2,})$/.test(p1.surface_form) && !/^(ありがた|おもしろ|あたたか|やわらか|まろやか)$/.test(p1.surface_form)) return R('アジ', 'ミ', { attach: true });
      // 「５つ星ホテル」：数＋つ のあとの 星 は ボシ（続ける）
      if (surf === '星' && p1 && (/^([0-9０-９]+|[一二三四五六七八九])つ$/.test(p1.surface_form) || (p1.surface_form === 'つ' && p2 && (p2.isNumber || p2.pos_detail_1 === '数')))) return R('ボシ', 'ホシ', { attach: true });
      // 「大変好きです」「なんでも好き」：程度のことばのあとの 好き は区切る（スキ。映画好き エイガズキ は続ける）
      if (surf === '好き' && p1 && /^(なんでも|何でも|一番|大変|本当|とても|すごく|超|大好き|両方|どちらも|どっちも|全部|みんな)$/.test(p1.surface_form)) return R('スキ', 'ズキ', { brk: true });
      // 「１日中」：1日 のあとの 日中 は ニチジュー（ニッチュー は昼のあいだ）
      if (surf === '日中' && p1 && /^[1１一]$/.test(p1.surface_form)) return R('ニチジュー', 'ニッチュー', { attach: true });
      // 「今日は。」：あいさつの 今日は は コンニチワ
      if (surf === '今日' && n1 && n1.surface_form === 'は' && (!tokens[i + 2] || /^[。！!]$/.test(n2s)) && (!p1 || /^[。！？!?「『　 ]$/.test(p1.surface_form))) return R('コンニチ', 'キョー');
      // 「ウェブサイトか問でご確認ください」：記事の印の 問 は トイアワセ（広報なごやの点字 17 か所）
      if (surf === '問' && n1 && /^(で|に|へ|の)$/.test(n1.surface_form) && p1 && /^(か|や|・|、)$/.test(p1.surface_form)) return R('トイアワセ', 'トイ');
      // 足跡を残す・足跡をたどる（業績）は ソクセキ（点字データ 7 か所）。雪の上の足跡は アシアト
      // 「ヘレン・ケラーの足跡を伝える」：人の名前の のあとの 足跡 も ソクセキ（名古屋市会だよりの点字）
      if (surf === '足跡' && p1 && p1.surface_form === 'の' && p2 && (p2.pos_detail_2 === '人名' || p2.nameWord || /^(氏|同氏|彼|彼女|先生|博士|偉人|先人|先達|先輩|故人|祖先|先祖|ブライユ)$/.test(p2.surface_form) || (/^[ァ-ヺー]{2,}$/.test(p2.surface_form) && tokens[i - 3] && tokens[i - 3].surface_form === '・')) && n1 && /^(を|が|は|に|と|も|の)$/.test(n1.surface_form)) return R('ソクセキ', 'アシアト'); // 「同氏の足跡を紹介」「彼の足跡の一端」（広報なごや・千葉県文書館の点字 ソクセキ）
      if (surf === '足跡' && n1 && /^(を|が)$/.test(n1.surface_form) && n2 && /^(残|遺|たど|辿|振り返|ふりかえ)/.test(n2s) && /(界|分野|歴史|史上|業績|多くの|大きな|偉大な|輝かしい|数々の|先人|功績|生涯|人生|発展)/.test(tokens.slice(Math.max(0, i - 6), i).map(x => x.surface_form).join('')) && !/(雪|砂|泥|地面|床|浜|廊下|畳|庭|動物|獣|鹿|熊|犬|猫|鳥|靴|井戸)/.test(tokens.slice(Math.max(0, i - 15), i).map(x => x.surface_form).join(''))) return R('ソクセキ', 'アシアト');
      // 「瀬戸線が通っており」：線路・道が 通る は トオル（点字データ）
      if (/^通っ$/.test(surf) && t.pos === '動詞' && p1 && p1.surface_form === 'が' && p2 && /(線|道|道路|鉄道|バス|電車|列車|街道|国道|川|トンネル|管|パイプ)$/.test(p2.surface_form)) return R('トオッ', 'カヨッ');
      // 「中身が空である」「缶を空にする」：入れ物の 空 は カラ（広報の点字 4 か所）
      if (surf === '空' && t.pos === '名詞' && n1 && /^(で|だ|です|に|の|な|っぽ|っぽい)$/.test(n1.surface_form) && /(中身|容器|缶|かん|箱|瓶|びん|ボトル|ペットボトル|袋|タンク|財布|ケース|カップ|グラス|コップ|皿|お腹|おなか|胃|中)(が|を|は|も)?$/.test(tokens.slice(Math.max(0, i - 3), i).map(x => x.surface_form).join(''))) return R('カラ', 'ソラ');
      // 「朱色の印が押捺された」：はんこの 印 は イン（千葉県文書館の点字 3 か所）
      if (surf === '印' && t.pos === '名詞' && n1 && /^(が|を|は|も)$/.test(n1.surface_form) && /^(押|捺|おさ|お)/.test(n2s)) return R('イン', 'シルシ');
      // 代数の「環R」「K[x]は環である」「環のイデアル」は カン（下の ワ より先に見る）
      if (surf === '環' && ((n1 && /^[A-ZＡ-Ｚℤℚℝℂ]/.test(n1.surface_form) && n1.surface_form.length <= 2) ||
        (/^(?:で|に|と|の|を|が|は|も)$/.test(n1 ? n1.surface_form : '') && /(?:多項式|イデアル|可換|単位元|零因子|剰余|部分環|整域|群|体|加群|\]|^式)/.test(tokens.slice(Math.max(0, i - 12), i + 12).map(x => x.surface_form).join(''))))) return R('カン', t.reading);
      // 「水の環」「支援の環」「人の環」：1字の 環 は ワ（点字データ ミズノ ワ 8・シエンノ ワ 14。辞書の タマキ は人の名前）
      if (surf === '環' && t.pos === '名詞' && !(n1 && /^(さん|ちゃん|くん|君|様|さま|氏)$/.test(n1.surface_form)) && !(p1 && p1.pos_detail_2 === '人名')) return R('ワ', 'タマキ');
      // 「感染した人の便や吐物」：大便の 便 は ベン（広報の点字 6 か所）。郵便・便利・定期便 は別の語
      if (surf === '便' && t.pos === '名詞' && /^(や|に|を|が|の|は|から|中)$/.test(n1 ? n1.surface_form : '') && /(吐物|嘔吐|おう吐|下痢|ノロ|ウイルス|感染|おむつ|オムツ|排便|検便|血便|トイレ)/.test(tokens.slice(Math.max(0, i - 8), i + 6).map(x => x.surface_form).join(''))) return R('ベン', 'ビン');
      // 「10％引き」：％ のあとは区切るので 引き は ヒキ（点字データ：％ ヒキ 9・％ ビキ 0）
      if (/^引き?$/.test(surf) && p1 && /^[%％]$/.test(p1.surface_form)) return R(surf === '引' ? 'ヒキ' : 'ヒキ', 'ビキ');
      // 利率の「年7.3％」「年「7.3％」」は ネン（国税庁の点字）
      if (surf === '年' && t.pos === '名詞' && n1 && (n1.isNumber || /^[「（(]$/.test(n1.surface_form)) && /^[「（(]?[0-9０-９.．]+[％%]/.test(tokens.slice(i + 1, i + 6).map(x => x.surface_form).join(''))) return R('ネン', 'トシ');
      // 図形の名前の前の 辺・角（辺BC・角A）は ヘン・カク（数学の点字書：ヘン BC、カク A）
      if ((surf === '辺' || surf === '角') && n1 && /^[A-ZＡ-Ｚ]/.test(n1.surface_form)) return R(surf === '辺' ? 'ヘン' : 'カク', t.reading);
      // 「3x cmの辺」「ABの辺」：長さの単位・文字・数の のあとの 辺 は ヘン（アタリ ではない）
      if (surf === '辺' && /^アタリ/.test(t.reading || '') && p1 && p1.surface_form === 'の' && p2 && (/^(?:cm|mm|m|km|ｃｍ|ｍ|ｍｍ|センチ|メートル)$/.test(p2.surface_form) || /^[A-Za-z]{1,3}$/.test(p2.surface_form) || p2.isNumber)) return R('ヘン', 'アタリ');
      // 代数の「体K」「環R」：大文字の名前が続く 体・環 は タイ・カン（カラダ・ワ ではない）。「K[x]は環である」「環のイデアル」も カン
      if (surf === '体' && n1 && /^[A-ZＡ-Ｚℚℝℂ]/.test(n1.surface_form) && n1.surface_form.length <= 2) return R('タイ', t.reading);
      // 集合・群などの「元」（要素）：「Z[x]の元」「集合Aの元」「群の元」は ゲン（モト ではない）
      if (surf === '元' && p1 && p1.surface_form === 'の' && p2 && (/^(?:集合|部分集合|群|環|体|空間|線形空間|ベクトル空間|加群|式)$/.test(p2.surface_form) || /^[A-ZＡ-Ｚ]$/.test(p2.surface_form)) && !(n1 && /^(?:に|へ)$/.test(n1.surface_form) && /^(?:戻|帰|返)/.test(n2s))) return R('ゲン', 'モト');
      // 「空でない集合」「空集合」「Xは空である」：集合の 空 は クー
      if (surf === '空' && t.pos === '名詞' && ((n1 && /^(?:でな|であ|集合)/.test(tokens.slice(i + 1, i + 4).map(x => x.surface_form).join('')) && /集合|写像|列|関数|部分/.test(tokens.slice(i, i + 6).map(x => x.surface_form).join('') + tokens.slice(Math.max(0, i - 6), i).map(x => x.surface_form).join(''))))) return R('クー', t.reading);
      // 論理の「偽」：命題・真 の話の 偽 は ギ（ニセ ではない）。「真偽」は辞書のまま
      if (surf === '偽' && t.pos === '名詞' && /命題|真理|論理|真か|真で|真と|真に|条件|否定|対偶|逆|裏/.test(tokens.slice(Math.max(0, i - 10), i + 6).filter((x, k) => x !== t).map(x => x.surface_form).join(''))) return R('ギ', 'ニセ');
      // 「表か裏を出す」「裏か表か」：裏と並ぶ 表 は オモテ（コインの問題）
      if (surf === '表' && t.pos === '名詞' && ((n1 && /^(?:か|と|や|が)$/.test(n1.surface_form) && n2 && n2.surface_form === '裏') || (p1 && /^(?:か|と|や)$/.test(p1.surface_form) && p2 && p2.surface_form === '裏'))) return R('オモテ', 'ヒョー');
      // 中点：線分や辺のまん中の点（線分ABの中点・中点をMとする・中点連結定理）は チューテン（数学の点字書：センブン AC ノ チューテン など 53）。
      // 句読点の「・」の名前は ナカテン（点字データ 206）
      if (surf === '中点' && t.pos === '名詞') {
        const pv = tokens.slice(Math.max(0, i - 3), i).map(x => x.surface_form).join(''), nx = tokens.slice(i + 1, i + 4).map(x => x.surface_form).join('');
        if (/(?:[A-Za-zＡ-Ｚａ-ｚ]|辺|線分|弦|対角線|斜辺|底辺|両端|2点|二点|その)の?$/.test(pv) && /の$|その$/.test(pv) || /^(?:を|は|が|と)[ 　]*[A-Za-zＡ-Ｚ]/.test(nx) || /^連結/.test(nx)) return R('チューテン', 'ナカテン');
        // 区分求積・数値積分の「左、右、中点の和」「中点則」「中点の座標」も チューテン
        if (/(?:左|右|端点|左端|右端)[、，・ 　]*$/.test(pv) || /^(?:の(?:和|座標|値)|則|法|近似|公式|を(?:求め|通)|での値)/.test(nx)) return R('チューテン', 'ナカテン');
      }
      // 文の頭の接続詞「でなければ」「でないと」：デ ナケレバ、デ ナイト（点訳の間違い一覧）。「学者でなければ」の で は前の語に続ける
      if (t.pos === '接続詞' && /^(でなければ|でないと|でなけりゃ|でなきゃ)$/.test(surf)) return R('デ ' + toKatakana(surf.slice(1)).replace(/ケレ/, 'ケレ'), toKatakana(surf));
      // 今日 コンニチ：今日において・今日に至る・今日なお・今日的・今日では・今日まで（〜までに は除く）・〜ている今日・今日の社会
      // （点字の手本 コンニチマデ 17、コンニチニ（オイテ）13、コンニチノ 11 など。「今日は帰る」の キョー はそのまま）
      if (surf === '今日' && t.pos === '名詞') {
        const nx = tokens.slice(i + 1, i + 5).map(x => x.surface_form).join(''), pv = tokens.slice(Math.max(0, i - 3), i).map(x => x.surface_form).join('');
        // （小説の文書の 続く今日の失敗 は キョー：山本周五郎『赤ひげ診療譚』の点字。今日まで は小説でも コンニチマデ が多い：夏目漱石『それから』25か所）
        const lit = litDoc();
        if (/^(において|に於て|に於いて|における|に於ける|に至|にいた|なお|もなお|尚|も尚|的|では|まで(?!に|営業|有効|受付|受け付け|締|限定|セール|開催|休|の期限|が期限))/.test(nx) ||
          (!lit && p1 && (p1.pos === '動詞' || p1.pos === '助動詞') && !p1.fromRengo && /^(、|，|,|の|に|では|で|も)/.test(nx)) ||
          /^の(社会|日本|世界|成功|状況|時代|課題|問題|姿|よう|様|如|ごと|発展|繁栄|地位|情勢|点字|医学|科学|技術|文明|文化|教育|福祉|経済|政治|我|わが|私たち|われわれ|状態|事態|隆盛|点訳|盲|視覚障害|障害者|日点|システム|表記|基礎|礎)/.test(nx))
          return R('コンニチ', 'キョー');
      }
      // 「向うから」「向うの山」：か のない 向う に助詞が続けば 向こう（ムコー）。辞書は動詞 ムカウ にすることがある
      if (surf === '向う' && t.pos === '動詞' && n1 && /^(から|の|へ|に|で|は|も|まで|を|側|岸)$/.test(n1.surface_form)) return R('ムコー', 'ムカウ');
      // 早急：要望・対応・整備など役所や団体の文では サッキュー（日視連・愛盲・厚労省の点字 31：0）。ふだんは ソーキュー（点字データ全体 233：134）
      if (surf === '早急' && t.pos === '名詞') {
        const sen = tokens.slice(Math.max(0, i - 30), i + 30).map(x => x.surface_form).join('');
        if (/要望|要請|対応|対策|整備|実施|措置|検討|改善|求め|図る|図ら|取り組|取組|解決|確立|制度|政府|行政|自治体|事業|是正|充実|推進|設置|策定|導入|見直|支援|強化|周知|徹底/.test(sen)) return R('サッキュー', 'ソーキュー');
      }
      // 一番：「もっとも」の意味（一番大きい・一番上）は イチバン。順番の 一番（一番の理由・一番になった・一番が）は 数字で 1バン（点訳ナビゲーター、点字データ 1バンノ 218：83）
      if (surf === '一番' && t.pos === '名詞' && n1 && /^(の|に|が|は|を|だ|だっ|です|でし|で|と|も|目|から|まで)$/.test(n1.surface_form) && !(n1.surface_form === 'に' && tokens[i + 2] && tokens[i + 2].pos === '形容詞')) return R('1バン', 'イチバン');
      // 翌年：法令や役所の文は ヨクネン（厚労省の点字）、歴史の解説や小説は ヨクトシ（千葉県文書館の点字 313：10、点字データ全体 352：246）
      if (surf === '翌年' && t.pos === '名詞') {
        const sen = tokens.slice(Math.max(0, i - 40), i + 40).map(x => x.surface_form).join('');
        return /第[〇一二三四五六七八九十百千0-9０-９]+条|政令|省令|法律|国会|地方公共団体|都道府県|市町村|大臣|事業主|任命権者|報告|公表|統計|調査|予算|決算|白書|施策|審議会|年度|補助|交付|支給|申請|届出|納付|保険料|所得|課税|手当|年金|保育料|利用料|負担額|月分/.test(sen) ? R('ヨクネン', 'ヨクトシ') : R('ヨクトシ', 'ヨクネン');
      }
      // 「〜増加に付」「〜に付き」：に のあとの 付 は ツキ（千葉県文書館の点字 30：0）
      if (surf === '付' && p1 && p1.surface_form === 'に' && (!n1 || n1.pos === '記号' || /^(き|、|。|[)）」』〕\]］])/.test(n1.surface_form))) return R('ツキ', 'ツケ');
      // 「中消防署」「中区役所」「中土木事務所」：役所・施設の名の前の 中 は 中区 の ナカ（広報なごや点字版 ナカ ショーボーショ）
      if (surf === '中' && t.pos === '接頭詞' && n1 && (/^(消防署|区役所|土木事務所|環境事業所|保健センター|保健所|図書館|警察署|スポーツセンター|生涯学習センター|郵便局|税務署|児童館|福祉会館|老人福祉会館|社会福祉協議会|区社会福祉協議会|区|土木|環境|消防|警察|税務|郵便)$/.test(n1.surface_form) || (/^(保健|生涯|スポーツ|図書|文化|福祉)$/.test(n1.surface_form) && tokens[i + 2] && /^(センター|館|会館|学習|所)/.test(tokens[i + 2].surface_form)))) return R('ナカ', 'チュー', { brk: true });
      // 「北文化小劇場」「北環境事業所」「中文化小劇場」：区の名前の1字（北・南・東・西・港・緑）と施設の名は区切る（キタ ブンカ 41：0、キタ カンキョー 18：0、ナカ ブンカ 28：0）
      const FAC = /^(文化小劇場|文化|環境事業所|環境|土木事務所|土木|保健センター|保健|生涯学習センター|生涯|福祉会館|福祉|社会福祉協議会|社会)/;
      if (/^(北|南|東|西|港|緑|中)$/.test(surf) && n1 && FAC.test(n1.surface_form) &&
        (/(小劇場|事業所|事務所|センター|会館|協議会)$/.test(n1.surface_form) || (tokens[i + 2] && /^(小|劇場|小劇場|事業|事務|センター|学習|会館|福祉|協議会|館)/.test(tokens[i + 2].surface_form))) &&
        !(p1 && p1.pos === '名詞' && p1.pos_detail_1 !== '数' && /[一-鿿々]$/.test(p1.surface_form) && !/^(場所|会場|問|問合|申込|主催)$/.test(p1.surface_form))) {
        tokens[i + 1] = { ...n1, timeSep: true };
        if (surf === '中') return R('ナカ', 'チュー', { brk: true });
      }
      // 「場所中区役所ホール」：見出しの語に続いた 中区役所 の 中 も ナカ（場所中 バショチュー と読まない）
      if (surf === '中' && t.pos === '名詞' && t.pos_detail_1 === '接尾' && n1 && (/^(区役所|区民|区内|区在住|区版|区長|消防署|保健センター|土木事務所|環境事業所|図書館|警察署|スポーツセンター|生涯学習センター)$/.test(n1.surface_form) || (/^(保健|生涯|スポーツ|図書|文化|福祉)$/.test(n1.surface_form) && tokens[i + 2] && /^(センター|館|会館|学習|所)/.test(tokens[i + 2].surface_form)))) { tokens[i + 1] = { ...n1, timeSep: true }; return R('ナカ', 'チュー', { brk: true }); }
      // 「乳房のマッサージ」「乳房のしこり」：相談・ケア・検診の文の 乳房 は ニューボー（広報なごや点字版）
      if (surf === '乳房' && t.pos === '名詞' && /相談|マッサージ|ケア|検診|健診|母乳|授乳|しこり|乳腺|乳がん|乳癌|治療|切除|手術|補整/.test(tokens.slice(Math.max(0, i - 12), i + 12).map(x => x.surface_form).join(''))) return R('ニューボー', 'チブサ');
      // 「御器所通」「鳥居通」：地名のあとの 通（町の通り）は ドオリ と続ける（点字データ ゴキソドオリ 47：18、サクラドオリ 31）
      if (surf === '通' && t.pos === '名詞' && p1 && p1.pos === '名詞' && p1.pos_detail_1 === '固有名詞' && p1.pos_detail_2 !== '人名' && !(n1 && /^[一-鿿々]/.test(n1.surface_form))) return R('ドオリ', 'トオリ', { attach: true });
      // 辞書が1語にした「御器所通」「鳥居通」（地名）も 〜ドオリ と続ける
      if (t.pos_detail_2 === '地域' && /[^大]通$/.test(surf) && /トオリ$/.test(t.reading || '') && !(n1 && /^[一-鿿々]/.test(n1.surface_form))) { const k = longVowel(t.reading.replace(/トオリ$/, 'ドオリ'), (t.pronunciation || t.reading).replace(/ト[ーオ]リ$/, 'ドオリ'), false); return R(k, longVowel(t.reading, t.pronunciation || t.reading, false)); }
      // 住所の「大字」「字」：オオアザ・アザ（ヤマダチョー オオアザ カミオタイ アザ シキチ。広報なごや点字版）
      if (surf === '大字' && p1 && p1.pos === '名詞' && /[町村]$/.test(p1.surface_form)) return R('オオアザ', 'ダイジ', { brk: true });
      if (surf === '字' && t.pos === '名詞' && p1 && /^[一-鿿々]+$/.test(p1.surface_form) && n1 && /^[一-鿿々]/.test(n1.surface_form) && tokens.slice(Math.max(0, i - 8), i).some(x => x.surface_form === '大字')) { tokens[i + 1] = { ...n1, timeSep: true }; return R('アザ', 'ジ', { brk: true }); }
      // 「紅葉の盛りを迎えました」：の のあとの 盛り は サカリ（大盛り・山盛り の モリ ではない。広報なごや点字版）
      if (surf === '盛り' && t.pos === '名詞' && p1 && p1.surface_form === 'の' && (!n1 || /^(を|が|に|の|は|も|で|と|、|。|です|だ)$/.test(n1.surface_form))) return R('サカリ', 'モリ');
      // 「千代田橋」「納屋橋」：地名のあとの 橋 は バシ（キョー ではない。点字データ チヨダバシ）
      if (surf === '橋' && /^キョ/.test(t.reading || '') && p1 && p1.pos === '名詞' && p1.pos_detail_1 === '固有名詞' && p1.pos_detail_2 === '地域') return R('バシ', 'キョー', { attach: true });
      // 「同証をお持ちの方」「各証の有効期限」：同・各 などのあとの 証 は 証明書の ショー（広報なごや点字版。辞書は アカシ）
      if (surf === '証' && p1 && p1.pos === '接頭詞' && /^(同|各|本|当該|両|旧|新|現|前)$/.test(p1.surface_form)) return R('ショー', 'アカシ');
      // 「人工乳房」「乳房補整具」「乳房再建」：漢語と続く 乳房 は ニューボー（点字データ 99。ひとつで使う 乳房 は チブサ）
      if (surf === '乳房' && t.pos === '名詞' && ((p1 && p1.pos === '名詞' && /^[一-鿿々]{2,}$/.test(p1.surface_form) && p1.pos_detail_1 !== '数') || (n1 && n1.pos === '名詞' && /^[一-鿿々]{2,}$/.test(n1.surface_form) && /^(サ変接続|一般)$/.test(n1.pos_detail_1)) || (n1 && /^(がん|ガン|癌)$/.test(n1.surface_form)))) return R('ニューボー', 'チブサ');
      // 「在住・在勤（学）」：勤 のあとのカッコの 学 は 在学 の ガク（点字データ ザイキン（ガク） 43：0。辞書は人名 マナブ）
      if (surf === '学' && p1 && /^[(（]$/.test(p1.surface_form) && p2 && /勤$/.test(p2.surface_form)) return R('ガク', 'マナブ');
      // 「(刀…」：前が語でないときの 刀 は カタナ（辞書は 刀＝ガタナ と読むことがある）
      if (surf === '刀' && /^ガ/.test(t.reading || '') && !(p1 && p1.pos === '名詞' && !/^[(（「『〔\[［]$/.test(p1.surface_form))) return R('カタナ', 'トー');
      // 「千葉県立中央博物館蔵」：館・寺などのあとの 蔵（所蔵）は区切る（点字データ ハクブツカン ゾー 27：2）
      if (surf === '蔵' && /^ゾ/.test(t.reading || '') && p1 && /(館|寺|院|神社|大学|研究所|資料室|図書室|家|庁|局|センター|所|会)$/.test(p1.surface_form)) return R('ゾー', 'クラ', { brk: true });
      // 「九曜文庫蔵」「静嘉堂文庫蔵」：名のついた文庫のあとの 蔵（所蔵）も ゾー と区切る（国立国会図書館の目録の点字 ブンコ ゾー、点字データ 15：0）。「旧家の文庫蔵」のような くら は ブンコグラ
      if (surf === '蔵' && p1 && /文庫$/.test(p1.surface_form)) {
        if (p1.surface_form !== '文庫' || (p2 && p2.pos === '名詞' && p2.pos_detail_1 !== '代名詞' && p2.pos_detail_1 !== '数')) {
          // 「九曜文庫蔵奈良絵本」：あとに書名が続けば そこでも区切る（蔵本・蔵書・蔵品 は ひとつの語）
          if (n1 && n1.pos === '名詞' && n1.pos_detail_1 !== '接尾' && !/^(本|書|品|版|印|書印)$/.test(n1.surface_form)) tokens[i + 1] = { ...n1, timeSep: true };
          return R('ゾー', 'クラ', { brk: true });
        }
        return R('グラ', 'ゾー');
      }
      // 小説の「登は」「登が」：1字の 登 に助詞が続けば名前 ノボル（保本登 ヤスモト ノボル。辞書は トー）
      if (surf === '登' && t.pos === '名詞' && n1 && n1.pos === '助詞' && !(p1 && p1.pos === '名詞' && p1.pos_detail_1 !== '固有名詞')) return R('ノボル', 'トー', p1 && p1.pos_detail_1 === '固有名詞' ? { brk: true } : undefined);
      // 「大分前から」「大分経って」：前・後・経つ などの前の 大分 は ダイブ（大分県・大分市 は オオイタ）
      if (surf === '大分' && n1 && /^(前|後|経|たっ|たち|過ぎ|すぎ|遅|早|違|多|少|良|よく|悪|疲|弱|強|慣|上手|楽|変わ|かわ|進|減|増|落ち|古|新し|長|短|遠|近|ある|あっ)/.test(n1.surface_form)) { tokens[i + 1] = { ...n1, timeSep: true }; return R('ダイブ', 'オオイタ'); }
      // 「銀公」「八公」：1字の名のあとの 公 は コー（オオヤケ ではない）
      if (surf === '公' && /^オ/.test(t.reading || '') && p1 && p1.pos === '名詞' && p1.surface_form.length === 1 && /^[一-鿿]$/.test(p1.surface_form) && n1 && n1.pos === '助詞') return R('コー', 'オオヤケ', { attach: true });
      // 「実際家は古い」：実際（副詞）＋家（イエ）。家のようすを言う形容詞が続くとき（間違い一覧。実際家 ジッサイカ は 実務家 の意味）
      if (surf === '実際家' && n1 && /^(は|が|も)$/.test(n1.surface_form) && tokens[i + 2] && tokens[i + 2].pos === '形容詞' && /^(古|新し|広|狭|大き|小さ|高|安|暗|明る|寒|暑|静か|立派|汚|きれい|綺麗)/.test(tokens[i + 2].surface_form)) return R('ジッサイ イエ', 'ジッサイカ');
      // 毎年：ふだんは マイトシ（間違い一覧・国会図書館 286：80）。法令や役所の文（政令・第〜条・国会・地方公共団体・報告）では マイネン（厚労省の点字）
      // 明日：ふだんは アシタ。「明日への声」「明日を担う」「明日につなげる」「明日の日本」のような、これから先の意味の 明日 は アス
      // （とちぎ視聴覚障害者情報センターの点字 アスエノ コエ、立川市の点字 アスノ ハシリイヲ カンガエル カイ）。
      // 小説では同じ本の中でも アス と アシタ が混じる（山本周五郎『赤ひげ診療譚』の点字）ので、ふだんの 明日 は アシタ のまま
      if (surf === '明日' && t.pos === '名詞' && (t.reading === 'アシタ' || t.reading === 'アス') && !(p1 && /^(今日|きょう|昨日|きのう|今夜|今晩)$/.test(p1.surface_form))) {
        const nx = tokens.slice(i + 1, i + 7).map(x => x.surface_form).join('');
        if (/^(への|へ向|へと|を担|をになう|を拓|を開|をひら|を築|をきず|を創|をつく|を切り|を照ら|を生き|を見つめ|に向か|に向け|に向う|につな|に生き|に希望|の日本|の社会|の世界|の福祉|の教育|の地域|の医療|の介護|の農業|の点字|の.{1,6}?を考える|のまち|の町|の街|の村|の国|の子ども|の子供|の未来|の夢|の希望|のために|を信じ|を夢見)/.test(nx)) return R('アス', 'アシタ');
      }
      if (surf === '毎年' && t.pos === '名詞') {
        const sen = tokens.slice(Math.max(0, i - 40), i + 40).map(x => x.surface_form).join('');
        if (/第[〇一二三四五六七八九十百千0-9０-９]+条|政令|省令|法律|国会|地方公共団体|都道府県|市町村|大臣|事業主|任命権者|報告|公表|統計|調査|予算|決算|白書|施策|審議会/.test(sen)) return R('マイネン', 'マイトシ');
      }
      // 他に・その他にも ホカ（点字データ ホカニ 1,570：タニモ 29、ソノ ホカニ 108：15）。その他の は ソノタノ のまま
      if (surf === '他' && t.pos === '名詞' && n1 && n1.surface_form === 'に' && !(p1 && p1.pos === '名詞' && !/^(その|この)$/.test(p1.surface_form))) return R('ホカ', 'タ');
      if (surf === 'その他' && n1 && n1.surface_form === 'に') return R('ソノ ホカ', 'ソノタ');
      // 敬意を表する ヒョースル（点字データ ケイイヲ ヒョー 13：0）
      if (t.pos === '動詞' && /^表し$/.test(surf) && p1 && p1.surface_form === 'を' && p2 && (/(敬意|謝意|哀悼|弔意|祝意|賛意|遺憾|謝罪|恭順|謝辞)$/.test(p2.surface_form) || (p2.surface_form === '意' && tokens[i - 3] && tokens[i - 3].surface_form === 'の' && tokens[i - 4] && /(遺憾|哀悼|謝罪|恭順|感謝|お礼|御礼|弔慰|敬意|謝意)$/.test(tokens[i - 4].surface_form)))) return R(surf === '表し' ? 'ヒョーシ' : 'ヒョースル', t.reading);
      // 品のいい・品がある ヒン（点字データ ヒンノ 52）
      if (surf === '品' && t.pos === '名詞' && n1 && /^(の|が)$/.test(n1.surface_form) && tokens[i + 2] && /^(いい|よい|良い|好い|ある|あり|ない|なく|悪い|わるい|よさ|良さ|いい|よく|良く)$/.test(tokens[i + 2].surface_form) && !(p1 && p1.pos === '名詞')) return R('ヒン', 'シナ');
      // 真に受ける マニ ウケル（点字データ マニ ウケ 36：0）
      if (surf === '真に' && n1 && /^受け/.test(n1.surface_form)) return R('マニ', 'シンニ');
      // その辺・この辺 ヘン（点字データ ソノヘン 355：149、コノヘン 305：279。振り仮名注釈コーパスも ソノヘン）
      if (surf === '辺' && t.pos === '名詞' && p1 && /^(その|この|あの|どの)$/.test(p1.surface_form) && !(n1 && /^(り|に?は?の?長さ)/.test(n1.surface_form))) return R('ヘン', 'アタリ');
      // 薪 マキ（点字データ マキヲ 69：14、点訳ナビゲーター 薪ストーブ マキストーブ）。薪能 は タキギノー
      if (surf === '薪' && t.pos === '名詞' && !(n1 && /^(能)/.test(n1.surface_form))) return R('マキ', 'タキギ');
      // 大手を振る オオデ
      if (surf === '大手' && n1 && n1.surface_form === 'を' && tokens[i + 2] && /^(振|ふ[らりるれろっ])/.test(tokens[i + 2].surface_form)) return R('オオデ', 'オオテ');
      // 眉を顰める ヒソメル
      if (/^顰め/.test(surf) && p1 && p1.surface_form === 'を' && p2 && /^(眉|まゆ|眉根)$/.test(p2.surface_form)) return R('ヒソメ' + toKatakana(surf.slice(2)), 'シカメ');
      // 「読んでいる中に」：〜ている中に ウチニ（振り仮名注釈コーパス）
      if (surf === '中' && t.pos === '名詞' && p1 && /^(いる|いた|おる|ある|ない|うち)$/.test(p1.surface_form) && n1 && /^(に|は|にも)$/.test(n1.surface_form)) return R('ウチ', 'ナカ');
      // 雨水ポンプ・雨水管・雨水対策 ウスイ（下水道の用語。名古屋市会だより ウスイ 5：0）
      if (surf === '雨水' && t.pos === '名詞' && n1 && /^(ポンプ|管|排水|浸透|貯留|対策|処理|利用|タンク|ます|桝|渠|幹線|調整|流出|施設|整備|貯水|浸水|排除|事業|計画|量)/.test(n1.surface_form)) return R('ウスイ', 'アマミズ');
      // 身体を気にする・身体を壊す・身体が弱い カラダ（身体障害・身体検査 は シンタイ）
      if (surf === '身体' && t.pos === '名詞' && /^(を|が|に|の|は|も)(気に|大事|大切|壊|こわ|休|動か|鍛|洗|拭|冷|温|悪|弱|丈夫|具合|調子|疲|労|いた|痛|震|ふる|あたた|暖|温め|はっ|ゆだね|委ね|預け|起こ|横た|伸ば|丸め|かが|屈|ひね|捻|乗り出|休め|鍛え|清め|ほて|しびれ|痺)/.test(tokens.slice(i + 1, i + 4).map(x => x.surface_form).join('')) &&
        !(p1 && /^(障害|検査|機能|測定|拘束|活動|的|又は|及び|、|並びに|若しくは)$/.test(p1.surface_form))) return R('カラダ', 'シンタイ'); // 生命又は身体に は シンタイ（法令）
      // 世帯を持つ・世帯じまい・世帯染みる ショタイ（世帯数・単身世帯 は セタイ）
      if (surf === '世帯' && t.pos === '名詞' && /^(を|が)?(も[たちつてっ]|持|じまい|仕舞|染|じみ|じみる|やつれ|窶|くずし|崩|道具|持ち|もち)/.test(tokens.slice(i + 1, i + 4).map(x => x.surface_form).join(''))) return R('ショタイ', 'セタイ');
      // 間：長い間・待つ間に・何年もの間 アイダ。間を置く・知らぬ間・休む間もなく マ
      if (surf === '間' && t.pos === '名詞' && !(p1 && p1.isNumber)) {
        const p12 = (p2 ? p2.surface_form : '') + (p1 ? p1.surface_form : '');
        if ((n1 && /^(を|が)$/.test(n1.surface_form) && /^(置|おい|お[かきくけこ]|取|と[らりるれろっ]|持|空け|あけ|悪|抜け|合|もた)/.test(n2s)) || (n1 && n1.surface_form === 'も' && /^(なく|無く|ない)/.test(n2s)) ||
          /^(知らぬ|知らない|束の|いつの|あっという|瞬く|息つく)$/.test(p12) || (p1 && p1.surface_form === 'ぬ' && p1.pos === '助動詞' && n1 && n1.surface_form === 'に') || (p1 && /^(瞬く|一瞬)$/.test(p1.surface_form)) || (p1 && p1.surface_form === 'の' && p2 && /^(一瞬|束|いつ)$/.test(p2.surface_form))) return R('マ', 'アイダ');
        if ((p1 && (p1.pos === '動詞' || p1.pos === '助動詞') && !(n1 && n1.surface_form === 'も')) || (p1 && p1.pos === '形容詞') || (p1 && /^(もの|しばらく|当分|少し|ちょっと|長らく)$/.test(p1.surface_form)) ||
          (p1 && /^分の$/.test(p1.surface_form)) || (p1 && p1.surface_form === 'の' && p2 && (p2.isNumber || p2.pos_detail_2 === '助数詞' || /(分|年|時間|日|週間|か月|ヶ月|カ月|月|秒|日間|年間|もの|夏|冬|春|秋|留守|休み|昼|夜|会期|期間|在任|在職|戦争|旅行|入院|生涯|一生|数日|数年|しばらく|当分)$/.test(p2.surface_form)))) return R('アイダ', 'マ', /^(長い|短い)$/.test(p1 ? p1.surface_form : '') || (p1 && (p1.pos === '動詞' || p1.pos === '助動詞')) ? { brk: true } : { brk: true });
      }
      // この間ね・この間は・この間彼に会った（このあいだ＝先日）は1語で コノアイダ。「この間に挟む」（あいだ）は コノ アイダ。「この間、」（役所の文）は コノカン
      // （文部科学省『点字学習指導の手引』第6章：「先日」の意味の「このあいだ」は続けて書く コノアイダ□カレニ□アッタヨ・コノ□アイダニ□ハサンデ□オイタヨ。
      //   点字データ コノアイダワ 27：3、コノアイダノ 87：8、コノアイダモ 21：3、コノアイダマデ 22：4、ツイ コノアイダ 34：0、コノ アイダニ 22：6）
      // 「この間に刊行された単行本」：あとに 刊行・実施 など役所・報告の語がある この間に は コノカン
      if (surf === 'この間' && n1 && n1.surface_form === 'に' && tokens.slice(i + 2, i + 10).some(x => /^(刊行|発行|改訂|実施|開催|策定|整備|推進|検討|協議|審議|議論|取組|取り組み|採択|制定|施行|改正|発足|設立|設置|創設|発表|公表|報告)/.test(x.surface_form))) return R('コノカン', 'コノ アイダ');
      if (surf === 'この間' && n1 && n1.surface_form === 'に' && !(p1 && /^(つい|ほんの)$/.test(p1.surface_form))) return R('コノ アイダ', 'コノアイダ');
      // 「どうしていいか」「どうしていますか」（どのようにして）は ドー シテ。「なぜ」の どうして は ドーシテ（手引 第6章 ドーシテ□コタエナイノ？・ドー□シタラ）
      if (surf === 'どうして' && n1 && (/^(いい|よい|良い|よかろ|よかっ|良かっ|いる|いた|いま|いれ|いらっしゃ|おる|おら|おり|おい|おいで|暮ら|過ご|すご)/.test(n1.surface_form) || (n1.surface_form === 'い' && n1.pos === '動詞'))) return R('ドー シテ', 'ドーシテ');
      // 「そうして貰えれば」「そうしていただければ」「そうしているうちに」（そのようにして）は ソー シテ。つなぎの そうして（そして）は ソーシテ
      if (surf === 'そうして' && n1 && (/^(貰|もら|いただ|頂|くれ|呉れ|下さ|くださ|ほし|欲し|おく|おけ|おか|おい|みる|みれ|みよ|みた|いる|いた|いれ|おる|おり|おれ|ちょうだい|頂戴)/.test(n1.surface_form) || (n1.surface_form === 'い' && n1.pos === '動詞'))) return R('ソー シテ', 'ソーシテ');
      // 「『おう、暗くなりかけた』」：文や会話の頭の おう（返事・呼びかけ）は オー（辞書は 追う・負う にする）
      if (surf === 'おう' && (!p1 || /^[「『（(　 ]$/.test(p1.surface_form)) && n1 && /^[、。！!？?…―]/.test(n1.surface_form)) return R('オー', 'オウ');
      // 「と同時に、」：辞書の1語の と同時に は ト ドージニ（点字データ ト ドージニ 650：1）。前に語があれば と はその語に続ける
      if (surf === 'と同時に') return R('ト ドージニ', 'トドージニ', p1 && !/^[、。「」『』（）\s　]$/.test(p1.surface_form) && p1.pos !== '記号' ? { attach: true } : {});
      // 「眼鏡をはずす間もなく」：動詞のあとの 間もなく（〜する時間もなく）は マモ ナク（点字データ マモ ナク 207）。「間もなく始まる」（すぐに）は マモナク
      if (surf === '間もなく' && p1 && p1.pos === '動詞' && /基本形/.test(p1.conjugated_form || '')) return R('マモ ナク', 'マモナク');
      // 「とっさの間に」「束の間」：マ
      if (surf === '間' && p1 && p1.surface_form === 'の' && p2 && /^(とっさ|咄嗟|束|つか|瞬く|またたく)$/.test(p2.surface_form)) return R('マ', 'アイダ');
      // 「一部式典、二部は事務連絡」：あとに 二部・第二部 が続くときの 一部 は番号（1ブ）
      if (surf === '一部' && tokens.slice(i + 1, i + 14).some(x => /^(二部|2部|２部)$/.test(x.surface_form) || (x.surface_form === '部' && tokens[tokens.indexOf(x) - 1] && /^(二|2|２)$/.test(tokens[tokens.indexOf(x) - 1].surface_form)))) return R('1ブ', 'イチブ');
      // 「経を読む」「経をあげる」：お経の 経 は キョー
      if (surf === '経' && t.pos === '名詞' && n1 && n1.surface_form === 'を' && tokens[i + 2] && /^(読|よ[まみむめも]|あげ|上げ|唱え|となえ|誦|写|うつ)/.test(tokens[i + 2].surface_form)) return R('キョー', 'ケイ');
      // 「古への都」：辞書が ト と読む1語の 都 は ミヤコ（東京都 の ト は 接尾語）
      if (surf === '都' && t.pos === '名詞' && t.pos_detail_1 === '一般' && /^ト$/.test(t.reading || '') && p1 && p1.surface_form === 'の') return R('ミヤコ', 'ト');
      // 小説の読み（NDL の点字と比べて）：後へ（アト）、一目覗く（ヒトメ）、反って（カエッテ）、した体で（テイ）、一体の像（1タイ）、銭が（ゼニ）、
      // 行を共に（コー）、金子＋数（キンス）、香を嗅ぐ（カ）、と＋起って来る（タッテ）
      if (surf === '後' && t.pos === '名詞' && n1 && n1.surface_form === 'へ' && (!p1 || p1.pos !== '名詞')) return R('アト', 'ゴ');
      if (surf === '一目' && n1 && /^(覗|のぞ|見|み[たてる]|眺|ながめ|拝|おが)/.test(n1.surface_form)) return R('ヒトメ', 'イチモク');
      if (surf === '反っ' && t.pos === '動詞' && n1 && n1.surface_form === 'て' && !(p1 && /^(を|が|は|も)$/.test(p1.surface_form) && p2 && /(背|背中|胸|体|身|腰|首|板|爪|指)/.test(p2.surface_form))) return R('カエッ', 'ソッ');
      if (surf === '体' && t.pos === '名詞' && p1 && p1.surface_form === 'た' && p1.pos === '助動詞' && n1 && /^(で|を|に|だ|も)$/.test(n1.surface_form) && p2 && (/^(し|驚い|困っ|弱っ|慌て|あわて|呆れ|あきれ|白け|うろたえ|まごつい|とぼけ|しょげ|照れ|てれ|恐れ入っ|閉口し|恐縮し)$/.test(p2.surface_form)) &&
        (p2.surface_form !== 'し' || (tokens[i - 3] && /^(安心|満足|納得|感心|当惑|閉口|恐縮|狼狽|ほっと|ホッと|安堵|得意|平気|呆然|唖然|茫然|憮然|悄然|ぼんやり|がっかり|うんざり|むっと|きょとんと)$/.test(tokens[i - 3].surface_form)))) return R('テイ', 'カラダ');
      if (surf === '一体' && n1 && n1.surface_form === 'の' && tokens[i + 2] && /(像|仏|如来|菩薩|地蔵|観音|人形|彫刻|ミイラ|遺体|死体|骸骨|石像|木像|座像|立像)/.test(tokens.slice(i + 2, i + 5).map(x => x.surface_form).join(''))) return R('1タイ', 'イッタイ');
      if (surf === '銭' && t.pos === '名詞' && !(p1 && (p1.isNumber || p1.pos_detail_1 === '数')) && n1 && /^(が|を|は|も|に|の|で)$/.test(n1.surface_form)) return R('ゼニ', 'セン');
      if (surf === '行' && n1 && n1.surface_form === 'を' && tokens[i + 2] && /^(共|とも)/.test(tokens[i + 2].surface_form)) return R('コー', 'ギョー');
      if (surf === '金子' && n1 && (n1.isNumber || n1.pos_detail_1 === '数' || /^[一二三四五六七八九十百千]/.test(n1.surface_form))) return R('キンス', 'カネコ');
      if (surf === '香' && n1 && n1.surface_form === 'を' && tokens[i + 2] && /^(嗅|か[いがぎぐげ])/.test(tokens[i + 2].surface_form)) return R('カ', 'コー');
      if (surf === '起っ' && t.pos === '動詞' && n1 && n1.surface_form === 'て' && tokens[i + 2] && /^(来|き|行|い|く)/.test(tokens[i + 2].surface_form) && p1 && p1.surface_form === 'と' && p2 && /^(ばらばら|すっく|つと|ぬっ|むっく|ぞろぞろ|さっ|ぱっ)/.test(p2.surface_form)) return R('タッ', 'オコッ');
      // 「気味が悪く」：辞書の1語の 気味が悪い は キミガ ワルイ と区切る（点字データ 15：0、NDL 4：0）
      if (/^気味が悪/.test(surf) && t.pos === '形容詞') return R('キミガ ' + toKatakana(t.reading || '').replace(/^キミガ/, ''), toKatakana(t.reading || ''));
      // 「損する」「損しない」：名詞の 損＋する は区切る（手引 第6章 ソン□スル）。「存する」（ソンスル）は1語
      if (/^損[さしすせ]/.test(surf) && t.pos === '動詞') return R('ソン ' + toKatakana(surf.slice(1)), toKatakana(t.reading || ''));
      // 「北の方へ」「北の方から」：辞書の 北の方（キタノカタ＝貴人の妻）は、様・殿 が続かなければ方角（点字データ キタノ ホー 16：0）
      if (surf === '北の方' && !(n1 && /^(様|さま|殿|の局)$/.test(n1.surface_form))) return R('キタノ ホー', 'キタノカタ');
      // 「この間の経緯」「この間、関係機関と協議を重ねてきた」（役所の文の このかん）は コノカン。ほかの この間（先日）は コノアイダ
      // （点字データ この間、：コノアイダ 91・コノカン 46、この間の：コノアイダ 78・コノカン 20。NDL の文学の点字はほぼ コノアイダ）
      if (surf === 'この間') {
        const FORMAL = /^(経緯|推移|事情|経過|状況|消息|動き|変化|取組|取り組み|対応|成果|議論|削減|調整|協議|検討|審議|努力|労苦|事態|情勢|実績|進捗|活動|歩み|成長|増加|減少|整備|改善|推進|運営|実施)/;
        const n2t = tokens[i + 2];
        if (n1 && n1.surface_form === 'の' && n2t && FORMAL.test(n2t.surface_form)) return R('コノカン', 'コノアイダ');
        if (n1 && /^[、，]$/.test(n1.surface_form)) {
          let formal = false;
          for (let k = i + 2; k < tokens.length && k < i + 25 && !/^[。．！？]$/.test(tokens[k].surface_form); k++) if (/^(協議|検討|審議|取組|取り組み|取り組ん|実施|推進|対応|整備|調整|事業|施策|議論|経緯|推移|状況|進め|重ね|努め|図っ|図り|行っ|行い|開催|要望|要請|改善|削減|増加|減少|推移|関係機関|国|県|市|町|当局|委員会|議会|本市|本県|本町|活動|なさ|なされ|編集|改訂|発行|刊行|実現|貢献|尽力|発展|設立|発足|継続|展開|変遷|先人|責任者|会長|理事長)$/.test(tokens[k].surface_form)) { formal = true; break; }
          if (formal) return R('コノカン', 'コノアイダ');
        }
        if (!(n1 && /^(に|から|まで)$/.test(n1.surface_form))) return R('コノアイダ', 'コノカン');
      }
      if (surf === 'この間' && n1 && (/^(ね|は|も|の|まで|から|会|行|言|見|来|買|ちょっと|話|聞|電話|お|ご|彼|僕|私|俺|君|あなた|あの|その|テレビ|新聞)/.test(n1.surface_form) || (p1 && /^(つい|ほんの)$/.test(p1.surface_form)))) return R('コノアイダ', 'コノカン');
      // 分の間：三十分の間 30プンノ アイダ（分の一 は ブンノ）
      // 分数（3分の1・百分の一・何分の一）は ブンノ。あとが数でないとき（30分のオリエンテーション・11：30の）は時間の 分＋の
      // 「一割二分の配当」：割のあとの 分 は ブ（イチワリ ニブノ。それから の点字）
      if (surf === '分の' && p1 && p1.isNumber && p2 && /^(割|両|金|銀)$/.test(p2.surface_form)) return R('ブノ', 'ブンノ'); // 金二分の（江戸のお金の 分 も ブ）
      // （「5時7分の一番列車」：あとが 一番・一部 などの語なら分数でない）
      if (surf === '分の' && p1 && p1.isNumber && !(n1 && (n1.isNumber || n1.pos_detail_1 === '数' || (/^[一二三四五六七八九十百千万0-9０-９何数幾]/.test(n1.surface_form) && !/^[一二三四五六七八九十百千万何数幾](番|部|環|同|般|日|時|人|度|回|緒|層|定|生|面|切|向|致|員|族|家|期|斉|気|周|線|列|号|便|台|枚|食|杯|品|行|件|種)/.test(n1.surface_form))))) { const pn = (p1._kana || p1.surface_form); const d = /[0-9]$/.test(pn) ? +pn.slice(-1) : 0; return R(COUNTER_SOUND['分'](d, false) + 'ノ', 'ブンノ'); }
      // 「約三十分の後彼は」「一時間の後、」：数＋分・時間 の の あとの 後 は ノチ（点字の文学 プンノ ノチ 5：アト 0、ジカンノ ノチ 2。「三年の後兄は」は アト）
      if (surf === '後' && t.pos === '名詞' && p1 && ((p1.surface_form === '分の' && p2 && p2.isNumber) || (p1.surface_form === 'の' && p2 && /^(分|時間)$/.test(p2.surface_form) && tokens[i - 3] && tokens[i - 3].isNumber)) && !(n1 && /^(半|期|継|輩|者|任|遺|援|悔|方|日|片|始末|味|押し|回し)/.test(n1.surface_form))) return R('ノチ', 'ゴ', { brk: true });
      // 後：後になって・後にした・後を絶たない アト、ずっと後・しばらく後 アト、後の世・後の参考 ノチ
      if (surf === '後' && t.pos === '名詞' && !(p1 && (p1.isNumber || p1.pos_detail_1 === '数' || p1.pos_detail_2 === '助数詞'))) {
        if (p1 && /^(ずっと|しばらく|少し|すぐ|ちょっと|もう少し|間もなく|まもなく|しばし)$/.test(p1.surface_form)) return R('アト', 'ゴ', { brk: true });
        if (n1 && n1.surface_form === 'の' && /^(世|世代|時代|参考|人|人々|日|天子|代)$/.test(n2s) && !/^(祭り|始末|事|こと)/.test(n2s) && !(p1 && p1.pos === '名詞' && /^[一-鿿]{2,}$/.test(p1.surface_form))) return R('ノチ', 'アト');
        if (n1 && n1.surface_form === 'に' && /^(なっ|なる|なれ|なら|し|する|した|残|続|従|回|まわ|つい|付い|引|退|戻|控え)/.test(n2s) && !(p1 && p1.pos === '名詞' && (p1.pos_detail_1 === 'サ変接続' || /^[一-鿿]{2,}$/.test(p1.surface_form)))) return R('アト', 'ノチ'); // 施行後にした シコーゴ
        if (n1 && n1.surface_form === 'を' && /^(絶|追|継|引|濁|任|頼|つけ|付け|たど)/.test(n2s)) return R('アト', 'ゴ');
      }
      // 王の命を受ける メイ
      if (surf === '命' && n1 && /^(を|に)$/.test(n1.surface_form) && /^(受け|下|奉じ|拝し|帯び|承|請|従|背|よ)/.test(n2s)) return R('メイ', 'イノチ');
      if (surf === '命' && p1 && p1.surface_form === 'の' && n1 && n1.surface_form === 'により') return R('メイ', 'イノチ');
      // 封筒の表 オモテ（表に示す は ヒョー）
      if (surf === '表' && t.pos === '名詞' && ((p1 && p1.surface_form === 'の' && p2 && /^(封筒|紙|コイン|硬貨|カード|はがき|葉書|布|生地|畳|家|玄関|建物|門|着物|葉|紙幣|名刺|写真|手紙|便箋|裏|額)$/.test(p2.surface_form)) || (n1 && /^(に|へ|を)$/.test(n1.surface_form) && /^(出|飛び出|回|立|出し|歩)/.test(n2s) && !(p1 && /^(の|この|その|次の)$/.test(p1.surface_form))))) return R('オモテ', 'ヒョー');
      // 対になる ツイ
      if (surf === '対' && t.pos === '名詞' && n1 && n1.surface_form === 'に' && /^(なっ|なる|なり|して|する)/.test(n2s)) return R('ツイ', 'タイ');
      // 床に就く トコ
      if (surf === '床' && n1 && ((n1.surface_form === 'に' && /^(就|つ[きくいけ]|入|伏|臥)/.test(n2s)) || (n1.surface_form === 'を' && /^(上げ|敷|延べ|取|払|のべ|あげ)/.test(n2s)))) return R('トコ', 'ユカ');
      // 日の光 ヒノ ヒカリ
      if (surf === '日' && t.pos === '名詞' && !(p1 && (p1.isNumber || p1.pos === '名詞')) && n1 && n1.surface_form === 'の' && /^(光|出|入|目|当た|丸|暮れ|落ち|沈|昇|差|射|明か)/.test(n2s)) return R('ヒ', 'ニチ');
      // 一行ずつ・歌の一行 1ギョー
      if (surf === '一行' && ((n1 && (/^(ずつ|目|おき|ごと|あけ|空け|分)/.test(n1.surface_form) || n1.surface_form === 'で')) || (p1 && p1.surface_form === 'の' && p2 && /^(歌|詩|文|文章|本|手紙|日記|ページ|表|コード|プログラム|記事|句|最初|最後|次|前|上|下|小説|作品|聖書|経)$/.test(p2.surface_form)))) return R('1ギョー', 'イッコー');
      // 布団に綿を詰める ワタ
      if (surf === '綿' && n1 && /^(を|が|の|に)$/.test(n1.surface_form) && (/^(詰|入|ちぎ|打|摘|干|ほぐ|はみ出|出|飛|帽子|ように|よう)/.test(n2s) || /布団|ふとん|ぬいぐるみ|座布団|まくら|枕|クッション|綿菓子|わた/.test(tokens.slice(Math.max(0, i - 6), i + 4).map(x => x.surface_form).join('')))) return R('ワタ', 'メン');
      // もう一杯・一杯飲む 1パイ（一杯になる は イッパイ）
      if (surf === '一杯' && ((p1 && /^(もう|あと|ただ|たった|最初の|最後の)$/.test(p1.surface_form)) || (n1 && /^(飲|食べ|やる|やろ|やり|やっ|やれ|おごる|付き合|どう|いかが|ください|下さい|ずつ|目|分|ひっかけ|あおる|注|いただ|頂|もらう|分の)/.test(n1.surface_form)) || (n1 && n1.surface_form === 'の' && /^(水|お茶|茶|コーヒー|酒|ビール|ご飯|飯|みそ汁|味噌汁|ワイン|紅茶|ジュース|牛乳|湯|お湯|酒|そば|うどん|ラーメン|スープ|砂糖|塩|小麦粉)/.test(n2s)))) return R('1パイ', 'イッパイ');
      // 舞台の上手・下手 カミテ・シモテ
      if (/^(上手|下手)$/.test(surf) && /舞台|ステージ|客席|花道|幕|袖/.test(tokens.slice(Math.max(0, i - 6), i + 4).map(x => x.surface_form).join(''))) return R(surf === '上手' ? 'カミテ' : 'シモテ', surf === '上手' ? 'ジョーズ' : 'ヘタ');
      // 人気のない道 ヒトケ（人気のない商品 は ニンキ）
      if (surf === '人気' && n1 && /^(の|が)$/.test(n1.surface_form) && /^(ない|なく|無い|無く|少な|まばら|絶え)/.test(n2s) && tokens[i + 3] && /^(道|場所|通り|部屋|廊下|家|屋敷|公園|森|夜|路地|ところ|所|街|駅|浜|海岸|山|林|小道|裏通り|校舎|建物|寺|神社|境内|ホーム|夜道|商店街)/.test(tokens[i + 3].surface_form)) return R('ヒトケ', 'ニンキ');
      // 松平氏の出だ デ
      if (surf === '出' && t.pos === '名詞' && p1 && p1.surface_form === 'の' && n1 && /^(だ|で|です|である|という|と|の|。)$/.test(n1.surface_form)) return R('デ', 'シュツ');
      // 夜の明ける・夜を徹して・夜を明かす ヨ
      if (surf === '夜' && n1 && ((n1.surface_form === 'の' && /^(明け|あけ|更け|ふけ)/.test(n2s)) || (n1.surface_form === 'を' && /^(徹|明か|あか|日に|こめ|籠め)/.test(n2s)))) return R('ヨ', 'ヨル');
      // 希少な種・種の存続 シュ（たねの意味は タネ）
      if (surf === '種' && t.pos === '名詞' && ((p1 && /^(希少な|稀少な|絶滅危惧|固有|外来|在来|新しい|同じ|異なる|別の|近縁|多くの|新|珍しい|貴重な)$/.test(p1.surface_form)) || (p1 && p1.surface_form === 'な' && p2 && /^(希少|稀少|貴重|大切|重要|特殊|特異|新た)$/.test(p2.surface_form)) || (n1 && n1.surface_form === 'の' && /^(存続|保存|起源|多様性|保護|絶滅|分化|数|違い|区別|境界)/.test(n2s)))) return R('シュ', 'タネ');
      // 文禄の役 ブンロクノ エキ
      if (surf === '役' && p1 && p1.surface_form === 'の' && p2 && /(文禄|禄|慶長|前九年|後三年|弘安|文永|西南|戊辰|日露|日清)$/.test(p2.surface_form)) return R('エキ', 'ヤク');
      // 目下の者 メシタ
      if (surf === '目下' && n1 && n1.surface_form === 'の' && /^(者|人|相手|人間|もの|立場)$/.test(n2s)) return R('メシタ', 'モッカ');
      // 空の皿・空の瓶 カラ
      if (surf === '空' && n1 && n1.surface_form === 'の' && /^(皿|瓶|ビン|びん|箱|コップ|グラス|バケツ|容器|袋|財布|部屋|缶|ペットボトル|ボトル|弁当箱|茶碗|器|鍋|ポケット|椅子|席|車|状態|まま)/.test(n2s)) return R('カラ', 'ソラ');
      // 辛い料理 カライ（辛い思い は ツライ）
      if (/^辛/.test(surf) && t.pos === '形容詞' && /^ツラ/.test(t.reading || '') && n1 && /^(料理|カレー|味|もの|物|食べ物|ラーメン|スープ|唐辛子|ソース|たれ|タレ|鍋|麺|味付け|ルー|キムチ|酒)/.test(n1.surface_form) &&
        !(/^(もの|物)$/.test(n1.surface_form) && tokens[i + 2] && /^(が|も)$/.test(tokens[i + 2].surface_form) && tokens[i + 3] && /^(あ|有)/.test(tokens[i + 3].surface_form))) return R(t.reading.replace(/^ツラ/, 'カラ'), t.reading); // 辛いものがある ツライ
      // 分別がつく・分別のある フンベツ（ごみの分別 は ブンベツ）
      if (surf === '分別' && n1 && ((/^(が|の)$/.test(n1.surface_form) && /^(つ|付|あ|有|な|無)/.test(n2s)) || (n1.surface_form === 'を' && /^(わきまえ|弁え|失)/.test(n2s)) || n1.surface_form === '盛り' || n1.surface_form === 'くさい')) return R('フンベツ', 'ブンベツ');
    }
    // 地質時代の 紀（カンブリア紀・デボン紀・白亜紀）：辞書が 紀貫之 の 紀（キノ）や名前（オサム）と読むのを キ にする
    if (surf === '紀' && t.pos === '名詞' && p1 && (/^[ァ-ヺー]+$/.test(p1.surface_form) || /^(白亜|石炭|三畳|第三|第四|先カンブリア)$/.test(p1.surface_form))) return { surface: surf, kana: 'キ', options: ['キ', t.reading] };
    // ---- 動詞・形容詞の読み（点訳の間違い一覧 2026年12月）----
    if (t.pos === '動詞' || t.pos === '形容詞') {
      const rd = t.reading && t.reading !== '*' ? t.reading : '';
      const fix = (re, to) => { const k = rd.replace(re, to); return { surface: surf, kana: k, options: [k, rd] }; };
      const back = tokens.slice(Math.max(0, i - 6), i);
      // 「損害を僕らが被る」：損害・迷惑 などを 被る は コウムル（帽子を被る は カブル）
      if (/^被[らりるれろっ]/.test(surf) && /^カブ/.test(rd) && /(損害|被害|損失|迷惑|恩恵|恩|罰|打撃|影響|不利益|ダメージ|災難|災い|わざわい|汚名|嫌疑|疑い)/.test(tokens.slice(Math.max(0, i - 10), i).map(x => x.surface_form).join(''))) return fix(/^カブ/, 'コウム');
      // 「冷やかすのは、お止めなさい」：〜のは お止めなさい は ヤメ
      if (/^止め/.test(surf) && /^トメ/.test(rd) && p1 && /^(お|御)$/.test(p1.surface_form) && n1 && /^(なさい|ください|下さい|になって|になっ)/.test(n1.surface_form) && /(のは|ことは|のを|ことを|のは、|ことは、)$/.test(tokens.slice(Math.max(0, i - 5), i - 1).map(x => x.surface_form).join(''))) return fix(/^トメ/, 'ヤメ');
      // 「布団の中へ潜りこんだ」：潜り込む は モグリコム
      if (/^潜り/.test(surf) && /^クグ/.test(rd) && (/^潜り(込|こ)/.test(surf) || (n1 && /^(込|こ)/.test(n1.surface_form)))) return fix(/^クグ/, 'モグ');
      // 「汗を拭いつつ」：て・た の続かない 拭い は ヌグイ（拭いて は フイテ）
      if (surf === '拭い' && /^フイ/.test(rd) && !(n1 && /^(て|た|たら|たり|ちゃ|ちゃっ|とい|とく)$/.test(n1.surface_form))) return fix(/^フイ/, 'ヌグイ');
      // 「ミクシィで集った」：ま のない 集う は ツドウ
      if (/^集[っいうわえおは]/.test(surf) && !/^集ま/.test(surf) && /^(アツマ|タカ)/.test(rd) && ((p1 && p1.surface_form === 'で') || /(人|者|仲間|皆|みんな|ファン|メンバー|若者|有志|同志|友|参加者|たち|達|一同|子ども|子供|学生|家族|親族|市民|住民|人々)(が|は|も)$/.test(tokens.slice(Math.max(0, i - 6), i).map(x => x.surface_form).join('')))) return fix(/^(アツマ|タカ)/, 'ツド');
      // 「とり憑きました」：憑く は ツク
      if (/^憑[かきくけこい]/.test(surf) && !/^ツ/.test(rd)) return { surface: surf, kana: 'ツ' + toKatakana(surf.slice(1)), options: ['ツ' + toKatakana(surf.slice(1)), rd] };
      // 「全然気付けない」：気付け（キツケ）に ない・ます などが続けば 気付く の キヅケ
      if (/^気付け/.test(surf) && /^キツケ/.test(rd)) return fix(/^キツケ/, 'キヅケ');
      // 「気を遣って」：気・心・神経 を 遣う は ツカウ
      if (/^遣[わいうえおっ]/.test(surf) && /^ヤ/.test(rd) && p1 && p1.surface_form === 'を' && p2 && /^(気|心|神経|お金|金|お気|頭|目|人|言葉|ことば|お茶|茶|色|手|身|仮名|かな|筆|魔法|術|忍術)$/.test(p2.surface_form)) return { surface: surf, kana: 'ツカ' + toKatakana(surf.slice(1)), options: ['ツカ' + toKatakana(surf.slice(1)), rd] };
      // 「惜しげもなく遣っている」「遣ってくれ」：気・心・金 などを 遣う のほかの 遣っ は ヤッ（振り仮名コーパス ヤッ 445：ツカッ 59）
      if (/^遣っ/.test(surf) && /^ツカッ/.test(rd) && t.pos === '動詞' && !(p1 && p1.surface_form === 'を' && p2 && /^(気|心|神経|お金|金|お気|頭|目|人|言葉|ことば|お茶|茶|色|手|身|仮名|かな|筆|魔法|術|忍術)$/.test(p2.surface_form))) return { surface: surf, kana: 'ヤッ' + toKatakana(surf.slice(2)), options: ['ヤッ' + toKatakana(surf.slice(2)), rd] };
      // 「涙を堪える」「笑いを堪えた」：こらえる
      if (/^堪え/.test(surf) && /^コタエ/.test(rd) && p1 && p1.surface_form === 'に' && p2 && !/^(身|骨身|胸|心|体|からだ|こたえ)$/.test(p2.surface_form)) return fix(/^コタエ/, 'タエ');
      if (/^堪え/.test(surf) && /^コタエ/.test(rd) && n1 && /^(ない|ず|ぬ|なかっ|られ|がた)/.test(n1.surface_form) && p1 && p1.surface_form === 'に') return fix(/^コタエ/, 'タエ');
      if (/^堪え/.test(surf) && /^(タエ|コタエ)/.test(rd) && p1 && p1.surface_form === 'を' && p2 && /(涙|落涙|笑い|笑|怒り|痛み|咳|せき|くしゃみ|あくび|喘息|吐き気|眠気|嗚咽|悲しみ|声|欠伸|悔し涙|涙声)$/.test(p2.surface_form)) return fix(/^(タエ|コタエ)/, 'コラエ');
      // 「型に拘った」「細部に拘る」：拘る は コダワル（「にも拘らず」は カカワラズ、拘わる は カカワル）
      if (/^拘[らりるれろっ]/.test(surf) && /^カカワ/.test(rd) && !/^拘ら(ず|ない|ぬ|なかっ)/.test(surf + (n1 ? n1.surface_form : ''))) return fix(/^カカワ/, 'コダワ');
      // 「満足の行く」「納得の行く説明」：イク（行う オコナウ ではない）
      if (/^行[かきくけこっ]/.test(surf) && /^(オコナ|ユ)/.test(rd) && p1 && p1.surface_form === 'の' && p2 && /^(満足|納得|合点|得心|理解)$/.test(p2.surface_form)) return fix(/^(オコナ|ユ)/, 'イ');
      // 「本音と建前が逆だったり」：逆だ（ギャクダ）を 逆立つ（サカダツ）と読んだもの（毛・髪が逆立つ は サカダツ）
      if (/^逆だ[っちつてと]/.test(surf) && /^サカダ/.test(rd) && !back.some(x => /(毛|髪|鬣|たてがみ|羽|波|鳥肌)/.test(x.surface_form))) return fix(/^サカダ/, 'ギャクダ');
      // 「あれよりはるかに勝っている」：比べて 勝っている は マサッテ イル
      if (/^勝っ$/.test(surf) && /^カッ/.test(rd) && n1 && n1.surface_form === 'て' && tokens[i + 2] && /^(いる|おり|い|おる)/.test(tokens[i + 2].surface_form) && /(はるかに|遥かに|格段に|数段|よりも?$|より(はるかに|ずっと|遥かに|数段|格段に))/.test(back.map(x => x.surface_form).join('')) && !back.some(x => /(試合|戦|選挙|勝負|相手|チーム|ゲーム|裁判|訴訟|大会|点差)/.test(x.surface_form))) return fix(/^カッ/, 'マサッ');
      // 「雨が降りそうだ」「雪が降ります」「槍が降ろうが」：雨・雪 などが 降る は フル（辞書は 降りる オリル・降る クダル と読むことがある）
      // 「馬から降りなさい」「電車を降りた」：から・を のあとの 降り は オリ（降る フル ではない）
      if (/^降り/.test(surf) && /^フリ/.test(rd) && p1 && /^(から|を)$/.test(p1.surface_form)) return fix(/^フリ/, 'オリ');
      if (/^降[らりるれろ]/.test(surf) && /^(オリ|クダ|オロ)/.test(rd) && ((() => { for (let k = i - 1; k >= Math.max(1, i - 4); k--) { const x = tokens[k]; if (/^(が|も|は|の)$/.test(x.surface_form)) return /(雨|雪|雹|霰|みぞれ|あられ|ひょう|槍|やり|灰|雨粒|血|火の粉|夕立|雨脚|雨足)$/.test(tokens[k - 1].surface_form); if (x.pos === '動詞' || x.pos === '助詞' || /^[、。！？]$/.test(x.surface_form)) return false; } return false; })() || (p1 && /(雨|雪)$/.test(p1.surface_form)))) { const k = surf.length === 2 ? 'フ' + toKatakana(surf.slice(1)) : rd.replace(/^(オリ|クダリ|オロ)/, m => 'フ' + toKatakana(surf[1])); return { surface: surf, kana: k, options: [k, rd] }; }
      // 「ドアが開かない」「窓が開いている」「店は9時から開いている」「まだ開いてますか」：戸・窓・店などが 開く は アク（花が開く・差が開く は ヒラク）
      if (/^開[かきくけいこっ]/.test(surf) && /^ヒラ/.test(rd) && !(n1 && /^(れ|せ|さ)/.test(n1.surface_form)) && !back.some(x => x.surface_form === 'を')) {
        const OPEN = /(ドア|戸|扉|窓|蓋|ふた|フタ|穴|店|お店|銀行|図書館|駐車場|食堂|カフェテリア|郵便局|門|鍵|カギ|錠|引き出し|引出し|箱|瓶|ビン|缶|袋|カーテン|シャッター|ゲート|蛇口|トイレ|プール|美術館|博物館|病院|窓口|スーパー|コンビニ|デパート|レストラン|カフェ|喫茶店|売店|改札|ロッカー|金庫|まぶた|瞼|ファスナー|チャック)$/;
        let k = i - 1; while (k > 0 && k >= i - 8 && !/^(が|は|も)$/.test(tokens[k].surface_form) && !/^[、。！？!?「」]$/.test(tokens[k].surface_form)) k--;
        const subj = k > 0 && /^(が|は|も)$/.test(tokens[k].surface_form) ? tokens[k - 1] : null;
        const hours = (p1 && (/^(まだ|もう|今|既に|すでに|ちゃんと|全て|すべて|ひとりでに|自動的に|勝手に)$/.test(p1.surface_form) || /まで$/.test(p1.surface_form))) || (p1 && p1.surface_form === 'で' && p2 && p2.surface_form === '自動') || (subj && /^(日曜日|土曜日|月曜日|火曜日|水曜日|木曜日|金曜日|祝日|休日|年末|年始|正月|お盆|今日|明日|週末)$/.test(subj.surface_form));
        if ((subj && OPEN.test(subj.surface_form)) || hours) return fix(/^ヒラ/, 'ア');
      }
      // 「水泡に帰した」「無に帰する」：キス（カエス ではない）
      if (/^帰[しすさせ]/.test(surf) && /^カエ/.test(rd) && p1 && p1.surface_form === 'に' && p2 && /^(無|水泡|烏有|灰燼|徒労|空|一|画餅|失敗|ゼロ|水の泡)$/.test(p2.surface_form)) return fix(/^カエ/, 'キ');
      // 「試験に通った」：試験・審査に 通る は トオル（学校に通う は カヨウ）
      if (/^通[っいうえわ]/.test(surf) && /^カヨ/.test(rd) && p1 && p1.surface_form === 'に' && p2 && /(試験|審査|選考|面接|検査|予選|書類|オーディション|入試|テスト)$/.test(p2.surface_form)) return fix(/^カヨ/, 'トオ');
      // 「ビールを注いで」：飲み物を 注ぐ は ツグ（水を注ぐ は ソソグ のこともある）
      if (/^注[いぎぐげご]/.test(surf) && /^ソソ/.test(rd) && /(ビール|酒|お酒|お茶|茶|ワイン|コーヒー|ジュース|紅茶|日本酒|焼酎|ウイスキー|お銚子|徳利)/.test(tokens.slice(Math.max(0, i - 5), i).map(x => x.surface_form).join(''))) return fix(/^ソソ/, 'ツ');
      // 「ファイルを開けない」「ページを開く」：画面のものを 開く は ヒラク
      if (/^開[けかきくい]/.test(surf) && /^ア/.test(rd) && p1 && p1.surface_form === 'を' && p2 && /(ファイル|ページ|サイト|メール|アプリ|画面|ウィンドウ|ウインドウ|フォルダ|フォルダー|リンク|URL|添付|PDF|文書|ドキュメント|ホームページ|ウェブページ|タブ|設定)$/.test(p2.surface_form)) return fix(/^ア/, 'ヒラ');
      // 「お腹空いてる？」：お腹 のすぐあとの 空く も スク
      if (/^空[いきくけか]/.test(surf) && /^ア/.test(rd) && p1 && /^(腹|お腹|おなか|小腹)$/.test(p1.surface_form)) return fix(/^ア/, 'ス');
      // 「タバコを止めた」「話すのは止めなさい」：習いごと・ふるまいを 止める は ヤメル（車を止める は トメル）
      if (/^止め/.test(surf) && /^トメ/.test(rd) && p1 && /^(を|は|も)$/.test(p1.surface_form) && p2 && (/^(煙草|タバコ|たばこ|酒|お酒|喫煙|飲酒|真似|まね|マネ|喧嘩|けんか|ケンカ|冗談|悪口|嘘|うそ|ウソ|いたずら|イタズラ|悪戯|夜更かし|浪費|無駄遣い|言い訳|文句|愚痴|部活|習い事|ダイエット|ギャンブル|賭け事|パチンコ|競馬)$/.test(p2.surface_form) ||
        (/^(の|こと)$/.test(p2.surface_form) && /^(なさい|て|ろ|よ|よう|た|たら|ませ|ます|ましょ|る)/.test(surf.slice(2) + (n1 ? n1.surface_form : '')) && !(() => { for (let k = i - 3; k >= Math.max(0, i - 12); k--) { const x = tokens[k]; if (/^[。！？!?」]$/.test(x.surface_form)) return false; if (x.surface_form === 'が' && x.pos === '助詞') return true; } return false; })()))) return fix(/^トメ/, 'ヤメ');
      // 「ギャンブルはきっぱりと止めなさい」：習いごと＋は のあと、副詞をはさんだ 止めなさい も ヤメル
      if (/^止め/.test(surf) && /^トメ/.test(rd) && /^(なさい|て|ろ|よ|よう|た|たら|ませ|ます|る)/.test(surf.slice(2) + (n1 ? n1.surface_form : '')) && back.some(x => /^(煙草|タバコ|たばこ|酒|お酒|喫煙|飲酒|ギャンブル|賭け事|パチンコ|競馬|夜更かし|浪費|無駄遣い)$/.test(x.surface_form))) return fix(/^トメ/, 'ヤメ');
      // 「赤ちゃんを抱かせて」：子・動物を 抱く は ダク（胸に抱く・夢を抱く は イダク）
      if (/^抱[かきくけこい]/.test(surf) && /^イダ/.test(rd) && /(赤ちゃん|赤ん坊|子供|子ども|赤子|孫|猫|犬|子犬|子猫|ペット|人形|ぬいぐるみ|膝|腕)/.test(tokens.slice(Math.max(0, i - 6), i + 2).map(x => x.surface_form).join('')) && !back.some(x => /^(胸|夢|希望|不安|疑問|疑い|期待|思い|野心|野望|願い|憧れ|敬意|恐れ|危機感|反感|好意|興味|関心)$/.test(x.surface_form))) return fix(/^イダ/, 'ダ');
      // 「おしゃべりを止めた」「話を止めた」「途中で止めたら」：話すこと・することを 止める は ヤメル
      if (/^止め/.test(surf) && /^トメ/.test(rd) && ((p1 && /^(を|は)$/.test(p1.surface_form) && p2 && /^(おしゃべり|話|会話|議論|口論|雑談|勉強|練習|読書|仕事|会社|学校|部活|研究|連載|放送|販売|生産|営業|活動|争い|言い争い|喧嘩|けんか|ケンカ|戦争|戦い|抵抗|反抗|努力|投稿|更新|屁理屈|冗談|悪ふざけ|いたずら|悪戯|浪費|贅沢|無駄話|内輪もめ|口喧嘩|小競り合い)$/.test(p2.surface_form)) || (p1 && p1.surface_form === 'で' && p2 && /^(途中|中途)$/.test(p2.surface_form)))) return fix(/^トメ/, 'ヤメ');
      // 「筋が通っている」「話が通った」：筋・話 などが 通る は トオル（辞書は カヨウ と読むことがある）
      if (/^通[っいうえわ]/.test(surf) && /^カヨ/.test(rd) && p1 && /^(が|は|も)$/.test(p1.surface_form) && p2 && /^(筋|話|理屈|道理|理|意味|意見|主張|要求|声|鼻筋|法案|議案|予算|申請|無理|願い|名)$/.test(p2.surface_form)) return fix(/^カヨ/, 'トオ');
      // 「マッチを擦った」：マッチを 擦る は スル（辞書は コスル）
      if (/^擦/.test(surf) && /^コス/.test(rd) && p1 && p1.surface_form === 'を' && p2 && /^(マッチ|燐寸|墨)$/.test(p2.surface_form)) return fix(/^コス/, 'ス');
      // 「ひどい臭いがした」：臭い＋が＋する は ニオイ（名詞）
      // 「臭いも軽減されます」「臭いを消す」「臭いが気になる」：臭い＋を・も、臭い＋が＋残る・気になる なども ニオイ（広報ふじいでらの点字）
      if (surf === '臭い' && /^クサイ/.test(rd) && n1 && (/^(を|も)$/.test(n1.surface_form) || (n1.surface_form === 'が' && tokens[i + 2] && /^(残|消|取|こも|籠|気|強|き|ひど|酷|出|漂|広が|移|つ|付|染)/.test(tokens[i + 2].surface_form)))) return { surface: surf, kana: 'ニオイ', options: ['ニオイ', 'クサイ'] };
      if (surf === '臭い' && /^クサイ/.test(rd) && n1 && n1.surface_form === 'が' && tokens[i + 2] && /^(し|する|した|して|します)$/.test(tokens[i + 2].surface_form)) return { surface: surf, kana: 'ニオイ', options: ['ニオイ', 'クサイ'] };
      // 「このカレーは辛すぎる」「辛くない料理」：食べ物の 辛い は カライ（つらい ではない）
      if (/^辛/.test(surf) && /^ツラ/.test(rd) && !tokens.slice(Math.max(0, i - 4), i).some((x, k, a) => /^(こと|事)$/.test(x.surface_form) && a[k + 1] && /^(は|が|も)$/.test(a[k + 1].surface_form)) && /(食べ|梅干し|カレー|料理|唐辛子|とうがらし|わさび|ワサビ|山葵|スープ|ラーメン|キムチ|ソース|醤油|しょうゆ|胡椒|こしょう|コショウ|からし|辛子|マスタード|味噌|みそ|メニュー|激辛|甘口|中辛|辛口|麻婆|タイ料理|インド料理|韓国料理)/.test(tokens.slice(Math.max(0, i - 8), i + 8).map(x => x.surface_form).join(''))) return fix(/^ツラ/, 'カラ');
      // 「明日来れる？」：話しことばの 来れる（ら抜き）は コレル（名詞が続く 来れる者 は キタレル のことがある）
      if (/^来れ/.test(surf) && t.basic_form === '来れる' && !(n1 && n1.pos === '名詞')) { const k = 'コレ' + toKatakana(surf.slice(2)); return { surface: surf, kana: k, options: [k, 'キタレ' + toKatakana(surf.slice(2))] }; }
      // 「ここへは入れない」「家に入れない」：場所へ 入れない は ハイレナイ（を のある 犬を家に入れない は イレナイ）
      if (/^入れ/.test(surf) && /^イレ/.test(rd) && n1 && /^(ない|なかっ|ず|ませ|なく)/.test(n1.surface_form) && !back.some(x => x.surface_form === 'を')) {
        // （議場・本会議場・ホール・施設・場内 なども場所：名古屋市会だよりの点字 ギジョーニ ハイレナイ）
        const PL = /^(ここ|そこ|あそこ|中|家|部屋|店|お店|会場|建物|風呂|お風呂|トイレ|会社|学校|教室|館内|室内|校内|園内|家の中|議場|本会議場|ホール|施設|場内|構内|庁舎|館|病室|病棟|プール|浴場|劇場|スタジアム|球場|競技場)$/;
        if ((p1 && /^(は|も)$/.test(p1.surface_form) && p2 && /^(へ|に)$/.test(p2.surface_form) && tokens[i - 3] && PL.test(tokens[i - 3].surface_form)) || (p1 && /^(へ|に)$/.test(p1.surface_form) && p2 && PL.test(p2.surface_form))) return fix(/^イレ/, 'ハイレ');
      }
      // 称える タタエル（唱える は トナエル）
      if (/^称え/.test(surf) && /^トナエ/.test(rd)) return fix(/^トナエ/, 'タタエ');
      // 埋もれる ウモレル
      if (/^埋もれ/.test(surf) && /^ウズモレ/.test(rd)) return fix(/^ウズモレ/, 'ウモレ');
      // 壁を塗れる ヌレル（血に塗れる は マミレル）
      if (/^塗れ/.test(surf) && /^マミレ/.test(rd) && p1 && p1.surface_form === 'を') return fix(/^マミレ/, 'ヌレ');
      // ピアノが弾ける・弾きたい ヒ（はじける は ハジ）
      if (/^弾/.test(surf) && /^ハジ/.test(rd) && /ピアノ|ギター|曲|楽器|琴|三味線|バイオリン|ヴァイオリン|チェロ|鍵盤|オルガン|ハープ|ベース|ウクレレ|演奏|楽譜|メロディー|弦|四季|ソナタ|協奏曲|交響曲|ショパン|バッハ|モーツァルト|ヴィヴァルディ|ベートーヴェン|ベートーベン|ドビュッシー|エチュード|ワルツ|ノクターン|伴奏|ジャズ|ブルース|名曲|舞踊曲|ソロ/.test(tokens.slice(Math.max(0, i - 14), i + 4).map(x => x.surface_form).join(''))) return fix(/^ハジ(ケ|キ|カ|ク|コ|イ)/, (m, c) => 'ヒ' + c);
      // 気軽に入れる・車が入れず ハイレ（箱に入れる は イレ）
      if (/^入れ/.test(surf) && /^イレ/.test(rd) && p1 && (p1.surface_form === 'が' || (p1.surface_form === 'に' && p2 && /^(気軽|簡単|自由|楽|すぐ|誰|容易|手軽|無料|一人|1人|安心|ふらりと)$/.test(p2.surface_form)))) return fix(/^イレ/, 'ハイレ');
      // 留まることを知らない トドマル（目に留まる は トマル）
      if (/^留ま/.test(surf) && /^トマ/.test(rd) && !(p1 && p1.surface_form === 'に' && p2 && /^(目|心|耳|気|お目|眼)$/.test(p2.surface_form))) return fix(/^トマ/, 'トドマ');
      // 行く・行う：近い格助詞が を なら オコナウ、に・へ・まで や、ないときは イク（先週行ってみた イッテ、店を手分けして行った オコナッタ）
      // （prepareTokens で 行う と決めたもの（養成について行っていない）はそのまま）
      if (t.keepRead && /^行/.test(surf)) return { surface: surf, kana: rd, options: [rd, rd.replace(/^オコナ(ッ)?/, 'イ$1')] };
      if (/^行[っかきくけこわ]/.test(surf) && /^(オコナ|イ)/.test(rd) && (t.basic_form === '行う' || t.basic_form === '行く')) {
        // 「142館（45.8％）行っていない」：かっこの閉じのすぐあとで、辞書が 行う と読んだものはそのまま（アンケートの答え。全視情協の報告書の点字）
        if (t.basic_form === '行う' && /^オコナ/.test(rd) && p1 && /^[）)]$/.test(p1.surface_form) && n1 && n1.surface_form === 'て') return { surface: surf, kana: rd, options: [rd, rd.replace(/^オコナ/, 'イ')] };
        let c = null, sahen = false, ck = -1;
        for (let k = i - 1; k >= Math.max(0, i - 8); k--) {
          const x = tokens[k];
          if (/^[、。,.！？「」]$/.test(x.surface_form)) break;
          // （「養成について行っていない」：について・に対して などの動詞の部分で止める。その前の に は 行く の行き先でない）
          if (x.fromRengo && k === i - 1 && /^(ついて|対して|たいして|関して|かんして|おいて|於いて|よって|より|とって|向けて|むけて)$/.test(x.surface_form)) break;
          if (x.pos === '名詞' && !IKU_MOVE.test(x.surface_form) && (x.pos_detail_1 === 'サ変接続' || /(活動|運動|事業|作業|業務|取組|取り組み|行事|儀式|式典|祭り|会議|手術|治療|検査|試験|授業|講義|研修|訓練|工事|貸出|貸し出し|受付|受け付け|取扱い|取り扱い|取扱|手続き|手続|申込み|申し込み|申込|問合せ|問い合わせ|持ち込み|払い戻し|払戻し|引き渡し|聞き取り|立ち入り|貸付|貸し付け|割引|値引き|仕分け|振込|振り込み|切り替え|見直し|呼びかけ|呼び掛け|働きかけ|働き掛け|話し合い|打ち合わせ|打合せ|聞き取り調査|下見|見回り|見守り|炊き出し|読み聞かせ)$/.test(x.surface_form))) sahen = true;
          if (c === null && x.pos === '助詞' && /^(を|に|へ|まで|から|で|が)$/.test(x.surface_form) && x.pos_detail_1 !== '接続助詞' && !(x.surface_form === 'に' && tokens[k + 1] && k + 1 < i && /^(よる|より|よっ|よれ|対する|対し|関する|関し|おける|おい|つい|とっ|応じ|基づく|基づい|沿っ|沿う|わたる|わたっ|伴う|伴っ|際し|向け|かけ|まつわる|ともなう|ともなっ|当たっ|あたっ|あたり|当たり)$/.test(tokens[k + 1].surface_form))) { c = x.surface_form; ck = k; }
        }
        // 「市バスで行ってみよう」「自転車で行く」：乗り物＋で のあとは イク
        if (c === 'で' && /^オコナ/.test(rd) && !/^行わ/.test(surf)) {
          let k = i - 1; while (k > 0 && tokens[k].surface_form !== 'で') k--;
          if (k > 0 && /(バス|電車|車|自転車|地下鉄|徒歩|タクシー|飛行機|船|新幹線|列車|バイク|自動車|ヘリコプター|ロープウェイ|モノレール|リニア|鉄道|JR|私鉄|リフト|フェリー)$/.test(tokens[k - 1].surface_form)) return fix(/^オコナ(ッ)?/, 'イ$1');
        }
        // 「国などの行っている仕事」「現在行っている取り組み」：行っている のあとが仕事や催しの名詞なら オコナウ（オコナッテ イル ジギョー）
        const actNext = !!(n1 && n1.surface_form === 'て' && tokens[i + 2] && /^(いる|おり|いた|おる|き|きた)$/.test(tokens[i + 2].surface_form) && tokens[i + 3] && tokens[i + 3].pos === '名詞' && /^(仕事|事業|活動|取り組み|取組み|取組|支援|サービス|調査|研究|検査|治療|訓練|指導|相談|教育|研修|講座|教室|点訳|作業|業務|手続き|工事|イベント|行事|施策|対策|運動|実験|保育|介護|事務|販売|配布|取材|手術|授業|事例|試み|講習|講習会|催し|審査|手続|管理|運営|整備|点検|清掃|募集|啓発|周知)$/.test(tokens[i + 3].surface_form));
        // ここからは話しことばの文で確かめた形（Tatoeba の人が直したふりがな：イッタ 40 か所あまり）
        {
          const cn = ck > 0 ? tokens[ck - 1] : null, q2 = tokens[i + 2], q3 = tokens[i + 3], q4 = tokens[i + 4];
          const toI = () => fix(/^オコナ(ッ)?/, 'イ$1');
          const notWa = !/^行わ/.test(surf);
          const DEST = /^(学校|会社|家|うち|自宅|実家|店|お店|病院|医者|歯医者|眼医者|医院|クリニック|駅|空港|港|図書館|公園|銀行|郵便局|映画|映画館|劇場|美術館|博物館|動物園|水族館|遊園地|海|山|川|湖|プール|海岸|浜|ビーチ|温泉|トイレ|お手洗い|外|海外|外国|国外|現地|部屋|教室|職場|事務所|役所|市役所|区役所|町|街|まち|都会|田舎|故郷|ふるさと|地元|大学|高校|中学|小学校|幼稚園|保育園|塾|スーパー|コンビニ|デパート|百貨店|本屋|書店|喫茶店|カフェ|レストラン|食堂|ホテル|旅館|お寺|寺|神社|教会|ここ|そこ|あそこ|どこ|どっか|どこか|こっち|そっち|あっち|どっち|向こう|むこう|あちら|そちら|こちら|どちら|奥|隣|近く|そば|遠く|ところ|とこ)$/;
          // 「駿河までは行ったが」「駅まで行って」：地名・行き先＋まで のあとの 行く は イク（5時まで行う・3月まで行っている は オコナウ）
          if (notWa && /^オコナ/.test(rd) && c === 'まで' && cn && (cn.pos_detail_2 === '地域' || DEST.test(cn.surface_form) || (cn.pos_detail_1 === '固有名詞' && cn.pos_detail_2 !== '人名'))) return toI();
          // 「ボストンには行った」「どこに行ってたの」「医者には行ったの」「出張に行ってた」：行き先・用事＋に のあとの 行く は イク
          if (notWa && /^オコナ/.test(rd) && c === 'に' && cn && (cn.pos_detail_2 === '地域' || DEST.test(cn.surface_form) || (cn.pos_detail_1 === 'サ変接続' && !/^(一緒|参考|前提|基準|基本)$/.test(cn.surface_form)))) return toI();
          // 「行ったことがある」「行ったり来たり」「行ってしまった」「行ってみたい」：を のない 行く は イク
          if (notWa && c !== 'を' && !actNext) {
            if (n1 && n1.surface_form === 'た' && q2 && /^(こと|事)$/.test(q2.surface_form) && ((q3 && /^(が|は|も)$/.test(q3.surface_form) && q4 && /^(ある|あり|あっ|ない|なく|なかっ|無い|無く|無かっ)/.test(q4.surface_form)) || (q3 && /^(ある|あり|あっ|ない|なく|なかっ|無い|無く|無かっ)/.test(q3.surface_form)))) return toI();
            if (n1 && n1.surface_form === 'たり' && q2 && /^(来|き)/.test(q2.surface_form)) return toI();
            if (n1 && n1.surface_form === 'て' && q2 && /^(しま|ちゃ|ちま|み|見|らっしゃ)/.test(q2.surface_form) && !sahen) return toI();
          }
          // 「部屋の中を行ったり来たり」「この道をまっすぐ行って」：道・通りなどを 行く は イク
          if (notWa && c === 'を' && ((n1 && n1.surface_form === 'たり' && q2 && /^(来|き)/.test(q2.surface_form)) || (cn && /^(道|通り|歩道|廊下|坂|坂道|橋|線路|ルート|コース|山道|夜道|街道|国道|県道|大通り|裏道|近道|中|周り|まわり)$/.test(cn.surface_form) && n1 && /^(て|た|たり)$/.test(n1.surface_form)))) return toI();
          // 「ことばかりに目が行っていて」「つい気が行く」：目・気・注意 が 行く は イク（日本点字事情かわら版の点字 メガ イッテ）
          if (notWa && /^オコナ/.test(rd) && /^(が|は|も)$/.test(c || '') && cn && /^(目|眼|気|注意|関心|意識|視線|目線)$/.test(cn.surface_form)) return toI();
          // 「トムが行ってしまった」「私が行った日には」：人＋が のあとの 行く は イク（市が行っている事業 は オコナウ）
          if (notWa && /^オコナ/.test(rd) && c === 'が' && cn && (cn.pos_detail_1 === '代名詞' || cn.pos_detail_2 === '人名' || /^(父|母|兄|姉|弟|妹|息子|娘|夫|妻|友達|友人|子供|子ども|みんな|皆|家族)$/.test(cn.surface_form)) && !sahen && !actNext && !(n1 && n1.surface_form === 'た' && q2 && q2.pos_detail_1 === 'サ変接続')) return toI();
          // 「北京経由で行った」：経由・徒歩 などで 行く は イク
          if (notWa && /^オコナ/.test(rd) && c === 'で' && cn && /^(経由|徒歩|歩き|直行便|夜行|始発|終電)$/.test(cn.surface_form) && !back.some(x => x.surface_form === 'を')) return toI();
          // 「自発的に行った」「意図的に行った」：〜的に のあとの 行う は オコナウ
          if (c === 'に' && /^イッ/.test(rd) && cn && /的$/.test(cn.surface_form) && !(n1 && n1.surface_form === 'て' && q2 && /^(しま|ちゃ|み|らっしゃ|き|く|こ)/.test(q2.surface_form))) return fix(/^イ(ッ)/, 'オコナ$1');
        }
        // 改まった文の 行う（オコナウ）：辞書が イク と読んだ 行っ を、行う とわかる手がかりのあるときだけ直す
        // （広報・会報・議会だよりの点字：イッテ→オコナッテ 50か所あまり。旅行・散歩・買い物など 行く 用の語は除く）
        if (/^(イッ|オコナッ)/.test(rd) && /^行っ$/.test(surf) && !(p1 && /^(うまく|旨く|上手く|巧く|上手に|うまう)$/.test(p1.surface_form)) && !(p1 && /^(が|は|も)$/.test(p1.surface_form) && p2 && /^(目|眼|気|注意|関心|意識|視線|目線|考え)$/.test(p2.surface_form)) && !(p1 && p1.surface_form === 'に' && p2 && /^(順調|スムーズ|思い通り|思いどおり|予定通り|予定どおり|計画通り|計画どおり)$/.test(p2.surface_form))) {
          const toO = () => fix(/^イ(ッ)/, 'オコナ$1');
          // 〜ていく（辞書が補助動詞とした 行っ：増加して行った・出て行った）は イク。をもって・を通じて（6）だけ見る
          const aux = t.pos_detail_1 === '非自立';
          if (!aux && n1 && n1.surface_form === 'て' && /行っている[^。]*行っていない|行っていない[^。]*行っている/.test(tokens.map(x => x.surface_form).join(''))) return toO();
          // 0) 文の頭の「行っており、」「行っております」（改まった続け方）
          if (!aux && (!p1 || /^[、。,.！？!?「」『』（）()\s　]$/.test(p1.surface_form) || p1.pos === '記号') && n1 && n1.surface_form === 'て' && tokens[i + 2] && /^(おり|おります)$/.test(tokens[i + 2].surface_form)) return toO();
          const MOVE = IKU_MOVE;
          const isAct = x => x && x.pos === '名詞' && x.word_type !== 'UNKNOWN' && /[一-鿿々ァ-ヺぁ-ゖ]/.test(x.surface_form) && !MOVE.test(x.surface_form) && (x.pos_detail_1 === 'サ変接続' || /(活動|事業|作業|業務|取組|取り組み|行事|儀式|式典|会議|手術|治療|検査|試験|研修|訓練|工事|貸出|貸し出し|受付|受け付け|取扱い|取り扱い|取扱|手続き|手続|申込み|申し込み|申込|問合せ|問い合わせ|対策|調査|支援|相談|指導|管理|運営|整備|点検|清掃|募集|啓発|周知|販売|配布|交流|事務|施策|検診|健診|接種|予防接種|キャンペーン|イベント|パトロール|ストレッチ|リハビリ|ケア|アンケート|セミナー|講習|講座|教室|実験|社会実験|政策|審議|協議|説明|案内|処理|対応|届出|届け出|申告|申請|登録|更新|手当て|手当|措置)$/.test(x.surface_form));
          // 「貸出行っている」「養成行っていない」：仕事の名詞のすぐあと（助詞なし）の 行っ は オコナウ。
          // アンケートの答え「行っている　142館／行っていない　162館」のように、同じ行に 行っている と 行っていない が並ぶときも オコナウ（全視情協の報告書の点字）
          if (!aux && p1 && isAct(p1) && n1 && n1.surface_form === 'て') return toO();

          const back = [];
          for (let k = i - 1; k >= Math.max(0, i - 12); k--) { const x = tokens[k]; if (/^[、。,.！？!?「」『』（）()]$/.test(x.surface_form) && k < i - 1) break; back.push(k); }
          const dest = back.some(k => tokens[k].pos === '助詞' && /^(に|へ)$/.test(tokens[k].surface_form) && tokens[k - 1] && (tokens[k - 1].pos_detail_2 === '地域' || /(駅|館|場|店|園|所|院|室|家|宅|港|山|海|川|島|国|市|町|村|県|都|府|区|寺|社|校|会場|センター|ホール|現地|そこ|ここ|あそこ|どこ|そちら|こちら|あちら|方)$/.test(tokens[k - 1].surface_form)));
          const ORG = /(市|県|国|府|都|町|村|区|館|局|課|省|庁|団体|協会|連盟|連合|センター|委員会|事務局|政府|自治体|機関|法人|会社|企業|学校|大学|病院|当院|当社|本会|当会|市町村|事業所|施設|事業者|行政|組合|議会|役所|役場|警察|消防)$/;
          // 1) 様子の語＋に（活発に・盛んに・適正に・過度に・速やかに・十分に…）
          if (!aux && p1 && p1.surface_form === 'に' && p2 && /^(活発|盛ん|適正|過度|適切|円滑|迅速|確実|慎重|丁寧|厳正|公正|厳格|頻繁|盛大|速やか|厳重|入念|着実|地道|鋭意|随時|順次|適宜|十分|充分|正確|的確|適法|有効|効率|効果的|重点的|定期的|積極的|継続的|計画的|集中的|自主的|主体的|日常的|恒常的|徹底的|精力的|意欲的|組織的|体系的|段階的|一体的|総合的|中心的|優先的)$/.test(p2.surface_form)) return toO();
          // 2) 「どのように行っている」「〜までに行ってください」「〜ずに行ってください」（忘れずに）
          if (!aux && p1 && p1.surface_form === 'に' && p2 && (/^(よう|ふう|風)$/.test(p2.surface_form) && tokens[i - 3] && /^(どの|この|その|次の|同じ|以下の|下記の)$/.test(tokens[i - 3].surface_form))) return toO();
          if (!aux && p1 && p1.surface_form === 'に' && p2 && p2.surface_form === 'まで' && n1 && n1.surface_form === 'て' && tokens[i + 2] && /^(くださ|下さ)/.test(tokens[i + 2].surface_form)) return toO();
          if (!aux && p1 && p1.surface_form === 'に' && p2 && /^(ず|ないで)$/.test(p2.surface_form) && back.some(k => tokens[k].surface_form === 'を' && isAct(tokens[k - 1]))) return toO();
          // 3) 仕事・催しの語＋は・も・が（相談も行っています・受付は行っていません・活動はすでに行っている）、助詞のない 対策行っています
          if (!dest && !aux) {
            const kt = back.find(k => tokens[k].pos === '助詞' && /^(は|も|が|を|に|へ|で|と|から|まで)$/.test(tokens[k].surface_form));
            if (kt !== undefined && /^(は|も|が)$/.test(tokens[kt].surface_form) && (isAct(tokens[kt - 1]) || (tokens[kt].surface_form !== 'も' && tokens[kt - 1] && ORG.test(tokens[kt - 1].surface_form) && tokens[kt - 1].pos === '名詞'))) return toO();
            if (p1 && isAct(p1) && p1.pos_detail_1 === 'サ変接続' && !(p2 && /^(に|へ)$/.test(p2.surface_form))) return toO();
            // 4) 時の語＋まで・から（キャンペーンを2月末まで行っています、これまで行ってきた）で、を か 団体が・仕事の語は のあるとき
            if (kt !== undefined && /^(まで|から)$/.test(tokens[kt].surface_form) && tokens[kt - 1] && /(年|年度|月|日|末|頭|初め|中旬|下旬|上旬|以降|時|頃|ごろ|これ|今|現在|従来|当日|前日|翌日|週|期間)$/.test(tokens[kt - 1].surface_form) &&
              back.some(k => (tokens[k].surface_form === 'を' && tokens[k].pos === '助詞') || (/^(は|が)$/.test(tokens[k].surface_form) && tokens[k - 1] && (isAct(tokens[k - 1]) || ORG.test(tokens[k - 1].surface_form))))) return toO();
            // 5) 年・年度＋に 行った（令和5年度に行った社会実験、一七九六年に初めて行った）：日曜日に行った のような話しことばは除く
            if (kt !== undefined && tokens[kt].surface_form === 'に' && tokens[kt - 1] && /^(年|年度)$/.test(tokens[kt - 1].surface_form) && tokens[kt - 2] && (tokens[kt - 2].pos_detail_1 === '数' || /^[0-9０-９一二三四五六七八九十〇元]+$/.test(tokens[kt - 2].surface_form))) return toO();
          }
          // 6) 〜をもって・を通じて・に応じて・に基づいて・にわたって 行う（責任をもって行ってください、年間を通じて行っています）
          if (p1 && p1.surface_form === 'て' && p2 && ((/^(もっ|持っ)$/.test(p2.surface_form) && tokens[i - 3] && tokens[i - 3].surface_form === 'を' && tokens[i - 4] && /^(責任|誠意|自信|確信|全力|総力|熱意|節度|余裕|書面|文書|郵便|電話|メール|本日|以上|限り|これ|今回|愛情|真心|責任感)$/.test(tokens[i - 4].surface_form)) ||
            (/^(通じ|通し|応じ|基づい|基い|沿っ|関し|介し|伴っ|ともなっ|際し|先立っ|わたっ|渡っ|当たっ|あたっ|対し|則っ|のっとっ)$/.test(p2.surface_form) && tokens[i - 3] && /^(を|に)$/.test(tokens[i - 3].surface_form)) ||
            (/^(なっ)$/.test(p2.surface_form) && tokens[i - 3] && tokens[i - 3].surface_form === 'と' && tokens[i - 4] && /^(中心|主体|一体|一丸|中核)$/.test(tokens[i - 4].surface_form)))) return toO();
          // 6b) 「オンラインにより行った」「書面により行う」：〜により（手段）のすぐあとの 行う
          if (!aux && p1 && /^(より|よる)$/.test(p1.surface_form) && p2 && p2.surface_form === 'に') return toO();
          // 7) 「保護者の方に行っていただきます」
          if (!aux && p1 && p1.surface_form === 'に' && p2 && /^(方|かた)$/.test(p2.surface_form) && tokens[i - 3] && tokens[i - 3].surface_form === 'の' && tokens[i - 4] && /(者|人|様|さん|皆さん|家族|本人|住民|市民|区民|職員|会員)$/.test(tokens[i - 4].surface_form) && n1 && n1.surface_form === 'て' && tokens[i + 2] && /^(いただ|頂|もら)/.test(tokens[i + 2].surface_form)) return toO();
          // 8) 行った＋仕事の語（令和２年度に行ったアンケート、行った結果、行った箇所）・行っている＋催しの語（日ごろ行っているストレッチ）
          if (!aux && n1 && n1.surface_form === 'た' && tokens[i + 2] && (isAct(tokens[i + 2]) || /^(結果|箇所|内容|成果|実績)$/.test(tokens[i + 2].surface_form)) && !MOVE.test(tokens[i + 2].surface_form) && !/^(記念|帰り|ついで|折|際|時|とき)$/.test(tokens[i + 2].surface_form) && !dest) return toO();
          if (!aux && n1 && n1.surface_form === 'て' && tokens[i + 2] && /^(いる|おり|いた|きた)$/.test(tokens[i + 2].surface_form) && tokens[i + 3] && isAct(tokens[i + 3]) && !dest) return toO();
        }
        if (c === null && !sahen && !actNext && /^オコナ/.test(rd) && !/^行わ/.test(surf) && n1 && /^(て|た|てる|ちゃ)$/.test(n1.surface_form)) return fix(/^オコナ(ッ)/, 'イ$1');
        // 「畑へ麦のあい打ちにでも行った」：へ があるとき、動詞の連用形（打ち・遊び）＋に のときは イク（行く先・目的）
        if (/^オコナ/.test(rd) && !/^行わ/.test(surf) && n1 && /^(て|た|てる|ちゃ)$/.test(n1.surface_form) && !actNext && c !== 'を' &&
          (tokens.slice(Math.max(0, i - 8), i).some((x, k, arr) => x.surface_form === 'へ' && x.pos === '助詞' && !(arr[k + 1] && arr[k + 1].surface_form === 'の')) ||
           (c === 'に' && tokens.slice(Math.max(0, i - 4), i).some((x, k, arr) => x.surface_form === 'に' && x.pos === '助詞' && arr[k - 1] && /[ちきりしびみぎい]$/.test(arr[k - 1].surface_form) && /^(打ち|遊び|買い物|見物|釣り|狩り|迎え|探し|取り|稼ぎ|使い|手伝い|出稼ぎ|見舞い|会い|話し|頼み|謝り|礼|挨拶)$/.test(arr[k - 1].surface_form.replace(/^.*?(あい|相)/, ''))))))
          return fix(/^オコナ(ッ)/, 'イ$1');
        // 「帰って行った」「照らして行った」：て・で のあとの 行く（補助動詞）は イク。「手分けして行った」のように サ変名詞＋して のあとだけ オコナウ
        const teAux = !!(p1 && /^(て|で)$/.test(p1.surface_form) && p1.pos === '助詞' && !(p2 && p2.basic_form === 'する' && tokens[i - 3] && tokens[i - 3].pos_detail_1 === 'サ変接続'));
        if (c === 'を' && !teAux && /^イッ/.test(rd) && !(tokens.slice(Math.max(0, i - 8), i).some(x => x.surface_form === 'に' || x.surface_form === 'へ'))) return fix(/^イ(ッ)/, 'オコナ$1');
        if (c === null && !teAux && actNext && /^イッ/.test(rd)) return fix(/^イ(ッ)/, 'オコナ$1');
        // 「子どもたちが中心になって行っている…活動」「市と協力して行っています」：中心になって・主体となって・協力して・連携して のあとは 行う（広報つくばの点字 オコナッテ）
        if (/^イッ/.test(rd) && p1 && p1.surface_form === 'て' && p2 && (/^(なっ|なり|し)$/.test(p2.surface_form) && tokens[i - 3] && /^(に|と)$/.test(tokens[i - 3].surface_form) && tokens[i - 4] && /^(中心|主体|一体|一丸|母体|窓口|核)$/.test(tokens[i - 4].surface_form)
          || /^(協力|連携|協働|共同|分担|手分け|協議|相談)$/.test(p2.surface_form) || (p2.surface_form === 'し' && tokens[i - 3] && /^(協力|連携|協働|共同|分担|手分け)$/.test(tokens[i - 3].surface_form)))) return fix(/^イ(ッ)/, 'オコナ$1');
        // 「会場見学も随時行っています」：随時・適宜・順次 などのあとの 行う（オコナッテ。随時「行く」とは言わない）
        if (/^イ/.test(rd) && p1 && /^(随時|適宜|常時|順次|適時|随意|定期的に|定期)$/.test(p1.surface_form) && !(p2 && /^(に|へ)$/.test(p2.surface_form))) return fix(/^イ(ッ)?/, 'オコナ$1');
        // 「地域の皆さんに行っていただいています」：人＋に のあとの 行っていただく・行ってもらう は オコナウ（人のところへは「行く」と言わない）
        if (c === 'に' && /^イッ/.test(rd) && p1 && p1.surface_form === 'に' && p2 && /(皆さん|皆様|みなさん|みなさま|方々|業者|職員|事業者|専門家|各自|ボランティア|住民|市民|保護者|本人|ご本人|担当者)$/.test(p2.surface_form) && n1 && n1.surface_form === 'て' && tokens[i + 2] && /^(いただ|もら|くださ|下さ|頂)/.test(tokens[i + 2].surface_form)) return fix(/^イ(ッ)/, 'オコナ$1');
      }
      // 「紙面の右側が空く」「行末が空いてしまう」「手が空いたら」：場所・すき間・手・時間 が 空く は アク（日本点字事情かわら版の点字 ミギガワガ アク）
      if (/^空[いきくけか]/.test(surf) && /^ス/.test(rd) && p1 && /^(が|は|も)$/.test(p1.surface_form) && p2 && /(右側|左側|行末|行頭|紙面|余白|スペース|マス|間隔|すき間|隙間|欄|枠|席|座席|手|時間|部屋|穴|ベッド|定員|ポスト|場所|土地|家|椅子|いす)$/.test(p2.surface_form)) return fix(/^ス/, 'ア');
      // お腹が空いて・道が空いている スイ（席が空く は アク）
      if (/^空[いきくけか]/.test(surf) && /^ア/.test(rd) && p1 && (p1.surface_form === 'が' || (/^(は|も)$/.test(p1.surface_form) && p2 && /^(腹|お腹|おなか|小腹)$/.test(p2.surface_form))) && p2 && /^(腹|お腹|おなか|小腹|道|道路|電車|車内|バス|店|店内|お店|列車|高速|道路|館内)$/.test(p2.surface_form)) return fix(/^ア/, 'ス');
      // 「ただ甘かった」：甘い は アマイ（辞書が うまい と読むことがある）
      if (/^甘/.test(surf) && /^ウマ/.test(rd)) return fix(/^ウマ/, 'アマ');
      // 犬が抱き付いた ダキツク（イダキ は 抱く の改まった言い方）
      if (surf === '抱き' && /^イダキ/.test(rd) && n1 && /^(付|つ|着|締|しめ|上|あげ|かかえ|抱え|寄せ|合|あっ|とめ|止め|起こ|すくめ)/.test(n1.surface_form)) return { surface: surf, kana: 'ダキ', options: ['ダキ', 'イダキ'] };
      // 星が瞬く マタタク（瞬きする は マバタキ）
      if (/^瞬/.test(surf) && /^マバタ/.test(rd) && p1 && p1.surface_form === 'が' && p2 && /(星|灯|光|明かり|ネオン|火|灯火|ともしび|街灯|漁火|星々)$/.test(p2.surface_form)) return fix(/^マバタ/, 'マタタ');
      // 冠を被る カブル（損害を被る は コウムル）
      if (/^被/.test(surf) && /^コー?ウ?ム/.test(rd) && !(p1 && p1.surface_form === 'を' && p2 && /(損害|被害|迷惑|恩恵|損失|罰|影響|打撃|ダメージ|批判|疑い|汚名|不利益|不利|恩|災難|災い|累|嫌疑|損|害|痛手|苦痛|屈辱|侮辱|辱め|非難|天罰|処分|制裁|不便|不都合|負担|被害者|風評被害|罪|傷|障害|差別|偏見|不当な扱い|扱い)$/.test(p2.surface_form)) &&
        !/(損害|被害|損失|迷惑|恩恵|打撃|影響|不利益|ダメージ|災難|汚名|嫌疑)を/.test(tokens.slice(Math.max(0, i - 10), i).map(x => x.surface_form).join(''))) return fix(/^コー?ウ?ム/, 'カブ');
      // 視界が開ける ヒラケル（窓を開ける は アケル）
      if (/^開け/.test(surf) && /^アケ/.test(rd) && p1 && p1.surface_form === 'が' && p2 && /(視界|道|未来|展望|前途|運|運命|眺望|景色|眼前|目の前|海|空|平野|土地|文明|世界|人生|将来|可能性|突破口|活路)$/.test(p2.surface_form)) return fix(/^アケ/, 'ヒラケ');
      // 学生の頃に通った店・足しげく通った カヨウ（道を通った は トオル）
      if (/^通[っいうえわ]/.test(surf) && /^ト(ー|オ)/.test(rd) && !back.some((x, k) => /^(筋|話|声|意味|理屈|道理|理|鼻筋|風|光|電気|電流|法案|議案|案|予算|願い|試験|審査|検査|名|無理|主張|要求|意見|計画|申請)$/.test(x.surface_form) && back[k + 1] && /^(は|が|も)$/.test(back[k + 1].surface_form))) { // 筋はよく通った トオッタ
        // （センター・施設・作業所・デイサービス など福祉の施設も：当センターへ通っていただき カヨッテ。文京区の点字）
        const place = /^(店|学校|教室|塾|病院|ジム|道場|大学|お店|喫茶店|図書館|銭湯|医院|歯医者|美容院|床屋|教会|寺|会社|職場|高校|中学|小学校|幼稚園|保育園|クリニック|整骨院|劇場|映画館|カフェ|バー|酒場|飲み屋|食堂|定食屋|ラーメン屋|そば屋|すし屋|寿司屋|居酒屋|センター|施設|作業所|事業所|デイサービス|デイケア|通所施設|園|学園|療育センター|支援センター|リハビリ|訓練所|養護学校|特別支援学校|盲学校|ろう学校)$/;
        const n2 = tokens[i + 2];
        const n3 = tokens[i + 3];
        if ((n1 && /^(た|て)$/.test(n1.surface_form) && n2 && place.test(n2.surface_form) && !(p1 && p1.surface_form === 'を')) || (p1 && /^(に|へ)$/.test(p1.surface_form) && p2 && place.test(p2.surface_form)) ||
          (n1 && n1.surface_form === 'て' && n2 && /^(た|る|い|いる|いた)$/.test(n2.surface_form) && n3 && place.test(n3.surface_form) && !(p1 && p1.surface_form === 'を')) ||
          back.some(x => /^(足しげく|足繁く|長年|毎日|毎週|毎朝|毎晩|よく|何度も|せっせと|日参|しげく|熱心に|頃に|ころに|時代に)$/.test(x.surface_form) || /^(頃|ころ|時代)$/.test(x.surface_form))) return fix(/^ト(ー|オ)/, 'カヨ');
      }
      // 「犬を放すことは禁止」：放す は ハナス（辞書の ホカス は関西の話しことば。広報なごや区版の点字 ハナス）
      if (/^放[さしすせそっ]/.test(surf) && /^ホカ/.test(rd)) return fix(/^ホカ/, 'ハナ');
      // 反応の鈍さ ニブサ（のろい はふつう仮名で書く）
      if (/^鈍/.test(surf) && t.pos === '形容詞' && /^ノロ/.test(rd)) return fix(/^ノロ/, 'ニブ');
      // 花を摘む ツム（つまむ はふつう仮名か 摘まむ）
      if (/^摘[むまみめもん]/.test(surf) && /^ツマ/.test(rd) && !/^摘ま/.test(surf)) return fix(/^ツマ(.)/, (m, c) => 'ツ' + ({ 'ム': 'ム', 'ミ': 'ミ', 'マ': 'マ', 'メ': 'メ', 'モ': 'モ', 'ン': 'ン' })[c] || ('ツ' + c));
      // 人を見下した ミクダス（町を見下ろす は 見下ろす）
      if (/^見下[さしすせそ]/.test(surf) && p1 && p1.surface_form === 'を' && p2 && /(人|他人|相手|周囲|部下|弱者|女性|男性|男|女|彼|彼女|私|僕|皆|みんな|者|客|庶民|民衆|田舎者|子供|子ども|生徒|後輩|新人|貧しい人|人々|人間|妹|弟|兄|姉|母|父|娘|息子|夫|妻|同僚|上司|仲間|友達|友人|他者|自分|俺|あなた|お前|君|彼ら|女ども|奴|やつ|連中|貧乏人|素人)$/.test(p2.surface_form)) return fix(/^ミオロ/, 'ミクダ');
      // 梅が咲き初めた サキソメタ：咲き・書き・見 のあとの 初める は ソメル
      if (/^初め/.test(surf) && p1 && p1.pos === '動詞' && /^(咲き|書き|見|萌え|色づき|晴れ|明け|染め|恋い)$/.test(p1.surface_form)) return { surface: surf, kana: (rd || 'ソメ').replace(/^ハジメ/, 'ソメ'), options: ['ソメ', 'ハジメ'], attach: true };
      // 煙が立ち上る タチノボル（立ち上がる は タチアガル）
      if (/^立ち上/.test(surf) && p1 && p1.surface_form === 'が' && p2 && /(煙|湯気|炎|火|香り|匂い|におい|霧|土煙|砂煙|雲|陽炎|水蒸気|白煙|黒煙|火の粉|噴煙|蒸気|けむり|火柱|水柱)$/.test(p2.surface_form)) return { surface: surf, kana: rd.replace(/^タチアガ/, 'タチノボ'), options: [rd.replace(/^タチアガ/, 'タチノボ'), rd] };
    }
    // 休む間もなく：動詞のあとの 間もなく は マモ ナク（時を置かずの まもなく は1語）
    if (/^(間もなく|間も無く)$/.test(surf) && p1 && p1.pos === '動詞' && /^(休む|寝る|眠る|息つく|考える|迷う|座る|食べる|振り返る|言う|答える|泣く|驚く)$/.test(p1.surface_form)) return { surface: surf, kana: 'マモ ナク', options: ['マモ ナク', 'マモナク'] };
    // 気持ちよかった・気持ちよさそうに：キモチ ヨカッタ
    if (/^気持ち(よ|良)/.test(surf) && t.pos === '形容詞' && /^キモチヨ/.test(t.reading || '')) { const k = t.reading.replace(/^キモチヨ/, 'キモチ ヨ'); return { surface: surf, kana: k, options: [k, t.reading] }; }
    // 来る日も来る日も クル（来る十日 は キタル）
    if (surf === '来る' && t.pos === '連体詞' && n1 && n1.surface_form === '日' && tokens[i + 2] && tokens[i + 2].surface_form === 'も') return { surface: '来る', kana: 'クル', options: ['クル', 'キタル'] };
    // 芝居を観に行った ミニ（観 を カン と読まない）
    if (surf === '観' && t.pos === '名詞' && n1 && n1.surface_form === 'に' && tokens[i + 2] && /^(行|来|出かけ|いく|くる|き)/.test(tokens[i + 2].surface_form)) return { surface: '観', kana: 'ミ', options: ['ミ', 'カン'] };
    // 「妾は〜じゃ」「妾なのじゃ」：じゃ・のう・ぞえ などの話し方の文の 妾 は ワラワ（自分を言う語。メカケ ではない）
    if (surf === '妾' && n1 && /^(は|が|も|こそ|の|に|を|な|で|じゃ)$/.test(n1.surface_form) && /(じゃ|のう|ぞえ|ぞよ|であろう|おる|おらぬ|ておる|しておる|ぬ。|わらわ)/.test(tokens.slice(i + 1, i + 14).map(x => x.surface_form).join(''))) return { surface: surf, kana: 'ワラワ', options: ['ワラワ', 'メカケ'] };
    // 「花の都」「音楽の都ウィーン」：〜の都 で文が終わるか、地名が続くものは ミヤコ（国の都・東京の都 は除く）
    if (surf === '都' && t.pos === '名詞' && p1 && p1.surface_form === 'の' && p2 && p2.pos === '名詞' && !/(国|県|区|市|東京|首|府|道|町|村|政府)$/.test(p2.surface_form) && (!n1 || /^[ァ-ヺー]{2,}/.test(n1.surface_form) || /^[。、！？」』）\s　]/.test(n1.surface_form))) return { surface: '都', kana: 'ミヤコ', options: ['ミヤコ', 'ト'] };
    // ---- 漢字1字の語（点訳の間違い一覧 2026年12月・振り仮名コーパス）----
    // 助詞の前でひとつだけで使う1字の語は、辞書がまれな読み（柵 シガラミ、獣 シシ、琴 キン）を選ぶことがあるので、ふつうの読みにする
    if (t.pos === '名詞' && surf.length === 1 && /^[一-鿿]$/.test(surf) && n1 && (n1.pos === '助詞' || n1.pos === '記号' || n1.pos === '助動詞') &&
      !(p1 && p1.pos === '名詞' && /[一-鿿々ァ-ヺー]$/.test(p1.surface_form) && !p1.isNumber) && !(p1 && p1.isNumber) && !(p1 && p1.pos === '接頭詞')) {
      const ONE = { __proto__: null, '裡': 'ウチ', '柵': 'サク', '獣': 'ケモノ', '甕': 'カメ', '瓶': 'カメ', '鋸': 'ノコギリ', '厄': 'ヤク', '碑': 'ヒ', '蓮': 'ハス', '灸': 'キュー', '轡': 'クツワ', '緒': 'オ', '妾': 'メカケ',
        '梁': 'ハリ', '琴': 'コト', '雄': 'オス', '雌': 'メス', '民': 'タミ', '姑': 'シュートメ', '鼓': 'ツヅミ', '庵': 'イオリ', '鯱': 'シャチホコ', '茸': 'キノコ', '渓': 'タニ', '溪': 'タニ', '嚢': 'フクロ', '礎': 'イシズエ', '杖': 'ツエ', '鞭': 'ムチ', '櫂': 'カイ', '桶': 'オケ', '樽': 'タル', '臼': 'ウス', '杵': 'キネ', '鍬': 'クワ', '鋤': 'スキ', '鎌': 'カマ', '斧': 'オノ', '錐': 'キリ', '鑿': 'ノミ', '鏝': 'コテ', '笊': 'ザル', '箕': 'ミ', '杓': 'シャク' };
      // 「官・民が連携」「民・官」：ミン
      if (surf === '民' && (/(官|公|国)[^一-鿿ぁ-んァ-ヺ。、]*$/.test(tokens.slice(Math.max(0, i - 3), i).map(x => x.surface_form).join('')) || /^[^一-鿿ぁ-んァ-ヺ。、]+(官|公)/.test(tokens.slice(i + 1, i + 4).map(x => x.surface_form).join('')))) return { surface: surf, kana: 'ミン', options: ['ミン', 'タミ'] };
      if (ONE[surf] && t.reading !== ONE[surf] && !(surf === '瓶' && t.reading === 'ビン')) return { surface: surf, kana: ONE[surf], options: [ONE[surf], t.reading || surf] };
      const nx2 = tokens[i + 2], nxs = tokens.slice(i + 1, i + 5).map(x => x.surface_form).join(''), pre = tokens.slice(Math.max(0, i - 4), i).map(x => x.surface_form).join('');
      const pick = (k, alt) => ({ surface: surf, kana: k, options: [k, alt || t.reading || surf] });
      // 都へ上る・花の都 ミヤコ（都が発表・都の施設 は ト）
      // 「都・道・府・県」「市・区・町・村」：並べた1字の行政の単位は音読み（ドー、チョー、ソン）
      const ADM = { __proto__: null, '都': 'ト', '道': 'ドー', '府': 'フ', '県': 'ケン', '市': 'シ', '区': 'ク', '町': 'チョー', '村': 'ソン', '郡': 'グン' };
      if (ADM[surf]) {
        const isMk = x => x && x.pos === '記号' && !/^[。、]$/.test(x.surface_form);
        let a = i - 1; while (a >= 0 && isMk(tokens[a])) a--;
        let b = i + 1; while (b < tokens.length && isMk(tokens[b])) b++;
        if ((a < i - 1 && tokens[a] && ADM[tokens[a].surface_form]) || (b > i + 1 && tokens[b] && ADM[tokens[b].surface_form])) return pick(ADM[surf], t.reading || surf);
      }
      // 「都・道・府・県」「国や都」「都の事例」は ト
      if (surf === '都' && (/^[^一-鿿ぁ-んァ-ヺ。、]*(道|府|県)/.test(nxs) || /(国|県|区|市|道|府)(や|と|、)?$/.test(pre.replace(/[^一-鿿ぁ-んァ-ヺ、]/g, '')))) return pick('ト', 'ミヤコ');
      if (surf === '都' && !/^(が|は|の)?(発表|公表|調査|予算|条例|施策|事業|職員|知事|議会|庁|内|立|民|施設|制度|補助|支援|担当|計画|方針|要請|指針|基準|所管|管理|方針|対策|負担|水道|交通|教育|福祉|保健|健康|防災|都市|事例|取り組み|取組|対応|担当者|動向|例|状況|判断|見解|試算|推計|統計|データ|資料|報告|会議|委員会|ホームページ|ガイドライン|モデル|審議会|局|部|課|職|機関|所有|管轄|主催|主導|認定|指定|登録|助成|補助金|交付金|予算案|議員|選挙|政策|行政|決定|実施|運営|設置|給付|支給|交付|委託|指導|監査|承認|許可|算定|徴収|貸与|貸付|整備|定め|決め|行う|行っ|行い)/.test(nxs)) return pick('ミヤコ', 'ト'); // 「都が決定した方」（文京区の点字 トガ）
      // 米の値段 コメ（米大統領・米政府・米軍 は ベイ）
      if (surf === '米' && !/^(が|は|の|と|も)?(大統領|政府|国務|軍|議会|側|国防|当局|紙|企業|メディア|株|経済|景気|連邦|中央|商務|財務|国民|大使|政権|国|首脳|司法|民主|共和|上院|下院|情報|海軍|空軍|陸軍)/.test(nxs) && !/(日|中|英|露|欧|対|訪|在|全)$/.test(pre)) return pick('コメ', 'ベイ');
      // 広場に市が立つ イチ（市が発表 は シ）
      if (surf === '市' && /^(が|の)(立|開か|開い|開く|並|賑|にぎ|出|たつ)/.test(nxs)) return pick('イチ', 'シ');
      // 器の縁 フチ（縁がある・縁を切る は エン）
      if (surf === '縁' && (/(器|皿|茶碗|カップ|コップ|鍋|机|池|井戸|崖|帽子|眼鏡|めがね|瓶|湯呑み|椀|窓|屋根|道|川|穴|額|テーブル|盆|桶|鉢|釜|壺|湯船|浴槽|プール|舞台|ベッド|布団|ふとん|画面|紙|ページ|目|唇|まぶた|耳)の$/.test(pre) || /^(が|を)(欠け|欠|割れ|取|塗|囲|なぞ|ふち|かじ)/.test(nxs) || /^(に)(腰|座|すわ|手|つかま|指|口|唇|立)/.test(nxs))) return pick('フチ', 'エン');
      // 次の角を曲がる カド、牛の角 ツノ（三角形の角 は カク）
      if (surf === '角') {
        if (/(牛|鹿|しか|羊|ひつじ|サイ|鬼|ヤギ|山羊|カブトムシ|かぶと虫|動物|トナカイ|カモシカ|ガゼル|雄牛|水牛|竜|龍|悪魔)の$/.test(pre) || /^(が|を)(生え|はえ|出|伸び|突き|振り|折|立て)/.test(nxs)) return pick('ツノ', 'カク');
        if (/(三角形|四角形|多角形|図形|正方形|長方形|台形|平行四辺形|ひし形|五角形|六角形)の$/.test(pre) || /^(の)(大きさ|二等分|和|度|数)/.test(nxs)) return null;
        if (/^(を)(曲が|まが|折れ|左|右)/.test(nxs) || /(次の|その|あの|この|道の|通りの|机の|部屋の|建物の|店の|曲がり|四つ|町の|廊下の|箱の|テーブルの|屋根の|壁の|家の)$/.test(pre) || /^(に)(立|あ|店|ぶつ|頭|置|ある)/.test(nxs) || /^(が)(立|取れ|とれ)/.test(nxs)) return pick('カド', 'カク');
      }
      // 額に汗 ヒタイ（金額の額・額に入れる は ガク）
      if (surf === '額' && (/^(に|の|を|が|と|から)(汗|しわ|皺|傷|怪我|けが|ケガ|手|髪|前髪|生え際|当て|あて|押し|押さ|抑|支え|ささえ|つけ|付け|ぶつ|こぶ|キス|触|かか|寄せ|集め|広|狭|はげ|禿|小突|突|拭|ぬぐ|叩|たた|撫|なで|打|割|濡|ぬれ|抜け|胸|腹|頬|顔|目|鼻|眉|まゆ|頭|首|肩|こめかみ|青筋|筋|冷|熱|ほてり|火照|古傷|生傷|帽子|鉢巻|はちまき|あたり|辺り|真ん中|中央|上へ|上に)/.test(nxs) ||
        /(汗ばんだ|広い|狭い|秀でた|白い|青白い|蒼白い|手で|指で|両手で|片手で|掌で|手のひらで|(女|男|彼|彼女|母|父|娘|息子|妻|夫|私|僕|俺|自分|老人|少年|少女|子供|子ども|兄|姉|弟|妹|顔|相手|その子|あの子)の)$/.test(pre))) return pick('ヒタイ', 'ガク'); // 額を小突かれ・額と胸に負傷・女の額（小説の点字 ヒタイ）
      // 的の中心を狙う・的を射る マト
      if (surf === '的' && !(p1 && /^(名詞|動詞|形容詞|助動詞)$/.test(p1.pos)) && !(p1 && /[一-鿿々]$/.test(p1.surface_form)) && /^(の|を|に|が|は|と)/.test(nxs)) return pick('マト', 'テキ');
      // 守りの要となる カナメ（要は ヨー）
      if (surf === '要' && p1 && p1.surface_form === 'の' && /^(と|だ|で|に|を|が)/.test(nxs) && !/^(が|は)(ある|あり|ない|なく)/.test(nxs)) return pick('カナメ', 'ヨー');
      // 三角形の辺 ヘン
      if (surf === '辺' && (/(三角形|四角形|多角形|図形|正方形|長方形|台形|平行四辺形|ひし形|五角形|六角形|直角三角形)の$/.test(pre) || /^(の)(長さ)/.test(nxs))) return pick('ヘン', 'アタリ');
      // 血圧の値 アタイ（値が張る・値を下げる は ネ）
      if (surf === '値' && (/(血圧|血糖|数|検査|測定|変数|関数|平均|最大|最小|目標|基準|計測|数式|式|xの|yの|pH|濃度|温度|指数|成績|偏差)の$/.test(pre) || /^(を)(求め|代入|計算|測|読み取)/.test(nxs) || /^(が)(大き|小さ|高い|低い|高く|低く|正|負)/.test(nxs) && !/^(が)(高い|高く)/.test(nxs) || /^(に)(する|なる)/.test(nxs))) return pick('アタイ', 'ネ');
      // 貴族の館 ヤカタ
      if (surf === '館' && /(貴族|領主|城主|主人|魔女|伯爵|殿様|王|長者|大名|豪族|武家|将軍|公爵|侯爵|男爵|吸血鬼|魔王|主|あるじ|大きな|古い|広い|立派な|その|あの|丘の上の|森の)の?$/.test(pre)) return pick('ヤカタ', 'カン');
      // 着物の柄 ガラ、傘の柄 エ
      if (surf === '柄') {
        const win = tokens.slice(Math.max(0, i - 15), i + 6).map(x => x.surface_form).join('');
        if (/(傘|包丁|ナイフ|刀|斧|鍬|ほうき|箒|ひしゃく|柄杓|筆|鎌|槍|ハンマー|金槌|スコップ|フライパン|鍋|太刀|短刀|杓子|団扇|うちわ|扇|鉾|矛|鞭)の$/.test(pre) ||
          /槍|穂先|刀|太刀|斧|鎌|鍬|鋤|傘|包丁|ナイフ|握|にぎ|鞘|刃|葉は|葉の|葉身|小葉|托葉|葉柄/.test(win)) return pick('エ', 'ガラ');
        return pick('ガラ', 'エ');
      }
      // 契約書に印を押す イン
      if (surf === '印' && /^(を)(押|捺|突|つく)/.test(nxs)) return pick('イン', 'シルシ');
      // 弦：弓の弦 ツル、楽器の弦 ゲン
      if (surf === '弦') { const win = tokens.slice(Math.max(0, i - 20), i + 12).map(x => x.surface_form).join(''); return /弓|矢|射/.test(win) ? pick('ツル', 'ゲン') : pick('ゲン', 'ツル'); }
      // 首をすくめる クビ（一首 は シュ）
      if (surf === '首' && t.reading !== 'クビ' && !(p1 && (p1.isNumber || /^[一二三四五六七八九十百何数]$/.test(p1.surface_form)))) return pick('クビ', 'シュ');
      // 青い網を掛ける アミ
      if (surf === '網' && t.reading !== 'アミ') return pick('アミ', 'モー');
      // 仏の顔 ホトケ（仏政府 は フツ）
      if (surf === '仏' && !/^(が|は|の|と)?(政府|大統領|軍|紙|国|語|側|首相|当局|企業|外相|議会)/.test(nxs)) return pick('ホトケ', 'フツ');
      // 明の時代 ミン、清の時代 シン、秦の始皇帝 シン
      // 晋の文公・斉の桓公・秦の穆公 のように 国＋の＋1、2字＋公・王・侯 も国の名（シン・セイ）
      if ((/^(明|清|秦|宋|唐|元|漢|隋|晋|魏|呉|蜀)$/.test(surf) && /^(の)(時代|皇帝|王朝|朝|国|始皇帝|都|太祖|世祖|聖祖|高祖|太宗|代|末|初め|滅亡|建国|軍|使者|商人|文化|官僚|宮廷|歴史|[一-鿿]{1,2}(帝|宗)(?![一-鿿]))/.test(nxs)) ||
        (/^(明|清|秦|宋|唐|漢|隋|晋|魏|呉|蜀|斉|楚|趙|燕|衛|魯)$/.test(surf) && /^(の)([一-鿿]{1,2}(公|王|侯|帝)(?![一-鿿])|王(?![一-鿿])|将軍|宰相|首都|領土|君主|国君|公子|太子)/.test(nxs))) {
        const C = { __proto__: null, '明': 'ミン', '清': 'シン', '秦': 'シン', '宋': 'ソー', '唐': 'トー', '元': 'ゲン', '漢': 'カン', '隋': 'ズイ', '晋': 'シン', '魏': 'ギ', '呉': 'ゴ', '蜀': 'ショク', '斉': 'セイ', '楚': 'ソ', '趙': 'チョー', '燕': 'エン', '衛': 'エイ', '魯': 'ロ' };
        return pick(C[surf]);
      }
      // 病院の新しい棟 トー（棟上げ・棟木 は ムネ）
      if (surf === '棟' && t.reading !== 'トー' && /(新しい|古い|東の|西の|南の|北の|別の|隣の|病院の|学校の|校舎の|研究所の|大学の|工場の|施設の|団地の|マンションの|アパートの|住宅の)$/.test(pre)) return pick('トー', 'ムネ');
      // 歩を進める ホ
      if (surf === '歩' && /^(を)(進|運|緩|止|早|揃|そろ|合わ|踏み)/.test(nxs)) return pick('ホ', 'フ');
    }
    // ---- 前後で決める熟語の読み（点訳の間違い一覧 2026年12月）----
    // 天照大神：アマテラス オオミカミ
    if (surf === '大神' && p1 && /天照$/.test(p1.surface_form)) return { surface: '大神', kana: 'オオミカミ', options: ['オオミカミ', 'ダイジン'], brk: true };
    // 上方落語・上方歌舞伎：カミガタ
    if (surf === '上方' && n1 && /^(落語|歌舞伎|文化|言葉|料理|漫才|芸能|芸人|商人|舞|唄|浄瑠璃|文学|絵|風)/.test(n1.surface_form)) return { surface: '上方', kana: 'カミガタ', options: ['カミガタ', 'ジョーホー'] };
    // 市場：野菜や魚を売り買いする所は イチバ（朝の市場で野菜を買う）。市場経済・株式市場 など は シジョー
    if (surf === '市場' && !(n1 && n1.pos === '名詞' && !/^(非自立)$/.test(n1.pos_detail_1))) {
      const win = tokens.slice(Math.max(0, i - 8), i + 8).map(x => x.surface_form).join('');
      if (/野菜|魚|果物|青物|朝の|朝市|買|売り|売っ|歩|店|屋台|露店|並ん|賑わ|にぎわ|出かけ|通っ|仕入|競り|せり|築地|豊洲|卸/.test(win) && !/経済|株|価格|規模|シェア|原理|動向|開拓|調査|参入|金融|為替|債券|労働|国内|海外|国際|世界/.test(win)) return { surface: '市場', kana: 'イチバ', options: ['イチバ', 'シジョー'] };
    }
    // 大勢：人がおおぜい は オオゼイ。「大勢に影響」「大勢が決する」は タイセイ
    if (surf === '大勢' && !(n1 && /^(に|が|は|を)$/.test(n1.surface_form) && tokens[i + 2] && /^(影響|決|判明|変わ|傾|占|定ま|逆転)/.test(tokens[i + 2].surface_form))) return { surface: '大勢', kana: 'オオゼイ', options: ['オオゼイ', 'タイセイ'] };
    // 宝物：タカラモノ。宝物殿・宝物館・宝物庫 は ホーモツ
    if (surf === '宝物' && !(n1 && /^(殿|館|庫|蔵|展|類|帳|目録)/.test(n1.surface_form)) && !(p1 && /^(御|ご|お)$/.test(p1.surface_form))) return { surface: '宝物', kana: 'タカラモノ', options: ['タカラモノ', 'ホーモツ'] }; // 宝物展・御宝物 は ホーモツ
    // 天草：熊本の地名は アマクサ（海藻は テングサ）
    if (surf === '天草' && ((n1 && /^(諸島|市|四郎|灘|五橋|下島|上島|町|郡|の乱|地方|空港)/.test(n1.surface_form)) || (p1 && /(熊本|県|九州)/.test(p1.surface_form)) || (p2 && /(熊本|県)/.test(p2.surface_form)))) return { surface: '天草', kana: 'アマクサ', options: ['アマクサ', 'テングサ'] };
    // 細々と：した・する は コマゴマ、暮らす・続く は ホソボソ
    if (surf === '細々' && n1 && n1.surface_form === 'と') { const k = tokens[i + 2] && /^(し|す|せ)/.test(tokens[i + 2].surface_form) ? 'コマゴマ' : 'ホソボソ'; return { surface: '細々', kana: k, options: [k, k === 'コマゴマ' ? 'ホソボソ' : 'コマゴマ'] }; }
    // 気風のよい・いい：キップ
    if (surf === '気風' && n1 && /^(の|が)$/.test(n1.surface_form) && tokens[i + 2] && /^(よい|良い|いい|良さ|よさ)/.test(tokens[i + 2].surface_form)) return { surface: '気風', kana: 'キップ', options: ['キップ', 'キフー'] };
    // 3月末：数のあとの 月末 は ガツマツ
    if (surf === '月末' && p1 && p1.isNumber) return { surface: '月末', kana: 'ガツマツ', options: ['ガツマツ'], attach: true };
    // カルデラ湖：カタカナの語のあとの 湖 は コ
    if (surf === '湖' && p1 && /^[ァ-ヺー]{2,}$/.test(p1.surface_form) && !(n1 && n1.pos === '名詞')) return { surface: '湖', kana: 'コ', options: ['コ', 'ミズウミ'], attach: true };
    // ---- 連濁・訓読みの語につく字（点訳の間違い一覧 2026年12月）----
    // 動詞の連用形（踊り・攻め・飲み・炒め・探し）か、送り仮名で終わる名詞（雪解け・隠れ）
    const renyo = x => x && ((x.pos === '動詞' && /^連用/.test(x.conjugated_form || '') && x.pos_detail_1 !== '非自立') || (x.pos === '名詞' && /[一-鿿々][りめいちぎきしけれみびえせじひにねへべぜげで]$/.test(x.surface_form)));
    const kanaOnly = x => x && /^[ぁ-ゖァ-ヺー]+$/.test(x.surface_form);
    const plainNoun = x => x && x.pos === '名詞' && !/^(数|代名詞|非自立)$/.test(x.pos_detail_1) && x.pos_detail_2 !== '助数詞' && !x.isNumber;
    const pr = t.pronunciation && t.pronunciation !== '*' ? t.pronunciation : (t.reading || '');
    if (p1 && t.pos === '名詞' && t.pos_detail_1 === '接尾') {
      // 踊り手 オドリテ、攻め手、聴き手（辞書は シュ）
      if (surf === '手' && pr === 'シュ' && renyo(p1)) return { surface: surf, kana: 'テ', options: ['テ', 'シュ'], attach: true };
      // 炒め物 イタメモノ、探し物、汚れ物（辞書は ブツ）
      if (surf === '物' && /^ブツ/.test(pr) && renyo(p1)) return { surface: surf, kana: 'モノ', options: ['モノ', 'ブツ'], attach: true };
      // 飲み水 ノミミズ、雪解け水（辞書は スイ）
      if (surf === '水' && pr === 'スイ' && renyo(p1)) return { surface: surf, kana: 'ミズ', options: ['ミズ', 'スイ'], attach: true };
      // 水場 ミズバ、踏み場、近場、隠れ場、工事場（辞書は ジョー）
      if (surf === '場' && pr === 'ジョー' && (renyo(p1) || /^(水|近|深|足|広|工事|炊事|仕事|釣り|遊び|盛り|修羅|正念|墓|狩り|漁|稼ぎ|岩|砂|石|木|穴|隠れ|逃げ|休み|溜まり|たまり|置き|売り|乗り|洗い|物干し)$/.test(p1.surface_form))) return { surface: surf, kana: 'バ', options: ['バ', 'ジョー'], attach: true };
      // きつね色 キツネイロ、焼き色、珊瑚色（辞書は ショク）
      if (surf === '色' && pr === 'ショク' && (kanaOnly(p1) || renyo(p1) || /^(珊瑚|桃|茶|栗|鼠|藤|桜|若草|萌黄|卵|墨|土|灰|空|海|柿|山吹|朱|紅|小麦|象牙|琥珀|飴|鉛|錆|黄土|肌|乳白|狐|鳶|鶯|玉虫|虹|好み|葡萄|蜜柑|檸檬|苺|薔薇|菫|桔梗|若葉|鉄|銅|金|銀|黄金|緑|紫|橙|水|雪|血|炎|夕焼け|朝焼け|飴|蜂蜜|小豆|抹茶|生成り|麦わら|枯れ葉|枯葉)$/.test(p1.surface_form))) return { surface: surf, kana: 'イロ', options: ['イロ', 'ショク'], attach: true };
      // 格上 カクウエ（辞書は ジョー）。一番上・斜め上 は区切って ウエ（点訳ナビゲーター ナナメ■ウエ、点字データ ナナメ ウエ 11：0・ナナメ シタ 3：1）
      if (/^(上|下)$/.test(surf) && /^(ジョー|カ|ゲ)$/.test(pr) && /^(格|斜め|ななめ|一番|いちばん|真|目|年|左斜め|右斜め)$/.test(p1.surface_form.replace(/^(右|左)(?=斜め)/, ''))) {
        const k = surf === '上' ? 'ウエ' : 'シタ';
        return /^(一番|いちばん|斜め|ななめ|左斜め|右斜め)$/.test(p1.surface_form) ? { surface: surf, kana: k, options: [k], brk: true } : { surface: surf, kana: k, options: [k], attach: true };
      }
      // 道真公：人名のあとの 公 は コー（区切る）
      if (surf === '公' && (p1.pos_detail_2 === '人名' || p1.nameWord)) return { surface: '公', kana: 'コー', options: ['コー', 'オオヤケ'] };
    }
    if (surf === '公' && p1 && (p1.pos_detail_2 === '人名' || p1.nameWord)) return { surface: '公', kana: 'コー', options: ['コー', 'オオヤケ'], brk: true };
    // 名詞のあとの 会社・不足・好き・菓子・部屋・暮らし・日和・時計・払い・撮り・彫り・酢・雲・避け は、にごって前に続ける
    // （証券会社 ショーケンガイシャ、人手不足 ヒトデブソク、映画好き エイガズキ、焼き菓子 ヤキガシ、相撲部屋 スモーベヤ）
    const REN = { __proto__: null, '会社': 'ガイシャ', '不足': 'ブソク', '好き': 'ズキ', '菓子': 'ガシ', '部屋': 'ベヤ', '暮らし': 'グラシ', '日和': 'ビヨリ', '時計': 'ドケイ',
      '払い': 'バライ', '撮り': 'ドリ', '彫り': 'ボリ', '酢': 'ズ', '雲': 'グモ', '避け': 'ヨケ', '除け': 'ヨケ' };
    if (REN[surf] && p1 && ((plainNoun(p1) && p1.pos_detail_1 !== '副詞可能') || (renyo(p1) && /^(菓子|時計|撮り|彫り)$/.test(surf)) || (/^(暮らし)$/.test(surf) && p1.pos_detail_2 === '助数詞')) &&
      !(p1.pos_detail_1 === '固有名詞' && surf === '会社') && !/^(過|大|お|御)$/.test(p1.surface_form) && !(n1 && n1.pos === '名詞' && surf === '好き') && !(surf === '好き' && /^(なんでも|何でも|一番|大変|本当|とても|すごく|両方|どちらも|どっちも|全部|みんな)$/.test(p1.surface_form)) &&
      !(t.pos === '動詞' && n1 && /^(て|た|だ|ない|ず|ぬ|られ|させ|ます|まし|よう|ろ|たい|たく|ながら|つつ)/.test(n1.surface_form))) { // 何でも避けて ヨケテ、1年暮らした クラシタ（区切る）
      return { surface: surf, kana: REN[surf], options: [REN[surf], t.reading || surf], attach: true };
    }
    // 雪深い・愛情深い ユキブカイ、根気強く コンキヅヨク：名詞のあとの 深い・強い（決まった組み合わせ）
    if (t.pos === '形容詞' && /^深/.test(surf) && p1 && /^(雪|山|欲|罪|情け|情|慎み|趣|愛情|なじみ|馴染み|用心|注意|執念|疑い|思慮|興味|意味|信心|根|奥|草|毛|業|嫉妬|懐|思い|慈悲|恨み|味わい|印象|感慨|由緒|故郷|縁|森|霧|闇|夜)$/.test(p1.surface_form) && /^フカ/.test(t.reading || '')) {
      const k = t.reading.replace(/^フカ/, 'ブカ'); return { surface: surf, kana: k, options: [k, t.reading], attach: true };
    }
    if (t.pos === '形容詞' && /^強/.test(surf) && p1 && /^(根気|粘り|心|力|我慢|辛抱|忍耐|根|手|運|気|意志|責任感|押し|負けん気)$/.test(p1.surface_form) && /^ツヨ/.test(t.reading || '')) {
      const k = p1.surface_form === '手' ? t.reading.replace(/^ツヨ/, 'ゴワ') : t.reading.replace(/^ツヨ/, 'ヅヨ'); return { surface: surf, kana: k, options: [k, t.reading], attach: true };
    }
    // 痛み止め・咳止め・酔い止め イタミドメ（決まった組み合わせ）
    if (surf === '止め' && p1 && /^(痛み|咳|せき|酔い|日焼け|滑り|雇い|下痢|血|足|歯|口|通行|かゆみ|痒み|錆|さび|色|虫|腐れ|吐き気|鼻血|出血|化膿|炎症|熱|汗|泥)$/.test(p1.surface_form)) return { surface: surf, kana: 'ドメ', options: ['ドメ', 'トメ'], attach: true };
    // 夕暮れ時・昼時 ヒルドキ（決まった組み合わせ）
    if (surf === '時' && p1 && /^(夕暮れ|昼|食事|梅雨|夕飯|昼飯|朝飯|晩飯|晩ご飯|昼ご飯|引け|書き入れ|帰り|寝|おやつ|稼ぎ|刈り入れ|潮|食べ|飲み|昼食|夕食|朝食|子供|入れ|植え|取り入れ)$/.test(p1.surface_form) && !(p2 && p2.isNumber) &&
      !(p1.surface_form === '入れ' && p2 && /^(雇|受け|受|借|仕|買|繰|組|乗|乗り|申し|申|預け|預|払|振|差し|差|取|立|出)$/.test(p2.surface_form))) /* 雇入れ時 ヤトイイレジ（データ 6：0） */ return { surface: surf, kana: 'ドキ', options: ['ドキ', 'ジ'], attach: true };
    // 寅年 トラドシ：干支のあとの 年
    if (surf === '年' && p1 && /^(子|丑|寅|卯|辰|巳|午|未|申|酉|戌|亥)$/.test(p1.surface_form)) return { surface: surf, kana: 'ドシ', options: ['ドシ', 'ネン'], attach: true };
    // 村中・クラス中・教室中 ムラジュー：場所や仲間の語のあとの 中（が・の・に・を が続く）
    if (surf === '中' && t.pos_detail_1 === '接尾' && p1 && n1 && /^(が|の|に|を|で|へ)$/.test(n1.surface_form) &&
      /^(村|町|街|家|島|国|体|からだ|部屋|学校|教室|クラス|会社|町内|校内|世界|日本|県|市|屋敷|城|寺|森|山|庭|船|列車|電車|店|病院|会場|職場|家族|親戚|一族|近所|地域|社内|宿|旅館|団地|劇場|館内|車内|機内|艦内|船内|校舎|事務所|工場|村内|園内|顔|頭|口|胸|背中|足|手|指|そこら|そこいら|あたり|辺り)$/.test(p1.surface_form)) return { surface: surf, kana: 'ジュー', options: ['ジュー', 'チュー'], attach: true };
    if (/^(村中|島中)$/.test(surf) && n1 && /^(が|の|に|を|で)$/.test(n1.surface_form)) { const k = surf === '村中' ? 'ムラジュー' : 'シマジュー'; return { surface: surf, kana: k, options: [k] }; }
    if (/^(町中|街中)$/.test(surf) && n1 && (n1.surface_form === 'が' || (n1.surface_form === 'の' && tokens[i + 2] && /^(人|人々|皆|みんな|者|噂|評判|子供|子ども|若者)$/.test(tokens[i + 2].surface_form)))) return { surface: surf, kana: 'マチジュー', options: ['マチジュー', 'マチナカ'] };
    if (surf === '家中' && n1 && /^(を|に|で)$/.test(n1.surface_form)) return { surface: surf, kana: 'イエジュー', options: ['イエジュー', 'カチュー'] };
    // たし算・ひき算 タシザン、内履き ウチバキ、囲炉裏端 イロリバタ、一目惚れ ヒトメボレ、釣り人 ツリビト
    if (surf === '算' && p1 && /^(たし|ひき|かけ|わり|足し|引き|掛け|割り|かけ算)$/.test(p1.surface_form)) return { surface: surf, kana: 'ザン', options: ['ザン', 'サン'], attach: true };
    if (/^(履き|ばき)$/.test(surf) && p1 && /^(内|外|上|下)$/.test(p1.surface_form)) return { surface: surf, kana: 'バキ', options: ['バキ', 'ハキ'], attach: true };
    if (surf === '端' && p1 && /^(囲炉裏|炉|井戸|川|道|池|堀|海|浜|磯|線路|土手)$/.test(p1.surface_form)) return { surface: surf, kana: 'バタ', options: ['バタ', 'ハシ'], attach: true };
    if (/^(惚れ|ぼれ)$/.test(surf) && p1 && p1.surface_form === '一目') return { surface: surf, kana: 'ボレ', options: ['ボレ'], attach: true };
    if (surf === '人' && p1 && /^(釣り|旅|世捨て|罪|狩り|歌|盗|遊び|商い|勤め)$/.test(p1.surface_form) && /^(釣り|旅|世捨て|罪|狩り|歌)$/.test(p1.surface_form)) return { surface: surf, kana: 'ビト', options: ['ビト', 'ジン', 'ニン'], attach: true };
    // 大けが・大荒れ・大騒動 オオ：訓読みの語や送り仮名のある語の前の 大 は オオ
    if (surf === '大' && t.pos === '接頭詞' && n1 && (n1.pos === '名詞' || (n1.pos === '動詞' && /^連用/.test(n1.conjugated_form || ''))) && (/^(けが|さわぎ|あれ|あばれ|ばけ|わらい|もり|あたり|はずれ|いそぎ|あわて|げんか|そうじ|しごと|ぶろしき|ぶり|どろぼう|うそ|まちがい|まじめ|はしゃぎ|もうけ|やけど|ずもう|ごえ|がら|もの|かぜ|あめ|ゆき|なみ|みず)$/.test(n1.surface_form) || /[一-鿿][ぁ-ゖ]+$/.test(n1.surface_form) ||
      /^(丼|匙|騒動|喧嘩|怪我|掃除|仕事|一番|晦日|道具|声|雪|雨|嵐|波|太鼓|鍋|皿|釜|型|物|柄|筋|粒|部屋|広間|通り|岩|蛇|坂|風|船|相撲|旦那|入り|勝ち|負け|番狂わせ|盛り|当たり|外れ|振る舞い|掛かり|事|股|口|目玉|音|火事|水|潮|時化|空|穴|木|熊|鷲|鯨|蛸|手|技|台所|家族|所帯)$/.test(n1.surface_form))) return { surface: '大', kana: 'オオ', options: ['オオ', 'ダイ', 'タイ'] };
    // 小枝・小葱 コ：訓読みの語の前の 小 は コ
    if (surf === '小' && t.pos === '接頭詞' && pr === 'ショー' && n1 && n1.pos === '名詞' && (kanaOnly(n1) ||
      /^(枝|葱|匙|径|道|石|鳥|舟|船|川|山|屋|声|雨|雪|銭|袋|皿|箱|魚|骨|窓|部屋|指|鼻|耳|腹|波|島|池|橋|麦|豆|手|犬|猫|馬|鹿|熊|虫|蝿|蜘蛛|鬼|僧|娘|姓|作|首|指|股|突き|刀|太刀|判|銭|遣い|走り|分け|出し|降り|言|声|雨|春|春日和|一時間|時間)$/.test(n1.surface_form))) return { surface: '小', kana: 'コ', options: ['コ', 'ショー'] };
    // 「山田家」「今井（好）家」：人名のあとの 家 はケ（千葉県文書館の点字：〜ケ 20 か所）
    // 「旧中島家住宅」「鳥飼家文書」：名字や地名のあとの 家 に 住宅・文書 などが続けば 〜ケ（ナカジマケ ジュータク。広報りっとう点字版）
    if (surf === '家' && p1 && p1.pos === '名詞' && /^(固有名詞)$/.test(p1.pos_detail_1) && n1 && (/^(住宅|文書|屋敷|墓所|墓|資料|伝来|旧蔵|所蔵|当主|一族|旧宅|邸|長屋門|主屋|土蔵)$/.test(n1.surface_form) || /^[ア-ン][－\-]?[0-9０-９]/.test(n1.surface_form + (tokens[i + 2] ? tokens[i + 2].surface_form : '') + (tokens[i + 3] ? tokens[i + 3].surface_form : '')))) return { surface: '家', kana: 'ケ', options: ['ケ', 'カ', 'イエ'], attach: true }; // 文書館の資料番号「前嶋家ネ７」もケ
    if (surf === '家' && t.reading === 'カ' && p1 && (p1.pos_detail_2 === '人名' || (p1.surface_form === '）' && tokens[i - 4] && tokens[i - 3] && tokens[i - 3].surface_form === '（' && tokens[i - 4].pos_detail_2 === '人名'))) return { surface: '家', kana: 'ケ', options: ['ケ', 'カ', 'イエ'], attach: true };
    // 本の一覧の「仮屋　暢聡　著」「訳　井上」：ひとつだけの 著 はチョ、人名の前後の 訳 はヤク（日視連点字図書館ニュース：チョ 60 か所）
    if (surf === '著' && t.pos === '形容詞') return { surface: '著', kana: 'チョ', options: ['チョ'] };
    if (surf === '訳' && t.reading === 'ワケ') {
      const sp = x => !x || /^[\s　・、]+$/.test(x.surface_form);
      const name = x => x && x.pos === '名詞' && x.pos_detail_1 === '固有名詞';
      if ((sp(n1) || name(n1) || (n1 && /^(点字|デイジー|データ)$/.test(n1.surface_form))) && (sp(p1) || name(p1))) return { surface: '訳', kana: 'ヤク', options: ['ヤク', 'ワケ'] };
    }
    // 「政策統括官付参事官付」：官 のあとの 付 は ヅキ（厚労省の点字 トーカツカンヅキ 76、サンジカンヅキ 76）
    if (surf === '付' && t.pos_detail_1 === '接尾' && p1 && /官$/.test(p1.surface_form)) return { surface: '付', kana: 'ヅキ', options: ['ヅキ', 'ツキ', 'ヅケ'] };
    // 「直接手で触れる」：辞書が 手 を接尾（シュ）にしたとき、副詞にもなる語のあとで助詞が続けば テ（チョクセツ テデ）
    if (surf === '手' && t.pos_detail_1 === '接尾' && p1 && p1.pos_detail_1 === '副詞可能' && n1 && /^(で|を|に|が|は|も|の|から)$/.test(n1.surface_form)) return { surface: '手', kana: 'テ', options: ['テ', 'シュ'], brk: true };
    // 行末：行・マス・点字の話では ギョーマツ（日本点字委員会 ギョーマツ 103：ユクスエ 32）。国の行末 のような ゆくすえ はそのまま
    if (surf === '行末' && t.pos === '名詞') {
      const win = tokens.slice(Math.max(0, i - 25), i + 25).map(x => x.surface_form).join('');
      if (/行頭|行目|[0-9０-９一二三四五六七八九十]行|次の行|前の行|行移し|改行|マス|点字|点訳|文字|字下げ|カーソル|ページ|つなぎ|句読点|書ききれ|書き切れ|入りきら|入り切ら|あきすぎ|空きすぎ/.test(win)) return { surface: '行末', kana: 'ギョーマツ', options: ['ギョーマツ', 'ユクスエ'] };
      // 「国の行末を案じる」「子供たちの行末」：人や国の のあとは ユクスエ（辞書は ギョーマツ にすることがある）
      if (p1 && p1.surface_form === 'の' && p2 && (p2.pos_detail_2 === '人名' || p2.pos_detail_1 === '代名詞' || /(国|人|たち|達|ら|社会|家|界|類|子|者|日本|地球|世界|未来|町|村|政府|党|組織|会社|二人|ふたり|娘|息子)$/.test(p2.surface_form))) return { surface: '行末', kana: 'ユクスエ', options: ['ユクスエ', 'ギョーマツ'] };
      // 「行末を案じる」「行末を見届ける」も ユクスエ。そのほかは ギョーマツ（点字データ ギョーマツ 114：ユクスエ 5。「行末が必要以上に空いてしまう」日本点字事情かわら版）
      if (n1 && /^(を|が|は|も)$/.test(n1.surface_form) && tokens[i + 2] && /^(案じ|あんじ|思|おも|見守|見届|心配|気遣|祈|憂|うれ|楽しみ|見つめ|占)/.test(tokens[i + 2].surface_form)) return { surface: '行末', kana: 'ユクスエ', options: ['ユクスエ', 'ギョーマツ'] };
      return { surface: '行末', kana: 'ギョーマツ', options: ['ギョーマツ', 'ユクスエ'] };
    }
    // 「それぞれ次の」：副詞にもなる語のあとで辞書が接尾（ジ）にした 次 は ツギ（ソレゾレ ツギノ）
    if (surf === '次' && t.pos_detail_1 === '接尾' && p1 && p1.pos_detail_1 === '副詞可能' && n1 && /^(の|に|は|が|を|へ|と)$/.test(n1.surface_form)) return { surface: '次', kana: 'ツギ', options: ['ツギ', 'ジ'], brk: true };
    // 前文：表記法などの「節・章・項」の話では マエブン（日本点字委員会 マエブン 28。憲法の前文 は ゼンブン）
    if (surf === '前文' && t.pos === '名詞') {
      const win = tokens.slice(Math.max(0, i - 20), i + 20).map(x => x.surface_form).join('');
      if (/第[0-9０-９一二三四五六七八九十]+[節章項]|[節章項]の|段落|表記法|点字|てびき|項目/.test(win) && !/憲法|宣言|条約/.test(win)) return { surface: '前文', kana: 'マエブン', options: ['マエブン', 'ゼンブン'] };
    }
    // 「これまで通り」「いつも通り」：〜まで・いつも のあとの 通り は ドオリ と続ける（点字データ コレマデドオリ 55：0）
    if (surf === '通り' && t.pos === '名詞' && p1 && ((p1.surface_form === 'まで' && p2 && /^(これ|それ|あれ|今|いま|従来|昨年|去年|前年|前回|先日|昨日|今日|今年|現在|当初)$/.test(p2.surface_form)) || /^(いつも|従来|例年|前回|今回|普段|ふだん|平常|通常|昨年|去年|前年)$/.test(p1.surface_form))) return { surface: '通り', kana: 'ドオリ', options: ['ドオリ', 'トオリ'], attach: true };
    // 「清高の抱いている畏れ」「抱いた不安」：あとに気持ちの語が続く 抱く も イダク
    if (/^抱/.test(surf) && t.pos === '動詞' && /^ダ/.test(t.reading || '') && tokens.slice(i + 1, i + 5).some((x, k, a) => /^(畏れ|恐れ|おそれ|怖れ|不安|疑念|疑問|疑い|反感|好意|敵意|憎しみ|憎悪|悪意|期待|希望|野心|野望|夢|志|理想|感情|気持ち|気持|思い|想い|念|情|愛情|恋心|憧れ|あこがれ|劣等感|危機感|違和感|不満|不信|不信感|嫌悪|嫌悪感|偏見|誇り|信念|決意|覚悟|殺意|怒り|悲しみ|哀しみ|寂しさ|淋しさ|恨み|怨み|うらみ)$/.test(x.surface_form) && a.slice(0, k).every(y => /^(て|いる|い|た|おる|おり|だ|ていた)$/.test(y.surface_form)))) return { surface: surf, kana: 'イ' + toKatakana(t.reading), options: ['イ' + toKatakana(t.reading), t.reading] };
    // 「不審を抱いた」「希望を抱く」：気持ちを の 抱く は イダク（振り仮名コーパス）
    if (/^抱/.test(surf) && t.pos === '動詞' && /^ダ/.test(t.reading || '') && p1 && /^(を|すら|さえ|も|をも)$/.test(p1.surface_form) && p2 && /(気持|気持ち|心持|心持ち|感情|感じ|念|不審|疑問|疑い|疑念|希望|夢|恨み|反感|好意|興味|関心|不安|危機感|期待|野心|野望|志|大志|敬意|殺意|恐怖|懸念|思い|想い|憧れ|あこがれ|理想|信念|確信|自信|不満|不信|不信感|嫌悪|憎しみ|愛情|親しみ|疑惑|警戒心|好奇心|使命感|罪悪感|劣等感|違和感|共感|同情|憐れみ|哀れみ|意図|考え|計画|構想|抱負|印象|感慨|悲しみ|喜び|怒り|憤り|誇り|情熱|偏見|先入観|妄想|幻想|錯覚)$/.test(p2.surface_form)) return { surface: surf, kana: 'イ' + toKatakana(t.reading), options: ['イ' + toKatakana(t.reading), t.reading] };
    // 「嘘を吐く」「ほっと息を吐いた」「溜息を吐く」：ツク（息を吐く だけなら ハク）
    if (/^吐/.test(surf) && t.pos === '動詞' && /^ハ/.test(t.reading || '') && p1 && p1.surface_form === 'を' && p2 && (/^(嘘|うそ|ウソ|溜息|ため息|ためいき|溜め息|吐息|悪態|悪口)$/.test(p2.surface_form) || (p2.surface_form === '息' && tokens.slice(Math.max(0, i - 6), i - 2).some(x => /^(ほっと|ホッと|ふうっと|ほうっと|ふっと|ほっ|ホッ|ふう|ほう|ひと)$/.test(x.surface_form))))) return { surface: surf, kana: 'ツ' + toKatakana(t.reading).slice(1), options: ['ツ' + toKatakana(t.reading).slice(1), t.reading] };
    // 「一文字に森をめがけて進む」：まっすぐに の意味の 一文字に は イチモンジ
    if (surf === '一文字' && n1 && n1.surface_form === 'に') return { surface: surf, kana: 'イチモンジ', options: ['イチモンジ', 'ヒトモジ'] };
    // 「こうしてはおられませぬ」：辞書が はおる にした て＋はおら は ワ オラ（シテワ オラレマセヌ）
    if (surf === 'はおら' && p1 && /て$/.test(p1.surface_form)) return { surface: surf, kana: 'ワ オラ', options: ['ワ オラ', 'ハオラ'], attach: true };
    // 「大手を広げて」「大手を振って」：オオデ（点字データ オオデヲ 10：1）
    if (surf === '大手' && n1 && n1.surface_form === 'を' && tokens[i + 2] && /^(広げ|ひろげ|拡げ|振っ|振り|振る|ふっ|ふり|ふる)/.test(tokens[i + 2].surface_form)) return { surface: '大手', kana: 'オオデ', options: ['オオデ', 'オオテ'] };
    // 「身上を拵える」「身上を潰す」：財産の意味の 身上 は シンショー
    if (surf === '身上' && n1 && /^(を|が)$/.test(n1.surface_form) && tokens[i + 2] && /^(拵|こしら|潰|つぶ|持ち崩|もちくず|作|つく|築|きず|傾|かたむ|譲|ゆず)/.test(tokens[i + 2].surface_form)) return { surface: '身上', kana: 'シンショー', options: ['シンショー', 'シンジョー'] };
    // 「火鉢の側に坐った」：物＋の＋側＋に のあとに 坐る・立つ・寄る などが続けば ソバ（振り仮名コーパス）
    // （「利用者の側に立って」「住民の側に立つ」は立場の ガワ）
    if (surf === '側' && t.pos === '名詞' && p1 && p1.surface_form === 'の' && !(p2 && /^(どっち|どちら|こちら|あちら|そちら|こっち|そっち|あっち|反対|相手|敵|味方|向こう|向う|両|東|西|南|北|右|左|内|外|表|裏|手前|奥|片|山|海|川|道|通り|線路|川向こう|向かい)$/.test(p2.surface_form)) &&
      !(p2 && /(者|民|側|派|国|市|県|町|村|社|会|庁|省|局|府|企業|行政|学校|政府|組合|団体|当局|業界)$/.test(p2.surface_form) && tokens[i + 2] && /^(立|た[ちっつて])/.test(tokens[i + 2].surface_form)) && n1 && /^(に|へ|で|まで)$/.test(n1.surface_form) && tokens[i + 2] && (/^(坐|座|すわ|立|た[ちっつて]|寄|よ[りっる]|置|お[いかきく]|居|い[たてる]|来|き[たて]|行|近|ある|あっ|腰|しゃが|かがみ|膝|ひざ|跪|寝|ね[てた]|うずくま|蹲|かしこま|畏ま|控え|ひかえ|侍|付き添|つきそ|すり寄|にじり寄|駆け寄|かけよ|走り寄|戻|もど|帰|かえ|呼|よ[ばびぶべん])/.test(tokens[i + 2].surface_form) ||
      /^[^。、]{0,6}?(寄せ|寄っ|寄る|寄り|近づ|近寄)/.test(tokens.slice(i + 2, i + 6).map(x => x.surface_form).join('')))) return { surface: '側', kana: 'ソバ', options: ['ソバ', 'ガワ', 'カワ'] };
    // 「側へいって坐り」「側へ来た女」「焚口の側へ移そう」：側＋へ＋行く・来る・寄る・移す は ソバ。「卯兵衛も側から云った」：側から＋言う も ソバ。
    // 「火の側には」：火・火鉢・炉 などの 側 は ソバ（赤ひげ診療譚・青べか物語の点字）
    { const DIR = /^(どっち|どちら|こちら|あちら|そちら|こっち|そっち|あっち|反対|相手|敵|味方|向こう|向う|両|東|西|南|北|右|左|内|外|表|裏|手前|奥|片|山|海|川|道|通り|線路|川向こう|向かい|市|県|国|町|会社|行政|利用者|患者|住民|消費者|事業者|学校)$/;
      if (surf === '側' && t.pos === '名詞' && t.pos_detail_1 !== '接尾' && n1 && !(p1 && p1.surface_form === 'の' && p2 && DIR.test(p2.surface_form)) && !(p1 && p1.pos === '名詞') && (
        (n1.surface_form === 'へ' && tokens[i + 2] && /^(い[っくか]|行|来|き[たて]|寄|よ[っりる]|移|うつ|坐|座|すわ|近寄|ちかよ|駆け|かけ|走|はし|置|お[いく])/.test(tokens[i + 2].surface_form)) ||
        (n1.surface_form === 'から' && tokens[i + 2] && /^(云|言|い[っうわ]|口|声|手|覗|のぞ)/.test(tokens[i + 2].surface_form) && !(p1 && p1.surface_form === 'の')) ||
        (p1 && p1.surface_form === 'の' && p2 && /^(火|火鉢|炉|炉端|囲炉裏|焚火|たき火|焚口|かまど|竈|ストーブ|炬燵|こたつ|枕|枕元|寝床|床|行燈|行灯|あんどん)$/.test(p2.surface_form))))
        return { surface: '側', kana: 'ソバ', options: ['ソバ', 'ガワ', 'カワ'] };
      // 小説の文書では、の・動詞のあとの1語の 側（腰をおろした側の包み・その列の側に）も ソバ（振り仮名注釈コーパス ソバ 2,080：ガワ 835。ガワ の多くは こちら側・向う側）
      // （「僕の側からすれば」「住民の側に立って」：立場の 側 は ガワ）
      if (surf === '側' && t.pos === '名詞' && t.pos_detail_1 !== '接尾' && litDoc() && n1 && /^(に|へ|で|の|を|から|まで|には|にも|では)$/.test(n1.surface_form) && p1 &&
        !/^(から|で|では)(すれ|見れ|みれ|言え|いえ|言う|いう|見る|みる|考え|見て|みて)|^(に|には)(立|た[ちっつて])/.test(n1.surface_form + (tokens[i + 2] ? tokens[i + 2].surface_form : '')) &&
        ((p1.surface_form === 'の' && p2 && !DIR.test(p2.surface_form) && !/(者|民|派|国|市|県|町|村|社|会|庁|省|局|府|側|方|軍|党|家|方面)$/.test(p2.surface_form) && p2.pos !== '連体詞') ||
         ((p1.pos === '動詞' || (p1.pos === '助動詞' && /^(た|だ)$/.test(p1.surface_form))) && !/^(攻め|守|責め|受け|売り|買い|貸し|借り|送り|迎え|持ち|取り)/.test(p1.surface_form))))
        return { surface: '側', kana: 'ソバ', options: ['ソバ', 'ガワ', 'カワ'] }; }
    // 「圭介の外にも」：人のあとの の外 は ホカ（その人のほかに）
    if (surf === '外' && t.pos === '名詞' && p1 && p1.surface_form === 'の' && p2 && (p2.pos_detail_2 === '人名' || p2.pos_detail_1 === '代名詞' || p2.nameWord) && n1 && /^(に|は|の|には|にも)$/.test(n1.surface_form)) return { surface: '外', kana: 'ホカ', options: ['ホカ', 'ソト'] };
    // 「一町とは隔たるまい」「二三町」：漢数字のあとの 町（道のりの長さ）は チョー
    // 「山田町三丁目」「天白町大字島田」「八筋町358－2」：2字以上の地名のあとに分かれた 町 で、あとが番地・丁目・大字などの住所は チョー
    //（点字データ 町＋数 チョー 2,256：マチ 232。本町・新町・元町 のような1語の町名は辞書の読みのまま）
    if (surf === '町' && t.pos_detail_1 === '接尾' && /^マチ$/.test(t.reading || '') && p1 && p1.pos === '名詞' && p1.pos_detail_1 === '固有名詞' && Array.from(p1.surface_form).length >= 2 && /^[一-鿿々]+$/.test(p1.surface_form) &&
      n1 && (n1.isNumber || n1.pos_detail_1 === '数' || /^(丁目|番地|番|大字|字|[0-9０-９〇一二三四五六七八九十]+)/.test(n1.surface_form)) && !/^(片端|出来|日向|立|大手)$/.test(p1.surface_form) &&
      !/[元本新中東西南北上下]$/.test(p1.surface_form)) return { surface: '町', kana: 'チョー', options: ['チョー', 'マチ'] }; // 東山元町 モトマチ。西区の山田町大字 も チョー（広報なごやの点字 ヤマダチョー オオアザ 56：ヤマダマチ 0）
    if (surf === '町' && p1 && /^[一二三四五六七八九十百半数何]+$/.test(p1.surface_form) && !(n1 && (/^(内|名|民|長|役場|議会|村)$/.test(n1.surface_form) || (/^[一-鿿]/.test(n1.surface_form) && !/^(四方|半|余|先|程|離|歩|以)/.test(n1.surface_form)))) && !(p2 && p2.pos_detail_2 === '地域')) return { surface: '町', kana: 'チョー', options: ['チョー', 'マチ'], attach: true };
    // 「法網を潜る」「門を潜る」：くぐり抜けるものを の 潜る は クグル
    if (/^潜/.test(surf) && t.pos === '動詞' && p1 && p1.surface_form === 'を' && p2 && /(網|門|戸|暖簾|のれん|下|トンネル|ゲート|鳥居|木戸|垣|関|関所|間|隙間|検問|審査|試練|修羅場|難関|目|輪|袖|枝|梁|軒)$/.test(p2.surface_form) && /^モグ/.test(t.reading || '')) return { surface: surf, kana: 'クグ' + toKatakana(surf.slice(1)), options: ['クグ' + toKatakana(surf.slice(1)), t.reading] };
    // 「年に一度」「年に2回」：1年あたりの回数の 年 は ネン（点字データ ネンニ 1ド 147：4、ネンニ 1カイ 89：3）
    if (surf === '年' && t.pos === '名詞' && /^トシ$/.test(t.reading || '') && n1 && n1.surface_form === 'に' && tokens[i + 2] && (tokens[i + 2].isNumber || /^[一二三四五六七八九十数何]$/.test(tokens[i + 2].surface_form) || /^[0-9０-９]+$/.test(tokens[i + 2].surface_form)) && tokens[i + 3] && /^(度|回|か所|カ所|ヶ所)$/.test(tokens[i + 3].surface_form) && !(p1 && p1.pos === '連体詞')) return { surface: '年', kana: 'ネン', options: ['ネン', 'トシ'] };
    if (surf === '年' && t.pos === '名詞' && /^トシ$/.test(t.reading || '') && n1 && n1.surface_form === 'に' && tokens[i + 2] && /^(一|二|三|数|何)(度|回)$/.test(tokens[i + 2].surface_form) && !(p1 && p1.pos === '連体詞')) return { surface: '年', kana: 'ネン', options: ['ネン', 'トシ'] };
    // 「プレミアム付商品券」「条件付採用」：語のあとの 付 で、次に名詞が続くときは ツキ（辞書は ヅケ）
    if (surf === '付' && t.pos_detail_1 === '接尾' && n1 && n1.pos === '名詞' && n1.pos_detail_1 !== '接尾' && n1.pos_detail_1 !== '数') return { surface: '付', kana: 'ツキ', options: ['ツキ', 'ヅケ'] };
    // 「開会中に行った所管事務調査」：時のことば＋に のあとの 行った で、次がサ変の名詞なら オコナッタ（辞書は イッタ）
    if (surf === '行っ' && t.basic_form === '行く' && n1 && n1.surface_form === 'た' && p1 && p1.surface_form === 'に' && tokens[i - 2] && /(中|間|内|際|時|日|月|年|度|期|後|前|会)$/.test(tokens[i - 2].surface_form) && tokens[i + 2] && tokens[i + 2].pos_detail_1 === 'サ変接続') return { surface: '行っ', kana: 'オコナッ', options: ['オコナッ', 'イッ'] };
    // 「その間に」：その のあとの 間 は アイダ（点字の手本 ソノ アイダ 454：30）。「この間から・まで」も アイダ（「この間、」は カン）
    if (surf === 'その間' || (surf === 'この間' && n1 && /^(から|まで)$/.test(n1.surface_form))) return { surface: surf, kana: surf === 'その間' ? 'ソノ アイダ' : 'コノ アイダ', options: [surf === 'その間' ? 'ソノ アイダ' : 'コノ アイダ', surf === 'その間' ? 'ソノカン' : 'コノカン'] };
    // 「心中に」「心中で」：心の中の意味は シンチュー（心中する は シンジュー）
    if (surf === '心中' && n1 && /^(に|で|ひそか)/.test(n1.surface_form)) return { surface: '心中', kana: 'シンチュー', options: ['シンチュー', 'シンジュー'] };
    // 「後に残った」「後に続く」：アトニ
    if (surf === '後' && n1 && n1.surface_form === 'に' && tokens[i + 2] && /^(残|続|従|回|まわ|つい|付い|引|退|戻)/.test(tokens[i + 2].surface_form) && !(p1 && (p1.isNumber || p1.pos_detail_1 === '接尾' || /^(時間|日|年|月|週|週間|分|秒|か月|ヶ月|カ月|年間|日間|時)$/.test(p1.surface_form)))) return { surface: '後', kana: 'アト', options: ['アト', 'ノチ', 'ゴ'] };
    // 「端から」「道の端に」：端 は ハシ（点字の手本 ハシカラ 83：2、ハシニ 281：15）
    if (surf === '端' && t.pos === '名詞' && t.reading !== 'ハシ') return { surface: '端', kana: 'ハシ', options: ['ハシ', 'ハジ', 'ハタ'] };
    // 「如何にして」：イカニ
    if (surf === '如何' && n1 && n1.surface_form === 'に') return { surface: '如何', kana: 'イカ', options: ['イカ', 'イカン'] };
    // 「その後から」：ソノ アト（点字の手本 26：0）
    if (surf === 'その後' && n1 && n1.surface_form === 'から') return { surface: 'その後', kana: 'ソノ アト', options: ['ソノ アト', 'ソノゴ'] };
    // 「この頃は」「この頃では」：コノゴロ（点字の手本 コノゴロワ 40：17、コノゴロデワ 9：0。「この頃の」は コノ コロ のまま）
    // （「この頃に」コノ コロニ 38：5、「この頃、」81：56 は コノ コロ。あとに語が続く「この頃ずっと」は コノゴロ 72：44）
    // 小説の文書では、この頃 は あとに何が続いても コノゴロ（振り仮名注釈コーパス：この頃の 206・この頃、114・この頃に 55 などすべて ごろ）
    if (surf === '頃' && p1 && p1.surface_form === 'この' && n1 && (litDoc() || /^(は|では|で|も|だ|です|じゃ|ね)$/.test(n1.surface_form) || (/^(副詞|動詞|形容詞|接頭詞)$/.test(n1.pos) || (n1.pos === '名詞' && !/^(非自立|接尾)$/.test(n1.pos_detail_1))))) return { surface: '頃', kana: 'ゴロ', options: ['ゴロ', 'コロ'], attach: true };
    // 「外のこと」「外の人」「外の点では」「外の理由」：外の＋こと・人・場合・理由 などは ほかの（ホカノ。振り仮名注釈コーパス：外のこと ほか 32：そと 6、外の人 29：8。
    // 外の闇・外の廊下・外の景色 は ソト）
    // （「担当外のもの」「想定外の事」：名詞のあとの接尾の 外 は ガイ のまま）
    if (surf === '外' && t.pos === '名詞' && t.pos_detail_1 !== '接尾' && !(p1 && p1.pos === '名詞' && p1.surface_form !== 'の') && n1 && n1.surface_form === 'の' && tokens[i + 2] && /^(こと|事|人|人達|人たち|人々|もの|女|二人|三人|子供|子ども|子供達|場所|話|点|客|場合|用事|理由|仕事|意味|何|何事|部分|連中|女房|女中|方法|問題|品|品物|用|奴|やつ|連|者たち|者共|者ども|手段|機会|医者|学校|生徒|兄弟|家族|親類|仲間|作品|本|書物|科目|学科|条件|事情|原因|考え|言葉|名前|名|色|国々|人間)$/.test(tokens[i + 2].surface_form) &&
      !(p1 && p1.surface_form === 'の' && p2 && /(家|部屋|窓|門|戸|城|屋敷|建物|小屋|家屋|室|車|店|国|村|町|島|枠|範囲|列|輪|円|線|殻|塀|垣|柵|囲い|学校|会社|病院|寺|宮|庭|館)$/.test(p2.surface_form))) return { surface: '外', kana: 'ホカ', options: ['ホカ', 'ソト', 'ガイ'] };
    // 「より外に」「より外は」：ホカ
    if (surf === '外' && t.pos === '名詞' && p1 && p1.surface_form === 'より') return { surface: '外', kana: 'ホカ', options: ['ホカ', 'ソト', 'ガイ'] };
    // 「夜が更ける」：ヨ（点字の手本 ヨガ フケ 16：2）
    if (surf === '夜' && n1 && n1.surface_form === 'が' && tokens[i + 2] && /^(更|ふけ|明け|あけ)/.test(tokens[i + 2].surface_form)) return { surface: '夜', kana: 'ヨ', options: ['ヨ', 'ヨル'] };
    // 「湯から上って」：から のあとの 上る は アガル
    if (/^上/.test(surf) && t.pos === '動詞' && /^ノボ/.test(t.reading || '') && p1 && p1.surface_form === 'から') return { surface: surf, kana: t.reading.replace(/^ノボ/, 'アガ'), options: [t.reading.replace(/^ノボ/, 'アガ'), t.reading] };
    // 「気に入った」：気に のあとの 入る は イル
    if (/^入/.test(surf) && t.pos === '動詞' && /^ハイ/.test(t.reading || '') && p1 && p1.surface_form === 'に' && p2 && /^(気|お気|御気)$/.test(p2.surface_form)) return { surface: surf, kana: t.reading.replace(/^ハイ/, 'イ'), options: [t.reading.replace(/^ハイ/, 'イ'), t.reading] };
    // 「どうでも好いから」：動詞と読んだ 好い（て・た 以外が続く）も イイ
    if (surf === '好い' && t.pos === '動詞' && !(n1 && /^(て|た|ている)$/.test(n1.surface_form))) return { surface: '好い', kana: 'イイ', options: ['イイ', 'スイ'] };
    // 「その心中は」：の のあとの 心中 は シンチュー
    if (surf === '心中' && p1 && /^(の|その)$/.test(p1.surface_form) && n1 && /^(は|に|を|で|も|には|では|、)$/.test(n1.surface_form)) return { surface: '心中', kana: 'シンチュー', options: ['シンチュー', 'シンジュー'] };
    // 「何にも言わない」：ナンニモ（点字の手本 249：16）
    if (surf === '何' && n1 && n1.surface_form === 'に' && tokens[i + 2] && tokens[i + 2].surface_form === 'も') return { surface: '何', kana: 'ナン', options: ['ナン', 'ナニ'] };
    // 「こんな風に」「という風であった」：フー（点字の手本 イウ フー 1,425：12、コンナ フー 332：1）
    if (surf === '風' && t.pos === '名詞' && p1 && /^(こんな|そんな|あんな|どんな|いう|ような|同じ|妙な|変な|こういう|そういう|ああいう|どういう)$/.test(p1.surface_form)) return { surface: '風', kana: 'フー', options: ['フー', 'カゼ'] };
    // 「と云う風な」「じっとしていられない風に」：云う・言う・〜ない のあとの 風＋に・な・で は フー（様子）
    if (surf === '風' && t.pos === '名詞' && p1 && /^(云う|言う|ない|ぬ|様な|よう)$/.test(p1.surface_form) && n1 && (/^(に|な|で|だ|です)$/.test(n1.surface_form) || (n1.surface_form === 'を' && tokens[i + 2] && /^(装|よそお)/.test(tokens[i + 2].surface_form)))) return { surface: '風', kana: 'フー', options: ['フー', 'カゼ'] };
    // 「している風に」「驚いた風で」：〜ている・〜た のあとの 風＋に・な・で・だ・も・を も様子（点字データ イル フー 28：0、タ フーニ 19：7）。吹いた風・冷たい風 はカゼ
    if (surf === '風' && t.pos === '名詞' && p1 && n1 && /^(に|な|で|だ|です|も|を)$/.test(n1.surface_form) && (/^(いる|いた|てる|てた|おる|おった)$/.test(p1.surface_form) ||
      (p1.surface_form === 'た' && p1.pos === '助動詞' && p2 && !/^(吹|ふ[いくかけ]|そよ|渡|通|舞|運|冷|涼|寒|強|弱|乾|湿|暖|暑|来|き$|立っ|起こっ|起き|変わっ|止ん|やん)/.test(p2.surface_form) && /^(に|で|だ|も|を)$/.test(n1.surface_form)))) return { surface: '風', kana: 'フー', options: ['フー', 'カゼ'] };
    // 「確信を抱いた」：思い・考えを 抱く は イダク（子を抱く は ダク）
    // 「同氏の抱いていた思い」：あとに気持ちの語が続く 抱く も イダク（広報の点字 4 か所）
    if (/^抱/.test(surf) && t.pos === '動詞' && /^ダ/.test(t.reading || '') && /^(思い|想い|夢|希望|疑問|疑い|不安|志|大志|野望|理想|感情|期待|願い|憧れ|危機感|問題意識|信念)/.test(tokens.slice(i + 1, i + 6).map(x => x.surface_form).join('').replace(/^(て|で)?(い|おり|き)?(た|る|ている|ていた)?/, ''))) return { surface: surf, kana: 'イダ' + (t.reading || '').slice(1), options: ['イダ' + (t.reading || '').slice(1), t.reading] };
    if (/^抱/.test(surf) && t.pos === '動詞' && /^ダ/.test(t.reading || '') && p1 && p1.surface_form === 'に' && p2 && /^(胸|心|心中|内|身|懐)$/.test(p2.surface_form) && tokens[i - 3] && tokens[i - 3].surface_form === 'を' && tokens[i - 4] && /(確信|疑問|疑い|不安|希望|夢|野望|野心|敵意|好意|反感|関心|興味|恐怖|危機感|不満|期待|感情|思い|念|志|大志|抱負|恨み|憎しみ|愛情|同情|懸念|疑念|信念|理想|憧れ|あこがれ|悪意|殺意|恋心|嫌悪|劣等感|誇り|使命感|責任感|違和感|罪悪感|決意|覚悟)$/.test(tokens[i - 4].surface_form)) return { surface: surf, kana: t.reading.replace(/^ダ/, 'イダ'), options: [t.reading.replace(/^ダ/, 'イダ'), t.reading] };
    if (/^抱/.test(surf) && t.pos === '動詞' && /^ダ/.test(t.reading || '') && p1 && p1.surface_form === 'を' && p2 && /(確信|疑問|疑い|不安|希望|夢|野望|野心|敵意|好意|反感|関心|興味|恐怖|危機感|不満|期待|感情|思い|念|志|大志|抱負|恨み|憎しみ|愛情|同情|懸念|疑念|信念|理想|憧れ|あこがれ|悪意|殺意|恋心|嫌悪|劣等感|違和感|親しみ|自信|誇り|妄想|幻想|印象|不信|疑惑|反発|危惧|憂い|悲しみ|喜び|怒り|望み|願い|意図|考え|気持ち|大望|宿意|遺恨|好奇心)$/.test(p2.surface_form)) return { surface: surf, kana: 'イ' + t.reading, options: ['イ' + t.reading, t.reading] };
    // 「実を言うと」：ジツヲ
    if (surf === '実' && n1 && n1.surface_form === 'を' && tokens[i + 2] && /^(言|云|いう|いえ|申)/.test(tokens[i + 2].surface_form)) return { surface: '実', kana: 'ジツ', options: ['ジツ', 'ミ'] };
    // 金：ひとつだけの 金 は、ふつうは カネ（お金）。金・銀・宝石・掘る・採れる などの文の中や、金でできた物（金の指輪）、
    // 金一円 は キン。人名の キム は、あとに名前や さん・氏 などが続くときだけ（――金は → カネワ）
    if (surf === '金' && t.pos === '名詞' && (t.pos_detail_1 === '一般' || t.pos_detail_2 === '人名')) {
      const name = t.pos_detail_2 === '人名' && n1 && (n1.pos_detail_2 === '人名' || /^(さん|氏|様|君|ちゃん|大統領|総書記|委員長|主席|首相|元|前|代表|選手|監督|容疑者|被告|議員|知事|市長|社長|会長|教授|先生|一族|家)$/.test(n1.surface_form));
      const alone = n1 && (n1.pos === '助詞' || n1.pos === '助動詞' || (n1.pos === '記号' && !/^[・＝=]$/.test(n1.surface_form)) || /^(以外|だけ|ばかり|など|次第|しだい)$/.test(n1.surface_form) || (n1.pos === '動詞' && /^(持|もっ|もて|返|かえ|払|貸|借|稼|使|かけ|掛け|出せ|出し|くれ|ちょうだい|もら|ため|貯)/.test(n1.surface_form)));
      // 曜日（（金）、月～金、月・水・金）は キン のまま
      const around = (d, k) => { let x = i; for (let c = 0; c < k; c++) { x += d; while (tokens[x] && /^[\s　]+$/.test(tokens[x].surface_form)) x += d; } return tokens[x]; };
      const b1 = around(-1, 1), b2 = around(-1, 2), a1 = around(1, 1), a2 = around(1, 2);
      const wday = (b1 && /^[（(]$/.test(b1.surface_form) && a1 && /^[）)]$/.test(a1.surface_form)) || (b1 && /^[～〜・、\-－]$/.test(b1.surface_form) && b2 && /^[月火水木土日]$/.test(b2.surface_form)) ||
        (a1 && /^[～〜・、]$/.test(a1.surface_form) && a2 && /^[月火水木土日]$/.test(a2.surface_form));
      if (!name && !wday && (alone || n1 && n1.isNumber)) {
        const win = tokens.slice(Math.max(0, i - 8), i + 8).map(x => x.surface_form).join('');
        const n2 = tokens[i + 2];
        const gold = (n1 && n1.isNumber) || /銀(?!行)|銅|鉄|鉛|金属|比重|合金|元素|プラチナ|白金|宝石|ダイヤ|真珠|鉱|採掘|採れ|掘|砂から|採集|精錬|純度|カラット|メダル|指輪|冠|延べ棒|めっき|メッキ|箔|純金|砂金|黄金|含有|産出|装飾|鯱|仏像|メッキ|金色/.test(win) ||
          // 金の＋物（金の指輪・金のかま・金の卵）は キン。金の＋お金の話（金の問題・金の力・金の工面・金のある）は カネ（振り仮名コーパス）
          (n1.surface_form === 'の' && n2 && n2.pos === '名詞' && !/^(非自立|代名詞|副詞可能|数)$/.test(n2.pos_detail_1) &&
            !/^(こと|事|力|ちから|工面|ため|為|話|問題|無心|要|入用|包|出所|出処|出どころ|方|ほう|使|遣|隠|必要|蔓|つる|心配|始末|切れ|都合|代|融通|袋|自由|不自由|ほか|他|上|出|出来|有難|相談|価値|調達|中|大部分|一部|半分|残り|全部|全て|かわり|代わり|計算|亡者|流れ|出入|貸|借|額|量|余裕|苦労|悩み|恨み|争い|せい|お陰|おかげ|やりくり|工夫|支払|払|回り|まわり|面|分|勘定|稼ぎ|儲け|もうけ|魔力|威力|魅力|奴隷|恩|集め|貯|蓄|音|使い道|使いみち|行方|ゆくえ|動き|世|有無|多寡|大小|分配|配分)/.test(n2.surface_form));
        const k = gold ? 'キン' : 'カネ';
        return { surface: '金', kana: k, options: [k, gold ? 'カネ' : 'キン'] };
      }
    }
    // 札：ひとつだけの 札 は フダ（赤い札を付ける、札を掲げる）。お札・千円札・札の束・札びら は サツ
    if (surf === '札' && t.pos === '名詞' && t.reading === 'サツ' && n1 && (n1.pos === '助詞' || n1.pos === '記号') && !(p1 && (p1.isNumber || /^(お|御|一)$/.test(p1.surface_form) || /(円|ドル|ユーロ|元|ポンド|ウォン|フラン|ルピー|ペソ|ルーブル)$/.test(p1.surface_form))) &&
      !/(小額|高額|少額|多額|額面|紙幣|両替|偽|千円|万円|一万|五千|お金|現金|財布)/.test(tokens.slice(Math.max(0, i - 4), i).map(x => x.surface_form).join(''))) {
      const after = tokens.slice(i + 1, i + 4).map(x => x.surface_form).join('');
      if (!/^(の束|びら|束|を数え|を勘定|を両替|を崩|をくず)/.test(after)) return { surface: '札', kana: 'フダ', options: ['フダ', 'サツ'] };
    }
    // 「次の日」「明くる日の」：日 は ヒ
    if (surf === '日' && p1 && p1.surface_form === 'の' && p2 && /^(次|翌|前|あくる|明くる|別|同じ)$/.test(p2.surface_form)) return { surface: '日', kana: 'ヒ', options: ['ヒ', 'ニチ'] };
    // 「賤ヶ嶽」「天ヶ丘」：地名の ヶ は ガ
    if (/^[ヶヵ]$/.test(surf) && p1 && n1 && /[一-鿿]$/.test(p1.surface_form) && /^[一-鿿]/.test(n1.surface_form)) return { surface: surf, kana: 'ガ', options: ['ガ', 'カ', 'ケ'] };
    // 「より他はない」：より のあとの 他 は ホカ
    if (surf === '他' && t.pos === '名詞' && p1 && p1.surface_form === 'より') return { surface: '他', kana: 'ホカ', options: ['ホカ', 'タ'] };
    // 「キング・マルコムＸ・モリスン他」「トルストイ民話集　他二編」「山田太郎他3名」：名前のあと・数＋編 の前の 他 は ホカ（日視連の目録の点字 モリスン ホカ、ホカ 2ヘン）
    if (surf === '他' && p1 && ((/^[ァ-ヺー]{2,}$/.test(p1.surface_form) || p1.pos_detail_2 === '人名') && (!n1 || /^(?:[―－—）)」』、。・ 　]|[0-9０-９〇一二三四五六七八九十]+$)/.test(n1.surface_form)))) return { surface: '他', kana: 'ホカ', options: ['ホカ', 'タ'] };
    if (surf === '他' && n1 && n1.pos_detail_1 === '数' && !(p1 && /^(その|この)$/.test(p1.surface_form)) && tokens[i + 2] && /^(編|篇|作|作品|冊|名|人|点|件|曲|話)$/.test(tokens[i + 2].surface_form)) return { surface: '他', kana: 'ホカ', options: ['ホカ', 'タ'] };
    // 「如何でございますか」「如何なされる」：イカガ（如何せん・如何ともし は イカン）
    if (surf === '如何' && n1 && /^(で|なさ|です|でしょ|でし|お|いたし|致し|かな|か)$/.test(n1.surface_form)) return { surface: '如何', kana: 'イカガ', options: ['イカガ', 'イカン'] };
    // 「思うて」「問うた」：オ段のあとの う のウ音便は長音符（オモーテ、トータ。振り仮名注釈コーパス）
    if (t.pos === '動詞' && /う$/.test(surf) && n1 && /^(て|た|たら|ても|たり|てる)$/.test(n1.surface_form) && t.reading && t.reading !== '*') {
      const R = t.reading;
      if (/ウ$/.test(R) && kanaVowel(R[R.length - 2]) === 'オ') return { surface: surf, kana: R.slice(0, -1) + 'ー', options: [R.slice(0, -1) + 'ー', R] };
    }
    // 「攻め入る」「起き上る」：動詞の連用形のあとの 入る は イル、上る は アガル（ハイル・ノボル ではない）
    if (t.pos === '動詞' && p1 && p1.pos === '動詞' && /^連用/.test(p1.conjugated_form || '') && t.reading) {
      if (/^入/.test(surf) && /^ハイ/.test(t.reading)) return { surface: surf, kana: t.reading.replace(/^ハイ/, 'イ'), options: [t.reading.replace(/^ハイ/, 'イ'), t.reading] };
      if (/^上/.test(surf) && /^ノボ/.test(t.reading)) return { surface: surf, kana: t.reading.replace(/^ノボ/, 'アガ'), options: [t.reading.replace(/^ノボ/, 'アガ'), t.reading] };
    }
    // 「人の好い」「好い年をして」：形容詞の 好い は イイ（振り仮名注釈コーパス い 2,817・よ 952）。「好いている」は スイテ
    if (surf === '好い' && t.pos === '形容詞') return n1 && n1.surface_form === 'て' ? { surface: '好い', kana: 'スイ', options: ['スイ', 'イイ', 'ヨイ'] } : { surface: '好い', kana: 'イイ', options: ['イイ', 'ヨイ'] };
    // 「黙祷の後、」「この後」：の・この のあとの 後 は アト（点字の手本 ノ アト、 527：90、コノ アト 215：28。辞書は ノチ）
    if (surf === '後' && t.pos_detail_1 === '非自立' && p1 && /^(の|この|その|あの|どの)$/.test(p1.surface_form)) return { surface: '後', kana: 'アト', options: ['アト', 'ノチ'] };
    // 「章や節」の 節 は セツ（フシ ではない）
    // 「この節の規定」「本節」：法令・本の 節 は セツ（厚労省の点字 コノ セツノ 5：0）
    if (surf === '節' && t.pos === '名詞' && p1 && /^(この|本|前|次|同|各|当該|その)$/.test(p1.surface_form) && n1 && /^(の|に|で|は|を|から|まで|において|及び|又は)$/.test(n1.surface_form) && tokens[i + 2] && /^(規定|定め|規則|内容|趣旨|対象|目的|中|冒頭|終わり|最後|説明|例|表|図|ポイント|はじめ|初め|まとめ|範囲)/.test(tokens[i + 2].surface_form)) return { surface: '節', kana: 'セツ', options: ['セツ', 'フシ'] };
    if (surf === '節' && t.pos === '名詞') {
      // 空白の印を飛ばして前後の語を見る（「章・節・項目」の ・ のあとには空白が入る）
      const nb = (k, d) => { while (tokens[k] && /^[ 　]*$/.test(tokens[k].surface_form)) k += d; return tokens[k]; };
      const q1 = nb(i - 1, -1), q2 = q1 && nb(tokens.indexOf(q1) - 1, -1), m1 = nb(i + 1, 1), m2 = m1 && nb(tokens.indexOf(m1) + 1, 1);
      const join = x => x && /^(や|と|、|・|及び|または)$/.test(x.surface_form);
      if ((q2 && /^(章|編)$/.test(q2.surface_form) && join(q1)) || (m2 && /^(章|項|項目|段落|条)$/.test(m2.surface_form) && join(m1))) return { surface: '節', kana: 'セツ', options: ['セツ', 'フシ'] };
    }
    // 「章や節」：名字に続かない1字の 章 は ショー（辞書は人名 アキラ）
    if (surf === '章' && t.pos_detail_2 === '人名' && !(p1 && p1.pos_detail_2 === '人名') && !(n1 && /^(さん|氏|様|君|くん|ちゃん|先生)$/.test(n1.surface_form))) return { surface: '章', kana: 'ショー', options: ['ショー', 'アキラ'] };
    // 「名実共に」の 共 はトモ（ドモ ではない）
    if (surf === '共' && t.pos === '名詞' && n1 && n1.surface_form === 'に' && t.reading !== 'トモ') return { surface: '共', kana: 'トモ', options: ['トモ', 'ドモ'] };
    // 「怒り、心配」：文の中で名詞として使った 怒り はイカリ（怒り出す・怒りっぽい は辞書のまま）
    if (surf === '怒り' && t.pos === '動詞' && (!n1 || n1.pos === '記号' || /^[、。，．！？」』）)\s　]/.test(n1.surface_form))) return { surface: '怒り', kana: 'イカリ', options: ['イカリ', 'オコリ'] };
    if (surf === '怒り' && n1 && n1.surface_form === 'っぽい') return { surface: '怒り', kana: 'オコリ', options: ['オコリ', 'イカリ'] };
    // 「源頼朝」「菅原道真」「藤原道長」：辞書が 氏（姓）と名 の2語に分けた昔の人名も、氏のあとに ノ を入れる（ミナモトノ ヨリトモ。点字データ ミナモトノ 131：4、タイラノ 213：7）。
    // 源・平 は名が続けばいつも。ほかの氏は、点字データで「氏ノ 名」と書かれることの多い昔の名のときだけ（藤原竜也 は フジワラ タツヤ）
    if (t.pos_detail_2 === '人名' && t.pos_detail_3 === '姓' && n1 && n1.pos_detail_2 === '人名' && n1.pos_detail_3 === '名' && t.reading && t.reading !== '*') {
      // 源・平：名が昔の名の形（〜モリ・〜トモ・〜ツネ…）のとき（平二郎 タイラ ジロー は今の名）
      const np = n1.pronunciation || '', oldName = CLASSIC_MEI.has(np) || (moraCount(np) >= 3 && /(モリ|トモ|ツネ|ヨシ|マサ|ミツ|ノブ|ナカ|イエ|ノリ|ヨリ|カド|ムネ|モチ|ヒラ|タダ|チカ|トキ|シゲ|フサ|ナガ|サダ|カネ|タカ|アキ|ナリ|ユキ|ツグ|ザネ|スエ|カゲ|カタ|モト|マロ|ミチ|ツナ|フミ|クニ)$/.test(np));
      const always = (((surf === '源' && t.reading === 'ミナモト') || (surf === '平' && t.reading === 'タイラ')) && oldName) || /^(中臣|物部|蘇我)$/.test(surf);
      if (always || (/^(藤原|菅原|橘|大伴|清原|大江|坂上|在原|和気|吉備|丹比|多治比|文屋|土師|大中臣)$/.test(surf) && CLASSIC_MEI.has(np))) {
        const k = longVowel(t.reading, t.pronunciation, false);
        return { surface: surf, kana: k + 'ノ', options: [k + 'ノ', k] };
      }
    }
    // 「一寸四方」「一寸先」の 一寸 は長さの 1スン（点字データ 1スン 39：イッスン 0。ふだんの 一寸 は チョット）。一寸法師・一寸先は闇 は辞書のまま
    if (surf === '一寸' && n1 && /^(四方|角|幅|厚|足らず|余り|釘|五分|ほど|程)$/.test(n1.surface_form)) return { surface: surf, kana: '1スン', options: ['1スン', 'チョット'] };
    // 「一間四方」「百メートル四方」：長さのあとの 四方 は 4ホー（点字データ 1ケン 4ホー、3ゲン 4ホー。それから・少年探偵団の点字）
    { const m = /^([一二三四五六七八九十])(間|寸|尺|里|丁)$/.exec(surf);
      if (m && n1 && n1.surface_form === '四方') { const d = '一二三四五六七八九十'.indexOf(m[1]) + 1, u = { 間: 'ケン', 寸: 'スン', 尺: 'シャク', 里: 'リ', 丁: 'チョー' }[m[2]]; return { surface: surf, kana: d + (m[2] === '間' && d === 3 ? 'ゲン' : u), options: [d + u] }; } }
    if (surf === '四方' && p1 && (p1.surface_form === '一寸' || /^[一二三四五六七八九十](間|寸|尺|里|丁)$/.test(p1.surface_form) || (p2 && (p2.isNumber || p2.pos_detail_1 === '数') && /^(メートル|キロ|キロメートル|センチ|間|寸|尺|里|丁|町|m|km|cm)$/.test(p1.surface_form)))) return { surface: surf, kana: '4ホー', options: ['4ホー', 'シホー'] };
    // 「疑を抱く」：古い送り仮名の 疑（＝疑い）は ウタガイ（青空文庫の それから の点字）
    if (surf === '疑' && n1 && /^(を|が|は|も|の|に|と)$/.test(n1.surface_form)) return { surface: surf, kana: 'ウタガイ', options: ['ウタガイ', 'ギ'] };
    // 「物部氏」「物部の一族」の 物部 は モノノベ（物部川・物部町 は地名の モノベ）
    if (surf === '物部' && n1 && /^(氏|一族|連|守屋|尾輿|麁鹿火|大連)$/.test(n1.surface_form)) return { surface: surf, kana: 'モノノベ', options: ['モノノベ', 'モノベ'] };
    // 昔の人名「藤原公任」「紀貫之」「小野小町」：氏のあとの ノ で区切る（フジワラノ キントー。日視連点字図書館ニュース）
    if (t.pos_detail_2 === '人名' && t.pos_detail_3 === '一般' && t.reading && !WORD_READ[surf]) {
      const UJI = [['藤原', 'フジワラ'], ['紀', 'キ'], ['在原', 'アリワラ'], ['菅原', 'スガワラ'], ['小野', 'オノ'], ['平', 'タイラ'], ['源', 'ミナモト'], ['橘', 'タチバナ'],
        ['蘇我', 'ソガ'], ['物部', 'モノノベ'], ['大伴', 'オオトモ'], ['中臣', 'ナカトミ'], ['清原', 'キヨハラ'], ['大江', 'オオエ'], ['坂上', 'サカノウエ'], ['安倍', 'アベ'],
        ['阿倍', 'アベ'], ['和気', 'ワケ'], ['吉備', 'キビ'], ['柿本', 'カキノモト'], ['山部', 'ヤマベ'], ['文屋', 'フンヤ'], ['壬生', 'ミブ'], ['豊臣', 'トヨトミ'], ['賀茂', 'カモ']];
      for (const [u, r] of UJI) {
        if (surf.startsWith(u) && surf.length > u.length && t.reading.startsWith(r + 'ノ') && t.reading.length - r.length - 1 >= 2) {
          const rest = t.reading.slice(r.length + 1), pr = t.pronunciation && t.pronunciation.startsWith(r + 'ノ') ? t.pronunciation.slice(r.length + 1) : rest;
          return { surface: surf, kana: r + 'ノ ' + longVowel(rest, pr, false), options: [r + 'ノ ' + rest] };
        }
      }
    }
    // 「負の数」「負の感情」の 負 はフ（負けの は送り仮名がある）
    if (surf === '負' && t.reading === 'マケ' && n1 && n1.surface_form === 'の') return { surface: '負', kana: 'フ', options: ['フ', 'マケ'] };
    // 「あの方は」「この方の」「その方は」：人のカタ（点字データ アノ カタワ 29：1、ソノ カタワ 50：7、コノ カタノ 19：2）。
    // 「その方が早い」のように比べるとき（ソノ ホーガ 205：45）と、方向の「〜の方へ」は ホー
    if (surf === '方' && p1 && p1.pos === '連体詞' && /^(あの|この|その|どの)$/.test(p1.surface_form) && n1) {
      const n2 = tokens[i + 2], n1s = n1.surface_form;
      if (n1s === 'へ' || (n1s === 'が' && !(n2 && /^(いらっしゃ|おっしゃ|お見え|おいで|来|言|話|書|お書き|お話)/.test(n2.surface_form)) && (p1.surface_form !== 'あの' || predAdj(n2, tokens[i + 3], tokens[i + 4]) || cmpAfterGa(n2, tokens[i + 3])))) return { surface: '方', kana: 'ホー', options: ['ホー', 'カタ'] };
      // 「その方を見守って」「その方を凝視めた」：見る向きは ホー
      if (n1s === 'を' && n2 && (/^(見|眺め|ながめ|指|睨|にら|窺|うかが|のぞ|覗|透かし|凝視|注視|みつめ|見つめ|見詰め|振り|ふり|向)/.test(n2.surface_form) || /^み(た|て|る|れ|よ|ながら)?$/.test(n2.surface_form))) return { surface: '方', kana: 'ホー', options: ['ホー', 'カタ'] };
      if (/^(は|の|に|を|も|と|から|が|で|には|にも|とは)$/.test(n1s)) return { surface: '方', kana: 'カタ', options: ['カタ', 'ホー'] };
    }
    // 「ある方への応援」「或る方から聞いた」：連体詞の ある のあとの 方 は人（カタ）
    if (surf === '方' && p1 && p1.pos === '連体詞' && /^(ある|或る|或)$/.test(p1.surface_form) && t.pos === '名詞') return { surface: '方', kana: 'カタ', options: ['カタ', 'ホー'] };
    // 「そんな方はパステル画から」「こんな方におすすめ」「どんな方でも」：こんな・そんな・あんな・どんな のあとは人（広報つくばの点字 ソンナ カタワ）。「そんな方が良い」のように比べるときは ホー
    if (surf === '方' && p1 && /^(こんな|そんな|あんな|どんな)$/.test(p1.surface_form) && !(n1 && n1.surface_form === 'が' && tokens[i + 2] && /^(よ|良|いい|まし|楽|便利|得)/.test(tokens[i + 2].surface_form))) return { surface: '方', kana: 'カタ', options: ['カタ', 'ホー'], brk: true };
    // 「そういう方が多かった」「こういう方は」：そういう・こういう・ああいう・どういう のあとの 方 は、多い・少ない・いる・は・の などなら人（ひろしま県民だより ソー イウ カタガ）。
    // 「そういう方がいい」（比べる）はホー
    if (surf === '方' && p1 && p1.pos === '連体詞' && /^(そういう|こういう|ああいう|どういう|そうした|こうした|そのような|このような|あのような|どのような)$/.test(p1.surface_form) && n1) {
      const n2 = tokens[i + 2], n1s = n1.surface_form;
      if (n1s === 'が' && n2 && /^(?:多い|多く|多かっ|少ない|少なく|少なかっ|いる|い)$|^(?:いらっしゃ|おられ|おら|おり|増え|増加|減)/.test(n2.surface_form)) return { surface: '方', kana: 'カタ', options: ['カタ', 'ホー'], brk: true };
      // 「こうした方が孤立することなく」：が のあとが比べる述語（よい・いい）でなく、人のすること（サ変の名詞・動詞）なら人
      if (n1s === 'が' && n2 && (n2.pos_detail_1 === 'サ変接続' || n2.pos === '動詞') && !predAdj(n2, tokens[i + 3], tokens[i + 4]) && !cmpAfterGa(n2, tokens[i + 3]) && !/^(よ|良|いい|楽|便利|得|まし|向い|合っ|似合)/.test(n2.surface_form)) return { surface: '方', kana: 'カタ', options: ['カタ', 'ホー'], brk: true };
      if (/^(は|には|にも|も)$/.test(n1s) || (n1s === 'に' && n2 && (/^(は|も)$/.test(n2.surface_form) || (/^(向い|おすすめ|お勧め|お薦め|ぴったり|最適|適し)/.test(n2.surface_form) && !/^向か/.test(n2.surface_form))))) return { surface: '方', kana: 'カタ', options: ['カタ', 'ホー'], brk: true };
    }
    // 「〜の方」：人ならカタ、方向・方面ならホー
    // 「元・明・清」「唐・宋」：中国の王朝の名前を ・ で並べたときは王朝の読み（モト・アキラ・キヨシ にしない）
    {
      const DYN = { __proto__: null, '殷': 'イン', '周': 'シュー', '秦': 'シン', '漢': 'カン', '晋': 'シン', '隋': 'ズイ', '唐': 'トー', '宋': 'ソー', '遼': 'リョー', '金': 'キン', '元': 'ゲン', '明': 'ミン', '清': 'シン', '魏': 'ギ', '呉': 'ゴ', '蜀': 'ショク', '斉': 'セイ', '楚': 'ソ', '燕': 'エン', '趙': 'チョー', '韓': 'カン', '魯': 'ロ', '衛': 'エイ', '鄭': 'テイ', '夏': 'カ', '商': 'ショー' };
      if (DYN[surf]) {
        const nbs = (d, n) => { let k = i; for (let c = 0; c < n; c++) { k += d; while (tokens[k] && /^[\s　]*$/.test(tokens[k].surface_form)) k += d; } return tokens[k]; };
        const a1 = nbs(-1, 1), a2 = nbs(-1, 2), b1 = nbs(1, 1), b2 = nbs(1, 2);
        if ((a1 && a1.surface_form === '・' && a2 && DYN[a2.surface_form]) || (b1 && b1.surface_form === '・' && b2 && DYN[b2.surface_form])) return { surface: surf, kana: DYN[surf], options: [DYN[surf]] };
        // 「金・銀・銅」：・で ふつうの名詞と並ぶ 金 は キン（辞書が人名の キム と読む）
        if (surf === '金' && t.reading === 'キム' && ((b1 && b1.surface_form === '・' && b2 && b2.pos === '名詞' && b2.pos_detail_1 !== '固有名詞') || (a1 && a1.surface_form === '・' && a2 && a2.pos === '名詞' && a2.pos_detail_1 !== '固有名詞'))) return { surface: surf, kana: 'キン', options: ['キン', 'キム'] };
      }
    }
    if (surf === '柵' && t.reading === 'シガラミ' && !(p1 && p1.surface_form === 'の' && p2 && /^(世|浮世|人の世|恋|義理|過去|人間|しがらみ|情|親子|家|身)$/.test(p2.surface_form))) return { surface: surf, kana: 'サク', options: ['サク', 'シガラミ'] };
    // 「桓武帝」「関係詞」：名前のあとの 帝 は テイ（ミカド ではない）、文法の語の 詞 は シ（コトバ ではない）
    // 炭素鎖・ポリペプチド鎖：名詞のすぐあとの 鎖 は サ（化学の語。金の鎖 は クサリ）
    if (surf === '鎖' && t.reading === 'クサリ' && p1 && p1.pos === '名詞' && p1.pos_detail_1 !== '数' && (/^[ァ-ヺー]{2,}$/.test(p1.surface_form) || /^[一-鿿]{2,}$/.test(p1.surface_form))) return { surface: surf, kana: 'サ', options: ['サ', 'クサリ'], attach: true };
    // 追従する（あとについていく）は ツイジュー（お追従 は ツイショー）
    if (surf === '追従' && !(p1 && /^(お|御)$/.test(p1.surface_form)) && ((n1 && /^(性|制御|運転|機能|装置|走行|速度|精度|誤差|モード|特性|能力)/.test(n1.surface_form)) || /(センサ|カメラ|ロボット|架線|自動|車両|目標|位置|レーダー|アンテナ|機体|追尾)/.test(tokens.slice(Math.max(0, i - 6), i).map(x => x.surface_form).join('')))) return { surface: surf, kana: 'ツイジュー', options: ['ツイジュー', 'ツイショー'] };
    // 北上山地・北上市 は キタカミ（北上する は ホクジョー）
    if (surf === '北上' && n1 && /^(山地|川|市|駅|線|高地|盆地|展勝地|山系|平野|夜曲|市立|江釣子)/.test(n1.surface_form)) return { surface: surf, kana: 'キタカミ', options: ['キタカミ', 'ホクジョー'] };
    // ところてんの 天草 は テングサ（天草諸島・天草四郎 は アマクサ）
    if (surf === '天草' && /(ところてん|心太|寒天|海藻|煮出|テングサ|てんぐさ)/.test(tokens.slice(Math.max(0, i - 12), i + 12).map(x => x.surface_form).join(''))) return { surface: surf, kana: 'テングサ', options: ['テングサ', 'アマクサ'] };
    // 西周の初年・西周時代 は セイシュー（人の名前の 西周 は ニシ アマネ）
    {
      const dynZhou = k => tokens[k] && tokens[k].surface_form === '周' && /^(西|東)$/.test((tokens[k - 1] || {}).surface_form) && tokens[k + 1] && /^(時代|初年|早期|中期|後期|末期|末|王朝|期|金文|青銅|の)$/.test(tokens[k + 1].surface_form) && !(tokens[k + 1].surface_form === 'の' && !(tokens[k + 2] && /^(初年|時代|滅亡|成立|都|王|武王|成王|康王|昭王|穆王|幽王|宣王|厲王)/.test(tokens[k + 2].surface_form)));
      if (/^(西|東)$/.test(surf) && dynZhou(i + 1)) return { surface: surf, kana: surf === '西' ? 'セイ' : 'トー', options: surf === '西' ? ['セイ', 'ニシ'] : ['トー', 'ヒガシ'] };
      if (surf === '周' && dynZhou(i)) return { surface: surf, kana: 'シュー', options: ['シュー', 'アマネ'], attach: true };
    }
    // 『漢書』・漢書地理志（前漢の歴史の本）は カンジョ（漢籍の意味の 漢書 は カンショ）
    if (surf === '漢書' && ((p1 && /^[『「]$/.test(p1.surface_form) && n1 && /^[』」]$/.test(n1.surface_form)) || (n1 && /^(地理志|芸文志|食貨志|本紀|列伝|西域伝|匈奴伝|律暦志|五行志|刑法志|百官公卿表|古今人表|に|では|によると|によれば)$/.test(n1.surface_form)) || (p1 && /^(班固|班彪|班昭)$/.test(p1.surface_form)))) return { surface: surf, kana: 'カンジョ', options: ['カンジョ', 'カンショ'] };
    // 異議申立て・審査申立て：申（干支の サル と読んだもの）＋立て は モーシタテ
    if (surf === '申' && t.reading === 'サル' && n1 && /^立/.test(n1.surface_form)) return { surface: surf, kana: 'モーシ', options: ['モーシ', 'サル'], attachNext: true };
    if (/^立て?$/.test(surf) && p1 && p1.surface_form === '申' && p1.reading === 'サル') return { surface: surf, kana: surf === '立て' ? 'タテ' : 'タテ', options: ['タテ', 'ダテ'], attach: true };
    // 日中両国・両国の首脳：2つの国の 両国 は リョーコク（東京の 両国国技館・両国駅 は リョーゴク）
    const ryogokuNext = n1 && n1.surface_form === 'の' && tokens[i + 2] && /^(国技|国技館|回向院|花火|川開き|橋|駅|大相撲|広小路)/.test(tokens[i + 2].surface_form); // 両国の国技館
    if (surf === '両国' && !ryogokuNext && !(n1 && /^(国技館|国技|駅|橋|花火|回向院|界隈|地区|高校|中学|小学校|郵便局|川開き|大橋|シティコア|夢|に住|で降)/.test(n1.surface_form)) && !(p1 && /^(東京|墨田|JR|東|西|旧)$/.test(p1.surface_form)) &&
      ((p1 && /^(日中|日韓|日米|日朝|日露|日印|日豪|米中|米韓|中韓|米露|英仏|独仏|両|二|わが|我が)/.test(p1.surface_form)) || (n1 && /^(間|関係|の|首脳|政府|国民|外相|は|が|に|で|と|を|も)$/.test(n1.surface_form)))) return { surface: surf, kana: 'リョーコク', options: ['リョーコク', 'リョーゴク'] };
    // 東京の 両国（両国国技館・両国駅・両国橋・両国の花火・JR両国）は リョーゴク
    if (surf === '両国' && (ryogokuNext || (n1 && /^(国技館|国技|駅|橋|花火|回向院|界隈|地区|高校|中学|小学校|郵便局|川開き|大橋|シティコア|門前|本町|二丁目|一丁目|三丁目|四丁目|原発|停車場|発着|河岸|広小路|米沢町|元町|横網)/.test(n1.surface_form)) || (p1 && /^(東京|墨田|JR|東|西|旧|墨田区)$/.test(p1.surface_form)) || (p1 && p1.surface_form === '区' && p2 && p2.surface_form === '墨田') || (p1 && p1.surface_form === 'の' && p2 && /^(東京|江戸|本所|墨田区|墨田)$/.test(p2.surface_form)))) return { surface: surf, kana: 'リョーゴク', options: ['リョーゴク', 'リョーコク'] };
    // 日朝関係・日朝首脳会談：日＋朝（2つの語に分けたもの）は ニッチョー
    if (surf === '日' && t.pos_detail_2 === '地域' && n1 && n1.surface_form === '朝' && tokens[i + 2] && /^(関係|首脳|会談|国交|交渉|平壌|間|両国|協議|ストックホルム|合意|議連|友好|正常化|国交正常化|共同|問題)/.test(tokens[i + 2].surface_form)) return { surface: surf, kana: 'ニッ', options: ['ニッ', 'ニチ'], attachNext: true };
    if (surf === '朝' && p1 && p1.surface_form === '日' && p1.pos_detail_2 === '地域' && n1 && /^(関係|首脳|会談|国交|交渉|平壌|間|両国|協議|ストックホルム|合意|議連|友好|正常化|国交正常化|共同|問題)/.test(n1.surface_form)) return { surface: surf, kana: 'チョー', options: ['チョー', 'アサ'], attach: true };
    // 城内大臣・城内議員（人の名前の 城内 は キウチ。小説の 城内 は ジョーナイ）
    if (surf === '城内' && n1 && /^(大臣|議員|委員|氏|さん|君|担当|副大臣|政務官|実|候補)/.test(n1.surface_form)) return { surface: surf, kana: 'キウチ', options: ['キウチ', 'ジョーナイ'] };
    // 捉まえる：辞書が 捉（読みなし）＋まえる に分けたものは ツカ＋マエル
    if (surf === '捉' && (!t.reading || t.reading === '*') && n1 && /^まえ/.test(n1.surface_form)) return { surface: surf, kana: 'ツカ', options: ['ツカ'], attachNext: true };
    // 「それな（笑）」「（泣）」：カッコの中の1字だけの 笑・泣・汗 は ワライ・ナキ・アセ（ネットの文の書き方）
    if (/^(笑|泣|汗|怒|照|驚|涙)$/.test(surf) && p1 && /^[（(]$/.test(p1.surface_form) && n1 && /^[）)]$/.test(n1.surface_form)) {
      const K = { __proto__: null, '笑': 'ワライ', '泣': 'ナキ', '汗': 'アセ', '怒': 'イカリ', '照': 'テレ', '驚': 'オドロキ', '涙': 'ナミダ' }[surf];
      return { surface: surf, kana: K, options: [K] };
    }
    // 「誤作動」「誤送信」「誤入力」：漢語の前の 誤（辞書が 誤る の アヤマ と読んだもの）は ゴ（後ろに続ける）
    if (surf === '誤' && t.pos === '動詞' && /^アヤマ$/.test(t.reading || '') && n1 && n1.pos === '名詞' && /^[一-鿿]{2,3}$/.test(n1.surface_form) && !/^(接尾|非自立|数)$/.test(n1.pos_detail_1)) return { surface: surf, kana: 'ゴ', options: ['ゴ', 'アヤマ'], attachNext: true };
    // 「戦で負ける」「戦に勝つ」：戦 で・に＋勝ち負け は イクサ
    if (surf === '戦' && t.pos === '名詞' && n1 && /^(で|に|を|が|は)$/.test(n1.surface_form) && tokens[i + 2] && /^(負け|まけ|勝|か[っちつ]|敗|破|臨|挑|備|出|赴|明け暮れ|疲れ|散|斃|倒)/.test(tokens[i + 2].surface_form) && !(p1 && p1.pos === '名詞')) return { surface: surf, kana: 'イクサ', options: ['イクサ', 'セン'] };
    // 「角を矯めて牛を殺す」「牛の角」：角 を 矯め は ツノ
    if (surf === '角' && n1 && n1.surface_form === 'を' && tokens[i + 2] && /^(矯|た[めむ]|生や|はや|出|隠|かく)/.test(tokens[i + 2].surface_form)) return { surface: surf, kana: 'ツノ', options: ['ツノ', 'カク', 'カド'] };
    // 「留置に際して」「留置する」：留置 は リューチ（郵便の局留め トメオキ は まれ）
    if (surf === '留置' && t.reading === 'トメオキ') return { surface: surf, kana: 'リューチ', options: ['リューチ', 'トメオキ'] };
    // 常磐線・常磐自動車道・常磐炭田 は ジョーバン（常磐御前・常磐木 は トキワ）
    if (surf === '常磐' && n1 && /^(線|自動車道|自動車|道|炭田|炭鉱|地方|興産|ハワイ|快速|快速線|緩行|緩行線|貨物|新線|方面|共同|大学|高速)/.test(n1.surface_form)) return { surface: surf, kana: 'ジョーバン', options: ['ジョーバン', 'トキワ'] };
    // 最高潮・高潮に達する（盛り上がり）は コーチョー（嵐の 高潮 は タカシオ）
    if (surf === '高潮' && n1 && /^(に|を)$/.test(n1.surface_form) && tokens[i + 2] && /^(達|たっ|迎え|なっ|なる)/.test(tokens[i + 2].surface_form)) return { surface: surf, kana: 'コーチョー', options: ['コーチョー', 'タカシオ'] };
    // コモ湖周辺：カタカナの名前のあとの 湖 は コ（辞書が ミズウミ と読むとき）
    if (surf === '湖' && t.reading === 'ミズウミ' && p1 && /^[ァ-ヺー]{2,}$/.test(p1.surface_form) && p1.pos === '名詞') return { surface: surf, kana: 'コ', options: ['コ', 'ミズウミ'], attach: true };
    if (surf === '帝' && t.reading === 'ミカド' && p1 && /^[一-鿿々]{2,}$/.test(p1.surface_form) && p1.pos === '名詞') return { surface: surf, kana: 'テイ', options: ['テイ', 'ミカド'], attach: true };
    if (surf === '詞' && t.reading === 'コトバ' && p1 && /^[一-鿿々]{1,3}$/.test(p1.surface_form) && p1.pos === '名詞') return { surface: surf, kana: 'シ', options: ['シ', 'コトバ'], attach: true };
    // 「局アナウンサー」：カタカナの語の前の 局 は キョク（ツボネ ではない）
    if (surf === '局' && t.reading === 'ツボネ' && n1 && /^[ァ-ヺー]{2,}/.test(n1.surface_form)) return { surface: surf, kana: 'キョク', options: ['キョク', 'ツボネ'] };
    // 「世界創造前に抱いた考え」：抱いた のあとが 考え・思い などなら イダイタ
    if (/^抱[いかきくけこ]/.test(surf) && /^ダ/.test(t.reading || '') && n1 && /^(た|て)$/.test(n1.surface_form) && tokens[i + 2] && /^(考え|思い|夢|希望|疑問|不安|感情|印象|野望|野心|理想|恨み|反感|好意|敵意|関心|興味|恐れ|危機感|不信感|違和感|嫌悪感|親近感|期待|思想|構想|信念|願い|志|疑念|疑い|憧れ|あこがれ|劣等感|罪悪感|使命感|愛情|憎しみ|怒り|恐怖)$/.test(tokens[i + 2].surface_form)) return { surface: surf, kana: 'イダ' + toKatakana(surf.slice(1)), options: ['イダ' + toKatakana(surf.slice(1)), t.reading] };
    // 「東フランク王」「汎スラブ」：カタカナの地名などの前の 東 は ヒガシ、汎 は ハン
    if (surf === '東' && n1 && /^[ァ-ヺー]{2,}/.test(n1.surface_form) && t.reading !== 'ヒガシ') return { surface: surf, kana: 'ヒガシ', options: ['ヒガシ', 'アズマ', 'トー'] };
    if (surf === '汎' && n1 && /^[ァ-ヺー]{2,}/.test(n1.surface_form)) return { surface: surf, kana: 'ハン', options: ['ハン'], attachNext: true };
    // 「玉縄城」「滝山城」：地名のあとの 城 は ジョー（シロ ではない）
    if (surf === '城' && p1 && p1.pos === '名詞' && p1.pos_detail_1 === '固有名詞' && /^[一-鿿々]+$/.test(p1.surface_form) && t.reading !== 'ジョウ' && !(n1 && /^[一-鿿]/.test(n1.surface_form))) return { surface: surf, kana: 'ジョー', options: ['ジョー', 'シロ'], attach: true };
    // 「聖ベネディクトゥス」「聖フランシスコ」：カタカナの名前の前の 聖 は セイ（キヨシ ではない）
    if (surf === '聖' && n1 && /^[ァ-ヺー]{2,}/.test(n1.surface_form)) return { surface: surf, kana: 'セイ', options: ['セイ', 'ヒジリ'] };
    // 「聖剣」「聖魔法」「聖騎士」：漢字の語の前の 聖 は セイ（後ろに続ける）。田中聖・聖さん のような名前は キヨシ のまま
    if (surf === '聖' && t.reading === 'キヨシ' && n1 && n1.pos === '名詞' && /^[一-鿿]/.test(n1.surface_form) && !/^(接尾|代名詞|数)$/.test(n1.pos_detail_1) && n1.pos_detail_2 !== '人名' && !(p1 && p1.pos_detail_2 === '人名')) return { surface: surf, kana: 'セイ', options: ['セイ', 'キヨシ', 'ヒジリ'], attachNext: true };
    // 「明治朝」「平安朝」「李朝」：時代・王朝の名前のあとの 朝 は チョー（朝 アサ ではない）
    if (surf === '朝' && p1 && (/^(明治|大正|昭和|平成|奈良|平安|鎌倉|室町|徳川|南北|天平|李|清|明|唐|宋|元|漢|隋|殷|周|秦|晋)$/.test(p1.surface_form) || /^[ァ-ヺー]{2,}$/.test(p1.surface_form)) && !(n1 && /^(ご飯|ごはん|飯|食|日|早く|から|は)$/.test(n1.surface_form))) return { surface: surf, kana: 'チョー', options: ['チョー', 'アサ'], attach: true };
    // 「『〜なり。』の方が」：かぎかっこで引いた文や語の あとの「の方」は比べるときの ホー
    if (surf === '方' && p1 && p1.surface_form === 'の' && p2 && /^[」』]$/.test(p2.surface_form) && n1 && /^(が|は|を|も)$/.test(n1.surface_form)) return { surface: surf, kana: 'ホー', options: ['ホー', 'カタ'] };
    if (surf === '方' && p1 && p1.surface_form === 'の') {
      // 公式の点字データでは「の方は・に・が」の 85% 以上がカタ。方向（こちらの方・右の方・〜の方へ）や比べるとき（〜の方が良い）はホー
      // 自分・彼などの「の方」、場所の「の方」（庭の方・部屋の方）もホー（振り仮名注釈コーパス：私の方 178件・自分の方 148件 すべてホー）
      const p2s = p2 ? p2.surface_form : '';
      const pre = (tokens[i - 3] ? tokens[i - 3].surface_form : '') + p2s; // 辞書が うし＋ろ に分けた語も見る
      const n2 = tokens[i + 2];
      const dir = (/^(こちら|そちら|あちら|どちら|こっち|そっち|あっち|どっち|前|後|後ろ|右|左|上|下|東|西|南|北|内|外|奥|先|手前|中|横|裏|表|山|海|川|駅|窓|出口|入口|私|わたし|あたし|僕|俺|おれ|わし|自分|彼|彼女|あなた|お前|向う|向こう|隅|遠く|端|底|庭|台所|部屋|座敷|廊下|玄関|母屋|裏口|門|階|町|村|街|国|郷里|田舎|東京|京都|江戸|森|沖|橋|坂|往来|寺|宿|小屋|舞台|こと|もの)$/.test(p2s) && !(p2 && p2.pos_detail_1 === '接尾')) ||
        // （「認知症の方への思いやり」「障害のある方へのお知らせ」の「の方への」は人：点字データ ノ カタエノ 33：8）
        (n1 && n1.surface_form === 'へ' && !(n2 && n2.surface_form === 'の')) || (n1 && n1.surface_form === 'が' && n2 && (/^(よい|良い|いい|良く|よく|多い|少ない|大きい|小さい|早い|遅い|安い|高い|便利|楽|簡単|まし|有利|効果|上|下|可い|可かろ|可く)/.test(n2.surface_form) || cmpAfterGa(n2, tokens[i + 3]))) ||
        /(うしろ|まえ|みぎ|ひだり|うえ|した|そと|おく|むこう|戸口|戸|縁側|土間|勝手|二階|階下|茶の間|居間|座敷|書斎|客間|台所|玄関|廊下|川上|川下|風上|風下|足もと|足元|枕元|岸|浜|空|野原|畑|林|谷|池|沼|湖|道|通り|土手|垣根|木戸|屋根|天井|壁|舟|船|舎|堂|殿|城|屋敷|本堂|講堂|御殿|寮)$/.test(pre) ||
        (n1 && n1.surface_form === 'を' && n2 && /^(見|向|振り|ふり|眺め|ながめ|指|睨|にら|窺|うかが|のぞ|覗|透かし)/.test(n2.surface_form));
      // 人や団体のあとの「の方へ・の方が」は人（利用者の方へ、図書館の方が → カタ。国立国会図書館の点字）
      const org = /(者|者等|人|方々|飼い主|飼主|持ち主|本人|ご本人|関係|皆様|皆さま|皆さん|会員|職員|社員|店員|従業員|委員|議員|隊員|部員|団員|教員|社会人|大人|女性|男性|ご家族|ご遺族|遺族|担当|保護者|家族|図書館|機関|施設|団体|館|学校|園|会社|企業|自治体|事業所|関係者|当事者|患者|市民|県民|区民|町民|村民|住民|子ども|子供|学生|生徒|児童|先生|すべて|全て|多く|一部|大半|ほとんど|大部分|半数|多数|少数|全員|大勢|障害|高齢|地域|近所|周囲|一般|予定|希望|該当|対象|利用|参加|受講|受験|応募|入所|入居|入園|入学|在住|在勤|在学|加入|受給|登録|居住|経験|初心者|区内|市内|県内|町内|村内|都内|府内|道内|国内|住まい|住い|すまい|初めて|はじめて|以上|未満|世帯|妊娠中|授乳中|妊婦|未経験|世代|病気|ご病気|持病|難病|疾患|認知症|障がい|独身|未婚|既婚|子育て中|介護中|療養中|求職中|休職中|失業中|通院中|入院中|ひとり親|一人親|単身|独居|高齢者世帯)$/.test(p2s) && !(p2 && p2.pos_detail_1 === '接尾' && false);
      // 「〜の方から」「〜の方では」「〜の方でも」は、人のあとでなければ ホー（点字の手本 ノ ホーカラ 561：77、ホーデワ 75：8。厚労省でも 156：20）
      const side = n1 && (n1.surface_form === 'から' || (n1.surface_form === 'で' && n2 && /^(は|も)$/.test(n2.surface_form)) || /^(では|でも)$/.test(n1.surface_form));
      // 比べる言い方（馬の方が利口だ、前者の方が安い、絵の方を選ぶ）はホー。人や団体のあとでは、より・ずっと などがあるときだけ
      const n3 = tokens[i + 3];
      const sent = tokens.slice(Math.max(0, i - 12), i).map(x => x.surface_form).join('');
      const cmpP = n1 && /^(が|は|も)$/.test(n1.surface_form) && (predAdj(n2, n3, tokens[i + 4]) || cmpAfterGa(n2, n3));
      const choose = n1 && n1.surface_form === 'を' && n2 && /^(選|えら|取|と[らりるれろっ]|好|この|重視|優先|採|使|買)/.test(n2.surface_form);
      // 「お困りの方が多い」「ご希望の方は」：お・ご＋語 の の方 は人（団体と同じに、より などがあるときだけ比べる ホー）
      // （「お使いの方が多い」「お住まいの方」：お＋動詞の連用形からできた名詞（使い・住まい・持ち・困り）も同じ）
      const honor = !!(tokens[i - 3] && tokens[i - 3].pos === '接頭詞' && /^(お|ご|御)$/.test(tokens[i - 3].surface_form) && p2 && (p2.pos === '動詞' || p2.pos_detail_1 === 'サ変接続' ||
        (p2.pos === '名詞' && /^[一-鿿々][ぁ-ゖ]{1,3}$/.test(p2.surface_form) && /[いきぎしちにびみりえけげせてねべめれ]$/.test(p2.surface_form))));
      // 「10名の方から応募があり」「3人の方が」：人を数える 名・人 のあとの の方 は人
      // （「一人の方が好き」「一人の方が気楽だ」：ひとり の 方が＋好き・楽 などは比べる言い方なので人でない）
      const cntP = !!(p2 && /^(名|人)$/.test(p2.surface_form) && tokens[i - 3] && (tokens[i - 3].isNumber || tokens[i - 3].pos_detail_1 === '数' || /^[0-9０-９一二三四五六七八九十百千何数]+$/.test(tokens[i - 3].surface_form))) &&
        !(tokens[i - 3] && /^(一|1|１)$/.test(tokens[i - 3].surface_form) && p2.surface_form === '人' && n1 && /^(が|は)$/.test(n1.surface_form) && n2 && /^(好き|いい|良い|よい|楽|気楽|まし|マシ|安心|落ち着|気が楽|性に合|向い|向いて)/.test(n2.surface_form));
      // 「無資格の方が多く」「低所得の方が」「未経験の方は」：無・低・未 のついた語は人のようす（カタ。愛盲時報の点字）
      const statP = !!(tokens[i - 3] && /^(無|低|未)$/.test(tokens[i - 3].surface_form) && p2 && p2.pos === '名詞');
      const orgX = (org && p2s !== '人') || honor || cntP || statP;
      // 「先生の方を見ながら」「子どもの方へ歩いて」：見る向き・動く向きは人のあとでも ホー。「君の方が叔母さんより」：あとに より があれば比べる ホー
      const gaze = (n1 && n1.surface_form === 'を' && n2 && (/^(見|向|振り|ふり|眺め|ながめ|指|睨|にら|窺|うかが|のぞ|覗|透かし|顧み|かえりみ|仰|あおぎ|見返|見やっ|見遣|凝視|注視|みつめ|見つめ|見詰め|みやっ|みかえ)/.test(n2.surface_form) || /^み(た|て|る|れ|よ|ながら)?$/.test(n2.surface_form))) ||
        // 「洋館の方から来た」「北の方から一足々々」：から のあとが 来る・聞こえる などの動き（ホー）
        (n1 && n1.surface_form === 'から' && n2 && /^(来|き[たて]|やって来|やってき|聞こえ|きこえ|吹|流れ|響|ひびい|現れ|あらわれ|近づ|歩い|走っ|駆け|入っ|はいっ|出て|射し|差し|照ら|迫)/.test(n2.surface_form)) ||
        (n1 && n1.surface_form === 'へ' && n2 && /^(行|い[かきくけこっ]|向|歩|走|進|近|寄|戻|帰|飛|駆|逃|回|まわ|来|き[たて]|出|移|流|転|曲|傾|寝返)/.test(n2.surface_form)) ||
        // 「告発人の方に向き直った」「落伍者の方に味方して」：に のあとの 向く・寄る・味方する も向き（ホー）
        (n1 && n1.surface_form === 'に' && n2 && /^(向|振り向|ふりむ|味方|近づ|近寄|ちかづ|ちかよ|歩み寄|駆け寄|走り寄|にじり寄|傾|なびい|なびく|目を|視線|顔を|身を寄)/.test(n2.surface_form));
      const after = tokens.slice(i + 1, i + 7).map(x => x.surface_form).join('');
      // 人名・地名・外国の人名（ジャン・ヴァルジャン）のあと（ホー。振り仮名注釈コーパス）
      const nameP = !!(p2 && (p2.pos_detail_2 === '人名' || p2.pos_detail_2 === '地域' || p2.nameWord || (/^[ァ-ヺー]+$/.test(p2.surface_form) && tokens[i - 3] && tokens[i - 3].surface_form === '・')) && !org);
      // 「おんどりよりも、めんどりの方が」「足よりも手の方が」：前に より があって比べるときも ホー
      // （「法律の規定により、65歳以上の方は」の により は比べる より でない）
      const yoriB = n1 && /^(が|は|を|も)$/.test(n1.surface_form) && /(?<!に)より(も|は)?、?[^。！？、]{0,14}(、[^。！？、]{0,10})?$/.test(sent) && !/(より(参|まい|来|届|送|発|出|申|始|開|お知らせ|御案内|ご案内|連絡))/.test(sent);
      // 「独身の方へ向けた会」「市民の方へお願い」：人の語＋の方へ＋向けた・お知らせ・ご案内 などは人（カタ。つくば市の点字）。先生の方へ向けた（向き）は除く
      if (orgX && n1 && n1.surface_form === 'へ' && n2 && /^(向け|むけ|お知らせ|おしらせ|ご案内|案内|お願い|配布|提供|支給|贈|送|届|呼びかけ|よびかけ|周知|説明|情報|メッセージ|支援|サービス|給付)/.test(n2.surface_form) &&
        !(/^(向け|むけ)/.test(n2.surface_form) && /^(先生|子ども|子供|大人|女性|男性|家族|ご家族|本人|ご本人|皆さん|皆様|皆さま)$/.test(p2s))) return { surface: 'の方', kana: 'カタ', options: ['カタ', 'ホー'] };
      if (/^(前者|後者)$/.test(p2s) || gaze || yoriB || (n1 && /^(が|は)$/.test(n1.surface_form) && /^(が|は).{0,12}?より/.test(after) && !/^(が|は)(よりよ|より良|よりい)/.test(after)) ||
        (nameP && n1 && (/^(が|は|に|へ|を|で|から|も)$/.test(n1.surface_form) || (n1.surface_form === 'の' && p2 && p2.pos_detail_2 === '地域'))) ||
        ((cmpP || choose) && (!orgX || /より|ずっと|むしろ|よっぽど|よほど|はるかに|断然/.test(sent)))) return { surface: 'の方', kana: 'ホー', options: ['ホー', 'カタ'] };
      // 人・体・物・場所を言う語や、名前のあとの さん・君・氏・先生 のあとは ホー（点字データ：オトコノ ホー 113：37、ジョセイノ 53：14、カノジョノ 60：16、
      // オットノ 37：5、ハハオヤノ 28：4、サンノ 69：3、シノ 33：7、センセイノ 18：2、ドアノ 114：1、ミセノ 23：0、カイダンノ 59：0。振り仮名コーパス ノ ホー 337：35）
      const thing = !org && /^(男|女|夫|妻|兄|姉|弟|妹|母|父|母親|父親|娘|息子|女房|亭主|旦那|奥さん|主人|相手|対手|少女|少年|野郎|二人|ふたり|両人|女の子|男の子|おれ|僕|ぼく|君|貴方|あなた|お前|おまえ|奴|やつ|こいつ|そいつ|あいつ|我々|われわれ|私たち|わたしたち|僕ら|彼ら|かれら|自分ら|自分たち|身体|体|からだ|顔|頭|手|足|首|腕|胸|背|腹|目|眼|耳|口|鼻|ドア|戸|扉|窓|玄関|階段|廊下|部屋|家|店|宿|台所|ベッド|寝台|床|机|棚|箱|橋|道|通り|坂|山|海|川|森|林|野|畑|田|空|車|船|舟|馬車|電車|汽車|列車|港|城|門|寺|宮|木|鳥|犬|猫|馬|牛|魚|花|草|葉|枝|柄|刃|根|端|隅|裏|表|事務局|反対|カウンター|エレベーター|エスカレーター|死体|話|噂|仕事|商売|芝居|形勢|説|文句|力|心|気持ち|気分|さん|君|くん|氏|先生|殿|姉さん|兄さん|母さん|父さん|お母さん|お父さん|祖母|祖父|叔母|叔父|伯母|伯父|伯父さん|叔父さん)$/.test(p2s);
      // 「後発品の方に」「扶助費の方が」「一番下の方に」：お金・物・制度・方法などの語や、〜下・〜上 のあとは ホー（国会会議録で SudachiDict と比べて）
      // （「無収入の方」「低所得の方」：無・低・高 のついた語は人のようす。カタ）
      const abst = !org && p2 && p2.pos === '名詞' && !(tokens[i - 3] && /^(無|低|高|有)$/.test(tokens[i - 3].surface_form)) && (/(費|品|料|税|額|率|量|制度|法案|政策|対策|計画|事業|予算|財源|基金|方式|方法|手段|側面|分野|部分|項目|課題|本位|主義|理論|仕組み|システム|モデル|データ|指標|数値|効果|影響|意義|メリット|デメリット|リスク|コスト|価格|単価|収入|支出|給付|手当|ラーニング|プラン|ルール|メニュー|コース|プログラム|サービス|商品|製品|作品|技術|機能|性能|規模|水準|基準|割合|比率|金額|数字|統計|資料|文書|書類|記録|報告書|サイズ|タイプ|セット|バージョン|版|型|説明書|計画書|案件|議題|論点|争点|問題点|改正案|修正案|原案|試案|私案|素案|一番下|一番上|右下|左下|右上|左上|真下|真上|斜め下|斜め上)$/.test(p2s));
      const person = ((honor || cntP || statP) && !gaze && !(n1 && n1.surface_form === 'へ') && !/より|ずっと|むしろ|よっぽど|よほど|はるかに/.test(sent + after)) || (litDoc() && !!(n1 && /^(です|でし|だっ|だろ|でしょ|たち|達|々)$/.test(n1.surface_form)) && !dir && !thing && !abst) || (!litDoc() && (!(dir || thing || abst || /(一番|いちばん|右|左|真|斜め|最)(下|上|奥|前|後ろ)$/.test(pre) || (side && !org)) || (org && !(n1 && n1.surface_form === 'が' && n2 && ((/^(よい|良い|いい|良く|よく|多い|少ない|大きい|小さい|早い|遅い|まし)/.test(n2.surface_form) || cmpAfterGa(n2, tokens[i + 3])) &&
        // （「保護者の方が多くなってきて」「障害者の方が多く学んで」：人の語のあとの 方が多い・少ない は、より・比べ がなければ人）
        !(/^(多い|多く|多かっ|少ない|少なく|少なかっ)$/.test(n2.surface_form) && !/より|比べ|比較|に対し|比|割合|男女|両方|双方/.test(sent + after)))))));
      const kana = person ? 'カタ' : 'ホー';
      return { surface: 'の方', kana, options: person ? ['カタ', 'ホー'] : ['ホー', 'カタ'] };
    }
    // 「〜の下、」「〜の下で」：モト（認識の下、指導の下で）
    if (surf === '下' && p1 && p1.surface_form === 'の' && n1 && /^(、|で|に)$/.test(n1.surface_form) && p2 && p2.pos === '名詞' &&
      // 政権・内閣・大臣・方針・考え方・総意・リーダーシップ のもとで（国会会議録：〜の下で はほとんど モト）
      (/(制|政策|財政|税率|方針|政権|内閣|本部|戦略|条約|主権|主義|安定|審議会|委員会|協議会|プラン|総理|大臣|議長|委員長|首相|大統領|知事|市長|会長|社長|理事長|総裁|政府|府|省|庁|党|方向性|目標|目的|背景|信念|精神|良識|責任|総意|要件|自由|テーマ|リーダーシップ|ガバナンス|イニシアチブ|イニシアティブ|考え方|あり方|在り方|やり方|進め方|犠牲|危機感|協働|白日|低金利|九条|大義|旗印|号令|看板|御旗|錦の御旗|監視|統治|庇護|加護|保護|後見|指揮|監督|指導|支配|管理|主導|主催|共催|後援|協力|連携|支援|総括|統括|所管|管轄|立ち会い|立会い|立会|立ち合い|見守り|付き添い|付添い|同意|承諾|了承|許可|認可)$/.test(p2.surface_form) || (p2.pos_detail_1 === '代名詞' && /^(私|わたし|我々|われわれ|僕|彼|彼女|あなた)$/.test(p2.surface_form)) ||
      p2.pos_detail_1 === 'サ変接続' || p2.pos_detail_2 === '人名' || p2.nameWord || /(法律|法|憲法|規則|ルール|旗|条件|前提|原則|方針|制度|体制|約束|契約|合意|名目|もと|禍|状況|情勢|環境|理念|号令|名の|星空|空|考え|考え方|思想|意図|意志|意思|覚悟|自覚|仮定|仮説|想定|口実|大義|使命|信条|建前|美名)$/.test(p2.surface_form) || /(理事|理事長|会長|社長|先生|教授|博士|監督|部長|校長|委員長|師匠|恩師|両親|父|母|主人|殿様|将軍|指揮|名)$/.test(p2.surface_form))) {
      return { surface: 'の下', kana: 'モト', options: ['モト', 'シタ'] };
    }
    // 2字の漢語＋「前」：マエと読んで区切る（施行前 シコー マエ、改正前 カイセイ マエ）
    if (surf === '前' && p1 && p1.pos === '名詞' && /^[一-鿿]{2}$/.test(p1.surface_form) && p1.pos_detail_1 === 'サ変接続') {
      if (/^(就学|術|産)$/.test(p1.surface_form)) return { surface: p1.surface_form + '前', kana: 'ゼン', options: ['ゼン', 'マエ'] }; // 決まった言い方（シューガクゼン）
      return { surface: p1.surface_form + '前', kana: 'マエ', options: ['マエ', 'ゼン'], brk: true };
    }
    // 「管理棟前11:00」「駅前10時」：場所のあとの 前 に時刻が続くときは マエ（カンリトーマエ。広報つくば点字版）
    if (surf === '前' && n1 && n1.isNumber && t.pos === '名詞' && p1 && p1.pos === '名詞' && /(棟|館|駅|所|口|場|園|門|店|校|院|署|局|社|寺|堂|室|庁|センター|ホール|ビル|公園|広場|入口)$/.test(p1.surface_form) && tokens[i + 2] && /^[:：時]$/.test(tokens[i + 2].surface_form)) return { surface: '前', kana: 'マエ', options: ['マエ', 'ゼン'], attach: true };
    // 「イオンモールナゴヤドーム前１階」「エレベーター前2階」：カタカナの名前・場所のあとの 前 に階・番などが続くときも マエ（広報なごや区版の点字 ドームマエ 1カイ）
    if (surf === '前' && n1 && n1.isNumber && t.pos === '名詞' && p1 && (/^[ァ-ヺー]{2,}$/.test(p1.surface_form) || (p1.pos === '名詞' && /(棟|館|駅|口|門|店|校|院|署|寺|堂|室|庁|センター|ホール|ビル|公園|広場|入口|ロビー|コーナー)$/.test(p1.surface_form))) && tokens[i + 2] && /^(階|番|号|番線|番出口|F)$/.test(tokens[i + 2].surface_form)) return { surface: '前', kana: 'マエ', options: ['マエ', 'ゼン'], attach: true };
    // 「前二条」「前三項」：ゼン（数の前）
    if (surf === '前' && n1 && n1.isNumber && t.pos === '名詞') return { surface: '前', kana: 'ゼン', options: ['ゼン', 'マエ'] };
    // 「第一項中」「表中」：チュー
    if (surf === '中' && p1 && /^(項|条|号|欄|表|図|文|本文|ただし書)$/.test(p1.surface_form)) return { surface: '中', kana: 'チュー', options: ['チュー', 'ナカ'], attach: true };
    // 「〜の間」「〜との間」：アイダ（当分の間、国民の間に）
    if (surf === '間' && p1 && p1.surface_form === 'の' && t.reading === 'マ') return { surface: 'の間', kana: 'アイダ', options: ['アイダ', 'マ', 'カン'] };
    // 「入院していた間に」「間に〜を挿入する」：た・ない・ている のあとや文の初めの 間 もアイダ（日本点字委員会：アイダニ 155・マニ 57）。「寝る間も」はマ
    if (surf === '間' && t.reading === 'マ' && n1 && /^(に|は|も|、|じゅう|中)$/.test(n1.surface_form) &&
      (!p1 || /^[。、「『（(　 ]$/.test(p1.surface_form) || (p1.pos === '助動詞' && /^(た|だ|ない|ぬ)$/.test(p1.surface_form)) || (p1.pos === '動詞' && p1.pos_detail_1 === '非自立'))) return { surface: '間', kana: 'アイダ', options: ['アイダ', 'マ'] };
    // 「後に、」「後に〜を開いた」：文や節の初めの 後に はノチニ（日本点字委員会：ノチニ）
    if (surf === '後' && t.pos === '名詞' && n1 && n1.surface_form === 'に' && (!p1 || /^[。、「『（(　 ]$/.test(p1.surface_form))) return { surface: '後', kana: 'ノチ', options: ['ノチ', 'アト', 'ゴ'] };
    // 「吉野家文書」「武家文書」「文書群」：古文書の 文書 はモンジョ（千葉県文書館の点字）。ふだんはブンショ
    // 「大曽根(芳)家文書」：家文書 の 家 は ケ（辞書は カ と読むことがある）
    if (surf === '家' && t.pos === '名詞' && n1 && n1.surface_form === '文書' && /^カ$/.test(t.reading || '')) return { surface: '家', kana: 'ケ', options: ['ケ', 'カ', 'イエ'], attach: true };
    if (surf === '文書' && t.pos === '名詞' && p1 && (/^(家|武家|商家|寺社|村方|地方|社寺|旧家|藩|大名|名主|庄屋|古|有|区有|村有|町有|共有|寺院|神社|文庫)$/.test(p1.surface_form) || (/.家$/.test(p1.surface_form) && p1.pos === '名詞'))) return { surface: '文書', kana: 'モンジョ', options: ['モンジョ', 'ブンショ'] };
    // 古文書の話（朱印状・印判状・検地・年貢・名主・庄屋・寺領・判物・書状・証文）のなかの 文書 は モンジョ（千葉県文書館の点字）。文書館 は ブンショカン のまま
    if (surf === '文書' && t.pos === '名詞' && !(n1 && /^(館|課|係|番号|管理|整理|作成|保存期間)/.test(n1.surface_form)) &&
      /朱印状|印判状|古文書|検地|年貢|名主|庄屋|寺領|判物|書状|証文|知行|領知|村方|御用留|宗門|人別|高札|触書|廻状|家文書/.test(tokens.slice(Math.max(0, i - 40), i + 30).map(x => x.surface_form).join('')))
      return { surface: '文書', kana: 'モンジョ', options: ['モンジョ', 'ブンショ'] };
    // 「吉野家文書」の 家 はケ（辞書の ヨシノヤ ではない）
    if (/^[一-鿿々]{1,3}家$/.test(surf) && t.pos === '名詞' && n1 && n1.surface_form === '文書' && /ヤ$/.test(t.reading || '')) return { surface: surf, kana: longVowel(t.reading.replace(/ヤ$/, 'ケ'), t.reading.replace(/ヤ$/, 'ケ'), false), options: [longVowel(t.reading.replace(/ヤ$/, 'ケ'), t.reading.replace(/ヤ$/, 'ケ'), false), t.reading] };
    // 「地区街づくり」：づくり の前の 街 はマチ（区切る）。「サイン入り色紙」の 色紙 はシキシ
    if (surf === '街' && n1 && /^(づくり|作り|並み|歩き|角)$/.test(n1.surface_form)) return { surface: '街', kana: 'マチ', options: ['マチ', 'ガイ'], brk: !!(p1 && p1.pos === '名詞') };
    if (surf === '色紙' && p1 && /(サイン|寄せ書き|直筆|入り)$/.test(p1.surface_form)) return { surface: '色紙', kana: 'シキシ', options: ['シキシ', 'イロガミ'] };
    // 「色紙を抽選で10人にプレゼント」：抽選・プレゼント・サイン と同じ文の 色紙 も シキシ（広報なごや点字版）
    if (surf === '色紙' && /抽選|プレゼント|サイン|寄せ書き|直筆|選手|監督|記念/.test(tokens.slice(Math.max(0, i - 8), i + 10).map(x => x.surface_form).join(''))) return { surface: '色紙', kana: 'シキシ', options: ['シキシ', 'イロガミ'] };
    // 「カツ丼」「海鮮丼」：名詞のあとの 丼 はドン（続ける）。ひとつだけの 丼 はドンブリ
    if (surf === '丼' && t.reading === 'ドンブリ' && p1 && p1.pos === '名詞' && !p1.isNumber) return { surface: '丼', kana: 'ドン', options: ['ドン', 'ドンブリ'], attach: true };
    // 「表へ出る」「表に出る」「表の戸」：オモテ（手本 オモテエ 67：2、小説の振り仮名 おもて 556：21）
    if (surf === '表' && t.pos === '名詞' && n1 && n1.surface_form === 'へ' && tokens[i + 2] && tokens[i + 2].surface_form === 'の') return { surface: '表', kana: 'ヒョー', options: ['ヒョー', 'オモテ'] }; // 「表への記載は省略」（議会だより点字版 ヒョーエノ）
    // （表の雨戸・表の六帖・表の三番・表の店台、表を閉める、表から声をかける も オモテ：赤ひげ診療譚・青べか物語の点字）
    if (surf === '表' && t.pos === '名詞' && n1 && (n1.surface_form === 'へ' || (n1.surface_form === 'に' && tokens[i + 2] && /^(出|で)/.test(tokens[i + 2].surface_form)) ||
      (n1.surface_form === 'の' && tokens[i + 2] && (/^(戸|雨戸|大戸|板戸|格子戸|門|通り|間|座敷|口|方|障子|格子|縁|店|店台|土間|往来|窓|庭|玄関|二階|帖|畳)$/.test(tokens[i + 2].surface_form) || (/^[一二三四五六七八九十]+$/.test(tokens[i + 2].surface_form) && tokens[i + 3] && /^(番|帖|畳|間)$/.test(tokens[i + 3].surface_form)) || /^[一二三四五六七八九十][番帖畳間]$/.test(tokens[i + 2].surface_form))) ||
      (n1.surface_form === 'を' && tokens[i + 2] && /^(閉め|締め|開け|明け|あけ|しめ)/.test(tokens[i + 2].surface_form)) ||
      (n1.surface_form === 'から' && tokens[i + 2] && /^(入|はい|帰|かえ|呼|よ[びばん]|声|戻|もど|覗|のぞ)/.test(tokens[i + 2].surface_form)))) return { surface: '表', kana: 'オモテ', options: ['オモテ', 'ヒョー'] };
    // 「カードの点字シールを表にして」：シール・カード・紙 などを 表にする は おもてを上にする（オモテ。日盲社協の点字）。「データを表にする」は ヒョー
    if (surf === '表' && t.pos === '名詞' && n1 && n1.surface_form === 'に' && tokens[i + 2] && /^(し|する|すれ|さ)/.test(tokens[i + 2].surface_form) && p1 && p1.surface_form === 'を' && p2 &&
      /(シール|カード|紙|用紙|封筒|札|はがき|ハガキ|葉書|コイン|硬貨|写真|シート|トランプ|名刺|便箋|チケット|券|皿|布)$/.test(p2.surface_form)) return { surface: '表', kana: 'オモテ', options: ['オモテ', 'ヒョー'] };
    // 小説の文書では、表の入り口・表にいる・表に面した・その表には（封筒の表）も オモテ（振り仮名注釈コーパス オモテ 2,508：ヒョー 323。江戸川乱歩『怪人二十面相』の点字）。
    // 下の表・次の表・表に示す・表のとおり は ヒョー
    if (surf === '表' && t.pos === '名詞' && t.pos_detail_1 !== '接尾' && litDoc() && n1 && /^(の|に|を|で|から|へ|は|も|が|には|では)$/.test(n1.surface_form) &&
      !(p1 && (/^(下|上|次|左|右|別|以下|以上|前|後|同|年|一覧|成績|時間|時刻|予定|統計|比較|対照|対比|図|グラフ)$/.test(p1.surface_form) || (p1.surface_form === 'の' && p2 && /^(下|上|次|左|右|以下|前|後|同じ|こちら|次|下記|上記|前記|後記|別紙)$/.test(p2.surface_form)))) &&
      !/^(に|を|の|で|は|が|には|では)(示|まとめ|纏め|参照|とおり|通り|作|つく|記入|記載|記し|書き込|掲|載|見る|見れ|見て|見ると|ごと|中|左|右|上|下|欄|項目|数字|数値|番号|行|列|一部|部分|一小部分|[一二三四五六七八九十0-9０-９])/.test(n1.surface_form + tokens.slice(i + 2, i + 4).map(x => x.surface_form).join(''))) return { surface: '表', kana: 'オモテ', options: ['オモテ', 'ヒョー'] };
    // 「可決・全」「認定・全」（全員一致）：1字の 全 は ゼン（辞書の チョン は朝鮮の姓。全斗煥 のように名前が続くときだけ）
    if (surf === '全' && t.pos === '名詞' && t.reading === 'チョン' && !(n1 && n1.pos === '名詞' && n1.pos_detail_1 === '固有名詞')) return { surface: '全', kana: 'ゼン', options: ['ゼン', 'チョン'] };
    // 「他の人」「他の者」：ホカ（小説の点字：ホカノ 2,511・タノ 126）。「他の制度」のような漢語の前はタ（公式の資料）
    if (surf === '他' && t.pos === '名詞' && n1 && n1.surface_form === 'の' && tokens[i + 2] && !legalText(tokens) && /^(人|者|子|男|女|奴|客|家|部屋|事|こと|物|もの|ところ|所|日|時|連中|みんな|皆|人たち|人達|人々|仲間|兄弟|娘|子供|子ども|奴ら|方々|女たち|男たち|ひと|やつ|話|手|道|声|顔|目|眼|口|店|村|町|国|少年|少女|女房|亭主|医者|医員|奉公人|若者|老人|乗客|女中|小僧|誰|誰か|だれ|だれか|何|なに|何か|なにか|方|お客|お客さん)$/.test(tokens[i + 2].surface_form)) return { surface: '他', kana: 'ホカ', options: ['ホカ', 'タ'] };
    // 「他の一人」「他の三人の子供」「他の医員たち」：数や人の数え方・たち のつく語の前もホカ（小説の点字）
    if (surf === '他' && t.pos === '名詞' && n1 && n1.surface_form === 'の' && tokens[i + 2] && !legalText(tokens) &&
      ((tokens[i + 2].pos_detail_1 === '数' && tokens[i + 3] && /^(人|つ|名)$/.test(tokens[i + 3].surface_form)) || /^(一人|二人)$/.test(tokens[i + 2].surface_form) || (tokens[i + 3] && /^(たち|達|ら)$/.test(tokens[i + 3].surface_form)))) return { surface: '他', kana: 'ホカ', options: ['ホカ', 'タ'] };
    // 「後から来た」：数や時のあとでない 後から はアトカラ（三日後から はゴ）
    if (surf === '後' && t.pos === '名詞' && n1 && n1.surface_form === 'から' && !(p1 && (p1.isNumber || /^(日|年|月|週|時間|分|秒|か月|ヶ月|カ月|週間|年間|日間|その|この)$/.test(p1.surface_form))) && !(p1 && p1.pos === '名詞' && /^[一-鿿]{2,}$/.test(p1.surface_form) && /^(一般|サ変接続)$/.test(p1.pos_detail_1))) return { surface: '後', kana: 'アト', options: ['アト', 'ゴ', 'ノチ'], brk: !!(p1 && !/^[。、「『（(　 ]$/.test(p1.surface_form)) };
    // 「放っておく」：ホーッテ（ハナッテ ではない）
    if (/^放っ$/.test(surf) && t.pos === '動詞' && n1 && n1.surface_form === 'て' && tokens[i + 2] && /^(お|置|は|も)/.test(tokens[i + 2].surface_form)) return { surface: '放っ', kana: 'ホーッ', options: ['ホーッ', 'ハナッ'] };
    // 「土がつく」「土の中」：ツチ。曜日の（土）・土・日 はド
    if (surf === '土' && t.reading === 'ド' && !t.wd && !(p1 && /^[（(・～〜]$/.test(p1.surface_form)) && !(n1 && /^[）)・～〜]$/.test(n1.surface_form)) && !(p1 && p1.isNumber)) return { surface: '土', kana: 'ツチ', options: ['ツチ', 'ド'] };
    // 「十分ほど」「十分後」：時間の10プン。「十分に・十分だ」はジューブン
    if (surf === '十分' && n1 && /^(ほど|ばかり|くらい|ぐらい|間|後|前|以内|以上|おき|ごと|遅れ|足らず|余り|あまり|経っ|たっ|位)$/.test(n1.surface_form)) return { surface: '十分', kana: '10プン', options: ['10プン', 'ジューブン'] };
    // 「十分もすると」「十分も経たないうちに」：十分＋も＋する・経つ・待つ は 10分
    if (surf === '十分' && n1 && n1.surface_form === 'も' && tokens[i + 2] && /^(する|すれ|し|経|たっ|たた|たつ|待|歩|かか|走|乗)/.test(tokens[i + 2].surface_form)) return { surface: '十分', kana: '10プン', options: ['10プン', 'ジューブン'] };
    // 「この種の」「その種の」：シュ（日本点字委員会：コノ シュノ 14：0）
    if (surf === '種' && p1 && /^(この|その|あの|どの|同|各|ある|或る)$/.test(p1.surface_form) && n1 && n1.surface_form === 'の') return { surface: '種', kana: 'シュ', options: ['シュ', 'タネ'] }; // ある種の アル シュノ
    // 「小・中・高」「中・高等部」の 中 はチュー
    if (surf === '中') {
      // 中点のあとのあき（ショー・ チュー）は飛ばして前後を見る
      const sk = (k, d) => { while (tokens[k] && /^[\s　]+$/.test(tokens[k].surface_form)) k += d; return tokens[k]; };
      const a1 = sk(i + 1, 1), a2 = a1 ? sk(tokens.indexOf(a1) + 1, 1) : null, b1 = sk(i - 1, -1), b2 = b1 ? sk(tokens.indexOf(b1) - 1, -1) : null;
      if ((a1 && a1.surface_form === '・' && a2 && /^高/.test(a2.surface_form)) || (b1 && b1.surface_form === '・' && b2 && /^(小|中|小学)$/.test(b2.surface_form))) return { surface: '中', kana: 'チュー', options: ['チュー', 'ナカ'] };
    }
    // 人名や学位のあとの 博士 はハクシ（那珂通世博士 ナカ ミチヨ ハクシ、文学博士、博士課程。日本点字委員会：ハクシ 205・ハカセ 1）。ふだんはハカセ
    if (surf === '博士' && t.pos === '名詞' && ((p1 && (p1.pos_detail_2 === '人名' || p1.nameWord || /学$/.test(p1.surface_form) || (/^[ァ-ヺー]{2,}$/.test(p1.surface_form) && !/^(お天気|クイズ|ゲーム|カブトムシ|クワガタ|ロボット|キノコ|サカナ|ムシ|コンピューター|ラーメン)$/.test(p1.surface_form)))) || (n1 && /^(課程|号|論文|研究員|前期|後期|学位)/.test(n1.surface_form)))) return { surface: '博士', kana: 'ハクシ', options: ['ハクシ', 'ハカセ'] };
    // 「そんな方たち」「この方たち」：方＋たち・達 は人（カタタチ。ホータチ という語はない）
    if (surf === '方' && n1 && /^(たち|達)$/.test(n1.surface_form) && n1.pos_detail_1 === '接尾') return { surface: '方', kana: 'カタ', options: ['カタ', 'ホー'], brk: !(p1 && p1.pos === '名詞' && p1.pos_detail_1 !== '代名詞') };
    // 動詞のあとの「方」は人（希望する方は → キボー スル カタワ）
    // （「生計を一にする方」：辞書でまとめた語 一にする のあとも動詞のあとと同じ）
    if (surf === '方' && p1 && (p1.pos === '動詞' || p1.pos === '助動詞' || (/(?:にする|とする)$/.test(p1.surface_form) && p1.surface_form.length > 3)) && (t.pos_detail_1 === '非自立' || t.pos_detail_1 === '接尾')) {
      // 「読み方」（動詞の連用形＋方）は続けてカタ。「行ける方」「していない方」（人）は区切ってカタ。「した方がよい」（比べる）はホー
      const n2 = tokens[i + 2];
      // 比べる言い方（〜した方がよい、〜いく方が、〜した方が分かりやすい。日本点字委員会：ホーガ）
      // （「方が、」は、読点のあとに よい・より などが続くときだけ比べる言い方。「障害のある方が、心を込めて製作した」は人）
      if (n1 && n1.surface_form === 'が' && n2 && (/^(よい|良い|いい|良く|よく|まし|便利|楽|安全|確実|早い|効果|分かり|わかり|読み|望まし|自然|速い|速く|適切|適当|合理|無難|有利|安心|助か|はるか|ずっと|もっと|断然|むしろ|かえって|却って|よほど|よっぽど|お得|得)/.test(n2.surface_form) || /^(いん|いいん)$/.test(n2.surface_form) || /^お得/.test(n2.surface_form + (tokens[i + 3] ? tokens[i + 3].surface_form : '')) ||
        (n2.surface_form === '、' && /^(よい|良い|いい|良く|よく|まし|より|ずっと|はるかに|むしろ|かえって|却って|断然|便利|楽|安全|確実|効果|好都合|都合が|得策|賢明|上策|自然|普通|一般的|現実的|効率|効果的|手っ取り早|ベター|無難|有利)/.test(tokens.slice(i + 3, i + 6).map(x => x.surface_form).join('')))) &&
        !(n2.pos_detail_1 === '形容動詞語幹' && tokens[i + 3] && tokens[i + 3].surface_form === 'に')) return { surface: '方', kana: 'ホー', options: ['ホー', 'カタ'], brk: true }; // 「障害のある方が安全に移動する」（安全に＝副詞）は人
      // 「外に捨てる方が安い」「優れた方を選ぶ」：比べる述語・選ぶ も ホー
      // 「死ぬ方が屈辱を受けるよりもましだ」：あとの より〜まし で比べているときも ホー
      if (n1 && /^(が|は)$/.test(n1.surface_form) && /^[^。！？]{0,24}?より(も|は)?、?(ずっと|はるかに|遥かに|よほど|よっぽど|まだ|断然|格段に)?(まし|マシ|いい|よい|良い|良かっ|よかっ|楽|ベター|得|安全|確実|簡単|好き|大事|大切|重要|早|速|安|多|少な|大き|小さ|高|低)/.test(tokens.slice(i + 2, i + 18).map(x => x.surface_form).join(''))) return { surface: '方', kana: 'ホー', options: ['ホー', 'カタ'], brk: true };
      // 「むしろ上方に組み込まれた方が」：前に むしろ があるときも比べる ホー
      if (n1 && n1.surface_form === 'が' && /(むしろ|いっそ|かえって|却って)/.test(tokens.slice(Math.max(0, i - 10), i).map(x => x.surface_form).join(''))) return { surface: '方', kana: 'ホー', options: ['ホー', 'カタ'], brk: true };
      // 「流失してしまった方はなし」「知らなかった方が多く、」は人
      // 「そういう方が多かった」「来られる方が多い」：方が 多い・少ない・いる は人（ひろしま県民だよりの点字 ソー イウ カタガ オオカッタ）
      const ppl = n2 && (/^(なし|無し|ない|無い|なく|おらず|いない|いません|おりません)$/.test(n2.surface_form) || (/^(多く|少なく)$/.test(n2.surface_form) && tokens[i + 3] && /^[、。]$/.test(tokens[i + 3].surface_form)) ||
        (n1 && n1.surface_form === 'が' && /^(多い|多く|多かっ|少ない|少なく|少なかっ|いる|い|いらっしゃ|おられ|おら)$/.test(n2.surface_form) && !/より|むしろ/.test(tokens.slice(Math.max(0, i - 10), i + 6).map(x => x.surface_form).join(''))));
      // 「〜を云う方は嫌いです」（は のあと）は人。は のときは より などで比べているときだけ ホー
      const cmpWa = n1 && n1.surface_form === 'は' && /より|ずっと|はるかに|むしろ/.test(tokens.slice(Math.max(0, i - 10), i + 6).map(x => x.surface_form).join(''));
      if (!ppl && n1 && (((n1.surface_form === 'が' || cmpWa) && (predAdj(n2, tokens[i + 3], tokens[i + 4]) || cmpAfterGa(n2, tokens[i + 3]))) || (n1.surface_form === 'を' && n2 && /^(選|えら|取|と[らりるれろっ]|好|この|重視|優先|採)/.test(n2.surface_form))) &&
        !(p1.pos === '動詞' && /^連用/.test(p1.conjugated_form || ''))) return { surface: '方', kana: 'ホー', options: ['ホー', 'カタ'], brk: true };
      // 小説の文書では、動詞のあとの 方 も ホー（殺した方が・貰う方が・話す方が都合が好い。夏目漱石『それから』の点字）。
      // いらっしゃる・なさる・お〜 などの敬語のあとと、方が多い・いない（人）は カタ
      // （「裏門のところにいた方ですか」「話さない方だから」：方です・方だ は人。江戸川乱歩・山本周五郎の点字 カタ）
      // （「まじめな方は」「御高名な方は」：形容動詞の な のあとは人）
      if (litDoc() && !ppl && !(p1.pos === '動詞' && /^連用/.test(p1.conjugated_form || '')) && !(n1 && /^(です|でし|だ|だっ|だろ|でしょ|な|なら)$/.test(n1.surface_form)) && p1.surface_form !== 'な' &&
        !tokens.slice(Math.max(0, i - 4), i).some(x => /^(いらっしゃ|おっしゃ|なさ|下さ|くださ|おいで|お見え|お越し|見え)/.test(x.surface_form) || (x.pos === '接頭詞' && /^(お|ご|御)$/.test(x.surface_form))) &&
        // 「ここまで読まれた方は」：れ・られ（敬語）のあとも人
        !(p1.surface_form === 'た' && p2 && /^(れ|られ)$/.test(p2.surface_form))) return { surface: '方', kana: 'ホー', options: ['ホー', 'カタ'], brk: true };
      if (p1.pos === '動詞' && /^連用/.test(p1.conjugated_form || '')) return { surface: p1.surface_form + '方', kana: 'カタ', options: ['カタ', 'ホー'] };
      // 「二人のすわっている方へだんだん近づいて来る」「米の積んである方へ出かけて行く」「青年たちのいる方をのぞかせた」：動く向き・見る向きは ホー
      const mvAt = k => { while (tokens[k] && (tokens[k].pos === '副詞' || /^(も|と|まで|は)$/.test(tokens[k].surface_form))) k++; const x = tokens[k]; return !!(x && x.pos === '動詞' && /^(近づ|近寄|ちかづ|ちかよ|歩|走|駆け|行|い[かきくけこっ]$|来|き[たて]$|やって|出かけ|でかけ|向か|向い|向き|進ん|進む|戻|帰|逃げ|飛ん|寄っ|寄る|移っ|移る|廻っ|回っ|まわっ|曲が|まが|傾|転が|流れ)/.test(x.surface_form)); };
      if (n1 && ((/^(へ|に)$/.test(n1.surface_form) && mvAt(i + 2)) ||
        (n1.surface_form === 'を' && n2 && !/^(見かけ|見守|見送|見舞|見習|見つけ|見つか|見出|見いだ|見極|見直)/.test(n2.surface_form) && (/^(見|眺め|ながめ|指|睨|にら|窺|うかが|のぞ|覗|透かし|凝視|注視|みつめ|見つめ|見詰め|振り返|ふりかえ|振り向|ふりむ)/.test(n2.surface_form) || /^み(た|て|る|れ|よ|ながら)?$/.test(n2.surface_form))))) return { surface: '方', kana: 'ホー', options: ['ホー', 'カタ'], brk: true };
      return { surface: '方', kana: 'カタ', options: ['カタ', 'ホー'], brk: true };
    }
    // 「ご都合の悪い方」「お困りの方」：形容詞のあとの「方」も人（カタ）。比べるとき（よい方が）はホー
    if (surf === '方' && p1 && p1.pos === '形容詞' && (t.pos_detail_1 === '非自立' || t.pos_detail_1 === '接尾')) {
      const n2 = tokens[i + 2];
      // 「良い方の目」「大きい方を選ぶ」は比べる言い方なのでホー（公式：ヨイ ホーノ メ）
      // 「文字が読みづらい方のために」「お困りの方のための」は人（カタ。藤井寺市の点字 ヨミヅライ カタノ）
      // （「住まいのない方の相談」「保険証のない方の」：〜の・〜が ない 方の は人）
      const cmp = (n1 && n1.surface_form === 'の' && !(n2 && /^(ため|為|ために|ための|皆さん|皆様|方々|ご家族|家族|相談|お手伝い|支援|サポート|窓口)/.test(n2.surface_form)) && !(/^(ない|無い)$/.test(p1.surface_form) && p2 && /^(の|が)$/.test(p2.surface_form))) || (n1 && n1.surface_form === 'が' && n2 && /^(よい|良い|いい|良く|よく|まし|便利|楽|安全|確実|早い|効果|かえって|却って|むしろ|ずっと|はるかに|よほど|よっぽど|望まし|好まし|有利|得策|無難)/.test(n2.surface_form)) ||
        (n1 && /^(を|に|へ)$/.test(n1.surface_form) && /^(大き|小さ|高|低|多|少な|長|短|良|よ|い|早|遅|近|遠|重|軽|広|狭|強|弱|新し|古|安|濃|薄|太|細|明る|暗)い$/.test(p1.surface_form)) ||
        // 「音が大きい方が、」「値の小さい方は」：もの・ことが主語の 大きい・小さい などの 方 も比べる ホー。前や後に より があるときも
        (n1 && /^(が|は|も)$/.test(n1.surface_form) && /^(大き|小さ|高|低|多|少な|長|短|早|遅|近|遠|重|軽|広|狭|強|弱|新し|古|安|濃|薄|太|細|明る|暗|うるさ|若|深|浅|厚|硬|固|速|大きかっ|小さかっ)い$/.test(p1.surface_form) &&
          ((p2 && /^(が|の)$/.test(p2.surface_form) && tokens[i - 3] && !/(者|人|方|さん|様|先生|男|女|子)$/.test(tokens[i - 3].surface_form) &&
            // 「重症化リスクの高い方が入院」「所得の低い方は」：人の性質（リスク・年齢・所得 など）の 高い・低い 方 は、あとに比べる述語（有利だ・よい）がなければ人（カタ。ひろしま県民だより）
            !(/(リスク|可能性|危険性|必要性|必要度|年齢|年令|学年|介護度|等級|所得|収入|関心|意欲|意識|重症度|緊急性|優先度|支援度)$/.test(tokens[i - 3].surface_form) && !(n2 && (predAdj(n2, tokens[i + 3], tokens[i + 4]) || cmpAfterGa(n2, tokens[i + 3]))))) || /より/.test(tokens.slice(Math.max(0, i - 10), i + 12).map(x => x.surface_form).join('')) ||
            // 「（新しい資格確認書が届いたら、）古い方は破棄する」：前が文の切れ目で、人を言う 若い などでないもの（若い方・お若い方 は人）
            (!/^若い$/.test(p1.surface_form) && (!p2 || /^[、。「」（）\s　]$/.test(p2.surface_form)) && n1.surface_form !== 'も'))) ||
        // 「県内の幹線網の中では遅い方であった」：〜い方である・〜い方だ（その傾向がある）
        // 「眼の恰好は細長い方であるが」「頭も悪い方じゃない」：形容詞＋方である・方じゃない（その傾向）はどの形容詞でも ホー（夏目漱石『それから』の点字）
        (n1 && n1.surface_form === 'で' && n2 && /^(ある|あっ|あり)$/.test(n2.surface_form)) ||
        (n1 && /^(じゃ|では)$/.test(n1.surface_form) && n2 && /^(ない|なかっ|なく|あり|ありません)/.test(n2.surface_form)) ||
        (n1 && n1.surface_form === 'で' && n2 && n2.surface_form === 'は' && tokens[i + 3] && /^(ない|なかっ|なく|あり)/.test(tokens[i + 3].surface_form)) ||
        (n1 && n1.surface_form === 'で' && n2 && /^(ある|あっ|あり|す)$/.test(n2.surface_form) && /^(大き|小さ|高|低|多|少な|長|短|早|遅|近|遠|重|軽|広|狭|強|弱|新し|古|安|濃|薄|太|細|明る|暗|うるさ|深|浅|厚|硬|固|速|良|よ|い|うま|上手|下手|まし)い$/.test(p1.surface_form));
      if (cmp) return { surface: '方', kana: 'ホー', options: ['ホー', 'カタ'], brk: true };
      // 小説の文書では 怖い方が先に立つ・肉の多い方だった も ホー（若い方・お〜 は人）
      if (litDoc() && !/^(若い|わかい)$/.test(p1.surface_form) && !tokens.slice(Math.max(0, i - 3), i).some(x => x.pos === '接頭詞' && /^(お|ご|御)$/.test(x.surface_form))) return { surface: '方', kana: 'ホー', options: ['ホー', 'カタ'], brk: true };
      return { surface: '方', kana: 'カタ', options: ['カタ', 'ホー'], brk: true };
    }
    // 「実施した後に」「終わった後」：動詞・た のあとの「後」はアト（公式 222：105）
    // 「承認をした後において」（法令）は ノチ
    if (surf === '後' && p1 && (p1.pos === '動詞' || (p1.pos === '助動詞' && /^(た|だ)$/.test(p1.surface_form))) && t.pos === '名詞' && n1 && (n1.surface_form === 'において' || (n1.surface_form === 'に' && tokens[i + 2] && /^(おいて|於て|於いて)$/.test(tokens[i + 2].surface_form)))) return { surface: '後', kana: 'ノチ', options: ['ノチ', 'アト', 'ゴ'] };
    if (surf === '後' && p1 && (p1.pos === '動詞' || (p1.pos === '助動詞' && /^(た|だ)$/.test(p1.surface_form))) && t.pos === '名詞') return { surface: '後', kana: 'アト', options: ['アト', 'ノチ', 'ゴ'] };
    // 「申込前」「受付前」：動詞のような名詞のあとの「前」はマエと読んで区切る（公式：モーシコミ マエ 24：0）
    if (surf === '前' && p1 && p1.pos === '名詞' && /(込|込み|付|付け|続|続き)$/.test(p1.surface_form)) return { surface: p1.surface_form + '前', kana: 'マエ', options: ['マエ', 'ゼン'], brk: true };
    // 「年4回」「年に1度」の年はネン（公式 199：55、194：7）
    if (surf === '年' && t.pos === '名詞' && !(p1 && p1.isNumber) && n1 && (n1.isNumber || (n1.surface_form === 'に' && tokens[i + 2] && tokens[i + 2].isNumber))) return { surface: '年', kana: 'ネン', options: ['ネン', 'トシ'] };
    // 「当該数」「定める数」：スー（法令・統計の書き方）。「〜の数」「その数」はふつうカズ（日本点字委員会：ページノ カズ、テンノ カズ。小説の振り仮名もカズ 9：5）
    if (surf === '数' && p1 && (/^(当該|同|総)$/.test(p1.surface_form) || p1.pos === '動詞') && t.reading === 'カズ') return { surface: '数', kana: 'スー', options: ['スー', 'カズ'] };
    // 法令の文では、「その数」「〜した数未満」の 数 もスー（厚生労働省の点字）
    if (surf === '数' && t.reading === 'カズ' && legalText(tokens) && p1 && (/^(その|この|当該)$/.test(p1.surface_form) || p1.pos === '助動詞' || p1.pos === '形容詞')) return { surface: '数', kana: 'スー', options: ['スー', 'カズ'] };
    if (surf === '数' && p1 && /^(の|その|この)$/.test(p1.surface_form) && t.reading === 'カズ') {
      // 法令や統計の文（当該・規定・算定・端数・乗じ・未満 などがある文）はスー（厚生労働省の点字：労働者の数 スー 87：0）
      if (legalText(tokens)) return { surface: '数', kana: 'スー', options: ['スー', 'カズ'] };
      return { surface: '数', kana: 'カズ', options: ['カズ', 'スー'] };
    }
    // 「機関の長」「その長」：チョー
    if (surf === '長' && p1 && /^(の|その|当該|この)$/.test(p1.surface_form) && (!n1 || !/^(い|く|かっ|さ|すぎ)/.test(n1.surface_form))) return { surface: '長', kana: 'チョー', options: ['チョー', 'ナガ'] };
    return null;
  }

  // 4字以上の漢字の1語（関東大震災・弘法大師・年末年始・高等学校）は、辞書が知っている2つの語に分けられて、どちらも3拍以上なら区切る
  // （公式の点字データ：カントー ダイシンサイ 72：0、コートー ガッコー 434：0、メイジ イシン 48：0）。
  // 前の語はいちばん長いものを選び、そのあとが1語でなければ分けない（図書館｜長）。連濁して1語になった語（株式会社 カブシキガイシャ 837：0）は分けない
  const COORD = new Set(['都道府県', '市区町村', '小中学校', '東西南北', '春夏秋冬', '老若男女', '冠婚葬祭', '喜怒哀楽', '都道府県庁', '区市町村']);
  function splitCompound(t, kana, tokenize) {
    const S = t.surface_form;
    if (!tokenize || !/^[一-鿿々]{4,}$/.test(S) || / /.test(kana) || COORD.has(S)) return null;
    const one = x => {
      const a = tokenize(x);
      return a.length === 1 && a[0].pos === '名詞' && a[0].word_type === 'KNOWN' && !['接尾', '非自立', '数', '代名詞'].includes(a[0].pos_detail_1) && a[0].reading && a[0].reading !== '*' ? a[0] : null;
    };
    const kanaOf = a => longVowel(a.reading, a.pronunciation && a.pronunciation !== '*' ? a.pronunciation : a.reading, false);
    const mo = (x, kx) => isKanji2(x) ? 3 : moraCount(kx);
    // 3つ以上の語でできた1語（東京工業大学・東京急行電鉄）は、あとの部分をさらに分ける（トーキョー コーギョー ダイガク）
    const go = (s, kn, depth) => {
      for (let k = s.length - 2; k >= 2; k--) {
        const a = one(s.slice(0, k));
        if (!a) continue;
        let ka = kanaOf(a);
        // 日本 の読み（ニッポン・ニホン）は1語の読みのほうに合わせる（東日本旅客鉄道 ヒガシニホン）
        if (!kn.startsWith(ka)) { const k2 = /ニッポン/.test(ka) ? ka.replace(/ニッポン/g, 'ニホン') : ka.replace(/ニホン/g, 'ニッポン'); if (kn.startsWith(k2)) ka = k2; }
        if (!kn.startsWith(ka) || mo(s.slice(0, k), ka) < 3) return null;
        const rest = s.slice(k), kr = kn.slice(ka.length);
        const b = one(rest);
        if (b) { let kb = kanaOf(b); if (kb !== kr && kb.replace(/ニッポン/g, 'ニホン') === kr.replace(/ニッポン/g, 'ニホン')) kb = kr; return kb === kr && mo(rest, kb) >= 3 ? [ka, kb] : null; }
        if (depth < 3 && rest.length >= 4) { const sub = go(rest, kr, depth + 1); if (sub) return [ka, ...sub]; }
        return null;
      }
      return null;
    };
    const parts = go(S, kana, 0);
    return parts ? parts.join(' ') : null;
  }

  // 1行分の kuromoji トークン → 分かち書きした点字仮名
  function tokensToKana(rawTokens, opts) {
    const tokens = splitAfterTime(prepareTokens(applyHiraLex(applyLexicon(mergeLaughter(fixHiraBlobs(fixRedup(joinNumeralNames(splitFullNames(joinSpacedKanji(splitKataTokens(rawTokens, opts && opts.tokenize), opts && opts.tokenize), opts && opts.tokenize), opts && opts.tokenize), opts && opts.tokenize), opts && opts.tokenize))))), opts && opts.tokenize);
    let out = '';
    const unresolved = [];
    const checks = [];
    const ctx = { attachNext: false, prevMora: 0, curMora: 0 };
    let prev = null;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      const surf = t.surface_form;
      if (/^[\s　]+$/.test(surf)) { out += ' '; prev = null; ctx.attachNext = false; continue; }
      // カタカナ語どうしを区切る中点はマスあけにする（ルイ・ブライユ → ルイ ブライユ）
      const nx = tokens[i + 1];
      // 辞書が2語に分けたカタカナ語（スマート＋フォン）は、続いたカタカナをひとまとめにして見る
      let runA = ''; for (let k = i - 1; k >= 0 && /^[ァ-ヺー]+$/.test(tokens[k].surface_form); k--) runA = tokens[k].surface_form + runA;
      // あとに など・等・や が続くか（3つ以上の並びは ワーク・ライフ・バランス のような一つの語が多いので見ない）
      let listLike = false;
      { let k = i + 1; while (k < tokens.length && /^[ァ-ヺー]+$/.test(tokens[k].surface_form)) k++; if (k < tokens.length && /^(など|等|や|などの)$/.test(tokens[k].surface_form)) listLike = true; }
      if (surf === '・' && prev && nx && /^[ァ-ヺー]+$/.test(prev.surface_form) && /^[ァ-ヺー]+/.test(nx.surface_form) && !kataDotKeep(prev.surface_form, nx.surface_form.replace(/・.*/, ''), prev, nx, runA, listLike)) {
        out += ' '; prev = null; ctx.attachNext = false; continue;
      }
      let r = tokenKana(t, prev, tokens[i + 1], opts);
      const ctxCheck = contextReading(tokens, i);
      if (ctxCheck) { r = { kana: ctxCheck.kana, attachNext: ctxCheck.attachNext }; checks.push(ctxCheck); if (ctxCheck.attach) ctx.attachHere = true; }
      if (r.unresolved) unresolved.push(surf);
      // 読みの直しの表（FIX_W・FIX_N）：コーパスで多くの作品で決まっている読みに直す。数のそばや曜日、前後で決めた読みは直さない
      let fixed = !!t.fixKana;
      // 古い送り仮名で辞書が分けた語（怖|ろ|しい、落着|い|た）は、直した字のあとのひらがなを続けて書く
      if (ctx.glue) {
        if (/^[ぁ-ゖー]+$/.test(surf) && t.pos !== '助詞' && t.pos !== '助動詞') ctx.attachHere = true;
        else ctx.glue = false;
      }
      if (!fixed && !ctxCheck && !t.wd && !WORD_READ[surf] && !t.isNumber && r.kana && !r.eatNext && (FIX_W.size || FIX_N.size)) {
        const pv = tokens[i - 1], nx = tokens[i + 1];
        // （中点でつないだ外国の人名のカタカナ（ケン・リュウ）は書いてあるとおり：動物の リュウ（竜）の直しを当てない。点字図書館の目録 ケン リュウ）
        const kataName = /^[ァ-ヺー]+$/.test(surf) && pv && pv.surface_form === '・' && (!nx || /^(著|訳|編|作|絵|氏|さん|監修|ほか|他)$/.test(nx.surface_form) || /^[\s　、。，．）)」』]+$/.test(nx.surface_form));
        if (!(pv && pv.isNumber) && !(nx && nx.isNumber) && !kataName) {
          const base = surf + '\t' + t.pos + '\t' + (t.pos_detail_1 || '') + '\t' + r.kana;
          const fw = FIX_W.get(base);
          let to = null;
          if (fw) {
            const comp = (pv && (pv.pos === '名詞' || pv.pos === '接頭詞')) || (nx && nx.pos === '名詞');
            const R0 = t.reading && t.reading !== '*' ? t.reading : null;
            const dr = R0 ? longVowel(R0, t.pronunciation && t.pronunciation !== '*' ? t.pronunciation : R0, t.pos === '動詞') : null;
            const rule = dr !== null && r.kana !== dr && !/^[ァ-ヺー]+$/.test(surf);
            if (fw.cls.has((comp ? 'C' : 'A') + (rule ? 'R' : ''))) to = fw.to;
          } else if (FIX_N.size) {
            const ns = nx ? nx.surface_form : '';
            to = FIX_N.get(base + '\t' + (/^[ぁ-ゖ]/.test(ns) ? ns[0] : (!nx || nx.pos === '記号') ? 'S' : 'K')) || null;
            if (to && /^[ぁ-ゖー]+$/.test(ns) && nx.pos !== '助詞' && nx.pos !== '助動詞') ctx.glue = true;
          }
          // 「平伏し」（ヒレフシ → ヘイフクシ）：2字の漢語＋する に直したときは、漢語と する を区切る（ヘイフク シテ）
          if (to && t.pos === '動詞' && /^[一-鿿]{2,}[しすせさ]$/.test(surf) && /[シスセサ]$/.test(to) && opts && opts.tokenize) {
            let st = null; try { st = opts.tokenize(surf.slice(0, -1)); } catch (e) { st = null; }
            if (st && st.length === 1 && st[0].pos_detail_1 === 'サ変接続' && st[0].reading && longVowel(st[0].reading, st[0].pronunciation || st[0].reading, false) === to.slice(0, -1)) to = to.slice(0, -1) + ' ' + to.slice(-1);
          }
          if (to) { r = { kana: to }; fixed = true; }
        }
      }
      if (t.pos === '名詞' && !t.isNumber && r.kana && !ctxCheck && !fixed && !WORD_READ[surf] && opts && opts.tokenize && !['接尾', '非自立', '数', '代名詞'].includes(t.pos_detail_1)) {
        const sp = splitCompound(t, r.kana, opts.tokenize);
        if (sp) r = Object.assign({}, r, { kana: sp, k0: r.kana });
      }
      // 「気がつく」は辞書が1語にするが、点字では キガ ツク と区切る（点字の手本 1,315：3）
      if (t.pos === '動詞' && /^気が[つ付]/.test(surf) && /^キガ(?! )/.test(r.kana || '')) r = Object.assign({}, r, { kana: r.kana.replace(/^キガ/, 'キガ ') });
      // 「役に立つ」「気に入る」も ヤクニ タツ、キニ イル と区切る（手本 ヤクニ タ 303：0）
      if (t.pos === '動詞' && /^(役に[立た]|気に[入い])/.test(surf) && /^(ヤクニ|キニ)(?! )/.test(r.kana || '')) r = Object.assign({}, r, { kana: r.kana.replace(/^(ヤクニ|キニ)/, '$1 ') });
      // 辞書にないひらがなの語（ひじょうな）の「ょう・ゅう」は長音（ヒジョーナ）
      if (t.word_type === 'UNKNOWN' && /^[ぁ-ゖー]+$/.test(surf) && r.kana && /[ョュ]ウ/.test(r.kana)) r = Object.assign({}, r, { kana: r.kana.replace(/([ョュ])ウ/g, '$1ー') });
      if (AMBIG[surf] && r.kana && !ctxCheck) checks.push({ surface: surf, kana: r.kana, options: AMBIG[surf] }); // 前後で決めた読み（ctxCheck）があれば候補は1回だけ
      // 追加の辞書で読みが割れる語（地名・人名など）は、ほかの読みを校正の候補に出す
      else if (t.lexAlts && r.kana) checks.push({ surface: surf, kana: r.kana, options: [r.kana, ...t.lexAlts.map(lexPron)].filter((x, k, a) => a.indexOf(x) === k), note: '大きな辞書で読みが割れる語です' });
      else if (t.isNumber && !r.day && tokens[i + 1] && tokens[i + 1].surface_form === '日') checks.push({ surface: surf + '日', kana: r.kana + 'ニチ', options: [r.kana + 'ニチ', r.kana + 'カ'] });
      ctx.curMora = moraOf(t, r.kana);
      ctx.nextIsCase = !!(tokens[i + 1] && tokens[i + 1].pos === '助詞' && /^(を|が|に|の|は|も|で|と)$/.test(tokens[i + 1].surface_form));
      ctx.honorific = !!(prev && tokens[i - 2] && tokens[i - 2].pos === '接頭詞' && /^(お|ご|御)$/.test(tokens[i - 2].surface_form) && prev.pos === '動詞');
      ctx.pp = i >= 2 ? tokens[i - 2] : null;
      ctx.nextSurf = tokens[i + 1] ? tokens[i + 1].surface_form : '';
      ctx.next2Surf = tokens[i + 2] ? tokens[i + 2].surface_form : '';
      ctx.next3Surf = tokens[i + 3] ? tokens[i + 3].surface_form : '';
      const brk = !ctx.attachHere && (needsBreak(t, prev, ctx) || ctx.forceBreak || !!(ctxCheck && ctxCheck.brk) || (!!t.lexBreak && !!prev));
      ctx.forceBreak = false; ctx.attachHere = false;
      // 調べる用：語ごとの読みを記録する（opts.trace に配列を渡したときだけ。ふだんは何もしない）
      if (opts && opts.trace) {
        const R0 = t.reading && t.reading !== '*' ? t.reading : null;
        const dr = R0 ? longVowel(R0, t.pronunciation && t.pronunciation !== '*' ? t.pronunciation : R0, t.pos === '動詞') : null;
        opts.trace.push({ s: surf + (r.eatNext && tokens[i + 1] ? tokens[i + 1].surface_form : ''), k: r.kana, k0: r.k0 || r.kana, p: t.pos, p1: t.pos_detail_1 || '', brk, rule: !!ctxCheck || (dr !== null && (r.k0 || r.kana) !== dr && !/^[ァ-ヺー]+$/.test(surf)), num: !!t.isNumber });
      }
      if (brk && out && !out.endsWith(' ')) out += ' ';
      if (brk && (ctx.prefixSep || ctx.markNoJoin) && out.endsWith(' ')) out += NOJOIN;
      ctx.prefixSep = false; ctx.markNoJoin = false;
      ctx.segMora = brk || !out ? ctx.curMora : (ctx.segMora || 0) + ctx.curMora;
      out += r.kana + (t.noSplit || NOSPLIT_WORDS.has(t.surface_form) ? NOSPLIT : '');
      // 外国語のあとで区切った1字の助詞（Tokyo ト カク）のあとの語は、点字図書で1語の組（とかく トカク）として続けない
      if ((brk || !prev) && t.pos === '助詞' && /^[ァ-ヺ]$/.test(r.kana || '')) ctx.markNoJoin = true;
      t._kana = r.kana;
      t._ate = !!r.eatNext; // 助数詞まで読んだ数（1組 → ヒトクミ、1日 → ツイタチ）
      if (r.eatNext) i++;
      // 1字の接頭語（各・旧・新・毎・全など）は、あとに2字以上の語が来れば区切る（カク ゴー、キュー キソク、マイ ジギョー）
      const nt = tokens[i + 1];
      // 新・前・両・全・総・元 は、あとが数・固有名詞・2語以上の複合語のとき、前・元 は役職や人の前で区切る（ゼン 2ゴー 258：0、シン シコク 19：0。シンセイド 54：1 は続ける）
      const nnt = tokens[i + 2];
      // 2つめの語がサ変名詞で、あとに名詞が続かないときは、接頭語は前の語だけにかかる（新国家 建設 → シンコッカ ケンセツ：点訳ナビゲーター）
      const n3 = tokens[i + 3];
      const compoundAfter = nt && nnt && nt.pos === '名詞' && nnt.pos === '名詞' && /^[一-鿿々]{2,}$/.test(nt.surface_form) && !['接尾', '非自立', '代名詞', '数', '副詞可能'].includes(nnt.pos_detail_1) && /^(?:[一-鿿々]{2,}|[ァ-ヺー]{3,})$/.test(nnt.surface_form) &&
        !(nnt.pos_detail_1 === 'サ変接続' && !(n3 && (n3.pos === '名詞' || (n3.pos === '接頭詞' && tokens[i + 4] && tokens[i + 4].pos === '名詞')))) &&
        // 接頭語＋次の語が点字データで1語に書かれていれば、接頭語は次の語だけにかかる（シンジギョー シエン 32：0、ケッコン シンセイカツ シエン）
        !(SPACING && SPACING.join && SPACING.join[r.kana + ' ' + (nt.pronunciation && nt.pronunciation !== '*' ? nt.pronunciation : (nt.reading || ''))]);
      // 接頭語が2つ重なるときも区切る（シン フクカイチョー、リョー フクイインチョー、ゼン シンカイイン：点訳ナビゲーター）
      // 「超現実的」「非人道的」：超・非・反・脱 のあとが 〜的 の語なら区切る（手引 第6章 チョー□ゲンジツテキ、ヒ□ジンドーテキ。点字データ ハン シャカイテキ 11：0、ヒ カガクテキ 8：0。超特急・非人情 は続ける）
      // 「超ベテラン」「超かわいい」「超スピード」：超 のあとが3字以上のカタカナ語・ひらがなの形容詞や動詞なら区切る（全視情協の報告書の点字 チョー ベテラン。超特急・超高速 は続ける）
      const tekiPrefix = t.pos === '接頭詞' && /^(超|非|反|脱|没)$/.test(surf) && nt && ((nt.pos === '名詞' && (/的$/.test(nt.surface_form) || (nnt && nnt.surface_form === '的'))) ||
        (surf === '超' && (/^[ァ-ヺー]{3,}$/.test(nt.surface_form) || (/^(形容詞|動詞)$/.test(nt.pos) && /^[ぁ-ゖ]/.test(nt.surface_form)))));
      if (tekiPrefix) { ctx.forceBreak = true; ctx.prefixSep = true; }
      const joinPrefix = /^(新|前|両|全|総|元)$/.test(surf) && nt && ((nt.pos === '接頭詞' && /^(副|新|前|元|現|名|総|全|旧|両)$/.test(nt.surface_form) && nnt && nnt.pos === '名詞') || nt.isNumber || nt.pos_detail_1 === '数' || (nt.pos_detail_1 === '固有名詞' && surf !== '全' && nt.surface_form.length >= 2) || compoundAfter || (/^(前|元)$/.test(surf) && PREFIX_PERSON.test(nt.surface_form)));
      const sepPrefix = t.pos === '接頭詞' && ((SEP_PREFIX.has(surf) && !(surf === '旧' && nt && KYU_JOIN.test(nt.surface_form)) && !(surf === '現' && nt && GEN_JOIN.test(nt.surface_form)) && !(surf === '同' && nt && DOU_JOIN.test(nt.surface_form)) && !(surf === '要' && nt && /^(介護|支援|援護|注意|保護|治療|観察|精密|再検査|配慮|医療|看護)/.test(nt.surface_form))) || joinPrefix) && nt && (nt.pos === '名詞' || (joinPrefix && nt.pos === '接頭詞')) && (surf === '各' || joinPrefix || nt.isNumber || nt.pos_detail_1 === '固有名詞' || isLatinWord(nt.surface_form) || /^[一-鿿々](?:[一-鿿々]|[ヶヵ][一-鿿])/.test(nt.surface_form) || /^[ァ-ヺー]{3,}$/.test(nt.surface_form)) &&
        !(nt && /^(年度|年|月|日|週|朝|晩|夕|年間|月分|年分|学期|期|営業日|平日|週末)$/.test(nt.surface_form) && surf !== '各' && !(surf === '翌' && nt.surface_form === '営業日')); // ヨクヘイジツ 65：1
      // 「本展示」「本製品」「本図録」：この〜 の意味の 本 のあとも区切る（千葉県文書館・日視連・つくば市の点字：28 か所）。本会議・本試験は続ける
      const honSep = t.pos === '接頭詞' && surf === '本' && nt && /^(連合|協会|連盟|団体|法人|組合|学会|機構|財団|事務局|展示|図録|製品|研究|制度|計画|要綱|規程|規則|規定|会則|細則|学則|条例|法律|施設|冊子|資料|報告|報告書|企画|企画展|講座|講演|講演会|システム|プログラム|プロジェクト|アプリ|ガイドライン|マニュアル|ページ|サイト|ホームページ|商品|機器|装置|論文|協議会|委員会|取り組み|取組|取組み|ガイド|パンフレット|リーフレット|カタログ|展覧会|大会|イベント|セミナー|ワークショップ|コンテンツ|データ|ファイル|ソフト|ソフトウェア|図書|資料集|年報|事例|方針|ツール|キャンペーン|コーナー|特集|記事|基本|検討|決議|要件|チーム|有識者|サービス|点字|点検|調査|事業|要項|指針|提言|答申|声明|宣言|案|運動|活動|補助金|助成金|交付金|給付金|補助|助成)$/.test(nt.surface_form); // ホン キホン（読書バリアフリー基本計画）、ホン ケントーカイ 38、ホン ブカイ 29
      // 中区の役所・施設の 中（ナカ）のあとも区切る（ナカ ショーボーショ）
      const nakaSep = t.pos === '接頭詞' && surf === '中' && r.kana === 'ナカ';
      // 「今総会」「今国会」：この〜 の意味の 今（コン）のあとの会議の名前は区切る（コン ソーカイ 4：0、コン コッカイ 4：1、コン タイカイ 17：0。今年度・今世紀・今シーズン は続ける）
      const konSep = t.pos === '接頭詞' && surf === '今' && r.kana === 'コン' && nt && /^(総会|国会|大会|定期総会|通常総会|臨時総会|通常国会|臨時国会|特別国会|定例会|議会)$/.test(nt.surface_form);
      ctx.attachNext = (t.pos === '接頭詞' && !sepPrefix && !honSep && !nakaSep && !konSep) || OPEN_BRACKETS.has(surf) || !!(r && r.attachNext);
      if (sepPrefix || honSep || nakaSep || konSep) { ctx.forceBreak = true; ctx.prefixSep = true; }
      if (ctxCheck && ctxCheck.brkNext) ctx.forceBreak = true; // 前後で決めた読みが、あとの語と区切ることを求めるとき（字 アザ）
      ctx.prevMora = ctx.curMora;
      // 数字のあとの名詞を続けるかどうか：「第2」のあと、「1日」のように助数詞まで読んだあとは除く
      ctx.numDai = !!(t.isNumber && prev && prev.surface_form === '第');
      ctx.numBare = !!(t.isNumber && !r.eatNext);
      prev = t;
    }
    return { kana: applySpacing(normalizeSpacing(out)), unresolved, checks };
  }

  // 句読点まわりのマスあけを整える
  function normalizeSpacing(s) {
    return s
      .replace(/[ 　]+/g, ' ')
      .replace(/ *([→⇒←↔＝]) */g, ' $1 ')
      .replace(/ *([\/／]) */g, '$1')
      .replace(/ +(?=[。、？！?!」』）)〕］】”〉》＞])/g, '')
      .replace(/([「『（(〔［【“〈《＜]) +/g, '$1')
      .replace(/、 */g, '、 ')
      .replace(/(\D)・ */g, '$1・ ')
      .replace(/(^|[^A-Za-z])([A-Za-z])・ (?=[A-Za-z](?:[^A-Za-z]|$))/g, '$1$2・') // T・P・O は続ける
      .replace(/(^|[^A-Za-z])([A-Za-z])・ (?=[A-Za-z](?:[^A-Za-z]|$))/g, '$1$2・')
      // 「やった！と叫んだ」「本当？って」「何！など」：！？ のあとの と・って・など・の は1マスだけ（点字データ ！ ト 123：10、？ ト 153：26、ッテ 34：6、ナド 14：1、ノ 24：0）
      .replace(/([？！?!]) *(?=(ト|ッテ|ナド|ノ|トカ|トノ|トワ|トモ)( |$|[、。」』）)])|ナド)/g, '$1\ue021')
      .replace(/([。？！?!]) *(?=[^ 」』）)〕］】”〉》＞？！?!\ue021])/g, '$1  ') // 「！！」「！？」は続けて書く
      .replace(/\ue021/g, ' ')
      .replace(/([。？！?!][」』）)”]) *(?=[「『（(“])/g, '$1  ')
      .trim();
  }

  // ---------- 行の種類と飾り ----------
  const ROW_TYPES = [
    ['body', '本文'], ['h1', '大見出し'], ['h2', '中見出し'], ['h3', '小見出し'],
    ['rule', '区切り線'], ['frame-start', '枠の始まり'], ['frame-end', '枠の終わり'],
    ['table', '表の行'], ['figure', '図'], ['blank', '空行']
  ];
  const HEAD_INDENT = { __proto__: null, h1: 6, h2: 4, h3: 2 }; // 7・5・3マス目から書き出す
  const DECOR_TYPES = new Set(['rule', 'frame-start', 'frame-end']);
  // 枠線：第1種（⠖⠒⠲ / ⠓⠒⠚）。区切り線は棒線（⠒）を左右2マスあけて引く
  // 枠線は、点字データの書き方（BSEの見本）に合わせて1マス目から行いっぱいに引く
  function decorCells(type, cols) {
    const inner = Math.max(2, cols - 2);
    if (type === 'rule') return '⠀⠀' + '⠒'.repeat(Math.max(2, cols - 4));
    if (type === 'frame-start') return '⠖' + '⠒'.repeat(inner) + '⠲';
    if (type === 'frame-end') return '⠓' + '⠒'.repeat(inner) + '⠚';
    return '';
  }
  // 点字の飾り行を見分ける（点字→墨字のとき、読まずに飾りとして扱う）
  function detectDecor(cells) {
    const t = (cells || '').replace(/^⠀+|⠀+$/g, '');
    if (!t) return null;
    if (/^⠒{4,}$/.test(t) || /^⠂{6,}$/.test(t) || /^⠤{6,}$/.test(t)) return 'rule';
    if (/^[⠖⠫]⠒{2,}[⠲⠝]$/.test(t)) return 'frame-start';
    if (/^[⠓⠮]⠒{2,}[⠚⠵]$/.test(t)) return 'frame-end';
    return null;
  }
  // 飾りの点字を、墨字のデザインに起こす
  const DECOR_GLYPH = { __proto__: null,
    rule: { '⠒': '─', '⠂': '･', '⠤': '─' },
    'frame-start': { '⠖': '┌', '⠫': '┏', '⠒': '─', '⠲': '┐', '⠝': '┓' },
    'frame-end': { '⠓': '└', '⠮': '┗', '⠒': '─', '⠚': '┘', '⠵': '┛' }
  };
  function decorText(type, cells) {
    const map = DECOR_GLYPH[type] || {};
    return Array.from(cells || '').map(c => c === '⠀' ? '　' : (map[c] || '･')).join('').replace(/^　+|　+$/g, '');
  }
  // 点字が多く、かなとして読むと意味をなさない行（点図・模様）を見分ける
  function looksLikeGraphic(cells, kana) {
    const t = (cells || '').replace(/⠀/g, '');
    if (t.length < 6) return false;
    const bad = (kana.match(/[〓\u2801-\u28ff]/g) || []).length; // 読めなかった点（点のまま残したもの）
    const dense = (t.match(/[⠿⠾⠷⠯⠟⠻⠽]/g) || []).length / t.length;
    return bad / t.length > 0.25 || (dense > 0.6 && !/[ァ-ン]{3}/.test(kana.replace(/メ|モ|ミ|ヘ|テ|セ|ム/g, '')));
  }

  // ---------- 枠と表の形を整える ----------
  // 枠の中は3マス目から書く。枠線の長さは中身の幅に合わせる。
  // 表は列の頭をそろえ（列の間は2マス以上あける）、1行に入らない表は「見出し：値」を項目ごとに書く。
  const FRAME_IND = 2;
  const clen = s => Array.from(s || '').length;
  function tableKana(r) {
    if (r.tkana && r.tkana.length) return r.tkana;
    return (r.kana || '').split(/ {2,}|\t/);
  }
  function fitBlocks(rows, opt) {
    const cols = opt.cols || 32;
    const live = rows.filter(r => r && !r.pagebreak);
    live.forEach(r => { r._lines = null; r._fit = null; r._inFrame = false; r._table = null; r._tableHead = null; });
    // 枠の中の行に印を付ける
    const frames = [];
    let open = null;
    for (const r of live) {
      if (r.type === 'frame-start' && !r.fixed) { if (open) frames.push(open); open = { start: r, rows: [] }; continue; }
      if (r.type === 'frame-end' && !r.fixed) { if (open) { open.end = r; frames.push(open); open = null; } continue; }
      if (open && r.type !== 'genpon' && r.type !== 'pageno') { open.rows.push(r); r._inFrame = true; }
    }
    if (open) frames.push(open);
    // 表：続いた表の行を1つの表にして、列をそろえる
    for (let i = 0; i < live.length;) {
      if (live[i].type !== 'table') { i++; continue; }
      let j = i;
      while (j < live.length && live[j].type === 'table') j++;
      fitTable(live.slice(i, j), cols, 0);
      i = j;
    }
    // 枠の中はふつうの書き方（段落は3マス目から、続きは1マス目から）。
    // 枠線は、opt.frameFit なら中身のいちばん長い行に合わせる（表の空いた所まで線を引かない）。そうでなければ行いっぱい（BSEの見本の形）
    for (const f of frames) {
      let w = cols;
      if (opt.frameFit !== false && f.rows.length) {
        let m = 0;
        for (const r of f.rows) {
          const ls = r._lines ? r._lines
            : HEAD_INDENT[r.type] ? headingLines(r.cells || '', HEAD_INDENT[r.type], cols)
            : r.cells ? wrapCells((r.para && opt.indent !== false && !r.cells.startsWith('⠀') ? '⠀⠀' : '') + r.cells.replace(/⠀+$/, ''), cols) : [];
          for (const l of ls) m = Math.max(m, Array.from(String(l).replace(/⠀+$/, '')).length);
        }
        w = Math.min(cols, Math.max(6, m));
      }
      f.start._lines = [decorCells('frame-start', w)];
      if (f.end) f.end._lines = [decorCells('frame-end', w)];
      f.start._block = 2 + f.rows.reduce((a, r) => a + estimateLines(r, cols), 0);
    }
    return rows;
  }
  function estimateLines(r, cols) {
    if (r._lines) return r._lines.length;
    if (r.type === 'blank') return 1;
    if (r.type === 'figure') return r.figure && !r.noFigure ? r.figure.length : 1;
    if (HEAD_INDENT[r.type]) return headingLines(r.cells || '', HEAD_INDENT[r.type], cols).length + 1;
    return r.cells ? wrapCells(r.cells, cols).length : 1;
  }
  // かなと点字を、表示でそろえられる単位（かな1つ・記号1つ）の並びにする
  function pieceUnits(kana) {
    const b = kanaToBraille((kana || '').trim());
    return b.units.map(u => u.url ? { k: u.text, c: u.cells, url: true } : { k: u.text, c: u.cells });
  }
  const plen = a => a.reduce((n, p) => n + clen(p.c), 0);
  const padPiece = n => ({ k: '', c: '⠀'.repeat(Math.max(0, n)), pad: true });
  const isSpacePiece = p => /^⠀+$/.test(p.c) && /^[ 　]*$/.test(p.k);
  // 単位の並びを、語の切れ目（マスあけ）で width マスごとに折り返す
  function wrapPieces(pcs, width) {
    const words = [];
    let cur = [], sp = [];
    for (const p of pcs) {
      if (isSpacePiece(p)) { if (cur.length) { words.push({ sp, w: cur }); cur = []; sp = []; } sp.push(p); }
      else cur.push(p);
    }
    if (cur.length) words.push({ sp, w: cur });
    const lines = [];
    let line = [], len = 0;
    for (const { sp, w } of words) {
      const wl = plen(w), sl = plen(sp);
      if (len && len + sl + wl <= width) { line.push(...sp, ...w); len += sl + wl; continue; }
      if (len) { lines.push(line); line = []; len = 0; }
      if (wl <= width) { line = [...w]; len = wl; continue; }
      if (w.some(p => p.url)) { // 長いアドレス：/ や . のあとで折り返し、続きの行は ⠈ から書く
        let rest = w.slice();
        while (rest.length) {
          let n = 0, l = len;
          while (n < rest.length && l + clen(rest[n].c) <= width) { l += clen(rest[n].c); n++; }
          if (n >= rest.length) { line.push(...rest); len = l; break; }
          let cut = n;
          for (let k = n; k > Math.max(1, n >> 1); k--) if (rest[k - 1].url && /^[\/._\-?&=]$/.test(rest[k - 1].k)) { cut = k; break; }
          if (cut < 1) cut = 1;
          line.push(...rest.slice(0, cut)); lines.push(line);
          rest = rest.slice(cut);
          line = [{ k: '↪', c: '⠈' }]; len = 1;
        }
        continue;
      }
      for (const p of w) { const l = clen(p.c); if (len && len + l > width) { lines.push(line); line = []; len = 0; } line.push(p); len += l; }
    }
    if (line.length || !lines.length) lines.push(line);
    return lines;
  }
  // 表を整える。列の頭を縦にそろえ、列の間は2マス以上あける。
  //  grid  … そのまま入る
  //  wrap  … 最後の列だけ、その列の中で折り返す（続きの行も列の頭にそろえる）
  //  split … 1行に入らないので、1列目（行の名前）をくり返して、いくつかの表に分ける
  //  list  … それでも入らないとき、「列の名前：値」で項目ごとに書く
  const MIN_LAST = 8;
  function fitTable(trs, cols, ind) {
    const grid = trs.map(r => tableKana(r).map(k => pieceUnits(k)));
    const nc = Math.max(...grid.map(g => g.length));
    grid.forEach(g => { while (g.length < nc) g.push([]); });
    const w = Array(nc).fill(0);
    grid.forEach(g => g.forEach((c, k) => { w[k] = Math.max(w[k], plen(c)); }));
    // 1行目を列の見出しとみなすのは、2行以上あり、1行目に数だけの欄がないとき
    const numeric = k => /^[\s0-9.,%％\-−＋+]+$/.test(k.trim()) && /[0-9]/.test(k);
    const hasHead = trs.length > 1 && !tableKana(trs[0]).some(numeric);
    let parts, mode;
    if (ind + w.reduce((a, b) => a + b, 0) + 2 * (nc - 1) <= cols) { parts = [[...Array(nc).keys()]]; mode = 'grid'; }
    else {
      parts = [];
      let cur = [0], fixed = ind + w[0];
      for (let k = 1; k < nc; k++) {
        if (cur.length > 1 && fixed + 2 + Math.min(w[k], MIN_LAST) > cols) { parts.push(cur); cur = [0]; fixed = ind + w[0]; }
        cur.push(k); fixed += 2 + w[k];
      }
      parts.push(cur);
      const fits = parts.every(p => {
        const fx = ind + p.slice(0, -1).reduce((a, k) => a + w[k] + 2, 0);
        return cols - fx >= Math.min(w[p[p.length - 1]], MIN_LAST);
      });
      mode = !fits ? 'list' : parts.length > 1 ? 'split' : 'wrap';
    }
    const lines = [];
    if (mode !== 'list') {
      parts.forEach((p, pi) => {
        if (parts.length > 1) {
          if (pi) lines.push({ pieces: [], row: -1, part: pi, gap: true });
          lines.push({ pieces: [padPiece(ind), ...pieceUnits(`⦅ヒョー ソノ${pi + 1}⦆`)], row: -1, part: pi, note: true });
        }
        const starts = [];
        let x = ind;
        p.forEach(k => { starts.push(x); x += w[k] + 2; });
        const lastK = p[p.length - 1], lastStart = starts[starts.length - 1];
        const tag = (pcs, k) => pcs.map(pc => ({ ...pc, col: k })); // 表示で列ごとに色分けするための印
        grid.forEach((g, ri) => {
          wrapPieces(tag(g[lastK], lastK), cols - lastStart).forEach((ll, li) => {
            const pcs = [];
            if (li === 0) {
              pcs.push(padPiece(ind));
              p.slice(0, -1).forEach(k => { pcs.push(...tag(g[k], k), padPiece(w[k] - plen(g[k]) + 2)); });
            } else pcs.push(padPiece(lastStart)); // 欄の中の折り返しは、その列の頭から
            pcs.push(...ll);
            lines.push({ pieces: pcs, row: ri, part: pi, header: hasHead && ri === 0, cont: li > 0 });
          });
        });
      });
    } else {
      const colon = { k: '：', c: '⠐⠂' };
      grid.forEach((g, ri) => {
        if (hasHead && ri === 0) {
          const all = [];
          g.forEach((c, k) => { if (!c.length) return; if (all.length) all.push(padPiece(2)); all.push(...c); });
          wrapPieces(all, cols - ind).forEach(l => lines.push({ pieces: [padPiece(ind), ...l], row: ri, header: true, part: 0 }));
          return;
        }
        wrapPieces(g[0], cols - ind).forEach(l => lines.push({ pieces: [padPiece(ind), ...l], row: ri, part: 0 }));
        g.slice(1).forEach((c, k) => {
          if (!c.length) return;
          const label = hasHead && grid[0][k + 1].length ? [...grid[0][k + 1], colon] : [];
          wrapPieces([...label, ...c], cols - ind - 2).forEach(l => lines.push({ pieces: [padPiece(ind + 2), ...l], row: ri, part: 0, cont: true }));
        });
      });
    }
    lines.forEach(l => {
      while (l.pieces.length && l.pieces[l.pieces.length - 1].pad) l.pieces.pop();
      l.pieces = l.pieces.filter(p => p.c);
      l.cells = l.pieces.map(p => p.c).join('');
    });
    const T = { __proto__: null, mode, parts: parts.length, nc, rows: trs.length, lines, ind, widths: w, hasHead };
    trs.forEach((r, ri) => { r._lines = ri ? [] : lines.map(l => l.cells); r._fit = { mode }; r._table = ri ? null : T; r._tableHead = trs[0]; });
  }

  const digitsCells = n => '⠼' + String(n).split('').map(d => DIGIT[d]).join('');
  // ページ行（1行目）：点字ページ番号を28マス目から書く。原本ページは行頭に書く（指定したとき）
  function pageLine(n, genpon, cols, opt) {
    if (opt.noNumbers) return '';
    const line = Array(cols).fill('⠀');
    const num = Array.from(digitsCells(n));
    let start = Math.min(27, cols - num.length);
    num.forEach((c, i) => { line[start + i] = c; });
    if (opt.genpon && genpon) {
      const g = Array.from(digitsCells(genpon));
      g.forEach((c, i) => { if (i < start - 1) line[i] = c; });
    }
    return line.join('').replace(/⠀+$/, '');
  }

  // ---------- レイアウト（マス数・行数） ----------
  // rows: [{cells, para, type}, {pagebreak:true}, {type:'genpon', page:'12'}, ...]
  function layoutPages(rows, opt) {
    const cols = opt.cols || 32, lines = opt.lines || 18, indent = opt.indent ? 2 : 0;
    const bodyLines = opt.pageNumbers ? lines - 1 : lines;
    fitBlocks(rows, opt);
    let curGenpon = null;
    const pages = [[]], meta = [{ genpon: null }];
    const cur = () => pages[pages.length - 1];
    const newPage = () => { pages.push([]); meta.push({ genpon: curGenpon }); };
    const room = () => bodyLines - cur().length;
    const pushLine = l => { if (cur().length >= bodyLines) newPage(); cur().push(l); };
    for (const row of rows) {
      if (row.pagebreak) { if (cur().length) newPage(); continue; }
      const type = row.type || 'body';
      if (type === 'pageno') {
        // 読み込んだページ行：ページ番号を付け直す設定なら捨てる。BESのようにページ行の枠があればそこへ置く
        if (opt.pageNumbers && !opt.noNumbers) continue;
        if (opt.pageNumbers) { if (cur().length) newPage(); meta[meta.length - 1].pageLine = row.cells; continue; }
        pushLine(row.cells);
        continue;
      }
      if (type === 'genpon') {
        curGenpon = row.page;
        if (!cur().length) meta[meta.length - 1].genpon = curGenpon;
        continue;
      }
      if (type === 'blank') { pushLine(''); continue; }
      if (row._table) {
        // 表：1ページに入るならまとめる。ページをまたぐときは、続きのページの頭に列の見出しの行をもう一度書く
        const T = row._table;
        if (cur().length && T.lines.length <= bodyLines && room() < T.lines.length) newPage();
        const heads = {};
        for (const l of T.lines) {
          if (l.header) (heads[l.part] = heads[l.part] || []).push(l.cells);
          if (room() <= 0) {
            newPage();
            if (l.gap) continue;
            if (!l.header && !l.note && heads[l.part] && T.rows > 3) heads[l.part].forEach(h => pushLine(h));
          }
          pushLine(l.cells);
        }
        continue;
      }
      if (row._lines) {
        // 枠は、1ページに入るならまとめて次のページへ送る。枠線だけがページの端に残らないようにする
        if (row._block && cur().length && (row._block <= bodyLines ? room() < row._block : room() < 3)) newPage();
        for (const l of row._lines) pushLine(l);
        continue;
      }
      if (DECOR_TYPES.has(type)) {
        pushLine(row.fixed ? row.cells : decorCells(type, cols));
        continue;
      }
      if (type === 'figure' && row.figure && row.figure.length && !row.noFigure) {
        if (room() < row.figure.length && cur().length) newPage();
        for (const l of row.figure) pushLine(Array.from(l).slice(0, cols).join(''));
        continue;
      }
      let cells = (row.cells || '').replace(/⠀+$/, ''); // 行末の空白は折り返しの計算に入れない
      if (cells === '') { pushLine(''); continue; }
      if (HEAD_INDENT[type]) {
        const ind = HEAD_INDENT[type];
        const body = headingLines(cells, ind, cols);
        // 見出しの前は1行あける。ページの最後に見出しだけが残らないようにする
        if (cur().length && cur()[cur().length - 1] !== '') {
          if (room() < body.length + 2) newPage(); else pushLine('');
        } else if (room() < body.length + 1) newPage();
        for (const l of body) pushLine(l);
        continue;
      }
      if (row.para && indent && !cells.startsWith('⠀')) cells = '⠀'.repeat(indent) + cells;
      for (const l of wrapCells(cells, cols)) pushLine(l);
    }
    if (pages.length > 1 && cur().length === 0) { pages.pop(); meta.pop(); }
    if (opt.pageNumbers) {
      const startNo = opt.pageStart || 1;
      return pages.map((p, i) => [meta[i].pageLine !== undefined ? meta[i].pageLine : pageLine(startNo + i, meta[i].genpon, cols, opt), ...p]);
    }
    return pages;
  }

  // 見出し：1行目は決まったマス目から、2行目以降はさらに2マス下げる（7マス目→9マス目、5→7、3→5）
  function headingLines(cells, ind, cols) {
    const text = cells.replace(/^⠀+/, '');
    const first = wrapCells(text, cols - ind)[0];
    const rest = text.slice(first.length).replace(/^⠀+/, '');
    const out = ['⠀'.repeat(ind) + first.replace(/⠀+$/, '')];
    if (rest) wrapCells(rest, cols - ind - 2).forEach(l => out.push('⠀'.repeat(ind + 2) + l.replace(/⠀+$/, '')));
    return out;
  }

  // 分かち書きの単位で行を折り返す（語の途中で切らない）
  // 1行に入らない長い数式：関係記号（＝・＜・＞・≦・≧ など）か演算記号（＋・−・×・÷）の前で切り、行末に ⠠ を付ける。
  // 続きの行は記号から書く（サクセスの数学検定の点字：行末の ⠠ のあと次の行が記号で始まる 535：記号のあとで切る 3）。
  // w は1語のマスの配列。切る位置（その前までを行に入れる）を返す。切れないときは -1
  const MATH_REL = ['⠒⠒', '⠢⠢', '⠔⠔', '⠖⠖', '⠲⠲', '⠨⠒', '⠐⠒', '⠶⠶'], MATH_OPS = ['⠢', '⠔', '⠡', '⠌⠌'];
  function isMathCells(w) { const t = w.join(''); return /^(?:⠰|⠼|⠷[⠼⠰]|⠔[⠼⠰⠦]|⠦[⠼⠰⠔]|⠒⠒|⠢|⠔)/.test(t) && /(?:⠒⠒|⠢⠢|⠔⠔|⠖⠖|⠲⠲|[⠢⠔⠡]|⠌⠌)(?:⠼|⠰|⠦|⠷|⠜|⠔|[⠁-⠵])/.test(t); }
  function mathCut(w, cols) {
    const max = Math.min(w.length - 1, cols - 1); // 行末の ⠠ の分を残す
    let depth = 0; const ok = new Array(w.length).fill(false);
    // カッコ（⠦…⠴）・分数（⠷…⠾）・根号の中では切らない
    for (let k = 0; k < w.length; k++) { if (w[k] === '⠦' || w[k] === '⠷') depth++; else if ((w[k] === '⠴' || w[k] === '⠾') && depth) depth--; ok[k] = depth === 0; }
    const at = (k, op) => w.slice(k, k + op.length).join('') === op;
    for (const ops of [MATH_REL, MATH_OPS]) {
      for (let k = max; k >= 4; k--) {
        if (!ok[k] || !ok[k - 1]) continue;
        if (ops.some(op => at(k, op)) && !(w[k - 1] === '⠒' && w[k] === '⠒') && w[k - 1] !== '⠼' && w[k - 1] !== '⠰' && w[k - 1] !== '⠠' && w[k - 1] !== '⠘') return k;
      }
    }
    return -1;
  }
  const CHEM_START_CELLS = /^(?:⠰⠠|⠼[⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚]+⠠|⠰⠶)/;
  function wrapCells(cells, cols) {
    const arr = Array.from(cells);
    if (arr.length <= cols) return [cells];
    const parts = []; // 語と空白の塊
    let cur = '', curIsSpace = null;
    for (const c of arr) {
      const sp = c === '⠀';
      if (curIsSpace === null || sp === curIsSpace) { cur += c; curIsSpace = sp; }
      else { parts.push(cur); cur = c; curIsSpace = sp; }
    }
    if (cur) parts.push(cur);
    // 化学反応式（⠰⠠… ⠢ … ⠒⠕ …）はひとまとまりにして、＋・→・＝ の前でだけ行を移す
    for (let q = 0; q < parts.length; q++) {
      if (typeof parts[q] !== 'string' || parts[q].startsWith('⠀') || !CHEM_START_CELLS.test(parts[q])) continue;
      let e = q;
      while (parts[e + 1] === '⠀' && /^(?:⠢|⠒⠕|⠒⠒)$/.test(parts[e + 2] || '') && parts[e + 3] === '⠀' && typeof parts[e + 4] === 'string' && !parts[e + 4].startsWith('⠀')) e += 4;
      if (e > q) parts.splice(q, e - q + 1, { chain: parts.slice(q, e + 1).join('') });
    }
    const out = [];
    let line = '';
    const len = x => Array.from(x).length;
    for (const part of parts) {
      // 化学反応式の途中で行を移すときは、行末に式継続符 ⠠ を付け、次の行は記号から書く（手引 第8章第4節
      // ⠰⠠⠓⠆⠎⠕⠲⠀⠢⠀⠃⠁⠣⠕⠓⠜⠆⠠ ／ ⠒⠕⠀⠃⠁⠎⠕⠲⠀⠢⠀⠼⠃⠠⠓⠆⠕）
      if (part.chain) {
        const segs = part.chain.split(/(?=⠀(?:⠢|⠒⠕|⠒⠒)⠀)/);
        for (let k = 0; k < segs.length; k++) {
          const sg = segs[k], need = len(sg) + (k === segs.length - 1 ? 0 : 1);
          if (len(line) + need <= cols) { line += sg; continue; }
          if (k === 0) { if (line.replace(/⠀+/g, '')) out.push(line.replace(/⠀+$/, '')); else if (line) { line += sg; continue; } }
          else out.push(line + '⠠');
          let t = Array.from(k === 0 ? sg : sg.slice(1));
          while (t.length > cols) { out.push(t.slice(0, cols - 1).join('') + '⠠'); t = t.slice(cols - 1); }
          line = t.join('');
        }
        continue;
      }
      const isSp = part.startsWith('⠀');
      if (isSp) {
        if (!out.length && !line) { line = part; continue; } // 段落の頭のマスあけは残す
        if (line && len(line) + len(part) < cols) line += part;
        else if (line) { out.push(line); line = ''; }
        continue;
      }
      if (len(line) + len(part) <= cols) { line += part; continue; }
      let w = Array.from(part);
      // 1行に入らない長い数式は、行の残りに記号の前までが入れば、その行から書き始める（数学検定の点字）
      if (line && w.length > cols && isMathCells(w)) {
        const k = mathCut(w, cols - len(line));
        if (k >= 6) { out.push(line + w.slice(0, k).join('') + '⠠'); line = ''; w = w.slice(k); }
      }
      if (line) { out.push(line.replace(/⠀+$/, '')); line = ''; }
      if (part.includes('⠠⠦')) { // 長いアドレス：/ や . のあとで折り返し、続きの行は ⠈ から書く
        while (w.length > cols) {
          let cut = cols;
          for (let k = cols; k > cols >> 1; k--) if (/[⠌⠲⠤]/.test(w[k - 1]) && w[k - 2] !== '⠐') { cut = k; break; }
          if (w[cut - 1] === '⠠' || w[cut - 1] === '⠐' || w[cut - 1] === '⠼' || w[cut - 1] === '⠰') cut--; // 2マスの記号を分けない
          out.push(w.slice(0, cut).join('')); w = ['⠈', ...w.slice(cut)];
        }
        line = w.join(''); continue;
      }
      if (isMathCells(w)) { // 長い数式は記号の前で切る
        let k;
        while (w.length > cols && (k = mathCut(w, cols)) > 0) { out.push(w.slice(0, k).join('') + '⠠'); w = w.slice(k); }
      }
      while (w.length > cols) { out.push(w.slice(0, cols).join('')); w = w.slice(cols); }
      line = w.join('');
    }
    if (line) out.push(line.replace(/⠀+$/, ''));
    return out;
  }

  // ---------- 点字コード変換（NABCC / Braille ASCII / BES バイト） ----------
  const ASCII_BRAILLE = ' A1B\'K2L@CIF/MSP"E3H9O6R^DJG>NTQ,*5<-U8V.%[$+X!&;:4\\0Z7(_?W]#Y)=';
  const cellBits = c => c.charCodeAt(0) - 0x2800;
  const bitsCell = b => String.fromCharCode(0x2800 + b);
  const ASCII_TO_BITS = { __proto__: null };
  for (let b = 0; b < 64; b++) {
    const ch = ASCII_BRAILLE[b];
    ASCII_TO_BITS[ch] = b;
    ASCII_TO_BITS[ch.toLowerCase()] = b;
  }
  // NABCC 小文字側の記号
  Object.assign(ASCII_TO_BITS, { '`': 8, '{': 42, '|': 51, '}': 59, '~': 24 });

  function cellsToAscii(cells, lower) {
    let s = '';
    for (const c of cells) {
      const b = cellBits(c) & 63;
      const ch = ASCII_BRAILLE[b];
      s += lower ? ch.toLowerCase() : ch;
    }
    return s;
  }
  function asciiToCells(text) {
    let s = '';
    for (const ch of text) {
      if (ASCII_TO_BITS[ch] !== undefined) s += bitsCell(ASCII_TO_BITS[ch]);
      else if (ch >= '⠀' && ch <= '⣿') s += ch;
    }
    return s;
  }

  const api = {
    ROW_TYPES, HEAD_INDENT, DECOR_TYPES, decorCells, detectDecor, decorText, looksLikeGraphic, pageLine, AMBIG,
    kanaToBraille, brailleToKana, tokensToKana, normalizeSpacing,
    layoutPages, fitBlocks, tableKana, wrapCells, cellsToAscii, asciiToCells, cellBits, bitsCell,
    toKatakana, toHiragana, normalizeInput, numberToKana, moraCount, prepareSumiji, sumijiToKana, headingLines, ipaToBraille, READ, _joinWrapSpaces: joinWrapSpaces,
    englishBraille, englishFromBraille, englishFromBraille2, setEnglishMode, findMath, G2F, loadSpacing, applySpacing, loadReadFix, loadLexicon, lexGet, lexIds, applyLexicon, setForeign, foreignLine, DOC_MARK,
    kyuDocScore, collectRubyMap, kyuMatch: t => { const m = KYU_TEST.exec(t); return m ? m[0] : null; },
    configVersion: () => CONFIG_VER + (kuText() ? ':u' : ''), // まれな漢字の読みの表（あとから読み込む）があるかも含める
    loadSymbols, setSymbolMode, setMathStyle, normalizeChars, PUNCT, symbolInfo: c => SYM.get(c) || null
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TenjiEngine = api;
})(typeof self !== 'undefined' ? self : this);
