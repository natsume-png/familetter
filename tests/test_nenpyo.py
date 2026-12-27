# 「あなたの年表」（docs/slide/）の試験。Firebase の部品は、にせもの（tests/fb/ と tests/fb_nenpyo/）に差しかえる。
# 使い方: python3 tests/test_nenpyo.py   （Python と Playwright が要る。Chrome が無い所では、Playwright の Chromium で動く）
#   スクリーンショットを、tests/out/ に書き出す。
import sys, os, json
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
SLIDE = os.path.join(HERE, '..', 'docs', 'slide') + os.sep
FB = os.path.join(HERE, 'fb') + os.sep
FBN = os.path.join(HERE, 'fb_nenpyo') + os.sep
ORIGIN = 'https://carryletters.com'
PAGE = ORIGIN + '/slide/'
OUT = os.path.join(HERE, 'out') + os.sep
os.makedirs(OUT, exist_ok=True)
TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
         '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml'}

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
        name = u.rsplit('/', 1)[1]
        f = (FBN if name == 'firebase-firestore.js' else FB) + name
        return r.fulfill(status=200, content_type='text/javascript', body=open(f, encoding='utf-8').read())
    if u.startswith(PAGE):
        rel = u[len(PAGE):] or 'index.html'
        f = os.path.normpath(os.path.join(SLIDE, rel))
        if f.startswith(os.path.normpath(SLIDE)) and os.path.isfile(f):
            return r.fulfill(status=200, content_type=TYPES.get(os.path.splitext(f)[1], 'application/octet-stream'), body=open(f, 'rb').read())
        return r.fulfill(status=404, body='')
    if 'fonts.googleapis.com' in u or 'fonts.gstatic.com' in u:
        return r.fulfill(status=200, content_type='text/css', body='')
    return r.abort()

def launch(p):
    try:
        return p.chromium.launch(channel='chrome')
    except Exception:
        return p.chromium.launch()

AUTH_A = {'users': {'a@example.com': {'uid': 'uidA', 'factors': []}, 'b@example.com': {'uid': 'uidB', 'factors': []}, 'c@example.com': {'uid': 'uidC', 'factors': []}}, 'current': None}

