// Firestore と Cloud Storage の決まり（firestore.rules、storage.rules）の試験。
// 本物の Firebase にはつながず、グーグルが配っている試験用の Firebase（エミュレーター）で動かす。
// 動かし方：cd tests/rules && npm install && npm test   （Java が要る）
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp, Timestamp, collection, getDocs, query, where } from 'firebase/firestore';
import { ref, uploadBytes, deleteObject, getBytes } from 'firebase/storage';

const DAY = 86400000;
let env;
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-familetter',
    firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 },
    storage: { rules: readFileSync(new URL('../../storage.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 9199 },
  });
});
after(async () => { await env.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); await env.clearStorage(); });

const user = (uid, extra = {}) => env.authenticatedContext(uid, { email_verified: true, ...extra });
const fs = uid => user(uid).firestore();
const admin = () => user('kanri', { admin: true }).firestore();
// サーバー（Cloud Functions）が書く物は、決まりを通さずに書く。
const server = fn => env.withSecurityRulesDisabled(ctx => fn(ctx.firestore(), ctx.storage()));

async function makeVerified(uid, page = {}) {
  await server(async db => {
    await setDoc(doc(db, 'verified', uid), { at: Date.now() });
    await setDoc(doc(db, 'pages', uid), { name: '夏目幸明', birthYear: 1972, title: '夏目幸明（1972年生まれ）', maiden: '', listed: true, hidden: false, status: 'alive', ...page });
  });
}

test('本人確認の印は、本人が読めて、だれも書けない', async () => {
  await makeVerified('natsume');
  await assertSucceeds(getDoc(doc(fs('natsume'), 'verified', 'natsume')));
  await assertFails(getDoc(doc(fs('tanin'), 'verified', 'natsume')));
  await assertFails(setDoc(doc(fs('tanin'), 'verified', 'tanin'), { at: 1 }));
  await assertFails(setDoc(doc(fs('natsume'), 'verified', 'natsume'), { at: 2 }));
  await assertFails(setDoc(doc(fs('tanin'), 'honninResults', 'tanin'), { birthdate: '1972-03-04' }));
  await assertFails(getDoc(doc(fs('tanin'), 'honninResults', 'natsume')));
  await assertFails(getDoc(doc(fs('natsume'), 'identities', 'x')));
  await assertFails(setDoc(doc(fs('tanin'), 'honninDue', 'tanin'), { paidAt: 1 }));
});

test('ページは、利用者の画面からは作れない（本人確認をした時のサーバーだけが作る）', async () => {
  await assertFails(setDoc(doc(fs('nise'), 'pages', 'nise'), { name: '夏目幸明', birthYear: 1972, listed: true }));
});

test('本人確認をしてへん人のページは、ほかの人に見えない', async () => {
  await server(db => setDoc(doc(db, 'pages', 'nise'), { name: '夏目幸明', birthYear: 1972, listed: true, status: 'alive' }));
  await assertFails(getDoc(doc(fs('tanin'), 'pages', 'nise')));
  await assertSucceeds(getDoc(doc(fs('nise'), 'pages', 'nise')));
});

test('本人確認をした人のページは、本人が「検索に出す」にした時だけ、ほかの人に見える', async () => {
  await makeVerified('natsume', { listed: false });
  await assertFails(getDoc(doc(fs('tanin'), 'pages', 'natsume')));
  await assertSucceeds(updateDoc(doc(fs('natsume'), 'pages', 'natsume'), { listed: true }));
  await assertSucceeds(getDoc(doc(fs('tanin'), 'pages', 'natsume')));
  // 検索：公開しているページだけを探す問い合わせは通る。
  await assertSucceeds(getDocs(query(collection(fs('tanin'), 'pages'), where('listed', '==', true), where('hidden', '==', false), where('name', '==', '夏目幸明'))));
  // 公開していないページまで探す問い合わせは通らない。
  await assertFails(getDocs(query(collection(fs('tanin'), 'pages'), where('name', '==', '夏目幸明'))));
  // ログインしていない人には見えない。
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'pages', 'natsume')));
});

