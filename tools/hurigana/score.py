# 読みの一致・分かち書きの一致を数える
import json, sys, difflib
def ed(a, b):
    sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
    return sum(max(i2 - i1, j2 - j1) for op, i1, i2, j1, j2 in sm.get_opcodes() if op != 'equal')
N = ok_read = ok_all = 0; gchars = edits = 0
tp = fp = fn = 0; n_sp = 0
for l in open(sys.argv[1], encoding='utf-8'):
    d = json.loads(l); g, o = d['gold'], d['ours']
    if not g: continue
    N += 1
    g0, o0 = g.replace(' ', ''), o.replace(' ', '')
    gchars += len(g0); edits += ed(g0, o0)
    if g0 == o0:
        ok_read += 1
        if g == o: ok_all += 1
        # 区切りの位置（字の番号）で比べる
        def bnd(s):
            b, k = set(), 0
            for ch in s:
                if ch == ' ': b.add(k)
                else: k += 1
            return b
        bg, bo = bnd(g), bnd(o); n_sp += 1
        tp += len(bg & bo); fp += len(bo - bg); fn += len(bg - bo)
P = tp / max(1, tp + fp); R = tp / max(1, tp + fn)
print(f'sentences {N}  reading exact {ok_read / N:.2%}  char error {edits / gchars:.2%}  reading+spacing exact {ok_all / N:.2%}')
print(f'spacing (on {n_sp} reading-matched): precision {P:.2%} recall {R:.2%} F1 {2 * P * R / max(1e-9, P + R):.2%}')
