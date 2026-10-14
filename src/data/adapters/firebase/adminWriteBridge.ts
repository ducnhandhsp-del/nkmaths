import type { FirebaseClientConfig } from '../../../firebase/config';
import { invokeAdminCallable } from '../../../firebase/callable';
import { classifyEntityReadBack } from '../../../writeVerification';

type Row=Record<string,any>;
const uuid=()=>crypto.randomUUID();
const pendingCommands = new WeakMap<FirebaseClientConfig, Map<string, string>>();
const canonical = (value:any):string => Array.isArray(value)
 ? `[${value.map(canonical).join(',')}]`
 : value && typeof value === 'object'
 ? `{${Object.keys(value).filter(key=>value[key]!==undefined).sort().map(key=>`${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`
 : JSON.stringify(value) ?? 'null';
const callable=async(config:FirebaseClientConfig,name:string,action:string,input:Row,expectedVersion?:number,reason?:string,requestId?:string)=>{
 const {requestId:payloadRequestId,...payload}=input;
 const key=canonical({name,action,payload,expectedVersion,reason});
 let pending=pendingCommands.get(config);
 if(!pending){pending=new Map();pendingCommands.set(config,pending);}
 const identity=requestId||payloadRequestId||pending.get(key)||uuid();
 pending.set(key,identity);
 try {
  const data=await invokeAdminCallable<Row,any>(config,name,{action,command:{requestId:identity,payload,...(expectedVersion!==undefined?{expectedVersion}:{}),...(reason?{reason}:{})}});
  const result={ok:true,...(data?.data||data||{})};
  const financeWriteCollection = action==='savePayment'||action==='updatePayment'
    ? 'payments'
    : action==='saveExpense'||action==='updateExpense' ? 'expenses' : '';
  const acknowledged = financeWriteCollection
    ? await financeWriteReadBack(config, financeWriteCollection, result)
    : result;
  const entityCollection = ({
   saveStudent:'students', saveTeacher:'teachers', saveClass:'classes',
   deactivateStudent:'students', deactivateTeacher:'teachers', deactivateClass:'classes',
   saveLesson:'lessonSessions', saveLeaveRequest:'leaveRequests', voidLesson:'lessonSessions',
   voidPayment:'payments', voidExpense:'expenses',
   saveAssessment:'assessments', saveScores:'assessments', reopenAssessment:'assessments',
   voidAssessment:'assessments', syncAssessmentRoster:'assessments',
   saveAppSettings:'settings',
  } as Record<string,string>)[action] || '';
  if(entityCollection) {
   const {getAdminFirestore}=await import('../../../firebase/firestore');
   const {doc,getDocFromServer}=await import('firebase/firestore');
   const db=await getAdminFirestore(config);
   const snap=await getDocFromServer(doc(db,entityCollection,result.id));
   const verification=classifyEntityReadBack(snap.exists(),snap.get('version'),result.version);
   if(verification==='newer')throw Object.assign(new Error('Dữ liệu vừa lưu đã có thay đổi mới hơn. Giữ nội dung đang nhập, tải lại và đối chiếu trước khi sửa tiếp.'),{code:'functions/unavailable'});
   if(verification!=='verified')throw Object.assign(new Error('Máy chủ đã nhận yêu cầu nhưng chưa xác minh được dữ liệu. Giữ form và tải lại để kiểm tra trước khi sửa nội dung.'),{code:'functions/unavailable'});
   if(action.startsWith('void') && snap.get('status')!=='voided')throw Object.assign(new Error('Chưa xác minh được trạng thái hủy. Tải lại và kiểm tra trước khi thao tác tiếp.'),{code:'functions/unavailable'});
   if(action.startsWith('deactivate') && snap.get('status')!=='inactive')throw Object.assign(new Error('Chưa xác minh được trạng thái ngừng hoạt động. Tải lại để kiểm tra.'),{code:'functions/unavailable'});
   acknowledged.readBackVerified=true;
  }
  if(action==='saveTuitionRateChange' || action==='saveStudent' && result.readBack?.length) {
   const {getAdminFirestore}=await import('../../../firebase/firestore');
   const {doc,getDocFromServer}=await import('firebase/firestore');
   const db=await getAdminFirestore(config);
   for(const item of result.readBack || []) {
    const snap=await getDocFromServer(doc(db,item.path));
    if(!snap.exists() || Object.entries(item.fields).some(([key,value])=>canonical(snap.get(key))!==canonical(value)))throw Object.assign(new Error('Chưa xác minh được mức học phí. Hãy tải lại trước khi thao tác tiếp.'),{code:'functions/unavailable'});
   }
   acknowledged.readBackVerified=true;
  }
  if(action==='setTuitionPeriodCollection') {
   const {getAdminFirestore}=await import('../../../firebase/firestore');
   const {doc,getDocFromServer,collection,getDocsFromServer,query,limit,orderBy,documentId,startAfter}=await import('firebase/firestore');
   const db=await getAdminFirestore(config);
   const snap=await getDocFromServer(doc(db,'tuitionAccounts',payload.studentId,'periods',result.id));
   if(classifyEntityReadBack(snap.exists(),snap.get('version'),result.version)!=='verified' || Number(snap.get('amountDue'))!==Number(result.amountDue))throw Object.assign(new Error('Chưa xác minh được khoản thu của kỳ. Giữ nội dung và thử lại.'),{code:'functions/unavailable'});
   const adjustmentCollection=collection(db,'tuitionAccounts',payload.studentId,'periods',result.id,'adjustments');
   const adjustments: Row[]=[];
   let cursor: any;
   while(true) {
    const history=await getDocsFromServer(query(adjustmentCollection,orderBy(documentId()),...(cursor?[startAfter(cursor)]:[]),limit(100)));
    adjustments.push(...history.docs.map(item=>item.data()));
    if(history.size<100)break;
    cursor=history.docs.at(-1);
   }
   acknowledged.period={...snap.data(),id:snap.id,adjustments};
  }
  if(action==='setTuitionAccountReview') {
   const {getAdminFirestore}=await import('../../../firebase/firestore');
   const {doc,getDocFromServer}=await import('firebase/firestore');
   const db=await getAdminFirestore(config);
   const snap=await getDocFromServer(doc(db,'tuitionAccounts',payload.studentId));
   const review=snap.get('review');
   if(!review || Number(review.version)!==Number(result.reviewVersion) || review.status!==payload.decision || review.snapshotKey!==payload.snapshotKey)throw Object.assign(new Error('Chưa xác minh được kết quả kiểm tra. Giữ lựa chọn và thử lại.'),{code:'functions/unavailable'});
   acknowledged.review={...review,checkedAt:review.checkedAt?.toDate?.().toISOString() || review.checkedAt};
  }
  pending.delete(key);
  return acknowledged;
 } catch(error) {
  const code=String((error as {code?:unknown})?.code||'').replace(/^functions\//,'');
  // Definitive rejections are not retryable commands. Unknown/network failures
  // may have committed; retain their identity until acknowledged or page exit.
  if(['invalid-argument','permission-denied','unauthenticated','aborted','failed-precondition','not-found','already-exists','out-of-range','unimplemented'].includes(code))pending.delete(key);
  throw error;
 }
};
const expected=(body:Row)=>{const value=Number(body.expectedVersion??body.version);return Number.isInteger(value)&&value>=0?value:undefined;};
const financeWriteReadBack = async (config:FirebaseClientConfig, collection:string, result:Row) => {
 const {getAdminFirestore} = await import('../../../firebase/firestore');
 const {doc,getDocFromServer} = await import('firebase/firestore');
 const db=await getAdminFirestore(config);
 const snapshot=await getDocFromServer(doc(db,collection,result.id));
 if(!snapshot.exists() || Number(snapshot.get('version'))!==Number(result.version) || snapshot.get('status')!=='confirmed') {
  throw Object.assign(new Error('Không xác minh được phiếu vừa lưu; hãy tải lại trước khi thao tác tiếp.'),{code:'functions/unavailable'});
 }
 if(collection==='payments' && result.tuitionPeriodId && result.periodVersion !== undefined) {
  const period=await getDocFromServer(doc(db,'tuitionAccounts',result.studentId,'periods',result.tuitionPeriodId));
  if(!period.exists() || Number(period.get('version'))!==Number(result.periodVersion) || Number(period.get('amountDue'))!==Number(result.amountDue) || Number(period.get('amountPaid'))!==Number(result.amountPaid) || Number(period.get('balance'))!==Number(result.balance)) {
   throw Object.assign(new Error('Kỳ học phí chưa được xác minh; hãy tải lại trước khi thu tiếp.'),{code:'functions/unavailable'});
  }
  if(result.previousTuitionPeriodId) {
   const previous=await getDocFromServer(doc(db,'tuitionAccounts',result.studentId,'periods',result.previousTuitionPeriodId));
   if(!previous.exists() || Number(previous.get('version'))!==Number(result.previousPeriodVersion) || Number(previous.get('amountDue'))!==Number(result.previousAmountDue) || Number(previous.get('amountPaid'))!==Number(result.previousAmountPaid) || Number(previous.get('balance'))!==Number(result.previousBalance)) {
    throw Object.assign(new Error('Kỳ cũ chưa được xác minh; hãy tải lại trước khi thao tác tiếp.'),{code:'functions/unavailable'});
   }
  }
 }
 return {...result,document:snapshot.data(),readBackVerified:true};
};
export const normalizeAdminTime=(value:any)=>{
 const match=String(value||'').trim().match(/(?:^|\s)(\d{1,2})(?:h|:)([0-5]\d)?(?:\s|$)/i);
 if(!match)return '';
 const hour=Number(match[1]);
 if(hour<0||hour>23)return '';
 return `${String(hour).padStart(2,'0')}:${match[2]||'00'}`;
};
const weekday=(value:any)=>{const x=String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();if(/\bcn\b|chu nhat/.test(x))return 7;const m=x.match(/(?:thu\s*)?([2-7])/);return m?Number(m[1])-1:0;};
const schedules=(body:Row)=>[body.Buoi1,body.Buoi2,body.Buoi3].filter(Boolean).map((label:any,i)=>({ruleId:`${body.MaLop}-${i+1}`,weekday:weekday(label),startTime:normalizeAdminTime(label),endTime:''})).map(x=>({...x,endTime:x.startTime?`${String((Number(x.startTime.slice(0,2))+2)%24).padStart(2,'0')}:${x.startTime.slice(3)}`:''}));

export function createAdminWriteBridge(config:FirebaseClientConfig){return async(body:Row)=>{const send=(...args:Parameters<typeof callable>)=>{args[6]=body.requestId;return callable(...args);};const action=String(body.action||'');
 if(['saveHS','updateHS'].includes(action))return send(config,'trainingWrite','saveStudent',{...body,id:body.id||body.studentCode},expected(body));
 if(action==='deleteHS')return send(config,'trainingWrite','deactivateStudent',{id:body.id},body.expectedVersion,'Ngừng học từ giao diện Admin');
 if(['saveTeacher','updateTeacher'].includes(action))return send(config,'trainingWrite','saveTeacher',{...body,id:body.id||body.MaGV,name:body.name||body.HoTen},expected(body));
 if(action==='deleteTeacher')return send(config,'trainingWrite','deactivateTeacher',{id:body.id},body.expectedVersion,'Ngừng hoạt động từ giao diện Admin');
 if(['saveClass','updateClass'].includes(action))return send(config,'trainingWrite','saveClass',{...body,id:body.MaLop,name:body.TenLop,grade:body.Khoi,teacherId:body.MaGV,branch:body.CoSo,defaultTuition:body.HocPhiMacDinh,schedule:Array.isArray(body.schedule)?body.schedule:schedules(body)},expected(body));
 if(['previewTuitionRateChange','saveTuitionRateChange'].includes(action))return send(config,'financeWrite',action,{scope:body.scope,targetId:body.targetId,mode:body.mode,amount:body.amount,notBefore:body.notBefore,...(body.previewToken?{previewToken:body.previewToken}:{})},expected(body));
 if(action==='deleteClass')return send(config,'trainingWrite','deactivateClass',{id:body.id},body.expectedVersion,'Ngừng hoạt động từ giao diện Admin');
 if(action==='transferStudents')return send(config,'trainingWrite','transferStudents',{studentIds:(body.students||[]).map((s:Row)=>s.id),targetClassId:body.targetClassId,transferDate:body.transferDate},undefined,'Chuyển lớp từ giao diện Admin');
 if(['saveDiary','updateDiary'].includes(action))return send(config,'operationsWrite','saveLesson',{...body,id:body.originalId,classId:body.classId,teacherId:body.teacherId||body.maGV,startTime:normalizeAdminTime(body.caDay),businessDate:body.date,scheduleOccurrenceId:body.scheduleOccurrenceId,shiftId:body.shiftId,attendanceState:body.attendanceState,attendanceStateReason:body.attendanceStateReason,attendanceList:body.attendanceList},expected(body));
 if(action==='savePayment')return send(config,'financeWrite','savePayment',{...body,id:body.soCT,receiptNumber:body.soCT,studentId:body.maHS,classId:body.maLop,tuitionCycleId:body.tuitionCycleId,tuitionPeriodId:body.tuitionPeriodId,paidDate:body.date,tuitionMonth:body.thangHP,tuitionYear:body.namHP,amount:body.soTien,payerName:body.nguoiNop,collectorName:body.nguoiThu,description:body.description||body.dienGiai,note:body.note||body.ghiChu},expected(body));
 if(action==='updatePayment')return send(config,'financeWrite','updatePayment',{id:body.soCT,receiptNumber:body.soCT,tuitionPeriodId:body.tuitionPeriodId,paidDate:body.date,amount:body.soTien,method:body.method,payerName:body.nguoiNop,collectorName:body.nguoiThu,description:body.description??body.dienGiai,note:body.note??body.ghiChu},expected(body));
 if(action==='saveTuitionAgreement')return send(config,'financeWrite',action,{...body,id:body.id,studentId:body.studentId,amount:body.amount,effectiveFrom:body.effectiveFrom,anchorDay:body.anchorDay,label:body.label,enrollmentId:body.enrollmentId},expected(body),String(body.reason||'').trim()||'Tạo thỏa thuận học phí');
 if(action==='ensureTuitionPeriod')return send(config,'financeWrite',action,{...body,studentId:body.studentId,agreementId:body.agreementId,periodStart:body.periodStart},expected(body),String(body.reason||'').trim()||'Tạo kỳ học phí theo thỏa thuận');
 if(['adjustTuitionPeriod','setTuitionPeriodCollection'].includes(action))return send(config,'financeWrite',action,{...body,studentId:body.studentId,periodStart:body.periodStart,amountDue:body.amountDue},expected(body),String(body.reason||'').trim());
 if(action==='setTuitionAccountReview')return send(config,'financeWrite',action,{studentId:body.studentId,decision:body.decision,snapshotKey:body.snapshotKey},body.expectedVersion);
 if(action==='deletePayment')return send(config,'financeWrite','voidPayment',{id:body.docNum},body.expectedVersion,String(body.reason||'').trim()||'Hủy từ giao diện Admin');
 if(action==='saveFinanceAdjustment')return send(config,'financeWrite','saveAdjustment',{id:body.id,adjustmentNumber:body.adjustmentNumber,paymentId:body.paymentId,type:body.type,targetClassId:body.targetClassId,direction:body.direction,amount:body.amount,effectiveDate:body.effectiveDate},undefined,String(body.reason||'').trim());
 if(action==='reverseFinanceAdjustment')return send(config,'financeWrite','reverseAdjustment',{id:body.id,adjustmentId:body.adjustmentId,effectiveDate:body.effectiveDate},undefined,String(body.reason||'').trim());
 if(action==='reconcileFinance')return send(config,'financeWrite','reconcileFinance',{id:body.id});
 if(action==='saveExpense')return send(config,'financeWrite','saveExpense',{...body,id:body.soCT,voucherNumber:body.soCT,expenseDate:body.date,amount:body.amount,content:body.description,description:body.description,spenderName:body.spender,note:body.note},expected(body));
 if(action==='updateExpense')return send(config,'financeWrite','updateExpense',{id:body.soCT,voucherNumber:body.soCT,expenseDate:body.date,amount:body.amount,category:body.category,content:body.description,spenderName:body.spender,note:body.note,method:body.method},expected(body));
 if(action==='deleteExpense')return send(config,'financeWrite','voidExpense',{id:body.docNum},body.expectedVersion,String(body.reason||'').trim()||'Hủy từ giao diện Admin');
 throw new Error(`Thao tác ${action} chưa được phép trên Firebase.`);
};}

export function createScoresWriteBridge(config:FirebaseClientConfig){return async(body:Row)=>{const send=(...args:Parameters<typeof callable>)=>{args[6]=body.requestId;return callable(...args);};const raw=String(body.action||''),action=raw==='updateAssessment'||raw==='saveAssessment'?'saveAssessment':raw==='deleteAssessment'?'voidAssessment':raw;const payload=action==='saveAssessment'?{...body,title:body.name||body.title,assessmentDate:body.date||body.assessmentDate,scale:body.maxScore||body.scale,lessonSessionId:body.lessonId||body.lessonSessionId,rosterStudentIds:body.rosterStudentIds||body.expectedStudentIds}:action==='saveScores'?{...body,assessmentId:body.assessmentId}: {id:body.id,reason:body.reason};const expected=Number(body.expectedVersion);return send(config,'scoresWrite',action,payload,Number.isInteger(expected)&&expected>0?expected:undefined,body.reason);};}

export function createReportsWriteBridge(config:FirebaseClientConfig){return{
 saveAppSettings:(payload:Row,expectedVersion:number)=>callable(config,'reportsWrite','saveAppSettings',payload,expectedVersion),
 rebuildMonthlySummaries:(monthKey:string)=>callable(config,'reportsWrite','rebuildMonthlySummaries',{monthKey}),
 rebuildTuitionMonthlySnapshot:(monthKey:string)=>callable(config,'reportsWrite','rebuildTuitionMonthlySnapshot',{monthKey}),
};}
