# 本番の最初の版の試験。Firebase の部品は、にせもの（/home/claude/gs-test/fb/*.js）に差しかえる。
# 使い方: python3 tests/test_login_and_save.py   （Python と Playwright と Chrome が要る）
import sys, os, base64, json
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
HTML = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'docs', 'index.html')
FB = os.path.join(HERE, 'fb') + os.sep
FB13 = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fb13') + '/'
IMG = os.path.join(os.path.dirname(os.path.abspath(HTML)), 'img') + os.sep
ORIGIN = 'https://natsume-png.github.io'
APP = ORIGIN + '/familetter/'
OUT = os.path.join(HERE, 'out') + os.sep
os.makedirs(OUT, exist_ok=True)
JPEG = base64.b64decode('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=')
import zlib, struct
def _png(w=64, h=48):
    raw = b''.join(b'\x00' + bytes([(x * 4) % 256, (y * 5) % 256, 120]) * 1 if False else b'\x00' + b''.join(bytes([(x * 4) % 256, (y * 5) % 256, 120]) for x in range(w)) for y in range(h))
    def chunk(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')
PNG = _png()

results = []
def ok(name, cond, extra=''):
    results.append((name, bool(cond), extra))
    print(('OK   ' if cond else 'FAIL ') + name + ((' :: ' + str(extra)) if extra and not cond else ''))

def route(r):
    u = r.request.url
    # 公開前の鍵（docs/gate.js）は、tests/test_gate.py で試す。この試験では、中身の無いファイルを返す
    if r.request.url.split('?')[0].endswith('/gate.js'):
        return r.fulfill(status=200, content_type='text/javascript', body='')
    if u.startswith('https://www.gstatic.com/firebasejs/10.14.1/'):
        name = u.rsplit('/', 1)[1]
        return r.fulfill(status=200, content_type='text/javascript', body=open(FB + name, encoding='utf-8').read())
    if u.startswith('https://www.gstatic.com/firebasejs/13.5.1/'):
        name = u.rsplit('/', 1)[1]
        return r.fulfill(status=200, content_type='text/javascript', body=open(FB13 + name, encoding='utf-8').read())
    if u.split('?')[0].split('#')[0] == APP or u.split('?')[0].split('#')[0] == APP + 'index.html':
        return r.fulfill(status=200, content_type='text/html; charset=utf-8', body=open(HTML, encoding='utf-8').read())
    if u.split('?')[0].split('#')[0].startswith(APP + 'img/'):
        f = IMG + u.split('?')[0].split('#')[0].rsplit('/', 1)[1]
        if os.path.exists(f):
            return r.fulfill(status=200, content_type='image/png' if f.endswith('.png') else 'image/jpeg', body=open(f, 'rb').read())
        return r.fulfill(status=404, body='')
    if u.split('?')[0].split('#')[0].startswith(APP + 'top/'):
        f = os.path.join(os.path.dirname(os.path.abspath(HTML)), 'top', u.split('?')[0].split('#')[0].rsplit('/', 1)[1])
        types = {'.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.woff': 'font/woff'}
        return r.fulfill(status=200, content_type=types[os.path.splitext(f)[1]], body=open(f, 'rb').read())
    # 料金と残りの量（docs/plan/）は、tests/test_plan.py で試す。この試験では、無料の上限を外すために、中身の無いファイルを返す
    if u.split('?')[0].startswith(APP + 'plan/') and u.split('?')[0].endswith('.js'):
        return r.fulfill(status=200, content_type='text/javascript', body='')
    if u.split('?')[0].split('#')[0].startswith(APP + 'connect/'):
        f = os.path.join(os.path.dirname(os.path.abspath(HTML)), 'connect', u.split('?')[0].split('#')[0].rsplit('/', 1)[1])
        if os.path.exists(f):
            return r.fulfill(status=200, content_type='text/css' if f.endswith('.css') else 'text/javascript', body=open(f, encoding='utf-8').read())
        return r.fulfill(status=404, body='')
    if u.startswith('https://firebasestorage.googleapis.com/'):
        return r.fulfill(status=200, content_type='image/jpeg', body=JPEG)
    if 'fonts.googleapis.com' in u or 'fonts.gstatic.com' in u:
        return r.fulfill(status=200, content_type='text/css', body='')
    return r.abort()

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    ctx = b.new_context(viewport={'width': 1280, 'height': 900})
    ctx.route('**/*', route)
    # ログインしている人にもトップページを見せる動きは、最後の Y で試す。ほかの試験では、すぐにログインしたあとの画面を出す
    ctx.add_init_script("window.FL_AFTER_LOGIN=''")
    pg = ctx.new_page()
    logs = []
    pg.on('pageerror', lambda e: logs.append('PAGEERR ' + str(e)))
    pg.on('console', lambda m: m.type == 'error' and logs.append('CONSOLE ' + m.text))
    shown = lambda: pg.evaluate("()=>['load','mail','sent','ask','phone','code'].filter(x=>!document.getElementById('g-'+x).hidden).join(',')")
    gate_hidden = lambda: pg.evaluate("()=>document.getElementById('gate').hidden")
    gerr = lambda: pg.inner_text('#g-err')
    banner = lambda: pg.evaluate("()=>{const b=document.getElementById('banner');return b.hidden?'':b.textContent}")
    fs = lambda: json.loads(pg.evaluate("()=>localStorage.getItem('__fake_fs')||'{}'"))
    wait = lambda ms=250: pg.wait_for_timeout(ms)
    # 画面の切りかえの記録。landing＝トップページ、gate＝入会とログインの画面、app＝ログインしたあとの画面
    ctx.add_init_script("""window.__views=[];(function watch(){const d=document.documentElement;
      if(!d){new MutationObserver((m,o)=>{if(document.documentElement){o.disconnect();watch();}}).observe(document,{childList:true});return;}
      const push=()=>window.__views.push(d.getAttribute('data-view'));if(d.hasAttribute('data-view'))push();
      new MutationObserver(push).observe(d,{attributes:true,attributeFilter:['data-view']});})();""")
    view_of = lambda page: page.evaluate("()=>document.documentElement.getAttribute('data-view')")
    views_of = lambda page: page.evaluate("()=>window.__views")
    seen = lambda page, sel: page.evaluate("(s)=>{const e=document.querySelector(s);return !!e&&e.offsetParent!==null}", sel)
    top_page = lambda page: view_of(page) == 'landing' and seen(page, '#landing h1') and not seen(page, '#gate .sheet') and not seen(page, 'body>header.top') and not seen(page, 'body>main')
    mail_page = lambda page: view_of(page) == 'gate' and seen(page, '#g-email') and not seen(page, '#landing')
    def to_mail(page):
        page.locator('#landing a', has_text='ログイン').click(); page.wait_for_timeout(250)

    # A. 初めて開く
    pg.goto(APP); wait(400)
    ok('A0 最初はトップページ', top_page(pg) and set(views_of(pg)) == {'landing'}, [view_of(pg), views_of(pg)])
    ok('A0b トップページの見出しが「生きた証を伝えるSNS」で、赤茶のボタンが4つある', pg.inner_text('#landing h1').replace('\n', '') == '生きた証を伝えるSNS' and [x.strip() for x in pg.locator('#landing .feature-body .button').all_inner_texts()] == ['写真と手紙を残す', '家系図をつくる', '自分史をつくる', 'つながりを見つける'])
    pg.evaluate("()=>document.querySelectorAll('#landing img').forEach(i=>i.loading='eager')"); wait(600)
    ok('A0c トップページの写真とロゴが、全部出る', pg.evaluate("()=>[...document.querySelectorAll('#landing img')].every(i=>i.complete&&i.naturalWidth>0)"))
    ok('A0d 明朝体のフォントが読みこまれる', pg.evaluate("()=>[...document.fonts].some(f=>f.family==='MemoryMincho'&&f.status==='loaded')"))
    pg.locator('#landing a', has_text='ログイン').click(); wait()
    ok('A1 「ログイン」を押すと、メールアドレスの画面が出る', shown() == 'mail' and not gate_hidden() and mail_page(pg) and pg.url == APP + '#login', [shown(), view_of(pg), pg.url])
    ok('A1b メールアドレスの欄に、すぐ打てる', pg.evaluate("()=>document.activeElement&&document.activeElement.id") == 'g-email', pg.evaluate("()=>document.activeElement&&document.activeElement.id"))
    pg.locator('#g-mail a.g-top').click(); wait()
    ok('A1c 「トップページにもどる」を押すと、トップページにもどる', top_page(pg), [view_of(pg), pg.url])
    pg.locator('#landing a', has_text='はじめる').first.click(); wait()
    ok('A1d 「はじめる」を押すと、メールアドレスの画面が出る', mail_page(pg) and shown() == 'mail', [shown(), view_of(pg)])
    pg.go_back(); wait()
    ok('A1e ブラウザの「戻る」で、トップページにもどる', top_page(pg), [view_of(pg), pg.url])
    pg.go_forward(); wait()
    ok('A1f ブラウザの「進む」で、メールアドレスの画面にもどる', mail_page(pg), [view_of(pg), pg.url])
    pg.go_back(); wait()
    pg.locator('#landing a', has_text='家系図をつくる').click(); wait()
    ok('A1g 「家系図をつくる」を押すと、メールアドレスの画面が出る', mail_page(pg) and shown() == 'mail', [shown(), view_of(pg)])
    ok('A2 ログイン前は「保存先につながりませんでした」が出ない', banner() == '', banner())
    pg.fill('#g-email', 'abc'); pg.click('#g-send'); wait()
    ok('A3 形のおかしいメールアドレスで言葉が出る', 'メールアドレスの形' in gerr(), gerr())
    pg.fill('#g-email', 'taro@example.com'); pg.click('#g-send'); wait()
    ok('A4 メールを送った画面', shown() == 'sent' and 'taro@example.com' in pg.inner_text('#g-sent-text'), shown())
    sent = pg.evaluate("()=>window.__sent")
    ok('A5 リンクのもどり先が、このページ', sent and sent[0]['url'] == APP, sent)

    # B. メールのリンクを押す（同じブラウザ）
    pg.goto(APP + '?apiKey=k&oobCode=c1&mode=signIn&lang=ja'); wait(500)
    ok('B1 携帯電話の番号を聞かずに、ログインしたあとの画面に入る', view_of(pg) == 'app' and not seen(pg, '#g-tel') and not seen(pg, '#g-otp'), shown() + ' / ' + gerr())
    ok('B1b メールのリンクから来た時は、トップページを出さない', 'landing' not in views_of(pg), views_of(pg))
    ok('B2 アドレスから、リンクの文字が消える（前に押した「家系図をつくる」の続きの画面になる）', pg.url == APP + '#app-tree', pg.url)
    ok('B3 携帯電話の番号は、登録しない', pg.evaluate("()=>JSON.parse(localStorage.getItem('__fake_auth')).users['taro@example.com'].factors.length") == 0)

    ok('D2 入会できて、ログインの画面が消える', gate_hidden() and view_of(pg) == 'app' and not seen(pg, '#landing') and seen(pg, 'body>header.top'), shown() + ' / ' + gerr())
    ok('D3 上にメールアドレスと「ログアウトする」が出る', pg.inner_text('#me-mail') == 'taro@example.com' and pg.is_visible('#logout'))
    ok('D4 注意の帯が出ていない', banner() == '', banner())

    # E. 自分を登録する
    pg.get_by_role('button', name='自分を登録する', exact=True).click(); wait(150)
    ok('E0 自分を登録する画面には、「亡くなっている」の欄が無い', pg.locator('#f-dead').count() == 0 and pg.locator('#f-dy').count() == 0 and pg.is_visible('#f-by'))
    pg.fill('#f-name', '山田 太郎'); pg.fill('#f-by', '1970'); pg.check('#f-sex-m')
    pg.locator('#modal .sheet .btn.main').click(); wait(400)
    d = fs(); keys = sorted(d.keys())
    ok('E1 人の登録が、自分の uid の下に保存される', any(k.startswith('users/uid1/people/') for k in keys) and 'users/uid1/meta/app' in keys, keys)
    ok('E2 家系図に名前が出る', pg.locator('#tree .pcard', has_text='山田 太郎').count() == 1)
    ok('E3 注意の帯が出ていない', banner() == '', banner())

    # F. 母を写真つきで足す
    pg.get_by_role('button', name='母を足す', exact=True).click(); wait(150)
    ok('F00 親戚を足す画面には、「亡くなっている」の欄がある', pg.is_visible('#f-dead'))
    pg.fill('#f-name', '山田 花子'); pg.fill('#f-by', '1945')
    pg.set_input_files('#f-photo', {'name': 'a.png', 'mimeType': 'image/png', 'buffer': PNG}); wait(600)
    ok('F0 写真を読めた', pg.locator('#modal .err').inner_text() == '', pg.locator('#modal .err').inner_text())
    pg.locator('#modal .sheet .btn.main').click(); wait(600)
    up = pg.evaluate("()=>window.__uploads")
    ok('F1 写真が、自分の uid の photos の下に JPEG で置かれる', up and up[0]['path'].startswith('users/uid1/photos/') and up[0]['path'].endswith('.jpg') and up[0]['type'] == 'image/jpeg', up)
    d = fs(); mom = [v for k, v in d.items() if '/people/' in k and v.get('name') == '山田 花子']
    ok('F2 母の登録に、写真の場所が入る', mom and mom[0]['photo'].startswith('https://firebasestorage.googleapis.com/'), mom)
    ok('F3 注意の帯が出ていない', banner() == '', banner())
    pg.screenshot(path=OUT + 'prod_tree.png', full_page=True)

    # G. 開き直す
    pg.goto(APP); wait(600)
    ok('G1 開き直しても、ログインしたまま', gate_hidden() and view_of(pg) == 'app', shown())
    ok('G1b ログインしている人が開き直した時は、トップページを出さない', 'landing' not in views_of(pg), views_of(pg))
    ok('G2 開き直しても、2人が出る', pg.locator('#tree .pcard').count() == 2, pg.locator('#tree .pcard').count())
    ok('G3 注意の帯が出ていない', banner() == '', banner())

    # H. 日誌と、子孫へのメッセージ
    pg.locator('.tabs button', has_text='日誌').click(); wait(150)
    pg.fill('#j-text', '今日は、母の話を聞いた。'); pg.click('#j-add'); wait(300)
    pg.locator('.tabs button', has_text='子孫へのメッセージ').click(); wait(150)
    pg.select_option('#l-to', '*'); pg.fill('#l-name', '最初の孫'); pg.check('#l-kind-later'); pg.select_option('#l-years', '20'); pg.fill('#l-text', '二十歳、おめでとう。'); pg.click('#l-add'); wait(300)
    d = fs()
    ok('H1 日誌が保存される', any('/journal/' in k for k in d), sorted(d.keys()))
    ok('H2 メッセージが保存される', any('/letters/' in k for k in d), sorted(d.keys()))
    ok('H3 注意の帯が出ていない', banner() == '', banner())
    pg.screenshot(path=OUT + 'prod_letter.png', full_page=True)

    # I. ログアウト
    pg.click('#logout'); wait(600)
    ok('I1 ログアウトすると、トップページにもどる', top_page(pg) and set(views_of(pg)) == {'landing'}, [view_of(pg), views_of(pg)])
    ok('I2 ログアウトしたあとは、家系図が見えない', pg.locator('#tree .pcard').count() == 0, pg.locator('#tree .pcard').count())

    # J. 前に携帯電話の番号を登録した人（夏目はんの前のアカウントと同じ形）は、2回目のログインで、番号を打つ画面になる
    pg.evaluate("()=>{const a=JSON.parse(localStorage.getItem('__fake_auth'));a.users['taro@example.com'].factors=[{factorId:'phone',displayName:'携帯電話',phoneNumber:'+819012345678'}];localStorage.setItem('__fake_auth',JSON.stringify(a));}")
    to_mail(pg)
    pg.fill('#g-email', 'taro@example.com'); pg.click('#g-send'); wait()
    pg.goto(APP + '?apiKey=k&oobCode=c2&mode=signIn&lang=ja'); wait(500)
    ok('J1 2回目は、すぐ番号を打つ画面になる', shown() == 'code' and '+819012345678' in pg.inner_text('#g-code-text'), shown() + ' / ' + gerr())
    pg.fill('#g-otp', '123456'); pg.click('#g-code-ok'); wait(600)
    ok('J2 番号を確かめたあと、アプリの画面へ進む', gate_hidden(), shown() + ' / ' + gerr())
    ok('J3 前に登録した2人が出る', pg.locator('#tree .pcard').count() == 2, pg.locator('#tree .pcard').count())
    ok('J4 注意の帯が出ていない', banner() == '', banner())
    ok('J5 アドレスから、リンクの文字が消える', pg.url == APP, pg.url)

    # K. リンクを、別のブラウザで開いた時（メールアドレスを打ち直す）
    pg.click('#logout'); wait(500)
    to_mail(pg)
    pg.fill('#g-email', 'taro@example.com'); pg.click('#g-send'); wait()
    pg.evaluate("()=>localStorage.removeItem('gs-mail')")
    pg.goto(APP + '?apiKey=k&oobCode=c3&mode=signIn&lang=ja'); wait(500)
    ok('K1 メールアドレスを打ち直す画面', shown() == 'ask', shown())
    pg.fill('#g-email2', 'jiro@example.com'); pg.click('#g-ask-ok'); wait(400)
    ok('K2 違うメールアドレスで言葉が出て、同じ画面のまま', shown() == 'ask' and 'メールアドレスが違います' in gerr(), shown() + ' / ' + gerr())
    pg.fill('#g-email2', 'taro@example.com'); pg.click('#g-ask-ok'); wait(500)
    ok('K3 正しいメールアドレスで、番号を打つ画面へ進む', shown() == 'code', shown() + ' / ' + gerr())
    pg.click('#g-code-back'); wait(400)
    ok('K4 「最初からやり直す」で、メールアドレスの画面にもどる', shown() == 'mail' and mail_page(pg), [shown(), view_of(pg)])

    # L. 写真つきの人を消す
    pg.fill('#g-email', 'taro@example.com'); pg.click('#g-send'); wait()
    pg.goto(APP + '?apiKey=k&oobCode=c4&mode=signIn&lang=ja'); wait(500)
    pg.fill('#g-otp', '123456'); pg.click('#g-code-ok'); wait(600)
    pg.locator('#tree .pcard', has_text='山田 花子').first.click(); wait(150)
    pg.get_by_role('button', name='この人を消す', exact=True).click(); wait(250)
    btns = pg.evaluate("()=>[...document.querySelectorAll('button')].filter(b=>b.offsetParent).map(b=>b.innerText.trim())")
    if pg.get_by_role('button', name='消す', exact=True).count():
        pg.get_by_role('button', name='消す', exact=True).click(); wait(500)
    dl = pg.evaluate("()=>window.__deleted")
    ok('L1 人を消すと、写真も消える', bool(dl) and dl[0].startswith('users/uid1/photos/'), {'deleted': dl, 'buttons': btns})
    ok('L2 人を消すと、1人になる', pg.locator('#tree .pcard').count() == 1, pg.locator('#tree .pcard').count())

    # M. 別の会員は、ほかの会員の内容を読めない（にせものの決まりで確かめる）
    pg.click('#logout'); wait(500)
    to_mail(pg)
    pg.fill('#g-email', 'jiro@example.com'); pg.click('#g-send'); wait()
    pg.goto(APP + '?apiKey=k&oobCode=c5&mode=signIn&lang=ja'); wait(500)
    ok('M1 別の人も、携帯電話の番号を聞かずに、ログインしたあとの画面に入る', gate_hidden() and view_of(pg) == 'app', shown() + ' / ' + gerr())
    ok('M3 別の人の家系図は、空から始まる', gate_hidden() and pg.locator('#tree .pcard').count() == 0, pg.locator('#tree .pcard').count())
    ok('M4 注意の帯が出ていない', banner() == '', banner())

    # N. 本人を登録する前の言葉
    pg.locator('.tabs button', has_text='日誌').click(); wait(150)
    jl = pg.inner_text('#j-lead')
    ok('N1 日誌の説明が「あなたの日誌です」で始まる', jl.startswith('あなたの日誌です') and 'あなたさん' not in jl, jl)
    ok('N2 日誌の例に、地名が入っていない', '豊橋' not in pg.get_attribute('#j-text', 'placeholder'), pg.get_attribute('#j-text', 'placeholder'))
    pg.locator('.tabs button', has_text='子孫へのメッセージ').click(); wait(150)
    ll = pg.inner_text('#l-lead')
    ok('N3 子孫へのメッセージの説明に「あなたさん」がない', ll.startswith('あなたが、') and 'あなたさん' not in ll, ll)
    pg.locator('.tabs button', has_text='家系図').click(); wait(150)
    ok('N4 最初の画面に、写真の説明がある', '写真を付けられます' in pg.inner_text('#tree'), pg.inner_text('#tree'))
    pg.screenshot(path=OUT + 'prod_first.png')

    # O. 右の欄から、写真を付ける・替える
    people = lambda nm: [v for k, v in fs().items() if k.startswith('users/uid2/people/') and v.get('name') == nm]
    ups = lambda: pg.evaluate("()=>window.__uploads||[]")
    dels = lambda: pg.evaluate("()=>window.__deleted||[]")
    pic = lambda nm: {'name': nm, 'mimeType': 'image/png', 'buffer': PNG}
    pg.get_by_role('button', name='自分を登録する', exact=True).click(); wait(150)
    pg.fill('#f-name', '鈴木 次郎'); pg.fill('#f-by', '1972'); pg.check('#f-sex-m')
    ok('O0 自分を登録する画面の、写真の説明が「あなたの写真」', 'あなたの写真を、1枚付けられます' in pg.inner_text('#modal'), pg.inner_text('#modal'))
    pg.locator('#modal .sheet .btn.main').click(); wait(400)
    ok('O1 登録したあと、右の欄に「写真を付ける」が出る', pg.get_by_role('button', name='写真を付ける', exact=True).count() == 1)
    pg.screenshot(path=OUT + 'prod_self.png')
    n_up = len(ups())
    pg.set_input_files('#d-photo', pic('me.png')); wait(700)
    me = people('鈴木 次郎')
    ok('O2 右の欄から付けた写真が、保存される', len(ups()) == n_up + 1 and me and me[0]['photo'].startswith('https://firebasestorage.googleapis.com/'), {'up': ups(), 'me': me})
    ok('O3 家系図の本人の札に、写真が出る', pg.locator('#tree .pcard .av img').count() == 1)
    ok('O4 ボタンが「写真を替える」に変わる', pg.get_by_role('button', name='写真を替える', exact=True).count() == 1 and pg.get_by_role('button', name='写真を付ける', exact=True).count() == 0)
    pg.get_by_role('button', name='写真を大きく見る', exact=True).click(); wait(200)
    big = pg.locator('#modal img.bigphoto')
    ok('O4b 「写真を大きく見る」を押すと、名前と大きな写真が出る', big.count() == 1 and big.get_attribute('src') == me[0]['photo'] and '鈴木 次郎' in pg.inner_text('#modal'), pg.inner_text('#modal'))
    pg.get_by_role('button', name='閉じる', exact=True).click(); wait(150)
    ok('O4c 「閉じる」を押すと、大きな写真が消える', pg.evaluate("()=>document.getElementById('modal').hidden"))
    first = me[0]['photo']; n_del = len(dels())
    pg.set_input_files('#d-photo', pic('me2.png')); wait(700)
    me = people('鈴木 次郎')
    ok('O5 写真を替えると、新しい写真になり、前の写真は消える', me[0]['photo'] != first and len(dels()) == n_del + 1, {'photo': me[0]['photo'], 'deleted': dels()})
    pg.set_input_files('#d-photo', {'name': 'bad.txt', 'mimeType': 'text/plain', 'buffer': b'abc'}); wait(400)
    ok('O6 写真でないファイルには、言葉が出る', 'この写真は読めませんでした' in pg.inner_text('#detail'), pg.inner_text('#detail'))
    ok('O7 注意の帯が出ていない', banner() == '', banner())

    # P. 父、祖父、祖母、配偶者を、写真つきで足す
    def add(button, name, by):
        pg.get_by_role('button', name=button, exact=True).click(); wait(150)
        lead = pg.locator('#modal .lead').first.inner_text() if pg.locator('#modal .lead').count() else ''
        pg.fill('#f-name', name); pg.fill('#f-by', by)
        pg.set_input_files('#f-photo', pic('p.png')); wait(500)
        pg.locator('#modal .sheet .btn.main').click(); wait(600)
        return lead
    names = lambda: pg.evaluate("()=>[...document.querySelectorAll('#detail button')].map(b=>b.textContent)")
    card = lambda nm: pg.locator('#tree .pcard', has_text=nm)
    add('父を足す', '鈴木 一郎', '1945')
    ok('P1 父の欄に「父を足す（あなたの祖父）」と「母を足す（あなたの祖母）」が出る', '父を足す（あなたの祖父）' in names() and '母を足す（あなたの祖母）' in names(), names())
    pg.screenshot(path=OUT + 'prod_father.png')
    lead = add('父を足す（あなたの祖父）', '鈴木 太一', '1915')
    ok('P2 登録の画面に「父（あなたの祖父）を登録します」と出る', lead == '「鈴木 一郎」さんの父（あなたの祖父）を登録します。', lead)
    ok('P3 祖父の札に「祖父」と写真が出る', '祖父' in card('鈴木 太一').inner_text() and card('鈴木 太一').locator('.av img').count() == 1, card('鈴木 太一').inner_text())
    ok('P4 祖父の欄には「父を足す（あなたの曽祖父）」が出る', '父を足す（あなたの曽祖父）' in names(), names())
    card('鈴木 一郎').click(); wait(150)
    add('母を足す（あなたの祖母）', '鈴木 ハナ', '1920')
    ok('P5 祖母の札に「祖母」と写真が出る', '祖母' in card('鈴木 ハナ').inner_text() and card('鈴木 ハナ').locator('.av img').count() == 1, card('鈴木 ハナ').inner_text())
    card('鈴木 次郎').click(); wait(150)
    ok('P6 本人の欄のボタンには、「祖父」「祖母」の書きそえがない', '母を足す' in names() and not any('祖' in x for x in names()), names())
    ok('P7 本人の欄に、祖父や祖母の足し方の説明が出る', '祖父や祖母を足す時は' in pg.inner_text('#detail'), pg.inner_text('#detail'))
    add('配偶者を足す', '鈴木 花', '1975')
    ok('P8 5人の札に、5枚の写真が出る', pg.locator('#tree .pcard').count() == 5 and pg.locator('#tree .pcard .av img').count() == 5, [pg.locator('#tree .pcard').count(), pg.locator('#tree .pcard .av img').count()])
    ok('P9 注意の帯が出ていない', banner() == '', banner())
    pg.screenshot(path=OUT + 'prod_photos.png', full_page=True)

    # Q. 「この人の登録を直す」で写真を替えると、前の写真は消える
    card('鈴木 花').click(); wait(150)
    before = people('鈴木 花')[0]['photo']; n_del = len(dels())
    pg.get_by_role('button', name='この人の登録を直す', exact=True).click(); wait(150)
    ok('Q0 直す画面の、写真の説明が「この人の写真」', 'この人の写真を、1枚付けられます' in pg.inner_text('#modal'), pg.inner_text('#modal'))
    pg.set_input_files('#f-photo', pic('q.png')); wait(500)
    pg.locator('#modal .sheet .btn.main').click(); wait(700)
    after = people('鈴木 花')[0]['photo']
    ok('Q1 写真が新しくなり、前の写真は消える', after != before and len(dels()) == n_del + 1, {'before': before, 'after': after, 'deleted': dels()})
    pg.goto(APP); wait(600)
    ok('Q2 開き直しても、5人と5枚の写真が出る', pg.locator('#tree .pcard').count() == 5 and pg.locator('#tree .pcard .av img').count() == 5, [pg.locator('#tree .pcard').count(), pg.locator('#tree .pcard .av img').count()])
    # 前の版のページでログインしたままの人（「前にログインした」のしるしがないブラウザ）が開いた時
    spots = lambda: pg.evaluate("()=>[...document.querySelectorAll('#tree .pcard')].map(e=>{const b=e.getBoundingClientRect();return [Math.round(b.left),Math.round(b.top),Math.round(b.width),Math.round(b.height)]})")
    before = spots()
    pg.evaluate("()=>{localStorage.removeItem('fl-in');window.scrollTo(0,0)}"); pg.goto(APP); wait(700)
    ok('Q3 しるしがないブラウザでも、ログインしたあとの画面へ進み、家系図の札の場所が同じ', view_of(pg) == 'app' and views_of(pg)[0] == 'landing' and spots() == before and len(before) == 5 and all(b[2] > 0 for b in before), [views_of(pg), before, spots()])
    ok('Q4 ログインしたあとは、「前にログインした」のしるしが付く', pg.evaluate("()=>localStorage.getItem('fl-in')") == '1')

    # R. 別のタブで入会やログインをした時（タブAとタブB）
    pg.click('#logout'); wait(500)
    pb = ctx.new_page()
    pb.on('pageerror', lambda e: logs.append('PAGEERR(B) ' + str(e)))
    pb.on('console', lambda m: m.type == 'error' and logs.append('CONSOLE(B) ' + m.text))
    shown_b = lambda: pb.evaluate("()=>['load','mail','sent','ask','phone','code'].filter(x=>!document.getElementById('g-'+x).hidden).join(',')")
    gate_b = lambda: pb.evaluate("()=>document.getElementById('gate').hidden")
    pb.goto(APP); pb.wait_for_timeout(400)
    to_mail(pb)
    pb.fill('#g-email', 'saburo@example.com'); pb.click('#g-send'); pb.wait_for_timeout(300)
    ok('R1 タブBは「メールを送りました」の画面', shown_b() == 'sent', shown_b())
    pg.goto(APP + '?apiKey=k&oobCode=c7&mode=signIn&lang=ja'); wait(600)
    ok('R2 メールのリンクを開いたタブAで、入会できる', gate_hidden() and view_of(pg) == 'app', shown() + ' / ' + gerr())
    pb.bring_to_front(); pb.evaluate("()=>window.dispatchEvent(new Event('focus'))"); pb.wait_for_timeout(500)
    ok('R6 タブBにもどると、タブBもアプリの画面へ進む', gate_b() and pb.inner_text('#me-mail') == 'saburo@example.com', shown_b())
    pg.bring_to_front(); pg.click('#logout'); wait(600); pb.wait_for_timeout(500)
    ok('R7 タブAでログアウトすると、タブBもトップページにもどる', top_page(pb) and top_page(pg), [view_of(pb), view_of(pg)])
    to_mail(pb)
    pb.fill('#g-email', 'saburo@example.com'); pb.click('#g-send'); pb.wait_for_timeout(300)
    pg.goto(APP + '?apiKey=k&oobCode=c8&mode=signIn&lang=ja'); wait(600)
    pb.wait_for_timeout(500)
    ok('R9 2回目のログインも、番号を聞かずに進み、タブBもアプリの画面へ進む', gate_hidden() and gate_b(), shown() + ' / ' + shown_b())
    pb.close()

    # S. トップページを、スマホの幅で開く
    pg.click('#logout'); wait(600)
    ps = ctx.new_page(); ps.set_viewport_size({'width': 390, 'height': 844})
    ps.on('pageerror', lambda e: logs.append('PAGEERR(S) ' + str(e)))
    ps.on('console', lambda m: m.type == 'error' and logs.append('CONSOLE(S) ' + m.text))
    ps.goto(APP); ps.wait_for_timeout(500)
    ok('S1 スマホの幅でも、最初はトップページ', top_page(ps), view_of(ps))
    ok('S2 スマホの幅では、横にはみ出さない', ps.evaluate("()=>document.documentElement.scrollWidth") == 390, ps.evaluate("()=>document.documentElement.scrollWidth"))
    ok('S3 スマホの幅では、上のメニューの文字が消えて、「ログイン」と「はじめる」が残る', not seen(ps, '#landing .desktop-link') and seen(ps, '#lp-login') and seen(ps, '#lp-start'), '')
    ok('S4 スマホの幅では、4つの機能が縦に並ぶ', ps.evaluate("()=>{const t=[...document.querySelectorAll('#landing .feature')].map(e=>e.getBoundingClientRect());return t.length===4&&t.every((r,i)=>!i||t[i-1].bottom<=r.top)}"))
    ps.screenshot(path=OUT + 'top_phone.png', full_page=True)
    ps.locator('#landing a', has_text='家系図をつくる').click(); ps.wait_for_timeout(300)
    ok('S5 スマホの幅でも、ボタンからメールアドレスの画面へ進む', mail_page(ps), view_of(ps))
    ps.close()

    # T. アドレスの最後に #login を付けて開くと、メールアドレスの画面から始まる
    pg.goto('about:blank'); pg.goto(APP + '#login'); wait(500)
    ok('T1 #login を付けて開くと、メールアドレスの画面から始まる', mail_page(pg) and shown() == 'mail' and 'landing' not in views_of(pg), [view_of(pg), shown(), views_of(pg)])
    pg.goto('about:blank'); pg.goto(APP); wait(500)
    pg.screenshot(path=OUT + 'top_pc.png', full_page=True)

    # U. 配偶者を何人でも、父を2人、「×」の印、秘密の印、2つの形のメッセージ、戸籍からまとめて入れる（新しい会員で試す）
    to_mail(pg)
    pg.fill('#g-email', 'goro@example.com'); pg.click('#g-send'); wait()
    pg.goto(APP + '?apiKey=k&oobCode=c9&mode=signIn&lang=ja'); wait(600)
    U = pg.evaluate("()=>JSON.parse(localStorage.getItem('__fake_auth')).users['goro@example.com'].uid")
    ok('U0 新しい会員でログインできて、家系図は空', gate_hidden() and pg.locator('#tree .pcard').count() == 0, [U, shown()])
    recs = lambda: {k.rsplit('/', 1)[1]: v for k, v in fs().items() if k.startswith('users/' + U + '/people/')}
    rec = lambda nm: [v for v in recs().values() if v.get('name') == nm]
    rid = lambda nm: rec(nm)[0]['id']
    xm = lambda: pg.locator('#tree svg text.xm').count()
    locks = lambda: pg.locator('#tree .pcard .lockchip').count()
    legend = lambda: pg.inner_text('#legend') if pg.is_visible('#legend') else ''
    detail = lambda: pg.inner_text('#detail')
    def pos():
        return pg.evaluate("()=>Object.fromEntries([...document.querySelectorAll('#tree .pcard')].map(e=>[e.querySelector('.nm').textContent,[e.offsetLeft,e.offsetTop]]))")
    def sub(nm):
        return pg.locator('#tree .pcard', has_text=nm).first.locator('.sb').inner_text()
    def pick_card(nm):
        pg.locator('#tree .pcard', has_text=nm).first.click(); wait(150)
    def btn(name):
        pg.get_by_role('button', name=name, exact=True).click(); wait(200)
    def register(name, by='', sex=None, rel=None, co=None, order=None):
        if sex: pg.check('#f-sex-' + sex)
        pg.fill('#f-name', name)
        if by: pg.fill('#f-by', by)
        if rel: pg.check('#f-rel-' + rel)
        if co is not None: pg.select_option('#f-co', co)
        if order: pg.select_option('#f-ord', order)
        pg.locator('#modal .sheet .btn.main').click(); wait(450)

    btn('自分を登録する')
    ok('U1 登録の画面に「名前だけでも登録できます」と出る', '名前だけでも登録できます' in pg.inner_text('#modal'), pg.inner_text('#modal'))
    register('森田 太郎', '1972', 'm')
    btn('配偶者を足す')
    ok('U2 配偶者を足す画面に、2人の関係を選ぶ欄がある', pg.locator('#f-rel-d').count() == 1 and pg.is_checked('#f-rel-m'), pg.inner_text('#modal'))
    register('森田 良子', '1974', 'f', rel='d')
    pick_card('森田 太郎')
    ok('U3 配偶者が1人いると、ボタンが「2人目の配偶者を足す」になる', pg.get_by_role('button', name='2人目の配偶者を足す', exact=True).count() == 1, detail())
    btn('2人目の配偶者を足す')
    ok('U4 2人目の画面に「何人目の配偶者ですか」があり、「2人目」が選ばれている', pg.input_value('#f-ord') == '2' and '何人目の配偶者ですか' in pg.inner_text('#modal'), pg.inner_text('#modal'))
    register('森田 恵', '1980', 'f')
    t = rec('森田 太郎')[0]
    ok('U5 本人の記録に、2人の配偶者と、2人との関係が入る', t['spouses'] == [rid('森田 良子'), rid('森田 恵')] and t['sp'] == {rid('森田 良子'): 'd', rid('森田 恵'): 'm'} and rec('森田 良子')[0]['sp'] == {t['id']: 'd'}, t)
    ok('U6 離婚した人は「元の妻」、今の配偶者は「妻」と出る', sub('森田 良子').startswith('元の妻') and sub('森田 恵').startswith('妻'), [sub('森田 良子'), sub('森田 恵')])
    ok('U7 離婚した2人は、点線で結ぶ', pg.locator('#tree svg path.div').count() == 1 and '点線の二重線は、離婚した2人です。' in legend(), legend())
    pick_card('森田 太郎')
    opts = pg.evaluate("()=>{btn=[...document.querySelectorAll('#detail button')].find(b=>b.textContent==='子を足す');btn.click();return [...document.querySelectorAll('#f-co option')].map(o=>[o.value,o.textContent])}"); wait(150)
    ok('U8 子を足す画面の「もう一人の親」に、2人の配偶者と、「あとで登録する」「わからない」が出る', [o[1] for o in opts] == ['森田 良子（1人目の配偶者。離婚した）', '森田 恵（2人目の配偶者。結婚している）', 'もう一人の親は、あとで登録する', 'もう一人の親は、わからない（「×」を付ける）'], opts)
    register('森田 一', '2000', 'm', co=rid('森田 良子'))
    pick_card('森田 太郎'); btn('子を足す')
    register('森田 二葉', '2010', 'f', co=rid('森田 恵'))
    ok('U9 子どもの親が、それぞれの配偶者になる', sorted(rec('森田 一')[0]['parents']) == sorted([rid('森田 太郎'), rid('森田 良子')]) and sorted(rec('森田 二葉')[0]['parents']) == sorted([rid('森田 太郎'), rid('森田 恵')]), [rec('森田 一'), rec('森田 二葉')])
    p = pos()
    mid = (p['森田 良子'][0] - p['森田 太郎'][0]) * (p['森田 恵'][0] - p['森田 太郎'][0]) < 0
    side = (p['森田 一'][0] - p['森田 二葉'][0]) * (p['森田 良子'][0] - p['森田 恵'][0]) > 0
    ok('U10 本人が、2人の配偶者のあいだに並び、子どもは、それぞれの母の側に並ぶ', mid and side and p['森田 良子'][1] == p['森田 太郎'][1] == p['森田 恵'][1], p)
    pg.screenshot(path=OUT + 'u_spouses.png', full_page=True)

    # 父を2人（同性の配偶者）。父は、名前だけで登録する
    pick_card('森田 太郎'); btn('父を足す')
    ok('U10b 父を足す画面に、「この人の親は、わからない」の印の欄がある', pg.locator('#f-px').count() == 1 and not pg.is_checked('#f-px'), pg.inner_text('#modal'))
    pg.check('#f-px')
    register('森田 正男')
    ok('U10c 印を付けて登録すると、父の上に「×」が出る', rec('森田 正男')[0].get('px') is True and xm() == 1, xm())
    pick_card('森田 正男'); btn('「×」の印を外す')
    pick_card('森田 太郎'); btn('子を足す')
    ok('U10d 子を足す画面には、「この人の親は、わからない」の欄を出さない', pg.locator('#f-px').count() == 0, pg.inner_text('#modal'))
    btn('やめる')
    pick_card('森田 太郎')
    names_now = pg.evaluate("()=>[...document.querySelectorAll('#detail button')].map(b=>b.textContent)")
    ok('U11 父が1人いると、「父をもう1人足す」と「母を足す」が出る', '父をもう1人足す' in names_now and '母を足す' in names_now, names_now)
    btn('父をもう1人足す')
    ok('U12 「父をもう1人足す」の画面に、前の父との関係を選ぶ欄がある', '「森田 太郎」さんのもう1人の父を登録します。' in pg.inner_text('#modal') and '「森田 正男」さんとの関係' in pg.inner_text('#modal'), pg.inner_text('#modal'))
    register('森田 進', '1945')
    pick_card('森田 太郎')
    names_now = pg.evaluate("()=>[...document.querySelectorAll('#detail button')].map(b=>b.textContent)")
    k, s2 = rec('森田 正男')[0], rec('森田 進')[0]
    ok('U13 父が2人になり、2人は配偶者どうしになる', sorted(rec('森田 太郎')[0]['parents']) == sorted([k['id'], s2['id']]) and k['spouses'] == [s2['id']] and s2['sp'] == {k['id']: 'm'} and k['sex'] == 'm' and s2['sex'] == 'm', [k, s2])
    ok('U14 2人とも「父」と出て、親を足すボタンは消える', sub('森田 正男') == '父' and sub('森田 進').startswith('父') and not any(x.startswith(('父を', '母を')) for x in names_now), [sub('森田 正男'), sub('森田 進'), names_now])
    pick_card('森田 正男')
    ok('U15 父の欄に、配偶者として、もう1人の父が出る', '森田 進（結婚している）' in detail(), detail())
    p = pos()
    ok('U16 2人の父は、となりに並ぶ', abs(p['森田 正男'][0] - p['森田 進'][0]) == 202 and p['森田 正男'][1] == p['森田 進'][1] < p['森田 太郎'][1], p)

    # 「×」の印
    pick_card('森田 太郎'); btn('子を足す')
    register('森田 三郎', '2005', 'm', co='?')
    ok('U17 もう一人の親が「わからない」子には、線の横に「×」が出る', rec('森田 三郎')[0].get('px') is True and xm() == 1 and '「×」は、その人の親が、わからないという印です。' in legend(), [xm(), legend()])
    pick_card('森田 正男'); btn('この人の親は、わからない（「×」を付ける）')
    ok('U18 「この人の親は、わからない」を押すと、カードの上に「×」が出る', rec('森田 正男')[0].get('px') is True and xm() == 2, xm())
    btn('「×」の印を外す')
    ok('U19 「「×」の印を外す」で、「×」が消える', 'px' not in rec('森田 正男')[0] and xm() == 1, xm())
    btn('この人の親は、わからない（「×」を付ける）')

    # 秘密の印
    pick_card('森田 三郎')
    ok('U20 秘密の説明が出る', '見えるのは、あなたと、この人本人と、この人の子どもや孫だけです。' in detail(), detail())
    btn('この人を秘密にする')
    ok('U21 秘密にすると、「秘密」の札が出る', rec('森田 三郎')[0].get('secret') is True and locks() == 1 and '「秘密」の札は' in legend(), [locks(), legend()])
    btn('子を足す')
    register('森田 四郎', '2030', 'm')
    ok('U22 秘密の人の子どもにも、「秘密」の札が出る', locks() == 2, locks())
    pick_card('森田 四郎')
    ok('U23 子どもの欄には、だれを秘密にしているかが出て、「この人を秘密にする」は出ない', '「森田 三郎」さんを秘密にしているので、この人も秘密です。' in detail() and pg.get_by_role('button', name='この人を秘密にする', exact=True).count() == 0, detail())
    pick_card('森田 太郎')
    a = pg.get_by_role('button', name='この人を秘密にする', exact=True).count()
    pick_card('森田 正男')
    ok('U24 本人と、本人の先祖には、秘密の印を付けない', a == 0 and pg.get_by_role('button', name='この人を秘密にする', exact=True).count() == 0, detail())
    pick_card('森田 三郎'); btn('秘密にするのをやめる')
    ok('U25 「秘密にするのをやめる」で、札が消える', 'secret' not in rec('森田 三郎')[0] and locks() == 0, locks())
    btn('この人を秘密にする')

    # 結婚していない2人
    pick_card('森田 一'); btn('配偶者を足す')
    register('森田 サキ', '2001', 'f', rel='u')
    ok('U26 結婚していない2人は「パートナー」と出て、1本の線の説明が出る', sub('森田 サキ').startswith('息子のパートナー') and '1本の線は、結婚していない2人です。' in legend(), [sub('森田 サキ'), legend()])
    p = pos(); rows = {}
    for nm, (x, y) in p.items(): rows.setdefault(y, []).append(x)
    ok('U27 家系図の札が、重ならない', all(b - a >= 202 for xs in rows.values() for a, b in zip(sorted(xs), sorted(xs)[1:])), p)
    pg.screenshot(path=OUT + 'u_tree_all.png', full_page=True)

    # 配偶者の順番と関係を直す
    pick_card('森田 太郎'); btn('配偶者の順番と、関係（結婚している、離婚した など）を直す')
    pg.select_option('#sp-o-0', '2'); pg.select_option('#sp-o-1', '1'); pg.select_option('#sp-s-0', 'w')
    pg.locator('#modal .sheet .btn.main').click(); wait(450)
    t = rec('森田 太郎')[0]
    ok('U28 配偶者の順番と、2人の関係を直せる', t['spouses'] == [rid('森田 恵'), rid('森田 良子')] and t['sp'][rid('森田 良子')] == 'w' and rec('森田 良子')[0]['sp'] == {t['id']: 'w'}, t)
    ok('U29 直したあとは、点線が消え、「妻」と出る', pg.locator('#tree svg path.div').count() == 0 and sub('森田 良子').startswith('妻') and '1人目　森田 恵（結婚している）' in detail() and '2人目　森田 良子（死別した）' in detail(), [sub('森田 良子'), detail()])

    # 戸籍を見ながら、まとめて入れる
    n0 = len(recs())
    btn('戸籍を見ながら、家系図にまとめて入れる')
    wait(300)
    ok('U30 戸籍の画面に、3人分の欄と、写真を読む欄（18歳以上の確かめつき）がある', pg.locator('#modal .kcard').count() == 3 and pg.locator('#k-files').count() == 1 and pg.locator('#k-adult').count() == 1, pg.locator('#modal .kcard').count())
    ok('U30b 戸籍の画面を開くと、AIの部品を、ログインとは別のアプリとして読みこむ', pg.evaluate("()=>window.__ai&&window.__ai.app&&window.__ai.app.name==='fl-koseki'&&window.__ai.appCheck.app==='fl-koseki'&&window.__ai.backend.location==='asia-northeast1'&&window.__ai.model==='gemini-3.8-flash'") and pg.evaluate("()=>window.__fbcfg.projectId")=='gosenzosama-sns', pg.evaluate("()=>JSON.stringify(window.__ai)"))
    ids = pg.evaluate("()=>[...document.querySelectorAll('#modal .kcard input[id^=k-name-]')].map(e=>e.id.slice(7))")
    f = lambda i, k, v: pg.fill('#k-%s-%s' % (k, ids[i]), v)
    f(0, 'name', '森田 正男'); f(0, 'by', '昭和15'); f(0, 'fa', '森田 源一'); f(0, 'mo', '森田 キヨ')
    ok('U31 家系図にもういる人の名前を書くと、「同じ人」が自動で選ばれる', pg.input_value('#k-match-' + ids[0]) == rid('森田 正男'), pg.input_value('#k-match-' + ids[0]))
    f(1, 'name', '森田 源一'); pg.select_option('#k-sex-' + ids[1], 'm'); f(1, 'by', 'あいう'); pg.check('#k-dead-' + ids[1]); f(1, 'dy', '昭和50')
    f(2, 'name', '森田 キヨ'); pg.select_option('#k-sex-' + ids[2], 'f'); f(2, 'by', '明治43年'); pg.check('#k-dead-' + ids[2])
    btn('人を1人ふやす')
    ids = pg.evaluate("()=>[...document.querySelectorAll('#modal .kcard input[id^=k-name-]')].map(e=>e.id.slice(7))")
    f(3, 'name', '森田 和子'); pg.select_option('#k-sex-' + ids[3], 'f'); f(3, 'by', '1942'); f(3, 'fa', '源一'); f(3, 'mo', 'キヨ')
    btn('家系図に入れる')
    ok('U32 読めない年には、言葉が出て、画面は閉じない', '2人目の人の「生まれた年」が読めません' in pg.inner_text('#modal .err') and len(recs()) == n0, pg.inner_text('#modal .err') if pg.locator('#modal .err').count() else '')
    f(1, 'by', '明治38')
    btn('家系図に入れる')
    k, g1, g2, ko = rec('森田 正男')[0], rec('森田 源一'), rec('森田 キヨ'), rec('森田 和子')
    good = len(g1) == 1 and len(g2) == 1 and len(ko) == 1
    ok('U33 戸籍の4人が、家系図に入る（新しい人は3人）', good and len(recs()) == n0 + 3 and pg.evaluate("()=>document.getElementById('modal').hidden"), [len(recs()), n0])
    if good:
        g1, g2, ko = g1[0], g2[0], ko[0]
        ok('U34 年を西暦に直し、親子と夫婦のつながりが入る', k['by'] == '1940' and sorted(k['parents']) == sorted([g1['id'], g2['id']]) and sorted(ko['parents']) == sorted([g1['id'], g2['id']])
           and g1['by'] == '1905' and g1['dead'] and g1['dy'] == '1975' and g2['by'] == '1910' and g2['dead'] and g1['spouses'] == [g2['id']] and g1['sex'] == 'm', [k, g1, g2, ko])
        ok('U35 名前だけの父に親が入ると、「×」の印が外れる', 'px' not in k and xm() == 1, [k, xm()])
        ok('U36 続柄が「祖父」「祖母」「おば」と出る', sub('森田 源一').startswith('祖父') and sub('森田 キヨ').startswith('祖母') and sub('森田 和子').startswith('おば'), [sub('森田 源一'), sub('森田 キヨ'), sub('森田 和子')])
    ok('U37 入れたあとに、何人を入れたかの言葉が出る', '戸籍に書いてあった4人を、家系図に入れました。' in pg.inner_text('#flash'), pg.inner_text('#flash'))
    pg.screenshot(path=OUT + 'u_koseki_after.png', full_page=True)
    # 写真をAIに読ませる（AIの代わりに、にせものの Firebase AI Logic で試す）
    pg.evaluate("()=>{window.__aiReply={people:[{name:'森田  花子',sex:'女',birth:'昭和25',dead:false,father:'森田 源一',mother:'森田 キヨ',spouse:''}]};window.__ai.calls=[];}")
    btn('戸籍を見ながら、家系図にまとめて入れる')
    pg.set_input_files('#k-files', pic('k.png')); btn('写真を読んで、下の表に書き写す'); wait(200)
    ok('U38 「私は18歳以上です」に印がないと、AIに送らない', '18歳以上の人だけが使えます' in pg.inner_text('#modal .kai') and pg.evaluate("()=>window.__ai.calls.length") == 0, pg.inner_text('#modal .kai'))
    pg.check('#k-adult'); btn('写真を読んで、下の表に書き写す'); wait(600)
    got = pg.evaluate("()=>[...document.querySelectorAll('#modal .kcard')].map(c=>[c.querySelector('input[id^=k-name-]').value,c.querySelector('select[id^=k-sex-]').value,c.querySelector('input[id^=k-by-]').value,c.querySelector('input[id^=k-fa-]').value])")
    call = pg.evaluate("()=>window.__ai.calls[0]||[]")
    ok('U38b AIが読んだ人が、表に入る（空白をそろえ、性別を直す）', got == [['森田 花子', 'f', '昭和25', '森田 源一']] and '1人を書き写しました' in pg.inner_text('#modal .kai'), [got, pg.inner_text('#modal .kai')])
    ok('U38c AIには、頼む文と、JPEG に直した写真を送る', len(call) == 2 and '戸籍' in call[0].get('text', '') and '本籍' in call[0].get('text', '') and call[1].get('mimeType') == 'image/jpeg', call)
    ok('U38d AIには、JSON の形で答えるように頼む', pg.evaluate("()=>window.__ai.generationConfig.responseMimeType==='application/json'&&window.__ai.generationConfig.responseSchema.type==='object'"), '')
    pg.screenshot(path=OUT + 'u_koseki_ai.png', full_page=True)
    pg.evaluate("()=>{window.__aiFail={code:'429',message:'Resource exhausted'};}")
    btn('写真を読んで、下の表に書き写す'); wait(400)
    ok('U38e AIが混んでいる時は、日本語で知らせる', 'AIが混みあっています' in pg.inner_text('#modal .kai'), pg.inner_text('#modal .kai'))
    pg.evaluate("()=>{window.__aiFail={code:'appCheck/fetch-status-error',message:'AppCheck failed'};}")
    btn('写真を読んで、下の表に書き写す'); wait(400)
    ok('U38f 確かめに失敗した時は、ページを開き直すように知らせる', 'ページを開き直して' in pg.inner_text('#modal .kai'), pg.inner_text('#modal .kai'))
    pg.evaluate("()=>{delete window.__aiFail;window.__aiReply={people:[]};}")
    btn('写真を読んで、下の表に書き写す'); wait(400)
    ok('U38g だれも読み取れない時は、写真の写り方を確かめるように知らせる', '人を読み取れませんでした' in pg.inner_text('#modal .kai'), pg.inner_text('#modal .kai'))
    btn('やめる')
    ok('U39 「やめる」を押すと、家系図は変わらない', len(recs()) == n0 + 3, len(recs()))

    # 2つの形のメッセージ
    pg.locator('.tabs button', has_text='子孫へのメッセージ').click(); wait(150)
    ty = pg.evaluate("()=>new Date().getFullYear()")
    pg.select_option('#l-to', label='森田 二葉'); pg.fill('#l-text', 'いつも見ているよ。'); pg.click('#l-add'); wait(300)
    ok('U40 何も選ばなければ「今から読めるメッセージ」になる', pg.is_hidden('#l-later'), pg.is_hidden('#l-later'))
    pg.check('#l-kind-later'); wait(100)
    ok('U41 「あと何年後かに公開するメッセージ」を選ぶと、年の欄が出て、何歳の時かが出る', pg.is_visible('#l-years') and ('あなたが%d歳の時です。' % (ty + 30 - 1972)) in pg.inner_text('#l-when'), pg.inner_text('#l-when'))
    yopt = pg.evaluate("()=>[...document.querySelectorAll('#l-years option')].map(o=>o.textContent)")
    ok('U42 年の欄に「あと30年後（あなたが〇歳の時）」がある', ('あと30年後（あなたが%d歳の時）' % (ty + 30 - 1972)) in yopt, yopt)
    pg.select_option('#l-to', label='森田 一'); pg.select_option('#l-years', '30'); pg.fill('#l-text', '50歳の一へ。'); pg.click('#l-add'); wait(300)
    L = [v for k2, v in fs().items() if k2.startswith('users/' + U + '/letters/')]
    now = [x for x in L if x.get('kind') == 'now']; later = [x for x in L if x.get('kind') == 'later']
    ok('U43 2つの形のメッセージが、それぞれ保存される', len(now) == 1 and len(later) == 1 and later[0]['years'] == 30 and later[0]['date'].startswith(str(ty + 30)) and now[0]['date'].startswith(str(ty)), L)
    lt = pg.inner_text('#l-list')
    ok('U44 一覧に、2つの形が分けて出る', '今から読めるメッセージ' in lt and ('（あなたが%d歳の時）です。' % (ty + 30 - 1972)) in lt, lt)
    pg.screenshot(path=OUT + 'u_letters.png', full_page=True)
    pg.evaluate("(u)=>{const d=JSON.parse(localStorage.getItem('__fake_fs'));d['users/'+u+'/letters/old1']={id:'old1',owner:'me',toId:'',toName:'昔の孫',date:'2050-01-01',text:'前の形のメッセージ',ts:1};localStorage.setItem('__fake_fs',JSON.stringify(d));}", U)
    pg.goto(APP); wait(700)
    pg.locator('.tabs button', has_text='子孫へのメッセージ').click(); wait(200)
    ok('U45 前の形で残したメッセージは、決めた日に公開するメッセージとして出る', '公開する日は、2050年1月1日（あなたが78歳の時）です。' in pg.inner_text('#l-list'), pg.inner_text('#l-list'))
    pg.locator('.tabs button', has_text='この試しの版でできること').click(); wait(150)
    ok('U46 「この試しの版でできること」に、新しくできることが書いてある', '戸籍を見ながら' in pg.inner_text('#tab-about') and '秘密の印' in pg.inner_text('#tab-about'), '')
    pg.locator('.tabs button', has_text='家系図').click(); wait(200)
    ok('U47 注意の帯が出ていない', banner() == '', banner())
    # V. 日誌に写真を付ける
    pg.locator('.tabs button', has_text='日誌').click(); wait(150)
    J = lambda: [v for k2, v in fs().items() if k2.startswith('users/' + U + '/journal/')]
    n_up = len(ups()); n_j = len(J())
    pg.click('#j-add'); wait(150)
    ok('V1 何も書かず、写真もない時は、言葉が出る', '書くことを書くか、写真を付けてください' in pg.inner_text('#j-err'), pg.inner_text('#j-err'))
    pg.set_input_files('#j-pick', [pic('a.png'), pic('b.png'), pic('c.png')]); wait(700)
    ok('V2 選んだ写真が、小さな写真で3枚出る', pg.locator('#j-thumbs .jth img').count() == 3 and '3枚' in pg.inner_text('#j-ph-l'), pg.inner_text('#j-ph-l'))
    pg.get_by_role('button', name='1枚目の写真を外す').click(); wait(150)
    ok('V3 「×」を押すと、その写真が外れる', pg.locator('#j-thumbs .jth').count() == 2, pg.locator('#j-thumbs .jth').count())
    pg.set_input_files('#j-pick', {'name': 'bad.txt', 'mimeType': 'text/plain', 'buffer': b'abc'}); wait(300)
    ok('V4 写真でないファイルには、言葉が出る', '読めない写真が1枚ありました' in pg.inner_text('#j-err') and pg.locator('#j-thumbs .jth').count() == 2, pg.inner_text('#j-err'))
    pg.fill('#j-text', '庭の梅が咲いた。'); pg.click('#j-add'); wait(800)
    new = [x for x in J() if x.get('text') == '庭の梅が咲いた。']
    ok('V5 写真2枚つきの日誌が保存され、写真は自分の photos の下に JPEG で置かれる', len(ups()) == n_up + 2 and new and len(new[0].get('photos', [])) == 2 and all(u['path'].startswith('users/' + U + '/photos/') and u['type'] == 'image/jpeg' for u in ups()[n_up:]), {'up': ups()[n_up:], 'new': new})
    ok('V6 保存したあと、書いた欄と写真の欄が空になり、知らせが出る', pg.input_value('#j-text') == '' and pg.locator('#j-thumbs .jth').count() == 0 and '写真2枚つきで' in pg.inner_text('#j-st'), pg.inner_text('#j-st'))
    ok('V7 一覧の日誌に、写真が2枚出る', pg.locator('#j-list .entry').filter(has_text='庭の梅が咲いた。').locator('.jgrid img').count() == 2, '')
    pg.set_input_files('#j-pick', pic('d.png')); wait(500); pg.click('#j-add'); wait(700)
    only = [x for x in J() if not x.get('text')]
    ok('V8 写真だけの日誌も残せて、写真1枚の時は大きく出る', len(only) == 1 and len(only[0]['photos']) == 1 and pg.locator('#j-list .jgrid.one').count() == 1, only)
    ent = pg.locator('#j-list .entry').filter(has_text='庭の梅が咲いた。')
    ent.locator('.jgrid button').first.click(); wait(200)
    ok('V9 写真を押すと大きく出て、何枚目かが出る', pg.locator('#modal img.bigphoto').count() == 1 and '2枚のうち1枚目' in pg.inner_text('#modal'), pg.inner_text('#modal'))
    btn('次の写真 →')
    ok('V10 「次の写真」で2枚目に移る', '2枚のうち2枚目' in pg.inner_text('#modal'), pg.inner_text('#modal'))
    n_del = len(dels())
    btn('この写真を消す')
    ph = lambda: [x for x in J() if x.get('text') == '庭の梅が咲いた。'][0].get('photos', [])
    ok('V11 「この写真を消す」で、日誌の写真が1枚になり、「取り消す」が出る', len(ph()) == 1 and pg.is_visible('#j-undo') and '写真を1枚消しました' in pg.inner_text('#j-undo'), pg.inner_text('#j-undo'))
    pg.locator('#j-undo button', has_text='取り消す').click(); wait(300)
    ok('V12 「取り消す」で、写真が2枚にもどり、写真のファイルは消えない', len(ph()) == 2 and len(dels()) == n_del and pg.is_hidden('#j-undo'), {'ph': ph(), 'del': dels()})
    ent.locator('input[type=file]').set_input_files([pic('e.png')]); wait(800)
    ok('V13 「写真を足す」で、あとから写真を足せる', len(ph()) == 3, ph())
    pg.locator('#j-list .entry').filter(has=pg.locator('.jgrid.one')).get_by_role('button', name='この日誌を消す').click(); wait(300)
    ok('V14 「この日誌を消す」は、確認画面を出さずに消して、「取り消す」を出す', len([x for x in J() if not x.get('text')]) == 0 and pg.evaluate("()=>document.getElementById('modal').hidden") and pg.is_visible('#j-undo'), pg.inner_text('#j-undo'))
    wait(15600)
    ok('V15 15秒たつと、消した日誌の写真のファイルも消える', len(dels()) == n_del + 1 and pg.is_hidden('#j-undo'), dels())
    pg.fill('#j-text', '書きかけの日誌'); pg.goto(APP); wait(700)
    pg.locator('.tabs button', has_text='日誌').click(); wait(150)
    ok('V16 書きかけの日誌は、画面を開き直しても残っている', pg.input_value('#j-text') == '書きかけの日誌', pg.input_value('#j-text'))
    pg.fill('#j-text', ''); pg.dispatch_event('#j-text', 'input')
    pg.set_viewport_size({'width': 390, 'height': 844}); wait(300)
    ok('V17 スマホの幅でも、日誌の画面が横にはみ出さない', pg.evaluate("()=>document.documentElement.scrollWidth<=window.innerWidth+1"), '')
    pg.screenshot(path=OUT + 'v_phone_journal.png', full_page=True)
    pg.set_viewport_size({'width': 1280, 'height': 900}); wait(200)
    pg.screenshot(path=OUT + 'v_journal.png', full_page=True)
    pg.locator('.tabs button', has_text='家系図').click(); wait(200)
    pg.set_viewport_size({'width': 390, 'height': 844}); wait(300)
    pg.screenshot(path=OUT + 'u_phone_tree.png')
    btn('戸籍を見ながら、家系図にまとめて入れる')
    ok('U48 スマホの幅でも、戸籍の画面が横にはみ出さない', pg.evaluate("()=>document.querySelector('#modal .sheet').scrollWidth<=document.querySelector('#modal .sheet').clientWidth+1"), '')
    pg.screenshot(path=OUT + 'u_phone_koseki.png')
    btn('やめる')
    pg.set_viewport_size({'width': 1280, 'height': 900}); wait(200)
    pg.click('#logout'); wait(500)

    # koseki-busy と koseki-check は、U38e と U38f で、わざとAIのエラーを起こした時の記録
    expected = ('auth/invalid-email', 'auth/invalid-phone-number', 'auth/invalid-verification-code', 'koseki-busy', 'koseki-check', 'Resource exhausted', 'AppCheck failed')
    real = [l for l in logs if not any(x in l for x in expected)]
    print('--- 想定どおりの言葉つきのエラー:', len(logs) - len(real), '件 / それ以外:', real if real else 'なし')
    ok('Z 想定していないページのエラーがない', not real, real)

    # Y. ログインしている人にも、まずトップページを見せる。ボタンから、ログインしたあとの画面へ進む
    c2 = b.new_context(viewport={'width': 1280, 'height': 900})
    c2.route('**/*', route)
    p2 = c2.new_page()
    err2 = []; p2.on('pageerror', lambda e: err2.append(str(e)))
    tab_of = lambda: p2.evaluate("()=>{const b=document.querySelector('.tabs button[aria-selected=true]');return b&&b.dataset.tab}")
    panel = lambda t: seen(p2, '#tab-' + t)
    p2.goto(APP); p2.wait_for_timeout(400)
    p2.locator('#landing a', has_text='写真と手紙を残す').click(); p2.wait_for_timeout(300)
    ok('Y1 ログインしていない人が「写真と手紙を残す」を押すと、メールアドレスの画面が出る', mail_page(p2), view_of(p2))
    p2.fill('#g-email', 'yuki@example.com'); p2.click('#g-send'); p2.wait_for_timeout(250)
    p2.goto(APP + '?apiKey=k&oobCode=c9&mode=signIn&lang=ja'); p2.wait_for_timeout(900)
    ok('Y2 ログインが済むと、続きの「子孫へのメッセージ」の画面が出る', view_of(p2) == 'app' and tab_of() == 'letter' and panel('letter') and p2.url == APP + '#app-letter', [view_of(p2), tab_of(), p2.url])
    p2.locator('header.top .brand a').click(); p2.wait_for_timeout(300)
    ok('Y3 上のロゴを押すと、トップページにもどる', top_page(p2), view_of(p2))
    p2.goto('about:blank'); p2.goto(APP); p2.wait_for_timeout(700)
    ok('Y4 ログインしている人が、アドレスに何も付けずに開いた時は、トップページを出し、「ログイン」が「家系図を開く」に変わる', top_page(p2) and p2.inner_text('#lp-login') == '家系図を開く', [view_of(p2), p2.inner_text('#lp-login')])
    for name, t in [('家系図をつくる', 'tree'), ('つながりを見つける', 'kin'), ('写真と手紙を残す', 'letter')]:
        p2.locator('#landing .feature-body a', has_text=name).click(); p2.wait_for_timeout(300)
        ok('Y5 「' + name + '」を押すと、その画面が出る', view_of(p2) == 'app' and tab_of() == t and panel(t), [view_of(p2), tab_of()])
        p2.go_back(); p2.wait_for_timeout(300)
        ok('Y6 ブラウザの「戻る」で、トップページにもどる', top_page(p2), view_of(p2))
    p2.click('#lp-start'); p2.wait_for_timeout(300)
    ok('Y7 「はじめる」を押すと、ログインしたあとの画面が出る', view_of(p2) == 'app', view_of(p2))
    p2.goto('about:blank'); p2.goto(APP + '#app-kin'); p2.wait_for_timeout(900)
    ok('Y8 #app-kin を付けて開くと、「親戚とつながる」の画面から始まる', view_of(p2) == 'app' and tab_of() == 'kin' and panel('kin'), [view_of(p2), tab_of()])
    p2.goto('about:blank'); p2.goto(APP + '#app'); p2.wait_for_timeout(700)
    ok('Y9 ほかの画面から #app で来た時は、ログインしたあとの画面を出す', view_of(p2) == 'app' and panel('tree'), view_of(p2))
    p2.click('#logout'); p2.wait_for_timeout(700)
    ok('Y10 ログアウトすると、トップページが出て、「ログイン」にもどる', top_page(p2) and p2.inner_text('#lp-login') == 'ログイン', view_of(p2))
    p2.locator('#landing a', has_text='写真と手紙を残す').click(); p2.wait_for_timeout(300)
    p2.locator('#g-mail a.g-top').click(); p2.wait_for_timeout(300)
    ok('Y11 「トップページにもどる」を押すと、覚えていた続きの画面を忘れる', top_page(p2) and p2.evaluate("()=>localStorage.getItem('fl-next')") is None)
    ok('Y12 ページのエラーがない', not err2, err2)
    c2.close()
    b.close()

bad = [r for r in results if not r[1]]
print('\nRESULT: %d ok, %d fail' % (len(results) - len(bad), len(bad)))
for r in bad: print('  FAIL', r[0], '::', r[2])
sys.exit(1 if bad else 0)