test('本人が変えられるのは「検索に出す」と旧姓だけ。名前と生まれた年は変えられない', async () => {
  await makeVerified('natsume');
  await assertSucceeds(updateDoc(doc(fs('natsume'), 'pages', 'natsume'), { maiden: '佐藤' }));
  await assertFails(updateDoc(doc(fs('natsume'), 'pages', 'natsume'), { name: '別人' }));
  await assertFails(updateDoc(doc(fs('natsume'), 'pages', 'natsume'), { birthYear: 1990 }));
  await assertFails(updateDoc(doc(fs('natsume'), 'pages', 'natsume'), { listed: false, hidden: true }));
  await assertFails(updateDoc(doc(fs('tanin'), 'pages', 'natsume'), { listed: false }));
});

test('ページに写真や手紙を入れられるのは、本人だけ', async () => {
  await makeVerified('natsume');
  await assertSucceeds(setDoc(doc(fs('natsume'), 'pages/natsume/items', 'a1'), { kind: 'letter', text: '子孫へ', createdAt: serverTimestamp(), hidden: false }));
  await assertFails(setDoc(doc(fs('tanin'), 'pages/natsume/items', 'a2'), { kind: 'letter', text: 'なりすまし', createdAt: serverTimestamp(), hidden: false }));
  // 入れた時刻をごまかせない（100年保管に移る日をずらせない）。
  await assertFails(setDoc(doc(fs('natsume'), 'pages/natsume/items', 'a3'), { kind: 'letter', text: 'x', createdAt: Timestamp.fromMillis(Date.now() + 365 * DAY) }));
  // 運営の人だけが書く印（archived、hidden）は、本人も書けない。
  await assertFails(setDoc(doc(fs('natsume'), 'pages/natsume/items', 'a4'), { kind: 'letter', text: 'x', createdAt: serverTimestamp(), hidden: true }));
  // 写真の場所は、決まった名前だけ。
  await assertSucceeds(setDoc(doc(fs('natsume'), 'pages/natsume/items', 'p1'), { kind: 'photo', path: 'pages/natsume/items/p1.jpg', text: '母', createdAt: serverTimestamp(), hidden: false }));
  await assertFails(setDoc(doc(fs('natsume'), 'pages/natsume/items', 'p2'), { kind: 'photo', path: 'pages/tanin/items/x.jpg', createdAt: serverTimestamp(), hidden: false }));
  // 書きかえはできない。
  await assertFails(updateDoc(doc(fs('natsume'), 'pages/natsume/items', 'a1'), { text: '書きかえ' }));
});

test('入れた物は、30日のあいだは本人が消せて、30日を過ぎたら消せない', async () => {
  await makeVerified('natsume');
  await assertSucceeds(setDoc(doc(fs('natsume'), 'pages/natsume/items', 'new'), { kind: 'letter', text: 'x', createdAt: serverTimestamp(), hidden: false }));
  await server(db => setDoc(doc(db, 'pages/natsume/items', 'old'), { kind: 'letter', text: 'y', createdAt: Timestamp.fromMillis(Date.now() - 31 * DAY), hidden: false }));
  await server(db => setDoc(doc(db, 'pages/natsume/items', 'arc'), { kind: 'letter', text: 'z', createdAt: Timestamp.fromMillis(Date.now() - 1 * DAY), archived: true }));
  await assertFails(deleteDoc(doc(fs('tanin'), 'pages/natsume/items', 'new')));
  await assertSucceeds(deleteDoc(doc(fs('natsume'), 'pages/natsume/items', 'new')));
  await assertFails(deleteDoc(doc(fs('natsume'), 'pages/natsume/items', 'old')));
  await assertFails(deleteDoc(doc(fs('natsume'), 'pages/natsume/items', 'arc')));
});

