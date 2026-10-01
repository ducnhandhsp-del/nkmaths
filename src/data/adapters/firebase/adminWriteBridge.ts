import type { FirebaseClientConfig } from '../../../firebase/config';
import { invokeAdminCallable } from '../../../firebase/callable';

type Row=Record<string,any>;
const uuid=()=>crypto.randomUUID();
const callable=async(config:FirebaseClientConfig,name:string,action:string,payload:Row,expectedVersion?:number,reason?:string)=>{const data=await invokeAdminCallable<Row,any>(config,name,{action,command:{requestId:uuid(),payload,...(expectedVersion!==undefined?{expectedVersion}:{}),...(reason?{reason}:{})}});return {ok:true,...(data?.data||data||{})};};
const expected=(body:Row)=>{const value=Number(body.expectedVersion??body.version);return Number.isInteger(value)&&value>=0?value:undefined;};
export const normalizeAdminTime=(value:any)=>{
 const match=String(value||'').trim().match(/(?:^|\s)(\d{1,2})(?:h|:)([0-5]\d)?(?:\s|$)/i);
 if(!match)return '';
 const hour=Number(match[1]);
 if(hour<0||hour>23)return '';
 return `${String(hour).padStart(2,'0')}:${match[2]||'00'}`;
};
const weekday=(value:any)=>{const x=String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();if(/\bcn\b|chu nhat/.test(x))return 7;const m=x.match(/(?:thu\s*)?([2-7])/);return m?Number(m[1])-1:0;};
const schedules=(body:Row)=>[body.Buoi1,body.Buoi2,body.Buoi3].filter(Boolean).map((label:any,i)=>({ruleId:`${body.MaLop}-${i+1}`,weekday:weekday(label),startTime:normalizeAdminTime(label),endTime:''})).map(x=>({...x,endTime:x.startTime?`${String((Number(x.startTime.slice(0,2))+2)%24).padStart(2,'0')}:${x.startTime.slice(3)}`:''}));

