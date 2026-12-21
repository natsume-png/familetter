// ページの画面の動き。
// page/ だけで開くと、自分のページ（写真と手紙を入れる、30日のあいだは消せる、検索に出すかを決める）。
// page/?u=相手のuid で開くと、ほかの人のページ（見る、なりすましを申し立てる、亡くなったことを届け出る）。
import { db, st, whenUser, read, paidAtOf, doc, setDoc, updateDoc, deleteDoc, onSnapshot, collection, query, where, getDocs, serverTimestamp, ref, uploadBytes, getDownloadURL, deleteObject, $, esc, toast } from '../honnin/fb.js';
import * as H from '../honnin/logic.js';

const q = new URLSearchParams(location.search);
const views = ['login', 'none', 'mine', 'other'];
function view(v) { $('#loading').hidden = true; views.forEach(x => { $('#v-' + x).hidden = x !== v; }); document.documentElement.dataset.view = v; }
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now()).replace(/-/g, '').slice(0, 20);
const UNDO_MS = 15000;

async function photoUrl(path) { try { return await getDownloadURL(ref(st, path)); } catch (e) { return ''; } }

// 写真と手紙を1つずつ、カードにする。mine の時は、消せるかどうかと、削除のボタンを出す。
async function card(it, { mine, verified, onDelete, onReport }) {
  const li = document.createElement('li');
  li.className = 'item';
  li.dataset.id = it.id;
  let top = '';
  if (it.kind === 'photo') {
    const url = await photoUrl(it.path);
    top = `<div class="ph" role="img" aria-label="${esc(it.text || '写真')}" style="background-image:url('${esc(url)}')"></div>` + (it.text ? `<div class="cap">${esc(it.text)}</div>` : '');
  } else {
    top = `<div class="letter">${esc(it.text)}</div>`;
  }
  let foot = '';
  if (mine) {
    const s = H.itemState(it, Date.now(), verified);
    const delBtn = s.state === 'locked' ? '' : '<button type="button" class="btn danger del">🗑 削除</button>';
    if (it.hidden) foot = `<div class="st hid"><span>⚠</span><span class="msg">なりすましの申し立てがあったため、ほかの人には見えていません。</span>${delBtn}</div>`;
    else if (s.state === 'locked') foot = `<div class="st lock"><span>🔒</span><span class="msg">100年保管に移りました。</span></div>`;
    else if (s.state === 'waiting') foot = `<div class="st wait"><span class="msg">本人確認が済むと、100年保管に移ります。</span><button type="button" class="btn danger del">🗑 削除</button></div>`;
    else foot = `<div class="st"><span class="msg">あと${s.daysLeft}日は消せます（${esc(H.jpDate(H.lockAtOf(it)))}に100年保管へ）</span><button type="button" class="btn danger del">🗑 削除</button></div>`;
  } else {
    foot = `<div class="rep"><button type="button" class="linkbtn rep-btn" style="font-size:13px">なりすましを申し立てる</button></div>`;
  }
  li.innerHTML = top + foot;
  const del = li.querySelector('.del');
  if (del) del.onclick = () => onDelete(it, li);
  const rep = li.querySelector('.rep-btn');
  if (rep) rep.onclick = () => onReport(it);
  return li;
}

function countText(items) {
  const p = items.filter(x => x.kind === 'photo').length, l = items.filter(x => x.kind === 'letter').length;
  return `写真${p}枚、手紙${l}通`;
}

// JPEG にして、長い辺を1600ピクセルまで小さくする（docs/index.html の日誌の写真と同じ）。
async function toJpeg(file) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  for (const qual of [0.85, 0.7, 0.55]) {
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', qual));
    if (b && b.size < 2 * 1024 * 1024) return b;
  }
  throw new Error('too-big');
}