with sync_playwright() as p:
    b = launch(p)
    ctx = b.new_context(viewport={'width': 1280, 'height': 900}, accept_downloads=True)
    ctx.route('**/*', route)
    pg = ctx.new_page()
    logs = []
    pg.on('pageerror', lambda e: logs.append('PAGEERR ' + str(e)))
    pg.on('console', lambda m: m.type == 'error' and logs.append('CONSOLE ' + m.text))
    wait = lambda ms=250: pg.wait_for_timeout(ms)
    ls = lambda k: pg.evaluate("(k)=>localStorage.getItem(k)", k)
    st = lambda: json.loads(ls('familetter-nenpyo-v1') or '{}')
    fs = lambda: json.loads(ls('__fake_fs') or '{}')
    def login(email):
        a = json.loads(ls('__fake_auth') or 'null') or json.loads(json.dumps(AUTH_A))
        a['current'] = email
        pg.evaluate("(a)=>localStorage.setItem('__fake_auth', JSON.stringify(a))", a)
    def row(pid, i=0):
        return pg.locator('[data-p="%s"] .sc-row' % pid).nth(i)

    # A. 生年月日を入れると、すぐに年表ができる（ログインしていない人）
    pg.goto(PAGE); wait(400)
    ok('A0 最初は、年表の場所が隠れている', pg.locator('#nenOut').is_hidden())
    ok('A0c ログインしていない時、上のボタンは「ログイン」', pg.inner_text('.head-btns .btn-line') == 'ログイン' and pg.get_attribute('.head-btns .btn-line', 'href') == 'https://carryletters.com/#login')
    ok('A0b ログインしていない時の説明と、ログインのリンクがある', 'このブラウザの中に保存' in pg.inner_text('#nenNote') and pg.locator('#nenNote a[href="../#login"]').count() == 1, pg.inner_text('#nenNote'))
    pg.fill('#by', '1972'); pg.select_option('#bm', '5'); pg.select_option('#bd', '20'); wait(300)
    ok('A1 年表が出る', pg.locator('#nenOut').is_visible() and pg.locator('.period').count() == 5, pg.locator('.period').count())
    left = pg.inner_text('[data-p="pre"] .ev')
    ok('A2 1972年の出来事（沖縄の本土復帰、日中国交正常化、札幌とミュンヘンのオリンピック、パンダ）が出る',
       all(w in left for w in ['沖縄が本土に復帰', '日中国交正常化', '札幌オリンピック', 'ミュンヘンオリンピック', 'パンダ']), left[:200])
    ok('A3 出来事ごとに絵が付く', pg.locator('[data-p="pre"] .ev-i .ev-ic svg').count() >= 5 and pg.locator('[data-p="pre"] .ev-sport').count() >= 2)
    ok('A4 小学校は1979年から（5月生まれ）', '1979年〜1984年' in pg.inner_text('[data-p="sho"] h3'), pg.inner_text('[data-p="sho"] h3'))
    ok('A5 完成までの丸が5つ出て、「あと 5 つ」と出る', pg.locator('.prog-dot').count() == 5 and 'あと 5 つ' in pg.inner_text('#nenProg'), pg.inner_text('#nenProg'))

    # B. 学校の候補と、名前が変わった学校
    n = row('kou').locator('.sc-name')
    n.click(); n.type('豊橋工業', delay=20); wait(700)
    ok('B1 「豊橋工業」で「現在の豊橋工科ですね」と出る', row('kou').locator('.sc-now').inner_text() == '現在の豊橋工科ですね（愛知県立豊橋工科高等学校）', row('kou').locator('.sc-now').inner_text())
    wait(300)
    ok('B2 名前が変わっただけの学校には、今の学校コードが付く', (st()['schools']['kou'][0].get('code') or '') == 'D123210001348', st()['schools']['kou'][0])
    ok('B3 あだ名の欄が出る', row('kou').locator('.sc-nick').is_visible() and 'この時のあだ名を教えてください' in row('kou').inner_text())
    row('kou').locator('.sc-nick input').fill('なっちゃん'); wait(200)
    ok('B4 完成までの丸が1つ埋まる', pg.locator('.prog-dot.is-done').count() == 1 and 'あと 4 つ' in pg.inner_text('#nenProg'), pg.inner_text('#nenProg'))

    n = row('chu').locator('.sc-name')
    row('chu').locator('.sc-place').fill('豊橋市')
    n.click(); n.type('東陽中', delay=20); wait(900)
    opts = row('chu').locator('.sc-opt')
    first = opts.first.inner_text() if opts.count() else ''
    ok('B5 「東陽中」と場所「豊橋市」で、豊橋市の中学校が先頭の候補に出る', opts.count() >= 1 and '豊橋市立東陽中学校' in first and '豊橋市' in first, [opts.count(), first])
    pg.keyboard.press('ArrowDown'); pg.keyboard.press('Enter'); wait(300)
    s = st()['schools']['chu'][0]
    ok('B6 候補を選ぶと、正式な名前、場所、学校コードが入り、あだ名の欄に移る', s['name'] == '豊橋市立東陽中学校' and s['place'] == '豊橋市' and s['code'].startswith('C123') and pg.evaluate("()=>document.activeElement.placeholder") == '例：ゆきちゃん', s)
    ok('B7 候補の一覧は閉じる', row('chu').locator('.sc-sug').is_hidden())

    n = row('dai').locator('.sc-name')
    n.click(); n.type('東京工業大学', delay=10); wait(900)
    t = row('dai').locator('.sc-sug').inner_text() if row('dai').locator('.sc-sug').is_visible() else ''
    ok('B8 廃止した学校は「閉校」と出る', '東京工業大学' in t and '閉校' in t, t)
    ok('B9 東京工業大学は「東京科学大学に引きつがれています」と出る', '東京科学大学に引きつがれています' in row('dai').locator('.sc-now').inner_text(), row('dai').locator('.sc-now').inner_text())
    pg.keyboard.press('Escape'); wait(100)
    ok('B10 Escape で候補が閉じる', row('dai').locator('.sc-sug').is_hidden())

    n = row('sho').locator('.sc-name')
    n.click(); n.type('まだ無いひみつ小学校', delay=5); wait(800)
    ok('B11 一覧に無い学校も、そのまま入れられる（候補は出ない）', row('sho').locator('.sc-sug').is_hidden() and st()['schools']['sho'][0]['name'] == 'まだ無いひみつ小学校' and st()['schools']['sho'][0]['code'] == '')

    # C. 転校、消す、元に戻す、ページを開き直す
    pg.click('[data-p="sho"] .sc-add'); wait(200)
    ok('C1 「もう1校足す」で、小学校の欄が2つになる', pg.locator('[data-p="sho"] .sc-row').count() == 2 and pg.evaluate("()=>document.activeElement.classList.contains('sc-name')"))
    row('sho', 1).locator('.sc-name').fill('豊橋市立岩田小学校'); wait(200)
    row('sho', 1).locator('.sc-del').click(); wait(200)
    ok('C2 消すと、1つに戻り、元に戻すボタンが出る', pg.locator('[data-p="sho"] .sc-row').count() == 1 and pg.locator('#undo').is_visible() and '元に戻す' in pg.inner_text('#saved'), pg.inner_text('#saved'))
    pg.click('#undo'); wait(200)
    ok('C3 元に戻すと、消した学校が戻る', pg.locator('[data-p="sho"] .sc-row').count() == 2 and row('sho', 1).locator('.sc-name').input_value() == '豊橋市立岩田小学校')
    pg.reload(); wait(500)
    ok('C4 ページを開き直しても、入力が残っている', pg.input_value('#by') == '1972' and row('kou').locator('.sc-name').input_value() == '豊橋工業' and row('kou').locator('.sc-nick input').input_value() == 'なっちゃん' and pg.locator('[data-p="sho"] .sc-row').count() == 2)
    ok('C5 ログインしていない時は、Firebase に何も書かない', not pg.evaluate("()=>window.__writes") and fs() == {}, pg.evaluate("()=>window.__writes"))

    # D. 見つけてもらう、PDF
    ok('D0 本名の欄は、最初は出ない', pg.locator('#honmyo').is_hidden())
    pg.click('#findMe'); wait(400)
    ok('D1 「同級生や子孫に見つけてもらう」で本名の欄とマイナンバーカードの説明が出る', pg.locator('#honmyo').is_visible() and 'マイナンバーカード' in pg.inner_text('#honmyo') and pg.evaluate("()=>document.activeElement.id") == 'realName')
    with pg.expect_download(timeout=30000) as dl:
        pg.click('#savePdf')
    d = dl.value
    path = OUT + 'nenpyo.pdf'; d.save_as(path)
    ok('D2 年表の PDF をダウンロードできる', d.suggested_filename == 'あなたの年表.pdf' and open(path, 'rb').read(4) == b'%PDF', d.suggested_filename)
    wait(300)
    ok('D3 ダウンロードしたことの知らせが出る', 'ダウンロードしました' in pg.inner_text('#pdfMsg'), pg.inner_text('#pdfMsg'))

    # パソコンの幅の見本
    pg.evaluate("()=>window.scrollTo(0,0)")
    pg.locator('#nenpyo').scroll_into_view_if_needed(); wait(200)
    pg.evaluate("()=>document.querySelector('[data-p=\"chu\"]').scrollIntoView({block:'start'})"); wait(200)
    row('kou').locator('.sc-name').fill(''); row('kou').locator('.sc-name').click(); row('kou').locator('.sc-name').type('時習館', delay=20); wait(900)
    pg.evaluate("()=>document.querySelector('[data-p=\"kou\"]').scrollIntoView({block:'start'})"); pg.evaluate("()=>window.scrollBy(0,-120)"); wait(300)
    pg.screenshot(path=OUT + 'nenpyo_pc.png')
    ok('D4 「時習館」で、時習館高等学校が候補に出る', '愛知県立時習館高等学校' in row('kou').locator('.sc-sug').inner_text())
    pg.keyboard.press('Escape')
    row('kou').locator('.sc-name').fill('豊橋工業'); wait(400)

    # E. ログインした人の年表は、Firebase に保存する
    login('a@example.com')
    pg.reload(); wait(1500)
    ok('E0 ログインしている時、上のボタンは「家系図を開く」で、ログインしたあとの画面へ行く', pg.inner_text('.head-btns .btn-line') == '家系図を開く' and pg.get_attribute('.head-btns .btn-line', 'href') == '../#app')
    ok('E1 ログインした時の説明が出る', 'ログインしています' in pg.inner_text('#nenNote') and '本人確認をすると' in pg.inner_text('#nenNote'), pg.inner_text('#nenNote'))
    doc = fs().get('users/uidA/meta/nenpyo')
    ok('E2 年表が users/{uid}/meta/nenpyo に保存される', bool(doc) and doc['birth'] == '1972-05-20', doc)
    kinds = [x['kind'] for x in (doc or {}).get('schools', [])]
    kou = [x for x in (doc or {}).get('schools', []) if x['kind'] == '高校、専門学校、高専']
    ok('E3 学校は、区切りの名前、名前、場所、年、学校コード、あだ名の形で入る（AIと自分史の機能が読む形）',
       '小学校' in kinds and kou and kou[0]['name'] == '豊橋工業' and kou[0]['from'] == 1988 and kou[0]['to'] == 1990 and kou[0]['code'] == 'D123210001348' and kou[0]['nick'] == 'なっちゃん', doc)
    mates_a = [k for k in fs() if k.startswith('classmates/') and k.endswith('/uidA')]
    ok('E4 あだ名は classmates に書かれ、本人確認をしていない人は v が false', len(mates_a) == 1 and fs()[mates_a[0]]['v'] is False and fs()[mates_a[0]]['nick'] == 'なっちゃん', [mates_a, [fs()[k] for k in mates_a]])
    ok('E5 classmates の印に、学校の名前がそのまま入らない', all('豊橋' not in k for k in mates_a))

    # F. 別の端末で開くと、Firebase の年表が出る
    pg.evaluate("()=>localStorage.removeItem('familetter-nenpyo-v1')")
    pg.reload(); wait(1500)
    ok('F1 このブラウザに年表が無くても、ログインすると Firebase の年表が出る', pg.input_value('#by') == '1972' and pg.input_value('#bm') == '5' and row('kou').locator('.sc-name').input_value() == '豊橋工業' and row('kou').locator('.sc-nick input').input_value() == 'なっちゃん')

    # G. 同じ学年の人のあだ名は、本人確認をした人どうしだけに見せる
    # B さん（本人確認をした人）が、同じ高校の同じ学年で、あだ名「ゆきちゃん」を入れる
    def set_verified(uid):
        pg.evaluate("(u)=>{const d=JSON.parse(localStorage.getItem('__fake_fs')||'{}');d['verified/'+u]={at:1};localStorage.setItem('__fake_fs',JSON.stringify(d));}", uid)
    def fresh_user(email, y, m, d, school, nick):
        login(email)
        pg.evaluate("()=>localStorage.removeItem('familetter-nenpyo-v1')")
        pg.reload(); wait(1200)
        pg.fill('#by', y); pg.select_option('#bm', m); pg.select_option('#bd', d); wait(300)
        row('kou').locator('.sc-name').fill(school); wait(500)
        row('kou').locator('.sc-nick input').fill(nick); wait(1800)
    set_verified('uidB')
    fresh_user('b@example.com', '1972', '9', '3', '愛知県立豊橋工科高等学校', 'ゆきちゃん')
    mb = [k for k in fs() if k.startswith('classmates/') and k.endswith('/uidB')]
    ok('G1 本人確認をした B さんのあだ名は、v が true で書かれる', len(mb) == 1 and fs()[mb[0]]['v'] is True, [fs()[k] for k in mb])
    ok('G2 B さんの画面には、まだ本人確認をしていない A さんのあだ名は出ない', row('kou').locator('.sc-mates').is_hidden())
    # A さんが本人確認をして、ページを開き直す
    set_verified('uidA')
    login('a@example.com'); pg.reload(); wait(2000)
    ok('G3 本人確認をした A さんの画面に「ゆきちゃんがいます」と出る（旧校名で入れていても、同じ学校と分かる）',
       row('kou').locator('.sc-mates').is_visible() and row('kou').locator('.sc-mates').inner_text() == 'ゆきちゃんがいます', row('kou').locator('.sc-mates').inner_text() if row('kou').locator('.sc-mates').count() else '')
    ok('G4 A さんのあだ名は、v が true に書きかわる', fs()[mates_a[0]]['v'] is True, fs().get(mates_a[0]))
    ok('G5 A さんの画面では、仲間のいない学校には何も出ない', row('chu').locator('.sc-mates').is_hidden() and row('sho').locator('.sc-mates').is_hidden())
    ok('G6 本人確認をした時の説明に、本人確認のすすめは出ない', '本人確認をすると' not in pg.inner_text('#nenNote'), pg.inner_text('#nenNote'))
    # 同じ高校でも、学年が違う C さん（本人確認をしていない）
    fresh_user('c@example.com', '1972', '4', '1', '愛知県立豊橋工科高等学校', 'たっくん')
    ok('G7 4月1日生まれの C さん（1学年上）と、本人確認をしていない人には、あだ名は出ない', row('kou').locator('.sc-mates').is_hidden())
    ok('G8 本人確認をしていない C さんは、ほかの人のあだ名を読みに行かない', not any('classmates' in x for x in (pg.evaluate("()=>window.__denied") or [])), pg.evaluate("()=>window.__denied"))
    # B さんの画面にも A さんが出る
    login('b@example.com'); pg.reload(); wait(2000)
    ok('G9 B さんの画面に「なっちゃんがいます」と出る', row('kou').locator('.sc-mates').inner_text() == 'なっちゃんがいます' if row('kou').locator('.sc-mates').is_visible() else False)
    ok('G9b B さんの画面に、A さんの年表は混ざらない（同じブラウザで、ログインする人を替えた時）', pg.input_value('#bm') == '9' and fs()['users/uidA/meta/nenpyo']['birth'] == '1972-05-20' and fs()['users/uidB/meta/nenpyo']['birth'] == '1972-09-03')
    # A さんが、あだ名を消すと、classmates からも消える
    login('a@example.com'); pg.reload(); wait(1500)
    row('kou').locator('.sc-nick input').fill(''); wait(1800)
    ok('G10 あだ名を消すと、classmates からも消える', mates_a[0] not in fs(), [k for k in fs() if k.endswith('/uidA')])

    # H. スマホの幅
    m = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    m.route('**/*', route)
    mp = m.new_page()
    mp.on('pageerror', lambda e: logs.append('PAGEERR(sp) ' + str(e)))
    mp.goto(PAGE); mp.wait_for_timeout(400)
    mp.fill('#by', '1972'); mp.select_option('#bm', '5'); mp.select_option('#bd', '20'); mp.wait_for_timeout(300)
    k = mp.locator('[data-p="kou"] .sc-row').first
    k.locator('.sc-name').click(); k.locator('.sc-name').type('豊橋工業', delay=20); mp.wait_for_timeout(700)
    k.locator('.sc-nick input').fill('なっちゃん')
    c = mp.locator('[data-p="chu"] .sc-row').first
    c.locator('.sc-name').click(); c.locator('.sc-name').type('東陽中', delay=20); mp.wait_for_timeout(900)
    ok('H1 スマホの幅で、横にはみ出さない', mp.evaluate("()=>document.documentElement.scrollWidth<=window.innerWidth"), mp.evaluate("()=>[document.documentElement.scrollWidth,window.innerWidth]"))
    ok('H2 スマホの幅でも候補が出て、幅に収まる', c.locator('.sc-sug').is_visible() and mp.evaluate("()=>{const r=document.querySelector('[data-p=\"chu\"] .sc-sug').getBoundingClientRect();return r.left>=0&&r.right<=window.innerWidth}"))
    mp.evaluate("()=>document.querySelector('[data-p=\"chu\"]').scrollIntoView({block:'start'})"); mp.evaluate("()=>window.scrollBy(0,-60)"); mp.wait_for_timeout(300)
    mp.screenshot(path=OUT + 'nenpyo_sp.png')
    mp.evaluate("()=>document.querySelector('[data-p=\"pre\"]').scrollIntoView({block:'start'})"); mp.evaluate("()=>window.scrollBy(0,-60)"); mp.wait_for_timeout(300)
    mp.screenshot(path=OUT + 'nenpyo_sp_events.png')
    m.close()

    ok('Z ページのエラーが無い', not logs, logs)
    b.close()

bad = [r for r in results if not r[1]]
print('\n%d 個のうち、%d 個が通った' % (len(results), len(results) - len(bad)))
sys.exit(1 if bad else 0)
