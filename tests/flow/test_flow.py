# 5つの機能を、利用者の動きの順に、最初から最後まで1回たどる試験。
# 本物の Firebase の部品を使い、つなぐ先だけを、グーグルが配っている試験用の Firebase（エミュレーター）に向ける。
# 本人確認は、サーバーの試験用の仕組み（HONNIN_TEST=1）で、済んだことにする。AIの返事は、にせもの（tests/jibunshi_fb）が返す。
#
# 動かし方（Java と Node.js 22 が要る）：
#   cd tests/rules && npm install && cd ../../functions && npm install && cd ..
#   python3 tests/flow/test_flow.py            （試験用の Firebase を、この試験が起動して、終わったら止める）
#   python3 tests/flow/test_flow.py 絵の置き場所  （スマホの幅の見本の絵を、そこに置く）
import os, sys, time, hashlib, subprocess, socket, base64, struct, zlib
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from common import *
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
SHOTS = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'out')
os.makedirs(SHOTS, exist_ok=True)

def _png(w=160, h=120, c=(200, 120, 80)):
    raw = b''.join(b'\x00' + b''.join(bytes([(c[0] + x) % 256, (c[1] + y) % 256, c[2]]) for x in range(w)) for y in range(h))
    def chunk(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')

results = []
def ok(name, cond, extra=''):
    results.append((name, bool(cond)))
    print(('OK   ' if cond else 'FAIL ') + name + ((' :: ' + str(extra)[:300]) if extra and not cond else ''), flush=True)

def port_open(p):
    s = socket.socket(); s.settimeout(0.5)
    try: s.connect(('127.0.0.1', p)); return True
    except Exception: return False
    finally: s.close()

# ---- 試験用の Firebase を起動する ----
emu_proc = None
ENV_LOCAL = os.path.join(ROOT, 'functions', '.env.local')
SECRET_LOCAL = os.path.join(ROOT, 'functions', '.secret.local')
if not port_open(5001):
    open(ENV_LOCAL, 'w').write('HONNIN_TEST=1\nSITE_ORIGIN=http://localhost:5055\nDIGITAL_AUTH_ISSUER=https://example.invalid\nDIGITAL_AUTH_CLIENT_ID=test\nDIGITAL_AUTH_SCOPE=openid\nDIGITAL_AUTH_REDIRECT_URI=http://localhost:5055/cb\n')
    open(SECRET_LOCAL, 'w').write('DIGITAL_AUTH_CLIENT_KEY=test\nIDENTITY_HMAC_KEY=test-only\nPAYJP_SECRET_KEY=\nPAYJP_WEBHOOK_TOKEN=\n')
    emu_proc = subprocess.Popen([os.path.join(ROOT, 'tests', 'rules', 'node_modules', '.bin', 'firebase'), 'emulators:start', '--only', 'auth,firestore,storage,functions', '--project', shims.PROJECT],
                                cwd=ROOT, stdin=subprocess.DEVNULL, stdout=open(os.path.join(SHOTS, 'emulators.log'), 'w'), stderr=subprocess.STDOUT)
    for _ in range(240):
        if all(port_open(p) for p in (9099, 8080, 9199, 5001)): break
        time.sleep(0.5)
    time.sleep(6)
clear_all()

# ほかの会員（親戚）を1人用意する。本人確認が済んでいて、家系図に「山田 太郎（1972年生まれ）」がいる人。
key = hashlib.sha256('山田太郎'.encode()).hexdigest()[:40]
fs_put('verified/uidKin', {'at': 1})
fs_put(f'finders/{key}/owners/uidKin_p9', {'uid': 'uidKin', 'pid': 'p9', 'by': '1972', 'sex': 'm', 'self': False, 'ts': 1})

AI_INIT = """window.__aiReplies={chapter:{title:'豊橋工業高校の3年間',body:'私は、1988年の春に、豊橋工業高校に入学した。\\n\\n同じ学年の仲間からは、なっちゃんと呼ばれていた。'},
  question:{question:'この写真は、いつ、どこで撮りましたか。'},text:''};
try{delete window.webkitSpeechRecognition;}catch(e){} window.webkitSpeechRecognition=undefined; window.SpeechRecognition=undefined;"""
FLAGS = ['--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebRTC,PrivateNetworkAccessSendPreflights,PrivateNetworkAccessRespectPreflightResults,BlockInsecurePrivateNetworkRequests']

n_shot = [0]
def shot(pg, name, full=False):
    n_shot[0] += 1
    pg.wait_for_timeout(300)
    pg.screenshot(path=os.path.join(SHOTS, f'{n_shot[0]:02d}_{name}.png'), full_page=full)

try:
  with sync_playwright() as p:
    b = p.chromium.launch(args=FLAGS)
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, accept_downloads=True)
    ctx.route('**/*', route)
    ctx.add_init_script(AI_INIT)
    pg = ctx.new_page()
    errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)[:300]))
    W = pg.wait_for_timeout
    vis = lambda s: pg.locator(s).first.is_visible()

    # 1. トップページの年表。ログインしないで、生年月日と高校を入れる
    pg.goto(SITE + 'slide/'); W(1500)
    shot(pg, 'トップページ')
    pg.locator('#nenpyo').scroll_into_view_if_needed(); W(300)
    pg.fill('#by', '1972'); pg.select_option('#bm', '5'); pg.select_option('#bd', '20'); W(500)
    kou = pg.locator('[data-p="kou"] .sc-row').first
    kou.locator('.sc-name').click(); kou.locator('.sc-name').type('豊橋工業', delay=20); W(800)
    pg.keyboard.press('Escape'); W(200)
    kou.locator('.sc-nick input').fill('なっちゃん'); W(400)
    ok('年表：生年月日と高校を入れると、年表が出る', vis('#periods') and pg.locator('#periods').inner_text().count('1972') > 0)
    kou.scroll_into_view_if_needed(); shot(pg, '年表_生年月日と高校')

    # 2. 「同級生や子孫に見つけてもらう」→ 本名 → 本人確認の画面
    pg.click('#findMe'); W(600)
    pg.fill('#realName', '山田 太郎'); W(300)
    ok('年表：「同級生や子孫に見つけてもらう」で、本名の欄と、本人確認への入口が出る', vis('#honmyo') and vis('#toHonnin'))
    shot(pg, '年表_本名と本人確認の入口')
    href = pg.get_attribute('#toHonnin', 'href')
    ok('年表：本人確認の入口は、同じサイトの本人確認の画面へ行く（familetter.net ではない）', href.startswith('../honnin/'), href)
    pg.click('#toHonnin'); W(1500)
    ok('本人確認：ログインしていない時は、ログインの画面への入口が出る', vis('#s-login'))
    shot(pg, '本人確認_ログインが要る')

    # 3. ログイン（メールのリンクと、携帯電話の番号）。済んだら、本人確認の画面に自動で戻る
    pg.click('#login-link'); W(1500)
    pg.fill('#g-email', 'taro@example.com'); pg.click('#g-send'); W(1200)
    link = oob_link('taro@example.com')
    from urllib.parse import urlparse, parse_qs
    q = parse_qs(urlparse(link).query)
    pg.goto(q['continueUrl'][0] + '?mode=signIn&oobCode=' + q['oobCode'][0] + '&apiKey=fake&lang=ja'); W(2500)
    pg.fill('#g-tel', '09012345678'); pg.click('#g-tel-send'); W(2000)
    pg.fill('#g-otp', sms_code('+819012345678')); pg.click('#g-code-ok'); W(3500)
    ok('ログイン：済んだら、本人確認の画面に戻る', '/honnin/' in pg.url and vis('#s-name'), pg.url)
    ok('本人確認：年表で入れた本名が、姓と名の欄に入っている', pg.input_value('#sei') == '山田' and pg.input_value('#mei') == '太郎', pg.input_value('#sei') + '/' + pg.input_value('#mei'))
    shot(pg, '本人確認_1本名')

    # 4. 本人確認（試験用の、済んだことにする仕組み）
    pg.locator('#f-name button[type=submit], #f-name .btn.primary').first.click(); W(1200)
    ok('本人確認：本名のあと、マイナンバーカードの画面が出る', vis('#s-card'))
    shot(pg, '本人確認_2マイナンバーカード')
    pg.click('#go'); W(4000)
    ok('本人確認：試験用の、済んだことにする画面が出る', vis('#s-test'), pg.url)
    pg.fill('#t-birth', '1972-05-20') if pg.locator('#t-birth').input_value() == '' else None
    pg.click('#t-go'); W(4000)
    ok('本人確認：完了の画面が出て、名札に「本人」の印が付く', vis('#s-done') and 'on' in (pg.get_attribute('#seal', 'class') or ''))
    ok('本人確認：サーバーが本人確認の印（verified）を書いた', fs_get('verified/' + pg.evaluate("(async()=>{const m=await import('/honnin/fb.js');return m.auth.currentUser.uid})()")) is not None)
    shot(pg, '本人確認_3完了')
    ok('本人確認：完了の画面に「前の画面にもどる」がある', vis('#back-link'))

    # 5. 年表に戻る。本人確認が済んだので、同じ学年の人のあだ名が見える状態になる
    pg.click('#back-link'); W(3500)
    ok('年表：前の画面（年表）に戻る', '/slide/' in pg.url, pg.url)
    uid = pg.evaluate("window.FL_NENPYO_CLOUD && window.FL_NENPYO_CLOUD.user && window.FL_NENPYO_CLOUD.user.uid")
    ok('年表：ログインしていて、本人確認が済んだと分かっている', uid and pg.evaluate("window.FL_NENPYO_CLOUD.verified"))
    W(1500)
    nen = fs_get(f'users/{uid}/meta/nenpyo')
    ok('年表：年表が Firebase に保存された（AIの質問が読む形：birth と schools）', nen and 'birth' in nen.get('fields', {}) and 'schools' in nen.get('fields', {}), nen)
    pg.locator('#nenpyo').scroll_into_view_if_needed(); shot(pg, '年表_本人確認のあと')

    # 6. 家系図の画面。自分を登録して、写真を入れる。2枚目で、料金の案内が出る
    pg.goto(SITE); W(3500)
    ok('家系図：ログインしたまま、家系図の画面が出る', vis('#tab-tree'))
    pg.get_by_role('button', name='自分を登録する', exact=True).click(); W(300)
    pg.fill('#f-name', '山田 太郎'); pg.fill('#f-by', '1972'); pg.check('#f-sex-m')
    pg.set_input_files('#f-photo', {'name': 'me.png', 'mimeType': 'image/png', 'buffer': _png()}); W(800)
    pg.locator('#modal .sheet .btn.main').click(); W(2000)
    ok('家系図：自分を写真つきで登録できた（無料の写真1枚）', pg.locator('#tree .pcard', has_text='山田 太郎').count() > 0)
    shot(pg, '家系図_自分を登録')
    pg.get_by_role('button', name='母を足す', exact=True).click(); W(300)
    pg.fill('#f-name', '山田 花子'); pg.fill('#f-by', '1945')
    pg.set_input_files('#f-photo', {'name': 'mother.png', 'mimeType': 'image/png', 'buffer': _png(c=(90, 160, 200))}); W(800)
    pg.locator('#modal .sheet .btn.main').click(); W(1500)
    ok('料金：無料の写真は1枚までなので、2枚目で料金の案内が出る', vis('#plan-over'), pg.locator('body').inner_text()[:200])
    shot(pg, '料金の案内_無料の写真は1枚まで')

    # 7. 月380円を払ったことにする → 止めていた保存が続く → 残りの量が出る
    pg.locator('#plan-over button', has_text='月380円').first.click(); W(2500)
    ok('料金：払うと、止めていた保存がそのまま続く（母が写真つきで登録される）', pg.locator('#tree .pcard', has_text='山田 花子').count() > 0)
    plan = fs_get(f'users/{uid}/meta/plan')
    ok('料金：支払いの記録（meta/plan）に、月払いの1回目が入った', plan and 'monthly' in plan.get('fields', {}), plan)
    bar = pg.inner_text('#plan-bar')
    ok('残りの量：画面の上に、あと入れられる動画と写真の量が出る', 'あと入れられる量' in bar and '分' in bar and '枚' in bar, bar)
    pg.evaluate("window.scrollTo(0,0)"); shot(pg, '残りの量')

    # 8. AIの機能を払う前に、自分史の画面を開くと、支払いの画面への入口が出る
    pg.locator('nav.tabs a.tablink').click(); W(3000)
    ok('自分史：AIの機能を払っていない時は、支払いの画面への入口が出る', pg.locator('a', has_text='AIの機能の支払いの画面を開く').count() > 0, pg.locator('body').inner_text()[:300])
    shot(pg, '自分史_払っていない時')
    pg.locator('a', has_text='AIの機能の支払いの画面を開く').first.click(); W(3500)
    ok('料金：自分史の画面から来ると、料金と残りの量の画面が開く', vis('#plan-over') and vis('#plan-ai'))
    shot(pg, '料金と残りの量_AIの機能')
    pg.locator('#plan-over button', has_text='AIを月300円で使う').click(); W(2000)
    ok('料金：AIの機能の月払い（月300円）が済んだ', 'AIと一緒に自分史を作る機能を、使えます' in pg.inner_text('#plan-over'))
    pg.keyboard.press('Escape'); W(300)

    # 9. AIの質問に答える → 章の下書きができる
    pg.locator('nav.tabs a.tablink').click(); W(3500)
    qtext = pg.inner_text('#q-text') if vis('#q-text') else ''
    ok('自分史：AIの質問が出る', len(qtext) > 3, pg.locator('body').inner_text()[:300])
    shot(pg, '自分史_質問')
    pg.fill('#a-text', '祖父が付けた名前です。'); pg.click('#a-save'); W(800)
    ok('自分史：答えを保存すると、次の質問に進む', pg.inner_text('#q-text') != qtext)
    found = ''
    for _ in range(15):
        t = pg.inner_text('#q-text')
        if '豊橋工業' in t: found = t; break
        pg.click('#q-skip'); W(400)
    ok('自分史：年表で入れた高校（豊橋工業）についての質問が出る', found, pg.inner_text('#q-text'))
    shot(pg, '自分史_年表の高校についての質問')
    pg.fill('#a-text', '高校では、同じ学年の仲間から、なっちゃんと呼ばれていました。'); pg.click('#a-save'); W(800)
    if vis('#ch-now'):
        pg.click('#ch-now'); W(2500)
    chap = pg.locator('#b-list .chap').count()
    ok('自分史：章の下書きができる', chap > 0, pg.locator('body').inner_text()[:400])
    pg.locator('#b-list').scroll_into_view_if_needed() if chap else None
    shot(pg, '自分史_章の下書き')

    # 10. 親戚の家系図をさがす
    pg.goto(SITE); W(3500)
    pg.locator('.tabs button', has_text='親戚とつながる').click(); W(800)
    shot(pg, '親戚とつながる')
    pg.get_by_role('button', name='親戚の家系図をさがす', exact=True).click(); W(3000)
    res = pg.inner_text('#kin-res')
    ok('親戚：同じ人がいる親戚の家系図が見つかる', '見つかりました' in res, res)
    ok('親戚：本人確認が済んでいるので、申しこみのボタンが押せる', pg.locator('#kin-res button', has_text='親戚として申しこむ').is_enabled())
    pg.locator('#kin-res').scroll_into_view_if_needed(); shot(pg, '親戚の家系図が見つかった')

    ok('どの画面でも、プログラムの誤りが出なかった', not errors, errors)
    b.close()
finally:
    if emu_proc:
        emu_proc.terminate()
        try: emu_proc.wait(20)
        except Exception: emu_proc.kill()
        for f in (ENV_LOCAL, SECRET_LOCAL):
            try: os.remove(f)
            except Exception: pass

n_ok = sum(1 for _, c in results if c)
print(f'{len(results)} 個のうち、{n_ok} 個が通った')
sys.exit(0 if n_ok == len(results) else 1)
