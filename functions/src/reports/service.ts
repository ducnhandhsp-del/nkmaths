import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import type { Actor } from '../shared/contracts';
import { runIdempotentCommand } from '../shared/idempotency';
import { parseWriteCommand } from '../shared/mutations';

export const REPORTS_WRITE_CONTRACT='reports-write-v1' as const;
type Row=Record<string,unknown>;
const row=(v:unknown):Row=>v&&typeof v==='object'&&!Array.isArray(v)?v as Row:{};
const str=(v:unknown)=>String(v??'').trim();
const month=(v:unknown)=>{const x=str(v);if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(x))throw new HttpsError('invalid-argument','Tháng báo cáo không hợp lệ.');return x;};
const sum=(docs:FirebaseFirestore.QueryDocumentSnapshot[],field:string)=>docs.reduce((n,d)=>n+Number(d.get(field)||0),0);
const isoDate=(v:unknown)=>{const x=str(v);const dmy=x.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);return dmy?`${dmy[3]}-${dmy[2]}-${dmy[1]}`:x.slice(0,10);};
const activeInMonth=(data:FirebaseFirestore.DocumentData,start:string,end:string)=>{
 const started=isoDate(data.startDate),ended=isoDate(data.endDate);
 if(data.legacyTombstone===true||started&&started>=end||ended&&ended<start)return false;
 if(data.status==='inactive'&&!ended)return false;
 return data.status==='active'||Boolean(started&&(!ended||ended>=start));
};

export async function executeReportsWrite(db:Firestore,actor:Actor,raw:unknown){
 const input=row(raw),action=str(input.action),command=parseWriteCommand<Row>(input.command);if(action!=='rebuildMonthlySummaries'&&action!=='saveAppSettings')throw new HttpsError('invalid-argument','Thao tác báo cáo/cài đặt không hợp lệ.');
 if(action==='saveAppSettings'&&actor.role!=='owner')throw new HttpsError('permission-denied','Chỉ owner được thay đổi cài đặt hệ thống.');
 return runIdempotentCommand<Record<string,unknown>>({db,actor,requestId:command.requestId,action:`reports.${action}`,payload:command.payload,entityType:action==='saveAppSettings'?'settings':'monthlySummary',execute:async tx=>{
  const now=Timestamp.now();
  if(action==='saveAppSettings'){
   const ref=db.doc('settings/app'),snap=await tx.get(ref),current=snap.exists?Number(snap.get('version')||0):0;if(command.expectedVersion!=null&&command.expectedVersion!==current)throw new HttpsError('aborted','Cài đặt đã thay đổi, hãy tải lại.');
   const allowed=['defaultTuition','schoolYear','tuitionDueDay','bankId','bankAccount','bankAccountName','zaloTemplate'];const values:Object=Object.fromEntries(allowed.filter(k=>k in command.payload).map(k=>[k,command.payload[k]]));const doc={...values,schemaVersion:1,version:current+1,updatedAt:now,updatedBy:actor.uid};tx.set(ref,doc,{merge:true});return{entityId:'app',result:{id:'app',version:current+1},audit:{changedFields:Object.keys(values),previousVersion:current,nextVersion:current+1,before:snap.data(),after:doc}};
  }
  const monthKey=month(command.payload.monthKey),start=`${monthKey}-01`,endDate=new Date(`${start}T00:00:00Z`);endDate.setUTCMonth(endDate.getUTCMonth()+1);const end=endDate.toISOString().slice(0,10);
  const [students,classes,lessons,payments,expenses,assessments]=await Promise.all([
   tx.get(db.collection('students')),tx.get(db.collection('classes').where('status','==','active')),tx.get(db.collection('lessonSessions').where('businessDate','>=',start).where('businessDate','<',end)),tx.get(db.collection('payments').where('paidDate','>=',start).where('paidDate','<',end)),tx.get(db.collection('expenses').where('expenseDate','>=',start).where('expenseDate','<',end)),tx.get(db.collection('assessments').where('assessmentDate','>=',start).where('assessmentDate','<',end))]);
  const activeStudents=students.docs.filter(d=>activeInMonth(d.data(),start,end));
  const confirmedPayments=payments.docs.filter(d=>d.get('status')==='confirmed'),confirmedExpenses=expenses.docs.filter(d=>d.get('status')==='confirmed');const summaries:Record<string,Row>={training:{activeStudentCount:activeStudents.length,activeClassCount:classes.size},operations:{lessonCount:lessons.docs.filter(d=>d.get('status')!=='voided').length,attendanceTotal:lessons.docs.filter(d=>d.get('status')!=='voided').reduce((n,d)=>n+Number(d.get('attendanceCount.total')||0),0)},finance:{paymentCount:confirmedPayments.length,paymentTotal:sum(confirmedPayments,'amount'),expenseCount:confirmedExpenses.length,expenseTotal:sum(confirmedExpenses,'amount')},scores:{assessmentCount:assessments.docs.filter(d=>d.get('status')!=='voided').length,finalizedCount:assessments.docs.filter(d=>d.get('status')==='finalized').length}};
  Object.entries(summaries).forEach(([domain,data])=>tx.set(db.doc(`monthlySummaries/${monthKey}-${domain}`),{schemaVersion:1,monthKey,domain,...data,source:'firebase-live',rebuiltAt:now,rebuiltBy:actor.uid},{merge:false}));return{entityId:monthKey,result:{monthKey,summaryCount:4,summaries},audit:{changedFields:['training','operations','finance','scores'],reason:command.reason}};
 }});
}
