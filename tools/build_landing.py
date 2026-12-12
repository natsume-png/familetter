# トップページ（ログインする前に出る画面）を作って、docs/index.html の決まった場所に書きこむ。
# 使い方： python3 tools/build_landing.py
#
# トップページのデザインは、ChatGPT が作った絵（横1536、縦1024）が見本。
# この道具は、絵の上の場所（ピクセル）を、ページの長さに直して書き出す。
#
# 長さの決め方。
#   ・ページの中身は、横1536ピクセルまでの箱に入れる。箱の中の長さは、「箱の幅の100分の1」を1とした単位（--u）で書く。
#     見本の絵の 1 ピクセルは、100 ÷ 1536 単位。下の U() が、その計算をする。
#   ・家系図の絵は、見本の絵の中で、左上が (600, 78)、大きさが 936×709。
#     家系図の絵の中の長さは、「家系図の絵の幅の100分の1」を1とした単位（--s）で書く。下の px() py() pw() ph() cq() が、その計算をする。
#   ・下の3枚の写真の上の白い札は、「その写真の幅の100分の1」を1とした単位（--t1、--t2、--t3）で書く。下の T() が、その計算をする。
#   ・新しいブラウザでは、3つの単位に、箱の幅からじかに決まる長さ（cqw）を使う。
#     古いブラウザ（2022年より前の iPhone など）は cqw を知らないので、画面の幅から計算した長さを使う。この切りかえは、HEAD の中の決まりに書いてある。
#
# docs/index.html の中の、次の2つの場所を書きかえる。ほかの場所には、さわらない。
#   <!-- landing-head:start --> から <!-- landing-head:end --> まで（最初に出す画面を決める短いプログラムと、トップページの見た目の決まり）
#   <!-- landing:start --> から <!-- landing:end --> まで（トップページの中身）
import os, re, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
PAGE = os.path.join(ROOT, 'docs', 'index.html')

W, H, OX, OY = 936, 709, 600, 78
def px(x): return f'{(x - OX) / W * 100:.3f}%'
def py(y): return f'{(y - OY) / H * 100:.3f}%'
def pw(w): return f'{w / W * 100:.3f}%'
def ph(h): return f'{h / H * 100:.3f}%'
def cq(p): return f'calc(var(--s) * {p / 9.36:.3f})'
def U(p): return f'calc(var(--u) * {p / 15.36:.3f})'
def T(k, v): return f'calc(var(--t{k}) * {v})'

# 字の大きさ。画面の幅に合わせて変わる。
# Windows のブラウザは、字の大きさが 20.6 ピクセルのような半端な数の時に、1文字の幅を 21 ピクセルのように丸める。
# そのままだと、行の長さが、Windows と、Mac やスマホとで変わる。
# そこで、新しいブラウザでは、字の大きさを 1 ピクセル刻みにそろえる（round）。古いブラウザは、1つめの書き方を使う。
def FU(lo, p, hi):
    v = U(p)
    return f'font-size: clamp({lo}px, {v}, {hi}px); font-size: clamp({lo}px, round({v}, 1px), {hi}px)'
def FS(p):
    v = cq(p)
    return f'font-size: max(10px, {v}); font-size: max(10px, round({v}, 1px))'
def FT(k, v):
    t = T(k, v)
    return f'font-size: {t}; font-size: round({t}, 1px)'

IMG = 'img/'
MIN = "'Noto Serif JP', 'Hiragino Mincho ProN', 'Yu Mincho', 'Noto Serif CJK JP', serif"
MARU = "'Zen Maru Gothic', 'Hiragino Maru Gothic ProN', 'Hiragino Kaku Gothic ProN', 'Yu Gothic', Meiryo, 'Noto Sans CJK JP', sans-serif"
PEN = "'Klee One', 'Yu Kyokasho', 'Hiragino Mincho ProN', 'Noto Serif CJK JP', serif"
INK, LINE, CORAL = '#0b4041', '#0a8f81', '#fc8e6c'
WRAP = 'max-width: 1536px; margin: 0 auto; container-type: inline-size; container-name: lpw'
LOGIN = '#login'  # このしるしが付いたリンクを押すと、入会とログインの画面が出る


