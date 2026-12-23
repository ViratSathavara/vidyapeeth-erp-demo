/* =====================================================================
   Verify first, then invoice (BHMS).

     1. A staff member records what was paid and how, with a photo of the
        bank receipt or a screenshot of the payment.
     2. The entry waits under "To verify". It does not reduce the due yet.
     3. A staff member checks the evidence and verifies it. The system gives
        the next invoice number and the college's invoice is ready.
        A wrong entry is rejected with a reason and stays in the records.
   ===================================================================== */
const EVIDENCE_MAX=350*1024;
const EVIDENCE_REQUIRED=mode=>mode!=='CASH';

const pendingPays=()=>vPayments().filter(p=>p.status==='PENDING').sort((a,b)=>a.entryAt-b.entryAt);
const pendingAmount=(studentId,sem)=>sum(db.payments.filter(p=>p.studentId===studentId&&p.sem===sem&&p.status==='PENDING'),p=>p.amount);
/* what can still be entered for a semester: the due, less what is already waiting to be verified */
const openDue=(s,sem)=>semSummary(s,sem).due-pendingAmount(s.id,sem);

function takeInvoiceNo(){
  const inst=college();
  const no=inst.nextInvoice||1;
  inst.nextInvoice=no+1;
  return`${inst.receiptPrefix}/${inst.year.slice(2)}/${pad(no,4)}`;
}

/* ---------- 1. the entry form ---------- */
function evidenceForm(s,m,mode){
  const T=today();
  const open=openDue(s,m.sem);
  if(open<=0)return`<p class="note">The whole due of semester ${m.sem} is already waiting to be verified.</p>`;
  const chequeFields=mode==='CHEQUE'?F('chequeNo','Cheque no.',{req:true,attrs:'inputmode="numeric" maxlength="6"'})+F('bank','Bank',{req:true,attrs:'maxlength="60"'})+F('chequeDate','Cheque date',{type:'date',val:T,req:true}):'';
  const refFields=mode==='UPI'||mode==='BANK'?F('upiRef',mode==='UPI'?'UPI transaction ID (UTR)':'Bank reference (UTR)',{req:true,attrs:'maxlength="30" autocomplete="off"'}):'';
  return`<form data-form="evidence" data-mode="${mode}" class="form">
    ${F('amount','Tuition fee amount (₹)',{val:open/100,req:true,attrs:`inputmode="decimal" max="${open/100}"`})}
    ${batchField(s)}
    ${F('paidOn','Paid on',{type:'date',val:T,req:true,attrs:`max="${T}"`})}
    ${chequeFields}${refFields}
    <div class="field span">
      <span class="label">${mode==='CASH'?'Bank / cash receipt photo (optional)':'Receipt photo or payment screenshot *'}</span>
      <div id="evidencePick">${evidencePick()}</div>
    </div>
    ${F('note','Remarks (optional)',{span:1,attrs:'maxlength="200"'})}
    <p class="note span">The invoice number is given automatically when the payment is verified.</p>
    <div class="actions span"><button class="btn primary big">Save for verification</button></div>
  </form>`;
}
function evidencePick(){
  const d=ui.evidence;
  return`${d?`<div class="evidence-chip">${d.type==='application/pdf'?'<span class="pill">PDF</span>':`<img src="${E(d.data)}" alt="Attached evidence">`}<span>${E(d.name)}</span><button type="button" class="btn sm" data-act="evidenceDrop">Remove</button></div>`:''}
    <label class="btn sm"><input type="file" accept="image/*,application/pdf" data-change="evidence" class="sr"> ${d?'Choose another':'Attach file'}</label>`;
}
const redrawEvidence=()=>{const box=$('#evidencePick');if(box)box.innerHTML=evidencePick()};
ACT.evidenceDrop=()=>{ui.evidence=null;redrawEvidence()};

/* photos are shrunk before saving, so the browser store does not fill up */
CHG.evidence=el=>{
  const file=el.files&&el.files[0];if(!file)return;
  const keep=(name,type,data)=>{
    if(data.length*.75>EVIDENCE_MAX){toast('This file is too large. Attach a smaller photo.',true);return}
    ui.evidence={name,type,data};redrawEvidence();
  };
  if(file.type==='application/pdf'){
    const reader=new FileReader();reader.onload=()=>keep(file.name,file.type,reader.result);reader.readAsDataURL(file);return;
  }
  if(!/^image\//.test(file.type))throw new Error('Attach a photo, a screenshot or a PDF');
  const img=new Image(),url=URL.createObjectURL(file);
  img.onload=()=>{
    const scale=Math.min(1,1400/Math.max(img.width,img.height));
    const c=document.createElement('canvas');c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale);
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    URL.revokeObjectURL(url);
    keep(file.name.replace(/\.[^.]+$/,'')+'.jpg','image/jpeg',c.toDataURL('image/jpeg',.72));
  };
  img.onerror=()=>{URL.revokeObjectURL(url);toast('Could not read this image',true)};
  img.src=url;
};

