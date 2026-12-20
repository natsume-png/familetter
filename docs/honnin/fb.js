// 本人確認の画面と、自分のページの画面が使う Firebase の部品。設定は docs/index.html と同じ。
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, collection, query, where, getDocs, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { getStorage, ref, uploadBytes, getDownloadURL, deleteObject } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-functions.js";

export const app = initializeApp({ apiKey: "AIzaSyCN8Yuz3pdbYKhLQPv8cw31hHcpcwNaSEo", authDomain: "gosenzosama-sns.firebaseapp.com", projectId: "gosenzosama-sns", storageBucket: "gosenzosama-sns.firebasestorage.app", messagingSenderId: "437212787290", appId: "1:437212787290:web:593e1d6fb188440079de63" });
export const auth = getAuth(app);
export const db = getFirestore(app);
export const st = getStorage(app);
export const fns = getFunctions(app, 'asia-northeast1');
export { doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, collection, query, where, getDocs, serverTimestamp, ref, uploadBytes, getDownloadURL, deleteObject, httpsCallable };

// ログインしている人を1回だけ受け取る。ログインしていなければ null。
export function whenUser() {
  return new Promise(res => { const off = onAuthStateChanged(auth, u => { res(u && u.emailVerified ? u : null); try { off && off(); } catch (e) {} }); });
}

// 文書を読む。読めない時（無い、または決まりで読めない）は null。
export async function read(path) {
  try { const s = await getDoc(doc(db, path)); return s.exists() ? s.data() : null; } catch (e) { return null; }
}

// お金を払った時刻（ミリ秒）。サーバーが書く honninDue/{uid} を先に見て、無ければ料金の画面が書く users/{uid}/meta/plan を見る。
export async function paidAtOf(uid) {
  const due = await read(`honninDue/${uid}`);
  if (due && due.paidAt) return due.paidAt;
  const plan = await read(`users/${uid}/meta/plan`);
  return plan && plan.firstPaidAt ? plan.firstPaidAt : null;
}

export const $ = (s, r = document) => r.querySelector(s);
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 画面の下に出す知らせ。button を渡すと、知らせの右端にボタン（「取り消す」など）を出す。
let toastTimer = null;
export function toast(text, button) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(text)}</span>` + (button ? `<button type="button">${esc(button.label)}</button>` : '');
  t.hidden = false;
  if (button) t.querySelector('button').onclick = () => { t.hidden = true; button.onClick(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, button && button.ms ? button.ms : 5000);
}
