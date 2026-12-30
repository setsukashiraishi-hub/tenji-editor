# 点訳エディタ 辞書・言語パック（dict-packs ブランチ）

このブランチには、[点訳エディタ](https://setsukashiraishi-hub.github.io/tenji-editor/)の「辞書・言語パック」でダウンロードするファイルを置いています。
main ブランチの GitHub Pages への公開のときに、`packs/` がそのまま公開されます（`https://setsukashiraishi-hub.github.io/tenji-editor/packs/`）。

| ファイル | 中身 | ライセンス |
|---|---|---|
| `packs/manifest.json` | パックの一覧（大きさ・SHA-256） | MIT |
| `packs/ja/ja-words.tsv.gz` ほか | 日本語の読みの辞書（一般の語・人名・地名・会社や作品など） | UniDic（BSD）・SudachiDict（Apache-2.0）・mecab-ipadic-NEologd（Apache-2.0）に基づく。郵便番号データは日本郵便が著作権を主張していないもの。2026-12-31 版から、人名・地名・固有名詞に Wikidata のかな表記（CC0）、一般の語に国立国会図書館「振り仮名注釈コーパス（書誌データコーパス）」の読み（CC BY 4.0）を足した。全文は `packs/licenses/` |
| `packs/ja/ja-literary.tsv.gz` | 日本語：小説・古い文章の読み | 国立国会図書館 NDLラボ「振り仮名注釈コーパス（青空文庫コーパス）」（No Copyright）から作ったもの |
| `packs/ja/ja-jmdict.tsv.gz` | 日本語：JMdict・JMnedict の読み | 電子辞書研究グループ（EDRDG）の JMdict・JMnedict から作ったもの（変更あり）。CC BY-SA 4.0（`packs/licenses/EDRDG-JMdict.txt`）。このファイルも CC BY-SA 4.0 |
| `packs/ja/ja-wikipedia.tsv.gz` | 日本語：Wikipedia の見出しの読み | Wikipedia 日本語版の記事の頭の読みから作ったもの（変更あり。本文は入っていません）。CC BY-SA 4.0（`packs/licenses/Wikipedia-CC-BY-SA.txt`）。このファイルも CC BY-SA 4.0 |
| `packs/louis/` | liblouis 3.39.0 の WebAssembly 版と点字の表 | LGPL-2.1 以降（`packs/licenses/liblouis-COPYING.LESSER.txt`）。ソースは `packs/src/liblouis-3.39.0-src.tar.gz`、作り方は main ブランチの `tools/build-liblouis.sh` |

日本語の辞書の1行は「見出し・読み・発音・品詞（N 普通名詞・P 人名・L 地名・O 組織・G 固有名詞）・ほかの読み・種類・点数」のタブ区切りで、見出しの順に並んでいます。
エディタに入っている辞書（IPA辞書）と読みが違う語・ない語だけを集め、公式の点字データに出てくる読みで確かめたもので、点字データそのものは入っていません。
作り方は main ブランチの `tools/dict/README.md` を見てください。

## 謝辞

- UniDic：国立国語研究所
- SudachiDict：株式会社ワークスアプリケーションズ（UniDic と NEologd を含む）
- mecab-ipadic-NEologd：佐藤敏紀（はてなキーワード、日本郵便の郵便番号データ、スナフキん氏の日本全国駅名一覧、工藤拓氏の人名データを含む）
- 日本郵便株式会社：郵便番号データ
- Wikidata：かな表記（P1814）と日本語の見出し（CC0 1.0）
- JMdict・JMnedict：Electronic Dictionaries Research Group（https://www.edrdg.org/ 、CC BY-SA 4.0）
- Wikipedia 日本語版：Wikipedia の執筆者（https://ja.wikipedia.org/ 、CC BY-SA 4.0）
- 国立国会図書館 NDLラボ：振り仮名注釈コーパス（書誌データコーパス、CC BY 4.0／青空文庫コーパス、No Copyright）。出典：佐藤文一・吉永直樹・喜連川優「書誌データ・青空文庫・点字データを用いた振り仮名注釈付き日本語コーパスの構築」情報処理学会 第15回アクセシビリティ研究会 研究報告（2021年3月）
- liblouis：The liblouis contributors
