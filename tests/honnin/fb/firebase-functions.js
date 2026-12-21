// 試験用のにせもの（Cloud Functions の代わり）。functions/index.js の honninStart と honninTestComplete と同じことを、ブラウザの中でやる。
// 計算は、本物と同じ docs/honnin/logic.js を使う。
import * as H from 'https://natsume-png.github.io/familetter/honnin/logic.js';

const LS = '__hn_fs';
const load = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } };
const save = d => localStorage.setItem(LS, JSON.stringify(d));
const me = () => { try { return JSON.parse(localStorage.getItem('__hn_user')).uid; } catch (e) { return null; } };
const err = (code, message) => Object.assign(new Error(message), { code });
async function hmac(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('test-only|' + s));
  return btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function getFunctions() { return {}; }
export function httpsCallable(fns, name) {
  return async (data) => {
    window.__calls = (window.__calls || []).concat([{ name, data }]);
    const uid = me(); if (!uid) throw err('functions/unauthenticated', 'ログインしてください。');
    const d = load();
    if (name === 'honninStart') {
      if (localStorage.getItem('__hn_not_configured')) throw err('functions/failed-precondition', 'not-configured');
      const state = 's' + Math.random().toString(36).slice(2);
      d['verifySessions/' + state] = { uid, purpose: data.purpose, entered: d[`users/${uid}/honnin/request`] || {}, createdAt: Date.now() };
      save(d);
      return { data: { url: `/familetter/honnin/?test=1&session=${state}&purpose=${data.purpose}` } };
    }
    if (name === 'honninTestComplete') {
      const sess = d['verifySessions/' + data.session];
      if (!sess || sess.uid !== uid) throw err('functions/not-found', 'session');
      delete d['verifySessions/' + data.session];
      const claims = H.pickClaims(data.claims);
      const keys = [await hmac(H.identitySource(claims))];
      const owners = {}; keys.forEach(k => { if (d['identities/' + k]) owners[k] = d['identities/' + k].uid; });
      const plan = H.planVerification({ uid, claims, entered: sess.entered, keys, owners, now: Date.now(), existingPage: d['pages/' + uid] || null });
      if (!plan.ok) { save(d); return { data: { ok: false, code: plan.code } }; }
      if (sess.purpose === 'find') plan.page.listed = true;
      keys.forEach(k => { d['identities/' + k] = { uid, at: plan.verified.at }; });
      d['verified/' + uid] = plan.verified;
      d['pages/' + uid] = { ...(d['pages/' + uid] || {}), ...plan.page };
      d['honninResults/' + uid] = plan.result;
      save(d);
      return { data: { ok: true } };
    }
    throw err('functions/not-found', name);
  };
}
