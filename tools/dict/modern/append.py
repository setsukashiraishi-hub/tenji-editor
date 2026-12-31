# 語の表（js/word-modern.js）に語を足す：python3 append.py 足す語.tsv [js/word-modern.js]
# 足す語.tsv は 表記<TAB>点字の読み[<TAB>v|a]。表にもうある表記は足さない。
import json, re, sys

src = sys.argv[1]
path = sys.argv[2] if len(sys.argv) > 2 else 'js/word-modern.js'
text = open(path, encoding='utf-8').read()
m = re.search(r'const D = ("(?:[^"\\]|\\.)*");', text)
data = json.loads(m.group(1))
have = set(l.split('\t')[0] for l in data.split('\n'))
add = []
for l in open(src, encoding='utf-8'):
    f = l.rstrip('\n').split('\t')
    if len(f) < 2 or not f[0] or f[0] in have:
        continue
    have.add(f[0])
    add.append('\t'.join(f[:3]))
if add:
    data = data + '\n' + '\n'.join(add)
    text = text[:m.start(1)] + json.dumps(data, ensure_ascii=False) + text[m.end(1):]
    open(path, 'w', encoding='utf-8').write(text)
print('added', len(add))
