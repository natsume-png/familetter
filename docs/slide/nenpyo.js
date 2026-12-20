// 生年月日を入れると、「あなたの年表」を作る。
// 左側に、その年の出来事。右側に、学校の名前、場所、あだ名を入れる欄。
// 入力は、このブラウザの中（localStorage）に、すぐ保存する。ログインしている人の年表は、nenpyo-cloud.js が Firebase にも保存する。
(function () {
  var KEY = 'familetter-nenpyo-v1';
  var EV = window.FL_EVENTS || {};
  var SC = window.FL_SCHOOLS;
  var by = document.getElementById('by');
  var bm = document.getElementById('bm');
  var bd = document.getElementById('bd');
  var err = document.getElementById('birthErr');
  var out = document.getElementById('nenOut');
  var box = document.getElementById('periods');
  var saved = document.getElementById('saved');
  var realName = document.getElementById('realName');
  var undoBtn = document.getElementById('undo');
  var prog = document.getElementById('nenProg');
  var thisYear = new Date().getFullYear();

  var PERIODS = [
    { id: 'pre', title: '小学校に入るまで', ask: '保育園や幼稚園の名前と場所（市区町村）を入力してください', ex: '○○幼稚園', from: null, len: null },
    { id: 'sho', title: '小学校', ask: '小学校の名前と場所（市区町村）を入力してください', ex: '○○小学校', from: 0, len: 6 },
    { id: 'chu', title: '中学校', ask: '中学校の名前と場所（市区町村）を入力してください', ex: '○○中学校', from: 6, len: 3 },
    { id: 'kou', title: '高校、専門学校、高専', ask: '高校、専門学校、高専の名前と場所（市区町村）を入力してください', ex: '豊橋工業', from: 9, len: 3 },
    { id: 'dai', title: '大学、専門学校', ask: '大学、専門学校の名前と場所（市区町村）を入力してください', ex: '○○大学', from: 12, len: 4 }
  ];

  function blank() { return { y: '', m: '', d: '', name: '', find: false, schools: {}, updatedAt: 0, owner: '' }; }
  var state = blank();
  var before = null;
  var mates = {};   // 学校の行ごとの、同じ学年の人のあだ名。nenpyo-cloud.js が入れる。
  var listeners = [];

  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (s && typeof s === 'object') state = Object.assign(blank(), s);
    } catch (e) {}
  }
  var savedTimer = 0;
  function flash(text, isErr) {
    saved.textContent = text;
    saved.classList.toggle('is-err', !!isErr);
    clearTimeout(savedTimer);
    if (!isErr) savedTimer = setTimeout(function () { saved.textContent = ''; }, 2500);
  }
  function save() {
    state.updatedAt = Date.now();
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      flash('保存しました');
    } catch (e) {
      flash('保存できませんでした。ブラウザの設定で、このページの保存が止められています。', true);
    }
    listeners.forEach(function (f) { try { f(state); } catch (e) { console.error(e); } });
    showProgress();
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function rowsOf(id) {
    if (!state.schools[id] || !state.schools[id].length) state.schools[id] = [{ name: '', place: '', nick: '', code: '' }];
    return state.schools[id];
  }

  // 小学校に入る年。1月1日から4月1日までに生まれた人は、1年早く入る。
  function entryYear() {
    var y = +state.y, m = +state.m, d = +state.d;
    var early = m && (m < 4 || (m === 4 && d === 1));
    return y + (early ? 6 : 7);
  }
  function span(p) {
    var y = +state.y, ent = entryYear();
    var from = p.from == null ? y : ent + p.from;
    var to = p.from == null ? ent - 1 : from + p.len - 1;
    return { from: from, to: to };
  }

  // 出来事の種類ごとの絵（イメージカット）。字を読む前に、何の出来事かが分かるようにする。
  var ICONS = [
    { k: 'sport', re: /オリンピック|パラリンピック|W杯|WBC|ホームラン|金メダル|引退|連勝|Jリーグ|甲子園|ラグビー|なでしこ/, c: '#2f7dd1', d: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4' },
    { k: 'quake', re: /地震|震災|台風|豪雨|事故/, c: '#c0271a', d: 'M3 12h3l2-6 3 12 3-9 2 3h5' },
    { k: 'expo', re: /万博|博覧会|ディズニー|USJ|開園|動物園|パンダ/, c: '#e08a1e', d: 'M4 20V10l8-6 8 6v10M9 20v-6h6v6' },
    { k: 'train', re: /新幹線|地下鉄|開業|開通|トンネル|大橋|空港|JR|駅|スカイツリー|タワー|ドーム/, c: '#2c7a4b', d: 'M6 4h12a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V6a2 2 0 0 1 2-2zM4 11h16M8 21l2-3M16 21l-2-3' },
    { k: 'space', re: /宇宙|アポロ|衛星|はやぶさ|スペースシャトル|ガガーリン/, c: '#5b4bb7', d: 'M12 3c3 2 5 6 5 10l-2 3H9l-2-3c0-4 2-8 5-10zM9 16l-2 5 3-2M15 16l2 5-3-2M12 9v2' },
    { k: 'culture', re: /放送|アニメ|映画|ヒット|公開|紅白|ゴジラ|芥川賞|ビートルズ|ラジオ|テレビ|おしん|ガンダム/, c: '#d1477a', d: 'M4 6h16v12H4zM9 9l6 3-6 3z' },
    { k: 'goods', re: /発売|発行|開店|硬貨|札|ゲーム|インベーダー|ファミリーコンピュータ|プレイステーション|ポケットモンスター|たまごっち|iモード|ルービック|ウォークマン|ラーメン|ヌードル|人形|Windows/, c: '#8a5a2b', d: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8' },
    { k: 'award', re: /ノーベル/, c: '#b8860b', d: 'M12 15a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM9 14l-2 7 5-3 5 3-2-7' },
    { k: 'era', re: /から(大正|昭和|平成|令和)へ|^(大正|昭和|平成|令和)/, c: '#6f625a', d: 'M5 5h14v15H5zM5 9h14M9 3v4M15 3v4' },
    { k: 'news', re: /.*/, c: '#4a5660', d: 'M5 4h11l3 3v13H5zM8 9h8M8 13h8M8 17h5' }
  ];
  function iconFor(t) {
    for (var i = 0; i < ICONS.length; i++) if (ICONS[i].re.test(t)) return ICONS[i];
    return ICONS[ICONS.length - 1];
  }
  function evItem(t) {
    var ic = iconFor(t);
    var li = el('li', 'ev-i ev-' + ic.k);
    li.innerHTML = '<span class="ev-ic" style="background:' + ic.c + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + ic.d + '"/></svg></span>';
    li.appendChild(el('span', 'ev-t', t));
    return li;
  }

  // 同じ学年の人のあだ名。「ゆきちゃん」のように、さんを付けると変になる呼び方には、さんを付けない。
  function san(n) { return /(さん|ちゃん|くん|君|様|さま|氏)$/.test(n) ? n : n + 'さん'; }
  function matesText(list) {
    if (!list || !list.length) return '';
    var names = list.slice(0, 5).map(san);
    return names.join('、') + (list.length > 5 ? 'ほか ' + (list.length - 5) + '人' : '') + 'がいます';
  }

  function schoolRow(p, rows, i) {
    var r = rows[i];
    if (r.code == null) r.code = '';
    var wrap = el('div', 'sc-row');
    var lid = 'sug-' + p.id + '-' + i;
    var n = el('input'); n.type = 'text'; n.placeholder = '例：' + p.ex; n.value = r.name; n.setAttribute('aria-label', '学校の名前');
    n.setAttribute('role', 'combobox'); n.setAttribute('aria-autocomplete', 'list'); n.setAttribute('aria-expanded', 'false'); n.setAttribute('aria-controls', lid);
    n.autocomplete = 'off'; n.className = 'sc-name';
    var pl = el('input'); pl.type = 'text'; pl.placeholder = '例：豊橋市'; pl.value = r.place; pl.setAttribute('aria-label', '場所（市区町村）'); pl.className = 'sc-place';
    var del = el('button', 'sc-del'); del.type = 'button';
    del.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg><span>消す</span>';
    del.setAttribute('aria-label', 'この学校を消す');
    var nameBox = el('div', 'sc-namebox'); nameBox.appendChild(n);
    var sug = el('ul', 'sc-sug'); sug.id = lid; sug.setAttribute('role', 'listbox'); sug.hidden = true; nameBox.appendChild(sug);
    var line = el('div', 'sc-line'); line.appendChild(nameBox); line.appendChild(pl); line.appendChild(del);
    wrap.appendChild(line);
    var hint = el('p', 'sc-now'); hint.setAttribute('role', 'status'); wrap.appendChild(hint);
    var mt = el('p', 'sc-mates'); wrap.appendChild(mt);
    var nickBox = el('label', 'sc-nick');
    nickBox.appendChild(el('span', '', 'この時のあだ名を教えてください'));
    var nk = el('input'); nk.type = 'text'; nk.value = r.nick; nk.placeholder = '例：ゆきちゃん'; nk.maxLength = 40;
    nickBox.appendChild(nk);
    nickBox.appendChild(el('small', '', '友達が見つけてくれるかもしれません'));
    wrap.appendChild(nickBox);

    var items = [], active = -1, timer = 0, seq = 0;
    function closeSug() { sug.hidden = true; sug.textContent = ''; items = []; active = -1; n.setAttribute('aria-expanded', 'false'); n.removeAttribute('aria-activedescendant'); }
    function pick(o) {
      r.name = o.name; r.place = o.city; r.code = o.code; r.closed = o.closed || 0;
      r.next = o.next ? o.next.name : '';
      n.value = r.name; pl.value = r.place;
      closeSug(); refresh(); save();
      nk.focus();
    }
    function showSug(list) {
      sug.textContent = ''; items = list; active = -1;
      if (!list.length) { closeSug(); return; }
      list.forEach(function (o, k) {
        var li = el('li', 'sc-opt'); li.id = lid + '-' + k; li.setAttribute('role', 'option');
        li.appendChild(el('b', '', o.name));
        var sub = o.city || '';
        if (o.closed) sub += (sub ? '　' : '') + o.closed + '年に閉校' + (o.next ? '（' + o.next.name + 'に引きつがれています）' : '');
        li.appendChild(el('span', '', sub));
        li.addEventListener('mousedown', function (e) { e.preventDefault(); pick(o); });
        sug.appendChild(li);
      });
      sug.hidden = false; n.setAttribute('aria-expanded', 'true');
    }
    function setActive(k) {
      if (!items.length) return;
      active = (k + items.length) % items.length;
      Array.prototype.forEach.call(sug.children, function (c, j) { c.classList.toggle('is-on', j === active); c.setAttribute('aria-selected', j === active ? 'true' : 'false'); });
      n.setAttribute('aria-activedescendant', lid + '-' + active);
    }
    function lookup() {
      clearTimeout(timer);
      var my = ++seq;
      timer = setTimeout(function () {
        if (!SC) return;
        SC.search(p.id, n.value, pl.value, 8, places()).then(function (list) {
          if (my !== seq || document.activeElement !== n) return;
          // 選んだ学校と同じ名前だけが出る時は、候補を出さない
          if (list.length === 1 && list[0].name === n.value && !list[0].closed) { closeSug(); return; }
          showSug(list);
        }).catch(function () { closeSug(); });
      }, 120);
    }

    function refresh() {
      var text = '';
      var rn = SC && SC.renamed(p.id, r.name);
      if (rn) {
        text = rn.same ? '現在の' + rn.now + 'ですね（' + rn.full + '）' : '現在の' + rn.full + 'に引きつがれています（' + rn.year + '年）';
        if (rn.same && !r.code) {
          SC.codeOf(p.id, rn.full).then(function (c) { if (c && r.name && SC.renamed(p.id, r.name) === rn && !r.code) { r.code = c; save(); } }).catch(function () {});
        }
      } else if (r.code && r.closed && r.next) {
        text = 'この学校は' + r.closed + '年に閉校し、' + r.next + 'に引きつがれています';
      } else if (!r.code && SC && r.name.trim().length >= 4) {
        // 候補を選ばずに、正式な名前をそのまま入れた人にも、学校コードを付ける（同じ学校の人を見つけるため）
        var nm0 = r.name, pl0 = r.place;
        SC.codeOf(p.id, nm0, pl0).then(function (c) { if (c && !r.code && r.name === nm0 && r.place === pl0) { r.code = c; save(); } }).catch(function () {});
      }
      hint.textContent = text;
      hint.hidden = !text;
      nickBox.hidden = !r.name.trim();
      var m = mates[keyOf(p.id, r)] || [];
      mt.textContent = matesText(m);
      mt.hidden = !m.length;
    }
    n.addEventListener('input', function () {
      r.name = n.value; r.code = ''; r.closed = 0; r.next = '';
      refresh(); save(); lookup();
    });
    n.addEventListener('focus', function () { if (n.value.trim().length >= 2 && !r.code) lookup(); });
    n.addEventListener('blur', function () { setTimeout(closeSug, 150); });
    n.addEventListener('keydown', function (e) {
      if (sug.hidden) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
      else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(items[active]); }
      else if (e.key === 'Escape') { closeSug(); }
    });
    pl.addEventListener('input', function () { r.place = pl.value; if (!r.closed) r.code = ''; refresh(); save(); });
    nk.addEventListener('input', function () { r.nick = nk.value; save(); });
    del.addEventListener('click', function () {
      remember();
      rows.splice(i, 1);
      save(); render();
      flash('学校を1つ消しました。「消した入力を元に戻す」で戻せます');
    });
    refresh();
    wrap._refresh = refresh;
    return wrap;
  }

  // この人が、学校の欄に入れた場所の一覧。例：小学校に「豊橋市」と入れた人には、中学校の候補でも豊橋市の学校を先に出す。
  function places() {
    var out = [];
    Object.keys(state.schools).forEach(function (k) { (state.schools[k] || []).forEach(function (r) { if (r.place && out.indexOf(r.place) < 0) out.push(r.place); }); });
    return out;
  }

  // 同じ学校の同じ学年を見分けるための、学校の行ごとの印。学校コードがある時は学校コード、無い時は名前と場所。
  function keyOf(pid, r) {
    var nm = SC ? SC.norm : function (s) { return String(s || '').trim(); };
    var school = r.code ? 'c:' + r.code : 'n:' + nm(r.name) + '|' + nm(r.place).replace(/[市区町村]$/, '');
    return school + '|' + entryYear();
  }

  function render() {
    var y = +state.y;
    box.textContent = '';
    PERIODS.forEach(function (p) {
      var s = span(p), from = s.from, to = s.to;
      if (from > thisYear) return;
      var sec = el('section', 'period');
      var h = el('h3');
      h.appendChild(el('b', '', p.title));
      h.appendChild(el('span', '', from + '年〜' + Math.min(to, thisYear) + '年　' + (from - y) + '歳〜' + (Math.min(to, thisYear) - y) + '歳'));
      sec.appendChild(h);
      var cols = el('div', 'cols');
      var left = el('ol', 'ev');
      for (var yy = from; yy <= to && yy <= thisYear; yy++) {
        var li = el('li');
        li.appendChild(el('b', '', yy + '年'));
        li.appendChild(el('span', 'age', (yy - y) + '歳'));
        var ul = el('ul');
        (EV[yy] || []).forEach(function (t) { ul.appendChild(evItem(t)); });
        li.appendChild(ul);
        left.appendChild(li);
      }
      cols.appendChild(left);
      var right = el('div', 'you');
      right.appendChild(el('p', 'ask', p.ask));
      var rows = rowsOf(p.id);
      rows.forEach(function (_, i) { right.appendChild(schoolRow(p, rows, i)); });
      var add = el('button', 'sc-add'); add.type = 'button'; add.textContent = '＋ 転校した時は、もう1校足す';
      add.addEventListener('click', function () {
        rows.push({ name: '', place: '', nick: '', code: '' });
        save(); render();
        var ins = box.querySelectorAll('[data-p="' + p.id + '"] .sc-row');
        var last = ins[ins.length - 1];
        if (last) last.querySelector('input').focus();
      });
      right.appendChild(add);
      sec.setAttribute('data-p', p.id);
      cols.appendChild(right);
      sec.appendChild(cols);
      box.appendChild(sec);
    });
    showProgress();
  }

  // 年表がどこまでできたかを、5つの丸で見せる。最後まで入れたくなるように。
  function showProgress() {
    if (!prog) return;
    var shown = PERIODS.filter(function (p) { return span(p).from <= thisYear; });
    var done = shown.filter(function (p) { return (state.schools[p.id] || []).some(function (r) { return r.name && r.name.trim(); }); });
    prog.textContent = '';
    var dots = el('span', 'prog-dots');
    shown.forEach(function (p) {
      var ok = done.indexOf(p) >= 0;
      var a = el('a', 'prog-dot' + (ok ? ' is-done' : ''));
      a.href = '#'; a.title = p.title + (ok ? '（入力済み）' : '（まだ）');
      a.setAttribute('aria-label', a.title);
      a.addEventListener('click', function (e) {
        e.preventDefault();
        var sec = box.querySelector('[data-p="' + p.id + '"]');
        if (sec) { sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); var inp = sec.querySelector('.sc-name'); if (inp) inp.focus({ preventScroll: true }); }
      });
      dots.appendChild(a);
    });
    prog.appendChild(dots);
    var left = shown.length - done.length;
    prog.appendChild(el('span', 'prog-t', left ? '年表の完成まで、あと ' + left + ' つ' : '年表ができました'));
    prog.classList.toggle('is-done', !left);
  }

  function remember() {
    before = JSON.stringify(state);
    undoBtn.hidden = false;
  }

  function check() {
    var y = +state.y;
    if (!/^\d{4}$/.test(state.y)) {
      err.hidden = state.y.length < 4;
      err.textContent = '生まれた年を、西暦の数字4つで入れてください。例：1972';
      out.hidden = true;
      return;
    }
    if (y < 1900 || y > thisYear) {
      err.hidden = false;
      err.textContent = '生まれた年は、1900 から ' + thisYear + ' までの数字で入れてください。';
      out.hidden = true;
      return;
    }
    err.hidden = true;
    out.hidden = false;
    render();
  }

  function fillDays() {
    var keep = state.d;
    var max = state.m ? new Date(+state.y || 2000, +state.m, 0).getDate() : 31;
    bd.textContent = '';
    var o = el('option', '', '--'); o.value = ''; bd.appendChild(o);
    for (var i = 1; i <= max; i++) { o = el('option', '', String(i)); o.value = String(i); bd.appendChild(o); }
    if (+keep > max) { keep = ''; state.d = ''; }
    bd.value = keep;
  }
  function showAll() {
    by.value = state.y; bm.value = state.m; fillDays(); realName.value = state.name || '';
    document.getElementById('honmyo').hidden = !state.find;
    check();
  }

  for (var i = 1; i <= 12; i++) { var o = el('option', '', String(i)); o.value = String(i); bm.appendChild(o); }
  load();
  showAll();

  by.addEventListener('input', function () {
    by.value = by.value.replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }).replace(/\D/g, '');
    state.y = by.value; fillDays(); save(); check();
  });
  bm.addEventListener('change', function () { state.m = bm.value; fillDays(); save(); check(); });
  bd.addEventListener('change', function () { state.d = bd.value; save(); check(); });
  realName.addEventListener('input', function () { state.name = realName.value; save(); });

  document.getElementById('clearAll').addEventListener('click', function () {
    remember();
    state = blank();
    showAll();
    save();
    // 「消した入力を元に戻す」のボタンが見えるように、年表の場所は出したままにする
    out.hidden = false; box.textContent = ''; if (prog) prog.textContent = '';
    flash('入力を全部消しました。「消した入力を元に戻す」で戻せます');
  });
  undoBtn.addEventListener('click', function () {
    if (!before) return;
    state = JSON.parse(before); before = null; undoBtn.hidden = true;
    showAll();
    save();
    flash('元に戻しました');
  });
  // 「同級生や子孫に見つけてもらう」を押した時だけ、本名の欄を出す
  var honmyo = document.getElementById('honmyo');
  document.getElementById('findMe').addEventListener('click', function () {
    honmyo.hidden = false;
    state.find = true; save();
    honmyo.scrollIntoView({ behavior: 'smooth', block: 'center' });
    realName.focus({ preventScroll: true });
  });

  // 年表を PDF にする。年表の区切りごとに絵にして、A4 の紙に順に並べる。
  var pdfBtn = document.getElementById('savePdf');
  var pdfMsg = document.getElementById('pdfMsg');
  function loadScript(src) {
    return new Promise(function (ok, ng) {
      var sc = document.createElement('script');
      sc.src = src; sc.onload = ok; sc.onerror = ng;
      document.head.appendChild(sc);
    });
  }
  function pdfBlocks() {
    var y = +state.y;
    var sheet = el('div', 'pdf-sheet');
    var head = el('div', 'pdf-block pdf-top');
    head.appendChild(el('h1', '', 'あなたの年表'));
    head.appendChild(el('p', '', state.y + '年' + (state.m ? state.m + '月' : '') + (state.d ? state.d + '日' : '') + ' 生まれ'));
    sheet.appendChild(head);
    PERIODS.forEach(function (p) {
      var s = span(p), from = s.from, to = Math.min(s.to, thisYear);
      if (from > thisYear) return;
      var blk = el('div', 'pdf-block');
      var h = el('h2'); h.appendChild(el('b', '', p.title)); h.appendChild(el('span', '', from + '年〜' + to + '年　' + (from - y) + '歳〜' + (to - y) + '歳'));
      blk.appendChild(h);
      var cols = el('div', 'pdf-cols');
      var left = el('div');
      for (var yy = from; yy <= to; yy++) {
        var row = el('p', 'pdf-ev');
        row.appendChild(el('b', '', yy + '年'));
        row.appendChild(el('span', '', (EV[yy] || []).join('、')));
        left.appendChild(row);
      }
      var right = el('div', 'pdf-you');
      (state.schools[p.id] || []).forEach(function (r) {
        if (!r.name.trim()) return;
        right.appendChild(el('p', 'pdf-school', r.name + (r.place ? '（' + r.place + '）' : '')));
        if (r.nick) right.appendChild(el('p', 'pdf-nick', 'あだ名：' + r.nick));
      });
      cols.appendChild(left); cols.appendChild(right);
      blk.appendChild(cols);
      sheet.appendChild(blk);
    });
    var foot = el('div', 'pdf-block pdf-foot'); foot.appendChild(el('p', '', 'Familetter（ファミレター）　carryletters.com'));
    sheet.appendChild(foot);
    return sheet;
  }
  pdfBtn.addEventListener('click', function () {
    pdfBtn.disabled = true;
    pdfMsg.className = 'pdf-msg';
    pdfMsg.textContent = 'PDFを作っています…';
    var sheet = pdfBlocks();
    document.body.appendChild(sheet);
    var need = [];
    if (!window.html2canvas) need.push(loadScript('vendor/html2canvas.min.js'));
    if (!window.jspdf) need.push(loadScript('vendor/jspdf.umd.min.js'));
    Promise.all(need).then(function () {
      return document.fonts && document.fonts.ready;
    }).then(function () {
      var blocks = Array.prototype.slice.call(sheet.children);
      var pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
      var W = 210, H = 297, M = 14, yPos = M;
      var chain = Promise.resolve();
      blocks.forEach(function (b) {
        chain = chain.then(function () {
          return window.html2canvas(b, { scale: 2, backgroundColor: '#ffffff' }).then(function (c) {
            var h = c.height * (W - M * 2) / c.width;
            if (yPos + h > H - M && yPos > M) { pdf.addPage(); yPos = M; }
            pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', M, yPos, W - M * 2, h);
            yPos += h;
          });
        });
      });
      return chain.then(function () { pdf.save('あなたの年表.pdf'); });
    }).then(function () {
      pdfMsg.textContent = 'PDFをダウンロードしました。ファイルの名前は「あなたの年表.pdf」です。';
    }).catch(function () {
      pdfMsg.className = 'pdf-msg is-err';
      pdfMsg.textContent = 'PDFを作れませんでした。もう一度「年表をPDFでダウンロード」を押してください。';
    }).then(function () {
      sheet.remove();
      pdfBtn.disabled = false;
    });
  });

  // nenpyo-cloud.js（Firebase に保存する部品）に渡す窓口
  var KIND = {}; PERIODS.forEach(function (p) { KIND[p.id] = p.title; });
  window.FL_NENPYO = {
    periods: PERIODS,
    get: function () { return JSON.parse(JSON.stringify(state)); },
    // Firebase に保存してあった年表で、このブラウザの年表を置きかえる
    replace: function (s) {
      before = null; undoBtn.hidden = true;
      state = Object.assign(blank(), s);
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
      showAll();
    },
    onSave: function (f) { listeners.push(f); },
    // ログインしていない時に入れた年表を、ログインした人の年表にする（owner は、その人の uid）
    claim: function (uid) {
      state.owner = uid;
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    },
    entryYear: entryYear,
    span: function (id) { return span(PERIODS.filter(function (p) { return p.id === id; })[0]); },
    keyOf: keyOf,
    kindName: function (id) { return KIND[id]; },
    kindId: function (name) { for (var k in KIND) if (KIND[k] === name) return k; return ''; },
    setMates: function (m) {
      mates = m || {};
      Array.prototype.forEach.call(box.querySelectorAll('.sc-row'), function (w) { if (w._refresh) w._refresh(); });
    },
    status: function (text, isErr) { flash(text, isErr); },
    note: function (html) { var n = document.getElementById('nenNote'); if (n) n.innerHTML = html; }
  };
  if (state.y) check();
})();
