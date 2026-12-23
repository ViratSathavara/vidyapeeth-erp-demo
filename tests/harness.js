const fs=require('fs'),vm=require('vm');
const SRC=require('path').join(__dirname,'..','src');
/* the same files, in the same order, as src/build.sh */
const files=fs.readFileSync(SRC+'/build.sh','utf8').match(/cat (p1_core\.js[^;]*);/)[1].split(' ');
let code=files.map(f=>fs.readFileSync(SRC+'/'+f,'utf8')).join('\n');
code=code.replace(/\/\* ---------- boot ---------- \*\/[\s\S]*$/,'');
const el=()=>new Proxy({},{get:(t,k)=>k in t?t[k]:(k==='classList'?{add(){},remove(){},toggle(){},contains(){return false}}:k==='style'?{setProperty(){},removeProperty(){}}:k==='dataset'?{}:typeof k==='string'&&/^(querySelector|closest)$/.test(k)?()=>null:k==='querySelectorAll'?()=>[]:k==='innerHTML'?'':()=>{}),set:(t,k,v)=>{t[k]=v;return true}});
const store={};const ls={getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v)},removeItem:k=>{delete store[k]}};
const ss={};const sess={getItem:k=>ss[k]??null,setItem:(k,v)=>{ss[k]=v},removeItem:k=>{delete ss[k]}};
const ctx={console,Intl,Date,Math,JSON,TextEncoder,TextDecoder,setTimeout:()=>0,clearTimeout(){},setInterval:()=>0,Promise,Set,Map,Uint8Array,Blob:function(){},URL:{createObjectURL:()=>'',revokeObjectURL(){}},btoa:s=>Buffer.from(s,'binary').toString('base64'),atob:s=>Buffer.from(s,'base64').toString('binary'),
 localStorage:ls,sessionStorage:sess,navigator:{userAgent:'Chrome/120 test'},innerWidth:1300,location:{origin:'http://127.0.0.1:5173',protocol:'http:'},
 matchMedia:()=>({matches:false,addEventListener(){}}),MutationObserver:function(){this.observe=()=>{}},addEventListener(){},requestAnimationFrame(){},performance:{now:()=>0},getComputedStyle:()=>({}),MouseEvent:function(){}};
ctx.document={addEventListener(){},querySelector:()=>null,querySelectorAll:()=>[],createElement:el,getElementById:()=>null,body:el(),documentElement:el(),hidden:false,activeElement:null};
ctx.window=ctx;vm.createContext(ctx);
vm.runInContext(code+`
;globalThis.__=()=>({get db(){return db},ui,ACT,FORM,CHG,seed,load,save,cur,can,feeSum,semSummary,recordPayment,cancelPayment,editInvoiceDate,upiInvoiceDate,istDate,txFiltered,txTotals,depPeriod,notify,makeStudent,readStudentForm,sesSet,viewDashboard,viewStudents,viewFees,viewAudit,viewSettings,openStudent,receiptPdf,guardStudent,studentsFiltered,duesFiltered,mayStudent,fundingApplies,toPaise,inr,cleanBatch,batchOf,feeTabs,pdfRecord,pdfSafe,myCourses,vStudents,vPayments,setPickedCourse,semsOf,batchOptions,colRows,openCollect,feeCollect,setCourses,setUsers,auditVisible,ev,evFlush,eventsVisible,auditEvents,refByName,payExp,payCih,payToBank,cihLeft,cihUsed,cihDeposited,cihBalance,cihLots,cashbox,auditCash,depPending,cashBook,cashNow,cashTotals,cashBookRows,refOk,receiptsFiltered,rcCheck,rcKey,lastRc,rolesWith,collectForm,payCourse,courseAc,remarksText,invoicesPdf,studentReportsPdf,studentXlsx,readEnrol,xlsxBook,EXPORTS,EXP_FILTERS,withFilters,expSnap,expFilterText,expRows,expTable,xlsxOf,expPdf,invSigner,addSign,signOf,signById,signPanelHtml,staffProfileHtml,sampleSigns,signPrepLum,signAuto,signMask,college,institution,useInstitution,instForUser,isTrustUser,demoAccounts,pendingPays,pendingAmount,openDue,takeInvoiceNo,verifyPayment,rejectPayment,cleanUtr,PAY_MODES,SEMS,reminderText,mailtoLink,feeVerify,evidenceForm})`,ctx);
module.exports=ctx.__();
