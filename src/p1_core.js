'use strict';
/* =====================================================================
   Karve Trust ERP - demo (browser only, sample data in localStorage).
   Spec: docs/NPCTE-ERP-Phase1-Spec.md. Money is stored as integer paise.
   Dates are kept as ISO yyyy-mm-dd (Asia/Kolkata) and shown as DD-MM-YYYY.
   ===================================================================== */
const LS_KEY='karve_erp_v1', SES_KEY='karve_erp_session_v1', THEME_KEY='karve_erp_theme', DB_VER=1;
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* inr takes PAISE */
const inr=p=>{const n=Math.round(p||0)/100;return (n<0?'-':'')+'₹'+Math.abs(n).toLocaleString('en-IN',{maximumFractionDigits:2})};
const toPaise=v=>{const n=Number(String(v??'').replace(/[₹,\s]/g,''));if(!isFinite(n))return NaN;return Math.round(n*100)};
const pad=(n,l=2)=>String(n).padStart(l,'0');
const TZ='Asia/Kolkata';
/* calendar date in India for a timestamp */
const istDate=ts=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(ts));const g=t=>p.find(x=>x.type===t).value;return`${g('year')}-${g('month')}-${g('day')}`};
const istTime=ts=>new Date(ts).toLocaleTimeString('en-IN',{timeZone:TZ,hour:'2-digit',minute:'2-digit',hour12:true});
const isoOf=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const today=()=>istDate(Date.now());
const parseD=iso=>{const [y,m,d]=String(iso).slice(0,10).split('-').map(Number);return new Date(y,m-1,d)};
const addDays=(iso,n)=>{const d=parseD(iso);d.setDate(d.getDate()+n);return isoOf(d)};
const diffDays=(a,b)=>Math.round((parseD(a)-parseD(b))/864e5);
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const fmtD=iso=>{if(!iso)return '—';const [y,m,d]=String(iso).slice(0,10).split('-');return`${d}-${m}-${y}`};
const fmtT=ts=>ts?fmtD(istDate(ts))+', '+istTime(ts):'—';
const validIso=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')&&isoOf(parseD(v))===v;
const uid=p=>p+Math.random().toString(36).slice(2,9);
const sum=(a,f=x=>x)=>a.reduce((s,x)=>s+(f(x)||0),0);
const initials=n=>String(n).replace(/^(Dr\.|Prof\.|Shri|Smt\.)\s+/,'').split(/\s+/).map(w=>w[0]).slice(0,2).join('').toUpperCase();
let _seed=11;const rnd=()=>{_seed=(_seed*16807)%2147483647;return _seed/2147483647};

/* ---------- storage ---------- */
const memStore={};
const lsGet=k=>{try{return localStorage.getItem(k)}catch(e){return memStore[k]??null}};
const lsSet=(k,v)=>{try{localStorage.setItem(k,v);return true}catch(e){memStore[k]=v;return false}};
const lsDel=k=>{try{localStorage.removeItem(k)}catch(e){delete memStore[k]}};
/* the signed-in user lives in sessionStorage, so two tabs can hold two logins (for example Clerk + Student) and watch live updates */
const sesGet=()=>{try{return sessionStorage.getItem(SES_KEY)}catch(e){return memStore[SES_KEY]??null}};
const sesSet=v=>{try{sessionStorage.setItem(SES_KEY,v)}catch(e){memStore[SES_KEY]=v}};
const sesDel=()=>{try{sessionStorage.removeItem(SES_KEY)}catch(e){delete memStore[SES_KEY]}};
let db=null;
const SAVE_FAIL_MSG='Could not save: changes will be lost on reload';
let saveBad=false,saveTick=false;
function saveBanner(on){
  if(typeof document==='undefined'||!document.body)return;
  let b=document.getElementById('savebar');
  if(!on){if(b)b.remove();document.body.classList.remove('save-bad');return}
  if(!b){b=document.createElement('div');b.id='savebar';b.setAttribute('role','alert');b.textContent=SAVE_FAIL_MSG+'. Browser storage is full or blocked.';document.body.insertBefore(b,document.body.firstChild)}
  document.body.classList.add('save-bad');
}
function save(){if(typeof evMerge==='function')evMerge();const ok=lsSet(LS_KEY,JSON.stringify(db));saveBad=!ok;if(!ok){saveTick=true;Promise.resolve().then(()=>{saveTick=false})}saveBanner(!ok);return ok}
function load(){const raw=lsGet(LS_KEY);if(raw){try{db=JSON.parse(raw);if(db&&db.ver===DB_VER)return}catch(e){}}seed();save()}
const NAME_MAX=80;
const capText=(v,label,max=NAME_MAX)=>{v=String(v??'').trim();if(v.length>max)throw new Error(`${label} is too long (${v.length} characters; the limit is ${max}).`);return v};

/* ---------- roles and permissions (checked in every handler; the real server must check the same) ---------- */
const PERMS=[
 ['dashboard.view','See the dashboard'],
 ['students.view','View students'],['students.edit','Add and edit students'],
 ['fees.view','Open Fee Collection'],['fees.collect','Collect payments (Cash, Cheque, UPI)'],['fees.confirm','Verify payments and issue invoices'],['fees.cancel','Cancel a invoice (with reason)'],
 ['fees.editdate','Edit invoice date of Cash / Cheque'],['expenses.manage','Split a cash fee: expense now / cash in hand'],
 ['cash.spend','Add expense from cash in hand'],['fees.setup','Fee setup (default fees, due dates, UPI)'],
 ['audit.view','Transactions audit and exports'],['audit.deposit','Deposit cash to the bank'],['activity.view','Activity log (every action)'],
 ['reminders.send','Send fee reminders'],['enquiries.view','Admission enquiries'],
 ['settings.manage','College settings'],['roles.manage','Roles and permissions']];
