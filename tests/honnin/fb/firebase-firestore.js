// 試験用のにせもの（Firestore の代わり）。firestore.rules の決まりのうち、画面の試験に要る所だけを、同じように止める。
// 決まりそのものの試験は tests/rules/rules.test.js（グーグルの試験用の Firebase で動かす）でやる。
const LS = '__hn_fs';
const DAY = 86400000;
const load = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } };
const save = d => localStorage.setItem(LS, JSON.stringify(d));
const err = code => Object.assign(new Error(code), { code });
const me = () => { try { return JSON.parse(localStorage.getItem('__hn_user')).uid; } catch (e) { return null; } };
const subs = [];
const SERVER_TS = { __serverTs: true };

// 時刻は { __ts: ミリ秒 } で持ち、読む時に toMillis() の付いた形にする。
function out(v) {
  if (v && typeof v === 'object') {
    if (typeof v.__ts === 'number') { const ms = v.__ts; return { toMillis: () => ms, seconds: Math.floor(ms / 1000), nanoseconds: 0 }; }
    if (Array.isArray(v)) return v.map(out);
    const o = {}; for (const k in v) o[k] = out(v[k]); return o;
  }
  return v;
}
function inn(v, now) {
  if (v === SERVER_TS || (v && v.__serverTs)) return { __ts: now };
  if (v && typeof v === 'object') { if (Array.isArray(v)) return v.map(x => inn(x, now)); const o = {}; for (const k in v) o[k] = inn(v[k], now); return o; }
  return v;
}
const ms = v => v && typeof v.__ts === 'number' ? v.__ts : (typeof v === 'number' ? v : 0);
const verified = (d, uid) => !!d['verified/' + uid];
const pageOpen = (d, uid) => { const p = d['pages/' + uid]; return !!p && verified(d, uid) && p.listed === true && p.hidden !== true; };
const onlyKeys = (o, ks) => Object.keys(o).every(k => ks.includes(k));
const changed = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k]));

function canRead(d, path, data) {
  const u = me(); if (!u) return false;
  const s = path.split('/');
  if (s[0] === 'users') return s[1] === u;
  if (['verified', 'honninDue', 'honninResults'].includes(s[0])) return s[1] === u;
  if (s[0] === 'pages' && s.length === 2) return s[1] === u || pageOpen(d, s[1]);
  if (s[0] === 'pages' && s.length === 4) return s[1] === u || (pageOpen(d, s[1]) && data && data.hidden === false);
  if (s[0] === 'reports') return data && data.reporter === u;
  if (s[0] === 'deathReports') return s[1] === u || (data && data.reporter === u);
  return false;
}
function canWrite(d, path, op, next) {
  const u = me(); if (!u) return false;
  const s = path.split('/'), cur = d[path];
  if (s[0] === 'users') return s[1] === u;
  if (s[0] === 'pages' && s.length === 2) {
    if (op !== 'update' || s[1] !== u || !cur || cur.status === 'deceased') return false;
    return changed(cur, next).every(k => ['listed', 'maiden'].includes(k)) && typeof next.listed === 'boolean';
  }
  if (s[0] === 'pages' && s.length === 4) {
    if (s[1] !== u) return false;
    const pg = d['pages/' + u];
    if (op === 'create') return !(pg && pg.status === 'deceased') && onlyKeys(next, ['kind', 'text', 'path', 'createdAt', 'hidden']) && next.hidden === false && (next.kind === 'letter' ? !!next.text : next.path === `pages/${u}/items/${s[3]}.jpg`);
    if (op === 'delete') return cur && !cur.archived && (Date.now() < ms(cur.createdAt) + 30 * DAY || !verified(d, u));
    return false;
  }
  if (s[0] === 'reports') {
    if (op === 'create') return next.reporter === u && next.pageUid !== u && !!next.reason;
    if (op === 'delete') return cur && cur.reporter === u;
    return false;
  }
  if (s[0] === 'deathReports') {
    const pg = d['pages/' + s[1]];
    if (op === 'create') return s[1] !== u && verified(d, u) && pg && (pg.status || 'alive') === 'alive' && next.reporter === u && !!next.relation;
    if (op === 'delete') return cur && (s[1] === u || cur.reporter === u) && !(pg && pg.status === 'deceased');
    return false;
  }
  return false;
}

const snapDoc = (path, data) => ({ id: path.split('/').pop(), exists: () => data !== undefined, data: () => data === undefined ? undefined : out(JSON.parse(JSON.stringify(data))) });
function colDocs(d, ref) {
  const pre = ref.path + '/';
  let keys = Object.keys(d).filter(k => k.startsWith(pre) && !k.slice(pre.length).includes('/'));
  for (const w of ref.wheres || []) keys = keys.filter(k => JSON.stringify(d[k][w.f]) === JSON.stringify(w.v));
  return keys;
}
function fire(s) {
  const d = load();
  if (s.ref.t === 'doc') { if (!canRead(d, s.ref.path, d[s.ref.path])) throw err('permission-denied'); s.ok(snapDoc(s.ref.path, d[s.ref.path])); return; }
  const keys = colDocs(d, s.ref);
  if (!keys.every(k => canRead(d, k, d[k]))) throw err('permission-denied');
  s.ok({ docs: keys.map(k => snapDoc(k, d[k])) });
}
const emit = () => subs.forEach(s => { try { fire(s); } catch (e) { s.ng && s.ng(e); } });

export function getFirestore() { return {}; }
export function serverTimestamp() { return SERVER_TS; }
export function collection(fs, path) { return { t: 'col', path }; }
export function doc(fs, path) { if (path.split('/').length % 2) throw new Error('doc path: ' + path); return { t: 'doc', path }; }
export function where(f, op, v) { return { f, op, v }; }
export function query(col, ...ws) { return { t: 'col', path: col.path, wheres: ws }; }
export async function getDoc(ref) { const d = load(); if (!canRead(d, ref.path, d[ref.path])) throw err('permission-denied'); return snapDoc(ref.path, d[ref.path]); }
export async function getDocs(ref) {
  const d = load(); const keys = colDocs(d, ref);
  if (!keys.every(k => canRead(d, k, d[k]))) throw err('permission-denied');
  return { docs: keys.map(k => snapDoc(k, d[k])) };
}
export async function setDoc(ref, data) {
  const d = load(); const next = inn(data, Date.now());
  if (!canWrite(d, ref.path, d[ref.path] ? 'update' : 'create', next)) throw err('permission-denied');
  d[ref.path] = next; save(d); setTimeout(emit, 5);
}
export async function updateDoc(ref, data) {
  const d = load(); if (!d[ref.path]) throw err('not-found');
  const next = { ...d[ref.path], ...inn(data, Date.now()) };
  if (!canWrite(d, ref.path, 'update', next)) throw err('permission-denied');
  d[ref.path] = next; save(d); setTimeout(emit, 5);
}
export async function deleteDoc(ref) {
  const d = load(); if (!canWrite(d, ref.path, 'delete', null)) throw err('permission-denied');
  delete d[ref.path]; save(d); setTimeout(emit, 5);
}
export function onSnapshot(ref, ok, ng) { const s = { ref, ok, ng }; subs.push(s); setTimeout(() => { try { fire(s); } catch (e) { ng && ng(e); } }, 10); return () => {}; }
