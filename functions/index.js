// Familetter のサーバーの仕組み（Cloud Functions）。本人確認と、なりすましを防ぐ決まりの分。
// まだ Firebase に置いていない（置くには、夏目はんの Firebase の「Blaze プラン」（使った分だけ払う料金プラン）が要る）。

import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { onDocumentCreated, onDocumentDeleted } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineString, defineSecret } from 'firebase-functions/params';
import { createHmac } from 'node:crypto';
import * as H from './lib/honnin.js';
import * as DA from './lib/digital-auth.js';
import { notifyUser, notifyAdmin, copyToArchives } from './lib/hooks.js';
import * as PJ from './lib/payjp.js';
import * as B from './lib/billing.js';

initializeApp();
const db = getFirestore();
const REGION = 'asia-northeast1';

// デジタル庁との契約のあとで決まる値。firebase functions:config ではなく、.env と Secret Manager で渡す。
const ISSUER = defineString('DIGITAL_AUTH_ISSUER', { default: '' });
const CLIENT_ID = defineString('DIGITAL_AUTH_CLIENT_ID', { default: '' });
const SCOPE = defineString('DIGITAL_AUTH_SCOPE', { default: 'openid' });
const REDIRECT_URI = defineString('DIGITAL_AUTH_REDIRECT_URI', { default: '' });
const SITE = defineString('SITE_ORIGIN', { default: 'https://carryletters.com' });
const CLIENT_KEY = defineSecret('DIGITAL_AUTH_CLIENT_KEY');      // private_key_jwt の秘密鍵（PEM）。
const IDENTITY_KEY = defineSecret('IDENTITY_HMAC_KEY');           // 同じ人を見分ける鍵を作る、会社だけが知っている文字列。

// 試験用：エミュレーター（グーグルの試験用の Firebase）で、HONNIN_TEST=1 の時だけ、本人確認が済んだことにできる。
const TEST_MODE = process.env.FUNCTIONS_EMULATOR === 'true' && process.env.HONNIN_TEST === '1';

const hmac = (s) => createHmac('sha256', IDENTITY_KEY.value() || (TEST_MODE ? 'test-only' : '')).update(s).digest('base64url');

function requireUser(req) {
  const a = req.auth;
  if (!a || !a.token.email_verified) throw new HttpsError('unauthenticated', 'ログインしてください。');
  return a.uid;
}

// 本人確認の結果を書きこむ。1つのトランザクション（全部書けるか、何も書かないかのどちらかにする処理）で書く。
export async function applyVerification(uid, rawClaims, { entered, listNow }) {
  const claims = H.pickClaims(rawClaims);
  const keys = [hmac(H.identitySource(claims))];
  if (claims.sub) keys.push(hmac('sub|' + claims.sub));
  return db.runTransaction(async (tx) => {
    const owners = {};
    for (const k of keys) {
      const s = await tx.get(db.doc(`identities/${k}`));
      if (s.exists) owners[k] = s.data().uid;
    }
    const pageRef = db.doc(`pages/${uid}`);
    const pageSnap = await tx.get(pageRef);
    const plan = H.planVerification({ uid, claims, entered, keys, owners, now: Date.now(), existingPage: pageSnap.exists ? pageSnap.data() : null });
    if (!plan.ok) return plan;
    if (listNow) plan.page.listed = true;
    for (const k of keys) tx.set(db.doc(`identities/${k}`), { uid, at: plan.verified.at });
    tx.set(db.doc(`verified/${uid}`), plan.verified);
    tx.set(pageRef, plan.page, { merge: true });
    tx.set(db.doc(`honninResults/${uid}`), plan.result);
    return plan;
  });
}