const ROLE_NAMES=['Super Admin','Trust Admin','Trust Viewer','Principal','Clerk'];
const STAFF_ROLES=['Principal','Clerk'];
const ALL_STAFF_PERMS=PERMS.map(p=>p[0]);
const DEFAULT_ROLES=()=>({
 'Principal':ALL_STAFF_PERMS.slice(),
 'Clerk':['dashboard.view','students.view','students.edit','fees.view','fees.collect','fees.confirm','fees.cancel','fees.editdate','expenses.manage','cash.spend','audit.view','audit.deposit','reminders.send','enquiries.view']});
const cur=()=>db&&db.users.find(u=>u.id===sesGet()&&u.active);
/* hierarchy: Super Admin > Trust Admin, Trust Viewer > Principal > Clerk. A lower role never gets a higher role's settings or sees its logs. */
const ROLE_RANK={'Super Admin':4,'Trust Admin':3,'Trust Viewer':3,'Principal':2,'Clerk':1};
const PRINCIPAL_ONLY=['roles.manage','settings.manage','fees.setup'];
/* a Trust Viewer can look at everything and change nothing */
const VIEW_ONLY=['dashboard.view','students.view','fees.view','audit.view','activity.view','enquiries.view'];
const can=p=>{
  const u=cur();if(!u)return false;
  if(u.role==='Super Admin'||u.role==='Trust Admin')return true;
  if(u.role==='Trust Viewer')return VIEW_ONLY.includes(p);
  if(u.role==='Clerk'&&PRINCIPAL_ONLY.includes(p))return false;
  return(db.roles[u.role]||[]).includes(p);
};
const canAny=(...p)=>p.some(can);
const need=(p,what)=>{if(!can(p))throw new Error('You do not have access'+(what?' to '+what:''))};
/* a login may open a student only inside its own institution and courses */
const mayStudent=id=>{const s=stu(id);return can('students.view')&&!!s&&mayCourse(s.course)};
function guardStudent(id){if(!mayStudent(id))throw new Error('403 · This student is not in your courses')}

/* ---------- lookups ---------- */
const stu=id=>db.students.find(s=>s.id===id);
const course=id=>db.courses.find(c=>c.id===id);
/* change 16: "B.Ed · A/c 710": the bank account the course's money goes to */
const courseAc=id=>{const c=course(id);return c?c.name+(c.acct?' · A/c '+c.acct:''):String(id||'')};
/* the office remark on a payment */
const remarksText=p=>(p&&p.note)||'';
const CATS=['General','OBC','SC','ST','EWS'];
const fundingApplies=cat=>db.settings.flags.fundingAllCategories||cat==='SC'||cat==='ST';
const classLabel=s=>`${course(s.course).name} · Sem ${s.sem}`;
/* semesters of a course (B.Ed / M.Ed = 4; a new course such as PhD can have more) */
const semsOf=cid=>{const c=course(cid);return Array.from({length:c?c.semesters:4},(_,i)=>i+1)};

/* ---------- course scope ----------
   Only the courses of the institution on screen. Trust logins: all of them. Principal / Clerk: the ones assigned to the login.
   The course switch in the top bar narrows every screen further. */
const SCOPE_KEY='npcte_erp_course';
const myCourses=()=>{
  const u=cur();if(!u)return[];
  const here=db.courses.filter(c=>c.inst===institution().id).map(c=>c.id);
  return isTrustUser(u)?here:(u.courses||[]).filter(id=>here.includes(id));
};
const pickedCourse=()=>{let v='';try{v=sessionStorage.getItem(SCOPE_KEY)||''}catch(e){v=memStore[SCOPE_KEY]||''}return myCourses().includes(v)?v:''};
function setPickedCourse(v){try{v?sessionStorage.setItem(SCOPE_KEY,v):sessionStorage.removeItem(SCOPE_KEY)}catch(e){memStore[SCOPE_KEY]=v}}
const scopeIds=()=>{const p=pickedCourse();return p?[p]:myCourses()};
const inScope=cid=>scopeIds().includes(cid);
const mayCourse=cid=>myCourses().includes(cid);
const scopeCourses=()=>db.courses.filter(c=>inScope(c.id));
const vStudents=()=>db.students.filter(s=>inScope(s.course));
const payCourse=p=>(stu(p.studentId)||{}).course;
const vPayments=()=>db.payments.filter(p=>inScope(payCourse(p)));
const allCoursesPicked=()=>myCourses().length===db.courses.filter(c=>c.inst===institution().id).length;
const scopeLabel=()=>{const p=pickedCourse();return p?course(p).name:allCoursesPicked()?'All courses':myCourses().map(id=>course(id).name).join(' + ')};
const maxSems=()=>Math.max(4,...scopeCourses().map(c=>c.semesters));
const SEMS_ALL=()=>Array.from({length:maxSems()},(_,i)=>i+1);

