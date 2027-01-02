/* Keeps receipts, bills, prescriptions, patients and the signature the same in every browser that has the key, through a PRIVATE GitHub repository.
   The access key is typed in on the phone and kept only in that browser. Never put a key in this file. */
{
const $=i=>document.getElementById(i),C='anis-cloud-v1',FILE='backup.json',REPO='pv-das/ani-backup';
const cfg=()=>{try{return JSON.parse(localStorage.getItem(C))}catch{return null}},save=c=>c?localStorage.setItem(C,JSON.stringify(c)):localStorage.removeItem(C);
const patch=o=>{const c=cfg();if(c)save({...c,...o})};
const fail=(why,text)=>Object.assign(new Error(text),{why});
let again=false,timer=0,open=false,taps=[];

async function api(c,path,o={}){
  let r;try{r=await fetch('https://api.github.com/repos/'+c.repo+path,{cache:'no-store',...o,headers:{Authorization:'Bearer '+c.key,Accept:o.accept||'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}})}
  catch{throw fail('offline','No internet. New records will be backed up when the phone is online and this page is open.')}
  if(r.ok||o.pass?.includes(r.status))return r;
  if(r.status===401)throw fail('key',cfg()?'The backup key is wrong, has expired or was deleted. Tap "Turn off and remove key" below, then add a new key.':'The backup key is not right. Copy the whole key and paste it again.');
  if(r.status===403||r.status===429){if(r.headers.get('x-ratelimit-remaining')==='0'||r.status===429)throw fail('offline','The backup service is busy. The backup will be tried again later.');throw fail('key','The backup key is not allowed to save. Its owner needs to set "Contents" to "Read and write" on GitHub.')}
  if(r.status===404)throw fail('key','The backup folder was not found. Its owner needs to check that the key was made for it on GitHub.');
  throw fail('offline','The backup was not accepted (error '+r.status+'). It will be tried again later.');
}
async function checkRepo(c){const j=await(await api(c,'')).json();if(j.private!==true)throw fail('public','This backup folder is public, so nothing was sent. Patient details must only go to a private one.')}
async function remote(c){
  const l=await api(c,'/contents/',{pass:[404]});if(l.status===404)return null;
  const f=(await l.json()).find?.(x=>x.name===FILE);if(!f)return null;
  return{sha:f.sha,text:f.sha===c.sha?null:await(await api(c,'/contents/'+FILE,{accept:'application/vnd.github.raw+json'})).text()};
}
const b64=s=>{const b=new TextEncoder().encode(s);let o='';for(let i=0;i<b.length;i+=32768)o+=String.fromCharCode(...b.subarray(i,i+32768));return btoa(o)};
const same=(a,b)=>{const n=x=>x&&typeof x==='object'?Array.isArray(x)?x.map(n):Object.fromEntries(Object.keys(x).sort().map(k=>[k,n(x[k])])):x;return JSON.stringify(n(a))===JSON.stringify(n(b))};
const copy=x=>JSON.parse(JSON.stringify(x));
function parse(text){
  let x;try{x=JSON.parse(text)}catch{x=null}
  if(x?.app!=='anis-receipts'||!x.r||typeof x.r!=='object')throw fail('file','The backup file can’t be read, so it was left as it is.');
  const b=x.bills||{};return{device:x.device,app:x.app,...window.anis.fix({r:x.r,next:x.next,nu:x.nu}),bills:window.anis.fix({r:b.r||{},next:b.next,nu:b.nu}),rx:window.anis.fix({r:x.rx?.r||{},next:x.rx?.next,nu:x.rx?.nu}),pt:window.anis.fix({r:x.pt?.r||{},next:x.pt?.next,nu:x.pt?.nu}),sign:x.sign||null};
}
/* L = this browser, R = the backup. The same record: the newest change wins. Two different records with one number: both are kept, and the one not yet backed up gets a new number. */
function join(L,R,what,notes,mix){
  const r={...R.r},at={},late=[];for(const k in R.r)at[R.r[k].id]=k;
  for(const k in L.r){const l=L.r[k],rk=at[l.id];if(rk){if(mix)r[rk]=mix(l,R.r[rk]);else if((l.u||0)>(R.r[rk].u||0))r[rk]={...l,no:+rk}}else if(r[k])late.push(l);else r[k]=l}
  for(const l of late){const n=Math.max(...Object.keys(r).map(Number))+1;r[n]={...l,no:n,u:Date.now()};if(what)notes.push(`${what} ${l.no} is now ${what.toLowerCase()} ${n}, because number ${l.no} was already used in another browser. Please share its PDF again.`)}
  const a=L.nu||0,b=R.nu||0;return{r,next:a>b?L.next:b>a?R.next:Math.max(L.next||0,R.next||0)||null,nu:Math.max(a,b)};
}
/* A patient's account: every sitting and payment from both places is kept, and for each one the newest change wins. */
const both=(l,r)=>{const e={};for(const x of[...r.e,...l.e])if(!e[x.id]||(x.u||0)>(e[x.id].u||0))e[x.id]=x;return{...((l.u||0)>(r.u||0)?l:r),no:r.no,e:Object.values(e).sort((a,b)=>a.c-b.c||(a.id<b.id?-1:1))}};
const core=x=>({next:x.next||null,nu:x.nu||0,r:x.r,bills:{next:x.bills.next||null,nu:x.bills.nu||0,r:x.bills.r},rx:{next:x.rx.next||null,nu:x.rx.nu||0,r:x.rx.r},pt:{next:x.pt.next||null,nu:x.pt.nu||0,r:x.pt.r},sign:x.sign||null});
/* The first time a page opens, everything is compared, so that nothing an older copy of the page missed is left out. */
let first=true;
async function exchange(){
  const c=cfg();if(!c)return;await checkRepo(c);
  const f=await remote(first?{...c,sha:null}:c);let send=!f||c.dirty;first=false;
  if(f?.text){
    const R=parse(f.text),L=JSON.parse(window.anis.dump()),notes=[],m={...join(L,R,'Receipt',notes),bills:join(L.bills,R.bills,'Bill',notes),rx:join(L.rx,R.rx,'',notes),pt:join(L.pt,R.pt,'',notes,both),sign:(L.sign?.u||0)>=(R.sign?.u||0)?L.sign:R.sign};
    if(!same(core(m),core(L)))window.anis.apply(copy(m));
    if(notes.length)window.anis.say(notes.join(' '),1);
    send=!same(core(m),core(R));if(!send)return patch({sha:f.sha,last:Date.now(),err:null,dirty:false});
  }
  if(!send)return patch({last:Date.now(),err:null});
  const data=window.anis.dump(),now=new Date().toISOString(),body={message:'Backup '+now,content:b64(JSON.stringify({...JSON.parse(data),device:c.device,saved:now},null,1))};if(f)body.sha=f.sha;
  const p=await api(c,'/contents/'+FILE,{method:'PUT',body:JSON.stringify(body),pass:[409,422]});
  if(!p.ok)throw fail('retry','');
  patch({sha:(await p.json()).content.sha,last:Date.now(),err:null,...(window.anis.dump()===data?{dirty:false}:{})});
}
let now=null;
function sync(){
  if(!cfg()||!window.anis?.apply)return Promise.resolve();if(now){again=true;return now}
  if(cfg().dirty||!cfg().last)show('Updating…');
  return now=(async()=>{
    try{for(let i=0;;i++)try{await exchange();break}catch(e){if(e.why!=='retry'||i>3)throw e}}
    catch(e){patch({err:{why:e.why&&e.why!=='retry'?e.why:'offline',text:e.why&&e.why!=='retry'?e.message:'The backup could not be sent. It will be tried again.'}})}
    now=null;show();if(again){again=false;const c=cfg();if(c?.dirty&&!c.err)sync()}
  })();
}
function changed(){if(!cfg())return;patch({dirty:true});clearTimeout(timer);timer=setTimeout(sync,300);show()}
/* Called just before a new number is given out, so that it is not one used in another browser. */
const fresh=()=>cfg()&&navigator.onLine?Promise.race([sync(),new Promise(r=>setTimeout(r,4000))]):null;
async function connect(){
  const repo=REPO,key=$('ckey').value.trim(),m=$('cmsg');
  if(!key){m.textContent='Please paste the backup key.';return}
  $('cgo').disabled=true;m.textContent='Checking…';
  try{await checkRepo({repo,key});save({repo,key,device:crypto.randomUUID?.()||String(Math.random()),dirty:true});$('ckey').value='';await sync()}
  catch(e){show();m.textContent=e.why?e.message:'This phone could not save the connection.'}
  $('cgo').disabled=false;
}
function show(busy){
  const c=cfg(),when=t=>new Date(t).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
  $('coff').hidden=!!c;$('con').hidden=!c;
  $('cmsg').textContent=!c?'Automatic backup is off.':busy||(c.err?c.err.text:c.dirty?'Updating…':'Everything is up to date.')+(c.last?' Last backup: '+when(c.last)+'.':'');
  const bad=c?.err&&c.err.why!=='offline';
  /* Once a backup has really arrived, hide the key, the buttons and the manual backup. They come back only if the backup stops working. */
  const done=!!c?.last&&!bad;if(done){$('con').hidden=true;$('cmsg').textContent='Backup is on. '+$('cmsg').textContent}
  $('bak').parentElement.hidden=$('where').hidden=done||!(open||c);$('cbox').hidden=!(open||c);$('cwarn').hidden=!bad||!!busy;$('cwarn').querySelector('span').textContent=bad?'Backup is not working. '+c.err.text:'';
}
$('cgo').onclick=connect;$('cnow').onclick=()=>{patch({dirty:true,err:null});sync()};
$('coffb').onclick=()=>{open=true;save(null);show();$('cmsg').textContent='Backup is off and the key was removed from this phone. The records stay here and in the backup folder.'};
$('cfix').onclick=()=>{document.querySelector('details').open=true;$('cbox').scrollIntoView({block:'center'})};
/* Visitors see no backup part at all. Five quick taps on the page title open it. This only keeps it out of sight: what protects the records is the key. */
document.querySelector('h1').addEventListener('click',()=>{const t=Date.now();taps=[...taps.filter(x=>t-x<3000),t];if(taps.length<5)return;taps=[];open=true;dispatchEvent(new Event('anis-open'));show();document.querySelector('details').open=true;$('cbox').scrollIntoView({block:'center'})});
const resume=()=>{const c=cfg();if(c&&!document.hidden&&!['key','public','file'].includes(c.err?.why))sync()};
addEventListener('online',resume);document.addEventListener('visibilitychange',()=>{if(!document.hidden)resume()});addEventListener('storage',e=>{if(e.key===C)show()});setInterval(resume,60000);
window.cloudChanged=changed;window.cloudFresh=fresh;show();const wait=setInterval(()=>{if(window.anis){clearInterval(wait);resume()}},200);
}
