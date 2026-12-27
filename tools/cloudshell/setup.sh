#!/bin/bash
# Google Cloud Shell で、Familetter の Firebase の設定をまとめてやる。
# 使い方：bash tools/cloudshell/setup.sh [段階]  段階：apis rules functions key admin（省くと、この5つを全部）。enforce、status、nophone は、名前を書いた時だけ動く
P=gosenzosama-sns
APP=1:437212787290:web:593e1d6fb188440079de63
cd "$(dirname "$0")/../.."
LOG=~/fl_setup.log
ok(){ echo "OK  $*" | tee -a $LOG; }
ng(){ echo "NG  $*" | tee -a $LOG; }
step(){ [ -z "$ONLY" ] || [ "$ONLY" = "$1" ]; }
ONLY=$1
gcloud config set project $P >/dev/null 2>&1
export GOOGLE_CLOUD_PROJECT=$P
FB="npx -y firebase-tools@latest"

if step apis; then
  gcloud services enable firestore.googleapis.com firebaserules.googleapis.com firebasestorage.googleapis.com \
    cloudfunctions.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com run.googleapis.com \
    eventarc.googleapis.com pubsub.googleapis.com cloudscheduler.googleapis.com secretmanager.googleapis.com \
    recaptchaenterprise.googleapis.com firebaseappcheck.googleapis.com aiplatform.googleapis.com \
    firebasevertexai.googleapis.com identitytoolkit.googleapis.com >>$LOG 2>&1 && ok apis || ng apis
fi

if step rules; then
  $FB deploy --only firestore:rules,storage --project $P --non-interactive >>$LOG 2>&1 && ok rules || ng rules
fi

if step functions; then
  for s in IDENTITY_HMAC_KEY DIGITAL_AUTH_CLIENT_KEY; do
    if ! gcloud secrets describe $s >/dev/null 2>&1; then
      if [ $s = IDENTITY_HMAC_KEY ]; then v=$(openssl rand -base64 48); else v=PENDING; fi
      printf '%s' "$v" | gcloud secrets create $s --data-file=- --replication-policy=automatic >>$LOG 2>&1 && ok "secret $s" || ng "secret $s"
    else ok "secret $s (already)"; fi
  done
  (cd functions && npm ci --silent >>$LOG 2>&1) && ok npm || ng npm
  # デジタル庁との契約のあとで決まる値は、空のままにしておく（空の間は、本人確認は「準備中」になる）。
  cat > functions/.env.$P <<ENV
DIGITAL_AUTH_ISSUER=
DIGITAL_AUTH_CLIENT_ID=
DIGITAL_AUTH_SCOPE=openid
DIGITAL_AUTH_REDIRECT_URI=
SITE_ORIGIN=https://carryletters.com
ENV
  $FB deploy --only functions --project $P --non-interactive --force >>$LOG 2>&1 && ok functions || ng functions
fi

if step key; then
  K=$(gcloud recaptcha keys list --format='value(name.basename(),displayName)' 2>>$LOG | awk '$2=="Familetter"{print $1; exit}')
  if [ -z "$K" ]; then
    K=$(gcloud recaptcha keys create --display-name=Familetter --web --integration-type=score \
      --domains=familetter.net,www.familetter.net,carryletters.com,www.carryletters.com,natsume-png.github.io,gosenzosama-sns.web.app,gosenzosama-sns.firebaseapp.com,localhost \
      --format='value(name.basename())' 2>>$LOG)
  fi
  [ -n "$K" ] && ok "sitekey $K" || ng sitekey
  if [ -n "$K" ]; then
    T=$(gcloud auth print-access-token)
    curl -s -X PATCH -H "Authorization: Bearer $T" -H "x-goog-user-project: $P" -H 'Content-Type: application/json' \
      "https://firebaseappcheck.googleapis.com/v1/projects/$P/apps/$APP/recaptchaEnterpriseConfig?updateMask=siteKey,tokenTtl" \
      -d "{\"siteKey\":\"$K\",\"tokenTtl\":\"3600s\"}" >>$LOG 2>&1 && grep -q "$K" $LOG && ok appcheck || ng appcheck
    echo "$K" > ~/fl_sitekey.txt
  fi
fi

if step admin; then
  node tools/cloudshell/set_admin.mjs 2>&1 | tee -a $LOG
fi
# 鍵で許可したアカウントから、携帯電話の番号（2段階目の確認）を外す。メールのリンクだけでログインできるようにする
if [ "$ONLY" = nophone ]; then
  (cd functions && [ -d node_modules ] || npm ci --silent >>$LOG 2>&1)
  node tools/cloudshell/drop_phone.mjs 2>&1 | tee -a $LOG
fi
# AI の呼び出しを、App Check を通ったページからだけに限る（ほかの場所から AI を使われて、料金がかかるのを防ぐ）。
AC="https://firebaseappcheck.googleapis.com/v1/projects/$P/services/firebaseml.googleapis.com"
if [ "$ONLY" = enforce ]; then
  T=$(gcloud auth print-access-token)
  curl -s -X PATCH -H "Authorization: Bearer $T" -H "x-goog-user-project: $P" -H 'Content-Type: application/json' \
    "$AC?updateMask=enforcementMode" -d '{"enforcementMode":"ENFORCED"}' | tee -a $LOG | grep -q ENFORCED && ok enforce || ng enforce
fi
if [ "$ONLY" = status ]; then
  T=$(gcloud auth print-access-token)
  curl -s -H "Authorization: Bearer $T" -H "x-goog-user-project: $P" "$AC" | grep enforcementMode
  gcloud functions list --format='value(name.basename(),state)' 2>/dev/null
fi
echo "---- done ----"
