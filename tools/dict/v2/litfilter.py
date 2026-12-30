# 文学の読みのパックから、今の文章（点字の手本の墨字。千葉の古文書は除く）に出てくる語を除く
import os; W=os.environ.get('TENJI_WORK','./work'); D=os.environ.get('TENJI_DATA','./data')
import gzip,sys
T=open(W+'/modern_text2.txt',encoding='utf-8').read()
src,dst=sys.argv[1:3]
lines=gzip.open(src,'rt',encoding='utf-8').read().split('\n')
out=[];drop=[]
for l in lines:
    if not l or l.startswith('#'): out.append(l) if l else None; continue
    s=l.split('\t')[0]
    if T.count(s)>0: drop.append(s); continue
    out.append(l)
gzip.open(dst,'wt',encoding='utf-8',compresslevel=9).write('\n'.join(out)+'\n')
print('kept',sum(1 for l in out if not l.startswith('#')),'dropped',len(drop),' '.join(drop[:60]))
