import { Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

import type { Actor } from '../shared/contracts';
import { runIdempotentCommand } from '../shared/idempotency';
import { businessDay as businessDate, numericInput, vnd as money } from '../shared/writeValidation';
import { parseWriteCommand } from '../shared/mutations';
import { requireCapability } from '../shared/permissions';
import { collectionDecisionAmount } from './periodCollectionDecision';
import { tuitionStatus } from './tuitionPeriodState';

type Row = Record<string, unknown>;
const row = (value: unknown): Row => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
const str = (value: unknown) => String(value ?? '').normalize('NFC').trim();
const safeId = (value: unknown, label: string) => {
  const result = str(value).toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{0,127}$/.test(result)) throw new HttpsError('invalid-argument', `${label} không hợp lệ.`);
  return result;
};
const todayInBusinessTimezone = () => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const part = (type: string) => parts.find(item => item.type === type)?.value || '';
  return `${part('year')}-${part('month')}-${part('day')}`;
};

export function tuitionPeriodBusinessMonth(periodEndExclusive: string): { tuitionMonth: number; tuitionYear: number } {
  const end = businessDate(periodEndExclusive);
  const lastServiceDate = new Date(`${end}T00:00:00Z`);
  lastServiceDate.setUTCDate(lastServiceDate.getUTCDate() - 1);
  return { tuitionMonth: lastServiceDate.getUTCMonth() + 1, tuitionYear: lastServiceDate.getUTCFullYear() };
}

export function anchoredDate(anchorDate: string, anchorDay: number, monthOffset: number): string {
  const [year, month] = anchorDate.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + monthOffset, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  const day = Math.min(anchorDay, last);
  return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function isAgreementPeriodBoundary(anchorDate: string, anchorDay: number, candidate: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(anchorDate) || !/^\d{4}-\d{2}-\d{2}$/.test(candidate)) return false;
  const offset = (Number(candidate.slice(0, 4)) - Number(anchorDate.slice(0, 4))) * 12
    + Number(candidate.slice(5, 7)) - Number(anchorDate.slice(5, 7));
  return offset >= 0 && anchoredDate(anchorDate, anchorDay, offset) === candidate;
}

export function getPeriodBounds(anchorDate: string, anchorDay: number, periodStart: string) {
  const startYear = Number(anchorDate.slice(0, 4));
  const startMonth = Number(anchorDate.slice(5, 7));
  const targetYear = Number(periodStart.slice(0, 4));
  const targetMonth = Number(periodStart.slice(5, 7));
  const offset = (targetYear - startYear) * 12 + targetMonth - startMonth;
  if (offset < 0 || anchoredDate(anchorDate, anchorDay, offset) !== periodStart) throw new HttpsError('invalid-argument', 'Ngày bắt đầu kỳ không khớp ngày neo của thỏa thuận.');
  return { periodStart, periodEndExclusive: anchoredDate(anchorDate, anchorDay, offset + 1) };
}

function versioned(transaction: Transaction, ref: FirebaseFirestore.DocumentReference, expected?: number) {
  return transaction.get(ref).then(snap => {
    const current = snap.exists ? Number(snap.get('version') || 0) : 0;
    if (expected != null && current !== expected) throw new HttpsError('aborted', 'Dữ liệu đã thay đổi, hãy tải lại.');
    return { snap, current, next: current + 1 };
  });
}

async function checkPeriodOverlap(db: Firestore, tx: Transaction, studentId: string, start: string, end: string) {
  const existing = await tx.get(db.collection(`tuitionAccounts/${studentId}/periods`));
  if (existing.docs.some(p => businessDate(p.get('periodStart')) < end && businessDate(p.get('periodEndExclusive')) > start)) {
    throw new HttpsError('failed-precondition', 'Khoảng học phí trùng với một kỳ đã có. Hãy đối chiếu trước khi tạo.');
  }
}

