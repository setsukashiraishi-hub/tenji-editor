// 書誌データコーパスの語を ja-words に足す：node shosipack.js 入力packdir 出力packdir
const fs = require('fs'), zlib = require('zlib');
const lexPron = R => R.replace(/([オコゴソゾトドノホボポモヨロヲョォウクグスズツヅヌフブプムユルュゥヴ])ウ/g, '$1ー');
const [IN, OUT] = process.argv.slice(2);
const SINGLE_OK = new Set('仕上 女帝 山姥 不如帰 花菖蒲 高利貸 稠密 卒塔婆 入替 差出 各月 読取 抜取 刈取 緒言 客体 流砂 中空 留置 細線 頭骨 歌会 長歌 仏心 古事 幼穂 伯楽 昨夏 海嘯 男気 魑魅 経時 粟粒 人民元 狂牛病 人国記 菌株 高潮 黄銅 馬鈴薯 砂岩 減算'.split(' '));
fs.mkdirSync(OUT, { recursive: true });
const add = [];
const st = {};
for (const l of fs.readFileSync('shosi_keep.tsv', 'utf8').split('\n')) {
  const x = l.split('\t'); if (x.length < 7) continue;
  const [s, rd, ours, c, tot, kind] = x;
  // 1語の見出し（今の辞書の読みを上書きする）は、点字データにも出てくる読みで、ほかの読みのないものだけ（手で選んだもの）
  if (kind !== 'm' && !SINGLE_OK.has(s)) { st.single = (st.single || 0) + 1; continue; }
  // 区の名前と重なる語（緑環境事業所 = 緑区の環境事業所）は入れない
  if (/^(緑環境|東環境|南環境|北環境|西環境|中環境|港環境)/.test(s)) { st.ward = (st.ward || 0) + 1; continue; }
  // 広報・点字の手本で読みが違ったもの（中面 ナカメン＝広報の中のページ、森林施業 セギョー、木水 ＝木曜・水曜）
  if (/^(中面|森林施業|施業|木水|作品聖)$/.test(s)) { st.black = (st.black || 0) + 1; continue; }
  // 国立国会図書館のヨミの決まり（所 ショ、私 ワタクシ、日本）は点字の書き方と違うことがあるので入れない
  if (/[所私]|日本/.test(s)) { st.conv = (st.conv || 0) + 1; continue; }
  add.push([s, rd, '', 'N', ours, kind, kind === 's' || +c >= 20 ? 5 : 4]);
}
const txt = zlib.gunzipSync(fs.readFileSync(IN + 'ja-words.tsv.gz')).toString('utf8').split('\n');
const head = txt.filter(l => l.startsWith('#')), rows = new Map();
for (const l of txt) if (l && !l.startsWith('#')) rows.set(l.split('\t')[0], l.split('\t'));
let nAdd = 0, nRep = 0, nKeep = 0;
for (const e of add) {
  const old = rows.get(e[0]);
  if (!old) { rows.set(e[0], e); nAdd++; continue; }
  if (+old[6] >= 10) { nKeep++; continue; }
  rows.set(e[0], e); nRep++;
}
const keys = [...rows.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
fs.writeFileSync(OUT + 'ja-words.tsv.gz', zlib.gzipSync(head.join('\n') + '\n' + keys.map(k => rows.get(k).join('\t')).join('\n') + '\n', { level: 9 }));
for (const p of ['ja-people', 'ja-places', 'ja-names', 'ja-literary']) fs.copyFileSync(IN + p + '.tsv.gz', OUT + p + '.tsv.gz');
console.log(st, 'ja-words rows', keys.length, 'added', nAdd, 'replaced', nRep, 'kept', nKeep);
