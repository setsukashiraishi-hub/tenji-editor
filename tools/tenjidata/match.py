# 名古屋点訳ネットワークの一覧と青空文庫の作品一覧を、著者と題名で照らし合わせる
import csv, json, re, sys
norm = lambda s: re.sub(r'[\s　・、。「」『』（）()〈〉《》【】!！?？]', '', s or '').replace('竜', '龍').replace('鷗', '鴎')
cat = json.load(open(sys.argv[2], encoding='utf-8'))
works = []
with open(sys.argv[3], encoding='utf-8-sig') as f:
    for r in csv.DictReader(f):
        if r['作品著作権フラグ'] != 'なし' or r['役割フラグ'] != '著者': continue
        works.append(r)
by_author = {}
for r in works:
    by_author.setdefault(norm(r['姓'] + r['名']), []).append(r)
out = []
for c in cat:
    a = norm(c['author'])
    for A, ws in by_author.items():
        if len(A) < 2 or A not in a: continue
        ct = norm(re.sub(r'（.*?）|\(.*?\)', '', c['title']))
        for w in ws:
            wt = norm(w['作品名'])
            if wt and (wt == ct or (len(wt) >= 3 and wt in ct) or (len(ct) >= 3 and ct in wt)):
                out.append({'nbn': c['id'], 'nbn_title': c['title'], 'author': A, 'aozora_title': w['作品名'], 'kana': w['文字遣い種別'], 'text': w['テキストファイルURL'], 'card': w['図書カードURL']})
seen = set(); res = []
for o in out:
    k = (o['nbn'], o['aozora_title'])
    if k in seen: continue
    seen.add(k); res.append(o)
json.dump(res, open(sys.argv[1], 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
for o in res: print(o['nbn'], o['nbn_title'], '|', o['author'], o['aozora_title'], o['kana'], o['text'])
