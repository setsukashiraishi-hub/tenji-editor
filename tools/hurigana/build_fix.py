# 読みの直しの表 js/read-fix.js を作る
# 使い方: python3 -I build_fix.py 出力.js
import json, re, collections, sys, unicodedata
outp = sys.argv[1]
KATA = re.compile(r'^[ァ-ヺー]+$')
# 1) 1語の直し（文脈 A/C/AR/CR）
OVERRIDE_CLS = {'細工': 'A', '通帳': 'A,C'}
DENY_W = {'粉雪'}
w = []
for line in open('fix_single.tsv', encoding='utf-8'):
    f = line.rstrip('\n').split('\t')
    surf, pos, p1, frm, to, cls = f[:6]
    cls = OVERRIDE_CLS.get(surf, cls)
    if surf in DENY_W: continue
    # 連濁だけの違い（建て ダテ → タテ など）は、熟語の中（二階建て・レンガ建て）では直さない
    if frm[1:] == to[1:] and frm[:1] != to[:1] and unicodedata.normalize('NFD', frm[:1])[0] == unicodedata.normalize('NFD', to[:1])[0]:
        cls = 'A' if 'A' in cls.split(',') else ''
        if not cls: continue
    w.append('\t'.join([surf, pos, p1, frm, to, cls]))
# 1b) 片仮名で書いた和語・漢語（動植物・食べ物の名前）：点字では長音を長音符で書く（チョウ → チョー）。外来語（ボウル など）は入れない
KATA_EXTRA = 'チョウ ゾウ ヒョウ リュウ キョウリュウ ハクチョウ コウノトリ フクロウ シチメンチョウ ジュウシマツ カッコウ コウモリ ドジョウ ダチョウ ゲンゴロウ ボウフラ ホウレンソウ ゴボウ ショウガ ミョウガ キュウリ トウモロコシ トウガラシ サトウキビ ブドウ ユウガオ ショウブ リンドウ ホウセンカ ケイトウ フヨウ ヒョウタン ロウソク ラッキョウ サンショウ フキノトウ ロウバイ ジンチョウゲ キョウチクトウ ショウジョウバエ'.split()
w = [x for x in w if x.split('\t')[0] not in KATA_EXTRA]
for kw in KATA_EXTRA:
    to = kw.replace('ョウ', 'ョー').replace('ュウ', 'ュー')
    to = re.sub(r'([オコソトノホモヨロゴゾドボポ])ウ', r'\1ー', to)
    to = re.sub(r'([クスツヌフムユルグズブプ])ウ', r'\1ー', to)
    w.append('\t'.join([kw, '名詞', '一般', kw, to, 'A,C']))
# 2) 語の並びの直し
m = []
DENY_M = {'子供|等', '者|達', '兄|様', '百人|町'}
for line in open('fix_multi.tsv', encoding='utf-8'):
    f = line.rstrip('\n').split('\t')
    parts, to, cls = f[:3]
    if parts in DENY_M: continue
    m.append('\t'.join([parts, to, cls]))
# 2b) 数の字を含む名前・語（半七 → ハンシチ、八五郎 → ハチゴロー、百合 → ユリ）。数の書き方の違いになる語（三日・一度など）は入れない
agg = {}
for f in ['mine0.json', 'mine1.json']:
    for k, cnt, agree, wk, golds, sample in json.load(open(f, encoding='utf-8')):
        surf_, pos_, p1_, ours_, ctx_ = k.split('\t')
        if pos_ != 'MULTI' or 'N' not in ctx_ or not re.search(r'[〇一二三四五六七八九十百千万]', surf_): continue
        a = agg.setdefault((p1_, ours_), [0, 0, 0, collections.Counter()])
        a[0] += cnt; a[1] += agree; a[2] = max(a[2], wk)
        if golds: a[3].update(golds)
