# 名古屋点訳ネットワークの一覧ページ（保存した HTML）から、番号・題名・著者・分類・点訳者を取り出す
import re, json, glob, html, sys
rows = {}
for f in glob.glob(sys.argv[2] + '/p*.html'):
    t = open(f, 'rb').read().decode('utf-8', 'replace')
    for tr in re.findall(r'<tr>(.*?)</tr>', t, re.S):
        m = re.search(r'name="id" value="(\d+)"', tr)
        if not m: continue
        tds = re.findall(r'<td[^>]*>(.*?)</td>', tr, re.S)
        if len(tds) < 5: continue
        clean = lambda s: html.unescape(re.sub(r'<!--.*?-->|<[^>]+>', '', s, flags=re.S)).strip()
        kana = re.findall(r'<!--<div[^>]*>(.*?)<br>', tr)
        rows[int(m.group(1))] = {'id': int(m.group(1)), 'title': clean(tds[1]), 'author': clean(tds[2]), 'cat': clean(tds[3]), 'group': clean(tds[4]), 'kana': kana}
json.dump(sorted(rows.values(), key=lambda r: r['id']), open(sys.argv[1], 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print(len(rows))