/* ---------- audit log: every action with before / after ---------- */
const device=()=>{const ua=navigator.userAgent;const t=/Mobi|Android|iPhone/i.test(ua)?'Phone':'Desktop';const b=/Edg\//.test(ua)?'Edge':/Chrome\//.test(ua)?'Chrome':/Firefox\//.test(ua)?'Firefox':/Safari\//.test(ua)?'Safari':'Browser';return t+' · '+b};
function log(action,entity,entityId,before,after,detail){
  const u=cur();
  db.audit.unshift({id:uid('a'),at:Date.now(),actorId:u?u.id:'',actor:u?u.name:'System',role:u?u.role:'System',action,entity:entity||'',entityId:entityId||'',before:before??null,after:after??null,detail:detail||'',ip:'127.0.0.1 (demo)',device:device()});
  if(db.audit.length>1500)db.audit.length=1500;
}
/* ---------- event log: every sign-in, page, tab, click, form, filter change and error, for every role ----------
   Kept apart from the activity log (which holds data changes with before/after). Buffered and saved every 1.5 s
   so a click does not rewrite the whole store. The real server writes these rows from the API middleware. */
const humanize=n=>String(n||'').replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/[_-]+/g,' ').replace(/^./,c=>c.toUpperCase());
const EV_MAX=4000;let evBuf=[],evTimer=0;
function ev(cat,label,detail,x){try{if(!db)return;const u=cur();
  evBuf.push({id:uid('e'),at:Date.now(),actorId:u?u.id:'',actor:u?u.name:(x&&x.who)||'Guest',role:u?u.role:'Guest',cat:cat||'Other',label:String(label||'').slice(0,80),detail:String(detail??'').slice(0,160),
    route:(typeof ui!=='undefined'&&ui.route)||'',course:(u&&typeof pickedCourse==='function'&&pickedCourse())||'',status:(x&&x.status)||'ok',device:device()});
  clearTimeout(evTimer);evTimer=setTimeout(evFlush,1500)}catch(e){}}
function evMerge(){if(!evBuf.length||!db)return;if(!Array.isArray(db.events))db.events=[];db.events.unshift(...evBuf.reverse());evBuf=[];if(db.events.length>EV_MAX)db.events.length=EV_MAX}
function evFlush(){clearTimeout(evTimer);if(evBuf.length&&db)save()}
if(typeof addEventListener==='function'){addEventListener('pagehide',evFlush);addEventListener('visibilitychange',()=>{if(typeof document!=='undefined'&&document.hidden)evFlush()})}

/* ---------- fees: per semester ---------- */
const semFee=(s,n)=>s.fees.find(f=>f.sem===n);
const okPays=s=>db.payments.filter(p=>p.studentId===s.id&&p.status==='SUCCESS');
function semSummary(s,n){
  const f=semFee(s,n);const amount=f?f.amount:0;
  const paid=sum(okPays(s).filter(p=>p.sem===n),p=>p.amount);
  const adj=0;
  const due=Math.max(0,amount-paid-adj);const dueDate=f&&f.due||'';
  const started=n<=s.sem;
  const T=today();const overdue=started&&due>0&&dueDate&&dueDate<T;
  const status=amount===0?'No fee':due===0?'Paid':paid+adj>0?'Partial':started?'Not paid':'Upcoming';
  return{sem:n,amount,paid,adj,due,dueDate,started,overdue,status};
}
function feeSum(s){
  const sems=semsOf(s.course).map(n=>semSummary(s,n));
  const cur_=sems.filter(x=>x.started);
  return{sems,total:sum(sems,x=>x.amount),paid:sum(sems,x=>x.paid),payable:s.status==='ACTIVE'?sum(cur_,x=>x.due):0,upcoming:sum(sems.filter(x=>!x.started),x=>x.due),overdue:cur_.some(x=>x.overdue)};
}
/* ---------- change 4: a cash fee can be split ----------
   Fee received in cash = expense now (spent at once, with bills) + cash in hand (kept in the college) + the rest, which goes to the bank.
   The student's fee always counts in full; the split is office bookkeeping only. */
const payExp=p=>p.mode==='CASH'?sum(p.expenseItems||[],x=>x.amount):0;
const payCih=p=>p.mode==='CASH'?(p.cih||0):0;
const payToBank=p=>p.mode==='CASH'?p.amount-payExp(p)-payCih(p):p.amount; /* cash: what the office takes to the bank; cheque and UPI reach the bank directly (change 7) */
/* fee cash still in the office waiting for the bank (change 7: only cash is deposited by the office) */
const feeCashLeft=p=>p.mode==='CASH'&&p.status==='SUCCESS'&&!p.depositId?Math.max(0,payToBank(p)):0;
/* ---------- cash in hand: one pool per course. In = cash-in-hand parts of cash invoices; out = expenses (taken from the oldest
   invoice first, so every rupee stays linked to a student) and deposits to the bank in the student's name. ---------- */
