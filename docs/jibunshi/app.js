/* AIと一緒に作る自分史の画面。
   ログインと保存は、家系図の画面（../index.html）と同じ Firebase（10.14.1）を使う。同じ置き場所なので、家系図の画面でログインしていれば、そのまま使える。
   保存先（Firestore）：users/{uid}/ の下
     jibunshi_answers/{id}   答え。{month:"2026-12", qid, question, kind:"text"|"voice"|"video", text, media, mediaType, photo, ts}
     jibunshi_chapters/{月}  章。{month, title, body, photo, ai:true|false, ts}
     meta/jibunshi           {skipped:[質問のid], photoQs:[{id, q, photo, ts}], title, author}
   読むだけ：meta/plan（ai.paid が true の人だけ使える。料金のスレッドが作る）、meta/nenpyo（年表。年表のスレッドが作る）、meta/app と people（自分の生まれた年）。 */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, collection, doc, setDoc, deleteDoc, onSnapshot, query, limit } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { getStorage, ref, uploadBytes, getDownloadURL, deleteObject } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js";

const F = window.FLJ;
const app = initializeApp({ apiKey: "AIzaSyCN8Yuz3pdbYKhLQPv8cw31hHcpcwNaSEo", authDomain: "gosenzosama-sns.firebaseapp.com", projectId: "gosenzosama-sns", storageBucket: "gosenzosama-sns.firebasestorage.app", messagingSenderId: "437212787290", appId: "1:437212787290:web:593e1d6fb188440079de63" });
const auth = getAuth(app), fs = getFirestore(app), st = getStorage(app);
const $ = s => document.querySelector(s);
function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'text') e.textContent = v; else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
  }
  kids.flat().forEach(c => { if (c != null && c !== false) e.append(c); });
  return e;
}
const ICON = {
  pen: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>'
};
const ibtn = (cls, icon, text, on) => { const b = el('button', { type: 'button', class: 'btn ' + cls, onclick: on }); b.innerHTML = ICON[icon] || ''; b.append(text); return b; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clone = o => JSON.parse(JSON.stringify(o));
const nowMonth = () => F.monthKey(new Date(window.__flNow || Date.now()));
const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} } };

/* ---------- 状態 ---------- */
const S = { user: null, base: '', plan: null, meta: {}, answers: {}, chapters: {}, profile: {}, got: {} };
let selfId = null, selfSub = null, question = null, mode = 'text', writing = {}, autoDone = false;

/* ---------- 知らせと、取り消し ---------- */
let toastT = null, undoFn = null;
function toast(text, undo, ms) {
  clearTimeout(toastT); if (undoFn && undoFn.done) undoFn.done(); undoFn = undo || null;
  $('#toast-t').textContent = text; $('#toast-undo').hidden = !undo; $('#toast').hidden = false;
  toastT = setTimeout(() => { $('#toast').hidden = true; const u = undoFn; undoFn = null; if (u && u.done) u.done(); }, ms || (undo ? 15000 : 6000));
}
$('#toast-undo').addEventListener('click', () => { const u = undoFn; undoFn = null; clearTimeout(toastT); $('#toast').hidden = true; if (u) u(); });

/* ---------- 保存先 ---------- */
const dref = p => doc(fs, S.base + '/' + p);
async function put(p, data) { await setDoc(dref(p), clone(data)); }
async function del(p) { await deleteDoc(dref(p)); }
async function saveMeta(patch) { const m = Object.assign({}, S.meta, patch); S.meta = m; await put('meta/jibunshi', m); }
const paid = () => !!(S.plan && S.plan.ai && S.plan.ai.paid === true);
/* AIを呼べる回数の上限（core.js の LIMITS）。今月の使った量は meta/jibunshi の usage に、章ごとに書いた回数は chapterAI に置く */
const usage = () => F.usageOf(S.meta, nowMonth());
const nowDate = () => new Date(window.__flNow || Date.now());
async function addUsage(kind, n) { const u = usage(); u[kind] = (u[kind] || 0) + n; await saveMeta({ usage: u }); }
/* その月の章を、AIが書くと書き直しになるか（章がある時と、前にAIが書いた章を消した時） */
const isRewrite = m => !!S.chapters[m] || F.chapterAIUsed(S.meta, m) >= F.LIMITS.chapter;
const rewriteLeft = () => F.LIMITS.rewrite - usage().rewrite;
const canWrite = m => !isRewrite(m) || rewriteLeft() > 0;

