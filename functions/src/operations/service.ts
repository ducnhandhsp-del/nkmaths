import { createHash } from 'node:crypto';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import type { Actor } from '../shared/contracts';
import { runIdempotentCommand } from '../shared/idempotency';
import { businessDay as businessDate, documentKey, invalidInput, localTime } from '../shared/writeValidation';
import { parseWriteCommand } from '../shared/mutations';

export const OPERATIONS_WRITE_CONTRACT = 'operations-write-v1' as const;
type Row = Record<string, unknown>;
const row = (v: unknown): Row => v && typeof v === 'object' && !Array.isArray(v) ? v as Row : {};
const str = (v: unknown) => String(v ?? '').normalize('NFC').trim();
const attendanceStatus = (v: unknown): 'present'|'absent'|'excused' => { if (typeof v !== 'string') invalidInput('Trạng thái chuyên cần'); const x=str(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(); if (['present','co mat'].includes(x)) return 'present'; if (['absent','vang'].includes(x)) return 'absent'; if (['excused','co phep'].includes(x)) return 'excused'; throw new HttpsError('invalid-argument','Trạng thái chuyên cần không hợp lệ.'); };
const occurrenceId = (p: Row) => str(p.scheduleOccurrenceId) || `occurrence-${createHash('sha256').update(`${str(p.classId)}|${businessDate(p.businessDate || p.date)}|${str(p.startTime || p.caDay)}`).digest('hex').slice(0,24)}`;
const lessonId = (p: Row) => str(p.id || p.lessonId || p.maBuoi) || `lesson-${occurrenceId(p).replace(/^occurrence-/, '')}`;
const startAt = (date: string, time: string) => Timestamp.fromDate(new Date(`${date}T${time}:00+07:00`));
const attendanceState = (p: Row, attendance: Row[]) => { const value=str(p.attendanceState)|| (attendance.length ? 'complete' : 'missing'); if(!['complete','missing','unavailable','legacy_missing'].includes(value)) throw new HttpsError('invalid-argument','Trạng thái điểm danh không hợp lệ.'); if(['unavailable','legacy_missing'].includes(value)&&!str(p.attendanceStateReason)) throw new HttpsError('invalid-argument','Cần lý do khi điểm danh không thể khôi phục.'); return value; };

export async function executeOperationsWrite(db: Firestore, actor: Actor, raw: unknown) {
  const input=row(raw), action=str(input.action); if (!['saveLesson','voidLesson','saveLeaveRequest'].includes(action)) throw new HttpsError('invalid-argument','Thao tác vận hành không hợp lệ.'); const command=parseWriteCommand<Row>(input.command), p=command.payload;
  if (action === 'saveLesson') {
    if (p.attendanceList !== undefined && (!Array.isArray(p.attendanceList) || p.attendanceList.length > 200)) invalidInput('Danh sách điểm danh');
  }
  return runIdempotentCommand<Record<string,unknown>>({db,actor,requestId:command.requestId,action:`operations.${action}`,payload:p,entityType:action==='saveLeaveRequest'?'leaveRequest':'lessonSession',execute:async transaction=>{
    const now=Timestamp.now();
    if(action==='saveLeaveRequest'){
      const studentId=str(p.studentId), classId=str(p.classId), date=businessDate(p.businessDate||p.date);
      if(!studentId||!classId)throw new HttpsError('invalid-argument','Thiếu học sinh/lớp.');
      const linkedLessonId=str(p.lessonSessionId);
      const linkedLesson=linkedLessonId?await transaction.get(db.doc(`lessonSessions/${linkedLessonId}`)):null;
      if(linkedLessonId&&!linkedLesson?.exists)throw new HttpsError('not-found','Không tìm thấy buổi học của đơn nghỉ.');
      const occurrence=str(p.scheduleOccurrenceId)||str(linkedLesson?.get('scheduleOccurrenceId'));
      if(!occurrence)throw new HttpsError('invalid-argument','Đơn nghỉ cần mã buổi học hoặc lịch học cụ thể.');
      const occurrenceSnap=await transaction.get(db.doc(`scheduleOccurrences/${occurrence}`));
      if(!occurrenceSnap.exists&&!linkedLesson?.exists)throw new HttpsError('not-found','Không tìm thấy lịch học của đơn nghỉ.');
      const source=occurrenceSnap.exists?occurrenceSnap:linkedLesson!;
      if(str(source.get('classId'))!==classId||businessDate(source.get('businessDate'))!==date)throw new HttpsError('invalid-argument','Đơn nghỉ không khớp lớp/ngày của buổi học.');
      if(linkedLesson?.exists&&str(linkedLesson.get('scheduleOccurrenceId'))!==occurrence)throw new HttpsError('invalid-argument','Buổi học không khớp lịch học.');
      const status=str(p.status)||'pending';
      if(!['pending','approved','rejected'].includes(status))throw new HttpsError('invalid-argument','Trạng thái đơn nghỉ không hợp lệ.');
      const id=`leave-${createHash('sha256').update(`${studentId}|${occurrence}`).digest('hex').slice(0,24)}`;
      if(str(p.id)&&str(p.id)!==id)throw new HttpsError('invalid-argument','Mã đơn nghỉ không khớp học sinh/buổi học.');
      const ref=db.doc(`leaveRequests/${id}`),old=await transaction.get(ref),current=Number(old.get('version')||0);
      if(old.exists&&command.expectedVersion==null)throw new HttpsError('already-exists','Đơn nghỉ đã tồn tại; cần tải phiên bản mới trước khi sửa.');
      if(!old.exists&&command.expectedVersion!=null&&command.expectedVersion>0)throw new HttpsError('not-found','Đơn nghỉ cần sửa không tồn tại.');
      if(command.expectedVersion!=null&&command.expectedVersion!==current)throw new HttpsError('aborted','Đơn nghỉ đã thay đổi; hãy tải lại.');
      const version=current+1;
      const doc={schemaVersion:1,version,studentId,classId,businessDate:date,startTime:str(source.get('startTime')),scheduleOccurrenceId:occurrence,lessonSessionId:linkedLessonId||null,reason:str(p.reason),status,approvedBy:status==='approved'?actor.uid:null,approvedAt:status==='approved'?now:null,createdAt:old.exists?old.get('createdAt'):now,createdBy:old.exists?old.get('createdBy'):actor.uid,updatedAt:now,updatedBy:actor.uid};
      transaction.set(ref,doc);
      return {entityId:id,result:{id,version},audit:{changedFields:['leaveRequest'],previousVersion:current,nextVersion:version,before:old.data(),after:doc}};
    }
    const id=documentKey(lessonId(p), 'Mã buổi học'), ref=db.doc(`lessonSessions/${id}`), old=await transaction.get(ref); if(!old.exists&&action==='voidLesson') throw new HttpsError('not-found','Không tìm thấy buổi học.'); const current=Number(old.get('version')||0); if(command.expectedVersion!=null&&current!==command.expectedVersion) throw new HttpsError('aborted','Buổi học đã thay đổi.'); const version=current+1;
    if(old.exists&&command.expectedVersion==null)throw new HttpsError('already-exists','Buổi học đã tồn tại; cần tải phiên bản mới trước khi sửa.');
    if(!old.exists&&command.expectedVersion!=null&&command.expectedVersion>0)throw new HttpsError('not-found','Buổi học cần sửa không tồn tại.');
    if(action==='voidLesson'){transaction.update(ref,{status:'voided',version,voidReason:command.reason||str(p.reason),updatedAt:now,updatedBy:actor.uid}); return {entityId:id,result:{id,version,status:'voided'},audit:{changedFields:['status'],previousVersion:current,nextVersion:version,reason:command.reason}};}
    const existingAttendance=await transaction.get(ref.collection('attendance').limit(201));
    if(existingAttendance.size>200)throw new HttpsError('failed-precondition','Buổi học có quá nhiều điểm danh; cần đối soát riêng.');
    if (!existingAttendance.empty && p.attendanceList === undefined) invalidInput('Danh sách điểm danh');
    const childVersions = new Map(existingAttendance.docs.map(child => [child.id, Number(child.get('version') || 0)]));
    const classId = str(p.classId), teacherId = str(p.teacherId || p.maGV);
    const date = businessDate(p.businessDate || p.date), startTime = localTime(p.startTime || p.caDay);
    const shiftId = str(p.shiftId) || classId + '-' + startTime.replace(':', '');
    if (!classId || !teacherId) invalidInput('Lớp hoặc giáo viên');
    const attendance = Array.isArray(p.attendanceList) ? p.attendanceList.map(row) : [];
    const state = attendanceState(p, attendance);
    const occurrence = occurrenceId(p), occurrenceRef = db.doc('scheduleOccurrences/' + occurrence);
    const occurrenceSnap = await transaction.get(occurrenceRef);
    const linkedSession = str(occurrenceSnap.get('sessionId'));
    if (linkedSession && linkedSession !== id && occurrenceSnap.get('status') !== 'cancelled') {
      throw new HttpsError('already-exists', 'Lịch ' + occurrence + ' đã có buổi học ' + linkedSession + '.');
    }
    // Imported lessons and caller-supplied occurrence IDs can use different paths for the same slot.
    const slots = await transaction.get(db.collection('lessonSessions').where('businessDate', '==', date));
    if (slots.docs.some(slot => slot.id !== id && !['voided', 'cancelled'].includes(slot.get('status'))
        && slot.get('classId') === classId && slot.get('startTime') === startTime)) {
      throw new HttpsError('already-exists', 'Lớp đã có buổi học trong ngày và ca này.');
    }
    const ids = new Set<string>();
    const studentCodes = new Set<string>();
    for (const item of attendance) {
      const studentId = documentKey(item.studentId || item.maHS, 'Mã học sinh');
      const code = studentId.toUpperCase();
      if (studentCodes.has(code)) throw new HttpsError('invalid-argument', 'Điểm danh trùng mã học sinh.');
      if (item.attendanceType && !['regular', 'extra'].includes(str(item.attendanceType))) invalidInput('Loại điểm danh');
      studentCodes.add(code);
      ids.add(studentId);
      transaction.set(ref.collection('attendance').doc(studentId), {
        schemaVersion: 1, version: (childVersions.get(studentId) || 0) + 1, studentId,
        status: attendanceStatus(item.status || item.trangThai), note: str(item.note || item.ghiChu),
        attendanceType: str(item.attendanceType) || 'regular', updatedAt: now, updatedBy: actor.uid,
      });
    }
    for(const child of existingAttendance.docs)if(!ids.has(child.id))transaction.delete(child.ref);
    transaction.set(occurrenceRef,{schemaVersion:1,classId,teacherId,shiftId,startAt:startAt(date,startTime),businessDate:date,startTime,status:'recorded',sessionId:id,updatedAt:now,updatedBy:actor.uid,...(!occurrenceSnap.exists?{createdAt:now,createdBy:actor.uid}:{})},{merge:true});
    const doc={schemaVersion:2,version,scheduleOccurrenceId:occurrence,shiftId,startAt:startAt(date,startTime),attendanceState:state,attendanceStateReason:str(p.attendanceStateReason),classId,teacherId,businessDate:date,startTime,content:str(p.content),homework:str(p.homework),teacherNote:str(p.teacherNote),lessonType:str(p.lessonType)||'regular',status:'recorded',attendanceCount:{total:attendance.length,present:attendance.filter(x=>attendanceStatus(x.status||x.trangThai)==='present').length,absent:attendance.filter(x=>attendanceStatus(x.status||x.trangThai)==='absent').length,excused:attendance.filter(x=>attendanceStatus(x.status||x.trangThai)==='excused').length},createdAt:old.get('createdAt')||now,createdBy:old.get('createdBy')||actor.uid,updatedAt:now,updatedBy:actor.uid}; transaction.set(ref,doc); const issueRef=db.doc(`dataHealthIssues/missing-attendance-${id}`); transaction.set(issueRef,{schemaVersion:1,type:'missing_attendance',entityType:'lessonSession',entityId:id,status:state==='missing'?'open':'resolved',classId,businessDate:date,startTime,reason:state==='missing'?(str(p.attendanceStateReason)||'Chưa ghi điểm danh'):'Đã bổ sung điểm danh',updatedAt:now,updatedBy:actor.uid,...(state==='missing'?{}:{resolvedAt:now,resolvedBy:actor.uid})},{merge:true}); return {entityId:id,result:{id,version},audit:{changedFields:['lesson','attendance'],previousVersion:current,nextVersion:version,before:{lesson:old.data(),attendance:existingAttendance.docs.map(item=>({id:item.id,...item.data()}))},after:{lesson:doc,attendance}}};
  }});
}
