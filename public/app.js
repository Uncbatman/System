/* Program settings and local state */
const CFG=window.DAILY_QUEST_CONFIG||{},DAYS=Math.max(1,+CFG.durationDays||90),KEY='sys90',ST={w:'Strength',m:'Mind Gym'};
const parseStart=value=>{const [y,m,d]=value.split('-').map(Number);return new Date(y,m-1,d)};
let START;
let S;try{S=JSON.parse(localStorage.getItem(KEY))}catch(e){}
S=S||{link:'',d:{},p:{}};S.startDate=S.startDate||CFG.startDate;
/* One-time migration when a saved install has a different cycle start. */
if(S.startDate!==CFG.startDate&&S.cycleMigrationChoice!=='confirmed'&&S.cycleMigrationChoice!=='declined'){
 if(confirm('Start the new cycle on 1 Dec? Your old progress is saved as a backup first.')){
  try{
   if(!saveSafetyCopy())throw new Error('Could not save the safety copy');
   const kept={link:S.link||'',lib:S.lib||{},rd:{},websites:Array.isArray(S.websites)?S.websites:[],startDate:CFG.startDate};
   S=kept;S.cycleMigrationChoice='confirmed';
  }catch(e){toast('Could not save the safety copy. The old cycle was kept.')}
 }else{
  S.cycleMigrationChoice='declined';
 }
}
START=parseStart(S.startDate);
const fix=()=>{for(const k of['c','s','n','p','d','v','lib','rd','pu'])S[k]=S[k]||{};if(!Array.isArray(S.websites))S.websites=[]};fix();
let U=null,SM='',tm,V='s',open=null,ed=null,W_SCREEN='list',W_SELECTED=null,W_FILTER=false,W_IMAGE=null,W_PREVIEW='',W_SAVING=false;
let SYS=undefined,INTRO_ACTIVE=true,INTRO_TIMER=null;
const n=new Date(),dd=d=>new Date(START.getFullYear(),START.getMonth(),START.getDate()+d-1),dow=d=>dd(d).getDay();
const currentDay=()=>Math.min(DAYS,Math.max(1,Math.floor((new Date(n.getFullYear(),n.getMonth(),n.getDate())-START)/864e5)+1));let today=currentDay(),sel=today;
const rest=d=>(CFG.restWeekdays||[6]).includes(dow(d)),wd=d=>!rest(d);
const keys=d=>rest(d)?[]:['w','m'];
const done=(d,k)=>!!(S.d[d]&&S.d[d][k]),cnt=d=>keys(d).filter(k=>done(d,k)).length,full=d=>!!S.s[d]||cnt(d)==keys(d).length;
const pT=d=>d<=14?5:d<=28?10:d<=42?15:20,mT=d=>Math.min(15+Math.floor((d-1)/10)*5,45);
const wi=d=>{let c=0;for(let i=1;i<d;i++)if(wd(i))c++;return c%2?'B':'A'};
const BOSS=['Complete a 20 minute training session with no breaks','Finish a full chapter and write 3 lessons','Book a call with a new lead','Beat your best reps in every move','Teach someone what you learned','Beat your own record in every area'];
let PQ=null;const pDay=d=>PQ&&PQ.days?PQ.days.find(x=>x.day==d):null,pCard=d=>{const p=pDay(d);return p&&p.card&&PQ&&PQ.cards?PQ.cards.find(x=>x.id==p.card):null};
function txt(d,k){const rd=Math.min(3+Math.floor((d-1)/21),5);
 if(k=='w')return wi(d)=='A'?'Workout A, '+rd+' rounds: push-ups, pull-ups, squats, hollow hold':'Workout B, '+rd+' rounds: archer push-ups, hanging rows, split squats, leg raises';
 if(k=='m')return`Mind Gym: earn ${CFG.mindReadingPagesPerDay||15} reading pages and answer ${CFG.mindAnswersPerDay||5} questions or reviews today`;
 return'Complete your Strength and Mind Gym quests'}
/* Existing progression and scoring rules */
const xp=(d,k)=>{if(!done(d,k))return 0;const v=(S.v[d]||{})[k];let x;
 if(k=='w')x=10+Math.floor((v?v.n||0:0)/4);
 else if(k=='m')x=0;
 else x=0;
 x=Math.min(x,120);return x+(S.c[d+k]?x:0)};
