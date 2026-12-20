// 試験用のにせもの（Cloud Storage の代わり）。本番の決まりと同じく、自分の uid の photos の下に、2メガバイトまでの JPEG だけ置ける。
// shared/{uid}/media の下には、2メガバイトまでの JPEG と、100メガバイトまでの動画（MP4、MOV、WebM）を置ける。
const LS = '__fake_st';
const load = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } };
const save = d => localStorage.setItem(LS, JSON.stringify(d));
const err = code => Object.assign(new Error(code), { code });
const BASE = 'https://firebasestorage.googleapis.com/v0/b/gosenzosama-sns.firebasestorage.app/o/';
function curUid() { const a = JSON.parse(localStorage.getItem('__fake_auth') || '{}'); const cur = a.current && a.users[a.current]; return cur ? cur.uid : null; }
function pathOf(p) { if (p.startsWith(BASE)) return decodeURIComponent(p.slice(BASE.length).split('?')[0]); if (/^https?:/.test(p)) throw err('storage/invalid-url'); return p; }
function check(path) { const m = path.match(/^users\/([^/]+)\/photos\/[^/]+$/) || path.match(/^shared\/([^/]+)\/media\/[^/]+$/); if (!m || m[1] !== curUid()) throw err('storage/unauthorized'); }
const VIDEO = ['video/mp4', 'video/quicktime', 'video/webm'];
function okType(path, meta, blob) { if (!meta) return false; if (meta.contentType === 'image/jpeg') return blob.size < 2 * 1024 * 1024; return path.startsWith('shared/') && VIDEO.includes(meta.contentType) && blob.size < 100 * 1024 * 1024; }
export function getStorage(app) { return { app }; }
export function ref(st, p) { return { path: pathOf(p) }; }
export async function uploadBytes(r, blob, meta) {
  check(r.path);
  if (!okType(r.path, meta, blob)) throw err('storage/unauthorized');
  const d = load(); if (d[r.path]) throw err('storage/unauthorized');
  d[r.path] = { size: blob.size, type: blob.type }; save(d);
  window.__uploads = (window.__uploads || []).concat([{ path: r.path, size: blob.size, type: blob.type }]);
  return { ref: r };
}
export async function getDownloadURL(r) { check(r.path); if (!load()[r.path]) throw err('storage/object-not-found'); return BASE + encodeURIComponent(r.path) + '?alt=media&token=fake'; }
export async function deleteObject(r) { check(r.path); const d = load(); if (!d[r.path]) throw err('storage/object-not-found'); delete d[r.path]; save(d); window.__deleted = (window.__deleted || []).concat([r.path]); }
