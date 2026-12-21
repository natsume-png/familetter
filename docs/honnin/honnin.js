// 本人確認の画面の動き。
// 開き方：honnin/?purpose=find（「同級生や子孫に見つけてもらう」を押した時）か、honnin/?purpose=pay（お金を払ったあと）。
// back=… を付けると、完了の画面に「前の画面にもどる」のボタンを出す（同じサイトの中のアドレスだけ）。
// デジタル認証アプリから戻ってきた時は、サーバーが ?done=1 か ?error=… を付けてこの画面を開く。
import { auth, db, fns, whenUser, read, paidAtOf, doc, setDoc, updateDoc, httpsCallable, $, esc, toast } from './fb.js';
import * as H from './logic.js';

const q = new URLSearchParams(location.search);
const purpose = q.get('purpose') === 'pay' ? 'pay' : 'find';
// デジタル認証アプリから戻ってくると back= が消えるので、ブラウザのタブの中（sessionStorage）にも覚えておく。
const back = (() => {
  const ok = b => /^(\.\.?\/|\/(?!\/))[^\s]*$/.test(b || '');
  const b = q.get('back');
  if (b !== null) { const v = ok(b) ? b : ''; sessionStorage.setItem('fl_honnin_back', v); return v; }
  const s = sessionStorage.getItem('fl_honnin_back');
  return ok(s) ? s : '';
})();
const DRAFT = 'fl_honnin_draft';
let uid = null;

const screens = ['login', 'name', 'card', 'wait', 'test', 'done', 'error'];
function show(name) {
  $('#loading').hidden = true;
  screens.forEach(s => { $('#s-' + s).hidden = s !== name; });
  const order = { name: 0, card: 1, wait: 1, test: 1, done: 2, error: 1 };
  const i = order[name];
  document.querySelectorAll('#steps li').forEach((li, k) => {
    li.className = i === undefined ? '' : k < i ? 'done' : k === i ? 'now' : '';
    if (k === i) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
  });
  $('#steps').hidden = name === 'login';
  window.scrollTo(0, 0);
  document.documentElement.dataset.screen = name;
}

// 名札の絵を、入れた名前に合わせて書きかえる。
function plate({ name, year, maiden, verified }) {
  const n = H.normalizeName(name);
  $('#plate-name').innerHTML = n ? `${esc(n)}<span class="yr">（${year ? year + '年生まれ' : '生まれた年'}）</span>` : 'あなたの本名<span class="yr">（生まれた年）</span>';
  const m = H.normalizeName(maiden);
  $('#plate-maiden').hidden = !m;
  $('#plate-maiden').textContent = m ? `旧姓：${m}` : '';
  const seal = $('#seal');
  if (verified && !seal.classList.contains('on')) { seal.classList.add('on', 'stamp'); }
  $('#plate-cap').textContent = verified ? 'あなたの名札に、「本人」の印が付きました。' : 'マイナンバーカードで本人確認をすると、名札に「本人」の印が付きます。';
}

// お金を払った人への、本人確認の期限の知らせ。
async function showDue(verified) {
  if (verified) return;
  const paidAt = await paidAtOf(uid);
  if (!paidAt) return;
  const deadline = H.verifyDeadline(paidAt);
  const left = H.daysUntil(deadline, Date.now());
  const box = $('#due');
  box.hidden = false;
  if (left > 0) {
    box.className = 'notice warn';
    box.querySelector('.body').innerHTML = `<b>お支払いありがとうございます。${esc(H.jpDate(deadline))}までに本人確認をしてください（あと${left}日）。</b><p>本人確認が済むと、入れた写真と手紙が、入れた日から30日後に100年保管に移ります。</p>`;
  } else {
    box.className = 'notice bad';
    box.querySelector('.body').innerHTML = `<b>本人確認の期限（${esc(H.jpDate(deadline))}）を過ぎています。</b><p>本人確認が済むまで、入れた写真と手紙は100年保管に移りません。下の手順で、本人確認をしてください。</p>`;
  }
}

