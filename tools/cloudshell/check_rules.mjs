// 本物の Firebase で、会員が自分の内容と写真だけを保存・読み・消しできるかを確かめる。試しの会員を1人作り、最後に消す。メールは送らない。
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
initializeApp({ projectId: 'carryletters' });
const K='AIzaSyDsISyX8UYj6I98HXA8XHgEb5auvg-Y7KI', B='carryletters.firebasestorage.app', E='claude-test@example.com';
const auth=getAuth(); let uid;
const j=async(n,p,want)=>{const r=await p;const t=await r.text();console.log((r.status===want?'OK ':'NG ')+n+' '+r.status+(r.status===want?'':' '+t.slice(0,300)));return t;};
try{
  const u=await auth.createUser({email:E}); uid=u.uid;
  const link=await auth.generateSignInWithEmailLink(E,{url:'https://carryletters.com/',handleCodeInApp:true});
  const oob=new URL(link).searchParams.get('oobCode');
  const s=JSON.parse(await j('login',fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithEmailLink?key='+K,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:E,oobCode:oob})}),200));
  const H={Authorization:'Bearer '+s.idToken,'Content-Type':'application/json'};
  const F='https://firestore.googleapis.com/v1/projects/carryletters/databases/(default)/documents/users/';
  const body=JSON.stringify({fields:{text:{stringValue:'test'}}});
  await j('write own',fetch(F+uid+'/journal/t1',{method:'PATCH',headers:H,body}),200);
  await j('read own',fetch(F+uid+'/journal/t1',{headers:H}),200);
  await j('write other (refused)',fetch(F+'someoneelse/journal/t1',{method:'PATCH',headers:H,body}),403);
  await j('no login (refused)',fetch(F+uid+'/journal/t1'),403);
  await j('delete own',fetch(F+uid+'/journal/t1',{method:'DELETE',headers:H}),200);
  const S='https://firebasestorage.googleapis.com/v0/b/'+B+'/o', SH={Authorization:'Firebase '+s.idToken};
  const q=p=>encodeURIComponent(p);
  await j('photo put',fetch(S+'?name='+q('users/'+uid+'/photos/t.jpg'),{method:'POST',headers:{...SH,'Content-Type':'image/jpeg'},body:Buffer.from([255,216,255,217])}),200);
  await j('photo get',fetch(S+'/'+q('users/'+uid+'/photos/t.jpg')+'?alt=media',{headers:SH}),200);
  await j('photo put other (refused)',fetch(S+'?name='+q('users/x/photos/t.jpg'),{method:'POST',headers:{...SH,'Content-Type':'image/jpeg'},body:Buffer.from([255,216,255,217])}),403);
  await j('photo delete',fetch(S+'/'+q('users/'+uid+'/photos/t.jpg'),{method:'DELETE',headers:SH}),204);
  const r=await fetch('https://asia-northeast1-carryletters.cloudfunctions.net/honninStart',{method:'POST',headers:H,body:JSON.stringify({data:{}})});
  console.log('honninStart',r.status,(await r.text()).slice(0,200));
}catch(e){console.log('NG',e.message)}
finally{ if(uid){await auth.deleteUser(uid);console.log('user deleted');} }
