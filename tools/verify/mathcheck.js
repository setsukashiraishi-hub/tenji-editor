// 数式の点字を、アプリのコード（js/engine.js）を使わずに読む検査プログラム
// 規則のもと：文部科学省『点字学習指導の手引』（令和5年版）第8章第3節、
//             サクセスの点字書（『数学30講』シリーズ・数学検定の点字版）の書き方
// 使い方（ライブラリ）：const { decode, printTokens, compare } = require('./mathcheck.js')
//   decode(cells)        点字の式 → 記号の並び（数・文字・演算記号。カッコと分数囲みは構造の印）
//   printTokens(text)    墨字の式 → 同じ形の記号の並び
//   compare(text, cells) 両方を並べて、違うところを返す（null なら同じ）
'use strict';
const LET = { '⠁': 'a', '⠃': 'b', '⠉': 'c', '⠙': 'd', '⠑': 'e', '⠋': 'f', '⠛': 'g', '⠓': 'h', '⠊': 'i', '⠚': 'j', '⠅': 'k', '⠇': 'l', '⠍': 'm',
  '⠝': 'n', '⠕': 'o', '⠏': 'p', '⠟': 'q', '⠗': 'r', '⠎': 's', '⠞': 't', '⠥': 'u', '⠧': 'v', '⠺': 'w', '⠭': 'x', '⠽': 'y', '⠵': 'z' };
const DIG = { '⠁': '1', '⠃': '2', '⠉': '3', '⠙': '4', '⠑': '5', '⠋': '6', '⠛': '7', '⠓': '8', '⠊': '9', '⠚': '0' };
const LOWD = { '⠂': '1', '⠆': '2', '⠒': '3', '⠲': '4', '⠢': '5', '⠖': '6', '⠶': '7', '⠦': '8', '⠔': '9', '⠴': '0' }; // 下がり数字
// ギリシャ文字（⠈＋字。大文字は ⠨＋字）：日本の数学点字の主なもの
const GRK = { '⠁': 'α', '⠃': 'β', '⠛': 'γ', '⠙': 'δ', '⠑': 'ε', '⠵': 'ζ', '⠱': 'η', '⠹': 'θ', '⠊': 'ι', '⠅': 'κ', '⠇': 'λ', '⠍': 'μ', '⠝': 'ν',
  '⠭': 'ξ', '⠕': 'ο', '⠏': 'π', '⠗': 'ρ', '⠎': 'σ', '⠞': 'τ', '⠥': 'υ', '⠋': 'φ', '⠯': 'χ', '⠽': 'ψ', '⠺': 'ω' };
// 関係・演算の記号（長いものから）
const OPS = [['⠔⠔⠒⠒', '≦'], ['⠢⠢⠒⠒', '≧'], ['⠀⠒⠕⠀', '→'], ['⠀⠍⠕⠙⠀', 'mod'], ['⠍⠕⠙⠀', 'mod'], ['⠂⠂⠂', '…'], ['⠖⠖', '≦'], ['⠲⠲', '≧'], ['⠨⠒', '≠'], ['⠐⠒', '≒'], ['⠐⠂', ':'],
  ['⠶⠶', '≡'], ['⠒⠒', '='], ['⠌⠌', '÷'], ['⠔⠔', '<'], ['⠢⠢', '>'], ['⠢⠔', '±'], ['⠔⠢', '∓'], ['⠨⠖', '∉'], ['⠨⠄', '∀'], ['⠨⠢', '∃'], ['⠨⠚', '∇'], ['⠖⠂', '⊂'], ['⠖⠒', '⊆'], ['⠂⠀', ','], ['⠸⠀', '|'],
  // 筑波技術短期大学テクノレポート No.4 の対照表：∥ ⠰⠆・⊥ ⠴⠄・⊃ ⠐⠲・⊇ ⠒⠲・≃ ⠐⠤⠒・≅ ⠐⠤⠒⠒（∼ に線を足す組み立て）
  ['⠐⠤⠒⠒', '≅'], ['⠐⠤⠒', '≃'], ['⠰⠆', '∥'], ['⠴⠄', '⊥'], ['⠐⠲', '⊃'], ['⠒⠲', '⊇'], ['⠠⠄', '∽'], // 相似 ∽ ⠠⠄（No.8 の表 78、数学検定）
  ['⠢', '+'], ['⠔', '-'], ['⠡', '×'], ['⠖', '∈'], ['⠬', '∪'],
  ['⠄', '·'], ['⠂', '∘']]; // かけ算・内積の点（『微分積分30講』(x²·x)′ ⠦⠭⠘⠼⠃⠄⠭⠴⠤）・写像の合成 g∘f ⠛⠂⠋（『集合への30講』）
