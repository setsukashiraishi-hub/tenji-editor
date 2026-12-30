# 辞書パックを振り仮名コーパス（学習用）で確かめて直す（2版）：
#  1) 1字の見出し（人名以外）を除く  2) 漢数字＋助数詞の形の人名・地名を除く
#  3) コーパスに3回以上出てきて、パックの読みが一度も使われていない見出しを除く。ただし
#     点字データで確かめた見出し（点数10以上）と、書誌データコーパス（今の本のタイトル）にパックの読みが2回以上あるものは残す。
#     人名・地名などは、コーパスに5回以上出てくる（ふつうの語として使われている）ときだけ除く（直さない：明澄 アスム をコーパスの メイチョウ にしない）
import os; W=os.environ.get('TENJI_WORK','./work'); D=os.environ.get('TENJI_DATA','./data')
import json,gzip,re,collections,sys,os
cnt=json.load(open('furicount.json',encoding='utf-8'))
P=W+'/packs/'; O=sys.argv[1] if len(sys.argv)>1 else W+'/packwork/new2/'
os.makedirs(O,exist_ok=True)
def N(s):
    s=re.sub(r'([オコゴソゾトドノホボポモヨロヲョォウクグスズツヅヌフブプムユルュゥヴ])ウ',r'\1ー',s)
    s=re.sub(r'([オコゴソゾトドノホボポモヨロヲョォ])オ',r'\1ー',s)
    return s.replace('ヅ','ズ').replace('ヂ','ジ')
shosi=collections.defaultdict(dict)
for l in open(W+'/shosi/shosi_pairs.tsv',encoding='utf-8'):
    s,r,c=l.rstrip('\n').split('\t'); shosi[s][N(r)]=shosi[s].get(N(r),0)+int(c)
NUMCTR=re.compile(r'^[一二三四五六七八九十百千万〇]+[年月日時分秒歩軒名人回度件個本枚番号階丁里円頭羽匹台杯巻冊章節]$')
st=collections.Counter()
for p in ['ja-words','ja-places','ja-people','ja-names']:
    out=[]
    with gzip.open(P+p+'.tsv.gz','rt',encoding='utf-8') as f:
        for l in f:
            if l.startswith('#'): out.append(l.rstrip('\n')); continue
            x=l.rstrip('\n').split('\t')
            surf=x[0]; pos=x[3] if len(x)>3 else 'N'; score=int(x[6]) if len(x)>6 and x[6].isdigit() else 0
            if len(surf)==1 and pos!='P': st[p+' drop1']+=1; continue
            if NUMCTR.match(surf) and pos in 'PLOG': st[p+' dropnum']+=1; continue
            rc=cnt.get(surf)
            if rc and score<10:
                tot=sum(rc.values()); rd=N(x[1]); pr=N(x[2]) if len(x)>2 and x[2] else rd
                hit=sum(v for k,v in rc.items() if N(k) in (rd,pr))
                if tot>=3 and hit==0:
                    if shosi.get(surf,{}).get(rd,0)>=2 or shosi.get(surf,{}).get(pr,0)>=2: st[p+' kept by shosi']+=1
                    elif pos=='N' or tot>=5: st[p+' dropbad']+=1; continue
            out.append('\t'.join(x))
    with gzip.open(O+p+'.tsv.gz','wt',encoding='utf-8',compresslevel=9) as g: g.write('\n'.join(out)+'\n')
print(st)
