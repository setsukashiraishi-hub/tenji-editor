# 郵便番号データから市区町村の名前と読みを取り出す（郡は分ける）
import csv, re, sys, collections
rows = set()
for r in csv.reader(open('/tmp/jp/utf_ken_all.csv', encoding='utf-8')):
    pref, cityk, city = r[3], r[4], r[7]
    rows.add((r[6], city, cityk))
out = collections.OrderedDict()
for pref, city, kana in sorted(rows):
    # 郡＋町村
    m = re.match(r'^(.+?郡)(.+)$', city)
    if m and kana.count('グン') == 1:
        gun, town = m.group(1), m.group(2)
        gk, tk = kana.split('グン')
        out.setdefault(gun, (gk + 'グン', pref)); out.setdefault(town, (tk, pref))
        continue
    # 政令市＋区
    m = re.match(r'^(.+?市)(.+区)$', city)
    if m:
        continue
    out.setdefault(city, (kana, pref))
with open(sys.argv[1], 'w', encoding='utf-8') as o:
    for k, (v, p) in out.items(): o.write('%s\t%s\t%s\n' % (k, v, p))
print(len(out))