FORM.evidence=(f,d)=>{
  need('fees.collect','collect fees');
  const mode=f.dataset.mode;
  if(!college().verifyFirst||!PAY_MODES.includes(mode))throw new Error('Choose a payment mode');
  const s=stu(ui.col.sid);if(!s||s.status!=='ACTIVE')throw new Error('Choose an active student');
  guardStudent(s.id);
  const sem=ui.col.sem,open=openDue(s,sem);
  const amount=toPaise(d.amount);
  if(!(amount>0))throw new Error('Enter the amount');
  if(amount>open)throw new Error(`Amount is more than the semester ${sem} balance (${inr(open)})`);
  if(!validIso(d.paidOn)||d.paidOn>today())throw new Error('Choose the date it was paid (not in the future)');

  const extra={chequeNo:'',bank:'',chequeDate:'',upiRef:''};
  if(mode==='CHEQUE'){
    extra.chequeNo=String(d.chequeNo||'').trim();
    if(!/^\d{6}$/.test(extra.chequeNo))throw new Error('Cheque no. must be 6 digits');
    extra.bank=capText(d.bank,'Bank',60);if(!extra.bank)throw new Error('Enter the bank name');
    if(!validIso(d.chequeDate))throw new Error('Enter the cheque date');
    extra.chequeDate=d.chequeDate;
  }
  if(mode==='UPI'||mode==='BANK'){
    extra.upiRef=cleanUtr(d.upiRef);
  }
  if(EVIDENCE_REQUIRED(mode)&&!ui.evidence)throw new Error('Attach the receipt photo or payment screenshot');

  const now=Date.now(),u=cur();
  const p={id:uid('p'),studentId:s.id,sem,mode,amount,invoiceDate:d.paidOn,entryAt:now,paidAt:Date.parse(d.paidOn+'T12:00:00+05:30'),
    ...extra,note:capText(d.note,'Remarks',200),batch:cleanBatch(d.batch),status:'PENDING',rc:'',cancelReason:'',depositId:'',
    evidence:ui.evidence||null,by:u.name,byId:u.id,dateEdits:[]};
  db.payments.push(p);
  if(!save()){db.payments.pop();throw new Error('Not enough browser storage for this file. Attach a smaller photo.')}
  log('Payment entered for verification','Payment',p.id,null,{student:s.enrol,sem,mode,amount:inr(amount)});
  notify('confirm',`Payment to verify · ${s.name}`,`${inr(amount)} · semester ${sem} · ${modeName(mode)}`,{roles:rolesWith('fees.confirm'),sid:s.id,staff:'fees',tab:'verify',tone:'warn'});
  ui.evidence=null;save();closeLayer();renderPage();toast('Saved. It is now waiting for verification.');
};

function cleanUtr(value){
  const utr=String(value||'').replace(/\s+/g,'').toUpperCase();
  if(!/^[A-Z0-9]{6,30}$/.test(utr))throw new Error('Transaction ID / UTR: 6 to 30 letters and numbers');
  const dup=db.payments.find(p=>p.upiRef===utr&&p.status!=='CANCELLED');
  if(dup)throw new Error(`This transaction ID is already entered (${stu(dup.studentId).name})`);
  return utr;
}

/* ---------- 2. the list of entries waiting ---------- */
function feeVerify(){
  need('fees.view');
  const list=pendingPays();
  return`<div class="panel"><h2>Payments to verify ${pill(list.length+' waiting',list.length?'warn':'good')}</h2>
    <p class="note" style="margin:0 0 12px">Check the evidence against the bank statement or cash book, then verify. The invoice is issued with the next number.</p>
    <div class="tablewrap"><table><thead><tr><th>Entered</th><th>Student</th><th>Sem</th><th>Mode</th><th class="num">Amount</th><th>Evidence</th><th>Entered by</th><th></th></tr></thead><tbody>
    ${list.map(p=>{const s=stu(p.studentId);return`<tr>
      <td><small>${fmtT(p.entryAt)}</small></td>
      <td><button class="lnk" data-act="openStudent" data-id="${E(s.id)}"><b>${E(s.name)}</b></button><small class="muted mono" style="display:block">${E(s.enrol)}</small></td>
      <td>${p.sem}</td><td>${modePill(p.mode)}</td><td class="num amt">${inr(p.amount)}</td>
      <td>${p.evidence?pill('Attached','good'):pill('None','warn')}</td><td><small>${E(p.by)}</small></td>
      <td><button class="btn sm primary" data-act="reviewPay" data-id="${E(p.id)}">Review</button></td></tr>`}).join('')||'<tr><td colspan="8" class="empty">Nothing is waiting.</td></tr>'}
    </tbody></table></div></div>`;
}