/* ---------- 入口：ログインと、払ったかどうか ---------- */
function gate(msg, btns, price) {
  $('#gate').hidden = false; $('#app').hidden = true;
  $('#g-msg').textContent = msg; const b = $('#g-btns'); b.textContent = '';
  (btns || []).forEach(x => b.append(el('a', { class: 'btn ' + (x.main ? 'main big' : 'line'), href: x.href, text: x.text })));
  $('#g-price').hidden = !price;
}
onAuthStateChanged(auth, user => {
  if (!user) { // メールのリンクだけでログインする。携帯電話の番号の登録は求めない
    gate('自分史を作るには、Familetterにログインしてください。', [{ main: true, href: '../#login', text: 'ログインする' }], true);
    // ログインが済んだら、この画面に戻す
    $('#g-btns a').addEventListener('click', () => { try { localStorage.setItem('fl-next', JSON.stringify({ p: location.pathname, at: Date.now() })); } catch (e) {} });
    return;
  }
  if (S.user) return;
  S.user = user; S.base = 'users/' + user.uid;
  const fail = e => { console.error(e); gate('保存先から読みこめませんでした。ページを開き直してください。（' + ((e && e.code) || '原因不明') + '）', [{ href: location.pathname, text: 'ページを開き直す' }]); };
  const done = k => { S.got[k] = 1; render(); };
  onSnapshot(dref('meta/plan'), d => { S.plan = d.exists() ? d.data() : {}; done('plan'); }, fail);
  onSnapshot(dref('meta/jibunshi'), d => { S.meta = d.exists() ? d.data() : {}; done('meta'); }, fail);
  onSnapshot(dref('meta/nenpyo'), d => { const n = d.exists() ? d.data() : {}; S.profile.birth = n.birth || ''; S.profile.schools = n.schools || []; done('nenpyo'); }, () => done('nenpyo'));
  onSnapshot(dref('meta/app'), d => {
    const m = d.exists() ? d.data() : {}; const id = (m.self || {}).me || null;
    if (id && id !== selfId) { selfId = id; onSnapshot(dref('people/' + id), p => { const r = p.exists() ? p.data() : {}; S.profile.by = r.by || ''; S.profile.name = r.name || ''; done('self'); }, () => done('self')); }
    else if (!id) S.got.self = 1;
    done('app');
  }, () => done('app'));
  const col = (c, key) => onSnapshot(query(collection(fs, S.base + '/' + c), limit(2000)), s => { const o = {}; s.docs.forEach(d => { o[d.id] = Object.assign(d.data(), { id: d.id }); }); S[key] = o; done(key); }, fail);
  col('jibunshi_answers', 'answers'); col('jibunshi_chapters', 'chapters');
});

/* ---------- 画面を描く ---------- */
function loaded() { return ['plan', 'meta', 'answers', 'chapters', 'app'].every(k => S.got[k]); }
function render() {
  if (!loaded()) return;
  if (!paid()) {
    gate('AIと一緒に自分史を作る機能は、AIの機能のお金を払った人が使えます。', [{ main: true, href: '../#plan-ai', text: '料金と、AIの機能の支払いの画面を開く' }, { href: '../#app', text: '家系図に戻る' }], true);
    return;
  }
  $('#gate').hidden = true; $('#app').hidden = false;
  if (window.__flJibunshiAI) window.__flJibunshiAI.prepare();
  renderQuestion(); renderMonth(); renderBook(); renderOlder();
  if (!autoDone) { autoDone = true; autoDraft(); }
}

function renderQuestion() {
  const q = F.nextQuestion(S.profile, S.meta, S.answers, new Date().getFullYear());
  const same = question && q && question.id === q.id;
  question = q;
  $('#q-month').textContent = F.monthLabel(nowMonth());
  const pic = $('#q-pic'), img = $('#q-img');
  if (!q) {
    $('#q-text').textContent = '用意した質問には、全部答えました。写真を入れると、AIが新しい質問を作ります。写真に短い文を付けるだけでも、自分史の材料になります。';
    pic.className = 'q-pic none'; img.hidden = true; $('#q-cap').textContent = ''; pic.dataset.mark = '';
    $('#a-save').disabled = true; $('#q-skip').hidden = true; return;
  }
  $('#a-save').disabled = false; $('#q-skip').hidden = false;
  $('#q-text').textContent = q.q;
  if (q.photo || q.pic) { pic.className = 'q-pic' + (q.photo ? '' : ' sample'); img.hidden = false; if (img.getAttribute('src') !== (q.photo || q.pic)) img.src = q.photo || q.pic; $('#q-cap').textContent = q.photo ? 'あなたが入れた写真' : '写真はイメージです'; }
  else { pic.className = 'q-pic none'; img.hidden = true; pic.setAttribute('data-mark', '“'); $('#q-cap').textContent = ''; }
  if (!same) { $('#a-text').value = store.get('flj-draft-' + q.id) || ''; $('#a-err').textContent = ''; }
}

