// 生年月日を入れると、「あなたの年表」を作る。
// 左側に、その年の出来事。右側に、学校の名前、場所、あだ名を入れる欄。
(function () {
  var KEY = 'familetter-nenpyo-v1';
  var EV = window.FL_EVENTS || {};
  var by = document.getElementById('by');
  var bm = document.getElementById('bm');
  var bd = document.getElementById('bd');
  var err = document.getElementById('birthErr');
  var out = document.getElementById('nenOut');
  var box = document.getElementById('periods');
  var saved = document.getElementById('saved');
  var realName = document.getElementById('realName');
  var undoBtn = document.getElementById('undo');
  var thisYear = new Date().getFullYear();

  // 名前が変わった学校。見本では、1校だけ入れてある。
  var RENAMED = [{ old: '豊橋工業', now: '豊橋工科', full: '愛知県立豊橋工科高等学校' }];

  var PERIODS = [
    { id: 'pre', title: '小学校に入るまで', ask: '保育園や幼稚園の名前と場所（市区町村）を入力してください', ex: '○○保育園', from: null, len: null },
    { id: 'sho', title: '小学校', ask: '小学校の名前と場所（市区町村）を入力してください', ex: '○○小学校', from: 0, len: 6 },
    { id: 'chu', title: '中学校', ask: '中学校の名前と場所（市区町村）を入力してください', ex: '○○中学校', from: 6, len: 3 },
    { id: 'kou', title: '高校、専門学校、高専', ask: '高校、専門学校、高専の名前と場所（市区町村）を入力してください', ex: '豊橋工業', from: 9, len: 3 },
    { id: 'dai', title: '大学、専門学校', ask: '大学、専門学校の名前と場所（市区町村）を入力してください', ex: '○○大学', from: 12, len: 4 }
  ];

  var state = { y: '', m: '', d: '', name: '', schools: {} };
  var before = null;

  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (s && typeof s === 'object') state = Object.assign(state, s);
    } catch (e) {}
  }
  var savedTimer = 0;
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      saved.textContent = '保存しました';
    } catch (e) {
      saved.textContent = '保存できませんでした。ブラウザの設定で、このページの保存が止められています。';
    }
    clearTimeout(savedTimer);
    savedTimer = setTimeout(function () { saved.textContent = ''; }, 2500);
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function rowsOf(id) {
    if (!state.schools[id] || !state.schools[id].length) state.schools[id] = [{ name: '', place: '', nick: '' }];
    return state.schools[id];
  }

  // 小学校に入る年。1月1日から4月1日までに生まれた人は、1年早く入る。
  function entryYear() {
    var y = +state.y, m = +state.m, d = +state.d;
    var early = m && (m < 4 || (m === 4 && d === 1));
    return y + (early ? 6 : 7);
  }

  function schoolRow(p, rows, i) {
    var r = rows[i];
    var wrap = el('div', 'sc-row');
    var n = el('input'); n.type = 'text'; n.placeholder = '例：' + p.ex; n.value = r.name; n.setAttribute('aria-label', '名前');
    var pl = el('input'); pl.type = 'text'; pl.placeholder = '例：豊橋市'; pl.value = r.place; pl.setAttribute('aria-label', '場所（市区町村）'); pl.className = 'sc-place';
    var del = el('button', 'sc-del'); del.type = 'button';
    del.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg><span>消す</span>';
    var line = el('div', 'sc-line'); line.appendChild(n); line.appendChild(pl); line.appendChild(del);
    wrap.appendChild(line);
    var hint = el('p', 'sc-now'); wrap.appendChild(hint);
    var nickBox = el('label', 'sc-nick');
    nickBox.appendChild(el('span', '', 'この時のあだ名を教えてください'));
    var nk = el('input'); nk.type = 'text'; nk.value = r.nick; nk.placeholder = '例：ゆきちゃん';
    nickBox.appendChild(nk);
    nickBox.appendChild(el('small', '', '友達が見つけてくれるかもしれません'));
    wrap.appendChild(nickBox);

    function refresh() {
      var hit = null;
      RENAMED.forEach(function (x) { if (r.name.indexOf(x.old) >= 0) hit = x; });
      hint.textContent = hit ? '現在の' + hit.now + 'ですね（' + hit.full + '）' : '';
      hint.hidden = !hit;
      nickBox.hidden = !r.name.trim();
    }
    n.addEventListener('input', function () { r.name = n.value; refresh(); save(); });
    pl.addEventListener('input', function () { r.place = pl.value; save(); });
    nk.addEventListener('input', function () { r.nick = nk.value; save(); });
    del.addEventListener('click', function () {
      remember();
      rows.splice(i, 1);
      save(); render();
    });
    refresh();
    return wrap;
  }

  function render() {
    var y = +state.y;
    box.textContent = '';
    var ent = entryYear();
    PERIODS.forEach(function (p) {
      var from = p.from == null ? y : ent + p.from;
      var to = p.from == null ? ent - 1 : from + p.len - 1;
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
        (EV[yy] || []).forEach(function (t) { ul.appendChild(el('li', '', t)); });
        li.appendChild(ul);
        left.appendChild(li);
      }
      cols.appendChild(left);
      var right = el('div', 'you');
      right.appendChild(el('p', 'ask', p.ask));
      var rows = rowsOf(p.id);
      rows.forEach(function (_, i) { right.appendChild(schoolRow(p, rows, i)); });
      var add = el('button', 'sc-add'); add.type = 'button'; add.textContent = '＋ もう1つ足す';
      add.addEventListener('click', function () {
        rows.push({ name: '', place: '', nick: '' });
        save(); render();
        var ins = box.querySelectorAll('[data-p="' + p.id + '"] .sc-row:last-of-type input');
        if (ins[0]) ins[0].focus();
      });
      right.appendChild(add);
      sec.setAttribute('data-p', p.id);
      cols.appendChild(right);
      sec.appendChild(cols);
      box.appendChild(sec);
    });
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

  for (var i = 1; i <= 12; i++) { var o = el('option', '', String(i)); o.value = String(i); bm.appendChild(o); }
  load();
  by.value = state.y; bm.value = state.m; fillDays(); realName.value = state.name;

  by.addEventListener('input', function () {
    by.value = by.value.replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }).replace(/\D/g, '');
    state.y = by.value; fillDays(); save(); check();
  });
  bm.addEventListener('change', function () { state.m = bm.value; fillDays(); save(); check(); });
  bd.addEventListener('change', function () { state.d = bd.value; save(); check(); });
  realName.addEventListener('input', function () { state.name = realName.value; save(); });

  document.getElementById('clearAll').addEventListener('click', function () {
    remember();
    state = { y: '', m: '', d: '', name: '', schools: {} };
    by.value = ''; bm.value = ''; fillDays(); realName.value = '';
    save(); check();
    saved.textContent = '入力を全部消しました';
    out.hidden = false; box.textContent = '';
  });
  undoBtn.addEventListener('click', function () {
    if (!before) return;
    state = JSON.parse(before); before = null; undoBtn.hidden = true;
    by.value = state.y; bm.value = state.m; fillDays(); realName.value = state.name;
    save(); check();
    saved.textContent = '元に戻しました';
  });
  document.getElementById('saveFile').addEventListener('click', function () {
    var y = +state.y, ent = entryYear(), lines = ['あなたの年表', '生年月日：' + state.y + '年' + (state.m ? state.m + '月' : '') + (state.d ? state.d + '日' : ''), ''];
    PERIODS.forEach(function (p) {
      var from = p.from == null ? y : ent + p.from;
      var to = p.from == null ? ent - 1 : from + p.len - 1;
      if (from > thisYear) return;
      lines.push('■ ' + p.title + '（' + from + '年〜' + Math.min(to, thisYear) + '年）');
      rowsOf(p.id).forEach(function (r) {
        if (r.name.trim()) lines.push('  ' + r.name + (r.place ? '（' + r.place + '）' : '') + (r.nick ? '　あだ名：' + r.nick : ''));
      });
      for (var yy = from; yy <= to && yy <= thisYear; yy++) lines.push('  ' + yy + '年（' + (yy - y) + '歳）　' + (EV[yy] || []).join('、'));
      lines.push('');
    });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/plain' }));
    a.download = 'あなたの年表.txt';
    document.body.appendChild(a); a.click(); a.remove();
  });

  if (state.y) check();
})();
