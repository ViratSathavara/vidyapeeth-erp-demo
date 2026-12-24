/* =====================================================================
   Notifications (spec §10). In the real app the server saves a Notification row,
   emits it over Socket.IO to the right rooms and sends a Web Push.
   In this demo: a row is saved, every other open tab of the same browser
   gets it at once (storage event = the "socket"), shows a toast, plays a
   short sound and, when the tab is in the background, a system popup.
   ===================================================================== */
const NT_MAX=80;
const NT_CATS=[
 {k:'payment',l:'Payment received',g:'fees'},{k:'confirm',l:'Payment to verify',g:'fees'},{k:'cancel',l:'Invoice cancelled',g:'fees'},
 {k:'datechange',l:'Invoice date changed',g:'fees'},{k:'mailfail',l:'Email failed',g:'other'},
 {k:'enquiry',l:'Admission enquiry',g:'other'},{k:'security',l:'Security',g:'other'},{k:'system',l:'System',g:'other'}];
const ntCat=k=>NT_CATS.find(c=>c.k===k)||{k,l:'Notification',g:'other'};
function ntInit(){if(!Array.isArray(db.notifs))db.notifs=[]}
function ntRecipients(o){
  const out=new Map();const act=cur();
  (o.users||[]).forEach(id=>{const u=db.users.find(x=>x.id===id&&x.active);if(u)out.set(u.id,u)});
  /* staff only hear about students of their own courses */
  const oc=o.course||(o.sid&&stu(o.sid)?stu(o.sid).course:'');
  /* principals and clerks hear only about their own institution */
  const mine=u=>!u.inst||u.inst===institution().id;
  (o.roles||[]).forEach(r=>db.users.filter(u=>u.active&&u.role===r&&mine(u)&&(!oc||isTrustUser(u)||(u.courses||[]).includes(oc))).forEach(u=>out.set(u.id,u)));
  if(act&&!o.self)out.delete(act.id);
  return[...out.values()];
}
/* ntLive is switched on after boot: from then on every new notification pops up at once in this tab
   (in-app card + sound + browser / phone popup), and the person who did the action gets a browser popup too */
let ntLive=false;
/* one browser popup per action for the person who did it (an action can notify several groups) */
let actorPopT=0,actorPopV=null;const actorPop=(t,x)=>{actorPopV=[t,x];clearTimeout(actorPopT);actorPopT=setTimeout(()=>{showPopup(actorPopV[0],actorPopV[1],'a'+Date.now(),'/')},250)};
function notify(cat,title,text,o={}){
  ntInit();const rs=ntRecipients(o);const act=cur();
  if(!rs.length){if(ntLive&&act&&!o.key)actorPop(title,text);return 0}let n=0;
  rs.forEach(u=>{
    const key=o.key?o.key+'|'+u.id:'';if(key&&db.notifs.some(x=>x.key===key))return;
    db.notifs.unshift({id:uid('nt'),ts:o.ts||Date.now(),uid:u.id,k:cat,t:title,x:text||'',tone:o.tone||'info',route:o.staff||'',tab:o.tab||'',sid:o.sid||'',read:false,key,by:act?act.name:'System'});n++;
  });
  if(ntLive&&act){const mine=db.notifs.slice(0,n).filter(x=>x.uid===act.id);if(mine.length)setTimeout(()=>deliverLive(mine),0);else if(!o.key)actorPop(title,text)}
  if(n)ntPrune();
  if(n&&typeof updateBell==='function')updateBell();
  return n;
}
function ntPrune(){const seen={};db.notifs=db.notifs.filter(x=>{seen[x.uid]=(seen[x.uid]||0)+1;return seen[x.uid]<=NT_MAX})}
const ntUnread=u=>u?db.notifs.reduce((a,n)=>a+(n.uid===u.id&&!n.read?1:0),0):0;
const ntMine=u=>u?db.notifs.filter(n=>n.uid===u.id):[];
const ago=ts=>{const s=Math.max(0,(Date.now()-ts)/1000);if(s<60)return'just now';if(s<3600)return Math.floor(s/60)+' min ago';if(s<86400)return Math.floor(s/3600)+' h ago';const d=Math.floor(s/86400);return d===1?'yesterday':d<7?d+' days ago':fmtD(istDate(ts))};

/* repeated wrong passwords */
const ntFails={};
function ntFailed(un,known){
  const k=String(un||'').toLowerCase();if(!k)return;const now=Date.now();const a=(ntFails[k]=(ntFails[k]||[]).filter(t=>now-t<9e5));a.push(now);
  if(a.length>=3){notify('security',`${a.length} failed sign-ins for “${k}”`,known?'Someone may be guessing this password.':'No login has this name.',{roles:['Super Admin'],key:`sec:${k}:${Math.floor(now/9e5)}`,tone:'bad',staff:'audit',tab:'activity',self:true});save()}
}

