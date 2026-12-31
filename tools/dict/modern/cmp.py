import pickle, re, sys, collections
ents = pickle.load(open('/home/claude/work/mozc_dl/ents.pkl', 'rb'))
VOW = {}
rows = {'ア': 'アカサタナハマヤラワガザダバパァャヮ', 'イ': 'イキシチニヒミリギジヂビピィ', 'ウ': 'ウクスツヌフムユルグズヅブプゥュヴ', 'エ': 'エケセテネヘメレゲゼデベペェ', 'オ': 'オコソトノホモヨロヲゴゾドボポォョ'}
for v, cs in rows.items():
    for c in cs: VOW[c] = v
def kata(s): return ''.join(chr(ord(c) + 0x60) if 'ぁ' <= c <= 'ゖ' else c for c in s)
def norm(s):
    s = kata(s); out = []
    for c in s:
        if c == 'ー':
            v = VOW.get(out[-1], '') if out else ''
            if not v: continue
            c = 'ウ' if v in 'オウ' else ('イ' if v == 'エ' else v)
        elif not re.match(r'[ァ-ヶ]', c): continue
        if c == 'ヲ': c = 'オ'
        if c == 'ヅ': c = 'ズ'
        if c == 'ヂ': c = 'ジ'
        if c in 'イエ' and out and VOW.get(out[-1]) == 'エ': c = 'イ'
        if c == 'ワ': c = 'ハ'
        if c == 'オ' and out and VOW.get(out[-1]) == 'オ': c = 'ウ'
        out.append(c)
    return ''.join(out)
A = []; B = []
inp = sys.argv[1]
for l in open(inp, encoding='utf-8'):
    w, o = l.rstrip('\n').split('\t', 1)
    if re.search(r'[0-9A-Za-z]', o): continue
    lst = ents[w]
    noun = sorted([x for x in lst if x[2].startswith('名詞') and '固有名詞' not in x[2]])
    allr = set(norm(x[1]) for x in lst)
    no = norm(o)
    if no in allr:
        if norm(noun[0][1]) != no:
            B.append((noun[0][0], w, o, noun[0][1], [ (x[0], x[1]) for x in noun[:4]]))
        continue
    A.append((noun[0][0], w, o, noun[0][1], [(x[0], x[1]) for x in noun[:3]]))
A.sort(); B.sort()
print('A', len(A), 'B', len(B))
with open('/home/claude/work/mozc/A.tsv', 'w', encoding='utf-8') as f:
    for a in A: f.write('%d\t%s\t%s\t%s\t%s\n' % (a[0], a[1], a[2], a[3], a[4]))
with open('/home/claude/work/mozc/B.tsv', 'w', encoding='utf-8') as f:
    for a in B: f.write('%d\t%s\t%s\t%s\t%s\n' % (a[0], a[1], a[2], a[3], a[4]))
