import { Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

import { classRateAt } from '../finance/rateSettings';
import { planInitialTuition } from '../finance/initialTuition';
import { requireCapability } from '../shared/permissions';
import type { Actor } from '../shared/contracts';
import { runIdempotentCommand } from '../shared/idempotency';
import { parseWriteCommand } from '../shared/mutations';
import { deterministicEnrollmentId, normalizeTrainingCode, normalizeTrainingName } from './contracts';
import { recordStudentGoal } from './studentHistory';

export const TRAINING_WRITE_CONTRACT = 'training-write-v1' as const;
type Row = Record<string, unknown>;
type TrainingAction = 'saveStudent' | 'saveTeacher' | 'saveClass' | 'deactivateStudent' | 'deactivateTeacher' | 'deactivateClass' | 'transferStudents';

const str = (v: unknown) => String(v ?? '').normalize('NFC').trim();
const row = (v: unknown): Row => v && typeof v === 'object' && !Array.isArray(v) ? v as Row : {};
const money = (v: unknown) => { const n = Number(v || 0); if (!Number.isSafeInteger(n) || n < 0) throw new HttpsError('invalid-argument', 'Số tiền không hợp lệ.'); return n; };
const date = (v: unknown, required = false) => { const raw = str(v); if (!raw && !required) return ''; const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw); const iso = dmy ? `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}` : /^(\d{4}-\d{2}-\d{2})/.exec(raw)?.[1] || ''; if (!iso || new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) !== iso) throw new HttpsError('invalid-argument', 'Ngày nghiệp vụ không hợp lệ.'); return iso; };
const code = (v: unknown, label: string) => { const value = normalizeTrainingCode(v); if (!/^[A-Z0-9][A-Z0-9_-]{0,127}$/.test(value)) throw new HttpsError('invalid-argument', `${label} không hợp lệ.`); return value; };

const previousBusinessDate = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

async function versioned(transaction: Transaction, ref: FirebaseFirestore.DocumentReference, expected?: number) {
  const snap = await transaction.get(ref); const current = snap.exists ? Number(snap.get('version') || 0) : 0;
  if (expected != null && current !== expected) throw new HttpsError('aborted', 'Dữ liệu đã thay đổi, hãy tải lại.');
  return { snap, current, next: current + 1 };
}

