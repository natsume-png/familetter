/* AIと一緒に作る自分史：画面にも、保存先にも、AIにも頼らない計算だけを、ここに置く。
   年表（生まれた年と学校）から質問を作る、月の名前を作る、AIに渡す頼みの文を作る、など。
   window.FLJ に入れて、app.js と試験から使う。 */
(function () {
  'use strict';

  /* 「2026-12」の形の、月の名前 */
  function monthKey(d) { d = d || new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
  function monthLabel(k) { var m = String(k || '').match(/^(\d{4})-(\d{2})$/); return m ? m[1] + '年' + Number(m[2]) + '月' : String(k || ''); }
  function prevMonth(k) { var m = k.split('-').map(Number); var y = m[0], mo = m[1] - 1; if (mo < 1) { y--; mo = 12; } return y + '-' + String(mo).padStart(2, '0'); }

  /* 世の中の出来事。年と月と、出来事の文。質問の文に、そのまま入れる。 */
  var EVENTS = [
    { y: 1953, m: 2, t: 'NHKのテレビ放送が始まりました' },
    { y: 1958, m: 12, t: '東京タワーができあがりました' },
    { y: 1964, m: 10, t: '東海道新幹線が開業し、東京オリンピックが開かれました' },
    { y: 1970, m: 3, t: '大阪で日本万国博覧会（大阪万博）が始まりました' },
    { y: 1972, m: 2, t: '札幌オリンピックが開かれました' },
    { y: 1973, m: 11, t: '石油危機（オイルショック）で、トイレットペーパーなどを買い求める人が店に押し寄せました' },
    { y: 1983, m: 4, t: '東京ディズニーランドが開園しました' },
    { y: 1989, m: 1, t: '元号が昭和から平成に変わりました' },
    { y: 1995, m: 1, t: '阪神・淡路大震災が起きました' },
    { y: 2002, m: 6, t: 'サッカーのワールドカップが、日本と韓国で開かれました' },
    { y: 2011, m: 3, t: '東日本大震災が起きました' },
    { y: 2019, m: 5, t: '元号が平成から令和に変わりました' },
    { y: 2020, m: 4, t: '新型コロナウイルスのために、初めての緊急事態宣言が出ました' }
  ];

  /* 質問に添える写真。利用者の写真が無い質問に、雰囲気の近い写真を出す。 */
  var PIC = { child: '../img/old_kids.jpg', home: '../img/old_house.jpg', man: '../img/sepia_man.jpg', woman: '../img/sepia_woman.jpg', couple: '../img/elder_couple.jpg', family: '../img/sakura_family.jpg' };

  var SCHOOL_WORD = { '小学校': '小学校', '中学校': '中学校', '高校、専門学校、高専': '高校', '大学、専門学校': '大学や専門学校' };

  /* 生年月日（"1965"、"1965-04"、"1965-04-01"）から、小学校に入った年を出す。
     日本では、4月2日から12月31日に生まれた人は、7歳になる年の4月に入学する。1月1日から4月1日に生まれた人は、6歳になる年の4月に入学する。 */
  function schoolEntryYear(birth) {
    var m = String(birth || '').match(/^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?/); if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2] || 0), d = Number(m[3] || 0);
    if (mo && (mo < 4 || (mo === 4 && d === 1))) return y + 6;
    return y + 7;
  }

  /* 年表から、質問の一覧を作る。古い出来事から順に並ぶ。
     profile = { by: 1965（生まれた年）, birth: "1965-04-01"（あれば）, schools: [{kind, name, from, to}] } */
  function buildQuestions(profile, nowYear) {
    profile = profile || {}; nowYear = nowYear || new Date().getFullYear();
    var by = Number(profile.by || String(profile.birth || '').slice(0, 4)) || null;
    var birth = profile.birth || (by ? String(by) : '');
    var list = [];
    function add(id, y, q, pic) { list.push({ id: id, y: y, q: q, pic: pic || '' }); }
    var b = by || 0;
    add('name', b, 'あなたの名前は、だれが付けましたか。名前にこめられた思いを聞いたことがあれば、教えてください。', PIC.family);
    add('home', b + 3, '子どものころに住んでいた家と、家のまわりのことを教えてください。家の近くに、何がありましたか。', PIC.home);
    add('parents', b + 5, 'お父さんとお母さんは、どんな人でしたか。思い出す場面を1つ教えてください。', PIC.woman);
    add('food', b + 8, '子どものころ、家でよく食べた料理は何ですか。だれが作ってくれましたか。', PIC.child);
    var schools = (profile.schools || []).filter(function (s) { return s && s.name && SCHOOL_WORD[s.kind]; });
    var lastTo = 0;
    if (schools.length) {
      schools.forEach(function (s, i) {
        var from = Number(s.from) || 0; lastTo = Math.max(lastTo, Number(s.to) || 0);
        add('school' + i + 'in', from, (from ? from + '年の春、' : '') + 'あなたは「' + s.name + '」に入りました。そのころの先生や友だちのことで、覚えていることを教えてください。', PIC.child);
        add('school' + i + 'fun', from + 1, '「' + s.name + '」のころ、あなたがいちばん夢中になったことは何ですか。', PIC.child);
      });
    } else if (by) {
      var e = schoolEntryYear(birth);
      add('school-in', e, e + '年の春、あなたは小学校に入学しました。入学したころの先生や友だちのことで、覚えていることを教えてください。', PIC.child);
      add('school-fun', e + 7, e + 6 + '年ごろ、あなたは中学生になりました。中学生のころ、いちばん夢中になったことは何ですか。', PIC.child);
    }
    if (by) {
      EVENTS.forEach(function (ev) {
        var age = ev.y - by;
        if (age < 6 || age > 95 || ev.y > nowYear) return;
        add('ev' + ev.y, ev.y, ev.y + '年' + ev.m + '月、' + ev.t + '。そのとき、あなたは' + age + '歳ごろでした。そのころ、あなたはどこで、何をしていましたか。', '');
      });
    }
    add('work', Math.max(lastTo, b + 18), 'はじめて働いた日のことを教えてください。どこで、どんな仕事をしましたか。', PIC.man);
    add('meet', Math.max(lastTo, b + 22) + 1, '大切な人（結婚した相手や、親友など）と出会った日のことを教えてください。', PIC.couple);
    add('hard', 9997, 'あなたの人生で、いちばん苦しかった時期はいつですか。その時期を、どうやって乗りこえましたか。', '');
    add('proud', 9998, 'あなたの人生で、いちばん誇りに思うことは何ですか。', '');
    add('message', 9999, '100年あとの子孫に、いちばん伝えたいことは何ですか。', PIC.family);
    list.sort(function (a, c) { return a.y - c.y; });
    return list;
  }

  /* 次に出す質問。利用者が入れた写真の質問を先に出す。答えた質問と、飛ばした質問は出さない。 */
  function nextQuestion(profile, meta, answers, nowYear) {
    meta = meta || {}; var done = {};
    Object.keys(answers || {}).forEach(function (k) { var a = answers[k]; if (a && a.qid) done[a.qid] = 1; });
    (meta.skipped || []).forEach(function (id) { done[id] = 1; });
    var photo = (meta.photoQs || []).filter(function (p) { return !done[p.id]; }).sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); })[0];
    if (photo) return { id: photo.id, q: photo.q, photo: photo.photo, kind: 'photo' };
    var all = buildQuestions(profile, nowYear);
    for (var i = 0; i < all.length; i++) if (!done[all[i].id]) return { id: all[i].id, q: all[i].q, pic: all[i].pic, kind: 'life' };
    return null;
  }

  /* 月ごとの答えをまとめる。{ "2026-12": [答え, …] }。古い順。 */
  function byMonth(answers) {
    var o = {};
    Object.keys(answers || {}).forEach(function (k) { var a = answers[k]; if (!a || !a.month) return; (o[a.month] = o[a.month] || []).push(a); });
    Object.keys(o).forEach(function (k) { o[k].sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); }); });
    return o;
  }

  /* 章の下書きが、まだ無い月のうち、今月より前の月。AIが自動で下書きを書く月。 */
  function monthsToDraft(answers, chapters, nowKey) {
    var m = byMonth(answers);
    return Object.keys(m).filter(function (k) { return k < nowKey && !(chapters || {})[k] && m[k].some(function (a) { return (a.text || '').trim(); }); }).sort();
  }

  /* AIに章の下書きを頼む文 */
  function chapterPrompt(month, answers, profile, prevTitles) {
    profile = profile || {};
    var lines = (answers || []).filter(function (a) { return (a.text || '').trim(); }).map(function (a, i) {
      return '【' + (i + 1) + '】質問：' + (a.question || '（質問なし。利用者が写真に付けた文）') + '\n答え：' + a.text.trim();
    });
    return [
      'あなたは、自分史の本の書き手を手伝うAIです。下の「質問と答え」は、利用者が' + monthLabel(month) + 'に、自分の人生について答えたものです。',
      'この答えだけをもとに、利用者の自分史の1つの章の下書きを書いてください。',
      '- 利用者本人が語る形（「私は」）で書いてください。です・ます調ではなく、である調でもなく、「〜だった」「〜した」の形で書いてください。',
      '- 長さは、1,500文字くらいにしてください。答えが少ない時は、短くてかまいません。答えに無いことを、つけ足さないでください。',
      '- 答えに書いてない人の名前、地名、年、出来事を、作らないでください。',
      '- 段落の間は、空の行を1つ入れてください。',
      '- 章の題を、20文字以内で付けてください。',
      (profile.by ? '- 利用者は、' + profile.by + '年に生まれました。' : ''),
      (prevTitles && prevTitles.length ? '- 前の章の題は、「' + prevTitles.join('」「') + '」です。同じ題にしないでください。' : ''),
      '',
      '質問と答え：',
      lines.join('\n\n')
    ].filter(function (s) { return s !== ''; }).join('\n');
  }

  /* 写真から質問を作る頼みの文 */
  function photoPrompt(profile) {
    return 'これは、利用者が自分史のために入れた写真です。利用者が、この写真の思い出を話したくなるような質問を、1つだけ作ってください。\n' +
      '- 「この写真は、いつ、どこで、だれと撮りましたか」のように、答えやすい質問にしてください。\n' +
      '- 写真に写っている物（建物、服、季節、行事など）にふれて、質問してください。写っていない物を、あるように書かないでください。\n' +
      '- 写っている人の名前や関係を、決めつけないでください。\n' +
      '- 60文字以内で、です・ます調で書いてください。' + (profile && profile.by ? '\n- 利用者は、' + profile.by + '年に生まれました。' : '');
  }
  var PHOTO_FALLBACK = 'この写真は、いつ、どこで、だれと撮りましたか。写真を見て思い出すことを教えてください。';

  var TRANSCRIBE_PROMPT = 'これは、利用者が自分史の質問に、声で答えた録音です。話した言葉を、そのまま日本語の文字に書き起こしてください。\n' +
    '- 「えー」「あのー」のような、意味の無い言葉は省いてください。\n- 聞き取れない所は、推測で埋めずに「（聞き取れず）」と書いてください。\n- 書き起こした文だけを返してください。';

  /* 章の本文を、段落に分ける */
  function paragraphs(body) { return String(body || '').replace(/\r/g, '').split(/\n\s*\n|\n/).map(function (s) { return s.trim(); }).filter(Boolean); }

  /* 書き出し用のテキスト */
  function exportText(meta, chapters, answers) {
    var out = [(meta && meta.title) || '私の自分史', ''];
    var ks = Object.keys(chapters || {}).sort();
    ks.forEach(function (k, i) { var c = chapters[k]; out.push('第' + (i + 1) + '章　' + (c.title || monthLabel(k)) + '（' + monthLabel(k) + '）', '', String(c.body || ''), ''); });
    out.push('――――', '答えの一覧', '');
    var m = byMonth(answers);
    Object.keys(m).sort().forEach(function (k) {
      out.push('■ ' + monthLabel(k));
      m[k].forEach(function (a) { out.push('質問：' + (a.question || '（写真に付けた文）'), '答え：' + (a.text || ''), ''); });
    });
    return out.join('\n');
  }


  /* AIを呼べる回数の上限。上限の数は、この LIMITS の1か所だけで決める（夏目はんが変える時は、ここの数を変える）。
     1人の1か月のAIの費用が、約30円に収まるように決めた。
     費用の見積もり（Gemini 3.8 Flash、東京の近くの置き場所の、2027年1月からの料金。入力100万トークンで1.65ドル、出力100万トークンで8.25ドル。1ドル155円で計算）：
       章の下書き1回：入力約3,000トークン＋出力約3,000トークン（考える分を含む）＝約4.6円
       写真の質問1回：入力約1,300トークン＋出力約400トークン＝約0.8円
       声の書き起こし1分：入力約1,900トークン＋出力約300トークン＝約0.9円
     上限：
       chapter：章の最初の下書きは、1つの月の章につき1回（月に約4.6円）
       rewrite：章の書き直しは、1か月に2回（約9.2円）
       photo：写真の質問は、1か月に9回（約7.2円）
       sec：AIの書き起こしは、1か月に600秒＝10分（約9.0円）
     合わせて、1か月に約30.0円。
     ブラウザに声を文字にする仕組み（Chrome の音声認識）がある時は、そちらを先に使う。その時は、AIの費用がかからない。 */
  var LIMITS = { chapter: 1, rewrite: 2, photo: 9, sec: 600 };
  /* 来月の1日と、それまでの日数 */
  function nextReset(now) {
    now = now || new Date(); var n = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    var days = Math.ceil((n - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
    return { label: n.getFullYear() + '年' + (n.getMonth() + 1) + '月1日', days: days, month: monthKey(n) };
  }
  /* 今月の使った量。月が変わっていたら、0から数える */
  function usageOf(meta, mk) { var u = (meta && meta.usage) || {}; return u.month === mk ? { month: mk, photo: u.photo || 0, sec: u.sec || 0, rewrite: u.rewrite || 0 } : { month: mk, photo: 0, sec: 0, rewrite: 0 }; }
  function chapterAIUsed(meta, month) { return ((meta && meta.chapterAI) || {})[month] || 0; }
  function limitMessage(kind, now) {
    var r = nextReset(now), when = r.label + '（あと' + r.days + '日）';
    if (kind === 'photo') return '今月は、AIが写真の質問を作れる回数（' + LIMITS.photo + '回）を使い切りました。' + when + 'から、また作れます。それまでは、写真に決まった質問を出します。';
    if (kind === 'sec') return '今月は、AIが声を文字にできる長さ（' + (LIMITS.sec / 60) + '分）を使い切りました。' + when + 'から、またAIが文字にします。それまでは、録音は保存し、文字は「直す」から打ってください。';
    return '今月は、AIが章を書き直せる回数（' + LIMITS.rewrite + '回）を使い切りました。' + when + 'から、また書き直せます。それまでは、「読む・直す」から、自分で直せます。';
  }

  window.FLJ = { LIMITS: LIMITS, nextReset: nextReset, usageOf: usageOf, chapterAIUsed: chapterAIUsed, limitMessage: limitMessage, monthKey: monthKey, monthLabel: monthLabel, prevMonth: prevMonth, EVENTS: EVENTS, schoolEntryYear: schoolEntryYear,
    buildQuestions: buildQuestions, nextQuestion: nextQuestion, byMonth: byMonth, monthsToDraft: monthsToDraft,
    chapterPrompt: chapterPrompt, photoPrompt: photoPrompt, PHOTO_FALLBACK: PHOTO_FALLBACK, TRANSCRIBE_PROMPT: TRANSCRIBE_PROMPT,
    paragraphs: paragraphs, exportText: exportText };
})();
