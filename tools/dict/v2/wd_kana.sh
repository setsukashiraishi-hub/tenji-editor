#!/bin/bash
# Wikidata（CC0）の「かな表記」（P1814）と日本語の見出し・分類（P31）を、かなの1字目ごとに分けて取る（2秒あける）
cd ${TENJI_DATA:-./data}/wikidata; mkdir -p part
UA='tenji-editor-dict/0.1 (https://github.com/setsukashiraishi-hub/tenji-editor)'
q() { curl -s -m 90 -G 'https://query.wikidata.org/sparql' --data-urlencode "query=SELECT ?s ?label ?k (GROUP_CONCAT(DISTINCT STRAFTER(STR(?c),\"entity/\");separator=\"|\") AS ?cls) WHERE { ?s wdt:P1814 ?k . FILTER($1) ?s rdfs:label ?label . FILTER(LANG(?label)=\"ja\") OPTIONAL { ?s wdt:P31 ?c } } GROUP BY ?s ?label ?k" -H 'Accept: text/tab-separated-values' -H "User-Agent: $UA" -o "$2" -w "$2 %{http_code} %{size_download}\n"; }
for cp in $(seq 0x3041 0x3096) $(seq 0x30A1 0x30FA); do
  ch=$(printf "\\u$(printf %04x $cp)"); f=part/$(printf %04x $cp).tsv
  [ -s $f ] && continue
  sleep 2; q "STRSTARTS(?k, \"$ch\")" $f
done
sleep 2; q 'REGEX(?k, "^[^\\u3041-\\u3096\\u30A1-\\u30FA]")' part/other.tsv
echo DONE
