import assert from 'node:assert/strict';
import { initializeApp,deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { currentTuitionBounds,ensureCurrentStudentTuition,runTuitionPeriodSweep } from './tuitionPeriodSweep';
async function main(){
 const projectId=process.env.GCLOUD_PROJECT||'demo-nk-tuition-sweep';
 assert.ok(process.env.FIRESTORE_EMULATOR_HOST&&projectId.startsWith('demo-'));
 const app=initializeApp({projectId}),db=getFirestore(app);
 try{
  assert.deepEqual(currentTuitionBounds('2026-01-31',31,'2026-02-28'),{periodStart:'2026-02-28',periodEndExclusive:'2026-03-31'});
  assert.deepEqual(currentTuitionBounds('2026-06-15',15,'2026-10-14'),{periodStart:'2026-09-15',periodEndExclusive:'2026-10-15'});
  assert.equal(currentTuitionBounds('bad',15,'2026-10-14'),null);
  const routing={globalWriteLocked:false,domains:{finance:{state:'FIREBASE_WRITE',readSource:'firebase',writeSource:'firebase',writesEnabled:true,writeContract:'finance-v1'}}};
  await db.doc('settings/backendRouting').set(routing);
  await db.doc('classes/A').set({status:'active',defaultTuition:600000,name:'A'});
  await db.doc('classes/ZERO').set({status:'active',defaultTuition:0});
  for(const [id,extra]of Object.entries({S:{},P:{},OLD:{},ZERO:{currentClassId:'ZERO'},OFF:{status:'inactive'},FUT:{startDate:'2026-11-01'},END:{endDate:'2026-10-16'},WAIVE:{},OVERLAP:{},MISSING:{startDate:''},SPLIT:{},TRANSFER:{}})){
   await db.doc('students/'+id).set({name:id,currentClassId:'A',status:'active',startDate:'2026-06-15',...extra});
  }
  await db.doc('tuitionAgreements/P').set({studentId:'P',amount:500000,effectiveFrom:'2026-06-15',anchorDay:15,status:'active',rateScope:'student',classId:'A'});
  await db.doc('payments/OLD').set({studentId:'OLD',status:'confirmed',amount:600000});
  await db.doc('tuitionAgreements/WAIVE').set({studentId:'WAIVE',amount:600000,effectiveFrom:'2026-06-15',anchorDay:15,status:'active'});
  const waived={studentId:'WAIVE',periodStart:'2026-10-15',periodEndExclusive:'2026-11-15',status:'waived',amountDue:0,version:9};
  await db.doc('tuitionAccounts/WAIVE/periods/period-2026-10-15').set(waived);
  await db.doc('tuitionAgreements/OVERLAP').set({studentId:'OVERLAP',amount:600000,effectiveFrom:'2026-06-15',anchorDay:15,status:'active'});
  await db.doc('tuitionAccounts/OVERLAP/periods/legacy').set({studentId:'OVERLAP',periodStart:'2026-10-15',periodEndExclusive:'2026-11-15',status:'paid',amountPaid:600000});
  await db.doc('tuitionAgreements/TRANSFER').set({studentId:'TRANSFER',amount:600000,effectiveFrom:'2026-06-15',anchorDay:15,status:'active',rateScope:'class',classId:'B'});
  await db.doc('tuitionAgreements/SPLIT-OLD').set({studentId:'SPLIT',amount:600000,effectiveFrom:'2026-06-15',effectiveUntil:'2026-10-15',anchorDay:15,status:'active'});
  await db.doc('tuitionAgreements/SPLIT-NEW').set({studentId:'SPLIT',amount:700000,effectiveFrom:'2026-10-15',anchorDay:15,status:'active'});
  const dry=await runTuitionPeriodSweep(db,'2026-10-15',true);
  assert.equal((await db.collection('tuitionAccounts/S/periods').get()).size,0);
  assert.equal((await db.collection('auditLogs').get()).size,0);
  assert.equal(dry.rows.find(r=>r.studentId==='ZERO')?.reason,'missing_class_rate');
  assert.equal(dry.rows.find(r=>r.studentId==='OLD')?.reason,'history_without_agreement');
  assert.equal(dry.rows.find(r=>r.studentId==='OVERLAP')?.reason,'overlapping_existing_period');
  assert.equal(dry.rows.find(r=>r.studentId==='END')?.reason,'enrollment_ends_inside_period');
  assert.equal(dry.rows.find(r=>r.studentId==='TRANSFER')?.reason,'class_rate_transfer_requires_review');
  const parallel=await Promise.all([ensureCurrentStudentTuition(db,'S','2026-10-15'),ensureCurrentStudentTuition(db,'S','2026-10-15')]);
  assert.equal(parallel.filter(r=>r.status==='created').length,1);
  assert.equal((await db.collection('tuitionAccounts/S/periods').get()).size,1);
  assert.equal((await db.doc('tuitionAccounts/S/periods/period-2026-10-15').get()).get('amountDue'),600000);
  const oldAgreement=(await db.collection('tuitionAgreements').where('studentId','==','S').get()).docs[0];
  assert.equal(oldAgreement.get('effectiveFrom'),'2026-06-15'); // No historical periods backfilled.
  await runTuitionPeriodSweep(db,'2026-10-15');
  assert.equal((await db.doc('tuitionAccounts/P/periods/period-2026-10-15').get()).get('amountDue'),500000);
  assert.equal((await db.doc('tuitionAccounts/SPLIT/periods/period-2026-10-15').get()).get('amountDue'),700000);
  assert.deepEqual((await db.doc('tuitionAccounts/WAIVE/periods/period-2026-10-15').get()).data(),waived);
  assert.equal((await db.doc('payments/OLD').get()).get('amount'),600000);
  assert.equal((await db.collection('tuitionAccounts/OFF/periods').get()).size,0);
  await db.doc('settings/backendRouting').update({globalWriteLocked:true});
  assert.equal((await ensureCurrentStudentTuition(db,'S','2026-11-15')).reason,'GLOBAL_WRITE_LOCKED');
  await db.doc('settings/backendRouting').set(routing);
  await ensureCurrentStudentTuition(db,'S','2026-11-15');
  assert.equal((await db.collection('tuitionAccounts/S/periods').get()).size,2);
  await ensureCurrentStudentTuition(db,'S','2026-11-15');
  assert.equal((await db.collection('tuitionAccounts/S/periods').get()).size,2);
  // Pagination must reach students beyond the first 100.
  for(let i=0;i<103;i++)await db.doc('students/PAGE'+String(i).padStart(3,'0')).set({status:'active',currentClassId:'',startDate:'2026-06-15'});
  const paged=await runTuitionPeriodSweep(db,'2026-11-15',true);
  assert.ok(paged.rows.some(r=>r.studentId==='PAGE102'));
  console.log('Tuition sweep emulator PASS: anchors/current-only/dry-run/concurrency/replay/private/future rates/waiver/overlap/history/lock/pagination');
 }finally{await deleteApp(app);}
}
main().catch(e=>{console.error(e);process.exitCode=1});

