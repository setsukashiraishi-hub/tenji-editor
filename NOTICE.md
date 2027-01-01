# 同梱しているソフトウェア

| 名前 | 用途 | ライセンス |
|---|---|---|
| [kuromoji.js](https://github.com/takuyaa/kuromoji.js) 0.1.2（`vendor/kuromoji.js`、`dict/`） | 漢字かな交じり文の形態素解析（読みがなと品詞） | Apache License 2.0（`vendor/kuromoji-LICENSE.txt`）。辞書は mecab-ipadic-2.7.0-20070801（© Nara Institute of Science and Technology。ICOT Free Software を含む）に基づきます。著作権表示とライセンスは `vendor/kuromoji-NOTICE.md` |
| [pdf.js](https://github.com/mozilla/pdf.js) 4.2.67（`vendor/pdfjs/`） | PDF の文字の取り出し | Apache License 2.0（`vendor/pdfjs/LICENSE.txt`） |
| [JSZip](https://github.com/Stuk/jszip) 3.10.1（`vendor/jszip.min.js`） | Word（.docx）の読み書き | MIT / GPLv3 のデュアルライセンス（`vendor/jszip-LICENSE.md`） |

# 辞書・言語パック（ダウンロードして使うもの）

画面の「辞書・言語パック」からダウンロードするファイルは、このリポジトリの `dict-packs` ブランチにあり、
公開するときに `packs/` に置かれます（使う人のブラウザの IndexedDB に保存されます）。ライセンスの全文は同じブランチの `packs/licenses/` にあります。

| パック | もとにしたもの | ライセンス |
|---|---|---|
| 日本語の読みの辞書（一般の語・人名・地名・会社や作品など） | [UniDic](https://clrd.ninjal.ac.jp/unidic/)（国立国語研究所）cwj 202512、[SudachiDict](https://github.com/WorksApplications/SudachiDict) 20261015、[mecab-ipadic-NEologd](https://github.com/neologd/mecab-ipadic-neologd)、[日本郵便 郵便番号データ](https://www.post.japanpost.jp/zipcode/download.html) | UniDic：BSD（GPL・LGPL との選択）、SudachiDict：Apache License 2.0（UniDic・NEologd を含む）、NEologd：Apache License 2.0（はてなキーワード・郵便番号データ・日本全国駅名一覧・人名データを含む）、郵便番号データ：日本郵便は著作権を主張していません |
| 日本語の読みの辞書に足した語（人名・地名・寺社・駅・学校・作品など） | [Wikidata](https://www.wikidata.org/) のかな表記（[P1814](https://www.wikidata.org/wiki/Property:P1814)）と日本語の見出し（2026年12月に取得） | CC0 1.0（パブリック・ドメイン） |
| 日本語の読みの辞書に足した語（専門用語・複合語） | 国立国会図書館 NDLラボ「[振り仮名注釈コーパス（書誌データコーパス）](https://github.com/ndl-lab/huriganacorpus-ndlbib)」（本のタイトル約1,650万件の読み）から、5回以上・9割以上が同じ読みになる語を選び、点字の書き方（づ・ぢ、長音）に直したもの | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)（© 国立国会図書館。語を選び、読みの書き方を変えて使っています） |
| 日本語：小説・古い文章の読み | 国立国会図書館 NDLラボ「[振り仮名注釈コーパス（青空文庫コーパス）](https://github.com/ndl-lab/huriganacorpus-aozora)」の学習用の部分から、2作品以上で9割以上が同じ読みになる語 | No Copyright（著作権の制限なし） |
| 日本語：JMdict・JMnedict の読み | 電子辞書研究グループ（EDRDG）の [JMdict](https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project)・[JMnedict](https://www.edrdg.org/enamdict/enamdict_doc.html)（2026年12月に取得）の漢字の見出しと読みから、エディタとほかのパックの読みと違う語を選び、点字の書き方（長音など）に直したもの（変更あり）。今の文書に出てくる語は点字データの読みと合うものだけ | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.ja)（[EDRDG のライセンス](https://www.edrdg.org/edrdg/licence.html)）。このパックも CC BY-SA 4.0 |
| 日本語：Wikipedia の見出しの読み | [Wikipedia 日本語版](https://ja.wikipedia.org/)のデータベース・ダンプ（2026年12月）の記事の頭に書かれた読み（「東京都（とうきょうと）は…」）から、エディタとほかのパックの読みと違う語を選び、点字の書き方に直したもの（変更あり。記事の本文は入っていません）。著作者は Wikipedia の執筆者 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.ja)。このパックも CC BY-SA 4.0 |
| 外国語の点字 | [liblouis](https://github.com/liblouis/liblouis) 3.39.0（コミット 011cfb3）を Emscripten で WebAssembly にしたものと、liblouis の点字の表 | GNU Lesser General Public License 2.1 以降。ビルドに使ったソースは `packs/src/liblouis-3.39.0-src.tar.gz`、作り方は `tools/build-liblouis.sh` |

`js/name-readings.js`（名字と名前の読みの表。ひらがなだけで書いた名前 かどのえいこ を カドノ エイコ と分けるため）は、kuromoji.js に入っている辞書 mecab-ipadic-2.7.0-20070801（© Nara Institute of Science and Technology。ICOT Free Software を含む。使用許諾は `vendor/kuromoji-NOTICE.md`）の 人名・姓／名 の語のうち、見出しが漢字のものの読みを並べたものです。

`js/word-modern.js`（今の文章の語の読み、約1万項目）は、Google の日本語入力 [Mozc](https://github.com/google/mozc) のオープンソース版の辞書（`src/data/dictionary_oss`。mecab-ipadic-2.7.0-20070801 © Nara Institute of Science and Technology（ICOT Free Software を含む）と沖縄辞書（パブリック・ドメイン）がもとで、Mozc は BSD 3-Clause License © Google Inc.）と、上の SudachiDict（Apache License 2.0）の2つで読みが同じなのに、エディタの読みが違った語の表記と読みを選んだものと、SudachiDict の読みのうち上の JMdict（CC BY-SA 4.0。読みを確かめるためだけに使い、表の読みは SudachiDict のもの）とも同じものです。動詞・形容詞は活用した形も入れています。辞書のデータそのものはリポジトリに入れていません。市町村の名前（恩納村 オンナソン・南三陸町 ミナミサンリクチョー など約520）は、日本郵便の郵便番号データ（「郵便番号データに限っては日本郵便株式会社は著作権を主張しません。自由に配布していただいて結構です。」）の読みで、エディタの読みが違ったものです（同じ字の町名がほかの読みであるものは除いています）。

`js/kanji-yomi.js`（1字の漢字の読み、約1,840字）は、上の UniDic・SudachiDict・NEologd の1字の見出しから、エディタの辞書が1字だけでは読めない漢字の読みを選んだものです（UniDic：BSD、SudachiDict・NEologd：Apache License 2.0）。

# 記号・絵文字・まれな文字の表（エディタに入っているもの）

| ファイル | もとにしたもの | ライセンス |
|---|---|---|
| `js/symbols-data.js`（記号・絵文字の読みと置き換え、約8,800項目） | [Unicode Character Database](https://www.unicode.org/ucd/)（UnicodeData.txt・EquivalentUnifiedIdeograph.txt）、[Unihan](https://www.unicode.org/charts/unihan.html)（漢字の異体字：kJapaneseNewVariant・kZVariant・kSemanticVariant など）、[CLDR](https://cldr.unicode.org/) の日本語の注釈（絵文字・記号の名前。[cldr-json](https://github.com/unicode-org/cldr-json) の annotations / annotationsDerived） | Unicode License v3（© Unicode, Inc.） |
| `js/kanji-unihan.js`（まれな漢字の読み、約4万6千字） | Unihan データベースの kJapanese | Unicode License v3（© Unicode, Inc.） |
| `js/kanji-reads.js`（JIS X 0208 の漢字の音読み・訓読み、6,345字） | Unihan データベースの kJapanese | Unicode License v3（© Unicode, Inc.） |
| `js/jisx0213.js`（JIS X 0213 の第3水準・第4水準の字、4,354字。青空文庫の外字の注記を字にもどすため） | JIS X 0213:2004 の面区点と Unicode の対応（Python の `euc_jis_2004` 符号化から作ったもの） | 文字コードの規格の対応表（事実の表） |

どちらも `tools/symbols/build.js` で作りました（作り方はファイルの頭に書いてあります）。異体字は、Unihan の繁体字・同じ字の別の形をたどって新字体に直せるもの（龟 → 龜 → 亀 のような2段階）も使っています。CLDR の日本語の名前は、エディタの変換エンジンで仮名にしてから、読み誤るものを直して使っています。
もとのデータ（UnicodeData.txt・Unihan・CLDR の JSON）はリポジトリに入れていません。

国際音声記号の点字は、国際英語点字協議会（ICEB）の [IPA Braille: An Updated Tactile Representation of the International Phonetic Alphabet, Second Edition 2025](https://iceb.org/icebipa.htm)（Robert Englebretson 編、CC0 1.0）の表によります。
この文書の付録の見本（Cambridge University Press の許諾で載っている文）は、出力を確かめるためだけに使い、リポジトリには入れていません。

外国語の点字パックがないときのキリル文字の点字（ロシア語の点字と、ウクライナ語・ベラルーシ語・ブルガリア語・セルビア語・マケドニア語・ウズベク語・カザフ語・タタール語・バシキール語・サハ語の字）は、liblouis の各言語の表（ru-litbrl・uk・bel・bg・sr-cyrletters・mk-g1・uz-g1・kk・tt・ba・sah）と同じ字と点の対応を、エディタに入れたものです（liblouis の内部用の点 9〜f は除いています）。
表にない古い字・まれな字（ѳ・ѵ・ҷ など）は、近い字（ф・и・ч など）で書き、そのことを校正箇所の一覧に出します。

日本語の辞書は、エディタに入っている辞書（IPA辞書）と読みが違う語・ない語だけを集め、大きな辞書どうしの読みを照らし合わせたうえで、
公式の点字データ（約164万行）に出てくる読みで確かめて作りました（点字データそのものはパックにも入れていません）。
発音の列の長音（ー）は、[Unihan](https://www.unicode.org/charts/unihan.html) の音読み・訓読み（kJapaneseOn・kJapaneseKun）と振り仮名注釈コーパスの字ごとの読みで見出しを字の読みに分け、1字の読みの中の「ウ」だけを長音にしています（大内 オオウチ、高知 コーチ）。

# 読みの直しの表（エディタに入っているもの）

| ファイル | もとにしたもの | ライセンス |
|---|---|---|
| `js/read-fix.js`（読みの直し 約8,400項目） | 国立国会図書館 NDLラボ「[振り仮名注釈コーパス（青空文庫コーパス）](https://github.com/ndl-lab/huriganacorpus-aozora)」（青空文庫の公開作品の文に、国立国会図書館がサピエの点字データから作った読みを付けたもの） | No Copyright（著作権の制限なし。商用も可） |

コーパスの文を、このアプリの読みと語ごとに比べ、多くの作品で同じ読みに強く決まっているのに読みが違う語だけを集めました。
小説と現代の文書で読みが分かれる語は、同じ NDLラボの「[振り仮名注釈コーパス（書誌データコーパス）](https://github.com/ndl-lab/huriganacorpus-ndlbib)」（本のタイトルの読み。CC BY 4.0）と公式の点字データで確かめて除きました。
コーパスの文・読みそのものは、アプリにもリポジトリにも入れていません（作り方は `tools/hurigana/`）。
出典：佐藤文一・吉永直樹・喜連川優「書誌データ・青空文庫・点字データを用いた振り仮名注釈付き日本語コーパスの構築」情報処理学会 第15回アクセシビリティ研究会 研究報告（2021年3月）。

# 参考にしたもの

- 特殊音・拗音の点字対応表、BES ファイルの構造（ヘッダ 1029 バイト、1 マス 1 バイト）は
  [bes2kana-for-checking](https://github.com/BunYoshi/bes2kana-for-checking) と
  [UniBraille Viewer（bes-viewer）](https://github.com/shunito/bes-viewer)（いずれも MIT License）を参考にしました。
- 点字の表記ルールは日本点字委員会『日本点字表記法』と全国視覚障害者情報提供施設協会『点訳のてびき』、
  広島県立広島中央特別支援学校の指導資料「点字のきまり」に基づきます。

# 点訳の確かめに使ったもの

- 厚生労働省「点字ダウンロード」（https://www.mhlw.go.jp/tenji/index.html）の点字データ（BSE）と、その元の資料。
  公式の点字をかなに読み戻したものを `test/fixtures/official_kana.json` に置き、このアプリの点訳（読み・分かち書き）と比べるテストに使っています。
  点字データそのものは置いていません。出典：厚生労働省ホームページ。
- 書き方の調査には、だれでもダウンロードできる次の点字データも使いました（調べて分かった規則だけを取り入れ、データそのものは置いていません）。
  厚生労働省「点字ダウンロード」、日本語能力試験「点字ファイルダウンロード」（https://www.jlpt.jp/tenji.html）、
  名古屋市「広報なごや点字版」・「市会だより点字版」、つくば市「広報つくば・かわら版 点字データ」、文京区の点字データ、
  千葉県文書館「収蔵資料・刊行物の点字データ」（https://www.pref.chiba.lg.jp/bunshokan/contents/shuuzoushiryou/download.html ）、
  日本年金機構「障害年金ガイド」点字版、神戸市「障害福祉のあらまし」点字版、鎌倉市「家庭ごみの分け方・出し方」点字版。
- 自治体の広報の墨字（つくば市「広報つくば」PDF、栗東市「広報りっとう」HTML版、名古屋市会「市会だより」PDF）を、同じ号の点字版と
  文ごとに対応させて比べました（墨字も点字もリポジトリには入れていません）。
- `js/spacing-data.js`（分かち書きの一覧）は、上の公式の点字データ（約164万行）を仮名に読み戻し、区切る形と続ける形の数を比べて作ったものです。
- 点字の書き方（敬称・英字のあと・名詞＋ない などの区切り方、点字の用語や人名の読み、棒線、年号の略、数字のあとのつなぎ符）は、
  だれでもダウンロードできる次の点字データを、同じ文章の墨字と語ごとに比べたり、点字 → 仮名 → 点字と読み戻したりして確かめました
  （調べて分かった規則だけを `js/engine.js` に取り入れ、点字データ・墨字そのものは置いていません）。
  日本点字委員会『日本の点字』（会報。墨字 PDF と点字）と委員会の資料（https://www.braille.jp/data/ ）、
  日本点字図書館の公開資料（墨字 PDF と点字。https://www.nittento.or.jp/data_download/index.html ）、
  サクセスネットの点字図書（https://saccessnet.com/visual/bblib/ ）、点訳サークル「モビール」の点字図書（http://www.katch.ne.jp/~blind/mobile/mobi/newpage2.htm ）、
  名古屋点訳ネットワークの点字図書（https://www.n-braille.net/database/ 。青空文庫に同じ作品がある7作品を、青空文庫（https://www.aozora.gr.jp/ ）の墨字と見比べました）。
- 2026年12月には、だれでもダウンロードできる次の点字データも、同じ文章の墨字と語ごとに比べたり、点字 → 仮名 → 点字と読み戻したりして確かめました
  （点字データ・墨字そのものは置いていません）。
  厚生労働省「点字ダウンロード」の点字データと元の PDF（約30文書）、千葉県文書館の点字データと墨字、
  国立国会図書館のテキスト版と点字版のある資料（https://www.ndl.go.jp/ ）、
  全国視覚障害者情報提供施設協会『初めての点訳 第3版』の添付資料と「点訳問題集」の墨字（https://www.naiiv.net/ ）、
  名古屋市「広報なごや」の点字版と HTML 版、日本視覚障害者団体連合「日視連点字図書館ニュース」の点字版とテキスト版（http://nichimou.org/morebooks/borrow/library-news/ ）、
  文部科学省「共生社会のマナビ」の読書バリアフリー法の点字データと本文（https://kyouseisyakainomanabi.mext.go.jp/ ）、
  日本点字図書館「わくわく用具ショップ」の用具カタログ点字版、藤井寺市「点字広報」、つくば市「広報つくば・かわら版」の点字データ、
  「日本点字事情 かわら版」の点字資料（http://tenji-sien.net/kawara.htm ）。
  さらに、日本視覚障害者団体連合（日視連）の「愛盲時報」（29号分）・「将来ビジョン検討委員会報告書」・「防災・避難マニュアル」・
  「公的機関における視覚障害者の情報提供に関する実態把握のための調査研究事業 報告書」の点字版と墨字（http://nichimou.org/ ）、
  名古屋市会「市会だより」点字版（26号分）と市のウェブサイトの HTML 版（https://www.city.nagoya.jp/shikai/ ）、
  厚生労働省「視覚障害者等の読書環境の整備の推進に関する基本的な計画」（第一期・第二期の本文と概要）の点字データとテキストデータ
  （https://www.mhlw.go.jp/stf/syougai_dokusyo_keikaku2.html ）も使いました。
- 2026年12月30日には、別に作った「点訳の間違い一覧」（730件）をもとに読みと分かち書きを直し、その例文（一覧のために短く作った文）を `test/errlist.test.js` に入れました。
  この一覧は、MOMO の basic_raw.tsv（BSD-3-Clause、© KIRIAKE Masanori）、青空文庫の振り仮名つきデータ（国立国会図書館）、
  UD Japanese-GSD（CC BY-SA 4.0、読みだけ）の正解と比べて見つけたものです（これらのデータそのものはリポジトリに入れていません）。
  書き方が割れるものは、全国視覚障害者情報提供施設協会の「点訳ナビゲーター」（https://ten-navi.naiiv.net/ 。『点訳のてびき』準拠の表記検索）で
  確かめました（1字の接頭語の区切り、一日中 1ニチジュー、四季 4キ、値する アタイ スル など。検索結果そのものは置いていません）。
- 2026年12月31日には、話しことば・今の日本語の読みを、Tatoeba（https://tatoeba.org/ ）の日本語の例文のうち、人が直したふりがなの付いた約10万8千文
  （CC BY 2.0 FR）とこのアプリの読みを比べて確かめました（行った イッタ、雨が降り フリ、ドアが開く アク、何曜日 ナンヨービ など。
  比べて分かった読み分けの規則だけを `js/engine.js` に取り入れ、例文・ふりがなそのものはリポジトリに入れていません）。
  百科事典の文の読みは、京都大学 言語メディア研究室「Wikipedia Annotated Corpus」（https://github.com/ku-nlp/WikipediaAnnotatedCorpus 、
  CC BY-SA 4.0、約1万6千文の形態素の読み）と比べて確かめました（令制国 リョーセイコク、大戦後 タイセンゴ、変数の値 アタイ、16を底とし テイ など。
  コーパスそのものはリポジトリに入れていません）。
  読み上げ用の5千文の発音は、東京大学 猿渡・高道研究室「jsut-label」（https://github.com/sarulab-speech/jsut-label 、JSUT basic5000 の発音ラベル。
  CC BY-SA 4.0 ほか：文は Wikipedia・Tanaka Corpus・JSUT）と比べて確かめました（何世紀 ナンセイキ、相反する アイハンスル、性に合わない ショーニ、
  3角形 カクケイ、より〜の方が ホー、ぜいぜい・がしがし を1語に など。ラベルそのものはリポジトリに入れていません）。
  新しいことば・まれな語の読みは、ITAコーパス（https://github.com/mmorise/ita-corpus 、パブリックドメイン、424文）と
  ROHAN4600（https://github.com/mmorise/rohan4600 、CC0、4,600文）のルビつき台本と比べて確かめました
  （名代 ミョーダイ、気付けない キヅケナイ、潜りこむ モグリコム、所為 セイ、悪戯 イタズラ、鶴の一声 ヒトコエ、涙を堪える コラエル など）。
- 英語の点字（UEB）は、liblouis の試験データ（`tests/braille-specs/en-ueb-*.yaml`。グレード2の語 約10万6千・文 約1,500・記号 約600。
  ファイルの頭の注記のとおり自由に使えるもの）と比べて確かめました。試験データはリポジトリに入れていません。
  英語の記号・ギリシャ文字の点字（`js/engine.js` の `EN_SYM`・`EN_SPECIAL`）は、UEB の決まりのうち、この試験データで確かめたものです。
- 英語の発音記号の点字は、文部科学省「点字学習指導の手引」（令和5年）の表によります。英語の発音記号の表にない記号は、上の IPA Braille（ICEB, 2025）によります。
- 漢文の返り点は「点字では書き下し文に直して書く」（文部科学省「点字学習指導の手引」第6章）ことによります。
- 数式の点字（数学点字）は、文部科学省「点字学習指導の手引」（令和5年）第8章第3節・第4節、同「点字教科書の編集資料」（小学部算数・中学部数学）の例によります。
- 英語の点字（UEB）と、日本語の文中の英語（外字符・外国語引用符）は、文部科学省「点字学習指導の手引」（令和5年）第8章第5節と、
  日本点字委員会「日本点字表記法 2018年版 第1編第4章第6節の一部修正」（2023年）によります。
  英語の点字は、liblouis（https://github.com/liblouis/liblouis 、LGPL）の UEB の表とテストデータ、および
  Project Gutenberg のパブリックドメインの英文（約6万文）で出力を比べて確かめました。liblouis のプログラムと英文は、このアプリには入れていません。
- `js/ueb-g2-rules.js`（英語の縮約を使わない文脈の一覧）は、liblouis の UEB グレード２辞書テスト
  （tests/braille-specs/en-ueb-g2-dictionary_harness.yaml）から自動で学習して作ったものです。
  このファイルだけは liblouis と同じ GNU Lesser General Public License v2.1 以降で配布します（ほかのファイルは MIT License）。

# ファイル形式の解析について

- BES とエーデル（.edl）の作りは公開されている仕様書がないため、利用者から提供された実物のファイル
  （BES 3点、エーデル図 109点）を解析して実装しました。解析に使ったファイルの一部は `test/fixtures/` にテスト用として置いています。
