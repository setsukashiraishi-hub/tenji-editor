# 読みの直しの表を作る（候補 cand2.json ＋ 現代の読みでの見張り guarded.json）
# 出力: fix_single.tsv（表記 品詞 細分類 エンジンの読み 直す読み 文脈）、fix_multi.tsv（語の並び 直す読み 文脈）、review.txt
import json, re, collections, sys
rows = json.load(open('cand2.json', encoding='utf-8'))
guard = {(r['surf'], r['pos'], r['p1'], r['ours']): r['m'] for r in json.load(open('guarded.json', encoding='utf-8'))}
KANJI = r'\u3400-\u9fff\uf900-\ufaff々〆ヶ'
ALLK = re.compile('^[' + KANJI + ']+$')
OKURI = re.compile('^[' + KANJI + ']+[ぁ-ゖ]+$')
# 手で決めたもの
DENY = set(sys.argv[1].split(',')) if len(sys.argv) > 1 and sys.argv[1] else set()     # 表記で除く
ALLOW = set(sys.argv[2].split(',')) if len(sys.argv) > 2 and sys.argv[2] else set()    # 見張りの反対を無視して入れる
single, multi, review = [], [], []
for r in rows:
    surf, pos, ours, g = r['surf'], r['pos'], r['ours'], r['gold']
    if surf in DENY: continue
    is_multi = pos == 'MULTI'
    one_kanji = bool(ALLK.match(surf)) and len(surf) == 1 and not is_multi
    if one_kanji: continue  # 1字の漢字は前後を見て別に決める
    m = guard.get((surf, pos, r['p1'], ours))
    vetoed = bool(m and m[0] > m[1] and m[0] >= 3)
    if vetoed and surf not in ALLOW:
        review.append(('VETO', r)); continue
    # 文脈ごと：数が十分で、強く決まっているところだけ
    cls = []
    for c, v in r['per'].items():
        if is_multi: c = c.replace('R', '')
        if (v['n'] >= 2 and v['share'] >= 0.8) or (v['n'] == 1 and v['gc'] == 1):
            if 'R' in c and not (v['n'] >= 10 and v['share'] >= 0.95): continue
            if c not in cls: cls.append(c)
    if not cls: continue
    gain = sum(v['gc'] - v['agree'] for c, v in r['per'].items() if (c.replace('R', '') if is_multi else c) in cls)
    if is_multi:
        multi.append((r['p1'], g, ','.join(sorted(cls)), gain, r))
    else:
        single.append((surf, pos, r['p1'], ours, g, ','.join(sorted(cls)), gain, r))
# 同じ語の並びが複数の読みで出たら、得の多いほうだけ
mm = {}
for p, g, c, gain, r in multi:
    if p not in mm or mm[p][3] < gain: mm[p] = (p, g, c, gain, r)
multi = sorted(mm.values(), key=lambda x: -x[3])
single.sort(key=lambda x: -x[6])
with open('fix_single.tsv', 'w', encoding='utf-8') as f:
    for s in single: f.write('\t'.join(s[:6]) + '\t' + str(s[6]) + '\t' + str(s[7]['n']) + '\t' + str(s[7]['works']) + '\t' + s[7]['sample'][:40] + '\n')
with open('fix_multi.tsv', 'w', encoding='utf-8') as f:
    for p, g, c, gain, r in multi: f.write('\t'.join([p, g, c, str(gain), str(r['n']), str(r['works']), r['ours'], r['sample'][:40]]) + '\n')
print('single', len(single), 'gain', sum(s[6] for s in single), '| multi', len(multi), 'gain', sum(m[3] for m in multi), '| vetoed', len(review))
