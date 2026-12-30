# Wikidata の TSV（SPARQL の結果）を 項目・見出し・かな・分類 の表にする
import os; W=os.environ.get('TENJI_WORK','./work'); D=os.environ.get('TENJI_DATA','./data')
import glob,re,sys,json
from collections import Counter
def lit(x):
    m=re.match(r'^"(.*)"(@[a-z-]+)?$',x)
    if not m: return x
    return m.group(1).encode('utf-8').decode('unicode_escape').encode('latin-1').decode('utf-8') if '\\u' in m.group(1) else m.group(1).replace('\\"','"').replace('\\\\','\\')
rows=[]; C=Counter()
for f in sorted(glob.glob(D+'/wikidata/part/*.tsv')):
    for i,l in enumerate(open(f,encoding='utf-8')):
        if i==0: continue
        p=l.rstrip('\n').split('\t')
        if len(p)<4: continue
        q=p[0].rsplit('/',1)[-1].rstrip('>')
        lab=lit(p[1]); k=lit(p[2]); cls=lit(p[3])
        rows.append((q,lab,k,cls))
        for c in cls.split('|'):
            if c: C[c]+=1
with open('wd_kana.tsv','w',encoding='utf-8') as o:
    for r in rows: o.write('\t'.join(r)+'\n')
json.dump(C.most_common(400),open('classes.json','w'),ensure_ascii=False)
print(len(rows),len(C))
