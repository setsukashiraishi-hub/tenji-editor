import re
fixw = set(open('fixw_surfs.txt', encoding='utf-8').read().split('\n'))
wr = set(open('wr_keys.txt', encoding='utf-8').read().split('\n'))
EXC = set('''施術 権者 石化 先刻 生肉 昨夕 左記 右記 任命権者 数行 肘関節 官人 竹皮 安定所 跫音 角付け 黄旗 連判状 花片 木精 喫驚 牝鶏 嫩葉 爽歌 切掛け 来香 為様 那谷屋
一押し 前見 木柱 音出 畳用 施用 毛量 良型 音場 従業員数 私か 前上 湯切り 本出
初華 琴香 恋香 結衣菜 絵里衣 那々美 真緒子 菜乃花 蓮也 雪也 彰馬 刀真 豹牙 小寿々 水稀 光菜 稀玉 琳花 絹華 桔花 鈴女 音遠 雄呂血 東信用組合 下段モータース 寿中 遊友館 有玉台 誇山 長尾名 桜の町 威吹 己龍 志倉 龍丸 良安 経盛 宰蔵 又平 道可 雷斗 豊姫 泰姫 凍矢 志恩 誠真 明雲 安慧 文姫 皇円 寂円 冬本 福移 横中 南女 馬取 元位 御琴 雷銅 美衣 冬市 鮮花 亡さ 花名 横面 下向い 捨丸 霧江 甥姪 此度 外方 白々 水行 北上信用金庫 楽習 粗挽き黒コショウ 粗挽きコショウ
乙巳 己巳 辛酉 己酉 乙酉 壬子 辛亥 乙丑 己未 己丑 辛卯 辛巳 庚子 己卯 辛丑 超え 内野駅 大手饅頭伊部屋
登り下り 竹簡 送信所 四つ目 麦焼酎 米焼酎'''.split())
rows = [l.rstrip('\n').split('\t') for l in open('cand1.tsv', encoding='utf-8')]
out = []; why = {}
for surf, kana, eng, cost, br in rows:
    k = None
    if surf in EXC: k = 'manual'
    elif '私立' in surf or '左記' in surf or '右記' in surf: k = 'conv'
    elif surf in fixw: k = 'fixw'
    elif surf in wr: k = 'wr'
    elif not re.fullmatch(r'[ァ-ヺー ]+', kana): k = 'kana'
    if k: why[k] = why.get(k, 0) + 1; continue
    out.append((surf, kana, eng))
print(len(out), why)
open('cand2.tsv', 'w', encoding='utf-8').write(''.join('%s\t%s\t%s\n' % r for r in out))
