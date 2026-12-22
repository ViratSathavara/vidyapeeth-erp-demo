function trustDemo(){
 const T=Trust,root=document.getElementById('root')
 document.body.className='trust'
 document.title='Karve Trust · Institution desk'
 const e=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
 const date=t=>new Date(t).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})
 const btn=(a,label,id='',cls='')=>`<button class="${cls}" data-go="${a}" data-key="${e(id)}">${e(label)}</button>`
 const field=(label,key,type='text',attr='required')=>`<label>${label}<input name="${key}" type="${type}" ${attr}></label>`
 const empty=t=>`<p class="quiet">${t}</p>`
 const metric=(l,v)=>`<article><small>${l}</small><strong>${v}</strong></article>`
 const store='karve-demo-actor'
 let actor=sessionStorage.getItem(store)||'',site=new URLSearchParams(location.search).get('site')||'BHMS'
 if(!T.sites.includes(site))site='BHMS'
 if(!T.scope(actor,site))actor=''
 let view='Overview',selected='',query='',feedback=''
 const admin=()=>T.manager(actor)
 const canEnter=()=>actor!=='reader'&&T.scope(actor,site)
 const sample='sample'
 const status=p=>p.invoice?'Invoiced':p.verified?'Verified':'Review pending'
 function render(){
 const d=T.read(),office=JSON.parse(localStorage.getItem('npcte_dev_erp_v1')||'{}')
 const np=site==='NPCTE',people=np?(office.students||[]):d.people
 const rows=np?(office.payments||[]).filter(p=>p.status==='SUCCESS'):d.payments
 const amount=rows.reduce((sum,p)=>sum+p.amount,0)
 const options=T.users.filter(id=>T.scope(id,site))
 const inbox=d.messages.filter(m=>m.id===actor&&m.channels.includes('app'))
 const unread=inbox.filter(m=>!m.seen).length
 const header=`<header><b>KT</b><div>Karve Trust<small>INSTITUTION DESK · SAMPLE DATA</small></div>${actor?`<span>${T.name(actor)}</span>${btn('logout','Sign out')}`:''}</header>`
 if(!actor){
 root.innerHTML=header+`<main class="welcome"><small>STAFF WORKSPACE</small><h1>Choose your institution</h1><p>Explore the fee cycle with sample records. No messages leave this browser.</p><div class="tiles">${T.sites.map(s=>`<a href="?site=${s}" class="${s===site?'chosen':''}"><strong>${s}</strong>${s==='BHMS'?'Bank receipts & verification':'B.Ed and M.Ed · College office'}</a>`).join('')}</div><section><h2>Sign in to ${site}</h2><form id="signin"><label>Demo account<select name="actor">${options.map(id=>`<option value="${id}">${T.name(id)}</option>`).join('')}</select></label><button class="primary">Open workspace →</button></form><p>Role simulation · Use fictional details only.</p></section></main>`
 return
 }
 const tabs=['Overview','Students','Payments','Invoices','Reminders','Inbox','Preferences']
 const student=id=>d.people.find(s=>s.id===id)
 const entry=canEnter()&&!np?btn('entry','+ Record fee','','primary'):''
 const officeLink=np&&actor!=='reader'?'<a class="primary" href="?office=1">NPCTE staff sign-in →</a>':''
 const nav=`<nav>${tabs.map(v=>btn('tab',v+(v==='Inbox'&&unread?' ('+unread+')':''),v,view===v?'chosen':'')).join('')}</nav>`
 const item=p=>{
 const s=np?people.find(s=>s.id===p.studentId):student(p.student)
 return `<div class="row" data-search><div><b>${e(s?.name||'Student')}</b><small>${e(p.invoice||p.rc||p.ref||'Pending')} · ${e(p.method||p.mode)}</small></div><strong>${T.money(p.amount)}</strong><span class="tag">${np?(p.needsRc?'Pending':'Recorded'):status(p)}</span>${btn('detail',p.invoice?'View invoice':'Details',p.id)}</div>`}
 const table=list=>list.length?list.map(item).join(''):empty('No matching records yet.')
 const search='<input type="search" aria-label="Filter records" placeholder="Search name, ID or reference…">'
 let body=''
 if(view==='Overview'){
 body=`<div class="metrics">${metric('Students',people.length)}${metric('Recorded fees',T.money(amount))}${metric('Awaiting review',rows.filter(p=>np?p.needsRc:!p.verified).length)}${metric('Invoices',rows.filter(p=>p.invoice||p.rc).length)}</div>
 <section><h2>Recent payments</h2>${table(rows.slice(0,5))}</section>
 <section><h2>Activity · ${site}</h2>${d.events.filter(m=>m.site===site).slice(0,6).map(m=>`<p>${e(m.text)}<small>${date(m.at)}</small></p>`).join('')||empty('Recorded payments and invoices appear here.')}</section>`
 }
 if(view==='Students')body=`<section>${search}${!np&&canEnter()?btn('add','+ Add student'):''}${people.map(s=>`<div class="row" data-search><div><b>${e(s.name)}</b><small>${e(s.enrol||s.id)} · ${e(s.course||s.batch)}</small></div>${np?e(s.status):`<strong>${T.money(T.due(d,s))} remaining</strong>${canEnter()?btn('entry','Record fee',s.id):''}`}</div>`).join('')||empty('Open the staff demo to initialise sample records.')}</section>`
 if(view==='add')body=`<section><form id="person">${field('Name','name') }${field('Batch year','batch','number','min="2000" max="2100" required')}${field('Total fee (₹)','fee','number','min="1" max="10000000" step=".01" required')}${field('Email (optional)','email','email','')}<button class="primary">Save student</button></form></section>`
 if(view==='Payments'||view==='Invoices')body=`<section>${search}${table(view==='Payments'?rows:rows.filter(p=>p.invoice||p.rc))}</section>`
 const choices=d.people.filter(s=>T.due(d,s)>0).map(s=>`<option value="${s.id}" ${selected===s.id?'selected':''}>${e(s.name)} · ${T.money(T.due(d,s))} remaining</option>`).join('')
 if(view==='entry')body=`<section><h2>Record a bank receipt or UPI payment</h2><p>Enter a payment already made. No money is collected here.</p><form id="payment"><label>Student<select required name="student">${choices}</select></label>
 ${field('Amount (₹)','amount','number','min=".01" step=".01" required')}<label>Method<select name="method"><option>Cash</option><option>Cheque</option><option>UPI</option></select></label>
 ${field('Bank receipt number or UPI reference','ref')}<label>Evidence<select name="source"><option value="sample">Use sample receipt</option><option value="file">Choose a fictional PNG or JPEG</option></select></label><label hidden>Sample image · max 350 KB<input type="file" name="image" accept="image/png,image/jpeg"></label><button class="primary">Save for review</button></form></section>`
 if(view==='detail'){
 const p=rows.find(p=>p.id===selected)
 if(!p){view='Payments';return render()}
 const s=np?people.find(s=>s.id===p.studentId):student(p.student)
 body=`<section class="paper"><small>KARVE TRUST · ${site} · DEMO</small><h2>${p.invoice||p.rc?'Fee invoice '+e(p.invoice||p.rc):'Payment details'}</h2><h1>${T.money(p.amount)}</h1><p>${e(s?.name)} · ${e(s?.enrol||s?.id)}</p><p>${e(p.method||p.mode)} · ${e(p.ref||p.upiRef||p.rc)}</p><p>${date(p.issuedAt||p.at||p.entryAt)}</p>
 ${np?'':`<p>Recorded by ${T.name(p.by)}${p.verified?' · Verified by '+T.name(p.verified):''}</p>
 <details ${p.invoice?'':'open'}><summary>Payment evidence</summary>${p.image===sample?`<article>Sample receipt · ${e(p.ref)}<strong>${T.money(p.amount)}</strong>${e(p.method)} · ${e(p.student)}</article>`:`<img alt="Sample payment evidence" src="${e(p.image)}">`}</details>
 ${!p.invoice&&admin()?btn(p.verified?'issue':'verify',p.verified?'Issue invoice':'I checked the evidence · Verify',p.id,'primary'):''}`}
 ${p.invoice||p.rc?btn('print','Print / Save PDF'):''}${btn('tab','All payments','Payments')}</section>`
 }
 if(view==='Reminders'){
 body=`<section><h2>Fee reminders</h2>${np?'<p>Use the office fee dues screen to save reminders. Email previews require an address.</p>':canEnter()?`<form id="remind"><label>Student<select required name="student">${choices}</select></label><label>Message<textarea name="body" required>Kindly contact the accounts office regarding your pending fee.</textarea></label><button class="primary">Save reminder</button></form>`:''}
 ${(np?office.reminders||[]:d.reminders).map(r=>`<p>${e(r.body)}<small>${e(r.preview||r.title)}</small></p>`).join('')}</section>`
 }
 if(view==='Preferences'){
 const ids=admin()?T.users:[actor]
 body=`<section><h2>Fee and invoice alerts</h2><p>Applies to future events. Email and WhatsApp create previews only. In-app alerts appear in each recipient’s inbox.</p>${ids.map(id=>`<div class="row"><b>${T.name(id)}</b>${['app','email','whatsapp'].map((c,i)=>`<label class="switch"><input type="checkbox" role="switch" data-id="${id}" data-channel="${c}" ${T.prefs(d,id)[c]?'checked':''} ${actor==='reader'?'disabled':''}>${['In-app','Email','WhatsApp'][i]}</label>`).join('')}</div>`).join('')}</section>`
 }
 if(view==='Inbox'){
 const list=d.messages.filter(m=>m.id===actor&&m.channels.includes('app'))
 const out=d.messages.filter(m=>admin()||m.id===actor).filter(m=>m.channels.some(c=>c!=='app'))
 body=`<section><h2>My alerts</h2>${list.length?btn('read','Mark all read'):''}${list.map(m=>`<p>${m.seen?'':'● '}${m.site} · ${e(m.text)}<small>${date(m.at)}</small></p>`).join('')||empty('No alerts yet.')}</section><section><h2>Message previews</h2><p>Simulated only · No external delivery</p>${out.map(m=>`<article><small>${T.name(m.id)} · ${m.channels.filter(c=>c!=='app').map(c=>c==='email'?'Email':'WhatsApp').join(' + ')} · ${date(m.at)}</small>${m.site} · ${e(m.text)}</article>`).join('')||empty('No outgoing previews.')}</section>`
 }
 root.innerHTML=header+`<main><div class="bar"><div><small>${site} / STAFF DEMO</small><h1>${({entry:'Record fee',add:'Add student',detail:'Payment'})[view]||view}</h1></div>${!actor.includes('-')?btn('switch','Switch to '+(np?'BHMS':'NPCTE')):''}${officeLink}${entry}</div>${nav}<div role="status">${e(feedback)}</div>${body}</main>`
 feedback=''
 }
 function fail(err){const box=root.querySelector('[role=status]');if(box)box.textContent=err.name==='QuotaExceededError'?'Storage full. Use a smaller image.':err.message}
 root.onclick=ev=>{
 const b=ev.target.closest('button[data-go]');if(!b)return
 const {go,key}=b.dataset,d=T.read()
 try{
 if(go==='print')return window.print()
 if(go==='logout'){sessionStorage.removeItem(store);actor=''}
 if(go==='switch'&&!actor.includes('-')){site=site==='BHMS'?'NPCTE':'BHMS';history.replaceState(null,'','?site='+site);view='Overview'}
 if(go==='tab')view=key
 if(['add','entry','detail'].includes(go)){view=go;selected=key}
 if(['verify','issue'].includes(go)){T.advance(d,actor,key,go);T.save(d);feedback=go==='issue'?'Invoice issued.':'Verified. The invoice can now be issued.'}
 if(go==='read'){d.messages.filter(m=>m.id===actor).forEach(m=>m.seen=true);T.save(d)}
 render()
 }catch(err){fail(err)}
 }
 root.oninput=ev=>{if(ev.target.type==='search')root.querySelectorAll('[data-search]').forEach(row=>row.hidden=!row.textContent.toLowerCase().includes(ev.target.value.toLowerCase()))}
 root.onchange=ev=>{
 const el=ev.target
 if(el.name==='source'){const input=el.form.elements.image;input.closest('label').hidden=el.value===sample;input.required=el.value!==sample}
 if(el.dataset.channel)try{const d=T.read();T.setting(d,actor,el.dataset.id,el.dataset.channel,el.checked);T.save(d);root.querySelector('[role=status]').textContent='Saved for future alerts.'}catch(err){el.checked=!el.checked;fail(err)}
 }
 root.onsubmit=async ev=>{
 ev.preventDefault()
 const form=ev.target,f=Object.fromEntries(new FormData(form))
 try{
 if(form.id==='signin'&&T.scope(f.actor,site)){actor=f.actor;sessionStorage.setItem(store,actor);view='Overview';return render()}
 if(!canEnter()||site!=='BHMS')throw Error('Read-only access')
 let image=sample
 if(form.id==='payment'&&f.source==='file'){
 if(!['image/jpeg','image/png'].includes(f.image.type)||f.image.size>350*1024)throw Error('Choose a PNG or JPEG below 350 KB.')
 image=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(f.image)})
 if(!form.isConnected)return
 }
 const d=T.read()
 if(form.id==='person'){
 if(!f.name.trim())throw Error('Enter a name.')
 d.people.push({...f,name:f.name.trim(),fee:Math.round(+f.fee*100),id:'B'+(101+d.people.length)})
 view='Students'
 }
 if(form.id==='payment'){
 const p=T.record(d,actor,{student:f.student,method:f.method,amount:Math.round(+f.amount*100),ref:f.ref,image})
 selected=p.id;view='detail';feedback='Payment saved for review. See Inbox for notification previews.'
 }
 if(form.id==='remind'){
 const s=d.people.find(s=>s.id===f.student)
 if(!s)throw Error('No outstanding fees.')
 feedback=s.email?'Email preview · '+s.email:'Saved only · No email on file'
 d.reminders.unshift({body:f.body,preview:s.name+' · '+feedback})
 }
 T.save(d);render()
 }catch(err){fail(err)}
 }
 window.addEventListener('storage',ev=>{if((ev.key===T.key||ev.key==='npcte_dev_erp_v1')&&!root.querySelector('form'))render()})
 render()
}
