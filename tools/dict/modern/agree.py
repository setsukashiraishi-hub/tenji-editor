import pickle, re, sys, collections
sys.path.insert(0, '/home/claude/work/mozc')
exec(open('/home/claude/work/mozc/normlib.py').read())
ents = pickle.load(open('/home/claude/work/mozc_dl/ents.pkl', 'rb'))
sd = collections.defaultdict(set)
for l in open('/home/claude/work/sudachi/core.tsv', encoding='utf-8'):
    f = l.rstrip('\n').split('\t')
    if len(f) < 3: continue
    w, r = f[0], f[1]
    if not re.search(r'[一-鿿]', w): continue
    sd[w].add(norm(r))
br = pickle.load(open('/home/claude/work/sudachi/brwords.pkl', 'rb'))
print(type(br), len(br))
inp = sys.argv[1]; outp = sys.argv[2]
n = 0; rows = []
for l in open(inp, encoding='utf-8'):
    w, o = l.rstrip('\n').split('\t', 1)
    if re.search(r'[0-9A-Za-z]', o): continue
    lst = ents[w]
    noun = sorted([x for x in lst if x[2].startswith('名詞') and '固有名詞' not in x[2]])
    allr = set(norm(x[1]) for x in lst)
    no = norm(o)
    if no in allr: continue
    mz = noun[0][1]; nmz = norm(mz)
    s = sd.get(w, set())
    if nmz not in s: continue
    if no in s: continue
    kz = kata(mz)
    bc = br.get(kz, 0) if isinstance(br, dict) else 0
    rows.append((noun[0][0], w, o, kz, bc))
rows.sort()
with open(outp, 'w', encoding='utf-8') as f:
    for r in rows: f.write('%d\t%s\t%s\t%s\t%d\n' % r)
print(len(rows))
