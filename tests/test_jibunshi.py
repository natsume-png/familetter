# 「AIと一緒に自分史を作る」（docs/jibunshi/）の試験。
# Firebase の部品は、にせもの（tests/fb と tests/jibunshi_fb）に差しかえる。AIの返事も、にせものが返す。
# 使い方: python3 tests/test_jibunshi.py   （Python と Playwright が要る。Chromium を使う）
import sys, os, json, base64, zlib, struct, datetime
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', 'docs')
FB = os.path.join(HERE, 'fb') + os.sep
FBJ = os.path.join(HERE, 'jibunshi_fb') + os.sep
ORIGIN = 'https://natsume-png.github.io'
APP = ORIGIN + '/familetter/'
PAGE = APP + 'jibunshi/'
OUT = os.path.join(HERE, 'out') + os.sep
SHOTS = sys.argv[1] if len(sys.argv) > 1 else OUT
os.makedirs(OUT, exist_ok=True); os.makedirs(SHOTS, exist_ok=True)
JPEG = base64.b64decode('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=')
def _png(w=120, h=90):
    raw = b''.join(b'\x00' + b''.join(bytes([(x * 2) % 256, (y * 3) % 256, 120]) for x in range(w)) for y in range(h))
    def chunk(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')
PNG = _png()
TYPES = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg'}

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
        f = FBJ + name if name == 'firebase-storage.js' else FB + name
        return r.fulfill(status=200, content_type='text/javascript', body=open(f, encoding='utf-8').read())
    if u.startswith('https://www.gstatic.com/firebasejs/13.5.1/'):
        return r.fulfill(status=200, content_type='text/javascript', body=open(FBJ + u.rsplit('/', 1)[1], encoding='utf-8').read())
    if u == APP + 'blank.html':  # 保存先のにせものに、記録を入れるための、何も無いページ
        return r.fulfill(status=200, content_type='text/html', body='<!doctype html>')
    if u.startswith(APP):
        rel = u[len(APP):] or 'index.html'
        if rel.endswith('/'): rel += 'index.html'
        f = os.path.join(DOCS, *rel.split('/'))
        if os.path.isfile(f):
            return r.fulfill(status=200, content_type=TYPES.get(os.path.splitext(f)[1], 'application/octet-stream'), body=open(f, 'rb').read())
        return r.fulfill(status=404, body='')
    if u.startswith('https://firebasestorage.googleapis.com/'):
        # 保存した写真の代わりに、トップページの写真（年配の夫婦）を返す
        return r.fulfill(status=200, content_type='image/jpeg', body=open(os.path.join(DOCS, 'img', 'elder_couple.jpg'), 'rb').read(), headers={'Access-Control-Allow-Origin': '*'})
    if 'fonts.googleapis.com' in u or 'fonts.gstatic.com' in u:
        return r.fulfill(status=200, content_type='text/css', body='')
    return r.abort()

NOW = datetime.date.today()
MONTH = '%d-%02d' % (NOW.year, NOW.month)
PREV = '%d-%02d' % ((NOW.year, NOW.month - 1) if NOW.month > 1 else (NOW.year - 1, 12))
LONG = '\n\n'.join(['私は、昭和の終わりに、豊橋の小さな町工場の二階で生まれた。' * 6 + '父は、朝から晩まで旋盤に向かっていた。' * 4] * 8)

def seed(page, paid=True, extra=None, login=True):
    """保存先のにせものに、ログインした人と、料金の記録と、年表を入れる"""
    page.goto(APP + 'blank.html')
    auth = {'users': {'taro@example.com': {'uid': 'uid1', 'factors': []}}, 'current': 'taro@example.com' if login else None}
    fs = {
        'users/uid1/meta/app': {'self': {'me': 'p1'}},
        'users/uid1/people/p1': {'name': '山田 太郎', 'by': '1965', 'owner': 'me'},
        'users/uid1/meta/nenpyo': {'birth': '1965-05-10', 'schools': [{'kind': '小学校', 'name': '豊橋市立松葉小学校', 'from': 1972, 'to': 1978}]},
    }
    if paid is not None: fs['users/uid1/meta/plan'] = {'ai': {'paid': paid, 'kind': 'monthly'}}
    fs.update(extra or {})
    page.evaluate("([a,f])=>{localStorage.clear();localStorage.setItem('__fake_auth',JSON.stringify(a));localStorage.setItem('__fake_fs',JSON.stringify(f));}", [auth, fs])

AI_INIT = """window.__aiReplies={chapter:{title:'松葉小学校の春',body:'私は、1972年の春に、松葉小学校に入学した。\\n\\n担任は、背の高い女の先生だった。'},
  question:{question:'この写真は、いつ、どこで撮りましたか。いっしょに写っている人とは、どんな関係ですか。'},text:'父と、豊橋の海へ行きました。'};
/* ふだんは、ブラウザの音声認識を無いものにして、AIの書き起こしを試す。window.__fakeSR が true の時だけ、にせものの音声認識を使う */
(function(){const Fake=class{start(){this._t=setTimeout(()=>{this.onresult&&this.onresult({resultIndex:0,results:[Object.assign([{transcript:'母の作ったおはぎの話です。'}],{isFinal:true})]});},300);}
  stop(){clearTimeout(this._t);setTimeout(()=>this.onend&&this.onend(),20);}};
  const on=(()=>{try{return localStorage.getItem('__fakeSR')==='1';}catch(e){return false;}})();
  try{delete window.webkitSpeechRecognition;}catch(e){} window.webkitSpeechRecognition=on?Fake:undefined; window.SpeechRecognition=on?Fake:undefined;})();"""

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 900}, accept_downloads=True, permissions=['microphone', 'camera'])
    ctx.route('**/*', route)
    # ログインしている人にもトップページを見せる動きは、tests/test_login_and_save.py で試す。この試験では移らないようにする
    ctx.add_init_script("window.FL_AFTER_LOGIN=''")
    ctx.add_init_script(AI_INIT)
    pg = ctx.new_page()
    logs = []
    pg.on('pageerror', lambda e: logs.append('PAGEERR ' + str(e)))
    wait = lambda ms=300: pg.wait_for_timeout(ms)
    fs = lambda: json.loads(pg.evaluate("()=>localStorage.getItem('__fake_fs')||'{}'"))
    seen = lambda s: pg.evaluate("(s)=>{const e=document.querySelector(s);return !!e&&e.offsetParent!==null}", s)
    toast = lambda: pg.evaluate("()=>{const t=document.getElementById('toast');return t.hidden?'':t.textContent}")
    answers = lambda: {k: v for k, v in fs().items() if '/jibunshi_answers/' in k}
    chapters = lambda: {k: v for k, v in fs().items() if '/jibunshi_chapters/' in k}
    calls = lambda kind=None: [c for c in (pg.evaluate("()=>(window.__ai&&window.__ai.calls)||[]") or []) if kind is None or c['kind'] == kind]
    def open_page(ms=700):
        pg.goto(PAGE); wait(ms)

    # A. 計算の部品（core.js）
    seed(pg); open_page()
    core = lambda js: pg.evaluate(js)
    ok('A1 1月から4月1日に生まれた人は、6歳になる年に小学校に入る', core("()=>[FLJ.schoolEntryYear('1965-03-10'),FLJ.schoolEntryYear('1965-04-01'),FLJ.schoolEntryYear('1965-04-02'),FLJ.schoolEntryYear('1965')]") == [1971, 1971, 1972, 1972])
    qs = core("()=>FLJ.buildQuestions({by:1965,birth:'1965-05-10',schools:[{kind:'小学校',name:'豊橋市立松葉小学校',from:1972,to:1978}]},2026)")
    ids = [q['id'] for q in qs]
    ok('A2 年表の学校名が、質問に入る', any('豊橋市立松葉小学校' in q['q'] and q['q'].startswith('1972年の春') for q in qs), [q['q'] for q in qs][:6])
    ok('A3 6歳より前の出来事は聞かない（1965年生まれの人に、1970年の大阪万博は聞かない）', 'ev1970' not in ids and 'ev1964' not in ids and 'ev1972' in ids, ids)
    ok('A4 質問は、古い順に並ぶ。最後は、子孫に伝えたいこと', ids[0] == 'name' and ids[-1] == 'message', ids)
    ok('A5 学校の記録が無い人には、生まれた年から小学校の入学の年を出す', any(q['q'].startswith('1972年の春、あなたは小学校に入学') for q in core("()=>FLJ.buildQuestions({by:1965},2026)")))
    ok('A6 前の月の答えがあって、章が無い月だけ、自動で下書きを書く', core("()=>FLJ.monthsToDraft({a:{month:'2026-10',text:'x'},b:{month:'2026-11',text:'y'},c:{month:'2026-12',text:'z'},d:{month:'2026-09',text:''}},{'2026-11':{}},'2026-12')") == ['2026-10'])
    pr = core("()=>FLJ.chapterPrompt('2026-11',[{question:'Q1',text:'海へ行った'}],{by:1965},['最初の章'])")
    ok('A7 章を頼む文に、答えと、作らない決まりと、前の章の題が入る', '海へ行った' in pr and '作らないでください' in pr and '最初の章' in pr and '2026年11月' in pr, pr)

    # B. ログインしていない時、払っていない時
    seed(pg, login=False); open_page()
    ok('B1 ログインしていない時は、ログインの案内が出る', seen('#gate') and not seen('#app') and pg.locator('#g-btns a[href="../#login"]').count() == 1, pg.inner_text('#g-msg'))
    seed(pg, paid=False); open_page()
    ok('B2 AIの機能を払っていない人には、料金プランの案内が出て、自分史の画面は出ない', seen('#gate') and not seen('#app') and pg.locator('#g-btns a[href="../#plan-ai"]').count() == 1 and seen('#g-price'), pg.inner_text('#g-msg'))
    ok('B3 払っていない人の画面には、本の見本の写真が出る', pg.evaluate("()=>[...document.querySelectorAll('.g-book img')].every(i=>i.complete&&i.naturalWidth>0)") and pg.locator('.g-book img').count() == 3)
    ok('B4 払っていない人の時は、AIを呼ばない', calls() == [], calls())
    pg.screenshot(path=SHOTS + '自分史_払っていない人の画面_パソコン.png')
    seed(pg, paid=None); open_page()
    ok('B5 料金の記録が無い人も、払っていない人として扱う', seen('#gate') and not seen('#app'))

    # C. 払った人：質問に文章で答える
    seed(pg); open_page()
    ok('C1 払った人には、自分史の画面が出る', seen('#app') and not seen('#gate'))
    ok('C2 最初の質問は、名前の質問', '名前は、だれが付けましたか' in pg.inner_text('#q-text'), pg.inner_text('#q-text'))
    ok('C3 質問の横に、写真が出る', pg.evaluate("()=>{const i=document.getElementById('q-img');return !i.hidden&&i.complete&&i.naturalWidth>0}"))
    ok('C4 「答えを保存」がいちばん目立つボタン（大きいコーラル色）', pg.evaluate("()=>{const b=document.getElementById('a-save');return getComputedStyle(b).backgroundColor}") == 'rgb(252, 142, 108)')
    pg.click('#a-save'); wait()
    ok('C5 何も書かずに保存すると、直し方の知らせが出る', '答えを書いてから' in pg.inner_text('#a-err') and answers() == {}, pg.inner_text('#a-err'))
    pg.fill('#a-text', '祖父が付けた。太く、まっすぐ育つようにという意味だと聞いた。')
    open_page()
    ok('C6 書きかけの答えは、画面を開き直しても消えない', pg.input_value('#a-text').startswith('祖父が付けた'), pg.input_value('#a-text'))
    pg.click('#a-save'); wait(500)
    a = list(answers().values())
    ok('C7 答えが、今月の答えとして保存される', len(a) == 1 and a[0]['month'] == MONTH and a[0]['qid'] == 'name' and a[0]['kind'] == 'text' and '祖父' in a[0]['text'], a)
    ok('C8 保存すると、次の質問に変わり、入力欄が空になる', 'name' not in pg.inner_text('#q-text') and '家のまわり' in pg.inner_text('#q-text') and pg.input_value('#a-text') == '', pg.inner_text('#q-text'))
    ok('C9 保存したことの知らせと「取り消す」が出る', '答えを保存しました' in toast() and seen('#toast-undo'), toast())
    ok('C10 今月の答えの一覧に、1件出る', pg.locator('#m-list li[data-id]').count() == 1 and '1件' in pg.inner_text('#m-count'))
    pg.click('#toast-undo'); wait(400)
    ok('C11 「取り消す」で、保存した答えが消え、前の質問に戻る', answers() == {} and '名前は' in pg.inner_text('#q-text'), answers())
    pg.fill('#a-text', '祖父が付けた。'); pg.click('#a-save'); wait(400)

    # D. 別の質問にする
    q1 = pg.inner_text('#q-text'); pg.click('#q-skip'); wait(400)
    ok('D1 「別の質問にする」で、質問が変わる', pg.inner_text('#q-text') != q1 and fs()['users/uid1/meta/jibunshi']['skipped'] == ['home'], pg.inner_text('#q-text'))
    pg.click('#toast-undo'); wait(400)
    ok('D2 「取り消す」で、前の質問に戻る', pg.inner_text('#q-text') == q1)

    # E. 答えを直す、消す
    pg.locator('#m-list li[data-id] button', has_text='直す').click(); wait(150)
    pg.locator('#m-list li.editing textarea').fill('祖父が付けた名前だ。'); pg.locator('#m-list li.editing button', has_text='保存').click(); wait(400)
    ok('E1 答えを直せる', list(answers().values())[0]['text'] == '祖父が付けた名前だ。', answers())
    ok('E2 消すボタンは赤い', pg.evaluate("()=>getComputedStyle(document.querySelector('#m-list .btn.danger')).color") == 'rgb(194, 57, 43)')
    pg.locator('#m-list li[data-id] button', has_text='消す').click(); wait(400)
    ok('E3 答えを消すと、確認画面なしで消え、「取り消す」が出る', answers() == {} and seen('#toast-undo'))
    pg.click('#toast-undo'); wait(400)
    ok('E4 「取り消す」で、消した答えが戻る', len(answers()) == 1)

    # F. 写真を入れて、質問をもらう
    pg.set_input_files('#p-pick', [{'name': 'umi.png', 'mimeType': 'image/png', 'buffer': PNG}]); wait(900)
    up = pg.evaluate("()=>window.__uploads||[]")
    ok('F1 写真が、自分の photos の下に JPEG で保存される', up and up[-1]['path'].startswith('users/uid1/photos/') and up[-1]['type'] == 'image/jpeg', up)
    qc = calls('question')
    ok('F2 写真をAIに送って、質問を作ってもらう', qc and qc[-1]['parts'][1]['mimeType'] == 'image/jpeg' and '質問を、1つだけ' in qc[-1]['parts'][0]['text'], qc)
    ok('F3 写真の質問が、いちばん先に出る', 'いっしょに写っている人' in pg.inner_text('#q-text') and 'firebasestorage' in pg.get_attribute('#q-img', 'src') and 'あなたが入れた写真' in pg.inner_text('#q-cap'), pg.inner_text('#q-text'))
    ok('F4 Firebase のAIは、戸籍の機能と同じ形（東京のそばの asia-northeast1、gemini-3.8-flash、App Check）で呼ぶ', pg.evaluate("()=>[window.__ai.backend.location,window.__ai.model,window.__ai.appCheck.siteKey,window.__ai.appName]") == ['asia-northeast1', 'gemini-3.8-flash', '6LdqdU0uAAAAAIaHGdzI3fNshF84aE1d5SfdNtHO', 'fl-jibunshi'])
    pg.fill('#a-text', '1985年の夏、父と豊橋の海へ行った。'); pg.click('#a-save'); wait(400)
    pa = [v for v in answers().values() if v.get('photo')]
    ok('F5 写真の質問への答えに、写真の場所が入る', len(pa) == 1 and pa[0]['qid'].startswith('p') and '豊橋の海' in pa[0]['text'], pa)
    ok('F6 答えの一覧に、写真の小さい絵が出る', pg.locator('#m-list img.thumb').count() == 1)
    pg.evaluate("()=>{window.__aiFail={question:{code:'resource-exhausted',message:'429'}}}")
    pg.set_input_files('#p-pick', [{'name': 'b.png', 'mimeType': 'image/png', 'buffer': PNG}]); wait(900)
    ok('F7 AIが質問を作れない時は、決まった質問を出す', 'いつ、どこで、だれと撮りましたか' in pg.inner_text('#q-text') and '決まった質問' in toast(), [pg.inner_text('#q-text'), toast()])
    pg.evaluate("()=>{window.__aiFail={}}")
    pg.click('#q-skip'); wait(300)

    # G. 声で答える
    pg.locator('.seg button[data-mode="voice"]').click(); wait(150)
    ok('G1 「声で答える」を押すと、赤い丸の録音のボタンが出る', seen('#rec-go') and not seen('#a-text') and '録音を始める' in pg.inner_text('#rec-go'))
    pg.click('#a-save'); wait(200)
    ok('G2 録音せずに保存すると、直し方の知らせが出る', '録音を始める' in pg.inner_text('#a-err'), pg.inner_text('#a-err'))
    pg.click('#rec-go'); wait(1600)
    ok('G3 録音中は、ボタンが「録音を止める」になり、時間が進む', '録音を止める' in pg.inner_text('#rec-go') and not pg.inner_text('#rec-time').startswith('0:00'), [pg.inner_text('#rec-go'), pg.inner_text('#rec-time')])
    pg.click('#rec-go'); wait(500)
    ok('G4 止めると、録音を聞き直せる', pg.locator('#rec-play audio').count() == 1)
    n0 = len(answers()); pg.click('#a-save'); wait(1200)
    va = [v for v in answers().values() if v['kind'] == 'voice']
    up = pg.evaluate("()=>window.__uploads||[]")
    ok('G5 録音が、自分の jibunshi の下に、音声として保存される', up and up[-1]['path'].startswith('users/uid1/jibunshi/') and up[-1]['type'].startswith('audio/'), up[-1:])
    tc = calls('text')
    ok('G6 録音をAIに送って、文字に書き起こしてもらう', tc and tc[-1]['parts'][1]['mimeType'].startswith('audio/') and '書き起こして' in tc[-1]['parts'][0]['text'], tc)
    ok('G7 書き起こした文と、録音の場所が、答えに入る', len(answers()) == n0 + 1 and va and va[0]['text'] == '父と、豊橋の海へ行きました。' and va[0]['media'].startswith('https://firebasestorage'), va)
    pg.evaluate("()=>{window.__aiFail={text:{code:'x',message:'boom'}}}")
    pg.click('#rec-go'); wait(1200); pg.click('#rec-go'); wait(400); pg.click('#a-save'); wait(1200)
    ok('G8 AIが書き起こせなくても、録音は保存し、文字を打つ案内を出す', len([v for v in answers().values() if v['kind'] == 'voice']) == 2 and 'AIが、録音を文字にできませんでした' in pg.inner_text('#m-list'), toast())
    pg.evaluate("()=>{window.__aiFail={}}")
    pg.locator('.seg button[data-mode="video"]').click(); wait(150)
    pg.click('#rec-go'); wait(1500)
    ok('G9 「動画で答える」では、カメラの映像が出て、録画できる', seen('#rec-live') and '録画を止める' in pg.inner_text('#rec-go'))
    pg.click('#rec-go'); wait(500); pg.click('#a-save'); wait(1500)
    vv = [v for v in answers().values() if v['kind'] == 'video']
    ok('G10 録画が動画として保存され、文字に書き起こされる', vv and (pg.evaluate("()=>window.__uploads").pop()['type'].startswith('video/')) and vv[0]['text'], vv)
    pg.locator('.seg button[data-mode="text"]').click(); wait(150)

    # H. 章の下書き
    pg.screenshot(path=OUT + 'jibunshi_before_chapter.png', full_page=True)
    pg.click('#ch-now'); wait(900)
    cc = calls('chapter')
    ok('H1 「今月の分で、章の下書きを書く」で、AIに今月の答えを送る', cc and '豊橋の海' in cc[-1]['parts'][0]['text'] and '祖父' in cc[-1]['parts'][0]['text'] and '1,500文字' in cc[-1]['parts'][0]['text'], cc[-1:] if cc else cc)
    ch = chapters()
    ok('H2 章が、今月の名前で保存される', list(ch.keys()) == ['users/uid1/jibunshi_chapters/' + MONTH] and ch['users/uid1/jibunshi_chapters/' + MONTH]['title'] == '松葉小学校の春', ch)
    ok('H3 本棚に、第1章が出る', pg.locator('#b-list .chap').count() == 1 and '第1章' in pg.inner_text('#b-list') and '松葉小学校の春' in pg.inner_text('#b-list'))
    ok('H4 章に、答えの写真が付く', 'firebasestorage' in (list(ch.values())[0].get('photo') or ''))
    pg.locator('#b-list .chap').first.click(); wait(200)
    ok('H5 章を押すと、読んで直せる画面が出る', pg.is_visible('#ed') and pg.input_value('#ed-title') == '松葉小学校の春' and '1972年の春' in pg.input_value('#ed-body'))
    pg.fill('#ed-body', '私は、1972年の春に、松葉小学校に入学した。\n\n入学式の日は、雨だった。'); pg.click('#ed-x'); wait(150)
    pg.locator('#b-list .chap').first.click(); wait(200)
    ok('H6 直しかけて閉じた章は、もう一度開くと、直しかけの文が出る', '雨だった' in pg.input_value('#ed-body') and '直しかけた' in pg.inner_text('#ed-err'))
    pg.click('#ed-save'); wait(400)
    c = chapters()['users/uid1/jibunshi_chapters/' + MONTH]
    ok('H7 直した章が保存される', '雨だった' in c['body'] and c['ai'] is False, c)
    pg.click('#toast-undo'); wait(400)
    ok('H8 「取り消す」で、直す前の章に戻る', '雨だった' not in chapters()['users/uid1/jibunshi_chapters/' + MONTH]['body'])
    pg.evaluate("()=>{window.__aiReplies.chapter={title:'海と父',body:%s}}" % json.dumps(LONG))
    pg.locator('#b-list .chap').first.click(); wait(200)
    ok('H9a 書き直せる残りの回数が出る', 'あと2回' in pg.inner_text('#ed-ai-hint'), pg.inner_text('#ed-ai-hint'))
    pg.evaluate("()=>{window.__aiReplies.chapter={title:'海と父',body:'私は、海へ行った。'}}")
    pg.click('#ed-ai'); wait(900)
    ok('H9 「AIに書き直してもらう」で、章が新しくなり、「取り消す」が出て、書き直しの回数を1回数える', chapters()['users/uid1/jibunshi_chapters/' + MONTH]['title'] == '海と父' and seen('#toast-undo') and fs()['users/uid1/meta/jibunshi']['usage']['rewrite'] == 1 and fs()['users/uid1/meta/jibunshi']['chapterAI'] == {MONTH: 1})
    pg.click('#ch-now'); wait(900)
    n_ch = len(calls('chapter'))
    ok('H10a 2回書き直すと、「今月の分で、章の下書きを書き直す」は押せなくなり、次にいつ書き直せるかが出る', pg.is_disabled('#ch-now') and 'あと' in pg.inner_text('#m-hint') and '使い切りました' in pg.inner_text('#m-hint') and fs()['users/uid1/meta/jibunshi']['usage']['rewrite'] == 2, pg.inner_text('#m-hint'))
    pg.locator('#b-list .chap').first.click(); wait(200)
    ok('H10 章の画面の「AIに書き直してもらう」も押せず、AIを呼ばない', pg.is_disabled('#ed-ai') and '使い切りました' in pg.inner_text('#ed-ai-hint') and len(calls('chapter')) == n_ch, pg.inner_text('#ed-ai-hint'))
    pg.click('#ed-x'); wait(150)
    # 長い章で、ページ分けを試す（保存先に、じかに長い章を入れる）
    pg.evaluate("(b)=>{const d=JSON.parse(localStorage.getItem('__fake_fs'));const k=Object.keys(d).find(x=>x.includes('/jibunshi_chapters/'));d[k].title='海と父';d[k].body=b;localStorage.setItem('__fake_fs',JSON.stringify(d));}", LONG)
    open_page()
    pg.screenshot(path=OUT + 'jibunshi_after_chapter.png', full_page=True)

    # I. 1冊にまとめる、PDF、書き出す
    pg.click('#b-read'); wait(600)
    n = pg.locator('#rd-pages .page').count()
    ok('I1 「1冊にまとめて読む」で、表紙、目次、章のページが出る', n >= 4 and '山田 太郎' in pg.inner_text('#rd-pages .page.cover') and '目次' in pg.inner_text('#rd-pages'), n)
    ok('I2 長い章は、何ページかに分かれ、どのページも字があふれない', pg.evaluate("()=>[...document.querySelectorAll('#rd-pages .page')].every(p=>p.scrollHeight<=p.clientHeight+1)") and n >= 5, n)
    allt = pg.evaluate("()=>[...document.querySelectorAll('#rd-pages .page p:not(.pno):not(.ct):not(.ca):not(.cl):not(.cm)')].map(p=>p.textContent).join('')")
    ok('I3 ページに分けても、本文の字が欠けない', allt.replace('\n', '') == LONG.replace('\n', ''), [len(allt), len(LONG.replace('\n', ''))])
    pg.fill('#rd-title', '豊橋の海と、父の背中'); wait(1200)
    ok('I4 本の題を打つと保存され、表紙に出る', fs()['users/uid1/meta/jibunshi'].get('title') == '豊橋の海と、父の背中' and '豊橋の海と、父の背中' in pg.inner_text('#rd-pages .page.cover'))
    pg.evaluate("()=>{document.getElementById('toast').hidden=true;document.getElementById('rd').scrollTo(0,0)}"); wait(150)
    pg.screenshot(path=SHOTS + '自分史_1冊にまとめた画面_パソコン.png')
    with pg.expect_download(timeout=60000) as dl:
        pg.click('#rd-pdf')
    d = dl.value; path = OUT + 'jibunshi_book.pdf'; d.save_as(path)
    head = open(path, 'rb').read(5)
    ok('I5 PDFでダウンロードできる（名前は本の題）', d.suggested_filename == '豊橋の海と、父の背中.pdf' and head == b'%PDF-', [d.suggested_filename, head])
    pg.click('#rd-x'); wait(200)
    with pg.expect_download() as dl:
        pg.click('#b-export')
    t = open(dl.value.path(), encoding='utf-8').read()
    ok('I7 答えと章を、テキストのファイルに書き出せる', '第1章　海と父' in t and '祖父' in t and dl.value.suggested_filename.endswith('.txt'), t[:80])

    # J. 章を消す
    pg.locator('#b-list .chap').first.click(); wait(200); pg.click('#ed-del'); wait(400)
    ok('J1 章を消すと、確認画面なしで消え、「取り消す」が出る', chapters() == {} and seen('#toast-undo'))
    pg.click('#toast-undo'); wait(400)
    ok('J2 「取り消す」で、消した章が戻る', len(chapters()) == 1)

    # K. 月が変わった時に、AIが前の月の章を自動で書く
    extra = {'users/uid1/jibunshi_answers/old1': {'month': PREV, 'qid': 'home', 'question': '家のこと', 'kind': 'text', 'text': '長屋に住んでいた。', 'ts': 1}}
    seed(pg, extra=extra); open_page(1500)
    ch = chapters()
    ok('K1 前の月の答えがあって章が無い時は、開いた時に、AIが自動で章の下書きを書く', list(ch.keys()) == ['users/uid1/jibunshi_chapters/' + PREV] and '長屋に住んでいた' in calls('chapter')[-1]['parts'][0]['text'], ch)
    ok('K2 前の月の答えは、「前の月の答え」にまとまる', seen('#older') and '長屋' in pg.evaluate("()=>document.getElementById('o-list').textContent"))
    open_page(1000)
    ok('K3 章ができたあとは、開き直しても、もう一度は書かない', len(calls('chapter')) == 0, calls('chapter'))

    # K4. AIが混んでいる時
    seed(pg, extra={'users/uid1/jibunshi_answers/n1': {'month': MONTH, 'qid': 'name', 'question': '名前', 'kind': 'text', 'text': '祖父が付けた。', 'ts': 1}}); open_page()
    pg.evaluate("()=>{window.__aiFail={chapter:{code:'resource-exhausted',message:'429 quota'}}}")
    pg.click('#ch-now'); wait(900)
    ok('K4 AIが混んでいる時は、わけと、次にやることの知らせが出て、章はできず、回数も数えない', '混みあっています' in toast() and chapters() == {} and not pg.is_disabled('#ch-now'), toast())
    pg.evaluate("()=>{window.__aiFail={}}")

    # P. AIを呼べる回数の上限（1人の1か月のAIの費用を、約7円にするため）
    seed(pg, extra={'users/uid1/meta/jibunshi': {'usage': {'month': MONTH, 'photo': 8, 'sec': 0}}}); open_page()
    ok('P1 写真の質問の残りの回数が、写真のボタンの横に出る', 'あと1枚' in pg.inner_text('#p-hint'), pg.inner_text('#p-hint'))
    pg.set_input_files('#p-pick', [{'name': 'a.png', 'mimeType': 'image/png', 'buffer': PNG}, {'name': 'b.png', 'mimeType': 'image/png', 'buffer': PNG}]); wait(1200)
    ok('P2 上限の9回を超えた写真は、AIを呼ばずに、決まった質問を出し、次にいつ使えるかを出す', len(calls('question')) == 1 and fs()['users/uid1/meta/jibunshi']['usage']['photo'] == 9 and 'あと' in toast() and '使い切りました' in toast() and '使い切りました' in pg.inner_text('#p-hint'), [calls('question'), toast()])
    seed(pg, extra={'users/uid1/meta/jibunshi': {'usage': {'month': PREV, 'photo': 9, 'sec': 600}}}); open_page()
    ok('P3 月が変わると、使った回数は0から数え直す', 'あと9枚' in pg.inner_text('#p-hint'), pg.inner_text('#p-hint'))
    seed(pg, extra={'users/uid1/meta/jibunshi': {'usage': {'month': MONTH, 'photo': 0, 'sec': 599}}}); open_page()
    pg.locator('.seg button[data-mode="voice"]').click(); wait(150)
    pg.click('#rec-go'); wait(2300); pg.click('#rec-go'); wait(500); pg.click('#a-save'); wait(1000)
    v = [x for x in answers().values() if x['kind'] == 'voice']
    ok('P4 AIの書き起こしの長さ（月に10分）を超える録音は、AIに送らずに保存し、次にいつ使えるかを出す', v and v[0]['text'] == '' and v[0].get('media') and len(calls('text')) == 0 and '10分' in toast() and 'あと' in toast(), [v, toast()])
    seed(pg, extra={'users/uid1/meta/jibunshi': {'usage': {'month': MONTH, 'photo': 0, 'sec': 600}}}); pg.evaluate("()=>localStorage.setItem('__fakeSR','1')"); open_page()
    pg.locator('.seg button[data-mode="voice"]').click(); wait(150)
    pg.click('#rec-go'); wait(1200); pg.click('#rec-go'); wait(600); pg.click('#a-save'); wait(1000)
    v = [x for x in answers().values() if x['kind'] == 'voice']
    ok('P5 ブラウザの音声認識がある時は、AIを使わずに文字にする（AIの上限に関係なく使える）', v and v[0]['text'] == '母の作ったおはぎの話です。' and v[0]['textBy'] == 'browser' and len(calls('text')) == 0, v)
    pg.evaluate("()=>localStorage.removeItem('__fakeSR')")

    # L. スマホの幅
    seed(pg); pg.set_viewport_size({'width': 390, 'height': 844}); open_page()
    ok('L1 スマホの幅で、横にはみ出さない（払っていない人の画面と、自分史の画面）', pg.evaluate("()=>document.documentElement.scrollWidth<=innerWidth"))
    ok('L2 スマホの幅では、「答えを保存」が横いっぱいの大きいボタンになる', pg.evaluate("()=>{const b=document.getElementById('a-save').getBoundingClientRect();return b.width>300&&b.height>=56}"))
    pg.fill('#a-text', '祖父が付けた。'); pg.click('#a-save'); wait(400)
    pg.set_input_files('#p-pick', [{'name': 'umi.png', 'mimeType': 'image/png', 'buffer': PNG}]); wait(900)
    pg.evaluate("()=>{window.__aiReplies.chapter={title:'松葉小学校の春',body:'私は、1972年の春に、松葉小学校に入学した。\\n\\n担任は、背の高い女の先生だった。'}}")
    pg.click('#ch-now'); wait(900)
    pg.evaluate("()=>document.getElementById('toast').hidden=true")
    pg.evaluate("()=>window.scrollTo(0,0)"); wait(200)
    pg.screenshot(path=SHOTS + '自分史_質問の画面_スマホ.png')
    pg.screenshot(path=SHOTS + '自分史_全体_スマホ.png', full_page=True)
    ok('L3 スマホの幅でも、横にはみ出さない（答えと章があるとき）', pg.evaluate("()=>document.documentElement.scrollWidth<=innerWidth"))
    seed(pg, paid=False); open_page()
    pg.screenshot(path=SHOTS + '自分史_払っていない人の画面_スマホ.png', full_page=True)
    ok('L4 スマホの幅で、払っていない人の画面も、横にはみ出さない', pg.evaluate("()=>document.documentElement.scrollWidth<=innerWidth"))
    pg.set_viewport_size({'width': 1280, 'height': 900})
    seed(pg); open_page()
    pg.fill('#a-text', '祖父が付けた。'); pg.click('#a-save'); wait(400)
    pg.set_input_files('#p-pick', [{'name': 'umi.png', 'mimeType': 'image/png', 'buffer': PNG}]); wait(900)
    pg.click('#ch-now'); wait(900)
    pg.evaluate("()=>{document.getElementById('toast').hidden=true;window.scrollTo(0,0)}"); wait(200)
    pg.screenshot(path=SHOTS + '自分史_質問の画面_パソコン.png')
    pg.screenshot(path=SHOTS + '自分史_全体_パソコン.png', full_page=True)

    # M. 家系図の画面から、自分史の画面へ行ける
    pg.goto(APP); wait(300)
    ok('M1 家系図の画面の上の並びに、「AIと一緒に作る自分史」への入口がある', pg.locator('nav.tabs a[href="jibunshi/"]').count() == 1)

    ok('Z ページのエラーが出ていない', not logs, logs)
    b.close()

fails = [r for r in results if not r[1]]
print('\n%d 個のうち %d 個が通った' % (len(results), len(results) - len(fails)))
sys.exit(1 if fails else 0)
