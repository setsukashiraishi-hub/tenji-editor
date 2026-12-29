# このアプリの点訳（conv.js の出力）と、本物の点字（brlines.js の出力）を語ごとに並べて比べる
# 使い方: python3 -I align.py conv.jsonl br.jsonl out.json [名前]
import sys, json, difflib, collections, re
cp, bp, outp = sys.argv[1:4]; name = sys.argv[4] if len(sys.argv) > 4 else cp
ours, owhere = [], []
for k, l in enumerate(open(cp, encoding='utf-8')):
    if not l.strip(): continue
    d = json.loads(l)
    for w in re.split('⠀+', d['cells']):
        if w: ours.append(w); owhere.append(k)
texts = [json.loads(l)['text'] for l in open(cp, encoding='utf-8') if l.strip()]
ref = []
for l in open(bp, encoding='utf-8'):
    if not l.strip(): continue
    d = json.loads(l)
    ref += [w for w in re.split('⠀+', d['cells']) if w]
sm = difflib.SequenceMatcher(None, ours, ref, autojunk=False)
ops = sm.get_opcodes()
eq = sum(i2 - i1 for t, i1, i2, j1, j2 in ops if t == 'equal')
diffs = []
for n, (t, i1, i2, j1, j2) in enumerate(ops):
    if t != 'replace': continue
    if i2 - i1 > 6 or j2 - j1 > 6: continue
    # 前後が一致しているところだけ（ずれた所は使わない）
    if not (n > 0 and ops[n - 1][0] == 'equal' and ops[n - 1][2] - ops[n - 1][1] >= 2 and n + 1 < len(ops) and ops[n + 1][0] == 'equal' and ops[n + 1][2] - ops[n + 1][1] >= 2): continue
    a, b = ours[i1:i2], ref[j1:j2]
    diffs.append({'a': ' '.join(a), 'b': ' '.join(b), 'text': texts[owhere[i1]][:120]})
json.dump({'name': name, 'ours': len(ours), 'ref': len(ref), 'equal': eq, 'diffs': diffs}, open(outp, 'w', encoding='utf-8'), ensure_ascii=False)
print(f'{name}: ours {len(ours)} ref {len(ref)} equal {eq} ({eq / max(1, len(ref)):.1%} of ref)  small diffs {len(diffs)}', file=sys.stderr)
