# Familetter（ファミレター）

家系図と、子孫へのメッセージを残すサービスです。IZUMO株式会社が作っています。

これは、最初の試しの版です。

- `docs/index.html`：ページの本体。ログインする前に出るトップページ、入会とログインの画面、会員が使う画面が、この1つのファイルに入っています
- `docs/top/`：トップページの見た目（`top.css`）、写真の自動の切りかえ（`top.js`）、写真、ロゴ、明朝体のフォント
- `docs/img/`：ログインしたあとの画面などで使う写真とロゴ
- `firestore.rules`：データの置き場所（Firestore）を守る決まり
- `storage.rules`：写真の置き場所（Cloud Storage）を守る決まり
- `firebase.json`、`.firebaserc`：Firebase（グーグルの置き場所）へ置くための設定

## トップページ

トップページのデザインは、2026年12月25日に夏目さんが決めた「柔らかな紙」と「赤茶の留め札のボタン」です（ChatGPT が作った見本を、そのまま入れた物）。
色、文章、写真、余白を変える時は、夏目さんに確かめます。

- 文章と形は、`docs/index.html` の中の `<!-- landing:start` から `<!-- landing:end -->` まで
- 見た目は、`docs/top/top.css`。ログインしたあとの画面と混ざらないように、すべての決まりの先頭に `#landing` を付けてある
- 写真は、見本の PNG を、縦と横の大きさを変えずに WebP（画質95）にした物
- 明朝体のフォント（`mincho-regular.woff`）には、トップページで使う字だけが入っている。文章に新しい字を足す時は、Noto Serif CJK JP Regular から字を足す

出す画面は、アドレスの最後の「#」で決まります（`<html>` に付く `data-view` が変わる）。

- `landing`（トップページ）：「#」が無い時。ログインしている人にも、まずトップページを見せる
- `gate`（入会とログインの画面）：`#login` の時
- `app`（ログインしたあとの画面）：`#app`、`#app-tree`（家系図）、`#app-letter`（子孫へのメッセージ）、`#app-journal`、`#app-video`、`#app-kin`（親戚とつながる）、`#plan` などの時。ログインしていない人には、先にログインの画面を出し、ログインが済んだら続きの画面を出す

`docs/slide/` は、前のトップページです。いまは「あなたの年表」（`slide/#nenpyo`）のために残してあります。

## 試験

`tests/test_login_and_save.py` は、次の流れを、にせものの Firebase（`tests/fb/`）で確かめる試験です。
本物の Firebase には、つなぎません。

- トップページと、トップページのボタンから入会とログインの画面へ進む流れ（パソコンの幅と、スマホの幅）
- 入会、ログイン、ログアウト
- 自分、父、母、祖父、祖母、配偶者の登録と、1人1人の写真
- 日誌と、子孫へのメッセージの保存（今から読めるメッセージと、あと何年後かに公開するメッセージ）
- 配偶者を何人でも（2人目の配偶者、離婚した人、同性の配偶者）、父や母を2人、「×」の印、秘密の印
- 戸籍を見ながら、家系図にまとめて入れる画面
- ブラウザのタブを2つ開いている時の、入会とログイン

    python3 tests/test_login_and_save.py

## 人の記録（Firestore の `users/{uid}/people/{id}`）

- `parents`：親の番号（2人まで）。`spouses`：配偶者の番号（並び順が、何人目の配偶者か）
- `sp`：配偶者ごとの関係。`m` 結婚している、`d` 離婚した、`w` 死別した、`u` 結婚はしていない。前の版の記録には無いので、無い時は `m` とみる
- `px`：`true` の時は、親がわからない（親が1人の時は、もう1人の親がわからない）。家系図に「×」を描く
- `secret`：`true` の時は、秘密の印。その人の子どもや孫も、秘密とみる。いまは札を出すだけで、親戚の家系図とつながる仕組みを作る時に、ほかの親戚に見せないために使う