function cashbox(){if(!db.cashbox)db.cashbox={spends:[],deposits:[]};return db.cashbox}
const cihUsed=p=>sum(cashbox().spends.filter(x=>x.status==='ACTIVE'),x=>sum(x.alloc.filter(a=>a.pid===p.id),a=>a.amount));
const cihDeposited=p=>sum(db.deposits,d=>sum((d.cihLines||[]).filter(a=>a.pid===p.id),a=>a.amount));
const cihLeft=p=>p.status==='SUCCESS'?Math.max(0,payCih(p)-cihUsed(p)-cihDeposited(p)):0;
const lotOrder=(a,b)=>a.invoiceDate<b.invoiceDate?-1:a.invoiceDate>b.invoiceDate?1:(a.entryAt||0)-(b.entryAt||0);
/* cash invoices with a cash-in-hand part (oldest first), of one course, received on or before a date */
const cihLots=(cid,onDate)=>db.payments.filter(p=>p.status==='SUCCESS'&&payCih(p)>0&&(!cid||payCourse(p)===cid)&&(!onDate||p.invoiceDate<=onDate)).sort(lotOrder);
const cihBalance=(cid,onDate)=>sum(cihLots(cid,onDate),cihLeft);
/* FIFO: an expense uses the oldest student money first; it cannot use money that came in after the expense date */
function cihAllocate(cid,date,amount){
  const l=cihLots(cid,date).filter(p=>cihLeft(p)>0);const avail=sum(l,cihLeft);
  if(amount>avail)throw new Error(`Cash in hand of ${(course(cid)||{}).name||cid} on ${fmtD(date)} is ${inr(avail)}, less than ${inr(amount)}.`);
  let rest=amount;const out=[];for(const p of l){if(!rest)break;const t=Math.min(rest,cihLeft(p));out.push({pid:p.id,amount:t});rest-=t}return out;
}
/* EXP-0001 for expenses from cash in hand, DEP-0001 for its bank deposits */
function nextCashRef(k){const c=db.counters;const key='cash'+k;c[key]=(c[key]||0)+1;return k+'-'+pad(c[key],4)}
const cihLocked=p=>payCih(p)>0&&(cihUsed(p)>0||cihDeposited(p)>0);
/* invoice date rules (spec §5.2)
   CASH / CHEQUE -> the date the user enters (default today, editable later)
   UPI -> payment date in India + 1 day, never editable */
const upiInvoiceDate=paidAt=>addDays(istDate(paidAt),1);
/* ---------- change 14: the invoice no. is typed by the office on every invoice ----------
   4 or 5 digits. B.Ed and M.Ed keep separate invoice books, so a number may be used once per course.
   A number counts as used even on a cancelled invoice. Old numbers (NPCTE/26-0012, 1523, 1523.0) compare by their number. */
const rcKey=rc=>{const m=String(rc||'').trim().replace(/\.0+$/,'').match(/(\d+)\D*$/);return m?String(+m[1]):''};
const rcShow=p=>p.rc||(p.status==='PENDING'?'To verify':'No invoice');
function rcCheck(v,cid,exceptId){const n=String(v??'').trim();
  if(!/^\d{4,5}$/.test(n))throw new Error('Invoice no.: type 4 or 5 digits (numbers only)');
  const k=rcKey(n);const dup=db.payments.find(p=>p.id!==exceptId&&p.rc&&payCourse(p)===cid&&rcKey(p.rc)===k);
  if(dup){const s=stu(dup.studentId);throw new Error(`Invoice no. ${n} is already used (${dup.rc} · ${s?s.name:''} · ${fmtD(dup.invoiceDate)}${dup.status==='CANCELLED'?' · cancelled':''}). Check the invoice book and type the right number.`)}
  return n}
/* the last invoice no. typed in this course's invoice book, and the highest number used */
function lastRc(cid){const l=db.payments.filter(p=>p.rc&&payCourse(p)===cid);if(!l.length)return null;const at=p=>p.rcAt||p.entryAt||0;
  return{last:l.reduce((a,p)=>at(p)>=at(a)?p:a),hi:l.reduce((a,p)=>(+rcKey(p.rc)>+rcKey(a.rc)?p:a))}}
/* roles that hold a permission, for notifications */
const rolesWith=perm=>['Super Admin','Trust Admin',...STAFF_ROLES.filter(r=>(db.roles[r]||[]).includes(perm)&&!(r==='Clerk'&&PRINCIPAL_ONLY.includes(perm)))];
/* batch = the student's 2-year course batch, typed by the clerk on every invoice, e.g. 2025-27 */
const courseYears=cid=>(course(cid)||{}).years||2;
const batchLabel=(cid,y)=>`${y}-${String(+y+courseYears(cid)).slice(2)}`;
const defaultBatch=s=>s&&s.admissionYear?batchLabel(s.course,s.admissionYear):'';
/* batch dropdown: 8 years back to 2 years ahead, newest first */
function batchOptions(cid){const y=+today().slice(0,4);const out=[];for(let a=y+1;a>=y-8;a--)out.push(batchLabel(cid,a));return out}
const batchOf=p=>p.batch||defaultBatch(stu(p.studentId));
function cleanBatch(v){const t=String(v||'').replace(/\s+/g,'').replace(/[–—\/]/g,'-');
  const m=t.match(/^(20\d{2})-(\d{2}|20\d{2})$/);if(!m)throw new Error('Enter the batch like 2025-27');
  const a=+m[1],b=m[2].length===4?+m[2]:Math.floor(a/100)*100+(+m[2]);if(!(b>a&&b-a<=5))throw new Error('Batch end year must be after the start year, e.g. 2025-27');
  return`${a}-${String(b).slice(2)}`}