// 本人確認を始める。デジタル認証アプリの画面のアドレスを返す。
export const honninStart = onCall({ region: REGION, secrets: [CLIENT_KEY, IDENTITY_KEY] }, async (req) => {
  const uid = requireUser(req);
  const purpose = req.data && req.data.purpose === 'pay' ? 'pay' : 'find';
  const reqSnap = await db.doc(`users/${uid}/honnin/request`).get();
  const entered = reqSnap.exists ? reqSnap.data() : {};
  const state = DA.randomToken(), nonce = DA.randomToken(), pkce = DA.newPkce();
  await db.doc(`verifySessions/${state}`).set({ uid, purpose, nonce, verifier: pkce.verifier, entered, createdAt: Date.now() });
  if (TEST_MODE) return { url: `${SITE.value()}/honnin/?test=1&session=${state}&purpose=${purpose}` };
  if (!ISSUER.value() || !CLIENT_ID.value()) throw new HttpsError('failed-precondition', 'not-configured');
  const url = await DA.authorizeUrl({ issuer: ISSUER.value(), clientId: CLIENT_ID.value(), redirectUri: REDIRECT_URI.value(), scope: SCOPE.value() }, { state, nonce, challenge: pkce.challenge });
  return { url };
});

// デジタル認証アプリから戻ってきた時に動く。結果を書きこんで、本人確認の画面へ戻す。
export const honninCallback = onRequest({ region: REGION, secrets: [CLIENT_KEY, IDENTITY_KEY] }, async (req, res) => {
  const back = (purpose, q) => res.redirect(302, `${SITE.value()}/honnin/?purpose=${purpose || 'find'}&${q}`);
  const state = String(req.query.state || '');
  const sref = state && db.doc(`verifySessions/${state}`);
  const s = sref ? await sref.get() : null;
  if (!s || !s.exists) return back('find', 'error=session');
  const sess = s.data();
  await sref.delete();
  if (Date.now() - sess.createdAt > 15 * 60 * 1000) return back(sess.purpose, 'error=expired');
  if (req.query.error) return back(sess.purpose, 'error=cancelled');
  try {
    const claims = await DA.exchange({
      issuer: ISSUER.value(), clientId: CLIENT_ID.value(), redirectUri: REDIRECT_URI.value(), scope: SCOPE.value(),
      clientKeyPem: CLIENT_KEY.value() || undefined, clientSecret: undefined,
    }, { code: String(req.query.code || ''), verifier: sess.verifier, nonce: sess.nonce });
    const plan = await applyVerification(sess.uid, claims, { entered: sess.entered, listNow: sess.purpose === 'find' });
    return back(sess.purpose, plan.ok ? 'done=1' : `error=${plan.code}`);
  } catch (e) {
    console.error('honninCallback', e);
    return back(sess.purpose, 'error=failed');
  }
});

// 試験用：本人確認が済んだことにする。エミュレーターで HONNIN_TEST=1 の時だけ動く。
export const honninTestComplete = onCall({ region: REGION }, async (req) => {
  if (!TEST_MODE) throw new HttpsError('permission-denied', 'test-only');
  const uid = requireUser(req);
  const sref = db.doc(`verifySessions/${req.data.session}`);
  const s = await sref.get();
  if (!s.exists || s.data().uid !== uid) throw new HttpsError('not-found', 'session');
  await sref.delete();
  const plan = await applyVerification(uid, req.data.claims, { entered: s.data().entered, listNow: s.data().purpose === 'find' });
  return plan.ok ? { ok: true } : { ok: false, code: plan.code };
});

// なりすましの申し立てを受けた時。本人確認をした人の申し立ては、その場で画面から消す。
export const onReportCreated = onDocumentCreated({ region: REGION, document: 'reports/{id}' }, async (ev) => {
  const r = ev.data.data();
  const reporterVerified = (await db.doc(`verified/${r.reporter}`).get()).exists;
  const action = H.reportAction({ reporterVerified });
  if (action === 'hide') {
    const target = r.itemId ? db.doc(`pages/${r.pageUid}/items/${r.itemId}`) : db.doc(`pages/${r.pageUid}`);
    if ((await target.get()).exists) await target.update({ hidden: true, hiddenAt: Date.now() });
    await notifyUser(r.pageUid, 'item-hidden', { itemId: r.itemId || null });
  }
  await ev.data.ref.update({ decision: action === 'hide' ? 'hidden-auto' : 'queue', decidedAt: Date.now() });
  await notifyAdmin('report', { id: ev.params.id, action });
});

