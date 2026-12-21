# 本物の支払い（PAY.JP）につないだ時の、料金の画面の試験。
# 本物の Firebase の部品を、グーグルが配っている試験用の Firebase（エミュレーター）に向け、
# PAY.JP は、にせもの（functions/test/fake-payjp.js）に向ける。お金は動かない。
#
# 動かし方（Java と Node.js 22 が要る）：
#   cd tests/rules && npm install && cd ../../functions && npm install && cd ..
#   python3 tests/payment/test_payjp_flow.py            （試験用の Firebase と、にせものの PAY.JP を、この試験が起動して、終わったら止める）
#   python3 tests/payment/test_payjp_flow.py 絵の置き場所  （見本の絵を、そこに置く）
import os, sys, time, json, subprocess, socket, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'flow'))
from common import *
import shims
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
SHOTS = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'out')
os.makedirs(SHOTS, exist_ok=True)
FAKE = 'http://127.0.0.1:4010'
WEBHOOK = f'http://127.0.0.1:5001/{shims.PROJECT}/asia-northeast1/payjpWebhook'

results = []
def ok(name, cond, extra=''):
    results.append((name, bool(cond)))
    print(('OK   ' if cond else 'FAIL ') + name + ((' :: ' + str(extra)[:300]) if extra and not cond else ''), flush=True)

def port_open(p):
    s = socket.socket(); s.settimeout(0.5)
    try: s.connect(('127.0.0.1', p)); return True
    except Exception: return False
    finally: s.close()

def fake(path, method='GET'):
    req = urllib.request.Request(FAKE + path, method=method, data=b'' if method == 'POST' else None)
    with urllib.request.urlopen(req, timeout=10) as r: return json.loads(r.read().decode() or '{}')

def pays(uid):
    d = fs_get(f'users/{uid}/meta/plan') or {}
    arr = (((d.get('fields') or {}).get('pays') or {}).get('arrayValue') or {}).get('values') or []
    return [{k: list(v.values())[0] for k, v in x['mapValue']['fields'].items()} for x in arr]

# にせものの payjp.js。カードの入力欄の代わりに、ふつうの入力欄を出し、トークンは、にせものの PAY.JP で作る。
FAKE_PAYJS = """window.Payjp=function(pk,opt){return {
  elements(){return {create(){return {mount(sel){document.querySelector(sel).innerHTML='<input id="fake-card" value="4242 4242 4242 4242" style="width:100%;border:0;font-size:17px">';}};}};},
  async createToken(el,data){const r=await fetch('FAKE_BASE/v1/tokens',{method:'POST',headers:{Authorization:'Basic '+btoa(pk+':')},body:new URLSearchParams({'card[three_d_secure_status]':'verified','card[name]':data.card.name})});return r.json();}
};};""".replace('FAKE_BASE', FAKE)

def route2(r):
    if r.request.url.startswith('https://js.pay.jp/v2/pay.js'):
        return r.fulfill(status=200, content_type='text/javascript', body=FAKE_PAYJS)
    return route(r)

