# 年表の「学校の候補」に使う、学校の一覧を作る道具。
#
# 元のデータは、文部科学省の「学校コード」の一覧（https://www.mext.go.jp/b_menu/toukei/mext_01087.html）。
# 文部科学省のウェブサイトの利用規約（公共データ利用規約 第1.0版）に従い、出典と、加工したことを、画面とこのファイルに書く。
#
# 使い方は2通り。
#   1. 文部科学省の CSV（東日本、西日本、大学・短期大学・高等専門学校の3つ）から作る
#        python3 tools/build_schools.py csv 東日本.csv 西日本.csv 大学.csv
#   2. 文部科学省の CSV を都道府県ごとの JSON に直した物（github.com/yhay81/gakko-code の public/data。MIT ライセンス）から作る
#        python3 tools/build_schools.py json ../gakko-code/public/data
#
# 書き出す物：docs/slide/schools/{pre,sho,chu,kou,dai}.json
#   年表の区切り（小学校に入るまで、小学校、中学校、高校・専門学校・高専、大学・専門学校）ごとに1つ。
#   1行は [学校コード, 学校名, 市区町村, 廃止した年（現存は 0）, 移行後の学校コード（無い時は ""）]。
import csv, glob, json, os, pathlib, re, sys, unicodedata

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'docs' / 'slide' / 'schools'

PREF = ['', '北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県', '茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県',
        '新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県', '静岡県', '愛知県', '三重県', '滋賀県', '京都府', '大阪府', '兵庫県', '奈良県',
        '和歌山県', '鳥取県', '島根県', '岡山県', '広島県', '山口県', '徳島県', '香川県', '愛媛県', '高知県', '福岡県', '佐賀県', '長崎県', '熊本県', '大分県',
        '宮崎県', '鹿児島県', '沖縄県']

# 年表の区切りごとに入れる学校種。A1 幼稚園、A2 幼保連携型認定こども園、B1 小学校、C1 中学校、C2 義務教育学校、D1 高等学校、
# D2 中等教育学校、E1 特別支援学校、F1 大学、F2 短期大学、G1 高等専門学校、H1 専修学校（専門学校）
KINDS = {
    'pre': ['A1', 'A2'],
    'sho': ['B1', 'C2', 'E1'],
    'chu': ['C1', 'C2', 'D2', 'E1'],
    'kou': ['D1', 'D2', 'G1', 'H1', 'E1'],
    'dai': ['F1', 'F2', 'H1', 'G1'],
}

# 名前の中に「市」が入っている市。ふつうの切り方では、市の名前の途中で切れてしまう。
CITY_WITH_SHI = ['四日市市', '廿日市市', '野々市市', '大和郡山市', '蒲郡市']


def city_of(pref_code, address):
    """所在地から、市区町村の名前を取り出す。例：「愛知県豊橋市草間町官有地」→「豊橋市」、「愛知県名古屋市名東区…」→「名古屋市名東区」"""
    a = unicodedata.normalize('NFKC', address or '').replace(' ', '').replace('\u3000', '')
    for p in PREF[1:]:
        if a.startswith(p):
            a = a[len(p):]
            break
    for c in CITY_WITH_SHI:
        if a.startswith(c):
            return c
    gun = a.find('郡')
    m = re.search(r'市(?!郡)', a)  # 「余市郡」「高市郡」の「市」は、郡の名前の一部
    shi = m.start() if m else -1
    if 0 < gun <= 6 and (shi < 0 or gun < shi):
        m = re.match(r'^(.{1,6}?郡.{1,6}?[町村])', a)
        if m:
            return m.group(1)
    # 東京都の特別区（「新宿区市谷…」のように、区のあとに「市」の字が来る所がある）
    m = re.match(r'^([^市町村郡]{1,4}?区)', a)
    if m and pref_code == '13':
        return m.group(1)
    m = re.match(r'^(.{1,5}?市)(.{1,5}?区)?', a)
    if m:
        return m.group(1) + m.group(2) if m.group(2) and _ward_ok(m.group(2)) else m.group(1)
    m = re.match(r'^(.{1,6}?[町村])', a)
    if m:
        return m.group(1)
    return ''


def _ward_ok(w):
    # 政令指定都市の区は、2字か3字の名前に「区」が付く（例：名東区、中央区、天王寺区）。それより長い物は、町の名前の一部。
    return 2 <= len(w) <= 4 and not re.search(r'[0-9丁目番地]', w)


def norm(s):
    return unicodedata.normalize('NFKC', s or '').strip()


def rows_from_csv(paths):
    out = []
    for path in paths:
        raw = open(path, 'rb').read()
        for enc in ('utf-8-sig', 'cp932'):
            try:
                text = raw.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        lines = list(csv.reader(text.splitlines()))
        start = next(i for i, l in enumerate(lines) if l and l[0].strip() == '学校コード') + 1
        for l in lines[start:]:
            if len(l) < 12 or not re.match(r'^[A-H][0-9]{12}$', l[0].strip()):
                continue
            out.append({
                'c': l[0].strip(), 't': l[1].strip()[:2], 'P': l[2].strip()[:2], 'n': norm(l[5]), 'a': norm(l[6]),
                'd': l[9].strip(), 'm': re.findall(r'[A-H][0-9]{12}', l[11] or ''),
            })
    return out


def rows_from_json(folder):
    out = []
    for f in sorted(glob.glob(os.path.join(folder, '[0-4][0-9].json'))):
        d = json.load(open(f, encoding='utf-8'))
        pid = d['p']['id']
        for s in d['schools']:
            out.append({'c': s['c'], 't': s['t'], 'P': pid, 'n': norm(s['n']), 'a': norm(s['a']), 'd': s.get('d') or '', 'm': s.get('m') or []})
    return out


def main():
    if len(sys.argv) < 3 or sys.argv[1] not in ('csv', 'json'):
        print(__doc__ or '使い方は、このファイルのいちばん上を見てください。')
        sys.exit(1)
    rows = rows_from_csv(sys.argv[2:]) if sys.argv[1] == 'csv' else rows_from_json(sys.argv[2])
    if len(rows) < 100:
        sys.exit('学校が少なすぎます（%d 校）。元のファイルを確かめてください。' % len(rows))
    OUT.mkdir(parents=True, exist_ok=True)
    src = '文部科学省「学校コード」（https://www.mext.go.jp/b_menu/toukei/mext_01087.html）を加工して作成'
    for kind, types in KINDS.items():
        sel = [r for r in rows if r['t'] in types]
        sel.sort(key=lambda r: (r['d'] != '', r['c']))
        data = [[r['c'], r['n'], city_of(r['P'], r['a']), int(r['d'][:4]) if r['d'] else 0, (r['m'] or [''])[0]] for r in sel]
        # 移行後の学校の名前を引けるように、ほかの区切りの学校でも、移行後に当たる学校は入れておく
        have = {r[0] for r in data}
        byc = {r['c']: r for r in rows}
        extra = []
        for r in data:
            s = r[4]
            if s and s not in have and s in byc:
                t = byc[s]
                extra.append([t['c'], t['n'], city_of(t['P'], t['a']), int(t['d'][:4]) if t['d'] else 0, (t['m'] or [''])[0]])
                have.add(s)
        body = {'src': src, 'rows': data + extra}
        (OUT / (kind + '.json')).write_text(json.dumps(body, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        print(kind, len(data), '校', '（移行後の学校', len(extra), '校）', os.path.getsize(OUT / (kind + '.json')) // 1024, 'KB')


if __name__ == '__main__':
    main()
