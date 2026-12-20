// 試験用のにせもの（Firebase の auth の代わり）。ログインしている人は localStorage の __hn_user に置く。
const cur = () => { try { return JSON.parse(localStorage.getItem('__hn_user')); } catch (e) { return null; } };
const authObj = {};
export function getAuth() { const u = cur(); authObj.currentUser = u ? { uid: u.uid, email: u.email, emailVerified: true } : null; return authObj; }
export function onAuthStateChanged(auth, cb) { setTimeout(() => cb(auth.currentUser), 20); return () => {}; }
