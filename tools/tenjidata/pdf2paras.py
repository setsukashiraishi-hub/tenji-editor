# PDF の文字を取り出し、段落ごとに JSON Lines で書く（行頭の字下げ・空行で段落を分ける）
# 使い方: python3 -I pdf2paras.py in.pdf out.jsonl
import sys, subprocess, json, re
pdf, out = sys.argv[1], sys.argv[2]
txt = subprocess.run(['pdftotext', '-enc', 'UTF-8', '-layout', pdf, '-'], capture_output=True).stdout.decode('utf-8', 'replace')
paras, cur = [], []
def flush():
    global cur
    if cur:
        s = ''.join(cur).strip()
        if s: paras.append(s)
    cur = []
for page in txt.split('\f'):
    for line in page.split('\n'):
        if re.match(r'^\s*[-－]\s*\d+\s*[-－]\s*$', line) or re.match(r'^\s*\d+\s*$', line):  # ページ番号
            continue
        if not line.strip():
            flush(); continue
        if re.match(r'^[ \u3000]{1,}\S', line) and cur:  # 字下げ＝新しい段落
            flush()
        # 段組みの大きな空白は段落の区切りとみなさず、ふつうの空白に
        cur.append(re.sub(r'[ \u3000]{2,}', '\u3000', line.strip()))
    flush()
with open(out, 'w', encoding='utf-8') as f:
    for p in paras: f.write(json.dumps({'text': p}, ensure_ascii=False) + '\n')
print(len(paras), 'paragraphs', file=sys.stderr)