NAME = re.compile(r'(郎|兵衛|衛門|助|介|蔵|吉|次|松|平|太|作|丞|之進|八|六|七|三|九|五|四|十|造|治|弥)$')
COUNTER = re.compile(r'^(日|月|年|時|分|秒|円|人|回|度|件|個|本|枚|杯|匹|頭|羽|歳|才|里|町|間|軒|階|番|号|条|項|章|節|巻|冊|台|隻|通|晩|夜|週|代|世|倍|割|厘|尺|寸|丈|貫|両|石|斗|升|合|俵|束|疋|足|着|艘|騎|列|隊|句|首|曲|幕|場|段|局|戦|勝|敗|点|位|等|級|期|次|目|面|部|種|類|方|色|口|室|棟|戸|基|機|輪|日間|日目)$')
WORDS = {'百|合': 'ユリ', '一|面': 'イチメン', '一|種': 'イッシュ', '一|瞬間': 'イッシュンカン', '二十|歳': 'ハタチ', '一|件': 'イッケン', '一|杯': 'イッパイ',
         '一|隊': 'イッタイ', '七|輪': 'シチリン', '九|段': 'クダン', '千|石': 'センゴク', '十二|分': 'ジューニブン', '一|部分': 'イチブブン', '一|番': 'イチバン',
         '一|倍': 'イチバイ', '一|段': 'イチダン', '八|面': 'ハチメン', '六|部': 'ロクブ', '千|代': 'チヨ', '犬|千|代': 'イヌチヨ', '竹|千|代': 'タケチヨ',
         '万|年': 'マンネン', '万|両': 'マンリョー', '万|石': 'マンゴク', '余|万|石': 'ヨマンゴク', '何|百|人': 'ナンビャクニン', '何|百|年': 'ナンビャクネン',
         '何|千|人': 'ナンゼンニン', '何|千|年': 'ナンゼンネン', '何|万|人': 'ナンマンニン', '何|万|円': 'ナンマンエン',
         '何|百|倍': 'ナンビャクバイ', '何|千|両': 'ナンゼンリョー', '千|本': 'センボン', '一|晩': 'ヒトバン', '二|晩': 'フタバン', '三|晩': 'ミバン',
         '一|棟': 'ヒトムネ', '一|束': 'ヒトタバ', '一|瞬': 'イッシュン', '一|生涯': 'イッショーガイ', '一|大事': 'イチダイジ', '一|喝': 'イッカツ', '一|陣': 'イチジン',
         '一|太刀': 'ヒトタチ', '一|粒': 'ヒトツブ', '三|毛': 'ミケ', '十|手': 'ジッテ'}
have = {x.split('\t')[0] for x in m}
for (parts, ours_), (cnt, agree, wk, golds) in sorted(agg.items()):
    if not golds or parts in have or parts in DENY_M: continue
    gg, gc = golds.most_common(1)[0]
    if re.search(r'[0-9]', gg) or not KATA.match(gg): continue
    last = parts.split('|')[-1]
    if parts in WORDS:
        if WORDS[parts] != gg or gc / cnt < 0.9: continue
    elif not (NAME.search(parts.replace('|', '')) and not COUNTER.match(last) and cnt >= 8 and wk >= 3 and gc / cnt >= 0.95): continue
    m.append('\t'.join([parts, gg, 'A,C'])); have.add(parts)
# 3) 1字の漢字：すぐ後ろの字で決める直し（古い送り仮名の「殆|んど」「喰|べる」など）
cand = json.load(open('cand2.json', encoding='utf-8'))
works = {(r['surf'], r['pos'], r['p1'], r['ours']): r['works'] for r in cand}
data = json.load(open('ctx0.json', encoding='utf-8'))
H = re.compile(r'^[ぁ-ゖ]')
K1 = re.compile(r'^[\u3400-\u9fff\uf900-\ufaff々〆]$')
g = collections.defaultdict(collections.Counter)
for key, c in data:
    s, p, p1, ours, ctx, p2, pv, pvp, nx, nxp, n2, gold = key.split('\t')
    if 'N' in ctx: continue
    nc = nx[0] if nx and H.match(nx) else ('S' if (not nx or nxp == '記号') else 'K')
    g[(s, p, p1, ours, nc)][gold] += c
