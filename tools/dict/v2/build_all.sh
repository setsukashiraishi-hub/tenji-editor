#!/bin/bash
# 2026-12-31 版のパックを作り直す：掃除（clean2）→ Wikidata → 書誌データコーパス → 発音の列 → final2
# 前もって：wd_kana.sh・parse.py・wdcands.js・wdfilter.js（$TENJI_WORK/wd）、shosiwords.py・shosicand.js・shosifilter.py（$TENJI_WORK/shosi）、
#           furicheck.py・kanjireads.py・furiwords3.py・cmpwords3.js・filtprop.js・mklit2.js・litfilter.py（$TENJI_WORK/packwork）、unihan_reads.py
set -e
S=$(cd "$(dirname "$0")" && pwd); W=${TENJI_WORK:-./work}; W=$(cd "$W" && pwd); P=$W/packwork
mkdir -p $P/new2
(cd $P && python3 -I $S/clean2.py $P/new2/)
cp $P/new/ja-literaryf.tsv.gz $P/new2/ja-literaryf.tsv.gz
(cd $W/wd && WD_IN=$P/new2/ WD_OUT=$P/wd5/ node $S/wdpack.js | tail -3)
(cd $W/shosi && node $S/shosipack.js $P/wd5/ $P/wd5s/)
mkdir -p $P/final2
for p in ja-people ja-places ja-names ja-words ja-literary; do (cd $W/wd && node $S/fixpron.js $P/wd5s/$p.tsv.gz $P/final2/$p.tsv.gz | head -1); done
ls -la $P/final2