def card(key, x0, y0, x1, y1, alt, pos='center'):
    w, h = x1 - x0 + 1, y1 - y0 + 1
    return (f'<div style="position: absolute; left: {px(x0)}; top: {py(y0)}; width: {pw(w)}; aspect-ratio: {w} / {h}; box-sizing: border-box; '
            f'border: {cq(4)} solid #ffffff; border-radius: {cq(14)}; overflow: hidden; background: #ffffff; box-shadow: 0 {cq(8)} {cq(22)} rgba(52,110,130,0.22)">'
            f'<img src="{IMG}{key}.jpg" alt="{alt}" decoding="async" style="display: block; width: 100%; height: 100%; object-fit: cover; object-position: {pos}"></div>')


def tile(k, key, anchor, ratio, alt, label, icon, left, width, font, gap):
    return (f'<div id="{anchor}" style="position: relative; container-type: inline-size; overflow: hidden">'
            f'<img src="{IMG}{key}.jpg" alt="{alt}" decoding="async" style="display: block; width: 100%; height: auto; aspect-ratio: {ratio}">'
            f'<div style="position: absolute; left: {left}%; top: 67.9%; width: {width}%; height: 23.5%; box-sizing: border-box; border-radius: 999px; background: #fdfcfb; '
            f'box-shadow: 0 {T(k, 0.6)} {T(k, 1.6)} rgba(30,60,60,0.18); padding-bottom: {T(k, 1)}; display: flex; align-items: center; justify-content: center; gap: {T(k, 2.2)}; '
            f'font-family: {MARU}; font-weight: 700; {FT(k, font)}; letter-spacing: {gap}em; color: {INK}; white-space: nowrap">'
            f'<svg viewBox="0 0 24 24" fill="none" stroke="#ee7d5c" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="width: 1.35em; height: 1.35em; flex: none">{icon}</svg>'
            f'<span>{label}</span></div></div>')


ICON_PEOPLE = '<circle cx="9" cy="8" r="3.2"/><path d="M3 19c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 13.6c2.7 0.1 4.5 1.9 4.5 4.6"/>'
ICON_PHOTO = '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4.5 17.5l4.5-4 3 2.6 3.5-3.6 4 4.4"/>'
ICON_PLANE = '<path d="M21 3.5L3.5 10.2l6.3 2.6L21 3.5zM21 3.5l-4.2 15.2-7-5.9M9.8 12.8v5.4l2.9-2.9"/>'
MENU = 'class="lp-link" style="display: inline-flex; align-items: center; min-height: 44px; color: #16393a; text-decoration: none"'
SLASH = '<span aria-hidden="true" style="color: #c3d2d3">/</span>'

