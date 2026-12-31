# js/kanji-reads.js を作る：Unicode Unihan データベース（Unihan_Readings.txt）の kJapanese から、
# JIS X 0208 の漢字（6,345字）の音読み・訓読みをカタカナにして並べる（Unicode License v3）
# 使い方: python3 build_kanji_reads.py Unihan_Readings.txt > ../../js/kanji-reads.js
import re, sys
reads = {}
for l in open(sys.argv[1], encoding='utf-8'):
    if not l.startswith('U+'): continue
    cp, field, val = l.rstrip('\n').split('\t')
    if field != 'kJapanese': continue
    ch = chr(int(cp[2:], 16))
    try: ch.encode('shift_jis')
    except Exception: continue
    if not ('\u4e00' <= ch <= '\u9fff'): continue
    rs = []
    for v in val.split():
        k = ''.join(chr(ord(c) + 0x60) if 'ぁ' <= c <= 'ゖ' else c for c in v).replace('-', '').replace('.', '')
        if re.fullmatch(r'[ァ-ヺー]+', k) and k not in rs: rs.append(k)
    if rs: reads[ch] = rs
data = ','.join(ch + '|'.join(v) for ch, v in sorted(reads.items()))
print("// 漢字の音読み・訓読み（JIS X 0208 の漢字 6,345字。Unicode, Inc. の Unihan データベースの kJapanese から。カタカナにした）")
print("// 「漢字読み|読み|…,漢字読み|…」。墨字のカッコの読みがな（藻原寺(そうげんじ)）が、前の漢字の読みでできているかを確かめるのに使う")
print("var TENJI_KANJI_READS = '" + data + "';")
print("if (typeof module !== 'undefined' && module.exports) module.exports = TENJI_KANJI_READS;")