export function createAdminWriteBridge(config:FirebaseClientConfig){return async(body:Row)=>{const action=String(body.action||'');
 if(['saveHS','updateHS'].includes(action))return callable(config,'trainingWrite','saveStudent',{...body,id:body.id||body.studentCode},expected(body));
 if(action==='deleteHS')return callable(config,'trainingWrite','deactivateStudent',{id:body.id},body.expectedVersion,'Ngừng học từ giao diện Admin');
 if(['saveTeacher','updateTeacher'].includes(action))return callable(config,'trainingWrite','saveTeacher',{...body,id:body.id||body.MaGV,name:body.name||body.HoTen},expected(body));
 if(action==='deleteTeacher')return callable(config,'trainingWrite','deactivateTeacher',{id:body.id},body.expectedVersion,'Ngừng hoạt động từ giao diện Admin');
 if(['saveClass','updateClass'].includes(action))return callable(config,'trainingWrite','saveClass',{...body,id:body.MaLop,name:body.TenLop,grade:body.Khoi,teacherId:body.MaGV,branch:body.CoSo,defaultTuition:body.HocPhiMacDinh,schedule:schedules(body)},expected(body));
 if(action==='deleteClass')return callable(config,'trainingWrite','deactivateClass',{id:body.id},body.expectedVersion,'Ngừng hoạt động từ giao diện Admin');
 if(action==='transferStudents')return callable(config,'trainingWrite','transferStudents',{studentIds:(body.students||[]).map((s:Row)=>s.id),targetClassId:body.targetClassId,transferDate:body.transferDate},undefined,'Chuyển lớp từ giao diện Admin');
 if(['saveDiary','updateDiary'].includes(action))return callable(config,'operationsWrite','saveLesson',{...body,id:body.originalId,classId:body.classId,teacherId:body.teacherId||body.maGV,startTime:normalizeAdminTime(body.caDay),businessDate:body.date,scheduleOccurrenceId:body.scheduleOccurrenceId,shiftId:body.shiftId,attendanceState:body.attendanceState,attendanceStateReason:body.attendanceStateReason,attendanceList:body.attendanceList},expected(body));
 if(['savePayment','updatePayment'].includes(action))return callable(config,'financeWrite','savePayment',{...body,id:body.soCT,receiptNumber:body.soCT,studentId:body.maHS,classId:body.maLop,tuitionCycleId:body.tuitionCycleId,tuitionPeriodId:body.tuitionPeriodId,paidDate:body.date,tuitionMonth:body.thangHP,tuitionYear:body.namHP,amount:body.soTien,payerName:body.nguoiNop,collectorName:body.nguoiThu,description:body.description||body.dienGiai,note:body.note||body.ghiChu},expected(body));
 if(action==='saveTuitionAgreement')return callable(config,'financeWrite',action,{...body,id:body.id,studentId:body.studentId,amount:body.amount,effectiveFrom:body.effectiveFrom,anchorDay:body.anchorDay,label:body.label,enrollmentId:body.enrollmentId},expected(body),String(body.reason||'').trim()||'Tạo thỏa thuận học phí');
 if(action==='ensureTuitionPeriod')return callable(config,'financeWrite',action,{...body,studentId:body.studentId,agreementId:body.agreementId,periodStart:body.periodStart},expected(body),String(body.reason||'').trim()||'Tạo kỳ học phí theo thỏa thuận');
 if(action==='adjustTuitionPeriod')return callable(config,'financeWrite',action,{...body,studentId:body.studentId,periodStart:body.periodStart,amountDue:body.amountDue},expected(body),String(body.reason||'').trim());
 if(action==='deletePayment')return callable(config,'financeWrite','voidPayment',{id:body.docNum},body.expectedVersion,String(body.reason||'').trim()||'Hủy từ giao diện Admin');
 if(action==='saveFinanceAdjustment')return callable(config,'financeWrite','saveAdjustment',{id:body.id,adjustmentNumber:body.adjustmentNumber,paymentId:body.paymentId,type:body.type,targetClassId:body.targetClassId,direction:body.direction,amount:body.amount,effectiveDate:body.effectiveDate},undefined,String(body.reason||'').trim());
 if(action==='reverseFinanceAdjustment')return callable(config,'financeWrite','reverseAdjustment',{id:body.id,adjustmentId:body.adjustmentId,effectiveDate:body.effectiveDate},undefined,String(body.reason||'').trim());
 if(action==='reconcileFinance')return callable(config,'financeWrite','reconcileFinance',{id:body.id});
 if(['saveExpense','updateExpense'].includes(action))return callable(config,'financeWrite','saveExpense',{...body,id:body.soCT,voucherNumber:body.soCT,expenseDate:body.date,amount:body.amount,content:body.description,description:body.description,spenderName:body.spender,note:body.note},expected(body));
 if(action==='deleteExpense')return callable(config,'financeWrite','voidExpense',{id:body.docNum},body.expectedVersion,String(body.reason||'').trim()||'Hủy từ giao diện Admin');
 throw new Error(`Thao tác ${action} chưa được phép trên Firebase.`);
};}

export function createScoresWriteBridge(config:FirebaseClientConfig){return async(body:Row)=>{const raw=String(body.action||''),action=raw==='updateAssessment'||raw==='saveAssessment'?'saveAssessment':raw==='deleteAssessment'?'voidAssessment':raw;const payload=action==='saveAssessment'?{...body,title:body.name||body.title,assessmentDate:body.date||body.assessmentDate,scale:body.maxScore||body.scale,lessonSessionId:body.lessonId||body.lessonSessionId,rosterStudentIds:body.rosterStudentIds||body.expectedStudentIds}:action==='saveScores'?{...body,assessmentId:body.assessmentId}: {id:body.id,reason:body.reason};const expected=Number(body.expectedVersion);return callable(config,'scoresWrite',action,payload,Number.isInteger(expected)&&expected>0?expected:undefined,body.reason);};}

export function createReportsWriteBridge(config:FirebaseClientConfig){return{
 saveAppSettings:(payload:Row,expectedVersion:number)=>callable(config,'reportsWrite','saveAppSettings',payload,expectedVersion),
 rebuildMonthlySummaries:(monthKey:string)=>callable(config,'reportsWrite','rebuildMonthlySummaries',{monthKey}),
 rebuildTuitionMonthlySnapshot:(monthKey:string)=>callable(config,'reportsWrite','rebuildTuitionMonthlySnapshot',{monthKey}),
};}
