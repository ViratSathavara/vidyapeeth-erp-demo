/* Karve Trust rules: institutions, roles, BHMS verification, and the features that were removed. */
const fs=require('fs'),path=require('path');
const A=require('./harness.js');
let pass=0,fail=0;
const ok=(cond,msg)=>{if(cond)pass++;else{fail++;console.log('FAIL',msg)}};
const throws=(fn,re)=>{try{fn()}catch(e){return re.test(e.message)}return false};
/* screen calls fail in Node after the data is saved; only those errors are ignored */
const quiet=fn=>{try{fn()}catch(e){if(!/null|innerHTML|firstElementChild|classList|not a function|dataset|focus/.test(e.message))throw e}};

A.load();
const db=A.db;
const login=(username,inst)=>{const u=db.users.find(x=>x.username===username);A.sesSet(u.id);A.useInstitution(inst||u.inst||'NPCTE');return u};
const today=A.istDate(Date.now());
const studentsOf=inst=>db.students.filter(s=>db.courses.find(c=>c.id===s.course).inst===inst);

/* ---------- institutions are kept apart ---------- */
login('bhmsclerk');
ok(A.vStudents().length===studentsOf('BHMS').length&&A.vStudents().every(s=>s.course==='BHMS'),'BHMS clerk sees only BHMS students');
ok(throws(()=>A.guardStudent(studentsOf('NPCTE')[0].id),/403/),'BHMS clerk cannot open an NPCTE student');
ok(A.SEMS.length===9&&A.PAY_MODES.join()==='CASH,CHEQUE,UPI,BANK','BHMS has 9 semesters and 4 payment modes');
login('clerk');
ok(A.vStudents().every(s=>s.course!=='BHMS'),'NPCTE clerk never sees BHMS students');
ok(A.SEMS.length===4&&A.PAY_MODES.join()==='CASH,CHEQUE,UPI','NPCTE has 4 semesters and no bank transfer mode');

/* ---------- trust roles ---------- */
login('trustadmin','BHMS');
ok(A.vStudents().length===studentsOf('BHMS').length&&A.can('fees.confirm')&&A.can('settings.manage'),'Trust Admin manages every institution');
login('trustview','BHMS');
ok(A.can('students.view')&&A.can('fees.view')&&A.can('audit.view'),'Trust Viewer can look');
ok(['students.edit','fees.collect','fees.confirm','fees.cancel','settings.manage','reminders.send','roles.manage'].every(p=>!A.can(p)),'Trust Viewer cannot change anything');

/* ---------- BHMS: entry, verification, then the invoice ---------- */
login('bhmsclerk');
const student=A.vStudents().find(s=>A.openDue(s,1)>=500000);
const sem=1;
const entry=(extra)=>{
  A.ui.col={q:'',sid:student.id,sem,mode:extra.mode};A.ui.evidence=null;
  const form={dataset:{mode:extra.mode}};
  const data={amount:'1000',batch:'2026-31',paidOn:today,note:'',...extra};
  quiet(()=>A.FORM.evidence(form,data));
};
ok(throws(()=>A.recordPayment(student,{sem,mode:'CASH',amount:100000,invoiceDate:today,rc:'1234'}),/verification/),'BHMS has no direct invoice');
let count=db.payments.length;
ok(throws(()=>entry({mode:'UPI',upiRef:'402200000001'}),/attach|photo|screenshot/i)&&db.payments.length===count,'UPI without a screenshot is refused');

A.ui.col={q:'',sid:student.id,sem,mode:'CASH'};
const dueBefore=A.semSummary(student,sem).due;
entry({mode:'CASH'});
const waiting=db.payments.at(-1);
ok(db.payments.length===count+1&&waiting.status==='PENDING'&&waiting.rc==='','entry is saved as "to verify" without an invoice number');
ok(A.semSummary(student,sem).due===dueBefore,'an unverified payment does not reduce the due');
ok(A.openDue(student,sem)===dueBefore-waiting.amount,'but it cannot be entered a second time');

const next=`BHMS/26-27/${String(A.college().nextInvoice).padStart(4,'0')}`;
quiet(()=>A.verifyPayment(waiting));
ok(waiting.status==='SUCCESS'&&waiting.rc===next&&/^BHMS\/26-27\/\d{4}$/.test(waiting.rc),'verification gives the next BHMS invoice number');
ok(A.semSummary(student,sem).due===dueBefore-waiting.amount,'the due goes down after verification');
ok(A.takeInvoiceNo()!==next,'the number is not given out again');
ok(A.receiptPdf(waiting).startsWith('%PDF')&&A.receiptPdf(waiting).includes('Homoeopathic'),'BHMS invoice carries the BHMS college name');

entry({mode:'CASH'});
const refused=db.payments.at(-1);
quiet(()=>A.rejectPayment(refused,'Money not received'));
ok(refused.status==='CANCELLED'&&refused.rc===''&&/Rejected/.test(refused.cancelReason),'a rejected entry never gets a number');
ok(A.cleanUtr(' 4022 0000 0009 ')==='402200000009','UTR spaces are removed');
ok(throws(()=>A.cleanUtr('12'),/UTR|transaction/i),'a short UTR is refused');

login('trustview','BHMS');
ok(throws(()=>A.verifyPayment(db.payments.find(p=>p.status==='PENDING')),/access/),'Trust Viewer cannot verify');

/* ---------- reminders ---------- */
login('clerk');
const late=A.vStudents().find(s=>A.feeSum(s).payable>0);
const mails=db.outbox.length;
quiet(()=>A.FORM.sendRemind({dataset:{ids:late.id}},{title:'Fee reminder',body:'Please pay your fee.'}));
ok(db.reminders[0].ids[0]===late.id&&db.outbox.length===mails+1&&db.outbox[0].to[0]===late.email,'reminder is kept and emailed to the student');
ok(A.mailtoLink(late,'Fee reminder','Please pay.').startsWith('mailto:'),'the reminder can also be opened in the email app');

/* ---------- removed features stay removed ---------- */
ok(db.users.every(u=>u.role!=='Student')&&db.students.every(s=>!s.userId),'students have no logins');
ok(!db.notices&&!A.viewFees().includes('Notice'),'no notice board');
const page=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
for(const gone of ['viewStudentHome','createOrder','handleUpiWebhook','renderPayPage','viewNotices','NPCTE_VAULT','gateStart','studentPassword']){
  ok(!page.includes(gone),'built page no longer contains '+gone);
}
ok(!fs.existsSync(path.join(__dirname,'..','src','p0_vault.js')),'no data vault in the source');
login('bhmsprincipal');
A.ui.tab.audit='cash';
ok(!A.viewAudit().includes('Cash in hand'),'BHMS has no cash book or expense section');

console.log('pass',pass,'fail',fail);
if(fail)process.exit(1);
