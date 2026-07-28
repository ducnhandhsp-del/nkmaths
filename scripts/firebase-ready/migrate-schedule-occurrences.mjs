import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, initializeApp } = require('firebase-admin/app');
const { FieldValue, Timestamp, getFirestore } = require('firebase-admin/firestore');

const args = new Set(process.argv.slice(2));
const apply = args.has('--apply');
const projectId = 'ltnk-staging-20260715';
const reason = 'Chờ bổ sung điểm danh';
const legacyIds = new Set([
  'BH-20260625-12C-17H30',
  'BH-20260624-11A-15H30',
  'BH-20260624-12A-17H30',
  'BH-20260624-12B-19H30',
  'BH-20260612-12B-19H30',
  'BH-20260610-12B-19H30',
]);
const extraLessonId = 'BH-20260701-9A-14H';
const extraStudents = ['HS063', 'HS064'];
const duplicateLessonId = 'BH-20260715--14H-REGULAR-143910-9FF171';
const app = initializeApp({ credential: applicationDefault(), projectId }, `gap-closure-${Date.now()}`);
const db = getFirestore(app);
const toIso = value => value?.toDate ? value.toDate().toISOString() : value || '';
const normalizeTime = value => {
  const match = String(value || '').match(/(\d{1,2})[h:]?([0-5]\d)?/i);
  if (!match) return '';
  return `${match[1].padStart(2, '0')}:${match[2] || '00'}`;
};
const startAt = (date, time) => Timestamp.fromDate(new Date(`${date}T${time}:00+07:00`));
const occurrenceId = lesson => lesson.scheduleOccurrenceId || `occurrence-${createHash('sha256').update(`${lesson.classId}|${lesson.businessDate}|${normalizeTime(lesson.startTime)}`).digest('hex').slice(0,24)}`;

const lessonsSnap = await db.collection('lessonSessions').get();
const lessons = lessonsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
const unallocatedPaymentRef = db.doc('payments/PT-260718-HS045-F5RS');
const unallocatedPaymentSnap = await unallocatedPaymentRef.get();
const empty = [];
for (const lesson of lessons) {
  const attendance = await db.collection(`lessonSessions/${lesson.id}/attendance`).limit(1).get();
  if (attendance.empty) empty.push(lesson.id);
}
const foundLegacy = lessons.filter(row => legacyIds.has(row.id));
const missingLegacy = [...legacyIds].filter(id => !lessons.some(row => row.id === id));
const extra = lessons.find(row => row.id === extraLessonId);
const duplicate = lessons.find(row => row.id === duplicateLessonId);
const occurrencePlans = lessons.map(lesson => {
  const time = normalizeTime(lesson.startTime);
  return {
    lessonId: lesson.id,
    occurrenceId: occurrenceId(lesson),
    classId: lesson.classId || '',
    teacherId: lesson.teacherId || '',
    shiftId: lesson.shiftId || `${lesson.classId}-${time.replace(':','')}`,
    businessDate: lesson.businessDate || '',
    startTime: time,
    startAt: lesson.startAt ? toIso(lesson.startAt) : `${lesson.businessDate}T${time}:00+07:00`,
    action: lesson.scheduleOccurrenceId ? 'verify' : 'link',
  };
});
const conflicts = occurrencePlans.filter(row => !row.classId || !row.teacherId || !row.startTime || !row.businessDate);
const preview = {
  contractVersion: 'schedule-occurrence-legacy-attendance-preview-v1',
  projectId,
  mode: apply ? 'apply' : 'preview',
  generatedAt: new Date().toISOString(),
  source: { lessonCount: lessons.length, emptyAttendanceLessonIds: empty.sort() },
  changes: {
    createOrMergeOccurrences: occurrencePlans.length,
    linkSessions: occurrencePlans.filter(row => row.action === 'link').length,
    missingAttendance: foundLegacy.map(row => row.id).sort(),
    restoreExtraAttendance: extra ? { lessonId: extraLessonId, studentIds: extraStudents } : null,
    teacherRevenueBackfill: unallocatedPaymentSnap.exists ? { paymentId: unallocatedPaymentSnap.id, classId: '11A', teacherId: 'GV0001', amount: Number(unallocatedPaymentSnap.get('amount') || 0) } : null,
    voidDuplicateSession: duplicate ? { lessonId: duplicateLessonId, canonicalLessonId: 'BH-20260715-9A-14H', reason: 'Trùng lớp/ngày/giờ và trùng hai lượt điểm danh với session chính.' } : null,
  },
  missingLegacy,
  conflicts,
};
preview.checksum = createHash('sha256').update(JSON.stringify(preview.changes)).digest('hex');
mkdirSync('output/ready', { recursive: true });
const out = `output/ready/schedule-occurrence-legacy-${apply ? 'apply' : 'preview'}-2026-07-28.json`;
writeFileSync(out, `${JSON.stringify(preview, null, 2)}\n`);
console.log(JSON.stringify(preview, null, 2));
if (missingLegacy.length || conflicts.length || foundLegacy.length !== 6 || !extra || !duplicate || !unallocatedPaymentSnap.exists || Number(unallocatedPaymentSnap.get('amount') || 0) !== 600000) process.exit(3);
if (!apply) process.exit(0);

