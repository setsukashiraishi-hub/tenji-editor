# 候補（cand2.json）から、前後を調べる語の一覧（interest.txt）と、書誌データコーパスで調べる語の一覧（ndl_surfaces.txt）を作る
import json, re
rows = json.load(open('cand2.json', encoding='utf-8'))
s = set(r['surf'] for r in rows if r['pos'] != 'MULTI')
s |= set('方 行っ 行く 行き 行か 行け 金 後 間 他 側 傍 辺 上っ 上 下 明日 今日 何 家 中 前 心中 一日 身体 表 都 者 物 場 色 今 女 現 落着 好い 我 或 額 室 端 面 本 歩 杯 堪 怖 生 日 人 手 所 時 気 目 事 子 上る 上が 入っ 入る 入れ 開い 開け 空 明 主 頭 口 体 大事 大分 一番 一時 最中 仕方 見物 色紙 人気 上手 下手 工夫 心地 風車 背 方々 方角 様 殿 君 達 共 等 程 位'.split())
open('interest.txt', 'w', encoding='utf-8').write('\n'.join(sorted(s)))
K = re.compile(r'^[\u3400-\u9fff\uf900-\ufaff々〆ヶ]+$')
t = set()
for r in rows:
    if K.match(r['surf']): t.add(r['surf'])
    m = re.match(r'^([\u3400-\u9fff\uf900-\ufaff々〆ヶ]+)', r['surf'])
    if m: t.add(m.group(1))
open('ndl_surfaces.txt', 'w', encoding='utf-8').write('\n'.join(sorted(t)))
print(len(s), len(t))
