import { Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import type { Actor } from '../shared/contracts';
import { payloadHash, runIdempotentCommand } from '../shared/idempotency';
import { vnd } from '../shared/writeValidation';
import { parseWriteCommand } from '../shared/mutations';
import { requireCapability } from '../shared/permissions';
import { anchoredDate } from './monthlyTuition';
import { planInitialTuition } from './initialTuition';

type Row = Record<string, any>;
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
export function classRateAt(data:Row,date:string):number {
 const scheduled=data.tuitionRateSchedule;
 return Number(scheduled && String(scheduled.effectiveFrom)<=date ? scheduled.amount : data.defaultTuition||0);
}
export function nextRateBoundary(from: string, day: number, asOf: string, notBefore: string): string {
  for (let offset = 0; offset < 240; offset++) {
    const boundary = anchoredDate(from, day, offset);
    if (boundary > asOf && boundary >= notBefore) return boundary;
  }
  throw new HttpsError('invalid-argument', 'Không xác định được kỳ kế tiếp.');
}
async function snapshotPlan(db: Firestore, tx: Transaction, input: Row, transferClassId?: string,
  transferAgreements?: FirebaseFirestore.QueryDocumentSnapshot[]) {
  const scope = input.scope, targetId = String(input.targetId || '').trim();
  if (!['class', 'student'].includes(scope) || !/^[A-Za-z0-9_-]{1,128}$/.test(targetId)) throw new HttpsError('invalid-argument', 'Chọn lớp hoặc học sinh hợp lệ.');
  const mode = scope === 'class' ? 'class' : input.mode;
  if (!['class', 'student'].includes(mode)) throw new HttpsError('invalid-argument', 'Chọn Theo lớp hoặc Mức riêng.');
  const asOf = today(), notBefore = String(input.notBefore || asOf);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(notBefore) || !Number.isFinite(Date.parse(notBefore)) || new Date(notBefore+'T00:00:00Z').toISOString().slice(0,10)!==notBefore || notBefore < asOf) throw new HttpsError('invalid-argument', 'Ngày áp dụng không được ở quá khứ.');
  const students = scope === 'class' ? (await tx.get(db.collection('students'))).docs.filter(d => String(d.get('currentClassId') || d.get('classId')) === targetId) : [await tx.get(db.doc('students/'+targetId))];
  if (students.some(d => !d.exists)) throw new HttpsError('not-found', 'Không tìm thấy học sinh.');
  if (students.filter(d=>d.get('status')==='active').length > 60) throw new HttpsError('failed-precondition', 'Lớp quá 60 học sinh; cần chia đợt có kiểm soát.');
  const classId = transferClassId || (scope === 'class' ? targetId : String(students[0].get('currentClassId') || students[0].get('classId') || ''));
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(classId)) throw new HttpsError('failed-precondition', 'Học sinh chưa có lớp.');
  const klass = await tx.get(db.doc('classes/'+classId));
  if (!klass.exists || klass.get('status')==='inactive') throw new HttpsError('failed-precondition', 'Lớp không còn hoạt động.');
  // Keep the same full documents for the preview token. Transfers have
  // already queried the student's agreements in this very transaction.
  const agreements = transferAgreements ?? [];
  if (!transferAgreements) {
    for (let i = 0; i < students.length; i += 30) {
      const ids = students.slice(i, i + 30).map(s => s.id);
      const chunk = await tx.get(db.collection('tuitionAgreements').where('studentId', 'in', ids));
      agreements.push(...chunk.docs);
    }
  }
  const changes: Array<{path:string; patch:Row; create?:boolean}> = [];
  const applied: Row[] = [], preserved: Row[] = [], blocked: Row[] = [];
  const source: Row[] = [{path:klass.ref.path,data:klass.data()}];
  const classSchedule = klass.get('tuitionRateSchedule') as Row | undefined;
  let classAmount = Number(klass.get('defaultTuition')||0);
  if (classSchedule && String(classSchedule.effectiveFrom)<=notBefore) classAmount=Number(classSchedule.amount);
  const amount = scope==='student' && mode==='class' ? classAmount : vnd(input.amount);
  if (!Number.isSafeInteger(amount) || amount<=0) throw new HttpsError('invalid-argument', 'Nhập mức học phí lớn hơn 0.');
  const key = payloadHash({scope,targetId,mode,amount,notBefore}).slice(0,16);
  for(const s of students.sort((a,b)=>a.id.localeCompare(b.id))) {
    source.push({path:s.ref.path,data:s.data()});
    const own=agreements.filter(a=>a.get('studentId')===s.id);
    source.push(...own.map(a=>({path:a.ref.path,data:a.data()})));
    const active=own.filter(a=>a.get('effectiveFrom')<=asOf && (!a.get('effectiveUntil') || a.get('effectiveUntil')>asOf) && a.get('status')!=='closed');
    const info={studentId:s.id,name:String(s.get('name')||s.id)};
    if(s.get('status')!=='active'){preserved.push({...info,reason:'Đã nghỉ'});continue;}
    const old=active[0];
    const initial=own.length===0;
    if(initial){
      try {
        const initialRate=mode==='class'&&scope==='student'?classRateAt(klass.data()||{},String(s.get('startDate'))):amount;
        const initialChanges=await planInitialTuition(db,tx,s.id,s.data()||{},klass.data()||{},mode,initialRate,asOf);
        changes.push(...initialChanges);
        // Token includes empty history reads: save rebuilds this plan and rejects concurrent creation.
        applied.push({...info,beforeAmount:0,amount:initialRate,effectiveFrom:s.get('startDate'),initial:true});
      }catch(error){blocked.push({...info,reason:error instanceof Error?error.message:'Chưa khởi tạo được'});}
      continue;
    }
    if(active.length!==1&&!initial){blocked.push({...info,reason:'Chưa xác định mức đang áp dụng'});continue;}
    if(scope==='class' && old.get('rateScope')!=='class'){preserved.push({...info,amount:old.get('amount'),reason:old.get('rateScope')==='student'?'Giữ mức riêng':'Chưa chọn Theo lớp'});continue;}
    if(own.some(a=>a.get('effectiveFrom')>asOf && a.get('status')==='active')){blocked.push({...info,reason:'Đã có mức chờ áp dụng'});continue;}
    const anchor=initial?String(s.get('startDate')||''):String(old.get('effectiveFrom'));
    const anchorDay=initial?Number(anchor.slice(-2)):Number(old.get('anchorDay'));
    if(!/^\d{4}-\d{2}-\d{2}$/.test(anchor)||!Number.isInteger(anchorDay)||anchorDay<1||anchorDay>31){blocked.push({...info,reason:'Cần cập nhật ngày bắt đầu học'});continue;}
    const boundary=nextRateBoundary(anchor,anchorDay,asOf,notBefore);
    const rate = scope==='student' && mode==='class' && classSchedule && String(classSchedule.effectiveFrom)<=boundary ? Number(classSchedule.amount) : amount;
    if(s.get('endDate') && String(s.get('endDate'))<=boundary){preserved.push({...info,reason:'Nghỉ trước kỳ áp dụng'});continue;}
    const [periodPage, receiptPage] = await Promise.all([
      tx.get(db.collection(`tuitionAccounts/${s.id}/periods`)),
      tx.get(db.collection('payments').where('studentId','==',s.id)),
    ]);
    const periods=periodPage.docs, receipts=receiptPage.docs;
    source.push(...periods.map(d=>({path:d.ref.path,data:d.data()})),...receipts.map(d=>({path:d.ref.path,data:d.data()})));
    const future=periods.filter(p=>String(p.get('periodStart'))>=boundary);
    if(future.some(p=>Number(p.get('amountPaid')||0)>0 || Number(p.get('refundedAmount')||0)>0 || !['upcoming','unpaid'].includes(p.get('status')) || p.get('reviewRequired') || receipts.some(r=>r.get('tuitionPeriodId')===p.id && r.get('status')!=='voided'))){blocked.push({...info,reason:'Kỳ tương lai có phiếu hoặc cần kiểm tra'});continue;}
    let inconsistent=false;
    for(const p of future){
      const adjustments=(await tx.get(p.ref.collection('adjustments'))).docs;
      source.push(...adjustments.map(d=>({path:d.ref.path,data:d.data()})));
      const total=adjustments.filter(d=>d.get('status')==='confirmed').reduce((sum,d)=>sum+Number(d.get('amountDelta')||0),0);
      const due=Number(p.get('amountDue')),original=Number(p.get('originalAmountDue')??due);
      if(!Number.isSafeInteger(due)||!Number.isSafeInteger(original)||original+total!==due||Number(p.get('adjustmentTotal')||0)!==total)inconsistent=true;
    }
    if(inconsistent){blocked.push({...info,reason:'Kỳ tương lai chưa khớp lịch sử thay đổi mức phí'});continue;}
    const newId=`RATE-${s.id}-${boundary}-${key}`;
    if(old)changes.push({path:old.ref.path,patch:{effectiveUntil:boundary,version:Number(old.get('version')||0)+1}});
    changes.push({path:'tuitionAgreements/'+newId,create:true,patch:{schemaVersion:1,version:1,studentId:s.id,amount:rate,label:mode==='student'?'Mức riêng':'Theo lớp',effectiveFrom:boundary,effectiveUntil:null,anchorDay,status:'active',cadence:'monthly',rateScope:mode,rateSource:'owner_configured',classId}});
    for(const p of future){
      const delta=rate-Number(p.get('amountDue')),original=Number(p.get('originalAmountDue')??p.get('amountDue'));
      changes.push({path:p.ref.path,patch:{agreementId:newId,agreementSnapshot:{id:newId,amount:rate,rateScope:mode,rateSource:'owner_configured'},amountDue:rate,originalAmountDue:original,adjustmentTotal:rate-original,balance:rate,version:Number(p.get('version')||0)+1}});
      if(delta) changes.push({path:p.ref.path+'/adjustments/'+newId,create:true,patch:{schemaVersion:1,amountDelta:delta,previousAmountDue:p.get('amountDue'),amountDue:rate,effectiveDate:boundary,reason:'Đổi mức phí từ kỳ kế tiếp',status:'confirmed'}});
    }
    applied.push({...info,beforeAmount:old?Number(old.get('amount')):0,amount:rate,effectiveFrom:boundary});
  }
  if(scope==='class')changes.push({path:klass.ref.path,patch:{defaultTuition:classRateAt(klass.data()||{},asOf),tuitionRateSchedule:{amount,effectiveFrom:notBefore},version:Number(klass.get('version')||0)+1}});
  if(changes.length>350)throw new HttpsError('failed-precondition','Quá nhiều kỳ tương lai; cần chia đợt.');
  const preview={scope,targetId,mode,amount,notBefore,classId,classVersion:Number(klass.get('version')||0),applied,preserved,blocked};
  return {preview,changes,token:payloadHash({preview,source:source.sort((a,b)=>a.path.localeCompare(b.path)),changes})};
}
async function checkNewPaths(db: Firestore, tx: Transaction, changes: { path:string; create?:boolean }[], message:string) {
 const refs=changes.filter(c=>c.create).map(c=>db.doc(c.path));
 for(let i=0;i<refs.length;i+=100){
  const existing=await tx.getAll(...refs.slice(i,i+100),{fieldMask:['version']});
  if(existing.some(doc=>doc.exists))throw new HttpsError('already-exists',message);
 }
}
export async function planFollowingClassTransfer(db:Firestore,tx:Transaction,studentId:string,classId:string,transferDate:string){
 const agreements=(await tx.get(db.collection('tuitionAgreements').where('studentId','==',studentId))).docs;
 const asOf=today();
 const current=agreements.filter(a=>a.get('status')==='active'&&a.get('effectiveFrom')<=asOf&&(!a.get('effectiveUntil')||a.get('effectiveUntil')>asOf));
 if(current.length!==1||current[0].get('rateScope')!=='class')return [];
 const plan=await snapshotPlan(db,tx,{scope:'student',targetId:studentId,mode:'class',notBefore:transferDate>asOf?transferDate:asOf},classId,agreements);
 if(plan.preview.blocked.length)throw new HttpsError('failed-precondition',`${studentId}: ${plan.preview.blocked[0].reason}. Xử lý mức chờ áp dụng trước khi chuyển lớp.`);
 await checkNewPaths(db,tx,plan.changes,'Mức phí chuyển lớp đã tồn tại.');
 return plan.changes;
}
export async function executeRateSettings(db:Firestore,actor:Actor,raw:Row){
 requireCapability(actor,'finance.adjust');
 const command=parseWriteCommand<Row>(raw.command),input=command.payload;
 if(input.scope==='class')requireCapability(actor,'settings.manage');
 if(raw.action==='previewTuitionRateChange')return db.runTransaction(async tx=>{const p=await snapshotPlan(db,tx,input);return {...p.preview,previewToken:p.token};});
 return runIdempotentCommand<Row>({db,actor,requestId:command.requestId,action:'finance.saveTuitionRateChange',payload:{input,expectedVersion:command.expectedVersion},entityType:'tuitionRateChange',execute:async tx=>{
  if ((await tx.get(db.doc('settings/backendRouting'))).get('globalWriteLocked')===true) throw new HttpsError('failed-precondition','Hệ thống đang khóa ghi.');
  const plan=await snapshotPlan(db,tx,input);
  if(plan.token!==input.previewToken || command.expectedVersion!==plan.preview.classVersion)throw new HttpsError('aborted','Dữ liệu đã thay đổi. Hãy xem trước lại.');
  if(input.scope==='student' && plan.preview.blocked.length)throw new HttpsError('failed-precondition',plan.preview.blocked[0].reason);
  if(input.scope==='student' && !plan.preview.applied.length)throw new HttpsError('failed-precondition','Không có học sinh hợp lệ để áp dụng.');
  await checkNewPaths(db,tx,plan.changes,'Mức phí đã được tạo.');
  const now=Timestamp.now();
  for(const c of plan.changes){const patch={...c.patch,updatedAt:now,updatedBy:actor.uid};if(c.create)tx.create(db.doc(c.path),{...patch,createdAt:now,createdBy:actor.uid});else tx.update(db.doc(c.path),patch);}
  return {entityId:command.requestId,result:{...plan.preview,readBack:plan.changes.map(c=>({path:c.path,fields:c.patch}))},audit:{changedFields:['tuitionAgreement','tuitionRateSchedule','futureTuitionPeriods'],reason:'Đổi mức học phí từ kỳ kế tiếp',before:{previewToken:input.previewToken},after:plan.preview,previousVersion:plan.preview.classVersion,nextVersion:plan.preview.classVersion+(input.scope==='class'?1:0)}};
 }});
}
