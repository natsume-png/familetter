// 本物の支払い（PAY.JP）の手続き。
// - 利用者の支払いの記録 users/{uid}/meta/plan は、ここ（サーバー）だけが書く。形は docs/plan/plan.js の説明のとおり。
// - PAY.JP の顧客の番号、カードの下4けた、月払いの番号は users/{uid}/meta/payjp に置く（利用者は読めるが、書けない）。
// - 1つの支払いは、PAY.JP の支払いの番号（ch_ で始まる）を、そのまま pays の id にする。同じ番号は2回足さない。
//   だから、ボタンの返事と、PAY.JP からの知らせ（Webhook）の両方が来ても、1回分しか足されない。
// この部品は Firestore にも PAY.JP にも直接さわらない。store と api を外から渡す（試験では、にせものを渡す）。
import { calc, P } from './plan-calc.js';

export const YEN = { monthly: P.monthly, lump: P.lump, addVideo: P.add, addPhoto: P.add, aiMonthly: P.aiMonthly, aiLump: P.aiLump };
export const NAME = {
  monthly: 'Familetter 月払い（動画5分と写真10枚）', lump: 'Familetter 一括払い（動画1,200分と写真2,400枚）',
  addVideo: 'Familetter 動画を1分足す', addPhoto: 'Familetter 写真を15枚足す',
  aiMonthly: 'Familetter AIと一緒に自分史を作る機能（月払い）', aiLump: 'Familetter AIと一緒に自分史を作る機能（一括払い）',
};
// 月払いの2つ。kind は plan.stop の名前と同じ（monthly、ai）
export const SUBS = {
  monthly: { kind: 'monthly', plan: 'fl_monthly_380', amount: P.monthly },
  aiMonthly: { kind: 'ai', plan: 'fl_ai_300', amount: P.aiMonthly },
};
const KIND_ITEM = { monthly: 'monthly', ai: 'aiMonthly' };
const PLAN_ITEM = Object.fromEntries(Object.entries(SUBS).map(([item, s]) => [s.plan, item]));

export const customerId = (uid) => 'fl_' + uid;
export const uidOfCustomer = (c) => (typeof c === 'string' && c.startsWith('fl_') ? c.slice(3) : null);

export class BillingError extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}

// 支払いの記録に、1回分を足す。同じ id がもうあれば、何もしない。
export function recordPay(plan, pay) {
  const p = calc.normalize(plan);
  if (p.pays.some((x) => x.id === pay.id)) return { plan: p, added: false };
  p.pays.push({ id: pay.id, item: pay.item, yen: pay.yen, at: pay.at });
  if (pay.item === 'monthly' && pay.restart) p.stop.monthly = false;
  if (pay.item === 'aiMonthly' && pay.restart) p.stop.ai = false;
  if (pay.item === 'lump') p.stop.monthly = true;
  if (pay.item === 'aiLump') p.stop.ai = true;
  return { plan: calc.normalize(p), added: true };
}

// 3Dセキュア（カード会社のページで、本人がカードの持ち主かを確かめる仕組み）が済んだカードか
export function tdsOk(status) { return status === 'verified' || status === 'attempted'; }

async function ensurePlans(api) {
  for (const s of Object.values(SUBS)) {
    if (!(await api.getPlan(s.plan))) await api.createPlan({ id: s.plan, amount: s.amount, currency: 'jpy', interval: 'month', name: NAME[PLAN_ITEM[s.plan]] });
  }
}

async function saveRecord(store, uid, pay) {
  const out = await store.update(`users/${uid}/meta/plan`, (cur) => recordPay(cur || {}, pay).plan);
  // 本人確認の期限（払った日から30日）を出すために、最初に払った時刻を残す
  await store.setIfMissing(`honninDue/${uid}`, { paidAt: out.firstPaidAt || pay.at });
  return out;
}

// カードを用意する。token（ブラウザで作ったカードの番号の代わりの文字列）があれば、登録する。
async function ensureCard(api, store, uid, email, token) {
  const cid = customerId(uid);
  let cust = await api.getCustomer(cid);
  if (token) {
    const t = await api.getToken(token);
    if (!tdsOk(t.card && t.card.three_d_secure_status)) throw new BillingError('tds', 'カードの本人確認（3Dセキュア）が済んでいません。');
    if (!cust) cust = await api.createCustomer({ id: cid, email: email || undefined, card: token, metadata: { uid } });
    else await api.addCard(cid, token);
    const c = t.card || {};
    await store.merge(`users/${uid}/meta/payjp`, { customer: cid, card: { brand: c.brand || '', last4: c.last4 || '', exp: `${c.exp_month || ''}/${c.exp_year || ''}` } });
    return cid;
  }
  if (!cust || !cust.default_card) throw new BillingError('need-card', 'カードが登録されていません。');
  return cid;
}

