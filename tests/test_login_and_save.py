# 本番の最初の版の試験。Firebase の部品は、にせもの（/home/claude/gs-test/fb/*.js）に差しかえる。
# 使い方: python3 tests/test_login_and_save.py   （Python と Playwright と Chrome が要る）
import sys, os, base64, json
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
HTML = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'docs', 'index.html')
FB = os.path.join(HERE, 'fb') + os.sep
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
    if u.split('?')[0] == APP or u.split('?')[0] == APP + 'index.html':
        return r.fulfill(status=200, content_type='text/html; charset=utf-8', body=open(HTML, encoding='utf-8').read())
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

    # A. 初めて開く
    pg.goto(APP); wait(400)
    ok('A1 最初はメールアドレスの画面', shown() == 'mail' and not gate_hidden(), shown())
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
    ok('D2 入会できて、ログインの画面が消える', gate_hidden(), shown() + ' / ' + gerr())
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
    ok('G1 開き直しても、ログインしたまま', gate_hidden(), shown())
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
    ok('I1 ログアウトすると、メールアドレスの画面にもどる', shown() == 'mail' and not gate_hidden(), shown())
    ok('I2 ログアウトしたあとは、家系図が見えない', pg.locator('#tree .pcard').count() == 0, pg.locator('#tree .pcard').count())

    # J. 2回目のログイン（携帯電話の番号で確かめる）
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
    pg.fill('#g-email', 'taro@example.com'); pg.click('#g-send'); wait()
    pg.evaluate("()=>localStorage.removeItem('gs-mail')")
    pg.goto(APP + '?apiKey=k&oobCode=c3&mode=signIn&lang=ja'); wait(500)
    ok('K1 メールアドレスを打ち直す画面', shown() == 'ask', shown())
    pg.fill('#g-email2', 'jiro@example.com'); pg.click('#g-ask-ok'); wait(400)
    ok('K2 違うメールアドレスで言葉が出て、同じ画面のまま', shown() == 'ask' and 'メールアドレスが違います' in gerr(), shown() + ' / ' + gerr())
    pg.fill('#g-email2', 'taro@example.com'); pg.click('#g-ask-ok'); wait(500)
    ok('K3 正しいメールアドレスで、番号を打つ画面へ進む', shown() == 'code', shown() + ' / ' + gerr())
    pg.click('#g-code-back'); wait(400)
    ok('K4 「最初からやり直す」で、メールアドレスの画面にもどる', shown() == 'mail', shown())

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
    pg.fill('#g-email', 'jiro@example.com'); pg.click('#g-send'); wait()
    pg.goto(APP + '?apiKey=k&oobCode=c5&mode=signIn&lang=ja'); wait(500)
    ok('M1 別の人は、携帯電話の番号の画面から始まる', shown() == 'phone', shown() + ' / ' + gerr())
    pg.click('#g-phone-back'); wait(400)
    ok('M2 「メールアドレスを打つ所からやり直す」で、メールアドレスの画面にもどる', shown() == 'mail', shown())
    pg.fill('#g-email', 'jiro@example.com'); pg.click('#g-send'); wait()
    pg.goto(APP + '?apiKey=k&oobCode=c6&mode=signIn&lang=ja'); wait(500)
    pg.fill('#g-tel', '08011112222'); pg.click('#g-tel-send'); wait()
    pg.fill('#g-otp', '123456'); pg.click('#g-code-ok'); wait(600)
    ok('M3 別の人の家系図は、空から始まる', gate_hidden() and pg.locator('#tree .pcard').count() == 0, pg.locator('#tree .pcard').count())
    ok('M4 注意の帯が出ていない', banner() == '', banner())

    expected = ('auth/invalid-email', 'auth/invalid-phone-number', 'auth/invalid-verification-code')
    real = [l for l in logs if not any(x in l for x in expected)]
    print('--- 想定どおりの言葉つきのエラー:', len(logs) - len(real), '件 / それ以外:', real if real else 'なし')
    ok('Z 想定していないページのエラーがない', not real, real)
    b.close()

bad = [r for r in results if not r[1]]
print('\nRESULT: %d ok, %d fail' % (len(results) - len(bad), len(bad)))
for r in bad: print('  FAIL', r[0], '::', r[2])
sys.exit(1 if bad else 0)
