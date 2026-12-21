# 本人確認の画面（docs/honnin/）と、ページの画面（docs/page/）の試験。
# Firebase の部品は、にせもの（tests/honnin/fb/*.js）に差しかえる。本物の Firebase には、つながない。
# 使い方: python3 tests/honnin/test_honnin.py   （Python と Playwright が要る。Chrome が無い時は Playwright の Chromium で動く）
# 見本の絵（スクリーンショット）は tests/honnin/out/ に書き出す。
import os, sys, json, time, base64, zlib, struct, filecmp
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
DOCS = os.path.join(ROOT, 'docs')
FB = os.path.join(HERE, 'fb')
OUT = os.path.join(HERE, 'out'); os.makedirs(OUT, exist_ok=True)
APP = 'https://natsume-png.github.io/familetter/'
DAY = 86400000
JPEG = base64.b64decode('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=')

def png(w=320, h=240):
    raw = b''.join(b'\x00' + b''.join(bytes([(x * 3) % 256, (y * 4) % 256, 150]) for x in range(w)) for y in range(h))
    ch = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + ch(b'IDAT', zlib.compress(raw)) + ch(b'IEND', b'')
PNG_FILE = os.path.join(OUT, '_test_photo.png'); open(PNG_FILE, 'wb').write(png())

results = []
def ok(name, cond, extra=''):
    results.append((name, bool(cond)))
    print(('OK   ' if cond else 'FAIL ') + name + ((' :: ' + str(extra)) if extra and not cond else ''))

TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg'}
def route(r):
    u = r.request.url.split('#')[0]
    # 公開前の鍵（docs/gate.js）は、tests/test_gate.py で試す。この試験では、中身の無いファイルを返す
    if r.request.url.split('?')[0].endswith('/gate.js'):
        return r.fulfill(status=200, content_type='text/javascript', body='')
    if u.startswith('https://www.gstatic.com/firebasejs/10.14.1/'):
        return r.fulfill(status=200, content_type='text/javascript', body=open(os.path.join(FB, u.rsplit('/', 1)[1]), encoding='utf-8').read())
    if u.startswith('https://firebasestorage.googleapis.com/'):
        return r.fulfill(status=200, content_type='image/jpeg', body=JPEG)
    if 'fonts.googleapis.com' in u or 'fonts.gstatic.com' in u:
        return r.fulfill(status=200, content_type='text/css', body='')
    if u.startswith(APP):
        rel = u[len(APP):].split('?')[0]
        if rel == '__blank': return r.fulfill(status=200, content_type='text/html', body='<!doctype html><title>x</title>')
        if rel == '' or rel.endswith('/'): rel += 'index.html'
        f = os.path.join(DOCS, rel)
        if os.path.isfile(f):
            return r.fulfill(status=200, content_type=TYPES.get(os.path.splitext(f)[1], 'application/octet-stream'), body=open(f, 'rb').read())
        return r.fulfill(status=404, body='')
    return r.abort()

def ts(ms): return {'__ts': ms}
NOW = int(time.time() * 1000)

