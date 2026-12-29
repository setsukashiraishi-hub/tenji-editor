# ひらがなで書かれた語の長音（きゅうり → キューリ、とうふ → トーフ）：このアプリの出力の語で、オ段・ウ段のあとの ウ を
# 長音符にした形が点字図書に多く、ウ のままの形がほとんどないものの一覧を作る（js/spacing-data.js の long2）。
# 使い方: python3 -I longbooks.py 出力.json 点字の仮名.txt... -- このアプリの出力.jsonl...（"kana" に仮名）
import sys, json, re, collections
args = sys.argv[1:]
outp = args[0]; k = args.index('--'); dumps = args[1:k]; outs = args[k + 1:]
HEAD = re.compile(r'^[「『（(〔［【⦅｟“〈《⁑]+')
TAIL = re.compile(r'[」』）)〕］】⦆｠”〉》、。，．・！？!?…‥]+$')
WORD = re.compile(r'^[ァ-ヺー]+$')
OU = 'オコソトノホモヨロヲゴゾドボポョォウクスツヌフムユルグズヅブプュゥヴ'
LONG = re.compile('(?<=[' + OU + '])ウ')
def core(w):
    h = HEAD.match(w); w = w[len(h.group(0)):] if h else w
    t = TAIL.search(w); return w[:len(w) - len(t.group(0))] if t else w
cand = collections.Counter()
for f in outs:
    for l in open(f, encoding='utf-8'):
        if not l.strip(): continue
        for w in (json.loads(l).get('kana') or '').split():
            c = core(w)
            if WORD.match(c) and LONG.search(c): cand[c] += 1
print('candidates', len(cand), file=sys.stderr)
cnt = collections.Counter(); per = collections.defaultdict(collections.Counter)
want = set(cand) | {LONG.sub('ー', c) for c in cand}
for f in dumps:
    for line in open(f, encoding='utf-8'):
        for w in line.split():
            c = core(w)
            if c in want: cnt[c] += 1; per[c][f] += 1
res = {}
for c, n in cand.items():
    nc = LONG.sub('ー', c)
    a, b = cnt[nc], cnt[c]
    if a >= 5 and a >= 10 * b and len(per[nc]) >= (2 if a < 50 else 1): res[c] = [nc, a, b]
json.dump(res, open(outp, 'w', encoding='utf-8'), ensure_ascii=False)
print('long2', len(res), file=sys.stderr)
