import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { executeRateSettings, nextRateBoundary, planFollowingClassTransfer } from './rateSettings';
import type { Actor } from '../shared/contracts';
import { resolveActorCapabilities } from '../shared/permissions';

async function main(){
 assert.ok(process.env.FIRESTORE_EMULATOR_HOST);
 const app=initializeApp({projectId:'demo-nk-local'}),db=getFirestore(app);
 const actor:Actor={uid:'owner-test',role:'owner',capabilities:resolveActorCapabilities('owner',[])};
 const asOf=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date());
 const from=new Date(Date.UTC(Number(asOf.slice(0,4)),Number(asOf.slice(5,7))-2,15)).toISOString().slice(0,10);
 const boundary=nextRateBoundary(from,15,asOf,asOf);
 const command=(action:string,payload:any,requestId=crypto.randomUUID(),expectedVersion?:number)=>({action,command:{requestId,payload,...(expectedVersion!==undefined?{expectedVersion}:{})}});
 try{
  assert.equal(nextRateBoundary('2026-01-31',31,'2026-02-01','2026-02-01'),'2026-02-28');
  await db.doc('settings/backendRouting').set({globalWriteLocked:false});
  for(const id of ['A','B'])await db.doc('classes/'+id).set({status:'active',defaultTuition:id==='A'?600000:900000,version:1});
  for(const [id,scope,status]of [['S','class','active'],['P','student','active'],['U','','active'],['Z','class','inactive'],['F','class','active'],['M','class','active']]){
   await db.doc('students/'+id).set({name:id,status,currentClassId:id==='M'?'B':'A',startDate:from});
   await db.doc('tuitionAgreements/AGR-'+id).set({studentId:id,amount:scope==='student'?500000:600000,rateScope:scope,status:'active',effectiveFrom:from,anchorDay:15,version:1});
  }
  await db.doc(`tuitionAccounts/S/periods/period-${boundary}`).set({studentId:'S',periodStart:boundary,amountDue:600000,originalAmountDue:600000,amountPaid:0,balance:600000,status:'upcoming',version:1});
  await db.doc(`tuitionAccounts/F/periods/period-${boundary}`).set({studentId:'F',periodStart:boundary,amountDue:600000,amountPaid:0,balance:600000,status:'upcoming',version:1});
  await db.doc('payments/DRAFT').set({studentId:'F',tuitionPeriodId:'period-'+boundary,amount:600000,status:'draft'});
  const history={studentId:'S',periodStart:from,amountDue:600000,amountPaid:600000,balance:0,status:'paid',version:7};
  await db.doc('tuitionAccounts/S/periods/HISTORY').set(history);
  const input={scope:'class',targetId:'A',amount:700000,notBefore:asOf};
  const preview=await executeRateSettings(db,actor,command('previewTuitionRateChange',input));
  assert.equal(preview.applied.length,1);assert.equal(preview.preserved.length,3);assert.equal(preview.blocked.length,1);
  await db.doc(`tuitionAccounts/S/periods/period-${boundary}`).update({adjustmentTotal:100000});
  const inconsistent=await executeRateSettings(db,actor,command('previewTuitionRateChange',input));
  assert.equal(inconsistent.applied.length,0);assert.equal(inconsistent.blocked.length,2);
  await db.doc(`tuitionAccounts/S/periods/period-${boundary}`).update({adjustmentTotal:0});
  const refreshed=await executeRateSettings(db,actor,command('previewTuitionRateChange',input));
  const save=command('saveTuitionRateChange',{...input,previewToken:refreshed.previewToken},crypto.randomUUID(),1);
  await db.doc('classes/A').update({version:2});await assert.rejects(executeRateSettings(db,actor,save),/Dữ liệu đã thay đổi/);await db.doc('classes/A').update({version:1});
  await db.doc('settings/backendRouting').update({globalWriteLocked:true});await assert.rejects(executeRateSettings(db,actor,save),/khóa ghi/);await db.doc('settings/backendRouting').update({globalWriteLocked:false});
  const result=await executeRateSettings(db,actor,save);assert.equal(result.applied[0].amount,700000);
  assert.deepEqual(await executeRateSettings(db,actor,save),result);
  assert.equal((await db.doc('tuitionAgreements/AGR-P').get()).get('amount'),500000);
  assert.equal((await db.doc('tuitionAgreements/AGR-U').get()).get('version'),1);
  assert.equal((await db.doc('payments/DRAFT').get()).get('amount'),600000);
  assert.deepEqual((await db.doc('tuitionAccounts/S/periods/HISTORY').get()).data(),history);
  assert.equal((await db.doc(`tuitionAccounts/S/periods/period-${boundary}`).get()).get('amountDue'),700000);
  assert.equal((await db.doc('tuitionAgreements/AGR-S').get()).get('effectiveUntil'),boundary);
  const personal=await db.runTransaction(tx=>planFollowingClassTransfer(db,tx,'P','B',asOf));assert.equal(personal.length,0);
  const follow=await db.runTransaction(tx=>planFollowingClassTransfer(db,tx,'M','A',asOf));assert.equal(follow.find(c=>c.create)?.patch.amount,700000);
  const studentInput={scope:'student',targetId:'P',mode:'class',notBefore:asOf};
  const studentPreview=await executeRateSettings(db,actor,command('previewTuitionRateChange',studentInput));assert.equal(studentPreview.applied[0].amount,700000);
  const studentSaved=await executeRateSettings(db,actor,command('saveTuitionRateChange',{...studentInput,previewToken:studentPreview.previewToken},crypto.randomUUID(),2));assert.equal(studentSaved.applied.length,1);
  const admin:Actor={uid:'admin-test',role:'admin',capabilities:resolveActorCapabilities('admin',[])};await assert.rejects(executeRateSettings(db,admin,command('previewTuitionRateChange',input)),/không có quyền/);
  console.log('Tuition rate settings emulator PASS: preview, personal/unknown preservation, receipt protection, boundary, conflict, lock, replay, future periods, transfer, permissions');
 }finally{await deleteApp(app);}
}
main().catch(e=>{console.error(e);process.exitCode=1;});

