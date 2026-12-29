import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import type { Actor } from '../shared/contracts';
import { runIdempotentCommand } from '../shared/idempotency';
import { parseWriteCommand } from '../shared/mutations';
import { invalidInput, vnd } from '../shared/writeValidation';
import { isOffSession } from '../training/attentionSources';
import { requireCapability } from '../shared/permissions';

export const REPORTS_WRITE_CONTRACT='reports-write-v1' as const;
type Row=Record<string,unknown>;
const row=(v:unknown):Row=>v&&typeof v==='object'&&!Array.isArray(v)?v as Row:{};
const str=(v:unknown)=>String(v??'').trim();
function appSettings(input: Row): Row {
  const values: Row = {};
  if ('defaultTuition' in input) values.defaultTuition = vnd(input.defaultTuition, true);
  if ('tuitionDueDay' in input) {
    const day = input.tuitionDueDay;
    if (typeof day !== 'number' || !Number.isInteger(day) || day < 1 || day > 31) invalidInput('Hạn đóng học phí');
    values.tuitionDueDay = day;
  }
  for (const key of ['schoolYear', 'bankId', 'bankAccount', 'bankAccountName', 'zaloTemplate']) {
    if (!(key in input)) continue;
    if (typeof input[key] !== 'string') invalidInput(key);
    values[key] = input[key];
  }
  if (!Object.keys(values).length) invalidInput('Cài đặt');
  return values;
}
const month=(v:unknown)=>{const x=str(v);if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(x))throw new HttpsError('invalid-argument','Tháng báo cáo không hợp lệ.');return x;};
const sum=(docs:FirebaseFirestore.QueryDocumentSnapshot[],field:string)=>docs.reduce((n,d)=>n+Number(d.get(field)||0),0);
const isoDate=(v:unknown)=>{const x=str(v);const dmy=x.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);return dmy?`${dmy[3]}-${dmy[2]}-${dmy[1]}`:x.slice(0,10);};
const activeInMonth=(data:FirebaseFirestore.DocumentData,start:string,end:string)=>{
 const started=isoDate(data.startDate),ended=isoDate(data.endDate);
 if(data.legacyTombstone===true||started&&started>=end||ended&&ended<start)return false;
 if(data.status==='inactive'&&!ended)return false;
 return data.status==='active'||Boolean(started&&(!ended||ended>=start));
};