// ---------------- 自分のページ ----------------
async function mine(uid) {
  view('mine');
  $('#where').textContent = '自分のページ';
  const verified = !!(await read(`verified/${uid}`));
  let page = await read(`pages/${uid}`);
  const req = (await read(`users/${uid}/honnin/request`)) || {};
  const closed = page && page.status === 'deceased';

  if (page) {
    $('#m-title').textContent = page.title || H.pageTitle(page.name, page.birthYear);
    $('#m-sub').textContent = page.maiden ? `旧姓：${page.maiden}` : '';
    $('#m-seal').hidden = false;
  } else {
    const n = H.normalizeName((req.sei || '') + (req.mei || ''));
    $('#m-title').textContent = n || 'あなたのページ';
    $('#m-sub').textContent = '本人確認がまだのため、名前に生まれた年が付いていません。';
  }
  $('#m-cta').hidden = verified;
  $('#closed').hidden = !closed;
  $('#add').hidden = !!closed;

  // 本人確認の期限（お金を払った人）
  if (!verified) {
    const paidAt = await paidAtOf(uid);
    if (paidAt) {
      const deadline = H.verifyDeadline(paidAt), left = H.daysUntil(deadline, Date.now());
      $('#due').hidden = false;
      $('#due .body').innerHTML = left > 0 ? `<b>${esc(H.jpDate(deadline))}までに本人確認をしてください（あと${left}日）。</b><p>本人確認が済むと、写真と手紙が100年保管に移ります。</p>` : `<b>本人確認の期限（${esc(H.jpDate(deadline))}）を過ぎています。</b><p>本人確認が済むまで、写真と手紙は100年保管に移りません。</p>`;
    }
  }

  // 亡くなったという届け出への返事
  if (page && page.status !== 'deceased') {
    const dr = await read(`deathReports/${uid}`);
    if (dr) {
      const by = H.toMs(dr.createdAt) + H.DEATH_WAIT_DAYS * H.DAY;
      const box = $('#death');
      box.hidden = false;
      box.querySelector('.body').innerHTML = `<b>あなたが亡くなったという届け出がありました（届け出た人の関係：${esc(dr.relation)}）。</b><p>${esc(H.jpDate(by))}までに返事が無いと、このページは閉じられ、写真も手紙も足せなくなります。</p><button type="button" class="btn small" style="background:var(--ai);color:#fff" id="alive">私は生きています（届け出を取り消す）</button>`;
      $('#alive').onclick = async () => {
        try { await deleteDoc(doc(db, `deathReports/${uid}`)); box.hidden = true; toast('届け出を取り消しました。このページは、今までどおり使えます。'); }
        catch (e) { toast('取り消せませんでした。もう一度押してください。'); }
      };
    }
  }

  // 検索に出すかどうかと、旧姓
  if (page) {
    $('#m-settings').hidden = false;
    const sw = $('#m-listed');
    const sub = () => { $('#m-listed-sub').textContent = sw.checked ? '今は、検索に出ています。' : '今は、あなたにしか見えません。'; };
    sw.checked = !!page.listed; sw.disabled = !!closed; sub();
    sw.onchange = async () => {
      const want = sw.checked; sub();
      try {
        await updateDoc(doc(db, `pages/${uid}`), { listed: want });
        toast(want ? '検索に出すようにしました。' : '検索に出さないようにしました。', { label: '取り消す', onClick: async () => { sw.checked = !want; sub(); await updateDoc(doc(db, `pages/${uid}`), { listed: !want }); } });
      } catch (e) { sw.checked = !want; sub(); toast('切りかえられませんでした。もう一度押してください。'); }
    };
    const md = $('#m-maiden');
    md.value = page.maiden || ''; md.disabled = !!closed;
    let t = null;
    md.oninput = () => {
      clearTimeout(t);
      $('#m-maiden-hint').textContent = '保存しています…';
      t = setTimeout(async () => {
        try {
          await updateDoc(doc(db, `pages/${uid}`), { maiden: H.normalizeName(md.value) });
          $('#m-maiden-hint').textContent = '保存しました。';
          $('#m-sub').textContent = md.value.trim() ? `旧姓：${H.normalizeName(md.value)}` : '';
        } catch (e) { $('#m-maiden-hint').textContent = '保存できませんでした。インターネットにつながっているかを確かめてください。'; }
      }, 600);
    };
  }

  // 写真と手紙の一覧。消す時は、15秒のあいだ「取り消す」で元にもどせる。
  const pendingDel = new Set();
  let items = [];
  const render = async () => {
    const shown = items.filter(x => !pendingDel.has(x.id)).sort((a, b) => H.toMs(b.createdAt) - H.toMs(a.createdAt));
    const ul = $('#m-items');
    const cards = await Promise.all(shown.map(it => card(it, { mine: true, verified, onDelete })));
    ul.replaceChildren(...cards);
    $('#m-count').textContent = shown.length ? countText(shown) : '';
    $('#m-empty').hidden = shown.length > 0 || !!closed;
  };
  function onDelete(it) {
    pendingDel.add(it.id); render();
    const timer = setTimeout(async () => {
      try {
        await deleteDoc(doc(db, `pages/${uid}/items/${it.id}`));
        if (it.path) { try { await deleteObject(ref(st, it.path)); } catch (e) {} }
      } catch (e) {
        pendingDel.delete(it.id); render();
        toast('消せませんでした。100年保管に移った物は、消せません。');
      }
    }, UNDO_MS);
    toast(it.kind === 'photo' ? '写真を削除しました。' : '手紙を削除しました。', { label: '取り消す', ms: UNDO_MS, onClick: () => { clearTimeout(timer); pendingDel.delete(it.id); render(); } });
  }
  onSnapshot(collection(db, `pages/${uid}/items`), snap => {
    items = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.createdAt);
    render();
  }, () => toast('写真と手紙を読みこめませんでした。画面を開き直してください。'));

  // 手紙を書く
  const lf = $('#letter-form'), lt = $('#letter-text'), LKEY = 'fl_page_letter_draft';
  lt.value = localStorage.getItem(LKEY) || '';
  lt.oninput = () => localStorage.setItem(LKEY, lt.value);
  $('#add-letter').onclick = () => { $('#photo-form').hidden = true; lf.hidden = false; lt.focus(); };
  $('#letter-cancel').onclick = () => { lf.hidden = true; };
  lf.onsubmit = async ev => {
    ev.preventDefault();
    const text = lt.value.trim();
    if (!text) { lt.focus(); toast('手紙の文を入れてください。'); return; }
    const id = newId();
    try {
      await setDoc(doc(db, `pages/${uid}/items/${id}`), { kind: 'letter', text, createdAt: serverTimestamp(), hidden: false });
      lt.value = ''; localStorage.removeItem(LKEY); lf.hidden = true;
      toast('手紙を入れました。30日のあいだは消せます。');
    } catch (e) { toast('手紙を入れられませんでした。もう一度「手紙を入れる」を押してください。'); }
  };

  // 写真を入れる
  const pf = $('#photo-form'), file = $('#photo-file');
  let blob = null;
  const pick = () => file.click();
  $('#add-photo').onclick = pick; $('#empty-photo').onclick = pick;
  file.onchange = async () => {
    const f = file.files && file.files[0];
    file.value = '';
    if (!f) return;
    try { blob = await toJpeg(f); } catch (e) { toast('この写真は読みこめませんでした。JPEG か PNG の写真を選んでください。'); return; }
    $('#photo-preview').src = URL.createObjectURL(blob);
    lf.hidden = true; pf.hidden = false; $('#photo-cap').focus();
  };
  $('#photo-cancel').onclick = () => { pf.hidden = true; blob = null; };
  pf.onsubmit = async ev => {
    ev.preventDefault();
    if (!blob) return;
    const id = newId(), path = `pages/${uid}/items/${id}.jpg`;
    const btn = $('#photo-save'); btn.disabled = true; btn.textContent = '入れています…';
    try {
      await uploadBytes(ref(st, path), blob, { contentType: 'image/jpeg' });
      await setDoc(doc(db, `pages/${uid}/items/${id}`), { kind: 'photo', path, text: $('#photo-cap').value.trim(), createdAt: serverTimestamp(), hidden: false });
      pf.hidden = true; blob = null; $('#photo-cap').value = '';
      toast('写真を入れました。30日のあいだは消せます。');
    } catch (e) {
      try { await deleteObject(ref(st, path)); } catch (e2) {}
      toast('写真を入れられませんでした。もう一度「写真を入れる」を押してください。');
    }
    btn.disabled = false; btn.textContent = '写真を入れる';
  };
}