/* ---------- 3. review, verify or reject ---------- */
function reviewPayment(p){
  const s=stu(p.studentId);
  const row=(k,v)=>`<div class="rline"><span>${k}</span><b>${v}</b></div>`;
  const canDecide=p.status==='PENDING'&&can('fees.confirm');
  const evidence=!p.evidence?'<p class="note">No file attached.</p>'
    :p.evidence.type==='application/pdf'?`<button class="btn" data-act="evidenceOpen" data-id="${E(p.id)}">Open ${E(p.evidence.name)}</button>`
    :`<img class="evidence-full" src="${E(p.evidence.data)}" alt="Payment evidence for ${E(s.name)}">`;
  drawer(`<button class="btn x" data-act="close">Close</button>
    <h2>${p.status==='PENDING'?'Verify payment':'Payment entry'}</h2>
    <div class="panel" style="margin-top:12px">
      ${row('Student',E(s.name)+' · '+E(s.enrol))}${row('Semester',p.sem+' · Batch '+E(batchOf(p)))}${row('Amount',inr(p.amount))}
      ${row('Mode',E(modeName(p.mode)))}${row('Paid on',fmtD(p.invoiceDate))}
      ${p.chequeNo?row('Cheque',E(p.chequeNo+' · '+p.bank+' · '+fmtD(p.chequeDate))):''}
      ${p.upiRef?row('UTR',`<span class="mono">${E(p.upiRef)}</span>`):''}
      ${p.note?row('Remarks',E(p.note)):''}${row('Entered by',E(p.by)+' · '+fmtT(p.entryAt))}
      ${p.status==='CANCELLED'?row('Rejected',E(p.cancelReason)):''}
    </div>
    <h3>Evidence</h3>${evidence}
    ${canDecide?`<div class="actions" style="margin-top:16px"><button class="btn primary big" data-act="verifyPay" data-id="${E(p.id)}">Verify and issue invoice</button><button class="btn danger" data-act="rejectAsk" data-id="${E(p.id)}">Reject</button></div>`:''}`,false,'Payment entry');
}
const payRecord=id=>{const p=db.payments.find(x=>x.id===id);if(!p)throw new Error('Payment not found');guardStudent(p.studentId);return p};
ACT.reviewPay=el=>{need('fees.view');reviewPayment(payRecord(el.dataset.id))};
ACT.evidenceOpen=el=>{need('fees.view');const d=payRecord(el.dataset.id).evidence;download(d.name,Uint8Array.from(atob(d.data.split(',')[1]),c=>c.charCodeAt(0)),d.type)};

function verifyPayment(p){
  need('fees.confirm','verify payments');
  if(p.status!=='PENDING')throw new Error('This payment is already dealt with');
  const s=stu(p.studentId);
  if(p.amount>semSummary(s,p.sem).due)throw new Error('This semester no longer has that much due. Reject the entry.');
  const u=cur();
  p.status='SUCCESS';p.rc=takeInvoiceNo();p.invoiceDate=today();
  p.rcAt=Date.now();p.rcBy=u.name;p.rcById=u.id;p.verifiedBy=u.name;p.verifiedAt=p.rcAt;
  if(u.signId)p.signId=u.signId;
  log('Payment verified','Payment',p.rc,{status:'PENDING'},{status:'SUCCESS',student:s.enrol,amount:inr(p.amount)});
  if(db.settings.mail.sendReceipts)queueMail({kind:'receipt',paymentId:p.id,studentId:s.id,to:[s.email],subject:`Fee invoice ${p.rc} - ${college().short}`});
  notify('payment',`Verified · ${s.name}`,`${inr(p.amount)} · invoice ${p.rc}`,{roles:rolesWith('fees.view'),sid:s.id,staff:'fees',tab:'receipts',tone:'good'});
  return p;
}
ACT.verifyPay=el=>{
  const p=verifyPayment(payRecord(el.dataset.id));
  save();closeLayer();renderPage();showReceipt(p,true);toast(`Invoice ${p.rc} issued`);
};

ACT.rejectAsk=el=>{
  need('fees.confirm','reject payments');const p=payRecord(el.dataset.id);
  dialog(`<h3>Reject this entry?</h3><p class="muted" style="margin:0 0 10px">${inr(p.amount)} from ${E(stu(p.studentId).name)}. The entry stays in the records with your reason.</p>
    <form data-form="rejectPay" data-id="${E(p.id)}" class="grid" style="gap:10px">${F('reason','Reason (required)',{type:'textarea',req:true,rows:2,attrs:'maxlength="200"'})}
    <div class="actions" style="justify-content:flex-end"><button type="button" class="btn" data-act="closeDialog">Back</button><button class="btn danger">Reject</button></div></form>`,'Reject payment');
};
function rejectPayment(p,reason){
  need('fees.confirm','reject payments');
  if(p.status!=='PENDING')throw new Error('This payment is already dealt with');
  reason=capText(reason,'Reason',200);
  if(reason.length<4)throw new Error('Write the reason (at least 4 characters)');
  p.status='CANCELLED';p.cancelReason='Rejected: '+reason;p.cancelledAt=Date.now();p.cancelledBy=cur().name;
  log('Payment rejected','Payment',p.id,{status:'PENDING'},{status:'CANCELLED',reason});
}
FORM.rejectPay=(f,d)=>{
  rejectPayment(payRecord(f.dataset.id),d.reason);
  save();closeDialog();closeLayer();renderPage();toast('Entry rejected');
};
