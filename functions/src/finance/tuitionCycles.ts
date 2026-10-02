import { Timestamp, type DocumentData, type DocumentReference, type DocumentSnapshot, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

import type { Actor } from '../shared/contracts';

export const TUITION_CYCLE_SNAPSHOT_VERSION = 'tuition-cycle-snapshot-v1' as const;

const str = (value: unknown) => String(value ?? '').normalize('NFC').trim();
const isoDate = (value: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(str(value).slice(0, 10)) ? str(value).slice(0, 10) : '';

export function tuitionCycleIdFromOrdinal(ordinal: number): string {
  if (!Number.isSafeInteger(ordinal) || ordinal < 1 || ordinal > 999) {
    throw new HttpsError('invalid-argument', 'Số thứ tự chu kỳ học phí không hợp lệ.');
  }
  return `cycle-${String(ordinal).padStart(3, '0')}`;
}

export function tuitionCycleOrdinal(cycleId: unknown): number | null {
  const match = /^cycle-(\d{3})(?:-r\d{3})?$/i.exec(str(cycleId));
  const ordinal = match ? Number(match[1]) : 0;
  return Number.isSafeInteger(ordinal) && ordinal >= 1 ? ordinal : null;
}

function classTarget(schedule: unknown): number {
  const slots = Array.isArray(schedule) ? schedule.filter(Boolean).length : 0;
  if (slots >= 3) return 12;
  if (slots >= 2) return 8;
  if (slots === 1) return 4;
  return 0;
}

function cycleStatus(ordinal: number, attendanceOrdinal: number): string {
  if (ordinal < attendanceOrdinal) return 'overdue';
  if (ordinal > attendanceOrdinal) return 'not_due';
  // Buổi học chỉ dùng để tham khảo tiến độ. Việc thu không bị khóa bởi ngưỡng 4/6 buổi.
  return 'due';
}

function isConfirmed(data: DocumentData): boolean {
  return !data.status || data.status === 'confirmed';
}

export type PaymentCycleContext = {
  cycleId: string;
  ordinal: number;
  cycleRef: DocumentReference;
  cycleSnapshot: DocumentSnapshot;
  cycleDocument: Record<string, unknown>;
  accountRef: DocumentReference;
  accountSnapshot: DocumentSnapshot;
  amountDue: number;
  statusBeforePayment: string;
  existingCycles: Array<{ id: string; data: DocumentData }>;
  attendanceOrdinal: number;
};

export const shouldBlockLegacyCycleWrite = (input: {
  hasActiveMonthlyPeriods: boolean;
  hasArchivedCycles: boolean;
  cycleExists: boolean;
  cycleArchived: boolean;
}) => input.hasActiveMonthlyPeriods || input.cycleArchived || (input.hasArchivedCycles && !input.cycleExists);

export async function resolvePaymentCycle(
  transaction: Transaction,
  db: Firestore,
  actor: Actor,
  studentId: string,
  requestedCycleId: unknown,
  now: Timestamp,
): Promise<PaymentCycleContext> {
  const ordinal = tuitionCycleOrdinal(requestedCycleId);
  if (!ordinal) throw new HttpsError('invalid-argument', 'Phiếu thu học phí phải gắn với một tuitionCycleId hợp lệ.');
  const cycleId = tuitionCycleIdFromOrdinal(ordinal);
  if (str(requestedCycleId).toLowerCase() !== cycleId) throw new HttpsError('invalid-argument', 'tuitionCycleId không ở dạng canonical.');

  const studentRef = db.doc(`students/${studentId}`);
  const accountRef = db.doc(`tuitionAccounts/${studentId}`);
  const cycleRef = db.doc(`tuitionAccounts/${studentId}/cycles/${cycleId}`);
  const [studentSnapshot, accountSnapshot, cycleSnapshot, settingsSnapshot] = await transaction.getAll(
    studentRef,
    accountRef,
    cycleRef,
    db.doc('settings/app'),
  );
  if (!studentSnapshot.exists) throw new HttpsError('not-found', 'Không tìm thấy học sinh.');

  const student = studentSnapshot.data() || {};
  const existingCycleData = cycleSnapshot.exists ? cycleSnapshot.data() || {} : {};
  const cycleArchived = existingCycleData.historicalOnly === true || str(existingCycleData.archiveState).toLowerCase() === 'archived';
  if (cycleArchived) {
    throw new HttpsError('failed-precondition', 'Chu kỳ cũ chỉ dùng để xem lịch sử; hãy chọn một kỳ học phí theo tháng.');
  }
  const monthlyPeriodsSnapshot = await transaction.get(db.collection(`tuitionAccounts/${studentId}/periods`));
  const hasActiveMonthlyPeriods = monthlyPeriodsSnapshot.docs.some(item => str(item.get('status')).toLowerCase() !== 'cancelled');
  const classId = str(existingCycleData.classId || student.currentClassId);
  if (!classId) throw new HttpsError('failed-precondition', 'Học sinh chưa có lớp để tạo chu kỳ học phí.');
  const classSnapshot = await transaction.get(db.doc(`classes/${classId}`));
  if (!classSnapshot.exists) throw new HttpsError('failed-precondition', 'Không tìm thấy lớp của chu kỳ học phí.');
  const classData = classSnapshot.data() || {};
  const target = Number(existingCycleData.target || classTarget(classData.schedule));
  if (![4, 8, 12].includes(target)) throw new HttpsError('failed-precondition', 'Lớp chưa có lịch học hợp lệ để xác định chu kỳ.');
  const threshold = Number(existingCycleData.collectionThreshold || Math.ceil(target / 2));
  const classTuition = Number(classData.defaultTuition || classData.HocPhiMacDinh || 0);
  const defaultTuition = Number(settingsSnapshot.get('defaultTuition') || 0);
  const configuredTuition = Number.isSafeInteger(classTuition) && classTuition > 0 ? classTuition : defaultTuition;
  const existingAmountDue = Number(existingCycleData.amountDue || 0);
  const amountDue = Number.isSafeInteger(existingAmountDue) && existingAmountDue > 0 ? existingAmountDue : configuredTuition;
  if (!Number.isSafeInteger(amountDue) || amountDue <= 0) throw new HttpsError('failed-precondition', 'Mức học phí của chu kỳ không hợp lệ.');

  const [cycleQuery, paymentQuery, attendanceQuery] = await Promise.all([
    transaction.get(db.collection(`tuitionAccounts/${studentId}/cycles`)),
    transaction.get(db.collection('payments').where('studentId', '==', studentId)),
    transaction.get(db.collectionGroup('attendance').where('studentId', '==', studentId)),
  ]);
  const existingCycles = cycleQuery.docs.map(item => ({ id: item.id, data: item.data() }));
  const hasArchivedCycles = existingCycles.some(item => item.data.historicalOnly === true || str(item.data.archiveState).toLowerCase() === 'archived');
  if (shouldBlockLegacyCycleWrite({ hasActiveMonthlyPeriods, hasArchivedCycles, cycleExists: cycleSnapshot.exists, cycleArchived })) {
    throw new HttpsError('failed-precondition', 'Học sinh đã chuyển sang kỳ học phí theo tháng hoặc cycle cũ đã archive; hãy chọn kỳ học phí theo tháng.');
  }
  const paidOrdinals = new Set<number>();
  existingCycles.forEach(item => {
    const itemOrdinal = tuitionCycleOrdinal(item.id);
    if (itemOrdinal && (item.data.status === 'paid' || item.data.paymentId)) paidOrdinals.add(itemOrdinal);
  });
  const paidTotals = new Map<number, number>();
  const legacyConfirmedPayments = paymentQuery.docs
    .map(item => item.data())
    .filter(isConfirmed)
    .filter(item => Number(item.amount) > 0)
    .sort((a, b) => str(a.paidDate).localeCompare(str(b.paidDate)) || str(a.createdAt).localeCompare(str(b.createdAt)));
  legacyConfirmedPayments.forEach(payment => {
    const explicitOrdinal = tuitionCycleOrdinal(payment.tuitionCycleId);
    if (explicitOrdinal) {
      paidTotals.set(explicitOrdinal, (paidTotals.get(explicitOrdinal) || 0) + Number(payment.amount || 0));
      return;
    }
    let inferred = 1;
    while (paidOrdinals.has(inferred)) inferred += 1;
    paidOrdinals.add(inferred);
  });
  const amountDueForOrdinal = (cycleOrdinal: number) => {
    const existing = existingCycles.find(item => tuitionCycleOrdinal(item.id) === cycleOrdinal);
    const existingDue = Number(existing?.data.amountDue || 0);
    return Number.isSafeInteger(existingDue) && existingDue > 0 ? existingDue : amountDue;
  };
  paidTotals.forEach((total, cycleOrdinal) => {
    if (total >= amountDueForOrdinal(cycleOrdinal)) paidOrdinals.add(cycleOrdinal);
    else paidOrdinals.delete(cycleOrdinal);
  });

  const presentAttendances = attendanceQuery.docs.filter(item => item.get('status') === 'present');
  const lessonRefs = Array.from(new Map(presentAttendances
    .map(item => item.ref.parent.parent)
    .filter((value): value is DocumentReference => !!value)
    .map(ref => [ref.path, ref])).values());
  const lessonSnapshots = lessonRefs.length ? await transaction.getAll(...lessonRefs) : [];
  const startDate = isoDate(student.startDate);
  const endDate = isoDate(student.endDate);
  const attendanceCount = lessonSnapshots.filter(item => {
    if (!item.exists || item.get('status') === 'voided') return false;
    const businessDate = isoDate(item.get('businessDate'));
    if (!businessDate || (startDate && businessDate < startDate) || (endDate && businessDate > endDate)) return false;
    return true;
  }).length;
  const attendanceOrdinal = Math.max(1, Math.ceil(attendanceCount / target));
  let oldestUnpaidOrdinal = 1;
  while (paidOrdinals.has(oldestUnpaidOrdinal)) oldestUnpaidOrdinal += 1;
  const requestedCycleHasPayment = paidTotals.has(ordinal)
    || existingCycles.some(item => tuitionCycleOrdinal(item.id) === ordinal && (item.data.paymentId || item.data.actualPaidAmount));
  if (ordinal !== oldestUnpaidOrdinal && !requestedCycleHasPayment) {
    throw new HttpsError('failed-precondition', `Phải thanh toán chu kỳ chưa thu sớm nhất (${oldestUnpaidOrdinal}).`);
  }
  if (ordinal > attendanceOrdinal + 1) {
    throw new HttpsError('failed-precondition', 'Chỉ được đóng trước tối đa một chu kỳ tương lai.');
  }
  if (endDate && ordinal > attendanceOrdinal) {
    throw new HttpsError('failed-precondition', 'Học sinh đã nghỉ; không thể mở chu kỳ tương lai tự động.');
  }

  const startAttendanceIndex = (ordinal - 1) * target + 1;
  const endAttendanceIndex = ordinal * target;
  const progress = Math.max(0, Math.min(target, attendanceCount - (ordinal - 1) * target));
  const statusBeforePayment = str(existingCycleData.status) || cycleStatus(ordinal, attendanceOrdinal);
  const schedule = Array.isArray(classData.schedule) ? classData.schedule : [];
  const classDisplaySnapshot = existingCycleData.classSnapshot && typeof existingCycleData.classSnapshot === 'object'
    ? existingCycleData.classSnapshot
    : {
        classId,
        className: str(classData.name || classData.classCode || classId),
        teacherId: str(classData.teacherId),
      };
  const tuitionSnapshot = existingCycleData.tuitionSnapshot && typeof existingCycleData.tuitionSnapshot === 'object'
    ? existingCycleData.tuitionSnapshot
    : { amount: amountDue, currency: 'VND' };
  const scheduleSnapshot = existingCycleData.scheduleSnapshot && typeof existingCycleData.scheduleSnapshot === 'object'
    ? existingCycleData.scheduleSnapshot
    : {
        slots: schedule,
        sessionsPerWeek: schedule.filter(Boolean).length,
        targetSessions: target,
        collectionThreshold: threshold,
      };
  const cycleDocument = cycleSnapshot.exists
    ? {
        ...existingCycleData,
        classId,
        classSnapshot: classDisplaySnapshot,
        tuitionSnapshot,
        scheduleSnapshot,
        snapshotVersion: str(existingCycleData.snapshotVersion) || TUITION_CYCLE_SNAPSHOT_VERSION,
        snapshotProvenance: str(existingCycleData.snapshotProvenance) || 'legacy-cycle-hydrated-at-payment',
        snapshotCapturedAt: existingCycleData.snapshotCapturedAt || now,
      }
    : {
        schemaVersion: 2,
        version: 1,
        studentId,
        ordinal,
        classId,
        target,
        collectionThreshold: threshold,
        startAttendanceIndex,
        endAttendanceIndex,
        progress,
        amountDue,
        status: statusBeforePayment,
        snapshotVersion: TUITION_CYCLE_SNAPSHOT_VERSION,
        snapshotProvenance: 'exact-cycle-snapshot',
        classSnapshot: classDisplaySnapshot,
        tuitionSnapshot,
        scheduleSnapshot,
        openedAt: now,
        snapshotCapturedAt: now,
        calculationVersion: 'tuition-fixed-cycle-v2',
        createdAt: now,
        createdBy: actor.uid,
        updatedAt: now,
        updatedBy: actor.uid,
      };

  return {
    cycleId,
    ordinal,
    cycleRef,
    cycleSnapshot,
    cycleDocument,
    accountRef,
    accountSnapshot,
    amountDue,
    statusBeforePayment,
    existingCycles,
    attendanceOrdinal,
  };
}
