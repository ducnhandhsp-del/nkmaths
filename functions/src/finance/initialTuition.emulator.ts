import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { executeRateSettings } from './rateSettings';
import { executeTrainingWrite } from '../training/service';
import { resolveActorCapabilities } from '../shared/permissions';
import type { Actor } from '../shared/contracts';
async function main(){
 const projectId=process.env.GCLOUD_PROJECT||'demo-nk-rate-initial';
 assert.ok(process.env.FIRESTORE_EMULATOR_HOST&&projectId.startsWith('demo-'));
 const app=initializeApp({projectId}),db=getFirestore(app),owner:Actor={uid:'test-owner',role:'owner',capabilities:resolveActorCapabilities('owner',[])};
 const asOf=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date()),start=asOf.slice(0,8)+'01';
 const cmd=(action:string,payload:any,version?:number)=>({action,command:{requestId:crypto.randomUUID(),payload,...(version!==undefined?{expectedVersion:version}:{})}});
 try{
 await db.doc('settings/backendRouting').set({globalWriteLocked:false});
 await db.doc('classes/B').set({version:1,status:'active',name:'B',classCode:'B',defaultTuition:600000,startDate:start,tuitionCycleTarget:12});
 const create=cmd('saveStudent',{id:'HS901',name:'Test',classId:'B',startDate:start,tuitionMode:'student',tuitionAmount:500000});
 const first=await executeTrainingWrite(db,owner,create);await executeTrainingWrite(db,owner,create);
 assert.equal((await db.collection('tuitionAccounts/HS901/periods').get()).size,1);
 assert.equal((await db.doc('tuitionAccounts/HS901/periods/period-'+start).get()).get('amountDue'),500000);
 assert.equal((await db.collection('tuitionAgreements').where('studentId','==','HS901').get()).size,1);
 assert.ok((first.readBack as any[]).length===2);
 await db.doc('students/HS902').set({name:'Initial',status:'active',currentClassId:'B',startDate:start});
 await db.doc('students/HS903').set({name:'Legacy',status:'active',currentClassId:'B',startDate:start});
 await db.doc('payments/OLD').set({studentId:'HS903',status:'confirmed',amount:600000});
 const input={scope:'class',targetId:'B',amount:700000,notBefore:asOf};
 const preview=await executeRateSettings(db,owner,cmd('previewTuitionRateChange',input));
 assert.equal(preview.applied.length,1);assert.equal(preview.preserved.length,1);assert.equal(preview.blocked.length,1);
 const save=cmd('saveTuitionRateChange',{...input,previewToken:preview.previewToken},1);
 await db.doc('students/HS902').update({name:'Changed'});await assert.rejects(executeRateSettings(db,owner,save),/thay đổi/);
 const fresh=await executeRateSettings(db,owner,cmd('previewTuitionRateChange',input));
 const safe=cmd('saveTuitionRateChange',{...input,previewToken:fresh.previewToken},1);
 await executeRateSettings(db,owner,safe);await executeRateSettings(db,owner,safe);
 assert.equal((await db.doc('tuitionAccounts/HS902/periods/period-'+start).get()).get('amountDue'),700000);
 assert.equal((await db.collection('tuitionAccounts/HS903/periods').get()).size,0);
 assert.equal((await db.doc('payments/OLD').get()).get('amount'),600000);
 assert.equal((await db.doc('tuitionAccounts/HS901/periods/period-'+start).get()).get('amountDue'),500000);
 console.log('Initial tuition atomic create/replay/preview/conflict/personal preservation/legacy block PASS');
 }finally{await deleteApp(app);}
}
main().catch(e=>{console.error(e);process.exitCode=1});
