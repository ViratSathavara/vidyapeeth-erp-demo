/* =====================================================================
   Karve Trust: many institutions in one ERP.

   Every course belongs to one institution. Picking an institution narrows the
   courses, and every screen already works on courses, so students, fees, audit
   and exports follow it without doing anything of their own.

   Links:  /?c=npcte  and  /?c=bhms  are each institution's own sign-in page.
           /          lists the institutions (for the trust office).
   To add an institution, add one entry to INSTITUTION_LIST and its courses.
   ===================================================================== */
const TRUST={name:'Karve Trust',place:'Mahesana'};

const INSTITUTION_LIST=()=>[
  {id:'NPCTE',short:'NPCTE',trust:TRUST.name,color:'#2b1740',tagline:'B.Ed and M.Ed',
   name:"The New Progressive College of Teachers' Education",
   address:"'PRASAD' Building, Karve Campus, Mahesana 384001",phone:'02762 220395',email:'npcte@yahoo.co.in',website:'https://npcte.org',year:'2026-27',
   modes:['CASH','CHEQUE','UPI'],
   cashBook:true,       /* cash fees can keep an expense part and a cash-in-hand part */
   verifyFirst:false,   /* the office types the invoice no. while taking the fee */
   receiptPrefix:'NPCTE'},
  {id:'BHMS',short:'BHMS',trust:TRUST.name,color:'#0f3d34',tagline:'Homoeopathy (BHMS)',
   /* name and contacts are placeholders until the college confirms them (Settings -> College profile) */
   name:'Karve Trust Homoeopathic Medical College',
   address:'Karve Campus, Mahesana 384001',phone:'',email:'office.bhms@example.com',website:'',year:'2026-27',
   modes:['CASH','CHEQUE','UPI','BANK'],
   cashBook:false,
   verifyFirst:true,    /* entry with evidence -> a staff member verifies -> invoice number is given by the system */
   receiptPrefix:'BHMS',nextInvoice:1,
   rcpt:{fullName:'Karve Trust Homoeopathic Medical College, Mehsana',naac:'',trustLine:'Run by Karve Trust',address:'Karve Campus, Mehsana - 384 001.',
     mobCollege:'-',mobTrust:'-',email:'office.bhms@example.com',web:'-',signFor:'For Karve Trust Homoeopathic Medical College'}}
];

/* ---------- which institution is on screen ---------- */
const INST_KEY='karve_erp_institution';
const TRUST_ROLES=['Super Admin','Trust Admin','Trust Viewer'];
let pickedInst='';

const linkedInstId=()=>{
  const c=(new URLSearchParams(location.search||'').get('c')||'').toUpperCase();
  return INSTITUTION_LIST().some(i=>i.id===c)?c:'';
};
const institution=id=>db.institutions.find(i=>i.id===(id||pickedInst))||db.institutions[0];
const college=()=>institution();
const isTrustUser=u=>!!u&&TRUST_ROLES.includes(u.role);

function useInstitution(id){
  const inst=institution(id);
  pickedInst=inst.id;
  try{sessionStorage.setItem(INST_KEY,inst.id)}catch(e){}
  SEMS.splice(0,SEMS.length,...Array.from({length:Math.max(...db.courses.filter(c=>c.inst===inst.id).map(c=>c.semesters))},(_,i)=>i+1));
  PAY_MODES.splice(0,PAY_MODES.length,...inst.modes);
  setPickedCourse('');
  ui.f={};ui.col=null;ui.dueSel=new Set();
  if(document.documentElement&&document.documentElement.dataset)document.documentElement.dataset.inst=inst.id;
}

/* the institution a signed-in user should see: staff are tied to theirs, trust logins keep their last choice */
function instForUser(u){
  if(!isTrustUser(u))return u.inst;
  let saved='';try{saved=sessionStorage.getItem(INST_KEY)||''}catch(e){}
  return saved||linkedInstId()||db.institutions[0].id;
}

/* ---------- switcher in the top bar (trust logins only) ---------- */
function instSwitch(){
  if(!isTrustUser(cur()))return'';
  return`<label class="cswitch inst-switch" title="Institution"><span class="sr">Institution</span><select data-change="pickInst" aria-label="Institution">
    ${db.institutions.map(i=>`<option value="${E(i.id)}" ${i.id===pickedInst?'selected':''}>${E(i.short)}</option>`).join('')}</select></label>`;
}
CHG.pickInst=el=>{
  if(!isTrustUser(cur()))throw new Error('Your login belongs to one institution');
  useInstitution(el.value);ui.tab={};ui.route='dashboard';
  renderApp();toTop();toast('Now showing '+college().short);
};
