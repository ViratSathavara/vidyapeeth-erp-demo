'use strict'
// Development only. Caller must supply an authenticated server-side identity.
const { DatabaseSync } = require('node:sqlite')
const { join } = require('node:path')
const { randomUUID } = require('node:crypto')
const institutions = ['npcte','bhms']
function authorize(user, site, write) {
  if (!institutions.includes(site) || !user?.id) throw Error('Forbidden')
  if (['agency','trustAdmin'].includes(user.role)) return
  if (!write && (user.role === 'trustReader' ||
    (['principal','clerk'].includes(user.role) && user.site === site))) return
  throw Error('Forbidden')
}
function openFees(privateDir) {
  const stores = new Map()
  for (const site of institutions) {
    const db = new DatabaseSync(join(privateDir,site+'.sqlite'))
    stores.set(site,db)
    db.exec(`PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS audit(actor TEXT, action TEXT, ref TEXT, at TEXT DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE IF NOT EXISTS payments(id TEXT PRIMARY KEY, student TEXT NOT NULL,
        paise INTEGER CHECK(paise>0), method TEXT CHECK(method IN ('cash','cheque','upi')),
        evidence BLOB NOT NULL, verifiedBy TEXT, verifiedAt TEXT) STRICT;
      CREATE TABLE IF NOT EXISTS invoices(number INTEGER PRIMARY KEY AUTOINCREMENT,
        payment TEXT UNIQUE NOT NULL REFERENCES payments(id), issuedBy TEXT, issuedAt TEXT DEFAULT CURRENT_TIMESTAMP);`)
  }
  function run(actor,site,action,ref,work){
    authorize(actor,site,action!=='list')
    const db=stores.get(site)
    db.exec('BEGIN IMMEDIATE')
    try {
      const result=work(db)
      db.prepare('INSERT INTO audit(actor,action,ref) VALUES(?,?,?)').run(actor.id,action,ref)
      db.exec('COMMIT')
      return result
    } catch(e){db.exec('ROLLBACK');throw e}
  }
  return {
    list(actor,site){
      return run(actor,site,'list','',db=>db.prepare(
        'SELECT id,student,paise,method,verifiedAt,number FROM payments LEFT JOIN invoices ON payment=id').all())
    },
    record(actor,{student,paise,method,evidence}){
      const id=randomUUID()
      return run(actor,'bhms','record',id,db=>{
        if(typeof student!=='string'||!student.trim()||!Number.isSafeInteger(paise)||paise<=0||
          !['cash','cheque','upi'].includes(method)||!Buffer.isBuffer(evidence)||
          !evidence.length||evidence.length>5242880) throw Error('Invalid payment')
        db.prepare('INSERT INTO payments(id,student,paise,method,evidence) VALUES(?,?,?,?,?)')
          .run(id,student.trim(),paise,method,evidence)
        return id
      })
    },
    evidence(actor,id){
      return run(actor,'bhms','evidence',id,db=>db.prepare('SELECT evidence FROM payments WHERE id=?').get(id)?.evidence)
    },
    verify(actor,id){
      return run(actor,'bhms','verify',id,db=>{
        if(!db.prepare('UPDATE payments SET verifiedBy=?,verifiedAt=CURRENT_TIMESTAMP WHERE id=? AND verifiedBy IS NULL')
          .run(actor.id,id).changes) throw Error('No pending payment')
      })
    },
    issue(actor,id){
      return run(actor,'bhms','issue',id,db=>{
        if(!db.prepare('SELECT id FROM payments WHERE id=? AND verifiedBy IS NOT NULL').get(id)) throw Error('Verification required')
        db.prepare('INSERT INTO invoices(payment,issuedBy) VALUES(?,?) ON CONFLICT(payment) DO NOTHING').run(id,actor.id)
        return db.prepare('SELECT number FROM invoices WHERE payment=?').get(id).number
      })
    },
    close(){for(const db of stores.values())db.close()}
  }
}
module.exports={openFees,authorize}
