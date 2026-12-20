/* 親戚の家系図とつながる機能。docs/index.html の「親戚とつながる」のタブと、
   「子孫へのメッセージ」のタブの「見つけてくれた子孫や旧友へのメッセージ」の欄を作る。
   データの置き場所と、読み書きできる人の決まりは、firestore.rules の「親戚の家系図とつながる機能」に書いてある。 */
import {doc,collection,setDoc,deleteDoc,getDoc,getDocs,onSnapshot,query,where,limit} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import {ref,uploadBytes,getDownloadURL,deleteObject} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js";

const A=window.__flApp;
const {el,clone,norm}=A;
const $=(s,r)=>(r||document).querySelector(s);
const UNDO_MS=15000;
const VIDEO_TYPES=['video/mp4','video/quicktime','video/webm'];
const VIDEO_MAX=100*1024*1024;
const MEDIA_MAX=10;

/* ---------- 画面の部品 ---------- */
const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('connect.css',import.meta.url).href;document.head.append(css);

const tabBtn=el('button',{type:'button',role:'tab','data-tab':'kin','aria-selected':'false'},'親戚とつながる');
const about=$('.tabs button[data-tab="about"]');
$('.tabs').insertBefore(tabBtn,about);
tabBtn.addEventListener('click',()=>A.setTab('kin'));

const IMG=new URL('../img/',import.meta.url).href;
const sec=el('section',{id:'tab-kin',hidden:true});
sec.innerHTML=`
<div class="kin">
  <div class="kin-hero" aria-hidden="true">
    <svg class="kin-lines" viewBox="0 0 360 270" preserveAspectRatio="none">
      <path d="M151 60 H209 M180 60 V128 M90 128 H180 M90 128 V150"/>
      <path class="grow" d="M180 128 H270 V150"/>
    </svg>
    <div class="kh kh-g1"><img src="${IMG}sepia_man.jpg" alt=""></div>
    <div class="kh kh-g2"><img src="${IMG}sepia_woman.jpg" alt=""></div>
    <div class="kh kh-me"><img src="${IMG}you.jpg" alt=""><span>あなた</span></div>
    <div class="kh kh-cz grow"><img src="${IMG}glasses_family.jpg" alt=""><span>いとこ</span></div>
  </div>
  <h2 class="kin-h">親戚があなたを発見すると、<br>家系図が伸びていきます</h2>
  <div id="kin-st" class="kin-st" role="status" hidden></div>
  <div id="kin-undo" class="notice quiet" role="status" hidden></div>
  <div id="kin-inbox"></div>
  <div class="kin-find">
    <button class="btn main kin-big" id="kin-search" type="button">親戚の家系図をさがす</button>
    <p class="small" id="kin-find-note"></p>
  </div>
  <div id="kin-res"></div>
  <h3 class="sec">つながっている人</h3>
  <div id="kin-peers"></div>
  <h3 class="sec">旧友をさがす</h3>
  <p class="small">名前を打つと、その名前で登録している会員がいるかが分かります。相手が認めると、つながります。</p>
  <div class="kin-row">
    <div class="field"><label for="kin-q">旧友の名前</label><input type="text" id="kin-q" placeholder="例：佐藤 一郎" autocomplete="off"></div>
    <div class="field kin-by"><label for="kin-qby">生まれた年（わかれば）</label><input type="number" id="kin-qby" placeholder="例：1972" inputmode="numeric"></div>
  </div>
  <button class="btn" id="kin-qgo" type="button">この名前でさがす</button>
  <div id="kin-qres"></div>
  <h3 class="sec">見つけてもらう設定</h3>
  <p class="small" id="kin-pub-note"></p>
  <div class="btns" id="kin-pub-btns"></div>
</div>`;
$('#tab-about').before(sec);

/* 「子孫へのメッセージ」のタブの上に、見つけてくれた人へのメッセージの欄を足す */
const fnd=el('div',{id:'fnd',class:'fnd'});
fnd.innerHTML=`
  <h2>見つけてくれた子孫や旧友へのメッセージ</h2>
  <p class="small">あなたの家系図とつながった親戚と、あなたを見つけてつながった旧友が読めます。動画でも、写真でも残せます。</p>
  <div id="fnd-got"></div>
  <div class="field"><label for="fnd-to">だれが読めますか</label>
    <select id="fnd-to"><option value="all">つながった親戚と旧友の両方</option><option value="family">つながった親戚だけ</option><option value="friend">つながった旧友だけ</option></select></div>
  <div class="field"><label for="fnd-text">メッセージ</label><textarea id="fnd-text" placeholder="例：この家系図を見つけてくれて、ありがとう。わたしが生まれた家は、豊橋の駅の近くにありました。"></textarea></div>
  <div class="field"><span class="flabel">写真と動画（あわせて10個まで。動画は1つ100MBまで）</span>
    <div class="jpbtns">
      <button class="btn ic" id="fnd-cam-b" type="button" hidden><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="14" height="12" rx="2"/><path d="M16 10l6-3v10l-6-3z"/><circle cx="9" cy="12" r="2" fill="#c2392b" stroke="none"/></svg>動画を撮る</button><input type="file" id="fnd-cam" accept="video/*" capture="user" hidden>
      <button class="btn ic" id="fnd-pick-b" type="button"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 8"/></svg>写真や動画を選ぶ</button><input type="file" id="fnd-pick" accept="image/*,video/mp4,video/quicktime,video/webm" multiple hidden>
    </div>
    <div id="fnd-thumbs" class="jthumbs"></div>
  </div>
  <p class="err" id="fnd-err"></p>
  <div class="btns"><button class="btn main" id="fnd-add" type="button">このメッセージを残す</button><button class="btn" id="fnd-stop" type="button" hidden>送るのをやめる</button></div>
  <p class="small" id="fnd-st" role="status"></p>
  <div id="fnd-undo" class="notice quiet" role="status" hidden></div>
  <div id="fnd-list"></div>`;
const letterBox=$('#tab-letter .narrow');letterBox.insertBefore(fnd,letterBox.firstChild);

