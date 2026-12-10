# Familetter（ファミレター）

家系図と、子孫へのメッセージを残すサービスです。IZUMO株式会社が作っています。

これは、最初の試しの版です。

- `docs/index.html`：会員が見るページ
- `firestore.rules`：データの置き場所（Firestore）を守る決まり
- `storage.rules`：写真の置き場所（Cloud Storage）を守る決まり
- `firebase.json`、`.firebaserc`：Firebase（グーグルの置き場所）へ置くための設定

## 試験

`tests/test_login_and_save.py` は、ログインと保存の流れを、にせものの Firebase（`tests/fb/`）で確かめる試験です。
本物の Firebase には、つなぎません。

    python3 tests/test_login_and_save.py
