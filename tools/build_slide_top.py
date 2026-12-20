#!/usr/bin/env python3
"""写真がスライドするトップページ（docs/slide/index.html）を書き出す。

    python3 tools/build_slide_top.py

写真は docs/slide/photos/01.jpg から 44.jpg まで（横1600、縦800）。
写真の中に、コピーの字が入っている。下の COPIES は、写真の代わりに読み上げる字（alt）に使う。
"""
import html
import pathlib

COPIES = [
    "家系図の名前に、顔と声とエピソードを",
    "この写真、見つけてくれるかな？",
    "家系図で見つけた親戚と、笑いのツボまで同じだった",
    "海を渡ったひいおじいちゃんの弟。その孫に、会えた",
    "写真の裏に書けなかった話も、書いておこう",
    "私たちはこんな顔でこんなふうに笑っていました",
    "残したいのは、正解よりも、迷ったこと",
    "私の遠回りが、あなたの道しるべになったら",
    "「会ってみたかった」と思ってもらえますか？",
    "何代先の子供も、私の家族です",
    "残したい写真は、上手に撮れた写真だけじゃない",
    "こんな私が子孫に見せたい私です",
    "「似てる！」と思う写真、ありますか？",
    "ひ孫よ。私にも、モテ時代があったんだ",
    "あなたは、どんなことで、笑いますか？",
    "覚えていてください。あなたは私をしらなくても わたしはあなたの幸せを願っている",
    "この車で、家族になる前のふたりは旅をした",
    "これは、おまえにつながる物語だ",
    "家系図は、名家だけのものじゃない",
    "今のうちにこれだけはやっとけ。俺はできなかったけど",
    "P.S. 生まれてくれてありがとう",
    "父の口癖、伝えておきますね",
    "あなたの中に、私のかけらがひとつでも残っていたら",
    "君が生きているのは、この物語の続きかもしれない",
    "ずっと伝えたい。髪を結んでもらった朝のこと",
    "ひ孫よ、その孫よ、失恋も、いいものだぞ",
    "この変なポーズは、まねしなくていい",
    "ピンぼけだけど、この日がいちばん幸せでした",
    "このワンピースは、母の手作りでした",
    "ずっと、ずっと、ずっと、あなたの味方です",
    "立派な人じゃなくて、ごめんね。でも、一生懸命でした",
    "この髪型については、どうか触れないでください",
    "笑うと目がなくなるのは、母方の血です",
    "この日、酔いつぶれてなければ、あなたは生まれていません",
    "残したいのは、遺言だけじゃなかったかもしれない",
    "戦争から帰ってきてくれて、ありがとう",
    "結婚するあなたへ。けんかしたら、先に謝った人の勝ちです",
    "やり直せたとしても、もう一度、同じ道を選びます",
    "会えない分、長い手紙になりました",
    "おいしかったんだよ。あなたにも、食べさせたかった",
    "この部屋には、まだ私ひとりしかいませんでした",
    "親の言うことはちゃんと聞こう（でも従うかどうかはあなた次第でいい）",
    "南部中の前のパン屋、うまいんだよ。まだあったら焼きそばパン食べてみ。",
    "続きは、あなたが生きてください",
]

START = "https://familetter.net/#login"
N = len(COPIES)

slides = "\n".join(
    f'<li class="slide{" is-active" if i == 0 else ""}" data-i="{i}"><img src="photos/{i + 1:02d}.jpg" width="1600" height="800" alt="{html.escape(c)}"{"" if i < 2 else " loading=\"lazy\""} decoding="async" draggable="false"></li>'
    for i, c in enumerate(COPIES)
)

ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h18M14.5 5.5l6.5 6.5-6.5 6.5"/></svg>'

