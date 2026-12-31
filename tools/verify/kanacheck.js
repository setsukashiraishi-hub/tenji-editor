// 仮名の点字を、アプリのコード（js/engine.js）を使わずに作る検査プログラム
// 規則のもと：文部科学省『点字学習指導の手引』（令和5年版）第6章（清音・濁音・半濁音・拗音・拗濁音・拗半濁音・促音・長音・撥音、
// 数符と数字、数字のあとの ア行・ラ行 の前のつなぎ符、句読点・疑問符・感嘆符、第1カッコ、第1カギ）
// アプリの「仮名 → 点字」が規則どおりかを、アプリと別に書いたこの表で確かめる（読み（漢字 → 仮名）は確かめない）。
// 特殊音（ティ・ファ など小さいァィゥェォ）・ヴ・英字・記号の多い行は、この表の外なので確かめない（null を返す）。
'use strict';
const SEION = {
  ア: '⠁', イ: '⠃', ウ: '⠉', エ: '⠋', オ: '⠊', カ: '⠡', キ: '⠣', ク: '⠩', ケ: '⠫', コ: '⠪',
  サ: '⠱', シ: '⠳', ス: '⠹', セ: '⠻', ソ: '⠺', タ: '⠕', チ: '⠗', ツ: '⠝', テ: '⠟', ト: '⠞',
  ナ: '⠅', ニ: '⠇', ヌ: '⠍', ネ: '⠏', ノ: '⠎', ハ: '⠥', ヒ: '⠧', フ: '⠭', ヘ: '⠯', ホ: '⠮',
  マ: '⠵', ミ: '⠷', ム: '⠽', メ: '⠿', モ: '⠾', ヤ: '⠌', ユ: '⠬', ヨ: '⠜',
  ラ: '⠑', リ: '⠓', ル: '⠙', レ: '⠛', ロ: '⠚', ワ: '⠄', ヰ: '⠆', ヱ: '⠖', ヲ: '⠔', ン: '⠴', ッ: '⠂', ー: '⠒'
};
// 濁音（⠐＋清音）・半濁音（⠠＋ハ行）
const DAKU = { ガ: 'カ', ギ: 'キ', グ: 'ク', ゲ: 'ケ', ゴ: 'コ', ザ: 'サ', ジ: 'シ', ズ: 'ス', ゼ: 'セ', ゾ: 'ソ',
  ダ: 'タ', ヂ: 'チ', ヅ: 'ツ', デ: 'テ', ド: 'ト', バ: 'ハ', ビ: 'ヒ', ブ: 'フ', ベ: 'ヘ', ボ: 'ホ' };
const HANDAKU = { パ: 'ハ', ピ: 'ヒ', プ: 'フ', ペ: 'ヘ', ポ: 'ホ' };
// 拗音：イ段の字＋小さい ャュョ → ⠈（濁れば ⠘、半濁は ⠨）＋同じ行の ア段・ウ段・オ段
const YOON_ROW = { キ: 'カクコ', シ: 'サスソ', チ: 'タツト', ニ: 'ナヌノ', ヒ: 'ハフホ', ミ: 'マムモ', リ: 'ラルロ',
  ギ: 'カクコ', ジ: 'サスソ', ヂ: 'タツト', ビ: 'ハフホ', ピ: 'ハフホ' };
// 特殊音（外来語の音）：手引 第6章の例（ファイル ⠢⠥・フィギュア ⠢⠧・フェンシング ⠢⠯・ウェット ⠢⠋・ウォーキング ⠢⠊・クィーン ⠢⠣・
// クェスチョン ⠢⠫・グァテマラ ⠲⠡・ヴェルサイユ ⠲⠯・トゥモロー ⠢⠝・ジェット ⠘⠻・チェリー ⠈⠟・キャンディ ⠘⠗・ティッシュ ⠈⠗・
// プロデューサー ⠸⠝・インタヴュー ⠸⠬）と、同じ組み立ての日本点字の外来音の表
const SPECIAL = {
  ファ: '⠢⠥', フィ: '⠢⠧', フェ: '⠢⠯', フォ: '⠢⠮', ウィ: '⠢⠃', ウェ: '⠢⠋', ウォ: '⠢⠊',
  クァ: '⠢⠡', クィ: '⠢⠣', クェ: '⠢⠫', クォ: '⠢⠪', ツァ: '⠢⠕', ツィ: '⠢⠗', ツェ: '⠢⠟', ツォ: '⠢⠞', トゥ: '⠢⠝',
  ヴァ: '⠲⠥', ヴィ: '⠲⠧', ヴェ: '⠲⠯', ヴォ: '⠲⠮', グァ: '⠲⠡', グィ: '⠲⠣', グェ: '⠲⠫', グォ: '⠲⠪', ドゥ: '⠲⠝',
  イェ: '⠈⠋', キェ: '⠈⠫', シェ: '⠈⠻', チェ: '⠈⠟', ニェ: '⠈⠏', ヒェ: '⠈⠯', スィ: '⠈⠳', ティ: '⠈⠗',
  ギェ: '⠘⠫', ジェ: '⠘⠻', ビェ: '⠘⠯', ズィ: '⠘⠳', ディ: '⠘⠗',
  テュ: '⠨⠝', フュ: '⠨⠬', フョ: '⠨⠜', デュ: '⠸⠝', ヴュ: '⠸⠬', ヴョ: '⠸⠜'
};
const LETTER = {}; 'abcdefghijklmnopqrstuvwxyz'.split('').forEach((x, k) => { LETTER[x] = '⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠅⠇⠍⠝⠕⠏⠟⠗⠎⠞⠥⠧⠺⠭⠽⠵'[k]; });
const DIGIT = { 1: '⠁', 2: '⠃', 3: '⠉', 4: '⠙', 5: '⠑', 6: '⠋', 7: '⠛', 8: '⠓', 9: '⠊', 0: '⠚' };
// 句読符・カギ・記号（手引 第6章「記号」：中点 ⠐、波線 ⠤⠤、矢印 ⠒⠒⠕、棒線 ⠒⠒、点線 ⠂⠂⠂、第1小見出し符 ⠠⠤、ふたえカギ ⠰⠤～⠤⠆）
const PUNCT = { '。': '⠲', '、': '⠰', '？': '⠢', '！': '⠖', '「': '⠤', '」': '⠤', '（': '⠶', '）': '⠶', ' ': '⠀',
  '・': '⠐', '～': '⠤⠤', '→': '⠒⠒⠕', '：': '⠠⠤', '『': '⠰⠤', '』': '⠤⠆' };
