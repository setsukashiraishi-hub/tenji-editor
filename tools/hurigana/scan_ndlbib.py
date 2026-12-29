# 書誌データコーパス（現代の本のタイトル）で、気になる漢字の語がどう読まれているかを数える
# 使い方: python3 -I scan_ndlbib.py shosi_dataset.zip surfaces.txt out.json
# 数えるもの: (表記, 直後のひらがな1字 か '|'（語の切れ目）) → 読み（ひらがな）の数
import sys, zipfile, io, json, collections
zp, sf, outp = sys.argv[1:4]
want = set(x for x in open(sf, encoding='utf-8').read().split('\n') if x)
z = zipfile.ZipFile(zp)
cnt = collections.defaultdict(collections.Counter)
names = sorted(n for n in z.namelist() if n.endswith('.txt'))
for k, name in enumerate(names):
    with z.open(name) as f:
        pend = None  # (表記, 読み)
        for line in io.TextIOWrapper(f, encoding='utf-8', errors='replace'):
            tab = line.find('\t')
            s = line[:tab]
            if pend is not None:
                # 直後の行：ひらがなが続けば送り仮名、それ以外は語の切れ目
                parts = line.rstrip('\n').split('\t')
                if len(parts) >= 3 and parts[2] == 'ひらがな' and parts[0]:
                    cnt[pend[0] + '\t' + parts[0][0]][pend[1]] += 1
                else:
                    cnt[pend[0] + '\t|'][pend[1]] += 1
                pend = None
            if s in want:
                parts = line.rstrip('\n').split('\t')
                if len(parts) >= 3 and parts[2] == '漢字':
                    pend = (s, parts[1])
        if pend is not None:
            cnt[pend[0] + '\t|'][pend[1]] += 1
    if k % 20 == 0: print(k, name, len(cnt), file=sys.stderr, flush=True)
json.dump({k: dict(v) for k, v in cnt.items()}, open(outp, 'w', encoding='utf-8'), ensure_ascii=False)
print('done', len(cnt), file=sys.stderr)
