// 試験用のにせもの（Cloud Storage の代わり。自分史の試験用）。storage.rules と同じく、
// 自分の uid の photos の下には2メガバイトまでの JPEG、jibunshi の下には50メガバイトまでの音声か動画だけ置ける。
const LS = '__fake_st';
const load = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } };
const save = d => localStorage.setItem(LS, JSON.stringify(d));
const err = code => Object.assign(new Error(code), { code });
const BASE = 'https://firebasestorage.googleapis.com/v0/b/gosenzosama-sns.firebasestorage.app/o/';
function curUid() { const a = JSON.parse(localStorage.getItem('__fake_auth') || '{}'); const cur = a.current && a.users[a.current]; return cur ? cur.uid : null; }
function pathOf(p) { if (p.startsWith(BASE)) return decodeURIComponent(p.slice(BASE.length).split('?')[0]); return p; }
export function getStorage(app) { return { app }; }
export function ref(st, p) { return { path: pathOf(p) }; }
export async function uploadBytes(r, blob, meta) {
  const m = r.path.match(/^users\/([^/]+)\/(photos|jibunshi)\/[^/]+$/);
  if (!m || m[1] !== curUid()) throw err('storage/unauthorized');
  const t = (meta && meta.contentType) || '';
  if (m[2] === 'photos' && (t !== 'image/jpeg' || blob.size >= 2 * 1024 * 1024)) throw err('storage/unauthorized');
  if (m[2] === 'jibunshi' && (!/^(audio|video)\//.test(t) || blob.size >= 50 * 1024 * 1024)) throw err('storage/unauthorized');
  const d = load(); d[r.path] = { size: blob.size, type: t }; save(d);
  window.__uploads = (window.__uploads || []).concat([{ path: r.path, type: t, size: blob.size }]);
}
export async function getDownloadURL(r) { return BASE + encodeURIComponent(r.path) + '?alt=media'; }
export async function deleteObject(r) { const d = load(); delete d[r.path]; save(d); window.__deleted = (window.__deleted || []).concat([r.path]); }
// インタビュー動画（docs/index.html）が読みこむ部品。自分史の試験では使わないので、すぐ終わる形だけを置く
export function uploadBytesResumable(r, blob, meta) {
  return { cancel() { return true; }, on(ev, p, f, o) { uploadBytes(r, blob, meta).then(() => o && o(), e => f && f(e)); return () => {}; } };
}