// 亡くなったという届け出があった時。本人に知らせて、30日待つ。
export const onDeathReportCreated = onDocumentCreated({ region: REGION, document: 'deathReports/{uid}' }, async (ev) => {
  const plan = H.deathPlan({ createdAt: H.toMs(ev.data.data().createdAt) }, Date.now());
  await db.doc(`pages/${ev.params.uid}`).update({ status: 'reported', deathBy: plan.deathBy });
  await notifyUser(ev.params.uid, 'death-reported', { deathBy: plan.deathBy });
});

// 本人が「生きています」と答えた（届け出を消した）時。届け出を取り消す。
export const onDeathReportDeleted = onDocumentDeleted({ region: REGION, document: 'deathReports/{uid}' }, async (ev) => {
  const ref = db.doc(`pages/${ev.params.uid}`);
  const p = await ref.get();
  if (p.exists && p.data().status === 'reported') await ref.update({ status: 'alive', deathBy: FieldValue.delete() });
});

// 毎日、日本の時刻の4時に動く。
// 1. 30日を過ぎた写真と手紙を、100 年保管に移す。
// 2. 返事が無いまま30日たった、亡くなったという届け出のページを閉じる。
// 3. 本人確認の期限が近い人に知らせる。
export const daily = onSchedule({ region: REGION, schedule: '0 4 * * *', timeZone: 'Asia/Tokyo' }, async () => {
  const now = Date.now();
  const cutoff = Timestamp.fromMillis(now - H.LOCK_DAYS * H.DAY);
  const items = await db.collectionGroup('items').where('createdAt', '<=', cutoff).get();
  const verifiedCache = new Map();
  for (const d of items.docs) {
    const it = d.data();
    if (it.archived) continue;
    const uid = d.ref.parent.parent.id;
    if (!verifiedCache.has(uid)) verifiedCache.set(uid, (await db.doc(`verified/${uid}`).get()).exists);
    if (H.itemsToArchive([it], now, verifiedCache.get(uid)).length === 0) continue;
    if (await copyToArchives(uid, d.id, it)) await d.ref.update({ archived: true, archivedAt: now });
  }
  const reports = await db.collection('deathReports').where('createdAt', '<=', Timestamp.fromMillis(now - H.DEATH_WAIT_DAYS * H.DAY)).get();
  for (const r of reports.docs) {
    const ref = db.doc(`pages/${r.id}`);
    const p = await ref.get();
    if (p.exists && p.data().status !== 'deceased') await ref.update({ status: 'deceased', deceasedAt: now });
  }
  const dues = await db.collection('honninDue').get();
  for (const d of dues.docs) {
    const deadline = H.verifyDeadline(d.data().paidAt);
    const left = H.daysUntil(deadline, now);
    if ([7, 3, 1].includes(left) && !(await db.doc(`verified/${d.id}`).get()).exists) await notifyUser(d.id, 'verify-due', { deadline, left });
  }
});

// ---- 本物の支払い（PAY.JP。クレジットカードの支払いを受け付ける会社）----
// 秘密鍵と、Webhook（PAY.JP からの知らせ）を確かめる文字列は、Secret Manager に置く。
//   firebase functions:secrets:set PAYJP_SECRET_KEY        （PAY.JP の管理画面の「API」にある、sk_ で始まる秘密鍵）
//   firebase functions:secrets:set PAYJP_WEBHOOK_TOKEN     （PAY.JP の管理画面の「Webhook」にある、whook_ で始まる文字列）
// 本物の支払いに切りかえるのは、Firestore の config/payment に { mode: 'payjp', publicKey: 'pk_...' } を書いた時。
// mode が 'payjp' でない間は、料金の画面は試しの支払いのまま動き、ここは使われない。
const PAYJP_SECRET = defineSecret('PAYJP_SECRET_KEY');
const PAYJP_WEBHOOK = defineSecret('PAYJP_WEBHOOK_TOKEN');
// 試験用：エミュレーターの時だけ、にせものの PAY.JP に向けられる。
const PAYJP_BASE = process.env.FUNCTIONS_EMULATOR === 'true' && process.env.PAYJP_API_BASE ? process.env.PAYJP_API_BASE : PJ.API_BASE;

