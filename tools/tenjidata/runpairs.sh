#!/bin/bash
# 組ごとに：PDF → 段落 → このアプリの点訳、BES → 本文の行、並べて比べる
W=$(cd "$(dirname "$0")" && pwd); O=${OUT:-out}; mkdir -p $O
python3 -I -c "
import json
for p in json.load(open('${PAIRS:-pairs.json}',encoding='utf-8')): print(p['name']+'\t'+p['pdf']+'\t'+'|'.join(p['bes']))
" | while IFS=$'\t' read name pdf bes; do
  python3 -I $W/pdf2paras.py "$pdf" $O/$name.p.jsonl 2>/dev/null
  node $W/conv.js $O/$name.p.jsonl $O/$name.c.jsonl
  : > $O/$name.b.jsonl
  IFS='|' read -ra BS <<< "$bes"
  for b in "${BS[@]}"; do node $W/brlines.js "$b" $O/.bl.jsonl && cat $O/.bl.jsonl >> $O/$name.b.jsonl; done
  python3 -I $W/align.py $O/$name.c.jsonl $O/$name.b.jsonl $O/$name.a.json $name
done
