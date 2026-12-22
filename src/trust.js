// Shared synthetic demo state. Role selection simulates sign-in, never server authorization.
const Trust = (() => {
 const key='karve-demo-v2',roles={super:'Agency super admin',admin:'Trust admin',reader:'Trust read-only',principal:'Principal',clerk:'Clerk'}
 const sites=['NPCTE','BHMS']
 const users=['super','admin','reader',...sites.flatMap(site=>[site+'-principal',site+'-clerk'])]
 const role=id=>id.split('-').pop()
 const name=id=>(id.includes('-')?id.split('-')[0]+' · ':'')+roles[role(id)]
 const scope=(id,site)=>users.includes(id)&&sites.includes(site)&&(!id.includes('-')||id.startsWith(site+'-'))
 const manager=id=>['super','admin'].includes(id)
 const defaults=id=>({app:true,email:manager(id),whatsapp:false})
 const seed=()=>({
  people:[{id:'B101',name:'Mira Shah',batch:'2026',fee:9500000,email:'mira@example.invalid'},
   {id:'B102',name:'Dev Patel',batch:'2025',fee:8500000,email:''},
   {id:'B103',name:'Aarav Joshi',batch:'2026',fee:9500000,email:'aarav@example.invalid'}],
  payments:[],events:[],messages:[],prefs:{},reminders:[],next:1
 })
 const read=()=>JSON.parse(localStorage.getItem(key)||'null')||seed()
 const save=d=>localStorage.setItem(key,JSON.stringify(d))
 const money=p=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(p/100)
 function prefs(d,id){return d.prefs[id]||defaults(id)}
 function emit(d,site,key,text){
  if(d.events.some(e=>e.site===site&&e.key===key))return
  const event={site,key,text,at:Date.now()}
  d.events.unshift(event)
  for(const id of users.filter(id=>scope(id,site))){
   const channels=Object.keys(prefs(d,id)).filter(c=>prefs(d,id)[c])
   if(channels.length)d.messages.unshift({...event,id,channels,seen:false})
  }
 }
 function setting(d,actor,id,channel,value){
  if(!users.includes(id)||!users.includes(actor)||actor==='reader'||(!manager(actor)&&id!==actor)||!['app','email','whatsapp'].includes(channel))throw Error('Access denied')
  d.prefs[id]={...prefs(d,id),[channel]:!!value}
 }
 function office(p,stage){
  const d=read()
  emit(d,'NPCTE',p.id+'-'+stage,stage+' · '+money(p.amount)+' · '+p.mode+(p.rc?' · Invoice '+p.rc:' · Confirmation pending'))
  save(d)
 }
 const due=(d,s)=>s.fee-d.payments.filter(p=>p.student===s.id).reduce((a,p)=>a+p.amount,0)
 function record(d,actor,form){
  if(!scope(actor,'BHMS')||actor==='reader')throw Error('Read-only access')
  const s=d.people.find(s=>s.id===form.student)
  if(!s||!Number.isSafeInteger(form.amount)||form.amount<=0||form.amount>due(d,s))throw Error('Check the amount against the remaining fee.')
  if(!['Cash','Cheque','UPI'].includes(form.method)||!form.ref?.trim()||!form.image)throw Error('Choose a method, reference and sample evidence.')
  const ref=form.ref.trim().toUpperCase()
  if(d.payments.some(p=>p.ref===ref))throw Error('That reference has already been recorded.')
  const p={...form,ref,id:'P'+(d.payments.length+1),by:actor,at:Date.now()}
  delete p.verified;delete p.invoice
  d.payments.unshift(p)
  emit(d,'BHMS',p.id,'Payment recorded · '+money(p.amount)+' · '+p.method+' · '+p.student+' · Awaiting review')
  return p
 }
 function advance(d,actor,id,step){
  const p=d.payments.find(p=>p.id===id)
  if(!p||!manager(actor))throw Error('Admin access required')
  if(step==='verify'&&!p.verified&&p.image){p.verified=actor;p.checkedAt=Date.now()}
  else if(step==='issue'&&p.verified&&!p.invoice){
   p.invoice='BHMS-'+String(d.next++).padStart(5,'0');p.issuedAt=Date.now();p.issuer=actor
  }else throw Error('Review the current payment status first.')
  emit(d,'BHMS',id+step,(p.invoice?'Invoice issued · '+p.invoice:'Evidence verified')+' · '+p.student+' · '+money(p.amount))
 }
 return {key,roles,sites,users,role,name,scope,manager,read,save,seed,money,prefs,emit,office,setting,due,record,advance}
})()
if(typeof module!=='undefined'&&module.exports)module.exports=Trust
