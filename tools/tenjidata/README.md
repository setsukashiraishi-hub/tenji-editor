# 点字データと墨字を見比べるスクリプト

だれでもダウンロードできる点字データを、このアプリの点訳と見比べて、読み・分かち書き・記号の書き方の違いを調べるスクリプトです。
点字データと墨字（PDF）はリポジトリに入れません。下のページからダウンロードして、作業用のフォルダで使ってください。
調べて分かった規則だけを `js/engine.js` に取り入れています（`test/tenjidata.test.js` がそのテスト）。

- 日本点字委員会『日本の点字』（会報）と委員会の資料：https://www.braille.jp/data/
- 日本点字図書館の公開資料（墨字 PDF と点字）：https://www.nittento.or.jp/data_download/index.html
- サクセスネットの点字図書：https://saccessnet.com/visual/bblib/
- 点訳サークル「モビール」の点字図書：http://www.katch.ne.jp/~blind/mobile/mobi/newpage2.htm

サイトに負担をかけないよう、ダウンロードは1ファイルごとに1秒ほど間をあけてください。

## 手順（作業用のフォルダで。T はこのフォルダのパス）

```sh
# 1. 墨字と点字の組を作る（日本点字委員会のフォルダ、日本点字図書館のフォルダ）
python3 -I $T/pairs.py nichiten/ nittento/ pairs.json
# 2. 組ごとに：PDF → 段落 → このアプリの点訳、BES → 本文の行、語ごとに並べて比べる（out/ に書く）
bash $T/runpairs.sh
# 3. 違いを種類（分かち書き・数字・英字・読み）ごとに多い順にまとめる
node $T/agg.js agg.json out/nihontenji4*.a.json
# 4. 点字 → 仮名 → 点字と読み戻して、同じ点字に戻る行の割合と、戻らない形を数える
node $T/roundtrip.js rt.json mobile/*.BES
```

## 小説の点字と青空文庫の墨字を見比べる

名古屋点訳ネットワーク（https://www.n-braille.net/database/ ）の点字図書のうち、青空文庫（著作権の切れた作品）に同じ作品があるものを見比べます。
点字図書は1冊ずつ「一括ダウンロード」で、墨字は青空文庫の図書カードの「テキストファイル（ルビあり）」で取ってきます。

```sh
python3 -I $T/parse_catalog.py catalog.json nbn_pages/                   # 一覧ページ（保存した HTML）から題名・著者
python3 -I $T/match.py matches.json catalog.json list_person_all_extended_utf8.csv   # 青空文庫の作品一覧と照らし合わせる
python3 -I $T/aozora2paras.py out/merosu.p.jsonl hashire_merosu.txt      # ルビ・注記を除いた段落
node $T/conv.js out/merosu.p.jsonl out/merosu.c.jsonl
node $T/brlines.js 走れメロス.bse out/merosu.b.jsonl
python3 -I $T/align.py out/merosu.c.jsonl out/merosu.b.jsonl out/merosu.a.json merosu
node $T/dumpkana.js mobile_kana.txt mobile/*.BES                         # 点字を仮名に読み戻して、書き方の数を数える
node $T/cellcount.js mobile/*.BES                                        # 点線・棒線・概数・助数詞の点字の形を数える
```

`honor.js`（人名のあとの敬称を区切るか）と `hoga.js`（「〜した方が」の読み）は、ひとつの書き方を数で確かめたときのスクリプトです。
`honor.js` は、手本の点字を仮名に読み戻した文章（`REFKANA` で指定）を使います。

## 分かったことの例（『日本の点字』と委員会の資料、約30万語）

- 人名のあとの敬称は区切る：姓名のあと 区切り 420・続け 2
- 名詞＋ない：モンダイ ナイ 15：0、マチガイ ナイ 8：0（シカタナイ は続ける 3：1）
- 〜テモ ヨイ 104：0、イウマデモ ナク 33：0、カイチョー ホカ 351：1、二重 2ジュー 80：1
- 一番 イチバン 74：1バン 13、一文 1ブン 30：0、一度 1ド 71：イチド 20
- 手本の点字と同じになる語の割合：67.0％ → 69.5％

## 分かったことの例（小説の点字：名古屋点訳ネットワーク7作品 約19万語、モビール 約157万行）

- 点線は前後を1マスあける（前をあける 41,929・続ける 20）、3マス（3マス 44,221・4〜5マス 359）
- 棒線のあとも1マスあける（32,190：1,151）
- 漢数字の概数は数符を書き直す（二三日 ⠼⠃⠼⠉ 1,660）、漢数字のあとの助数詞も 1ポン・30プン（1ホン・30フン は 0）
- キガ ツク（1,315：3）、ヤクニ タツ（303：0）、ジャ ナイ（10,109：75）、ソンナ フー（325：5）、トンデモナイ（534：13）、ソノウチニ（189：12）
- 小説の7作品で、手本の点字と同じになる語の割合：84.6％ → 85.7％