function recordPayment(s,o){
  /* o: {sem, mode, amount(paise), invoiceDate?, chequeNo?, bank?, chequeDate?, upiRef?, providerTxnId?, note?, paidAt?} */
  const sm=semSummary(s,o.sem);
  if(!(o.amount>0))throw new Error('Enter an amount greater than zero');
  if(o.amount>sm.due)throw new Error(`Amount is more than the semester ${o.sem} due (${inr(sm.due)})`);
  if(college().verifyFirst)throw new Error('Enter this payment for verification');
  if(!PAY_MODES.includes(o.mode))throw new Error('Choose a payment mode');
  /* the office types the invoice no. from the invoice book */
  const rc=rcCheck(o.rc,s.course);
  const entryAt=Date.now();
  const invoiceDate=o.mode==='UPI'?upiInvoiceDate(o.paidAt||entryAt):o.invoiceDate;
  if(!validIso(invoiceDate))throw new Error('Choose a valid invoice date');
  if(o.mode!=='CASH'&&((o.expenseItems||[]).length||o.cih))throw new Error('Expense and cash in hand are only for cash');
  if(sum(o.expenseItems||[],x=>x.amount)+(o.cih||0)>o.amount)throw new Error(`Expense + cash in hand is more than the fee amount (${inr(o.amount)})`);
  const u=cur();
  const p={id:uid('p'),studentId:s.id,sem:o.sem,mode:o.mode,amount:o.amount,invoiceDate,entryAt,paidAt:o.paidAt||entryAt,
    chequeNo:o.chequeNo||'',bank:o.bank||'',chequeDate:o.chequeDate||'',upiRef:o.upiRef||'',providerTxnId:o.providerTxnId||'',note:o.note||'',
    batch:o.batch||defaultBatch(s),reason:o.reason||'',category:o.category||'',status:'SUCCESS',cancelReason:'',rc,depositId:'',by:u.name,byId:u.id,dateEdits:[]};
  p.rcAt=entryAt;p.rcBy=u.name;p.rcById=u.id;if(u.signId)p.signId=u.signId; /* the invoice keeps the signature of the staff member who issued it */
  if(o.mode==='CASH'){if((o.expenseItems||[]).length)p.expenseItems=o.expenseItems;if(o.cih>0)p.cih=o.cih}
  db.payments.push(p);
  log('Payment recorded','Payment',p.rc,null,{student:s.enrol,batch:p.batch,sem:p.sem,mode:p.mode,amount:inr(p.amount),invoiceDate:fmtD(p.invoiceDate),
    ...(payExp(p)?{expense:inr(payExp(p))}:{}),...(payCih(p)?{cashInHand:inr(payCih(p))}:{}),...(payExp(p)||payCih(p)?{toBank:inr(payToBank(p))}:{})});
  return p;
}
function cancelPayment(p,reason){
  need('fees.cancel','cancel invoices');
  reason=capText(reason,'Reason',200);if(reason.length<4)throw new Error('Write the reason for cancelling (at least 4 characters)');
  if(p.status!=='SUCCESS')throw new Error('Only a successful invoice can be cancelled');
  if(p.depositId)throw new Error('This money is already marked as deposited. Undo the deposit first.');
  if(cihLocked(p))throw new Error('The cash in hand of this invoice is already used for an expense or deposited. Cancel that expense or undo that deposit first.');
  p.status='CANCELLED';p.cancelReason=reason;p.cancelledAt=Date.now();p.cancelledBy=cur().name;
  log('Invoice cancelled','Payment',p.rc,{status:'SUCCESS'},{status:'CANCELLED',reason});
}
function editInvoiceDate(kind,rec,iso){
  need('fees.editdate','change invoice dates');
  if(!validIso(iso))throw new Error('Choose a valid date');
  if(kind==='p'&&rec.mode==='UPI')throw new Error('UPI invoice date is fixed (payment date + 1 day)');
  if(kind==='p'&&rec.status!=='SUCCESS')throw new Error('A cancelled invoice cannot be changed');
  if(kind==='p'&&cihLocked(rec))throw new Error('The cash in hand of this invoice is already used or deposited, so its date stays as it is');
  const field=kind==='p'?'invoiceDate':'date';const old=rec[field];if(old===iso)return false;
  rec[field]=iso;(rec.dateEdits=rec.dateEdits||[]).push({at:Date.now(),from:old,to:iso,by:cur().name});
  log('Invoice date changed',kind==='p'?'Payment':'Expense',kind==='p'?rec.rc:rec.ref,{date:fmtD(old)},{date:fmtD(iso)},'Invoice regenerated');
  return true;
}

/* ---------- enrolment numbers BED25-001 ---------- */
function nextEnrol(courseId,year){const k=courseId+String(year).slice(2);const n=(db.counters.enrol[k]||0)+1;db.counters.enrol[k]=n;return`${k}-${pad(n,3)}`}
function tempPassword(){const A='ABCDEFGHJKLMNPQRSTUVWXYZ',a='abcdefghjkmnpqrstuvwxyz',d='23456789',sy='@#$%&*!';const pick=s=>s[Math.floor(Math.random()*s.length)];
  let p=[pick(A),pick(a),pick(d),pick(sy)];const all=A+a+d+sy;while(p.length<10)p.push(pick(all));return p.sort(()=>Math.random()-.5).join('')}