/* ---------- 状態 ---------- */
let fs=null,st=null,me=null,on=false;
let links={},verifiedMe=null,state={find:false,published:[],hidden:[]};
const peers={};            /* 相手の uid → {info, people, notes:{}, unsub:[]} */
let myShared={people:{},self:null},myNotes={};
let results=null,qres=null,busy=false,undo=null;
const hiddenL=new Set(),loaded={},accepting=new Set();
/* 消したつながりは、15秒のあいだ画面から隠し、そのあとで本当に消す */
const Lv=()=>Object.values(links).filter(l=>!hiddenL.has(l.id));
const tagOf=u=>'peer:'+u;
const otherOf=l=>l.from===me?l.to:l.from;
const now=()=>Date.now();

/* ---------- 名前の索引 ---------- */
async function keyOf(name){
  const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(norm(name)));
  return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('').slice(0,40);
}
function myPeople(){return Object.values(A.S.people).filter(p=>p.owner===A.viewer);}
/* 秘密の印の人と、その子どもや孫 */
function secretIds(){const g=A.buildGraph(A.viewer,false);const s=A.secretSet(g);const out=new Set();s.forEach(c=>{const n=g.nodes.get(c);(n?n.ids:[c]).forEach(i=>out.add(i));});return out;}
function selfId(){return (A.S.meta.self||{})[A.viewer]||null;}
function selfName(){const r=A.selfRec(A.viewer);return r?r.name:'';}

async function publishIndex(){
  if(!state.find)return;
  const sec=secretIds(),want={};
  for(const p of myPeople()){if(!norm(p.name)||sec.has(p.id))continue;
    const k=await keyOf(p.name);want['finders/'+k+'/owners/'+me+'_'+p.id]={uid:me,pid:p.id,by:String(p.by||''),sex:p.sex||'',self:p.id===selfId(),ts:now()};}
  const old=new Set(state.published||[]);
  const cur=JSON.stringify((state.published||[]).slice().sort()),nxt=Object.keys(want).sort();
  for(const path of Object.keys(want)){const d=want[path];
    if(old.has(path)&&publishedCache[path]===JSON.stringify(Object.assign({},d,{ts:0})))continue;
    await setDoc(doc(fs,path),d);publishedCache[path]=JSON.stringify(Object.assign({},d,{ts:0}));}
  for(const path of old){if(!want[path]){try{await deleteDoc(doc(fs,path));}catch(e){}delete publishedCache[path];}}
  if(cur!==JSON.stringify(nxt)){state.published=nxt;await saveState();}
}
const publishedCache={};
async function unpublishIndex(){
  for(const path of state.published||[]){try{await deleteDoc(doc(fs,path));}catch(e){}}
  state.published=[];state.find=false;await saveState();
}
function saveState(){return setDoc(doc(fs,'users/'+me+'/connect/state'),clone(state));}

/* ---------- 親戚の家系図をさがす ---------- */
const fitBy=(a,b)=>!(a&&b&&String(a)!==String(b));
const fitSex=(a,b)=>!(a&&b&&a!==b);
async function searchFamily(){
  if(!selfId()){showSt('先に「家系図」で、自分を登録してください。');return;}
  busy=true;renderKin();
  try{
    if(!state.find){state.find=true;await saveState();}
    await publishIndex();
    const sec=secretIds(),by={};
    for(const p of myPeople()){if(!norm(p.name)||sec.has(p.id))continue;
      const snap=await getDocs(collection(fs,'finders/'+(await keyOf(p.name))+'/owners'));
      snap.docs.forEach(d=>{const x=d.data();if(!x||x.uid===me)return;if(!fitBy(x.by,p.by)||!fitSex(x.sex,p.sex))return;
        (by[x.uid]=by[x.uid]||[]).push({a:p.id,b:x.pid,name:p.name,sure:!!(x.by&&p.by)});});}
    results=Object.keys(by).map(u=>{const usedA=new Set(),usedB=new Set(),pairs=[];
      by[u].forEach(x=>{if(usedA.has(x.a)||usedB.has(x.b))return;usedA.add(x.a);usedB.add(x.b);pairs.push(x);});
      return {uid:u,pairs:pairs};})
      .filter(r=>r.pairs.length>=2||(r.pairs.length===1&&r.pairs[0].sure))
      .sort((a,b)=>b.pairs.length-a.pairs.length);
  }catch(e){console.error(e);showSt('さがせませんでした。インターネットにつながっているかを確かめて、もう一度押してください。（'+((e&&e.code)||'原因不明')+'）');}
  busy=false;renderKin();
}

/* ---------- 旧友をさがす ---------- */
async function searchFriend(){
  const q=$('#kin-q').value.trim(),qby=$('#kin-qby').value.trim();
  if(!norm(q)){$('#kin-q').focus();return;}
  qres={busy:true,list:[]};renderKin();
  try{const snap=await getDocs(collection(fs,'finders/'+(await keyOf(q))+'/owners'));
    qres={name:q,list:snap.docs.map(d=>d.data()).filter(x=>x&&x.self&&x.uid!==me&&fitBy(x.by,qby))};}
  catch(e){console.error(e);qres={name:q,list:[],err:'さがせませんでした。もう一度押してください。（'+((e&&e.code)||'原因不明')+'）'};}
  renderKin();
}

/* ---------- 申しこみ ---------- */
function linkWith(u){return Lv().find(l=>otherOf(l)===u)||null;}
function proofOf(ids){const g=A.buildGraph(A.viewer,false);
  return ids.map(id=>{const r=A.S.people[id];if(!r)return null;return {name:r.name||'',rel:A.relLabel(g,id)||'',years:A.years(r)||'',memo:r.memo||'',photo:r.photo||''};}).filter(Boolean);}
const myIds=(l)=>(l.pairs||[]).map(p=>l.from===me?p.a:p.b).filter(i=>A.S.people[i]);
function permErr(e){return e&&e.code==='permission-denied'
  ?'申しこめませんでした。申しこむには、あなたと相手の人の両方が、マイナンバーカードでの本人確認を済ませている必要があります。'
  :'送れませんでした。もう一度押してください。（'+((e&&e.code)||'原因不明')+'）';}

