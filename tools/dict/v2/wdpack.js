// wd_keep.tsv を仕上げて、掃除したパック（人名・地名・固有名詞）に足す。出力：packwork/wd/*.tsv.gz
const W = process.env.TENJI_WORK || './work', D = process.env.TENJI_DATA || './data';
const fs = require('fs'), zlib = require('zlib');
const { getTokenizer } = require(require('path').join(__dirname, '../../../test/harness'));
const lexPron = R => R.replace(/([オコゴソゾトドノホボポモヨロヲョォウクグスズツヅヌフブプムユルュゥヴ])ウ/g, '$1ー');
const N = s => s.replace(/[ 　]/g, '').replace(/([オコゴソゾトドノホボポモヨロヲョォウクグスズツヅヌフブプムユルュゥヴ])ウ/g, '$1ー').replace(/([オコゴソゾトドノホボポモヨロヲョォ])オ/g, '$1ー').replace(/ヅ/g, 'ズ').replace(/ヂ/g, 'ジ');
const nounOk = t => (t.pos === '名詞' && !['非自立', '代名詞', '数'].includes(t.pos_detail_1)) || t.pos === '接頭詞' || t.word_type === 'UNKNOWN' || (t.pos === '名詞' && t.pos_detail_1 === '数' && /^[一二三四五六七八九十百千万〇]+$/.test(t.surface_form));
const SFX = { 県: /ケン$/, 市: /シ$/, 町: /(チョウ|マチ)$/, 村: /(ソン|ムラ)$/, 区: /ク$/, 郡: /(グン|ゴオリ|コオリ)$/ };
const KR = JSON.parse(fs.readFileSync(W + '/packwork/kanjireads.json', 'utf8'));
const KY = JSON.parse(fs.readFileSync(W + '/packwork/ky.json', 'utf8'));
const kata = s => s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
const VOI = Object.fromEntries([...'カキクケコサシスセソタチツテトハヒフヘホ'].map((c, i) => [c, 'ガギグゲゴザジズゼゾダヂヅデドバビブベボ'[i]]));
const HP = Object.fromEntries([...'ハヒフヘホ'].map((c, i) => [c, 'パピプペポ'[i]]));
// 字ごとの読みに分けて、長音（ウ→ー）は1字の読みの中だけで直す（井上 イ｜ノ｜ウエ は イノウエ のまま、厚 コウ → コー）
function makePron(tk) {
  const cache = new Map();
  const kr = ch => { if (cache.has(ch)) return cache.get(ch); const s = new Set(KR[ch] || []); if (KY[ch]) s.add(KY[ch]); const t = tk.tokenize(ch)[0]; if (t && t.reading && t.reading !== '*') s.add(t.reading); const a = [...s].sort((x, y) => y.length - x.length); cache.set(ch, a); return a; };
  const vars = (r, first) => { const o = [r]; if (!first) { if (VOI[r[0]]) o.push(VOI[r[0]] + r.slice(1)); if (HP[r[0]]) o.push(HP[r[0]] + r.slice(1)); } if (/[ツチクキ]$/.test(r)) o.push(r.slice(0, -1) + 'ッ'); return o; };
  return (lab, R) => {
    const ch = Array.from(lab), memo = new Map();
    const go = (i, j) => {
      if (i === ch.length) return j === R.length ? [] : null;
      const key = i * 1000 + j; if (memo.has(key)) return memo.get(key);
      let res = null; const c = ch[i];
      const cands = /[ぁ-ゖ]/.test(c) ? [kata(c)] : /[ァ-ヺー]/.test(c) ? [c] : c === '々' && i > 0 ? kr(ch[i - 1]) : /[ヶケが]/.test(c) ? ['ガ', 'ケ', 'カ'] : kr(c);
      for (const r0 of cands) { for (const r of vars(r0, i === 0)) for (const add of ['', 'ノ']) { const rr = r + add; if (rr && R.startsWith(rr, j)) { const rest = go(i + 1, j + rr.length); if (rest) { res = [rr, ...rest]; break; } } } if (res) break; }
      memo.set(key, res); return res;
    };
    const seg = go(0, 0);
    return seg ? seg.map(lexPron).join('') : lexPron(R);
  };
}
(async () => {
  const tk = await getTokenizer();
  const PR = makePron(tk);
  const stat = {}; const inc = k => stat[k] = (stat[k] || 0) + 1;
  const add = { P: [], L: [], O: [], G: [] };
  for (const l of fs.readFileSync('wd_keep.tsv', 'utf8').split('\n')) {
    const x = l.split('\t'); if (x.length < 7) continue;
    let [lab, rd, cat, alts, kind, tot, ours] = x;
    if (/[はへ]/.test(lab)) { inc('particle ha/he'); continue; }
    if (/["'“”‘’＂＇〈〉《》『』【】]/.test(lab)) { inc('quote'); continue; }
    // 名古屋市の地名と重なる旧村（大高村 オオタカソン／名古屋の オオダカ）
    if (/^(大高村|大高町|鳴海村|有松村|笠寺村|星崎村|山崎村|千種村)$/.test(lab)) { inc('nagoya'); continue; }
    const kat = lab.match(/[ァ-ヺー]{2,}/g) || [];
    if (kat.some(k => !rd.replace(/ /g, '').includes(k))) { inc('katakana mismatch'); continue; }
    const last = lab.slice(-1);
    if (SFX[last] && !SFX[last].test(rd)) { inc('suffix unread'); continue; }
    const t = tk.tokenize(lab);
    if (!t.every(nounOk)) { inc('non-noun tokens'); continue; }
    // 作品・組織などの見出しで、辞書が知っている普通の語だけでできているもの（延床面積 ノベメンセキ）は入れない
    if ((cat === 'G' || cat === 'O') && t.every(x => x.word_type === 'KNOWN' && x.pos_detail_1 !== '固有名詞')) { inc('common words only'); continue; }
    // 1語の見出しは、辞書が固有名詞として知っている語だけ（市場 イチバ を普通の語の 市場 に付けない）
    if (kind === 's') { inc('single'); continue; } // 1語の地名（城西 ジョウセイ／名古屋の ジョウサイ）も土地ごとに読みが違うので入れない
    // 辞書が知っている姓＋名のどちらの読みもありうる人名（小林剛 ツヨシ／ゴウ、木村敬）は、どちらとも決められないので入れない
    if (cat === 'P' && t.length === 2 && t.every(x => x.pos_detail_2 === '人名' && x.word_type === 'KNOWN') && t[0].pos_detail_3 === '姓' && t[1].pos_detail_3 === '名') { inc('known sei+mei'); continue; }
    if (cat !== 'P') rd = rd.replace(/ /g, '');
    let pron = PR(lab, rd.replace(/ /g, ''));
    if (cat === 'P' && rd.indexOf(' ') > 0 && pron.length === rd.length - 1) { const k = rd.indexOf(' '); pron = pron.slice(0, k) + ' ' + pron.slice(k); }
    else if (cat === 'P') pron = rd.split(' ').map(lexPron).join(' ');
    const score = kind === 's' ? 5 : (+tot >= 2 ? 5 : 4);
    add[cat].push([lab, rd, pron === rd ? '' : pron, cat, alts, kind, score]);
    inc('add ' + cat);
  }
  console.log(stat);
  const P = process.env.WD_IN || W + '/packwork/new/', O = process.env.WD_OUT || W + '/packwork/wd/';
  fs.mkdirSync(O, { recursive: true });
  const target = { P: 'ja-people', L: 'ja-places', O: 'ja-names', G: 'ja-names' };
  for (const pk of ['ja-people', 'ja-places', 'ja-names']) {
    const txt = zlib.gunzipSync(fs.readFileSync(P + pk + '.tsv.gz')).toString('utf8').split('\n');
    const head = txt.filter(l => l.startsWith('#')), rows = new Map();
    for (const l of txt) if (l && !l.startsWith('#')) rows.set(l.split('\t')[0], l.split('\t'));
    let nAdd = 0, nRep = 0, nKeep = 0;
    for (const [cat, tg] of Object.entries(target)) if (tg === pk) for (const e of add[cat]) {
      const old = rows.get(e[0]);
      if (!old) { rows.set(e[0], e); nAdd++; continue; }
      if (N(old[1]) === N(e[1])) { nKeep++; continue; }
      // 大きな辞書どうしで確かめた読み（点数5以上）は残して、Wikidata の読みはほかの読みに入れる（高原町 タカハラチョウ／宮崎の タカハルチョウ）
      if (+old[6] >= 5) { const al = new Set((old[4] || '').split(',').filter(Boolean)); al.add(e[1].replace(/ /g, '')); old[4] = [...al].slice(0, 4).join(','); nKeep++; continue; }
      const al = new Set([old[1], ...(e[4] || '').split(',')].filter(Boolean)); e[4] = [...al].slice(0, 4).join(',');
      rows.set(e[0], e); nRep++;
    }
    const keys = [...rows.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const body = keys.map(k => rows.get(k).join('\t')).join('\n') + '\n';
    fs.writeFileSync(O + pk + '.tsv.gz', zlib.gzipSync(head.join('\n') + '\n' + body, { level: 9 }));
    console.log(pk, 'rows', keys.length, 'added', nAdd, 'replaced', nRep, 'kept', nKeep);
  }
  fs.copyFileSync(P + 'ja-words.tsv.gz', O + 'ja-words.tsv.gz');
  fs.copyFileSync(P + 'ja-literaryf.tsv.gz', O + 'ja-literary.tsv.gz');
})();
