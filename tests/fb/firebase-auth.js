// 試験用のにせもの（Firebase の auth の代わり）。状態は localStorage に置くので、開き直しても残る。
const LS = '__fake_auth';
const load = () => { try { return JSON.parse(localStorage.getItem(LS)) || { users: {}, current: null }; } catch (e) { return { users: {}, current: null }; } };
const save = s => localStorage.setItem(LS, JSON.stringify(s));
const err = (code, extra) => Object.assign(new Error(code), { code }, extra || {});
const listeners = [];
const authObj = { currentUser: null, languageCode: null };
const mkUser = email => { const u = load().users[email]; return { uid: u.uid, email, emailVerified: true }; };
function notify() { listeners.slice().forEach(cb => { try { cb(authObj.currentUser); } catch (e) { console.error(e); } }); }
const log = (k, v) => { window['__' + k] = (window['__' + k] || []).concat([v]); };

export function getAuth(app) { const s = load(); authObj.currentUser = s.current ? mkUser(s.current) : null; return authObj; }
export function onAuthStateChanged(auth, cb) { listeners.push(cb); setTimeout(() => cb(auth.currentUser), 30); return () => {}; }
export async function sendSignInLinkToEmail(auth, email, settings) {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw err('auth/invalid-email');
  if (!settings || !settings.handleCodeInApp || !/^https?:\/\//.test(settings.url)) throw err('auth/argument-error');
  localStorage.setItem('__fake_sent', JSON.stringify({ email, url: settings.url }));
  log('sent', { email, url: settings.url });
}
export function isSignInWithEmailLink(auth, url) { return /[?&]oobCode=/.test(url) && /[?&]mode=signIn/.test(url); }
export async function signInWithEmailLink(auth, email, url) {
  const code = (url.match(/[?&]oobCode=([^&]+)/) || [])[1];
  if (code === 'used') throw err('auth/invalid-action-code');
  const sent = JSON.parse(localStorage.getItem('__fake_sent') || 'null');
  if (!sent || sent.email !== email) throw err('auth/invalid-email');
  const s = load();
  if (!s.users[email]) s.users[email] = { uid: 'uid' + (Object.keys(s.users).length + 1), factors: [] };
  save(s);
  if (s.users[email].factors.length) throw err('auth/multi-factor-auth-required', { _email: email });
  s.current = email; save(s); authObj.currentUser = mkUser(email); notify();
  await new Promise(r => setTimeout(r, 20));
  return { user: authObj.currentUser };
}
export async function signOut(auth) { const s = load(); s.current = null; save(s); authObj.currentUser = null; notify(); }
export function multiFactor(user) {
  return {
    get enrolledFactors() { const u = load().users[user.email]; return u ? u.factors : []; },
    getSession: async () => { if (window.__fake_recent_login_needed) throw err('auth/requires-recent-login'); return { kind: 'session' }; },
    enroll: async (assertion, name) => {
      if (assertion.cred.code !== '123456') throw err('auth/invalid-verification-code');
      const s = load(); s.users[user.email].factors.push({ factorId: 'phone', displayName: name, phoneNumber: assertion.cred.vid.phone }); save(s);
      log('enrolled', { email: user.email, phone: assertion.cred.vid.phone, name });
    }
  };
}
export class PhoneAuthProvider {
  constructor(auth) { if (auth !== authObj) throw new Error('auth object expected'); }
  async verifyPhoneNumber(opts, verifier) {
    if (!verifier || !verifier.__ok) throw new Error('verifier expected');
    if (!opts.session) throw new Error('session expected');
    const phone = opts.phoneNumber || (opts.multiFactorHint && opts.multiFactorHint.phoneNumber);
    if (!/^\+81[789]0\d{8}$/.test(phone)) throw err('auth/invalid-phone-number');
    log('sms', phone);
    return { phone };
  }
  static credential(vid, code) { return { vid, code }; }
}
export const PhoneMultiFactorGenerator = { FACTOR_ID: 'phone', assertion: cred => ({ cred }) };
export class RecaptchaVerifier {
  constructor(auth, container, params) { if (auth !== authObj) throw new Error('auth first'); if (!document.getElementById(container)) throw new Error('no container'); this.__ok = true; log('recaptcha', params && params.size); }
  clear() { this.__ok = false; }
}
export function getMultiFactorResolver(auth, error) {
  const email = error._email; const s = load();
  return {
    hints: s.users[email].factors.map(f => ({ factorId: f.factorId, phoneNumber: f.phoneNumber, displayName: f.displayName })),
    session: { kind: 'resolver-session' },
    resolveSignIn: async assertion => {
      if (assertion.cred.code !== '123456') throw err('auth/invalid-verification-code');
      const s2 = load(); s2.current = email; save(s2); authObj.currentUser = mkUser(email);
      notify();                      // 本物と同じく、約束が終わる前に、聞き手を呼ぶ
      await new Promise(r => setTimeout(r, 20));
      return { user: authObj.currentUser };
    }
  };
}