// --- 1. 本名 ---
function draft() { try { return JSON.parse(localStorage.getItem(DRAFT)) || {}; } catch (e) { return {}; } }
function fields() { return { sei: $('#sei').value.trim(), mei: $('#mei').value.trim(), maiden: $('#maiden').value.trim() }; }
function onNameInput() {
  const f = fields();
  localStorage.setItem(DRAFT, JSON.stringify(f));
  plate({ name: f.sei + f.mei, maiden: f.maiden });
  ['sei', 'mei'].forEach(k => { if (f[k]) { $('#' + k).removeAttribute('aria-invalid'); $('#' + k + '-err').hidden = true; } });
}
async function submitName(ev) {
  ev.preventDefault();
  const f = fields();
  let bad = null;
  for (const [k, label] of [['sei', '姓'], ['mei', '名']]) {
    const e = $('#' + k + '-err');
    if (!f[k]) { e.textContent = `${label}を入れてください。マイナンバーカードに書いてある${label}と同じにします。`; e.hidden = false; $('#' + k).setAttribute('aria-invalid', 'true'); bad = bad || k; }
  }
  if (bad) { $('#' + bad).focus(); return; }
  try {
    await setDoc(doc(db, `users/${uid}/honnin/request`), { sei: f.sei, mei: f.mei, maiden: f.maiden, at: Date.now() });
  } catch (e) {
    toast('本名を保存できませんでした。インターネットにつながっているかを確かめて、もう一度「次へ」を押してください。');
    return;
  }
  $('#show-name').textContent = `「${H.normalizeName(f.sei + f.mei)}（生まれた年）」${f.maiden ? '、旧姓「' + H.normalizeName(f.maiden) + '」' : ''}`;
  show('card');
}

// --- 2. マイナンバーカード ---
let cancelled = false;
async function start() {
  cancelled = false;
  show('wait');
  try {
    const r = await httpsCallable(fns, 'honninStart')({ purpose });
    if (cancelled) return;
    location.assign(r.data.url);
  } catch (e) {
    if (cancelled) return;
    const code = e && (e.message === 'not-configured' || (e.details && e.details === 'not-configured')) ? 'not-configured' : (e && e.code === 'functions/failed-precondition' ? 'not-configured' : 'network');
    showError(code);
  }
}

const ERRORS = {
  'already-used': ['このマイナンバーカードの方のページは、すでにあります', '1人の方が作れるページは、1つだけです。このマイナンバーカードの方のページは、別のメールアドレスのアカウントで、すでに作られています。前に使ったメールアドレスでログインしてください。心当たりが無い時は、お問い合わせください。'],
  'cancelled': ['本人確認が、途中で取り消されました', 'もう一度やる時は、下の「もう一度やる」を押してください。'],
  'expired': ['時間がたちすぎたため、本人確認を受け付けられませんでした', '下の「もう一度やる」を押して、はじめからやり直してください。'],
  'session': ['本人確認の結果を受け取れませんでした', '下の「もう一度やる」を押して、はじめからやり直してください。'],
  'failed': ['本人確認の結果を受け取れませんでした', '少し時間をおいてから、下の「もう一度やる」を押してください。'],
  'no-claims': ['マイナンバーカードの名前と生年月日を受け取れませんでした', '下の「もう一度やる」を押して、はじめからやり直してください。'],
  'not-configured': ['マイナンバーカードでの本人確認は、準備中です', 'Familetter は、デジタル庁に、デジタル認証アプリを使うための申し込みをしているところです。始まったら、お知らせします。年表づくりは、本人確認をしなくても続けられます。'],
  'network': ['インターネットにつながりませんでした', 'インターネットにつながっているかを確かめて、下の「もう一度やる」を押してください。'],
};
function showError(code) {
  const [t, b] = ERRORS[code] || ERRORS.failed;
  $('#err-title').textContent = t;
  $('#err-body').textContent = b;
  show('error');
}