PARTICLE = set('のがをにはへともでやだ')
WHITE = {('金', 'を'), ('金', 'は'), ('金', 'が'), ('金', 'に'), ('金', 'で'), ('金', 'も'), ('土', 'の'), ('土', 'を'), ('土', 'に'),
         ('奴', 'だ'), ('奴', 'で'), ('奴', 'S'), ('杯', 'を'), ('戦', 'に'), ('戦', 'の'), ('画', 'を'), ('処', 'に'),
         ('躯', 'を'), ('駕', 'の'), ('候', 'S'), ('傍', 'に'), ('傍', 'へ'), ('傍', 'で'), ('大勢', 'の'), ('落着', 'い')}
DENY_N = {'今', '女', '現', '民', '都', '表', '者', '物', '仏', '呉', '数', '登', '延', '豊', '増', '秀', '角', '通', '方', '下', '頸', '了'}
n = []
for (s, p, p1, ours, nc), c in sorted(g.items()):
    if s in DENY_N and (s, nc) not in WHITE: continue
    tot = sum(c.values()); top, tc = c.most_common(1)[0]
    if top == ours or not KATA.match(top): continue
    white = (s, nc) in WHITE
    if p1 == '接尾': continue
    if p1 == '固有名詞' and nc in 'さちく': continue  # 名前＋さん・ちゃん・くん は作品ごとに読みが違う  # 接尾語（補助|金・県|道 など）は現代の文書で読みが変わる
    if white:
        if tot < 5 or tc / tot < 0.84: continue
    else:
        if not K1.match(s) or nc in PARTICLE or nc in 'SK': continue
        if tot < 5 or tc / tot < 0.9 or works.get((s, p, p1, ours), 0) < 3: continue
    n.append('\t'.join([s, p, p1, ours, nc, top]))
# 同じ表記の1語の直し（w）があれば、そちらを優先（n には入れない）
wkeys = {tuple(x.split('\t')[:4]) for x in w}
n = [x for x in n if tuple(x.split('\t')[:4]) not in wkeys]
head = '''// 読みの直しの表（国立国会図書館「振り仮名注釈コーパス（青空文庫コーパス）」から作ったもの）
// 青空文庫の作品の文と、その点訳の読み（国立国会図書館がサピエの点字データから作ったもの）を、この点訳エディタの読みと比べ、
// 多くの作品で同じ読みに強く決まっているのに、エディタの読みが違う語だけを集めた。現代の文章で読みが変わる語は、
// 同じく国立国会図書館の「振り仮名注釈コーパス（書誌データコーパス）」（本のタイトルの読み）で確かめて除いた。
// コーパスの文そのものは入れていない。出典：国立国会図書館 NDLラボ https://github.com/ndl-lab/huriganacorpus-aozora （No Copyright）
// w：1語（表記・品詞・細分類・エディタの読み・直す読み・文脈 A=単独 C=熟語の中 R=エディタの決まりで読んだ語）
// n：1字の漢字など（表記・品詞・細分類・エディタの読み・すぐ後ろの字（S=記号・文の終わり）・直す読み）
// m：辞書が分けてしまう語（語の並び・直す読み・文脈）
'''
js = head + '(function (root) {\n  const D = ' + json.dumps({'w': '\n'.join(w), 'n': '\n'.join(n), 'm': '\n'.join(m)}, ensure_ascii=False) + ';\n' + \
     "  if (typeof module !== 'undefined' && module.exports) module.exports = D; else root.TENJI_READ_FIX = D;\n})(typeof self !== 'undefined' ? self : this);\n"
open(outp, 'w', encoding='utf-8').write(js)
print('w', len(w), 'n', len(n), 'm', len(m), 'bytes', len(js.encode('utf-8')))