日誌（`users/{uid}/journal/{id}`）の `photos` は、日誌に付けた写真の場所の一覧（10枚まで）。写真は、長い辺を1600ピクセルまで小さくした JPEG で、`users/{uid}/photos/` に置く。前の版の記録には無いので、無い時は写真なしとみる。日誌や写真を消すと、15秒のあいだは「取り消す」で元にもどせる。15秒たつと、写真のファイルも消す。

メッセージ（`users/{uid}/letters/{id}`）の `kind` は、`now`（今から読める）か `later`（あと何年後かに公開する）。
`later` の時は、`years` に何年後かを、`date` に公開する日を入れる。前の版の記録には `kind` が無いので、`date` の日に公開するメッセージとみる。

## 親戚の家系図とつながる機能（`docs/connect/`）

`docs/connect/connect.js` が、「親戚とつながる」のタブと、「子孫へのメッセージ」のタブのいちばん上の「見つけてくれた子孫や旧友へのメッセージ」の欄を作ります。
`docs/index.html` は、`window.__flApp`（家系図のデータと描く仕組み）と `window.__flFb`（保存先）を、この部品に渡すだけです。

- `finders/{名前のハッシュ}/owners/{uid}_{人の番号}`：名前でさがすための索引。名前は入れず、会員の番号、人の番号、生まれた年、性別だけ。秘密の印の人は入れない。「親戚の家系図をさがす」を押した会員だけが入る
- `links/{id}`：つながりの申しこみ。申しこむ人も、申しこまれる人も、本人確認（`verified/{uid}`）が済んでいることが条件。`asked`（申しこんだ）→ `approved`（相手が認めた）→ `accepted`（つながった）。`kind` は `family`（親戚）か `friend`（旧友）。旧友は、相手が認めると、そのままつながる
- `shared/{uid}`：つながった相手にだけ見せる物。`peers/{相手の uid}`（見せる相手）、`people`（家系図の写し。親戚だけ）、`forFamily`・`forFriends`（見つけてくれた親戚・旧友へのメッセージ）。写真と動画は Storage の `shared/{uid}/media/`

    python3 tests/test_connect.py

戸籍の写真を読む仕組み（グーグルのAI）は、まだ入れていません。入れる時は、`window.__flKoseki = { read: async (files) => [{name, sex, by, dead, dy, father, mother, spouse}] }` の形の部品を置くと、
戸籍の画面に「写真を読んで、下の表に書き写す」の欄が出ます。

## 料金と残りの量（`docs/plan/`）

- `docs/plan/index.html`：料金のページ（ログインしなくても見られる）。墓石、納骨堂、樹木葬の平均の金額と、Familetter の料金を、棒の長さでくらべる
- `docs/plan/plan.js`：残りの量の計算と、ログインしたあとの「料金と残りの量」の画面。`docs/index.html` が読みこむ
- `docs/plan/video.js`：動画を、保存する前に小さくする部品（1分あたり約15MB）
- 試験：`python3 tests/test_plan.py`（見本の絵は `tests/out/plan_*.png`）

料金（2026年12月21日に決まった形）

- 無料：写真1枚と、メッセージ（手紙）1通（1,000文字まで）。動画は入れられない
- 月払い：月380円。1回払うごとに、動画5分と写真10枚が、残りの量に足される。払い終わりの回数は無い（2026年12月21日に、240回で終わる決まりをやめた）
- 一括払い：82,080円。払った日に、動画1,200分と写真2,400枚（月払い240回分）が足される。一括で払うと、月払いは止まる
- 足す：100円で、動画1分か、写真15枚（お金を払っている人だけ）
- AIと一緒に自分史を作る機能：月300円（払い終わりの回数は無い）か、一括64,800円（ずっと使える）
- 動画1分と写真15枚は、取りかえられる。残りの量に期限は無い。支払いをやめても、入れた物と残りの量は消えない。入れた物を消すと、その分は残りの量にもどる
- 払った日から8日のうちで、払った分をまだ使っていない支払いは、取り消せる

