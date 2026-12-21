// 試験用の、にせものの PAY.JP。本物の API（https://docs.pay.jp/v1/api/）の、Familetter が使う所だけをまねる。
// お金は動かない。カードの番号は扱わず、tok_ で始まる文字列を、カードの代わりに受け取る。
// - トークン（カードの代わりの文字列）は POST /v1/tokens で作る（本物ではブラウザの payjp.js が作る）。
//   card[three_d_secure_status] を渡すと、その3Dセキュアの結果のトークンになる。既定は verified。
// - 顧客の番号を「decline」で終わる物にすると、支払いが断られる（402）。
// - POST /__renew/:subId で、月払いの次の月の支払いを起こし、webhook のアドレスへ charge.succeeded を送る。
import http from 'node:http';

export function startFakePayjp({ port = 0, webhookUrl = null, webhookToken = 'whook_test' } = {}) {
  const S = { customers: {}, tokens: {}, plans: {}, subs: {}, charges: {}, n: 0, now: Math.floor(Date.now() / 1000) };
  const id = (p) => `${p}_${(++S.n).toString(36).padStart(6, '0')}`;
  const err = (res, status, code, message) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: { code, message, status, type: 'client_error' } })); };
  const ok = (res, o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  const meta = (b) => Object.fromEntries(Object.entries(b).filter(([k]) => k.startsWith('metadata[')).map(([k, v]) => [k.slice(9, -1), v]));
  const charge = (customer, amount, extra = {}) => {
    if (customer.endsWith('decline')) return null;
    const c = { id: id('ch'), object: 'charge', amount, currency: 'jpy', customer, paid: true, captured: true, refunded: false, amount_refunded: 0, created: ++S.now, subscription: null, metadata: {}, ...extra };
    S.charges[c.id] = c; return c;
  };
  async function sendWebhook(type, data) {
    if (!webhookUrl) return;
    await fetch(webhookUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Payjp-Webhook-Token': webhookToken }, body: JSON.stringify({ id: id('evnt'), object: 'event', type, data, livemode: false, created: S.now }) }).catch(() => {});
  }
  const server = http.createServer(async (req, res) => {
    // ブラウザの試験で、にせものの payjp.js がトークンを作れるように、どこからでも呼べるようにする
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    const url = new URL(req.url, 'http://x');
    let raw = ''; for await (const ch of req) raw += ch;
    const b = Object.fromEntries(new URLSearchParams(raw));
    const q = Object.fromEntries(url.searchParams);
    const auth = req.headers.authorization || '';
    const P = url.pathname.replace(/^\/v1/, '').split('/').filter(Boolean).map(decodeURIComponent);
    const m = req.method;
    if (P[0] === '__state') return ok(res, S);
    if (P[0] === '__renew') {
      const s = S.subs[P[1]]; if (!s) return err(res, 404, 'not_found', 'no sub');
      const c = charge(s.customer, S.plans[s.plan.id].amount, { subscription: s.id });
      await sendWebhook('charge.succeeded', c);
      return ok(res, c);
    }
    if (!auth.startsWith('Basic ')) return err(res, 401, 'unauthorized', 'no key');
    if (P[0] === 'tokens' && m === 'POST') {
      const t = { id: id('tok'), object: 'token', used: false, card: { brand: b['card[brand]'] || 'Visa', last4: b['card[last4]'] || '4242', exp_month: 12, exp_year: 2030, three_d_secure_status: b['card[three_d_secure_status]'] || 'verified' } };
      S.tokens[t.id] = t; return ok(res, t);
    }
    if (P[0] === 'tokens' && m === 'GET') { const t = S.tokens[P[1]]; return t ? ok(res, t) : err(res, 404, 'not_found', 'no token'); }
    if (P[0] === 'customers') {
      if (m === 'POST' && P.length === 1) {
        const cid = b.id || id('cus');
        if (S.customers[cid]) return err(res, 400, 'already_exist_id', 'exists');
        const t = S.tokens[b.card]; if (b.card && !t) return err(res, 400, 'invalid_id', 'no token');
        const card = t ? { id: id('car'), ...t.card } : null;
        S.customers[cid] = { id: cid, object: 'customer', email: b.email || null, default_card: card ? card.id : null, cards: card ? [card] : [], metadata: meta(b) };
        return ok(res, S.customers[cid]);
      }
      const c = S.customers[P[1]]; if (!c) return err(res, 404, 'not_found', 'no customer');
      if (m === 'GET') return ok(res, c);
      if (m === 'POST' && P[2] === 'cards') { const t = S.tokens[b.card]; if (!t) return err(res, 400, 'invalid_id', 'no token'); const card = { id: id('car'), ...t.card }; c.cards.push(card); return ok(res, card); }
      if (m === 'POST' && P.length === 2) { if (b.default_card) c.default_card = b.default_card; return ok(res, c); }
    }
    if (P[0] === 'plans') {
      if (m === 'GET') { const p = S.plans[P[1]]; return p ? ok(res, p) : err(res, 404, 'not_found', 'no plan'); }
      if (m === 'POST') { const p = { id: b.id, object: 'plan', amount: Number(b.amount), currency: b.currency, interval: b.interval, name: b.name }; S.plans[p.id] = p; return ok(res, p); }
    }
    if (P[0] === 'subscriptions') {
      if (m === 'POST' && P.length === 1) {
        const cu = S.customers[b.customer], pl = S.plans[b.plan];
        if (!cu || !pl) return err(res, 400, 'invalid_id', 'bad');
        const s = { id: id('sub'), object: 'subscription', customer: cu.id, plan: pl, status: 'active', metadata: meta(b), current_period_end: S.now + 2592000 };
        const c = charge(cu.id, pl.amount, { subscription: s.id });
        if (!c) return err(res, 402, 'card_declined', 'declined');
        S.subs[s.id] = s; return ok(res, s);
      }
      const s = S.subs[P[1]]; if (!s) return err(res, 404, 'not_found', 'no sub');
      if (m === 'GET') return ok(res, s);
      if (m === 'DELETE') { delete S.subs[s.id]; return ok(res, { id: s.id, deleted: true }); }
      if (P[2] === 'cancel') { s.status = 'canceled'; return ok(res, s); }
      if (P[2] === 'resume') { s.status = 'active'; return ok(res, s); }
    }
    if (P[0] === 'charges') {
      if (m === 'GET' && P.length === 1) {
        let list = Object.values(S.charges).filter((c) => !q.subscription || c.subscription === q.subscription).sort((a, z) => z.created - a.created);
        return ok(res, { object: 'list', data: list.slice(0, Number(q.limit || 10)), count: list.length });
      }
      if (m === 'POST' && P.length === 1) {
        const cu = S.customers[b.customer]; if (!cu) return err(res, 400, 'invalid_id', 'no customer');
        const c = charge(cu.id, Number(b.amount), { description: b.description, metadata: meta(b) });
        return c ? ok(res, c) : err(res, 402, 'card_declined', 'declined');
      }
      const c = S.charges[P[1]]; if (!c) return err(res, 404, 'not_found', 'no charge');
      if (m === 'GET') return ok(res, c);
      if (P[2] === 'refund') { c.refunded = true; c.amount_refunded = c.amount; c.refund_reason = b.refund_reason; return ok(res, c); }
    }
    return err(res, 404, 'not_found', `${m} ${url.pathname}`);
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => {
    const base = `http://127.0.0.1:${server.address().port}/v1`;
    resolve({ base, S, close: () => new Promise((r) => server.close(r)), setWebhook: (u) => { webhookUrl = u; } });
  }));
}

// 単独で動かす時：node test/fake-payjp.js 4010 http://127.0.0.1:5001/demo-familetter/asia-northeast1/payjpWebhook
if (import.meta.url === `file://${process.argv[1]}`) {
  startFakePayjp({ port: Number(process.argv[2] || 4010), webhookUrl: process.argv[3] || null }).then((f) => console.log('fake PAY.JP', f.base));
}
