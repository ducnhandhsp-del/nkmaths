// Fixed-scope read-only investigation. No Firestore mutation APIs.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const require=createRequire(new URL('../../functions/package.json',import.meta.url));
const { initializeApp,applicationDefault,deleteApp }=require('firebase-admin/app');
const { getFirestore }=require('firebase-admin/firestore');
if(process.argv.length!==2||process.env.FIRESTORE_EMULATOR_HOST)throw new Error('Fixed cloud read-only scope only.');
const app=initializeApp({projectId:'ltnk-prod-20260728',credential:applicationDefault()},'hs041-july-investigation');
const db=getFirestore(app);
const normalize=v=>v===null||typeof v!=='object'?v:typeof v.toMillis==='function'?{timestamp:v.toMillis(),iso:v.toDate().toISOString()}:Array.isArray(v)?v.map(normalize):Object.fromEntries(Object.keys(v).sort().map(k=>[k,normalize(v[k])]));
const compact=s=>s.docs.map(d=>({path:d.ref.path,data:normalize(d.data())})).sort((a,b)=>a.path.localeCompare(b.path));
try{
  const live=await db.runTransaction(async tx=>{
    const refs=['students/HS041','payments/PT-260809-HS041-MS3M','tuitionAccounts/HS041/periods/period-2026-08-29','tuitionAgreements/migration-HS041-2026-06-29','monthlySummaries/2026-07-finance'];
    const docs=await tx.getAll(...refs.map(p=>db.doc(p)));
    const july=await tx.get(db.collection('payments').where('paidDate','>=','2026-07-01').where('paidDate','<','2026-08-01'));
    const hs=await tx.get(db.collection('payments').where('studentId','==','HS041'));
    const cycles=await tx.get(db.collection('tuitionAccounts/HS041/cycles'));
    const revisions=await tx.get(db.collection('payments/PT-260809-HS041-MS3M/revisions'));
    const audit=await tx.get(db.collection('auditLogs').where('entityId','==','PT-260809-HS041-MS3M'));
    const reportAudit=await tx.get(db.collection('auditLogs').where('entityId','==','2026-07'));
    const adjustments=await tx.get(db.collection('financeAdjustments'));
    return {docs:docs.map(d=>({path:d.ref.path,exists:d.exists,data:d.exists?normalize(d.data()):null,updateTime:d.updateTime?.toDate().toISOString()||null})),july:compact(july),hsPayments:compact(hs),cycles:compact(cycles),revisions:compact(revisions),audit:compact(audit),reportAudit:compact(reportAudit),adjustments:compact(adjustments)};
  },{readOnly:true});
  const old=JSON.parse(readFileSync(resolve('output/audits/prod-staging-copy-2026-10-04/field-snapshot.private.json'),'utf8'));
  const confirmed=live.july.filter(x=>!x.data.status||x.data.status==='confirmed');
  const baseline=Object.entries(old.target.documents).filter(([p,v])=>/^payments\/[^/]+$/.test(p)&&String(v.data.paidDate||'').startsWith('2026-07')&&(!v.data.status||v.data.status==='confirmed'));
  const baselinePaths=new Set(baseline.map(([p])=>p));
  const extras=confirmed.filter(p=>!baselinePaths.has(p.path));
  const commonChanges=confirmed.filter(p=>baselinePaths.has(p.path)).filter(p=>{const b=old.target.documents[p.path].data;return b.amount!==p.data.amount||b.paidDate!==p.data.paidDate||b.status!==p.data.status;}).map(p=>p.path);
  const summary=live.docs.find(x=>x.path==='monthlySummaries/2026-07-finance').data;
  const result={projectId:'ltnk-prod-20260728',readOnly:true,checkedAt:new Date().toISOString(),live,july:{confirmedCount:confirmed.length,confirmedTotal:confirmed.reduce((s,p)=>s+Number(p.data.amount),0),summary,baselineCount:baseline.length,baselineTotal:baseline.reduce((s,[,v])=>s+Number(v.data.amount),0),commonCashFieldChanges:commonChanges,extras:extras.map(p=>({path:p.path,studentId:p.data.studentId,amount:p.data.amount,paidDate:p.data.paidDate,status:p.data.status,createdAt:p.data.createdAt,confirmedAt:p.data.confirmedAt??null,tuitionPeriodId:p.data.tuitionPeriodId}))},limitations:['Staging comparison uses earlier captured snapshot, not historical membership of July summary.', 'Audit existence is not independent bank evidence.', 'Read-only transaction covers live scoped queries; no write/rebuild/repair performed.']};
  const dir=resolve('output/audits/finance-2026-10-04');mkdirSync(dir,{recursive:true});
  writeFileSync(resolve(dir,'hs041-july-investigation.private.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify({checkedAt:result.checkedAt,receiptAuditCount:live.audit.length,receiptRevisionCount:live.revisions.length,confirmedCount:result.july.confirmedCount,confirmedTotal:result.july.confirmedTotal,summaryTotal:summary.paymentTotal,extraCount:extras.length,extraTotal:extras.reduce((s,p)=>s+Number(p.data.amount),0),commonCashFieldChanges:commonChanges},null,2));
}finally{await deleteApp(app);}
