import { Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

import type { Actor } from '../shared/contracts';
import { runIdempotentCommand } from '../shared/idempotency';
import { parseWriteCommand } from '../shared/mutations';
import { hasCapability, requireCapability } from '../shared/permissions';
import { resolvePaymentCycle, tuitionCycleIdFromOrdinal, tuitionCycleOrdinal } from './tuitionCycles';

export const FINANCE_WRITE_CONTRACT = 'finance-write-v1' as const;
type Row = Record<string, unknown>;
type FinanceAction = 'savePayment' | 'voidPayment' | 'saveExpense' | 'voidExpense' | 'saveAdjustment' | 'reverseAdjustment' | 'reconcileFinance';

const row = (value: unknown): Row => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
const str = (value: unknown) => String(value ?? '').normalize('NFC').trim();
const id = (value: unknown, label: string) => {
  const result = str(value).toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{0,127}$/.test(result)) throw new HttpsError('invalid-argument', `${label} không hợp lệ.`);
  return result;
};
const amount = (value: unknown) => {
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result <= 0) throw new HttpsError('invalid-argument', 'Số tiền phải là số nguyên dương.');
  return result;
};
const date = (value: unknown) => {
  const raw = str(value);
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  const iso = dmy ? `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}` : /^(\d{4}-\d{2}-\d{2})/.exec(raw)?.[1] || '';
  if (!iso || new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) !== iso) throw new HttpsError('invalid-argument', 'Ngày nghiệp vụ không hợp lệ.');
  return iso;
};
const instantMillis = (value: unknown) => value instanceof Timestamp
  ? value.toMillis()
  : Date.parse(str(value)) || 0;
const paymentMethod = (value: unknown) => {
  const normalized = str(value).toLocaleLowerCase('vi');
  if (['bank', 'chuyển khoản', 'chuyen khoan'].includes(normalized)) return 'bank';
  if (['cash', 'tiền mặt', 'tien mat'].includes(normalized)) return 'cash';
  throw new HttpsError('invalid-argument', 'Phương thức thanh toán không hợp lệ.');
};

async function versioned(transaction: Transaction, ref: FirebaseFirestore.DocumentReference, expected?: number) {
  const snap = await transaction.get(ref);
  const current = snap.exists ? Number(snap.get('version') || 0) : 0;
  if (expected != null && current !== expected) throw new HttpsError('aborted', 'Dữ liệu đã thay đổi, hãy tải lại.');
  return { snap, current, next: current + 1 };
}

const canVoidDraft = (actor: Actor, createdBy: unknown) => actor.uid === str(createdBy) || hasCapability(actor, 'finance.void');

const cycleOutstanding = (data: Row) => {
  const due = Number(data.adjustedAmountDue ?? data.amountDue ?? 0);
  const applied = Number(data.netAppliedAmount ?? data.actualPaidAmount ?? 0);
  return Math.max(0, due - applied);
};

const accountFromCycles = (cycles: Array<{ id: string; data: Row }>) => {
  const collectible = cycles
    .filter(item => item.data.status === 'due' || item.data.status === 'overdue')
    .sort((a, b) => (tuitionCycleOrdinal(a.id) || 0) - (tuitionCycleOrdinal(b.id) || 0));
  const paidOrdinals = new Set(cycles
    .filter(item => item.data.status === 'paid')
    .map(item => tuitionCycleOrdinal(item.id))
    .filter((value): value is number => value != null));
  const hasOverdue = collectible.some(item => item.data.status === 'overdue');
  return {
    outstandingAmount: collectible.reduce((sum, item) => sum + cycleOutstanding(item.data), 0),
    collectibleCycleCount: collectible.length,
    paidCycleCount: paidOrdinals.size,
    oldestUnpaidCycleId: collectible[0]?.id || null,
    status: hasOverdue ? 'overdue' : collectible.length ? 'due' : paidOrdinals.size ? 'paid' : 'not_due',
  };
};

const activeAdjustmentChain = (items: Array<{ id: string; data: Row }>) => {
  const ordered = items
    .filter(item => item.data.status === 'confirmed')
    .sort((a, b) => instantMillis(a.data.createdAt) - instantMillis(b.data.createdAt) || a.id.localeCompare(b.id));
  const reversedIds = new Set(ordered
    .filter(item => item.data.type === 'reversal')
    .map(item => str(item.data.reversesAdjustmentId))
    .filter(Boolean));
  return ordered.filter(item => item.data.type !== 'reversal' && !reversedIds.has(item.id));
};

