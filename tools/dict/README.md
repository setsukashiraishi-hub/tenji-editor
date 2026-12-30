# 辞書・言語パックの作り方

できあがったパックは `dict-packs` ブランチの `packs/` に置きます（公開するときに GitHub Pages の `packs/` に入ります）。
作業用のフォルダ（環境変数 `TENJI_WORK`、なければ `./work/`）に大きな辞書をダウンロードして使います。辞書や点字データそのものは、このリポジトリには入れません。

## 日本語の読みの辞書

1. 大きな辞書をダウンロードして `work/bigdict/` に置く
   - UniDic cwj（国立国語研究所 https://clrd.ninjal.ac.jp/unidic/ ）：`node mecabdump.js sys.dic unidic_entries.tsv`（MeCab のシステム辞書から見出しと素性を取り出す）
   - SudachiDict の raw 辞書（small・core・notcore の CSV）
   - mecab-ipadic-NEologd の seed
   - 日本郵便 郵便番号データ（utf_ken_all.zip・jigyosyo.zip）
2. `python3 extract.py`：漢字を含む語と読みを共通の形（cands.tsv）にする。`sort` して cands.sorted.tsv も作る
3. `node compare.js`：kuromoji（エディタの IPA 辞書）の読みと比べ、どの大きな辞書の読みとも合わない語だけを残す（kept.tsv）
4. `node corpus2.js`：公式の点字データ（仮名に読み戻した allkana.txt）に、それぞれの読みが何回出てくるかを数える
5. `node homo2.js`：よく使う語と同じ読み（同音語）があるかを調べる（数があてにならない読みを除くため）
6. `node mkpack2.js 出力.tsv [除く発行元]`：辞書どうしの点数と点字での出現数から、読みを決めて辞書を作る。
   発行元を除いて作ると、その発行元の点字での確かめ（held-out）に使える
7. 品詞ごとに分けて gzip し（ja-words・ja-people・ja-places・ja-names）、`node mkmanifest.js 版` で manifest.json を作る

## 外国語の点字

`tools/build-liblouis.sh liblouisのソース 出力フォルダ` で、louis.js・louis.wasm・tables.zip・catalog.json ができます（Emscripten が必要）。


## 2026-12-31 版で足したもの（`v2/`）

作業用のフォルダは `TENJI_WORK`（なければ `./work`）、ダウンロードしたデータは `TENJI_DATA`（なければ `./data`）。スクリプトは、それぞれの作業用のフォルダ（`packwork`・`wd`・`shosi`）の中で動かします。

1. 振り仮名注釈コーパス（青空文庫コーパス、No Copyright）の学習用の部分（`hc/train.jsonl`）で、パックの見出しがどう読まれているかを数える（`furicheck.py` → furicount.json）。字ごとの読みも数える（`kanjireads.py`）
2. Unihan の音読み・訓読みをカタカナにする（`unihan_reads.py`。発音の列の長音を直すのに使う）
3. 小説の読み（ja-literary）：`furiwords3.py`（作品の半分ずつ・作品の数も数える）→ `cmpwords3.js`（MODE=all MINW=2：9割以上が同じ読み・2作品以上で、エンジンの読みと違う語）→ `filtprop.js`（1語の固有名詞は5回・3作品以上のときだけ）→ `mklit2.js` → `litfilter.py`（今の文書（点字の手本の墨字）に出てくる語を除く）。
   作品の半分（MODE=A）で作り、もう半分の作品の文で確かめると +0.37 ポイント（全部の作品で作ったときの dev20k の上がり方は、同じ作品の人名が入るので大きく出すぎる）
4. Wikidata（CC0）：`wd_kana.sh`（SPARQL で かな表記 P1814 を かなの1字目ごとに取る。2秒あける）→ `parse.py` → `wdcands.js`（エンジン＋パックの読みと違う語）→ `wdfilter.js`（部分だけのかな・数字・の の有無・1語の見出し・町村の読みだけ違うもの）→ `wdpack.js`（は・へ の入る題名、カタカナの合わない見出し、辞書が知っている姓＋名、普通の語だけの作品名などを除いて、人名・地名・固有名詞のパックに足す）
5. 書誌データコーパス（CC BY 4.0）：`shosiwords.py`（前後が区切り・記号の漢字だけの語の読みを数える。同じタイトルが続くものは1回）→ `shosicand.js`（5回以上・9割以上が同じ読みで、エンジンの読みと違う語。ず・じ は字ごとの読みに分けて ヅ・ヂ に戻す）→ `shosifilter.py` → `shosipack.js`（所・私・日本 を含む語は、国立国会図書館のヨミの決まりが点字と違うので除く）
6. `clean2.py`（掃除）→ `build_all.sh`（4・5 を足し、`fixpron.js` で発音の列の長音を字ごとの読みで直す）→ `finalize.py 版 出力` → `mkmanifest.js 版`
