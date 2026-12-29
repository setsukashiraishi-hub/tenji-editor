# 読みの直しの表（js/read-fix.js）の作り方

国立国会図書館 NDLラボの「振り仮名注釈コーパス」から、`js/read-fix.js` を作るスクリプトです。
コーパスはリポジトリに入れません。下の URL からダウンロードして、作業用のフォルダで使ってください。

- 青空文庫コーパス（No Copyright）：https://github.com/ndl-lab/huriganacorpus-aozora
  データ：https://lab.ndl.go.jp/dataset/huriganacorpus/aozora_dataset.zip
- 書誌データコーパス（CC BY 4.0。現代の読みの確かめに使う）：https://github.com/ndl-lab/huriganacorpus-ndlbib
  データ：https://lab.ndl.go.jp/dataset/huriganacorpus/shosi_dataset.zip

エンジンの `tokensToKana` は、`opts.trace` に配列を渡すと語ごとの読みを記録します（`mine.js`・`ctxmine.js` が使います）。

## 手順（作業用のフォルダで。T はこのフォルダのパス）

```sh
unzip aozora_dataset.zip -d aozora
python3 -I $T/parse.py aozora/aozora_dataset corpus.jsonl               # 1文ずつの JSON Lines
python3 -I $T/split.py corpus.jsonl test20k.jsonl train.jsonl 20000      # 作品ごとに 9割を学習用、1割を確かめ用
node $T/mine.js train.jsonl mine0.json 0 2 & node $T/mine.js train.jsonl mine1.json 1 2   # 語ごとに数える（2つに分けて）
python3 -I $T/filter.py mine0.json mine1.json cand2.json                 # 候補
python3 -I $T/lists.py                                                   # 調べる語の一覧
node $T/ctxmine.js train.jsonl interest.txt ctx0.json 0 2                # 1字の漢字などの、すぐ後ろの字ごとの数
python3 -I $T/scan_ndlbib.py shosi_dataset.zip ndl_surfaces.txt ndl_counts.json   # 現代の本のタイトルでの読み
python3 -I $T/guard.py                                                   # 現代の読みと比べる
python3 -I $T/select2.py "兵馬,行っ,仰っ,被っ,分別,佐々,沿う,雲霧,高山,一途,遣っ,剣山,千種,久良,嘉吉,主税,一文字,河北,ェ,上方,関わ,ヘ,天草,取り止め,凹み,弾き出し,一期,極まり,梅園,掛け金,余ら,は種,ろう者,来る,ヶ,と腹,大刀" "細工,赤児,先生方,間髪,従弟,真闇,創口,曲角,渓川,古沼"
python3 -I $T/build_fix.py ../../js/read-fix.js                          # 表を書き出す
node $T/evalread.js test20k.jsonl out.jsonl && python3 -I $T/score.py out.jsonl   # 確かめ用の作品で読みの一致を測る
```

`select2.py` の1つめの引数は、現代の文書で読みが変わるので入れない語（分別 ブンベツ、取り止め トリヤメ、掛け金 カケキン、ろう者 ローシャ など）、
2つめは、本のタイトルの読みとは違っても入れる語です。`build_fix.py` の中にも、手で決めた一覧（入れない語の並び、
片仮名の動植物の名前、数の字を含む名前・語、1字の漢字で助詞の前でも直すもの）があります。

## 2026年12月の結果（確かめ用の172作品・2万文。表を作るのには使っていない文）

| | 文全体の読みが合う | 1字ごとの読みの誤り | 読みと分かち書きが合う |
|---|---|---|---|
| 直す前 | 56.7％ | 6.8％ | 44.6％ |
| 直した後 | 64.5％ | 5.5％ | 50.3％ |
| 辞書パックあり・直す前 | 59.5％ | 6.2％ | 46.1％ |
| 辞書パックあり・直した後 | 65.7％ | 5.3％ | 50.8％ |
