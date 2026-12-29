import { createHash } from 'node:crypto';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import type { Actor } from '../shared/contracts';
import { runIdempotentCommand } from '../shared/idempotency';
import { businessDay as date, documentKey, numericInput } from '../shared/writeValidation';
import { parseWriteCommand } from '../shared/mutations';

export const SCORES_WRITE_CONTRACT='scores-write-v1' as const;
type Row=Record<string,unknown>;
const row=(v:unknown):Row=>v&&typeof v==='object'&&!Array.isArray(v)?v as Row:{};
const str=(v:unknown)=>String(v??'').normalize('NFC').trim();
const assessmentId=(p:Row)=>str(p.id)||`assessment-${createHash('sha256').update(`${str(p.classId)}|${date(p.assessmentDate||p.date)}|${str(p.title)}`).digest('hex').slice(0,24)}`;

export async function executeScoresWrite(db:Firestore,actor:Actor,raw:unknown){const input=row(raw),action=str(input.action);if(!['saveAssessment','saveScores','reopenAssessment','voidAssessment','syncAssessmentRoster'].includes(action))throw new HttpsError('invalid-argument','Thao tác điểm số không hợp lệ.');const command=parseWriteCommand<Row>(input.command),p=command.payload;return runIdempotentCommand<Record<string,unknown>>({db,actor,requestId:command.requestId,action:`scores.${action}`,payload:p,entityType:'assessment',execute:async transaction=>{const now=Timestamp.now(),id=documentKey(action==='saveAssessment'?assessmentId(p):p.assessmentId||p.id, 'Mã bài kiểm tra'),ref=db.doc(`assessments/${id}`),old=await transaction.get(ref);if(!id||(!old.exists&&action!=='saveAssessment'))throw new HttpsError('not-found','Không tìm thấy bài kiểm tra.');const current=Number(old.get('version')||0);if(old.exists&&command.expectedVersion==null)throw new HttpsError('already-exists','Bài kiểm tra đã tồn tại; cần tải phiên bản mới trước khi sửa.');if(!old.exists&&command.expectedVersion!=null&&command.expectedVersion>0)throw new HttpsError('not-found','Bài kiểm tra cần sửa không tồn tại.');if(command.expectedVersion!=null&&current!==command.expectedVersion)throw new HttpsError('aborted','Bài kiểm tra đã thay đổi.');const version=current+1;
if(action==='saveAssessment'){if(['finalized','voided'].includes(str(old.get('status'))))throw new HttpsError('failed-precondition','Cần mở lại khảo sát đã chốt trước khi sửa.');const title=str(p.title),classId=str(p.classId),scale=numericInput(p.scale??p.maxScore,'Thang điểm'),weight=numericInput(p.weight??1,'Trọng số'),roster=Array.isArray(p.rosterStudentIds)?[...new Set(p.rosterStudentIds.map(x=>documentKey(x,'Mã học sinh')))]:[],sourceType=str(p.sourceType)||str(old.get('sourceType'))||'manual',sourceId=str(p.sourceId)||str(old.get('sourceId')),submissionId=str(p.submissionId)||str(old.get('submissionId'));if(!['manual','homework'].includes(sourceType))throw new HttpsError('invalid-argument','Nguồn điểm không hợp lệ.');if(sourceType==='homework'&&(!sourceId||!submissionId))throw new HttpsError('invalid-argument','Nguồn bài tập thiếu liên kết.');if(!title||!classId||!Number.isFinite(scale)||scale<=0||!Number.isFinite(weight)||weight<=0||!roster.length)throw new HttpsError('invalid-argument','Thông tin bài kiểm tra/roster không hợp lệ.');
  const assessmentDate = date(p.assessmentDate || p.date);
  const titleKey = (value: unknown) => str(value).replace(/\s+/g, ' ').toLocaleLowerCase('vi');
  const sameDay = await transaction.get(db.collection('assessments').where('assessmentDate', '==', assessmentDate));
  if (sameDay.docs.some(other => other.id !== id && other.get('status') !== 'voided'
      && other.get('classId') === classId && titleKey(other.get('title')) === titleKey(title)
      && (other.get('sourceType') || 'manual') === sourceType
      && (sourceType !== 'homework' || other.get('submissionId') === submissionId))) {
    throw new HttpsError('already-exists', 'Lớp đã có bài kiểm tra cùng tên trong ngày này.');
  }
  const doc={schemaVersion:1,version,title,classId,lessonSessionId:str(p.lessonSessionId)||null,assessmentDate,type:str(p.type)||'quick',topic:str(p.topic),scale,weight,teacherId:str(p.teacherId),status:old.exists?old.get('status')||'draft':'draft',note:str(p.note),sourceType,sourceId:sourceId||null,submissionId:submissionId||null,rosterStudentIds:roster,rosterFingerprint:createHash('sha256').update(JSON.stringify([...roster].sort())).digest('hex'),resultVersion:String(version),scoreCount:old.exists?old.get('scoreCount')||{scored:0,absent:0,exempt:0,missing:roster.length}:{scored:0,absent:0,exempt:0,missing:roster.length},createdAt:old.exists?old.get('createdAt'):now,createdBy:old.exists?old.get('createdBy'):actor.uid,updatedAt:now,updatedBy:actor.uid};transaction.set(ref,doc);return{entityId:id,result:{id,version},audit:{changedFields:['assessment','sourceType'],previousVersion:current,nextVersion:version,before:old.data(),after:doc}};}
if(action==='reopenAssessment'){const reason=command.reason||str(p.reason);if(old.get('status')!=='finalized')throw new HttpsError('failed-precondition','Chỉ khảo sát đã chốt mới được mở lại.');if(!reason)throw new HttpsError('invalid-argument','Cần nhập lý do mở lại khảo sát.');transaction.update(ref,{status:'entering',version,resultVersion:String(version),finalizedAt:null,finalizedBy:null,reopenReason:reason,reopenedAt:now,reopenedBy:actor.uid,updatedAt:now,updatedBy:actor.uid});return{entityId:id,result:{id,version,status:'entering'},audit:{changedFields:['status','reopenReason'],previousVersion:current,nextVersion:version,reason}};}
if(action==='voidAssessment'){const reason=command.reason||str(p.reason);if(old.get('status')==='finalized')throw new HttpsError('failed-precondition','Cần mở lại khảo sát trước khi hủy.');if(old.get('status')==='voided')throw new HttpsError('failed-precondition','Khảo sát đã được hủy.');if(!reason)throw new HttpsError('invalid-argument','Cần nhập lý do hủy khảo sát.');transaction.update(ref,{status:'voided',version,resultVersion:String(version),voidReason:reason,voidedAt:now,voidedBy:actor.uid,updatedAt:now,updatedBy:actor.uid});return{entityId:id,result:{id,version,status:'voided'},audit:{changedFields:['status','voidReason'],previousVersion:current,nextVersion:version,reason}};}
if(action==='syncAssessmentRoster'){const reason=command.reason||str(p.reason);const status=str(old.get('status'));if(!['draft','entering'].includes(status))throw new HttpsError('failed-precondition','Chỉ khảo sát nháp hoặc đang nhập mới được đồng bộ roster.');if(!reason)throw new HttpsError('invalid-argument','Cần ghi lý do đồng bộ roster.');const classId=str(old.get('classId')),assessmentDate=str(old.get('assessmentDate'));const enrollmentQuery=db.collection('enrollments').where('classId','==',classId),studentQuery=db.collection('students').where('currentClassId','==',classId).where('status','==','active'),scoreQuery=db.collection(`assessments/${id}/scores`);const enrollmentSnaps=await transaction.get(enrollmentQuery),studentSnaps=await transaction.get(studentQuery),scoreSnaps=await transaction.get(scoreQuery);const inRange=(start:unknown,end:unknown)=>{const a=str(start),b=str(end);return(!a||a<=assessmentDate)&&(!b||assessmentDate<=b);};const roster=new Set<string>(),studentsWithEnrollment=new Set(enrollmentSnaps.docs.map(doc=>str(doc.get('studentId'))));enrollmentSnaps.docs.forEach(doc=>{if(inRange(doc.get('startDate'),doc.get('endDate')))roster.add(str(doc.get('studentId')));});studentSnaps.docs.forEach(doc=>{if(!studentsWithEnrollment.has(doc.id)&&inRange(doc.get('startDate'),doc.get('endDate')))roster.add(doc.id);});scoreSnaps.docs.forEach(doc=>roster.add(str(doc.get('studentId'))||doc.id));const rosterStudentIds=[...roster].filter(Boolean).sort();if(!rosterStudentIds.length)throw new HttpsError('failed-precondition','Không tìm thấy học sinh hợp lệ trong lớp ở ngày khảo sát.');const counts={scored:0,absent:0,exempt:0};scoreSnaps.docs.forEach(doc=>{const value=str(doc.get('status')) as keyof typeof counts;if(value in counts)counts[value]++;});const after={rosterStudentIds,rosterFingerprint:createHash('sha256').update(JSON.stringify(rosterStudentIds)).digest('hex'),scoreCount:{...counts,missing:Math.max(0,rosterStudentIds.length-scoreSnaps.size)},version,resultVersion:String(version),updatedAt:now,updatedBy:actor.uid};transaction.update(ref,after);return{entityId:id,result:{id,version,rosterCount:rosterStudentIds.length,added:rosterStudentIds.filter(studentId=>!(old.get('rosterStudentIds')||[]).includes(studentId))},audit:{changedFields:['rosterStudentIds','scoreCount'],previousVersion:current,nextVersion:version,reason,before:{rosterStudentIds:old.get('rosterStudentIds'),scoreCount:old.get('scoreCount')},after}};}
if(old.get('status')==='voided')throw new HttpsError('failed-precondition','Khảo sát đã hủy không thể ghi điểm.');
if(old.get('status')==='finalized')throw new HttpsError('failed-precondition','Cần mở lại khảo sát đã chốt trước khi ghi điểm.');
const roster = new Set<string>(old.get('rosterStudentIds') || []);
const entries = Array.isArray(p.entries) ? p.entries.map(row) : [];
if (!entries.length) throw new HttpsError('invalid-argument', 'Danh sách điểm trống.');
const prior = await transaction.get(ref.collection('scores'));
const byStudent = new Map(prior.docs.map(doc => [doc.id, doc]));
const statuses = new Map<string, string>();
for (const doc of prior.docs) {
  if (doc.get('studentId') !== doc.id || !roster.has(doc.id)) {
    throw new HttpsError('failed-precondition', 'Điểm không khớp danh sách lớp. Cần đối soát trước khi lưu.');
  }
  statuses.set(doc.id, doc.get('status'));
}
const seen = new Set<string>();
for (const entry of entries) {
  const studentId = documentKey(entry.studentId, 'Mã học sinh');
  if (seen.has(studentId) || !roster.has(studentId)) throw new HttpsError('invalid-argument', 'Điểm trùng hoặc ngoài roster.');
  seen.add(studentId);
  const status = str(entry.status) || 'scored';
  if (!['scored', 'absent', 'exempt'].includes(status)) throw new HttpsError('invalid-argument', 'Trạng thái điểm không hợp lệ.');
  const score = entry.score == null || entry.score === '' ? null : numericInput(entry.score, 'Điểm');
  const scale = Number(old.get('scale'));
  if (status === 'scored' && (score == null || !Number.isFinite(scale) || scale <= 0 || score < 0 || score > scale))
    throw new HttpsError('invalid-argument', 'Điểm vượt thang điểm.');
  if (status !== 'scored' && score != null) throw new HttpsError('invalid-argument', 'Vắng/miễn không được có điểm.');
  statuses.set(studentId, status);
  const previous = byStudent.get(studentId);
  transaction.set(ref.collection('scores').doc(studentId), {
    schemaVersion: 1, version: Number(previous?.get('version') || 0) + 1, studentId, status,
    ...(status === 'scored' ? { score } : {}), comment: str(entry.comment),
    createdAt: previous?.get('createdAt') || now, createdBy: previous?.get('createdBy') || actor.uid,
    updatedAt: now, updatedBy: actor.uid,
  });
}
// Partial saves leave untouched children in Firestore. Count the resulting snapshot.
const counts = { scored: 0, absent: 0, exempt: 0 };
for (const status of statuses.values()) {
  if (status === 'scored' || status === 'absent' || status === 'exempt') counts[status]++;
}
const missing = roster.size - counts.scored - counts.absent - counts.exempt;
const finalize = p.finalize === true;
if (finalize && (missing || seen.size !== roster.size)) throw new HttpsError('failed-precondition', 'Chưa nhập đủ roster để chốt điểm.');
transaction.update(ref,{status:finalize?'finalized':'entering',version,resultVersion:String(version),scoreCount:{...counts,missing},...(finalize?{finalizedAt:now,finalizedBy:actor.uid}:{}),updatedAt:now,updatedBy:actor.uid});return{entityId:id,result:{id,version,status:finalize?'finalized':'entering',scoreCount:{...counts,missing}},audit:{changedFields:['scores','status'],previousVersion:current,nextVersion:version}};}});}