入れた量は、`docs/index.html` の `window.__flUsage()` が数える（家系図の人の写真と、日誌の写真の枚数、メッセージの数、インタビュー動画の `dur` の合計）。
写真、動画、メッセージを入れる前に `window.__flPlan.allow(種類, 量, もう一度やる関数)` を呼ぶ。足りない時は料金の案内を出す。案内の画面で払って足りるようになると、止めていた保存をそのまま続ける。
インタビュー動画（PR #2）を main に入れる時は、保存の前に `window.__flPlan.allow('video', 秒, retry)` を呼び、録画の設定に `window.__flVideo.BITS` を使う。

支払いの記録は、Firestore の `users/{uid}/meta/plan`。

    { pays: [{id, item, yen, at}], stop: {monthly, ai}, firstPaidAt, monthly: {count, active}, lump, ai: {paid, kind} }

`item` は `monthly`、`lump`、`addVideo`、`addPhoto`、`aiMonthly`、`aiLump`。`monthly`、`lump`、`ai`、`firstPaidAt` は、ほかの機能（AIと一緒に自分史を作る機能、本人確認）が読むための写しで、`pays` と `stop` から計算し直して書く。

### いまは、試しの支払い

クレジットカードの会社とは、まだつながっていない。`plan.js` の中の `testPay` が、ボタンを押すと「払ったことにして」、利用者のブラウザから `meta/plan` に書く。画面には「試しの版です。いまは、お金は払われません」と出る。

本物の支払いにつなぐ時にやること。

1. `window.__flPay` に、`testPay` と同じ形の部品（`mode`、`pay`、`refund`、`stop`、`restore`）を置く。`pay` は、クレジットカードの会社の支払いの画面（Stripe なら Checkout）へ移す
2. 支払いが済んだ知らせ（Webhook）を Cloud Functions で受けて、サーバーが `meta/plan` に書く。月払いは、毎月の支払いが済むたびに `pays` に1つ足す。利用者が「月払いをやめる」を押すか、一括で払うまで、定期の支払いを続ける
3. 初めて払った時に、サーバーが `honninDue/{uid}` に `{paidAt: firstPaidAt と同じ値}` を書く（本人確認の機能が使う）
4. `firestore.rules` を直して、`users/{uid}/meta/plan` を、利用者のブラウザからは読むだけにする

## 本人確認と、なりすましを防ぐ決まり

- `docs/honnin/`：本人確認の画面。`honnin/?purpose=find`（「同級生や子孫に見つけてもらう」を押した時）か `honnin/?purpose=pay`（お金を払ったあと）で開く。`&back=../nenpyo/` のように付けると、完了の画面に「前の画面にもどる」を出す。
  - 本名（姓、名、旧姓）→ お詫びと説明 → デジタル庁の「デジタル認証アプリ」で本人確認 → 完了、の順。年表を作るだけの人には、本人確認をさせない。
- `docs/page/`：ページの画面。`page/` は自分のページ（写真と手紙を入れる、30日のあいだは消せる、検索に出すか、旧姓）。`page/?u=相手のuid` はほかの人のページ（なりすましの申し立て、亡くなったことの届け出）。
- `functions/`：サーバーの仕組み（Cloud Functions）。まだ Firebase に置いていない。
  - `lib/honnin.js`：計算の部品。ブラウザも同じ物を使う（`docs/honnin/logic.js` はコピー。直したら `python3 tools/copy_honnin_logic.py`）。
  - `lib/digital-auth.js`：デジタル認証アプリとつなぐ所（OpenID Connect、PKCE）。値は `DIGITAL_AUTH_ISSUER`、`DIGITAL_AUTH_CLIENT_ID`、`DIGITAL_AUTH_REDIRECT_URI`、`DIGITAL_AUTH_SCOPE`、秘密の値 `DIGITAL_AUTH_CLIENT_KEY`、`IDENTITY_HMAC_KEY`。
  - `lib/hooks.js`：LINE での知らせ、3か所へのコピー。今は記録に書くだけ。
  - `index.js`：`honninStart`（本人確認を始める）、`honninCallback`（戻ってきた時）、`onReportCreated`（申し立て）、`onDeathReportCreated` と `onDeathReportDeleted`（亡くなった届け出）、`daily`（毎日4時：30日を過ぎた物を100年保管へ、届け出から30日たったページを閉じる、本人確認の期限の知らせ）。
  - 試験の時（エミュレーターで `HONNIN_TEST=1`）だけ、`honninTestComplete` で本人確認が済んだことにできる。

