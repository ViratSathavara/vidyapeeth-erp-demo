const test=require('node:test')
const assert=require('node:assert/strict')
const A=require('./harness.js')
A.load()
A.stubViews()
const db=A.db
A.sesSet(db.users.find(u=>u.username==='admin').id)
test('reminders saved without creating notices, only valid email queued',()=>{
 const [a,b]=db.students
 a.email='synthetic@example.invalid'
 b.email=''
 const before=db.notices.length, n=db.outbox.length
 A.FORM.sendRemind({dataset:{ids:a.id+','+b.id}},{title:'Example',body:'Sample'})
 assert.equal(db.notices.length,before)
 assert.equal(db.outbox.length,n+1)
 assert.equal(db.outbox[0].to[0],a.email)
 assert.equal(db.reminders[0].audience.ids.length,2)
})
test('staff UPI entry without a gateway or duplicate transaction',()=>{
 const s=db.students.find(s=>s.status==='ACTIVE'&&A.feeSum(s).sems.some(m=>m.due>100))
 const m=A.feeSum(s).sems.find(m=>m.due>100)
 A.ui.col={sid:s.id,sem:m.sem,mode:'UPI'}
 const html=A.collectForm(s,m,'UPI')
 assert.match(html,/name="upiRef"/)
 assert.doesNotMatch(html,/QR|upiPay/)
 const submit=()=>A.FORM.collect({dataset:{mode:'UPI'}},{amount:'1',batch:'2025-27',upiRef:'TEST123'})
 submit()
 assert.ok(db.payments.find(p=>p.upiRef==='TEST123'&&p.needsRc))
 assert.throws(submit,/unique UPI/)
})