// 払う。item は monthly、lump、addVideo、addPhoto、aiMonthly、aiLump のどれか。
export async function pay({ api, store, uid, email, item, token }) {
  if (!YEN[item]) throw new BillingError('bad-item');
  const plan = calc.normalize((await store.read(`users/${uid}/meta/plan`)) || {});
  const t = calc.tally(plan);
  if ((item === 'addVideo' || item === 'addPhoto') && !t.paid) throw new BillingError('need-plan', '動画や写真を足せるのは、月払いか一括払いをしている人です。');
  if (item === 'monthly' && t.active) throw new BillingError('already', '月払いは、もう続いています。');
  if (item === 'aiMonthly' && (t.aiActive || t.aiDone)) throw new BillingError('already', 'AIの機能は、もう使えます。');
  if (item === 'aiLump' && t.aiDone) throw new BillingError('already', 'AIの機能は、もう一括で払ってあります。');
  const cid = await ensureCard(api, store, uid, email, token);
  const meta = (await store.read(`users/${uid}/meta/payjp`)) || {};
  const subs = meta.subs || {};

  let charge, subInfo = null;
  if (SUBS[item]) {
    const s = SUBS[item];
    await ensurePlans(api);
    // 前の月払いが「やめる」を押したあとで、まだ残っていれば、消してから新しく始める（新しく始めた日に1回目を払う）
    const old = subs[s.kind];
    if (old && old.id) { try { await api.deleteSubscription(old.id); } catch (e) { if (e.status !== 404) throw e; } }
    const sub = await api.createSubscription({ customer: cid, plan: s.plan, metadata: { uid, item } });
    const list = await api.listCharges({ subscription: sub.id, limit: 1 });
    charge = list.data && list.data[0];
    if (!charge) throw new BillingError('no-charge', '月払いの1回目の支払いが見つかりません。');
    subInfo = { kind: s.kind, id: sub.id, status: sub.status };
  } else {
    charge = await api.createCharge({ customer: cid, amount: YEN[item], currency: 'jpy', description: NAME[item], metadata: { uid, item } });
  }
  if (!charge.paid) throw new BillingError('not-paid', '支払いが済みませんでした。');

  if (subInfo) await store.merge(`users/${uid}/meta/payjp`, { subs: { [subInfo.kind]: { id: subInfo.id, status: subInfo.status } } });
  // 一括で払ったら、同じ種類の月払いを止める
  const stopKind = item === 'lump' ? 'monthly' : item === 'aiLump' ? 'ai' : null;
  if (stopKind && subs[stopKind] && subs[stopKind].id && subs[stopKind].status !== 'canceled') {
    await api.cancelSubscription(subs[stopKind].id).catch((e) => { if (e.status !== 404) throw e; });
    await store.merge(`users/${uid}/meta/payjp`, { subs: { [stopKind]: { id: subs[stopKind].id, status: 'canceled' } } });
  }
  const out = await saveRecord(store, uid, { id: charge.id, item, yen: charge.amount, at: charge.created * 1000, restart: true });
  return { plan: out, payId: charge.id };
}

// カードを変える（お金は動かない）。月払いは、次の月から新しいカードで払われる。
export async function setCard({ api, store, uid, email, token }) {
  if (!token) throw new BillingError('need-card');
  await ensureCard(api, store, uid, email, token);
  return { plan: calc.normalize((await store.read(`users/${uid}/meta/plan`)) || {}) };
}

// 月払いをやめる（今の期間の終わりで止まる。次の月からは払われない）。kind は monthly か ai
export async function stop({ api, store, uid, kind }) {
  if (!KIND_ITEM[kind]) throw new BillingError('bad-kind');
  const meta = (await store.read(`users/${uid}/meta/payjp`)) || {};
  const s = (meta.subs || {})[kind];
  if (s && s.id) {
    await api.cancelSubscription(s.id).catch((e) => { if (e.status !== 404) throw e; });
    await store.merge(`users/${uid}/meta/payjp`, { subs: { [kind]: { id: s.id, status: 'canceled' } } });
  }
  const out = await store.update(`users/${uid}/meta/plan`, (cur) => { const p = calc.normalize(cur || {}); p.stop[kind] = true; return calc.normalize(p); });
  return { plan: out };
}