/* ---------- live delivery: sound + system popup ---------- */
let audioCtx=null,soundReady=false;
['pointerdown','keydown'].forEach(t=>document.addEventListener(t,()=>{soundReady=true},{capture:true,once:true}));
const muted=()=>lsGet('npcte_mute')==='1';
function ding(){
  if(!soundReady||muted())return; /* browsers allow sound only after the first tap or key press */
  try{audioCtx=audioCtx||new (window.AudioContext||window.webkitAudioContext)();const t=audioCtx.currentTime;
    [[880,0],[1320,.12]].forEach(([f,d])=>{const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type='sine';o.frequency.value=f;g.gain.setValueAtTime(.0001,t+d);g.gain.exponentialRampToValueAtTime(.18,t+d+.02);g.gain.exponentialRampToValueAtTime(.0001,t+d+.25);o.connect(g);g.connect(audioCtx.destination);o.start(t+d);o.stop(t+d+.3)})}catch(e){}
}
/* phone / desktop popup. Android only allows popups through the service worker (new Notification() throws there),
   so the service worker is always used when it is ready. vibrate + renotify make Android treat it as an alert, not a silent entry. */
const POP_OPTS=(body,tag,link)=>({body:body||'',tag,renotify:true,requireInteraction:false,silent:false,vibrate:[200,100,200],icon:'/icons/icon-192.png',badge:'/icons/badge-96.png',timestamp:Date.now(),data:{link:link||'/'}});
async function showPopup(title,body,tag,link){
  if(!('Notification' in window)||Notification.permission!=='granted')return false;
  try{const reg=navigator.serviceWorker&&await Promise.race([navigator.serviceWorker.ready,new Promise(r=>setTimeout(()=>r(null),3000))]);
    if(reg){await reg.showNotification(title,POP_OPTS(body,tag,link));return true}
    const x=new Notification(title,POP_OPTS(body,tag,link));x.onclick=()=>{window.focus();x.close()};return true}catch(e){return false}}
function sysPopup(n){showPopup(n.t,n.x,n.id)}
/* a bar on every screen while notifications are not on for this device (the installed app has its own permission) */
function renderNotifyBar(){const slot=document.getElementById('notifySlot');if(!slot)return;let perm='unsupported';try{perm='Notification' in window?Notification.permission:'unsupported'}catch(e){}
  let hide=false;try{hide=sessionStorage.getItem('npcte_nbar')==='1'}catch(e){}
  if(perm==='granted'||perm==='unsupported'||hide){slot.innerHTML='';return}
  slot.innerHTML=`<div class="installbar ib-app nbar" role="region" aria-label="Notifications"><div class="seal" aria-hidden="true">🔔</div><div><b>${perm==='denied'?'Notifications are blocked on this device':'Turn on notifications'}</b><small>${perm==='denied'?'Alerts cannot pop up. Allow notifications for this site in the browser or phone settings.':'Get payment and verification alerts on this device.'}</small></div>
   <div class="actions nowrap">${perm==='default'?'<button class="btn primary" data-act="askNotify">Turn on</button>':'<button class="btn" data-act="notifCheck">Check</button>'}<button class="btn" data-act="nbarHide" aria-label="Hide">Later</button></div></div>`}
/* "Test notification" on every profile: shows a popup now, or after 10 s so the phone can be locked first */
function notifyPanelHtml(){const perm=!('Notification' in window)?'unsupported':Notification.permission;
  return`<p class="note" style="margin:0 0 8px">Popups for payments and verifications on this device.</p>
   <div class="rline"><span>Popups on this device</span><b>${perm==='granted'?'On':perm==='denied'?'Blocked in phone settings':perm==='unsupported'?'Not supported here':'Off'}</b></div>
   ${perm==='default'?'<button class="btn primary" data-act="askNotify">Turn on notifications</button>':''}
   <div class="actions" style="margin-top:8px">${perm==='granted'?'<button class="btn" data-act="testPop" data-d="0">Test notification now</button><button class="btn" data-act="testPop" data-d="10">Test in 10 s (close the app)</button>':''}<button class="btn" data-act="notifCheck">Check this device</button></div>
   ${perm==='denied'?'<p class="note">Open the phone Settings → Apps → Karve ERP (or your browser) → Notifications, and allow them.</p>':''}
   <label class="chk" style="margin-top:8px"><input type="checkbox" data-change="mute" ${muted()?'':'checked'}> Sound for live notifications</label>
   <details class="note" style="margin-top:8px"><summary>No popup on the lock screen?</summary><p>Android: Settings → Apps → Karve ERP (or Chrome / Samsung Internet) → Notifications → turn on <b>Pop on screen</b> / <b>Alert</b> and <b>Lock screen</b>. Also allow the app in Battery → <b>Unrestricted</b>.<br>iPhone: add the app to the Home Screen from Safari first; then Settings → Notifications → Karve ERP → Lock Screen + Banners.</p></details>`}
/* a toast that names the notification and opens it on tap */
function liveToast(n){
  const box=document.getElementById('livebox')||(()=>{const b=document.createElement('div');b.id='livebox';b.setAttribute('aria-live','polite');document.body.appendChild(b);return b})();
  const el=document.createElement('button');el.type='button';el.className='live '+(n.tone||'info');el.dataset.act='ntOpen';el.dataset.id=n.id;
  el.innerHTML=`<span class="ldot" aria-hidden="true"></span><span><b>${E(n.t)}</b>${n.x?`<small>${E(n.x)}</small>`:''}</span>`;
  box.prepend(el);while(box.children.length>3)box.lastChild.remove();setTimeout(()=>{el.classList.add('out');setTimeout(()=>el.remove(),300)},6500);
}
function deliverLive(list){if(!list.length)return;list.slice(0,3).forEach(liveToast);ding();list.slice(0,3).forEach(sysPopup)}