/* due date of semester n: odd semesters fall in the admission's academic year (Jul-Dec), even ones in Jan-Jun of the next calendar year */
function defaultDue(courseId,year,n){const d=db.settings.dueDates[courseId]||[];const md=d[n-1]||'';if(!/^\d{2}-\d{2}$/.test(md))return'';const [m,dd]=md.split('-').map(Number);const y=+year+Math.floor((n-1)/2)+(m<7?1:0);return`${y}-${pad(m)}-${pad(dd)}`}
function makeStudent(d){
  const s={id:uid('s'),enrol:d.enrol||nextEnrol(d.course,d.admissionYear),name:d.name,gender:d.gender||'',dob:d.dob||'',phone:d.phone||'',email:d.email||'',address:d.address||'',photo:d.photo||'',
    course:d.course,admissionYear:+d.admissionYear,sem:+d.sem||1,ref:d.ref||'',refId:d.refId||'',category:d.category||'General',funding:d.funding||'CASH',scholarshipNote:d.scholarshipNote||'',status:d.status||'ACTIVE',
    createdBy:d.createdBy||'System',createdAt:d.createdAt||Date.now(),
    fees:semsOf(d.course).map(n=>({sem:n,amount:d.fees?d.fees[n-1]:(db.settings.feeDefault[d.course]||[])[n-1]||0,due:d.dues?d.dues[n-1]:defaultDue(d.course,d.admissionYear,n)}))};
  if(!fundingApplies(s.category))s.funding='CASH';
  return s;
}
/* enrolment no. is typed by the office (change 1): letters, numbers, - and /, unique among students and logins */
const ENROL_RE=/^EN\d{8}$/;
function readEnrol(v,s){
  const en=capText(v,'Enrolment no.',20).toUpperCase();if(!en)throw new Error('Enter the enrolment no.');
  /* change 20: the college's format, e.g. EN24022032 = EN + 8 digits. An old number that is not changed is kept as it is. */
  if(!(s&&s.enrol&&s.enrol.toUpperCase()===en)&&!ENROL_RE.test(en))throw new Error('Enrolment no.: EN followed by 8 digits, e.g. EN24022032');
  if(db.students.some(x=>x!==s&&x.enrol.toUpperCase()===en))throw new Error('This enrolment no. is already used by another student');
  return en;
}

/* ---------- admission references (change 2): each name is saved once with an id and picked from a list next time ---------- */
const refClean=n=>String(n||'').trim().replace(/\s+/g,' ');
const refKey=n=>refClean(n).toLowerCase();
const refById=id=>(db.refs||[]).find(r=>r.id===id);
const refByName=n=>{const k=refKey(n);return k?(db.refs||[]).find(r=>refKey(r.name)===k):null};
/* returns the saved reference for this name, creating it the first time the name is used */
function refEnsure(name,by){
  const n=refClean(name);if(!n)return null;let r=refByName(n);if(r)return r;
  db.counters.ref=(db.counters.ref||0)+1;r={id:'REF'+pad(db.counters.ref,3),name:n,createdAt:Date.now(),createdBy:by||'System'};db.refs.push(r);return r;
}
/* builds the list from the names already on students (old data, seed) and links every student to its reference id */
function syncRefs(){db.refs=Array.isArray(db.refs)?db.refs:[];db.students.forEach(s=>{const r=refEnsure(s.ref,s.createdBy||'Imported');s.refId=r?r.id:'';s.ref=r?r.name:''})}
const refCount=id=>db.students.filter(s=>s.refId===id).length;

/* ---------- change 5: example cash in hand, so the screens show how it works ----------
   The fee registers have no cash-in-hand column, so for the demo a few cash invoices per course get one, in a fixed,
   repeatable way (marked demoSplit:true): up to 6 students per course, spread over the dates; 2 of them also have an
   "expense now" part. Then expenses are paid from cash in hand (oldest student money first) and one student's money
   left is deposited to the bank in that student's name; the rest stays in cash in hand.
   Only cash invoices not yet marked as deposited are used, so bank deposits already made do not change. Bills: none. */
const DEMO_CIH=[500000,1000000,1500000,300000,800000,500000];
const DEMO_EXP_NOW={1:'Practical file printing for the class',4:'University exam form fees'};
const DEMO_SPENDS=[[['Stationery and printing for the office',350000]],[['Water cooler repair',400000],['Electrician charges',200000]],
  [['Annual function decoration',450000]],[['Guest lecture: tea and refreshments',250000]],[['Exam hall arrangements: seating charts and bell',300000]]];
function seedCashDemo(){
  const by=db.users.find(u=>u.id==='u_clerk')||db.users.find(u=>u.role==='Clerk')||{name:'Accounts Clerk',id:''};const T=today();let count=0;
  const at=d=>Date.parse(d+'T15:30:00+05:30');
  db.courses.filter(c=>institution(c.inst).cashBook).forEach(c=>{
    const seen=new Set();
    const cands=db.payments.filter(p=>p.status==='SUCCESS'&&p.mode==='CASH'&&payCourse(p)===c.id&&!(p.expenseItems||[]).length&&!p.cih&&!p.depositId&&p.amount>=1000000&&p.invoiceDate<=T)
      .sort(lotOrder).filter(p=>!seen.has(p.studentId)&&seen.add(p.studentId));
    if(cands.length<2)return;
    const k=Math.min(DEMO_CIH.length,cands.length);const picks=[...Array(k).keys()].map(i=>cands[Math.floor(i*cands.length/k)]);
    picks.forEach((p,i)=>{const exp=DEMO_EXP_NOW[i]?200000:0;
      if(exp){p.expenseItems=[{amount:exp,reason:DEMO_EXP_NOW[i],doc:null}];if(!p.reason)p.reason=DEMO_EXP_NOW[i]}
      p.cih=Math.min(DEMO_CIH[i],p.amount-exp);p.demoSplit=true;count++});
    /* expenses: each one a couple of days after a later invoice, never more than what is in hand on that date */
    DEMO_SPENDS.forEach((lines,j)=>{const lot=picks[Math.min(j+1,picks.length-1)];let d=addDays(lot.invoiceDate,2+j);if(d>T)d=T;
      const want=sum(lines,l=>l[1]);const have=cihBalance(c.id,d);if(have<want)return;
      const spent=sum(cashbox().spends.filter(x=>x.course===c.id),x=>x.amount);if(spent+want>sum(picks,payCih)*(picks.length>=5?.6:.4))return; /* keep enough in hand (two students) so a deposit can be shown */
      cashbox().spends.push({id:uid('x'),ref:nextCashRef('EXP'),course:c.id,date:d,items:lines.map(([reason,amount])=>({amount,reason,doc:null})),amount:want,alloc:cihAllocate(c.id,d,want),by:by.name,byId:by.id,at:at(d),status:'ACTIVE',demo:true})});
    /* one bank deposit: the whole money left of the second-newest student, in that student's name */
    const open=picks.filter(p=>cihLeft(p)>0).sort(lotOrder);const dl=open.length>1?open[open.length-2]:null;
    if(dl){let d=addDays(dl.invoiceDate,7);if(d>T)d=T;const spentAfter=cashbox().spends.filter(x=>x.course===c.id).map(x=>x.date).sort().pop();if(spentAfter&&d<spentAfter)d=spentAfter;
      const amt=cihLeft(dl);db.deposits.push({id:uid('d'),ref:nextCashRef('DEP'),type:'CASH',course:c.id,periodFrom:dl.invoiceDate,periodTo:dl.invoiceDate,total:amt,feeTotal:0,cihTotal:amt,count:1,depositedOn:d,bankRef:'SBI slip '+(60100+count),cihLines:[{pid:dl.id,amount:amt}],by:by.name,byId:by.id,at:at(d)+3600e3,demo:true})}
  });
  return count;
}