HEADER = f'''<header style="background: #ffffff; border-bottom: 1px solid #d9ebf2; font-family: {MARU}">
<div style="{WRAP}">
<div style="box-sizing: border-box; min-height: clamp(56px, {U(76)}, 76px); padding: 4px max(12px, {U(18)}) 8px max(16px, {U(67)}); display: flex; align-items: center; flex-wrap: wrap; column-gap: {U(20)}; row-gap: 6px">
<a href="#landing" style="flex: none; min-width: {U(288)}; display: flex; align-items: center; text-decoration: none"><img src="{IMG}logo.png" alt="Familetter（ファミレター）" decoding="async" style="display: block; width: max(min(calc(var(--u) * 38), 150px), {U(250)}); height: auto; aspect-ratio: 626 / 115"></a>
<nav class="lp-nav" aria-label="おもなメニュー" style="position: relative; top: {U(-3)}; margin-left: {U(80)}; display: flex; align-items: center; gap: {U(23)}; {FU(13, 21, 21)}; font-weight: 500; letter-spacing: 0.03em; white-space: nowrap">
<a href="#lp-photos" {MENU}>家族の写真</a>{SLASH}
<a href="#lp-tree" {MENU}>家系図</a>{SLASH}
<a href="#lp-message" {MENU}>メッセージ</a>{SLASH}
<a href="#lp-message" {MENU}>未来への手紙</a>
</nav>
<div style="margin-left: auto; display: flex; align-items: center; gap: max(6px, {U(14)})">
<a href="{LOGIN}" class="lp-btn" style="display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; min-height: 44px; padding: 0 max(12px, {U(27)}) {U(3)}; border: 1.5px solid {INK}; border-radius: 999px; {FU(13, 17, 17)}; font-weight: 500; letter-spacing: 0.03em; color: {INK}; text-decoration: none; white-space: nowrap">ログイン</a>
<a href="{LOGIN}" class="lp-btn" style="display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; min-height: 44px; padding: 0 max(12px, {U(27)}) {U(4)}; border-radius: 999px; background: {CORAL}; {FU(13, 19, 19)}; font-weight: 700; letter-spacing: 0.09em; color: #ffffff; text-decoration: none; white-space: nowrap">はじめる</a>
</div>
</div>
</div>
</header>'''

LEFT = f'''<div class="lp-lc" style="position: relative; z-index: 1; min-width: 0; box-sizing: border-box; padding: {U(70)} 0 {U(52)} max(20px, {U(39)}); display: flex; flex-direction: column; align-items: flex-start">
<h1 style="margin: 0 0 0 {U(2)}; font-family: {MIN}; font-weight: 700; {FU(34, 72, 72)}; line-height: 1.25; letter-spacing: 0; font-feature-settings: 'palt'; white-space: nowrap; color: {INK}">家族は、<br>思っているより<br><span style="position: relative; display: inline-block">つながっている。<svg viewBox="0 0 255 23" preserveAspectRatio="none" aria-hidden="true" style="position: absolute; left: 3.06em; top: 101%; width: 3.55em; height: 0.32em; overflow: visible"><path d="M0 18.5C40 4 100 -0.5 140 0C180 1 220 6 254 12L254 13.2C220 8.5 180 4.5 140 3.6C100 3.5 40 8 0 22.5Z" fill="#fdae90"/></svg></span></h1>
<p class="lp-nw" style="margin: max(26px, {U(58)}) 0 0; font-family: {MARU}; font-weight: 500; {FU(15, 21, 21)}; line-height: 1.66; letter-spacing: 0.08em; color: #2f3d3e">親戚と家系図をつなぎ、写真や近況を分かち合う。<br>親や祖父母の写真とあなたの手紙を、まだ見ぬ子孫へ。</p>
<a href="{LOGIN}" class="lp-btn" style="margin: max(22px, {U(45)}) 0 0 {U(-4)}; display: inline-flex; align-items: center; justify-content: center; gap: 0.65em; box-sizing: border-box; width: {U(490)}; min-width: min(300px, 100%); max-width: 100%; padding: max(10px, {U(16.5)}) 1em max(14px, {U(22.5)}) calc(1em + {U(6)}); border-radius: 999px; background: linear-gradient(180deg, #137270, #106b69); box-shadow: 0 {U(7)} {U(18)} rgba(16,107,105,0.26); font-family: {MARU}; font-weight: 700; {FU(16, 26, 26)}; line-height: 1.3; letter-spacing: 0.05em; color: #ffffff; text-decoration: none; white-space: nowrap">自分から、家系図をはじめる<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="width: 1.15em; height: 1.15em; flex: none"><path d="M3 12h18M14.5 5.5l6.5 6.5-6.5 6.5"/></svg></a>
</div>'''

