# 青空文庫のテキスト（Shift_JIS、ルビ・注記つき）から本文の段落を取り出し、JSON Lines で書く
# ルビ《》と｜、入力者注［＃…］は取り除く（点訳する人が見る本文だけにする）。外字（※［＃…］）は説明の中の字を使う
# 使い方: python3 -I aozora2paras.py out.jsonl in.txt...
import sys, json, re
out = sys.argv[1]
paras = []
for f in sys.argv[2:]:
    raw = open(f, 'rb').read()
    try: s = raw.decode('cp932')
    except UnicodeDecodeError: s = raw.decode('cp932', 'replace')
    s = s.replace('\r\n', '\n')
    lines = s.split('\n')
    # 頭：題名・著者、記号の説明（---- で囲まれた部分）を飛ばす
    body_start = 0
    dash = [i for i, l in enumerate(lines[:60]) if re.match(r'^-{20,}', l)]
    if len(dash) >= 2: body_start = dash[1] + 1
    else: body_start = 2
    body = []
    for l in lines[body_start:]:
        if re.match(r'^底本[：:]', l): break  # 終わりの書誌
        body.append(l)
    for l in body:
        t = l
        # 外字：※［＃「てへん＋劣」、第4水準2-13-28］→ 説明のカギの中が1字ならその字、そうでなければ 〓
        t = re.sub(r'※［＃「(.)」[^］]*］', r'\1', t)
        t = re.sub(r'※［＃[^］]*］', '〓', t)
        t = re.sub(r'［＃[^］]*］', '', t)          # 入力者注（傍点・字下げ・見出し）
        t = re.sub(r'《[^》]*》', '', t)             # ルビ
        t = t.replace('｜', '')
        t = t.strip()
        if not t: continue
        paras.append(t)
with open(out, 'w', encoding='utf-8') as fo:
    for p in paras: fo.write(json.dumps({'text': p}, ensure_ascii=False) + '\n')
print(len(paras), 'paragraphs', file=sys.stderr)
