# 数え結果（mine0/1.json）から「読みの直し」の候補を選ぶ
# 使い方: python3 -I filter.py mine0.json mine1.json cand2.json
# キー: 表記 \t 品詞 \t 品詞細分類1（MULTIのときは語の並び） \t エンジンの読み \t 文脈（A=単独/C=熟語の中、R=エンジンの規則、N=数のそば）
import json, sys, re, collections
files = sys.argv[1:-1]; out = sys.argv[-1]
agg = {}
for f in files:
    for k, n, agree, works, golds, sample in json.load(open(f, encoding='utf-8')):
        a = agg.get(k)
        if not a: agg[k] = a = [0, 0, 0, collections.Counter(), '']
        a[0] += n; a[1] += agree; a[2] = max(a[2], works)
        if golds: a[3].update(golds)
        if sample and not a[4]: a[4] = sample
base = collections.defaultdict(dict)
for k, v in agg.items():
    surf, pos, p1, ours, ctx = k.split('\t')
    base[(surf, pos, p1, ours)][ctx] = v
KANJI = re.compile(r'[\u3400-\u9fff\uf900-\ufaff々〆ヶ]')
KATA = re.compile(r'^[ァ-ヺー]+$')
rows = []
for (surf, pos, p1, ours), cs in base.items():
    kata_word = bool(KATA.match(surf))
    if not KANJI.search(surf) and not kata_word: continue
    # 数のそば（N）は数の書き方の違いなので使わない
    cls = {c: v for c, v in cs.items() if 'N' not in c}
    if not cls: continue
    golds = collections.Counter(); n = agree = works = 0; sample = ''
    for c, (cn, ca, cw, cg, cs_) in cls.items():
        n += cn; agree += ca; works = max(works, cw); golds.update(cg); golds[ours] += ca
        if cs_ and not sample: sample = cs_
    if n < 5: continue
    g, gc = golds.most_common(1)[0]
    if g == ours or not KATA.match(g): continue
    share = gc / n
    multi = pos == 'MULTI'
    if works < (2 if multi else 3) or share < 0.85: continue
    per = {}
    for c, (cn, ca, cw, cg, cs_) in cls.items():
        cgc = cg.get(g, 0)
        per[c] = {'n': cn, 'agree': ca, 'gc': cgc, 'share': round(cgc / cn, 3), 'works': cw}
    rows.append({'surf': surf, 'pos': pos, 'p1': p1, 'ours': ours, 'gold': g, 'n': n, 'agree': agree, 'gc': gc,
                 'share': round(share, 3), 'works': works, 'per': per, 'kata': kata_word, 'others': golds.most_common(4), 'sample': sample})
rows.sort(key=lambda r: -(r['gc'] - r['agree']))
json.dump(rows, open(out, 'w', encoding='utf-8'), ensure_ascii=False)
print('bases', len(base), 'candidates', len(rows), 'gain', sum(r['gc'] - r['agree'] for r in rows))