export async function executeTrainingWrite(db: Firestore, actor: Actor, raw: unknown) {
  const input = row(raw); const action = str(input.action) as TrainingAction;
  if (!['saveStudent','saveTeacher','saveClass','deactivateStudent','deactivateTeacher','deactivateClass','transferStudents'].includes(action)) throw new HttpsError('invalid-argument', 'Thao tác đào tạo không hợp lệ.');
  const command = parseWriteCommand<Row>(input.command);
  const payload = command.payload;
  return runIdempotentCommand<Record<string, unknown>>({ db, actor, requestId: command.requestId, action: `training.${action}`, payload, entityType: action.includes('Student') ? 'student' : action.includes('Teacher') ? 'teacher' : action.includes('Class') ? 'class' : 'enrollment', execute: async transaction => {
    const routing = await transaction.get(db.doc('settings/backendRouting'));
    if (routing.get('globalWriteLocked') === true) throw new HttpsError('failed-precondition', 'Hệ thống đang khóa ghi.');
    const now = Timestamp.now();
    if (action === 'saveStudent') {
      const id = code(payload.id || payload.studentCode, 'Mã học sinh'), name = str(payload.name); if (!name) throw new HttpsError('invalid-argument', 'Tên học sinh là bắt buộc.');
      const ref = db.doc(`students/${id}`), state = await versioned(transaction, ref, command.expectedVersion);
      const startDate = date(payload.startDate, true), endDate = date(payload.endDate); const status = payload.status === 'inactive' ? 'inactive' : 'active'; if (status === 'inactive' && !endDate) throw new HttpsError('invalid-argument', 'Học sinh nghỉ cần ngày kết thúc.');
      if (endDate && endDate < startDate) throw new HttpsError('invalid-argument', 'Ngày kết thúc phải từ ngày bắt đầu trở đi.');
      const currentClassId = str(payload.classId || payload.currentClassId);
      const previousClassId = state.snap.exists ? str(state.snap.get('currentClassId')) : '';
      if (state.snap.exists && currentClassId !== previousClassId) throw new HttpsError('failed-precondition', 'Không thể đổi lớp trong hồ sơ học sinh. Hãy dùng thao tác Chuyển lớp.');
      let initialClass: FirebaseFirestore.DocumentSnapshot | null = null;
      if (!state.snap.exists && currentClassId) {
        initialClass = await transaction.get(db.doc(`classes/${currentClassId}`));
        if (!initialClass.exists || initialClass.get('status') !== 'active') throw new HttpsError('failed-precondition', 'Lớp ban đầu không hoạt động hoặc không tồn tại.');
      }
      const exitEnrollments = status === 'inactive' && state.snap.exists
        ? await transaction.get(db.collection('enrollments').where('studentId', '==', id)) : null;
      const closing = (exitEnrollments?.docs || []).filter(item => item.get('status') === 'active'
        || (state.snap.get('status') === 'inactive' && item.get('status') === 'closed'
          && item.get('classId') === currentClassId && item.get('endDate') === state.snap.get('endDate')));
      if (closing.length > 1) throw new HttpsError('failed-precondition', 'Cần đối soát đăng ký lớp trước khi sửa ngày nghỉ.');
      if (closing.some(item => date(item.get('startDate'), true) > endDate)) throw new HttpsError('failed-precondition', 'Ngày nghỉ trước ngày bắt đầu đăng ký lớp.');
      const doc = { schemaVersion: 1, version: state.next, studentCode: id, name, normalizedName: normalizeTrainingName(name), dob: date(payload.dob), branch: str(payload.branch), grade: str(payload.grade), school: str(payload.school), parentName: str(payload.parentName), parentPhone: str(payload.parentPhone), studentPhone: str(payload.studentPhone), address: str(payload.address), mathLevel: str(payload.academicLevel || payload.mathLevel), goal: str(payload.goal), supportNeeds: str(payload.supportNeeded || payload.supportNeeds), status, startDate, endDate: endDate || null, exitReason: str(payload.exitReason), facebookUrl: str(payload.facebookUrl), note: str(payload.notes || payload.note), currentClassId, baseTuition: money(payload.baseTuition), createdAt: state.snap.get('createdAt') || now, createdBy: state.snap.get('createdBy') || actor.uid, updatedAt: now, updatedBy: actor.uid };
      const tuitionChanges = !state.snap.exists && payload.tuitionMode && initialClass
        ? await planInitialTuition(db,transaction,id,doc,initialClass.data()||{},str(payload.tuitionMode),payload.tuitionMode==='student'?money(payload.tuitionAmount):classRateAt(initialClass.data()||{},startDate),new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date()))
        : [];
      if(tuitionChanges.length)requireCapability(actor,'finance.adjust');
      for(const change of tuitionChanges)if((await transaction.get(db.doc(change.path))).exists)throw new HttpsError('already-exists','Kỳ học phí đã tồn tại.');
      if (state.snap.exists) {
        const previous = str(state.snap.get('goal'));
        if (payload.goal === undefined) doc.goal = previous;
        await recordStudentGoal(db, transaction, actor, id, currentClassId, previous, doc.goal, command.requestId, now);
      }
      if (!state.snap.exists && currentClassId && initialClass) {
        const enrollmentId = deterministicEnrollmentId(id, currentClassId, startDate);
        transaction.create(db.doc(`enrollments/${enrollmentId}`), {
          schemaVersion: 1, version: 1, studentId: id, classId: currentClassId,
          startDate, status: status === 'inactive' ? 'closed' : 'active', ...(status === 'inactive' ? { endDate } : {}),
          tuitionTargetSnapshot: initialClass.get('tuitionCycleTarget'),
          tuitionAmountSnapshot: classRateAt(initialClass.data() || {}, startDate),
          source: 'initial', previousEnrollmentId: null,
          createdAt: now, createdBy: actor.uid, updatedAt: now, updatedBy: actor.uid,
        });
      }
      for (const item of closing) transaction.update(item.ref, { status: 'closed', endDate, version: Number(item.get('version') || 0) + 1, updatedAt: now, updatedBy: actor.uid });
      for(const change of tuitionChanges)transaction.create(db.doc(change.path),{...change.patch,createdAt:now,createdBy:actor.uid,updatedAt:now,updatedBy:actor.uid});
      transaction.set(ref, doc); return { entityId: id, result: { id, version: state.next,readBack:tuitionChanges.map(c=>({path:c.path,fields:c.patch})) }, audit: { changedFields: [...Object.keys(doc),...(tuitionChanges.length?['initialTuition']:[]),...(closing.length?['enrollment']:[])], previousVersion: state.current, nextVersion: state.next, before: state.snap.data(), after: doc } };
    }
    if (action === 'saveTeacher') {
      const id = code(payload.id || payload.teacherCode, 'Mã giáo viên'), name = str(payload.name); if (!name) throw new HttpsError('invalid-argument', 'Tên giáo viên là bắt buộc.'); const ref = db.doc(`teachers/${id}`), state = await versioned(transaction, ref, command.expectedVersion);
      const doc = { schemaVersion: 1, version: state.next, teacherCode: id, name, normalizedName: normalizeTrainingName(name), phone: str(payload.phone), email: str(payload.email), status: payload.status === 'inactive' ? 'inactive' : 'active', specialty: str(payload.specialization || payload.specialty), perSessionRate: money(payload.hourlyRate || payload.perSessionRate), baseSalary: money(payload.baseSalary), allowance: money(payload.allowance), note: str(payload.notes || payload.note), createdAt: state.snap.exists ? state.snap.get('createdAt') : now, createdBy: state.snap.exists ? state.snap.get('createdBy') : actor.uid, updatedAt: now, updatedBy: actor.uid };
      transaction.set(ref, doc); return { entityId: id, result: { id, version: state.next }, audit: { changedFields: Object.keys(doc), previousVersion: state.current, nextVersion: state.next, before: state.snap.data(), after: doc } };
    }
    if (action === 'saveClass') {
      const id = code(payload.id || payload.classCode, 'Mã lớp'), name = str(payload.name); if (!name) throw new HttpsError('invalid-argument', 'Tên lớp là bắt buộc.'); const ref = db.doc(`classes/${id}`), state = await versioned(transaction, ref, command.expectedVersion); const schedule = Array.isArray(payload.schedule) ? payload.schedule.map((item, i) => ({ ruleId: str(row(item).ruleId) || `${id}-${i + 1}`, weekday: Number(row(item).weekday), startTime: str(row(item).startTime), endTime: str(row(item).endTime) })) : []; if (schedule.length < 1 || schedule.length > 3 || schedule.some(x => !Number.isInteger(x.weekday) || x.weekday < 1 || x.weekday > 7 || !/^\d{2}:\d{2}$/.test(x.startTime) || !/^\d{2}:\d{2}$/.test(x.endTime))) throw new HttpsError('invalid-argument', 'Lịch lớp không hợp lệ.');
      const target = (schedule.length === 3 ? 12 : schedule.length === 2 ? 8 : 4); const doc = { schemaVersion: 1, version: state.next, classCode: id, name, normalizedName: normalizeTrainingName(name), schoolYear: str(payload.schoolYear), grade: str(payload.grade), branch: str(payload.branch), teacherId: str(payload.teacherId), status: payload.status === 'inactive' ? 'inactive' : 'active', defaultTuition: money(payload.defaultTuition), sessionsPerWeek: schedule.length, tuitionCycleTarget: target, schedule, startDate: date(payload.startDate) || null, endDate: date(payload.endDate) || null, note: str(payload.note), createdAt: state.snap.exists ? state.snap.get('createdAt') : now, createdBy: state.snap.exists ? state.snap.get('createdBy') : actor.uid, updatedAt: now, updatedBy: actor.uid };
      transaction.set(ref, doc); return { entityId: id, result: { id, version: state.next }, audit: { changedFields: Object.keys(doc), previousVersion: state.current, nextVersion: state.next, before: state.snap.data(), after: doc } };
    }
    if (action === 'deactivateStudent' || action === 'deactivateTeacher' || action === 'deactivateClass') {
      const id = code(payload.id, 'Mã');
      const collection = action === 'deactivateStudent' ? 'students' : action === 'deactivateTeacher' ? 'teachers' : 'classes';
      const ref = db.doc(`${collection}/${id}`);
      const state = await versioned(transaction, ref, command.expectedVersion);
      if (!state.snap.exists) throw new HttpsError('not-found', 'Không tìm thấy dữ liệu.');
      if (action === 'deactivateClass') {
        const activeStudents = await transaction.get(db.collection('students').where('currentClassId', '==', id).where('status', '==', 'active').limit(1));
        if (!activeStudents.empty) throw new HttpsError('failed-precondition', 'Cần chuyển hoặc cho nghỉ toàn bộ học sinh trước khi bế giảng lớp.');
      }
      if (action === 'deactivateTeacher') {
        const activeClasses = await transaction.get(db.collection('classes').where('teacherId', '==', id).where('status', '==', 'active').limit(1));
        if (!activeClasses.empty) throw new HttpsError('failed-precondition', 'Cần bàn giao các lớp đang phụ trách trước khi ngừng giảng dạy.');
      }
      const endDate = date(payload.endDate) || new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
      const exitEnrollments = action === 'deactivateStudent'
        ? await transaction.get(db.collection('enrollments').where('studentId', '==', id)) : null;
      const closing = (exitEnrollments?.docs || []).filter(item => item.get('status') === 'active'
        || (state.snap.get('status') === 'inactive' && item.get('status') === 'closed'
          && item.get('classId') === state.snap.get('currentClassId') && item.get('endDate') === state.snap.get('endDate')));
      if (closing.length > 1) throw new HttpsError('failed-precondition', 'Cần đối soát đăng ký lớp trước khi sửa ngày nghỉ.');
      if (action === 'deactivateStudent' && (endDate < date(state.snap.get('startDate'), true)
        || closing.some(item => date(item.get('startDate'), true) > endDate))) throw new HttpsError('failed-precondition', 'Ngày nghỉ trước ngày bắt đầu học.');
      for (const item of closing) transaction.update(item.ref, { status: 'closed', endDate, version: Number(item.get('version') || 0) + 1, updatedAt: now, updatedBy: actor.uid });
      const reason = command.reason || str(payload.exitReason);
      transaction.update(ref, {
        status: 'inactive',
        ...(action === 'deactivateStudent' ? { endDate, exitReason: reason } : { endDate, inactiveReason: reason }),
        version: state.next,
        updatedAt: now,
        updatedBy: actor.uid,
      });
      return { entityId: id, result: { id, version: state.next, status: 'inactive' }, audit: { changedFields: ['status', 'endDate', ...(closing.length ? ['enrollment'] : [])], previousVersion: state.current, nextVersion: state.next, reason: command.reason } };
    }
    const ids = Array.isArray(payload.studentIds) ? [...new Set(payload.studentIds.map(x => code(x, 'Mã học sinh')))] : [];
    if (!ids.length || ids.length > 100) throw new HttpsError('invalid-argument', 'Danh sách chuyển lớp không hợp lệ.');
    const classId = code(payload.targetClassId, 'Mã lớp'), transferDate = date(payload.transferDate, true);
    const classSnap = await transaction.get(db.doc(`classes/${classId}`));
    if (!classSnap.exists || classSnap.get('status') !== 'active') throw new HttpsError('failed-precondition', 'Lớp đích không hoạt động.');
    const plans = [];
    for (const studentId of ids) {
      const studentRef = db.doc(`students/${studentId}`), student = await transaction.get(studentRef);
      if (!student.exists || student.get('status') !== 'active') throw new HttpsError('failed-precondition', `Học sinh ${studentId} không hoạt động.`);
      const previousClassId = str(student.get('currentClassId'));
      if (previousClassId === classId) throw new HttpsError('failed-precondition', 'Học sinh đã thuộc lớp đích.');
      const active = await transaction.get(db.collection('enrollments').where('studentId','==',studentId).where('status','==','active').limit(2));
      if (active.size > 1) throw new HttpsError('failed-precondition', 'Phát hiện nhiều enrollment đang mở.');
      if (transferDate < date(student.get('startDate'), true) || active.docs.some(item => date(item.get('startDate'), true) >= transferDate)) throw new HttpsError('failed-precondition', 'Ngày chuyển phải sau ngày bắt đầu đăng ký lớp cũ.');
      plans.push({ studentId, studentRef, student, previousClassId, active });
    }
    // Complete every read before writing, including bulk transfers.
    for (const { studentId, studentRef, student, previousClassId, active } of plans) {
      active.docs.forEach(item => transaction.update(item.ref, { status: 'closed', endDate: previousBusinessDate(transferDate), version: Number(item.get('version') || 0) + 1, updatedAt: now, updatedBy: actor.uid }));
      const enrollmentId = deterministicEnrollmentId(studentId, classId, transferDate);
      transaction.create(db.doc(`enrollments/${enrollmentId}`), { schemaVersion: 1, version: 1, studentId, classId, startDate: transferDate, status: 'active', tuitionTargetSnapshot: classSnap.get('tuitionCycleTarget'), tuitionAmountSnapshot: classSnap.get('defaultTuition'), source: previousClassId ? 'transfer' : 'initial', previousEnrollmentId: active.docs[0]?.id || null, createdAt: now, createdBy: actor.uid, updatedAt: now, updatedBy: actor.uid });
      transaction.update(studentRef, { currentClassId: classId, version: Number(student.get('version') || 0) + 1, updatedAt: now, updatedBy: actor.uid });
    }
    return { entityId: classId, result: { studentIds: ids, targetClassId: classId, transferDate }, audit: { changedFields: ['currentClassId','enrollment'], reason: command.reason } };
  }});
}
