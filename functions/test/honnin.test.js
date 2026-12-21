// 本人確認の計算の試験。動かし方：cd functions && node --test test/*.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../lib/honnin.js';

const T0 = Date.UTC(2027, 0, 10, 3, 0, 0); // 2027年1月10日の12時（日本の時刻）

test('名前は、空白と全角半角の違いを無視してくらべる', () => {
  assert.equal(H.normalizeName('夏目　幸明'), '夏目幸明');
  assert.ok(H.namesMatch('夏目 幸明', '夏目幸明'));
  assert.ok(!H.namesMatch('夏目幸明', '夏目幸子'));
  assert.ok(!H.namesMatch('', ''));
});

test('生年月日は、いろいろな書き方を「1972-03-04」にそろえる', () => {
  assert.equal(H.normalizeBirthdate('19720304'), '1972-03-04');
  assert.equal(H.normalizeBirthdate('1972/3/4'), '1972-03-04');
  assert.equal(H.normalizeBirthdate('1972年3月4日'), '1972-03-04');
  assert.equal(H.normalizeBirthdate('1972-02-30'), '');
  assert.equal(H.birthYearOf('1972-03-04'), 1972);
});

test('ページの名前は「夏目幸明（1972年生まれ）」の形', () => {
  assert.equal(H.pageTitle('夏目 幸明', 1972), '夏目幸明（1972年生まれ）');
});

test('デジタル認証アプリの内容から、住所を捨てる', () => {
  const c = H.pickClaims({ name: '夏目　幸明', birthdate: '19720304', gender: '1', address: '愛知県豊橋市…', sub: 'abc' });
  assert.deepEqual(c, { name: '夏目幸明', birthdate: '1972-03-04', sex: '1', sub: 'abc' });
  assert.ok(!JSON.stringify(c).includes('豊橋'));
});

test('本人確認：初めての人はページを作る。誕生日の月日は本人だけの記録に置く', () => {
  const claims = H.pickClaims({ name: '夏目幸明', birthdate: '1972-03-04', gender: '1' });
  const p = H.planVerification({ uid: 'u1', claims, entered: { sei: '夏目', mei: '幸明', maiden: '' }, keys: ['k1'], owners: {}, now: T0 });
  assert.equal(p.ok, true);
  assert.equal(p.page.title, '夏目幸明（1972年生まれ）');
  assert.equal(p.page.listed, false);
  assert.equal(p.page.status, 'alive');
  assert.ok(!JSON.stringify(p.page).includes('03-04'));
  assert.equal(p.result.birthdate, '1972-03-04');
  assert.equal(p.result.nameMatched, true);
  assert.deepEqual(p.verified, { at: T0 });
});

test('本人確認：入れた本名とカードの名前がちがう時は、カードの名前を使う', () => {
  const claims = H.pickClaims({ name: '髙橋一郎', birthdate: '1950-01-01', gender: '1' });
  const p = H.planVerification({ uid: 'u1', claims, entered: { sei: '高橋', mei: '一郎' }, keys: ['k1'], owners: {}, now: T0 });
  assert.equal(p.page.name, '髙橋一郎');
  assert.equal(p.result.nameMatched, false);
});

test('1人の人は、ページを1つしか作れない', () => {
  const claims = H.pickClaims({ name: '夏目幸明', birthdate: '1972-03-04', gender: '1' });
  const p = H.planVerification({ uid: 'u2', claims, entered: {}, keys: ['k1', 'k2'], owners: { k2: 'u1' }, now: T0 });
  assert.deepEqual(p, { ok: false, code: 'already-used' });
  const same = H.planVerification({ uid: 'u1', claims, entered: {}, keys: ['k1', 'k2'], owners: { k1: 'u1', k2: 'u1' }, now: T0, existingPage: { listed: true, maiden: '佐藤', status: 'alive' } });
  assert.equal(same.ok, true);
  assert.equal(same.page.listed, true);
  assert.equal(same.page.maiden, '佐藤');
  assert.equal(same.page.createdAt, undefined);
});

test('入れた写真は、30日のあいだは消せて、過ぎると100年保管に移る', () => {
  const item = { createdAt: T0 };
  assert.deepEqual(H.itemState(item, T0 + 1000, true), { state: 'deletable', daysLeft: 30 });
  assert.deepEqual(H.itemState(item, T0 + 29.5 * H.DAY, true), { state: 'deletable', daysLeft: 1 });
  assert.deepEqual(H.itemState(item, T0 + 30 * H.DAY, true), { state: 'locked', daysLeft: 0 });
  assert.deepEqual(H.itemState(item, T0 + 31 * H.DAY, false), { state: 'waiting', daysLeft: 0 });
  assert.deepEqual(H.itemState({ createdAt: T0, archived: true }, T0, true), { state: 'locked', daysLeft: 0 });
});

test('100年保管に移す物は、30日を過ぎて、本人確認が済んだ人の物だけ', () => {
  const items = [{ id: 'a', createdAt: T0 - 31 * H.DAY }, { id: 'b', createdAt: T0 - 2 * H.DAY }, { id: 'c', createdAt: T0 - 40 * H.DAY, archived: true }];
  assert.deepEqual(H.itemsToArchive(items, T0, true).map(x => x.id), ['a']);
  assert.deepEqual(H.itemsToArchive(items, T0, false), []);
});

test('お金を払った人の本人確認の期限は、払った日の30日後', () => {
  assert.equal(H.verifyDeadline(T0), T0 + 30 * H.DAY);
  assert.equal(H.jpDate(H.verifyDeadline(T0)), '2月9日');
  assert.equal(H.daysUntil(T0 + 30 * H.DAY, T0), 30);
});

test('なりすましの申し立て：本人確認をした人の申し立ては、すぐ画面から消す', () => {
  assert.equal(H.reportAction({ reporterVerified: true }), 'hide');
  assert.equal(H.reportAction({ reporterVerified: false }), 'queue');
});

test('亡くなった届け出：30日のあいだは返事を待ち、過ぎたらページを閉じる', () => {
  assert.deepEqual(H.deathPlan(null, T0), { status: 'alive' });
  assert.equal(H.deathPlan({ createdAt: T0 }, T0 + 29 * H.DAY).status, 'reported');
  assert.equal(H.deathPlan({ createdAt: T0 }, T0 + 30 * H.DAY).status, 'deceased');
});

test('Firestore の時刻の形も読める', () => {
  assert.equal(H.toMs({ seconds: 10, nanoseconds: 5e6 }), 10005);
  assert.equal(H.toMs({ toMillis: () => 7 }), 7);
});