// ---------------- ほかの人のページ ----------------
async function other(me, uid) {
  const page = await read(`pages/${uid}`);
  if (!page) { view('none'); return; }
  view('other');
  $('#where').textContent = page.title;
  $('#o-title').textContent = page.title;
  $('#o-sub').textContent = page.maiden ? `旧姓：${page.maiden}` : '';
  $('#o-closed').hidden = page.status !== 'deceased';
  let items = [];
  try {
    const s = await getDocs(query(collection(db, `pages/${uid}/items`), where('hidden', '==', false)));
    items = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => H.toMs(b.createdAt) - H.toMs(a.createdAt));
  } catch (e) {}
  const rf = $('#report-form'), rt = $('#report-text');
  let target = null;
  const openReport = it => {
    target = it;
    $('#report-head').textContent = it ? (it.kind === 'photo' ? 'この写真のなりすましを申し立てる' : 'この手紙のなりすましを申し立てる') : 'このページのなりすましを申し立てる';
    $('#dead-form').hidden = true; rf.hidden = false; rf.scrollIntoView({ block: 'center' }); rt.focus();
  };
  const cards = await Promise.all(items.map(it => card(it, { mine: false, onReport: openReport })));
  $('#o-items').replaceChildren(...cards);
  $('#o-count').textContent = items.length ? countText(items) : '';
  $('#o-empty').hidden = items.length > 0;
  $('#o-report-page').onclick = () => openReport(null);
  $('#report-cancel').onclick = () => { rf.hidden = true; };
  rf.onsubmit = async ev => {
    ev.preventDefault();
    const reason = rt.value.trim();
    if (!reason) { rt.focus(); toast('どこが、なりすましかを書いてください。'); return; }
    const id = newId();
    try {
      await setDoc(doc(db, `reports/${id}`), { reporter: me, pageUid: uid, itemId: target ? target.id : null, reason, createdAt: serverTimestamp() });
      rf.hidden = true; rt.value = '';
      toast('申し立てを受け付けました。', { label: '取り消す', ms: UNDO_MS, onClick: async () => { try { await deleteDoc(doc(db, `reports/${id}`)); toast('申し立てを取り消しました。'); } catch (e) { toast('取り消せませんでした。'); } } });
    } catch (e) { toast('申し立てを送れませんでした。もう一度「申し立てを送る」を押してください。'); }
  };

  // 亡くなったことの届け出は、本人確認をした人だけが出せる。
  const meVerified = !!(await read(`verified/${me}`));
  const df = $('#dead-form');
  $('#o-dead').hidden = !meVerified || page.status !== 'alive';
  $('#o-dead').onclick = () => { rf.hidden = true; df.hidden = false; df.scrollIntoView({ block: 'center' }); };
  $('#dead-cancel').onclick = () => { df.hidden = true; };
  df.onsubmit = async ev => {
    ev.preventDefault();
    const rel = $('#dead-rel').value;
    $('#dead-err').hidden = !!rel;
    if (!rel) { $('#dead-rel').focus(); return; }
    try {
      await setDoc(doc(db, `deathReports/${uid}`), { reporter: me, relation: rel, createdAt: serverTimestamp() });
      df.hidden = true; $('#o-dead').hidden = true;
      toast('届け出を受け付けました。', { label: '取り消す', ms: UNDO_MS, onClick: async () => { try { await deleteDoc(doc(db, `deathReports/${uid}`)); $('#o-dead').hidden = false; toast('届け出を取り消しました。'); } catch (e) { toast('取り消せませんでした。'); } } });
    } catch (e) { toast('届け出を送れませんでした。すでに届け出があるかもしれません。'); }
  };
}

async function main() {
  const user = await whenUser();
  if (!user) { view('login'); return; }
  const u = q.get('u');
  if (u && u !== user.uid) await other(user.uid, u);
  else await mine(user.uid);
}
main();
