// 試験用のにせもの（Cloud Storage の代わり）。本番の決まりと同じく、自分の uid の photos の下に、2メガバイトまでの JPEG だけ置ける。
// shared/{uid}/media の下には、2メガバイトまでの JPEG と、100メガバイトまでの動画（MP4、MOV、WebM）を置ける。
// videos の下には、150メガバイトまでの動画（mp4 か webm）だけ置ける。
const LS = '__fake_st';
const load = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } };
const save = d => localStorage.setItem(LS, JSON.stringify(d));
const err = code => Object.assign(new Error(code), { code });
const BASE = 'https://firebasestorage.googleapis.com/v0/b/gosenzosama-sns.firebasestorage.app/o/';
function curUid() { const a = JSON.parse(localStorage.getItem('__fake_auth') || '{}'); const cur = a.current && a.users[a.current]; return cur ? cur.uid : null; }
function pathOf(p) { if (p.startsWith(BASE)) return decodeURIComponent(p.slice(BASE.length).split('?')[0]); if (/^https?:/.test(p)) throw err('storage/invalid-url'); return p; }
function check(path) { const m = path.match(/^users\/([^/]+)\/(?:photos|videos)\/[^/]+$/) || path.match(/^shared\/([^/]+)\/media\/[^/]+$/); if (!m || m[1] !== curUid()) throw err('storage/unauthorized'); }
const VIDEO = ['video/mp4', 'video/quicktime', 'video/webm'];
function okType(path, meta, blob) { if (!meta) return false; if (meta.contentType === 'image/jpeg') return /\/(photos|media)\//.test(path) && blob.size < 2 * 1024 * 1024; if (/\/videos\//.test(path)) return /^video\/(mp4|webm)$/.test(meta.contentType) && blob.size < 150 * 1024 * 1024; return path.startsWith('shared/') && VIDEO.includes(meta.contentType) && blob.size < 100 * 1024 * 1024; }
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
// 動画の保存。進み具合を4回に分けて知らせる。window.__upFail があれば、そのエラーで失敗する。window.__upSlow があれば、ゆっくり進む（やめる試験のため）
export function uploadBytesResumable(r, blob, meta) {
  let cancelled = false, fail = null, ok = null, prog = null;
  const task = {
    cancel() { cancelled = true; return true; },
    on(ev, p, f, o) { prog = p; fail = f; ok = o; run(); return () => {}; }
  };
  async function run() {
    try {
      check(r.path);
      if (!/\/videos\//.test(r.path) || !meta || !/^video\/(mp4|webm)$/.test(meta.contentType) || blob.size >= 150 * 1024 * 1024) throw err('storage/unauthorized');
      if (window.__upFail) throw err(window.__upFail);
      for (let i = 1; i <= 4; i++) {
        await new Promise(res => setTimeout(res, window.__upSlow ? 400 : 20));
        if (cancelled) throw err('storage/canceled');
        prog && prog({ bytesTransferred: Math.round(blob.size * i / 4), totalBytes: blob.size });
      }
      const d = load(); d[r.path] = { size: blob.size, type: meta.contentType }; save(d);
      window.__uploads = (window.__uploads || []).concat([{ path: r.path, size: blob.size, type: meta.contentType }]);
      ok && ok();
    } catch (e) { fail && fail(e); }
  }
  return task;
}