function stats(){
 const s={w:0,m:0},mindXp=Object.values(S.mind?.ledger||{}).reduce((n,e)=>n+(Number(e?.xp)||0),0);
 let t=mindXp;
 for(let d=1;d<=DAYS;d++){
  for(const k of'wm'){const x=xp(d,k);if(k==='w')s.w+=x;if(k==='m')s.m+=x;t+=x}
  if(d>1&&d<=today&&full(d)&&!full(d-1))t+=20;
 }
 return{s,t};
}
const lv=t=>1+Math.floor(Math.sqrt(t/40)),sl=x=>1+Math.floor(Math.sqrt(x/25)),pct=t=>{const l=lv(t),a=40*(l-1)**2,b=40*l*l;return(t-a)/(b-a)*100};
const RANKS=[['E',1],['D',4],['C',7],['B',10],['A',13],['S',16]],TITLES=[[1,'Awakened'],[7,'Consistent'],[21,'Relentless'],[45,'Disciplined'],[DAYS,'Shadow Monarch']];
const rk=L=>RANKS.filter(r=>L>=r[1]).pop()[0],esc=x=>String(x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
const fd=()=>[...Array(DAYS)].filter((_,i)=>i+1<=today&&!rest(i+1)&&full(i+1)).length;
function streak(){let s=0,d=full(today)?today:today-1;for(;d>=1&&full(d);d--)s++;return s}
const real=()=>{let c=0;for(let d=1;d<=today;d++)if(keys(d).length&&cnt(d)==keys(d).length)c++;return c};
const shields=()=>Math.floor(real()/7)-Object.keys(S.s).filter(k=>S.s[k]).length;
const bn=(m,ok)=>`<div class="pn bn${ok?' ok':''}">${m}</div>`,gh='background:none;color:var(--dm);border:1px solid var(--ln)';
const penNeed=d=>d>1&&d<=today&&!rest(d)&&!full(d);
const sm=(d,k)=>{const v=(S.v[d]||{})[k],nt=(S.n[d]||{})[k];if(!v)return'';
 return(k=='w'?v.n?(v.n+' reps'):'Done':k=='m'?'Reading + questions complete':'')+(nt?'. '+esc(nt):'')};
// Presentation only: reuse recorded task XP and the existing level curve.
function shadowLevel(day){let earned=0;
 for(let d=day;d<=today;d++)for(const k of'wm')earned+=xp(d,k);
 return lv(earned)}
const ring=d=>{const K=keys(d).length,p=K?cnt(d)/K:1,f=full(d);return`<svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="14" fill="${f?'#4fc3ff22':'none'}" stroke="#0f2742" stroke-width="3"/><circle cx="18" cy="18" r="14" fill="none" stroke="#4fc3ff" stroke-width="3" stroke-linecap="round" stroke-dasharray="${88*p} 88" transform="rotate(-90 18 18)"/></svg>`};
function toast(m,u){if(m==='[QUEST COMPLETE] Arise.')m='[QUEST COMPLETE] Daily set cleared.';const e=document.createElement('div');e.className='pn msg';e.textContent=m;if(u){e.style.animationDuration='6s';const x=document.createElement('button');x.className='b';x.style.marginLeft='10px';x.textContent='Undo';x.dataset.u=u;e.append(x)}document.body.append(e);setTimeout(()=>e.remove(),u?6000:2600)}
const beep=()=>{};
async function pushCloud(){const j=JSON.stringify(S);if(new Blob([j]).size>850*1024){SM='Sync paused: account data is near the document size limit; export a backup.';return false}await fb.set(U,{j,t:S.t});return true}
const save=()=>{S.t=Date.now();try{const prior=localStorage.getItem(KEY);if(prior)try{localStorage.setItem('sys90_autosave',prior)}catch(e){}localStorage.setItem(KEY,JSON.stringify(S))}catch(e){SM='Local storage is full; export a backup and remove unused data'}clearTimeout(tm);tm=setTimeout(async()=>{if(U&&window.fb&&navigator.onLine!==false)try{if(await pushCloud())SM='Synced '+new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}catch(e){SM='Sync failed: '+(e.code||'error')}else if(U&&navigator.onLine===false)SM='Offline; progress saved on this device and waiting to sync';if(V=='s')render()},1500)};
async function sync(){if(!U||!window.fb)return;if(navigator.onLine===false){SM='Offline; progress remains saved on this device';render();return}try{SM='Syncing';const c=await fb.get(U);if(c&&c.j&&c.t>(S.t||0)){try{localStorage.setItem('sys90_prev',localStorage.getItem(KEY)||'');saveSafetyCopy()}catch(e){}const remote=JSON.parse(c.j),local=S;S=SYS?SYS.mergeIncoming(remote,local):remote;fix();S.startDate=S.startDate||CFG.startDate;START=parseStart(S.startDate);today=currentDay();sel=today;const sitesMerged=JSON.stringify(S.websites||[])!==JSON.stringify(remote.websites||[]);if(sitesMerged)S.t=Math.max(Date.now(),Number(c.t)||0,Number(local.t)||0)+1;localStorage.setItem(KEY,JSON.stringify(S));if(sitesMerged&&await pushCloud())SM='Local Websites merged and synced to your account';else SM='Loaded from your account; previous local copy kept'}else{if(!S.t)S.t=Date.now();if(await pushCloud())SM='Saved to your account'}}catch(e){SM='Sync failed: '+(e.code||e.message)}render()}
window.onUser=async u=>{U=u;if(u)await sync();else SM='';render()};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&navigator.onLine!==false)sync()});addEventListener('online',()=>{if(U&&window.fb)sync()});
const WEBSITE_STATES=['Built','Sent','Replied','Sold'];
function websiteUrl(value){try{const u=new URL(String(value||'').trim()),host=u.hostname.toLowerCase(),labels=host.replace(/\.$/,'').split('.'),ipv4=/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)&&host.split('.').every(part=>+part<=255),domain=labels.length>=2&&labels.every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))&&labels.at(-1).length>=2;return /^https?:$/.test(u.protocol)&&(domain||ipv4)&&!u.username&&!u.password?u:null}catch{return null}}
const websiteCalendarDay=value=>{const d=new Date(value);return Number.isNaN(d.getTime())?NaN:Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5};
function websiteFollowups(now=Date.now()){
 return(S.websites||[]).filter(site=>site.status==='Sent'&&site.sentAt&&websiteCalendarDay(now)-websiteCalendarDay(site.sentAt)>=3)
}
function websiteSummary(){const sites=S.websites||[];return{built:sites.length,sent:sites.filter(x=>WEBSITE_STATES.indexOf(x.status)>=1).length,replied:sites.filter(x=>WEBSITE_STATES.indexOf(x.status)>=2).length,sold:sites.filter(x=>x.status==='Sold').length}}
function websiteDate(value){const d=new Date(value);return Number.isNaN(d.getTime())?'':d.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})}
function websitesView(){
 const sites=(S.websites||[]).slice().sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
 const waiting=websiteFollowups().length,stats=websiteSummary();
 if(W_SCREEN==='add'){
  const ready=!!websiteUrl(document.getElementById('siteUrl')?.value)&&!!document.getElementById('siteName')?.value.trim()&&!!W_IMAGE&&!W_SAVING;
  return `<section class="websites-page"><div class="row sp website-heading"><button class="website-back" data-site-back aria-label="Back to websites">‹</button><div><div class="website-kicker">WEBSITE TRACKER</div><h1>Add a site</h1></div><span></span></div><div class="website-form"><label class="website-label" for="siteUrl">Website URL <span>required</span></label><input id="siteUrl" type="url" inputmode="url" placeholder="https://example.com" autocomplete="url" value="${esc(document.getElementById('siteUrl')?.value||'')}"><div class="website-help">Use a full http:// or https:// link.</div><div class="website-label">Screenshot <span>required</span></div>${W_PREVIEW?`<img class="website-add-preview" src="${esc(W_PREVIEW)}" alt="Selected website screenshot">`:''}<div class="row website-image-actions"><button class="website-action" data-site-camera>Take screenshot</button><button class="website-action" data-site-gallery>Choose from gallery</button></div><div class="website-help">Compressed on this device before saving.</div><label class="website-label" for="siteName">Business name <span>required</span></label><input id="siteName" type="text" maxlength="120" placeholder="Business name" autocomplete="organization" value="${esc(document.getElementById('siteName')?.value||'')}"><div class="website-date">Date · ${esc(websiteDate(new Date().toISOString()))} <span>Added automatically</span></div><div class="row website-form-actions"><button class="website-save" data-site-save ${ready?'':'disabled'}>${W_SAVING?'Saving…':'Save site'}</button><button class="website-cancel" data-site-back>Cancel</button></div></div></section>`
 }
 if(W_SCREEN==='detail'){
  const site=sites.find(x=>x.id===W_SELECTED)||(S.websites||[]).find(x=>x.id===W_SELECTED);
  if(!site){W_SCREEN='list';W_SELECTED=null;return websitesView()}
  const active=WEBSITE_STATES.indexOf(site.status);
  return `<section class="websites-page"><div class="row sp website-heading"><button class="website-back" data-site-back aria-label="Back to websites">‹</button><div><div class="website-kicker">${esc(websiteDate(site.createdAt))}</div><h1>${esc(site.name)}</h1></div><span class="website-status">${esc(site.status)}</span></div><img class="website-detail-image" src="${esc(site.image)}" alt="Screenshot of ${esc(site.name)}"><a class="website-live-link" href="${esc(websiteUrl(site.url)?.href||'#')}" target="_blank" rel="noopener noreferrer">Open live site ↗</a><div class="website-status-row" role="group" aria-label="Website status">${WEBSITE_STATES.map((state,i)=>`<button class="website-status-button ${i===active?'current':''} ${i<active?'passed':''}" data-site-status="${i}" aria-pressed="${i===active}">${state}</button>`).join('')}</div><div class="website-sent-date">${site.sentAt?`Sent · ${esc(websiteDate(site.sentAt))}`:'Status starts at Built'}</div><label class="website-label" for="siteNote">Note <span>optional</span></label><textarea id="siteNote" class="website-note" maxlength="1000" placeholder="Add a note">${esc(site.note||'')}</textarea><button class="website-action website-note-save" data-site-note>Save note</button></section>`
 }
 const rows=(W_FILTER?websiteFollowups():sites);
 return ` <section class="websites-page"><div class="website-kicker">SYSTEM · WEBSITE TRACKER</div><h1 class="website-title">Websites</h1><div class="website-counts ${stats.sold?'with-sold':''}" aria-label="Website totals"><div><strong>${stats.built}</strong><span>BUILT</span></div><div><strong>${stats.sent}</strong><span>SENT</span></div><div><strong>${stats.replied}</strong><span>REPLIED</span></div>${stats.sold?`<div><strong>${stats.sold}</strong><span>SOLD</span></div>`:''}</div>${U?'':`<button class="website-sync-hint" data-v="s">Sign in from Status to sync Websites to your Google account</button>`}${waiting?`<button class="website-followup ${W_FILTER?'selected':''}" data-site-filter>${waiting} site${waiting===1?'':'s'} waiting on follow-up</button>`:''}${W_FILTER?`<div class="website-filter-label">FOLLOW-UP QUEUE <button data-site-filter>Show all</button></div>`:''}<div class="website-list">${rows.map(site=>`<button class="website-row" data-site="${esc(site.id)}"><img class="website-thumb" src="${esc(site.image)}" alt=""><span class="website-row-copy"><strong>${esc(site.name)}</strong><span>${esc(websiteUrl(site.url)?.hostname||site.url)}</span></span><span class="website-row-status">${esc(site.status)}</span><span class="website-row-arrow">›</span></button>`).join('')}${rows.length?'':`<div class="website-empty">${W_FILTER?'No sites are waiting on follow-up.':'No websites tracked yet.'}<br><span>Add the first one when it is built.</span></div>`}</div><button class="website-fab" data-site-add aria-label="Add a website">+</button></section>`
}
async function compressWebsiteImage(file){
 if(!file||!String(file.type||'').startsWith('image/'))throw Error('Choose an image file');
 if(file.size>20*1024*1024)throw Error('Image is over the 20 MB processing limit');
 let source;
 try{source=await createImageBitmap(file)}catch{throw Error('Could not read that screenshot')}
 try{
  let maxW=480,maxH=320,blob=null;
  for(let scale=1;scale>=.55&&!blob;scale-=.15){
   const ratio=Math.min(maxW*scale/source.width,maxH*scale/source.height,1),w=Math.max(1,Math.round(source.width*ratio)),h=Math.max(1,Math.round(source.height*ratio));
   const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;canvas.getContext('2d',{alpha:false}).drawImage(source,0,0,w,h);
   for(const quality of[.62,.5,.4]){const candidate=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));if(candidate&&candidate.size<=16000){blob=candidate;break}}
   if(!blob&&scale<=.55&&blob===null)throw Error('Screenshot will not fit the small-image limit; choose a simpler or smaller image');
  }
  if(!blob)throw Error('Could not compress the screenshot');
  return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Could not prepare the screenshot'));reader.readAsDataURL(blob)})
 }finally{source.close?.()}
}
async function saveWebsite(){
 if(W_SAVING)return;
 const inputUrl=document.getElementById('siteUrl'),inputName=document.getElementById('siteName'),parsed=websiteUrl(inputUrl?.value),name=(inputName?.value||'').trim();
 if(!parsed||!name||!W_IMAGE){toast('Add a valid website link, screenshot, and business name');return}
 W_SAVING=true;render();
 try{
  const image=await compressWebsiteImage(W_IMAGE);
  const createdAt=new Date().toISOString(),site={id:'site-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7),url:parsed.href,image,name,createdAt,updatedAt:createdAt,status:'Built',sentAt:null,note:''};
  S.websites.push(site);
  if(new Blob([JSON.stringify(S)]).size>850*1024){S.websites.pop();throw Error('The synced tracker is near its free account-size limit. Export a backup before adding more sites.')}
  W_IMAGE=null;W_PREVIEW='';W_SAVING=false;W_SCREEN='list';W_FILTER=false;if(SYS)SYS.onWebsiteAdded(site);else{save();render()}toast('BUILT +1 · SITE LOGGED')
 }catch(e){W_SAVING=false;render();toast(e.message||'Could not save this site')}
}
const todaySaveLabel=()=>{if(navigator.onLine===false)return'OFFLINE · SAVED HERE';if(!U)return'SAVED ON DEVICE';if(/syncing/i.test(SM))return'SYNCING · SAVED HERE';if(/failed/i.test(SM))return'SYNC ISSUE · SAVED HERE';if(/synced|saved to your account|loaded from your account/i.test(SM))return'SYNCED';return'SAVED ON DEVICE'};
const hd=d=>{const total=keys(d).length,cleared=cnt(d),progress=total?Math.round(cleared/total*100):0,isToday=d==today,date=dd(d).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});return`<section class="pn today-head"><div class="row sp"><div><div class="today-kicker">${isToday?'TODAY':'DAY '+d}</div><h1>Daily quests</h1></div><span class="sub">${date}</span></div><div class="row sp today-count"><span>${total?cleared+' of '+total+' complete':'No quests scheduled'}</span><span>${isToday?todaySaveLabel():'VIEW ONLY · DAY '+d+'/'+DAYS}</span></div>${total?`<div class="today-progress" role="progressbar" aria-label="Daily quest progress" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${cleared}"><i style="width:${progress}%"></i></div>`:''}</section>`};
function form(k){const d=today,i=(id,ph,val,ty)=>`<label class="activity-field"><span>${esc(ph)}</span><input id="${id}" aria-label="${esc(ph)}" ${ty?`type="text" maxlength="100"`:`type="number" inputmode="numeric" min="0"`} value="${esc(val)}"></label>`;let f='';
 if(k=='w')f=i('f1','Total reps (or seconds of holds)','');
 if(k=='m')f='';
 return`<div class="pn"><h2>${ST[k]}</h2><div class="sub" style="margin-bottom:8px">${txt(d,k)}</div><div style="display:grid;gap:8px">${f}</div><div class="row" style="margin-top:10px"><button class="b" data-c="${k}">Complete</button><button class="b" style="${gh}" data-x="1">Cancel</button></div></div>`}
