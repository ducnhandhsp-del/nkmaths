import { FieldPath, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { anchoredDate, tuitionPeriodBusinessMonth } from './monthlyTuition';
import { classRateAt } from './rateSettings';
import { evaluateDomainWriteAccess } from '../shared/mutations';
import { payloadHash } from '../shared/idempotency';

export const tuitionBusinessDate = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date());
const validDate=(v:unknown):v is string => typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v+'T00:00:00Z')) && new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
export function currentTuitionBounds(anchor:string,day:number,asOf:string){
 if(!validDate(anchor)||!validDate(asOf)||anchor>asOf||!Number.isInteger(day)||day<1||day>31)return null;
 let offset=(Number(asOf.slice(0,4))-Number(anchor.slice(0,4)))*12+Number(asOf.slice(5,7))-Number(anchor.slice(5,7));
 if(anchoredDate(anchor,day,offset)>asOf)offset--;
 if(offset<0)return null;
 return {periodStart:anchoredDate(anchor,day,offset),periodEndExclusive:anchoredDate(anchor,day,offset+1)};
}
export type SweepRow={studentId:string;status:'created'|'existing'|'skipped'|'blocked';reason?:string;periodId?:string;amount?:number};
export async function ensureCurrentStudentTuition(db:Firestore,studentId:string,asOf=tuitionBusinessDate(),dryRun=false):Promise<SweepRow>{
 if(!validDate(asOf))throw Error('Invalid sweep business date');
 return db.runTransaction(async tx=>{
  const result=(status:SweepRow['status'],reason:string):SweepRow=>({studentId,status,reason});
  const routing=await tx.get(db.doc('settings/backendRouting'));
  const gate=evaluateDomainWriteAccess(routing.data()||{},'finance','finance-v1');
  if(!gate.allowed)return result('skipped',gate.code);
  const student=await tx.get(db.doc('students/'+studentId));
  if(!student.exists||student.get('status')!=='active')return result('skipped','inactive');
  const s=student.data()||{},classId=String(s.currentClassId||s.classId||'');
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(classId))return result('blocked','missing_class');
  if(!validDate(s.startDate))return result('blocked','missing_start_date');
  if(s.startDate>asOf)return result('skipped','not_started');
  if(s.endDate&&!validDate(s.endDate))return result('blocked','invalid_end_date');
  if(s.endDate&&s.endDate<=asOf)return result('skipped','enrollment_ended');
  const klass=await tx.get(db.doc('classes/'+classId)),c=klass.data()||{};
  if(!klass.exists||c.status!=='active')return result('skipped','class_inactive');
  if(c.startDate&&!validDate(c.startDate))return result('blocked','invalid_class_start');
  if(c.startDate&&c.startDate>asOf)return result('skipped','class_not_started');
  if(c.endDate&&(!validDate(c.endDate)||c.endDate<=asOf))return result('skipped','class_ended');
  const agreements=await tx.get(db.collection('tuitionAgreements').where('studentId','==',studentId).limit(101));
  if(agreements.size>100)return result('blocked','too_many_agreements');
  const active=agreements.docs.filter(a=>a.get('status')==='active'&&a.get('effectiveFrom')<=asOf&&(!a.get('effectiveUntil')||a.get('effectiveUntil')>asOf));
  let agreement=active[0]?.data(),agreementId=active[0]?.id,initial=false;
  if(active.length>1)return result('blocked','ambiguous_agreement');
  if(!agreement){
   if(c.startDate&&s.startDate<c.startDate)return result('blocked','class_start_mismatch');
   if(!agreements.empty)return result('blocked','no_current_agreement');
   const [periods,cycles,receipts]=await Promise.all([
    tx.get(db.collection('tuitionAccounts/'+studentId+'/periods').limit(1)),
    tx.get(db.collection('tuitionAccounts/'+studentId+'/cycles').limit(1)),
    tx.get(db.collection('payments').where('studentId','==',studentId).limit(1)),
   ]);
   if(!periods.empty||!cycles.empty||!receipts.empty)return result('blocked','history_without_agreement');
   const amount=classRateAt(c,asOf);
   if(!Number.isSafeInteger(amount)||amount<=0)return result('blocked','missing_class_rate');
   initial=true;agreementId='INITIAL-'+studentId+'-'+s.startDate;
   agreement={schemaVersion:1,version:1,studentId,amount,label:'Theo lớp',effectiveFrom:s.startDate,effectiveUntil:null,anchorDay:Number(s.startDate.slice(-2)),status:'active',cadence:'monthly',rateScope:'class',rateSource:'automatic_class_setup',classId};
  }
  if(agreement.classId&&agreement.rateScope==='class'&&agreement.classId!==classId)return result('blocked','class_rate_transfer_requires_review');
  if(agreement.cadence&&agreement.cadence!=='monthly')return result('blocked','unsupported_cadence');
  const bounds=currentTuitionBounds(String(agreement.effectiveFrom||''),Number(agreement.anchorDay),asOf);
  if(!bounds||bounds.periodStart<s.startDate)return result('blocked','invalid_period_boundary');
  if(agreement.effectiveUntil&&(!validDate(agreement.effectiveUntil)||bounds.periodEndExclusive>agreement.effectiveUntil))return result('blocked','rate_ends_inside_period');
  if(s.endDate&&s.endDate<bounds.periodEndExclusive)return result('blocked','enrollment_ends_inside_period');
  if(c.endDate&&c.endDate<bounds.periodEndExclusive)return result('blocked','class_ends_inside_period');
  const amount=Number(agreement.amount);
  if(!Number.isSafeInteger(amount)||amount<=0)return result('blocked','invalid_agreement_rate');
  const periodId='period-'+bounds.periodStart,periodRef=db.doc('tuitionAccounts/'+studentId+'/periods/'+periodId);
  const ownPeriods=await tx.get(db.collection('tuitionAccounts/'+studentId+'/periods').limit(121));
  if(ownPeriods.size>120)return result('blocked','too_many_periods');
  const existing=ownPeriods.docs.find(p=>p.id===periodId);
  if(existing)return {studentId,status:'existing',periodId};
  // A different historical/legacy ID may already cover this service range.
  if(ownPeriods.docs.some(p=>String(p.get('periodStart')||'')<bounds.periodEndExclusive&&String(p.get('periodEndExclusive')||'')>bounds.periodStart))return result('blocked','overlapping_existing_period');
  const auditRef=db.doc('auditLogs/AUTO-TUITION-'+studentId+'-'+bounds.periodStart);
  if((await tx.get(auditRef)).exists)return result('blocked','audit_exists_without_period');
  if(initial&&(await tx.get(db.doc('tuitionAgreements/'+agreementId))).exists)return result('blocked','agreement_id_conflict');
  const outcome:SweepRow={studentId,status:'created',periodId,amount};
  if(dryRun)return outcome;
  const now=Timestamp.now(),meta={createdAt:now,createdBy:'system-tuition-period-sweep',updatedAt:now,updatedBy:'system-tuition-period-sweep'};
  if(initial)tx.create(db.doc('tuitionAgreements/'+agreementId),{...agreement,...meta});
  const period={schemaVersion:1,version:1,studentId,agreementId,...bounds,dueDate:bounds.periodEndExclusive,...tuitionPeriodBusinessMonth(bounds.periodEndExclusive),
   originalAmountDue:amount,adjustmentTotal:0,amountDue:amount,amountPaid:0,refundedAmount:0,balance:amount,status:'unpaid',classId,className:String(c.name||c.classCode||classId),
   agreementSnapshot:{id:agreementId,amount,label:String(agreement.label||''),anchorDay:Number(agreement.anchorDay),...(agreement.rateScope?{rateScope:agreement.rateScope}:{}),...(agreement.rateSource?{rateSource:agreement.rateSource}:{})},
   classSnapshot:{classId,className:String(c.name||c.classCode||classId)},reviewRequired:false,reviewReason:'',...meta};
  tx.create(periodRef,period);
  tx.create(auditRef,{schemaVersion:2,action:'finance.autoEnsureTuitionPeriod',actorUid:'system-tuition-period-sweep',resultCode:'SUCCESS',source:'scheduled',businessDate:asOf,studentId,periodId,agreementId,initial,amount,occurredAt:now,changedFields:['tuitionPeriod',...(initial?['tuitionAgreement']:[])],sourceHash:payloadHash({student:s,klass:c,agreement}),previousVersion:0,nextVersion:1});
  return outcome;
 });
}
export async function runTuitionPeriodSweep(db:Firestore,asOf=tuitionBusinessDate(),dryRun=false){
 const rows:SweepRow[]=[];let cursor:string|undefined;
 while(true){
  const query=db.collection('students').where('status','==','active').orderBy(FieldPath.documentId()).limit(100);
  const page=await (cursor?query.startAfter(cursor):query).get();
  for(const s of page.docs)rows.push(await ensureCurrentStudentTuition(db,s.id,asOf,dryRun));
  if(page.size<100)break;cursor=page.docs.at(-1)!.id;
 }
 return {businessDate:asOf,dryRun,created:rows.filter(r=>r.status==='created').length,existing:rows.filter(r=>r.status==='existing').length,blocked:rows.filter(r=>r.status==='blocked').length,skipped:rows.filter(r=>r.status==='skipped').length,rows};
}

