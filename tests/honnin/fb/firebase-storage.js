// 試験用のにせもの（Cloud Storage の代わり）。storage.rules と同じく、pages/{uid}/items/ には本人だけが置ける。
const LS = '__hn_st';
const load = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } };
const save = d => localStorage.setItem(LS, JSON.stringify(d));
const err = code => Object.assign(new Error(code), { code });
const BASE = 'https://firebasestorage.googleapis.com/v0/b/gosenzosama-sns.firebasestorage.app/o/';
const me = () => { try { return JSON.parse(localStorage.getItem('__hn_user')).uid; } catch (e) { return null; } };
export function getStorage() { return {}; }
export function ref(st, p) { return { path: p }; }
export async function uploadBytes(r, blob, meta) {
  const m = r.path.match(/^pages\/([^/]+)\/items\/[A-Za-z0-9_-]{1,64}\.jpg$/);
  if (!m || m[1] !== me() || !meta || meta.contentType !== 'image/jpeg' || blob.size >= 2 * 1024 * 1024) throw err('storage/unauthorized');
  const d = load(); d[r.path] = { size: blob.size, at: Date.now() }; save(d);
  window.__uploads = (window.__uploads || []).concat([r.path]);
  return { ref: r };
}
export async function getDownloadURL(r) { if (!load()[r.path]) throw err('storage/object-not-found'); return BASE + encodeURIComponent(r.path) + '?alt=media'; }
export async function deleteObject(r) {
  const m = r.path.match(/^pages\/([^/]+)\//); if (!m || m[1] !== me()) throw err('storage/unauthorized');
  const d = load(); delete d[r.path]; save(d);
}
