# 本番の最初の版の試験。Firebase の部品は、にせもの（/home/claude/gs-test/fb/*.js）に差しかえる。
# 使い方: python3 tests/test_login_and_save.py   （Python と Playwright と Chrome が要る）
import sys, os, base64, json
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
HTML = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'docs', 'index.html')
FB = os.path.join(HERE, 'fb') + os.sep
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
    if u.startswith('https://www.gstatic.com/firebasejs/10.14.1/'):
        name = u.rsplit('/', 1)[1]
        return r.fulfill(status=200, content_type='text/javascript', body=open(FB + name, encoding='utf-8').read())
    if u.split('?')[0].split('#')[0] == APP or u.split('?')[0].split('#')[0] == APP + 'index.html':
        return r.fulfill(status=200, content_type='text/html; charset=utf-8', body=open(HTML, encoding='utf-8').read())
    if u.split('?')[0].split('#')[0].startswith(APP + 'img/'):
        f = IMG + u.split('?')[0].split('#')[0].rsplit('/', 1)[1]
        if os.path.exists(f):
            return r.fulfill(status=200, content_type='image/png' if f.endswith('.png') else 'image/jpeg', body=open(f, 'rb').read())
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
    ok('A0b トップページの見出しと、3つのボタンがある', '家族は、' in pg.inner_text('#landing h1') and pg.locator('#landing a[href="#login"]').count() == 3, pg.locator('#landing a[href="#login"]').count())
    ok('A0c トップページの写真とロゴが、13枚とも出る', pg.evaluate("()=>[...document.querySelectorAll('#landing img')].map(i=>i.complete&&i.naturalWidth>0)") == [True] * 13, pg.evaluate("()=>[...document.querySelectorAll('#landing img')].map(i=>[i.getAttribute('src'),i.naturalWidth])"))
    ok('A0d トップページのいちばん下に、試しの版の説明がある', '試しの版' in pg.inner_text('#lp-note') and 'これから作ります' in pg.inner_text('#lp-note'), pg.inner_text('#lp-note'))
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
    pg.locator('#landing a', has_text='自分から、家系図をはじめる').click(); wait()
    ok('A1g 「自分から、家系図をはじめる」を押すと、メールアドレスの画面が出る', mail_page(pg) and shown() == 'mail', [shown(), view_of(pg)])
    ok('A2 ログイン前は「保存先につながりませんでした」が出ない', banner() == '', banner())
    pg.fill('#g-email', 'abc'); pg.click('#g-send'); wait()
    ok('A3 形のおかしいメールアドレスで言葉が出る', 'メールアドレスの形' in gerr(), gerr())
    pg.fill('#g-email', 'taro@example.com'); pg.click('#g-send'); wait()
    ok('A4 メールを送った画面', shown() == 'sent' and 'taro@example.com' in pg.inner_text('#g-sent-text'), shown())
    sent = pg.evaluate("()=>window.__sent")
    ok('A5 リンクのもどり先が、このページ', sent and sent[0]['url'] == APP, sent)

    # B. メールのリンクを押す（同じブラウザ）
    pg.goto(APP + '?apiKey=k&oobCode=c1&mode=signIn&lang=ja'); wait(500)
    ok('B1 初めての人は、携帯電話の番号の画面', shown() == 'phone', shown() + ' / ' + gerr())
    ok('B1b メールのリンクから来た時は、トップページを出さない', 'landing' not in views_of(pg) and view_of(pg) == 'gate', views_of(pg))
    ok('B2 アドレスから、リンクの文字が消える', pg.url == APP, pg.url)

    # C. 携帯電話の番号
    pg.fill('#g-tel', '0312345678'); pg.click('#g-tel-send'); wait()
    ok('C1 固定電話の番号で言葉が出る', '携帯電話の番号の形' in gerr() and shown() == 'phone', gerr())
    pg.fill('#g-tel', '090-1234-5678'); pg.click('#g-tel-send'); wait()
    ok('C2 番号を打つ画面へ進む', shown() == 'code' and '090-1234-5678' in pg.inner_text('#g-code-text'), shown() + ' / ' + gerr())
    ok('C3 送り先が +81 の形', pg.evaluate("()=>window.__sms") == ['+819012345678'], pg.evaluate("()=>window.__sms"))

    # D. 6けたの番号
    pg.fill('#g-otp', '000000'); pg.click('#g-code-ok'); wait()
    ok('D1 違う番号で言葉が出る', '番号が違います' in gerr() and shown() == 'code', gerr())
    pg.fill('#g-otp', '123456'); pg.click('#g-code-ok'); wait(500)
    ok('D2 入会できて、ログインの画面が消える', gate_hidden() and view_of(pg) == 'app' and not seen(pg, '#landing') and seen(pg, 'body>header.top'), shown() + ' / ' + gerr())
    ok('D3 上にメールアドレスと「ログアウトする」が出る', pg.inner_text('#me-mail') == 'taro@example.com' and pg.is_visible('#logout'))
    ok('D4 注意の帯が出ていない', banner() == '', banner())

    # E. 自分を登録する
    pg.get_by_role('button', name='自分を登録する', exact=True).click(); wait(150)
    pg.fill('#f-name', '山田 太郎'); pg.fill('#f-by', '1970'); pg.check('#f-sex-m')
    pg.locator('#modal .sheet .btn.main').click(); wait(400)
    d = fs(); keys = sorted(d.keys())
    ok('E1 人の登録が、自分の uid の下に保存される', any(k.startswith('users/uid1/people/') for k in keys) and 'users/uid1/meta/app' in keys, keys)
    ok('E2 家系図に名前が出る', pg.locator('#tree .pcard', has_text='山田 太郎').count() == 1)
    ok('E3 注意の帯が出ていない', banner() == '', banner())

    # F. 母を写真つきで足す
    pg.get_by_role('button', name='母を足す', exact=True).click(); wait(150)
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
    pg.select_option('#l-to', '*'); pg.fill('#l-name', '最初の孫'); pg.fill('#l-date', '2046-01-01'); pg.fill('#l-text', '二十歳、おめでとう。'); pg.click('#l-add'); wait(300)
    d = fs()
    ok('H1 日誌が保存される', any('/journal/' in k for k in d), sorted(d.keys()))
    ok('H2 メッセージが保存される', any('/letters/' in k for k in d), sorted(d.keys()))
    ok('H3 注意の帯が出ていない', banner() == '', banner())
    pg.screenshot(path=OUT + 'prod_letter.png', full_page=True)

    # I. ログアウト
    pg.click('#logout'); wait(600)
    ok('I1 ログアウトすると、トップページにもどる', top_page(pg) and set(views_of(pg)) == {'landing'}, [view_of(pg), views_of(pg)])
    ok('I2 ログアウトしたあとは、家系図が見えない', pg.locator('#tree .pcard').count() == 0, pg.locator('#tree .pcard').count())

    # J. 2回目のログイン（携帯電話の番号で確かめる）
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
    ok('M1 別の人は、携帯電話の番号の画面から始まる', shown() == 'phone', shown() + ' / ' + gerr())
    pg.click('#g-phone-back'); wait(400)
    ok('M2 「メールアドレスを打つ所からやり直す」で、メールアドレスの画面にもどる', shown() == 'mail' and mail_page(pg), [shown(), view_of(pg)])
    pg.fill('#g-email', 'jiro@example.com'); pg.click('#g-send'); wait()
    pg.goto(APP + '?apiKey=k&oobCode=c6&mode=signIn&lang=ja'); wait(500)
    pg.fill('#g-tel', '08011112222'); pg.click('#g-tel-send'); wait()
    pg.fill('#g-otp', '123456'); pg.click('#g-code-ok'); wait(600)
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
    ok('R2 メールのリンクを開いたタブAは、携帯電話の番号の画面', shown() == 'phone', shown() + ' / ' + gerr())
    pb.wait_for_timeout(300)
    ok('R3 タブBも、携帯電話の番号の画面になる', shown_b() == 'phone', shown_b())
    pg.fill('#g-tel', '07033334444'); pg.click('#g-tel-send'); wait()
    pg.fill('#g-otp', '123456'); pg.click('#g-code-ok'); wait(600)
    ok('R4 タブAで入会できる', gate_hidden(), shown() + ' / ' + gerr())
    ok('R5 タブBは、まだ携帯電話の番号の画面のまま', shown_b() == 'phone' and not gate_b(), shown_b())
    pb.bring_to_front(); pb.evaluate("()=>window.dispatchEvent(new Event('focus'))"); pb.wait_for_timeout(500)
    ok('R6 タブBにもどると、タブBもアプリの画面へ進む', gate_b() and pb.inner_text('#me-mail') == 'saburo@example.com', shown_b())
    pg.bring_to_front(); pg.click('#logout'); wait(600); pb.wait_for_timeout(500)
    ok('R7 タブAでログアウトすると、タブBもトップページにもどる', top_page(pb) and top_page(pg), [view_of(pb), view_of(pg)])
    to_mail(pb)
    pb.fill('#g-email', 'saburo@example.com'); pb.click('#g-send'); pb.wait_for_timeout(300)
    pg.goto(APP + '?apiKey=k&oobCode=c8&mode=signIn&lang=ja'); wait(600)
    ok('R8 2回目のログイン。タブAは、番号を打つ画面', shown() == 'code', shown() + ' / ' + gerr())
    pg.fill('#g-otp', '123456'); pg.click('#g-code-ok'); wait(700); pb.wait_for_timeout(500)
    ok('R9 タブAでログインすると、タブBは、携帯電話の登録の画面を出さずに、アプリの画面へ進む', gate_hidden() and gate_b(), shown() + ' / ' + shown_b())
    pb.close()

    # S. トップページを、スマホの幅で開く
    pg.click('#logout'); wait(600)
    ps = ctx.new_page(); ps.set_viewport_size({'width': 390, 'height': 844})
    ps.on('pageerror', lambda e: logs.append('PAGEERR(S) ' + str(e)))
    ps.on('console', lambda m: m.type == 'error' and logs.append('CONSOLE(S) ' + m.text))
    ps.goto(APP); ps.wait_for_timeout(500)
    ok('S1 スマホの幅でも、最初はトップページ', top_page(ps), view_of(ps))
    ok('S2 スマホの幅では、横にはみ出さない', ps.evaluate("()=>document.documentElement.scrollWidth") == 390, ps.evaluate("()=>document.documentElement.scrollWidth"))
    ok('S3 スマホの幅では、メニューが消えて、「ログイン」と「はじめる」が残る', not seen(ps, '#landing nav') and seen(ps, '#landing header a[href="#login"]'), '')
    ok('S4 スマホの幅では、文、家系図の絵、写真3枚が、縦に並ぶ', ps.evaluate("()=>{const a=document.querySelector('.lp-lc').getBoundingClientRect(),b=document.querySelector('.lp-hero>div:last-child').getBoundingClientRect(),t=[...document.querySelectorAll('.lp-tiles>div')].map(e=>e.getBoundingClientRect());return a.bottom<=b.top+1&&b.bottom<=t[0].top+1&&t[0].bottom<=t[1].top+1&&t[1].bottom<=t[2].top+1}"), '')
    ps.screenshot(path=OUT + 'top_phone.png', full_page=True)
    ps.locator('#landing a', has_text='自分から、家系図をはじめる').click(); ps.wait_for_timeout(300)
    ok('S5 スマホの幅でも、ボタンからメールアドレスの画面へ進む', mail_page(ps), view_of(ps))
    ps.close()

    # T. アドレスの最後に #login を付けて開くと、メールアドレスの画面から始まる
    pg.goto('about:blank'); pg.goto(APP + '#login'); wait(500)
    ok('T1 #login を付けて開くと、メールアドレスの画面から始まる', mail_page(pg) and shown() == 'mail' and 'landing' not in views_of(pg), [view_of(pg), shown(), views_of(pg)])
    pg.goto('about:blank'); pg.goto(APP); wait(500)
    pg.screenshot(path=OUT + 'top_pc.png', full_page=True)

    expected = ('auth/invalid-email', 'auth/invalid-phone-number', 'auth/invalid-verification-code')
    real = [l for l in logs if not any(x in l for x in expected)]
    print('--- 想定どおりの言葉つきのエラー:', len(logs) - len(real), '件 / それ以外:', real if real else 'なし')
    ok('Z 想定していないページのエラーがない', not real, real)
    b.close()

bad = [r for r in results if not r[1]]
print('\nRESULT: %d ok, %d fail' % (len(results) - len(bad), len(bad)))
for r in bad: print('  FAIL', r[0], '::', r[2])
sys.exit(1 if bad else 0)
