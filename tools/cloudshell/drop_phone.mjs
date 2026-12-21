// 公開前の鍵（docs/gate.js）で許可したメールのアカウントから、前に登録した携帯電話の番号（2段階目の確認）を外す。
// 外すと、メールのリンクだけでログインできる（2026-12-22 夏目はんの決まり「携帯まで使わさんでええ」）。
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const gate = readFileSync(new URL('../../docs/gate.js', import.meta.url), 'utf8');
const allow = [...gate.matchAll(/'([0-9a-f]{64})'/g)].map((m) => m[1]);
initializeApp({ projectId: 'gosenzosama-sns' });
const auth = getAuth();
let token;
do {
  const r = await auth.listUsers(1000, token);
  for (const u of r.users) {
    const h = createHash('sha256').update(String(u.email || '').trim().toLowerCase()).digest('hex');
    if (!allow.includes(h)) continue;
    const n = (u.multiFactor && u.multiFactor.enrolledFactors || []).length;
    if (!n) { console.log('OK  nophone (none)', u.uid); continue; }
    await auth.updateUser(u.uid, { multiFactor: { enrolledFactors: null } });
    console.log('OK  nophone removed', n, u.uid);
  }
  token = r.pageToken;
} while (token);