const taskPreview=(d,k)=>{if(k=='w')return`Complete one Strength workout · ${Math.min(3+Math.floor((d-1)/21),5)} rounds`;if(k=='m')return'Mind Gym: read and answer questions today';return txt(d,k)};
const qb=k=>`<button class="t today-quest" data-o="${k}"><span class="bx"></span><span class="tt"><span class="tg">${ST[k]}</span><br>${taskPreview(today,k)}</span><span class="today-chevron" aria-hidden="true">›</span></button>`;
const doneRow=(d,k)=>`<div class="t today-quest d"><span class="bx">&#10003;</span><span class="tt"><span class="tg">${ST[k]}</span><br>${sm(d,k)||'Completed'}</span><span class="today-done-label">DONE</span></div>`;
function lvScreen(s,t,L){const xt=keys(today).reduce((a,k)=>a+xp(today,k),0),risenLevel=shadowLevel(today);
 let o=hd(today)+`<section class="pn today-reveal" aria-labelledby="today-reveal-title"><div class="today-reveal-top"><div><div class="today-kicker">DAY ${today} COMPLETE</div><h1 id="today-reveal-title">Daily set complete</h1><div class="sub">+${xt} XP · Level ${L} · Rank ${rk(L)}</div></div><div class="today-reveal-shadow" aria-hidden="true">${shadow(true,risenLevel)}</div></div><div class="sub">Recorded actions remain in your day log.</div></section><section class="today-completed" aria-label="Completed daily quests">${keys(today).map(k=>doneRow(today,k)).join('')}</section>`;
 return o+`<div class="today-after"><div class="today-reopen">Reopen: ${keys(today).map(k=>`<button class="today-link" data-u="${k}">${ST[k]}</button>`).join('')}</div></div>`}
