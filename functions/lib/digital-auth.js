// デジタル庁の「デジタル認証アプリ」とつなぐ所。
// デジタル庁の「行政機関等・民間事業者向け実装ガイドライン」（https://developers.digital.go.jp/documents/auth-and-sign/implement-guideline/ ）
// によると、仕組みは OpenID Connect の認可コードフロー（利用者をデジタル認証アプリへ送り、戻ってきた時に受け取る1回限りの番号を、
// サーバーどうしで本人の情報と取りかえる方式）で、PKCE（S256）、state と nonce を使う。認可コードの有効期限は60秒。
// ID トークン（本人確認の結果を書いた、デジタル庁の電子署名付きの文字列）の署名は ES256。氏名、生年月日、性別、住所は UserInfo エンドポイントで受け取る。
//
// まだ分からない所（デジタル庁との事前準備契約のあとに届く「API 仕様書」で確かめる）：
// - スコープの名前（今は DIGITAL_AUTH_SCOPE で渡す）
// - UserInfo の項目の名前（honnin.js の pickClaims が、よくある名前を順に探す）
// - クライアント認証の方式（今は private_key_jwt と client_secret_post の両方に対応した）

import { createHash, randomBytes } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, SignJWT, importPKCS8 } from 'jose';

const b64url = buf => Buffer.from(buf).toString('base64url');

export function newPkce() {
  const verifier = b64url(randomBytes(32));
  const challenge = b64url(createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
}

export function randomToken() {
  return b64url(randomBytes(24));
}

let discoveryCache = null;
export async function discover(issuer) {
  if (discoveryCache && discoveryCache.issuer === issuer && Date.now() - discoveryCache.at < 3600e3) return discoveryCache.doc;
  const res = await fetch(issuer.replace(/\/$/, '') + '/.well-known/openid-configuration');
  if (!res.ok) throw new Error('discovery ' + res.status);
  const doc = await res.json();
  discoveryCache = { issuer, at: Date.now(), doc };
  return doc;
}

export async function authorizeUrl(cfg, { state, nonce, challenge }) {
  const d = await discover(cfg.issuer);
  const u = new URL(d.authorization_endpoint);
  u.search = new URLSearchParams({
    response_type: 'code', client_id: cfg.clientId, redirect_uri: cfg.redirectUri, scope: cfg.scope,
    state, nonce, code_challenge: challenge, code_challenge_method: 'S256',
  }).toString();
  return u.toString();
}

async function clientAuth(cfg, tokenEndpoint) {
  if (cfg.clientKeyPem) {
    const key = await importPKCS8(cfg.clientKeyPem, cfg.clientKeyAlg || 'ES256');
    const assertion = await new SignJWT({})
      .setProtectedHeader({ alg: cfg.clientKeyAlg || 'ES256', kid: cfg.clientKeyId || undefined })
      .setIssuer(cfg.clientId).setSubject(cfg.clientId).setAudience(tokenEndpoint)
      .setIssuedAt().setExpirationTime('2m').setJti(randomToken()).sign(key);
    return { client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer', client_assertion: assertion };
  }
  return { client_secret: cfg.clientSecret };
}

// 認可コードを、ID トークンと UserInfo に取りかえて、本人の情報を返す。
export async function exchange(cfg, { code, verifier, nonce }) {
  const d = await discover(cfg.issuer);
  const body = new URLSearchParams({
    grant_type: 'authorization_code', code, redirect_uri: cfg.redirectUri, client_id: cfg.clientId, code_verifier: verifier,
    ...(await clientAuth(cfg, d.token_endpoint)),
  });
  const res = await fetch(d.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
  if (!res.ok) throw new Error('token ' + res.status);
  const tok = await res.json();
  // 鍵は入れかわることがあるので、毎回取りに行く（ガイドラインの求め）。
  const jwks = createRemoteJWKSet(new URL(d.jwks_uri), { cacheMaxAge: 0 });
  const { payload } = await jwtVerify(tok.id_token, jwks, { issuer: d.issuer, audience: cfg.clientId, algorithms: ['ES256'] });
  if (payload.nonce !== nonce) throw new Error('nonce');
  const ui = await fetch(d.userinfo_endpoint, { headers: { authorization: 'Bearer ' + tok.access_token } });
  if (!ui.ok) throw new Error('userinfo ' + ui.status);
  const info = await ui.json();
  if (info.sub && info.sub !== payload.sub) throw new Error('sub');
  return { ...info, sub: payload.sub };
}
