# 点字図書（読み戻した仮名）で、このアプリが区切った2語「A B」が1語「AB」として書かれている数を数え、
# 続けるべき組（A B → AB）の一覧を作る（js/spacing-data.js の join2）。
# 使い方: python3 -I joinbooks.py 出力.json 点字の仮名.txt... -- このアプリの出力.jsonl...
#   このアプリの出力は JSON Lines（"ours" か "kana" に仮名）。点字の仮名は1行1行の仮名（dumpkana.js の出力）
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
cand = collections.Counter()
for f in outs:
    for l in open(f, encoding='utf-8'):
        if not l.strip(): continue
        d = json.loads(l); s = d.get('kana') or ''
        ws = s.split()
        for a, b in zip(ws, ws[1:]):
            ha, ca, ta = parts(a); hb, cb, tb = parts(b)
            if ta or hb or not WORD.match(ca) or not WORD.match(cb): continue
            cand[(ca, cb)] += 1
print('candidates', len(cand), file=sys.stderr)
joined = {}
for (a, b) in cand: joined.setdefault(a + b, []).append((a, b))
jc = collections.Counter(); sc = collections.Counter()
jf = collections.defaultdict(collections.Counter); sf = collections.defaultdict(collections.Counter)  # 資料ごと
for f in dumps:
    for line in open(f, encoding='utf-8'):
        ws = [parts(w) for w in line.split()]
        for i, (h, c, t) in enumerate(ws):
            if c in joined:
                for key in joined[c]: jc[key] += 1; jf[key][f] += 1
            if not t and i + 1 < len(ws) and not ws[i + 1][0] and (c, ws[i + 1][1]) in cand: sc[(c, ws[i + 1][1])] += 1; sf[(c, ws[i + 1][1])][f] += 1
res = {}
for key, n in cand.items():
    j, s = jc[key], sc[key]
    # 合わせて 15回以上・区切る形の15倍以上、2つ以上の資料で続けて書かれ、区切る形の方が多い資料がないもの
    if n >= 2 and j >= 15 and j >= 15 * s and sum(1 for f in jf[key] if jf[key][f] >= 2) >= 2 and all(sf[key][f] <= jf[key][f] for f in sf[key]):
        res[key[0] + " " + key[1]] = [j, s]
json.dump(res, open(outp, 'w', encoding='utf-8'), ensure_ascii=False)
print('join2', len(res), file=sys.stderr)