const store = {
  read: async (path) => { const s = await db.doc(path).get(); return s.exists ? s.data() : null; },
  update: (path, fn) => db.runTransaction(async (tx) => {
    const ref = db.doc(path);
    const s = await tx.get(ref);
    const next = fn(s.exists ? s.data() : null);
    tx.set(ref, next);
    return next;
  }),
  setIfMissing: (path, data) => db.runTransaction(async (tx) => {
    const ref = db.doc(path);
    if (!(await tx.get(ref)).exists) tx.set(ref, data);
  }),
  merge: (path, data) => db.doc(path).set(data, { merge: true }),
};

async function usageFor(uid) {
  const col = async (c) => (await db.collection(`users/${uid}/${c}`).get()).docs.map((d) => d.data());
  const [people, journal, letters, interviews] = await Promise.all(['people', 'journal', 'letters', 'interviews'].map(col));
  return B.usageOf({ people, journal, letters, interviews });
}

function payApi() {
  const secret = PAYJP_SECRET.value();
  if (!secret) throw new HttpsError('failed-precondition', 'not-configured');
  return PJ.client({ secret, base: PAYJP_BASE });
}

// 失敗した時は、画面に出す文を message に入れて返す
async function billing(fn) {
  try { return await fn(); }
  catch (e) {
    if (e instanceof HttpsError) throw e;
    if (e instanceof B.BillingError) throw new HttpsError('failed-precondition', e.message, { code: e.code });
    if (e instanceof PJ.PayjpError && e.status === 402) throw new HttpsError('aborted', 'カードの会社が、支払いを受け付けませんでした。別のカードを登録するか、カードの会社に問い合わせてください。', { code: e.code });
    console.error('billing', e);
    throw new HttpsError('internal', '支払いの手続きができませんでした。時間をおいて、もう一度ためしてください。');
  }
}
const payOpts = { region: REGION, secrets: [PAYJP_SECRET] };

export const payjpPay = onCall(payOpts, (req) => billing(async () => {
  const uid = requireUser(req);
  const d = req.data || {};
  return B.pay({ api: payApi(), store, uid, email: req.auth.token.email, item: String(d.item || ''), token: d.token ? String(d.token) : null });
}));
export const payjpCard = onCall(payOpts, (req) => billing(async () => B.setCard({ api: payApi(), store, uid: requireUser(req), email: req.auth.token.email, token: String((req.data || {}).token || '') })));
export const payjpStop = onCall(payOpts, (req) => billing(async () => B.stop({ api: payApi(), store, uid: requireUser(req), kind: String((req.data || {}).kind || '') })));
export const payjpResume = onCall(payOpts, (req) => billing(async () => B.resume({ api: payApi(), store, uid: requireUser(req), kind: String((req.data || {}).kind || '') })));
export const payjpRefund = onCall(payOpts, (req) => billing(async () => {
  const uid = requireUser(req);
  return B.refund({ api: payApi(), store, uid, payId: String((req.data || {}).payId || ''), usage: await usageFor(uid) });
}));

// PAY.JP からの知らせ。PAY.JP の管理画面の「Webhook」に、この関数のアドレスを登録する。
export const payjpWebhook = onRequest({ region: REGION, secrets: [PAYJP_SECRET, PAYJP_WEBHOOK] }, async (req, res) => {
  const want = PAYJP_WEBHOOK.value();
  if (req.method !== 'POST' || !want || req.get('X-Payjp-Webhook-Token') !== want) return res.status(401).send('');
  try {
    const out = await B.webhook({ api: payApi(), store, event: req.body });
    if (out.paused) await notifyUser(out.paused, 'pay-failed', {});
    return res.status(200).send('');
  } catch (e) {
    console.error('payjpWebhook', e);
    return res.status(500).send(''); // PAY.JP が3分ごとに3回まで送り直す
  }
});