/* kind：'ask'＝申しこむ、'edit'＝申しこんだ内容を直す、'approve'＝申しこみを認める */
function openProof(kind,l){
  const m=$('#modal');m.textContent='';
  const ids=myIds(l),g=A.buildGraph(A.viewer,false);
  const err=el('p',{class:'err',role:'alert'});
  const boxes=ids.map((id,i)=>{const r=A.S.people[id];
    const t=el('textarea',{id:'kp-'+i,placeholder:'例：市役所に勤めていた。子どものころ、海へ連れて行ってくれた。'});t.value=r.memo||'';
    return {id:id,t:t,f:el('div',{class:'field'},el('label',{for:'kp-'+i,text:r.name+'（あなたの家系図の「'+(A.relLabel(g,id)||'登録した人')+'」）'}),t)};});
  const msg=el('textarea',{id:'kp-msg',style:'min-height:70px'});
  msg.value=(kind==='approve'?l.msgTo:l.msgFrom)||'';
  const P=kind==='approve'?'「'+(l.fromName||'相手の人')+'」さん':'相手の人';
  const send=el('button',{class:'btn main',type:'button',text:kind==='approve'?'この内容で、親戚だと認める':kind==='edit'?'直した内容で送る':'この内容で申しこむ'});
  send.addEventListener('click',async()=>{
    if(!boxes.some(b=>b.t.value.trim())){err.textContent='少なくとも1人について、思い出を書いてください。';if(boxes[0])boxes[0].t.focus();return;}
    const ch=[];boxes.forEach(b=>{const v=b.t.value.trim();if(v!==(A.S.people[b.id].memo||''))ch.push({col:'people',id:b.id,data:Object.assign(clone(A.S.people[b.id]),{memo:v})});});
    if(ch.length)await A.commit(ch);
    const proof=proofOf(ids),text=msg.value.trim();
    let d;
    if(kind==='approve')d=Object.assign(clone(l),{status:'approved',proofTo:proof,msgTo:text,toName:selfName(),at:now()});
    else if(kind==='edit')d=Object.assign(clone(l),{proofFrom:proof,msgFrom:text,fromName:selfName(),at:now()});
    else d=Object.assign(clone(l),{proofFrom:proof,msgFrom:text,fromName:selfName(),status:'asked',ts:now(),at:now()});
    send.disabled=true;
    try{await setDoc(doc(fs,'links/'+d.id),d);links[d.id]=d;A.closeModal();results=results&&results.filter(r=>r.uid!==otherOf(d));
      showSt(kind==='approve'?P+'に、あなたの書いた思い出を見せました。'+P+'も認めると、家系図がつながります。':kind==='edit'?'直した内容を送りました。':'申しこみました。相手の人が、あなたの書いた思い出を読んで、本当に親戚かを決めます。');}
    catch(e){send.disabled=false;err.textContent=permErr(e);}
    A.render();
  });
  m.append(el('div',{class:'sheet',role:'dialog','aria-modal':'true','aria-labelledby':'kp-title'},
    el('h2',{id:'kp-title',text:'相手に見せる思い出を書く'}),
    el('p',{class:'lead',text:kind==='approve'
      ?P+'は、あなたがここに書いたことを読んで、本当にあなたかを確かめます。親戚しか知らない思い出を書いてください。'
      :'相手の人は、あなたがここに書いたことを読んで、本当に親戚かを決めます。名前だけなら、親戚でない人でも書けます。勤め先や、いっしょに行った所など、親戚しか知らない思い出を書いてください。'}),
    el('p',{class:'lead',text:'ここに書いたことは、家系図の、その人の「思い出・ひとこと」にも入ります。相手には、あなたの名前も見えます。'}),
    boxes.map(b=>b.f),
    el('div',{class:'field'},el('label',{for:'kp-msg',text:'相手へのひとこと（なくてもよい）'}),msg),
    err,el('div',{class:'btns'},send,el('button',{class:'btn',type:'button',text:'やめる',onclick:A.closeModal}))));
  m.hidden=false;if(boxes[0])boxes[0].t.focus();
}
function askFamily(r){
  const id='k'+now().toString(36)+Math.random().toString(36).slice(2,7);
  openProof('ask',{id:id,from:me,to:r.uid,users:[me,r.uid],kind:'family',pairs:r.pairs.map(p=>({a:p.a,b:p.b}))});
}
function askFriend(x){
  const m=$('#modal');m.textContent='';
  const err=el('p',{class:'err',role:'alert'});
  const t=el('textarea',{id:'kf-msg',placeholder:'例：豊橋工業で3年間、同じクラスでした。放課後、いっしょに駅前の本屋へ行きました。'});
  const send=el('button',{class:'btn main',type:'button',text:'この内容で申しこむ'});
  send.addEventListener('click',async()=>{
    const text=t.value.trim();if(!text){err.textContent='どこで知り合ったかと、思い出を書いてください。';t.focus();return;}
    const id='k'+now().toString(36)+Math.random().toString(36).slice(2,7);
    const d={id:id,from:me,to:x.uid,users:[me,x.uid],kind:'friend',pairs:[{a:selfId(),b:x.pid}],status:'asked',msgFrom:text,proofFrom:[],fromName:selfName(),ts:now(),at:now()};
    send.disabled=true;
    try{await setDoc(doc(fs,'links/'+id),d);links[id]=d;A.closeModal();qres=null;showSt('旧友として申しこみました。相手の人が認めると、つながります。');A.render();}
    catch(e){send.disabled=false;err.textContent=permErr(e);}
  });
  m.append(el('div',{class:'sheet',role:'dialog','aria-modal':'true','aria-labelledby':'kf-title'},
    el('h2',{id:'kf-title',text:'旧友として申しこむ'}),
    el('p',{class:'lead',text:'相手の人は、あなたの名前と、ここに書いたことを読んで、本当に知っている人かを決めます。'}),
    el('div',{class:'field'},el('label',{for:'kf-msg',text:'どこで知り合ったかと、思い出'}),t),
    err,el('div',{class:'btns'},send,el('button',{class:'btn',type:'button',text:'やめる',onclick:A.closeModal}))));
  m.hidden=false;t.focus();
}
async function setLink(l,patch,okText){
  const d=Object.assign(clone(l),patch,{at:now()});
  Object.keys(d).forEach(k=>{if(d[k]===undefined)delete d[k];});
  try{await setDoc(doc(fs,'links/'+l.id),d);links[l.id]=d;if(okText)showSt(okText);}
  catch(e){showSt('うまくいきませんでした。もう一度押してください。（'+((e&&e.code)||'原因不明')+'）');}
  A.render();
}
/* 申しこみの取消と、つながりをやめる時。15秒のあいだは「取り消す」で元にもどせる。15秒たつと、本当に消す */
const pendingDel=new Map();
function removeLink(l,text){
  hiddenL.add(l.id);A.render();
  const del=()=>{pendingDel.delete(l.id);deleteDoc(doc(fs,'links/'+l.id)).catch(e=>{hiddenL.delete(l.id);showSt('うまくいきませんでした。もう一度押してください。（'+((e&&e.code)||'原因不明')+'）');A.render();});};
  pendingDel.set(l.id,del);
  setUndo(text,()=>{pendingDel.delete(l.id);hiddenL.delete(l.id);A.render();},()=>{if(pendingDel.has(l.id))del();});
}
/* 15秒たつ前に画面を閉じた時も、消す */
window.addEventListener('pagehide',()=>{[...pendingDel.values()].forEach(f=>f());});
function setUndo(text,fn,after,where){
  if(undo){clearTimeout(undo.t);const a=undo.after;undo=null;if(a)a();}
  const u={text:text,fn:fn,after:after,where:where||'#kin-undo'};
  u.t=setTimeout(()=>{if(undo===u){undo=null;renderUndo();}if(u.after)u.after();},UNDO_MS);
  undo=u;renderUndo();
}
function renderUndo(){
  ['#kin-undo','#fnd-undo'].forEach(s=>{const b=$(s);if(!b)return;b.textContent='';b.hidden=true;});
  if(!undo)return;
  const box=$(undo.where);if(!box)return;box.hidden=false;
  box.append(el('span',{text:undo.text}),' ',el('button',{class:'btn small',type:'button',text:'取り消す',onclick:()=>{const u=undo;clearTimeout(u.t);undo=null;renderUndo();u.fn();}}));
}
let stT=null;
function showSt(t){const b=$('#kin-st');if(!b)return;b.textContent=t||'';b.hidden=!t;clearTimeout(stT);if(t)stT=setTimeout(()=>{b.hidden=true;},12000);}