PAGE = f"""<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Familetter（ファミレター）</title>
<meta name="claude:search" content="Familetter（ファミレター）のトップページの見本。家族の写真とコピーが、横にスライドして次々に出る。写真の下に、前の写真、次の写真、一時停止のボタンと、「自分から、家系図をはじめる」のボタンがある。">
<meta name="description" content="Familetter（ファミレター）は、子孫とつながるSNSです。親や祖父母の写真とあなたの手紙を、まだ見ぬ子孫へ残すサービスです。">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@500;600&family=Zen+Kaku+Gothic+New:wght@400;500;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="slide.css">
</head>
<body>
<header class="head">
  <a class="logo" href="#top" aria-label="Familetter（ファミレター） 最初の位置へ戻る"><img src="logo.png" width="626" height="115" alt="Familetter"></a>
  <nav class="nav" aria-label="おもなメニュー">
    <a href="#tree">家系図</a>
    <a href="#photo">写真</a>
    <a href="#message">メッセージ</a>
  </nav>
  <div class="head-btns">
    <a class="btn-line" href="{START}">ログイン</a>
    <a class="btn-fill" href="{START}">はじめる</a>
  </div>
</header>

<main id="top">
<section class="lead">
  <div>
    <h1>子孫とつながるSNS</h1>
    <p>親や祖父母の写真とあなたの手紙を、まだ見ぬ子孫へ。</p>
  </div>
  <a class="cta" href="{START}">自分から、家系図をはじめる{ARROW}</a>
</section>

<section class="stage" aria-roledescription="カルーセル" aria-label="家族の写真 {N}枚">
  <ul class="track" id="track" tabindex="0">
{slides}
  </ul>
  <div class="ctrl">
    <p class="count" aria-live="polite"><b id="now">01</b><span>/ {N}</span></p>
    <div class="bar" id="bar" role="slider" tabindex="0" aria-label="写真の番号" aria-valuemin="1" aria-valuemax="{N}" aria-valuenow="1"><i id="fill"></i></div>
    <div class="ctrl-btns">
      <button type="button" id="prev"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12H3M9.5 5.5L3 12l6.5 6.5"/></svg><span>前へ</span></button>
      <button type="button" id="play" aria-pressed="false"><svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg><svg class="i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5l12 7.5-12 7.5z"/></svg><span id="playLabel">一時停止</span></button>
      <button type="button" id="next"><span>次へ</span>{ARROW}</button>
    </div>
  </div>
  <a class="cta cta-sp" href="{START}">自分から、家系図をはじめる{ARROW}</a>
</section>

<section class="can">
  <h2>Familetter で、残せるもの</h2>
  <div class="can-list">
    <article id="tree">
      <div class="ph"><img src="photos/03.jpg" alt="" loading="lazy" style="object-position: 88% 50%"></div>
      <p class="no">01</p>
      <h3>家系図</h3>
      <p>自分、親、祖父母、配偶者を登録すると、家系図になります。</p>
    </article>
    <article id="photo">
      <div class="ph"><img src="photos/02.jpg" alt="" loading="lazy" style="object-position: 92% 50%"></div>
      <p class="no">02</p>
      <h3>写真</h3>
      <p>家系図の1人1人に、写真を付けられます。日誌にも、写真を10枚まで付けられます。</p>
    </article>
    <article id="message">
      <div class="ph"><img src="photos/39.jpg" alt="" loading="lazy" style="object-position: 80% 50%"></div>
      <p class="no">03</p>
      <h3>メッセージ</h3>
      <p>子孫へのメッセージを書いて残せます。何年後かに公開するメッセージも書けます。</p>
    </article>
  </div>
</section>

<section class="last">
  <img src="photos/{N:02d}.jpg" width="1600" height="800" alt="続きは、あなたが生きてください" loading="lazy">
  <a class="cta" href="{START}">自分から、家系図をはじめる{ARROW}</a>
</section>
</main>

<footer class="foot">
  <a href="#top"><img src="logo.png" width="626" height="115" alt="Familetter（ファミレター） 最初の位置へ戻る"></a>
  <p class="note">Familetter（ファミレター）は、いま、試しの版です。自分と親戚の登録、写真、家系図、日誌、子孫へのメッセージを残すことは、いま使えます。親戚の家系図とつながること、親戚どうしでメッセージを送りあうこと、残したメッセージを相手が読めるようにすることは、これから作ります。</p>
  <p class="by">IZUMO株式会社</p>
</footer>
<script src="slide.js"></script>
</body>
</html>
"""

out = pathlib.Path(__file__).resolve().parent.parent / "docs" / "slide" / "index.html"
out.write_text(PAGE, encoding="utf-8")
print("書き出した:", out)
