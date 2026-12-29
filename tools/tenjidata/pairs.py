# 墨字（PDF）と点字（BES）の組を作る
import glob, os, re, json
import sys
N = sys.argv[1]  # 日本点字委員会のファイルを置いたフォルダ（末尾に /）
T = sys.argv[2]  # 日本点字図書館のファイルを置いたフォルダ（末尾に /）
pairs = []
pdfs = {}
for f in glob.glob(N + '*.pdf'):
    b = os.path.basename(f)
    m = re.search(r'nihontenji(\d+)\.pdf$', b) or re.search(r'_0*(\d+)\.pdf$', b)
    if m and ('nihontenji' in b or re.search(r'_0?\d{2,3}\.pdf$', b)): pdfs[int(m.group(1))] = f
for n, pdf in sorted(pdfs.items()):
    bes = sorted(f for f in glob.glob(N + '*') if re.search(r'_0*%d(_\d)?\.(bes|BES)$' % n, os.path.basename(f)))
    if bes: pairs.append({'name': 'nihontenji%02d' % n, 'year': None, 'pdf': pdf, 'bes': bes})
for a, b in [('igakuyogo2021.pdf', '2021igaku.BES'), ('2_kotowarigaki.pdf', '2_kotowarigaki.BES'), ('hyokiho_uebkanren.pdf', 'hyokiho_uebkanren.BES'), ('tenjiwoyondemiyou_jp.pdf', 'tenjiwoyondemiyou_jp.BES')]:
    pa = glob.glob(N + '*_' + a); pb = glob.glob(N + '*_' + b)
    if pa and pb: pairs.append({'name': a.split('.')[0], 'pdf': pa[0], 'bes': pb})
for pdf, z in [('gratitude2026.pdf', '2026tnk'), ('memorial_book.pdf', 'memorial_book_braille'), ('nitten_riyoannai.pdf', 'nitten_riyoannai'), ('nv2612.pdf', 'nv2612'),
               ('mokuroku_kakaku.pdf', 'mokuroku_kakaku'), ('list_2701.pdf', 'list_2701'), ('catalog2025-2026.pdf', 'catalog_braille2025_26'), ('braille_comic.pdf', 'braille_comic'),
               ('youguten_pamphlet_2014.pdf', 'yougutenlist')]:
    bes = sorted(glob.glob(T + 'unz/' + z + '/*'))
    pairs.append({'name': 'nitten_' + z, 'pdf': T + 'files/' + pdf, 'bes': bes})
json.dump(pairs, open(sys.argv[3] if len(sys.argv) > 3 else 'pairs.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print(len(pairs)); print([p['name'] for p in pairs])