export async function executeReportsWrite(db:Firestore,actor:Actor,raw:unknown,source:'admin-web'|'scheduled-job'='admin-web'){
 const input=row(raw),action=str(input.action),command=parseWriteCommand<Row>(input.command);if(!['rebuildMonthlySummaries','rebuildTuitionMonthlySnapshot','saveAppSettings'].includes(action))throw new HttpsError('invalid-argument','Thao tác báo cáo/cài đặt không hợp lệ.');
 if(action==='saveAppSettings')requireCapability(actor,'settings.manage');
 if(action==='rebuildMonthlySummaries'||action==='rebuildTuitionMonthlySnapshot')requireCapability(actor,'reports.rebuild');
 if(action==='rebuildTuitionMonthlySnapshot')throw new HttpsError('failed-precondition','Ảnh công nợ lịch sử chưa có dữ liệu as-of; xem số tính lại từ dữ liệu hiện tại trên báo cáo.');
 return runIdempotentCommand<Record<string,unknown>>({db,actor,requestId:command.requestId,action:`reports.${action}`,payload:command.payload,entityType:action==='saveAppSettings'?'settings':action==='rebuildTuitionMonthlySnapshot'?'tuitionMonthlySnapshot':'monthlySummary',source,execute:async tx=>{
  const now=Timestamp.now();
  if(action==='saveAppSettings'){
   const ref=db.doc('settings/app'),snap=await tx.get(ref),current=snap.exists?Number(snap.get('version')||0):0;if((command.expectedVersion ?? 0)!==current)throw new HttpsError('aborted','Cài đặt đã thay đổi, hãy tải lại.');
   const values = appSettings(command.payload);
   const doc={...values,schemaVersion:1,version:current+1,updatedAt:now,updatedBy:actor.uid};tx.set(ref,doc,{merge:true});return{entityId:'app',result:{id:'app',version:current+1},audit:{changedFields:Object.keys(values),previousVersion:current,nextVersion:current+1,before:snap.data(),after:doc}};
  }
  if(action==='rebuildTuitionMonthlySnapshot'){
   const monthKey=month(command.payload.monthKey),ref=db.doc(`tuitionMonthlySnapshots/${monthKey}`),previous=await tx.get(ref),cycles=await tx.get(db.collectionGroup('cycles'));
   const rows=cycles.docs.map(cycle=>({id:cycle.id,data:cycle.data() as Row})).filter(({data})=>!['transferred','reversed'].includes(str(data.status))).map(({id,data})=>{
    const classSnapshot=row(data.classSnapshot),scheduleSnapshot=row(data.scheduleSnapshot);
    const amountDue=Number(data.adjustedAmountDue??data.amountDue??0),netApplied=Number(data.netAppliedAmount??data.actualPaidAmount??0),outstanding=Math.max(0,amountDue-netApplied);
    return{cycleId:id,studentId:str(data.studentId),ordinal:Number(data.ordinal||0),classId:str(classSnapshot.classId||data.classId),className:str(classSnapshot.className||classSnapshot.name||classSnapshot.classId||data.classId),amountDue,netAppliedAmount:netApplied,outstandingAmount:outstanding,status:str(data.status),targetSessions:Number(scheduleSnapshot.targetSessions||data.target||0),completedSessions:Number(data.progress||0),scheduleSnapshot,snapshotProvenance:str(data.snapshotProvenance),snapshotVersion:str(data.snapshotVersion)};
   }).filter(item=>(item.studentId&&item.outstandingAmount>0)||item.status==='needs_review');
   const dueRows=rows.filter(item=>item.status==='due'),overdueRows=rows.filter(item=>item.status==='overdue'),reviewRows=rows.filter(item=>item.status==='needs_review');
   const quality=rows.every(item=>item.snapshotProvenance.startsWith('exact-cycle')&&item.classId&&item.snapshotVersion==='tuition-cycle-snapshot-v1')?'exact':'best_effort';
   const metrics={totalOutstandingAmount:rows.reduce((n,item)=>n+item.outstandingAmount,0),dueAmount:dueRows.reduce((n,item)=>n+item.outstandingAmount,0),overdueAmount:overdueRows.reduce((n,item)=>n+item.outstandingAmount,0),collectibleCycleCount:rows.filter(item=>item.status==='due'||item.status==='overdue').length,dueCycleCount:dueRows.length,overdueCycleCount:overdueRows.length,reviewCycleCount:reviewRows.length,collectibleStudentCount:new Set(rows.filter(item=>item.status==='due'||item.status==='overdue').map(item=>item.studentId)).size,dueStudentCount:new Set(dueRows.map(item=>item.studentId)).size,overdueStudentCount:new Set(overdueRows.map(item=>item.studentId)).size};
   const document={schemaVersion:1,version:Number(previous.get('version')||0)+1,monthKey,domain:'tuition_debt',metrics,rows,quality,warning:quality==='best_effort'?'Dữ liệu legacy thiếu snapshot đầy đủ; báo cáo chỉ ở mức best-effort, không tự động suy diễn.':'',source:'firebase-cycle-snapshot',snapshotAt:now,snapshotBy:actor.uid,createdAt:previous.exists?previous.get('createdAt'):now,createdBy:previous.exists?previous.get('createdBy'):actor.uid};
   tx.set(ref,document,{merge:false});return{entityId:monthKey,result:{monthKey,version:document.version,quality,rowCount:rows.length,metrics},audit:{changedFields:Object.keys(document),previousVersion:Number(previous.get('version')||0),nextVersion:document.version,before:previous.data(),after:document}};
  }
  const monthKey=month(command.payload.monthKey),start=`${monthKey}-01`,endDate=new Date(`${start}T00:00:00Z`);endDate.setUTCMonth(endDate.getUTCMonth()+1);const end=endDate.toISOString().slice(0,10);
  // Cash mutations also write this document; reading it makes a concurrent
  // incremental receipt/refund retry this rebuild instead of losing the delta.
  await tx.get(db.doc(`monthlySummaries/${monthKey}-finance`));
  const [students,classes,lessons,payments,expenses,assessments,adjustments]=await Promise.all([
   tx.get(db.collection('students')),tx.get(db.collection('classes').where('status','==','active')),tx.get(db.collection('lessonSessions').where('businessDate','>=',start).where('businessDate','<',end)),tx.get(db.collection('payments').where('paidDate','>=',start).where('paidDate','<',end)),tx.get(db.collection('expenses').where('expenseDate','>=',start).where('expenseDate','<',end)),tx.get(db.collection('assessments').where('assessmentDate','>=',start).where('assessmentDate','<',end)),tx.get(db.collection('financeAdjustments').where('effectiveDate','>=',start).where('effectiveDate','<',end))]);
  const activeStudents=students.docs.filter(d=>activeInMonth(d.data(),start,end));
  const taught = lessons.docs.filter(d => ['recorded', 'completed'].includes(d.get('status') || 'recorded') && !isOffSession(d));
  const attendanceTotal = taught.reduce((sum, d) => (d.get('attendanceState') || 'complete') === 'complete'
    ? sum + Number(d.get('attendanceCount.total') || 0) : sum, 0);
  const isConfirmedDocument=(status:unknown)=>!status||status==='confirmed';const confirmedPayments=payments.docs.filter(d=>isConfirmedDocument(d.get('status'))&&Number(d.get('amount'))>0),confirmedExpenses=expenses.docs.filter(d=>isConfirmedDocument(d.get('status'))),confirmedRefunds=adjustments.docs.filter(d=>d.get('status')==='confirmed'&&d.get('type')==='refund'),refundReversals=adjustments.docs.filter(d=>d.get('status')==='confirmed'&&d.get('type')==='reversal'&&d.get('originalType')==='refund');const summaries:Record<string,Row>={training:{activeStudentCount:activeStudents.length,activeClassCount:classes.size},operations:{lessonCount:taught.length,attendanceTotal},finance:{paymentCount:confirmedPayments.length,paymentTotal:sum(confirmedPayments,'amount'),expenseCount:confirmedExpenses.length+confirmedRefunds.length+refundReversals.length,expenseTotal:sum(confirmedExpenses,'amount')+sum(confirmedRefunds,'amount')-sum(refundReversals,'amount'),refundCount:confirmedRefunds.length,refundReversalCount:refundReversals.length,refundTotal:sum(confirmedRefunds,'amount')-sum(refundReversals,'amount')},scores:{assessmentCount:assessments.docs.filter(d=>d.get('status')!=='voided').length,finalizedCount:assessments.docs.filter(d=>d.get('status')==='finalized').length}};
  Object.entries(summaries).forEach(([domain,data])=>tx.set(db.doc(`monthlySummaries/${monthKey}-${domain}`),{schemaVersion:1,monthKey,domain,...data,source:'firebase-live',rebuiltAt:now,rebuiltBy:actor.uid},{merge:false}));return{entityId:monthKey,result:{monthKey,summaryCount:4,summaries},audit:{changedFields:['training','operations','finance','scores'],reason:command.reason}};
 }});
}