test('本人確認がまだの人の物は、100年保管に移らないので、30日を過ぎても本人が消せる', async () => {
  await server(db => setDoc(doc(db, 'pages/mada/items', 'old'), { kind: 'letter', text: 'y', createdAt: Timestamp.fromMillis(Date.now() - 31 * DAY), hidden: false }));
  await assertSucceeds(deleteDoc(doc(fs('mada'), 'pages/mada/items', 'old')));
});

test('申し立てで止めた写真と手紙は、ほかの人に見えない。本人には見える', async () => {
  await makeVerified('natsume');
  await server(db => setDoc(doc(db, 'pages/natsume/items', 'h'), { kind: 'letter', text: 'x', createdAt: Timestamp.now(), hidden: true }));
  await server(db => setDoc(doc(db, 'pages/natsume/items', 'v'), { kind: 'letter', text: 'x', createdAt: Timestamp.now(), hidden: false }));
  await assertFails(getDoc(doc(fs('tanin'), 'pages/natsume/items', 'h')));
  await assertSucceeds(getDoc(doc(fs('tanin'), 'pages/natsume/items', 'v')));
  await assertSucceeds(getDoc(doc(fs('natsume'), 'pages/natsume/items', 'h')));
  await assertSucceeds(getDocs(query(collection(fs('tanin'), 'pages/natsume/items'), where('hidden', '==', false))));
  await assertFails(getDocs(collection(fs('tanin'), 'pages/natsume/items')));
});

test('なりすましの申し立て：ログインした人が出せて、出した人と運営の人だけが読める', async () => {
  await makeVerified('natsume');
  const r = { reporter: 'tanin', pageUid: 'natsume', itemId: 'p1', reason: '私の母の写真です', createdAt: serverTimestamp() };
  await assertSucceeds(setDoc(doc(fs('tanin'), 'reports', 'r1'), r));
  await assertFails(setDoc(doc(fs('tanin'), 'reports', 'r2'), { ...r, reporter: 'natsume' }));
  await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'reports', 'r3'), r));
  await assertSucceeds(getDoc(doc(fs('tanin'), 'reports', 'r1')));
  await assertFails(getDoc(doc(fs('natsume'), 'reports', 'r1')));
  await assertSucceeds(getDoc(doc(admin(), 'reports', 'r1')));
  // 出した人は取り消せる。
  await assertSucceeds(deleteDoc(doc(fs('tanin'), 'reports', 'r1')));
});

test('運営の人は、申し立てを受けた物を、その場で画面に出さないようにできる', async () => {
  await makeVerified('natsume');
  await server(db => setDoc(doc(db, 'pages/natsume/items', 'p1'), { kind: 'letter', text: 'x', createdAt: Timestamp.now(), hidden: false }));
  await assertSucceeds(updateDoc(doc(admin(), 'pages/natsume/items', 'p1'), { hidden: true, hiddenAt: Date.now() }));
  await assertFails(updateDoc(doc(admin(), 'pages/natsume/items', 'p1'), { text: '書きかえ' }));
  await assertFails(updateDoc(doc(fs('natsume'), 'pages/natsume/items', 'p1'), { hidden: false }));
  await assertSucceeds(updateDoc(doc(admin(), 'pages', 'natsume'), { hidden: true, hiddenAt: Date.now() }));
  await assertFails(getDoc(doc(fs('tanin'), 'pages', 'natsume')));
});

test('亡くなった届け出：本人確認をした人だけが出せて、本人は消して「生きています」と答えられる', async () => {
  await makeVerified('natsume');
  await makeVerified('itoko', { name: '夏目花子', birthYear: 1975 });
  const d = { reporter: 'itoko', relation: 'いとこ', createdAt: serverTimestamp() };
  await assertFails(setDoc(doc(fs('mada'), 'deathReports', 'natsume'), { ...d, reporter: 'mada' }));
  await assertFails(setDoc(doc(fs('natsume'), 'deathReports', 'natsume'), { ...d, reporter: 'natsume' }));
  await assertSucceeds(setDoc(doc(fs('itoko'), 'deathReports', 'natsume'), d));
  await assertSucceeds(getDoc(doc(fs('natsume'), 'deathReports', 'natsume')));
  await assertSucceeds(deleteDoc(doc(fs('natsume'), 'deathReports', 'natsume')));
});