with sync_playwright() as p:
    try: b = p.chromium.launch(channel='chrome')
    except Exception: b = p.chromium.launch()

    def new_page(width=1280, height=900, mobile=False):
        ctx = b.new_context(viewport={'width': width, 'height': height}, device_scale_factor=2, is_mobile=mobile, has_touch=mobile)
        ctx.route('**/*', route)
        pg = ctx.new_page()
        pg.errors = []
        pg.on('pageerror', lambda e: pg.errors.append(str(e)))
        return pg

    def seed(pg, user=None, fs=None, extra=None):
        pg.goto(APP + '__blank')
        pg.evaluate("([u,f,e])=>{localStorage.clear(); if(u) localStorage.setItem('__hn_user', JSON.stringify(u)); localStorage.setItem('__hn_fs', JSON.stringify(f||{})); for (const k in (e||{})) localStorage.setItem(k, e[k]);}", [user, fs, extra])

    fsdata = lambda pg: json.loads(pg.evaluate("()=>localStorage.getItem('__hn_fs')||'{}'"))
    screen = lambda pg: pg.evaluate("()=>document.documentElement.dataset.screen")
    vis = lambda pg, s: pg.evaluate("(s)=>{const e=document.querySelector(s);return !!e&&!e.closest('[hidden]')&&e.getClientRects().length>0}", s)
    wait = lambda pg, ms=300: pg.wait_for_timeout(ms)
    NATSUME = {'uid': 'natsume', 'email': 'natsume@example.com'}
    TANIN = {'uid': 'tanin', 'email': 'tanin@example.com'}

    def verified_page(uid, name, year, listed=True, extra=None):
        d = {f'verified/{uid}': {'at': NOW}, f'pages/{uid}': {'name': name, 'birthYear': year, 'title': f'{name}（{year}年生まれ）', 'maiden': '', 'listed': listed, 'hidden': False, 'status': 'alive', 'verifiedAt': NOW}}
        d.update(extra or {})
        return d

    # ---------- 計算の部品 ----------
    ok('L0 ブラウザの計算の部品（docs/honnin/logic.js）は、サーバーの物（functions/lib/honnin.js）と同じ', filecmp.cmp(os.path.join(DOCS, 'honnin', 'logic.js'), os.path.join(ROOT, 'functions', 'lib', 'honnin.js'), shallow=False))

    # ---------- 本人確認の画面 ----------
    pg = new_page()
    seed(pg)
    pg.goto(APP + 'honnin/?purpose=find'); wait(pg, 500)
    ok('H1 ログインしていない時は、ログインの案内が出る', screen(pg) == 'login' and vis(pg, '#s-login a[href="../#login"]'), screen(pg))

    seed(pg, NATSUME)
    pg.goto(APP + 'honnin/?purpose=find&back=../nenpyo/'); wait(pg, 500)
    ok('H2 本人確認がまだの人は、本名の画面から始まる', screen(pg) == 'name' and 'あなたの子孫に検索してもらう時に必要なので、本名を教えてください。' in pg.inner_text('#s-name'), screen(pg))
    ok('H2b 旧姓の欄がある', vis(pg, '#maiden'))
    ok('H2c 進み具合の1番目（本名）が、今の手順になっている', pg.evaluate("()=>document.querySelector('#steps li.now').dataset.s") == 'name')
    pg.locator('#s-name button[type=submit]').click(); wait(pg)
    ok('H3 姓と名を入れずに「次へ」を押すと、欄のすぐ下に直し方が出る', vis(pg, '#sei-err') and vis(pg, '#mei-err') and '姓を入れてください' in pg.inner_text('#sei-err') and screen(pg) == 'name')
    pg.fill('#sei', '夏目'); pg.fill('#mei', '幸明'); pg.fill('#maiden', ''); wait(pg, 100)
    ok('H4 名札の絵に、入れた名前がすぐ出る', '夏目幸明' in pg.inner_text('#plate-name'), pg.inner_text('#plate-name'))
    ok('H4b 直し方の知らせは、入れると消える', not vis(pg, '#sei-err'))
    pg.reload(); wait(pg, 500)
    ok('H5 画面を開き直しても、入れた名前は消えない', pg.input_value('#sei') == '夏目' and pg.input_value('#mei') == '幸明')
    pg.screenshot(path=os.path.join(OUT, '本人確認_1本名_パソコン.png'))
    pg.locator('#s-name button[type=submit]').click(); wait(pg, 400)
    ok('H6 「次へ」で、マイナンバーカードの画面に進み、本名が保存される', screen(pg) == 'card' and fsdata(pg).get('users/natsume/honnin/request', {}).get('sei') == '夏目', screen(pg))
    card_text = pg.inner_text('#s-card')
    ok('H7 お詫びの文が出る（夏目はんの文のまま）', '当サイトはなりすましを確実に防ぐため、マイナンバーカードの承認を必須にしています。' in card_text and 'マイナンバーカードの情報は当サイトには保管されませんが、本名と、生年月日を確認します。' in card_text)
    ok('H7b ほかの人に見せる物と、見せない物が分かる', '夏目幸明' in pg.inner_text('#show-name') and '住所' in pg.inner_text('.privacy .hide') and '誕生日の月日' in pg.inner_text('.privacy .hide'))
    pg.screenshot(path=os.path.join(OUT, '本人確認_2マイナンバーカード_パソコン.png'))
    pg.locator('#back-name').click(); wait(pg)
    ok('H8 「本名を直す」で、本名の画面にもどる', screen(pg) == 'name')
    pg.locator('#s-name button[type=submit]').click(); wait(pg, 300)
    pg.locator('#go').click(); wait(pg, 900)
    ok('H9 「マイナンバーカードで本人確認をする」を押すと、デジタル認証アプリの画面へ進む（試験では、試験用の画面）', screen(pg) == 'test' and 'test=1' in pg.url, [screen(pg), pg.url])
    ok('H9b 試験用の画面には、入れた本名が入っている', pg.input_value('#t-name') == '夏目幸明')
    pg.locator('#t-go').click(); wait(pg, 700)
    d = fsdata(pg)
    ok('H10 本人確認が済むと、完了の画面が出る', screen(pg) == 'done' and pg.inner_text('#done-title') == '夏目幸明（1972年生まれ）', [screen(pg), pg.inner_text('#done-title') if screen(pg) == 'done' else ''])
    ok('H10b 名札に「本人」の印が付く', pg.evaluate("()=>document.getElementById('seal').classList.contains('on')"))
    ok('H11 本人確認の印（verified/natsume）とページができる', 'verified/natsume' in d and d.get('pages/natsume', {}).get('title') == '夏目幸明（1972年生まれ）')
    ok('H11b ページには、誕生日の月日も住所も入っていない', '03-04' not in json.dumps(d.get('pages/natsume')) and 'address' not in json.dumps(d.get('pages/natsume')))
    ok('H11c 誕生日の月日は、本人だけが読める記録に入る', d.get('honninResults/natsume', {}).get('birthdate') == '1972-03-04')
    ok('H12 「同級生や子孫に見つけてもらう」から来た人は、検索に出す状態になる', pg.is_checked('#listed') and d['pages/natsume']['listed'] is True)
    ok('H12b 「前の画面にもどる」のボタンが、来た画面へもどる', vis(pg, '#back-link') and pg.get_attribute('#back-link', 'href') == '../nenpyo/')
    pg.screenshot(path=os.path.join(OUT, '本人確認_3完了_パソコン.png'))
    pg.locator('label[for=listed]').click(); wait(pg, 300)
    ok('H13 スイッチを押すと、検索に出さないようになる', fsdata(pg)['pages/natsume']['listed'] is False and '取り消す' in pg.inner_text('#toast'))
    pg.locator('#toast button').click(); wait(pg, 300)
    ok('H13b 「取り消す」で、元にもどる', fsdata(pg)['pages/natsume']['listed'] is True and pg.is_checked('#listed'))
    pg.goto(APP + 'honnin/?purpose=find'); wait(pg, 500)
    ok('H14 本人確認が済んだ人が開き直すと、完了の画面が出る', screen(pg) == 'done')
    ok('H14b ページのどこでも、画面の不具合が出ていない', not pg.errors, pg.errors)

    # 同じ人が、別のアカウントで、もう1つページを作ろうとした時
    keep = fsdata(pg)
    other = {k: v for k, v in keep.items() if k.startswith('identities/')}
    seed(pg, {'uid': 'nise', 'email': 'nise@example.com'}, other)
    pg.goto(APP + 'honnin/?purpose=find'); wait(pg, 500)
    pg.fill('#sei', '夏目'); pg.fill('#mei', '幸明'); pg.locator('#s-name button[type=submit]').click(); wait(pg, 300)
    pg.locator('#go').click(); wait(pg, 900)
    pg.locator('#t-go').click(); wait(pg, 700)
    ok('H15 同じマイナンバーカードで2つ目のページは作れない', screen(pg) == 'error' and 'すでにあります' in pg.inner_text('#err-title') and 'verified/nise' not in fsdata(pg), [screen(pg)])
    pg.locator('#retry').click(); wait(pg)
    ok('H15b 「もう一度やる」で、本名の画面にもどる', screen(pg) == 'name')

    # 入れた本名とマイナンバーカードの名前がちがう時
    seed(pg, {'uid': 'taka', 'email': 't@example.com'})
    pg.goto(APP + 'honnin/?purpose=pay'); wait(pg, 500)
    pg.fill('#sei', '高橋'); pg.fill('#mei', '一郎'); pg.locator('#s-name button[type=submit]').click(); wait(pg, 300)
    pg.locator('#go').click(); wait(pg, 900)
    pg.fill('#t-name', '髙橋一郎'); pg.fill('#t-birth', '1950-01-01'); pg.locator('#t-go').click(); wait(pg, 700)
    ok('H16 入れた本名とカードの名前がちがう時は、カードの名前を使い、そのことを知らせる', screen(pg) == 'done' and pg.inner_text('#done-title') == '髙橋一郎（1950年生まれ）' and '髙橋一郎' in pg.inner_text('#done-diff'))
    ok('H16b お金を払ったあとに来た人は、検索に出さない状態のまま（本人が決める）', not pg.is_checked('#listed'))

    # 準備中（デジタル庁との契約の前）
    seed(pg, NATSUME, {}, {'__hn_not_configured': '1'})
    pg.goto(APP + 'honnin/?purpose=find'); wait(pg, 500)
    pg.fill('#sei', '夏目'); pg.fill('#mei', '幸明'); pg.locator('#s-name button[type=submit]').click(); wait(pg, 300)
    pg.locator('#go').click(); wait(pg, 600)
    ok('H17 デジタル庁との契約の前は、「準備中です」と出る', screen(pg) == 'error' and '準備中' in pg.inner_text('#err-title'), screen(pg))

    # お金を払った人の期限
    seed(pg, NATSUME, {'users/natsume/meta/plan': {'firstPaidAt': NOW - 10 * DAY}})
    pg.goto(APP + 'honnin/?purpose=pay'); wait(pg, 600)
    ok('H18 お金を払って10日たった人には、「あと20日」と期限が出る', vis(pg, '#due') and 'あと20日' in pg.inner_text('#due'), pg.inner_text('#due') if vis(pg, '#due') else '')
    seed(pg, NATSUME, {'honninDue/natsume': {'paidAt': NOW - 31 * DAY}})
    pg.goto(APP + 'honnin/?purpose=pay'); wait(pg, 600)
    ok('H18b 期限を過ぎた人には、「過ぎています」と出る', vis(pg, '#due') and '過ぎています' in pg.inner_text('#due'))
    seed(pg, NATSUME)
    pg.goto(APP + 'honnin/?purpose=find&error=cancelled'); wait(pg, 500)
    ok('H19 デジタル認証アプリで取り消した時は、そのことと、次にやることが出る', screen(pg) == 'error' and '取り消され' in pg.inner_text('#err-title'))
    pg.goto(APP + 'honnin/?purpose=find&back=https://evil.example/'); wait(pg, 500)
    ok('H19b ほかのサイトへの「もどる」は受け付けない', pg.get_attribute('#later1', 'href') == '../')
    pg.context.close()

    # ---------- 自分のページ ----------
    pg = new_page()
    seed(pg, NATSUME, {'users/natsume/honnin/request': {'sei': '夏目', 'mei': '幸明', 'maiden': ''}})
    pg.goto(APP + 'page/'); wait(pg, 600)
    ok('P1 本人確認がまだの人には、本人確認の案内が出る', vis(pg, '#m-cta') and pg.inner_text('#m-title') == '夏目幸明' and not vis(pg, '#m-settings'))
    ok('P1b 何も入っていない時は、最初にやることのボタンが出る', vis(pg, '#m-empty') and vis(pg, '#empty-photo'))
    pg.locator('#add-letter').click(); pg.fill('#letter-text', 'この手紙を読んでいるあなたへ。'); pg.locator('#letter-form button[type=submit]').click(); wait(pg, 500)
    d = fsdata(pg); its = [k for k in d if k.startswith('pages/natsume/items/')]
    ok('P2 手紙を入れると、一覧に出て、「あと30日は消せます」と出る', len(its) == 1 and 'あと30日は消せます' in pg.inner_text('#m-items') and '手紙1通' in pg.inner_text('#m-count'), pg.inner_text('#m-items'))
    pg.set_input_files('#photo-file', PNG_FILE); wait(pg, 600)
    ok('P3 写真を選ぶと、説明を入れる欄が出る', vis(pg, '#photo-form'))
    pg.fill('#photo-cap', '1978年、豊橋の家の前で'); pg.locator('#photo-save').click(); wait(pg, 700)
    d = fsdata(pg); photos = [v for k, v in d.items() if k.startswith('pages/natsume/items/') and v.get('kind') == 'photo']
    ok('P3b 写真を入れると、写真が保存され、一覧に出る', len(photos) == 1 and photos[0]['path'].endswith('.jpg') and '写真1枚、手紙1通' in pg.inner_text('#m-count'), pg.inner_text('#m-count'))
    pg.locator('#m-items .del').first.click(); wait(pg, 300)
    ok('P4 「削除」を押すと、すぐ一覧から消え、「取り消す」が出る', pg.locator('#m-items li').count() == 1 and '取り消す' in pg.inner_text('#toast'))
    pg.locator('#toast button').click(); wait(pg, 300)
    ok('P4b 「取り消す」で、元にもどる（消していない）', pg.locator('#m-items li').count() == 2 and len([k for k in fsdata(pg) if k.startswith('pages/natsume/items/')]) == 2)
    pg.locator('#m-items .del').first.click(); wait(pg, 15800)
    ok('P4c 15秒たつと、本当に消える', len([k for k in fsdata(pg) if k.startswith('pages/natsume/items/')]) == 1)
    pg.context.close()

    # 30日を過ぎた物
    pg = new_page()
    items = {
        'pages/natsume/items/old': {'kind': 'letter', 'text': '31日前に入れた手紙', 'createdAt': ts(NOW - 31 * DAY), 'hidden': False},
        'pages/natsume/items/arc': {'kind': 'letter', 'text': '100年保管に移した手紙', 'createdAt': ts(NOW - 40 * DAY), 'hidden': False, 'archived': True},
        'pages/natsume/items/new': {'kind': 'photo', 'path': 'pages/natsume/items/new.jpg', 'text': '母と', 'createdAt': ts(NOW - 2 * DAY), 'hidden': False},
        'pages/natsume/items/hid': {'kind': 'letter', 'text': '申し立てで止めた手紙', 'createdAt': ts(NOW - 1 * DAY), 'hidden': True},
    }
    seed(pg, NATSUME, verified_page('natsume', '夏目幸明', 1972, extra=items), {'__hn_st': json.dumps({'pages/natsume/items/new.jpg': {'size': 10}})})
    pg.goto(APP + 'page/'); wait(pg, 700)
    txt = pg.inner_text('#m-items')
    ok('P5 本人確認が済んだ人のページの名前は「夏目幸明（1972年生まれ）」', pg.inner_text('#m-title') == '夏目幸明（1972年生まれ）' and vis(pg, '#m-seal') and not vis(pg, '#m-cta'))
    ok('P6 30日を過ぎた物は「100年保管に移りました」と出て、削除のボタンが無い', txt.count('100年保管に移りました') == 2, txt)
    ok('P6b 2日前の写真は「あと28日は消せます」', 'あと28日は消せます' in txt, txt)
    ok('P6c 申し立てで止めた物は、そのことが本人に分かる', 'なりすましの申し立てがあったため' in txt)
    ok('P6d 削除のボタンは、消せる物の数だけ', pg.locator('#m-items .del').count() == 2, pg.locator('#m-items .del').count())
    pg.fill('#m-maiden', '佐藤'); wait(pg, 1200)
    ok('P7 旧姓を入れると、自動で保存される', fsdata(pg)['pages/natsume']['maiden'] == '佐藤' and '保存しました' in pg.inner_text('#m-maiden-hint'))
    pg.screenshot(path=os.path.join(OUT, '自分のページ_パソコン.png'), full_page=True)
    pg.context.close()

    # 本人確認がまだで、30日を過ぎた物
    pg = new_page()
    seed(pg, NATSUME, {'pages/natsume/items/old': {'kind': 'letter', 'text': '31日前', 'createdAt': ts(NOW - 31 * DAY), 'hidden': False}})
    pg.goto(APP + 'page/'); wait(pg, 600)
    ok('P8 本人確認がまだの人の物は、30日を過ぎても消せて、「本人確認が済むと、100年保管に移ります」と出る', '本人確認が済むと' in pg.inner_text('#m-items') and pg.locator('#m-items .del').count() == 1)
    pg.context.close()

    # 亡くなったという届け出
    pg = new_page()
    seed(pg, NATSUME, verified_page('natsume', '夏目幸明', 1972, extra={'deathReports/natsume': {'reporter': 'itoko', 'relation': 'いとこ', 'createdAt': ts(NOW - 3 * DAY)}}))
    pg.goto(APP + 'page/'); wait(pg, 600)
    ok('P9 亡くなったという届け出があると、本人に知らせが出る', vis(pg, '#death') and 'いとこ' in pg.inner_text('#death'))
    pg.locator('#alive').click(); wait(pg, 400)
    ok('P9b 「私は生きています」で、届け出が取り消される', 'deathReports/natsume' not in fsdata(pg) and not vis(pg, '#death'))
    seed(pg, NATSUME, verified_page('natsume', '夏目幸明', 1972, extra={'pages/natsume': {'name': '夏目幸明', 'birthYear': 1972, 'title': '夏目幸明（1972年生まれ）', 'listed': True, 'hidden': False, 'status': 'deceased'}}))
    pg.goto(APP + 'page/'); wait(pg, 600)
    ok('P10 閉じられたページには、写真も手紙も足せない', vis(pg, '#closed') and not vis(pg, '#add'))
    pg.context.close()

    # ---------- ほかの人のページ ----------
    pg = new_page()
    base = verified_page('natsume', '夏目幸明', 1972, extra={
        'pages/natsume/items/a': {'kind': 'letter', 'text': '子孫へ', 'createdAt': ts(NOW - DAY), 'hidden': False},
        'pages/natsume/items/h': {'kind': 'letter', 'text': '止めた手紙', 'createdAt': ts(NOW - DAY), 'hidden': True},
    })
    base.update(verified_page('tanin', '夏目花子', 1975))
    seed(pg, TANIN, base)
    pg.goto(APP + 'page/?u=natsume'); wait(pg, 700)
    ok('O1 ほかの人のページには、名前と、申し立てで止めていない物だけが出る', pg.inner_text('#o-title') == '夏目幸明（1972年生まれ）' and '子孫へ' in pg.inner_text('#o-items') and '止めた手紙' not in pg.inner_text('#o-items'))
    ok('O1b ほかの人のページには、削除のボタンが無い', pg.locator('#o-items .del').count() == 0)
    pg.locator('#o-items .rep-btn').first.click(); wait(pg)
    pg.fill('#report-text', 'この手紙は、私の父が書いた物ではありません。'); pg.locator('#report-form button[type=submit]').click(); wait(pg, 400)
    reps = [v for k, v in fsdata(pg).items() if k.startswith('reports/')]
    ok('O2 なりすましを申し立てると、申し立てが届く', len(reps) == 1 and reps[0]['itemId'] == 'a' and reps[0]['reporter'] == 'tanin')
    pg.locator('#toast button').click(); wait(pg, 400)
    ok('O2b 「取り消す」で、申し立てを取り消せる', not [k for k in fsdata(pg) if k.startswith('reports/')])
    pg.screenshot(path=os.path.join(OUT, 'ほかの人のページ_パソコン.png'), full_page=True)
    ok('O3 本人確認をした人には、「亡くなったことを届け出る」が出る', vis(pg, '#o-dead'))
    pg.locator('#o-dead').click(); pg.locator('#dead-form button[type=submit]').click(); wait(pg)
    ok('O3b 関係を選ばずに届け出ると、直し方が出る', vis(pg, '#dead-err'))
    pg.select_option('#dead-rel', 'いとこ'); pg.locator('#dead-form button[type=submit]').click(); wait(pg, 400)
    ok('O3c 届け出が届く', fsdata(pg).get('deathReports/natsume', {}).get('relation') == 'いとこ')
    pg.locator('#toast button').click(); wait(pg, 400)
    ok('O3d 届け出も、「取り消す」で取り消せる', 'deathReports/natsume' not in fsdata(pg))
    base['pages/natsume']['listed'] = False
    seed(pg, TANIN, base)
    pg.goto(APP + 'page/?u=natsume'); wait(pg, 600)
    ok('O4 検索に出していないページは、ほかの人には見えない', vis(pg, '#v-none'))
    base['pages/natsume']['listed'] = True
    del base['verified/natsume']
    seed(pg, TANIN, base)
    pg.goto(APP + 'page/?u=natsume'); wait(pg, 600)
    ok('O5 本人確認をしてへん人のページは、ほかの人には見えない', vis(pg, '#v-none'))
    ok('O6 ほかの人のページで、画面の不具合が出ていない', not pg.errors, pg.errors)
    pg.context.close()

    # ---------- スマホの幅 ----------
    pg = new_page(390, 844, True)
    seed(pg, NATSUME, {'users/natsume/meta/plan': {'firstPaidAt': NOW - 10 * DAY}})
    pg.goto(APP + 'honnin/?purpose=find'); wait(pg, 600)
    pg.fill('#sei', '夏目'); pg.fill('#mei', '幸明'); wait(pg, 100)
    sw = pg.evaluate("()=>document.documentElement.scrollWidth")
    ok('M1 スマホの幅でも、横にはみ出さない', sw <= 390, sw)
    pg.screenshot(path=os.path.join(OUT, '本人確認_1本名_スマホ.png'), full_page=True)
    pg.locator('#s-name button[type=submit]').click(); wait(pg, 400)
    pg.screenshot(path=os.path.join(OUT, '本人確認_2マイナンバーカード_スマホ.png'), full_page=True)
    bb = pg.locator('#go').bounding_box()
    ok('M2 スマホの幅でも、「マイナンバーカードで本人確認をする」は画面の幅いっぱいの大きいボタン', bb and bb['width'] > 300 and bb['height'] >= 60, bb)
    pg.locator('#go').click(); wait(pg, 900); pg.locator('#t-go').click(); wait(pg, 800)
    pg.screenshot(path=os.path.join(OUT, '本人確認_3完了_スマホ.png'), full_page=True)
    ok('M3 スマホの幅でも、本人確認が最後まで済む', screen(pg) == 'done')
    pg.goto(APP + 'page/'); wait(pg, 700)
    pg.locator('#add-letter').click(); pg.fill('#letter-text', 'この手紙を読んでいるあなたへ。\nわたしが生まれた1972年は、沖縄が日本に戻った年でした。'); pg.locator('#letter-form button[type=submit]').click(); wait(pg, 600)
    sw = pg.evaluate("()=>document.documentElement.scrollWidth")
    ok('M4 スマホの幅の自分のページも、横にはみ出さない', sw <= 390, sw)
    pg.screenshot(path=os.path.join(OUT, '自分のページ_スマホ.png'), full_page=True)
    ok('M5 スマホの幅で、画面の不具合が出ていない', not pg.errors, pg.errors)
    pg.context.close()
    b.close()

os.remove(PNG_FILE)
bad = [n for n, c in results if not c]
print(f'\n{len(results) - len(bad)} / {len(results)} 通った')
sys.exit(1 if bad else 0)
