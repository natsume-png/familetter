// 年表の「学校の候補」を出す。学校の一覧は schools/*.json（tools/build_schools.py が作る）。
// 1行は [学校コード, 学校名, 市区町村, 廃止した年（現存は 0）, 移行後の学校コード]。
(function () {
  var cache = {};
  var byCode = {};

  function norm(s) {
    s = String(s || '');
    if (s.normalize) s = s.normalize('NFKC');
    return s.replace(/[\s　]/g, '').replace(/髙/g, '高').replace(/﨑/g, '崎');
  }
  // 利用者が縮めて書く言い方を、学校コードの一覧の正式な書き方に直す。例：「時習館高校」→「時習館高等学校」
  function expand(q) {
    return q.replace(/高校$/, '高等学校').replace(/高専$/, '高等専門学校').replace(/短大$/, '短期大学')
      .replace(/中$/, '中学校').replace(/小$/, '小学校').replace(/高$/, '高等学校');
  }

  function load(kind) {
    if (!cache[kind]) {
      cache[kind] = fetch('schools/' + kind + '.json').then(function (r) {
        if (!r.ok) throw new Error('schools ' + r.status);
        return r.json();
      }).then(function (d) {
        d.rows.forEach(function (r) { byCode[r[0]] = r; });
        d.idx = d.rows.map(function (r) { return norm(r[1]); });
        return d;
      }).catch(function (e) { delete cache[kind]; throw e; });
    }
    return cache[kind];
  }

  // 候補を、合う順に最大 max 件返す。
  // near：この人が、ほかの学校の欄に入れた場所。場所の欄が空の時、近くの学校を先に出すのに使う。
  function search(kind, q, place, max, near) {
    max = max || 8;
    var nq = norm(q);
    if (nq.length < 2) return Promise.resolve([]);
    var eq = expand(nq);
    var np = norm(place).replace(/[市区町村]$/, '');
    var nn = (near || []).map(function (x) { return norm(x).replace(/[市区町村]$/, ''); }).filter(Boolean);
    return load(kind).then(function (d) {
      var hits = [];
      for (var i = 0; i < d.rows.length; i++) {
        var n = d.idx[i];
        var at = n.indexOf(eq);
        if (at < 0 && eq !== nq) at = n.indexOf(nq);
        if (at < 0) continue;
        var r = d.rows[i];
        var score = 0;
        if (np && r[2].indexOf(np) >= 0) score += 100;
        else if (!np && nn.some(function (x) { return r[2].indexOf(x) >= 0; })) score += 60;
        if (r[3]) score -= 20;                // 廃止した学校は、あとに回す
        if (n === eq || n === nq) score += 50; // 名前がぴったり同じ
        score -= n.length * 0.5;              // 短い名前（「○○市立」が付かない名前など）を先に
        hits.push({ r: r, s: score });
      }
      hits.sort(function (a, b) { return b.s - a.s; });
      return hits.slice(0, max).map(function (h) { return toObj(h.r); });
    });
  }

  function toObj(r) {
    var o = { code: r[0], name: r[1], city: r[2], closed: r[3] || 0, next: null };
    if (r[4] && byCode[r[4]]) o.next = { code: r[4], name: byCode[r[4]][1], city: byCode[r[4]][2] };
    return o;
  }

  // 名前が変わった学校の一覧（renamed.js）から、当てはまる物を返す。
  function renamed(kind, q) {
    var nq = norm(q);
    if (!nq) return null;
    var list = window.FL_RENAMED || [];
    for (var i = 0; i < list.length; i++) {
      var x = list[i];
      if (x.kinds && x.kinds.indexOf(kind) < 0) continue;
      if (nq.indexOf(norm(x.old)) < 0) continue;
      if (nq.indexOf(norm(x.full)) >= 0) continue; // 今の正式な名前を入れた人には出さない
      if ((x.not || []).some(function (w) { return nq.indexOf(w) >= 0; })) continue;
      return x;
    }
    return null;
  }

  // 正式な名前から、学校コードを引く。同じ名前の学校が2つ以上ある時は、場所（市区町村）で1つに決まる時だけ返す。
  // 例：「愛知県立豊橋工科高等学校」→ D123210001348。「ひまわり幼稚園」は全国にたくさんあるので、場所が無いと返さない。
  function codeOf(kind, fullName, place) {
    return load(kind).then(function (d) {
      var n = norm(fullName), np = norm(place).replace(/[市区町村]$/, '');
      var hit = [];
      for (var i = 0; i < d.rows.length; i++) if (d.idx[i] === n && !d.rows[i][3]) hit.push(d.rows[i]);
      if (hit.length > 1 && np) hit = hit.filter(function (r) { return r[2].indexOf(np) >= 0; });
      return hit.length === 1 ? hit[0][0] : '';
    });
  }

  window.FL_SCHOOLS = { load: load, search: search, renamed: renamed, codeOf: codeOf, norm: norm };
})();