/* ---------- つながった相手の家系図を、自分の家系図に重ねる ---------- */
function famPeers(){return Lv().filter(l=>l.kind==='family'&&l.status==='accepted').map(otherOf);}
function grants(){/* 自分の写しを見せる相手。つながった相手と、自分が認めた相手 */
  const g={};Lv().forEach(l=>{if(l.status==='accepted'||(l.status==='approved'&&l.to===me))g[otherOf(l)]={kind:l.kind,link:l.id};});return g;}
window.__flBeforeRender=function(){
  const S=A.S;
  Object.keys(S.people).forEach(k=>{if(k.startsWith('x~'))delete S.people[k];});
  Object.keys(S.links).forEach(k=>{if(k.startsWith('x~'))delete S.links[k];});
  S.peers={};
  Lv().forEach(l=>{
    if(l.kind!=='family'||l.status!=='accepted')return;
    const u=otherOf(l),P=peers[u];if(!P||!P.info)return;
    const t=tagOf(u),mp=id=>'x~'+u+'~'+id;
    Object.values(P.people).forEach(r=>{
      const d=Object.assign({},r,{id:mp(r.id),owner:t,parents:(r.parents||[]).map(mp),spouses:(r.spouses||[]).map(mp),sp:{}});
      Object.keys(r.sp||{}).forEach(k=>d.sp[mp(k)]=r.sp[k]);
      S.people[d.id]=d;});
    S.peers[t]={self:P.info.self?mp(P.info.self):null,name:P.info.name||''};
    S.links['x~'+l.id]={id:'x~'+l.id,from:A.viewer,to:t,status:'accepted',
      pairs:(l.pairs||[]).map(p=>{const mine=l.from===me?p.a:p.b,their=l.from===me?p.b:p.a;return {a:mine,b:mp(their)};})};
  });
};
function watchPeer(u){
  if(peers[u])return;
  const P=peers[u]={info:null,people:{},notes:{},unsub:[]};
  const kindNow=()=>{const l=linkWith(u);return l?l.kind:null;};
  const quiet=()=>{};
  P.unsub.push(onSnapshot(doc(fs,'shared/'+u),s=>{P.info=s.exists()?s.data():null;A.render();},quiet));
  if(kindNow()==='family')P.unsub.push(onSnapshot(collection(fs,'shared/'+u+'/people'),s=>{const o={};s.docs.forEach(d=>{const v=d.data();v.id=d.id;o[d.id]=v;});P.people=o;A.render();},quiet));
  const col=kindNow()==='family'?'forFamily':'forFriends';
  P.unsub.push(onSnapshot(collection(fs,'shared/'+u+'/'+col),s=>{const o={};s.docs.forEach(d=>{const v=d.data();v.id=d.id;o[d.id]=v;});P.notes=o;A.render();},quiet));
}
function unwatchPeer(u){const P=peers[u];if(!P)return;P.unsub.forEach(f=>{try{f();}catch(e){}});delete peers[u];}
function syncPeers(){
  const want=new Set(Lv().filter(l=>l.status==='accepted').map(otherOf));
  want.forEach(u=>{const P=peers[u];if(P&&P.kind!==linkWith(u).kind){unwatchPeer(u);}if(!peers[u]){watchPeer(u);peers[u].kind=linkWith(u).kind;}});
  Object.keys(peers).forEach(u=>{if(!want.has(u))unwatchPeer(u);});
}

