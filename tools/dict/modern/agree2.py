import pickle, re, sys, collections
exec(open('/home/claude/work/mozc/normlib.py').read())
ents = pickle.load(open('/home/claude/work/mozc_dl/ents.pkl', 'rb'))
sd = collections.defaultdict(set)
for l in open('/home/claude/work/sudachi/core.tsv', encoding='utf-8'):
    f = l.rstrip('\n').split('\t')
    if len(f) < 3: continue
    w, r = f[0], f[1]
    if not re.search(r'[一-鿿]', w): continue
    sd[w].add(norm(r))
inp, outp = sys.argv[1], sys.argv[2]
rows = []
for l in open(inp, encoding='utf-8'):
    w, o = l.rstrip('\n').split('\t', 1)
    if re.search(r'[0-9A-Za-z]', o): continue
    lst = sorted(ents[w])
    allr = set(norm(x[1]) for x in lst)
    no = norm(o)
    if no in allr: continue
    s = sd.get(w, set())
    if no in s: continue
    agree = [x for x in lst if norm(x[1]) in s]
    if not agree: continue
    mz = agree[0][1]
    rows.append((agree[0][0], w, o, kata(mz), agree[0][2].split(',')[0]))
rows.sort()
with open(outp, 'w', encoding='utf-8') as f:
    for r in rows: f.write('%d\t%s\t%s\t%s\t%s\n' % r)
print(len(rows))
