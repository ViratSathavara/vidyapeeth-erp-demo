'use strict'
// Loopback-only, synthetic data. Temporary credentials are generated per launch.
const http=require('node:http')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const {randomBytes}=require('node:crypto')
const {openFees,authorize}=require('./fees.cjs')
const token=()=>randomBytes(24).toString('hex')
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
function startDemo(dir,accounts){
 const fees=openFees(dir),sessions=new Map()
 const server=http.createServer(async(req,res)=>{
  const host='127.0.0.1:'+server.address().port
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; script-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'")
  function send(code,body,type='text/plain; charset=utf-8'){
   res.writeHead(code,{'Content-Type':type});res.end(body)
  }
  function page(title,body){
   send(200,`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
   <style>body{font:16px/1.5 system-ui;color:#152b43;background:#f2f6fa;margin:auto;max-width:980px;padding:4vw}section,article{background:white;padding:22px;margin:14px 0;border-radius:14px}button,input,select,a{font:inherit;padding:9px;margin:5px;border-radius:6px;border:1px solid #becfd9}button,a{display:inline-block;background:#095c57;color:white;text-decoration:none;cursor:pointer}input{max-width:90%}small{color:#485f77}img{max-width:100%}label{display:block}h1{line-height:1.2}</style>
   <small>KARVE TRUST / DEVELOPMENT · Synthetic data only</small><h1>${title}</h1>${body}</html>`,'text/html; charset=utf-8')
  }
  try{
   if(req.headers.host!==host)return send(403,'Forbidden')
   if(req.url==='/')return page('Institution access','<section><a href="/npcte/">NPCTE · B.Ed / M.Ed</a><a href="/bhms/">BHMS</a></section>')
   const match=/^\/(npcte|bhms)\/([a-z]*)(?:\/([a-f0-9-]+))?$/.exec(req.url)
   if(!match)return send(404,'Unknown route')
   const [,site,action,id]=match
   const title=site.toUpperCase()+' · Fee register'
   const name='sid_'+site
   const key=(req.headers.cookie||'').split('; ').find(x=>x.startsWith(name+'='))?.slice(name.length+1)
   const session=sessions.get(key)
   const user=session?.site===site&&session.expires>Date.now()?session.user:null
   const redirect=()=>{res.writeHead(303,{Location:'/'+site+'/'});res.end()}
   if(req.method==='POST'){
    if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/x-www-form-urlencoded')return send(403,'Invalid origin or encoding')
    const parts=[];let size=0
    for await(const b of req){size+=b.length;if(size>8000000)return send(413,'Too large');parts.push(b)}
    const d=Object.fromEntries(new URLSearchParams(Buffer.concat(parts).toString()))
    if(action==='login'){
     const actor=accounts.find(a=>a.id===d.id&&a.password===d.password)
     authorize(actor,site,false)
     const sid=token()
     sessions.delete(key)
     sessions.set(sid,{site,user:{id:actor.id,role:actor.role,site:actor.site},expires:Date.now()+1800000})
     res.setHeader('Set-Cookie',name+'='+sid+'; HttpOnly; SameSite=Strict; Path=/'+site+'/; Max-Age=1800')
     return redirect()
    }
    authorize(user,site,false)
    if(action==='logout'){sessions.delete(key);return redirect()}
    if(site!=='bhms')return send(403,'Read only')
    authorize(user,site,true)
    if(action==='record'){
     const evidence=Buffer.from(d.image||'','base64')
     if(!imageType(evidence)||!/^\d{1,9}(?:\.\d{1,2})?$/.test(d.amount)||!d.student||d.student.length>80)throw Error('Invalid')
     fees.record(user,{student:d.student,method:d.method,paise:Math.round(Number(d.amount)*100),evidence})
    }else if(action==='verify'&&id)fees.verify(user,id)
    else if(action==='issue'&&id)fees.issue(user,id)
    else return send(404,'Unknown action')
    return redirect()
   }
   if(req.method!=='GET')return send(405,'Unsupported')
   if(!user&&!action)return page(title,'<section><form method="post" action="login"><label>Staff ID<input required name="id"></label><label>Password<input required type="password" name="password"></label><button>Sign in</button></form></section>')
   authorize(user,site,false)
   if(site==='bhms'&&action==='upload')return send(200,fs.readFileSync(path.join(__dirname,'upload.js')),'application/javascript')
   if(site==='bhms'&&action==='evidence'&&id){
    const bytes=fees.evidence(user,id)
    if(!bytes||!imageType(bytes))return send(404,'No image')
    return send(200,bytes,imageType(bytes))
   }
   const rows=fees.list(user,site)
   if(site==='bhms'&&action==='invoice'){
    const row=rows.find(r=>r.id===id&&r.number)
    if(!row)return send(404,'Invoice unavailable')
    return page('BHMS · Invoice '+row.number,`<section>Student reference <b>${esc(row.student)}</b><p>₹${(row.paise/100).toFixed(2)} · ${row.method.toUpperCase()}</p>Verified · Sample invoice only</section>`)
   }
   if(action)return send(404,'Unknown route')
   const write=site==='bhms'&&['agency','trustAdmin'].includes(user.role)
   let html='<form method="post" action="logout">'+esc(user.id)+' <button>Sign out</button><a href="/">Institutions</a></form>'
   if(site==='npcte')html+='<section>Isolated register · Historical records have not been migrated. The browser demo is separate.</section>'
   if(write)html+='<section><h2>Record a payment already received</h2><form id="entry" method="post" action="record"><label>Student reference<input name="student" maxlength="80" required></label><label>Amount (₹)<input type="number" min="0.01" step="0.01" name="amount" required></label><select name="method"><option value="cash">Cash</option><option value="cheque">Cheque</option><option value="upi">UPI</option></select><label>Sample evidence · PNG or JPEG, up to 5 MB<input id="file" type="file" accept="image/png,image/jpeg" required></label><input type="hidden" name="image"><button>Save for review</button></form></section><script src="upload"></script>'
   html+='<h2>Payments ('+rows.length+')</h2>'
   for(const r of rows){
    const step=r.verifiedAt?'issue':'verify'
    html+=`<article><b>${esc(r.student)} · ₹${(r.paise/100).toFixed(2)}</b> · ${r.method.toUpperCase()}<p>${r.number?'Invoiced':r.verifiedAt?'Verified':'Awaiting verification'}</p>`
    if(site==='bhms'){
     html+=`<details><summary>Review evidence</summary><img loading="lazy" alt="Payment evidence" src="evidence/${r.id}"></details>`
     if(r.number)html+=`<a href="invoice/${r.id}">Invoice ${r.number}</a>`
     else if(write)html+=`<form method="post" action="${step}/${r.id}"><button>${r.verifiedAt?'Issue invoice':'I checked the payment and evidence'}</button></form>`
    }
    html+='</article>'
   }
   page(title,html)
  }catch(e){if(e.message==='Forbidden')send(403,'Access denied');else send(400,'Check the payment details, evidence and current verification status.')}
 })
 server.on('close',()=>fees.close())
 return server
}
function imageType(data){
 const hex=Buffer.from(data).subarray(0,8).toString('hex')
 return hex==='89504e470d0a1a0a'?'image/png':hex.startsWith('ffd8ff')?'image/jpeg':null
}
if(require.main===module){
 const dir=path.join(os.homedir(),'.karve-synthetic-demo')
 fs.mkdirSync(dir,{recursive:true,mode:0o700})
 const accounts=['agency','trustAdmin','trustReader'].map(role=>({id:role,role}))
 for(const site of ['npcte','bhms'])for(const role of ['principal','clerk'])accounts.push({id:site+'-'+role,site,role})
 for(const a of accounts)a.password=token()
 if(!process.stdout.isTTY)throw Error('Use an interactive terminal for temporary credentials')
 startDemo(dir,accounts).listen(4180,'127.0.0.1',()=>{
  console.log('Local demo only http://127.0.0.1:4180/ — temporary accounts')
  for(const a of accounts)console.log(a.id,a.password)
 })
}
module.exports={startDemo}
