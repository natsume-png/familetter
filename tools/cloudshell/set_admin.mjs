// 公開前の鍵（docs/gate.js）で許可したメールのアカウントに、運営者の印（admin）を付ける。
// メールアドレスは書かず、gate.js と同じ SHA-256 の値で見分ける。
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const gate = readFileSync(new URL('../../docs/gate.js', import.meta.url), 'utf8');
const allow = [...gate.matchAll(/'([0-9a-f]{64})'/g)].map((m) => m[1]);
initializeApp({ projectId: 'gosenzosama-sns' });
const auth = getAuth();
let n = 0, token;
do {
  const r = await auth.listUsers(1000, token);
  for (const u of r.users) {
    const h = createHash('sha256').update(String(u.email || '').trim().toLowerCase()).digest('hex');
    if (!allow.includes(h)) continue;
    if (!u.emailVerified) { console.log('SKIP (not verified)', u.uid); continue; }
    await auth.setCustomUserClaims(u.uid, { ...(u.customClaims || {}), admin: true });
    console.log('OK  admin', u.uid); n++;
  }
  token = r.pageToken;
} while (token);
if (!n) console.log('NG  admin: no account');
