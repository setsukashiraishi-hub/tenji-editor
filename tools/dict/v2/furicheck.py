# 辞書パックの見出しが、振り仮名コーパス（学習用の部分 train.jsonl）でどう読まれているかを数える
import os; W=os.environ.get('TENJI_WORK','./work'); D=os.environ.get('TENJI_DATA','./data')
import sys, json, gzip, collections, re
P=W+'/packs/'
packs=['ja-words','ja-places','ja-people','ja-names']
want={}
for p in packs:
    with gzip.open(P+p+'.tsv.gz','rt',encoding='utf-8') as f:
        for l in f:
            if l.startswith('#'): continue
            x=l.rstrip('\n').split('\t')
            want.setdefault(x[0],[]).append((p,x[1],x[2] if len(x)>2 else ''))
maxlen=max(len(k) for k in want)
print('entries',len(want),'maxlen',maxlen,file=sys.stderr)
kata=lambda s: ''.join(chr(ord(c)+0x60) if 'ぁ'<=c<='ゖ' else c for c in s)
cnt=collections.defaultdict(collections.Counter)
KAN=re.compile(r'[一-鿿々〆ヶ㐀-䶿]')
n=0
with open(W+'/hc/train.jsonl',encoding='utf-8') as f:
    for line in f:
        n+=1
        if n%200000==0: print(n,file=sys.stderr)
        try: d=json.loads(line)
        except Exception: continue
        segs=d.get('segs') or []
        L=len(segs)
        for i in range(L):
            s0=segs[i][0]
            if not s0 or not KAN.search(s0): continue
            surf=''; rd=''
            for j in range(i,min(L,i+8)):
                surf+=segs[j][0]; rd+=segs[j][1]
                if len(surf)>maxlen: break
                if segs[j][2]=='記号': break
                if surf in want:
                    # 前後が同じ語の続きでないこと（前の字・後ろの字が漢字なら、より長い語の一部）
                    prev=segs[i-1][0][-1:] if i>0 and segs[i-1][0] else ''
                    nxt=segs[j+1][0][:1] if j+1<L and segs[j+1][0] else ''
                    if KAN.match(prev or 'a') or KAN.match(nxt or 'a'): continue
                    cnt[surf][kata(rd.replace(' ',''))]+=1
out={k:dict(v) for k,v in cnt.items()}
json.dump(out,open(W+'/packwork/furicount.json','w',encoding='utf-8'),ensure_ascii=False)
print('done',n,len(out),file=sys.stderr)
