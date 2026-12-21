// ログインしている人の年表を、Firebase（Firestore）に保存する部品。ログインしていない人には、何もしない。
// 保存する場所：users/{uid}/meta/nenpyo（本人だけが読み書きできる）。
// 同じ学校の同じ学年の人のあだ名：classmates/{学校と学年から作った印}/members/{uid}。
//   あだ名を見られるのは、本人確認をした人（verified/{uid} の文書がある人）だけ。見えるあだ名も、本人確認をした人のあだ名だけ（v が true）。
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc, deleteDoc, collection, query, where, getDocs } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const N = window.FL_NENPYO;
const LOGIN = '../#login';

const app = initializeApp({ apiKey: 'AIzaSyCN8Yuz3pdbYKhLQPv8cw31hHcpcwNaSEo', authDomain: 'gosenzosama-sns.firebaseapp.com', projectId: 'gosenzosama-sns', storageBucket: 'gosenzosama-sns.firebasestorage.app', messagingSenderId: '437212787290', appId: '1:437212787290:web:593e1d6fb188440079de63' });
const auth = getAuth(app);
const db = getFirestore(app);

let user = null;
let verified = false;
let mateIds = [];   // この人が、あだ名を書きこんだ classmates の印の一覧
let timer = 0;

function noteOut() {
  N.note('入力した内容は、このブラウザの中に保存されます。<a href="' + LOGIN + '" onclick="try{localStorage.setItem(\'fl-next\',JSON.stringify({p:location.pathname+\'#nenpyo\',at:Date.now()}))}catch(e){}">ログイン</a>すると、Familetter にも保存され、ほかのスマホやパソコンでも続きを入力できます。');
}
function noteIn() {
  N.note('ログインしています。入力した内容は、Familetter に保存されます。' + (verified ? '' : '本人確認をすると、同じ学年の人のあだ名が見えます。'));
}

// 学校の行の印から、classmates の文書の名前を作る。学校の名前がそのまま見えないように、SHA-256 にする。
async function hashId(key) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('familetter-nenpyo|' + key));
  return Array.from(new Uint8Array(buf)).slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}

// 画面の年表を、ほかの機能（AIと一緒に自分史を作る機能など）が読みやすい形に直す。
function toDoc(s) {
  const birth = s.y ? s.y + (s.m ? '-' + String(s.m).padStart(2, '0') + (s.d ? '-' + String(s.d).padStart(2, '0') : '') : '') : '';
  const schools = [];
  N.periods.forEach(p => {
    const sp = s.y ? N.span(p.id) : { from: 0, to: 0 };
    (s.schools[p.id] || []).forEach(r => {
      if (!r.name || !r.name.trim()) return;
      schools.push({ kind: p.title, name: r.name.trim(), place: (r.place || '').trim(), from: sp.from, to: sp.to, code: r.code || '', nick: (r.nick || '').trim() });
    });
  });
  return { birth, schools, realName: (s.name || '').trim(), find: !!s.find, updatedAt: s.updatedAt || Date.now(), mateIds };
}
function fromDoc(d) {
  const [y, m, dd] = (d.birth || '').split('-');
  const s = { y: y || '', m: m ? String(+m) : '', d: dd ? String(+dd) : '', name: d.realName || '', find: !!d.find, schools: {}, updatedAt: d.updatedAt || 0 };
  (d.schools || []).forEach(r => {
    const id = N.kindId(r.kind);
    if (!id) return;
    (s.schools[id] = s.schools[id] || []).push({ name: r.name || '', place: r.place || '', nick: r.nick || '', code: r.code || '' });
  });
  return s;
}

// 学校の行ごとの印と、あだ名
async function rowsWithKeys(s) {
  const out = [];
  if (!/^\d{4}$/.test(s.y)) return out;
  for (const p of N.periods) {
    for (const r of (s.schools[p.id] || [])) {
      if (!r.name || !r.name.trim()) continue;
      const key = N.keyOf(p.id, r);
      out.push({ key, id: await hashId(key), nick: (r.nick || '').trim() });
    }
  }
  return out;
}