/* ---------- 自分の写しを、つながった相手に見せる ---------- */
let sharedPeers={},syncT=null,syncing=false;
function scheduleShare(){clearTimeout(syncT);syncT=setTimeout(shareMine,400);}
async function shareMine(){
  if(syncing){scheduleShare();return;}
  /* 保存先から全部を読みこむまでは、何も書かない（読みこむ前に書くと、見せている物を消してしまう） */
  if(!(loaded.links&&loaded.peers&&loaded.people&&loaded.self&&loaded.state)||!selfId())return;
  syncing=true;
  try{
    const g=grants();
    for(const u of Object.keys(g)){const cur=sharedPeers[u];if(!cur||cur.kind!==g[u].kind||cur.link!==g[u].link){await setDoc(doc(fs,'shared/'+me+'/peers/'+u),{kind:g[u].kind,link:g[u].link,ts:now()});sharedPeers[u]=g[u];}}
    for(const u of Object.keys(sharedPeers)){if(!g[u]){try{await deleteDoc(doc(fs,'shared/'+me+'/peers/'+u));}catch(e){}delete sharedPeers[u];}}
    const anyFam=Object.values(g).some(x=>x.kind==='family'),any=Object.keys(g).length>0;
    if(any){const info={self:selfId()||'',name:selfName(),ts:0};
      if(!myShared.self||myShared.self.self!==info.self||myShared.self.name!==info.name){await setDoc(doc(fs,'shared/'+me),info);myShared.self=info;}}
    const sec=secretIds(),want={};
    if(anyFam)myPeople().forEach(p=>{if(sec.has(p.id))return;
      const ok=i=>A.S.people[i]&&A.S.people[i].owner===A.viewer&&!sec.has(i);
      const sp={};Object.keys(p.sp||{}).forEach(k=>{if(ok(k))sp[k]=p.sp[k];});
      want[p.id]={name:p.name||'',kana:p.kana||'',sex:p.sex||'',by:p.by||'',dead:!!p.dead,dy:p.dy||'',place:p.place||'',memo:p.memo||'',photo:p.photo||'',
        parents:(p.parents||[]).filter(ok),spouses:(p.spouses||[]).filter(ok),sp:sp,px:!!p.px};});
    for(const id of Object.keys(want)){const j=JSON.stringify(want[id]);if(myShared.people[id]!==j){await setDoc(doc(fs,'shared/'+me+'/people/'+id),want[id]);myShared.people[id]=j;}}
    for(const id of Object.keys(myShared.people)){if(!want[id]){try{await deleteDoc(doc(fs,'shared/'+me+'/people/'+id));}catch(e){}delete myShared.people[id];}}
    if(state.find)await publishIndex();
  }catch(e){console.error(e);}
  syncing=false;
}

/* ---------- 「親戚とつながる」のタブを描く ---------- */
function peerName(l){return l.from===me?(l.toName||''):(l.fromName||'');}
function proofList(list){
  return el('ul',{class:'proof'},(list||[]).map(r=>el('li',{},
    r.photo?el('div',{class:'av'},el('img',{alt:'',src:r.photo})):el('div',{class:'av',text:(r.name||'？').charAt(0)}),
    el('div',{class:'tx'},el('div',{class:'nm',text:r.name}),
      el('div',{class:'rel',text:'相手の家系図では「'+(r.rel||'登録した人')+'」'+(r.years?'　'+r.years:'')}),
      el('p',{class:'memo'+(r.memo?'':' none'),text:r.memo||'（思い出は、書いてありません）'})))));
}
const quote=(who,t)=>t?el('div',{class:'msg'},el('div',{class:'who',text:who+'からの、ひとこと'}),el('p',{text:t})):null;
function card(cls,...c){return el('div',{class:'notice'+(cls?' '+cls:'')},...c);}
function btn(t,f,cls,dis){return el('button',{class:'btn'+(cls?' '+cls:''),type:'button',text:t,onclick:f,disabled:!!dis});}
const NEED_ID='申しこむには、マイナンバーカードでの本人確認が要ります。';
/* 本人確認がまだの人に、本人確認の画面への入口を出す。済んだら、この画面に戻る */
const needIdLink=()=>verifiedMe===false?el('a',{class:'btn',href:'honnin/?purpose=find&back=../',text:'マイナンバーカードで本人確認をする'}):null;