Firestore の置き場所：

| 場所 | 中身 | 書く人 |
|---|---|---|
| `verified/{uid}` | 本人確認が済んだ印 `{ at }` | サーバーだけ |
| `pages/{uid}` | ほかの人に見せるページ。`title` は「夏目幸明（1972年生まれ）」の形。`listed`（検索に出す）、`maiden`（旧姓）、`hidden`、`status`（`alive` / `reported` / `deceased`） | サーバーが作る。本人は `listed` と `maiden` だけ変えられる |
| `pages/{uid}/items/{id}` | 写真と手紙。`createdAt` から30日は本人が消せる。過ぎると消せない（本人確認がまだの人の物は消せる） | 本人だけ |
| `honninResults/{uid}` | 本人確認の結果（誕生日の月日はここだけ）。住所は保存しない | サーバーだけ |
| `honninDue/{uid}` | お金を払った時刻 `{ paidAt }`。無い時は `users/{uid}/meta/plan.firstPaidAt` を見る | サーバーだけ |
| `identities/{鍵}` | 1人1ページにするための鍵（名前、生年月日、性別から HMAC で作る） | サーバーだけ |
| `reports/{id}` | なりすましの申し立て | ログインした人 |
| `deathReports/{uid}` | 亡くなったという届け出 | 本人確認をした人。本人は消して「生きています」と答える |

試験：

    cd functions && npm install && npm test              # 計算の部品
    cd tests/rules && npm install && npm test             # firestore.rules と storage.rules（Java が要る）
    python3 tests/honnin/test_honnin.py                   # 画面（見本の絵は tests/honnin/out/）

## 5つの機能を通して試す（`tests/flow/`）

年表、本人確認、料金と残りの量、AIと一緒に自分史を作る機能、親戚の家系図とつながる機能を、利用者の動きの順に、最初から最後まで1回たどる試験です。
グーグルが配っている本物の Firebase の部品を使い、つなぐ先だけを、試験用の Firebase（エミュレーター。ログイン、Firestore、Storage、Cloud Functions）に向けます。
本人確認は、サーバーの試験用の仕組み（`HONNIN_TEST=1`）で、済んだことにします。AIの返事は、にせもの（`tests/jibunshi_fb/`）が返します。

    cd tests/rules && npm install && cd ../../functions && npm install && cd ..
    python3 tests/flow/test_flow.py            # 見本の絵は tests/flow/out/

ログインが要る画面（本人確認の画面、年表の画面）から「ログインする」を押した人は、ログインが済むと、元の画面に戻ります（`localStorage` の `fl-next`。1時間で使えなくなる）。
インタビュー動画（`users/{uid}/interviews/{id}`）は、画面に出た質問（`q`）に答えた動画1本ずつの記録。動画のファイルは `users/{uid}/videos/` に置く（150メガバイトまで。1本は10分まで）。
`cuts` は、再生の時に飛ばす場所の一覧（`{s: 始まりの秒, e: 終わりの秒}`）。無音の場所は、ブラウザの中で音の大きさを調べて決める。「えー」「あのー」の場所は、0.15秒から1.4秒の短い声を WAV にしてグーグルのAI（Gemini）に聞き、AIが「つなぎの声だけ」と答えた声を飛ばす（`ai` が `ok` の時。会員が「私は18歳以上です」に印を付けた時だけAIを使う）。元の動画は消さないので、飛ばさずに再生することもできる。
自分で考えた質問は `meta/app` の `iq`、「私は18歳以上です」の印は `meta/app` の `adult` に入れる。

    python3 tests/test_interview_video.py
