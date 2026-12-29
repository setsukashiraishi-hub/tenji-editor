# ふりがなコーパスを読み、1文ごとに {入力文, 読み, 区切り} を JSON Lines に書く（作品ごとの id 付き）
import os, re, sys, json, glob
root = sys.argv[1]; out = sys.argv[2]
dec = lambda p: re.sub(r'#U([0-9a-f]{4})', lambda m: chr(int(m.group(1), 16)), p)
n_s = n_w = 0
with open(out, 'w', encoding='utf-8') as fo:
    for f in sorted(glob.glob(os.path.join(root, '*', '*', '*.txt'))):
        parts = dec(os.path.relpath(f, root)).split(os.sep)
        work = parts[0] + '/' + parts[1]
        n_w += 1
        cur = None
        for line in open(f, encoding='utf-8', errors='replace'):
            line = line.rstrip('\n')
            if line.startswith('行番号:'):
                if cur and cur['text']: fo.write(json.dumps(cur, ensure_ascii=False) + '\n'); n_s += 1
                cur = {'work': work, 'no': line.split('\t')[0][4:].strip(), 'text': '', 'read': '', 'segs': []}
                continue
            if cur is None: continue
            f3 = line.split('\t')
            if len(f3) >= 3 and f3[2] == '[入力文]': cur['text'] = f3[0]
            elif len(f3) >= 3 and f3[2] == '[入力 読み]': cur['read'] = f3[1]
            elif len(f3) >= 3: cur['segs'].append([f3[0], f3[1], f3[2]])
        if cur and cur['text']: fo.write(json.dumps(cur, ensure_ascii=False) + '\n'); n_s += 1
print('works', n_w, 'sentences', n_s)