STAGE = f'''<div style="position: relative; z-index: 1; min-width: 0; aspect-ratio: {W} / {H}; container-type: inline-size; font-family: {MARU}">
<svg viewBox="0 0 {W} {H}" preserveAspectRatio="none" fill="none" stroke="{LINE}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="position: absolute; left: 0; top: 0; width: 100%; height: 100%">
<path d="M157 187V173Q157 163 167 163H394Q404 163 404 153V139M191 139V163M290 163V186"/>
<path d="M142 333V343Q142 354 153 354H203Q217 354 217 368V378M430 333V343Q430 354 419 354H231Q217 354 217 368"/>
<path d="M317 401Q340 401 350 390Q360 379 378 379H611Q626 379 626 364V264Q626 249 641 249H668M493 379V402"/>
<path d="M200 582V606Q200 620 214 620H226"/>
</svg>
{card('sepia_man', 708, 93, 871, 217, '祖父の若いころの白黒写真（見本）')}
{card('sepia_woman', 922, 93, 1086, 217, '祖母の若いころの白黒写真（見本）')}
{card('elder_couple', 611, 265, 859, 411, '年配の夫婦の写真（見本）')}
{card('sakura_family', 925, 265, 1180, 411, '桜の下の3人家族の写真（見本）')}
{card('hiking_family', 1268, 257, 1514, 411, '山を歩く親戚の家族の写真（見本）')}
{card('glasses_family', 981, 480, 1219, 633, '父と子と母の写真（見本）')}
<div style="position: absolute; left: {px(684)}; top: {py(455)}; width: {pw(234)}; aspect-ratio: 234 / 189; box-sizing: border-box; border: {cq(8)} solid #fccda3; border-radius: {cq(22)}; overflow: hidden; background: #fccda3; box-shadow: 0 0 0 {cq(3)} rgba(255,255,255,0.85), 0 {cq(10)} {cq(26)} rgba(52,110,130,0.26)"><img src="{IMG}you.jpg" alt="あなたの写真（見本）" decoding="async" style="display: block; width: 100%; height: 100%; object-fit: cover; object-position: center top; border-radius: {cq(14)}"></div>
<div style="position: absolute; left: {px(743)}; top: {py(620)}; width: {pw(114)}; height: {ph(40)}; border-radius: 999px; background: #fdcfac; box-shadow: 0 0 0 {cq(2)} rgba(255,255,255,0.7), 0 {cq(3)} {cq(8)} rgba(120,70,40,0.16); display: flex; align-items: center; justify-content: center; font-weight: 700; {FS(19)}; letter-spacing: 0.06em; color: {INK}; white-space: nowrap">あなた</div>
<div style="position: absolute; left: {px(1222)}; top: {py(165)}; width: {pw(202)}; height: {ph(75)}; border-radius: {cq(28)}; background: #feeee4; box-shadow: 0 0 0 {cq(2)} rgba(255,255,255,0.6), 0 {cq(4)} {cq(12)} rgba(120,70,40,0.1); box-sizing: border-box; padding: {cq(7)} 0 0 {cq(6)}; display: flex; align-items: center; justify-content: center; text-align: center; font-weight: 700; {FS(20)}; line-height: 1.45; letter-spacing: 0.015em; color: {INK}; white-space: nowrap">親戚の家系図と<br>つながりました</div>
<div aria-hidden="true" style="position: absolute; left: {px(1332)}; top: {py(239)}; width: {pw(26)}; height: {ph(18)}; background: #feeee4; clip-path: polygon(0 0, 100% 0, 46% 100%)"></div>
<svg viewBox="0 0 50 48" fill="none" stroke="#fb9f7c" stroke-width="3" stroke-linecap="round" aria-hidden="true" style="position: absolute; left: {px(1398)}; top: {py(132)}; width: {pw(50)}; height: {ph(48)}"><path d="M4 5.3L6 19.7M24.7 10L17 24M40 22L27.3 32M46.3 39.3L34 42.7"/></svg>
<svg viewBox="0 0 70 78" aria-hidden="true" style="position: absolute; left: {px(770)}; top: {py(700)}; width: {pw(70)}; height: {ph(78)}"><rect width="70" height="78" rx="3" fill="#f3d9c9"/><path d="M0 3L48 39L0 75Z" fill="#f8e3d6"/><path d="M0 3L48 39L0 75" fill="none" stroke="#eec3a8" stroke-width="1.5"/></svg>
<div style="position: absolute; left: {px(822)}; top: {py(676)}; width: {pw(405)}; height: {ph(101)}; border-radius: {cq(2)}; background: #faf4ea; box-shadow: 0 {cq(3)} {cq(10)} rgba(70,90,90,0.2)">
<span style="position: absolute; left: 8.4%; top: 23%; font-family: {PEN}; font-weight: 600; {FS(22)}; line-height: 1.2; letter-spacing: 0.09em; color: #104249; white-space: nowrap; transform: rotate(-3.5deg); transform-origin: left center">未来の家族へ</span>
<span aria-hidden="true" style="position: absolute; left: 7%; top: 53%; width: 36%; height: {cq(3)}; border-radius: {cq(2)}; background: #d6e3bf; transform: rotate(-2.5deg); transform-origin: left center"></span>
<span aria-hidden="true" style="position: absolute; left: 7%; top: 60%; width: 35%; border-top: {cq(2)} dotted #b3bfbc"></span>
<span aria-hidden="true" style="position: absolute; left: 7%; top: 72%; width: 35%; border-top: {cq(2)} dotted #b3bfbc"></span>
<span aria-hidden="true" style="position: absolute; left: 7%; top: 84%; width: 35%; border-top: {cq(2)} dotted #b3bfbc"></span>
<svg viewBox="0 0 30 52" fill="none" aria-hidden="true" style="position: absolute; left: 43.5%; top: 36%; width: 7.2%; height: 54%"><path d="M5 50C10 36 17 22 24 8" stroke="#8aa878" stroke-width="1.8" stroke-linecap="round"/><path d="M9 40c-6-1-8-5-8-9 5 0 9 3 8 9zM13 31c6 1 10-1 12-5-5-2-10 0-12 5zM14 28c-6-2-7-6-6-10 5 1 8 5 6 10zM19 19c5 0 9-3 10-7-5-1-9 2-10 7z" fill="#a9c39a"/><circle cx="25" cy="6" r="3" fill="#f2a765"/></svg>
</div>
<div style="position: absolute; left: {px(1039)}; top: {py(665)}; width: {pw(98)}; aspect-ratio: 98 / 102; box-sizing: border-box; border: {cq(5)} solid #fbfaf6; background: #fbfaf6; box-shadow: 0 {cq(4)} {cq(12)} rgba(60,70,70,0.28); transform: rotate(-6deg)"><img src="{IMG}old_house.jpg" alt="古い家の写真（見本）" decoding="async" style="display: block; width: 100%; height: 100%; object-fit: cover"></div>
<div style="position: absolute; left: {px(1122)}; top: {py(675)}; width: {pw(105)}; aspect-ratio: 105 / 107; box-sizing: border-box; border: {cq(5)} solid #fbfaf6; background: #fbfaf6; box-shadow: 0 {cq(4)} {cq(12)} rgba(60,70,70,0.28); transform: rotate(4deg)"><img src="{IMG}old_kids.jpg" alt="子ども2人の古い写真（見本）" decoding="async" style="display: block; width: 100%; height: 100%; object-fit: cover"></div>
<p style="position: absolute; right: {pw(31)}; top: {py(738)}; margin: 0; {FS(16)}; line-height: 1.3; letter-spacing: 0.04em; color: #2f6a73; white-space: nowrap">家系図のイメージ</p>
</div>'''

