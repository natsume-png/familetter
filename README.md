# Familetter（ファミレター）

家系図と、子孫へのメッセージを残すサービスです。IZUMO株式会社が作っています。

これは、最初の試しの版です。

- `docs/index.html`：ページの本体。ログインする前に出るトップページ、入会とログインの画面、会員が使う画面が、この1つのファイルに入っています
- `docs/img/`：トップページの写真とロゴ
- `tools/build_landing.py`：トップページを作って、`docs/index.html` の決まった場所に書きこむ道具
- `firestore.rules`：データの置き場所（Firestore）を守る決まり
- `storage.rules`：写真の置き場所（Cloud Storage）を守る決まり
- `firebase.json`、`.firebaserc`：Firebase（グーグルの置き場所）へ置くための設定

## トップページ

トップページのデザインは、ChatGPT が作った絵（横1536、縦1024）が見本です。
`tools/build_landing.py` が、絵の上の場所を、ページの長さに直して書き出します。

トップページを直す時は、`docs/index.html` の中の `<!-- landing-head:start` から `<!-- landing-head:end -->` までと、
`<!-- landing:start` から `<!-- landing:end -->` までを手で直さずに、`tools/build_landing.py` を直して、もう一度動かします。

    python3 tools/build_landing.py

画面の切りかえは、`<html>` に付く `data-view` で決まります。

- `landing`：トップページ（ログインしていない人が開いた時）
- `gate`：入会とログインの画面（トップページの「ログイン」「はじめる」「自分から、家系図をはじめる」を押した時。アドレスの最後が `#login` になる）
- `app`：ログインしたあとの画面

古いブラウザ（2022年より前の iPhone など）でも同じ形に見えるように、長さの決まりを2通り持っています。
古いブラウザ用の決まりを、新しいブラウザで試す時は、次のように動かして、試験が済んだら、ふつうの形で書きこみ直します。
古いブラウザ用の形のままでは、インターネットに上げません。

    FL_OLD_BROWSER_TEST=1 python3 tools/build_landing.py

## 試験

`tests/test_login_and_save.py` は、次の流れを、にせものの Firebase（`tests/fb/`）で確かめる試験です。
本物の Firebase には、つなぎません。

- トップページと、トップページのボタンから入会とログインの画面へ進む流れ（パソコンの幅と、スマホの幅）
- 入会、ログイン、ログアウト
- 自分、父、母、祖父、祖母、配偶者の登録と、1人1人の写真
- 日誌と、子孫へのメッセージの保存
- ブラウザのタブを2つ開いている時の、入会とログイン

    python3 tests/test_login_and_save.py