procs = []
ENV_LOCAL = os.path.join(ROOT, 'functions', '.env.local')
SECRET_LOCAL = os.path.join(ROOT, 'functions', '.secret.local')
try:
    procs.append(subprocess.Popen(['node', os.path.join(ROOT, 'functions', 'test', 'fake-payjp.js'), '4010', WEBHOOK], stdout=open(os.path.join(SHOTS, 'fake-payjp.log'), 'w'), stderr=subprocess.STDOUT))
    open(ENV_LOCAL, 'w').write('HONNIN_TEST=1\nSITE_ORIGIN=http://localhost:5055\nDIGITAL_AUTH_ISSUER=https://example.invalid\nDIGITAL_AUTH_CLIENT_ID=test\nDIGITAL_AUTH_SCOPE=openid\nDIGITAL_AUTH_REDIRECT_URI=http://localhost:5055/cb\nPAYJP_API_BASE=' + FAKE + '/v1\n')
    open(SECRET_LOCAL, 'w').write('DIGITAL_AUTH_CLIENT_KEY=test\nIDENTITY_HMAC_KEY=test-only\nPAYJP_SECRET_KEY=sk_test_fake\nPAYJP_WEBHOOK_TOKEN=whook_test\n')
    procs.append(subprocess.Popen([os.path.join(ROOT, 'tests', 'rules', 'node_modules', '.bin', 'firebase'), 'emulators:start', '--only', 'auth,firestore,storage,functions', '--project', shims.PROJECT],
                                  cwd=ROOT, stdin=subprocess.DEVNULL, stdout=open(os.path.join(SHOTS, 'emulators.log'), 'w'), stderr=subprocess.STDOUT))
    for _ in range(240):
        if all(port_open(p) for p in (9099, 8080, 9199, 5001, 4010)): break
        time.sleep(0.5)
    time.sleep(6)
    clear_all()
    emu('PATCH', f'/v1/projects/{shims.PROJECT}/databases/(default)/documents/config/payment',
        {'fields': {'mode': {'stringValue': 'payjp'}, 'publicKey': {'stringValue': 'pk_test_fake'}}}, host='127.0.0.1:8080')

    FLAGS = ['--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebRTC,PrivateNetworkAccessSendPreflights,PrivateNetworkAccessRespectPreflightResults,BlockInsecurePrivateNetworkRequests']
    with sync_playwright() as p:
        b = p.chromium.launch(args=FLAGS)
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        ctx.route('**/*', route2)
        pg = ctx.new_page()
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)[:300]))
        W = pg.wait_for_timeout
        vis = lambda s: pg.locator(s).first.is_visible()
        n = [0]
        def shot(name):
            n[0] += 1; W(300); pg.screenshot(path=os.path.join(SHOTS, f'{n[0]:02d}_{name}.png'))

        # ログイン（メールのリンクと、携帯電話の番号）
        pg.goto(SITE + '#login'); W(2000)
        pg.fill('#g-email', 'pay@example.com'); pg.click('#g-send'); W(1200)
        from urllib.parse import urlparse, parse_qs
        q = parse_qs(urlparse(oob_link('pay@example.com')).query)
        pg.goto(q['continueUrl'][0] + '?mode=signIn&oobCode=' + q['oobCode'][0] + '&apiKey=fake&lang=ja'); W(2500)
        pg.fill('#g-tel', '09011112222'); pg.click('#g-tel-send'); W(2000)
        pg.fill('#g-otp', sms_code('+819011112222')); pg.click('#g-code-ok'); W(3500)
        uid = pg.evaluate('window.__flFb.user && window.__flFb.user.uid')
        ok('ログインできる', bool(uid))
        ok('本物の支払いの設定を読んで、PAY.JP の部品に切りかわる', pg.evaluate("window.__flPay&&window.__flPay.mode") == 'payjp')

        # 1. 月380円を始める。カードが無いので、カードを入れる画面が出る
        pg.click('#plan-open'); W(800)
        ok('料金の画面に「試しの版です」が出ない', not pg.locator('.ptest').count())
        pg.get_by_role('button', name='月380円で始める').first.click(); W(1200)
        ok('カードを登録していない時は、カードを入れる画面が出る', vis('#pj-over') and vis('#fake-card'))
        pg.click('#pj-over .go'); W(300)
        ok('名前を入れずに押すと、名前の欄のすぐ下に直し方が出る', 'ローマ字' in pg.inner_text('#pj-over .err'))
        pg.fill('#pj-name', 'TARO YAMADA'); W(200)
        shot('カードを入れる画面')
        pg.click('#pj-over .go'); W(5000)
        ok('払ったら、カードを入れる画面が閉じる', not pg.locator('#pj-over').count())
        ps = pays(uid)
        ok('サーバーが支払いの記録を書いた（PAY.JP の支払いの番号 ch_ で、380円）', len(ps) == 1 and ps[0]['id'].startswith('ch_') and ps[0]['yen'] == '380', ps)
        st = fake('/__state')
        subs = list(st['subs'].values())
        ok('PAY.JP に、月払い（380円の毎月の支払い）ができた', len(subs) == 1 and subs[0]['plan']['amount'] == 380 and subs[0]['customer'] == 'fl_' + uid, subs)
        ok('「取り消す」のボタンが出る', vis('#plan-undo'))
        pg.locator('#plan-undo button').click(); W(4000)
        ok('「取り消す」を押すと、PAY.JP で返金して、月払いも消える', len(pays(uid)) == 0 and not fake('/__state')['subs'] and all(c['refunded'] for c in fake('/__state')['charges'].values()))

        # 2. もう一度、月380円を始める。カードは登録済みなので、カードの画面は出ない
        if not vis('.ps'): pg.click('#plan-open'); W(800)
        pg.get_by_role('button', name='月380円で始める').first.click(); W(4000)
        ok('カードを登録済みの時は、カードの画面を出さずに払う', not pg.locator('#pj-over').count() and len(pays(uid)) == 1)
        if not vis('.ps'): pg.click('#plan-open'); W(800)
        ok('料金の画面に、登録したカードの下4けたが出る', '4242' in pg.inner_text('.ps'))
        shot('料金の画面_カード登録済み')

        # 3. 次の月の支払い（PAY.JP からの知らせで、記録に足される）
        sub = list(fake('/__state')['subs'].keys())[0]
        fake('/__renew/' + sub, 'POST'); W(3000)
        ok('次の月：PAY.JP からの知らせで、2回目が記録に足される', len(pays(uid)) == 2, pays(uid))

        # 4. 利用者のブラウザからは、支払いの記録を書きかえられない
        denied = pg.evaluate("""(async()=>{const m=await import('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js');
          try{await m.setDoc(m.doc(window.__flFb.fs,'users/'+window.__flFb.user.uid+'/meta/plan'),{pays:[{id:'x',item:'lump',yen:82080,at:1}]});return false;}catch(e){return e.code;}})()""")
        ok('ブラウザから「一括で払った」と書こうとしても、Firebase が断る', denied == 'permission-denied', denied)

        # 5. 写真を15枚足す（100円）。カードの画面は出ない
        if not vis('.ps'): pg.click('#plan-open'); W(800)
        pg.get_by_role('button', name='写真を15枚足す').first.click(); W(4000)
        ps = pays(uid)
        ok('写真を15枚足す：100円を払い、記録に足される', len(ps) == 3 and any(x['item'] == 'addPhoto' and x['yen'] == '100' for x in ps), ps)

        # 6. 月払いをやめる → 取り消す（元にもどす）
        if not vis('.ps'): pg.click('#plan-open'); W(800)
        pg.get_by_role('button', name='月払いをやめる').click(); W(3500)
        ok('月払いをやめると、PAY.JP の月払いが止まる', fake('/__state')['subs'][sub]['status'] == 'canceled')
        pg.locator('#plan-undo button').click(); W(3500)
        ok('「取り消す」で、月払いが元にもどる', fake('/__state')['subs'][sub]['status'] == 'active')

        # 7. 払った記録から、100円の支払いを取り消す
        if not vis('.ps'): pg.click('#plan-open'); W(800)
        btns = pg.get_by_role('button', name='この支払いを取り消す')
        ok('払った記録に「この支払いを取り消す」が出る', btns.count() >= 1)
        btns.first.click(); W(4000)
        ok('取り消すと、PAY.JP で返金され、記録から消える', len(pays(uid)) == 2 and sum(1 for c in fake('/__state')['charges'].values() if c['refunded']) == 2, pays(uid))
        shot('払った記録から取り消したあと')

        # 8. 一括払い。月払いは PAY.JP でも止まる
        if not vis('.ps'): pg.click('#plan-open'); W(800)
        pg.get_by_role('button', name='82,080円を一括で払う').first.click(); W(4000)
        ok('一括82,080円を払うと、月払いは PAY.JP でも止まる', any(x['item'] == 'lump' and x['yen'] == '82080' for x in pays(uid)) and fake('/__state')['subs'][sub]['status'] == 'canceled')
        shot('一括で払ったあと')

        ok('画面に、プログラムの失敗が出ていない', not errors, errors)
        b.close()
finally:
    for pr in procs:
        try: pr.terminate(); pr.wait(timeout=20)
        except Exception: pass
    for f in (ENV_LOCAL, SECRET_LOCAL):
        try: os.remove(f)
        except Exception: pass

good = sum(1 for _, c in results if c)
print(f'{len(results)} 個のうち {good} 個が通った')
sys.exit(0 if good == len(results) else 1)
