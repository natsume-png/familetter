# 公開前の鍵（docs/gate.js）の試験。
# 決めたメールアドレスでログインした人にだけページが見え、ほかの人には「準備中」の画面だけが出ることを確かめる。
# 使い方: python3 tests/test_gate.py   （Python と Playwright が要る）
import os, sys, mimetypes
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', 'docs')
FB = os.path.join(HERE, 'fb') + os.sep
ORIGIN = 'https://carryletters.com'
KEY = 'firebase:authUser:AIzaSyDsISyX8UYj6I98HXA8XHgEb5auvg-Y7KI:[DEFAULT]'
OK_MAIL = 'natsume@izm.ne.jp'

results = []
def ok(name, cond, extra=''):
    results.append((name, bool(cond)))
    print(('OK   ' if cond else 'FAIL ') + name + ((' :: ' + str(extra)) if extra and not cond else ''))

sent = []
def route(r):
    u = r.request.url
    if u.startswith('https://www.gstatic.com/firebasejs/10.14.1/'):
        n = FB + u.rsplit('/', 1)[1]
        if not os.path.exists(n):
            n = os.path.join(HERE, 'honnin', 'fb', u.rsplit('/', 1)[1])
        return r.fulfill(status=200, content_type='text/javascript', body=open(n, encoding='utf-8').read())
    if u.startswith(ORIGIN + '/'):
        p = u[len(ORIGIN) + 1:].split('?')[0].split('#')[0]
        if p == '' or p.endswith('/'):
            p += 'index.html'
        f = os.path.join(DOCS, p)
        if os.path.isfile(f):
            return r.fulfill(status=200, content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream', body=open(f, 'rb').read())
        return r.fulfill(status=404, body='')
    return r.abort()

SET_USER = '''([key, user]) => new Promise((res, rej) => {
  const rq = indexedDB.open('firebaseLocalStorageDb', 1);
  rq.onupgradeneeded = () => rq.result.createObjectStore('firebaseLocalStorage', { keyPath: 'fbase_key' });
  rq.onsuccess = () => { const db = rq.result; const t = db.transaction('firebaseLocalStorage', 'readwrite');
    const s = t.objectStore('firebaseLocalStorage');
    if (user) s.put({ fbase_key: key, value: user }); else s.delete(key);
    t.oncomplete = () => { db.close(); res(true); }; t.onerror = () => rej(t.error); };
  rq.onerror = () => rej(rq.error);
})'''

def locked(pg):
    return pg.evaluate("document.documentElement.classList.contains('fl-locked') && !!document.getElementById('fl-gate') && getComputedStyle(document.body).visibility === 'hidden'")

with sync_playwright() as p:
    b = p.chromium.launch()
    for vw in ({'width': 1280, 'height': 860}, {'width': 390, 'height': 844}):
        tag = 'スマホ' if vw['width'] < 600 else 'パソコン'
        ctx = b.new_context(viewport=vw)
        ctx.route('**/*', route)
        pg = ctx.new_page()
        for path in ['', 'slide/', 'plan/', 'jibunshi/', 'honnin/', 'page/']:
            pg.goto(ORIGIN + '/' + path, wait_until='domcontentloaded'); pg.wait_for_timeout(500)
            ok(f'{tag} ログインしていない人には /{path} が見えない', locked(pg))
        ok(f'{tag} 準備中の画面に「ただいま準備中です」が出る', '準備中' in pg.inner_text('#fl-gate'))
        ok(f'{tag} 検索に出さない印がある', pg.evaluate("!!document.querySelector('meta[name=robots][content*=noindex]')"))
        pg.goto(ORIGIN + '/slide/'); pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(HERE, 'out', f'gate_{tag}.png'))
        # ほかの人のアカウント
        pg.evaluate(SET_USER, [KEY, {'uid': 'x', 'email': 'someone@example.com', 'emailVerified': True}])
        pg.goto(ORIGIN + '/slide/'); pg.wait_for_timeout(500)
        ok(f'{tag} ほかの人がログインしていても見えない', locked(pg))
        # 決めたメールアドレスだが、メールの確かめが済んでいない
        pg.evaluate(SET_USER, [KEY, {'uid': 'n', 'email': OK_MAIL, 'emailVerified': False}])
        pg.goto(ORIGIN + '/slide/'); pg.wait_for_timeout(500)
        ok(f'{tag} メールの確かめが済んでいない時は見えない', locked(pg))
        # 夏目はんのアカウント
        pg.evaluate(SET_USER, [KEY, {'uid': 'n', 'email': 'Natsume@izm.ne.jp', 'emailVerified': True}])
        for path in ['', 'slide/', 'plan/', 'jibunshi/', 'honnin/', 'page/']:
            pg.goto(ORIGIN + '/' + path, wait_until='domcontentloaded'); pg.wait_for_timeout(500)
            ok(f'{tag} 夏目はんには /{path} が見える', not pg.evaluate("document.documentElement.classList.contains('fl-locked') || !!document.getElementById('fl-gate')"))
        # ログアウトしたら、すぐに鍵がかかる
        pg.goto(ORIGIN + '/slide/'); pg.wait_for_timeout(300)
        pg.evaluate(SET_USER, [KEY, None]); pg.wait_for_timeout(1800)
        ok(f'{tag} ログアウトすると、開いているページにも鍵がかかる', locked(pg))
        # 関係者のログイン
        pg.goto(ORIGIN + '/'); pg.wait_for_timeout(400)
        pg.click('#fl-gate a.in'); pg.wait_for_timeout(800)
        ok(f'{tag} 「関係者のログイン」を押すと、メールアドレスの欄が見える', pg.is_visible('#g-email') and not pg.evaluate("document.documentElement.classList.contains('fl-locked')"))
        pg.fill('#g-email', 'someone@example.com'); pg.wait_for_timeout(200)
        pg.click('#g-send'); pg.wait_for_timeout(500)
        ok(f'{tag} ほかの人のメールアドレスには、ログインのメールを送らない', pg.is_visible('#fl-gate-msg') and pg.is_visible('#g-email'))
        if tag == 'パソコン':
            pg.screenshot(path=os.path.join(HERE, 'out', 'gate_login_refused.png'))
        pg.goto(ORIGIN + '/#login'); pg.wait_for_timeout(500)
        pg.evaluate("(m)=>{document.getElementById('g-email').value=m}", OK_MAIL)
        pg.click('#g-send'); pg.wait_for_timeout(800)
        ok(f'{tag} 自動入力などで、入力の知らせが無いまま押しても、夏目はんのメールアドレスならメールを送る', pg.is_visible('#g-sent-text'))
        pg.click('#g-again'); pg.wait_for_timeout(300)
        pg.fill('#g-email', OK_MAIL); pg.wait_for_timeout(200)
        pg.click('#g-send'); pg.wait_for_timeout(800)
        ok(f'{tag} 夏目はんのメールアドレスには、ログインのメールを送る', pg.is_visible('#g-sent-text') if pg.query_selector('#g-sent-text') else False,
           pg.evaluate("localStorage.getItem('gs-mail')"))
        ctx.close()
    b.close()

bad = [n for n, c in results if not c]
print(f'\n{len(results) - len(bad)} / {len(results)} OK')
sys.exit(1 if bad else 0)