TILES = f'''<section style="background: #ffffff">
<div style="{WRAP}">
<div class="lp-tiles" style="padding-top: {U(4)}">
{tile(1, 'tile1', 'lp-tree', '1088 / 468', '桜の下で食卓を囲む親戚の写真（見本）', '親戚と出会う', ICON_PEOPLE, 2.94, 42.3, 4.049, 0.075)}
{tile(2, 'tile2', 'lp-photos', '998 / 468', 'アルバムを見る祖母と孫の写真（見本）', '写真を受け継ぐ', ICON_PHOTO, 2.2, 48.5, 4.214, 0.085)}
{tile(3, 'tile3', 'lp-message', '974 / 468', 'ビデオ通話で手を振る女性の写真（見本）', '想いを届ける', ICON_PLANE, 2.87, 46.6, 4.317, 0.08)}
</div>
</div>
</section>'''

# いちばん下の小さい字。今できることと、これから作ることを、うそのないように書く。
FOOTER = f'''<footer style="background: #ffffff; font-family: {MARU}">
<div style="{WRAP}">
<p id="lp-note" style="margin: 0; max-width: 62em; padding: 18px max(16px, {U(39)}) 28px; font-size: 14px; line-height: 1.8; letter-spacing: 0.03em; color: #4a5f61">Familetter（ファミレター）は、いま、試しの版です。自分と親戚の登録、写真、家系図、日誌、子孫へのメッセージを残すことは、いま使えます。親戚の家系図とつながること、親戚どうしでメッセージを送りあうこと、残したメッセージを相手が読めるようにすることは、これから作ります。</p>
</div>
</footer>'''