// あだ名を、classmates に書く。消した学校や、消したあだ名は、classmates からも消す。
async function syncMates(s) {
  const rows = await rowsWithKeys(s);
  const want = rows.filter(r => r.nick);
  const keep = new Set(want.map(r => r.id));
  for (const id of mateIds) {
    if (!keep.has(id)) await deleteDoc(doc(db, 'classmates/' + id + '/members/' + user.uid)).catch(() => {});
  }
  for (const r of want) {
    await setDoc(doc(db, 'classmates/' + r.id + '/members/' + user.uid), { nick: r.nick.slice(0, 40), v: verified, at: Date.now() });
  }
  mateIds = Array.from(keep);
}

// 同じ学年の人のあだ名を読む。本人確認をしていない人は、読まない（決まりで読めない）。
async function loadMates(s) {
  if (!verified) { N.setMates({}); return; }
  const rows = await rowsWithKeys(s);
  const m = {};
  for (const r of rows) {
    try {
      const snap = await getDocs(query(collection(db, 'classmates/' + r.id + '/members'), where('v', '==', true)));
      const list = snap.docs.filter(d => d.id !== user.uid).map(d => d.data().nick).filter(Boolean);
      if (list.length) m[r.key] = list;
    } catch (e) { console.warn('classmates', e && e.code); }
  }
  N.setMates(m);
}

async function push() {
  if (!user) return;
  const s = N.get();
  try {
    await syncMates(s);
    await setDoc(doc(db, 'users/' + user.uid + '/meta/nenpyo'), toDoc(s));
    N.status('保存しました');
    loadMates(s);
  } catch (e) {
    console.warn('nenpyo save', e && e.code);
    N.status('Familetter に保存できませんでした。このブラウザの中には保存してあります。通信のよい所で、もう一度入力してください。', true);
  }
}

N.onSave(() => {
  if (!user) return;
  clearTimeout(timer);
  timer = setTimeout(push, 800);
});

// 上の「ログイン」のボタン。ログインしている人には、「家系図を開く」にして、ログインしたあとの画面（../#app）へ行けるようにする
function headBtn(signedIn) {
  const a = document.querySelector('.head-btns .btn-line');
  if (!a) return;
  if (!a.dataset.href) a.dataset.href = a.getAttribute('href');
  a.textContent = signedIn ? '家系図を開く' : 'ログイン';
  a.setAttribute('href', signedIn ? '../#app' : a.dataset.href);
}

onAuthStateChanged(auth, async u => {
  user = u && u.emailVerified ? u : null;
  headBtn(!!user);
  if (!user) { verified = false; noteOut(); N.setMates({}); return; }
  try {
    verified = (await getDoc(doc(db, 'verified/' + user.uid))).exists();
  } catch (e) { verified = false; }
  noteIn();
  try {
    const snap = await getDoc(doc(db, 'users/' + user.uid + '/meta/nenpyo'));
    const local = N.get();
    // このブラウザの年表が、別の人（前にこのブラウザでログインしていた人）の物なら、使わない
    const mine = !local.owner || local.owner === user.uid;
    const d = snap.exists() ? snap.data() : null;
    mateIds = d && Array.isArray(d.mateIds) ? d.mateIds : [];
    if (d && (!mine || !local.y || (d.updatedAt || 0) > (local.updatedAt || 0))) {
      N.replace(Object.assign(fromDoc(d), { owner: user.uid }));
      await syncMates(N.get());
      await loadMates(N.get());
      return;
    }
    if (!mine) N.replace({ owner: user.uid });
    N.claim(user.uid);
    if (N.get().y) await push();
  } catch (e) {
    console.warn('nenpyo load', e && e.code);
    N.status('Familetter に保存した年表を読めませんでした。このブラウザの中の年表を出しています。', true);
  }
});
window.FL_NENPYO_CLOUD = { get user() { return user; }, get verified() { return verified; } };
