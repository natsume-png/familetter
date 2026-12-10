// 試験用のにせもの（Firestore の代わり）。本番の決まりと同じく、自分の uid の下だけ読み書きできる。
const LS = '__fake_fs';
const load = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } };
const save = d => localStorage.setItem(LS, JSON.stringify(d));
const err = code => Object.assign(new Error(code), { code });
const subs = [];
function check(path) {
  const a = JSON.parse(localStorage.getItem('__fake_auth') || '{}');
  const cur = a.current && a.users[a.current];
  const m = path.match(/^users\/([^/]+)\//);
  if (!cur || !m || m[1] !== cur.uid) throw err('permission-denied');
}
function hasUndefined(o) { if (o === undefined) return true; if (o && typeof o === 'object') return Object.values(o).some(hasUndefined); return false; }
function nestedArray(o) { if (Array.isArray(o)) return o.some(x => Array.isArray(x) || nestedArray(x)); if (o && typeof o === 'object') return Object.values(o).some(nestedArray); return false; }
const snapDoc = (path, data) => ({ id: path.split('/').pop(), exists: () => data !== undefined, data: () => data === undefined ? undefined : JSON.parse(JSON.stringify(data)) });
function fire(s) {
  const d = load();
  if (s.ref.t === 'doc') s.ok(snapDoc(s.ref.path, d[s.ref.path]));
  else { const pre = s.ref.path + '/'; let keys = Object.keys(d).filter(k => k.startsWith(pre) && !k.slice(pre.length).includes('/')); if (s.ref.limit) keys = keys.slice(0, s.ref.limit); s.ok({ docs: keys.map(k => snapDoc(k, d[k])) }); }
}
const emit = () => subs.forEach(s => { try { fire(s); } catch (e) { console.error(e); } });

export function getFirestore(app) { return { app }; }
export function collection(fs, path) { if (path.split('/').length % 2 !== 1) throw new Error('collection path must have odd segments: ' + path); return { t: 'col', path }; }
export function doc(fs, path) { if (path.split('/').length % 2 !== 0) throw new Error('doc path must have even segments: ' + path); return { t: 'doc', path }; }
export function limit(n) { return { limit: n }; }
export function query(col, ...c) { const q = { t: 'col', path: col.path }; c.forEach(x => { if (x.limit) q.limit = x.limit; }); return q; }
export async function setDoc(ref, data) {
  check(ref.path);
  if (hasUndefined(data)) throw err('invalid-argument');
  if (nestedArray(data)) throw err('invalid-argument');
  const d = load(); d[ref.path] = JSON.parse(JSON.stringify(data)); save(d);
  window.__writes = (window.__writes || 0) + 1;
  setTimeout(emit, 5);
}
export async function deleteDoc(ref) { check(ref.path); const d = load(); delete d[ref.path]; save(d); setTimeout(emit, 5); }
export function onSnapshot(ref, ok, ng) {
  try { check(ref.path + (ref.t === 'col' ? '/x' : '')); } catch (e) { setTimeout(() => ng && ng(e), 5); return () => {}; }
  const s = { ref, ok }; subs.push(s); setTimeout(() => fire(s), 15); return () => {};
}
