// 本物の支払い（PAY.JP）の手続きの試験。にせものの PAY.JP（test/fake-payjp.js）と、メモリの中の保存先を使う。
// 動かし方：cd functions && node --test test/*.test.js
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as PJ from '../lib/payjp.js';
import * as B from '../lib/billing.js';
import { startFakePayjp } from './fake-payjp.js';

const DAY = 864e5;
let fake, api;
before(async () => { fake = await startFakePayjp(); api = PJ.client({ secret: 'sk_test_x', base: fake.base }); });
after(async () => { await fake.close(); });

function memStore() {
  const D = {};
  return {
    D,
    read: async (p) => (D[p] ? JSON.parse(JSON.stringify(D[p])) : null),
    update: async (p, fn) => { D[p] = JSON.parse(JSON.stringify(fn(D[p] ? JSON.parse(JSON.stringify(D[p])) : null))); return D[p]; },
    setIfMissing: async (p, d) => { if (!D[p]) D[p] = d; },
    merge: async (p, d) => { const cur = D[p] || {}; for (const [k, v] of Object.entries(d)) cur[k] = v && typeof v === 'object' && !Array.isArray(v) && cur[k] && typeof cur[k] === 'object' ? { ...cur[k], ...v } : v; D[p] = cur; },
  };
}
const token = async (tds = 'verified') => (await (await fetch(fake.base + '/tokens', { method: 'POST', headers: { Authorization: 'Basic eDo=' }, body: new URLSearchParams({ 'card[three_d_secure_status]': tds }) })).json()).id;
const plan = (st, uid) => st.D[`users/${uid}/meta/plan`];

test('サーバーの料金の計算は、画面の料金の計算と同じファイル', () => {
  assert.equal(readFileSync(new URL('../lib/plan.js', import.meta.url), 'utf8'), readFileSync(new URL('../../docs/plan/plan.js', import.meta.url), 'utf8'));
});

test('月380円：カードを登録して、月払いを始める。1回目の支払いが記録に入り、本人確認の期限の時刻も残る', async () => {
  const st = memStore();
  const r = await B.pay({ api, store: st, uid: 'u1', email: 'a@example.com', item: 'monthly', token: await token() });
  assert.match(r.payId, /^ch_/);
  const p = plan(st, 'u1');
  assert.equal(p.pays.length, 1);
  assert.deepEqual([p.pays[0].item, p.pays[0].yen], ['monthly', 380]);
  assert.deepEqual(p.monthly, { count: 1, active: true });
  assert.equal(st.D['honninDue/u1'].paidAt, p.firstPaidAt);
  const meta = st.D['users/u1/meta/payjp'];
  assert.equal(meta.customer, 'fl_u1');
  assert.equal(meta.card.last4, '4242');
  assert.match(meta.subs.monthly.id, /^sub_/);
  assert.equal(fake.S.subs[meta.subs.monthly.id].metadata.uid, 'u1');
});

test('次の月：PAY.JP からの知らせで、2回目が足される。同じ知らせが2回来ても、1回分だけ', async () => {
  const st = memStore();
  await B.pay({ api, store: st, uid: 'u2', item: 'monthly', token: await token() });
  const sub = st.D['users/u2/meta/payjp'].subs.monthly.id;
  const c = await (await fetch(`${fake.base.replace('/v1', '')}/__renew/${sub}`, { method: 'POST' })).json();
  const ev = { type: 'charge.succeeded', data: c };
  await B.webhook({ api, store: st, event: ev });
  await B.webhook({ api, store: st, event: ev });
  assert.equal(plan(st, 'u2').pays.length, 2);
  assert.equal(plan(st, 'u2').monthly.count, 2);
  // 1回目の支払いの知らせが、あとから来ても、足さない
  const first = plan(st, 'u2').pays[0].id;
  await B.webhook({ api, store: st, event: { type: 'charge.succeeded', data: fake.S.charges[first] } });
  assert.equal(plan(st, 'u2').pays.length, 2);
});

test('一括82,080円：カードを登録済みなら、カードを入れずに払える。月払いは PAY.JP でも止まる', async () => {
  const st = memStore();
  await B.pay({ api, store: st, uid: 'u3', item: 'monthly', token: await token() });
  await B.pay({ api, store: st, uid: 'u3', item: 'lump' });
  const p = plan(st, 'u3');
  assert.equal(p.lump, true);
  assert.equal(p.monthly.active, false);
  assert.equal(p.pays.find((x) => x.item === 'lump').yen, 82080);
  const sub = st.D['users/u3/meta/payjp'].subs.monthly;
  assert.equal(sub.status, 'canceled');
  assert.equal(fake.S.subs[sub.id].status, 'canceled');
});

test('100円で足す：払っていない人は、足せない', async () => {
  const st = memStore();
  await assert.rejects(B.pay({ api, store: st, uid: 'u4', item: 'addVideo', token: await token() }), (e) => e.code === 'need-plan');
});

test('カードを登録していない人が、カードを入れずに払おうとすると、カードを求める', async () => {
  const st = memStore();
  await assert.rejects(B.pay({ api, store: st, uid: 'u5', item: 'lump' }), (e) => e.code === 'need-card');
});

test('3Dセキュアが済んでいないカードは、登録しない', async () => {
  const st = memStore();
  await assert.rejects(B.pay({ api, store: st, uid: 'u6', item: 'lump', token: await token('unverified') }), (e) => e.code === 'tds');
  assert.equal(fake.S.customers.fl_u6, undefined);
});

