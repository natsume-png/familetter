// 名前が変わった学校と、ほかの学校に引きつがれた学校の一覧。
// 文部科学省の「学校コード」の一覧には、今の名前しか載っていない。学校コードが始まった2020年より前に閉校した学校も載っていない。
// だから、昔の名前を入れた人に「現在の○○ですね」と出すために、この一覧を手で作っている。
//   old：昔の名前（利用者が入れた字に、この字が入っていたら当てはまる）
//   not：利用者が入れた字に、この字が1つでも入っていたら当てはめない（同じ字を使う別の学校と見分けるため）
//   now：今の名前（短い形）、full：今の正式な名前（学校コードの一覧と同じ字）
//   year：名前が変わった年、または引きつがれた年
//   same：true は、名前が変わっただけの同じ学校（学校コードも同じ）。false は、ほかの学校に引きつがれた学校
//   kinds：当てはめる年表の区切り
// 出典：愛知県の工業高校の名前の変更は、愛知県教育委員会「工科高校への校名変更について」（2021年4月から）。
window.FL_RENAMED = [
  // 愛知県の工業高校。2021年4月に、14校が「工科高等学校」になった（名古屋工業は、私立の名古屋工業高等学校と同じ名前なので、一覧に入れていない）。
  { old: '豊橋工業', now: '豊橋工科', full: '愛知県立豊橋工科高等学校', year: 2021, same: true, kinds: ['kou'] },
  { old: '豊川工業', now: '豊川工科', full: '愛知県立豊川工科高等学校', year: 2021, same: true, kinds: ['kou'] },
  { old: '豊田工業', not: ['大学', '高専', '高等専門'], now: '豊田工科', full: '愛知県立豊田工科高等学校', year: 2021, same: true, kinds: ['kou'] },
  { old: '岡崎工業', now: '岡崎工科', full: '愛知県立岡崎工科高等学校', year: 2021, same: true, kinds: ['kou'] },
  { old: '刈谷工業', now: '刈谷工科', full: '愛知県立刈谷工科高等学校', year: 2021, same: true, kinds: ['kou'] },
  { old: '碧南工業', now: '碧南工科', full: '愛知県立碧南工科高等学校', year: 2021, same: true, kinds: ['kou'] },
  { old: '半田工業', now: '半田工科', full: '愛知県立半田工科高等学校', year: 2021, same: true, kinds: ['kou'] },
  { old: '春日井工業', now: '春日井工科', full: '愛知県立春日井工科高等学校', year: 2021, same: true, kinds: ['kou'] },
  { old: '小牧工業', now: '小牧工科', full: '愛知県立小牧工科高等学校', year: 2021, same: true, kinds: ['kou'] },
  { old: '一宮工業', now: '一宮工科', full: '愛知県立一宮工科高等学校', year: 2021, same: true, kinds: ['kou'] },
  { old: '起工業', now: '一宮起工科', full: '愛知県立一宮起工科高等学校', year: 2021, same: true, kinds: ['kou'] },
  { old: '佐織工業', now: '愛西工科', full: '愛知県立愛西工科高等学校', year: 2021, same: true, kinds: ['kou'] },
  { old: '瀬戸窯業', now: '瀬戸工科', full: '愛知県立瀬戸工科高等学校', year: 2021, same: true, kinds: ['kou'] },

  // 大学。名前が変わった大学と、ほかの大学と一緒になった大学。
  { old: '首都大学東京', now: '東京都立大学', full: '東京都立大学', year: 2020, same: true, kinds: ['dai'] },
  { old: '大阪府立大学', now: '大阪公立大学', full: '大阪公立大学', year: 2022, same: false, kinds: ['dai'] },
  { old: '大阪市立大学', now: '大阪公立大学', full: '大阪公立大学', year: 2022, same: false, kinds: ['dai'] },
  { old: '東京工業大学', now: '東京科学大学', full: '東京科学大学', year: 2024, same: false, kinds: ['dai'] },
  { old: '東京医科歯科大学', now: '東京科学大学', full: '東京科学大学', year: 2024, same: false, kinds: ['dai'] },
  { old: '東京商船大学', now: '東京海洋大学', full: '東京海洋大学', year: 2003, same: false, kinds: ['dai'] },
  { old: '東京水産大学', now: '東京海洋大学', full: '東京海洋大学', year: 2003, same: false, kinds: ['dai'] },
  { old: '神戸商船大学', now: '神戸大学', full: '神戸大学', year: 2003, same: false, kinds: ['dai'] },
  { old: '大阪外国語大学', now: '大阪大学', full: '大阪大学', year: 2007, same: false, kinds: ['dai'] },
  { old: '九州芸術工科大学', now: '九州大学', full: '九州大学', year: 2003, same: false, kinds: ['dai'] },
  { old: '図書館情報大学', now: '筑波大学', full: '筑波大学', year: 2002, same: false, kinds: ['dai'] },
  { old: '東京教育大学', now: '筑波大学', full: '筑波大学', year: 1973, same: false, kinds: ['dai'] },
  { old: '富山医科薬科大学', now: '富山大学', full: '富山大学', year: 2005, same: false, kinds: ['dai'] },
  { old: '山梨医科大学', now: '山梨大学', full: '山梨大学', year: 2002, same: false, kinds: ['dai'] },
  { old: '福井医科大学', now: '福井大学', full: '福井大学', year: 2003, same: false, kinds: ['dai'] },
  { old: '佐賀医科大学', now: '佐賀大学', full: '佐賀大学', year: 2003, same: false, kinds: ['dai'] },
  { old: '宮崎医科大学', now: '宮崎大学', full: '宮崎大学', year: 2003, same: false, kinds: ['dai'] },
  { old: '大分医科大学', now: '大分大学', full: '大分大学', year: 2003, same: false, kinds: ['dai'] },
  { old: '香川医科大学', now: '香川大学', full: '香川大学', year: 2003, same: false, kinds: ['dai'] },
  { old: '高知医科大学', now: '高知大学', full: '高知大学', year: 2003, same: false, kinds: ['dai'] },
  { old: '島根医科大学', now: '島根大学', full: '島根大学', year: 2003, same: false, kinds: ['dai'] },
  { old: '北九州大学', not: ['北九州市立'], now: '北九州市立大学', full: '北九州市立大学', year: 2001, same: true, kinds: ['dai'] }
];