export async function executeFinanceWrite(db: Firestore, actor: Actor, raw: unknown) {
  const input = row(raw);
  const action = str(input.action) as FinanceAction;
  if (!['savePayment', 'voidPayment', 'saveExpense', 'voidExpense', 'saveAdjustment', 'reverseAdjustment', 'reconcileFinance'].includes(action)) {
    throw new HttpsError('invalid-argument', 'Thao tác tài chính không hợp lệ.');
  }
  const command = parseWriteCommand<Row>(input.command);
  const payload = command.payload;

  return runIdempotentCommand<Record<string, unknown>>({
    db,
    actor,
    requestId: command.requestId,
    action: `finance.${action}`,
    payload,
    entityType: action === 'saveAdjustment' || action === 'reverseAdjustment' ? 'financeAdjustment' : action === 'reconcileFinance' ? 'financeReconciliation' : action.toLowerCase().includes('payment') ? 'payment' : 'expense',
    execute: async transaction => {
      const now = Timestamp.now();

      if (action === 'savePayment') {
        requireCapability(actor, 'finance.create');
        const paymentId = id(payload.id || payload.receiptNumber, 'Mã phiếu thu');
        const studentId = id(payload.studentId, 'Mã học sinh');
        const ref = db.doc(`payments/${paymentId}`);
        const state = await versioned(transaction, ref, command.expectedVersion);
        const previousStatus = str(state.snap.get('status'));
        if (previousStatus === 'voided') throw new HttpsError('failed-precondition', 'Phiếu thu đã hủy không thể sửa.');
        if (previousStatus === 'confirmed') throw new HttpsError('failed-precondition', 'Phiếu thu đã xác nhận là bất biến; không thể sửa trực tiếp.');

        const cycle = await resolvePaymentCycle(transaction, db, actor, studentId, payload.tuitionCycleId, now);
        const cyclePaymentId = str(cycle.cycleSnapshot.get('paymentId'));
        const draftPaymentId = str(cycle.cycleSnapshot.get('draftPaymentId'));
        if (cyclePaymentId && cyclePaymentId !== paymentId) throw new HttpsError('already-exists', 'Chu kỳ học phí đã có phiếu thu khác.');
        if (draftPaymentId && draftPaymentId !== paymentId) throw new HttpsError('already-exists', 'Chu kỳ học phí đang có một phiếu nháp khác.');

        const paidDate = date(payload.paidDate || payload.date);
        const tuitionMonth = Number(payload.tuitionMonth || payload.thangHP);
        const tuitionYear = Number(payload.tuitionYear || payload.namHP);
        if (!Number.isInteger(tuitionMonth) || tuitionMonth < 1 || tuitionMonth > 12 || !Number.isInteger(tuitionYear) || tuitionYear < 2000 || tuitionYear > 2200) {
          throw new HttpsError('invalid-argument', 'Tháng/năm học phí không hợp lệ.');
        }
        const paidAmount = amount(payload.amount);
        if (paidAmount !== cycle.amountDue) throw new HttpsError('failed-precondition', 'Phiếu thu phải bằng đúng số tiền của chu kỳ học phí.');
        const cycleClassId = str(cycle.cycleDocument.classId);
        const requestedClassId = str(payload.classId);
        if (requestedClassId && requestedClassId !== cycleClassId) throw new HttpsError('failed-precondition', 'Lớp trên phiếu không khớp snapshot của chu kỳ.');
        const classSnapshot = await transaction.get(db.doc(`classes/${cycleClassId}`));
        const studentSnapshot = await transaction.get(db.doc(`students/${studentId}`));
        const teacherId = str(payload.teacherId) || str(classSnapshot.get('teacherId'));
        const confirmed = hasCapability(actor, 'finance.confirm');
        const status = confirmed ? 'confirmed' : 'draft';
        const doc = {
          schemaVersion: 2,
          version: state.next,
          receiptNumber: str(payload.receiptNumber) || paymentId,
          studentId,
          classId: cycleClassId,
          teacherId,
          tuitionCycleId: cycle.cycleId,
          tuitionCycleOrdinal: cycle.ordinal,
          paidDate,
          paidAt: confirmed ? now : null,
          tuitionMonth,
          tuitionYear,
          amount: paidAmount,
          method: paymentMethod(payload.method),
          payerName: str(payload.payerName),
          collectorName: str(payload.collectorName),
          description: str(payload.description),
          status,
          note: str(payload.note),
          templateVersion: 'finance-document-v1',
          documentSnapshot: {
            documentType: 'receipt',
            documentNumber: str(payload.receiptNumber) || paymentId,
            documentDate: paidDate,
            studentId,
            studentName: str(studentSnapshot.get('name')) || studentId,
            classId: cycleClassId,
            className: str(cycle.cycleDocument.classSnapshot && row(cycle.cycleDocument.classSnapshot).className) || str(classSnapshot.get('name')) || cycleClassId,
            tuitionCycleId: cycle.cycleId,
            tuitionMonth,
            tuitionYear,
            amount: paidAmount,
            method: paymentMethod(payload.method),
            payerName: str(payload.payerName),
            collectorName: str(payload.collectorName),
            description: str(payload.description),
            status,
          },
          createdAt: state.snap.exists ? state.snap.get('createdAt') : now,
          createdBy: state.snap.exists ? state.snap.get('createdBy') : actor.uid,
          updatedAt: now,
          updatedBy: actor.uid,
          ...(confirmed ? { confirmedAt: now, confirmedBy: actor.uid } : {}),
        };
        transaction.set(ref, doc);

        const cycleVersion = Number(cycle.cycleSnapshot.get('version') || 0) + 1;
        if (!confirmed) {
          const cycleDraft = { ...cycle.cycleDocument, draftPaymentId: paymentId, version: cycleVersion, updatedAt: now, updatedBy: actor.uid };
          if (cycle.cycleSnapshot.exists) transaction.update(cycle.cycleRef, cycleDraft);
          else transaction.create(cycle.cycleRef, cycleDraft);
        } else {
          const paidCycle = {
            ...cycle.cycleDocument,
            status: 'paid',
            statusBeforePayment: cycle.statusBeforePayment,
            paymentId,
            draftPaymentId: null,
            actualPaidAmount: paidAmount,
            paidAt: now,
            version: cycleVersion,
            updatedAt: now,
            updatedBy: actor.uid,
          };
          if (cycle.cycleSnapshot.exists) transaction.update(cycle.cycleRef, paidCycle);
          else transaction.create(cycle.cycleRef, paidCycle);

          const remainingCollectible = cycle.existingCycles
            .filter(item => item.id !== cycle.cycleId)
            .filter(item => item.data.status === 'due' || item.data.status === 'overdue');
          const outstandingAmount = remainingCollectible.reduce((sum, item) => sum + Number(item.data.amountDue || 0), 0);
          const paidOrdinals = new Set(cycle.existingCycles
            .filter(item => item.data.status === 'paid' || item.data.paymentId)
            .map(item => tuitionCycleOrdinal(item.id))
            .filter((value): value is number => value != null));
          paidOrdinals.add(cycle.ordinal);
          const hasOverdue = remainingCollectible.some(item => item.data.status === 'overdue');
          const hasDue = remainingCollectible.some(item => item.data.status === 'due');
          const accountVersion = Number(cycle.accountSnapshot.get('version') || 0) + 1;
          transaction.set(cycle.accountRef, {
            schemaVersion: 2,
            version: accountVersion,
            studentId,
            currentCycleId: tuitionCycleIdFromOrdinal(cycle.attendanceOrdinal),
            currentCycleOrdinal: cycle.attendanceOrdinal,
            paidCycleCount: paidOrdinals.size,
            collectibleCycleCount: remainingCollectible.length,
            outstandingAmount,
            oldestUnpaidCycleId: remainingCollectible[0]?.id || null,
            status: hasOverdue ? 'overdue' : hasDue ? 'due' : 'paid',
            lastPaymentAt: now,
            updatedAt: now,
            updatedBy: actor.uid,
            ...(cycle.accountSnapshot.exists ? {} : { createdAt: now, createdBy: actor.uid }),
          }, { merge: true });
        }

        return {
          entityId: paymentId,
          result: { id: paymentId, version: state.next, status, tuitionCycleId: cycle.cycleId },
          audit: { changedFields: Object.keys(doc), previousVersion: state.current, nextVersion: state.next, before: state.snap.data(), after: doc },
        };
      }

      if (action === 'voidPayment') {
        if (!command.reason) throw new HttpsError('invalid-argument', 'Hủy phiếu thu phải có lý do.');
        const paymentId = id(payload.id, 'Mã phiếu thu');
        const ref = db.doc(`payments/${paymentId}`);
        const state = await versioned(transaction, ref, command.expectedVersion);
        if (!state.snap.exists) throw new HttpsError('not-found', 'Không tìm thấy phiếu thu.');
        const paymentStatus = str(state.snap.get('status')) || 'confirmed';
        if (paymentStatus === 'voided') throw new HttpsError('failed-precondition', 'Phiếu thu đã hủy.');
        if (paymentStatus === 'confirmed') requireCapability(actor, 'finance.void');
        else if (!canVoidDraft(actor, state.snap.get('createdBy'))) throw new HttpsError('permission-denied', 'Chỉ người tạo hoặc người có quyền hủy mới được hủy phiếu nháp.');

        const studentId = str(state.snap.get('studentId'));
        const originalCycleId = str(state.snap.get('tuitionCycleId'));
        const adjustmentQuery = await transaction.get(db.collection('financeAdjustments').where('paymentId', '==', paymentId));
        if (adjustmentQuery.docs.some(item => item.get('status') === 'confirmed')) {
          throw new HttpsError('failed-precondition', 'Phiếu thu đã có chuỗi điều chỉnh; phải đối soát và đảo điều chỉnh trước khi void.');
        }
        const latestTransfer = adjustmentQuery.docs
          .filter(item => item.get('status') === 'confirmed' && item.get('type') === 'cycle_transfer')
          .sort((a, b) => instantMillis(a.get('createdAt')) - instantMillis(b.get('createdAt')) || a.id.localeCompare(b.id))
          .at(-1);
        const cycleId = str(latestTransfer?.get('targetCycleId') || originalCycleId);
        const cycleRef = cycleId ? db.doc(`tuitionAccounts/${studentId}/cycles/${cycleId}`) : null;
        const cycleSnapshot = cycleRef ? await transaction.get(cycleRef) : null;
        const accountRef = db.doc(`tuitionAccounts/${studentId}`);
        const accountSnapshot = cycleRef ? await transaction.get(accountRef) : null;
        transaction.update(ref, { status: 'voided', voidReason: command.reason, voidedAt: now, voidedBy: actor.uid, version: state.next, updatedAt: now, updatedBy: actor.uid });

        if (cycleRef && cycleSnapshot?.exists) {
          if (paymentStatus === 'draft' && cycleSnapshot.get('draftPaymentId') === paymentId) {
            transaction.update(cycleRef, { draftPaymentId: null, version: Number(cycleSnapshot.get('version') || 0) + 1, updatedAt: now, updatedBy: actor.uid });
          }
          if (paymentStatus === 'confirmed' && cycleSnapshot.get('paymentId') === paymentId) {
            const restoredStatus = str(cycleSnapshot.get('statusBeforePayment')) || 'not_due';
            const collectible = restoredStatus === 'due' || restoredStatus === 'overdue';
            const due = collectible ? Number(cycleSnapshot.get('amountDue') || 0) : 0;
            transaction.update(cycleRef, {
              status: restoredStatus,
              paymentId: null,
              actualPaidAmount: 0,
              paidAt: null,
              version: Number(cycleSnapshot.get('version') || 0) + 1,
              updatedAt: now,
              updatedBy: actor.uid,
            });
            if (accountSnapshot?.exists) {
              transaction.update(accountRef, {
                outstandingAmount: Number(accountSnapshot.get('outstandingAmount') || 0) + due,
                collectibleCycleCount: Number(accountSnapshot.get('collectibleCycleCount') || 0) + (collectible ? 1 : 0),
                paidCycleCount: Math.max(0, Number(accountSnapshot.get('paidCycleCount') || 0) - 1),
                status: collectible ? restoredStatus : 'not_due',
                version: Number(accountSnapshot.get('version') || 0) + 1,
                updatedAt: now,
                updatedBy: actor.uid,
              });
            }
          }
        }
        return {
          entityId: paymentId,
          result: { id: paymentId, version: state.next, status: 'voided' },
          audit: { changedFields: ['status', 'voidReason'], previousVersion: state.current, nextVersion: state.next, reason: command.reason },
        };
      }

      if (action === 'saveAdjustment') {
        const adjustmentType = str(payload.type);
        if (adjustmentType === 'cycle_transfer') requireCapability(actor, 'finance.transfer');
        else if (adjustmentType === 'fee_adjustment') requireCapability(actor, 'finance.adjust');
        else if (adjustmentType === 'refund') requireCapability(actor, 'finance.refund');
        else throw new HttpsError('invalid-argument', 'Loại điều chỉnh tài chính không hợp lệ.');
        if (!command.reason) throw new HttpsError('invalid-argument', 'Điều chỉnh tài chính phải có lý do.');

        const adjustmentId = id(payload.id, 'Mã điều chỉnh');
        const paymentId = id(payload.paymentId, 'Mã phiếu thu');
        const adjustmentRef = db.doc(`financeAdjustments/${adjustmentId}`);
        const paymentRef = db.doc(`payments/${paymentId}`);
        const [adjustmentSnapshot, paymentSnapshot] = await transaction.getAll(adjustmentRef, paymentRef);
        if (adjustmentSnapshot.exists) throw new HttpsError('already-exists', 'Mã điều chỉnh đã tồn tại.');
        if (!paymentSnapshot.exists) throw new HttpsError('not-found', 'Không tìm thấy phiếu thu cần điều chỉnh.');
        if ((str(paymentSnapshot.get('status')) || 'confirmed') !== 'confirmed') {
          throw new HttpsError('failed-precondition', 'Chỉ được điều chỉnh phiếu thu đã xác nhận.');
        }

        const studentId = str(paymentSnapshot.get('studentId'));
        const originalCycleId = str(paymentSnapshot.get('tuitionCycleId'));
        if (!studentId || !tuitionCycleOrdinal(originalCycleId)) {
          throw new HttpsError('failed-precondition', 'Phiếu thu legacy chưa có cycle chính xác; cần đối soát trước khi điều chỉnh.');
        }
        const priorAdjustments = await transaction.get(db.collection('financeAdjustments').where('paymentId', '==', paymentId));
        const confirmedAdjustments = priorAdjustments.docs.map(item => ({ id: item.id, data: item.data() as Row }));
        const activeAdjustments = activeAdjustmentChain(confirmedAdjustments);
        const latestTransfer = activeAdjustments.filter(item => item.data.type === 'cycle_transfer').at(-1);
        const sourceCycleId = str(latestTransfer?.data.targetCycleId || originalCycleId);
        const sourceCycleRef = db.doc(`tuitionAccounts/${studentId}/cycles/${sourceCycleId}`);
        const accountRef = db.doc(`tuitionAccounts/${studentId}`);
        const [sourceCycleSnapshot, accountSnapshot, studentSnapshot, settingsSnapshot, cycleQuery] = await Promise.all([
          transaction.get(sourceCycleRef),
          transaction.get(accountRef),
          transaction.get(db.doc(`students/${studentId}`)),
          transaction.get(db.doc('settings/app')),
          transaction.get(db.collection(`tuitionAccounts/${studentId}/cycles`)),
        ]);
        if (!sourceCycleSnapshot.exists) throw new HttpsError('failed-precondition', 'Không tìm thấy cycle đang được phân bổ hiệu lực.');
        if (!studentSnapshot.exists) throw new HttpsError('not-found', 'Không tìm thấy học sinh của phiếu thu.');

        const sourceCycle = sourceCycleSnapshot.data() as Row;
        const paymentAmount = Number(paymentSnapshot.get('amount') || 0);
        const priorFeeTotal = activeAdjustments
          .filter(item => item.data.type === 'fee_adjustment')
          .reduce((sum, item) => sum + Number(item.data.signedAmount || 0), 0);
        const priorRefundTotal = activeAdjustments
          .filter(item => item.data.type === 'refund')
          .reduce((sum, item) => sum + Number(item.data.amount || 0), 0);
        const effectiveDate = date(payload.effectiveDate || payload.date);
        const existingCycles = cycleQuery.docs.map(item => ({ id: item.id, data: item.data() as Row }));
        let targetCycleId = '';
        let signedAmount = 0;
        let adjustmentAmount = 0;
        let sourceAfter: Row = { ...sourceCycle };
        let targetAfter: Row | null = null;

        if (adjustmentType === 'cycle_transfer') {
          if (priorFeeTotal !== 0 || priorRefundTotal !== 0) {
            throw new HttpsError('failed-precondition', 'Phải chuyển cycle trước khi tạo điều chỉnh phí hoặc hoàn tiền.');
          }
          const sourceOrdinal = tuitionCycleOrdinal(sourceCycleId);
          const sourceProgress = Number(sourceCycle.progress || 0);
          const statusBeforePayment = str(sourceCycle.statusBeforePayment || sourceCycle.status);
          if (!sourceOrdinal || sourceProgress > 0 || statusBeforePayment !== 'not_due') {
            throw new HttpsError('failed-precondition', 'Chỉ được chuyển khoản thu của cycle tương lai chưa bắt đầu.');
          }
          const targetClassId = id(payload.targetClassId, 'Mã lớp đích');
          if (str(studentSnapshot.get('currentClassId')) !== targetClassId) {
            throw new HttpsError('failed-precondition', 'Lớp đích phải là lớp hiện tại của học sinh.');
          }
          if (targetClassId === str(sourceCycle.classId)) {
            throw new HttpsError('failed-precondition', 'Lớp đích phải khác lớp snapshot của cycle nguồn.');
          }
          const targetClassSnapshot = await transaction.get(db.doc(`classes/${targetClassId}`));
          if (!targetClassSnapshot.exists) throw new HttpsError('not-found', 'Không tìm thấy lớp đích.');
          const targetClass = targetClassSnapshot.data() || {};
          const schedule = Array.isArray(targetClass.schedule) ? targetClass.schedule : [];
          const targetSessions = Number(targetClass.tuitionCycleTarget || (schedule.length >= 3 ? 12 : schedule.length >= 2 ? 8 : schedule.length === 1 ? 4 : 0));
          if (![4, 8, 12].includes(targetSessions)) throw new HttpsError('failed-precondition', 'Lớp đích chưa có lịch học hợp lệ.');
          const prefix = `${tuitionCycleIdFromOrdinal(sourceOrdinal)}-r`;
          const nextRevision = existingCycles.reduce((max, item) => {
            const match = new RegExp(`^${prefix}(\\d{3})$`, 'i').exec(item.id);
            return match ? Math.max(max, Number(match[1])) : max;
          }, 0) + 1;
          targetCycleId = `${prefix}${String(nextRevision).padStart(3, '0')}`;
          const targetCycleRef = db.doc(`tuitionAccounts/${studentId}/cycles/${targetCycleId}`);
          const targetCatalogAmount = Number(targetClass.defaultTuition || settingsSnapshot.get('defaultTuition') || sourceCycle.amountDue || paymentAmount);
          sourceAfter = {
            ...sourceCycle,
            status: 'transferred',
            paymentId: null,
            transferredToCycleId: targetCycleId,
            version: Number(sourceCycle.version || 0) + 1,
            updatedAt: now,
            updatedBy: actor.uid,
          };
          targetAfter = {
            schemaVersion: 2,
            version: 1,
            studentId,
            ordinal: sourceOrdinal,
            classId: targetClassId,
            target: targetSessions,
            collectionThreshold: Math.ceil(targetSessions / 2),
            startAttendanceIndex: (sourceOrdinal - 1) * targetSessions + 1,
            endAttendanceIndex: sourceOrdinal * targetSessions,
            progress: 0,
            amountDue: Number(sourceCycle.amountDue || paymentAmount),
            adjustedAmountDue: Number(sourceCycle.adjustedAmountDue || sourceCycle.amountDue || paymentAmount),
            status: 'paid',
            statusBeforePayment: 'not_due',
            paymentId,
            actualPaidAmount: paymentAmount,
            netAppliedAmount: paymentAmount - priorRefundTotal,
            transferredFromCycleId: sourceCycleId,
            snapshotVersion: 'tuition-cycle-snapshot-v1',
            snapshotProvenance: 'exact-cycle-transfer-snapshot',
            classSnapshot: { classId: targetClassId, className: str(targetClass.name || targetClass.classCode || targetClassId), teacherId: str(targetClass.teacherId) },
            tuitionSnapshot: { amount: Number(sourceCycle.amountDue || paymentAmount), catalogAmount: targetCatalogAmount, currency: 'VND' },
            scheduleSnapshot: { slots: schedule, sessionsPerWeek: schedule.length, targetSessions, collectionThreshold: Math.ceil(targetSessions / 2) },
            requiresFeeAdjustment: targetCatalogAmount !== Number(sourceCycle.amountDue || paymentAmount),
            openedAt: now,
            snapshotCapturedAt: now,
            calculationVersion: 'tuition-fixed-cycle-v2',
            createdAt: now,
            createdBy: actor.uid,
            updatedAt: now,
            updatedBy: actor.uid,
          };
          transaction.update(sourceCycleRef, sourceAfter as FirebaseFirestore.UpdateData<FirebaseFirestore.DocumentData>);
          transaction.create(targetCycleRef, targetAfter);
        } else if (adjustmentType === 'fee_adjustment') {
          adjustmentAmount = amount(payload.amount);
          const direction = str(payload.direction);
          if (direction !== 'increase' && direction !== 'decrease') throw new HttpsError('invalid-argument', 'Chiều điều chỉnh học phí không hợp lệ.');
          signedAmount = direction === 'increase' ? adjustmentAmount : -adjustmentAmount;
          const adjustedAmountDue = Number(sourceCycle.amountDue || paymentAmount) + priorFeeTotal + signedAmount;
          if (!Number.isSafeInteger(adjustedAmountDue) || adjustedAmountDue <= 0) {
            throw new HttpsError('failed-precondition', 'Điều chỉnh làm mức phí hiệu lực không hợp lệ.');
          }
          const netAppliedAmount = Math.max(0, paymentAmount - priorRefundTotal);
          const restoredStatus = str(sourceCycle.statusBeforePayment) || 'not_due';
          sourceAfter = {
            ...sourceCycle,
            adjustedAmountDue,
            feeAdjustmentTotal: priorFeeTotal + signedAmount,
            netAppliedAmount,
            cycleCreditBalance: Math.max(0, netAppliedAmount - adjustedAmountDue),
            status: netAppliedAmount >= adjustedAmountDue ? 'paid' : restoredStatus,
            version: Number(sourceCycle.version || 0) + 1,
            updatedAt: now,
            updatedBy: actor.uid,
          };
          transaction.update(sourceCycleRef, sourceAfter as FirebaseFirestore.UpdateData<FirebaseFirestore.DocumentData>);
        } else {
          adjustmentAmount = amount(payload.amount);
          if (priorRefundTotal + adjustmentAmount > paymentAmount) {
            throw new HttpsError('failed-precondition', 'Tổng tiền hoàn không được vượt số tiền phiếu thu.');
          }
          const refundedAmount = priorRefundTotal + adjustmentAmount;
          const effectiveAmountDue = Number(sourceCycle.adjustedAmountDue || sourceCycle.amountDue || paymentAmount) + priorFeeTotal - Number(sourceCycle.feeAdjustmentTotal || priorFeeTotal);
          const netAppliedAmount = Math.max(0, paymentAmount - refundedAmount);
          const restoredStatus = str(sourceCycle.statusBeforePayment) || 'not_due';
          sourceAfter = {
            ...sourceCycle,
            refundedAmount,
            netAppliedAmount,
            cycleCreditBalance: Math.max(0, netAppliedAmount - effectiveAmountDue),
            status: netAppliedAmount >= effectiveAmountDue ? 'paid' : restoredStatus,
            version: Number(sourceCycle.version || 0) + 1,
            updatedAt: now,
            updatedBy: actor.uid,
          };
          transaction.update(sourceCycleRef, sourceAfter as FirebaseFirestore.UpdateData<FirebaseFirestore.DocumentData>);
        }

        const cyclesAfter = existingCycles
          .filter(item => item.id !== sourceCycleId)
          .concat([{ id: sourceCycleId, data: sourceAfter }])
          .concat(targetAfter ? [{ id: targetCycleId, data: targetAfter }] : []);
        const accountPatch = accountFromCycles(cyclesAfter);
        transaction.set(accountRef, {
          ...accountPatch,
          schemaVersion: 2,
          studentId,
          version: Number(accountSnapshot.get('version') || 0) + 1,
          updatedAt: now,
          updatedBy: actor.uid,
        }, { merge: true });

        const adjustmentDocument = {
          schemaVersion: 1,
          version: 1,
          adjustmentNumber: str(payload.adjustmentNumber) || adjustmentId,
          type: adjustmentType,
          paymentId,
          studentId,
          sourceCycleId,
          targetCycleId: targetCycleId || null,
          amount: adjustmentAmount,
          signedAmount,
          effectiveDate,
          reason: command.reason,
          status: 'confirmed',
          paymentSnapshot: {
            receiptNumber: str(paymentSnapshot.get('receiptNumber')) || paymentId,
            paidDate: str(paymentSnapshot.get('paidDate')),
            amount: paymentAmount,
            studentId,
            classId: str(paymentSnapshot.get('classId')),
            tuitionCycleId: originalCycleId,
          },
          beforeSnapshot: sourceCycle,
          afterSnapshot: targetAfter || sourceAfter,
          createdAt: now,
          createdBy: actor.uid,
          confirmedAt: now,
          confirmedBy: actor.uid,
        };
        transaction.create(adjustmentRef, adjustmentDocument);
        return {
          entityId: adjustmentId,
          result: { id: adjustmentId, version: 1, status: 'confirmed', type: adjustmentType, paymentId, sourceCycleId, targetCycleId: targetCycleId || null },
          audit: { changedFields: Object.keys(adjustmentDocument), previousVersion: 0, nextVersion: 1, reason: command.reason, before: sourceCycle, after: targetAfter || sourceAfter },
        };
      }

      if (action === 'reverseAdjustment') {
        requireCapability(actor, 'finance.reconcile');
        if (!command.reason) throw new HttpsError('invalid-argument', 'Đảo adjustment phải có lý do.');
        const reversalId = id(payload.id, 'Mã chứng từ đảo');
        const adjustmentId = id(payload.adjustmentId, 'Mã adjustment');
        const reversalRef = db.doc(`financeAdjustments/${reversalId}`);
        const adjustmentRef = db.doc(`financeAdjustments/${adjustmentId}`);
        const [reversalSnapshot, adjustmentSnapshot] = await transaction.getAll(reversalRef, adjustmentRef);
        if (reversalSnapshot.exists) throw new HttpsError('already-exists', 'Mã chứng từ đảo đã tồn tại.');
        if (!adjustmentSnapshot.exists || adjustmentSnapshot.get('status') !== 'confirmed') throw new HttpsError('not-found', 'Không tìm thấy adjustment đã xác nhận.');
        const originalType = str(adjustmentSnapshot.get('type'));
        if (!['cycle_transfer', 'fee_adjustment', 'refund'].includes(originalType)) throw new HttpsError('failed-precondition', 'Không thể đảo chứng từ này.');
        const paymentId = str(adjustmentSnapshot.get('paymentId'));
        const studentId = str(adjustmentSnapshot.get('studentId'));
        const paymentRef = db.doc(`payments/${paymentId}`);
        const accountRef = db.doc(`tuitionAccounts/${studentId}`);
        const [paymentSnapshot, accountSnapshot, adjustmentQuery, cycleQuery] = await Promise.all([
          transaction.get(paymentRef),
          transaction.get(accountRef),
          transaction.get(db.collection('financeAdjustments').where('paymentId', '==', paymentId)),
          transaction.get(db.collection(`tuitionAccounts/${studentId}/cycles`)),
        ]);
        if (!paymentSnapshot.exists || (str(paymentSnapshot.get('status')) || 'confirmed') !== 'confirmed') throw new HttpsError('failed-precondition', 'Phiếu thu gốc không còn ở trạng thái xác nhận.');
        const allAdjustments = adjustmentQuery.docs.map(item => ({ id: item.id, data: item.data() as Row }));
        const activeAdjustments = activeAdjustmentChain(allAdjustments);
        if (activeAdjustments.at(-1)?.id !== adjustmentId) {
          throw new HttpsError('failed-precondition', 'Chỉ được đảo adjustment hiệu lực mới nhất của phiếu thu.');
        }
        const remainingActive = activeAdjustments.filter(item => item.id !== adjustmentId);
        const latestTransfer = remainingActive.filter(item => item.data.type === 'cycle_transfer').at(-1);
        const originalPaymentCycleId = str(paymentSnapshot.get('tuitionCycleId'));
        const effectiveCycleIdAfter = str(latestTransfer?.data.targetCycleId || originalPaymentCycleId);
        const existingCycles = cycleQuery.docs.map(item => ({ id: item.id, data: item.data() as Row }));
        const paymentAmount = Number(paymentSnapshot.get('amount') || 0);
        let beforeSnapshot: Row;
        let afterSnapshot: Row;
        let cyclesAfter = existingCycles.slice();

        if (originalType === 'cycle_transfer') {
          const sourceCycleId = str(adjustmentSnapshot.get('sourceCycleId'));
          const targetCycleId = str(adjustmentSnapshot.get('targetCycleId'));
          const sourceRef = db.doc(`tuitionAccounts/${studentId}/cycles/${sourceCycleId}`);
          const targetRef = db.doc(`tuitionAccounts/${studentId}/cycles/${targetCycleId}`);
          const [sourceSnapshot, targetSnapshot] = await transaction.getAll(sourceRef, targetRef);
          if (!sourceSnapshot.exists || !targetSnapshot.exists || targetSnapshot.get('paymentId') !== paymentId) {
            throw new HttpsError('failed-precondition', 'Cycle transfer hiện tại không còn khớp để đảo.');
          }
          beforeSnapshot = { source: sourceSnapshot.data(), target: targetSnapshot.data() };
          const restoredSource = {
            ...(row(adjustmentSnapshot.get('beforeSnapshot')) || sourceSnapshot.data() || {}),
            status: 'paid',
            paymentId,
            transferredToCycleId: null,
            version: Number(sourceSnapshot.get('version') || 0) + 1,
            updatedAt: now,
            updatedBy: actor.uid,
          };
          const reversedTarget = {
            ...(targetSnapshot.data() || {}),
            status: 'reversed',
            paymentId: null,
            reversedByAdjustmentId: reversalId,
            version: Number(targetSnapshot.get('version') || 0) + 1,
            updatedAt: now,
            updatedBy: actor.uid,
          };
          transaction.update(sourceRef, restoredSource);
          transaction.update(targetRef, reversedTarget);
          cyclesAfter = existingCycles
            .filter(item => item.id !== sourceCycleId && item.id !== targetCycleId)
            .concat([{ id: sourceCycleId, data: restoredSource }, { id: targetCycleId, data: reversedTarget }]);
          afterSnapshot = { source: restoredSource, target: reversedTarget };
        } else {
          const effectiveCycleRef = db.doc(`tuitionAccounts/${studentId}/cycles/${effectiveCycleIdAfter}`);
          const effectiveCycleSnapshot = await transaction.get(effectiveCycleRef);
          if (!effectiveCycleSnapshot.exists) throw new HttpsError('failed-precondition', 'Không tìm thấy cycle hiệu lực để đảo adjustment.');
          const cycle = effectiveCycleSnapshot.data() as Row;
          beforeSnapshot = cycle;
          const remainingFeeTotal = remainingActive.filter(item => item.data.type === 'fee_adjustment').reduce((sum, item) => sum + Number(item.data.signedAmount || 0), 0);
          const remainingRefundTotal = remainingActive.filter(item => item.data.type === 'refund').reduce((sum, item) => sum + Number(item.data.amount || 0), 0);
          const adjustedAmountDue = Number(cycle.amountDue || paymentAmount) + remainingFeeTotal;
          const netAppliedAmount = Math.max(0, paymentAmount - remainingRefundTotal);
          const restoredStatus = str(cycle.statusBeforePayment) || 'not_due';
          const updatedCycle = {
            ...cycle,
            adjustedAmountDue,
            feeAdjustmentTotal: remainingFeeTotal,
            refundedAmount: remainingRefundTotal,
            netAppliedAmount,
            cycleCreditBalance: Math.max(0, netAppliedAmount - adjustedAmountDue),
            status: netAppliedAmount >= adjustedAmountDue ? 'paid' : restoredStatus,
            version: Number(cycle.version || 0) + 1,
            updatedAt: now,
            updatedBy: actor.uid,
          };
          transaction.update(effectiveCycleRef, updatedCycle as FirebaseFirestore.UpdateData<FirebaseFirestore.DocumentData>);
          cyclesAfter = existingCycles.filter(item => item.id !== effectiveCycleIdAfter).concat([{ id: effectiveCycleIdAfter, data: updatedCycle }]);
          afterSnapshot = updatedCycle;
        }

        transaction.set(accountRef, {
          ...accountFromCycles(cyclesAfter),
          schemaVersion: 2,
          studentId,
          version: Number(accountSnapshot.get('version') || 0) + 1,
          updatedAt: now,
          updatedBy: actor.uid,
        }, { merge: true });
        const reversalDocument = {
          schemaVersion: 1,
          version: 1,
          adjustmentNumber: str(payload.adjustmentNumber) || reversalId,
          type: 'reversal',
          originalType,
          reversesAdjustmentId: adjustmentId,
          paymentId,
          studentId,
          sourceCycleId: str(adjustmentSnapshot.get('sourceCycleId')),
          targetCycleId: adjustmentSnapshot.get('targetCycleId') || null,
          amount: Number(adjustmentSnapshot.get('amount') || 0),
          signedAmount: -Number(adjustmentSnapshot.get('signedAmount') || 0),
          effectiveDate: date(payload.effectiveDate || payload.date),
          reason: command.reason,
          status: 'confirmed',
          paymentSnapshot: adjustmentSnapshot.get('paymentSnapshot') || {},
          beforeSnapshot,
          afterSnapshot,
          createdAt: now,
          createdBy: actor.uid,
          confirmedAt: now,
          confirmedBy: actor.uid,
        };
        transaction.create(reversalRef, reversalDocument);
        return {
          entityId: reversalId,
          result: { id: reversalId, version: 1, status: 'confirmed', type: 'reversal', reversesAdjustmentId: adjustmentId, paymentId },
          audit: { changedFields: Object.keys(reversalDocument), previousVersion: 0, nextVersion: 1, reason: command.reason, before: beforeSnapshot, after: afterSnapshot },
        };
      }

      if (action === 'reconcileFinance') {
        requireCapability(actor, 'finance.reconcile');
        const reconciliationId = id(payload.id, 'Mã đối soát');
        const reconciliationRef = db.doc(`financeReconciliations/${reconciliationId}`);
        const [existingReconciliation, paymentsSnapshot, adjustmentsSnapshot, cyclesSnapshot, accountsSnapshot] = await Promise.all([
          transaction.get(reconciliationRef),
          transaction.get(db.collection('payments')),
          transaction.get(db.collection('financeAdjustments')),
          transaction.get(db.collectionGroup('cycles')),
          transaction.get(db.collection('tuitionAccounts')),
        ]);
        if (existingReconciliation.exists) throw new HttpsError('already-exists', 'Mã lần đối soát đã tồn tại.');
        const issues: Row[] = [];
        const cyclesByStudentAndId = new Map(cyclesSnapshot.docs.map(item => [`${str(item.get('studentId'))}/${item.id}`, item.data() as Row]));
        const adjustmentsByPayment = new Map<string, Array<{ id: string; data: Row }>>();
        adjustmentsSnapshot.docs.forEach(item => {
          const paymentId = str(item.get('paymentId'));
          const list = adjustmentsByPayment.get(paymentId) || [];
          list.push({ id: item.id, data: item.data() as Row });
          adjustmentsByPayment.set(paymentId, list);
        });
        paymentsSnapshot.docs.forEach(paymentDocument => {
          const payment = paymentDocument.data() as Row;
          if ((str(payment.status) || 'confirmed') !== 'confirmed') return;
          const paymentId = paymentDocument.id;
          const studentId = str(payment.studentId);
          const originalCycleId = str(payment.tuitionCycleId);
          if (!studentId || !tuitionCycleOrdinal(originalCycleId)) {
            issues.push({ code: 'PAYMENT_MISSING_CYCLE', severity: 'warning', paymentId, studentId });
            return;
          }
          const ordered = (adjustmentsByPayment.get(paymentId) || [])
            .filter(item => item.data.status === 'confirmed')
            .sort((a, b) => instantMillis(a.data.createdAt) - instantMillis(b.data.createdAt) || a.id.localeCompare(b.id));
          const activeStack: Array<{ id: string; data: Row }> = [];
          ordered.forEach(item => {
            if (item.data.type !== 'reversal') {
              activeStack.push(item);
              return;
            }
            const reversesId = str(item.data.reversesAdjustmentId);
            if (activeStack.at(-1)?.id !== reversesId) {
              issues.push({ code: 'ADJUSTMENT_NON_LIFO_REVERSAL', severity: 'critical', paymentId, adjustmentId: item.id, reversesAdjustmentId: reversesId });
              return;
            }
            activeStack.pop();
          });
          const latestTransfer = activeStack.filter(item => item.data.type === 'cycle_transfer').at(-1);
          const effectiveCycleId = str(latestTransfer?.data.targetCycleId || originalCycleId);
          const cycle = cyclesByStudentAndId.get(`${studentId}/${effectiveCycleId}`);
          if (!cycle) {
            issues.push({ code: 'EFFECTIVE_CYCLE_MISSING', severity: 'critical', paymentId, studentId, effectiveCycleId });
            return;
          }
          if (str(cycle.paymentId) !== paymentId) issues.push({ code: 'CYCLE_PAYMENT_MISMATCH', severity: 'critical', paymentId, studentId, effectiveCycleId, cyclePaymentId: cycle.paymentId || null });
          const feeTotal = activeStack.filter(item => item.data.type === 'fee_adjustment').reduce((sum, item) => sum + Number(item.data.signedAmount || 0), 0);
          const refundTotal = activeStack.filter(item => item.data.type === 'refund').reduce((sum, item) => sum + Number(item.data.amount || 0), 0);
          const paymentAmount = Number(payment.amount || 0);
          if (refundTotal > paymentAmount) issues.push({ code: 'REFUND_EXCEEDS_PAYMENT', severity: 'critical', paymentId, refundTotal, paymentAmount });
          const expectedAdjustedAmount = Number(cycle.amountDue || paymentAmount) + feeTotal;
          const expectedNetApplied = Math.max(0, paymentAmount - refundTotal);
          if (Number(cycle.adjustedAmountDue ?? cycle.amountDue ?? 0) !== expectedAdjustedAmount) issues.push({ code: 'ADJUSTED_AMOUNT_MISMATCH', severity: 'high', paymentId, effectiveCycleId, expected: expectedAdjustedAmount, actual: cycle.adjustedAmountDue ?? cycle.amountDue });
          if (Number(cycle.netAppliedAmount ?? cycle.actualPaidAmount ?? 0) !== expectedNetApplied) issues.push({ code: 'NET_APPLIED_MISMATCH', severity: 'high', paymentId, effectiveCycleId, expected: expectedNetApplied, actual: cycle.netAppliedAmount ?? cycle.actualPaidAmount });
        });
        accountsSnapshot.docs.forEach(accountDocument => {
          const studentId = accountDocument.id;
          const studentCycles = cyclesSnapshot.docs
            .filter(item => str(item.get('studentId')) === studentId)
            .map(item => ({ id: item.id, data: item.data() as Row }));
          const expected = accountFromCycles(studentCycles);
          const actualOutstanding = Number(accountDocument.get('outstandingAmount') || 0);
          if (actualOutstanding !== expected.outstandingAmount) issues.push({ code: 'ACCOUNT_OUTSTANDING_MISMATCH', severity: 'high', studentId, expected: expected.outstandingAmount, actual: actualOutstanding });
        });
        const criticalCount = issues.filter(item => item.severity === 'critical').length;
        const highCount = issues.filter(item => item.severity === 'high').length;
        const warningCount = issues.filter(item => item.severity === 'warning').length;
        const reconciliationDocument = {
          schemaVersion: 1,
          version: 1,
          status: criticalCount || highCount ? 'issues_found' : 'balanced',
          paymentCount: paymentsSnapshot.size,
          adjustmentCount: adjustmentsSnapshot.size,
          cycleCount: cyclesSnapshot.size,
          accountCount: accountsSnapshot.size,
          issueCount: issues.length,
          criticalCount,
          highCount,
          warningCount,
          issues: issues.slice(0, 500),
          reason: command.reason || str(payload.reason),
          reconciledAt: now,
          reconciledBy: actor.uid,
          createdAt: now,
          createdBy: actor.uid,
        };
        transaction.create(reconciliationRef, reconciliationDocument);
        return {
          entityId: reconciliationId,
          result: { id: reconciliationId, status: reconciliationDocument.status, issueCount: issues.length, criticalCount, highCount, warningCount },
          audit: { changedFields: Object.keys(reconciliationDocument), previousVersion: 0, nextVersion: 1, reason: command.reason || str(payload.reason), after: reconciliationDocument },
        };
      }

      if (action === 'saveExpense') {
        requireCapability(actor, 'finance.create');
        const expenseId = id(payload.id || payload.voucherNumber, 'Mã phiếu chi');
        const ref = db.doc(`expenses/${expenseId}`);
        const state = await versioned(transaction, ref, command.expectedVersion);
        const previousStatus = str(state.snap.get('status'));
        if (previousStatus === 'voided') throw new HttpsError('failed-precondition', 'Phiếu chi đã hủy không thể sửa.');
        if (previousStatus === 'confirmed') throw new HttpsError('failed-precondition', 'Phiếu chi đã xác nhận là bất biến; không thể sửa trực tiếp.');
        const category = str(payload.category);
        if (!category) throw new HttpsError('invalid-argument', 'Nhóm chi là bắt buộc.');
        const confirmed = hasCapability(actor, 'finance.confirm');
        const status = confirmed ? 'confirmed' : 'draft';
        const doc = {
          schemaVersion: 2,
          version: state.next,
          voucherNumber: str(payload.voucherNumber) || expenseId,
          expenseDate: date(payload.expenseDate || payload.date),
          expenseAt: confirmed ? now : null,
          spenderName: str(payload.spenderName),
          category,
          amount: amount(payload.amount),
          content: str(payload.content),
          classId: str(payload.classId),
          teacherId: str(payload.teacherId),
          status,
          note: str(payload.note),
          templateVersion: 'finance-document-v1',
          documentSnapshot: {
            documentType: 'expense',
            documentNumber: str(payload.voucherNumber) || expenseId,
            documentDate: date(payload.expenseDate || payload.date),
            amount: amount(payload.amount),
            category,
            content: str(payload.content || payload.description),
            spenderName: str(payload.spenderName),
            method: str(payload.method),
            status,
          },
          createdAt: state.snap.exists ? state.snap.get('createdAt') : now,
          createdBy: state.snap.exists ? state.snap.get('createdBy') : actor.uid,
          updatedAt: now,
          updatedBy: actor.uid,
          ...(confirmed ? { confirmedAt: now, confirmedBy: actor.uid } : {}),
        };
        transaction.set(ref, doc);
        return {
          entityId: expenseId,
          result: { id: expenseId, version: state.next, status },
          audit: { changedFields: Object.keys(doc), previousVersion: state.current, nextVersion: state.next, before: state.snap.data(), after: doc },
        };
      }

      const expenseId = id(payload.id, 'Mã phiếu chi');
      const ref = db.doc(`expenses/${expenseId}`);
      const state = await versioned(transaction, ref, command.expectedVersion);
      if (!state.snap.exists) throw new HttpsError('not-found', 'Không tìm thấy phiếu chi.');
      if (!command.reason) throw new HttpsError('invalid-argument', 'Hủy phiếu chi phải có lý do.');
      const expenseStatus = str(state.snap.get('status')) || 'confirmed';
      if (expenseStatus === 'voided') throw new HttpsError('failed-precondition', 'Phiếu chi đã hủy.');
      if (expenseStatus === 'confirmed') requireCapability(actor, 'finance.void');
      else if (!canVoidDraft(actor, state.snap.get('createdBy'))) throw new HttpsError('permission-denied', 'Chỉ người tạo hoặc người có quyền hủy mới được hủy phiếu nháp.');
      transaction.update(ref, { status: 'voided', voidReason: command.reason, voidedAt: now, voidedBy: actor.uid, version: state.next, updatedAt: now, updatedBy: actor.uid });
      return {
        entityId: expenseId,
        result: { id: expenseId, version: state.next, status: 'voided' },
        audit: { changedFields: ['status', 'voidReason'], previousVersion: state.current, nextVersion: state.next, reason: command.reason },
      };
    },
  });
}
