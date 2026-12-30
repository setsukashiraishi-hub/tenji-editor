# furiwords2.py と同じ数え方で、作品の半分（A/B）ごとの回数と、出てくる作品の数も数える
import os; W=os.environ.get('TENJI_WORK','./work'); D=os.environ.get('TENJI_DATA','./data')
import sys,json,re,zlib
KAN=re.compile(r'[一-鿿々〆ヶ㐀-䶿]')
PART=re.compile(r'^(の|を|が|に|へ|と|は|も|で|や|から|まで|より|など|だ|です|でした|だった|である|として|にて|って|さん|様|さま|君|殿)$')
kata=lambda s: ''.join(chr(ord(c)+0x60) if 'ぁ'<=c<='ゖ' else c for c in s)
half=lambda w: zlib.crc32(w.encode('utf-8'))%2
cnt={}
with open(W+'/hc/train.jsonl',encoding='utf-8') as f:
    for line in f:
        try: d=json.loads(line)
        except Exception: continue
        w=d.get('work') or ''; h=half(w)
        segs=d.get('segs') or []
        L=len(segs)
        for i,(s,r,t) in enumerate(segs):
            if t!='漢字' or not (2<=len(s)<=8): continue
            pv=segs[i-1][0][-1:] if i>0 and segs[i-1][0] else ''
            if pv and KAN.match(pv): continue
            if i+1<L:
                ns,nr,nt=segs[i+1]
                if nt=='漢字' or (ns and KAN.match(ns[:1])): continue
                if not (nt in ('分かち書き','記号') or PART.match(ns or '')): continue
            k=kata(r.replace(' ',''))
            c=cnt.setdefault(s,{}).setdefault(k,[0,0,set(),set()])
            c[h]+=1; c[2+h].add(w)
out={s:{k:[v[0],v[1],len(v[2]),len(v[3])] for k,v in c.items()} for s,c in cnt.items() if sum(v[0]+v[1] for v in c.values())>=3}
json.dump(out,open('furiwords3.json','w',encoding='utf-8'),ensure_ascii=False)
print('done',len(cnt),len(out),file=sys.stderr)