function renderInbox(){
  const box=$('#kin-inbox');box.textContent='';
  const ls=Lv().filter(l=>l.status!=='accepted').sort((a,b)=>(b.at||b.ts||0)-(a.at||a.ts||0));
  ls.forEach(l=>{
    const mine=l.from===me,P='「'+(peerName(l)||'相手の人')+'」さん',fam=l.kind==='family';
    if(l.status==='asked'&&!mine){
      box.append(card('kin-in',
        el('h2',{text:P+'から、'+(fam?'親戚':'旧友')+'としてつながる申しこみが届きました'}),
        fam?el('p',{text:'下は、あなたの家系図にもいる人について、'+P+'が書いたことです。親戚しか知らないことが書いてあるかを読んで、本当に親戚かを決めてください。'}):el('p',{text:P+'は、あなたを旧友だと言っています。'}),
        quote(P,l.msgFrom),fam?proofList(l.proofFrom):null,
        el('div',{class:'btns kin-split'},
          fam?btn('間違いない。親戚です',()=>openProof('approve',l),'main'):btn('知っている人です。つながる',()=>setLink(l,{status:'approved',toName:selfName(),msgTo:'',proofTo:[]},P+'と、旧友としてつながりました。'),'main'),
          btn('知らない人です',()=>setLink(l,{status:'rejected',rejectedBy:me},'「知らない人です」と答えました。'),'kin-far'))));
    }else if(l.status==='asked'){
      box.append(card('kin-wait',el('h2',{text:fam?'親戚としてつながる申しこみを送りました':'旧友としてつながる申しこみを送りました'}),
        el('p',{text:'相手の人が、あなたの書いたことを読んで決めます。決まると、ここに出ます。'}),
        el('div',{class:'btns kin-split'},fam?btn('書いた思い出を直す',()=>openProof('edit',l)):null,btn('申しこみを取り消す',()=>removeLink(l,'申しこみを取り消しました。'),'kin-far'))));
    }else if(l.status==='approved'&&mine&&fam){
      box.append(card('kin-in',el('h2',{text:P+'が、あなたを親戚だと認めました'}),
        el('p',{text:'下は、あなたの家系図にもいる人について、'+P+'が書いたことです。読んで、本当に'+P+'かを確かめてください。'}),
        quote(P,l.msgTo),proofList(l.proofTo),
        el('div',{class:'btns kin-split'},
          btn('間違いない。家系図をつなげる',()=>setLink(l,{status:'accepted'},P+'の家系図と、つながりました。「家系図」のタブで、点線のわくの人が、'+P+'が登録した人です。'),'main'),
          btn('ちがう人です',()=>setLink(l,{status:'rejected',rejectedBy:me},'「ちがう人です」と答えました。'),'kin-far'))));
    }else if(l.status==='approved'){
      box.append(card('kin-wait',el('h2',{text:P+'に、あなたの書いた思い出を見せました'}),el('p',{text:P+'も認めると、2人の家系図がつながります。'})));
    }else if(l.status==='rejected'){
      if(l.rejectedBy===me){
        const back=l.to===me?'asked':'approved';
        box.append(card('quiet',el('span',{text:P+'とは、つながらないと答えました。'}),' ',
          btn('答えを取り消す',()=>setLink(l,{status:back,rejectedBy:null}),'small'),' ',btn('この知らせを消す',()=>{delete links[l.id];deleteDoc(doc(fs,'links/'+l.id)).catch(()=>{});A.render();},'small')));
      }else box.append(card('quiet',el('span',{text:mine?'相手の人は、つながらないと答えました。':P+'は、つながるのをやめました。'}),' ',
          btn('この知らせを消す',()=>{delete links[l.id];deleteDoc(doc(fs,'links/'+l.id)).catch(()=>{});A.render();},'small')));
    }
  });
}
function renderPeers(){
  const box=$('#kin-peers');box.textContent='';
  const ls=Lv().filter(l=>l.status==='accepted');
  if(!ls.length){box.append(el('p',{class:'small',text:'まだ、つながっている人はいません。上の「親戚の家系図をさがす」を押すと、あなたの家系図と同じ人がいる家系図をさがします。'}));}
  ls.forEach(l=>{const u=otherOf(l),P=peers[u],fam=l.kind==='family';
    const nm=(P&&P.info&&P.info.name)||peerName(l)||'相手の人';
    const n=P?Object.keys(P.people).length:0,notes=P?Object.keys(P.notes).length:0;
    box.append(el('div',{class:'kin-peer'},
      el('div',{class:'kp-tx'},el('b',{text:nm+'さん'}),el('span',{class:'kp-kind'+(fam?' fam':''),text:fam?'親戚':'旧友'}),
        el('p',{class:'small'},fam?el('span',{class:'nw',text:'家系図の人　'+n+'人'}):null,fam?' ':null,el('span',{class:'nw',text:'見つけてくれた人へのメッセージ　'+notes+'件'}))),
      el('div',{class:'btns kin-split'},
        fam&&P&&P.info&&P.info.self?btn('家系図で見る',()=>A.select('x~'+u+'~'+P.info.self),'main'):null,
        notes?btn('メッセージを読む',()=>{A.setTab('letter');setTimeout(()=>{const t=$('#fnd-got');if(t)t.scrollIntoView({block:'start'});},50);}):null,
        btn('つながりをやめる',()=>removeLink(l,nm+'さんと、つながるのをやめました。'),'danger kin-far'))));
  });
}
function renderKin(){
  if(!on)return;
  renderInbox();renderPeers();
  const s=$('#kin-search');s.disabled=busy;s.textContent=busy?'さがしています…':'親戚の家系図をさがす';
  const res=$('#kin-res');res.textContent='';
  if(results){
    const vis=results.filter(r=>!(state.hidden||[]).includes(r.uid)&&!linkWith(r.uid));
    if(!vis.length)res.append(el('p',{class:'small',text:'いまは、あなたの家系図と同じ人がいる家系図は、見つかりませんでした。あなたの家系図は、さがすための索引に入れました。親戚がさがした時に、あなたの家系図が見つかります。'}));
    vis.forEach(r=>res.append(card('kin-hit',
      el('h2',{text:'あなたの家系図と同じ名前の人が'+r.pairs.length+'人いる家系図が、見つかりました'}),
      el('ul',{class:'kin-names'},r.pairs.map(p=>el('li',{text:p.name}))),
      el('p',{class:'small',text:'だれの家系図かは、相手が認めるまで見えません。'+(verifiedMe===false?NEED_ID:'')}),
      needIdLink(),
      el('div',{class:'btns kin-split'},
        btn('親戚として申しこむ',()=>askFamily(r),'main',verifiedMe===false),
        btn('この家系図は、ちがう',async()=>{state.hidden=(state.hidden||[]).concat([r.uid]);A.render();await saveState();
          setUndo('「この家系図は、ちがう」と答えました。',async()=>{state.hidden=state.hidden.filter(x=>x!==r.uid);await saveState();A.render();});})))));
  }
  const q=$('#kin-qres');q.textContent='';
  if(qres){
    if(qres.busy)q.append(el('p',{class:'small',text:'さがしています…'}));
    else if(qres.err)q.append(el('p',{class:'err',text:qres.err}));
    else if(!qres.list.length)q.append(el('p',{class:'small',text:'「'+qres.name+'」という名前で登録している会員は、いまは、いません。'}));
    else qres.list.forEach(x=>{const l=linkWith(x.uid);
      q.append(el('div',{class:'kin-peer'},el('div',{class:'kp-tx'},el('b',{text:'「'+qres.name+'」さん'+(x.by?'（'+x.by+'年生まれ）':'')}),el('p',{class:'small',text:'この名前で登録している会員がいます。'+(verifiedMe===false?NEED_ID:'')}),needIdLink()),
        el('div',{class:'btns'},l?el('span',{class:'small',text:l.status==='accepted'?'もう、つながっています。':'申しこみが、もうあります。上の知らせを見てください。'}):btn('旧友として申しこむ',()=>askFriend(x),'main',verifiedMe===false))));});
  }
  const pn=$('#kin-pub-note'),pb=$('#kin-pub-btns');pb.textContent='';
  if(state.find){pn.textContent='あなたの家系図の人の名前と生まれた年を、さがすための索引に入れています。親戚や旧友がさがすと、あなたの家系図が見つかります。だれの家系図かは、あなたが認めるまで相手には見えません。秘密の印の人は、索引に入れていません。';
    pb.append(btn('見つけてもらうのをやめる',async()=>{await unpublishIndex();showSt('索引から、あなたの家系図の人を消しました。親戚や旧友がさがしても、あなたの家系図は見つかりません。');A.render();}));}
  else{pn.textContent='いまは、親戚や旧友がさがしても、あなたの家系図は見つかりません。「親戚の家系図をさがす」を押すと、あなたの家系図の人の名前と生まれた年を、さがすための索引に入れます。';}
  renderUndo();
}

