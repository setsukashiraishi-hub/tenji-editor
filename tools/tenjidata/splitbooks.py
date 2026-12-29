# 点字図書（読み戻した仮名）で、このアプリが1語に続けた語「AB」が「A B」と区切って書かれている数を数え、
# 区切るべき語（AB → A B）の一覧を作る（js/spacing-data.js の split2）。
# 使い方: python3 -I splitbooks.py 出力.json 点字の仮名.txt... -- このアプリの出力.jsonl...（"kana" に仮名）
import sys, json, re, collections
args = sys.argv[1:]
outp = args[0]; k = args.index('--'); dumps = args[1:k]; outs = args[k + 1:]
HEAD = re.compile(r'^[「『（(〔［【⦅｟“〈《⁑]+')
TAIL = re.compile(r'[」』）)〕］】⦆｠”〉》、。，．・！？!?…‥]+$')
WORD = re.compile(r'^[ァ-ヺー]+$')
def parts(w):
    h = HEAD.match(w); head = h.group(0) if h else ''
    rest = w[len(head):]
    t = TAIL.search(rest); tail = t.group(0) if t else ''
    return head, rest[:len(rest) - len(tail)], tail
words = collections.Counter()
for f in outs:
    for l in open(f, encoding='utf-8'):
        if not l.strip(): continue
        s = json.loads(l).get('kana') or ''
        for w in s.split():
            c = parts(w)[1]
            if WORD.match(c) and len(c) >= 4: words[c] += 1
cand = {}
for w, n in words.items():
    if n < 2: continue
    for i in range(2, len(w) - 1):
        if w[i] in 'ーッャュョァィゥェォン': continue  # 語の頭にならない字で始まる区切りは見ない
        cand[(w[:i], w[i:])] = w
print('words', len(words), 'split candidates', len(cand), file=sys.stderr)
jc = collections.Counter(); sc = collections.Counter()
jf = collections.defaultdict(collections.Counter); sf = collections.defaultdict(collections.Counter)
wanted = set(cand.values())
for f in dumps:
    for line in open(f, encoding='utf-8'):
        ws = [parts(x) for x in line.split()]
        for i, (h, c, t) in enumerate(ws):
            if c in wanted: jc[c] += 1; jf[c][f] += 1
            if not t and i + 1 < len(ws) and not ws[i + 1][0]:
                key = (c, ws[i + 1][1])
                if key in cand: sc[key] += 1; sf[key][f] += 1
best = {}
for key, w in cand.items():
    s = sc[key]
    if s > best.get(w, (0, None))[0]: best[w] = (s, key)
res = {}
for w, (s, key) in best.items():
    j = jc[w]
    if s >= 15 and s >= 15 * j and sum(1 for f in sf[key] if sf[key][f] >= 2) >= 2 and all(jf[w][f] <= sf[key][f] for f in jf[w]):
        res[w] = [key[0] + ' ' + key[1], s, j]
json.dump(res, open(outp, 'w', encoding='utf-8'), ensure_ascii=False)
print('split2', len(res), file=sys.stderr)