// --- 3. 完了 ---
async function showDone(stamp) {
  const page = await read(`pages/${uid}`);
  const result = await read(`honninResults/${uid}`);
  if (!page) { showError('failed'); return; }
  plate({ name: page.name, year: page.birthYear, maiden: page.maiden, verified: true });
  if (!stamp) $('#seal').classList.remove('stamp');
  $('#done-title').textContent = page.title || H.pageTitle(page.name, page.birthYear);
  $('#done-lead').textContent = '子孫や同級生が検索すると、この名前で、あなたのページが出ます。住所と、誕生日の月日は、ほかの人には見せません。';
  const diff = $('#done-diff');
  if (result && result.nameMatched === false) {
    diff.hidden = false;
    diff.textContent = `入れた本名「${result.enteredName}」と、マイナンバーカードの名前「${result.cardName}」がちがったため、マイナンバーカードの名前を使いました。`;
  } else diff.hidden = true;
  const sw = $('#listed');
  sw.checked = !!page.listed;
  sw.disabled = page.status === 'deceased';
  const sub = () => { $('#listed-sub').textContent = sw.checked ? '今は、検索に出ています。' : '今は、検索に出ていません。あなたのページは、あなたにしか見えません。'; };
  sub();
  sw.onchange = async () => {
    const want = sw.checked;
    sub();
    try {
      await updateDoc(doc(db, `pages/${uid}`), { listed: want });
      toast(want ? '検索に出すようにしました。' : '検索に出さないようにしました。', { label: '取り消す', onClick: async () => { sw.checked = !want; sub(); await updateDoc(doc(db, `pages/${uid}`), { listed: !want }); } });
    } catch (e) { sw.checked = !want; sub(); toast('切りかえられませんでした。もう一度押してください。'); }
  };
  if (back) { const a = $('#back-link'); a.hidden = false; a.href = back; a.textContent = '前の画面にもどる'; }
  localStorage.removeItem(DRAFT);
  show('done');
}

// --- 試験用 ---
async function testComplete() {
  const b = $('#t-go'); b.disabled = true;
  try {
    const r = await httpsCallable(fns, 'honninTestComplete')({ session: q.get('session'), claims: { name: $('#t-name').value, birthdate: $('#t-birth').value, gender: $('#t-sex').value } });
    if (r.data && r.data.ok) { history.replaceState(null, '', `?purpose=${purpose}&done=1`); await showDone(true); }
    else showError(r.data && r.data.code || 'failed');
  } catch (e) { showError('failed'); }
  b.disabled = false;
}

async function main() {
  if (back) $('#later1').href = back;
  $('#f-name').addEventListener('submit', submitName);
  ['sei', 'mei', 'maiden'].forEach(k => $('#' + k).addEventListener('input', onNameInput));
  $('#go').onclick = start;
  $('#back-name').onclick = () => show('name');
  $('#stop').onclick = () => { cancelled = true; show('card'); };
  $('#retry').onclick = () => { history.replaceState(null, '', `?purpose=${purpose}${back ? '&back=' + encodeURIComponent(back) : ''}`); show('name'); };
  $('#t-go').onclick = testComplete;

  const user = await whenUser();
  if (!user) {
    // ログインが済んだら、家系図の画面（docs/index.html）が、この画面に戻す。
    $('#login-link').onclick = () => { try { localStorage.setItem('fl-next', JSON.stringify({ p: location.pathname + location.search, at: Date.now() })); } catch (e) {} };
    show('login'); return;
  }
  uid = user.uid;
  const verified = !!(await read(`verified/${uid}`));
  showDue(verified);
  if (q.get('error')) { showError(q.get('error')); return; }
  if (verified) { await showDone(q.get('done') === '1'); return; }

  // 前に入れた本名を、入力欄にもどす（画面を閉じても、入れた字は消えない）。
  const saved = (await read(`users/${uid}/honnin/request`)) || {};
  // 年表の画面で入れた本名（users/{uid}/meta/nenpyo の realName）があれば、姓と名の欄に入れておく。
  if (!saved.sei) {
    const nen = (await read(`users/${uid}/meta/nenpyo`)) || {};
    // ログインする前に年表を作った人は、このブラウザの中に保存した年表（familetter-nenpyo-v1）の本名を使う。
    let local = {}; try { local = JSON.parse(localStorage.getItem('familetter-nenpyo-v1') || '{}') || {}; } catch (e) {}
    const parts = String(nen.realName || local.name || '').trim().split(/[\s　]+/).filter(Boolean);
    if (parts.length >= 2) { saved.sei = parts[0]; saved.mei = parts.slice(1).join(''); }
    else if (parts.length === 1) saved.sei = parts[0];
  }
  const d = { ...saved, ...draft() };
  $('#sei').value = d.sei || ''; $('#mei').value = d.mei || ''; $('#maiden').value = d.maiden || '';
  plate({ name: (d.sei || '') + (d.mei || ''), maiden: d.maiden });

  if (q.get('test') === '1' && q.get('session')) {
    $('#t-name').value = (d.sei || '') + (d.mei || '');
    show('test');
    return;
  }
  show('name');
  if (!d.sei) $('#sei').focus();
}
main();