BODY = f'''<!-- landing:start（tools/build_landing.py が書きこむ。直す時は、tools/build_landing.py を直して、もう一度動かす） -->
<div id="landing" style="background: #ffffff; color: {INK}; font-family: {MARU}; line-height: normal">
{HEADER}
<section style="background: linear-gradient(90deg, #ffffff 0%, #ffffff 50%, #dcf1f9 50%, #dcf1f9 100%)">
<div style="{WRAP}">
<div class="lp-hero" style="position: relative; overflow: hidden; background: linear-gradient(90deg, #e6f5fb 0%, #e2f4fa 50%, #dcf1f9 100%)">
<svg class="lp-blob" viewBox="0 0 1536 709" preserveAspectRatio="none" aria-hidden="true" style="position: absolute; left: 0; top: 0; width: 100%; height: 100%"><path d="M0 0H690C628 100 588 196 598 292C610 396 676 458 642 566C620 640 556 690 480 709H0Z" fill="#ffffff" opacity="0.6"/><path d="M0 0H652C598 96 566 190 578 290C590 392 650 452 618 560C596 632 530 684 452 709H0Z" fill="#ffffff"/></svg>
{LEFT}
{STAGE}
</div>
</div>
</section>
{TILES}
{FOOTER}
</div>
<!-- landing:end -->'''