function answerItem(a, editable) {
  const li = el('li', { class: a.photo ? '' : 'nopic', 'data-id': a.id });
  if (a.photo) li.append(el('img', { class: 'thumb', src: a.photo, alt: '答えに付けた写真' }));
  const body = el('div');
  body.append(el('p', { class: 'aq', text: a.question ? '質問：' + a.question : '写真に付けた文' }));
  if (a.media) body.append(el(a.kind === 'video' ? 'video' : 'audio', { src: a.media, controls: true, preload: 'none', playsinline: true }));
  body.append((a.text || '').trim() ? el('p', { class: 'at', text: a.text }) : el('p', { class: 'at empty', text: 'AIが、録音を文字にできませんでした。「直す」を押して、文字を打ってください。' }));
  li.append(body);
  if (editable) li.append(el('div', { class: 'row' }, ibtn('line', 'pen', '直す', () => editAnswer(li, a)), ibtn('danger', 'trash', '消す', () => removeAnswer(a))));
  return li;
}
function renderMonth() {
  const k = nowMonth(), list = (F.byMonth(S.answers)[k] || []);
  $('#m-month').textContent = F.monthLabel(k); $('#m-count').textContent = list.length + '件';
  const ul = $('#m-list'); if (ul.querySelector('.editing')) return; ul.textContent = '';
  if (!list.length) ul.append(el('li', { class: 'empty-box', text: '今月は、まだ答えがありません。上の質問に答えると、ここに並びます。' }));
  list.forEach(a => ul.append(answerItem(a, true)));
  const has = list.some(a => (a.text || '').trim());
  const b = $('#ch-now'); b.disabled = !has || !!writing[k] || !canWrite(k);
  $('#m-hint').textContent = !canWrite(k) ? F.limitMessage('chapter', nowDate()) : '月が変わると、AIが、その月の答えから章の下書きを自動で書きます。AIが章を書き直せるのは、今月はあと' + rewriteLeft() + '回です。';
  const left = F.LIMITS.photo - usage().photo;
  $('#p-hint').textContent = left > 0 ? '今月は、あと' + left + '枚まで、AIが写真ごとに質問を作ります（1回に10枚まで入れられます）。' : F.limitMessage('photo', nowDate());
  b.lastChild.textContent = S.chapters[k] ? '今月の分で、章の下書きを書き直す' : '今月の分で、章の下書きを書く';
}
function renderOlder() {
  const m = F.byMonth(S.answers), ks = Object.keys(m).filter(k => k !== nowMonth()).sort().reverse();
  $('#older').hidden = !ks.length; const box = $('#o-list'); if (box.querySelector('.editing')) return; box.textContent = '';
  ks.forEach(k => { const ul = el('ul', { class: 'alist' }); m[k].forEach(a => ul.append(answerItem(a, true)));
    box.append(el('details', {}, el('summary', { text: F.monthLabel(k) + 'の答え（' + m[k].length + '件）' }), ul)); });
}
function chapterKeys() { return Object.keys(S.chapters).sort(); }
function renderBook() {
  const ks = chapterKeys(), box = $('#b-list'); box.textContent = '';
  $('#b-count').textContent = ks.length ? '第' + ks.length + '章まで' : '';
  $('#b-read').disabled = !ks.length; $('#b-pdf').disabled = !ks.length;
  ks.forEach((k, i) => {
    const c = S.chapters[k];
    const b = el('button', { type: 'button', class: 'chap', 'data-month': k, onclick: () => openEditor(k) },
      c.photo ? el('img', { src: c.photo, alt: '' }) : el('div', { class: 'noimg', 'aria-hidden': 'true', text: String(i + 1) }),
      el('p', { class: 'no', text: '第' + (i + 1) + '章　' + F.monthLabel(k) }),
      el('p', { class: 'tt', text: c.title || '題のない章' }),
      el('p', { class: 'ex', text: F.paragraphs(c.body)[0] || '' }));
    const ed = el('span', { class: 'ed' }); ed.innerHTML = ICON.pen; ed.append('読む・直す'); b.append(ed);
    box.append(b);
  });
  Object.keys(writing).filter(k => writing[k] && !S.chapters[k]).forEach(k => box.append(el('div', { class: 'chap writing', role: 'status', text: F.monthLabel(k) + 'の章の下書きを、AIが書いています。' })));
  if (!box.children.length) box.append(el('div', { class: 'empty-box', text: 'まだ章がありません。質問に答えると、月が変わった時に、AIがその月の答えから章の下書きを書きます。今月の分を今すぐ書くこともできます。' }));
}

