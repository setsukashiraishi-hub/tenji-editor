// Wikidata（CC0）の見出しとかな表記（P1814）から、エンジン（＋掃除したパック）の読みと違う語を集める
// 出力：見出し 読み 品詞(P/L/O/G) ほかの読み 種類 項目数 分類
const W = process.env.TENJI_WORK || './work', D = process.env.TENJI_DATA || './data';
const fs = require('fs'), zlib = require('zlib');
const { getTokenizer, engine: E } = require(require('path').join(__dirname, '../../../test/harness'));
const CL = JSON.parse(fs.readFileSync('classlabels.json', 'utf8'));
const PERSON = new Set(['Q5', 'Q80447738', 'Q15632617', 'Q87576284', 'Q1569167', 'Q3658341', 'Q3375722', 'Q11415657', 'Q95074', 'Q4271324', 'Q20643955']);
const SKIP = new Set(['Q101352', 'Q22812564', 'Q12308941', 'Q11879590', 'Q19914123', 'Q3409032', 'Q137383044', 'Q137383048', 'Q49614', 'Q4167410', 'Q13406463', 'Q151885', 'Q8096', 'Q1572403', 'Q234262', 'Q202444', 'Q11668273']);
const kata = s => s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
const N = s => s.replace(/[ 　・＝=]/g, '').replace(/([オコゴソゾトドノホボポモヨロヲョォウクグスズツヅヌフブプムユルュゥヴ])ウ/g, '$1ー').replace(/([オコゴソゾトドノホボポモヨロヲョォ])オ/g, '$1ー').replace(/ヅ/g, 'ズ').replace(/ヂ/g, 'ジ').replace(/ヮ/g, 'ワ');
const catOf = cls => {
  if (cls.some(c => SKIP.has(c))) return null;
  if (cls.some(c => PERSON.has(c))) return 'P';
  const labs = cls.map(c => CL[c] || '').join(' ');
  if (/学校|大学|高校|企業|会社|団体|組織|事業者|グループ|協会|法人|研究所|病院|事務所|出版社|レーベル|放送局|議会|政党|チーム|クラブ|コンビ|ユニット|バンド/.test(labs)) return 'O';
  if (/神社|寺|院|駅|停留|市|町|村|区|字|集落|山|川|島|温泉|泉|道|インターチェンジ|ジャンクション|エリア|橋|公園|城|遺跡|古墳|滝|坂|宿|灯台|地区|郡|国|湖|池|峠|岬|港|空港|社|宮|祠|堂|天満|八幡|稲荷|跡|地名|水系|線|交差点|ゲート|半島|湾|谷|平野|盆地|高原|海|沼|ダム|トンネル|街|通り|丘|台地|森|林|聖地|霊場|墓|陵|碑|塔|ビル|建築|ホテル|博物館|美術館|図書館|劇場|ホール|競技場|スタジアム/.test(labs)) return 'L';
  return 'G';
};
(async () => {
  const tk = await getTokenizer();
  for (const p of ['ja-words', 'ja-places', 'ja-people', 'ja-names']) E.loadLexicon(zlib.gunzipSync(fs.readFileSync(W + '/packwork/new/' + p + '.tsv.gz')).toString('utf8'), p);
  const G = new Map();
  for (const l of fs.readFileSync('wd_kana.tsv', 'utf8').split('\n')) {
    const [q, lab, k, cls] = l.split('\t');
    if (!lab || !k || !/[一-鿿々〆ヶ]/.test(lab) || lab.length < 2 || lab.length > 24) continue;
    if (/[（(「」）)\[\]{}：:／/、。,!?！？]/.test(lab)) continue;
    let r = kata(k.normalize('NFKC')).replace(/\s+/g, ' ').trim();
    if (!/^[ァ-ヺー ・＝=]+$/.test(r)) continue;
    r = r.replace(/[・＝=]/g, ' ').replace(/ +/g, ' ');
    let g = G.get(lab); if (!g) G.set(lab, g = { reads: new Map(), cls: [] });
    g.reads.set(r, (g.reads.get(r) || 0) + 1);
    g.cls.push(...(cls || '').split('|').filter(Boolean));
  }
  const fallback = surf => { let o = ''; for (const ch of surf) { const t = tk.tokenize(ch)[0]; if (t && t.reading && t.reading !== '*') o += t.reading; else return null; } return o; };
  const out = []; let n = 0, agree = 0, amb = 0, skipcat = 0;
  for (const [lab, g] of G) {
    const cat = catOf([...new Set(g.cls)]);
    if (!cat) { skipcat++; continue; }
    // 同じ見出しで読みが分かれるもの（空白を除いて比べる）
    const m = new Map();
    for (const [r, c] of g.reads) { const key = N(r); const x = m.get(key) || { r, c: 0 }; x.c += c; m.set(key, x); }
    const rs = [...m.values()].sort((a, b) => b.c - a.c);
    const tot = rs.reduce((a, b) => a + b.c, 0);
    if (tot >= 2 && rs[0].c / tot < 0.6) { amb++; continue; }
    n++;
    let ours; try { ours = E.sumijiToKana(lab, x => tk.tokenize(x), { fallback }).kana; } catch (e) { continue; }
    if (N(ours) === N(rs[0].r)) { agree++; continue; }
    const t = tk.tokenize(lab);
    const kind = t.length === 1 ? (t[0].word_type === 'KNOWN' ? 's' : 'u') : 'm';
    out.push([lab, rs[0].r, cat, rs.slice(1, 4).map(x => x.r.replace(/ /g, '')).join(','), kind, tot, ours].join('\t'));
  }
  fs.writeFileSync('wd_cands.tsv', out.join('\n') + '\n');
  console.log('labels', G.size, 'checked', n, 'agree', agree, 'ambiguous', amb, 'skipcat', skipcat, 'candidates', out.length);
})();
