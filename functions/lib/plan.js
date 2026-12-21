/* Familetter の料金と残りの量。
   docs/index.html が読みこむ。index.html の中からは、次の3つだけを使う。
   - window.__flPlan.attach({db})：ログインしたあとに、保存先（Firestore の users/{uid} の下）を渡す
   - window.__flPlan.refresh()：家系図や日誌が変わるたびに、残りの量の表示を書き直す
   - window.__flPlan.allow(kind, amount, retry)：写真、動画、メッセージを入れる前に聞く。
     入れられない時は、料金の案内を出して false を返す。案内の画面で払って足りるようになったら、retry() を呼ぶ。
   入れた量は、index.html の window.__flUsage() が数える（{photos, videoSec, letters}）。

   料金（2026年12月21日に決まった形）
   - 無料：写真1枚と、メッセージ（手紙）1通（1,000文字まで）。動画は入れられない。
   - 月払い：月380円。1回払うごとに、動画5分と写真10枚が、残りの量に足される。払い終わりの回数は無い（2026年12月21日、夏目はんが240回で終わる決まりをやめた）。
   - 一括：82,080円。払った日に、動画1,200分と写真2,400枚（月払い240回分）が足される。一括で払うと、月払いは止まる。もう一度、月払いを始めることもできる。
   - 足す：100円で、動画1分か、写真15枚。お金を払っている人（月払いか一括）だけ。
   - AIと一緒に自分史を作る機能：月300円（払い終わりの回数は無い）か、一括64,800円（ずっと使える）。
   - 動画1分と写真15枚は、取りかえられる（写真1枚は、動画4秒と同じ）。残りの量に、期限は無い。
   - 支払いをやめても、入れた物も、残りの量も、消えない。
   - 入れた物を消すと、消した分は、残りの量にもどる。

   支払いの記録は、Firestore の users/{uid}/meta/plan に置く。
   { pays:[{id,item,yen,at}], stop:{monthly,ai}, firstPaidAt, monthly:{count,active}, lump, ai:{paid,kind} }
   item は monthly、lump、addVideo、addPhoto、aiMonthly、aiLump のどれか。
   monthly、lump、ai、firstPaidAt は、ほかの機能が読むための写し。pays と stop から、いつも計算し直して書く。

   支払いは PAY（下）が受け持つ。
   PAY.mode が 'test' の時は、ボタンを押すと、払ったことにして、このブラウザが meta/plan に書く（お金は動かない）。
   PAY.mode が 'payjp' の時は、plan/payjp.js が置いた window.__flPay が、PAY.JP（クレジットカードの支払いを受け付ける会社）で払い、
   サーバーが meta/plan に書く。どちらになるかは、Firestore の config/payment の mode で決まる。README を見ること。 */