export async function executeMonthlyTuitionWrite(db: Firestore, actor: Actor, raw: unknown) {
  const input = row(raw);
  const action = str(input.action);
  if (!['saveTuitionAgreement', 'ensureTuitionPeriod', 'adjustTuitionPeriod', 'setTuitionPeriodCollection'].includes(action)) throw new HttpsError('invalid-argument', 'Thao tác học phí theo kỳ không hợp lệ.');
  requireCapability(actor, ['adjustTuitionPeriod', 'setTuitionPeriodCollection'].includes(action) ? 'finance.adjust' : 'finance.create');
  const command = parseWriteCommand<Row>(input.command);
  const payload = command.payload;

  return runIdempotentCommand<Record<string, unknown>>({
    db, actor, requestId: command.requestId, action: `finance.${action}`, payload: action === 'setTuitionPeriodCollection' ? { payload, expectedVersion: command.expectedVersion, reason: command.reason } : payload,
    entityType: action === 'saveTuitionAgreement' ? 'tuitionAgreement' : 'tuitionPeriod',
    execute: async transaction => {
      const now = Timestamp.now();
      if (action === 'saveTuitionAgreement') {
        const studentId = safeId(payload.studentId, 'Mã học sinh');
        const agreementId = safeId(payload.id || `AGR-${studentId}-${Date.now().toString(36)}`, 'Mã thỏa thuận');
        const amount = money(payload.amount);
        const label = str(payload.label) || 'Theo thỏa thuận';
        const effectiveFrom = businessDate(payload.effectiveFrom);
        let anchorDay = numericInput(payload.anchorDay ?? effectiveFrom.slice(-2), 'Ngày neo');
        if (!Number.isInteger(anchorDay) || anchorDay < 1 || anchorDay > 31) throw new HttpsError('invalid-argument', 'Ngày neo phải từ 1 đến 31.');
        const studentRef = db.doc(`students/${studentId}`);
        const agreementRef = db.doc(`tuitionAgreements/${agreementId}`);
        const student = await transaction.get(studentRef);
        if (!student.exists) throw new HttpsError('not-found', 'Không tìm thấy học sinh.');
        if (str(student.get('status')) !== 'active') throw new HttpsError('failed-precondition', 'Chỉ tạo thỏa thuận cho học sinh đang hoạt động.');
        const studentStartDate = str(student.get('startDate'));
        if (studentStartDate && effectiveFrom < businessDate(studentStartDate)) throw new HttpsError('failed-precondition', 'Ngày bắt đầu thỏa thuận không được trước ngày học sinh bắt đầu học.');
        const existingSnap = await transaction.get(agreementRef);
        if (existingSnap.exists) throw new HttpsError('already-exists', 'Mã thỏa thuận đã tồn tại.');
        const current = await transaction.get(db.collection('tuitionAgreements').where('studentId', '==', studentId).where('status', '==', 'active'));
        const active = current.docs.filter(doc => !doc.get('effectiveUntil') || str(doc.get('effectiveUntil')) > effectiveFrom);
        if (active.length > 1) throw new HttpsError('failed-precondition', 'Học sinh đang có nhiều thỏa thuận học phí hiệu lực; cần đối soát trước khi đổi mức.');
        if (active.length === 1) {
          const previous = active[0].data();
          const previousStart = businessDate(previous.effectiveFrom);
          const previousAnchorDay = Number(previous.anchorDay || Number(previousStart.slice(-2)));
          if (effectiveFrom <= previousStart || !isAgreementPeriodBoundary(previousStart, previousAnchorDay, effectiveFrom)) {
            throw new HttpsError('failed-precondition', 'Mức mới chỉ bắt đầu tại ranh giới kỳ kế tiếp. Muốn đổi giữa kỳ, hãy điều chỉnh kỳ hiện tại và ghi lý do.');
          }
          anchorDay = previousAnchorDay;
        }
        const firstStart = effectiveFrom;
        const firstEnd = anchoredDate(effectiveFrom, anchorDay, 1);
        const periodId = `period-${firstStart}`;
        const periodRef = db.doc(`tuitionAccounts/${studentId}/periods/${periodId}`);
        const existingPeriod = await transaction.get(periodRef);
        if (existingPeriod.exists) throw new HttpsError('already-exists', 'Kỳ học phí đã tồn tại cho ngày bắt đầu này.');
        await checkPeriodOverlap(db, transaction, studentId, firstStart, firstEnd);
        const classId = str(student.get('currentClassId') || student.get('classId'));
        const classRef = classId ? db.doc(`classes/${classId}`) : null;
        const classSnap = classRef ? await transaction.get(classRef) : null;
        const studentEndDate = student.get('endDate') ? businessDate(student.get('endDate')) : '';
        if (studentEndDate && studentEndDate <= firstStart) throw new HttpsError('failed-precondition', 'Ngày bắt đầu thỏa thuận nằm sau ngày nghỉ học.');
        const reviewRequired = Boolean(studentEndDate && studentEndDate < firstEnd);
        const businessMonth = tuitionPeriodBusinessMonth(firstEnd);
        const agreement = {
          schemaVersion: 1, version: 1, studentId, enrollmentId: str(payload.enrollmentId), amount,
          label, effectiveFrom, effectiveUntil: null, anchorDay, status: 'active', cadence: 'monthly',
          createdAt: now, createdBy: actor.uid, updatedAt: now, updatedBy: actor.uid,
        };
        for (const doc of active) {
          transaction.update(doc.ref, {
            status: 'closed', effectiveUntil: effectiveFrom,
            version: Number(doc.get('version') || 0) + 1, updatedAt: now, updatedBy: actor.uid,
          });
        }
        transaction.create(agreementRef, agreement);
        const period = {
          schemaVersion: 1, version: 1, studentId, agreementId,
          periodStart: firstStart, periodEndExclusive: firstEnd, dueDate: firstEnd,
          ...businessMonth,
          originalAmountDue: amount, adjustmentTotal: 0, amountDue: amount,
          amountPaid: 0, refundedAmount: 0, balance: amount,
          status: tuitionStatus({ periodStart: firstStart, periodEndExclusive: firstEnd }, todayInBusinessTimezone(), amount, 0, reviewRequired),
          classId, className: str(classSnap?.get('name') || classSnap?.get('classCode') || classId),
          agreementSnapshot: { id: agreementId, amount, label, anchorDay },
          classSnapshot: { classId, className: str(classSnap?.get('name') || classSnap?.get('classCode') || classId) },
          reviewRequired, reviewReason: reviewRequired ? 'enrollment_ended_inside_period' : '', createdAt: now, createdBy: actor.uid, updatedAt: now, updatedBy: actor.uid,
        };
        transaction.create(periodRef, period);
        return { entityId: agreementId, result: { id: agreementId, periodId, version: 1 }, audit: { changedFields: Object.keys(agreement), previousVersion: 0, nextVersion: 1, reason: command.reason, after: agreement } };
      }

      const studentId = safeId(payload.studentId, 'Mã học sinh');
      const periodStart = businessDate(payload.periodStart);
      const periodId = `period-${periodStart}`;
      const periodRef = db.doc(`tuitionAccounts/${studentId}/periods/${periodId}`);
      // The create form holds the agreement version, not a version for the missing period.
      const periodState = await versioned(transaction, periodRef, action === 'ensureTuitionPeriod' ? undefined : command.expectedVersion);
      if (action === 'ensureTuitionPeriod') {
        if (periodState.snap.exists) return { entityId: periodId, result: { id: periodId, exists: true, version: periodState.current } };
        // RATE documents include a lower-case hash. Firestore keys are case-sensitive.
        const agreementId = str(payload.agreementId);
        safeId(agreementId, 'Mã thỏa thuận');
        const agreementRef = db.doc(`tuitionAgreements/${agreementId}`);
        const { snap: agreementSnap } = await versioned(transaction, agreementRef, command.expectedVersion);
        if (!agreementSnap.exists || agreementSnap.get('studentId') !== studentId) throw new HttpsError('not-found', 'Không tìm thấy thỏa thuận học phí.');
        const agreement = agreementSnap.data() || {};
        const effectiveFrom = businessDate(agreement.effectiveFrom);
        const bounds = getPeriodBounds(effectiveFrom, Number(agreement.anchorDay), periodStart);
        if (agreement.status !== 'active' || periodStart < effectiveFrom || (agreement.effectiveUntil && businessDate(agreement.effectiveUntil) < bounds.periodEndExclusive)) throw new HttpsError('failed-precondition', 'Thỏa thuận không còn hiệu lực cho kỳ này.');
        const student = await transaction.get(db.doc(`students/${studentId}`));
        if (!student.exists) throw new HttpsError('not-found', 'Không tìm thấy học sinh.');
        const studentStartDate = str(student.get('startDate'));
        if (studentStartDate && bounds.periodStart < businessDate(studentStartDate)) throw new HttpsError('failed-precondition', 'Không tạo kỳ bắt đầu trước ngày học sinh bắt đầu học.');
        const studentEndDate = student.get('endDate') ? businessDate(student.get('endDate')) : '';
        if (studentEndDate && studentEndDate <= periodStart) throw new HttpsError('failed-precondition', 'Không tạo kỳ bắt đầu từ hoặc sau ngày học sinh nghỉ.');
        await checkPeriodOverlap(db, transaction, studentId, bounds.periodStart, bounds.periodEndExclusive);
        const reviewRequired = Boolean(studentEndDate && studentEndDate < bounds.periodEndExclusive);
        const businessMonth = tuitionPeriodBusinessMonth(bounds.periodEndExclusive);
        const classId = str(student.get('currentClassId') || student.get('classId'));
        const classSnap = classId ? await transaction.get(db.doc(`classes/${classId}`)) : null;
        const amount = money(agreement.amount);
        const period = {
          schemaVersion: 1, version: 1, studentId, agreementId,
          ...bounds, dueDate: bounds.periodEndExclusive,
          ...businessMonth,
          originalAmountDue: amount, adjustmentTotal: 0, amountDue: amount,
          amountPaid: 0, refundedAmount: 0, balance: amount, status: tuitionStatus(bounds, todayInBusinessTimezone(), amount, 0, reviewRequired),
          classId, className: str(classSnap?.get('name') || classSnap?.get('classCode') || classId),
          agreementSnapshot: { id: agreementId, amount, label: str(agreement.label), anchorDay: Number(agreement.anchorDay) },
          classSnapshot: { classId, className: str(classSnap?.get('name') || classSnap?.get('classCode') || classId) },
          reviewRequired, reviewReason: reviewRequired ? 'enrollment_ended_inside_period' : '', createdAt: now, createdBy: actor.uid, updatedAt: now, updatedBy: actor.uid,
        };
        transaction.create(periodRef, period);
        return { entityId: periodId, result: { id: periodId, version: 1 }, audit: { changedFields: Object.keys(period), previousVersion: 0, nextVersion: 1, after: period } };
      }

      if (!periodState.snap.exists) throw new HttpsError('not-found', 'Không tìm thấy kỳ học phí.');
      if (!command.reason) throw new HttpsError('invalid-argument', 'Thay đổi khoản phải thu cần ghi lý do.');
      const before = periodState.snap.data() || {};
      if (before.status === 'cancelled') throw new HttpsError('failed-precondition', 'Kỳ đã hủy không thể thay đổi khoản thu.');
      let nextAmount = money(payload.amountDue, true);
      const decision = action === 'setTuitionPeriodCollection' ? str(payload.collectionDecision) : '';
      if (action === 'setTuitionPeriodCollection' && !decision) throw new HttpsError('invalid-argument', 'Cần chọn Không thu hoặc Khôi phục thu.');
      if (decision) {
        if (command.expectedVersion == null) throw new HttpsError('invalid-argument', 'Cần phiên bản kỳ từ lúc mở xác nhận.');
        const receipts = await transaction.get(db.collection('payments').where('studentId', '==', studentId).where('tuitionPeriodId', '==', periodId));
        if (receipts.docs.some(item => (str(item.get('status')) || 'confirmed') === 'confirmed' && Number(item.get('amount') || 0) > 0)) throw new HttpsError('failed-precondition', 'Kỳ có phiếu thu đã ghi nhận; cần đối chiếu chứng từ trước.');
        let previousAmount: number | undefined;
        if (decision === 'restore') {
          const history = await transaction.get(periodRef.collection('adjustments'));
          const latest = history.docs.filter(item => item.get('status') === 'confirmed').sort((a, b) => Number(b.get('version')) - Number(a.get('version')))[0];
          if (latest && Number(latest.get('amountDue')) === 0 && Number(latest.get('version')) === Number(before.version)) previousAmount = Number(latest.get('previousAmountDue'));
        }
        nextAmount = collectionDecisionAmount(decision, before, previousAmount);
      }
      const effectiveDate = businessDate(payload.effectiveDate || todayInBusinessTimezone());
      if (effectiveDate > todayInBusinessTimezone()) throw new HttpsError('failed-precondition', 'Ngày hiệu lực không được ở tương lai.');
      const paid = Number(before.amountPaid || 0);
      if (nextAmount === 0 && paid > Number(before.refundedAmount || 0)) throw new HttpsError('failed-precondition', 'Hoàn tiền các khoản đã thu trước khi miễn kỳ học phí.');
      const status = tuitionStatus(before, todayInBusinessTimezone(), nextAmount, paid - Number(before.refundedAmount || 0), false);
      const originalAmountDue = Number(before.originalAmountDue ?? before.amountDue ?? nextAmount);
      const adjustmentTotal = nextAmount - originalAmountDue;
      const after = { ...before, originalAmountDue, adjustmentTotal, amountDue: nextAmount, balance: Math.max(0, nextAmount - paid + Number(before.refundedAmount || 0)), status, reviewRequired: false, reviewReason: '', adjustmentReason: command.reason, version: periodState.next, updatedAt: now, updatedBy: actor.uid };
      const adjustmentRef = periodRef.collection('adjustments').doc(`adjustment-${String(periodState.next).padStart(6, '0')}`);
      transaction.update(periodRef, after);
      transaction.create(adjustmentRef, { schemaVersion: 1, amountDelta: nextAmount - Number(before.amountDue || 0), previousAmountDue: Number(before.amountDue || 0), amountDue: nextAmount, effectiveDate, reason: command.reason, status: 'confirmed', createdAt: now, createdBy: actor.uid, version: periodState.next });
      return { entityId: periodId, result: { id: periodId, version: periodState.next, amountDue: nextAmount }, audit: { changedFields: ['amountDue', 'adjustmentReason', 'adjustments'], previousVersion: periodState.current, nextVersion: periodState.next, reason: command.reason, before, after } };
    },
  });
}
