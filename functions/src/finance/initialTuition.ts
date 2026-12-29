import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { anchoredDate, tuitionPeriodBusinessMonth } from './monthlyTuition';

type Row = Record<string, any>;
export async function planInitialTuition(db:Firestore,tx:Transaction,studentId:string,student:Row,klass:Row,mode:string,amount:number,asOf:string) {
 if(!['class','student'].includes(mode)||!Number.isSafeInteger(amount)||amount<=0)throw new HttpsError('invalid-argument','Chọn nguồn và mức học phí lớn hơn 0.');
 const start=String(student.startDate||''),end=String(student.endDate||''),classId=String(student.currentClassId||student.classId||'');
 if(student.status!=='active'||end)throw new HttpsError('failed-precondition','Chỉ khởi tạo cho học sinh đang học chưa có ngày nghỉ.');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||new Date(start+'T00:00:00Z').toISOString().slice(0,10)!==start)throw new HttpsError('failed-precondition','Cần ngày bắt đầu học hợp lệ.');
 if(klass.status!=='active'||!classId||(klass.startDate&&start<String(klass.startDate)))throw new HttpsError('failed-precondition','Ngày bắt đầu học phải thuộc lớp đang mở.');
 const [agreements,periods,receipts,cycles]=await Promise.all([
  tx.get(db.collection('tuitionAgreements').where('studentId','==',studentId).limit(1)),
  tx.get(db.collection('tuitionAccounts/'+studentId+'/periods').limit(1)),
  tx.get(db.collection('payments').where('studentId','==',studentId).limit(1)),
  tx.get(db.collection('tuitionAccounts/'+studentId+'/cycles').limit(1)),
 ]);
 if(!agreements.empty||!periods.empty||!receipts.empty||!cycles.empty)throw new HttpsError('failed-precondition','Đã có lịch sử học phí; không tự khởi tạo lại.');
 const day=Number(start.slice(-2)),agreementId='INITIAL-'+studentId+'-'+start;
 const changes:Array<{path:string;patch:Row;create:true}>=[{path:'tuitionAgreements/'+agreementId,create:true,patch:{
  schemaVersion:1,version:1,studentId,amount,label:mode==='class'?'Theo lớp':'Mức riêng',effectiveFrom:start,effectiveUntil:null,anchorDay:day,status:'active',cadence:'monthly',rateScope:mode,rateSource:'owner_configured',classId,
 }}];
 for(let i=0;i<13;i++){
  const from=anchoredDate(start,day,i),until=anchoredDate(start,day,i+1);
  if(i>0&&from>asOf)break;
  if(i===12)throw new HttpsError('failed-precondition','Quá 12 kỳ lịch sử; cần đối chiếu riêng trước khởi tạo.');
  changes.push({path:'tuitionAccounts/'+studentId+'/periods/period-'+from,create:true,patch:{
   schemaVersion:1,version:1,studentId,agreementId,periodStart:from,periodEndExclusive:until,dueDate:until,...tuitionPeriodBusinessMonth(until),
   originalAmountDue:amount,adjustmentTotal:0,amountDue:amount,amountPaid:0,refundedAmount:0,balance:amount,
   status:from>asOf?'upcoming':until<=asOf?'overdue':'unpaid',classId,className:String(klass.name||klass.classCode||classId),
   agreementSnapshot:{id:agreementId,amount,label:mode==='class'?'Theo lớp':'Mức riêng',anchorDay:day,rateScope:mode,rateSource:'owner_configured'},
   classSnapshot:{classId,className:String(klass.name||klass.classCode||classId)},reviewRequired:false,reviewReason:'',
  }});
 }
 return changes;
}
