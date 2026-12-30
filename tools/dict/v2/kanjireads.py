# 振り仮名コーパス（学習用）の1字の漢字の区切りから、字ごとの読みを集める（3回以上）
import os; W=os.environ.get('TENJI_WORK','./work'); D=os.environ.get('TENJI_DATA','./data')
import sys,json,re
KAN=re.compile(r'^[一-鿿々〆ヶ㐀-䶿]$')
kata=lambda s: ''.join(chr(ord(c)+0x60) if 'ぁ'<=c<='ゖ' else c for c in s)
cnt={}
with open(W+'/hc/train.jsonl',encoding='utf-8') as f:
    for line in f:
        try: d=json.loads(line)
        except Exception: continue
        for s,r,t in d.get('segs') or []:
            if t=='漢字' and KAN.match(s or ''):
                k=kata(r.replace(' ',''))
                c=cnt.setdefault(s,{}); c[k]=c.get(k,0)+1
out={s:[k for k,v in c.items() if v>=3 and re.fullmatch(r'[ァ-ヺー]+',k)] for s,c in cnt.items()}
json.dump(out,open('kanjireads.json','w',encoding='utf-8'),ensure_ascii=False)
print(len(out),file=sys.stderr)
