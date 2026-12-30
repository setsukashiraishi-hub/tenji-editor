# Unicode Unihan（Unihan_Readings.txt）の kJapaneseOn・kJapaneseKun（ローマ字）をカタカナにして、字ごとの読みの表にする
# 発音の列の長音を直す fixpron.js で、見出しを字の読みに分けるのに使う。出力：$TENJI_WORK/packwork/unihan_reads.json
import zipfile,json,os
W=os.environ.get('TENJI_WORK','./work'); D=os.environ.get('TENJI_DATA','./data')
z=zipfile.ZipFile(D+'/unihan/Unihan.zip')
name=[n for n in z.namelist() if 'Readings' in n][0]
T=[('kya','キャ'),('kyu','キュ'),('kyo','キョ'),('sha','シャ'),('shu','シュ'),('sho','ショ'),('cha','チャ'),('chu','チュ'),('cho','チョ'),('nya','ニャ'),('nyu','ニュ'),('nyo','ニョ'),('hya','ヒャ'),('hyu','ヒュ'),('hyo','ヒョ'),('mya','ミャ'),('myu','ミュ'),('myo','ミョ'),('rya','リャ'),('ryu','リュ'),('ryo','リョ'),('gya','ギャ'),('gyu','ギュ'),('gyo','ギョ'),('ja','ジャ'),('ju','ジュ'),('jo','ジョ'),('bya','ビャ'),('byu','ビュ'),('byo','ビョ'),('pya','ピャ'),('pyu','ピュ'),('pyo','ピョ'),('shi','シ'),('chi','チ'),('tsu','ツ'),('fu','フ'),('ji','ジ'),
 ('ka','カ'),('ki','キ'),('ku','ク'),('ke','ケ'),('ko','コ'),('sa','サ'),('su','ス'),('se','セ'),('so','ソ'),('ta','タ'),('te','テ'),('to','ト'),('na','ナ'),('ni','ニ'),('nu','ヌ'),('ne','ネ'),('no','ノ'),('ha','ハ'),('hi','ヒ'),('he','ヘ'),('ho','ホ'),('ma','マ'),('mi','ミ'),('mu','ム'),('me','メ'),('mo','モ'),('ya','ヤ'),('yu','ユ'),('yo','ヨ'),('ra','ラ'),('ri','リ'),('ru','ル'),('re','レ'),('ro','ロ'),('wa','ワ'),('wo','ヲ'),('ga','ガ'),('gi','ギ'),('gu','グ'),('ge','ゲ'),('go','ゴ'),('za','ザ'),('zu','ズ'),('ze','ゼ'),('zo','ゾ'),('da','ダ'),('de','デ'),('do','ド'),('ba','バ'),('bi','ビ'),('bu','ブ'),('be','ベ'),('bo','ボ'),('pa','パ'),('pi','ピ'),('pu','プ'),('pe','ペ'),('po','ポ'),('a','ア'),('i','イ'),('u','ウ'),('e','エ'),('o','オ'),('n','ン')]
def r2k(r):
    r=r.lower(); o=''; i=0
    while i<len(r):
        if i+1<len(r) and r[i]==r[i+1] and r[i] not in 'aeioun': o+='ッ'; i+=1; continue
        for a,b in T:
            if r.startswith(a,i): o+=b; i+=len(a); break
        else: return None
    return o
out={}
for raw in z.open(name):
    l=raw.decode('utf-8')
    if l.startswith('#') or not l.strip(): continue
    cp,field,val=l.rstrip('\n').split('\t')
    if field not in ('kJapaneseOn','kJapaneseKun'): continue
    ch=chr(int(cp[2:],16))
    for v in val.split():
        k=r2k(v.split('-')[0])
        if k: out.setdefault(ch,set()).add(k)
json.dump({k:sorted(v) for k,v in out.items()},open(W+'/packwork/unihan_reads.json','w'),ensure_ascii=False)
print(len(out))