// 「月払いをやめる」の取り消し。期間の終わりまでなら、PAY.JP の月払いを元にもどす（お金は動かない）。
export async function resume({ api, store, uid, kind }) {
  if (!KIND_ITEM[kind]) throw new BillingError('bad-kind');
  const meta = (await store.read(`users/${uid}/meta/payjp`)) || {};
  const s = (meta.subs || {})[kind];
  if (!s || !s.id) throw new BillingError('no-sub');
  const sub = await api.resumeSubscription(s.id);
  await store.merge(`users/${uid}/meta/payjp`, { subs: { [kind]: { id: s.id, status: sub.status } } });
  const out = await store.update(`users/${uid}/meta/plan`, (cur) => { const p = calc.normalize(cur || {}); p.stop[kind] = false; return calc.normalize(p); });
  return { plan: out };
}

// 支払いを取り消す（PAY.JP で返金する）。払った日から8日のうちで、払った分をまだ使っていない時だけ。
// 月払いの1回分を取り消した時は、その月払いも止める（取り消したのに次の月に払われる、ということが無いように）。
export async function refund({ api, store, uid, payId, usage, now = Date.now() }) {
  const plan = calc.normalize((await store.read(`users/${uid}/meta/plan`)) || {});
  const p = plan.pays.find((x) => x.id === payId);
  if (!p) throw new BillingError('no-pay');
  if (!calc.refundable(plan, usage || {}, payId, now)) throw new BillingError('not-refundable', 'この支払いは、取り消せません。');
  await api.refund(payId, '利用者が取り消した');
  const kind = SUBS[p.item] ? SUBS[p.item].kind : null;
  if (kind) {
    const meta = (await store.read(`users/${uid}/meta/payjp`)) || {};
    const s = (meta.subs || {})[kind];
    if (s && s.id) {
      await api.deleteSubscription(s.id).catch((e) => { if (e.status !== 404) throw e; });
      await store.merge(`users/${uid}/meta/payjp`, { subs: { [kind]: null } });
    }
  }
  const out = await store.update(`users/${uid}/meta/plan`, (cur) => {
    const q = calc.normalize(cur || {});
    q.pays = q.pays.filter((x) => x.id !== payId);
    if (kind) q.stop[kind] = true;
    return calc.normalize(q);
  });
  return { plan: out };
}

// PAY.JP からの知らせ（Webhook）。月払いの2回目からは、ここで支払いの記録に足す。
export async function webhook({ api, store, event }) {
  const type = event && event.type;
  const obj = (event && event.data) || {};
  if (type === 'charge.succeeded' && obj.subscription) {
    const uid = uidOfCustomer(obj.customer);
    if (!uid) return { ignored: 'customer' };
    const sub = await api.getSubscription(obj.subscription);
    const planId = sub && sub.plan && (sub.plan.id || sub.plan);
    const item = PLAN_ITEM[planId];
    if (!item) return { ignored: 'plan' };
    await saveRecord(store, uid, { id: obj.id, item, yen: obj.amount, at: obj.created * 1000, restart: false });
    return { recorded: obj.id };
  }
  if (type === 'subscription.paused' || type === 'subscription.canceled' || type === 'subscription.deleted') {
    const uid = uidOfCustomer(obj.customer);
    const item = PLAN_ITEM[obj.plan && (obj.plan.id || obj.plan)];
    if (!uid || !item) return { ignored: 'sub' };
    const kind = SUBS[item].kind;
    const meta = (await store.read(`users/${uid}/meta/payjp`)) || {};
    const cur = (meta.subs || {})[kind];
    if (!cur || cur.id !== obj.id) return { ignored: 'old-sub' };
    await store.merge(`users/${uid}/meta/payjp`, { subs: { [kind]: type === 'subscription.deleted' ? null : { id: obj.id, status: type === 'subscription.paused' ? 'paused' : 'canceled' } } });
    // 毎月の支払いが失敗した時（カードの期限切れなど）は、月払いを止まった扱いにする。入れた物と残りの量は消えない。
    if (type === 'subscription.paused') {
      await store.update(`users/${uid}/meta/plan`, (c) => { const q = calc.normalize(c || {}); q.stop[kind] = true; return calc.normalize(q); });
      return { paused: uid };
    }
    return { updated: uid };
  }
  return { ignored: type || 'none' };
}

// 入れた量を数える。docs/index.html の window.__flUsage と同じ数え方（いとこ役の分は数えない）。
export function usageOf({ people = [], journal = [], letters = [], interviews = [] }) {
  const mine = (o) => o.owner !== 'cousin';
  return {
    photos: people.filter((p) => mine(p) && p.photo).length + journal.filter(mine).reduce((n, j) => n + (j.photos || []).length, 0),
    letters: letters.filter(mine).length,
    videoSec: interviews.filter(mine).reduce((n, x) => n + (x.dur || 0), 0),
  };
}
