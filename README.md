# Familetter（ファミレター）

家系図と、子孫へのメッセージを残すサービスです。IZUMO株式会社が作っています。

これは、最初の試しの版です。

- `docs/index.html`：会員が見るページ
- `firestore.rules`：データの置き場所（Firestore）を守る決まり
- `storage.rules`：写真の置き場所（Cloud Storage）を守る決まり
- `firebase.json`、`.firebaserc`：Firebase（グーグルの置き場所）へ置くための設定

## 試験

`tests/test_login_and_save.py` は、次の流れを、にせものの Firebase（`tests/fb/`）で確かめる試験です。
本物の Firebase には、つなぎません。

- 入会、ログイン、ログアウト
- 自分、父、母、祖父、祖母、配偶者の登録と、1人1人の写真
- 日誌と、子孫へのメッセージの保存
- ブラウザのタブを2つ開いている時の、入会とログイン

    python3 tests/test_login_and_save.py
