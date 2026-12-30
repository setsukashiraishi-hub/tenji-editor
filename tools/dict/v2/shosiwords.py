# NDL「振り仮名注釈コーパス（書誌データコーパス）」（CC BY 4.0）：本のタイトルの、前後が区切り・記号の漢字だけの語の読みを数える
# 同じタイトルが続くもの（巻・版ちがい）は1回にする
import os; W=os.environ.get('TENJI_WORK','./work'); D=os.environ.get('TENJI_DATA','./data')
import zipfile,sys,json,re
KAN=re.compile(r'^[一-鿿々〆ヶ㐀-䶿]{2,10}$')
kata=lambda s: ''.join(chr(ord(c)+0x60) if 'ぁ'<=c<='ゖ' else c for c in s)
z=zipfile.ZipFile(D+'/shosi_dl/shosi_dataset.zip')
cnt={}; ntitle=0; prev=None
def flush(segs):
    L=len(segs)
    for i,(s,r,t) in enumerate(segs):
        if t!='漢字' or not KAN.match(s): continue
        if i>0 and segs[i-1][2] not in ('分かち書き','記号'): continue
        if i+1<L and segs[i+1][2] not in ('分かち書き','記号'): continue
        k=s+'\t'+kata(r.replace(' ',''))
        cnt[k]=cnt.get(k,0)+1
for name in sorted(z.namelist()):
    if not name.endswith('.txt'): continue
    title=None; segs=[]; skip=False
    for raw in z.open(name):
        l=raw.decode('utf-8','replace').rstrip('\r\n')
        if l.startswith('行番号:'):
            if title is not None and not skip: flush(segs)
            title=None; segs=[]; skip=False; continue
        p=l.split('\t')
        if len(p)>=3 and p[2]=='[入力文]':
            title=p[0]; ntitle+=1
            skip = (title==prev); prev=title; continue
        if len(p)>=3 and p[2]=='[入力 読み]': continue
        if len(p)>=3: segs.append((p[0],p[1],p[2]))
    if title is not None and not skip: flush(segs)
    print(name, ntitle, len(cnt), file=sys.stderr, flush=True)
out={k:v for k,v in cnt.items() if v>=2}
with open(W+'/shosi/shosi_pairs.tsv','w',encoding='utf-8') as o:
    for k,v in out.items(): o.write(k+'\t'+str(v)+'\n')
print('titles',ntitle,'pairs',len(cnt),'kept',len(out),file=sys.stderr)
