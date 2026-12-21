# 親戚の家系図とつながる機能（docs/connect/connect.js）の試験。Firebase の部品は、にせもの（tests/fb/*.js）に差しかえる。
# 3人の会員（山田 太郎、いとこの佐藤 次郎、旧友の鈴木 一郎）が、同じブラウザで、かわるがわるログインして試す。
# 使い方: python3 tests/test_connect.py   （Python と Playwright と Chrome が要る）
import sys, os, json, zlib, struct
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
HTML = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'docs', 'index.html')
DOCS = os.path.dirname(os.path.abspath(HTML)) + os.sep
FB = os.path.join(HERE, 'fb') + os.sep
ORIGIN = 'https://natsume-png.github.io'
APP = ORIGIN + '/familetter/'
OUT = os.path.join(HERE, 'out') + os.sep
os.makedirs(OUT, exist_ok=True)
SHOTS = os.environ.get('FL_SHOTS', OUT)

def _png(w=64, h=48):
    raw = b''.join(b'\x00' + b''.join(bytes([(x * 4) % 256, (y * 5) % 256, 120]) for x in range(w)) for y in range(h))
    def chunk(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')
PNG = _png()
MP4 = b'\x00\x00\x00\x18ftypmp42' + b'\x00' * 200

results = []
def ok(name, cond, extra=''):
    results.append((name, bool(cond), extra))
    print(('OK   ' if cond else 'FAIL ') + name + ((' :: ' + str(extra)) if extra and not cond else ''))

TYPES = {'.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.html': 'text/html; charset=utf-8'}
def route(r):
    u = r.request.url.split('?')[0].split('#')[0]
    # 公開前の鍵（docs/gate.js）は、tests/test_gate.py で試す。この試験では、中身の無いファイルを返す
    if r.request.url.split('?')[0].endswith('/gate.js'):
        return r.fulfill(status=200, content_type='text/javascript', body='')
    if u.startswith('https://www.gstatic.com/firebasejs/10.14.1/'):
        return r.fulfill(status=200, content_type='text/javascript', body=open(FB + u.rsplit('/', 1)[1], encoding='utf-8').read())
    if u == APP or u == APP + 'index.html':
        return r.fulfill(status=200, content_type='text/html; charset=utf-8', body=open(HTML, encoding='utf-8').read())
    if u.startswith(APP):
        f = os.path.normpath(os.path.join(DOCS, u[len(APP):]))
        if f.startswith(os.path.normpath(DOCS)) and os.path.isfile(f):
            return r.fulfill(status=200, content_type=TYPES.get(os.path.splitext(f)[1], 'application/octet-stream'), body=open(f, 'rb').read())
        return r.fulfill(status=404, body='')
    if u.startswith('https://firebasestorage.googleapis.com/'):
        return r.fulfill(status=200, content_type='image/png', body=PNG)
    if 'fonts.googleapis.com' in u or 'fonts.gstatic.com' in u:
        return r.fulfill(status=200, content_type='text/css', body='')
    return r.abort()

def person(pid, name, by, sex, parents=(), spouses=(), **kw):
    d = {'id': pid, 'owner': 'me', 'name': name, 'kana': '', 'sex': sex, 'by': by, 'dead': False, 'dy': '', 'place': '', 'memo': '', 'photo': '',
         'parents': list(parents), 'spouses': list(spouses), 'sp': {s: 'm' for s in spouses}, 'ts': 1}
    d.update(kw); return d
TREES = {
    'uidA': [person('a1', '山田 太郎', '1972', 'm', ['a2', 'a3']), person('a2', '山田 一郎', '1940', 'm', [], ['a3']), person('a3', '山田 和子', '1945', 'f', ['a4', 'a5'], ['a2']),
             person('a4', '佐藤 正', '1915', 'm', [], ['a5'], dead=True, dy='1990'), person('a5', '佐藤 ハナ', '1918', 'f', [], ['a4'], dead=True, dy='2001'),
             person('a6', '山田 健', '2000', 'm', ['a1'], secret=True)],
    'uidB': [person('b1', '佐藤 次郎', '1975', 'm', ['b2']), person('b2', '佐藤 三郎', '1943', 'm', ['b3', 'b4']),
             person('b3', '佐藤 正', '1915', 'm', [], ['b4'], dead=True), person('b4', '佐藤 ハナ', '1918', 'f', [], ['b3'], dead=True)],
    'uidC': [person('c1', '鈴木 一郎', '1972', 'm')],
}
SELF = {'uidA': 'a1', 'uidB': 'b1', 'uidC': 'c1'}
MAIL = {'uidA': 'taro@example.com', 'uidB': 'jiro@example.com', 'uidC': 'ichiro@example.com'}

with sync_playwright() as p:
    b = p.chromium.launch(channel=os.environ.get('FL_CHROME_CHANNEL') or None)
    ctx = b.new_context(viewport={'width': 1280, 'height': 900})
    ctx.route('**/*', route)
    # ログインしている人をトップページ（slide/）へ移す動きは、tests/test_login_and_save.py で試す。この試験では移らないようにする
    ctx.add_init_script("window.FL_AFTER_LOGIN=''")
    pg = ctx.new_page()
    logs = []
    pg.on('pageerror', lambda e: logs.append('PAGEERR ' + str(e)))
    pg.on('console', lambda m: m.type == 'error' and logs.append('CONSOLE ' + m.text))
    wait = lambda ms=300: pg.wait_for_timeout(ms)
    fs = lambda: json.loads(pg.evaluate("()=>localStorage.getItem('__fake_fs')||'{}'"))
    def put(path, data):
        pg.evaluate("([p,d])=>{const s=JSON.parse(localStorage.getItem('__fake_fs')||'{}');if(d===null)delete s[p];else s[p]=d;localStorage.setItem('__fake_fs',JSON.stringify(s));}", [path, data])
    def login(uid):
        pg.evaluate("([m,u])=>{const a=JSON.parse(localStorage.getItem('__fake_auth')||'{\"users\":{}}');a.users[m]=a.users[m]||{uid:u,factors:[{factorId:'phone',displayName:'携帯電話',phoneNumber:'+819012345678'}]};a.current=m;localStorage.setItem('__fake_auth',JSON.stringify(a));}", [MAIL[uid], uid])
        pg.goto(APP); wait(900)
    def tab(name):
        pg.locator('.tabs button', has_text=name).first.click(); wait(250)
    def click(name, scope='body'):
        pg.locator(scope).get_by_role('button', name=name, exact=True).first.click(); wait(400)
    def txt(sel): return pg.inner_text(sel) if pg.locator(sel).count() else ''
    links = lambda: {k: v for k, v in fs().items() if k.startswith('links/')}
    seen = lambda sel: pg.evaluate("(s)=>{const e=document.querySelector(s);return !!e&&e.offsetParent!==null}", sel)
    fits = lambda: pg.evaluate("()=>document.documentElement.scrollWidth<=window.innerWidth+1")

    # 3人の家系図を、保存先に入れておく
    pg.goto(APP); wait(300)
    for uid, ps in TREES.items():
        for x in ps: put('users/%s/people/%s' % (uid, x['id']), x)
        put('users/%s/meta/app' % uid, {'self': {'me': SELF[uid]}})

    # A. 山田 太郎が、親戚の家系図をさがす（まだ、だれも見つからない）
    login('uidA')
    ok('A1 「親戚とつながる」のタブがある', pg.locator('.tabs button[data-tab="kin"]').count() == 1)
    tab('親戚とつながる')
    ok('A2 タブを開くと、家系図がつながる絵と、見出しと、いちばん大きいボタンが出る',
       seen('#tab-kin .kin-hero') and '家系図が伸びていきます' in txt('#tab-kin .kin-h') and seen('#kin-search') and not seen('#tab-tree'), txt('#tab-kin .kin-h'))
    ok('A3 絵の写真が4枚とも読みこめている', pg.evaluate("()=>[...document.querySelectorAll('.kin-hero img')].every(i=>i.complete&&i.naturalWidth>0)"))
    ok('A4 さがす前は「見つけてもらう設定」が、まだ見つからない、になっている', '見つかりません' in txt('#kin-pub-note'), txt('#kin-pub-note'))
    pg.screenshot(path=SHOTS + 'kin_pc_before.png')
    click('親戚の家系図をさがす'); wait(600)
    ok('A5 だれも見つからない時は、そう出る', '見つかりませんでした' in txt('#kin-res'), txt('#kin-res'))
    idx = [k for k in fs() if k.startswith('finders/')]
    ok('A6 秘密の印の人（山田 健）のほかの5人が、さがすための索引に入る', len(idx) == 5 and not any(k.endswith('_a6') for k in idx), idx)
    ok('A7 索引には、名前を入れない（会員の番号、人の番号、生まれた年、性別だけ）', all(set(v.keys()) <= {'uid', 'pid', 'by', 'sex', 'self', 'ts'} for k, v in fs().items() if k.startswith('finders/')))
    ok('A8 「見つけてもらう設定」が、見つかる、に変わる', '見つかります' in txt('#kin-pub-note'), txt('#kin-pub-note'))

    # B. いとこの佐藤 次郎がさがす。本人確認が済んでいない時は、申しこめない
    login('uidB'); tab('親戚とつながる')
    click('親戚の家系図をさがす'); wait(600)
    ok('B1 同じ名前の人が2人いる家系図が見つかる', '2人いる家系図' in txt('#kin-res') and '佐藤 正' in txt('#kin-res') and '佐藤 ハナ' in txt('#kin-res'), txt('#kin-res'))
    ok('B2 見つかっても、だれの家系図か（山田 太郎）は見えない', '山田' not in txt('#kin-res'), txt('#kin-res'))
    btn_ask = pg.locator('#kin-res').get_by_role('button', name='親戚として申しこむ', exact=True)
    ok('B3 本人確認が済んでいない時は、「親戚として申しこむ」が押せず、わけが出る', btn_ask.is_disabled() and 'マイナンバーカード' in txt('#kin-res'), txt('#kin-res'))
    put('verified/uidB', {'at': 1}); login('uidB'); tab('親戚とつながる'); click('親戚の家系図をさがす'); wait(600)
    ok('B4 本人確認が済むと、押せる', pg.locator('#kin-res').get_by_role('button', name='親戚として申しこむ', exact=True).is_enabled())
    click('親戚として申しこむ', '#kin-res')
    ok('B5 申しこむと、2人の思い出を書く画面が出る', pg.locator('#modal textarea').count() == 3 and '佐藤 正' in txt('#modal'), txt('#modal'))
    click('この内容で申しこむ', '#modal')
    ok('B6 何も書かずに押すと、直し方が出る', '少なくとも1人' in txt('#modal .err'), txt('#modal .err'))
    pg.fill('#kp-0', '豊橋の市役所に勤めていた。夏は、渥美の海へ連れて行ってくれた。'); pg.fill('#kp-msg', '次郎です。おぼえていますか。')
    click('この内容で申しこむ', '#modal')
    ok('B7 相手の人が本人確認をしていない時は、申しこめず、わけが出る', 'マイナンバーカード' in txt('#modal .err') and not links(), txt('#modal .err'))
    put('verified/uidA', {'at': 1})
    click('この内容で申しこむ', '#modal'); wait(300)
    L = list(links().values())
    ok('B8 本人確認が済んだ2人なら、申しこめる', len(L) == 1 and L[0]['status'] == 'asked' and L[0]['from'] == 'uidB' and L[0]['to'] == 'uidA' and L[0]['fromName'] == '佐藤 次郎', L)
    ok('B9 書いた思い出は、自分の家系図の「思い出・ひとこと」にも入る', fs()['users/uidB/people/b3']['memo'].startswith('豊橋の市役所'))
    ok('B10 送ったあとは、相手を待つ知らせと、取消のボタンが出る', '申しこみを送りました' in txt('#kin-inbox') and pg.locator('#kin-inbox').get_by_role('button', name='申しこみを取り消す').count() == 1, txt('#kin-inbox'))
    click('申しこみを取り消す', '#kin-inbox')
    ok('B11 取り消すと、15秒のあいだ「取り消す」が出る', seen('#kin-undo') and '取り消しました' in txt('#kin-undo') and '申しこみを送りました' not in txt('#kin-inbox'), txt('#kin-undo'))
    click('取り消す', '#kin-undo')
    ok('B12 「取り消す」で、申しこみが元にもどる', '申しこみを送りました' in txt('#kin-inbox') and len(links()) == 1)

    # C. 山田 太郎に、申しこみが届く。認める
    login('uidA')
    ok('C1 「家系図」のタブに、知らせが1件出る', '1件あります' in txt('#notices'), txt('#notices'))
    ok('C2 タブの名前に、届いた数が出る', pg.inner_text('.tabs button[data-tab="kin"]') == '親戚とつながる（1）', pg.inner_text('.tabs button[data-tab="kin"]'))
    click('「親戚とつながる」のタブで読む', '#notices')
    ok('C3 申しこんだ人の名前と、書いた思い出が読める', '「佐藤 次郎」さんから' in txt('#kin-inbox') and '豊橋の市役所' in txt('#kin-inbox') and 'おぼえていますか' in txt('#kin-inbox'), txt('#kin-inbox'))
    pg.screenshot(path=SHOTS + 'kin_pc_request.png', full_page=True)
    click('間違いない。親戚です', '#kin-inbox')
    ok('C4 認める時も、思い出を書く画面が出る', '「佐藤 次郎」さんは' in txt('#modal'), txt('#modal'))
    pg.fill('#kp-0', '祖父の正は、市役所で戸籍の係をしていた。'); click('この内容で、親戚だと認める', '#modal'); wait(900)
    L = list(links().values())[0]
    ok('C5 認めると、申しこみが「認めた」になる', L['status'] == 'approved' and L['toName'] == '山田 太郎' and L['proofTo'][0]['memo'].startswith('祖父の正'), L)
    d = fs()
    ok('C6 認めた相手に、家系図の写しを見せる（秘密の印の山田 健は入れない）', d.get('shared/uidA/peers/uidB', {}).get('kind') == 'family'
       and sorted(k.rsplit('/', 1)[1] for k in d if k.startswith('shared/uidA/people/')) == ['a1', 'a2', 'a3', 'a4', 'a5'], [k for k in d if k.startswith('shared/')])
    ok('C7 認めたあとは、相手を待つ知らせが出る', 'もう、' not in txt('#kin-inbox') and '思い出を見せました' in txt('#kin-inbox'), txt('#kin-inbox'))

    # D. 佐藤 次郎が、相手を確かめて、家系図をつなげる
    login('uidB'); tab('親戚とつながる')
    ok('D1 相手の名前と、相手が書いた思い出が出る', '「山田 太郎」さんが、あなたを親戚だと認めました' in txt('#kin-inbox') and '戸籍の係' in txt('#kin-inbox'), txt('#kin-inbox'))
    click('間違いない。家系図をつなげる', '#kin-inbox'); wait(1200)
    ok('D2 つながる', list(links().values())[0]['status'] == 'accepted')
    ok('D3 「つながっている人」に、山田 太郎さんが「親戚」で出る', '山田 太郎さん' in txt('#kin-peers') and '親戚' in txt('#kin-peers'), txt('#kin-peers'))
    tab('家系図'); wait(600)
    names = pg.evaluate("()=>[...document.querySelectorAll('#tree .pcard')].map(c=>c.querySelector('.nm').textContent)")
    ok('D4 家系図が伸びて、山田 太郎さんの家族が点線のわくで出る', '山田 太郎' in names and '山田 和子' in names and pg.locator('#tree .pcard.other').count() == 3, names)
    ok('D5 同じ人（佐藤 正、佐藤 ハナ）は、1人にまとまる', names.count('佐藤 正') == 1 and names.count('佐藤 ハナ') == 1, names)
    ok('D6 秘密の印の人（山田 健）は、つながった相手には見えない', '山田 健' not in names, names)
    ok('D7 家系図の上に、つながっている知らせが出る', '「山田 太郎」さんの家系図と、つながっています' in txt('#notices'), txt('#notices'))
    pg.locator('#tree .pcard', has_text='山田 太郎').first.click(); wait(250)
    ok('D8 山田 太郎さんを押すと、続柄が「いとこ」で、直せない', 'いとこ' in txt('#detail') and '山田 太郎さんが登録した人' in txt('#detail'), txt('#detail'))
    pg.screenshot(path=SHOTS + 'kin_pc_tree_joined.png')
    pg.set_viewport_size({'width': 390, 'height': 844}); wait(300)
    pg.screenshot(path=SHOTS + 'kin_phone_tree_joined.png')
    pg.set_viewport_size({'width': 1280, 'height': 900}); wait(200)
    ok('D9 佐藤 次郎も、自分の家系図の写しを山田 太郎さんに見せる', fs().get('shared/uidB/peers/uidA', {}).get('kind') == 'family' and len([k for k in fs() if k.startswith('shared/uidB/people/')]) == 4)

    # E. 山田 太郎の家系図にも、佐藤 次郎さんが出る。見つけてくれた人へのメッセージを残す
    login('uidA')
    names = pg.evaluate("()=>[...document.querySelectorAll('#tree .pcard')].map(c=>c.querySelector('.nm').textContent)")
    ok('E1 山田 太郎の家系図にも、佐藤 次郎さんと佐藤 三郎さんが出る', '佐藤 次郎' in names and '佐藤 三郎' in names and '山田 健' in names, names)
    tab('子孫へのメッセージ')
    ok('E2 「子孫へのメッセージ」のタブのいちばん上に、見つけてくれた人へのメッセージの欄がある', pg.evaluate("()=>document.querySelector('#tab-letter .narrow').firstElementChild.id") == 'fnd')
    click('このメッセージを残す', '#fnd')
    ok('E3 何も書かずに押すと、直し方が出る', 'メッセージを書くか' in txt('#fnd-err'), txt('#fnd-err'))
    pg.fill('#fnd-text', 'この家系図を見つけてくれて、ありがとう。')
    pg.set_input_files('#fnd-pick', files=[{'name': 'family.png', 'mimeType': 'image/png', 'buffer': PNG}, {'name': 'hello.mp4', 'mimeType': 'video/mp4', 'buffer': MP4}]); wait(500)
    ok('E4 選んだ写真と動画が、小さく並ぶ', pg.locator('#fnd-thumbs .jth').count() == 2 and pg.locator('#fnd-thumbs video').count() == 1)
    pg.set_input_files('#fnd-pick', files=[{'name': 'x.avi', 'mimeType': 'video/x-msvideo', 'buffer': MP4}]); wait(200)
    ok('E5 使えない形の動画は、わけが出て、付かない', 'MP4' in txt('#fnd-err') and pg.locator('#fnd-thumbs .jth').count() == 2, txt('#fnd-err'))
    pg.select_option('#fnd-to', 'family')
    click('このメッセージを残す', '#fnd'); wait(800)
    notes = {k: v for k, v in fs().items() if k.startswith('shared/uidA/for')}
    ok('E6 「親戚だけ」のメッセージは、親戚が読む所にだけ入り、写真と動画が付く', len(notes) == 1 and list(notes)[0].startswith('shared/uidA/forFamily/') and [m['type'] for m in list(notes.values())[0]['media']] == ['image', 'video'], notes)
    ups = pg.evaluate("()=>window.__uploads||[]")
    ok('E7 写真は JPEG に、動画はそのままの形で置く', [u['type'] for u in ups][-2:] == ['image/jpeg', 'video/mp4'] and all(u['path'].startswith('shared/uidA/media/') for u in ups[-2:]), ups)
    ok('E8 残したメッセージが一覧に出て、知らせが出る', 'ありがとう' in txt('#fnd-list') and '親戚だけが読めます' in txt('#fnd-list') and '残しました' in txt('#fnd-st'), txt('#fnd-list'))
    pg.fill('#fnd-text', '高校の友だちへ。また会おう。'); pg.select_option('#fnd-to', 'friend'); click('このメッセージを残す', '#fnd'); wait(600)
    ok('E9 「旧友だけ」のメッセージは、旧友が読む所にだけ入る', len([k for k in fs() if k.startswith('shared/uidA/forFriends/')]) == 1 and len([k for k in fs() if k.startswith('shared/uidA/forFamily/')]) == 1)
    pg.fill('#fnd-text', '消すメッセージ'); pg.select_option('#fnd-to', 'all'); click('このメッセージを残す', '#fnd'); wait(600)
    ok('E10 「両方」のメッセージは、2つの所に入る', len([k for k in fs() if k.startswith('shared/uidA/for')]) == 4)
    pg.locator('#fnd-list .entry', has_text='消すメッセージ').get_by_role('button', name='このメッセージを消す').click(); wait(500)
    ok('E11 消すと、すぐ消えて、「取り消す」が出る', len([k for k in fs() if k.startswith('shared/uidA/for')]) == 2 and seen('#fnd-undo'), txt('#fnd-undo'))
    click('取り消す', '#fnd-undo'); wait(500)
    ok('E12 「取り消す」で、元にもどる', len([k for k in fs() if k.startswith('shared/uidA/for')]) == 4 and '消すメッセージ' in txt('#fnd-list'))
    pg.locator('#fnd-list .entry', has_text='消すメッセージ').get_by_role('button', name='このメッセージを消す').click(); wait(400)
    pg.screenshot(path=SHOTS + 'fnd_pc.png', full_page=True)
    pg.set_viewport_size({'width': 390, 'height': 844}); wait(300)
    ok('E13 スマホの幅でも、メッセージの欄が横にはみ出さない', fits())
    pg.screenshot(path=SHOTS + 'fnd_phone.png', full_page=True)
    pg.set_viewport_size({'width': 1280, 'height': 900}); wait(200)

    # F. 佐藤 次郎が、山田 太郎さんのメッセージを読む
    login('uidB'); tab('子孫へのメッセージ'); wait(400)
    ok('F1 親戚は、「親戚だけ」と「両方」のメッセージを読める。「旧友だけ」は読めない', 'ありがとう' in txt('#fnd-got') and '高校の友だち' not in txt('#fnd-got') and pg.locator('#fnd-got video').count() == 1, txt('#fnd-got'))

    # G. 旧友の鈴木 一郎が、名前で山田 太郎をさがして、つながる
    put('verified/uidC', {'at': 1})
    login('uidC'); tab('親戚とつながる')
    click('親戚の家系図をさがす'); wait(500)
    pg.fill('#kin-q', '山田 太郎'); pg.fill('#kin-qby', '1980'); click('この名前でさがす'); wait(400)
    ok('G1 生まれた年が違うと、見つからない', 'いません' in txt('#kin-qres'), txt('#kin-qres'))
    pg.fill('#kin-qby', '1972'); click('この名前でさがす'); wait(400)
    ok('G2 名前と生まれた年が合うと、見つかる', '「山田 太郎」さん（1972年生まれ）' in txt('#kin-qres'), txt('#kin-qres'))
    pg.fill('#kin-q', '佐藤 正'); pg.fill('#kin-qby', ''); click('この名前でさがす'); wait(400)
    ok('G3 会員本人ではない人（家系図に入っているだけの人）は、旧友さがしに出ない', 'いません' in txt('#kin-qres'), txt('#kin-qres'))
    pg.fill('#kin-q', '山田 太郎'); click('この名前でさがす'); wait(400)
    click('旧友として申しこむ', '#kin-qres')
    pg.fill('#kf-msg', '豊橋工業で3年間、同じクラスでした。'); click('この内容で申しこむ', '#modal'); wait(400)
    ok('G4 旧友として申しこめる', any(v['kind'] == 'friend' and v['status'] == 'asked' for v in links().values()))
    login('uidA'); tab('親戚とつながる')
    ok('G5 山田 太郎に、旧友からの申しこみが届く', '「鈴木 一郎」さんから、旧友として' in txt('#kin-inbox') and '豊橋工業' in txt('#kin-inbox'), txt('#kin-inbox'))
    click('知っている人です。つながる', '#kin-inbox'); wait(900)
    login('uidC'); wait(600)
    fl = [v for v in links().values() if v['kind'] == 'friend'][0]
    ok('G6 申しこんだ人が開くと、旧友として、そのままつながる', fl['status'] == 'accepted', fl)
    tab('親戚とつながる')
    ok('G7 「つながっている人」に、山田 太郎さんが「旧友」で出る', '山田 太郎さん' in txt('#kin-peers') and '旧友' in txt('#kin-peers'), txt('#kin-peers'))
    tab('子孫へのメッセージ'); wait(400)
    ok('G8 旧友は、「旧友だけ」のメッセージを読める。「親戚だけ」は読めない', '高校の友だち' in txt('#fnd-got') and 'ありがとう' not in txt('#fnd-got'), txt('#fnd-got'))
    tab('家系図')
    names = pg.evaluate("()=>[...document.querySelectorAll('#tree .pcard')].map(c=>c.querySelector('.nm').textContent)")
    ok('G9 旧友には、家系図は見えない', names == ['鈴木 一郎'], names)
    denied = pg.evaluate("""async()=>{const m=await import('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js');
      try{await m.getDocs(m.collection(window.__flFb.fs,'shared/uidA/people'));return 'read';}catch(e){return e.code;}}""")
    ok('G10 旧友が、保存先から家系図の写しを読もうとしても、決まりで断られる', denied == 'permission-denied', denied)

    # H. 断る、と、答えを取り消す（佐藤 次郎が鈴木 一郎に申しこみ、鈴木 一郎が断る）
    login('uidB'); tab('親戚とつながる')
    pg.fill('#kin-q', '鈴木 一郎'); click('この名前でさがす'); wait(400)
    click('旧友として申しこむ', '#kin-qres'); pg.fill('#kf-msg', '人ちがいかもしれません。'); click('この内容で申しこむ', '#modal'); wait(400)
    login('uidC'); tab('親戚とつながる')
    pg.locator('#kin-inbox .notice', has_text='佐藤 次郎').get_by_role('button', name='知らない人です').click(); wait(500)
    hl = [v for v in links().values() if v['from'] == 'uidB' and v['to'] == 'uidC'][0]
    ok('H1 「知らない人です」で、断れる', hl['status'] == 'rejected' and hl['rejectedBy'] == 'uidC', hl)
    click('答えを取り消す', '#kin-inbox'); wait(400)
    hl = [v for v in links().values() if v['from'] == 'uidB' and v['to'] == 'uidC'][0]
    ok('H2 「答えを取り消す」で、申しこみが届いた時にもどる', hl['status'] == 'asked', hl)

    # I. 山田 太郎が、佐藤 次郎さんとのつながりをやめる
    login('uidA'); tab('親戚とつながる')
    pg.set_viewport_size({'width': 390, 'height': 844}); wait(1800)
    ok('I0 スマホの幅でも、「親戚とつながる」のタブが横にはみ出さない', fits())
    pg.screenshot(path=SHOTS + 'kin_phone.png', full_page=True)
    pg.set_viewport_size({'width': 1280, 'height': 900}); wait(1800)
    pg.screenshot(path=SHOTS + 'kin_pc.png', full_page=True)
    pg.locator('#kin-peers .kin-peer', has_text='佐藤 次郎').get_by_role('button', name='つながりをやめる').click(); wait(400)
    ok('I1 やめると、15秒のあいだ「取り消す」が出る', seen('#kin-undo') and '佐藤 次郎' not in txt('#kin-peers'), txt('#kin-peers'))
    click('取り消す', '#kin-undo')
    ok('I2 「取り消す」で、つながりが元にもどる', '佐藤 次郎' in txt('#kin-peers') and any(v['kind'] == 'family' and v['status'] == 'accepted' for v in links().values()))
    pg.locator('#kin-peers .kin-peer', has_text='佐藤 次郎').get_by_role('button', name='つながりをやめる').click()
    wait(16500)
    ok('I3 15秒たつと、つながりが消え、家系図の写しを見せるのもやめる', not any(v['kind'] == 'family' for v in links().values()) and 'shared/uidA/peers/uidB' not in fs(), [k for k in fs() if k.startswith('shared/uidA/peers')])
    tab('家系図'); wait(400)
    names = pg.evaluate("()=>[...document.querySelectorAll('#tree .pcard')].map(c=>c.querySelector('.nm').textContent)")
    ok('I4 家系図から、佐藤 次郎さんの家族が消える', '佐藤 次郎' not in names and '山田 太郎' in names, names)

    # J. 見つけてもらうのをやめる
    tab('親戚とつながる')
    click('見つけてもらうのをやめる'); wait(500)
    ok('J1 索引から、山田 太郎の家系図の人が消える', not any(k.startswith('finders/') and v['uid'] == 'uidA' for k, v in fs().items()))

    real = list(logs)
    print('--- ページのエラー:', real if real else 'なし')
    ok('Z 想定していないページのエラーがない', not real, real)
    b.close()

bad = [r for r in results if not r[1]]
print('\nRESULT: %d ok, %d fail' % (len(results) - len(bad), len(bad)))
for r in bad: print('  FAIL', r[0], '::', r[2])
sys.exit(1 if bad else 0)
