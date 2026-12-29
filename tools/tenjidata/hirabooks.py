# ひらがなで書かれた漢語など（じぎょう・りよう・とうふ・きゅうり）を、点字図書の語の書き方（ジギョー・リヨー・トーフ・キューリ）で
# 1語として読むための一覧を作る（js/spacing-data.js の hira：ひらがな → 点字の仮名）。
# 点字図書（読み戻した仮名）の2つ以上の資料で合わせて8回以上使われ、オ段・ウ段のあとに長音符がある語の、長音符を う にしたひらがなを見出しにする。
# ウ のままの形（コウシ）も点字図書に多い語は入れない。
# 使い方: python3 -I hirabooks.py 出力.json 点字の仮名.txt...
import sys, re, json, collections
outp, dumps = sys.argv[1], sys.argv[2:]
OU = 'オコソトノホモヨロヲゴゾドボポョォウクスツヌフムユルグズヅブプュゥ'
HEAD = re.compile(r'^[「『（(〔［【⦅｟“〈《⁑]+'); TAIL = re.compile(r'[」』）)〕］】⦆｠”〉》、。，．・！？!?…‥]+$')
PART = re.compile(r'(カラ|マデ|ヨリ|デス|ダケ|ナド|ヲ|ガ|ワ|ノ|ニ|デ|モ|ト|エ|ダ|ナ|カ|ネ|ヨ)$')
words = collections.Counter(); stems = collections.Counter(); files = collections.defaultdict(set)
for f in dumps:
    for line in open(f, encoding='utf-8'):
        for w in line.split():
            h = HEAD.match(w); w = w[len(h.group(0)):] if h else w
            t = TAIL.search(w); w = w[:len(w) - len(t.group(0))] if t else w
            if not re.fullmatch(r'[ァ-ヺー]{2,}', w): continue
            words[w] += 1
            if re.search('[' + OU + ']ー', w):
                m = PART.search(w)
                st = w[:m.start()] if m and len(w) - len(m.group(0)) >= 2 else w
                stems[st] += 1; files[st].add(f)
res = {}
for w, n in stems.items():
    if n < 8 or len(files[w]) < 2: continue
    # 外来語（ア段・イ段・エ段のあとの長音符、ヴ・ファ などの外来音）は入れない
    if re.search('[アカサタナハマヤラワガザダバパャァイキシチニヒミリギジヂビピィエケセテネヘメレゲゼデベペェ]ー', w): continue
    if re.search('[ヴ]|[ァィゥェォ]', w): continue
    kw = re.sub('(?<=[' + OU + '])ー', 'ウ', w)
    if '-' in kw or 'ー' in kw: continue
    if words[kw] * 5 >= n: continue  # ウ のままの形も多い語（コウシ・ソウ…）は入れない
    h = ''.join(chr(ord(c) - 0x60) for c in kw)
    if len(h) < 2: continue
    res[h] = w
json.dump(res, open(outp, 'w', encoding='utf-8'), ensure_ascii=False, sort_keys=True)
print('hira', len(res), file=sys.stderr)