/* ---------- 答える ---------- */
document.querySelectorAll('.seg button').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
function setMode(m) {
  if (rec && rec.state === 'recording') return;
  mode = m; document.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.mode === m)));
  $('#a-text-box').hidden = m !== 'text'; $('#a-rec-box').hidden = m === 'text';
  $('#rec-go-t').textContent = m === 'video' ? '録画を始める' : '録音を始める';
  clearRec(); $('#a-err').textContent = '';
}
$('#a-text').addEventListener('input', () => { if (question) store.set('flj-draft-' + question.id, $('#a-text').value); });

/* 声と動画の録音。5分まで。 */
const MAXSEC = 300;
let rec = null, recBlob = null, recStream = null, recT = null, recStart = 0, recSec = 0;
/* ブラウザに声を文字にする仕組み（Chrome の音声認識）がある時は、録音しながら文字にする。AIの費用はかからない */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let sr = null, srText = '', srOn = false;
function srStart() {
  srText = ''; if (!SR) return;
  try { sr = new SR(); sr.lang = 'ja-JP'; sr.continuous = true; sr.interimResults = false; srOn = true;
    sr.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) srText += e.results[i][0].transcript; };
    sr.onerror = () => {}; sr.onend = () => { if (srOn) { try { sr.start(); } catch (x) {} } };
    sr.start(); } catch (e) { sr = null; }
}
function srStop() { srOn = false; return new Promise(res => { if (!sr) return res(); const t = setTimeout(res, 1500); sr.onend = () => { clearTimeout(t); res(); }; try { sr.stop(); } catch (e) { clearTimeout(t); res(); } }); }
const mm = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
function clearRec() { recBlob = null; srText = ''; $('#rec-play').textContent = ''; $('#rec-time').textContent = '0:00 ／ 5:00'; }
function stopStream() { if (recStream) recStream.getTracks().forEach(t => t.stop()); recStream = null; $('#rec-live').hidden = true; }
$('#rec-go').addEventListener('click', async () => {
  if (rec && rec.state === 'recording') { rec.stop(); return; }
  $('#a-err').textContent = ''; clearRec();
  try { recStream = await navigator.mediaDevices.getUserMedia(mode === 'video' ? { audio: true, video: { width: { ideal: 640 }, height: { ideal: 480 } } } : { audio: true }); }
  catch (e) { $('#a-err').textContent = (mode === 'video' ? 'カメラとマイク' : 'マイク') + 'を使えませんでした。ブラウザの設定で、このページに' + (mode === 'video' ? 'カメラとマイク' : 'マイク') + 'の使用を許可してから、もう一度押してください。'; return; }
  if (mode === 'video') { const v = $('#rec-live'); v.srcObject = recStream; v.hidden = false; v.play().catch(() => {}); }
  const chunks = [];
  rec = new MediaRecorder(recStream, mode === 'video' ? { videoBitsPerSecond: 250000, audioBitsPerSecond: 48000 } : { audioBitsPerSecond: 48000 });
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  rec.onstop = async () => {
    clearInterval(recT); recSec = Math.max(1, Math.round((Date.now() - recStart) / 1000)); await srStop(); stopStream(); $('#rec-go').classList.remove('on'); $('#rec-go-t').textContent = mode === 'video' ? '録り直す' : '録音し直す';
    recBlob = new Blob(chunks, { type: (rec.mimeType || (mode === 'video' ? 'video/webm' : 'audio/webm')) });
    $('#rec-play').append(el(mode === 'video' ? 'video' : 'audio', { src: URL.createObjectURL(recBlob), controls: true, playsinline: true }));
  };
  rec.start(1000); recStart = Date.now(); srStart(); $('#rec-go').classList.add('on'); $('#rec-go-t').textContent = mode === 'video' ? '録画を止める' : '録音を止める';
  recT = setInterval(() => { const s = (Date.now() - recStart) / 1000; $('#rec-time').textContent = mm(s) + ' ／ 5:00'; if (s >= MAXSEC && rec.state === 'recording') rec.stop(); }, 250);
});

