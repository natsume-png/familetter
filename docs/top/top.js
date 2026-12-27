// トップページの写真の自動の切りかえ。8秒ごとに、次の写真に変わる。
(() => {
  const slides = [...document.querySelectorAll('#landing .slide')];
  if (slides.length !== 2) return;
  const moments = [
    ['06', '私たちは、こんな顔で、こんなふうに、笑っていました。'],
    ['01', '家系図の名前に、顔と声とエピソードを。'],
    ['04', '海を渡ったひいおじいちゃんの弟。その孫に、会えた。'],
    ['41', 'この部屋には、まだ私ひとりしかいませんでした。'],
    ['27', 'この変なポーズは、まねしなくていい。'],
    ['05', '写真の裏に書けなかった話も、書いておこう。'],
    ['12', 'こんな私が、子孫に見せたい私です。'],
    ['40', 'おいしかったんだよ。あなたにも、食べさせたかった。']
  ];
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let active = 0, index = 0, timer;
  async function next() {
    if (document.hidden || motion.matches || document.documentElement.dataset.view !== 'landing') return;
    const nextIndex = (index + 1) % moments.length;
    const incoming = slides[1 - active], outgoing = slides[active];
    incoming.src = `top/photo-${moments[nextIndex][0]}.webp`;
    try { await incoming.decode(); } catch { return; }
    incoming.alt = moments[nextIndex][1];
    incoming.removeAttribute('aria-hidden');
    outgoing.setAttribute('aria-hidden', 'true');
    incoming.classList.add('is-active');
    outgoing.classList.remove('is-active');
    active = 1 - active; index = nextIndex;
  }
  function start() { clearInterval(timer); if (!document.hidden && !motion.matches) timer = setInterval(next, 8000); }
  document.addEventListener('visibilitychange', start);
  motion.addEventListener('change', start);
  start();
})();
