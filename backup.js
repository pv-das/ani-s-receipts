/* Automatic backup of receipts and bills to a PRIVATE GitHub repository.
   The access key is typed in on the phone and kept only in that browser. Never put a key in this file. */
{
const $=i=>document.getElementById(i),C='anis-cloud-v1',FILE='backup.json',REPO='pv-das/ani-backup';
const cfg=()=>{try{return JSON.parse(localStorage.getItem(C))}catch{return null}},save=c=>c?localStorage.setItem(C,JSON.stringify(c)):localStorage.removeItem(C);
const patch=o=>{const c=cfg();if(c)save({...c,...o})};
const fail=(why,text)=>Object.assign(new Error(text),{why});
let running=false,again=false,timer=0;

async function api(c,path,o={}){
  let r;try{r=await fetch('https://api.github.com/repos/'+c.repo+path,{cache:'no-store',...o,headers:{Authorization:'Bearer '+c.key,Accept:o.accept||'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}})}
  catch{throw fail('offline','No internet. The backup will be sent when the phone is online and this page is open.')}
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
function compare(text){
  let x;try{x=JSON.parse(text)}catch{x=null}if(x?.app!=='anis-receipts'||!x.r)throw fail('file','The backup file can’t be read, so it was left as it is.');
  const me=JSON.parse(window.anis.dump()),out={missing:0,clash:[],device:x.device};
  for(const[a,b,w]of[[x.r,me.r,'receipt'],[x.bills?.r||{},me.bills.r,'bill']])for(const k in a)if(!b[k])out.missing++;else if(!same(a[k],b[k]))out.clash.push(w+' '+k);
  return out;
}
/* Sends everything. Never overwrites a backup that holds records this phone does not have. */
async function push(force){
  const c=cfg();if(!c)return;await checkRepo(c);
  const r=await remote(c);
  if(r?.text&&!force){const d=compare(r.text);if(d.missing||d.clash.length&&d.device!==c.device)throw fail('restore',d.missing?`The backup has ${d.missing} record${d.missing===1?'':'s'} that this phone does not have. Tap Restore to bring them here.`:`The backup has different details for ${d.clash.slice(0,5).join(', ')}. Tap Restore to check.`)}
  const data=window.anis.dump(),body={message:'Backup '+new Date().toISOString(),content:b64(JSON.stringify({...JSON.parse(data),device:c.device,saved:new Date().toISOString()}))};if(r)body.sha=r.sha;
  const p=await api(c,'/contents/'+FILE,{method:'PUT',body:JSON.stringify(body),pass:[409,422]});
  if(!p.ok)throw fail('retry','The backup changed while it was being sent. It will be tried again.');
  patch({sha:(await p.json()).content.sha,last:Date.now(),err:null,...(window.anis.dump()===data?{dirty:false}:{})});
}
async function sync(force){
  if(!cfg()||!window.anis)return;if(running){again=true;return}
  running=true;show('Sending backup…');
  try{try{await push(force)}catch(e){if(e.why!=='retry')throw e;await push(force)}}
  catch(e){patch({err:{why:e.why||'offline',text:e.why?e.message:'The backup could not be sent. It will be tried again.'}})}
  running=false;show();if(again){again=false;const c=cfg();if(c?.dirty&&!c.err)sync()}
}
function changed(){if(!cfg())return;patch({dirty:true});clearTimeout(timer);timer=setTimeout(sync,800);show()}
async function restore(){
  const c=cfg();if(!c||running)return;running=true;show('Restoring…');let done=false;
  try{await checkRepo(c);const r=await remote({...c,sha:null});if(!r)throw fail('file','There is no backup yet.');
    const d=compare(r.text),[n,m]=await window.anis.load(r.text);done=true;
    window.anis.say(`Restored ${n} receipt${n===1?'':'s'} and ${m} bill${m===1?'':'s'}.`+(d.clash.length?` This phone’s own details were kept for ${d.clash.slice(0,5).join(', ')}${d.clash.length>5?' and others':''}. The other details stay in the backup’s history.`:''));scrollTo(0,0)}
  catch(e){patch({err:{why:e.why||'file',text:e.why?e.message:'The backup could not be restored. Nothing was changed.'}})}
  running=false;show();if(done){patch({dirty:true});await sync(true)}
}
async function connect(){
  const repo=REPO,key=$('ckey').value.trim(),m=$('cmsg');
  if(!key){m.textContent='Please paste the backup key.';return}
  if(running)return;$('cgo').disabled=true;m.textContent='Checking…';
  try{await checkRepo({repo,key});save({repo,key,device:crypto.randomUUID?.()||String(Math.random()),dirty:true});$('ckey').value='';await sync()}
  catch(e){show();m.textContent=e.why?e.message:'This phone could not save the connection.'}
  $('cgo').disabled=false;
}
function show(busy){
  const c=cfg(),when=t=>new Date(t).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
  $('coff').hidden=!!c;$('con').hidden=!c;
  $('cmsg').textContent=!c?'Automatic backup is off.':busy||(c.err?c.err.text:c.dirty?'Waiting to send…':'Everything is backed up.')+(c.last?' Last backup: '+when(c.last)+'.':'');
  const bad=c?.err&&c.err.why!=='offline';
  /* Once a backup has really arrived, hide the key, the buttons and the manual backup. They come back only if the backup stops working. */
  const done=!!c?.last&&!bad;if(done){$('con').hidden=true;$('cmsg').textContent='Backup is on. '+$('cmsg').textContent}
  $('bak').parentElement.hidden=$('where').hidden=done;$('cwarn').hidden=!bad||!!busy;$('cwarn').querySelector('span').textContent=bad?'Backup is not working. '+c.err.text:'';
}
$('cgo').onclick=connect;$('cnow').onclick=()=>{patch({dirty:true,err:null});sync()};$('cres').onclick=restore;
$('coffb').onclick=()=>{if(running)return;save(null);show();$('cmsg').textContent='Backup is off and the key was removed from this phone. The records stay here and in the backup folder.'};
$('cfix').onclick=()=>{document.querySelector('details').open=true;$('cbox').scrollIntoView({block:'center'})};
const resume=()=>{const c=cfg();if(c?.dirty&&(!c.err||c.err.why==='offline'))sync()};
addEventListener('online',resume);document.addEventListener('visibilitychange',()=>{if(!document.hidden)resume()});addEventListener('storage',e=>{if(e.key===C)show()});
window.cloudChanged=changed;show();const wait=setInterval(()=>{if(window.anis){clearInterval(wait);resume()}},200);
}