let saving = false;
$('#a-save').addEventListener('click', async () => {
  if (saving || !question) return; $('#a-err').textContent = '';
  const q = question, id = uid(), month = nowMonth(); let limitHit = false;
  const a = { month, qid: q.id, question: q.q, kind: mode, text: '', ts: Date.now() };
  if (q.photo) a.photo = q.photo;
  if (mode === 'text') { a.text = $('#a-text').value.trim(); if (!a.text) { $('#a-err').textContent = '答えを書いてから、「答えを保存」を押してください。'; $('#a-text').focus(); return; } }
  else if (!recBlob) { $('#a-err').textContent = (mode === 'video' ? '先に「録画を始める」を押して、答えを録画してください。' : '先に「録音を始める」を押して、答えを録音してください。'); return; }
  saving = true; $('#a-save').disabled = true;
  try {
    if (mode !== 'text') {
      toast((mode === 'video' ? '録画' : '録音') + 'を保存しています。');
      const type = recBlob.type.split(';')[0] || 'audio/webm';
      const r = ref(st, S.base + '/jibunshi/' + id + (type.startsWith('video') ? '.webm' : type.includes('mp4') ? '.m4a' : '.webm'));
      await uploadBytes(r, recBlob, { contentType: type }); a.media = await getDownloadURL(r); a.mediaType = type;
      toast('AIが、' + (mode === 'video' ? '録画' : '録音') + 'を文字に書き起こしています。');
      if (srText.trim()) { a.text = srText.trim(); a.textBy = 'browser'; }
      else if (usage().sec + recSec > F.LIMITS.sec) { a.text = ''; limitHit = true; }
      else { try { a.text = await window.__flJibunshiAI.transcribe(recBlob, F.TRANSCRIBE_PROMPT); a.textBy = 'ai'; await addUsage('sec', recSec); } catch (e) { a.text = ''; } }
    }
    await put('jibunshi_answers/' + id, a);
    store.set('flj-draft-' + q.id, ''); $('#a-text').value = ''; clearRec(); stopStream();
    const undo = async () => { await del('jibunshi_answers/' + id); if (a.media) { try { await deleteObject(ref(st, a.media)); } catch (e) {} } toast('保存を取り消しました。'); };
    toast(a.text || mode === 'text' ? '答えを保存しました。次の質問を出します。' : limitHit ? '録音を保存しました。' + F.limitMessage('sec', nowDate()) : '録音を保存しました。AIが文字にできなかったので、「直す」から文字を打ってください。', undo);
  } catch (e) {
    console.error(e); $('#a-err').textContent = '保存できませんでした。インターネットにつながっているかを確かめて、もう一度「答えを保存」を押してください。（' + ((e && e.code) || (e && e.flKind) || '原因不明') + '）';
  }
  saving = false; $('#a-save').disabled = false;
});
$('#q-skip').addEventListener('click', async () => {
  if (!question) return; const id = question.id;
  await saveMeta({ skipped: (S.meta.skipped || []).concat([id]) });
  toast('別の質問にしました。', async () => { await saveMeta({ skipped: (S.meta.skipped || []).filter(x => x !== id) }); });
});

function editAnswer(li, a) {
  li.classList.add('editing'); li.textContent = ''; li.className = 'nopic editing';
  const key = 'flj-ans-' + a.id;
  const ta = el('textarea', { rows: 5, 'aria-label': '答えを直す' }); ta.value = store.get(key) || a.text || '';
  ta.addEventListener('input', () => store.set(key, ta.value));
  const close = () => { store.set(key, ''); li.classList.remove('editing'); render(); };
  li.append(el('div', {}, el('p', { class: 'aq', text: a.question ? '質問：' + a.question : '写真に付けた文' }), ta),
    el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn ghost', text: 'やめる', onclick: close }),
      el('button', { type: 'button', class: 'btn main', text: '保存', onclick: async () => { const before = clone(a); delete before.id; const n = Object.assign({}, before, { text: ta.value.trim() });
        await put('jibunshi_answers/' + a.id, n); close(); toast('答えを直しました。', async () => { await put('jibunshi_answers/' + a.id, before); }); } })));
  ta.focus();
}
async function removeAnswer(a) {
  const data = clone(a); delete data.id;
  await del('jibunshi_answers/' + a.id);
  const undo = async () => { await put('jibunshi_answers/' + a.id, data); toast('答えを元に戻しました。'); };
  undo.done = async () => { if (data.media) { try { await deleteObject(ref(st, data.media)); } catch (e) {} } };
  toast('答えを消しました。', undo);
}

