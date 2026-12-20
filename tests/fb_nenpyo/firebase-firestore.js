// 試験用のにせもの（年表の試験で使う Firestore の代わり）。firestore.rules と同じ決まりを、まねして守る。
//   users/{uid}/...：本人だけ。verified/{uid}：本人だけ読める（書くのは試験の道具だけ）。
//   classmates/{c}/members/{uid}：書けるのは本人。v は本当の本人確認の状態と同じでないと書けない。
//   ほかの人の文書を読めるのは、本人確認をした人が、where('v','==',true) で読む時だけ。
const LS = '__fake_fs';
const load = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } };
const save = d => localStorage.setItem(LS, JSON.stringify(d));
const err = code => Object.assign(new Error(code), { code });
function me() {
  const a = JSON.parse(localStorage.getItem('__fake_auth') || '{}');
  return a.current && a.users[a.current] ? a.users[a.current].uid : null;
}
const isVerified = uid => !!load()['verified/' + uid];
function canRead(path, q) {
  const uid = me();
  if (!uid) return false;
  let m;
  if ((m = path.match(/^users\/([^/]+)\//))) return m[1] === uid;
  if ((m = path.match(/^verified\/([^/]+)$/))) return m[1] === uid;
  if ((m = path.match(/^classmates\/[^/]+\/members(\/([^/]+))?$/))) {
    if (m[2] === uid) return true;
    return isVerified(uid) && !!q && q.where && q.where[0] === 'v' && q.where[1] === '==' && q.where[2] === true;
  }
  return false;
}
function canWrite(path, data) {
  const uid = me();
  if (!uid) return false;
  let m;
  if ((m = path.match(/^users\/([^/]+)\//))) return m[1] === uid;
  if ((m = path.match(/^classmates\/[^/]+\/members\/([^/]+)$/))) {
    if (m[1] !== uid) return false;
    if (data === null) return true;
    const keys = Object.keys(data);
    return keys.every(k => ['nick', 'v', 'at'].includes(k)) && typeof data.nick === 'string' && data.nick.length > 0 && data.nick.length <= 40
      && data.v === isVerified(uid) && Number.isInteger(data.at);
  }
  return false;
}
const snapDoc = (path, data) => ({ id: path.split('/').pop(), exists: () => data !== undefined, data: () => data === undefined ? undefined : JSON.parse(JSON.stringify(data)) });
const log = (k, v) => { window['__' + k] = (window['__' + k] || []).concat([v]); };

export function getFirestore(app) { return { app }; }
export function collection(fs, path) { if (path.split('/').length % 2 !== 1) throw new Error('collection path must have odd segments: ' + path); return { t: 'col', path }; }
export function doc(fs, path) { if (path.split('/').length % 2 !== 0) throw new Error('doc path must have even segments: ' + path); return { t: 'doc', path }; }
export function where(f, op, v) { return { where: [f, op, v] }; }
export function query(col, ...c) { const q = { t: 'col', path: col.path }; c.forEach(x => { if (x.where) q.where = x.where; }); return q; }
export async function getDoc(ref) {
  if (!canRead(ref.path)) throw err('permission-denied');
  return snapDoc(ref.path, load()[ref.path]);
}
export async function getDocs(q) {
  if (!canRead(q.path, q)) { log('denied', q.path); throw err('permission-denied'); }
  const d = load(); const pre = q.path + '/';
  let keys = Object.keys(d).filter(k => k.startsWith(pre) && !k.slice(pre.length).includes('/'));
  if (q.where) keys = keys.filter(k => d[k] && d[k][q.where[0]] === q.where[2]);
  return { docs: keys.map(k => snapDoc(k, d[k])) };
}
export async function setDoc(ref, data) {
  if (!canWrite(ref.path, data)) { log('denied', ref.path); throw err('permission-denied'); }
  const d = load(); d[ref.path] = JSON.parse(JSON.stringify(data)); save(d);
  log('writes', ref.path);
}
export async function deleteDoc(ref) {
  if (!canWrite(ref.path, null)) throw err('permission-denied');
  const d = load(); delete d[ref.path]; save(d);
}
