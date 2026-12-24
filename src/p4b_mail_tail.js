const rs=p=>'Rs. '+(Math.round(p||0)/100).toLocaleString('en-IN',{maximumFractionDigits:2});
const pdfBytes=str=>{const u=new Uint8Array(str.length);for(let i=0;i<str.length;i++)u[i]=str.charCodeAt(i)&255;return u};
const fmtSize=n=>n<1024?n+' B':(n/1024).toFixed(1)+' KB';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
/* The PDF is rebuilt from the payment every time it is opened, so an edited invoice date always shows on the invoice.
   NOTE: this browser PDF uses Helvetica (Latin only). The real server PDF embeds Noto Sans Gujarati (spec §1). */
/* amount in words, Indian system (Lakh, Crore): 1500000 paise -> "Rupees Fifteen Thousand Only" */
function inWords(paise){
  const ONE=['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
  const TEN=['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
  const two=n=>n<20?ONE[n]:TEN[Math.floor(n/10)]+(n%10?' '+ONE[n%10]:'');
  const three=n=>(n>=100?ONE[Math.floor(n/100)]+' Hundred'+(n%100?' ':''):'')+(n%100?two(n%100):'');
  const w=n=>{if(!n)return'Zero';const parts=[];const cr=Math.floor(n/1e7),lk=Math.floor(n/1e5)%100,th=Math.floor(n/1e3)%100,rest=n%1000;
    if(cr)parts.push(w(cr)+' Crore');if(lk)parts.push(two(lk)+' Lakh');if(th)parts.push(two(th)+' Thousand');if(rest)parts.push(three(rest));return parts.join(' ')};
  const r=Math.floor(Math.round(paise||0)/100),ps=Math.round(paise||0)%100;
  return'Rupees '+w(r)+(ps?' and '+two(ps)+' Paise':'')+' Only';
}
const longD=iso=>{if(!iso)return'-';const [y,m,d]=String(iso).slice(0,10).split('-');return`${+d} ${MON[+m-1]} ${y}`};
const amt2=p=>(Math.round(p||0)/100).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
/* header text of the printed invoice (college's final design); kept in college().rcpt so it can be changed without code */
const RCPT_DEFAULT=()=>({fullName:"The New Progressive College of Teachers' Education, Mehsana",naac:"Re-Accredited 'B' 2.86 CGPA by NAAC",trustLine:'Run by The New Progressive Education Trust',
  address:"'Pooja' Building, Opp. Municipal Ground, Mehsana - 384 001.",mobCollege:'99982 16718',mobTrust:'90999 20009',email:'hngu163@ngu.ac.in',web:'www.npcte.org',signFor:"For The New Progressive College of Teachers' Education"});
/* The PDF is rebuilt from the payment every time it is opened, so an edited invoice date always shows on the invoice.
   Design: NPCTE-Fee-Invoice-Final.pdf (A4). Fonts are the standard PDF fonts; the Gujarati college name is an image.
   Student copy (email): the bill only, without the mode of payment or office details. */
/* every institution prints its own name and contacts */
const rcptHeader=c=>c.rcpt||RCPT_DEFAULT();
/* numbers and labels of one invoice, shared by the PDF and the on-screen invoice */
function rcptInfo(p,studentCopy){
  const s=stu(p.studentId),c=institution(course(s.course).inst),R=rcptHeader(c);const cancelled=p.status==='CANCELLED';
  const fee=(semFee(s,p.sem)||{}).amount||0;
  const earlier=sum(db.payments.filter(x=>x!==p&&x.studentId===s.id&&x.sem===p.sem&&x.status==='SUCCESS'&&((x.entryAt||0)<(p.entryAt||0)||((x.entryAt||0)===(p.entryAt||0)&&db.payments.indexOf(x)<db.payments.indexOf(p)))),x=>x.amount);
  const paidNow=cancelled?0:p.amount;
  const notes=['Fees once paid are subject to college rules.','Balance due is payable at the college office.','Keep this invoice for your records.'];
  if(cancelled)notes.unshift(`Cancelled on ${longD(istDate(p.cancelledAt))}${p.cancelledBy?' by '+p.cancelledBy:''}: ${p.cancelReason}`);
  if(!studentCopy){
    if(p.mode==='CHEQUE'&&(p.bank||p.chequeDate))notes.push(`Cheque${p.chequeNo?' No. '+p.chequeNo:''}${p.bank?', '+p.bank:''}${p.chequeDate?', dated '+fmtD(p.chequeDate):''}.`);
    if(p.upiRef)notes.push(`${modeName(p.mode)} reference ${p.upiRef}.`);
    if(payExp(p)||payCih(p))notes.push(`Cash split: expense Rs. ${amt2(payExp(p))} · cash in hand Rs. ${amt2(payCih(p))} · to bank Rs. ${amt2(payToBank(p))}.`);
    if(remarksText(p))notes.push('Remarks: '+remarksText(p)); /* change 17: office copy only */
    notes.push(`Entered by ${p.by||'-'} on ${fmtT(p.entryAt)}.`)}
  if((p.dateEdits||[]).length)notes.push('Invoice date changed: '+p.dateEdits.map(x=>`${fmtD(x.from)} → ${fmtD(x.to)} (${x.by})`).join('; ')+'.');
  return{s,c,R,cancelled,fee,earlier,paidNow,balance:Math.max(0,fee-earlier-paidNow),cname:`${course(s.course).name} - Semester ${p.sem}`,
    mode:'By '+modeName(p.mode)+(p.mode==='CHEQUE'&&p.chequeNo?` No. ${p.chequeNo}`:''),payDate:(p.mode==='UPI'||c.verifyFirst)&&p.paidAt?istDate(p.paidAt):p.invoiceDate,notes};
}
/* gIn: draw on a page of a bigger PDF (change 18: all invoices of a list in one PDF) instead of making a file */
function receiptPdf(p,studentCopy=false,gIn){
  const I=rcptInfo(p,studentCopy),{s,c,R,cancelled,fee,earlier,paidNow,balance,cname,mode,payDate}=I;const ts=new Date(p.entryAt||Date.now());
  const stamp=`${ts.getFullYear()}${pad(ts.getMonth()+1)}${pad(ts.getDate())}${pad(ts.getHours())}${pad(ts.getMinutes())}${pad(ts.getSeconds())}`;
  const draw=g=>{
    const own=c.id!=='NPCTE'; /* the crest and Gujarati name images belong to NPCTE only */
    const NAVY=own?c.color:'#2b2c7e',INK='#1f2328',MUT='#6b7280',BOX='#eef0f6',LINE='#d3d6e6',GREY='#6a6a64',L=138,RT=565.3,CX=351.6,W=427.3;
    /* left band with the emblem and NPCTE written upwards */
    g.rect(0,0,112,842,own?c.color:GREY);g.rect(14,24,84,96,'#ffffff');
    if(own)g.text(56,88,c.short[0],{size:44,bold:true,color:c.color,align:'center'});else g.image('logo',18,28,76,88);
    const word=c.short,sz=72,gap=17;let yy=621;[...word].forEach(ch=>{g.textUp(86,yy,ch,{size:sz,bold:true,color:'#ffffff'});yy-=g.width(ch,{size:sz,bold:true})/1.06+gap});
    /* header */
    g.text(L,50,R.naac,{font:'tbi',size:11,color:NAVY});
    [['College',R.mobCollege+' (Mo.)'],['Trust',R.mobTrust+' (Mo.)'],['E-mail',R.email],['Web',R.web]].forEach((r,i)=>{const y=46.5+i*15.5;
      g.text(466.5,y,r[0],{size:9,bold:true,color:NAVY,align:'right'});g.text(469.7,y,':',{size:9,bold:true,color:NAVY});g.text(479.3,y,r[1],{size:9,bold:true,color:NAVY})});
    if(!own)g.image('phone',466.5-g.width('College',{size:9,bold:true})-13,38.6,10,10);
    g.text(CX,120,R.fullName,{font:'tbi',size:15.5,color:NAVY,align:'center'});
    if(!own)g.image('guj',148,128,407.3,20.6);
    g.text(CX,166,R.trustLine,{font:'tbi',size:11,color:INK,align:'center'});
    g.rect(L,176,W,22,NAVY);g.text(CX,191,R.address,{font:'tb',size:10.5,color:'#ffffff',align:'center'});
    /* title */
    g.text(L,254,'Fee',{font:'tb',size:34,color:NAVY});g.text(206,254,'Invoice',{font:'tb',size:34,color:INK});
    if(cancelled)g.text(RT,252,'CANCELLED',{size:13,bold:true,color:'#b42318',align:'right'});
    g.line(L,266,RT,266,NAVY,2.6);
    /* invoice no, date, batch, course */
    [[L,'INVOICE NO.',p.rc],[280,'INVOICE DATE',longD(p.invoiceDate)],[360,'BATCH',batchOf(p)],[438,'COURSE',cname]].forEach(([x,k,v])=>{
      g.text(x,293.5,k,{size:7.5,color:MUT});g.text(x,308.6,v,{size:x===L&&g.width(v,{size:9.5,bold:true})>135?8:9.5,bold:true,color:INK})});
    /* billed to / payment details */
    g.rect(L,326,W,84,BOX);
    g.text(150,344.3,'BILLED TO',{size:7.5,color:MUT});g.text(355.6,344.3,'PAYMENT DETAILS',{size:7.5,color:MUT});
    g.text(150,361.3,s.name.length>34?s.name.slice(0,33)+'...':s.name,{size:10.5,bold:true,color:INK});
    g.text(150,377.5,'Student ID: '+s.enrol,{size:9.5,color:INK});g.text(150,393.5,'Category: '+s.category,{size:9.5,color:INK});
    g.text(355.6,361.3,studentCopy?'Fee: Tuition fee':'Mode: '+mode,{size:10.5,bold:true,color:INK});
    g.text(355.6,377.5,'Received by: '+(p.by||'College office'),{size:9.5,color:INK});
    g.text(355.6,393.5,'Payment date: '+longD(payDate),{size:9.5,color:INK});
    /* fee table */
    g.rect(L,430,W,24,NAVY);g.text(148,446.5,'DESCRIPTION',{size:9,bold:true,color:'#ffffff'});g.text(555.3,446.5,'AMOUNT (Rs.)',{size:9,bold:true,color:'#ffffff',align:'right'});
    g.rect(L,454,W,28,BOX);g.text(148,472.3,`Tuition fee - Semester ${p.sem}`,{size:10,color:INK});g.text(555.3,472.3,amt2(fee),{size:10,color:INK,align:'right'});
    g.text(148,500.3,'Less: Scholarship / concession',{size:10,color:INK});g.text(555.3,500.3,amt2(0),{size:10,color:INK,align:'right'});
    g.line(L,510,RT,510,LINE,.8);
    /* amount in words + totals */
    g.text(L,538.2,'Amount paid in words:',{size:8.5,color:MUT});g.wrap(L,553.3,inWords(paidNow),195,{size:9.5,bold:true,color:INK,lead:3});
    const rows=[['Total fee',fee]];if(earlier>0)rows.push(['Paid earlier',earlier]);rows.push(['Amount paid now',paidNow]);
    let y=539.2;rows.forEach(r=>{g.text(350.3,y,r[0],{size:10.5,color:INK});g.text(555.3,y,amt2(r[1]),{size:10.5,color:INK,align:'right'});y+=30});
    g.rect(340.3,y-10.2,225,28,NAVY);g.text(350.3,y+9.1,'Balance due',{size:10.5,bold:true,color:'#ffffff'});g.text(555.3,y+9.1,amt2(balance),{size:10.5,bold:true,color:'#ffffff',align:'right'});
    /* notes */
    let ny=Math.max(646.2,y+50);g.text(L,ny,'Notes',{size:9,bold:true,color:INK});ny+=16.3;
    const notes=I.notes.slice();
    if(!studentCopy&&(p.expenseItems||[]).length)notes.splice(notes.length-1,0,'Expense details: '+p.expenseItems.map(x=>`${x.reason} Rs. ${amt2(x.amount)}${x.doc?' (bill attached)':''}`).join('; ')+'.');
    const drawn=[]; /* change 23: where each note line ends, so the signature never covers a note */
    notes.forEach(t=>{if(ny>782)return;g.rect(L+0.5,ny-4.2,2.6,2.6,MUT);let line='',yy=ny;pdfSafe(t).split(/\s+/).forEach(w=>{const tr=line?line+' '+w:w;if(g.width(tr,{size:8.5})>W-10.4&&line){drawn.push([yy,L+10.4+g.width(line,{size:8.5})]);yy+=13;line=w}else line=tr});if(line)drawn.push([yy,L+10.4+g.width(line,{size:8.5})]);
      ny=g.wrap(L+10.4,ny,t,W-10.4,{size:8.5,color:MUT,lead:4.5})});
    /* signature and footer (the college's final design: unchanged) */
    const sy=Math.max(711.5,ny+16);
    if(sy<790){g.text(RT,sy,R.signFor,{font:'ti',size:8.5,color:MUT,align:'right'});g.line(395.3,sy+8.5,RT,sy+8.5,INK,.8);g.text(RT,sy+22,'Authorised Signatory',{size:8.5,color:MUT,align:'right'})}
    /* change 23 (25, 27): ONLY a small signature of the person who issued the invoice is added; nothing else moves.
       Place: the empty space on the right just above "For <college>" (the box from x 437 to the right edge), centred in it.
       A long invoice whose "For <college>" block does not fit the page (old rule, unchanged) gets only the signature at the same place,
       kept above the footer. It is never drawn over a note: then it sits on the line (block shown) or is left out (no block). */
    {const SG=typeof invSigner==='function'?invSigner(p):null;
     if(SG&&SG.sign){const s=SG.sign,k=Math.min(110/s.w,24/s.h),iw=s.w*k,ih=s.h*k,sx=(437+RT)/2-iw/2;let bot=Math.min(sy-8,806);
      const hit=b=>drawn.some(([y,r])=>y-7<b+1&&y+2>b-ih-1&&r>sx-4);
      if(hit(bot))bot=sy<790?sy+9.5:0;
      if(bot)g.image(s,sx,bot-ih,iw,ih,{color:SIGN_INK})}}
    g.text(CX,818,'This is a computer-generated invoice and does not require a physical signature.',{size:7.5,color:MUT,align:'center'});
    /* faint emblem over the middle of the page */
    if(!own)g.image('wm',203.6,285.9,300,305,{alpha:.07});
    if(cancelled)g.stamp('CANCELLED',{size:84,color:'#f6caca',x:352,y:480});
  };
  if(gIn){draw(gIn);return''}
  return makePdf(draw,{title:`Fee invoice ${p.rc}`,author:c.name,date:stamp});
}
async function savePdf(p){download(p.rc.replace(/[^\w-]+/g,'_')+'.pdf',pdfBytes(receiptPdf(p)),'application/pdf');}
ACT.dlPdf=el=>{const p=payRecord(el.dataset.id);if(!p.rc)throw new Error('This payment has no invoice yet');savePdf(p)};

/* ---------- email: demo only. Every message is kept in the outbox; nothing is sent ----------
   Every email is listed in db.outbox (status Queued / Sending / Sent / Sent (demo) / Failed / Skipped). */
const MAIL_DELAY=500,MAIL_GAP=700;
const MAIL_MODE='demo';
/* the demo never sends real mail: every message is kept in the outbox */
const mailLive=()=>false;

/* ---------- what each email says ---------- */
function mailContent(rec){
  const s=rec.studentId?stu(rec.studentId):null;
  const c=s?institution(course(s.course).inst):college();
  if(rec.kind==='staff'){const u=db.users.find(x=>x.id===rec.userId);return{subject:rec.subject,text:`A ${u.role} login "${u.username}" was set up for you.`}}
  if(rec.kind==='receipt'){const p=db.payments.find(x=>x.id===rec.paymentId);
    return{subject:rec.subject,text:p.status==='CANCELLED'?`Invoice ${p.rc} was cancelled: ${p.cancelReason}`:`We received ${inr(p.amount)}. Invoice ${p.rc} is attached.`,
      pdf:receiptPdf(p,true),filename:`${c.short}-invoice-${p.rc}`.replace(/[^\w.-]+/g,'_')+'.pdf'}}
  if(rec.kind==='reminder')return{subject:rec.subject,text:reminderText(s,rec.body)};
  throw new Error('Unknown email');
}
/* the reminder as plain words: used for the email and for "Open in email app" */
function reminderText(s,body){
  const sm=feeSum(s);
  const lines=sm.sems.filter(x=>x.started&&x.due>0).map(x=>`Semester ${x.sem}: ${inr(x.due)}${x.dueDate?', due '+fmtD(x.dueDate):''}${x.overdue?' (overdue)':''}`);
  return[`Dear ${s.name},`,'',body||'This is a reminder that your tuition fee is due.','',...lines,'',`Due now: ${inr(sm.payable)}`,'',institution(course(s.course).inst).name].join('\n');
}
const mailtoLink=(s,subject,body)=>`mailto:${encodeURIComponent(s.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(reminderText(s,body))}`;
function queueMail(o){
  const rec={id:uid('o'),ts:Date.now(),kind:o.kind,body:o.body||'',paymentId:o.paymentId||'',studentId:o.studentId||'',userId:o.userId||'',to:(o.to||[]).filter(e=>MAIL_OK.test(e||'')),subject:o.subject,status:'Queued',mode:MAIL_MODE,attempts:0,error:'',why:o.why||'',title:o.title||'',body:o.body||''};
  db.outbox.unshift(rec);if(db.outbox.length>300)db.outbox.length=300;
  if(!rec.to.length){rec.status='Skipped';rec.error='No valid email address on file';return rec}
  mailQueue=mailQueue.then(()=>sleep(MAIL_DELAY)).then(()=>deliver(rec.id)).then(()=>sleep(MAIL_GAP)).catch(()=>{});return rec;
}
let mailQueue=Promise.resolve();
async function deliver(id){
  const rec=db.outbox.find(x=>x.id===id);if(!rec||/^Sent/.test(rec.status))return;
  rec.status='Sending';rec.attempts++;refreshMailUi();
  try{mailContent(rec);await sleep(200);rec.status='Sent (demo)';rec.sentAt=Date.now();rec.error=''}
  catch(e){rec.status='Failed';rec.error=e.message||'Could not send'}
  if(rec.status==='Failed')notify('mailfail',`Email failed · ${rec.subject}`,rec.error,{roles:rolesWith('fees.view'),staff:'students',tone:'bad',self:true,key:'mf:'+rec.id});
  log(rec.status==='Failed'?'Email failed':'Email sent','Email',rec.kind,null,{to:rec.to.join(', '),subject:rec.subject,status:rec.status},rec.error||'');
  save();refreshMailUi();
}
function mailPill(st){return pill(st,/^Sent/.test(st)?'good':st==='Failed'?'bad':st==='Skipped'?'warn':'')}
function mailLineHtml(p){const o=db.outbox.find(x=>x.paymentId===p.id);if(!o)return`<span class="muted">Invoice email not sent yet</span>`;return`${mailPill(o.status)} <span class="muted">${o.error?E(o.error):'PDF to '+E(o.to.join(', '))}${o.sentAt?' · '+E(fmtT(o.sentAt)):''}</span>`}
const mailLine=p=>`<div class="maillive" data-mailpay="${E(p.id)}" style="margin-top:10px;font-size:13px">${mailLineHtml(p)}</div>`;
function refreshMailUi(){$$('.maillive').forEach(el=>{const p=db.payments.find(x=>x.id===el.dataset.mailpay);if(p)el.innerHTML=mailLineHtml(p)})}
ACT.emailReceipt=el=>{need('fees.view');const p=db.payments.find(x=>x.id===el.dataset.id);if(p&&!p.rc)throw new Error('Add the invoice no. first');const s=stu(p.studentId);const r=queueMail({kind:'receipt',paymentId:p.id,studentId:s.id,to:[s.email],subject:`Fee invoice ${p.rc} - ${college().short}`});save();refreshMailUi();toast(r.status==='Skipped'?'No email address on file':'Invoice is being emailed to '+s.email,r.status==='Skipped')};
