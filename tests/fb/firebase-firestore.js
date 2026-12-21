// 試験用のにせもの（Firestore の代わり）。本番の決まり（firestore.rules）と同じ所だけ、読み書きできる。
// users/{uid}/…：その会員本人だけ。links、finders、shared、verified：firestore.rules の「親戚とつながる」の決まりと同じ。
const LS = '__fake_fs';
const load = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } };
const save = d => localStorage.setItem(LS, JSON.stringify(d));
const err = code => Object.assign(new Error(code), { code });
const subs = [];
function me() {
  const a = JSON.parse(localStorage.getItem('__fake_auth') || '{}');
  const cur = a.current && a.users[a.current];
  return cur ? cur.uid : null;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const changedKeys = (a, b) => { const k = new Set(Object.keys(a || {}).concat(Object.keys(b || {}))); return [...k].filter(x => !same((a || {})[x], (b || {})[x])); };
// op は get、list、create、update、delete。nw は書く中身、old は今の中身、q は list の時の条件
function allowed(op, path, nw, old, q) {
  const uid = me(); if (!uid) return false;
  const d = load(); const seg = path.split('/');
  const verified = u => d['verified/' + u] !== undefined;
  const peerKind = (owner) => { const p = d['shared/' + owner + '/peers/' + uid]; return p ? p.kind : null; };
  if (seg[0] === 'users') return seg[1] === uid;
  if (seg[0] === 'verified') return (op === 'get' || op === 'list') && seg[1] === uid && seg.length === 2;
  if (seg[0] === 'finders' && seg[2] === 'owners') {
    if (op === 'get' || op === 'list') return true;
    if (op === 'delete') return !!old && old.uid === uid;
    return nw.uid === uid && (!old || old.uid === uid);
  }
  if (seg[0] === 'links' && seg.length <= 2) {
    if (op === 'list') return !!q && (q.where || []).some(w => w[0] === 'users' && w[1] === 'array-contains' && w[2] === uid);
    if (op === 'get' || op === 'delete') return !old || (old.users || []).includes(uid);
    if (op === 'create') return verified(uid) && nw.from === uid && same(nw.users, [uid, nw.to]) && nw.to !== uid && nw.status === 'asked' && verified(nw.to) && ['family', 'friend'].includes(nw.kind);
    if (op === 'update') {
      if (!(old.users || []).includes(uid)) return false;
      if (!same(nw.from, old.from) || !same(nw.to, old.to) || !same(nw.users, old.users) || !same(nw.kind, old.kind) || !same(nw.pairs, old.pairs)) return false;
      const ch = changedKeys(old, nw), only = list => ch.every(k => list.includes(k));
      if (uid === old.to) return only(['status', 'msgTo', 'proofTo', 'toName', 'rejectedBy', 'at']) && (
        (old.status === 'asked' && ['approved', 'rejected'].includes(nw.status)) ||
        (old.status === 'rejected' && old.rejectedBy === uid && nw.status === 'asked'));
      return only(['status', 'msgFrom', 'proofFrom', 'fromName', 'rejectedBy', 'at']) && (
        (old.status === 'asked' && ['asked'].includes(nw.status)) ||
        (old.status === 'approved' && ['accepted', 'rejected'].includes(nw.status)) ||
        (old.status === 'rejected' && old.rejectedBy === uid && nw.status === 'approved'));
    }
  }
  if (seg[0] === 'shared') {
    const owner = seg[1];
    if (op !== 'get' && op !== 'list') return owner === uid;
    if (owner === uid) return true;
    if (seg.length === 2) return !!peerKind(owner);
    if (seg[2] === 'peers') return seg[3] === uid;
    if (seg[2] === 'people') return peerKind(owner) === 'family';
    if (seg[2] === 'forFamily') return peerKind(owner) === 'family';
    if (seg[2] === 'forFriends') return peerKind(owner) === 'friend';
  }
  return false;
}
function hasUndefined(o) { if (o === undefined) return true; if (o && typeof o === 'object') return Object.values(o).some(hasUndefined); return false; }
function nestedArray(o) { if (Array.isArray(o)) return o.some(x => Array.isArray(x) || nestedArray(x)); if (o && typeof o === 'object') return Object.values(o).some(nestedArray); return false; }
const snapDoc = (path, data) => ({ id: path.split('/').pop(), exists: () => data !== undefined, data: () => data === undefined ? undefined : JSON.parse(JSON.stringify(data)) });
function match(data, w) {
  const v = data[w[0]];
  if (w[1] === '==') return same(v, w[2]);
  if (w[1] === 'array-contains') return Array.isArray(v) && v.some(x => same(x, w[2]));
  return false;
}
function listOf(ref) {
  const d = load(); const pre = ref.path + '/';
  let keys = Object.keys(d).filter(k => k.startsWith(pre) && !k.slice(pre.length).includes('/')).sort();
  keys = keys.filter(k => (ref.where || []).every(w => match(d[k], w)));
  if (ref.limit) keys = keys.slice(0, ref.limit);
  return { docs: keys.map(k => snapDoc(k, d[k])) };
}
function fire(s) {
  const d = load();
  if (s.ref.t === 'doc') { if (!allowed('get', s.ref.path, null, d[s.ref.path])) { s.off = true; if (s.ng) s.ng(err('permission-denied')); return; } s.ok(snapDoc(s.ref.path, d[s.ref.path])); }
  else { if (!allowed('list', s.ref.path + '/x', null, null, s.ref)) { s.off = true; if (s.ng) s.ng(err('permission-denied')); return; } s.ok(listOf(s.ref)); }
}
const emit = () => subs.forEach(s => { if (s.off) return; try { fire(s); } catch (e) { console.error(e); } });

export function getFirestore(app) { return { app }; }
export function collection(fs, path) { if (path.split('/').length % 2 !== 1) throw new Error('collection path must have odd segments: ' + path); return { t: 'col', path }; }
export function doc(fs, path) { if (path.split('/').length % 2 !== 0) throw new Error('doc path must have even segments: ' + path); return { t: 'doc', path }; }
export function limit(n) { return { limit: n }; }
export function where(f, op, v) { return { where: [f, op, v] }; }
export function query(col, ...c) { const q = { t: 'col', path: col.path, where: [] }; c.forEach(x => { if (x.limit) q.limit = x.limit; if (x.where) q.where.push(x.where); }); return q; }
export async function setDoc(ref, data) {
  const d = load(); const old = d[ref.path];
  if (!allowed(old === undefined ? 'create' : 'update', ref.path, data, old)) throw err('permission-denied');
  if (hasUndefined(data)) throw err('invalid-argument');
  if (nestedArray(data)) throw err('invalid-argument');
  d[ref.path] = JSON.parse(JSON.stringify(data)); save(d);
  window.__writes = (window.__writes || 0) + 1;
  setTimeout(emit, 5);
}
export async function deleteDoc(ref) { const d = load(); if (!allowed('delete', ref.path, null, d[ref.path])) throw err('permission-denied'); delete d[ref.path]; save(d); setTimeout(emit, 5); }
export async function getDoc(ref) { const d = load(); if (!allowed('get', ref.path, null, d[ref.path])) throw err('permission-denied'); return snapDoc(ref.path, d[ref.path]); }
export async function getDocs(ref) { if (!allowed('list', ref.path + '/x', null, null, ref)) throw err('permission-denied'); return listOf(ref); }
export function onSnapshot(ref, ok, ng) {
  const s = { ref, ok, ng }; subs.push(s); setTimeout(() => fire(s), 15); return () => { s.off = true; };
}