test('亡くなった人のページには、だれも写真も手紙も足せない。届け出も消せない', async () => {
  await makeVerified('natsume', { status: 'deceased' });
  await server(db => setDoc(doc(db, 'deathReports', 'natsume'), { reporter: 'itoko', relation: 'いとこ', createdAt: Timestamp.now() }));
  await assertFails(setDoc(doc(fs('natsume'), 'pages/natsume/items', 'x'), { kind: 'letter', text: 'x', createdAt: serverTimestamp(), hidden: false }));
  await assertFails(updateDoc(doc(fs('natsume'), 'pages', 'natsume'), { listed: false }));
  await assertFails(deleteDoc(doc(fs('natsume'), 'deathReports', 'natsume')));
});

test('いままでの会員の記録（users/{uid}）は、前と同じく本人だけが読み書きできる', async () => {
  await assertSucceeds(setDoc(doc(fs('natsume'), 'users/natsume/honnin', 'request'), { sei: '夏目', mei: '幸明', maiden: '' }));
  await assertFails(getDoc(doc(fs('tanin'), 'users/natsume/honnin', 'request')));
});

test('ページの写真：置けるのは本人だけ。ほかの人は、公開しているページの写真だけ見られる', async () => {
  await makeVerified('natsume', { listed: false });
  await server(db => setDoc(doc(db, 'pages/natsume/items', 'p1'), { kind: 'photo', path: 'pages/natsume/items/p1.jpg', createdAt: Timestamp.now(), hidden: false }));
  const mine = ref(user('natsume').storage(), 'pages/natsume/items/p1.jpg');
  await assertSucceeds(uploadBytes(mine, JPEG, { contentType: 'image/jpeg' }));
  await assertFails(uploadBytes(ref(user('tanin').storage(), 'pages/natsume/items/p2.jpg'), JPEG, { contentType: 'image/jpeg' }));
  await assertFails(uploadBytes(ref(user('natsume').storage(), 'pages/natsume/items/p3.png'), JPEG, { contentType: 'image/png' }));
  const theirs = ref(user('tanin').storage(), 'pages/natsume/items/p1.jpg');
  await assertFails(getBytes(theirs));
  await server(db => updateDoc(doc(db, 'pages', 'natsume'), { listed: true }));
  await assertSucceeds(getBytes(theirs));
  await server(db => updateDoc(doc(db, 'pages/natsume/items', 'p1'), { hidden: true }));
  await assertFails(getBytes(theirs));
  // 置いてすぐは、本人が消せる。ほかの人は消せない。
  await assertFails(deleteObject(theirs));
  await assertSucceeds(deleteObject(mine));
});

// ---- 5つの機能をまとめた時に足した試験（年表のあだ名、親戚の家系図とつながる機能、自分史の録音）----
test('年表のあだ名：本人確認をした人だけが、本人確認をした人のあだ名を読める。v に本当と違う値は書けない', async () => {
  await makeVerified('natsume');
  const path = ['classmates', 'kou1988', 'members'];
  await assertFails(setDoc(doc(fs('mikakunin'), ...path, 'mikakunin'), { nick: 'うそ', v: true, at: 1 }));
  await assertSucceeds(setDoc(doc(fs('mikakunin'), ...path, 'mikakunin'), { nick: 'みかくにん', v: false, at: 1 }));
  await assertSucceeds(setDoc(doc(fs('natsume'), ...path, 'natsume'), { nick: 'なっちゃん', v: true, at: 1 }));
  await assertSucceeds(getDoc(doc(fs('natsume'), ...path, 'natsume')));
  await assertFails(getDoc(doc(fs('mikakunin'), ...path, 'natsume')));
  await assertFails(getDoc(doc(fs('natsume'), ...path, 'mikakunin')));
});