/* ---------- 「家系図」のタブの知らせ ---------- */
function treeNotices(){
  const box=$('#notices');if(!box)return;
  const inn=Lv().filter(l=>(l.status==='asked'&&l.to===me)||(l.status==='approved'&&l.from===me&&l.kind==='family'));
  if(inn.length)box.append(card('',el('h2',{text:'親戚や旧友からの知らせが、'+inn.length+'件あります'}),el('div',{class:'btns'},btn('「親戚とつながる」のタブで読む',()=>A.setTab('kin'),'main'))));
  famPeers().forEach(u=>{const P=peers[u];if(!P||!P.info)return;
    box.append(el('div',{class:'notice quiet'},'「'+P.info.name+'」さんの家系図と、つながっています。点線のわくの人は、「'+P.info.name+'」さんが登録した人です。'));});
  const n=Lv().filter(l=>l.to===me&&l.status==='asked').length;
  tabBtn.textContent=n?'親戚とつながる（'+n+'）':'親戚とつながる';
}

/* ---------- 見つけてくれた人へのメッセージ ---------- */
let fPicks=[],fBusy=false,fCancel=false;
function fStatus(t){$('#fnd-st').textContent=t||'';}
function fThumbs(){
  const box=$('#fnd-thumbs');box.textContent='';
  fPicks.forEach((p,i)=>box.append(el('div',{class:'jth'},
    p.type==='video'?el('video',{src:p.url,muted:true,playsinline:true,preload:'metadata'}):el('img',{src:p.url,alt:''}),
    p.type==='video'?el('span',{class:'fnd-vtag',text:'動画'}):null,
    fBusy?null:el('button',{class:'jx',type:'button','aria-label':'この'+(p.type==='video'?'動画':'写真')+'を外す',text:'×',onclick:()=>{fPicks.splice(i,1);fThumbs();setTimeout(()=>URL.revokeObjectURL(p.url),3000);}}))));
}
async function fPick(input){
  const err=$('#fnd-err');err.textContent='';
  for(const f of [...input.files]){
    if(fPicks.length>=MEDIA_MAX){err.textContent='写真と動画は、あわせて10個までです。';break;}
    if(f.type.startsWith('video/')){
      if(!VIDEO_TYPES.includes(f.type)){err.textContent='この動画の形は使えません。MP4かMOVの動画を選んでください。';continue;}
      if(f.size>=VIDEO_MAX){err.textContent='動画が100MBより大きいので、付けられません。短く切った動画を選んでください。';continue;}
      fPicks.push({type:'video',blob:f,ctype:f.type,url:URL.createObjectURL(f)});
    }else{
      try{const b=await shrinkBig(f);fPicks.push({type:'image',blob:b,ctype:'image/jpeg',url:URL.createObjectURL(b)});}
      catch(e){err.textContent='この写真は読めませんでした。JPEGかPNGの写真を選んでください。';}
    }
  }
  input.value='';fThumbs();
}
async function shrinkBig(file){
  const bmp=await createImageBitmap(file);const s=Math.min(1,1600/Math.max(bmp.width,bmp.height));
  const c=document.createElement('canvas');c.width=Math.round(bmp.width*s);c.height=Math.round(bmp.height*s);
  c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
  return new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(new Error('blob')),'image/jpeg',0.85));
}
async function fAdd(){
  const err=$('#fnd-err');err.textContent='';fStatus('');
  const text=$('#fnd-text').value.trim(),to=$('#fnd-to').value;
  if(!text&&!fPicks.length){err.textContent='メッセージを書くか、写真や動画を付けてください。';$('#fnd-text').focus();return;}
  if(!selfId()){err.textContent='先に「家系図」で、自分を登録してください。';return;}
  const add=$('#fnd-add'),stop=$('#fnd-stop');
  fBusy=true;fCancel=false;add.disabled=true;stop.hidden=false;stop.disabled=false;fThumbs();
  const media=[];
  try{
    for(let i=0;i<fPicks.length;i++){
      if(fCancel)throw Object.assign(new Error('cancel'),{code:'cancel'});
      const p=fPicks[i];fStatus((p.type==='video'?'動画':'写真')+'を送っています（'+(i+1)+'個目／全部で'+fPicks.length+'個）…');
      const path='shared/'+me+'/media/'+now().toString(36)+Math.random().toString(36).slice(2,8)+(p.type==='video'?{'video/mp4':'.mp4','video/quicktime':'.mov','video/webm':'.webm'}[p.ctype]:'.jpg');
      const r=ref(st,path);await uploadBytes(r,p.blob,{contentType:p.ctype});media.push({type:p.type,path:path,url:await getDownloadURL(r)});
    }
  }catch(e){
    for(const m of media){try{await deleteObject(ref(st,m.path));}catch(_){}}
    fBusy=false;add.disabled=false;stop.hidden=true;fThumbs();fStatus('');
    err.textContent=e&&e.code==='cancel'?'送るのをやめました。書いたことと、写真や動画は、そのまま残っています。':'写真や動画を送れませんでした。もう一度「このメッセージを残す」を押してください。（'+((e&&e.code)||'原因不明')+'）';
    return;
  }
  const id='n'+now().toString(36)+Math.random().toString(36).slice(2,6);
  const d={id:id,text:text,media:media,to:to,ts:now()};
  try{
    if(to!=='friend')await setDoc(doc(fs,'shared/'+me+'/forFamily/'+id),d);
    if(to!=='family')await setDoc(doc(fs,'shared/'+me+'/forFriends/'+id),d);
    myNotes[id]=d;
    $('#fnd-text').value='';try{localStorage.removeItem('fl-fdraft');}catch(e){}
    const gone=fPicks;fPicks=[];fThumbs();setTimeout(()=>gone.forEach(p=>URL.revokeObjectURL(p.url)),3000);
    fStatus(media.length?'写真や動画'+media.length+'個つきで、メッセージを残しました。':'メッセージを残しました。');
  }catch(e){err.textContent='保存できませんでした。もう一度押してください。（'+((e&&e.code)||'原因不明')+'）';}
  fBusy=false;add.disabled=false;stop.hidden=true;fThumbs();renderFnd();
}
function removeNote(n){
  const keep=clone(n);delete myNotes[n.id];renderFnd();
  const del=()=>Promise.all([deleteDoc(doc(fs,'shared/'+me+'/forFamily/'+n.id)).catch(()=>{}),deleteDoc(doc(fs,'shared/'+me+'/forFriends/'+n.id)).catch(()=>{})]);
  del();
  setUndo('メッセージを消しました。',async()=>{
    if(keep.to!=='friend')await setDoc(doc(fs,'shared/'+me+'/forFamily/'+keep.id),keep);
    if(keep.to!=='family')await setDoc(doc(fs,'shared/'+me+'/forFriends/'+keep.id),keep);
    myNotes[keep.id]=keep;renderFnd();
  },async()=>{if(myNotes[keep.id])return;for(const m of keep.media||[]){try{await deleteObject(ref(st,m.path));}catch(e){}}},'#fnd-undo');
}
function mediaGrid(list){
  if(!list||!list.length)return null;
  return el('div',{class:'jgrid fnd-grid'+(list.length===1?' one':'')},list.map(m=>m.type==='video'
    ?el('video',{src:m.url,controls:true,playsinline:true,preload:'metadata'})
    :el('a',{href:m.url,target:'_blank',rel:'noopener'},el('img',{src:m.url,alt:'メッセージの写真',loading:'lazy'}))));
}
const TO={all:'つながった親戚と旧友の両方が読めます',family:'つながった親戚だけが読めます',friend:'つながった旧友だけが読めます'};
function renderFnd(){
  if(!on)return;
  const got=$('#fnd-got');got.textContent='';
  Object.keys(peers).forEach(u=>{const P=peers[u],l=linkWith(u);if(!l)return;
    const nm=(P.info&&P.info.name)||peerName(l)||'相手の人';
    Object.values(P.notes).sort((a,b)=>b.ts-a.ts).forEach(n=>got.append(el('div',{class:'notice fnd-in'},
      el('strong',{text:nm+'さんが、見つけてくれた'+(l.kind==='family'?'親戚':'旧友')+'に残したメッセージ'}),
      n.text?el('div',{class:'msg'},el('p',{text:n.text})):null,mediaGrid(n.media))));});
  const box=$('#fnd-list');box.textContent='';
  const mine=Object.values(myNotes).sort((a,b)=>b.ts-a.ts);
  if(mine.length)box.append(el('h3',{class:'fnd-h3',text:'あなたが残した、見つけてくれた人へのメッセージ　'+mine.length+'件'}));
  mine.forEach(n=>box.append(el('div',{class:'entry'},el('p',{class:'when',text:TO[n.to]||TO.all}),n.text?el('p',{text:n.text}):null,mediaGrid(n.media),
    el('div',{class:'eb'},el('span'),btn('このメッセージを消す',()=>removeNote(n),'danger')))));
  renderUndo();
}