HEAD = '''<!-- landing-head:start（tools/build_landing.py が書きこむ。直す時は、tools/build_landing.py を直して、もう一度動かす） -->
<script>
/* 最初に出す画面を決める。landing＝トップページ。gate＝入会とログインの画面。app＝ログインしたあとの画面。
   アドレスの最後が #login の時、メールのリンクから来た時、前にログインしたブラウザの時は、gate から始める。 */
(function(){
  var d=document.documentElement,was=false,link=/[?&]oobCode=/.test(location.search);
  try{was=!!localStorage.getItem('fl-in');}catch(e){}
  window.__flView=function(v){d.setAttribute('data-view',v);};
  window.__flView(link||was||location.hash==='#login'?'gate':'landing');
  function open(){window.__flView('gate');if(window.__flOpenLogin)window.__flOpenLogin();}
  window.addEventListener('hashchange',function(){
    if(d.getAttribute('data-view')==='app')return;
    if(location.hash==='#login')open();
    else if(!(window.__flBusy&&window.__flBusy()))window.__flView('landing');
  });
  document.addEventListener('click',function(e){
    var a=e.target&&e.target.closest?e.target.closest('a[href="#login"]'):null;
    if(a&&location.hash==='#login'&&d.getAttribute('data-view')==='landing')open();
  });
})();
</script>
<style>
html[data-view="landing"] #gate,html[data-view="landing"] body>header.top,html[data-view="landing"] body>nav.tabs,html[data-view="landing"] #banner,html[data-view="landing"] body>main,html[data-view="landing"] #modal{display:none}
html:not([data-view="landing"]) #landing{display:none}
html[data-view="landing"] body{background:#fff}
#landing :focus-visible{outline-color:#126e6c}
/* 長さの単位。--u＝ページの箱の幅の100分の1。--s＝家系図の絵の幅の100分の1。--t1、--t2、--t3＝下の写真1枚の幅の100分の1。
   まず、画面の幅から計算する（古いブラウザ用）。新しいブラウザでは、下の @supports の中で、箱の幅からじかに決まる長さ（cqw）に取りかえる。 */
#landing{--u:min(1vw,15.36px);--s:calc(var(--u)*.6094);--t1:calc(var(--u)*.3537);--t2:calc(var(--u)*.3244);--t3:calc(var(--u)*.3166)}
.lp-hero{display:grid;grid-template-columns:39.06% 60.94%}
.lp-tiles{display:grid;grid-template-columns:544fr 499fr 487fr;gap:calc(var(--u)*.26)}
.lp-nw{white-space:nowrap}
.lp-btn{transition:filter .15s}
.lp-btn:hover{filter:brightness(1.06)}
.lp-link:hover{text-decoration:underline!important;text-underline-offset:.3em}
@supports (container-type:inline-size){
#landing{--u:1cqw;--s:1cqw;--t1:1cqw;--t2:1cqw;--t3:1cqw}
@container lpw (max-width:1123px){.lp-nw{white-space:normal}}
@container lpw (max-width:980px){.lp-nav{display:none!important}}
@container lpw (max-width:860px){.lp-hero{grid-template-columns:minmax(0,1fr)}.lp-blob{display:none}.lp-lc{background:#ffffff;padding:28px 20px 30px!important}.lp-tiles{grid-template-columns:minmax(0,1fr);gap:4px}}
}
@supports not (container-type:inline-size){
@media (max-width:1123px){.lp-nw{white-space:normal}}
@media (max-width:980px){.lp-nav{display:none!important}}
@media (max-width:860px){#landing{--s:var(--u);--t1:var(--u);--t2:var(--u);--t3:var(--u)}.lp-hero{grid-template-columns:minmax(0,1fr)}.lp-blob{display:none}.lp-lc{background:#ffffff;padding:28px 20px 30px!important}.lp-tiles{grid-template-columns:minmax(0,1fr);gap:4px}}
}
</style>
<!-- landing-head:end -->'''


def put(page, start, end, block, before=None, after=None):
    """start から end までを block に書きかえる。まだない時は、before の前か、after の後ろに入れる。"""
    pat = re.compile(re.escape(start) + r'.*?' + re.escape(end), re.S)
    if pat.search(page):
        return pat.sub(lambda m: block, page, count=1)
    if before is not None:
        assert page.count(before) == 1, before
        return page.replace(before, block + '\n' + before)
    assert page.count(after) == 1, after
    return page.replace(after, after + '\n' + block)


def main():
    page = open(PAGE, encoding='utf-8').read()
    head = HEAD
    if os.environ.get('FL_OLD_BROWSER_TEST') == '1':
        # 古いブラウザ用の決まりを、新しいブラウザで試すための形。この形は、インターネットに上げない。
        assert head.count('(container-type:inline-size)') == 2
        head = head.replace('(container-type:inline-size)', '(container-type:fl-off)')
    page = put(page, '<!-- landing-head:start', '<!-- landing-head:end -->', head, before='</head>')
    page = put(page, '<!-- landing:start', '<!-- landing:end -->', BODY, after='<body>')
    open(PAGE, 'w', encoding='utf-8').write(page)
    print('書きこんだ：', os.path.relpath(PAGE, ROOT), len(page), '字')


if __name__ == '__main__':
    main()
