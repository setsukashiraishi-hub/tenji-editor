# 長音のない語も含めて、点字図書でよく使われる語の一覧を作る（hirabooks.py の続き。ひらがなで書いた きもち・やすり・ざぶとん を1語で読むため）。
# 点字図書（読み戻した仮名）の語から、うしろの助詞（ガ・ヲ・ニ…）をはずした形と、はずさない形の両方を数え、
# 2つ以上の資料で合わせて N 回以上使われた3字以上の語を、ひらがな → 点字の仮名 の形で出す（あとで hirafilter.js で辞書の語だけにしぼる）。
# 外来語（ア段・イ段・エ段のあとの長音符、ヴ・小さい ァィゥェォ）は入れない。オ段・ウ段のあとの長音符は う にする。
# 使い方: python3 -I hiraplain.py 出力.json 回数 点字の仮名.txt...
import sys, re, json, collections
outp, minn, dumps = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
OU = 'オコソトノホモヨロヲゴゾドボポョォウクスツヌフムユルグズヅブプュゥ'
HEAD = re.compile(r'^[「『（(〔［【⦅｟“〈《⁑]+'); TAIL = re.compile(r'[」』）)〕］】⦆｠”〉》、。，．・！？!?…‥]+$')
PART = re.compile(r'(カラ|マデ|ヨリ|デス|ダケ|ナド|ニワ|デワ|トワ|ニモ|デモ|トモ|ヲ|ガ|ワ|ノ|ニ|デ|モ|ト|エ|ダ|ナ|カ|ネ|ヨ|ヤ)$')
cnt = collections.Counter(); files = collections.defaultdict(set)
for f in dumps:
    for line in open(f, encoding='utf-8'):
        for w in line.split():
            h = HEAD.match(w); w = w[len(h.group(0)):] if h else w
            t = TAIL.search(w); w = w[:len(w) - len(t.group(0))] if t else w
            if not re.fullmatch(r'[ァ-ヺー]{3,}', w): continue
            cands = {w}
            m = PART.search(w)
            if m and len(w) - len(m.group(0)) >= 3: cands.add(w[:m.start()])
            for c in cands:
                cnt[c] += 1; files[c].add(f)
res = {}
for w, n in cnt.items():
    if n < minn or len(files[w]) < 2 or len(w) < 3: continue
    if re.search('[アカサタナハマヤラワガザダバパャァイキシチニヒミリギジヂビピィエケセテネヘメレゲゼデベペェ]ー', w): continue
    if re.search('[ヴ]|[ァィゥェォ]', w) or w.startswith('ー'): continue
    kw = re.sub('(?<=[' + OU + '])ー', 'ウ', w)
    if 'ー' in kw: continue
    h = ''.join(chr(ord(c) - 0x60) for c in kw)
    res[h] = w
json.dump(res, open(outp, 'w', encoding='utf-8'), ensure_ascii=False, sort_keys=True)
print('plain', len(res), file=sys.stderr)