test('親戚の家系図とつながる申しこみ：2人とも本人確認が済んでいる時だけ出せる', async () => {
  await makeVerified('natsume');
  const req = to => ({ from: 'natsume', to, users: ['natsume', to], status: 'asked', kind: 'family', pairs: [] });
  await assertFails(setDoc(doc(fs('natsume'), 'links', 'l1'), req('mikakunin')));
  await makeVerified('itoko');
  await assertSucceeds(setDoc(doc(fs('natsume'), 'links', 'l2'), req('itoko')));
  await assertFails(setDoc(doc(fs('mikakunin'), 'links', 'l3'), { ...req('natsume'), from: 'mikakunin', users: ['mikakunin', 'natsume'] }));
});

test('自分史の録音は、本人だけが置けて読める', async () => {
  const st = uid => user(uid).storage();
  await assertSucceeds(uploadBytes(ref(st('natsume'), 'users/natsume/jibunshi/a.webm'), new Uint8Array([1, 2, 3]), { contentType: 'audio/webm' }));
  await assertFails(uploadBytes(ref(st('tanin'), 'users/natsume/jibunshi/b.webm'), new Uint8Array([1]), { contentType: 'audio/webm' }));
  await assertFails(getBytes(ref(st('tanin'), 'users/natsume/jibunshi/a.webm')));
});

// ---- 本物の支払い（PAY.JP）----
test('支払い：試しの支払いの間は、本人が支払いの記録を書ける。PAY.JP の記録は、だれも書けない', async () => {
  await assertSucceeds(setDoc(doc(fs('me'), 'users/me/meta/plan'), { pays: [] }));
  await assertSucceeds(setDoc(doc(fs('me'), 'users/me/meta/app'), { self: {} }));
  await assertFails(setDoc(doc(fs('me'), 'users/me/meta/payjp'), { customer: 'fl_me' }));
  await server(async (db) => { await setDoc(doc(db, 'config/payment'), { mode: 'test' }); });
  await assertSucceeds(setDoc(doc(fs('me'), 'users/me/meta/plan'), { pays: [] }));
});

test('支払い：本物の支払い（mode が payjp）にしたら、本人も支払いの記録を書けない。読むことはできる', async () => {
  await server(async (db) => {
    await setDoc(doc(db, 'config/payment'), { mode: 'payjp', publicKey: 'pk_test_x' });
    await setDoc(doc(db, 'users/me/meta/plan'), { pays: [{ id: 'ch_1', item: 'monthly', yen: 380, at: 1 }] });
    await setDoc(doc(db, 'users/me/meta/payjp'), { customer: 'fl_me' });
  });
  await assertFails(setDoc(doc(fs('me'), 'users/me/meta/plan'), { pays: [] }));
  await assertFails(deleteDoc(doc(fs('me'), 'users/me/meta/plan')));
  await assertSucceeds(getDoc(doc(fs('me'), 'users/me/meta/plan')));
  await assertSucceeds(getDoc(doc(fs('me'), 'users/me/meta/payjp')));
  await assertFails(getDoc(doc(fs('tanin'), 'users/me/meta/plan')));
  // ほかの記録（家系図など）は、今までどおり書ける
  await assertSucceeds(setDoc(doc(fs('me'), 'users/me/people/p1'), { name: '夏目' }));
  await assertSucceeds(setDoc(doc(fs('me'), 'users/me/meta/app'), { self: {} }));
  // 支払いの設定は、だれでも読めるが、だれも書けない
  await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'config/payment')));
  await assertFails(setDoc(doc(fs('me'), 'config/payment'), { mode: 'test' }));
});
