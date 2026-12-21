/* 本物の支払い（PAY.JP。クレジットカードの支払いを受け付ける会社）の画面の部品。
   Firestore の config/payment が { mode:'payjp', publicKey:'pk_...' } の時だけ動き、window.__flPay を置く。
   それ以外の時は何もしない（料金の画面 plan.js は、試しの支払いのまま動く）。
   - カードの番号は、PAY.JP の部品（https://js.pay.jp/v2/pay.js）の入力欄に入れる。カードの番号は、Familetter のサーバーを通らない。
   - カードを登録する時は、3Dセキュア（カード会社の画面で、カードの持ち主かを確かめる仕組み）をする。
   - お金を動かすのは、サーバー（functions/index.js の payjpPay など）。支払いの記録 users/{uid}/meta/plan も、サーバーが書く。 */
import { getFirestore, doc, getDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-functions.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

const F = window.__flFb;
if (F && F.fs) start(F.fs.app).catch(e => console.error('payjp', e));

async function start(app) {
  const fs = getFirestore(app);
  let conf = null;
  try { const s = await getDoc(doc(fs, 'config/payment')); conf = s.exists() ? s.data() : null; } catch (e) { conf = null; }
  if (!conf || conf.mode !== 'payjp' || !conf.publicKey) return;
  const fns = getFunctions(app, 'asia-northeast1');
  const call = (name, data) => httpsCallable(fns, name)(data).then(r => r.data);
  const auth = getAuth(app);

  let card = null, last = null, watching = null;
  function watch() {
    const u = F.user; if (!u || watching === u.uid) return;
    watching = u.uid;
    onSnapshot(doc(fs, 'users/' + u.uid + '/meta/payjp'), s => { const d = s.exists() ? s.data() : {}; card = d.card && d.card.last4 ? d.card : null; if (window.__flPlan) window.__flPlan.refresh(); }, () => {});
  }

  /* ---------- カードを入れる画面 ---------- */
  let lib = null;
  function loadLib() {
    if (lib) return lib;
    lib = new Promise((ok, ng) => {
      if (window.Payjp) return ok(window.Payjp);
      const s = document.createElement('script'); s.src = 'https://js.pay.jp/v2/pay.js';
      s.onload = () => ok(window.Payjp); s.onerror = () => { lib = null; ng(Object.assign(new Error('PAY.JP の部品を読みこめませんでした。'), { code: 'payjp-load' })); };
      document.head.append(s);
    });
    return lib;
  }
  const h = (tag, props, ...kids) => { const e = document.createElement(tag); for (const k in (props || {})) { const v = props[k]; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v); } kids.flat().forEach(c => c && e.append(c)); return e; };
  function style() {
    if (document.getElementById('pj-css')) return;
    document.head.append(h('style', { id: 'pj-css', text: `
#pj-over{position:fixed;inset:0;background:rgba(20,16,12,.55);z-index:1100;display:flex;align-items:flex-end;justify-content:center}
#pj-over[hidden]{display:none}
.pj{background:#fff;width:100%;max-width:520px;border-radius:18px 18px 0 0;padding:20px 20px 28px;box-sizing:border-box;max-height:92vh;overflow:auto}
@media(min-width:700px){#pj-over{align-items:center}.pj{border-radius:18px}}
.pj .ph{display:flex;justify-content:space-between;align-items:center;gap:12px}.pj h2{font-size:20px;margin:0}
.pj .px{background:none;border:1px solid #ccc;border-radius:999px;padding:6px 12px;font-size:14px;cursor:pointer}
.pj .what{margin:14px 0 4px;font-size:15px}.pj .what b{font-size:22px;display:block;margin-top:2px}
.pj label{display:block;font-size:14px;font-weight:bold;margin:16px 0 6px}
.pj input{width:100%;box-sizing:border-box;font-size:17px;padding:12px;border:1px solid #bbb;border-radius:10px}
.pj #pj-card{border:1px solid #bbb;border-radius:10px;padding:14px 12px;min-height:22px}
.pj .note{font-size:13px;color:#555;margin:6px 0 0;line-height:1.6}
.pj .go{display:block;width:100%;margin-top:20px;padding:16px;font-size:18px;font-weight:bold;border:0;border-radius:12px;background:#e0457b;color:#fff;cursor:pointer}
.pj .go[disabled]{background:#bbb;cursor:default}
.pj .err{color:#c0242b;font-size:14px;margin:10px 0 0;min-height:1em}
.pj .lock{font-size:12px;color:#666;margin-top:12px;text-align:center}` }));
  }
  /* カードを入れてもらい、3Dセキュアを済ませた token（カードの番号の代わりの文字列）を返す。閉じたら code 'cancelled' の失敗にする */
  function askCard(title, what, label) {
    return new Promise(async (resolve, reject) => {
      style();
      let Payjp;
      try { Payjp = await loadLib(); } catch (e) { reject(e); return; }
      const payjp = Payjp(conf.publicKey, { threeDSecureWorkflow: 'iframe' });
      const over = h('div', { id: 'pj-over' });
      const err = h('p', { class: 'err', role: 'alert' });
      const name = h('input', { id: 'pj-name', autocomplete: 'cc-name', placeholder: '例：TARO YAMADA', 'aria-describedby': 'pj-name-note' });
      const go = h('button', { class: 'go', type: 'button', text: label });
      const done = (fn, v) => { over.remove(); document.removeEventListener('keydown', esc); fn(v); };
      const cancel = () => done(reject, Object.assign(new Error('cancelled'), { code: 'cancelled' }));
      const esc = e => { if (e.key === 'Escape') cancel(); };
      const box = h('div', { class: 'pj', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        h('div', { class: 'ph' }, h('h2', { text: title }), h('button', { class: 'px', type: 'button', text: '×　閉じる', onclick: cancel })),
        what ? h('p', { class: 'what' }, what) : null,
        h('label', { text: 'カードの番号、有効期限、セキュリティコード' }), h('div', { id: 'pj-card' }),
        h('label', { for: 'pj-name', text: 'カードに書いてある名前（ローマ字）' }), name,
        h('p', { class: 'note', id: 'pj-name-note', text: 'このあと、カード会社の画面が出て、カードの持ち主かを確かめることがあります。' }),
        err, go,
        h('p', { class: 'lock', text: 'カードの番号は PAY.JP が預かります。Familetter には届きません。' }));
      over.append(box); document.body.append(over);
      over.addEventListener('click', e => { if (e.target === over) cancel(); });
      document.addEventListener('keydown', esc);
      name.addEventListener('input', () => { err.textContent = ''; });
      const el = payjp.elements().create('card');
      el.mount('#pj-card');
      go.addEventListener('click', async () => {
        err.textContent = '';
        if (!name.value.trim()) { err.textContent = 'カードに書いてある名前を、ローマ字で入れてください。'; name.focus(); return; }
        go.disabled = true; go.textContent = 'カードを確かめています…';
        try {
          const email = (auth.currentUser && auth.currentUser.email) || undefined;
          const r = await payjp.createToken(el, { three_d_secure: true, card: { name: name.value.trim(), email } });
          if (r.error) throw r.error;
          done(resolve, r.id);
        } catch (e) {
          go.disabled = false; go.textContent = label;
          err.textContent = (e && e.message ? e.message + ' ' : '') + 'カードの番号と有効期限を確かめて、もう一度押してください。';
        }
      });
    });
  }

  const yen = n => n.toLocaleString('ja-JP') + '円';
  const PRICE = { monthly: ['月払い', 380], lump: ['一括払い', 82080], addVideo: ['動画を1分足す', 100], addPhoto: ['写真を15枚足す', 100], aiMonthly: ['AIと一緒に自分史を作る機能（月払い）', 300], aiLump: ['AIと一緒に自分史を作る機能（一括払い）', 64800] };
  const wrap = p => p.then(r => ({ write: () => r.plan }));

  window.__flPay = {
    mode: 'payjp',
    /* 登録したカード（{brand,last4}）。無ければ null */
    card() { watch(); return card; },
    async pay(item) {
      watch();
      let token = null;
      if (!card) {
        const [n, y] = PRICE[item];
        token = await askCard('カードを登録して払う', [document.createTextNode(n), h('b', { text: yen(y) + (item.endsWith('onthly') ? '（毎月）' : '') })], yen(y) + 'を払う');
      }
      const r = await call('payjpPay', { item, token });
      last = { type: 'pay', payId: r.payId };
      return { write: () => r.plan };
    },
    refund(payId) { last = null; return wrap(call('payjpRefund', { payId })); },
    stop(kind) { last = { type: 'stop', kind }; return wrap(call('payjpStop', { kind })); },
    /* 「取り消す」を押した時。直前が支払いなら返金、直前が「月払いをやめる」なら元にもどす */
    restore() {
      const l = last; last = null;
      if (l && l.type === 'pay') return wrap(call('payjpRefund', { payId: l.payId }));
      if (l && l.type === 'stop') return wrap(call('payjpResume', { kind: l.kind }));
      return Promise.reject(Object.assign(new Error('nothing'), { code: 'nothing' }));
    },
    /* カードを変える。お金は動かない */
    async changeCard() {
      const token = await askCard('カードを変える', null, 'このカードに変える');
      const r = await call('payjpCard', { token });
      return { write: () => r.plan };
    },
  };
  /* ログインしたら、登録したカードの記録を見はじめる */
  const t = setInterval(() => { if (F.user) { clearInterval(t); watch(); } }, 500);
  window.dispatchEvent(new Event('fl-pay-ready'));
}