/* ---------- 写真を入れて、質問をもらう ---------- */
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height); if (bmp.close) bmp.close();
  let q = 0.85, blob;
  do { blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', q)); q -= 0.15; } while (blob && blob.size >= 1.9 * 1024 * 1024 && q > 0.3);
  return blob;
}
$('#p-pick-b').addEventListener('click', () => $('#p-pick').click());
$('#p-pick').addEventListener('change', async e => {
  const files = [...(e.target.files || [])]; e.target.value = ''; if (!files.length) return;
  if (files.length > 10) { $('#a-err').textContent = '写真は、1回に10枚までにしてください。'; return; }
  $('#a-err').textContent = ''; $('#p-pick-b').disabled = true;
  const added = []; let bad = 0, aiFail = 0, overLimit = false;
  for (let i = 0; i < files.length; i++) {
    toast('写真を保存しています（' + (i + 1) + '枚目／' + files.length + '枚）。AIが、写真ごとに質問を作ります。');
    let blob; try { blob = await shrink(files[i]); } catch (x) { bad++; continue; }
    if (!blob) { bad++; continue; }
    try {
      const r = ref(st, S.base + '/photos/' + uid() + '.jpg'); await uploadBytes(r, blob, { contentType: 'image/jpeg' });
      const url = await getDownloadURL(r);
      let q;
      if (usage().photo >= F.LIMITS.photo) { q = F.PHOTO_FALLBACK; overLimit = true; }
      else { try { q = await window.__flJibunshiAI.photoQuestion(blob, F.photoPrompt(S.profile)); await addUsage('photo', 1); } catch (x) { q = F.PHOTO_FALLBACK; aiFail++; } }
      added.push({ id: 'p' + uid(), q, photo: url, ts: Date.now() + i });
    } catch (x) { console.error(x); bad++; }
  }
  if (added.length) await saveMeta({ photoQs: (S.meta.photoQs || []).concat(added) });
  $('#p-pick-b').disabled = false;
  const msg = added.length ? '写真を' + added.length + '枚入れました。上に、写真についての質問が出ています。' : '写真を入れられませんでした。';
  toast(msg + (bad ? '読めない写真が' + bad + '枚ありました。JPEGかPNGの写真を選んでください。' : '') + (aiFail ? 'AIが質問を作れなかった写真には、決まった質問を出しました。' : '') + (overLimit ? F.limitMessage('photo', nowDate()) : ''), null, overLimit ? 15000 : 0);
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

/* ---------- 章の下書き ---------- */
async function writeChapter(month, quiet) {
  if (!paid() || writing[month]) return false;
  if (!canWrite(month)) { if (!quiet) toast(F.limitMessage('chapter', nowDate()), null, 15000); return false; }
  const re = isRewrite(month);
  const list = (F.byMonth(S.answers)[month] || []).filter(a => (a.text || '').trim());
  if (!list.length) return false;
  writing[month] = true; render();
  if (!quiet) toast('AIが、' + F.monthLabel(month) + 'の章の下書きを書いています。30秒ほどかかります。', null, 60000);
  const prev = chapterKeys().filter(k => k !== month).map(k => S.chapters[k].title).filter(Boolean);
  const before = S.chapters[month] ? clone(S.chapters[month]) : null;
  try {
    const r = await window.__flJibunshiAI.chapter(F.chapterPrompt(month, list, S.profile, prev));
    const photo = (list.find(a => a.photo) || {}).photo || '';
    await put('jibunshi_chapters/' + month, { month, title: r.title || F.monthLabel(month) + 'の章', body: r.body, photo, ai: true, ts: Date.now() });
    if (re) await addUsage('rewrite', 1);
    else await saveMeta({ chapterAI: Object.assign({}, S.meta.chapterAI || {}, { [month]: F.chapterAIUsed(S.meta, month) + 1 }) });
    writing[month] = false; render();
    if (before) { delete before.id; toast(F.monthLabel(month) + 'の章を、AIが書き直しました。', async () => { await put('jibunshi_chapters/' + month, before); toast('前の章に戻しました。'); }); }
    else toast(F.monthLabel(month) + 'の章の下書きができました。「あなたの自分史」の中の章を押すと、読んだり直したりできます。');
    return true;
  } catch (e) {
    writing[month] = false; render();
    toast(F.monthLabel(month) + 'の章の下書きを書けませんでした。' + ((e && e.flMessage) || ''), null, 12000);
    return false;
  }
}
async function autoDraft() { for (const k of F.monthsToDraft(S.answers, S.chapters, nowMonth())) if (!isRewrite(k)) await writeChapter(k, false); }
$('#ch-now').addEventListener('click', () => writeChapter(nowMonth()));

/* 章を読む、直す */
let edMonth = null;
function openEditor(k) {
  edMonth = k; const c = S.chapters[k]; const i = chapterKeys().indexOf(k);
  $('#ed-h').textContent = '第' + (i + 1) + '章　' + F.monthLabel(k);
  const dr = store.get('flj-ch-' + k); const d = dr ? JSON.parse(dr) : null;
  $('#ed-title').value = d ? d.title : (c.title || ''); $('#ed-body').value = d ? d.body : (c.body || '');
  $('#ed-err').textContent = d ? '前に直しかけた文を出しています。「保存」を押すと保存します。' : '';
  $('#ed-ai').disabled = !canWrite(k); $('#ed-ai-hint').textContent = !canWrite(k) ? F.limitMessage('chapter', nowDate()) : 'AIが章を書き直せるのは、今月はあと' + rewriteLeft() + '回です。';
  edLen(); $('#ed').hidden = false; $('#ed-body').focus(); $('#ed-body').setSelectionRange(0, 0); $('#ed-body').scrollTop = 0;
}
function edLen() { $('#ed-len').textContent = $('#ed-body').value.replace(/\s/g, '').length + '文字'; }
['#ed-title', '#ed-body'].forEach(s => $(s).addEventListener('input', () => { edLen(); if (edMonth) store.set('flj-ch-' + edMonth, JSON.stringify({ title: $('#ed-title').value, body: $('#ed-body').value })); }));
function closeEditor() { $('#ed').hidden = true; edMonth = null; }
$('#ed-x').addEventListener('click', closeEditor);
$('#ed').addEventListener('click', e => { if (e.target === $('#ed')) closeEditor(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('#ed').hidden) closeEditor(); else if (!$('#rd').hidden) closeReader(); } });
$('#ed-save').addEventListener('click', async () => {
  const k = edMonth; if (!k) return; const body = $('#ed-body').value.trim();
  if (!body) { $('#ed-err').textContent = '本文が空です。章を消す時は、「この章を消す」を押してください。'; return; }
  const before = clone(S.chapters[k]); delete before.id;
  await put('jibunshi_chapters/' + k, Object.assign({}, before, { title: $('#ed-title').value.trim(), body, ai: false, ts: Date.now() }));
  store.set('flj-ch-' + k, ''); closeEditor();
  toast('章を保存しました。', async () => { await put('jibunshi_chapters/' + k, before); toast('直す前の章に戻しました。'); });
});
$('#ed-ai').addEventListener('click', async () => { const k = edMonth; if (!k) return; store.set('flj-ch-' + k, ''); closeEditor(); await writeChapter(k); });
$('#ed-del').addEventListener('click', async () => {
  const k = edMonth; if (!k) return; const data = clone(S.chapters[k]); delete data.id;
  store.set('flj-ch-' + k, ''); closeEditor(); await del('jibunshi_chapters/' + k);
  toast(F.monthLabel(k) + 'の章を消しました。', async () => { await put('jibunshi_chapters/' + k, data); toast('章を元に戻しました。'); });
});

/* ---------- 1冊にまとめる ---------- */
function bookTitle() { return (S.meta.title || '').trim() || ((S.profile.name ? S.profile.name + 'の' : '私の') + '自分史'); }
function bookAuthor() { return (S.meta.author || '').trim() || S.profile.name || ''; }
/* ページに分ける。box の中に、A5の形のページを作り、字があふれたら次のページへ送る。 */
function paginate(box) {
  box.textContent = ''; const ks = chapterKeys(); let n = 0;
  const page = cls => { const p = el('div', { class: 'page' + (cls ? ' ' + cls : '') }); box.append(p); n++; return p; };
  const num = p => p.append(el('span', { class: 'pno', text: String(n) }));
  const cover = page('cover'); cover.append(el('p', { class: 'ct', text: bookTitle() }), el('p', { class: 'ca', text: bookAuthor() }), el('p', { class: 'cl', text: 'Familetter（ファミレター）' }));
  const toc = page(); toc.append(el('h4', { text: '目次' })); const ol = el('ol', { class: 'toc' }); toc.append(ol); num(toc);
  const tocItems = [];
  const full = p => p.scrollHeight > p.clientHeight + 1;
  ks.forEach((k, i) => {
    const c = S.chapters[k]; let p = page();
    tocItems.push([i, c.title || '題のない章', n]);
    p.append(el('h3', { text: '第' + (i + 1) + '章' }), el('h4', { text: c.title || '題のない章' }), el('p', { class: 'cm', text: F.monthLabel(k) + 'に書いた章' }));
    if (c.photo) p.append(el('img', { class: 'ph', src: c.photo, alt: '', crossorigin: 'anonymous' }));
    num(p);
    F.paragraphs(c.body).forEach(text => {
      let rest = text, para = el('p'); p.insertBefore(para, p.lastChild); para.textContent = rest;
      while (full(p)) {
        /* あふれた段落は、句点（。）か、字の切れ目で分けて、残りを次のページへ送る */
        let cut = rest.length; para.textContent = '';
        let lo = 0, hi = rest.length;
        while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); para.textContent = rest.slice(0, mid); if (full(p)) hi = mid - 1; else lo = mid; }
        cut = lo; const dot = rest.lastIndexOf('。', cut - 1); if (dot > cut * 0.5) cut = dot + 1;
        if (cut <= 0) { para.remove(); } else para.textContent = rest.slice(0, cut);
        rest = rest.slice(Math.max(cut, 0));
        p = page(); num(p); para = el('p', { class: 'cont' }); para.style.textIndent = cut > 0 ? '0' : ''; p.insertBefore(para, p.lastChild); para.textContent = rest;
        if (!rest) { para.remove(); break; }
      }
    });
  });
  tocItems.forEach(([i, t, pg]) => ol.append(el('li', {}, el('span', { text: '第' + (i + 1) + '章' }), el('span', { text: t }), el('span', { text: pg + 'ページ' }))));
  return box.querySelectorAll('.page');
}
function openReader() {
  $('#rd-title').value = S.meta.title || ''; $('#rd-title').placeholder = bookTitle(); $('#rd-author').value = S.meta.author || ''; $('#rd-author').placeholder = S.profile.name || '例：山田 太郎';
  $('#rd').hidden = false; $('#rd-st').textContent = ''; paginate($('#rd-pages')); $('#rd').scrollTop = 0;
}
function closeReader() { $('#rd').hidden = true; }
$('#b-read').addEventListener('click', openReader);
$('#rd-x').addEventListener('click', closeReader);
let metaT = null;
['#rd-title', '#rd-author'].forEach(s => $(s).addEventListener('input', () => {
  clearTimeout(metaT); metaT = setTimeout(async () => { await saveMeta({ title: $('#rd-title').value.trim(), author: $('#rd-author').value.trim() }); paginate($('#rd-pages')); $('#rd-st').textContent = '本の題と名前を保存しました。'; }, 700);
}));
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('script ' + src)); document.head.append(s); }); }
let pdfBusy = false;
async function downloadPdf(stEl) {
  if (pdfBusy) return; pdfBusy = true;
  const say = t => { if (stEl) stEl.textContent = t; toast(t, null, 20000); };
  say('PDFを作っています。章が多いと、1分ほどかかります。');
  try {
    if (!window.html2canvas) await loadScript('vendor/html2canvas.min.js');
    if (!window.jspdf) await loadScript('vendor/jspdf.umd.min.js');
    const work = el('div', { 'aria-hidden': 'true', style: 'position:fixed;left:-10000px;top:0;width:560px' }); document.body.append(work);
    const pages = paginate(work);
    await Promise.all([...work.querySelectorAll('img')].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a5' });
    for (let i = 0; i < pages.length; i++) {
      const c = await window.html2canvas(pages[i], { scale: 2, useCORS: true, backgroundColor: '#fffdf8' });
      if (i) pdf.addPage('a5');
      pdf.addImage(c.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 148, 210);
    }
    work.remove();
    pdf.save(bookTitle().replace(/[\\/:*?"<>|]/g, '') + '.pdf');
    say('PDFをダウンロードしました（' + pages.length + 'ページ）。');
  } catch (e) { console.error(e); say('PDFを作れませんでした。ページを開き直してから、もう一度押してください。'); }
  pdfBusy = false;
}
$('#b-pdf').addEventListener('click', () => downloadPdf(null));
$('#rd-pdf').addEventListener('click', () => downloadPdf($('#rd-st')));
$('#b-export').addEventListener('click', () => {
  const t = F.exportText(Object.assign({}, S.meta, { title: bookTitle() }), S.chapters, S.answers);
  const a = el('a', { href: URL.createObjectURL(new Blob([t], { type: 'text/plain;charset=utf-8' })), download: bookTitle() + '.txt' });
  document.body.append(a); a.click(); a.remove(); toast('答えと章を、テキストのファイルに書き出しました。');
});

window.__flJibunshi = { S, writeChapter, paginate };
