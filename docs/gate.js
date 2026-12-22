/* 公開前の鍵。Familetter は、いまは公開していない。
   決めたメールアドレス（夏目はんのアカウント）でログインした人にだけ、ページを見せる。ほかの人には「準備中」の画面だけを出す。
   ・メールアドレスは、そのまま書かずに、SHA-256（文字を、元に戻せない64文字の印に変える計算）の印で書いてある。
   ・ログインの状態は、Firebase のログインの部品が、ブラウザの中（IndexedDB）に残した記録を読む。
   ・トップページの「#login」と、ログインのメールのリンクから来た時だけ、ログインの画面を出す。決めたメールアドレスでない時は、ログインのメールを送らない。
   ・各ページの <head> のいちばん上で、この部品を読みこむ。公開する時は、各ページから、この部品を読みこむ1行を消す。
   ・自分のパソコン（localhost）で試す時は、鍵をかけない。 */
(function () {
  var H = location.hostname;
  if (H === 'localhost' || H === '127.0.0.1') return;
  var ALLOW = [
    '487284ea7ae32293bff0d9e6e6437e0a49c70d14d9f3b69123839cf5c42ebaad',
    '84ae313a05528fd9873f54f0d9f78424d488ca4b753c73ec3a4aab7123fb9904',
    '99d29e0d5f2cf798179b3fea70e7230b73089b1ee491f0dadf6da60a524764ab'
  ];
  var KEY = 'firebase:authUser:AIzaSyCN8Yuz3pdbYKhLQPv8cw31hHcpcwNaSEo:[DEFAULT]';
  var me = document.currentScript && document.currentScript.src;
  var ROOT = me ? me.replace(/gate\.js(\?.*)?$/, '') : location.origin + '/';
  var de = document.documentElement;
  var isTop = (location.href.split(/[?#]/)[0].replace(/index\.html$/, '')) === ROOT;
  var loginMode = isTop && (location.hash === '#login' || /[?&]oobCode=/.test(location.search));

  var css = document.createElement('style');
  css.textContent =
    'html.fl-locked{overflow:hidden!important}html.fl-locked body{visibility:hidden!important}' +
    '#fl-gate{position:fixed;inset:0;z-index:2147483647;visibility:visible;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:28px;padding:24px;box-sizing:border-box;' +
    'background:#f4f0ea;color:#3b2a20;font-family:"Zen Maru Gothic","Hiragino Maru Gothic ProN","Hiragino Kaku Gothic ProN","Yu Gothic",Meiryo,sans-serif;text-align:center}' +
    '#fl-gate .ph{width:min(560px,100%);aspect-ratio:2/1;border-radius:20px;background:#e8e0d4 center/cover no-repeat;box-shadow:0 18px 40px rgba(59,42,32,.18)}' +
    '#fl-gate img.lg{height:44px;width:auto}' +
    '#fl-gate h1{margin:0;font-size:clamp(22px,4.4vw,34px);letter-spacing:.08em;font-weight:700}' +
    '#fl-gate p{margin:0;font-size:15px;color:#7a6656}' +
    '#fl-gate a.in{display:inline-flex;align-items:center;min-height:44px;padding:0 18px;color:#7a6656;font-size:14px;text-decoration:underline}' +
    '.fl-gate-msg{margin:10px 0 0;padding:10px 12px;border-radius:10px;background:#fdecea;color:#a3261b;font-size:14px;line-height:1.6}';
  (document.head || de).appendChild(css);

  var meta = document.createElement('meta');
  meta.name = 'robots'; meta.content = 'noindex,nofollow';
  (document.head || de).appendChild(meta);

  if (!loginMode) de.classList.add('fl-locked');

  function screen() {
    if (document.getElementById('fl-gate')) return;
    var g = document.createElement('div');
    g.id = 'fl-gate'; g.setAttribute('role', 'main');
    g.innerHTML = '<div class="ph" style="background-image:url(' + ROOT + 'slide/photos/01.jpg)"></div>' +
      '<img class="lg" src="' + ROOT + 'slide/logo.png" alt="Familetter">' +
      '<div><h1>ただいま準備中です</h1><p style="margin-top:12px">公開まで、もうしばらくお待ちください。</p></div>' +
      '<a class="in" href="' + ROOT + '#login">関係者のログイン</a>';
    de.appendChild(g);
    document.title = 'Familetter（準備中）';
  }
  function unscreen() { var g = document.getElementById('fl-gate'); if (g) g.remove(); }

  function hash(s) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s || '').trim().toLowerCase())).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    });
  }
  function readUser() {
    return new Promise(function (res) {
      var rq;
      try { rq = indexedDB.open('firebaseLocalStorageDb'); } catch (e) { return res(null); }
      rq.onupgradeneeded = function (e) { try { e.target.transaction.abort(); } catch (x) {} };
      rq.onerror = function () { res(null); };
      rq.onsuccess = function () {
        var db = rq.result;
        try {
          var g = db.transaction('firebaseLocalStorage', 'readonly').objectStore('firebaseLocalStorage').get(KEY);
          g.onsuccess = function () { db.close(); res(g.result && g.result.value || null); };
          g.onerror = function () { db.close(); res(null); };
        } catch (e) { db.close(); res(null); }
      };
    });
  }
  function allowed(u) {
    if (!u || !u.email || u.emailVerified !== true) return Promise.resolve(false);
    return hash(u.email).then(function (h) { return ALLOW.indexOf(h) >= 0; });
  }

  var opened = false;
  function check() {
    return readUser().then(allowed).then(function (ok) {
      if (ok) { opened = true; de.classList.remove('fl-locked'); unscreen(); return; }
      if (loginMode && !opened) return; /* ログインの途中。ログインが済むまで待つ */
      de.classList.add('fl-locked');
      if (document.body) screen(); else document.addEventListener('DOMContentLoaded', screen);
    });
  }
  check();
  setInterval(check, 1500);
  /* トップページの中で「#login」へ移った時（「関係者のログイン」を押した時）は、ログインの画面を見せる */
  window.addEventListener('hashchange', function () {
    if (!isTop || opened) return;
    loginMode = location.hash === '#login';
    if (loginMode) { de.classList.remove('fl-locked'); unscreen(); } else check();
  });

  /* ログインの画面：決めたメールアドレスの時だけ、ログインのメールを送る */
  if (isTop) {
    /* okMail：欄に今入っているメールアドレスが、許可したメールアドレスか（確かめた値と、その時の欄の字） */
    var okMail = false, okFor = null;
    function say(b, text) {
      var old = document.getElementById('fl-gate-msg');
      if (!old) {
        old = document.createElement('p'); old.id = 'fl-gate-msg'; old.className = 'fl-gate-msg'; old.setAttribute('role', 'alert');
        b.parentNode.insertBefore(old, b.nextSibling);
      }
      old.textContent = text;
    }
    document.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('#g-send') : null;
      if (!b || opened) return;
      var input = document.getElementById('g-email');
      var v = input ? input.value : '';
      if (okMail && okFor === v) return; /* 確かめ済みの許可したメールアドレス。ページの仕組みがメールを送る */
      e.preventDefault(); e.stopImmediatePropagation();
      /* 自動入力などで、欄の字を確かめる前に押された時も、ここで確かめてから送る */
      hash(v).then(function (h) {
        okFor = v; okMail = ALLOW.indexOf(h) >= 0;
        if (okMail) { var m = document.getElementById('fl-gate-msg'); if (m) m.remove(); b.click(); }
        else say(b, 'Familetter は、いまは準備中です。このメールアドレスでは、ログインできません。');
      });
    }, true);
  }
})();
