// 本人確認と、なりすましを防ぐ決まりの計算。
// このファイルは、サーバー（Cloud Functions）と、ブラウザの試験用のにせものの両方が読む。
// だから、Node だけの部品（fs、crypto など）は使わない。HMAC の計算は、呼ぶ側から渡してもらう。

export const DAY = 24 * 60 * 60 * 1000;
// 入れた写真と手紙を、本人が消せる日数。過ぎると 100 年保管に移る。
export const LOCK_DAYS = 30;
// お金を払った人が、本人確認を済ませる期限の日数。
export const VERIFY_DAYS = 30;
// 亡くなったという届け出のあと、本人の返事を待つ日数。
export const DEATH_WAIT_DAYS = 30;

// 名前をくらべるための形にする。全角と半角をそろえ、空白を取る。
// 例：「夏目　幸明」「夏目 幸明」「夏目幸明」は、どれも「夏目幸明」になる。
export function normalizeName(s) {
  return String(s || '').normalize('NFKC').replace(/[\s\u3000・･]/g, '');
}

export function namesMatch(a, b) {
  const x = normalizeName(a), y = normalizeName(b);
  return x !== '' && x === y;
}

// 生年月日を「1972-03-04」の形にそろえる。「19720304」「1972/3/4」「1972年3月4日」も受け付ける。
export function normalizeBirthdate(s) {
  const t = String(s || '').normalize('NFKC').trim();
  let m = t.match(/^(\d{4})(\d{2})(\d{2})$/) || t.match(/^(\d{4})[-/年.](\d{1,2})[-/月.](\d{1,2})日?$/);
  if (!m) return '';
  const y = +m[1], mo = +m[2], d = +m[3];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return '';
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function birthYearOf(birthdate) {
  const b = normalizeBirthdate(birthdate);
  return b ? +b.slice(0, 4) : null;
}

// ほかの人に見せるページの名前。例：「夏目幸明（1972年生まれ）」
export function pageTitle(name, birthYear) {
  return `${normalizeName(name)}（${birthYear}年生まれ）`;
}

// 同じ人を見分けるための鍵を作るもとの文字列。
// マイナンバーカードの名前と生年月日と性別から作る。住所は使わない（引っ越すと変わるため）。
export function identitySource(claims) {
  return ['v1', normalizeName(claims.name), normalizeBirthdate(claims.birthdate), String(claims.sex || '')].join('|');
}

// デジタル認証アプリから届いた内容のうち、Familetter が使う物だけを取り出す。
// 住所は、ここで捨てる。どこにも保存しない。
export function pickClaims(raw) {
  const r = raw || {};
  const name = r.name || r.full_name || ((r.family_name || '') + (r.given_name || ''));
  const birthdate = r.birthdate || r.date_of_birth || r.birth_date;
  const sex = r.gender || r.sex || '';
  return { name: normalizeName(name), birthdate: normalizeBirthdate(birthdate), sex: String(sex), sub: r.sub ? String(r.sub) : '' };
}

// 本人確認の結果を、どこに何を書くかを決める。
// keys：同じ人を見分ける鍵（HMAC で作った文字列）の一覧。owners：鍵ごとに、今その鍵を持っているアカウント（無ければ undefined）。
// entered：利用者が入れた本名と旧姓。now：今の時刻（ミリ秒）。
export function planVerification({ uid, claims, entered, keys, owners, now, existingPage }) {
  if (!claims || !claims.name || !claims.birthdate) return { ok: false, code: 'no-claims' };
  for (const k of keys) {
    const o = owners[k];
    if (o && o !== uid) return { ok: false, code: 'already-used' };
  }
  const e = entered || {};
  const enteredName = normalizeName((e.sei || '') + (e.mei || ''));
  const birthYear = birthYearOf(claims.birthdate);
  const page = {
    name: claims.name,
    birthYear,
    title: pageTitle(claims.name, birthYear),
    maiden: normalizeName(e.maiden || (existingPage && existingPage.maiden) || ''),
    listed: existingPage ? !!existingPage.listed : false,
    hidden: existingPage ? !!existingPage.hidden : false,
    status: existingPage && existingPage.status ? existingPage.status : 'alive',
    verifiedAt: now,
  };
  if (!existingPage) page.createdAt = now;
  return {
    ok: true,
    verified: { at: now },
    page,
    // 本人だけが読める記録（honninResults/{uid}）。誕生日の月日は、ここにだけ置く。
    result: {
      at: now,
      cardName: claims.name,
      birthdate: claims.birthdate,
      enteredName,
      nameMatched: enteredName === '' ? null : enteredName === claims.name,
    },
    claimKeys: keys,
  };
}

// 入れた写真や手紙が、今どうなっているか。
// deletable：本人が消せる。daysLeft は、消せる残りの日数（切り上げ）。
// waiting：30 日を過ぎたが、本人確認がまだなので 100 年保管に移っていない。本人は消せる。
// locked：100 年保管に移った。本人も消せない。
export function lockAtOf(item) {
  return toMs(item.createdAt) + LOCK_DAYS * DAY;
}

export function itemState(item, now, verified) {
  const lockAt = lockAtOf(item);
  if (item.archived) return { state: 'locked', daysLeft: 0 };
  if (now < lockAt) return { state: 'deletable', daysLeft: Math.max(1, Math.ceil((lockAt - now) / DAY)) };
  if (!verified) return { state: 'waiting', daysLeft: 0 };
  return { state: 'locked', daysLeft: 0 };
}

// 100 年保管に移す写真と手紙を選ぶ。30 日を過ぎていて、本人確認が済んでいて、まだ移していない物。
export function itemsToArchive(items, now, verified) {
  if (!verified) return [];
  return items.filter(it => !it.archived && lockAtOf(it) <= now);
}

// お金を払った人の本人確認の期限。
export function verifyDeadline(paidAt) {
  const p = toMs(paidAt);
  return p ? p + VERIFY_DAYS * DAY : null;
}

export function daysUntil(t, now) {
  return Math.ceil((toMs(t) - now) / DAY);
}

// なりすましの申し立てを受けた時にすること。
// 本人確認をした人の申し立ては、その場で画面に出さないようにする。そうでない人の申し立ては、運営の人が見て決める。
export function reportAction({ reporterVerified }) {
  return reporterVerified ? 'hide' : 'queue';
}

// 亡くなったという届け出の状態。
// alive：届け出なし。reported：届け出があり、本人の返事を待っている（deathBy まで）。deceased：30 日たったので、ページを閉じた。
export function deathPlan(report, now) {
  if (!report) return { status: 'alive' };
  const at = toMs(report.createdAt);
  const by = at + DEATH_WAIT_DAYS * DAY;
  return now >= by ? { status: 'deceased', deathBy: by } : { status: 'reported', deathBy: by };
}

// 日付を「1月9日」の形にする（日本の時刻で）。
export function jpDate(ms) {
  const d = new Date(toMs(ms) + 9 * 60 * 60 * 1000);
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日`;
}

export function toMs(t) {
  if (t == null) return 0;
  if (typeof t === 'number') return t;
  if (typeof t.toMillis === 'function') return t.toMillis();
  if (typeof t.seconds === 'number') return t.seconds * 1000 + Math.floor((t.nanoseconds || 0) / 1e6);
  if (t instanceof Date) return t.getTime();
  const n = Date.parse(t);
  return isNaN(n) ? 0 : n;
}
