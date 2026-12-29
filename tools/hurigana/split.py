# 作品ごとに学習用（9割）と確かめ用（1割）に分け、確かめ用から文を抜き出す
import json, hashlib, sys, random
src, out_test, out_train, n_test = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
is_test = lambda w: int(hashlib.md5(w.encode()).hexdigest(), 16) % 10 == 0
test, nt, ntr = [], 0, 0
with open(out_train, 'w', encoding='utf-8') as ftr:
    for l in open(src, encoding='utf-8'):
        d = json.loads(l)
        if is_test(d['work']): test.append({'work': d['work'], 'text': d['text'], 'read': d['read']}); nt += 1
        else: ftr.write(json.dumps({'work': d['work'], 'text': d['text'], 'read': d['read'], 'segs': d['segs']}, ensure_ascii=False) + '\n'); ntr += 1
random.seed(1); random.shuffle(test)
with open(out_test, 'w', encoding='utf-8') as f:
    for d in test[:n_test]: f.write(json.dumps(d, ensure_ascii=False) + '\n')
print('test sentences', nt, 'train', ntr, 'sampled', min(n_test, nt), 'test works', len({d['work'] for d in test}))