/* ---------- 始まり ---------- */
window.__flAfterRender=(window.__flAfterRender||[]).concat([()=>{if(!on)return;treeNotices();renderKin();renderFnd();scheduleShare();syncPeers();}]);
$('#kin-search').addEventListener('click',searchFamily);
$('#kin-qgo').addEventListener('click',searchFriend);
$('#kin-q').addEventListener('keydown',e=>{if(e.key==='Enter')searchFriend();});
if(window.matchMedia&&matchMedia('(pointer:coarse)').matches)$('#fnd-cam-b').hidden=false;
$('#fnd-cam-b').addEventListener('click',()=>$('#fnd-cam').click());
$('#fnd-pick-b').addEventListener('click',()=>$('#fnd-pick').click());
$('#fnd-cam').addEventListener('change',()=>fPick($('#fnd-cam')));
$('#fnd-pick').addEventListener('change',()=>fPick($('#fnd-pick')));
$('#fnd-stop').addEventListener('click',()=>{fCancel=true;$('#fnd-stop').disabled=true;});
$('#fnd-add').addEventListener('click',fAdd);
try{const dr=localStorage.getItem('fl-fdraft');if(dr)$('#fnd-text').value=dr;}catch(e){}
$('#fnd-text').addEventListener('input',()=>{try{localStorage.setItem('fl-fdraft',$('#fnd-text').value);}catch(e){}});

(async function start(){
  try{await window.__gsBackend;}catch(e){return;}
  const F=window.__flFb;if(!F||!F.user)return;
  fs=F.fs;st=F.st;me=F.user.uid;on=true;
  const quiet=e=>console.warn(e&&e.code);
  onSnapshot(doc(fs,'verified/'+me),s=>{verifiedMe=s.exists();window.__flVerified=verifiedMe;if(window.__flPlan)window.__flPlan.refresh();A.render();},()=>{verifiedMe=false;window.__flVerified=false;A.render();});
  onSnapshot(doc(fs,'users/'+me+'/connect/state'),s=>{if(s.exists())state=Object.assign({find:false,published:[],hidden:[]},s.data());loaded.state=true;A.render();},quiet);
  onSnapshot(query(collection(fs,'links'),where('users','array-contains',me),limit(500)),s=>{
    const o={};s.docs.forEach(d=>{const v=d.data();v.id=d.id;o[d.id]=v;});links=o;loaded.links=true;
    /* 旧友は、相手が認めたら、そのままつながる */
    Lv().forEach(l=>{if(l.kind==='friend'&&l.status==='approved'&&l.from===me&&!accepting.has(l.id)){accepting.add(l.id);setLink(l,{status:'accepted'},'「'+(l.toName||'相手の人')+'」さんと、旧友としてつながりました。');}});
    A.render();},quiet);
  onSnapshot(collection(fs,'shared/'+me+'/peers'),s=>{const o={};s.docs.forEach(d=>{o[d.id]={kind:d.data().kind,link:d.data().link};});sharedPeers=o;loaded.peers=true;},quiet);
  onSnapshot(collection(fs,'shared/'+me+'/people'),s=>{const o={};s.docs.forEach(d=>{o[d.id]=JSON.stringify(d.data());});myShared.people=o;loaded.people=true;},quiet);
  onSnapshot(doc(fs,'shared/'+me),s=>{myShared.self=s.exists()?s.data():null;loaded.self=true;},quiet);
  const notes={forFamily:{},forFriends:{}};
  const mergeNotes=()=>{myNotes=Object.assign({},notes.forFriends,notes.forFamily);renderFnd();};
  ['forFamily','forFriends'].forEach(c=>onSnapshot(collection(fs,'shared/'+me+'/'+c),s=>{const o={};s.docs.forEach(d=>{const v=d.data();v.id=d.id;o[d.id]=v;});notes[c]=o;mergeNotes();},quiet));
  A.render();
})();
