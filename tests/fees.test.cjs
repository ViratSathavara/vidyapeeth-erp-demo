const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {openFees,authorize}=require('../server/fees.cjs')
const admin={id:'synthetic',role:'trustAdmin'}
const row={student:'sample',paise:100,method:'cash',evidence:Buffer.from('synthetic')}
test('institution and role restrictions',()=>{
  for(const role of ['principal','clerk']){
    const staff={id:'test',role,site:'npcte'}
    authorize(staff,'npcte',false)
    assert.throws(()=>authorize(staff,'bhms',false))
    assert.throws(()=>authorize(staff,'npcte',true))
  }
  for(const role of ['Student','trustReader','other']) assert.throws(()=>authorize({id:'x',role},'bhms',true))
  assert.throws(()=>authorize(null,'npcte',false))
})
test('synthetic evidence, isolation, verification, invoice retries and persistence',t=>{
  const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'fees-'))
  let f=openFees(dir)
  t.after(()=>{f.close();fs.rmSync(dir,{recursive:true})})
  for(const bad of [{method:'transfer'},{paise:0},{evidence:Buffer.alloc(0)}])
    assert.throws(()=>f.record(admin,{...row,...bad}))
  for(const method of ['cash','cheque','upi']){
    const id=f.record(admin,{...row,method})
    assert.deepEqual(Buffer.from(f.evidence(admin,id)),row.evidence)
    assert.throws(()=>f.issue(admin,id))
    f.verify(admin,id)
    assert.throws(()=>f.verify(admin,id))
    const num=f.issue(admin,id)
    assert.equal(f.issue(admin,id),num)
  }
  f.close();f=openFees(dir)
  assert.equal(f.list(admin,'npcte').length,0)
  assert.equal(new Set(f.list({...admin,role:'trustReader'},'bhms').map(p=>p.number)).size,3)
})