/* ---------- sample data: two institutions, made-up names only ---------- */
const SAMPLE_NAMES=[['Riya Joshi','F'],['Hardik Patel','M'],['Kinjal Prajapati','F'],['Mehul Chaudhary','M'],['Nirali Desai','F'],['Jignesh Rabari','M'],['Pooja Solanki','F'],['Ankit Thakor','M'],['Bhumi Modi','F'],['Kaushal Vaghela','M'],
  ['Dhara Shah','F'],['Nikunj Parmar','M'],['Foram Raval','F'],['Ravi Makwana','M'],['Krupa Trivedi','F'],['Vishal Dabhi','M'],['Sneha Panchal','F'],['Darshan Zala','M'],['Hetal Barot','F'],['Sagar Vankar','M'],
  ['Aesha Mehta','F'],['Parth Bhatt','M'],['Janvi Soni','F'],['Yash Gohil','M'],['Mansi Pandya','F'],['Chirag Limbachiya','M'],['Drashti Kothari','F'],['Meet Suthar','M'],['Avani Jadav','F'],['Tushar Nayak','M']];
const SAMPLE_CATS=['General','OBC','SC','General','EWS','ST','OBC','SC','General','ST'];
const SAMPLE_TOWNS=['Mahesana','Visnagar','Unjha','Kadi','Patan'];

function sampleStudent(i,courseId,yNow){
  const [name,gender]=SAMPLE_NAMES[i];const yr=i%2?yNow-1:yNow;const cat=SAMPLE_CATS[i%SAMPLE_CATS.length];
  const sch=(cat==='SC'||cat==='ST')&&i%2===0;
  return makeStudent({name,gender,dob:`${2000+(i%5)}-${pad(1+i%12)}-${pad(3+i%25)}`,phone:'98'+String(25000000+i*7919).padStart(8,'0'),
    email:name.toLowerCase().replace(/\s+/g,'.')+'@example.com',address:SAMPLE_TOWNS[i%5]+', Gujarat',course:courseId,admissionYear:yr,sem:yr===yNow?1:3,
    category:cat,funding:sch?'SCHOLARSHIP':'CASH',scholarshipNote:sch?'Government post-matric scholarship':'',createdBy:'System',createdAt:Date.now()-(40-i)*864e5});
}

/* one sample payment, already invoiced (or still waiting, for BHMS) */
function samplePayment(s,sem,mode,amount,daysAgo,by,extra={}){
  const inst=institution(course(s.course).inst);
  const ts=Date.now()-daysAgo*864e5-3600e3*(1+daysAgo%5);
  const paid=addDays(today(),-daysAgo);
  const p={id:uid('p'),studentId:s.id,sem,mode,amount,invoiceDate:mode==='UPI'&&!inst.verifyFirst?upiInvoiceDate(ts):paid,entryAt:ts,paidAt:ts,
    chequeNo:'',bank:'',chequeDate:'',upiRef:'',providerTxnId:'',note:'',status:'SUCCESS',cancelReason:'',rc:'',depositId:'',evidence:null,
    batch:defaultBatch(s),by:by.name,byId:by.id,dateEdits:[],...extra};
  if(mode==='CHEQUE'){p.chequeNo=String(100200+db.payments.length);p.bank='State Bank of India';p.chequeDate=paid}
  if(mode==='UPI'||mode==='BANK')p.upiRef='SAMPLE'+String(400000+db.payments.length);
  if(p.status==='SUCCESS'){
    p.rc=inst.verifyFirst?`${inst.receiptPrefix}/${inst.year.slice(2)}/${pad(inst.nextInvoice++,4)}`:pad(db.nextSampleRc++,4);
    p.rcAt=ts;p.rcBy=by.name;p.rcById=by.id;
  }
  db.payments.push(p);return p;
}

