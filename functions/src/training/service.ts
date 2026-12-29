import { Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

import { planFollowingClassTransfer, classRateAt } from '../finance/rateSettings';
import { planInitialTuition } from '../finance/initialTuition';
import { requireCapability } from '../shared/permissions';
import type { Actor } from '../shared/contracts';
import { runIdempotentCommand } from '../shared/idempotency';
import { businessDay, localTime, numericInput, vnd, invalidInput } from '../shared/writeValidation';
import { parseWriteCommand } from '../shared/mutations';
import { deterministicEnrollmentId, normalizeTrainingCode, normalizeTrainingName } from './contracts';

import { recordStudentGoal } from './studentHistory';
export const TRAINING_WRITE_CONTRACT = 'training-write-v1' as const;
type Row = Record<string, unknown>;
type TrainingAction = 'saveStudent' | 'saveTeacher' | 'saveClass' | 'deactivateStudent' | 'deactivateTeacher' | 'deactivateClass' | 'transferStudents';

const str = (v: unknown) => String(v ?? '').normalize('NFC').trim();
const row = (v: unknown): Row => v && typeof v === 'object' && !Array.isArray(v) ? v as Row : {};
const money = (v: unknown) => v == null || v === '' ? 0 : vnd(v, true);
const date = (v: unknown, required = false) => !required && (v == null || v === '') ? '' : businessDay(v);
const previousBusinessDate = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
const code = (v: unknown, label: string) => { if (typeof v !== 'string') invalidInput(label); const value = normalizeTrainingCode(v); if (!/^[A-Z0-9][A-Z0-9_-]{0,127}$/.test(value)) throw new HttpsError('invalid-argument', `${label} không hợp lệ.`); return value; };

// A family phone can belong to several children. Compare it only within the
// same normalized student name, and never override a distinct birth date.
function phoneKey(value: unknown) {
  const digits = str(value).replace(/\D/g, '');
  const local = /^\d{9}$/.test(digits) ? '0' + digits : /^84\d{9}$/.test(digits) ? '0' + digits.slice(2) : digits;
  return /^0\d{9}$/.test(local) ? local : '';
}

function checkEnrollment(history: FirebaseFirestore.QueryDocumentSnapshot[], classId: string, start: string, end = '', except?: string) {
  const overlap = history.some(other => other.id !== except && other.get('classId') === classId
    && ['active', 'closed'].includes(other.get('status'))
    && (!end || date(other.get('startDate'), true) <= end)
    && (!other.get('endDate') || date(other.get('endDate')) >= start));
  if (overlap) throw new HttpsError('failed-precondition', 'Khoảng đăng ký trùng thời gian học cùng lớp.');
}

async function versioned(transaction: Transaction, ref: FirebaseFirestore.DocumentReference, expected?: number) {
  const snap = await transaction.get(ref); const current = snap.exists ? Number(snap.get('version') || 0) : 0;
  if (expected != null && current !== expected) throw new HttpsError('aborted', 'Dữ liệu đã thay đổi, hãy tải lại.');
  return { snap, current, next: current + 1 };
}

async function saveState(transaction: Transaction, ref: FirebaseFirestore.DocumentReference, expected?: number) {
  const snap = await transaction.get(ref);
  const current = snap.exists ? Number(snap.get('version') || 0) : 0;
  if (snap.exists && (expected == null || expected === 0)) throw new HttpsError('already-exists', 'Mã đã tồn tại. Hãy tải lại trước khi sửa.');
  if (!snap.exists && expected != null && expected > 0) throw new HttpsError('not-found', 'Dữ liệu cần sửa không còn tồn tại.');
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
      const ref = db.doc(`students/${id}`), state = await saveState(transaction, ref, command.expectedVersion);
      const startDate = date(payload.startDate, true), endDate = date(payload.endDate); const status = payload.status === 'inactive' ? 'inactive' : 'active'; if (status === 'inactive' && !endDate) throw new HttpsError('invalid-argument', 'Học sinh nghỉ cần ngày kết thúc.');
      if (endDate && endDate < startDate) throw new HttpsError('invalid-argument', 'Ngày kết thúc phải từ ngày bắt đầu trở đi.');
      if (state.snap.exists && state.snap.get('status') === 'inactive' && status === 'active') throw new HttpsError('failed-precondition', 'Cần quy trình tái nhập học trước khi kích hoạt lại học sinh.');
      const currentClassId = str(payload.classId || payload.currentClassId);
      const previousClassId = state.snap.exists ? str(state.snap.get('currentClassId')) : '';
      if (state.snap.exists && currentClassId !== previousClassId) throw new HttpsError('failed-precondition', 'Không thể đổi lớp trong hồ sơ học sinh. Hãy dùng thao tác Chuyển lớp.');
      let initialClass: FirebaseFirestore.DocumentSnapshot | null = null;
      if (!state.snap.exists && currentClassId) {
        initialClass = await transaction.get(db.doc(`classes/${currentClassId}`));
        if (!initialClass.exists || initialClass.get('status') !== 'active') throw new HttpsError('failed-precondition', 'Lớp ban đầu không hoạt động hoặc không tồn tại.');
      }
      const history = (status === 'inactive' && state.snap.exists) || (!state.snap.exists && currentClassId)
        ? await transaction.get(db.collection('enrollments').where('studentId', '==', id)) : null;
      if (!state.snap.exists && currentClassId && history) {
        checkEnrollment(history.docs, currentClassId, startDate, status === 'inactive' ? endDate : '');
        if (history.docs.some(item => item.get('status') === 'active')) {
          throw new HttpsError('failed-precondition', 'Mã học sinh đã có đăng ký đang mở.');
        }
      }
      const closing = (history?.docs || []).filter(item => item.get('status') === 'active'
        || (state.snap.get('status') === 'inactive' && item.get('status') === 'closed'
          && item.get('classId') === currentClassId && item.get('endDate') === state.snap.get('endDate')));
      if (closing.length > 1) throw new HttpsError('failed-precondition', 'Cần đối soát đăng ký lớp trước khi sửa ngày nghỉ.');
      if (closing.some(item => date(item.get('startDate'), true) > endDate)) throw new HttpsError('failed-precondition', 'Ngày nghỉ trước ngày bắt đầu đăng ký lớp.');
      for (const item of closing) checkEnrollment(history!.docs, item.get('classId'), item.get('startDate'), endDate, item.id);
      const doc = { schemaVersion: 1, version: state.next, studentCode: id, name, normalizedName: normalizeTrainingName(name), dob: date(payload.dob), branch: str(payload.branch), grade: str(payload.grade), school: str(payload.school), parentName: str(payload.parentName), parentPhone: str(payload.parentPhone), studentPhone: str(payload.studentPhone), address: str(payload.address), mathLevel: str(payload.academicLevel || payload.mathLevel), goal: str(payload.goal), supportNeeds: str(payload.supportNeeded || payload.supportNeeds), status, startDate, endDate: endDate || null, exitReason: str(payload.exitReason), facebookUrl: str(payload.facebookUrl), note: str(payload.notes || payload.note), currentClassId, baseTuition: money(payload.baseTuition), createdAt: state.snap.get('createdAt') || now, createdBy: state.snap.get('createdBy') || actor.uid, updatedAt: now, updatedBy: actor.uid };
      const phones = [doc.studentPhone, doc.parentPhone].map(phoneKey).filter(Boolean);
      if (phones.length && (!state.snap.exists || ['normalizedName', 'dob', 'studentPhone', 'parentPhone']
          .some(field => (doc as Row)[field] !== state.snap.get(field)))) {
        const peers = await transaction.get(db.collection('students').where('normalizedName', '==', doc.normalizedName));
        if (peers.docs.some(peer => peer.id !== id && !peer.get('legacyTombstone')
            && (!doc.dob || !peer.get('dob') || doc.dob === peer.get('dob'))
            && [peer.get('studentPhone'), peer.get('parentPhone')].some(phone => phones.includes(phoneKey(phone))))) {
          throw new HttpsError('already-exists', 'Đã có học sinh cùng tên và số điện thoại. Hãy kiểm tra hồ sơ.');
        }
      }
      const tuitionChanges = !state.snap.exists && status === 'active' && payload.tuitionMode && initialClass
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
      const id = code(payload.id || payload.teacherCode, 'Mã giáo viên'), name = str(payload.name); if (!name) throw new HttpsError('invalid-argument', 'Tên giáo viên là bắt buộc.'); const ref = db.doc(`teachers/${id}`), state = await saveState(transaction, ref, command.expectedVersion);
      const before = row(state.snap.data());
      const profile = (key: string, alias?: string) => key in payload || (alias && alias in payload) ? str(payload[key] ?? payload[alias || '']) : str(before[key]);
      const profileMoney = (key: string, alias?: string) => key in payload || (alias && alias in payload) ? money(payload[key] ?? payload[alias || '']) : money(before[key]);
      const experience = payload.experience == null ? before.experience ?? 0 : money(payload.experience);
      const gender = profile('gender');
      if (gender && !['male', 'female', 'other'].includes(gender)) throw new HttpsError('invalid-argument', 'Giới tính giáo viên không hợp lệ.');
      const dob = profile('dob');
      if (dob) date(dob, true);
      const status = ['active', 'onleave', 'inactive'].includes(str(payload.status)) ? str(payload.status) : str(before.status) || 'active';
      if (state.snap.exists && before.status !== 'inactive' && status === 'inactive') throw new HttpsError('failed-precondition', 'Hãy dùng thao tác Ngừng giảng dạy để kiểm tra lớp đang phụ trách.');
      const doc = { ...before, schemaVersion: 1, version: state.next, teacherCode: id, name, normalizedName: normalizeTrainingName(name), phone: profile('phone'), email: profile('email'), status, specialty: profile('specialization', 'specialty') || str(before.specialty), perSessionRate: profileMoney('hourlyRate', 'perSessionRate'), baseSalary: profileMoney('baseSalary'), allowance: profileMoney('allowance'), gender, dob, address: profile('address'), idNumber: profile('idNumber'), qualification: profile('qualification', 'degree'), experience, classes: Array.isArray(payload.classes) ? payload.classes : Array.isArray(before.classes) ? before.classes : [], note: profile('notes', 'note') || str(before.note), createdAt: state.snap.get('createdAt') || now, createdBy: state.snap.get('createdBy') || actor.uid, updatedAt: now, updatedBy: actor.uid };
      transaction.set(ref, doc); return { entityId: id, result: { id, version: state.next }, audit: { changedFields: Object.keys(doc), previousVersion: state.current, nextVersion: state.next, before: state.snap.data(), after: doc } };
    }
    if (action === 'saveClass') {
      const id = code(payload.id || payload.classCode, 'Mã lớp'), name = str(payload.name); if (!name) throw new HttpsError('invalid-argument', 'Tên lớp là bắt buộc.'); const ref = db.doc(`classes/${id}`), state = await saveState(transaction, ref, command.expectedVersion); const schedule = Array.isArray(payload.schedule) ? payload.schedule.map((item, i) => ({ ruleId: str(row(item).ruleId) || `${id}-${i + 1}`, weekday: numericInput(row(item).weekday, 'Thứ'), startTime: localTime(row(item).startTime), endTime: localTime(row(item).endTime) })) : []; if (schedule.length < 1 || schedule.length > 3 || schedule.some(x => !Number.isInteger(x.weekday) || x.weekday < 1 || x.weekday > 7 || x.endTime <= x.startTime)) throw new HttpsError('invalid-argument', 'Lịch lớp không hợp lệ.');
      const target = (schedule.length === 3 ? 12 : schedule.length === 2 ? 8 : 4); const doc = { ...row(state.snap.data()), schemaVersion: 1, version: state.next, classCode: id, name, normalizedName: normalizeTrainingName(name), schoolYear: str(payload.schoolYear), grade: str(payload.grade), branch: str(payload.branch), teacherId: str(payload.teacherId), status: payload.status === 'inactive' ? 'inactive' : 'active', defaultTuition: money(payload.defaultTuition), sessionsPerWeek: schedule.length, tuitionCycleTarget: target, schedule, startDate: date(payload.startDate) || null, endDate: date(payload.endDate) || null, note: str(payload.note), createdAt: state.snap.get('createdAt') || now, createdBy: state.snap.get('createdBy') || actor.uid, updatedAt: now, updatedBy: actor.uid };
      if (state.snap.exists && state.snap.get('status') !== 'inactive' && doc.status === 'inactive') throw new HttpsError('failed-precondition', 'Hãy dùng thao tác Bế giảng lớp để kiểm tra học sinh đang học.');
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
      for (const item of closing) checkEnrollment(exitEnrollments!.docs, item.get('classId'), item.get('startDate'), endDate, item.id);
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
    const classId = code(payload.targetClassId, 'Mã lớp');
    const transferDate = date(payload.transferDate, true);
    const transferOpenTuition = payload.transferOpenTuition !== false;
    const classSnap = await transaction.get(db.doc(`classes/${classId}`));
    if (!classSnap.exists || classSnap.get('status') !== 'active') throw new HttpsError('failed-precondition', 'Lớp đích không hoạt động.');
    const plans = [];
    for (const studentId of ids) {
      const studentRef = db.doc(`students/${studentId}`);
      const student = await transaction.get(studentRef);
      if (!student.exists || student.get('status') !== 'active') throw new HttpsError('failed-precondition', `Học sinh ${studentId} không hoạt động.`);
      const previousClassId = str(student.get('currentClassId'));
      if (previousClassId === classId) throw new HttpsError('failed-precondition', `Học sinh ${studentId} đã thuộc lớp đích.`);
      const history = await transaction.get(db.collection('enrollments').where('studentId', '==', studentId));
      checkEnrollment(history.docs, classId, transferDate);
      const docs = history.docs.filter(doc => doc.get('status') === 'active');
      const active = { docs, size: docs.length };
      if (docs.some(doc => doc.get('classId') !== previousClassId)) throw new HttpsError('failed-precondition', 'Đăng ký đang mở không khớp lớp hiện tại.');
      for (const doc of docs) checkEnrollment(history.docs, previousClassId, doc.get('startDate'), previousBusinessDate(transferDate), doc.id);
      if (active.size > 1) throw new HttpsError('failed-precondition', 'Phát hiện nhiều đăng ký lớp đang mở.');
      if (transferDate < date(student.get('startDate'), true) || active.docs.some(doc => date(doc.get('startDate'), true) >= transferDate)) throw new HttpsError('failed-precondition', `Ngày chuyển lớp của ${studentId} phải sau ngày bắt đầu lớp cũ.`);
      const periods = transferOpenTuition
        ? await transaction.get(db.collection(`tuitionAccounts/${studentId}/periods`).where('status', 'in', ['upcoming', 'unpaid', 'overdue']))
        : null;
      const rateChanges = await planFollowingClassTransfer(db, transaction, studentId, classId, transferDate);
      plans.push({ studentId, studentRef, student, previousClassId, active, periods, rateChanges });
    }
    // Finish all reads before mutating any student in the batch.
    let movedTuitionPeriods = 0;
    if (plans.reduce((n, p) => n + 3 + p.active.size + (p.periods?.size ?? 0) + p.rateChanges.length, 0) > 450) throw new HttpsError('failed-precondition','Quá nhiều dữ liệu chuyển lớp; hãy chia nhóm nhỏ hơn.');
    for (const plan of plans) {
      const { studentId, studentRef, student, previousClassId, active, periods } = plan;
      for (const change of plan.rateChanges) {
        const patch = { ...change.patch, updatedAt: now, updatedBy: actor.uid };
        if (change.create) transaction.create(db.doc(change.path), { ...patch, createdAt: now, createdBy: actor.uid });
        else transaction.update(db.doc(change.path), patch);
      }
      active.docs.forEach(doc => transaction.update(doc.ref, { status: 'closed', endDate: previousBusinessDate(transferDate), version: Number(doc.get('version') || 0) + 1, updatedAt: now, updatedBy: actor.uid }));
      const enrollmentId = deterministicEnrollmentId(studentId, classId, transferDate);
      transaction.create(db.doc(`enrollments/${enrollmentId}`), { schemaVersion: 1, version: 1, studentId, classId, startDate: transferDate, status: 'active', tuitionTargetSnapshot: classSnap.get('tuitionCycleTarget'), tuitionAmountSnapshot: classRateAt(classSnap.data() || {},transferDate), source: previousClassId ? 'transfer' : 'initial', previousEnrollmentId: active.docs[0]?.id || null, createdAt: now, createdBy: actor.uid, updatedAt: now, updatedBy: actor.uid });
      transaction.update(studentRef, { currentClassId: classId, version: Number(student.get('version') || 0) + 1, updatedAt: now, updatedBy: actor.uid });
      for (const period of periods?.docs ?? []) {
        const amountPaid = Number(period.get('amountPaid') || 0);
        const refundedAmount = Number(period.get('refundedAmount') || 0);
        const balance = Number(period.get('balance') || 0);
        // A period with any money already recorded remains attached to its original class.
        // This protects paid/partial history while allowing untouched debt to follow the student.
        if (amountPaid > 0 || refundedAmount > 0 || balance <= 0) continue;
        const currentSnapshot = period.get('classSnapshot');
        const classSnapshot = currentSnapshot && typeof currentSnapshot === 'object' && !Array.isArray(currentSnapshot)
          ? currentSnapshot as Record<string, unknown>
          : {};
        transaction.update(period.ref, {
          classId,
          className: str(classSnap.get('name') || classSnap.get('classCode') || classId),
          classSnapshot: { ...classSnapshot, classId, className: str(classSnap.get('name') || classSnap.get('classCode') || classId), teacherId: str(classSnap.get('teacherId')) },
          version: Number(period.get('version') || 0) + 1,
          updatedAt: now,
          updatedBy: actor.uid,
        });
        movedTuitionPeriods += 1;
      }
    }
    return { entityId: classId, result: { studentIds: ids, targetClassId: classId, transferDate, transferOpenTuition, movedTuitionPeriods }, audit: { changedFields: ['currentClassId', 'enrollment', ...(movedTuitionPeriods ? ['tuitionPeriods'] : [])], reason: command.reason } };
  }});
}
