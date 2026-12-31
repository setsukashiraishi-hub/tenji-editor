import json, re, sys, collections, pickle
exec(open('/home/claude/work/mozc/normlib.py').read())
d = json.load(open('/home/claude/work/jmdict/jmdict.json', encoding='utf-8'))
sd = collections.defaultdict(set); sdpos = collections.defaultdict(set)
for l in open('/home/claude/work/sudachi/core.tsv', encoding='utf-8'):
    f = l.rstrip('\n').split('\t')
    if len(f) < 3 or not re.search(r'[一-鿿]', f[0]): continue
    sd[f[0]].add(norm(f[1])); sdpos[f[0]].add(f[2].split(',')[0] + ',' + f[2].split(',')[1])
mz = pickle.load(open('/home/claude/work/mozc_dl/ents.pkl', 'rb'))
done = set(l.split('\t')[0] for l in open('/home/claude/work/mozc/cand3.tsv', encoding='utf-8'))
rows = []
for l in open(sys.argv[1], encoding='utf-8'):
    w, o = l.rstrip('\n').split('\t', 1)
    if w in done or re.search(r'[0-9A-Za-z]', o): continue
    e = d[w]
    jr = [r[0] for r in e['r']]
    jn = set(norm(r) for r in jr)
    no = norm(o)
    if no in jn: continue
    s = sd.get(w, set())
    if no in s: continue
    m = set(norm(x[1]) for x in mz.get(w, []))
    if no in m: continue
    common = [r for r in jr if norm(r) in s]
    if not common: continue
    # 古い語・まれな語の印
    misc = e.get('misc', [])
    rows.append((0 if e.get('pri') else 1, w, o, kata(common[0]), ','.join(e.get('pos', [])), ','.join(misc), '|'.join(sorted(sdpos[w]))))
rows.sort()
with open(sys.argv[2], 'w', encoding='utf-8') as f:
    for r in rows: f.write('\t'.join(map(str, r)) + '\n')
print(len(rows), sum(1 for r in rows if r[0] == 0))
