# インタビュー動画の試験。カメラとマイクは、Chromium のにせもののカメラと、作った声の WAV（話す・黙る・短い声をくり返す）を使う。
# Firebase の部品は、test_login_and_save.py と同じにせもの（tests/fb/*.js、tests/fb13/*.js）に差しかえる。
# 使い方: python3 tests/test_interview_video.py   （Python と Playwright と Chromium が要る）
import sys, os, json, math, struct, random
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
HTML = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'docs', 'index.html')
FB = os.path.join(HERE, 'fb') + os.sep
FB13 = os.path.join(HERE, 'fb13') + os.sep
IMG = os.path.join(os.path.dirname(os.path.abspath(HTML)), 'img') + os.sep
ORIGIN = 'https://natsume-png.github.io'
APP = ORIGIN + '/familetter/'
OUT = os.path.join(HERE, 'out') + os.sep
os.makedirs(OUT, exist_ok=True)

# 作った声。0.8秒黙る、1.2秒話す、1.5秒黙る、0.5秒の短い声（「えー」の代わり）、0.6秒黙る、1.6秒話す、2.0秒黙る（8.2秒で、くり返す）
def make_wav(path):
    R = 48000; random.seed(1)
    plan = [(0, 0.8), (1, 1.2), (0, 1.5), (1, 0.5), (0, 0.6), (1, 1.6), (0, 2.0)]
    out = bytearray(); t = 0.0
    for on, d in plan:
        for i in range(int(R * d)):
            x = (random.random() - 0.5) * 0.002
            if on:
                f0 = 140 + 15 * math.sin(2 * math.pi * 5 * t)
                am = 0.6 + 0.4 * math.sin(2 * math.pi * 4 * t)
                x += am * 0.25 * sum(math.sin(2 * math.pi * f0 * k * t) / k for k in range(1, 8))
                x += (random.random() - 0.5) * 0.05 * am
            out += struct.pack('<h', int(max(-1, min(1, x)) * 32767)); t += 1 / R
    hdr = b'RIFF' + struct.pack('<I', 36 + len(out)) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 1, 1, R, R * 2, 2, 16) + b'data' + struct.pack('<I', len(out))
    open(path, 'wb').write(hdr + bytes(out))
