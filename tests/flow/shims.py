# 試験用の Firebase の部品。グーグルが配っている本物の部品（npm の firebase 10.14.1）を使い、
# つなぐ先だけを、試験用の Firebase（エミュレーター）に向ける。
import os
HERE = os.path.dirname(os.path.abspath(__file__))
NPM = os.path.join(HERE, '..', 'rules', 'node_modules', 'firebase')
REAL = 'https://www.gstatic.com/firebasejs/10.14.1/real/'
PROJECT = 'demo-familetter'

SHIMS = {
 'firebase-app.js': f"""export * from '{REAL}firebase-app.js';
import {{ initializeApp as i }} from '{REAL}firebase-app.js';
export function initializeApp(c, n) {{ return i(Object.assign({{}}, c, {{ projectId: '{PROJECT}', storageBucket: '{PROJECT}.appspot.com', authDomain: '{PROJECT}.firebaseapp.com' }}), n); }}
""",
 'firebase-auth.js': f"""export * from '{REAL}firebase-auth.js';
import {{ getAuth as g, connectAuthEmulator }} from '{REAL}firebase-auth.js';
export function getAuth(app) {{ const a = g(app); if (!a.__emu) {{ a.__emu = 1; connectAuthEmulator(a, 'http://127.0.0.1:9099', {{ disableWarnings: true }}); }} return a; }}
""",
 'firebase-firestore.js': f"""export * from '{REAL}firebase-firestore.js';
import {{ getFirestore as g, connectFirestoreEmulator }} from '{REAL}firebase-firestore.js';
export function getFirestore(app, ...r) {{ const f = g(app, ...r); if (!f.__emu) {{ f.__emu = 1; connectFirestoreEmulator(f, '127.0.0.1', 8080); }} return f; }}
""",
 'firebase-storage.js': f"""export * from '{REAL}firebase-storage.js';
import {{ getStorage as g, connectStorageEmulator }} from '{REAL}firebase-storage.js';
export function getStorage(app, ...r) {{ const s = g(app, ...r); if (!s.__emu) {{ s.__emu = 1; connectStorageEmulator(s, '127.0.0.1', 9199); }} return s; }}
""",
 'firebase-functions.js': f"""export * from '{REAL}firebase-functions.js';
import {{ getFunctions as g, connectFunctionsEmulator }} from '{REAL}firebase-functions.js';
export function getFunctions(app, ...r) {{ const f = g(app, ...r); if (!f.__emu) {{ f.__emu = 1; connectFunctionsEmulator(f, '127.0.0.1', 5001); }} return f; }}
""",
}

def body(url):
    """gstatic の Firebase のアドレスに返す中身。対象でなければ None"""
    u = url.split('?')[0]
    if u.startswith(REAL):
        name = u[len(REAL):]
        src = open(os.path.join(NPM, name), encoding='utf-8').read()
        # 本物の部品どうしの読みこみも、本物の置き場所に向ける（firebase-app.js だけは、差しかえた物を通さない）
        return src.replace('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js', REAL + 'firebase-app.js')
    p = 'https://www.gstatic.com/firebasejs/10.14.1/'
    if u.startswith(p):
        name = u[len(p):]
        if name in SHIMS: return SHIMS[name]
        return open(os.path.join(NPM, name), encoding='utf-8').read().replace(p + 'firebase-app.js', REAL + 'firebase-app.js')
    return None
