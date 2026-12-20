// 写真を、決まった秒数ごとに、次の写真へスライドさせる。
(function () {
  var track = document.getElementById('track');
  var slides = Array.prototype.slice.call(track.children);
  var n = slides.length;
  var now = document.getElementById('now');
  var bar = document.getElementById('bar');
  var fill = document.getElementById('fill');
  var play = document.getElementById('play');
  var playLabel = document.getElementById('playLabel');
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var cur = 0;
  var paused = false;
  var timer = 0;

  function seconds() {
    return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sec')) || 6.5;
  }
  function leftOf(i) {
    var s = slides[i];
    return s.offsetLeft - track.offsetLeft - (track.clientWidth - s.offsetWidth) / 2;
  }
  function show(i) {
    if (i === cur && slides[i].classList.contains('is-active')) return;
    slides[cur].classList.remove('is-active');
    cur = i;
    slides[cur].classList.add('is-active');
    now.textContent = (cur + 1 < 10 ? '0' : '') + (cur + 1);
    fill.style.width = ((cur + 1) / n * 100) + '%';
    bar.setAttribute('aria-valuenow', cur + 1);
    // 次の写真を、先に読み込んでおく
    var nx = slides[(cur + 1) % n].querySelector('img');
    if (nx) nx.loading = 'eager';
    arm();
  }
  function go(i, auto) {
    i = (i + n) % n;
    var far = Math.abs(i - cur) > 1;
    if (far) {
      // 離れた写真へは、途中の写真を通らずに移る
      track.classList.add('is-jump');
      track.scrollLeft = leftOf(i);
      show(i);
      requestAnimationFrame(function () { track.classList.remove('is-jump'); });
    } else {
      track.scrollTo({ left: leftOf(i), behavior: still ? 'auto' : 'smooth' });
    }
    if (!auto) arm();
  }
  function arm() {
    clearTimeout(timer);
    if (paused || document.hidden) return;
    timer = setTimeout(function () { go(cur + 1, true); }, seconds() * 1000);
  }
  function setPaused(p) {
    paused = p;
    play.setAttribute('aria-pressed', p ? 'true' : 'false');
    playLabel.textContent = p ? '再生' : '一時停止';
    track.classList.toggle('is-paused', p);
    arm();
  }

  // 指やマウスで写真を横へ動かした時も、中心にある写真を、今の写真にする
  var ticking = false;
  track.addEventListener('scroll', function () {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      var mid = track.scrollLeft + track.clientWidth / 2;
      var best = 0, dist = Infinity;
      for (var i = 0; i < n; i++) {
        var s = slides[i];
        var d = Math.abs(s.offsetLeft - track.offsetLeft + s.offsetWidth / 2 - mid);
        if (d < dist) { dist = d; best = i; }
      }
      show(best);
    });
  }, { passive: true });

  track.addEventListener('click', function (e) {
    var s = e.target.closest('.slide');
    if (s && !s.classList.contains('is-active')) go(+s.dataset.i);
  });
  document.getElementById('prev').addEventListener('click', function () { go(cur - 1); });
  document.getElementById('next').addEventListener('click', function () { go(cur + 1); });
  play.addEventListener('click', function () { setPaused(!paused); });
  bar.addEventListener('click', function (e) {
    var r = bar.getBoundingClientRect();
    go(Math.min(n - 1, Math.max(0, Math.floor((e.clientX - r.left) / r.width * n))));
  });
  function keys(e) {
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(cur - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(cur + 1); }
    else if (e.key === 'Home') { e.preventDefault(); go(0); }
    else if (e.key === 'End') { e.preventDefault(); go(n - 1); }
  }
  track.addEventListener('keydown', keys);
  bar.addEventListener('keydown', keys);
  document.addEventListener('visibilitychange', arm);
  window.addEventListener('resize', function () { track.scrollLeft = leftOf(cur); });

  fill.style.width = (1 / n * 100) + '%';
  setPaused(paused);
})();