let batch = db.batch();
let writes = 0;
const flush = async () => { if (!writes) return; await batch.commit(); batch = db.batch(); writes = 0; };
for (const plan of occurrencePlans) {
  const lessonRef = db.doc(`lessonSessions/${plan.lessonId}`);
  const occurrenceRef = db.doc(`scheduleOccurrences/${plan.occurrenceId}`);
  batch.set(occurrenceRef, {
    schemaVersion: 1, classId: plan.classId, teacherId: plan.teacherId, shiftId: plan.shiftId,
    businessDate: plan.businessDate, startTime: plan.startTime, startAt: startAt(plan.businessDate, plan.startTime),
    status: plan.lessonId === duplicateLessonId ? 'cancelled' : 'recorded', sessionId: plan.lessonId, migrationId: preview.checksum, updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  batch.set(lessonRef, {
    schemaVersion: 2, scheduleOccurrenceId: plan.occurrenceId, shiftId: plan.shiftId,
    startAt: startAt(plan.businessDate, plan.startTime),
    attendanceState: legacyIds.has(plan.lessonId) ? 'missing' : plan.lessonId === extraLessonId ? 'complete' : empty.includes(plan.lessonId) ? 'missing' : 'complete',
    ...(legacyIds.has(plan.lessonId) ? { attendanceStateReason: reason } : {}),
    migrationId: preview.checksum, updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  writes += 2;
  if (writes >= 400) await flush();
}
for (const studentId of extraStudents) {
  batch.set(db.doc(`lessonSessions/${extraLessonId}/attendance/${studentId}`), {
    schemaVersion: 1, version: 1, studentId, status: 'present', note: 'Buổi tăng cường',
    attendanceType: 'extra', updatedAt: FieldValue.serverTimestamp(), updatedBy: 'migration',
  }, { merge: true });
  writes++;
}
batch.set(db.doc(`dataHealthIssues/missing-attendance-${preview.checksum.slice(0,12)}`), {
  schemaVersion: 1, type: 'missing_attendance', status: 'open',
  entityIds: [...legacyIds], count: 6, reason, migrationId: preview.checksum,
  createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
});
writes++;
batch.set(unallocatedPaymentRef, {
  classId: '11A', teacherId: 'GV0001', allocationSource: 'enrollment_at_payment_date',
  allocationEnrollmentId: 'DK0053', migrationId: preview.checksum, updatedAt: FieldValue.serverTimestamp(),
}, { merge: true });
writes++;
await flush();
await db.runTransaction(async transaction => {
  const lessonRef = db.doc(`lessonSessions/${duplicateLessonId}`);
  const lessonSnap = await transaction.get(lessonRef);
  if (!lessonSnap.exists) throw new Error('Không tìm thấy session trùng khi apply.');
  if (lessonSnap.get('status') === 'voided' && lessonSnap.get('duplicateOfSessionId') === 'BH-20260715-9A-14H') return;
  const duplicateOccurrenceId = String(lessonSnap.get('scheduleOccurrenceId') || '');
  transaction.set(lessonRef, {
    status: 'voided', voidReason: 'Trùng session chính BH-20260715-9A-14H',
    duplicateOfSessionId: 'BH-20260715-9A-14H', migrationId: preview.checksum,
    version: Number(lessonSnap.get('version') || 0) + 1, updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  if (duplicateOccurrenceId) transaction.set(db.doc(`scheduleOccurrences/${duplicateOccurrenceId}`), {
    status: 'cancelled', sessionId: duplicateLessonId, cancellationReason: 'Trùng session chính BH-20260715-9A-14H',
    migrationId: preview.checksum, updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
});
