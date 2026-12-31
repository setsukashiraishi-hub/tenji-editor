# Mozc と Sudachi の読みが同じ動詞・形容詞・副詞などから、活用した形の表を作る
import pickle, re, sys
ents = pickle.load(open('/home/claude/work/mozc_dl/ents.pkl', 'rb'))
EXC = set('''思ふ もう先 並べて 美しくも 出だす 注ぎ込める 噴出す 射殺す 包まる 初む 悪む 果せる 屢 初い 厳い 剥れる 汎う 剥る 鈍ましい 亜い 輓い 白々 屢々'''.split())
def kata(s): return ''.join(chr(ord(c) + 0x60) if 'ぁ' <= c <= 'ゖ' else c for c in s)
def lexpron(r): return re.sub(r'([オコゴソゾトドノホボポモヨロヲョォウクグスズツヅヌフブプムユルュゥヴ])ウ', r'\1ー', r)
G = {'う': 'わいっうえお', 'く': 'かきいくけこ', 'ぐ': 'がぎいぐげご', 'す': 'さしすせそ', 'つ': 'たちっつてと', 'ぬ': 'なにんぬねの', 'ぶ': 'ばびんぶべぼ', 'む': 'まみんむめも', 'る': 'らりっるれろ'}
out = []
rows = [l.rstrip('\n').split('\t') for l in open('agree_other.tsv', encoding='utf-8')]
for cost, w, eng, mz, pos in rows:
    if w in EXC: continue
    ps = [x for x in ents[w] if kata(x[1]) == mz]
    if not ps: continue
    full = ps[0][2].split(',')
    rd = mz
    if pos in ('副詞', '連体詞', '接続詞', '感動詞'):
        out.append((w, lexpron(rd), '')); continue
    if pos == '形容詞':
        if not (w.endswith('い') and rd.endswith('イ')): continue
        st, rs = w[:-1], lexpron(rd[:-1])
        for e in ['い', 'く', 'かっ', 'かろ', 'けれ', 'さ', 'そう', 'げ', 'すぎ', 'み', '']:
            k = st + e
            if len(k) < 2 or not re.search(r'[ぁ-ゖ]', k + 'ぁ') : continue
            out.append((k, rs + kata(e).replace('ソウ', 'ソー'), 'a'))
        continue
    if pos != '動詞': continue
    ct = full[4] if len(full) > 4 else ''
    last = w[-1]
    if ct.startswith('一段'):
        if not (w.endswith('る') and rd.endswith('ル')): continue
        st, rs = w[:-1], lexpron(rd[:-1])
        for e in ['', 'る', 'れ', 'ろ', 'よ']:
            k = st + e
            if len(k) < 2 or not re.search(r'[ぁ-ゖ]', k): continue
            out.append((k, rs + kata(e), 'v'))
        continue
    if ct.startswith('五段'):
        if last not in G or kata(last) != rd[-1]: continue
        st, rs = w[:-1], lexpron(rd[:-1])
        ends = G[last]
        if w.endswith('行く') or ct.endswith('ユク'): ends = 'かきっくけこ'
        for e in ends:
            k = st + e
            if len(k) < 2: continue
            out.append((k, rs + kata(e), 'v'))
        continue
    if ct.startswith('サ変') and w.endswith('する'):
        st, rs = w[:-2], lexpron(rd[:-2])
        for e in ['する', 'すれ', 'し', 'せ', 'さ', 'しろ', 'せよ']:
            out.append((st + e, rs + kata(e), 'v'))
seen = set(); res = []
for k, r, f in out:
    if k in seen: continue
    seen.add(k); res.append((k, r, f))
print(len(res), file=sys.stderr)
open('verbforms.tsv', 'w', encoding='utf-8').write(''.join('%s\t%s\t%s\n' % x for x in res))
