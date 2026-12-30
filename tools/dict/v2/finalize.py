# final/*.tsv.gz の頭の説明を新しい版にして、出力先に書く：python3 finalize.py 版 出力dir
import os; W=os.environ.get('TENJI_WORK','./work'); D=os.environ.get('TENJI_DATA','./data')
import gzip,sys,os
V=sys.argv[1]; O=sys.argv[2]; os.makedirs(O,exist_ok=True)
SRC='UniDic（国立国語研究所、BSD）・SudachiDict（ワークスアプリケーションズ、Apache-2.0）・mecab-ipadic-NEologd（Apache-2.0）・日本郵便 郵便番号データ'
H={
 'ja-words':('一般の語・複合語', SRC+'・国立国会図書館 NDLラボ「振り仮名注釈コーパス（書誌データコーパス）」（CC BY 4.0）',
   '今の辞書（IPA辞書）と読みが違う語だけを集め、公式の点字データ（約186万行）に出てくる読みで確かめた。本のタイトルの読み（書誌データコーパス、約1,650万件）で5回以上・9割以上が同じ読みの専門用語などを足した'),
 'ja-people':('人名', SRC+'・Wikidata（CC0）',
   '今の辞書（IPA辞書）と読みが違う語だけを集め、公式の点字データ（約186万行）に出てくる読みで確かめた。Wikidata のかな表記（姓と名のあいだは区切る）で足した'),
 'ja-places':('地名・住所', SRC+'・Wikidata（CC0）',
   '今の辞書（IPA辞書）と読みが違う語だけを集め、公式の点字データ（約186万行）に出てくる読みで確かめた。Wikidata のかな表記（寺社・駅・旧町村など）で足した'),
 'ja-names':('会社・団体・作品などの固有名詞', SRC+'・Wikidata（CC0）',
   '今の辞書（IPA辞書）と読みが違う語だけを集め、公式の点字データ（約186万行）に出てくる読みで確かめた。Wikidata のかな表記で足した'),
 'ja-literary':('小説・古い文章の読み', '国立国会図書館 NDLラボ「振り仮名注釈コーパス（青空文庫コーパス）」（No Copyright）',
   '青空文庫の作品で9割以上が同じ読みになる語のうち、2作品以上に出てきて、今の辞書の読みと違うもの。今の文書（広報・公文書など）に出てくる語は入れていない'),
}
for p,(title,src,desc) in H.items():
    rows=[l for l in gzip.open(f'{W}/packwork/final2/{p}.tsv.gz','rt',encoding='utf-8').read().split('\n') if l and not l.startswith('#')]
    head=[f'# 点訳エディタ 日本語の読みの辞書：{title}（{V} 版、{len(rows)} 語）', f'# 出典：{src}', f'# {desc}。発音の列の長音（ー）は、字ごとの読みの中のウだけ（大内 オオウチ）。列：見出し 読み 発音 品詞 ほかの読み 種類 点数']
    with gzip.open(f'{O}/{p}.tsv.gz','wt',encoding='utf-8',compresslevel=9) as g: g.write('\n'.join(head+rows)+'\n')
    print(p,len(rows))
