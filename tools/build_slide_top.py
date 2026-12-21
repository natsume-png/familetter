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


def tree_svg():
    R = 48
    MX, MY, MR = 165, 410, 58  # 自分
    # 名前, x, y, 写真（無い時は None）, 夏目はんの家系図から見た呼び名, いとこの家系図から見た呼び名
    mine = [
        ("sofu", 270, 70, "tree/sofu.jpg", "祖父"),
        ("sobo", 390, 70, "tree/sobo.jpg", "祖母"),
        ("chichi", 110, 235, "tree/chichi.jpg", "父"),
        ("haha", 220, 235, "tree/haha.jpg", "母"),
        ("ane", 330, 235, "tree/haha_ane.jpg", "母の姉"),
        ("imouto", 440, 235, "tree/haha_imouto.jpg", "母の妹"),
    ]
    cousin = [
        ("c_haha", 440, 235, "tree/haha_imouto.jpg", "", "母"),
        ("c_chichi", 550, 235, "tree/oji.jpg", "おじ", "父"),
        ("itoko", 495, 400, "tree/itoko.jpg", "いとこ", "自分"),
        ("c_otto", 605, 400, "tree/itoko_otto.jpg", "いとこの夫", "夫"),
        ("c_ko", 550, 560, "tree/itoko_ko.jpg", "いとこの子", "子"),
    ]
    o = ['<svg class="tree" viewBox="0 0 720 650" role="img" aria-hidden="true">', "<defs>"]
    for n, x, y, ph, *_ in mine + cousin:
        o.append(f'<clipPath id="cp_{n}"><circle cx="{x}" cy="{y}" r="{R}"/></clipPath>')
    o.append("</defs>")

    def person(n, x, y, ph, label, label2=None, r=R):
        g = []
        if ph:
            g.append(f'<image href="{ph}" x="{x - r}" y="{y - r}" width="{2 * r}" height="{2 * r}" clip-path="url(#cp_{n})" preserveAspectRatio="xMidYMid slice"/>')
            g.append(f'<circle class="ring" cx="{x}" cy="{y}" r="{r}"/>')
        else:
            g.append(f'<circle class="blank" cx="{x}" cy="{y}" r="{r}"/>')
            g.append(f'<circle class="face" cx="{x}" cy="{y - 10}" r="15"/><path class="face" d="M{x - 27} {y + 34}c2-19 12-27 27-27s25 8 27 27z"/>')
        if label2 is None:
            g.append(f'<text x="{x}" y="{y + r + 27}">{label}</text>')
        else:
            if label:
                g.append(f'<text class="lb-after" x="{x}" y="{y + r + 27}">{label}</text>')
            g.append(f'<text class="lb-before" x="{x}" y="{y + r + 27}">{label2}</text>')
        return "".join(g)

    # 夏目はんの家系図の線
    o.append('<g class="ln">')
    o.append('<path d="M318 70H342"/>')            # 祖父と祖母
    o.append('<path d="M330 70V152M220 152H440M220 152V187M330 152V187M440 152V187"/>')
    o.append('<path d="M158 235H172"/>')            # 父と母
    o.append(f'<path d="M165 235V{MY - MR}"/>')     # 自分へ
    o.append("</g>")
    for n, x, y, ph, label in mine:
        o.append(person(n, x, y, ph, label))
    # 自分
    o.append(f'<clipPath id="cp_me"><circle cx="{MX}" cy="{MY}" r="{MR}"/></clipPath>')
    o.append(f'<image href="tree/jibun.jpg" x="{MX - MR}" y="{MY - MR}" width="{2 * MR}" height="{2 * MR}" clip-path="url(#cp_me)" preserveAspectRatio="xMidYMid slice"/>')
    o.append(f'<circle class="me-ring" cx="{MX}" cy="{MY}" r="{MR}"/>')
    o.append(f'<text class="me-lb" x="{MX}" y="{MY + MR + 30}">自分</text>')
    # いとこの家系図
    o.append('<g class="cz">')
    o.append('<g class="ln"><path d="M488 235H502"/><path d="M495 235V352"/><path d="M543 400H557"/><path d="M550 400V512"/></g>')
    for n, x, y, ph, label, label2 in cousin:
        o.append(person(n, x, y, ph, label, label2))
    o.append(f'<circle class="hit" cx="440" cy="235" r="{R}"/>')
    o.append("</g>")
    o.append("</svg>")
    return "\n".join(o)