test('カードの会社が断った時は、記録に何も足さない', async () => {
  const st = memStore();
  await assert.rejects(B.pay({ api, store: st, uid: 'x_decline', item: 'lump', token: await token() }), (e) => e instanceof PJ.PayjpError && e.status === 402);
  assert.equal(plan(st, 'x_decline'), undefined);
});

test('月払いをやめる、と、その取り消し（元にもどす）', async () => {
  const st = memStore();
  await B.pay({ api, store: st, uid: 'u7', item: 'aiMonthly', token: await token() });
  const id = st.D['users/u7/meta/payjp'].subs.ai.id;
  await B.stop({ api, store: st, uid: 'u7', kind: 'ai' });
  assert.equal(fake.S.subs[id].status, 'canceled');
  assert.equal(plan(st, 'u7').stop.ai, true);
  await B.resume({ api, store: st, uid: 'u7', kind: 'ai' });
  assert.equal(fake.S.subs[id].status, 'active');
  assert.equal(plan(st, 'u7').stop.ai, false);
  assert.equal(plan(st, 'u7').pays.length, 1);
});

test('やめた月払いを再開すると、新しい月払いになり、その日に1回目を払う', async () => {
  const st = memStore();
  await B.pay({ api, store: st, uid: 'u8', item: 'monthly', token: await token() });
  const old = st.D['users/u8/meta/payjp'].subs.monthly.id;
  await B.stop({ api, store: st, uid: 'u8', kind: 'monthly' });
  await B.pay({ api, store: st, uid: 'u8', item: 'monthly' });
  assert.equal(fake.S.subs[old], undefined);
  assert.equal(plan(st, 'u8').pays.length, 2);
  assert.equal(plan(st, 'u8').monthly.active, true);
});

test('取り消し：8日のうちで、まだ使っていなければ、返金して、月払いも止める', async () => {
  const st = memStore();
  const r = await B.pay({ api, store: st, uid: 'u9', item: 'monthly', token: await token() });
  const sub = st.D['users/u9/meta/payjp'].subs.monthly.id;
  await B.refund({ api, store: st, uid: 'u9', payId: r.payId, usage: { photos: 1, videoSec: 0, letters: 1 } });
  assert.equal(fake.S.charges[r.payId].refunded, true);
  assert.equal(fake.S.subs[sub], undefined);
  assert.equal(plan(st, 'u9').pays.length, 0);
});

test('取り消し：もう使った分や、9日たった支払いは、取り消せない', async () => {
  const st = memStore();
  const r = await B.pay({ api, store: st, uid: 'u10', item: 'monthly', token: await token() });
  await assert.rejects(B.refund({ api, store: st, uid: 'u10', payId: r.payId, usage: { photos: 5, videoSec: 0, letters: 1 } }), (e) => e.code === 'not-refundable');
  await assert.rejects(B.refund({ api, store: st, uid: 'u10', payId: r.payId, usage: {}, now: Date.now() + 9 * DAY }), (e) => e.code === 'not-refundable');
  assert.equal(fake.S.charges[r.payId].refunded, false);
});

test('毎月の支払いが失敗した知らせが来たら、月払いを止まった扱いにする。入れた物の記録は消さない', async () => {
  const st = memStore();
  await B.pay({ api, store: st, uid: 'u11', item: 'monthly', token: await token() });
  const s = fake.S.subs[st.D['users/u11/meta/payjp'].subs.monthly.id];
  const out = await B.webhook({ api, store: st, event: { type: 'subscription.paused', data: { ...s, status: 'paused' } } });
  assert.equal(out.paused, 'u11');
  assert.equal(plan(st, 'u11').monthly.active, false);
  assert.equal(plan(st, 'u11').pays.length, 1);
});

test('入れた量の数え方は、画面と同じ（いとこ役の分は数えない）', () => {
  const u = B.usageOf({ people: [{ photo: 'x' }, { photo: 'y', owner: 'cousin' }, {}], journal: [{ photos: ['a', 'b'] }], letters: [{}, { owner: 'cousin' }], interviews: [{ dur: 30 }] });
  assert.deepEqual(u, { photos: 3, letters: 1, videoSec: 30 });
});

test('PAY.JP に送る形：metadata は metadata[uid] の形、鍵は Basic 認証', async () => {
  let seen;
  const c = PJ.client({ secret: 'sk_test_abc', base: 'http://x', fetchImpl: async (u, o) => { seen = { u, o }; return { ok: true, json: async () => ({}) }; } });
  await c.createCharge({ amount: 100, currency: 'jpy', metadata: { uid: 'u1', item: 'addVideo' } });
  assert.equal(seen.o.headers.Authorization, 'Basic ' + Buffer.from('sk_test_abc:').toString('base64'));
  assert.equal(seen.o.body, 'amount=100&currency=jpy&metadata%5Buid%5D=u1&metadata%5Bitem%5D=addVideo');
});

test('カードを変える：お金は動かず、下4けたの記録が新しいカードになる', async () => {
  const st = memStore();
  await B.pay({ api, store: st, uid: 'u12', item: 'monthly', token: await token() });
  const n = Object.keys(fake.S.charges).length;
  const t = (await (await fetch(fake.base + '/tokens', { method: 'POST', headers: { Authorization: 'Basic eDo=' }, body: new URLSearchParams({ 'card[last4]': '1881', 'card[brand]': 'JCB' }) })).json()).id;
  await B.setCard({ api, store: st, uid: 'u12', token: t });
  assert.equal(Object.keys(fake.S.charges).length, n);
  assert.equal(st.D['users/u12/meta/payjp'].card.last4, '1881');
  assert.equal(fake.S.customers.fl_u12.cards.length, 2);
});