(function(){
'use strict';
const P={monthly:380,lump:82080,lumpTimes:240,aiMonthly:300,aiLump:64800,add:100,
  perVideoSec:300,perPhotos:10,addVideoSec:60,addPhotos:15,photoSec:4,
  freePhotos:1,freeLetters:1,freeChars:1000,undoMs:15000,refundDays:8};
const ITEM={
  monthly:{yen:P.monthly,name:'月払い（動画5分と写真10枚）'},
  lump:{yen:P.lump,name:'一括払い（動画1,200分と写真2,400枚）'},
  addVideo:{yen:P.add,name:'動画を1分足す'},
  addPhoto:{yen:P.add,name:'写真を15枚足す'},
  aiMonthly:{yen:P.aiMonthly,name:'AIと一緒に自分史を作る機能（月払い）'},
  aiLump:{yen:P.aiLump,name:'AIと一緒に自分史を作る機能（一括払い）'}
};

/* ---------- 計算（画面を使わない部分。試験からも呼ぶ） ---------- */
function tally(plan){
  plan=plan||{};const pays=Array.isArray(plan.pays)?plan.pays:[];const stop=plan.stop||{};
  const n=k=>pays.filter(p=>p&&p.item===k).length;
  const lumps=n('lump'),monthly=n('monthly');
  const aiLump=n('aiLump')>0,aiTimes=n('aiMonthly');
  /* 一括払い1回は、月払い240回分の量 */
  const times=lumps*P.lumpTimes+monthly;
  return {pays:pays,lump:lumps>0,lumps:lumps,monthly:monthly,times:times,addVideo:n('addVideo'),addPhoto:n('addPhoto'),
    paid:times>0,
    active:monthly>0&&!stop.monthly,
    stopped:monthly>0&&!!stop.monthly,
    aiLump:aiLump,aiTimes:aiTimes,
    aiDone:aiLump,
    aiActive:!aiLump&&aiTimes>0&&!stop.ai,
    aiStopped:!aiLump&&aiTimes>0&&!!stop.ai};
}
function credits(t){
  return {videoSec:t.times*P.perVideoSec+t.addVideo*P.addVideoSec,
    photos:P.freePhotos+t.times*P.perPhotos+t.addPhoto*P.addPhotos};
}
const hasAI=t=>t.aiDone||t.aiActive;
/* 残りの量。写真が足りない時は動画から（写真1枚＝4秒）、動画が足りない時は写真から（4秒ごとに1枚）、取りかえて引く */
function remaining(plan,usage){
  const t=tally(plan),c=credits(t),u=usage||{};
  let v=c.videoSec-(u.videoSec||0),ph=c.photos-(u.photos||0);
  if(ph<0){v+=ph*P.photoSec;ph=0;}
  if(v<0){ph-=Math.ceil(-v/P.photoSec);v=0;}
  const over=ph<0;if(over)ph=0;
  const letters=t.paid?Infinity:Math.max(0,P.freeLetters-(u.letters||0));
  return {paid:t.paid,videoSec:Math.floor(v),photos:ph,units:Math.floor(v)+ph*P.photoSec,over:over,letters:letters,chars:t.paid?Infinity:P.freeChars};
}
/* 入れてよいかを決める。kind は photo（枚数）、video（秒）、letter（{chars}） */
function check(plan,usage,kind,amount){
  const t=tally(plan),r=remaining(plan,usage);
  if(kind==='letter'){
    if(t.paid)return {ok:true};
    const chars=(amount&&amount.chars)||0;
    if(r.letters<1)return {ok:false,why:'free-letter-count'};
    if(chars>P.freeChars)return {ok:false,why:'free-letter-chars',chars:chars};
    return {ok:true};
  }
  if(kind==='photo'){
    const n=Math.max(0,amount|0);if(!n)return {ok:true};
    if(!t.paid)return r.photos>=n?{ok:true}:{ok:false,why:'free-photo',need:n,rem:r};
    return r.units>=n*P.photoSec?{ok:true}:{ok:false,why:'short-photo',need:n,rem:r};
  }
  if(kind==='video'){
    const s=Math.max(0,Math.ceil(amount||0));if(!s)return {ok:true};
    if(!t.paid)return {ok:false,why:'free-video',need:s,rem:r};
    return r.units>=s?{ok:true}:{ok:false,why:'short-video',need:s,rem:r};
  }
  return {ok:true};
}
const lumpPrice=()=>P.lump;
const aiLumpPrice=()=>P.aiLump;
/* 払った日から8日のうちで、払った分を、まだ使っていない時だけ、取り消せる */
function refundable(plan,usage,payId,now){
  const p=(tally(plan).pays).find(x=>x.id===payId);if(!p)return false;
  if((now||Date.now())-p.at>P.refundDays*864e5)return false;
  const rest=Object.assign({},plan,{pays:plan.pays.filter(x=>x.id!==payId)});
  if(p.item.slice(0,2)==='ai')return true;
  const r=remaining(rest,usage),t=tally(rest);
  if(r.over)return false;
  if(!t.paid&&((usage.videoSec||0)>0||(usage.photos||0)>P.freePhotos||(usage.letters||0)>P.freeLetters))return false;
  return true;
}
/* 記録に書く形。ほかの機能が読む写し（monthly、lump、ai、firstPaidAt）を計算し直す */
function normalize(plan){
  const p=JSON.parse(JSON.stringify(plan||{}));p.pays=Array.isArray(p.pays)?p.pays:[];p.stop=p.stop||{};
  const t=tally(p);
  p.monthly={count:t.monthly,active:t.active};p.lump=t.lump;
  p.ai={paid:hasAI(t),kind:t.aiLump?'lump':(t.aiTimes?'monthly':'')};
  p.firstPaidAt=p.pays.length?Math.min.apply(null,p.pays.map(x=>x.at)):0;
  return p;
}
function addPay(plan,item,now){
  const p=normalize(plan);const t=tally(p);
  let yen=ITEM[item].yen;
  if(item==='lump')yen=lumpPrice(t);
  if(item==='aiLump')yen=aiLumpPrice(t);
  p.pays.push({id:'pay_'+(now||Date.now()).toString(36)+Math.random().toString(36).slice(2,6),item:item,yen:yen,at:now||Date.now()});
  if(item==='monthly')p.stop.monthly=false;
  if(item==='lump')p.stop.monthly=true;
  if(item==='aiLump')p.stop.ai=true;
  if(item==='aiMonthly')p.stop.ai=false;
  return normalize(p);
}

/* ---------- 言葉 ---------- */
const yen=n=>n.toLocaleString('ja-JP')+'円';
const num=n=>n.toLocaleString('ja-JP');
function vtime(sec){sec=Math.max(0,Math.floor(sec));const m=Math.floor(sec/60),s=sec%60;
  return m&&s?num(m)+'分'+s+'秒':m?num(m)+'分':s+'秒';}
function restText(r){
  if(!r.paid)return 'あと、写真を'+r.photos+'枚と、メッセージを'+r.letters+'通、無料で入れられます。';
  return 'あと、動画を'+(r.videoSec?vtime(r.videoSec):'0分')+'と、写真を'+num(r.photos)+'枚、入れられます。';
}
const jday=ms=>{const d=new Date(ms);return d.getFullYear()+'年'+(d.getMonth()+1)+'月'+d.getDate()+'日';};

/* ---------- 支払い（いまは試験用） ---------- */
const testPay={
  mode:'test',
  /* 本物では、クレジットカードの会社の支払いの画面へ移り、済んだらサーバーが meta/plan に書く。試験用では、すぐ書く */
  pay:async(item)=>({write:p=>addPay(p,item)}),
  refund:async(id)=>({write:p=>normalize(Object.assign({},p,{pays:(p.pays||[]).filter(x=>x.id!==id)}))}),
  stop:async(kind)=>({write:p=>{const q=normalize(p);q.stop[kind]=true;return normalize(q);}}),
  restore:async(old)=>({write:()=>normalize(old)})
};
const PAY=()=>window.__flPay||testPay;

/* ---------- 画面 ---------- */
let db=null,plan=null,loaded=false,busy=false,undo=null,pending=null;
const $=s=>document.querySelector(s);
const usage=()=>{try{return (window.__flUsage&&window.__flUsage())||{};}catch(e){return {};}};
function h(tag,props){
  const e=document.createElement(tag);props=props||{};
  for(const k in props){const v=props[k];
    if(k==='class')e.className=v;else if(k==='text')e.textContent=v;else if(k==='html')e.innerHTML=v;
    else if(k.slice(0,2)==='on')e.addEventListener(k.slice(2),v);
    else if(v!==false&&v!=null)e.setAttribute(k,v===true?'':v);}
  for(let i=2;i<arguments.length;i++){const c=arguments[i];
    (Array.isArray(c)?c:[c]).forEach(x=>{if(x==null||x===false)return;e.append(x.nodeType?x:document.createTextNode(String(x)));});}
  return e;
}
const ICON={
  video:'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="14" height="12" rx="2"/><path d="M16 10l6-3v10l-6-3z"/></svg>',
  photo:'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 8"/></svg>',
  letter:'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>'
};
const CSS=`
#plan-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;margin:12px 20px 0;padding:10px 14px;background:var(--card);border:1px solid var(--line);border-radius:8px}
#plan-bar .pb-n{display:flex;flex-wrap:wrap;gap:4px 18px;align-items:center;flex:1;min-width:0}
#plan-bar .pb-i{display:inline-flex;align-items:center;gap:6px;font-weight:700;font-size:15px}
#plan-bar .pb-i svg{width:22px;height:22px;color:var(--ai);flex:none}
#plan-bar .pb-i b{font-family:var(--disp);font-size:22px;line-height:1}
#plan-bar .pb-k{font-size:13px;color:var(--sub);font-weight:700}
#plan-bar .btn{padding:6px 12px;font-size:14px}
#plan-over{position:fixed;inset:0;background:rgba(10,20,20,.55);display:grid;place-items:start center;overflow:auto;padding:24px 12px;z-index:15}
#plan-over .ps{background:var(--card);border:1px solid var(--line);border-radius:10px;width:min(100%,720px);padding:0 0 18px;position:relative}
#plan-over .ps.small{width:min(100%,480px)}
#plan-over .ph{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:14px 18px;border-bottom:1px solid var(--line)}
#plan-over .ph h2{font-family:var(--disp);font-size:21px;margin:0}
#plan-over .px{border:1px solid var(--line);background:var(--card);border-radius:6px;min-width:44px;min-height:40px;font-size:15px;font-weight:700;color:var(--ink)}
#plan-over .pin{padding:0 18px}
#plan-over .ptest{margin:14px 0 0;padding:8px 12px;border-radius:6px;background:var(--warn-soft);color:var(--warn);font-size:13.5px;border:1px solid var(--warn)}
#plan-over .meter{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:14px 0 4px}
#plan-over .mt{border-radius:10px;padding:14px 16px;background:var(--ai-soft);color:var(--ink)}
#plan-over .mt .mk{display:flex;align-items:center;gap:6px;font-weight:700;font-size:14px;color:var(--ai)}
#plan-over .mt .mk svg{width:22px;height:22px}
#plan-over .mt .mv{font-family:var(--disp);font-size:40px;line-height:1.15;margin:4px 0 0}
#plan-over .mt .mv small{font-size:18px;margin-left:2px}
#plan-over .mt .mu{font-size:12.5px;color:var(--sub)}
#plan-over .swap{font-size:13.5px;color:var(--sub);margin:6px 0 0}
#plan-over .state{margin:14px 0 0;padding:10px 12px;border:1px solid var(--line);border-radius:8px;font-size:15px}
#plan-over .state b{color:var(--ai)}
#plan-over h3{font-size:16px;margin:20px 0 8px}
#plan-over .offers{display:grid;gap:10px}
#plan-over .offer{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 14px;border:1px solid var(--line);border-radius:8px;padding:12px 14px}
#plan-over .offer.hot{border:2px solid var(--ai);background:var(--ai-soft)}
#plan-over .offer .ot{min-width:0;flex:1 1 220px}
#plan-over .offer .ot b{display:block;font-size:16px}
#plan-over .offer .ot span{display:block;font-size:13.5px;color:var(--sub)}
#plan-over .offer .btn{min-height:44px;padding:8px 16px;font-size:15px}
#plan-over .offer .btn.big{font-size:17px;padding:10px 20px}
#plan-over .hist{list-style:none;margin:0;padding:0;border-top:1px solid var(--line)}
#plan-over .hist li{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 12px;padding:8px 0;border-bottom:1px solid var(--line);font-size:14px}
#plan-over .hist .btn{font-size:13px;padding:4px 10px}
#plan-over .far{margin-top:26px;padding-top:12px;border-top:1px dashed var(--line);display:flex;flex-wrap:wrap;gap:8px;align-items:center}
#plan-over .far p{flex-basis:100%;margin:0;font-size:13px;color:var(--sub)}
#plan-over .st{min-height:1.5em;margin:10px 0 0;font-size:14px;font-weight:700;color:var(--ai)}
#plan-over .st.bad{color:var(--shu)}
#plan-over .why{margin:14px 0 6px;font-size:16px}
#plan-over a.more{color:var(--ai)}
#plan-undo{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:16;display:flex;align-items:center;gap:12px;background:var(--ink);color:var(--card);padding:10px 14px;border-radius:8px;font-size:14px;width:max-content;max-width:calc(100% - 24px)}
@media (max-width:560px){#plan-undo{left:12px;right:12px;transform:none;width:auto;max-width:none}}
#plan-undo .btn{flex:none;white-space:nowrap;background:var(--card);color:var(--ink);border-color:var(--card);font-size:14px;padding:4px 12px}
#l-count{font-size:13px;color:var(--sub);margin:2px 0 0}
#l-count.bad{color:var(--shu);font-weight:700}
@media (max-width:560px){#plan-over .meter{grid-template-columns:1fr 1fr}#plan-over .mt .mv{font-size:32px}#plan-over .offer .btn{width:100%}}
`;
function style(){if($('#plan-css'))return;document.head.append(h('style',{id:'plan-css',text:CSS}));}

function bar(){
  const b=$('#plan-bar');if(!b)return;
  if(!loaded){b.hidden=true;return;}
  const r=remaining(plan,usage()),t=tally(plan);
  b.hidden=false;b.textContent='';
  const item=(ic,v,u)=>{const s=h('span',{class:'pb-i'});s.innerHTML=ICON[ic];s.append(h('b',{text:v}),u);return s;};
  const nums=h('div',{class:'pb-n'},h('span',{class:'pb-k',text:t.paid?'あと入れられる量':'無料で入れられる量'}));
  if(t.paid)nums.append(item('video',r.videoSec>=60||!r.videoSec?num(Math.floor(r.videoSec/60)):vtime(r.videoSec),r.videoSec>=60||!r.videoSec?'分':''),item('photo',num(r.photos),'枚'));
  else nums.append(item('photo',String(r.photos),'枚'),item('letter',String(r.letters),'通'));
  nums.setAttribute('aria-label',restText(r));
  b.append(nums,h('button',{class:'btn'+(t.paid?'':' main'),type:'button',id:'plan-open',text:t.paid?'料金と残りの量':'料金と、入れられる量を増やす',onclick:()=>open()}));
}
function letterCount(){
  const ta=$('#l-text'),c=$('#l-count');if(!ta||!c)return;
  if(!loaded||tally(plan).paid){c.textContent='';c.className='';return;}
  const n=[...ta.value.trim()].length;
  c.textContent='無料のメッセージは、1,000文字までです。いまは、'+num(n)+'文字です。';
  c.className=n>P.freeChars?'bad':'';
}
function over(){let o=$('#plan-over');if(!o){o=h('div',{id:'plan-over',hidden:true});o.addEventListener('click',e=>{if(e.target===o)close();});document.body.append(o);}return o;}
function close(){const o=$('#plan-over');if(o){o.hidden=true;o.textContent='';}pending=null;}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#plan-over')&&!$('#plan-over').hidden)close();});

function meter(r){
  const box=h('div',{class:'meter'});
  const tile=(ic,label,v,unit,sub)=>{const k=h('div',{class:'mk'});k.innerHTML=ICON[ic];k.append(label);
    return h('div',{class:'mt'},k,h('div',{class:'mv'},v,h('small',{text:unit})),h('div',{class:'mu',text:sub}));};
  if(r.paid){
    const m=Math.floor(r.videoSec/60),s=r.videoSec%60;
    box.append(tile('video','動画',num(m),'分',s?'と'+s+'秒':'あと入れられる長さ'),tile('photo','写真',num(r.photos),'枚','あと入れられる枚数'));
  }else box.append(tile('photo','写真',String(r.photos),'枚','無料で入れられる枚数'),tile('letter','メッセージ',String(r.letters),'通','無料。1,000文字まで'));
  return box;
}
function stateLine(t){
  if(t.active)return h('p',{class:'state'},h('b',{text:'月払い'}),'：'+t.monthly+'回払いました。'+(t.lump?'一括払いも'+t.lumps+'回払いました。':''));
  if(t.lump)return h('p',{class:'state'},h('b',{text:'一括払い'}),'：払い終わっています。動画1,200分と写真2,400枚を、残りの量に足しました。');
  if(t.stopped)return h('p',{class:'state'},h('b',{text:'月払いをやめています'}),'：'+t.monthly+'回払いました。入れた物と、残りの量は、そのまま残っています。');
  return h('p',{class:'state'},h('b',{text:'無料'}),'で使っています。写真1枚と、メッセージ1通（1,000文字まで）を入れられます。');
}
function offer(title,sub,label,onclick,opt){opt=opt||{};
  return h('div',{class:'offer'+(opt.hot?' hot':'')},h('div',{class:'ot'},h('b',{text:title}),h('span',{text:sub})),
    h('button',{class:'btn'+(opt.hot?' main big':''),type:'button',text:label,disabled:busy||!!opt.off,onclick:onclick}));
}
function storageOffers(t,first){
  const list=[];
  if(!t.paid){
    list.push(offer('月払い　月380円','1回払うごとに、動画5分と写真10枚が、残りの量に足されます。いつでも、やめられます。','月380円で始める',()=>act('pay','monthly'),{hot:first!=='lump'}));
    list.push(offer('一括払い　82,080円','払った日に、動画1,200分（20時間）と写真2,400枚を入れられます。月払い216回分の料金で、240回分の量です。','82,080円を一括で払う',()=>act('pay','lump')));
    return list;
  }
  if(t.stopped)list.push(offer('月払いを再開する　月380円','再開した日に1回目を払い、動画5分と写真10枚が足されます。','月払いを再開する',()=>act('pay','monthly'),{hot:true}));
  if(!t.monthly)list.push(offer('月払い　月380円','1回払うごとに、動画5分と写真10枚が、残りの量に足されます。','月380円で始める',()=>act('pay','monthly')));
  list.push(offer('動画を1分足す　100円','いますぐ、残りの量に動画1分が足されます。','動画を1分足す',()=>act('pay','addVideo'),{hot:first==='video'}));
  list.push(offer('写真を15枚足す　100円','いますぐ、残りの量に写真15枚が足されます。','写真を15枚足す',()=>act('pay','addPhoto'),{hot:first==='photo'}));
  list.push(offer('一括払い　82,080円','払った日に、動画1,200分と写真2,400枚が、残りの量に足されます。'+(t.active?'月払いは止まります。':''),'82,080円を一括で払う',()=>act('pay','lump')));
  return list;
}
function aiOffers(t){
  const list=[];
  if(t.aiDone){list.push(h('p',{class:'state'},h('b',{text:'使えます'}),'：一括で払い終わっています。ずっと使えます。'));return list;}
  if(t.aiActive)list.push(h('p',{class:'state'},h('b',{text:'使えます'}),'：月払いを'+t.aiTimes+'回払いました。'));
  if(t.aiStopped)list.push(h('p',{class:'state'},h('b',{text:'月払いをやめています'}),'：AIの機能は、再開するまで使えません。作った自分史は、消えません。'));
  if(!t.aiActive)list.push(offer(t.aiStopped?'月払いを再開する　月300円':'月払い　月300円','AIが質問をして、あなたの答えから自分史の文章を作ります。いつでも、やめられます。',t.aiStopped?'AIの月払いを再開する':'AIを月300円で使う',()=>act('pay','aiMonthly')));
  const y=aiLumpPrice(t);
  list.push(offer('一括払い　'+yen(y),'1回払えば、ずっと使えます。'+(t.aiActive?'月払いは止まります。':''),'AIを64,800円で使う',()=>act('pay','aiLump')));
  return list;
}
function history(t){
  if(!t.pays.length)return null;
  const u=usage(),now=Date.now();
  const ul=h('ul',{class:'hist'});
  t.pays.slice().sort((a,b)=>b.at-a.at).slice(0,30).forEach(p=>{
    const can=refundable(plan,u,p.id,now);
    ul.append(h('li',{},h('span',{text:jday(p.at)+'　'+ITEM[p.item].name+'　'+yen(p.yen)}),
      can?h('button',{class:'btn',type:'button',text:'この支払いを取り消す',disabled:busy,onclick:()=>act('refund',p.id)}):null));
  });
  return h('div',{},h('h3',{text:'払った記録'}),ul,h('p',{class:'swap',text:'払った日から8日のうちで、払った分をまだ使っていない支払いは、取り消せます。'}));
}
function sheet(title,small){
  const o=over();o.textContent='';
  const ps=h('div',{class:'ps'+(small?' small':''),role:'dialog','aria-modal':'true','aria-label':title});
  ps.append(h('div',{class:'ph'},h('h2',{text:title}),h('button',{class:'px',type:'button','aria-label':'閉じる',text:'×　閉じる',onclick:close})));
  o.append(ps);o.hidden=false;return ps;
}
function testNote(){return PAY().mode==='test'?h('p',{class:'ptest',text:'試しの版です。いまは、お金は払われません。ボタンを押すと、払ったことにして試せます。'}):null;}
function open(focus){
  if(!loaded)return;pending=null;
  const t=tally(plan),r=remaining(plan,usage());
  const ps=sheet('料金と残りの量');
  const pin=h('div',{class:'pin'});ps.append(pin);
  pin.append(...[testNote(),meter(r),
    r.paid?h('p',{class:'swap',text:'動画1分のかわりに、写真15枚を入れられます。残りの量に、期限はありません。支払いをやめても、入れた物と残りの量は消えません。'}):null,
    stateLine(t),
    cardLine(),
    honninNote(t),
    h('h3',{text:t.paid?'入れられる量を増やす':'お金を払うと、動画も入れられます'}),h('div',{class:'offers'},storageOffers(t,focus)),
    h('h3',{id:'plan-ai',text:'AIと一緒に自分史を作る機能'}),h('div',{class:'offers'},aiOffers(t)),
    history(t),
    h('p',{class:'swap'},h('a',{class:'more',href:'plan/',target:'_blank',rel:'noopener',text:'料金のくわしい説明（新しいタブで開きます）'})),
    h('p',{class:'st',role:'status',id:'plan-st'})].filter(Boolean));
  /* めったに使わないボタンは、いちばん下に、離して置く */
  const far=h('div',{class:'far'});
  if(t.active)far.append(h('button',{class:'btn',type:'button',text:'月払いをやめる',disabled:busy,onclick:()=>act('stop','monthly')}));
  if(t.aiActive)far.append(h('button',{class:'btn',type:'button',text:'AIの月払いをやめる',disabled:busy,onclick:()=>act('stop','ai')}));
  if(PAY().mode==='test'&&(t.active||t.aiActive))far.append(h('button',{class:'btn',type:'button',text:'次の月の支払いが済んだことにする（試験用）',disabled:busy,onclick:()=>act('month')}));
  if(far.childNodes.length){far.prepend(h('p',{text:'月払いをやめても、入れた物と残りの量は消えません。'}));pin.append(far);}
}
/* 本物の支払いの時に、登録したカードを出す。カードを変えるボタンも置く */
function cardLine(){
  const pay=PAY();if(pay.mode!=='payjp'||!pay.card)return null;
  const c=pay.card();if(!c)return null;
  return h('p',{class:'swap'},h('span',{text:'登録したカード：'+(c.brand||'カード')+'（下4けた '+c.last4+'）　'}),
    h('button',{class:'btn',type:'button',text:'カードを変える',disabled:busy,onclick:()=>act('card')}));
}
/* お金を払った人で、本人確認がまだの人への知らせ（本人確認が済むと、入れた物が30日後に100年保管に移る） */
function honninNote(t){
  if(!t.paid||window.__flVerified!==false)return null;
  return h('div',{class:'offer'},h('div',{class:'ot'},h('b',{text:'お支払いから30日のうちに、本人確認をしてください'}),
    h('span',{text:'マイナンバーカードで本人確認をすると、入れた写真と動画とメッセージが、入れた日から30日後に100年保管に移ります。'})),
    h('a',{class:'btn',href:'honnin/?purpose=pay&back=../',text:'本人確認をする'}));
}
/* 入れられない時の案内 */
const WHY={
  'free-photo':c=>'無料で入れられる写真は、1枚までです。写真を'+c.need+'枚入れるには、お金を払って、入れられる量を増やしてください。',
  'free-video':()=>'動画は、お金を払った人が入れられます。月380円で、毎月、動画5分と写真10枚を入れられます。',
  'free-letter-count':()=>'無料で残せるメッセージは、1通までです。お金を払った人は、メッセージを何通でも残せます。',
  'free-letter-chars':c=>'無料で残せるメッセージは、1,000文字までです。いまのメッセージは、'+num(c.chars)+'文字です。短くするか、お金を払ってください。お金を払った人は、長いメッセージも残せます。',
  'short-photo':c=>'写真を'+c.need+'枚入れようとしています。'+restText(c.rem)+'写真を15枚足すか、動画を1分足すと、入れられます。',
  'short-video':c=>vtime(c.need)+'の動画を入れようとしています。'+restText(c.rem)+'動画を足すと、入れられます。'
};
function upsell(c,retry){
  const t=tally(plan);
  const ps=sheet(t.paid?'残りの量が足りません':'お金を払うと、入れられます',true);
  const pin=h('div',{class:'pin'});ps.append(pin);
  pending={retry:retry,kind:c.why};
  pin.append(...[testNote(),h('p',{class:'why',text:WHY[c.why](c)}),
    h('div',{class:'offers'},storageOffers(t,c.why==='short-video'?'video':c.why==='short-photo'?'photo':'')),
    h('p',{class:'st',role:'status',id:'plan-st'}),
    h('p',{class:'swap'},h('a',{class:'more',href:'plan/',target:'_blank',rel:'noopener',text:'料金のくわしい説明（新しいタブで開きます）'}))].filter(Boolean));
}
async function write(job){
  const next=job.write(plan||{});
  if(PAY().mode==='test'){await db.doc('meta/plan').set(next);}
  plan=next;
}
function status(t,bad){const s=$('#plan-st');if(s){s.textContent=t||'';s.className='st'+(bad?' bad':'');}}
function showUndo(text,old){
  if(undo){clearTimeout(undo.timer);undo.box.remove();undo=null;}
  const box=h('div',{id:'plan-undo',role:'status'});
  const u={box:box,timer:0};
  box.append(h('span',{text:text}),h('button',{class:'btn',type:'button',text:'取り消す',onclick:async()=>{clearTimeout(u.timer);box.remove();if(undo===u)undo=null;
    try{await write(await PAY().restore(old));refreshAll(true);}catch(e){refreshAll(true);status('取り消せませんでした。「料金と残りの量」の「払った記録」から、取り消してください。',true);}}}));
  document.body.append(box);
  u.timer=setTimeout(()=>{box.remove();if(undo===u)undo=null;},P.undoMs);
  undo=u;
}
const DONE={
  pay:i=>({monthly:'月380円を払いました。動画5分と写真10枚を、残りの量に足しました。',lump:'一括で払いました。動画1,200分と写真2,400枚を、残りの量に足しました。',
    addVideo:'100円を払いました。動画1分を、残りの量に足しました。',addPhoto:'100円を払いました。写真15枚を、残りの量に足しました。',
    aiMonthly:'月300円を払いました。AIと一緒に自分史を作る機能を、使えます。',aiLump:'一括で払いました。AIと一緒に自分史を作る機能を、ずっと使えます。'})[i],
  refund:()=>'支払いを取り消しました。払ったお金は、カードの会社を通して返します。',
  card:()=>'カードを変えました。次の支払いから、新しいカードで払います。',
  stop:k=>k==='ai'?'AIの月払いをやめました。作った自分史は、消えません。':'月払いをやめました。入れた物と、残りの量は、そのまま残っています。',
  month:()=>'次の月の支払いが済んだことにしました（試験用）。'
};
async function act(kind,arg){
  if(busy||!db)return;
  const old=JSON.parse(JSON.stringify(plan||{}));
  const wasPending=pending;
  busy=true;status('手続きをしています…');
  try{
    if(kind==='pay')await write(await PAY().pay(arg));
    else if(kind==='refund')await write(await PAY().refund(arg));
    else if(kind==='stop')await write(await PAY().stop(arg));
    else if(kind==='card')await write(await PAY().changeCard());
    else if(kind==='month'){const t=tally(plan);if(t.active)await write(await PAY().pay('monthly'));if(tally(plan).aiActive)await write(await PAY().pay('aiMonthly'));}
  }catch(e){busy=false;
    /* カードを入れる画面を閉じた時は、何もしなかったことにする */
    if(e&&e.code==='cancelled'){status('');return;}
    /* 本物の支払いの時は、サーバーが、何が起きたかと、次に何をすればよいかを返す */
    const real=PAY().mode==='payjp'&&e&&e.message&&/[ぁ-ん]/.test(e.message);
    status(real?e.message:'手続きができませんでした。もう一度、ボタンを押してください。（'+((e&&e.code)||'原因不明')+'）',true);return;}
  busy=false;
  const msg=DONE[kind](arg);
  /* 本物の支払いの取り消し（返金）と、カードを変えた時は、元にもどせないので「取り消す」を出さない */
  if(PAY().mode==='payjp'&&(kind==='refund'||kind==='card'))status(msg);else showUndo(msg,old);
  /* 案内の画面から払って、足りるようになった時は、止めていた保存を、そのまま続ける */
  if(wasPending&&wasPending.retry){const r=wasPending.retry;close();refreshAll(false);try{r();}catch(e){}return;}
  refreshAll(true,msg);
}
function refreshAll(reopen,msg){
  bar();letterCount();
  const o=$('#plan-over');
  if(reopen&&o&&!o.hidden&&!pending){open();if(msg)status(msg);}
  else if(o&&!o.hidden&&pending){/* 案内の画面のまま */}
  if(window.__flRender)try{window.__flRender();}catch(e){}
}

/* ---------- index.html から呼ぶ部分 ---------- */
window.__flPlan={
  attach(o){
    db=o.db;style();
    let first=true;
    db.doc('meta/plan').onSnapshot(s=>{plan=s.exists?s.data():{};loaded=true;bar();letterCount();
      if(first){first=false;const hs=location.hash;if(hs==='#plan'||hs==='#plan-ai'){open();if(hs==='#plan-ai'){const a=$('#plan-ai');if(a)a.scrollIntoView({block:'start'});}window.history.replaceState(null,'',location.pathname+location.search);}}},()=>{plan={};loaded=true;bar();letterCount();});
    const ta=$('#l-text');if(ta)ta.addEventListener('input',letterCount);
  },
  refresh(){bar();letterCount();},
  allow(kind,amount,retry){
    if(!loaded)return true;
    const u=usage();if(u.skip)return true;
    const c=check(plan,u,kind,amount);
    if(c.ok)return true;
    upsell(c,retry);return false;
  },
  hasAI(){return loaded&&hasAI(tally(plan));},
  open(focus){open(focus);},
  state(){return {plan:plan,tally:tally(plan),remaining:remaining(plan,usage())};},
  calc:{P:P,tally:tally,credits:credits,remaining:remaining,check:check,lumpPrice:lumpPrice,aiLumpPrice:aiLumpPrice,refundable:refundable,addPay:addPay,normalize:normalize,restText:restText,vtime:vtime}
};
})();
