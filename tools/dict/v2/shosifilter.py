# shosi_cands.tsv を絞る
import sys,re
from collections import Counter
st=Counter(); out=[]
for l in open('shosi_cands.tsv',encoding='utf-8'):
    x=l.rstrip('\n').split('\t')
    if len(x)<7: continue
    s,rd,ours,c,tot,kind,pos=x
    try: s.encode('cp932')
    except UnicodeEncodeError: st['non-jis']+=1; continue
    if re.search(r'[0-9]',ours): st['digits']+=1; continue
    if re.search(r'(著|編|訳|監修|作|画|宛|述|撰|注|校|編著|共著|他)$',s): st['author suffix']+=1; continue
    if '人名' in pos or re.search(r'固有名詞',pos) and kind=='s': st['person/proper single']+=1; continue
    a=len(rd); b=len(ours)
    if not (0.5<=a/max(b,1)<=2): st['length']+=1; continue
    st['keep '+kind]+=1; out.append(l.rstrip('\n'))
open('shosi_keep.tsv','w',encoding='utf-8').write('\n'.join(out)+'\n')
print(st,len(out))
