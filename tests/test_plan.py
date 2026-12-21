# 料金と残りの量（docs/plan/）の試験。Firebase の部品は、にせもの（tests/fb/）に差しかえる。本物にはつながない。
# 使い方: python3 tests/test_plan.py   （Python と Playwright が要る。Google Chrome が無い時は、Playwright の Chromium で動かす）
# 見本の絵（スクリーンショット）は tests/out/ に書き出す。
import sys, os, json, base64, zlib, struct
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.normpath(os.path.join(HERE, '..', 'docs')) + os.sep
FB = os.path.join(HERE, 'fb') + os.sep
ORIGIN = 'https://natsume-png.github.io'
APP = ORIGIN + '/familetter/'
OUT = os.path.join(HERE, 'out') + os.sep
os.makedirs(OUT, exist_ok=True)
JPEG = base64.b64decode('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=')
def _png(w=64, h=48, c=0):
    raw = b''.join(b'\x00' + b''.join(bytes([(x * 4 + c) % 256, (y * 5) % 256, 120]) for x in range(w)) for y in range(h))
    def chunk(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')
pic = lambda name, c=0: {'name': name, 'mimeType': 'image/png', 'buffer': _png(c=c)}
TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg'}

results = []
def ok(name, cond, extra=''):
    results.append((name, bool(cond), extra))
    print(('OK   ' if cond else 'FAIL ') + name + ((' :: ' + str(extra)) if extra and not cond else ''))

def route(r):
    u = r.request.url.split('?')[0].split('#')[0]
    # 公開前の鍵（docs/gate.js）は、tests/test_gate.py で試す。この試験では、中身の無いファイルを返す
    if r.request.url.split('?')[0].endswith('/gate.js'):
        return r.fulfill(status=200, content_type='text/javascript', body='')
    if u.startswith('https://www.gstatic.com/firebasejs/10.14.1/'):
        return r.fulfill(status=200, content_type='text/javascript', body=open(FB + u.rsplit('/', 1)[1], encoding='utf-8').read())
    if u.startswith(APP):
        rel = u[len(APP):] or 'index.html'
        if rel.endswith('/'): rel += 'index.html'
        f = os.path.normpath(DOCS + rel)
        if f.startswith(DOCS) and os.path.isfile(f):
            return r.fulfill(status=200, content_type=TYPES.get(os.path.splitext(f)[1], 'application/octet-stream'), body=open(f, 'rb').read())
        return r.fulfill(status=404, body='')
    if u.startswith('https://firebasestorage.googleapis.com/'):
        return r.fulfill(status=200, content_type='image/jpeg', body=JPEG)
    if 'fonts.googleapis.com' in u or 'fonts.gstatic.com' in u:
        return r.fulfill(status=200, content_type='text/css', body='')
    return r.abort()

with sync_playwright() as p:
    try: b = p.chromium.launch(channel='chrome', args=['--autoplay-policy=no-user-gesture-required'])
    except Exception: b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 900})
    ctx.route('**/*', route)
    # メールのリンクでログインした直後にトップページ（slide/）へ移る動きは、tests/test_login_and_save.py で試す。この試験では移らないようにする
    ctx.add_init_script("window.FL_AFTER_LOGIN=''")
    pg = ctx.new_page()
    logs = []
    pg.on('pageerror', lambda e: logs.append('PAGEERR ' + str(e)))
    pg.on('console', lambda m: m.type == 'error' and logs.append('CONSOLE ' + m.text))
    wait = lambda ms=250: pg.wait_for_timeout(ms)
    fs = lambda: json.loads(pg.evaluate("()=>localStorage.getItem('__fake_fs')||'{}'"))
    plan_doc = lambda: fs().get('users/uid1/meta/plan', {})
    calc = lambda js: pg.evaluate("()=>{const C=window.__flPlan.calc;" + js + "}")

    # A. 計算（画面を使わない部分）
    pg.goto(APP); wait(300)
    ok('A0 plan.js と video.js が読みこまれる', pg.evaluate("()=>!!window.__flPlan&&!!window.__flVideo"))
    r = calc("return C.remaining({}, {})")
    ok('A1 無料の人は、写真1枚と、メッセージ1通', r['photos'] == 1 and r['letters'] == 1 and r['videoSec'] == 0 and not r['paid'], r)
    r = calc("let p={};p=C.addPay(p,'monthly');return C.remaining(p,{})")
    ok('A2 380円を1回払うと、動画5分と写真11枚（無料の1枚を足す）', r['videoSec'] == 300 and r['photos'] == 11, r)
    r = calc("let p={};for(let i=0;i<4;i++)p=C.addPay(p,'monthly');return C.remaining(p,{})")
    ok('A3 4回払って何も入れないと、動画20分と写真41枚（期限なしで持ち越す）', r['videoSec'] == 1200 and r['photos'] == 41, r)
    r = calc("let p=C.addPay({},'monthly');return C.remaining(p,{photos:13})")
    ok('A4 写真が足りない分は、動画から取りかえる（写真2枚＝動画8秒）', r['photos'] == 0 and r['videoSec'] == 292, r)
    r = calc("let p=C.addPay({},'monthly');return C.remaining(p,{videoSec:310})")
    ok('A5 動画が足りない分は、写真から取りかえる（10秒＝写真3枚）', r['videoSec'] == 0 and r['photos'] == 8, r)
    r = calc("let p=C.addPay({},'lump');return C.remaining(p,{})")
    ok('A6 一括払いは、払った日に動画1,200分と写真2,401枚', r['videoSec'] == 72000 and r['photos'] == 2401, r)
    r = calc("let p={};for(let i=0;i<12;i++)p=C.addPay(p,'monthly');p=C.addPay(p,'lump');const t=C.tally(p);return [p.pays[12].yen,t.active,C.remaining(p,{}).videoSec/60,C.remaining(p,{}).photos]")
    ok('A7 月払いを12回払った人が一括で払うと、82,080円で、月払いは止まり、動画1,260分と写真2,521枚になる', r == [82080, False, 1260, 2521], r)
    r = calc("let p={};for(let i=0;i<300;i++)p=C.addPay(p,'monthly');const t=C.tally(p);return [t.times,t.active,C.remaining(p,{}).videoSec/60]")
    ok('A8 月払いに払い終わりの回数は無い（300回払うと、動画1,500分）', r == [300, True, 1500], r)
    r = calc("let p=C.addPay(C.addPay(C.addPay({},'monthly'),'addVideo'),'addPhoto');return C.remaining(p,{})")
    ok('A9 100円で動画1分、100円で写真15枚が足される', r['videoSec'] == 360 and r['photos'] == 26, r)
    r = calc("const f={};return [C.check(f,{letters:0},'letter',{chars:1000}).ok,C.check(f,{letters:0},'letter',{chars:1001}).why,C.check(f,{letters:1},'letter',{chars:5}).why,C.check(f,{},'video',30).why,C.check(f,{photos:0},'photo',1).ok,C.check(f,{photos:1},'photo',1).why]")
    ok('A10 無料の上限：メッセージは1通で1,000文字まで、動画は入れられない、写真は1枚', r == [True, 'free-letter-chars', 'free-letter-count', 'free-video', True, 'free-photo'], r)
    r = calc("const p=C.addPay({},'monthly');return [C.check(p,{letters:9},'letter',{chars:5000}).ok,C.check(p,{photos:11},'photo',1).ok,C.check(p,{photos:11,videoSec:300},'photo',1).why,C.check(p,{},'video',300).ok,C.check(p,{},'video',344).ok,C.check(p,{},'video',345).why]")
    ok('A11 払った人：メッセージは何通でも、写真と動画は残りの量まで（取りかえも数える）', r == [True, True, 'short-photo', True, True, 'short-video'], r)
    r = calc("let p=C.addPay({},'monthly');const id=p.pays[0].id;return [C.refundable(p,{},id),C.refundable(p,{photos:5},id),C.refundable(p,{},id,Date.now()+9*864e5)]")
    ok('A12 払った分をまだ使っていなければ8日のうちは取り消せる。使ったあとと、9日目は取り消せない', r == [True, False, False], r)
    r = calc("let p=C.addPay({},'aiMonthly');const a=C.normalize(p).ai;p.stop={ai:true};const b=C.normalize(p).ai;const c=C.normalize(C.addPay({},'aiLump')).ai;return [a,b,c]")
    ok('A13 ほかの機能が読む ai の印（月払い中は使える、やめると使えない、一括はずっと使える）', r == [{'paid': True, 'kind': 'monthly'}, {'paid': False, 'kind': 'monthly'}, {'paid': True, 'kind': 'lump'}], r)
    r = calc("let p=C.addPay({},'monthly');p.stop={monthly:true};return [C.tally(p).stopped,C.remaining(p,{}).videoSec]")
    ok('A14 月払いをやめても、残りの量は消えない', r == [True, 300], r)
    r = calc("return [C.vtime(300),C.vtime(330),C.vtime(45),C.restText({paid:true,videoSec:1200,photos:40}),C.restText({paid:false,photos:1,letters:1})]")
    ok('A15 画面の言葉', r == ['5分', '5分30秒', '45秒', 'あと、動画を20分と、写真を40枚、入れられます。', 'あと、写真を1枚と、メッセージを1通、無料で入れられます。'], r)

    # B. 入会して、無料のまま使う
    pg.goto(APP + '#login'); wait(400)
    pg.fill('#g-email', 'taro@example.com'); pg.click('#g-send'); wait()
    pg.goto(APP + '?apiKey=k&oobCode=c1&mode=signIn&lang=ja'); wait(500)
    pg.fill('#g-tel', '090-1234-5678'); pg.click('#g-tel-send'); wait()
    pg.fill('#g-otp', '123456'); pg.click('#g-code-ok'); wait(600)
    ok('B0 入会できた', pg.evaluate("()=>document.documentElement.getAttribute('data-view')") == 'app')
    bar = lambda: pg.inner_text('#plan-bar')
    ok('B1 上に「無料で入れられる量」が出る（写真1枚、メッセージ1通）', '無料で入れられる量' in bar() and '1枚' in bar().replace('\n', '') and '1通' in bar().replace('\n', ''), bar())
    pg.get_by_role('button', name='自分を登録する', exact=True).click(); wait(150)
    pg.fill('#f-name', '山田 太郎'); pg.fill('#f-by', '1960'); pg.check('#f-sex-m')
    pg.set_input_files('#f-photo', pic('me.png')); wait(500)
    pg.locator('#modal .sheet .btn.main').click(); wait(600)
    ok('B2 無料の写真1枚で、自分の写真を保存できる', len(pg.evaluate("()=>window.__uploads||[]")) == 1, pg.evaluate("()=>window.__uploads"))
    ok('B3 残りの写真が0枚になる', bar().replace('\n', '').count('0枚') == 1, bar())
    pg.get_by_role('button', name='母を足す', exact=True).click(); wait(150)
    pg.fill('#f-name', '山田 花子'); pg.fill('#f-by', '1935')
    pg.set_input_files('#f-photo', pic('mom.png', 40)); wait(500)
    pg.locator('#modal .sheet .btn.main').click(); wait(400)
    over = lambda: pg.evaluate("()=>{const o=document.getElementById('plan-over');return o&&!o.hidden?o.innerText:''}")
    ok('B4 2枚目の写真で、料金の案内が出る。写真は保存しない', '無料で入れられる写真は、1枚までです' in over() and len(pg.evaluate("()=>window.__uploads||[]")) == 1, over())
    ok('B5 案内には「月380円で始める」と「82,080円を一括で払う」がある', '月380円で始める' in over() and '82,080円を一括で払う' in over(), over())
    ok('B5b 試しの版の知らせ（お金は払われない）が出る', 'お金は払われません' in over(), over())
    pg.screenshot(path=OUT + 'plan_upsell_pc.png')
    pg.get_by_role('button', name='月380円で始める').click(); wait(900)
    ok('B6 払うと、止めていた保存がそのまま進み、母の写真が保存される', len(pg.evaluate("()=>window.__uploads||[]")) == 2 and pg.locator('#tree .pcard', has_text='山田 花子').count() == 1, pg.evaluate("()=>window.__uploads"))
    d = plan_doc()
    ok('B7 支払いの記録が meta/plan に入る', len(d.get('pays', [])) == 1 and d['pays'][0]['item'] == 'monthly' and d['pays'][0]['yen'] == 380 and d['firstPaidAt'] > 0 and d['monthly'] == {'count': 1, 'active': True}, d)
    ok('B8 「取り消す」の知らせが出る', pg.is_visible('#plan-undo') and '月380円を払いました' in pg.inner_text('#plan-undo'), '')
    ok('B9 上の表示が「あと入れられる量」になり、動画5分と写真9枚（11枚から2枚使った）', '5' in bar() and '9' in bar() and 'あと入れられる量' in bar(), bar())

    # C. 料金と残りの量の画面
    pg.click('#plan-open'); wait(300)
    ok('C1 大きな数字で、動画5分と写真9枚が出る', [x.replace('\n', '') for x in pg.locator('#plan-over .mt .mv').all_inner_texts()] == ['5分', '9枚'], pg.locator('#plan-over .mt .mv').all_inner_texts())
    ok('C2 月払いの回数と、払い終わりまでの回数が出る', '1回払いました。' in over() and '払い終わります' not in over(), over())
    ok('C3 「動画を1分足す」「写真を15枚足す」「82,080円を一括で払う」がある', '動画を1分足す' in over() and '写真を15枚足す' in over() and '82,080円を一括で払う' in over(), over())
    ok('C4 「月払いをやめる」は、いちばん下に離して置く', pg.locator('#plan-over .far button', has_text='月払いをやめる').count() == 1, '')
    pg.screenshot(path=OUT + 'plan_panel_pc.png', full_page=False)
    pg.get_by_role('button', name='写真を15枚足す').click(); wait(500)
    ok('C5 写真を15枚足すと、24枚になる', [x.replace('\n', '') for x in pg.locator('#plan-over .mt .mv').all_inner_texts()] == ['5分', '24枚'], pg.locator('#plan-over .mt .mv').all_inner_texts())
    pg.locator('#plan-undo button').click(); wait(500)
    ok('C6 「取り消す」を押すと、足す前（9枚）にもどる', [x.replace('\n', '') for x in pg.locator('#plan-over .mt .mv').all_inner_texts()] == ['5分', '9枚'] and len(plan_doc()['pays']) == 1, plan_doc())
    pg.get_by_role('button', name='次の月の支払いが済んだことにする（試験用）').click(); wait(500)
    ok('C7 次の月の支払いで、動画10分と写真19枚になる', [x.replace('\n', '') for x in pg.locator('#plan-over .mt .mv').all_inner_texts()] == ['10分', '19枚'], pg.locator('#plan-over .mt .mv').all_inner_texts())
    pg.get_by_role('button', name='月払いをやめる', exact=True).click(); wait(500)
    ok('C8 月払いをやめても、残りの量はそのまま。「再開する」が出る', '月払いをやめています' in over() and '月払いを再開する' in over() and [x.replace('\n', '') for x in pg.locator('#plan-over .mt .mv').all_inner_texts()] == ['10分', '19枚'] and plan_doc()['monthly']['active'] is False, over())
    pg.get_by_role('button', name='AIを月300円で使う').click(); wait(500)
    ok('C9 AIの月払いを始めると、meta/plan の ai が {paid:true, kind:"monthly"} になる', plan_doc()['ai'] == {'paid': True, 'kind': 'monthly'} and pg.evaluate("()=>window.__flPlan.hasAI()"), plan_doc().get('ai'))
    ok('C10 払った記録の一覧に、支払いごとの「この支払いを取り消す」がある', pg.locator('#plan-over .hist li').count() == 3 and pg.locator('#plan-over .hist button', has_text='この支払いを取り消す').count() >= 1, pg.locator('#plan-over .hist').inner_text())
    pg.locator('#plan-over .hist li', has_text='AIと一緒に').locator('button').click(); wait(500)
    ok('C11 AIの支払いを取り消すと、ai が使えなくなる', plan_doc()['ai']['paid'] is False and len(plan_doc()['pays']) == 2, plan_doc())
    pg.get_by_role('button', name='月払いを再開する').click(); wait(500)
    ok('C12 再開すると、3回目を払い、動画15分と写真29枚になる', plan_doc()['monthly'] == {'count': 3, 'active': True} and [x.replace('\n', '') for x in pg.locator('#plan-over .mt .mv').all_inner_texts()] == ['15分', '29枚'], plan_doc().get('monthly'))
    pg.keyboard.press('Escape'); wait(150)
    ok('C13 Esc キーで閉じる', over() == '', over())

    # D. メッセージ（手紙）の画面
    pg.locator('.tabs button', has_text='子孫へのメッセージ').click(); wait(200)
    ok('D1 メッセージの画面に「この手紙は遺言書ではありません。」が出る', 'この手紙は遺言書ではありません。' in pg.inner_text('#tab-letter'), '')
    ok('D2 払った人には、1,000文字の数えは出ない', pg.inner_text('#l-count') == '', pg.inner_text('#l-count'))
    pg.select_option('#l-to', '*'); pg.fill('#l-name', '最初の孫'); pg.fill('#l-text', 'あ' * 1500); pg.click('#l-add'); wait(300)
    pg.fill('#l-name', '2番目の孫'); pg.fill('#l-text', '元気でね。'); pg.click('#l-add'); wait(300)
    ok('D3 払った人は、長いメッセージも、2通目も残せる', len([k for k in fs() if '/letters/' in k]) == 2, sorted(fs().keys()))

    # E. 無料の人（別のアカウント）のメッセージの上限
    pg.click('#logout'); wait(600)
    pg.goto(APP + '#login'); wait(400)
    pg.fill('#g-email', 'hana@example.com'); pg.click('#g-send'); wait()
    pg.goto(APP + '?apiKey=k&oobCode=c3&mode=signIn&lang=ja'); wait(500)
    pg.fill('#g-tel', '090-2222-3333'); pg.click('#g-tel-send'); wait()
    pg.fill('#g-otp', '123456'); pg.click('#g-code-ok'); wait(600)
    pg.get_by_role('button', name='自分を登録する', exact=True).click(); wait(150)
    pg.fill('#f-name', '佐藤 花'); pg.fill('#f-by', '1990'); pg.check('#f-sex-f'); pg.locator('#modal .sheet .btn.main').click(); wait(500)
    pg.locator('.tabs button', has_text='子孫へのメッセージ').click(); wait(200)
    pg.select_option('#l-to', '*'); pg.fill('#l-name', '未来の子ども')
    pg.fill('#l-text', 'い' * 1001); pg.dispatch_event('#l-text', 'input'); wait(100)
    ok('E1 無料の人には「1,000文字までです。いまは、1,001文字です。」が赤で出る', 'いまは、1,001文字です。' in pg.inner_text('#l-count') and pg.get_attribute('#l-count', 'class') == 'bad', pg.inner_text('#l-count'))
    pg.click('#l-add'); wait(300)
    ok('E2 1,001文字では残せず、料金の案内が出る', '1,000文字までです' in over() and not any('/letters/' in k and 'uid2' in k for k in fs()), over())
    pg.screenshot(path=OUT + 'plan_letter_limit_pc.png')
    pg.keyboard.press('Escape'); wait(100)
    pg.fill('#l-text', 'う' * 1000); pg.click('#l-add'); wait(300)
    ok('E3 1,000文字なら、無料で1通残せる', len([k for k in fs() if k.startswith('users/uid2/letters/')]) == 1, '')
    pg.fill('#l-name', '未来の孫'); pg.fill('#l-text', '2通目'); pg.click('#l-add'); wait(300)
    ok('E4 2通目は残せず、案内が出る', '無料で残せるメッセージは、1通までです' in over() and len([k for k in fs() if k.startswith('users/uid2/letters/')]) == 1, [over(), pg.inner_text('#l-err'), pg.evaluate('()=>window.__flUsage()')])
    pg.keyboard.press('Escape'); wait(100)
    ok('E5 書いた2通目は、入力欄に残っている', pg.input_value('#l-text') == '2通目', pg.input_value('#l-text'))

    # F. 日誌の写真（3枚を一度に付ける）
    pg.locator('.tabs button', has_text='日誌').click(); wait(200)
    pg.set_input_files('#j-pick', [pic('a.png', 1), pic('b.png', 2), pic('c.png', 3)]); wait(700)
    pg.fill('#j-text', '庭の梅が咲いた。'); n0 = len(pg.evaluate("()=>window.__uploads||[]")); pg.click('#j-add'); wait(300)
    ok('F1 無料の人が写真3枚の日誌を残そうとすると、案内が出て、保存しない', '写真を3枚入れるには' in over() and len(pg.evaluate("()=>window.__uploads||[]")) == n0, over())
    pg.get_by_role('button', name='82,080円を一括で払う').click(); wait(1200)
    ok('F2 一括で払うと、日誌が写真3枚つきで保存される', len(pg.evaluate("()=>window.__uploads||[]")) == n0 + 3 and any(k.startswith('users/uid2/journal/') for k in fs()), pg.evaluate("()=>window.__uploads"))
    pg.click('#plan-open'); wait(300)
    ok('F3 一括の人は「払い終わっています」、残りは動画1,200分と写真2,398枚', '一括払い' in over() and [x.replace('\n', '') for x in pg.locator('#plan-over .mt .mv').all_inner_texts()] == ['1,200分', '2,398枚'], pg.locator('#plan-over .mt .mv').all_inner_texts())
    pg.keyboard.press('Escape')

    # G. 動画を小さくする部品
    r = pg.evaluate("()=>[window.__flVideo.needsShrink(330*1024*1024,60),window.__flVideo.needsShrink(14*1024*1024,60),window.__flVideo.BITS.videoBitsPerSecond+window.__flVideo.BITS.audioBitsPerSecond]")
    ok('G1 1分330MB（iPhone で撮ったまま）は作り直す。1分14MBはそのまま。合わせて1秒1.896メガビット（1分約14.2MB）', r == [True, False, 1896000], r)
    big = pg.evaluate("""async()=>{
      const c=document.createElement('canvas');c.width=1920;c.height=1080;const g=c.getContext('2d');
      const s=c.captureStream(30);const ac=new AudioContext();const o=ac.createOscillator();const d=ac.createMediaStreamDestination();o.connect(d);o.start();
      d.stream.getAudioTracks().forEach(t=>s.addTrack(t));
      const type=window.__flVideo.pickType();
      const rec=new MediaRecorder(s,{mimeType:type,videoBitsPerSecond:20000000});const ch=[];rec.ondataavailable=e=>ch.push(e.data);
      let f=0;const t=setInterval(()=>{f++;for(let i=0;i<40;i++){g.fillStyle='hsl('+((f*7+i*13)%360)+',80%,50%)';g.fillRect(Math.random()*1900,Math.random()*1060,200,120);}},33);
      rec.start();await new Promise(r=>setTimeout(r,4000));rec.stop();await new Promise(r=>rec.onstop=r);clearInterval(t);o.stop();
      const blob=new Blob(ch,{type:type.split(';')[0]});window.__big=blob;
      const sec=await window.__flVideo.seconds(blob);
      return {size:blob.size,sec:sec,type:blob.type};}""")
    ok('G2 試験用の大きな動画（1920×1080、約4秒）を作れた', big['size'] > 2000000 and big['sec'] > 3, big)
    small = pg.evaluate("""async()=>{const ps=[];const r=await window.__flVideo.shrink(window.__big,{onProgress:p=>ps.push(p)});
      const v=document.createElement('video');v.src=URL.createObjectURL(r.blob);await new Promise(x=>v.onloadedmetadata=x);
      return {size:r.blob.size,sec:r.seconds,w:v.videoWidth,h:v.videoHeight,last:ps[ps.length-1],n:ps.length};}""")
    per_min = small['size'] / max(small['sec'], 0.1) * 60 / 1024 / 1024
    ok('G3 作り直すと、1分あたり15.5MBより小さく、長い辺が1280ピクセル以下になる', per_min < 15.5 and max(small['w'], small['h']) <= 1280 and small['size'] < big['size'] and small['last'] == 1, {'small': small, 'MB_per_min': round(per_min, 2), 'big': big})
    canc = pg.evaluate("""async()=>{const a=new AbortController();setTimeout(()=>a.abort(),500);try{await window.__flVideo.shrink(window.__big,{signal:a.signal});return 'done';}catch(e){return e.code;}}""")
    ok('G4 作り直しを途中でやめられる', canc == 'cancel', canc)

    # H. スマホの幅
    m = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    m.route('**/*', route)
    # メールのリンクでログインした直後にトップページ（slide/）へ移る動きは、tests/test_login_and_save.py で試す。この試験では移らないようにする
    m.add_init_script("window.FL_AFTER_LOGIN=''")
    mp = m.new_page()
    mp.goto(APP + '#login'); mp.wait_for_timeout(400)
    mp.fill('#g-email', 'ken@example.com'); mp.click('#g-send'); mp.wait_for_timeout(250)
    mp.goto(APP + '?apiKey=k&oobCode=c4&mode=signIn&lang=ja'); mp.wait_for_timeout(500)
    mp.fill('#g-tel', '090-4444-5555'); mp.click('#g-tel-send'); mp.wait_for_timeout(250)
    mp.fill('#g-otp', '123456'); mp.click('#g-code-ok'); mp.wait_for_timeout(700)
    ok('H1 スマホの幅でも、上に無料で入れられる量が出る', mp.is_visible('#plan-bar') and '無料で入れられる量' in mp.inner_text('#plan-bar'), '')
    mp.screenshot(path=OUT + 'plan_bar_phone.png')
    mp.click('#plan-open'); mp.wait_for_timeout(300)
    wide = mp.evaluate("()=>document.documentElement.scrollWidth<=window.innerWidth+1 && document.querySelector('#plan-over .ps').getBoundingClientRect().width<=window.innerWidth")
    ok('H2 スマホの幅で、料金の画面が横にはみ出さない', wide, '')
    mp.screenshot(path=OUT + 'plan_panel_phone.png')
    mp.get_by_role('button', name='月380円で始める').click(); mp.wait_for_timeout(500)
    mp.screenshot(path=OUT + 'plan_panel_paid_phone.png')
    ok('H3 スマホで払うと、動画5分と写真11枚が出る', [x.replace('\n', '') for x in mp.locator('#plan-over .mt .mv').all_inner_texts()] == ['5分', '11枚'], mp.locator('#plan-over .mt .mv').all_inner_texts())

    # I. 料金のページ
    for name, vp in (('pc', {'width': 1280, 'height': 900}), ('phone', {'width': 390, 'height': 844})):
        c = b.new_context(viewport=vp, device_scale_factor=2 if name == 'phone' else 1, is_mobile=name == 'phone')
        c.route('**/*', route)
        # メールのリンクでログインした直後にトップページ（slide/）へ移る動きは、tests/test_login_and_save.py で試す。この試験では移らないようにする
        c.add_init_script("window.FL_AFTER_LOGIN=''")
        q = c.new_page(); errs = []
        q.on('pageerror', lambda e: errs.append(str(e)))
        q.goto(APP + 'plan/'); q.wait_for_timeout(600)
        ok('I1 料金のページ（' + name + '）：写真4枚とロゴが出る', q.evaluate("()=>[...document.querySelectorAll('img')].every(i=>i.complete&&i.naturalWidth>0)") and q.locator('.album img').count() == 4, '')
        t = q.inner_text('body')
        ok('I2 料金のページ（' + name + '）：決まった料金が全部出る', all(x in t for x in ['380', '82,080円', '300円／月', '64,800円', '100円', '動画1分か、写真15枚', '173.5万円', '81.5万円', '71.7万円', 'この試しの版' if False else '試しの版']), '')
        ok('I3 料金のページ（' + name + '）：「ネット上のお墓」と書いていない。年齢で分けていない。払い終わりの回数を書いていない', 'ネット上のお墓' not in t and '年齢で、料金は変わりません' in t and '240回で' not in t and '240回（20年）' not in t and '払い終わり' not in t, '')
        ok('I4 料金のページ（' + name + '）：横にはみ出さない', q.evaluate("()=>document.documentElement.scrollWidth<=window.innerWidth+1"), q.evaluate("()=>[document.documentElement.scrollWidth,window.innerWidth]"))
        ok('I5 料金のページ（' + name + '）：「無料ではじめる」は、入会の画面へ移る', q.locator('a.btn.cta', has_text='無料ではじめる').first.get_attribute('href') == '../#login', '')
        q.screenshot(path=OUT + 'plan_page_top_' + name + '.png')
        q.screenshot(path=OUT + 'plan_page_full_' + name + '.png', full_page=True)
        ok('I6 料金のページ（' + name + '）：ページのエラーが無い', not errs, errs)
        c.close()

    ok('Z ページのエラーが無い', not [l for l in logs if 'PAGEERR' in l], logs)
    b.close()

bad = [r for r in results if not r[1]]
print('\n%d 個のうち %d 個が通った' % (len(results), len(results) - len(bad)))
sys.exit(1 if bad else 0)