function rv(b){if(b<0)return'';const a=b*7+1,z=Math.min(b*7+7,today);if(a>today)return'';let f=0,K=0,w=0,mind=0;
 for(let d=a;d<=z;d++){if(!rest(d)){K++;if(full(d))f++}if(done(d,'w'))w++;if(done(d,'m'))mind++}
 const R=(x,y)=>`<div class="row sp"><span>${x}</span><span>${y}</span></div>`;
 return`<div class="pn"><h2>${b==Math.floor((today-1)/7)?'This week':'Last week'} (days ${a} to ${z})</h2>${R('Days cleared',f+' of '+K)}${R('Strength workouts',w)}${R('Mind Gym days',mind)}</div>`}
/* Quest, status, library and army rendering */
function render(){
 refreshMindDailyQuest();
 const A=document.getElementById('app');
 if(!A)return;
 if(V==='m'){A.innerHTML=window.MindGym?MindGym.view():'<div class="pn"><h1>Mind Gym</h1></div>';return}
 const key=todayIso(), training=(S.mind?.training||{})[key]||{};
 const readingDone=!!training.readingDone,quizDone=!!training.quizPassed,workoutDone=rest(today)||!!done(today,'w');
 const reflectionPending=!!training.reflectionPending;
 let action;
 if(reflectionPending)action=`<button class="t today-quest" data-home="mind-reflection"><span class="bx"></span><span class="tt"><span class="tg">One line before you continue</span><br>What will I do differently because of this?</span></button>`;
 else if(!readingDone)action=`<button class="t today-quest" data-home="mind-reading"><span class="bx"></span><span class="tt"><span class="tg">Today's Mind Gym</span><br>30 minutes of reading</span></button>`;
 else if(!quizDone)action=`<button class="t today-quest" data-home="mind-quiz"><span class="bx"></span><span class="tt"><span class="tg">Chapter quiz</span><br>Take today's quiz</span></button>`;
 else if(!workoutDone)action=`<button class="t today-quest" data-home="workout"><span class="bx"></span><span class="tt"><span class="tg">Workout</span><br>Tap Done</span></button>`;
 else action=`<div class="pn bn ok"><h1>Day complete</h1><div class="sub">Mind and body training are done for today.</div></div>`;
 A.innerHTML=`<section class="pn today-head"><div class="row sp"><div><div class="today-kicker">TODAY</div><h1>Level ${level}</h1></div><div class="sub">Streak ${streakCount} days</div></div></section>${action}`;
}
if(window.MindGym)MindGym.init({state:()=>S,save,render:()=>render(),toast,have:id=>!!have[id],openAt:(id,p)=>{if(S.lib[id])S.lib[id].p=p;openBook(id)},isActive:()=>V=='m',
 markReadingDone:()=>{S.mind=S.mind||{};S.mind.training=S.mind.training||{};S.mind.training[todayIso()]={...(S.mind.training[todayIso()]||{}),readingDone:true};save();render()},
 markQuizPassed:detail=>{S.mind=S.mind||{};S.mind.training=S.mind.training||{};S.mind.training[todayIso()]={...(S.mind.training[todayIso()]||{}),quizPassed:true,reflectionPending:!!detail?.reflectionPending,reflectionBookId:detail?.bookId||'',reflectionChapter:detail?.chapter||0};save();render()},
 markReflectionDone:(bookId,chapter,text)=>{S.mind=S.mind||{};S.mind.training=S.mind.training||{};S.mind.training[todayIso()]={...(S.mind.training[todayIso()]||{}),reflectionPending:false,reflectionBookId:'',reflectionChapter:0};save();render()},
 signIn:()=>{if(navigator.onLine===false){toast('Go online to sign in');return}import('./firebase-auth.js').then(()=>fb.signIn()).catch(()=>toast('Could not open Google sign-in'))}
});
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const D=b.dataset;
 if(D.home==='mind-reading'||D.home==='mind-quiz'||D.home==='mind-reflection'){V='m';render();scrollTo(0,0);return}
 if(D.home==='workout'){S.d[today]=S.d[today]||{};S.d[today].w=1;save();render();return}
});