TREE = tree_svg()

slides = "\n".join(
    f'<li class="slide{" is-active" if i == 0 else ""}" data-i="{i}"><img src="photos/{i + 1:02d}.jpg" width="1600" height="800" alt="{html.escape(c)}"{"" if i < 2 else " loading=\"lazy\""} decoding="async" draggable="false"></li>'
    for i, c in enumerate(COPIES)
)

ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h18M14.5 5.5l6.5 6.5-6.5 6.5"/></svg>'

PAGE = f"""<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<!-- 公開前の鍵（夏目はんのアカウントでログインした時だけ見せる）。公開する時は、この1行を消す -->
<script src="../gate.js"></script>
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Familetter（ファミレター）</title>
<meta name="claude:search" content="Familetter（ファミレター）のトップページの見本。家族の写真とコピーが、横にスライドして次々に出る。写真の下に、家系図がつながる動く図と、生年月日を入れると年表ができる欄がある。">
<meta name="description" content="Familetter（ファミレター）は、子孫とつながるSNSです。親や祖父母の写真とあなたの手紙を、まだ見ぬ子孫へ残すサービスです。">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@500;600&family=Zen+Kaku+Gothic+New:wght@400;500;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="slide.css">
<link rel="stylesheet" href="nenpyo.css">
</head>
<body>
<header class="head">
  <a class="logo" href="#top" aria-label="Familetter（ファミレター） 最初の位置へ戻る"><img src="logo.png" width="626" height="115" alt="Familetter"></a>
  <nav class="nav" aria-label="おもなメニュー">
    <a href="#tree">家系図</a>
    <a href="#message">メッセージ</a>
    <a href="#tsunagari">つながり</a>
    <a href="#nenpyo">年表</a>
  </nav>
  <div class="head-btns">
    <a class="btn-line" href="{START}">ログイン</a>
    <a class="btn-fill" href="#nenpyo">はじめる</a>
  </div>
</header>

<main id="top">
<section class="lead">
  <div>
    <h1>子孫とつながるSNS</h1>
  </div>
  <a class="cta" href="#nenpyo">あなたの年表をつくる{ARROW}</a>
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
  <a class="cta cta-sp" href="#nenpyo">あなたの年表をつくる{ARROW}</a>
</section>

<section class="sec" id="tree">
  <div class="sec-text">
    <p class="no">01</p>
    <h2>家系図</h2>
    <p class="say">家系図をつくります。<br>親戚があなたを発見すると、<br>家系図が伸びていきます。</p>
  </div>
  <figure class="treebox" aria-label="自分、父、母、祖父、祖母、母の姉、母の妹の家系図に、いとこの家系図がつながって、家系図が伸びる図">
{TREE}
    <figcaption class="tree-cap" aria-hidden="true"><span class="cap1">あなたの家系図</span><span class="cap2">いとこが、あなたを発見しました</span><span class="cap3">家系図が伸びました</span></figcaption>
  </figure>
</section>

<section class="sec rev" id="message">
  <div class="sec-text">
    <p class="no">02</p>
    <h2>メッセージ</h2>
    <p class="say">あなたを見つけてくれた子孫や旧友への<br class="pc">メッセージを残せます。<br>動画でも、写真でも。</p>
  </div>
  <div class="sec-ph"><img src="photos/39.jpg" width="1600" height="800" alt="会えない分、長い手紙になりました" loading="lazy"></div>
</section>

<section class="sec" id="tsunagari">
  <div class="sec-text">
    <p class="no">03</p>
    <h2>つながり</h2>
    <p class="say">親戚や旧友と<br class="pc">つながれるかもしれません。</p>
  </div>
  <div class="sec-ph"><img src="photos/04.jpg" width="1600" height="800" alt="海を渡ったひいおじいちゃんの弟。その孫に、会えた" loading="lazy"></div>
</section>

<section class="nen" id="nenpyo">
  <h2>あなたの年表</h2>
  <p class="nen-lead">生年月日を入れると、年表ができます。</p>
  <div class="birth" role="group" aria-labelledby="birthLabel">
    <span id="birthLabel" class="birth-label">生年月日</span>
    <label><input id="by" type="text" inputmode="numeric" maxlength="4" placeholder="1972" autocomplete="bday-year" aria-label="生まれた年（西暦）"><span>年</span></label>
    <label><select id="bm" aria-label="生まれた月" autocomplete="bday-month"><option value="">--</option></select><span>月</span></label>
    <label><select id="bd" aria-label="生まれた日" autocomplete="bday-day"><option value="">--</option></select><span>日</span></label>
  </div>
  <p class="birth-err" id="birthErr" role="alert" hidden></p>
  <div id="nenOut" hidden>
    <div class="nen-tools">
      <p class="nen-note" id="nenNote">入力した内容は、このブラウザの中に保存されます。<a href="../#login">ログイン</a>すると、Familetter にも保存され、ほかのスマホやパソコンでも続きを入力できます。</p>
      <p class="saved" id="saved" role="status"></p>
      <button type="button" id="clearAll" class="tool danger">入力を全部消す</button>
      <button type="button" id="undo" class="tool" hidden>消した入力を元に戻す</button>
    </div>
    <div class="nen-body">
      <div class="nen-prog" id="nenProg" aria-live="polite"></div>
      <div class="nen-head" aria-hidden="true"><span>その年の出来事</span><span>あなたのこと</span></div>
      <div id="periods"></div>
      <p class="nen-src">学校の候補は、文部科学省「学校コード」（https://www.mext.go.jp/b_menu/toukei/mext_01087.html）を加工して作成しています。</p>
    </div>
    <div class="nen-end">
      <button type="button" class="cta" id="findMe">同級生や子孫に見つけてもらう{ARROW}</button>
      <button type="button" class="btn-pdf" id="savePdf"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/></svg>年表をPDFでダウンロード</button>
      <p class="pdf-msg" id="pdfMsg" role="status"></p>
    </div>
    <div class="honmyo" id="honmyo" hidden>
      <label for="realName">あなたの子孫に検索してもらう時に必要なので、本名を教えてください</label>
      <input id="realName" type="text" autocomplete="name" placeholder="例：山田 太郎">
      <p class="mynum">当サイトはなりすましを確実に防ぐため、マイナンバーカードの承認を必須にしています。<br>マイナンバーカードの情報は当サイトには保管されませんが、本名と、生年月日を確認します。</p>
      <a class="cta" href="{START}">つづける{ARROW}</a>
    </div>
  </div>
</section>
</main>

<footer class="foot">
  <a href="#top"><img src="logo.png" width="626" height="115" alt="Familetter（ファミレター） 最初の位置へ戻る"></a>
  <p class="note">Familetter（ファミレター）は、いま、試しの版です。自分と親戚の登録、写真、家系図、日誌、子孫へのメッセージを残すことは、いま使えます。親戚の家系図とつながること、親戚どうしでメッセージを送りあうこと、残したメッセージを相手が読めるようにすることは、これから作ります。</p>
  <p class="by">IZUMO株式会社</p>
</footer>
<script src="slide.js"></script>
<script src="events.js"></script>
<script src="renamed.js"></script>
<script src="schools.js"></script>
<script src="nenpyo.js"></script>
<script type="module" src="nenpyo-cloud.js"></script>
</body>
</html>
"""

out = pathlib.Path(__file__).resolve().parent.parent / "docs" / "slide" / "index.html"
out.write_text(PAGE, encoding="utf-8")
print("書き出した:", out)
