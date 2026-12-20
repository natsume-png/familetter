// あとで本物につなぐ所。今は、記録（ログ）に書くだけ。
// 夏目はんのアカウントや契約が要るので、まだつないでいない。

import { logger } from 'firebase-functions';

// 利用者への知らせ。あとで LINE の「Messaging API」（LINE で会社から利用者へ知らせを送る仕組み）につなぐ。
// kind の例：'death-reported'（亡くなったという届け出があった）、'verify-due'（本人確認の期限が近い）、'item-hidden'（申し立てで写真を止めた）
export async function notifyUser(uid, kind, data = {}) {
  logger.info('notifyUser（まだ LINE につないでいない）', { uid, kind, ...data });
}

// 運営の人への知らせ。あとでメールか LINE につなぐ。
export async function notifyAdmin(kind, data = {}) {
  logger.info('notifyAdmin（まだつないでいない）', { kind, ...data });
}

// 100 年保管に移す時のコピー。あとで、グーグルの Cloud Storage の Archive、アマゾンの S3（オブジェクトロック付き）、自社のサーバーの3か所につなぐ。
// 3か所へのコピーが全部済んだら true を返す。今は、コピーをせずに true を返す。
export async function copyToArchives(uid, itemId, item) {
  logger.info('copyToArchives（まだ3か所にはコピーしていない）', { uid, itemId, kind: item.kind, path: item.path || null });
  return true;
}