WAV = OUT + 'voice.wav'
make_wav(WAV)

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
        return r.fulfill(status=200, content_type='text/javascript', body=open(FB + u.rsplit('/', 1)[1], encoding='utf-8').read())
    if u.startswith('https://www.gstatic.com/firebasejs/13.5.1/'):
        return r.fulfill(status=200, content_type='text/javascript', body=open(FB13 + u.rsplit('/', 1)[1], encoding='utf-8').read())
    b = u.split('?')[0].split('#')[0]
    if b == APP or b == APP + 'index.html':
        return r.fulfill(status=200, content_type='text/html; charset=utf-8', body=open(HTML, encoding='utf-8').read())
    if b.startswith(APP + 'top/'):  # トップページの見た目と写真は、tests/test_login_and_save.py で試す
        return r.fulfill(status=200, body='')
    if b.startswith(APP + 'img/'):
        f = IMG + b.rsplit('/', 1)[1]
        if os.path.exists(f):
            return r.fulfill(status=200, content_type='image/png' if f.endswith('.png') else 'image/jpeg', body=open(f, 'rb').read())
        return r.fulfill(status=404, body='')
    # 料金と残りの量（docs/plan/）は、tests/test_plan.py で試す。この試験では、無料の上限を外すために、中身の無いファイルを返す
    if b.startswith(APP + 'plan/') and b.endswith('.js'):
        return r.fulfill(status=200, content_type='text/javascript', body='')
    # 親戚とつながる機能（docs/connect/）は、tests/test_connect.py で試す。この試験では、ファイルをそのまま返す
    if b.startswith(APP + 'connect/'):
        f = os.path.join(os.path.dirname(os.path.abspath(HTML)), 'connect', b.rsplit('/', 1)[1])
        if os.path.exists(f):
            return r.fulfill(status=200, content_type='text/css' if f.endswith('.css') else 'text/javascript', body=open(f, encoding='utf-8').read())
        return r.fulfill(status=404, body='')
    if u.startswith('https://firebasestorage.googleapis.com/'):
        return r.fulfill(status=200, content_type='video/webm', body=b'')
    if 'fonts.googleapis.com' in u or 'fonts.gstatic.com' in u:
        return r.fulfill(status=200, content_type='text/css', body='')
    return r.abort()

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + WAV, '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 900})
    ctx.grant_permissions(['camera', 'microphone'], origin=ORIGIN)
    ctx.route('**/*', route)
    # ログインしている人にもトップページを見せる動きは、tests/test_login_and_save.py で試す。この試験では移らないようにする
    ctx.add_init_script("window.FL_AFTER_LOGIN=''")
    pg = ctx.new_page()
    logs = []
    pg.on('pageerror', lambda e: logs.append('PAGEERR ' + str(e)))
    pg.on('console', lambda m: m.type == 'error' and logs.append('CONSOLE ' + m.text))
    wait = lambda ms=250: pg.wait_for_timeout(ms)
    fs = lambda: json.loads(pg.evaluate("()=>localStorage.getItem('__fake_fs')||'{}'"))
    banner = lambda: pg.evaluate("()=>{const b=document.getElementById('banner');return b.hidden?'':b.textContent}")

    # 入会して、自分を登録する
    pg.goto(APP); wait(400)
    pg.locator('#landing a', has_text='ログイン').click(); wait(250)
    pg.fill('#g-email', 'video@example.com'); pg.click('#g-send'); wait()
    pg.goto(APP + '?apiKey=k&oobCode=v1&mode=signIn&lang=ja'); wait(500)
    # 携帯電話の番号は聞かない（メールのリンクだけでログインする）
    U = pg.evaluate("()=>JSON.parse(localStorage.getItem('__fake_auth')).users['video@example.com'].uid")
    pg.get_by_role('button', name='自分を登録する', exact=True).click(); wait(150)
    pg.fill('#f-name', '森田 一郎'); pg.fill('#f-by', '1948'); pg.check('#f-sex-m')
    pg.locator('#modal .sheet .btn.main').click(); wait(400)
    answers = lambda: [v for k, v in fs().items() if k.startswith('users/' + U + '/interviews/')]
    meta = lambda: fs().get('users/' + U + '/meta/app', {})

    # V. インタビュー動画の画面
    pg.locator('.tabs button', has_text='インタビュー動画').click(); wait(300)
    ok('V1 「インタビュー動画」のタブを押すと、インタビュー動画の画面が出る', pg.is_visible('#tab-video') and not pg.is_visible('#tab-journal'), '')
    ok('V2 カメラをつける前は、写真と「カメラをつける」と、1つ目の質問が出る', pg.is_visible('#v-ph') and pg.is_visible('#v-on') and pg.inner_text('#v-qn').startswith('質問 1 / 12') and '生まれた場所' in pg.inner_text('#v-q'), pg.inner_text('#v-qn'))
    ok('V3 カメラをつける前は、「録画を始める」は押せない', pg.is_disabled('#v-rec'), '')
    ok('V4 質問の一覧に、12個の質問が出る', pg.locator('#v-chips .qchip').count() == 12, pg.locator('#v-chips .qchip').count())
    ok('V5 撮った答えが無い時は、最初にやることを書いた文が出る', '最初の質問に答えてください' in pg.inner_text('#v-list') and '（0本）' in pg.inner_text('#v-count'), pg.inner_text('#v-list'))
    pg.screenshot(path=OUT + 'v_before.png')
    pg.click('#v-next'); wait(100)
    ok('V6 「次の質問」で、2つ目の質問になる', pg.inner_text('#v-qn').startswith('質問 2 / 12'), pg.inner_text('#v-qn'))
    pg.click('#v-prev'); wait(100)
    ok('V7 「前の質問」で、1つ目の質問にもどる', pg.inner_text('#v-qn').startswith('質問 1 / 12'), pg.inner_text('#v-qn'))
    pg.check('#v-adult'); wait(300)
    ok('V8 「私は18歳以上です」に印を付けると、覚えて、欄が消える', meta().get('adult', {}).get('me') is True and not pg.is_visible('#v-adult-box'), meta().get('adult'))

    pg.click('#v-on'); wait(1200)
    ok('V9 「カメラをつける」で、カメラの映像が出る', pg.evaluate("()=>{const v=document.getElementById('v-cam');return !v.hidden&&v.videoWidth>0}") and not pg.is_visible('#v-on') and pg.is_visible('#v-flip'), '')
    ok('V10 カメラをつけると、「録画を始める」が押せる', pg.is_enabled('#v-rec'), '')

    def record(sec):
        pg.click('#v-rec'); wait(int(sec * 1000)); pg.click('#v-rec')
    def wait_saved(n, limit=15000):
        t = 0
        while t < limit:
            if len(answers()) >= n and pg.is_hidden('#v-prog'): return True
            wait(250); t += 250
        return False

    # 1本目：短い声を「えー」とみなす答えを、にせもののAIに返させる
    pg.evaluate("()=>{window.__aiReply={fillers:[2]};window.__ai={calls:[]};}")
    pg.click('#v-rec'); wait(1500)
    ok('V11 録画中は、赤い印と時間が出て、ボタンが「録画を止める」になる', pg.is_visible('#v-badge') and pg.inner_text('#v-rec-t') == '録画を止める' and pg.is_disabled('#v-next'), pg.inner_text('#v-rec-t'))
    pg.screenshot(path=OUT + 'v_recording.png')
    wait(7000); pg.click('#v-rec')
    ok('V12 録画を止めると、保存して、記録が1つできる', wait_saved(1), [banner(), pg.inner_text('#v-err')])
    a = answers()[0] if answers() else {}
    ok('V13 記録に、質問、動画の場所、長さが入る', a.get('q', '').startswith('生まれた場所') and '%2Fvideos%2F' in a.get('url', '') and 7 < a.get('dur', 0) < 11, {k: a.get(k) for k in ('q', 'url', 'dur', 'type')})
    up = pg.evaluate("()=>(window.__uploads||[]).filter(x=>x.path.includes('/videos/'))")
    ok('V14 動画は、自分の uid の videos の下に、動画の形で保存される', len(up) == 1 and up[0]['path'].startswith('users/' + U + '/videos/') and up[0]['type'] in ('video/webm', 'video/mp4'), up)
    ok('V15 無音の場所が見つかって、飛ばす場所（cuts）に入る', a.get('an') == 'ok' and a.get('nsil', 0) >= 1 and len(a.get('cuts', [])) >= 2, {k: a.get(k) for k in ('an', 'nsil', 'cuts')})
    calls = pg.evaluate("()=>window.__ai.calls")
    ok('V16 AIには、頼む文と、短い声を WAV にした物を送る', len(calls) == 1 and 'つなぎの声' in calls[0][0].get('text', '') and any(x.get('mimeType') == 'audio/wav' for x in calls[0]), calls[:1])
    ok('V17 AIが「えー」と答えた声も、飛ばす場所に入る', a.get('ai') == 'ok' and a.get('nfil') == 1, {k: a.get(k) for k in ('ai', 'nfil', 'cuts')})
    kept = a.get('dur', 0) - sum(c['e'] - c['s'] for c in a.get('cuts', []))
    ok('V18 飛ばしたあとの長さは、元の長さより短い', 0 < kept < a.get('dur', 0) - 1.5, [a.get('dur'), kept])
    ok('V19 保存したことと、短くなった長さを知らせる', '答えを保存しました' in pg.inner_text('#v-msg') and 'になりました' in pg.inner_text('#v-msg'), pg.inner_text('#v-msg'))
    ok('V20 保存のあと、次の質問に自動で進み、答えた質問に「✓」が付く', pg.inner_text('#v-qn').startswith('質問 2 / 12') and pg.locator('#v-chips .qchip.done').count() == 1, pg.inner_text('#v-qn'))
    ok('V21 撮った答えの一覧に、1本出る', pg.locator('#v-list .vcard').count() == 1 and '（1本）' in pg.inner_text('#v-count') and '「えー」「あのー」を1か所' in pg.inner_text('#v-list'), pg.inner_text('#v-list'))
    pg.screenshot(path=OUT + 'v_saved.png', full_page=True)

    # 再生
    pg.locator('#v-list .vcard button', has_text='再生する').click(); wait(300)
    ok('V22 「再生する」で、飛ばして再生する印の付いた画面が出る', pg.is_visible('#modal video.vbig') and pg.is_checked('#v-skip') and ' / ' in pg.inner_text('#modal .vtm'), pg.inner_text('#modal') if pg.is_visible('#modal') else '')
    pg.locator('#modal button', has_text='閉じる').click(); wait(150)
    ok('V23 「閉じる」で、再生の画面が消える', pg.is_hidden('#modal'), '')

    # 自分で考えた質問
    pg.fill('#v-newq', '得意だった料理は何ですか。'); pg.click('#v-addq'); wait(300)
    ok('V24 自分で考えた質問を足すと、一覧の最後に出て、その質問になる', pg.locator('#v-chips .qchip').count() == 13 and '得意だった料理' in pg.inner_text('#v-q') and meta().get('iq', {}).get('me') == ['得意だった料理は何ですか。'], pg.inner_text('#v-q'))
    pg.locator('#v-chips .qx').click(); wait(300)
    ok('V25 「×」で、自分で考えた質問を外せる', pg.locator('#v-chips .qchip').count() == 12 and meta().get('iq', {}).get('me') == [], meta().get('iq'))

    # 保存の失敗と、やり直し
    pg.evaluate("()=>{window.__upFail='storage/retry-limit-exceeded';}")
    record(2.5); wait(1500)
    ok('V26 保存に失敗すると、直し方と「もう一度保存する」が出る', 'もう一度保存する' in pg.inner_text('#v-err') and pg.is_visible('#v-retry') and len(answers()) == 1, pg.inner_text('#v-err'))
    pg.evaluate("()=>{delete window.__upFail;}")
    pg.click('#v-retry')
    ok('V27 「もう一度保存する」で、撮った動画を保存できる', wait_saved(2) and pg.is_hidden('#v-retry'), pg.inner_text('#v-err'))

    # 保存をやめる
    pg.evaluate("()=>{window.__upSlow=1;}")
    record(2.5)
    pg.wait_for_selector('#v-stop', state='visible', timeout=5000); wait(300); pg.click('#v-stop'); wait(1200)
    ok('V28 「保存をやめる」で、保存をやめて、記録は増えない', 'やめました' in pg.inner_text('#v-err') and len(answers()) == 2, pg.inner_text('#v-err'))
    pg.evaluate("()=>{delete window.__upSlow;}")

    # AIが使えない時は、無音だけ取る
    pg.evaluate("()=>{window.__aiFail={code:'appCheck/fetch-status-error',message:'AppCheck failed'};}")
    record(4)
    ok('V29 AIが使えない時も、動画を保存して、無音だけ取る', wait_saved(3), pg.inner_text('#v-err'))
    last = sorted(answers(), key=lambda x: x['ts'])[-1]
    ok('V30 AIが使えなかったことを、記録と一覧に出す', last.get('ai') == 'fail' and '取れませんでした' in pg.inner_text('#v-list'), last.get('ai'))
    pg.evaluate("()=>{delete window.__aiFail;}")

    # 消すと、取り消す
    n0 = len(answers())
    pg.locator('#v-list .vcard').first.locator('button', has_text='この答えを消す').click(); wait(300)
    ok('V31 「この答えを消す」で、確認画面を出さずに消えて、「取り消す」が出る', len(answers()) == n0 - 1 and pg.is_visible('#v-undo') and pg.is_hidden('#modal'), [n0, len(answers()), pg.is_visible('#v-undo'), pg.is_hidden('#modal'), pg.inner_text('#v-err'), banner()])
    pg.locator('#v-undo button', has_text='取り消す').click(); wait(300)
    ok('V32 「取り消す」で、元にもどる', len(answers()) == n0 and pg.is_hidden('#v-undo'), '')
    pg.locator('#v-list .vcard').first.locator('button', has_text='この答えを消す').click(); wait(15600)
    dl = pg.evaluate("()=>(window.__deleted||[]).filter(x=>x.includes('/videos/'))")
    ok('V33 15秒たつと、動画のファイルも消す', len(answers()) == n0 - 1 and len(dl) == 1 and pg.is_hidden('#v-undo'), dl)

    # 開き直す
    pg.goto(APP); wait(900)
    pg.locator('.tabs button', has_text='インタビュー動画').click(); wait(300)
    ok('V34 開き直しても、撮った答えと、まだ答えていない質問から始まる', pg.locator('#v-list .vcard').count() == n0 - 1 and pg.is_hidden('#v-adult-box'), pg.inner_text('#v-qn'))
    pg.locator('.tabs button', has_text='家系図').click(); wait(200)
    ok('V35 ほかのタブへ移ると、カメラを止める', pg.evaluate("()=>!document.getElementById('v-cam').srcObject"), '')

    # スマホの幅
    pg.set_viewport_size({'width': 390, 'height': 844}); wait(200)
    pg.locator('.tabs button', has_text='インタビュー動画').click(); wait(300)
    pg.click('#v-on'); wait(1000)
    ok('V36 スマホの幅でも、横にはみ出さない', pg.evaluate("()=>document.documentElement.scrollWidth<=window.innerWidth+1"), pg.evaluate("()=>document.documentElement.scrollWidth"))
    bx = pg.locator('#v-rec').bounding_box()
    ok('V37 スマホの幅では、「録画を始める」が横いっぱいの大きさになる', bx and bx['width'] > 300, bx)
    pg.screenshot(path=OUT + 'v_phone.png', full_page=True)
    ok('V38 注意の帯が出ていない', banner() == '', banner())

    expected = ('AppCheck failed', 'koseki-check', 'retry-limit-exceeded', 'canceled')
    real = [l for l in logs if not any(x in l for x in expected)]
    print('--- 想定どおりのエラー:', len(logs) - len(real), '件 / それ以外:', real if real else 'なし')
    ok('Z 想定していないページのエラーがない', not real, real)
    b.close()

bad = [r for r in results if not r[1]]
print('\nRESULT: %d ok, %d fail' % (len(results) - len(bad), len(bad)))
for r in bad: print('  FAIL', r[0], '::', r[2])
sys.exit(1 if bad else 0)
