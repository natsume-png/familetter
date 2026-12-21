// PAY.JP（ペイドットジェーピー。クレジットカードの支払いを受け付ける会社）の API（プログラムから PAY.JP に頼みごとをする窓口）を呼ぶ部品。
// 説明書：https://docs.pay.jp/v1/api/
// - 認証は、秘密鍵（sk_ で始まる文字列）を、HTTP の Basic 認証のユーザー名に入れる（パスワードは空）。
// - 送る中身は、form の形（a=1&b=2）。metadata は metadata[uid]=... の形。
// - 試験では、base に、にせものの PAY.JP のアドレスを渡す。

export const API_BASE = 'https://api.pay.jp/v1';

function form(params, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(params || {})) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') form(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

export class PayjpError extends Error {
  constructor(status, body) {
    const e = (body && body.error) || {};
    super(e.message || `PAY.JP ${status}`);
    this.status = status;
    this.code = e.code || '';          // 例：card_declined（カード会社が支払いを断った）
    this.type = e.type || '';
  }
}

export function client({ secret, base = API_BASE, fetchImpl = globalThis.fetch }) {
  if (!secret) throw new Error('PAYJP_SECRET_KEY が設定されていません');
  const auth = 'Basic ' + Buffer.from(secret + ':').toString('base64');
  async function call(method, path, params) {
    const body = method === 'GET' ? null : form(params).toString();
    const qs = method === 'GET' && params ? '?' + form(params).toString() : '';
    const res = await fetchImpl(base + path + qs, {
      method,
      headers: { Authorization: auth, ...(body !== null ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
      body,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new PayjpError(res.status, json);
    return json;
  }
  return {
    getCustomer: (id) => call('GET', `/customers/${encodeURIComponent(id)}`).catch((e) => { if (e.status === 404) return null; throw e; }),
    createCustomer: (p) => call('POST', '/customers', p),
    // カードを足して、いつも使うカード（default_card）にする
    addCard: async (customer, token) => {
      const card = await call('POST', `/customers/${encodeURIComponent(customer)}/cards`, { card: token });
      await call('POST', `/customers/${encodeURIComponent(customer)}`, { default_card: card.id });
      return card;
    },
    getToken: (id) => call('GET', `/tokens/${encodeURIComponent(id)}`),
    getPlan: (id) => call('GET', `/plans/${encodeURIComponent(id)}`).catch((e) => { if (e.status === 404) return null; throw e; }),
    createPlan: (p) => call('POST', '/plans', p),
    createSubscription: (p) => call('POST', '/subscriptions', p),
    getSubscription: (id) => call('GET', `/subscriptions/${encodeURIComponent(id)}`).catch((e) => { if (e.status === 404) return null; throw e; }),
    // cancel：今の期間の終わりで止まる。期間の終わりまでは resume で元にもどせる
    cancelSubscription: (id) => call('POST', `/subscriptions/${encodeURIComponent(id)}/cancel`),
    resumeSubscription: (id) => call('POST', `/subscriptions/${encodeURIComponent(id)}/resume`),
    deleteSubscription: (id) => call('DELETE', `/subscriptions/${encodeURIComponent(id)}`),
    listCharges: (p) => call('GET', '/charges', p),
    getCharge: (id) => call('GET', `/charges/${encodeURIComponent(id)}`),
    createCharge: (p) => call('POST', '/charges', p),
    refund: (id, reason) => call('POST', `/charges/${encodeURIComponent(id)}/refund`, { refund_reason: reason }),
  };
}