/* sample invoices are numbered oldest first, like a real invoice book */
function numberByDate(){
  const issued=db.payments.filter(p=>p.rc).sort((a,b)=>a.entryAt-b.entryAt);
  const numbers={};
  issued.forEach(p=>{const i=course(stu(p.studentId).course).inst;(numbers[i]=numbers[i]||[]).push(p.rc)});
  Object.values(numbers).forEach(l=>l.sort());
  issued.forEach(p=>p.rc=numbers[course(stu(p.studentId).course).inst].shift());
}

function sampleLogin(id,role,name,username,extra={}){
  return{id,role,name,username,email:username+'@example.com',phone:'',password:DEMO_PASSWORD,mustChange:false,active:true,lastLoginAt:0,...extra};
}

function seed(){
  _seed=11;const T=today();const Y=+T.slice(0,4);const yNow=+T.slice(5,7)>=7?Y:Y-1;
  const fees=(n,amount)=>Array(n).fill(amount);
  const dues=n=>Array.from({length:n},(_,i)=>i%2?'04-30':'11-15');
  db={ver:DB_VER,
    institutions:INSTITUTION_LIST(),
    courses:[
      {id:'BED',inst:'NPCTE',name:'B.Ed',semesters:4,years:2,active:true,acct:'710'},
      {id:'MED',inst:'NPCTE',name:'M.Ed',semesters:4,years:2,active:true,acct:'953'},
      {id:'BHMS',inst:'BHMS',name:'BHMS',semesters:9,years:5,active:true,acct:''}],
    settings:{feeDefault:{BED:fees(4,3000000),MED:fees(4,3000000),BHMS:fees(9,4000000)},
      dueDates:{BED:dues(4),MED:dues(4),BHMS:dues(9)},reminderDays:7,
      flags:{fundingAllCategories:false,lateFee:false},
      mail:{mode:'demo',fromName:'Karve Trust Accounts',replyTo:'accounts@example.com',sendReceipts:true},
      sound:true},
    roles:DEFAULT_ROLES(),
    users:[
      sampleLogin('u_admin','Super Admin','Agency Admin','admin'),
      sampleLogin('u_trust','Trust Admin','Trust Office','trustadmin'),
      sampleLogin('u_view','Trust Viewer','Trust Member','trustview'),
      sampleLogin('u_prin','Principal','Principal, NPCTE','principal',{inst:'NPCTE',courses:['BED','MED']}),
      sampleLogin('u_clerk','Clerk','Accounts Clerk','clerk',{inst:'NPCTE',courses:['BED','MED']}),
      sampleLogin('u_bprin','Principal','Principal, BHMS','bhmsprincipal',{inst:'BHMS',courses:['BHMS']}),
      sampleLogin('u_bclerk','Clerk','BHMS Clerk','bhmsclerk',{inst:'BHMS',courses:['BHMS']})],
    students:[],refs:[],payments:[],deposits:[],reminders:[],notifs:[],audit:[],events:[],outbox:[],enquiries:[],
    cashbox:{spends:[],deposits:[]},counters:{enrol:{},exp:1,ref:0},nextSampleRc:1001,signs:[]};
  if(typeof sampleSigns==='function')sampleSigns(); /* sample (dummy) signatures for the starting logins */

  /* students: B.Ed 0-12, M.Ed 13-19, BHMS 20-29 */
  SAMPLE_NAMES.forEach((_,i)=>db.students.push(sampleStudent(i,i<13?'BED':i<20?'MED':'BHMS',yNow)));

  const user=id=>db.users.find(u=>u.id===id);
  const clerk=user('u_clerk'),bclerk=user('u_bclerk');
  db.students.forEach((s,i)=>{
    const npcte=course(s.course).inst==='NPCTE';
    const by=npcte?clerk:bclerk;
    const full=semFee(s,1).amount;
    const modes=npcte?['CASH','CHEQUE','UPI']:['CASH','CHEQUE','UPI','BANK'];
    const mode=modes[i%modes.length];
    if(i%7!==6){
      /* BHMS: the last few entries are still waiting for verification */
      const waiting=!npcte&&i%3===0;
      samplePayment(s,1,mode,i%4===3?full/2:full,1+i%20,by,waiting?{status:'PENDING'}:{});
    }
    if(s.sem===3)samplePayment(s,2,modes[(i+1)%modes.length],semFee(s,2).amount,60+i,by);
  });
  numberByDate();
  const cancelled=db.payments.find(p=>p.mode==='CASH'&&p.status==='SUCCESS');
  if(cancelled)samplePayment(stu(cancelled.studentId),cancelled.sem,'CASH',500000,9,clerk,{status:'CANCELLED',cancelReason:'Entered twice by mistake',cancelledAt:Date.now()-8*864e5,cancelledBy:clerk.name,rc:pad(db.nextSampleRc++,4)});

  /* an older deposit, so the cash report shows both deposited and pending money */
  const old=db.payments.filter(p=>p.status==='SUCCESS'&&p.mode==='CASH'&&institution(course(stu(p.studentId).course).inst).cashBook&&diffDays(today(),p.invoiceDate)>40);
  if(old.length){const dp={id:uid('d'),type:'CASH',periodFrom:old.map(p=>p.invoiceDate).sort()[0],periodTo:addDays(today(),-41),total:sum(old,payToBank),depositedOn:addDays(today(),-40),bankRef:'SBI slip 55821',by:clerk.name,at:Date.now()-40*864e5,count:old.length};db.deposits.push(dp);old.forEach(p=>p.depositId=dp.id)}
  seedCashDemo(); /* example cash in hand (only where the institution keeps a cash book) */

  log('Sample data loaded','System','',null,null,`${db.students.length} students, ${db.payments.length} payments`);
  syncRefs();
}
