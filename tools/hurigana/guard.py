# 候補の読みを、現代の本のタイトル（書誌コーパス）の読みと比べる
import json, re, sys, collections
rows = json.load(open('cand2.json', encoding='utf-8'))
ndl = json.load(open('ndl_counts.json', encoding='utf-8'))
def kata(s): return ''.join(chr(ord(c) + 0x60) if 'ぁ' <= c <= 'ゖ' else c for c in s)
V = {}
for row, v in [('アカサタナハマヤラワガザダバパァャヮ', 'a'), ('イキシチニヒミリギジヂビピィ', 'i'), ('ウクスツヌフムユルグズヅブプゥュッヴ', 'u'), ('エケセテネヘメレゲゼデベペェ', 'e'), ('オコソトノホモヨロヲゴゾドボポォョ', 'o')]:
    for c in row: V[c] = v
def loose(s):
    s = kata(s).replace('ヂ', 'ジ').replace('ヅ', 'ズ')
    out = []; pv = ''
    for c in s:
        if c == 'ー' or (c == 'ウ' and pv in ('o', 'u')) or (c == 'オ' and pv == 'o'):
            out.append(':'); continue
        out.append(c); pv = V.get(c, '')
    return ''.join(out)
K = re.compile(r'^[\u3400-\u9fff\uf900-\ufaff々〆ヶ]+$')
res = []
for r in rows:
    if not K.match(r['surf']): continue
    d = ndl.get(r['surf'] + '\t|', {})
    c = collections.Counter()
    for rd, n in d.items(): c[loose(rd)] += n
    tot = sum(c.values())
    mf, mt = c.get(loose(r['ours']), 0), c.get(loose(r['gold']), 0)
    r['m'] = [mf, mt, tot, c.most_common(3)]
    res.append(r)
json.dump(res, open('guarded.json', 'w', encoding='utf-8'), ensure_ascii=False)
veto = [r for r in res if r['m'][0] > r['m'][1] and r['m'][0] >= 3]
ok = [r for r in res if r['m'][1] >= r['m'][0] and r['m'][1] >= 3]
print('kanji-only candidates', len(res), 'veto', len(veto), 'supported', len(ok), 'nodata', len(res) - len(veto) - len(ok))
print('--- VETO (modern prefers current) ---')
for r in veto[:70]:
    print(f"{r['gc']-r['agree']:5d} {r['share']:.2f} {r['surf']} [{r['pos']}] {r['ours']}→{r['gold']}  modern from{r['m'][0]} to{r['m'][1]} /{r['m'][2]} {r['m'][3]}")
