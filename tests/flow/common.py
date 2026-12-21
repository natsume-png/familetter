import os, sys, json, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import shims
DOCS = os.path.join(HERE, '..', '..', 'docs')
SITE = 'http://localhost:5055/'
TYPES = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.pdf': 'application/pdf'}
AI_DIR = os.path.join(HERE, '..', 'jibunshi_fb')

def route(r):
    u = r.request.url
    if u.startswith('http://127.0.0.1:'):
        return r.continue_()
    b = shims.body(u)
    if b is not None:
        return r.fulfill(status=200, content_type='text/javascript', body=b, headers={'Access-Control-Allow-Origin': '*'})
    if u.startswith('https://www.gstatic.com/firebasejs/13.5.1/'):
        return r.fulfill(status=200, content_type='text/javascript', body=open(os.path.join(AI_DIR, u.split('?')[0].rsplit('/', 1)[1]), encoding='utf-8').read())
    if u.startswith(SITE):
        rel = u[len(SITE):].split('?')[0].split('#')[0] or 'index.html'
        if rel.endswith('/'): rel += 'index.html'
        f = os.path.join(DOCS, *rel.split('/'))
        if os.path.isdir(f): f = os.path.join(f, 'index.html')
        if os.path.isfile(f):
            return r.fulfill(status=200, content_type=TYPES.get(os.path.splitext(f)[1], 'application/octet-stream'), body=open(f, 'rb').read())
        return r.fulfill(status=404, body='')
    if 'fonts.googleapis.com' in u or 'fonts.gstatic.com' in u:
        return r.fulfill(status=200, content_type='text/css', body='')
    return r.abort()

def emu(method, path, data=None, host='127.0.0.1:9099'):
    req = urllib.request.Request('http://' + host + path, method=method, data=json.dumps(data).encode() if data is not None else None,
                                 headers={'Content-Type': 'application/json', 'Authorization': 'Bearer owner'})
    with urllib.request.urlopen(req, timeout=10) as res:
        t = res.read().decode() or '{}'
        return json.loads(t)

def oob_link(email):
    for _ in range(30):
        codes = emu('GET', f'/emulator/v1/projects/{shims.PROJECT}/oobCodes').get('oobCodes', [])
        codes = [c for c in codes if c.get('email') == email]
        if codes: return codes[-1]['oobLink']
        time.sleep(0.3)
    raise RuntimeError('メールのリンクが届かない')

def sms_code(phone):
    for _ in range(30):
        codes = emu('GET', f'/emulator/v1/projects/{shims.PROJECT}/verificationCodes').get('verificationCodes', [])
        codes = [c for c in codes if c.get('phoneNumber') == phone]
        if codes: return codes[-1]['code']
        time.sleep(0.3)
    raise RuntimeError('携帯電話の番号が届かない')

def clear_all():
    emu('DELETE', f'/emulator/v1/projects/{shims.PROJECT}/accounts')
    emu('DELETE', f'/emulator/v1/projects/{shims.PROJECT}/databases/(default)/documents', host='127.0.0.1:8080')
    try: emu('DELETE', f'/emulator/v1/projects/{shims.PROJECT}/buckets/{shims.PROJECT}.appspot.com/o', host='127.0.0.1:9199')
    except Exception: pass

def fs_put(path, fields):
    """試験用の Firebase（Firestore）に、決まりを通さずに文書を書く（ほかの会員の分を用意する時に使う）"""
    def v(x):
        if isinstance(x, bool): return {'booleanValue': x}
        if isinstance(x, int): return {'integerValue': str(x)}
        return {'stringValue': str(x)}
    emu('PATCH', f'/v1/projects/{shims.PROJECT}/databases/(default)/documents/{path}', {'fields': {k: v(x) for k, x in fields.items()}}, host='127.0.0.1:8080')

def fs_get(path):
    try: return emu('GET', f'/v1/projects/{shims.PROJECT}/databases/(default)/documents/{path}', host='127.0.0.1:8080')
    except Exception: return None
