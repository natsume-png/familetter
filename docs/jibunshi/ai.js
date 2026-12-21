/* 自分史のAIの部品。戸籍の写真を読む機能と同じ、Firebase AI Logic（グーグルの Gemini）を使う。
   ログインと保存に使う Firebase（10.14.1）とは別に、新しい版の Firebase を、別の名前のアプリとして読みこむ。
   AIの呼び出しは、App Check（reCAPTCHA Enterprise）で、このページからの呼び出しだと確かめてもらう。
   サイトキーは、戸籍の機能と同じ物を使う。 */
const SDK = '13.5.1', MODEL = 'gemini-3.8-flash', LOCATION = 'asia-northeast1', SITE_KEY = '6LdqdU0uAAAAAIaHGdzI3fNshF84aE1d5SfdNtHO';
const CFG = { apiKey: "AIzaSyCN8Yuz3pdbYKhLQPv8cw31hHcpcwNaSEo", authDomain: "gosenzosama-sns.firebaseapp.com", projectId: "gosenzosama-sns", storageBucket: "gosenzosama-sns.firebasestorage.app", messagingSenderId: "437212787290", appId: "1:437212787290:web:593e1d6fb188440079de63" };

let ready = null;
function prepare() {
  if (!ready) ready = (async () => {
    const base = 'https://www.gstatic.com/firebasejs/' + SDK + '/';
    const [A, C, AI] = await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-app-check.js'), import(base + 'firebase-ai.js')]);
    const app = A.initializeApp(CFG, 'fl-jibunshi');
    C.initializeAppCheck(app, { provider: new C.ReCaptchaEnterpriseProvider(SITE_KEY), isTokenAutoRefreshEnabled: true });
    const S = AI.Schema;
    const ai = AI.getAI(app, { backend: new AI.AgentPlatformBackend(LOCATION) });
    const json = schema => AI.getGenerativeModel(ai, { model: MODEL, generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0.4 } });
    return {
      chapter: json(S.object({ properties: { title: S.string({ description: '章の題。20文字以内' }), body: S.string({ description: '章の本文。段落の間は空の行' }) } })),
      question: json(S.object({ properties: { question: S.string({ description: '写真についての質問。60文字以内' }) } })),
      text: AI.getGenerativeModel(ai, { model: MODEL, generationConfig: { temperature: 0 } })
    };
  })().catch(e => { ready = null; throw e; });
  return ready;
}

const MSG = {
  net: 'インターネットにつながっていないようです。つながってから、もう一度押してください。',
  busy: 'いまは、AIが混みあっています。少し時間をおいてから、もう一度押してください。',
  check: 'この画面の確かめに失敗しました。ページを開き直してから、もう一度押してください。',
  big: '録音が長すぎます。5分までにしてください。',
  other: 'AIが返事をできませんでした。少し時間をおいてから、もう一度押してください。'
};
function fail(kind, cause) { const e = new Error('jibunshi-' + kind); e.flKind = kind; e.flMessage = MSG[kind] || MSG.other; e.cause = cause; return e; }
function kindOf(e) {
  const s = String(((e && e.code) || '') + ' ' + ((e && e.message) || '')).toLowerCase();
  if (/app-?check|recaptcha/.test(s)) return 'check';
  if (/429|quota|resource.?exhausted|rate.?limit/.test(s)) return 'busy';
  if (/413|too.?large|payload|exceeds/.test(s)) return 'big';
  if (/network|failed to fetch|load failed|offline/.test(s)) return 'net';
  return 'other';
}
function b64(blob) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(r.error); r.readAsDataURL(blob); }); }
async function call(which, parts) {
  let m; try { m = await prepare(); } catch (e) { console.error('[Familetter] AIの部品を読みこめませんでした', e); const k = kindOf(e); throw fail(k === 'other' ? 'net' : k, e); }
  try { const r = await m[which].generateContent(parts); return r.response.text(); }
  catch (e) { console.error('[Familetter] AIが返事をできませんでした', e); throw fail(kindOf(e), e); }
}

/* 章の下書きを書く。{title, body} を返す */
async function chapter(prompt) {
  const t = await call('chapter', [prompt]);
  let o; try { o = JSON.parse(t); } catch (e) { throw fail('other', e); }
  const body = String((o && o.body) || '').trim(); if (!body) throw fail('other');
  return { title: String(o.title || '').trim().slice(0, 40), body };
}
/* 写真から質問を1つ作る。blob は JPEG */
async function photoQuestion(blob, prompt) {
  const t = await call('question', [prompt, { inlineData: { data: await b64(blob), mimeType: 'image/jpeg' } }]);
  let o; try { o = JSON.parse(t); } catch (e) { throw fail('other', e); }
  const q = String((o && o.question) || '').trim(); if (!q) throw fail('other');
  return q.slice(0, 120);
}
/* 声や動画の答えを、文字に書き起こす */
async function transcribe(blob, prompt) {
  if (blob.size > 19e6) throw fail('big');
  const t = await call('text', [prompt, { inlineData: { data: await b64(blob), mimeType: (blob.type || 'audio/webm').split(';')[0] } }]);
  return String(t || '').trim();
}

window.__flJibunshiAI = { chapter, photoQuestion, transcribe, prepare: () => { prepare().catch(() => {}); }, model: MODEL, location: LOCATION, sdk: SDK };