const PAIRS = { '――': '⠒⠒', '……': '⠂⠂⠂' }; // 2字で1つの記号
// 数字のあとの仮名の最初のマスが数字と同じ形（ア行・ラ行の ⠁⠃⠉⠋⠊⠑⠓⠙⠛⠚）なら第1つなぎ符（⠤）。
// 拗音（リョ ⠈⠚）は最初のマスが拗音符なので数字と紛れない（手本の点字：⠼５⠈⠚ 95 か所、⠼５⠤⠈⠚ 0）
const DIGIT_SHAPE = new Set(['⠁', '⠃', '⠉', '⠙', '⠑', '⠋', '⠛', '⠓', '⠊', '⠚']);

// 仮名の1行を点字にする。表の外の字があれば null
// 仮名の1行を点字にする。表の外の字があれば null。
// 第1カッコの中のカッコは二重カッコ（⠰⠶～⠶⠆。手引 第6章「第１カッコの中でさらにカッコを必要とする場合には、二重カッコを用いる」）
function kanaToCells(kana) {
  const s = Array.from(kana);
  let out = '';
  let inNum = false, depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i], n = s[i + 1];
    if (/[0-9]/.test(c)) {
      if (!inNum) out += '⠼';
      out += DIGIT[c]; inNum = true; continue;
    }
    if (c === '.' && inNum && /[0-9]/.test(n || '')) { out += '⠂'; continue; } // 小数点
    let cell;
    // 重ね数字（二、三 → 2・3）：数字の間の中点は書かずに数符を書き直す（手引 第6章「およその数」数２数３・「中点」数５数６０）
    if (c === '・' && inNum && /[0-9]/.test(n || '')) { inNum = false; continue; }
    if (n && PAIRS[c + n]) { cell = PAIRS[c + n]; i++; }
    else if (c === '（') { cell = depth > 0 ? '⠰⠶' : '⠶'; depth++; }
    else if (c === '）') { depth = Math.max(0, depth - 1); cell = depth > 0 ? '⠶⠆' : '⠶'; }
    else if (PUNCT[c] !== undefined) cell = PUNCT[c];
    else if (n && SPECIAL[c + n]) { cell = SPECIAL[c + n]; i++; }
    else if (c === 'ヴ') cell = '⠐⠉';
    else if (/[ャュョ]/.test(n || '') && YOON_ROW[c]) {
      const row = YOON_ROW[c], base = row['ャュョ'.indexOf(n)];
      cell = (HANDAKU[c] ? '⠨' : DAKU[c] ? '⠘' : '⠈') + SEION[base]; i++;
    } else if (/[A-Za-z]/.test(c)) {
      // アルファベット：略称（外字符 ⠰。SNS 外大大のつの）と語句（外国語引用符 ⠦～⠴）の書き分けは語の意味で決まるので、この表では確かめない
      return null;
    } else if (SEION[c]) cell = SEION[c];
    else if (DAKU[c]) cell = '⠐' + SEION[DAKU[c]];
    else if (HANDAKU[c]) cell = '⠠' + SEION[HANDAKU[c]];
    else return null; // 特殊音・ヴ・英字・記号など、この表の外
    if (inNum && DIGIT_SHAPE.has(cell[0])) out += '⠤'; // 第1つなぎ符
    inNum = false;
    out += cell;
  }
  return out;
}
// 点字（仮名・数字・句読点・カギ・カッコの行）を仮名に読む（kanaToCells の逆。アプリの読み戻しを確かめる用）。
// 表の外の点（外字符・外国語引用符・大文字符・数学の記号など）があれば null。
const REV = {}; for (const [k, v] of Object.entries(SEION)) REV[v] = k;
const REV_DAKU = {}; for (const [k, v] of Object.entries(DAKU)) REV_DAKU[SEION[v]] = k;
const REV_HANDAKU = {}; for (const [k, v] of Object.entries(HANDAKU)) REV_HANDAKU[SEION[v]] = k;
const REV_YOON = { '⠈': {}, '⠘': {}, '⠨': {} };
for (const [k, row] of Object.entries(YOON_ROW)) for (let j = 0; j < 3; j++) {
  const pre = HANDAKU[k] ? '⠨' : DAKU[k] ? '⠘' : '⠈'; REV_YOON[pre][SEION[row[j]]] = k + 'ャュョ'[j];
}
const REV_SPECIAL = {}; for (const [k, v] of Object.entries(SPECIAL)) REV_SPECIAL[v] = k;
const REV_DIGIT = {}; for (const [k, v] of Object.entries(DIGIT)) REV_DIGIT[v] = k;
function cellsToKana(cells) {
  const s = Array.from(cells);
  let out = '', kagi = 0, paren = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i], n = s[i + 1], end = !n || n === '⠀';
    if (c === '⠀') { out += ' '; continue; }
    if (c === '⠼') { // 数符と数字（小数点 ⠂、時刻の略記のコロン ⠒：あとの数に数符を付けない。手引）
      let j = i + 1, num = '';
      while (j < s.length && (REV_DIGIT[s[j]] || ((s[j] === '⠂' || s[j] === '⠒') && REV_DIGIT[s[j + 1]] && num))) { num += s[j] === '⠂' ? '.' : s[j] === '⠒' ? ':' : REV_DIGIT[s[j]]; j++; }
      if (!num) return null;
      out += num; i = j - 1;
      if (s[j] === '⠤' && s[j + 1] === '⠼') { out += '-'; i++; } // 電話番号などの数の間のハイフン
      else if (s[j] === '⠤' && s[j + 1] && s[j + 1] !== '⠤' && s[j + 1] !== '⠀') i++; // 第1つなぎ符
      else if (s[j] === '⠼') out += '・'; // 重ね数字（2・3）
      continue;
    }
    if (c === '⠂' && n === '⠂' && s[i + 2] === '⠂') { let j = i; while (s[j] === '⠂') j++; out += '…'; i = j - 1; continue; } // 点線
    if (c === '⠒' && n === '⠒' && (s[i + 2] === '⠀' || !s[i + 2]) && (i === 0 || s[i - 1] === '⠀')) { out += '―'; i++; continue; } // 棒線
    if (c === '⠔' && n === '⠔') { out += '※'; i++; continue; } // 米印
    if (c === '⠤' && n === '⠤') { out += '～'; i++; continue; }
    if (c === '⠤') { out += kagi % 2 ? '」' : '「'; kagi++; continue; }
    if (c === '⠰' && n === '⠶') { out += '（'; paren++; i++; continue; }
    if (c === '⠶' && n === '⠆') { out += '）'; paren--; i++; continue; }
    if (c === '⠶') { if (paren > 0) { out += '）'; paren--; } else { out += '（'; paren++; } continue; }
    if (c === '⠰' && n === '⠤') { out += '『'; i++; continue; }
    if (c === '⠤' && n === '⠆') { out += '』'; i++; continue; }
    if (c === '⠰' && end) { out += '、'; continue; }
    if (c === '⠲' && end) { out += '。'; continue; }
    if (c === '⠢' && end) { out += '？'; continue; }
    if (c === '⠖' && end) { out += '！'; continue; }
    if (c === '⠐' && n === '⠀') { out += '・'; continue; }
    if (c === '⠒' && n === '⠒' && s[i + 2] === '⠕') { out += '→'; i += 2; continue; }
    if (n && REV_SPECIAL[c + n]) { out += REV_SPECIAL[c + n]; i++; continue; }
    if (REV_YOON[c] && n && REV_YOON[c][n]) { out += REV_YOON[c][n]; i++; continue; }
    if (c === '⠐' && n && REV_DAKU[n]) { out += REV_DAKU[n]; i++; continue; }
    if (c === '⠐' && n === '⠉') { out += 'ヴ'; i++; continue; }
    if (c === '⠠' && n && REV_HANDAKU[n]) { out += REV_HANDAKU[n]; i++; continue; }
    if (REV[c] && !/[⠰⠦⠴⠠⠨⠸⠈⠘⠢⠲⠐⠖]/.test(c) || c === '⠴' || c === '⠖' || c === '⠂' || c === '⠒') { out += REV[c]; continue; }
    return null;
  }
  return out;
}
module.exports = { kanaToCells, cellsToKana };
if (require.main === module) for (const x of process.argv.slice(2)) console.log(x, kanaToCells(x));