function decode(cells) {
  const w = Array.from(cells); let i = 0; let err = null;
  let endNum = false; // いま読み終えたのが数符のついた数か（そのあとの a〜j には外字符が要る）
  const fail = m => { if (!err) err = m + '（' + i + 'マス目）'; };
  // 数のない単位だけの語「N/mm²」「kg/m³」（外字符＋単位。斜線 ⠌・中点 ⠄ を含むもの）：手引 第8章第4節1(4) の 外ｍ／ｓ
  { const LC = '[' + Object.keys(LET).join('') + ']';
    if (new RegExp('^⠰(?:⠠?' + LC + '|[⠌⠄](?=⠠?' + LC + '))+[⠣⠩]?$').test(w.join('')) && /[⠌⠄]/.test(w.join(''))) {
      const toks = [];
      for (let k = 1; k < w.length; k++) {
        if (w[k] === '⠠') { toks.push(LET[w[++k]].toUpperCase()); continue; }
        if (LET[w[k]]) { toks.push(LET[w[k]]); continue; }
        toks.push({ '⠌': '/', '⠄': '·', '⠣': '^', '⠩': '^' }[w[k]]); if (w[k] === '⠣' || w[k] === '⠩') toks.push(w[k] === '⠣' ? '2' : '3');
      }
      return { toks, err: null };
    } }
  if (w[0] === '⠰') i = 1; // 数式指示符
  function num() { // ⠼ のあと
    let d = '';
    for (;;) {
      if (DIG[w[i]]) d += DIG[w[i++]];
      else if ((w[i] === '⠂' || w[i] === '⠄') && DIG[w[i + 1]]) { d += w[i] === '⠂' ? '.' : ''; i++; }
      else break;
    }
    if (!d) fail('数符のあとに数字がない');
    endNum = true;
    return d;
  }
  // 1要素：数・文字・ギリシャ文字・カッコ・分数・根号・絶対値・集合
  function element(afterNum) {
    const c = w[i];
    if (c !== '⠼') endNum = false;
    if (c === '⠼') { i++; return { t: 'num', v: num() }; }
    // 数のあとの単位：手引 第8章第4節1(4)「単位は、単位を表す外字符を付けて表記する」（外ｍ・外ｋｇ・外ｍ／ｓ・外ｄ大ｃ）。
    // 大文字の単位（1 N・4.184 kJ・1 MPa）も外字符のあとに大文字符、斜線は ⠌、中点は ⠄
    if (c === '⠰' && afterNum && (LET[w[i + 1]] || (w[i + 1] === '⠠' && LET[w[i + 2]]))) {
      i++; const v = [];
      for (;;) {
        if (w[i] === '⠠' && LET[w[i + 1]]) { v.push(LET[w[i + 1]].toUpperCase()); i += 2; }
        else if (LET[w[i]]) v.push(LET[w[i++]]);
        // 斜線・中点は、そこまでが単位記号のときだけ単位の中（d²f/dx² の f、2ab/(a+b) の ab のあとの ⠌ は分数の線）
        else if ((w[i] === '⠌' || w[i] === '⠄') && (LET[w[i + 1]] || (w[i + 1] === '⠠' && LET[w[i + 2]])) && /^(?:[kMGmnpcdh]?(?:mol|cal|Pa|Hz|Wb|Bq|Gy|Sv|eV|lx|cd|m|g|s|N|J|W|V|A|K|L|T|F|C)|min|h|t)$/.test(v.join('').split(/[\/·]/).pop())) { v.push(w[i] === '⠌' ? '/' : '·'); i++; }
        else break;
      }
      endNum = false; return { t: 'grp', v };
    }
    if (c === '⠰' && LET[w[i + 1]]) { i++; return { t: 'let', v: LET[w[i++]] }; } // 数のあとの a〜j
    if (c === '⠠' && w[i + 1] === '⠠' && LET[w[i + 2]]) { i += 2; let v = ''; while (LET[w[i]]) v += LET[w[i++]].toUpperCase(); return { t: 'let', v }; } // 二重大文字
    if (c === '⠠' && LET[w[i + 1]]) { i++; return { t: 'let', v: LET[w[i++]].toUpperCase() }; }
    if (c === '⠈' && GRK[w[i + 1]]) { i++; return { t: 'let', v: GRK[w[i++]] }; }
    if (c === '⠨' && w[i + 1] === '⠼' && w[i + 2] === '⠚') { i += 3; return { t: 'let', v: '∅' }; }
    if (c === '⠨' && /[⠄⠢⠚]/.test(w[i + 1] || '')) { const v = { '⠄': '∀', '⠢': '∃', '⠚': '∇' }[w[i + 1]]; i += 2; return { t: 'let', v }; } // ∀ ∃ ∇（筑波技短の対照表 85・86・83）
    if (c === '⠨' && GRK[w[i + 1]]) { i++; return { t: 'let', v: GRK[w[i++]].toUpperCase() }; }
    if (c === '⠸' && w[i + 1] === '⠠' && LET[w[i + 2]]) { i += 2; return { t: 'let', v: { n: 'ℕ', z: 'ℤ', q: 'ℚ', r: 'ℝ', c: 'ℂ' }[LET[w[i++]]] || '?' }; }
    if (LET[c]) {
      if (afterNum && 'abcdefghij'.includes(LET[c])) fail('数字のすぐあとの a〜j に外字符がない');
      i++; return { t: 'let', v: LET[c] };
    }
    if (c === '⠸' && w[i + 1] === '⠭' && w[i + 2] === '⠭' && w[i + 3] === '⠇') { i += 4; return { t: 'let', v: '□' }; } // 空欄記号（点字教科書編集資料 算数：□＋3＝5 ⠰⠸⠭⠭⠇⠢⠼⠉⠒⠒⠼⠑）
    if (c === '⠿') { i++; return { t: 'let', v: '∞' }; }
    if (c === '⠫') { i++; return { t: 'let', v: '∂' }; } // 偏微分 ∂f/∂x ⠷⠫⠋⠌⠫⠭⠾（『解析入門30講』）
    if (c === '⠸' && (w[i + 1] === '⠰' || w[i + 1] === '⠠') && LET[w[i + 2]]) { i += 2; return { t: 'let', v: '𝐛' + LET[w[i++]] }; } // 太字（ベクトル 𝐱 ⠸⠰⠭）
    if (c === '⠶') { const j = w.indexOf('⠶', i + 1); if (j > i) {
      // 単位を含む関係式の数と単位（⠶⠼⠉⠰⠠⠧⠶ 3V）：手引 第8章第4節（3V＝30Ω×0.1A ⠰⠶⠼⠉⠰⠠⠧⠶⠒⠒⠶⠼⠉⠚⠰⠨⠺⠶⠡⠶⠼⠚⠂⠁⠰⠠⠁⠶）、
      // 点字教科書編集資料 算数「単位を含む関係式の表記では，単位を含めて第１かっこでくくって表す」
      const inner = w.slice(i + 1, j);
      if (inner[0] === '⠼') {
        let k = 1, d = '';
        while (k < inner.length && (DIG[inner[k]] || (inner[k] === '⠂' && DIG[inner[k + 1]]))) { d += inner[k] === '⠂' ? '.' : DIG[inner[k]]; k++; }
        const v = [d];
        // 10 の累乗の付いた数（3.6 × 10⁶ J ⠶⠼⠉⠂⠋⠡⠼⠁⠚⠘⠼⠋⠰⠠⠚⠶）
        if (inner[k] === '⠡' && inner[k + 1] === '⠼' && inner[k + 2] === '⠁' && inner[k + 3] === '⠚' && inner[k + 4] === '⠘' && inner[k + 5] === '⠼') {
          k += 6; let e = ''; while (DIG[inner[k]]) e += DIG[inner[k++]]; v.push('×', '10', '^', e);
        }
        if (d && inner[k] === '⠰') {
          k++; let ok = true;
          while (k < inner.length && ok) {
            if (inner[k] === '⠠' && LET[inner[k + 1]]) { v.push(LET[inner[k + 1]].toUpperCase()); k += 2; }
            else if (inner[k] === '⠨' && inner[k + 1] === '⠺') { v.push('Ω'); k += 2; }
            else if (inner[k] === '⠙' && inner[k + 1] === '⠠' && inner[k + 2] === '⠉' && k + 3 === inner.length) { v.push('℃'); k += 3; } // ℃ 外ｄ大ｃ（手引 第8章第4節）
            else if (LET[inner[k]]) v.push(LET[inner[k++]]);
            else if (inner[k] === '⠌') { v.push('/'); k++; } else if (inner[k] === '⠄') { v.push('·'); k++; }
            else if (inner[k] === '⠣' || inner[k] === '⠩') { v.push('^', inner[k] === '⠣' ? '2' : '3'); k++; }
            else if (inner[k] === '⠦') { v.push('('); k++; } else if (inner[k] === '⠴') { v.push(')'); k++; }
            else ok = false;
          }
          if (ok) { i = j + 1; endNum = false; return { t: 'grp', v }; }
        }
      }
      i = j + 1; return { t: 'let', v: '〈ことば〉' }; } } // ことばの式（第1カッコの中の日本語）
    if ((c === '⠬' || c === '⠹') && w[i + 1] === '⠠') { i++; const x = element(false); return { t: 'let', v: (c === '⠬' ? '△' : '∠') + (x ? x.v : '') }; } // 三角形・角
    if (c === '⠮') { i++; return { t: 'let', v: '∫' }; }
    // 半開区間（『集合への30講』などの点字書）：[0, 1) は ⠠⠷…⠴、(0, 1] は ⠦…⠾⠄
    if (c === '⠦') { i++; const x = seq('⠴|⠾⠄'); if (w[i] === '⠴') i++; else if (w[i] === '⠾' && w[i + 1] === '⠄' && x.includes(',')) { i += 2; endNum = false; return { t: 'grp', v: ['('].concat(x, [']']) }; } else fail('カッコ ⠴ がない'); endNum = false; return { t: 'grp', v: ['('].concat(x, [')']) }; }
    if (c === '⠠' && w[i + 1] === '⠣') { i += 2; const x = seq('⠜⠄'); if (w[i] === '⠜' && w[i + 1] === '⠄') i += 2; else fail('集合のカッコ ⠜⠄ がない'); endNum = false; return { t: 'grp', v: ['{'].concat(x, ['}']) }; }
    if (c === '⠠' && w[i + 1] === '⠷') { i += 2; const x = seq('⠾⠄|⠴'); let cl = ']'; if (w[i] === '⠾' && w[i + 1] === '⠄') i += 2; else if (w[i] === '⠴' && x.includes(',')) { i++; cl = ')'; } else fail('角カッコ ⠾⠄ がない'); endNum = false; return { t: 'grp', v: ['['].concat(x, [cl]) }; }
    if (c === '⠷') { i++; const a = seq('⠌'); if (w[i] === '⠌') i++; else fail('分数の ⠌ がない'); const b = seq('⠾'); if (w[i] === '⠾') i++; else fail('分数囲み ⠾ がない'); endNum = false; return { t: 'grp', v: ['F('].concat(a, ['/'], b, [')F']) }; }
    if (c === '⠜') { i++; const e = element(false); return { t: 'grp', v: ['√'].concat(flat(e)) }; }
    // ノルム ‖v‖ ⠳⠳ … ⠳⠳（筑波技術短期大学テクノレポート No.4 の対照表 51）
    if (c === '⠳' && w[i + 1] === '⠳') { i += 2; const x = seq('⠳⠳'); if (w[i] === '⠳' && w[i + 1] === '⠳') i += 2; else fail('ノルムの ⠳⠳ が閉じていない'); endNum = false; return { t: 'grp', v: ['‖'].concat(x, ['‖']) }; }
    // 左肩の t（転置 ᵗA ⠘⠞⠠⠁。『線形代数30講』）
    if (c === '⠘' && w[i + 1] === '⠞' && w[i + 2] === '⠠') { i += 2; return { t: 'grp', v: ['ᵗ'] }; }
    // 左肩の数（質量数 ¹⁴C ⠘⠼⠁⠙⠠⠉）：左肩の t と同じく ⠘ を文字の前に置く形（点字の本の例は ᵗA だけなので、それにならった書き方）
    if (c === '⠘' && w[i + 1] === '⠼' && DIG[w[i + 2]]) { i += 2; let d = ''; while (DIG[w[i]]) d += DIG[w[i++]]; if (w[i] === '⠠' && LET[w[i + 1]]) { endNum = false; return { t: 'grp', v: ['^', d] }; } fail('左肩の数のあとに大文字がない'); return null; }
    if (c === '⠳') { i++; const x = seq('⠳'); if (w[i] === '⠳') i++; else fail('絶対値の ⠳ が閉じていない'); endNum = false; return { t: 'grp', v: ['|'].concat(x, ['|']) }; }
    return null;
  }
  const flat = e => e ? (Array.isArray(e.v) ? e.v : [e.v]) : [];
  // 要素のあとの添え字・累乗・ダッシュ・階乗
  function post(e) {
    let r = flat(e);
    for (;;) {
      const c = w[i];
      if (c === '⠣') { r = r.concat(['^', '2']); i++; endNum = false; continue; } // 2乗（手引の略記）
      if (c === '⠩' && !/[⠠⠦⠨⠸]/.test(w[i + 1] || '')) { r = r.concat(['^', '3']); i++; endNum = false; continue; } // 3乗（集合が続くときは ∩）
      // イオンの電荷 H⁺・OH⁻：右上の + ⠢・− ⠔ だけ（あとに要素が続かない）
      if (c === '⠘' && /[⠢⠔]/.test(w[i + 1] || '') && !/[⠼⠰⠁-⠵⠦⠷]/.test(w[i + 2] || '')) { r = r.concat(['^', w[i + 1] === '⠢' ? '+' : '-']); i += 2; endNum = false; continue; }
      if (c === '⠘') { i++; const x = element(false); if (!x) { fail('⠘ のあとに要素がない'); break; } r = r.concat(['^'], flat(x)); continue; }
      if (c === '⠠' && LOWD[w[i + 1]]) { r = r.concat(['_', LOWD[w[i + 1]]]); i += 2; endNum = false; continue; } // 右下の1桁の数字（下がり数字）
      if (c === '⠰' && w[i + 1] === '⠖') { r = r.concat(['!']); i += 2; endNum = false; continue; }
      // 右下の添え字 ⠰＋要素。ただし数字の点のすぐあとの ⠰＋a〜j は外字符（x²dx の ⠘⠼⠃⠰⠙⠭）
      if (c === '⠰' && (w[i + 1] === '⠼' || w[i + 1] === '⠦' || (w[i + 1] === '⠠' && LET[w[i + 2]]) || (LET[w[i + 1]] && !(endNum && 'abcdefghij'.includes(LET[w[i + 1]])))) && e && e.t !== 'num') { i++; const x = element(false); r = r.concat(['_'], flat(x)); continue; }
      if (c === '⠤') { r = r.concat(['′']); i++; endNum = false; continue; }
      if (c === '⠈' && w[i + 1] === '⠒' && w[i + 2] === '⠕') { r = r.concat(['⃗']); i += 3; endNum = false; continue; } // ベクトルの矢印（『複素数30講』：ベクトル OP→ ⠰⠠⠠⠕⠏⠈⠒⠕）
      // 文字の上の記号（筑波技短テクノレポート No.8 の表、1981年の記号）：上の横線 ⠈⠉（『複素数30講』の共役 ᾱ）、上の波線 ⠈⠒、ハット ⠈⠓、上の点 ⠈⠄
      if (c === '⠈' && w[i + 1] === '⠉') { r = r.concat(['\u0304']); i += 2; endNum = false; continue; }
      if (c === '⠈' && w[i + 1] === '⠒') { r = r.concat(['\u0303']); i += 2; endNum = false; continue; }
      if (c === '⠈' && w[i + 1] === '⠓') { r = r.concat(['\u0302']); i += 2; endNum = false; continue; }
      if (c === '⠈' && w[i + 1] === '⠄' && w[i + 2] === '⠈' && w[i + 3] === '⠄') { r = r.concat(['\u0308']); i += 4; endNum = false; continue; }
      if (c === '⠈' && w[i + 1] === '⠄') { r = r.concat(['\u0307']); i += 2; endNum = false; continue; }
      return r;
    }
    return r;
  }
  function seq(end) {
    const r = []; let lastNum = false;
    while (i < w.length && !(end && end.split('|').some(e => w.slice(i, i + e.length).join('') === e))) {
      let op = OPS.find(([b]) => w.slice(i, i + b.length).join('') === b);
      // ⠬ は ∪ と 三角形 △ の両方：演算記号のあと・式の頭で大文字が続くときは △（△ABC∽△DEF ⠬⠠⠠⠁⠃⠉⠠⠄⠬⠠⠠⠙⠑⠋。数学検定の点字）
      if (op && op[0] === '⠬' && w[i + 1] === '⠠' && (!r.length || OPS.some(([, v]) => v === r[r.length - 1]))) op = null;
      // 「(mod 3)」：カッコのすぐあとの mod は、前をあけずにあとを1マスあける
      if (op && op[0] === '⠍⠕⠙⠀' && w[i - 1] !== '⠦') { /* 文字の m・o・d として読む */ } else
      if (op && (r.length || /^[+\-±]$/.test(op[1]) || op[1] === '…' || (op[0] === '⠍⠕⠙⠀' && w[i - 1] === '⠦'))) { r.push(op[1]); i += op[0].length; lastNum = false; endNum = false; continue; }
      if (w[i] === '⠩') { r.push('∩'); i++; lastNum = false; endNum = false; continue; }
      const e = element(lastNum);
      if (!e) { fail('読めない点 ' + w[i]); i++; continue; }
      const pe = post(e);
      // 累乗根：指数の要素のあとの ⠻（ⁿ√x ⠝⠻⠭・³√8 ⠼⠉⠻⠼⠓。筑波技術短期大学テクノレポート No.4 の対照表の日本の ⁿ√、数学の点字書『微分積分30講』）。墨字の左肩の指数と同じ ^ 指数 √ の並び
      if (w[i] === '⠻') { r.push('^', ...pe, '√'); i++; lastNum = false; endNum = false; continue; }
      r.push(...pe);
      // 最後に読んだのが数符のついた数なら、次の a〜j には外字符が要る（累乗の数 ⠘⠼⠃ のあとも同じ）
      lastNum = endNum;
    }
    return r;
  }
  // 次の式に続く「,」。⠐⠂ は写像の名前のあとのコロン（φ: M → N ⠰⠈⠋⠐⠂⠀⠰⠠⠍⠀⠒⠕⠀⠠⠝。『集合への30講』）
  if (w[w.length - 1] === '⠂' && w[w.length - 2] !== '⠂' && w[w.length - 2] !== '⠐') w.pop();
  const toks = seq();
  return { toks, err };
}
// 墨字の式 → 記号の並び（アプリのコードは使わない）
const SUPC = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', 'ⁿ': 'n', 'ⁱ': 'i', '⁺': '+', '⁻': '-', 'ˣ': 'x', 'ʸ': 'y', 'ᵏ': 'k', 'ᵐ': 'm', '⁽': '(', '⁾': ')', 'ᵀ': 'T', 'ᵃ': 'a', 'ᵇ': 'b', 'ᶜ': 'c', 'ᵈ': 'd', 'ᵉ': 'e', 'ᶠ': 'f', 'ᵍ': 'g', 'ʰ': 'h', 'ʲ': 'j', 'ˡ': 'l', 'ᵒ': 'o', 'ᵖ': 'p', 'ʳ': 'r', 'ˢ': 's', 'ᵗ': 't', 'ᵘ': 'u', 'ᵛ': 'v', 'ʷ': 'w', 'ᶻ': 'z' };
const SUBC = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', 'ₙ': 'n', 'ₖ': 'k', 'ᵢ': 'i', 'ⱼ': 'j', 'ₘ': 'm', 'ᵣ': 'r', 'ₓ': 'x', '₊': '+', '₋': '-', '₌': '=', '₍': '(', '₎': ')' };
const VUL = { '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4', '⅕': '1/5', '⅖': '2/5', '⅗': '3/5', '⅘': '4/5', '⅙': '1/6', '⅚': '5/6', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8', '⅐': '1/7', '⅑': '1/9' };
function printTokens(text) {
  // 全角の英数字・記号だけ半角にする（上付き・下付きの字は NFKC で崩れるのでそのまま）
  let t = String(text).replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[−–－]/g, '-').replace(/＝/g, '=').replace(/[ 　]/g, ' ');
  t = t.replace(/[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞⅐⅑]/g, c => VUL[c]);
  // ≈ は ≒ と同じ ⠐⠒ で書く（対照表には ≈ ⠐⠤⠐⠤ もあるが、人の点訳の数学書には 0 か所。≃ は別の記号 ⠐⠤⠒）
  t = t.replace(/≈/g, '≒');
  // 床関数 ⌊x⌋ はガウス記号 [x] と同じ（点字では数式の大カッコ ⠠⠷ … ⠾⠄）
  t = t.replace(/⌊/g, '[').replace(/⌋/g, ']');
  t = t.replace(/°/g, 'd') // 式の中の角度 30° は 30d（数学検定の点字）
    // 組合せ・順列 ₅C₃・nCr は C(5, 3)（点字書の書き方）
    .replace(/(?<![A-Za-z0-9])([₀-₉ₙₖᵣₘ]+)([CPH])([₀-₉ₙₖᵣₘ]+)/g, (m, a, k, b) => k + '(' + Array.from(a).map(c => SUBC[c]).join('') + ',' + Array.from(b).map(c => SUBC[c]).join('') + ')')
    .replace(/(?<![A-Za-z0-9.])([0-9]+|[nmk])([CP])([0-9]+|[rk])(?![A-Za-z0-9])/g, '$2($1,$3)');
  // 上の横線の付いた字（Ā）は字＋横線、文字の前に書いた矢印（→a）と文字の上の矢印（a⃗）はベクトル：字＋矢印
  t = t.replace(/[ĀāĒēĪīŌōŪūȲȳÃãẼẽĨĩÕõŨũỸỹẋẏẍᾱŶŷ]/g, c => c.normalize('NFD')).replace(/\u0305/g, '\u0304').replace(/(^|[ 　|(（,，=＝+＋\-−])→([A-Za-z]{1,2})(?![A-Za-z0-9(₀-₉])/g, '$1$2⃗');
  t = t.replace(/∛/g, '³√').replace(/∜/g, '⁴√').replace(/⋅/g, '·').replace(/∬/g, '∫∫').replace(/∭/g, '∫∫∫').replace(/\.\.\./g, '…').replace(/⋯/g, '…').replace(/≤/g, '≦').replace(/≥/g, '≧').replace(/∑/g, 'Σ');
  // ことばの式の語（（デンアツ）・（デンアツ V））は1つの〈ことば〉（点字の第1カッコ ⠶…⠶）
  t = t.replace(/[（(][^（）()]*[ァ-ヺ][^（）()]*[）)]/g, '〓');
  const r = [];
  const A = Array.from(t);
  for (let k = 0; k < A.length; k++) {
    const c = A[k];
    if (c === ' ') continue;
    if (c === '〓') { r.push('〈ことば〉'); continue; }
    if (/[0-9]/.test(c)) { let d = c; while (k + 1 < A.length && (/[0-9]/.test(A[k + 1]) || (A[k + 1] === '.' && /[0-9]/.test(A[k + 2] || '')) || (A[k + 1] === ',' && /^[0-9]{3}(?![0-9])/.test(A.slice(k + 2, k + 6).join(''))))) { k++; if (A[k] !== ',') d += A[k]; } r.push(d); continue; }
    if (SUPC[c] !== undefined) { r.push('^'); let x = ''; while (SUPC[A[k]] !== undefined) x += SUPC[A[k++]]; k--; r.push(...(x.match(/[0-9]+|./g))); continue; }
    if (SUBC[c] !== undefined) { r.push('_'); let x = ''; while (SUBC[A[k]] !== undefined) x += SUBC[A[k++]]; k--; r.push(...(x.match(/[0-9]+|./g))); continue; }
    if (c === "'" || c === '′') { r.push('′'); continue; }
    if (c === '″') { r.push('′', '′'); continue; }
    r.push(c);
  }
  return r;
}
// 比べる形：構造の印（カッコ・分数囲み・添え字のカッコ）を外して、記号の並びだけを比べる
const norm = toks => toks.flatMap(x => /^[A-Za-z△∠]{2,}$/.test(x) ? Array.from(x) : [x]).filter(x => !['(', ')', 'F(', ')F', '{', '}', '[', ']'].includes(x)).map(x => x === 'F/' ? '/' : x).join(' ')
  .replace(/\^ 2/g, '^ 2').replace(/mod/g, 'm o d');
function compare(text, cells) {
  const d = decode(cells);
  if (d.err) return '点字の形の誤り: ' + d.err;
  let p = printTokens(text);
  // 墨字の組合せ ₅C₃・nCr は C(5, 3)（点字書の書き方）
  const a = norm(p), b = norm(d.toks);
  if (a === b) return null;
  return '記号の並びが違う: 墨字 [' + a + '] ／ 点字 [' + b + ']';
}
module.exports = { decode, printTokens, compare };
if (require.main === module) {
  for (const x of process.argv.slice(2)) console.log(x, JSON.stringify(decode(x)));
}
