import { FieldValue, Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

import type { Actor } from '../shared/contracts';
import { runIdempotentCommand } from '../shared/idempotency';
import { businessDay as date, vnd as amount, numericInput } from '../shared/writeValidation';
import { parseWriteCommand } from '../shared/mutations';
import { hasCapability, requireCapability } from '../shared/permissions';
import { resolvePaymentCycle, tuitionCycleIdFromOrdinal, tuitionCycleOrdinal } from './tuitionCycles';
import { executeMonthlyTuitionWrite, tuitionPeriodBusinessMonth } from './monthlyTuition';
import { tuitionStatus } from './tuitionPeriodState';
import { executeRateSettings } from './rateSettings';
import { executeTuitionAccountReview } from './tuitionAccountReview';

export const FINANCE_WRITE_CONTRACT = 'finance-write-v1' as const;
type Row = Record<string, unknown>;
type FinanceAction = 'savePayment' | 'updatePayment' | 'voidPayment' | 'saveExpense' | 'updateExpense' | 'voidExpense' | 'saveAdjustment' | 'reverseAdjustment' | 'reconcileFinance';

const row = (value: unknown): Row => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
const str = (value: unknown) => String(value ?? '').normalize('NFC').trim();
const id = (value: unknown, label: string) => {
  const result = str(value).toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{0,127}$/.test(result)) throw new HttpsError('invalid-argument', `${label} không hợp lệ.`);
  return result;
};
const todayBusinessDate = () => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const get = (type: string) => parts.find(part => part.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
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

async function checkDocumentNumber(db: Firestore, tx: Transaction, collection: 'payments' | 'expenses', documentId: string, number: string) {
  const field = collection === 'payments' ? 'receiptNumber' : 'voucherNumber';
  const matches = await tx.get(db.collection(collection).where(field, '==', number).limit(2));
  if (matches.docs.some(doc => doc.id !== documentId)) throw new HttpsError('already-exists', 'Số chứng từ đã tồn tại.');
}

async function versioned(transaction: Transaction, ref: FirebaseFirestore.DocumentReference, expected?: number) {
  const snap = await transaction.get(ref);
  const current = snap.exists ? Number(snap.get('version') || 0) : 0;
  if (expected != null && current !== expected) throw new HttpsError('aborted', 'Dữ liệu đã thay đổi, hãy tải lại.');
  return { snap, current, next: current + 1 };
}

const canVoidDraft = (actor: Actor, createdBy: unknown) => actor.uid === str(createdBy) || hasCapability(actor, 'finance.void');

type CashDelta = Partial<Record<'paymentCount' | 'paymentTotal' | 'expenseCount' | 'expenseTotal' | 'refundCount' | 'refundReversalCount' | 'refundTotal', number>>;
function incrementCashSummary(transaction: Transaction, db: Firestore, businessDate: string, delta: CashDelta, now: Timestamp) {
  const monthKey = businessDate.slice(0, 7);
  const fields = ['paymentCount', 'paymentTotal', 'expenseCount', 'expenseTotal', 'refundCount', 'refundReversalCount', 'refundTotal'] as const;
  transaction.set(db.doc(`monthlySummaries/${monthKey}-finance`), {
    schemaVersion: 1, domain: 'finance', monthKey, source: 'firebase-live', updatedAt: now,
    ...Object.fromEntries(fields.map(field => [field, FieldValue.increment(delta[field] || 0)])),
  }, { merge: true });
}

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

// All cash mutations use commutative deltas. A full-query replacement could overwrite
// a concurrent receipt that committed after the query but before this transaction.
function editedCashSummaries(transaction: Transaction, db: Firestore, collection: 'payments' | 'expenses', before: Row, after: Row, now: Timestamp) {
  const dateField = collection === 'payments' ? 'paidDate' : 'expenseDate';
  const countField = collection === 'payments' ? 'paymentCount' : 'expenseCount';
  const totalField = collection === 'payments' ? 'paymentTotal' : 'expenseTotal';
  const deltas = new Map<string, CashDelta>();
  for (const [item, sign] of [[before, -1], [after, 1]] as const) {
    if ((str(item.status) || 'confirmed') !== 'confirmed') continue;
    const businessDate = date(item[dateField]);
    const monthKey = businessDate.slice(0, 7);
    const delta = deltas.get(monthKey) || {};
    delta[countField] = (delta[countField] || 0) + sign;
    delta[totalField] = (delta[totalField] || 0) + sign * Number(item.amount || 0);
    deltas.set(monthKey, delta);
  }
  for (const [monthKey, delta] of deltas) {
    if (delta[countField] || delta[totalField]) incrementCashSummary(transaction, db, `${monthKey}-01`, delta, now);
  }
}

export async function executeFinanceWrite(db: Firestore, actor: Actor, raw: unknown) {
  const input = row(raw);
  const action = str(input.action) as FinanceAction;
  if (str(input.action) === 'setTuitionAccountReview') return executeTuitionAccountReview(db, actor, input);
  if (['previewTuitionRateChange', 'saveTuitionRateChange'].includes(action)) return executeRateSettings(db, actor, input);
  if (['saveTuitionAgreement', 'ensureTuitionPeriod', 'adjustTuitionPeriod', 'setTuitionPeriodCollection'].includes(action)) {
    return executeMonthlyTuitionWrite(db, actor, raw);
  }
  if (!['savePayment', 'updatePayment', 'voidPayment', 'saveExpense', 'updateExpense', 'voidExpense', 'saveAdjustment', 'reverseAdjustment', 'reconcileFinance'].includes(action)) {
    throw new HttpsError('invalid-argument', 'Thao tác tài chính không hợp lệ.');
  }
  const command = parseWriteCommand<Row>(input.command);
  const payload = command.payload;
  if ((action === 'voidPayment' || action === 'voidExpense') && command.expectedVersion == null) {
    throw new HttpsError('invalid-argument', 'Hủy phiếu phải có phiên bản từ lúc mở xác nhận. Tải lại phiếu để kiểm tra.');
  }

  return runIdempotentCommand<Record<string, unknown>>({
    db,
    actor,
    requestId: command.requestId,
    action: `finance.${action}`,
    payload: action === 'voidPayment' || action === 'voidExpense'
      ? { payload, expectedVersion: command.expectedVersion, reason: command.reason }
      : action === 'updatePayment' || action === 'updateExpense' ? { payload, expectedVersion: command.expectedVersion } : payload,
    entityType: action === 'saveAdjustment' || action === 'reverseAdjustment' ? 'financeAdjustment' : action === 'reconcileFinance' ? 'financeReconciliation' : action.toLowerCase().includes('payment') ? 'payment' : 'expense',
    execute: async transaction => {
      const now = Timestamp.now();

      if (action === 'updatePayment') {
        requireCapability(actor, 'finance.edit');
        if (command.expectedVersion == null) throw new HttpsError('invalid-argument', 'Sửa phiếu thu phải có expectedVersion.');
        const paymentId = id(payload.id || payload.receiptNumber, 'Mã phiếu thu');
        const ref = db.doc(`payments/${paymentId}`);
        const state = await versioned(transaction, ref, command.expectedVersion);
        if (!state.snap.exists) throw new HttpsError('not-found', 'Không tìm thấy phiếu thu.');
        const before = state.snap.data() || {};
        const status = str(before.status) || 'confirmed';
        if (status !== 'confirmed') throw new HttpsError('failed-precondition', 'Chỉ phiếu thu đã xác nhận mới dùng thao tác sửa trực tiếp.');
        for (const field of ['receiptNumber', 'studentId', 'classId', 'tuitionCycleId', 'effectiveTuitionCycleId']) {
          if (Object.hasOwn(payload, field) && str(payload[field]) !== str(before[field])) throw new HttpsError('failed-precondition', `Không đổi ${field} trên phiếu thu đã xác nhận.`);
        }
        if (str(payload.studentId) && str(payload.studentId) !== str(before.studentId)) throw new HttpsError('failed-precondition', 'Không đổi học sinh trên phiếu thu đã xác nhận; hãy dùng nghiệp vụ chuyển kỳ.');
        if (str(payload.classId) && str(payload.classId) !== str(before.classId)) throw new HttpsError('failed-precondition', 'Không đổi lớp snapshot của phiếu thu đã xác nhận.');
        const targetPeriodId = str(payload.tuitionPeriodId ?? before.tuitionPeriodId);
        const periodChanged = targetPeriodId !== str(before.tuitionPeriodId);
        if (periodChanged && (!str(before.tuitionPeriodId) || !/^period-\d{4}-\d{2}-\d{2}$/.test(targetPeriodId))) throw new HttpsError('failed-precondition', 'Chỉ có thể chuyển phiếu giữa các kỳ học phí tháng của cùng học sinh.');
        if (str(payload.tuitionCycleId) && str(payload.tuitionCycleId) !== str(before.tuitionCycleId)) throw new HttpsError('failed-precondition', 'Không đổi cycle trên phiếu thu đã xác nhận; hãy dùng điều chỉnh/chuyển cycle.');

        const nextDate = date(payload.paidDate ?? before.paidDate);
        if (nextDate > todayBusinessDate()) throw new HttpsError('failed-precondition', 'Ngày thu không được ở tương lai.');
        const nextAmount = amount(payload.amount ?? before.amount);
        const nextMethod = paymentMethod(payload.method ?? before.method);
        const nextPayer = str(payload.payerName ?? before.payerName);
        const nextCollector = str(payload.collectorName ?? before.collectorName);
        const nextDescription = str(payload.description ?? before.description);
        const nextNote = str(payload.note ?? before.note);
        const previousAmount = Number(before.amount || 0);
        const amountChanged = nextAmount !== previousAmount;
        const adjustmentQuery = await transaction.get(db.collection('financeAdjustments').where('paymentId', '==', paymentId));
        const activeAdjustments = activeAdjustmentChain(adjustmentQuery.docs.map(item => ({ id: item.id, data: item.data() })));
        if ((amountChanged || periodChanged) && activeAdjustments.length > 0) {
          throw new HttpsError('failed-precondition', 'Phiếu có khoản hoàn hoặc xử lý trước đó; cần đối chiếu trước khi sửa tiền hoặc kỳ.');
        }

        const tuitionPeriodId = str(before.tuitionPeriodId);
        const tuitionCycleId = tuitionPeriodId ? '' : str(before.effectiveTuitionCycleId || before.tuitionCycleId);
        if (amountChanged && !tuitionPeriodId && !tuitionCycleId) throw new HttpsError('failed-precondition', 'Phiếu thu thiếu liên kết kỳ; cần đối soát trước khi đổi số tiền.');
        const periodRef = tuitionPeriodId ? db.doc(`tuitionAccounts/${str(before.studentId)}/periods/${tuitionPeriodId}`) : null;
        const targetPeriodRef = periodChanged ? db.doc(`tuitionAccounts/${str(before.studentId)}/periods/${targetPeriodId}`) : null;
        const cycleRef = tuitionCycleId ? db.doc(`tuitionAccounts/${str(before.studentId)}/cycles/${tuitionCycleId}`) : null;
        const accountRef = db.doc(`tuitionAccounts/${str(before.studentId)}`);
        const [periodSnap, targetPeriodSnap, cycleSnap, accountSnap, relatedPayments, targetPayments, allCycles] = await Promise.all([
          periodRef ? transaction.get(periodRef) : Promise.resolve(null),
          targetPeriodRef ? transaction.get(targetPeriodRef) : Promise.resolve(null),
          cycleRef ? transaction.get(cycleRef) : Promise.resolve(null),
          tuitionCycleId ? transaction.get(accountRef) : Promise.resolve(null),
          tuitionPeriodId
            ? transaction.get(db.collection('payments').where('studentId', '==', str(before.studentId)).where('tuitionPeriodId', '==', tuitionPeriodId))
            : tuitionCycleId
              ? transaction.get(db.collection('payments').where('studentId', '==', str(before.studentId)).where('tuitionCycleId', '==', tuitionCycleId))
              : Promise.resolve(null),
          targetPeriodId && periodChanged ? transaction.get(db.collection('payments').where('studentId', '==', str(before.studentId)).where('tuitionPeriodId', '==', targetPeriodId)) : Promise.resolve(null),
          tuitionCycleId ? transaction.get(db.collection(`tuitionAccounts/${str(before.studentId)}/cycles`)) : Promise.resolve(null),
        ]);
        if (tuitionPeriodId && (!periodSnap || !periodSnap.exists)) throw new HttpsError('failed-precondition', 'Kỳ học phí của phiếu thu không còn tồn tại; cần đối soát trước khi sửa.');
        if (periodChanged && (!targetPeriodSnap?.exists || str(targetPeriodSnap.get('studentId')) !== str(before.studentId) || ['cancelled', 'waived'].includes(str(targetPeriodSnap.get('status'))))) throw new HttpsError('failed-precondition', 'Kỳ học phí mới không hợp lệ hoặc không thuộc học sinh này.');
        if (tuitionCycleId && (!cycleSnap || !cycleSnap.exists)) throw new HttpsError('failed-precondition', 'Chu kỳ của phiếu thu không còn tồn tại; cần đối soát trước khi sửa.');
        if ((amountChanged || periodChanged) && (periodSnap?.get('status') === 'cancelled' || periodSnap?.get('status') === 'waived' || cycleSnap?.get('historicalOnly') === true || cycleSnap?.get('status') === 'cancelled' || cycleSnap?.get('status') === 'waived')) throw new HttpsError('failed-precondition', 'Kỳ đã đóng/miễn/lưu trữ; cần đối soát trước khi đổi số tiền hoặc kỳ.');

        const targetPeriod = targetPeriodSnap?.data() || null;
        const targetBusinessMonth = targetPeriod ? (() => {
          const m = Number(targetPeriod.tuitionMonth), y = Number(targetPeriod.tuitionYear);
          return Number.isInteger(m) && m >= 1 && m <= 12 && Number.isInteger(y) && y >= 2000 && y <= 2200
            ? { tuitionMonth: m, tuitionYear: y }
            : tuitionPeriodBusinessMonth(str(targetPeriod.periodEndExclusive));
        })() : null;

        const currentSnapshot = row(before.documentSnapshot);
        const nextSnapshot = {
          ...currentSnapshot,
          documentType: 'receipt',
          documentNumber: str(before.receiptNumber) || paymentId,
          documentDate: nextDate,
          amount: nextAmount,
          method: nextMethod,
          payerName: nextPayer,
          collectorName: nextCollector,
          description: nextDescription,
          ...(targetPeriod ? { tuitionPeriodId: targetPeriodId, periodStart: str(targetPeriod.periodStart), periodEndExclusive: str(targetPeriod.periodEndExclusive), ...targetBusinessMonth } : {}),
          status: 'confirmed',
        };
        const updates: Row = {
          paidDate: nextDate,
          amount: nextAmount,
          method: nextMethod,
          payerName: nextPayer,
          collectorName: nextCollector,
          description: nextDescription,
          note: nextNote,
          ...(targetPeriod ? { tuitionPeriodId: targetPeriodId, periodStart: str(targetPeriod.periodStart), periodEndExclusive: str(targetPeriod.periodEndExclusive), ...targetBusinessMonth } : {}),
          documentSnapshot: nextSnapshot,
          version: state.next,
          updatedAt: now,
          updatedBy: actor.uid,
        };
        const changedFields = Object.keys(updates).filter(field => field !== 'version' && field !== 'updatedAt' && field !== 'updatedBy' && JSON.stringify(before[field]) !== JSON.stringify(updates[field]));
        const after = { ...before, ...updates };
        editedCashSummaries(transaction, db, 'payments', before, after, now);
        transaction.update(ref, updates as FirebaseFirestore.UpdateData<FirebaseFirestore.DocumentData>);
        transaction.create(ref.collection('revisions').doc(String(state.next)), { requestId: command.requestId, actorUid: actor.uid, changedAt: now, previousVersion: state.current, nextVersion: state.next, before, after });

        let periodVersion: number | undefined;
        let sourcePeriodVersion: number | undefined;
        let sourcePeriodAmountPaid: number | undefined;
        let sourcePeriodBalance: number | undefined;
        let targetPeriodAmountPaid: number | undefined;
        let targetPeriodBalance: number | undefined;
        let cycleVersion: number | undefined;
        let accountVersion: number | undefined;
        if ((amountChanged || periodChanged) && tuitionPeriodId && periodSnap) {
          const periodData = periodSnap.data() || {};
          const paidTotal = (relatedPayments?.docs || []).filter(item => (str(item.get('status')) || 'confirmed') === 'confirmed').reduce((sum, item) => sum + (item.id === paymentId ? (periodChanged ? 0 : nextAmount) : Number(item.get('amount') || 0)), 0);
          const refundedAmount = Number(periodData.refundedAmount || 0);
          const due = Number(periodData.amountDue || 0);
          const balance = Math.max(0, due - paidTotal + refundedAmount);
          const nextStatus = tuitionStatus(periodData, todayBusinessDate(), due, paidTotal - refundedAmount);
          sourcePeriodVersion = Number(periodData.version || 0) + 1;
          sourcePeriodAmountPaid = paidTotal;
          sourcePeriodBalance = balance;
          transaction.update(periodSnap.ref, { amountPaid: paidTotal, balance, status: nextStatus, version: sourcePeriodVersion, updatedAt: now, updatedBy: actor.uid });
          changedFields.push('tuitionPeriod.amountPaid', 'tuitionPeriod.balance', 'tuitionPeriod.status', 'tuitionPeriod.version');
        }
        if (periodChanged && targetPeriodSnap && targetPeriod) {
          const paidTotal = (targetPayments?.docs || []).filter(item => (str(item.get('status')) || 'confirmed') === 'confirmed').reduce((sum, item) => sum + Number(item.get('amount') || 0), nextAmount);
          const balance = Math.max(0, Number(targetPeriod.amountDue || 0) - paidTotal + Number(targetPeriod.refundedAmount || 0));
          const nextStatus = tuitionStatus(targetPeriod, todayBusinessDate(), Number(targetPeriod.amountDue), paidTotal - Number(targetPeriod.refundedAmount || 0));
          periodVersion = Number(targetPeriod.version || 0) + 1;
          transaction.update(targetPeriodSnap.ref, { amountPaid: paidTotal, balance, status: nextStatus, version: periodVersion, updatedAt: now, updatedBy: actor.uid });
          targetPeriodAmountPaid = paidTotal;
          targetPeriodBalance = balance;
          changedFields.push('targetTuitionPeriod.amountPaid', 'targetTuitionPeriod.balance', 'targetTuitionPeriod.status', 'targetTuitionPeriod.version');
        }
        if (amountChanged && tuitionCycleId && cycleSnap && accountSnap && allCycles && relatedPayments) {
          const cycleData = cycleSnap.data() || {};
          const cyclePaid = (relatedPayments.docs || []).filter(item => (str(item.get('status')) || 'confirmed') === 'confirmed').reduce((sum, item) => sum + (item.id === paymentId ? nextAmount : Number(item.get('amount') || 0)), 0);
          const cycleDue = Number(cycleData.adjustedAmountDue ?? cycleData.amountDue ?? 0);
          const netAppliedAmount = Math.max(0, cyclePaid - Number(cycleData.refundedAmount || 0));
          const nextCycleStatus = netAppliedAmount >= cycleDue ? 'paid' : str(cycleData.statusBeforePayment || cycleData.status) === 'overdue' ? 'overdue' : 'due';
          const paymentIds = (relatedPayments.docs || []).filter(item => item.id === paymentId || (str(item.get('status')) || 'confirmed') === 'confirmed').map(item => item.id);
          cycleVersion = Number(cycleData.version || 0) + 1;
          transaction.update(cycleSnap.ref, { actualPaidAmount: cyclePaid, netAppliedAmount, status: nextCycleStatus, paymentId: paymentIds.at(-1) || null, paymentIds, version: cycleVersion, updatedAt: now, updatedBy: actor.uid });
          const nextCycles = allCycles.docs.map(item => item.id === tuitionCycleId ? { id: item.id, data: { ...item.data(), actualPaidAmount: cyclePaid, netAppliedAmount, status: nextCycleStatus } } : { id: item.id, data: item.data() });
          const account = accountFromCycles(nextCycles.filter(item => item.data.historicalOnly !== true));
          accountVersion = Number(accountSnap.get('version') || 0) + 1;
          transaction.set(accountRef, { ...account, schemaVersion: Number(accountSnap.get('schemaVersion') || 2), version: accountVersion, studentId: str(before.studentId), updatedAt: now, updatedBy: actor.uid }, { merge: true });
          changedFields.push('tuitionCycle.actualPaidAmount', 'tuitionCycle.status', 'tuitionCycle.paymentIds', 'tuitionCycle.version', 'tuitionAccount.outstandingAmount', 'tuitionAccount.status', 'tuitionAccount.version');
        }
        return {
          entityId: paymentId,
          result: {
            id: paymentId, version: state.next, status: 'confirmed',
            ...(periodSnap?.exists && !periodChanged ? { tuitionPeriodId, studentId: str(before.studentId), periodVersion: sourcePeriodVersion ?? Number(periodSnap.get('version') || 0), amountDue: Number(periodSnap.get('amountDue') || 0), amountPaid: sourcePeriodAmountPaid ?? Number(periodSnap.get('amountPaid') || 0), balance: sourcePeriodBalance ?? Number(periodSnap.get('balance') || 0) } : {}),
            ...(periodChanged && targetPeriod ? { tuitionPeriodId: targetPeriodId, studentId: str(before.studentId), periodVersion, amountDue: Number(targetPeriod.amountDue || 0), amountPaid: targetPeriodAmountPaid, balance: targetPeriodBalance, previousTuitionPeriodId: tuitionPeriodId, previousPeriodVersion: sourcePeriodVersion, previousAmountDue: Number(periodSnap?.get('amountDue') || 0), previousAmountPaid: sourcePeriodAmountPaid, previousBalance: sourcePeriodBalance } : {}),
            ...(cycleVersion ? { cycleVersion } : {}), ...(accountVersion ? { accountVersion } : {}),
          },
          audit: { changedFields, previousVersion: state.current, nextVersion: state.next, before, after: { ...before, ...updates } },
        };
      }

      if (action === 'savePayment') {
        requireCapability(actor, 'finance.create');
        // Daily entry has one explicit Save action. Do not create a hidden
        // draft that appears successful and waits for an unbounded approval
        // queue; historical drafts remain readable and can be completed by
        // an actor who has this capability.
        requireCapability(actor, 'finance.confirm');
        const paymentId = id(payload.id || payload.receiptNumber, 'Mã phiếu thu');
        const studentId = id(payload.studentId, 'Mã học sinh');
        const ref = db.doc(`payments/${paymentId}`);
        const state = await versioned(transaction, ref, command.expectedVersion);
        await checkDocumentNumber(db, transaction, 'payments', paymentId, str(payload.receiptNumber) || paymentId);
        const previousStatus = str(state.snap.get('status'));
        if (state.snap.exists && previousStatus !== 'draft' && previousStatus !== 'voided' && previousStatus !== 'confirmed') {
          throw new HttpsError('failed-precondition', 'Mã chứng từ đã tồn tại. Hãy đối chiếu trước khi ghi.');
        }
        if (previousStatus === 'voided') throw new HttpsError('failed-precondition', 'Phiếu thu đã hủy không thể sửa.');
        if (previousStatus === 'confirmed') throw new HttpsError('failed-precondition', 'Phiếu thu đã xác nhận là bất biến; không thể sửa trực tiếp.');

        const tuitionPeriodId = str(payload.tuitionPeriodId);
        if (tuitionPeriodId) {
          requireCapability(actor, 'finance.create');
          if (!/^period-\d{4}-\d{2}-\d{2}$/.test(tuitionPeriodId)) throw new HttpsError('invalid-argument', 'Kỳ học phí không hợp lệ.');
          const periodRef = db.doc(`tuitionAccounts/${studentId}/periods/${tuitionPeriodId}`);
          const periodSnap = await transaction.get(periodRef);
          if (!periodSnap.exists) throw new HttpsError('not-found', 'Không tìm thấy kỳ học phí.');
          const period = periodSnap.data() || {};
          if (str(period.studentId) !== studentId) throw new HttpsError('failed-precondition', 'Kỳ học phí không thuộc học sinh đã chọn.');
          if (str(period.status) === 'cancelled') throw new HttpsError('failed-precondition', 'Kỳ học phí đã hủy, không thể ghi phiếu thu mới.');
          if (str(period.status) === 'waived') throw new HttpsError('failed-precondition', 'Kỳ học phí đã được miễn.');
          const paidDate = date(payload.paidDate || payload.date);
          if (paidDate > todayBusinessDate()) throw new HttpsError('failed-precondition', 'Ngày thu không được ở tương lai.');
          const paidAmount = amount(payload.amount);
          // Two cashiers can issue different receipt IDs from the same open form.
          // Keep legacy partial payments without a version, but honor a supplied one.
          if (payload.expectedPeriodVersion != null) {
            const expectedPeriodVersion = payload.expectedPeriodVersion;
            if (!Number.isSafeInteger(expectedPeriodVersion) || expectedPeriodVersion !== Number(period.version || 0)) {
              throw new HttpsError('aborted', 'Kỳ học phí đã thay đổi. Vui lòng tải lại và chọn kỳ.');
            }
          }
          const storedMonth = Number(period.tuitionMonth);
          const storedYear = Number(period.tuitionYear);
          const businessMonth = Number.isInteger(storedMonth) && storedMonth >= 1 && storedMonth <= 12 && Number.isInteger(storedYear) && storedYear >= 2000 && storedYear <= 2200
            ? { tuitionMonth: storedMonth, tuitionYear: storedYear }
            : tuitionPeriodBusinessMonth(str(period.periodEndExclusive));
          const classId = str(payload.classId || period.classId);
          const [classSnapshot, studentSnapshot, paymentQuery] = await Promise.all([
            classId ? transaction.get(db.doc(`classes/${classId}`)) : Promise.resolve(null),
            transaction.get(db.doc(`students/${studentId}`)),
            transaction.get(db.collection('payments').where('studentId', '==', studentId).where('tuitionPeriodId', '==', tuitionPeriodId)),
          ]);
          const confirmed = true;
          const status = 'confirmed';
          const alreadyPaid = paymentQuery.docs
            .filter(item => item.id !== paymentId && (str(item.get('status')) || 'confirmed') === 'confirmed')
            .reduce((sum, item) => sum + Number(item.get('amount') || 0), 0);
          const refundedAmount = Number(period.refundedAmount || 0);
          const doc = {
            schemaVersion: 3, version: state.next,
            receiptNumber: str(payload.receiptNumber) || paymentId,
            studentId, classId, teacherId: str(payload.teacherId) || str(classSnapshot?.get('teacherId')),
            tuitionPeriodId, paidDate, paidAt: confirmed ? now : null,
            ...businessMonth,
            periodStart: str(period.periodStart), periodEndExclusive: str(period.periodEndExclusive),
            amount: paidAmount, method: paymentMethod(payload.method),
            payerName: str(payload.payerName), collectorName: str(payload.collectorName),
            description: str(payload.description) || `Học phí ${str(period.periodStart)} – ${str(period.periodEndExclusive)}`,
            status, note: str(payload.note), templateVersion: 'finance-document-v1',
            documentSnapshot: {
              documentType: 'receipt', documentNumber: str(payload.receiptNumber) || paymentId,
              documentDate: paidDate, studentId, studentName: str(studentSnapshot.get('name')) || studentId,
              classId, className: str(classSnapshot?.get('name') || period.className || classId),
              tuitionPeriodId, periodStart: str(period.periodStart), periodEndExclusive: str(period.periodEndExclusive), ...businessMonth,
              amount: paidAmount, method: paymentMethod(payload.method), payerName: str(payload.payerName),
              collectorName: str(payload.collectorName), description: str(payload.description), status,
            },
            createdAt: state.snap.exists ? state.snap.get('createdAt') : now,
            createdBy: state.snap.exists ? state.snap.get('createdBy') : actor.uid,
            updatedAt: now, updatedBy: actor.uid,
            ...(confirmed ? { confirmedAt: now, confirmedBy: actor.uid } : {}),
          };
          transaction.set(ref, doc);
          incrementCashSummary(transaction, db, paidDate, { paymentCount: 1, paymentTotal: paidAmount }, now);
          if (confirmed) {
            const nextPaid = alreadyPaid + paidAmount;
            const due = Number(period.amountDue || 0);
            const nextBalance = Math.max(0, due - nextPaid + refundedAmount);
            transaction.update(periodRef, {
              amountPaid: nextPaid, balance: nextBalance,
              status: tuitionStatus(period, todayBusinessDate(), due, nextPaid - refundedAmount),
              version: Number(period.version || 0) + 1, updatedAt: now, updatedBy: actor.uid,
            });
          }
          return {
            entityId: paymentId,
            result: { id: paymentId, version: state.next, status, tuitionPeriodId },
            audit: { changedFields: Object.keys(doc), previousVersion: state.current, nextVersion: state.next, before: state.snap.data(), after: doc },
          };
        }

        const cycle = await resolvePaymentCycle(transaction, db, actor, studentId, payload.tuitionCycleId, now);

        const paidDate = date(payload.paidDate || payload.date);
        if (paidDate > todayBusinessDate()) throw new HttpsError('failed-precondition', 'Ngày thu không được ở tương lai.');
        const tuitionMonth = numericInput(payload.tuitionMonth || payload.thangHP, 'Tháng học phí');
        const tuitionYear = numericInput(payload.tuitionYear || payload.namHP, 'Năm học phí');
        if (!Number.isInteger(tuitionMonth) || tuitionMonth < 1 || tuitionMonth > 12 || !Number.isInteger(tuitionYear) || tuitionYear < 2000 || tuitionYear > 2200) {
          throw new HttpsError('invalid-argument', 'Tháng/năm học phí không hợp lệ.');
        }
        const paidAmount = amount(payload.amount);
        const confirmed = true;
        const cyclePaymentsSnapshot = await transaction.get(
          db.collection('payments').where('studentId', '==', studentId).where('tuitionCycleId', '==', cycle.cycleId),
        );
        const priorConfirmedCyclePayments = cyclePaymentsSnapshot.docs.filter(item => (
          item.id !== paymentId && (str(item.get('status')) || 'confirmed') === 'confirmed'
        ));
        const priorCyclePaidAmount = priorConfirmedCyclePayments.reduce((sum, item) => sum + Number(item.get('amount') || 0), 0);
        const nextCyclePaidAmount = priorCyclePaidAmount + (confirmed ? paidAmount : 0);
        const cyclePaymentIds = priorConfirmedCyclePayments.map(item => item.id);
        if (confirmed) cyclePaymentIds.push(paymentId);
        const cycleClassId = str(cycle.cycleDocument.classId);
        const requestedClassId = str(payload.classId);
        if (requestedClassId && requestedClassId !== cycleClassId) throw new HttpsError('failed-precondition', 'Lớp trên phiếu không khớp snapshot của chu kỳ.');
        const classSnapshot = await transaction.get(db.doc(`classes/${cycleClassId}`));
        const studentSnapshot = await transaction.get(db.doc(`students/${studentId}`));
        const teacherId = str(payload.teacherId) || str(classSnapshot.get('teacherId'));
        const status = 'confirmed';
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
        incrementCashSummary(transaction, db, paidDate, { paymentCount: 1, paymentTotal: paidAmount }, now);

        const cycleVersion = Number(cycle.cycleSnapshot.get('version') || 0) + 1;
        if (!confirmed) {
          const cycleDraft = { ...cycle.cycleDocument, draftPaymentId: paymentId, version: cycleVersion, updatedAt: now, updatedBy: actor.uid };
          if (cycle.cycleSnapshot.exists) transaction.update(cycle.cycleRef, cycleDraft);
          else transaction.create(cycle.cycleRef, cycleDraft);
        } else {
          const cycleOutstanding = Math.max(0, Number(cycle.amountDue || 0) - nextCyclePaidAmount);
          const cyclePaid = cycleOutstanding === 0;
          const cycleStatus = cyclePaid ? 'paid' : cycle.statusBeforePayment;
          const paidCycle = {
            ...cycle.cycleDocument,
            status: cycleStatus,
            statusBeforePayment: cycle.statusBeforePayment,
            paymentId,
            draftPaymentId: null,
            paymentIds: cyclePaymentIds,
            actualPaidAmount: nextCyclePaidAmount,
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
          const outstandingAmount = remainingCollectible.reduce((sum, item) => sum + Number(item.data.amountDue || 0), 0) + cycleOutstanding;
          const paidOrdinals = new Set(cycle.existingCycles
            .filter(item => item.data.status === 'paid' || item.data.paymentId)
            .map(item => tuitionCycleOrdinal(item.id))
            .filter((value): value is number => value != null));
          if (cyclePaid) paidOrdinals.add(cycle.ordinal);
          else paidOrdinals.delete(cycle.ordinal);
          const hasOverdue = (!cyclePaid && cycleStatus === 'overdue') || remainingCollectible.some(item => item.data.status === 'overdue');
          const hasDue = (!cyclePaid && cycleStatus === 'due') || remainingCollectible.some(item => item.data.status === 'due');
          const collectibleCycleCount = remainingCollectible.length + (cyclePaid ? 0 : 1);
          const oldestUnpaidCycleId = !cyclePaid
            ? cycle.cycleId
            : remainingCollectible[0]?.id || null;
          const accountVersion = Number(cycle.accountSnapshot.get('version') || 0) + 1;
          transaction.set(cycle.accountRef, {
            schemaVersion: 2,
            version: accountVersion,
            studentId,
            currentCycleId: tuitionCycleIdFromOrdinal(cycle.attendanceOrdinal),
            currentCycleOrdinal: cycle.attendanceOrdinal,
            paidCycleCount: paidOrdinals.size,
            collectibleCycleCount,
            outstandingAmount,
            oldestUnpaidCycleId,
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
        const tuitionPeriodId = str(state.snap.get('tuitionPeriodId'));
        if (tuitionPeriodId) {
          const periodRef = db.doc(`tuitionAccounts/${studentId}/periods/${tuitionPeriodId}`);
          const [periodSnap, monthlyAdjustments, receipts] = await Promise.all([
            transaction.get(periodRef),
            transaction.get(db.collection('financeAdjustments').where('paymentId', '==', paymentId)),
            paymentStatus === 'confirmed'
              ? transaction.get(db.collection('payments').where('studentId', '==', studentId).where('tuitionPeriodId', '==', tuitionPeriodId))
              : null,
          ]);
          if (activeAdjustmentChain(monthlyAdjustments.docs.map(item => ({ id: item.id, data: item.data() }))).length) throw new HttpsError('failed-precondition', 'Phiếu thu đã có điều chỉnh; hãy đảo chứng từ điều chỉnh trước khi void.');
          if (paymentStatus === 'confirmed') editedCashSummaries(transaction, db, 'payments', state.snap.data()!, { ...state.snap.data(), status: 'voided' }, now);
          if (receipts && periodSnap.exists) {
            const paid = receipts.docs
              .filter(item => item.id !== paymentId && (str(item.get('status')) || 'confirmed') === 'confirmed')
              .reduce((sum, item) => sum + Number(item.get('amount') || 0), 0);
            const due = Number(periodSnap.get('amountDue') || 0);
            const refunded = Number(periodSnap.get('refundedAmount') || 0);
            const balance = Math.max(0, due - paid + refunded);
            transaction.update(periodRef, {
              amountPaid: paid, balance,
              status: tuitionStatus(periodSnap.data()!, todayBusinessDate(), due, paid - refunded),
              version: Number(periodSnap.get('version') || 0) + 1,
              updatedAt: now, updatedBy: actor.uid,
            });
          }
          transaction.update(ref, { status: 'voided', voidReason: command.reason, voidedAt: now, voidedBy: actor.uid, version: state.next, updatedAt: now, updatedBy: actor.uid });
          return {
            entityId: paymentId,
            result: { id: paymentId, version: state.next, status: 'voided', tuitionPeriodId },
            audit: { changedFields: ['status', 'voidReason'], previousVersion: state.current, nextVersion: state.next, reason: command.reason },
          };
        }
        const originalCycleId = str(state.snap.get('tuitionCycleId'));
        const adjustmentQuery = await transaction.get(db.collection('financeAdjustments').where('paymentId', '==', paymentId));
        if (activeAdjustmentChain(adjustmentQuery.docs.map(item => ({ id: item.id, data: item.data() }))).length) {
          throw new HttpsError('failed-precondition', 'Phiếu thu đã có chuỗi điều chỉnh; phải đối soát và đảo điều chỉnh trước khi void.');
        }
        const cycleId = originalCycleId;
        const cycleRef = cycleId ? db.doc(`tuitionAccounts/${studentId}/cycles/${cycleId}`) : null;
        const cycleSnapshot = cycleRef ? await transaction.get(cycleRef) : null;
        const accountRef = db.doc(`tuitionAccounts/${studentId}`);
        const accountSnapshot = cycleRef ? await transaction.get(accountRef) : null;
        // Firestore requires every read before the first write in a transaction.
        const cyclePaymentsSnapshot = cycleRef && cycleSnapshot?.exists && paymentStatus === 'confirmed'
          ? await transaction.get(db.collection('payments').where('studentId', '==', studentId).where('tuitionCycleId', '==', cycleId))
          : null;
        if (paymentStatus === 'confirmed') editedCashSummaries(transaction, db, 'payments', state.snap.data()!, { ...state.snap.data(), status: 'voided' }, now);
        transaction.update(ref, { status: 'voided', voidReason: command.reason, voidedAt: now, voidedBy: actor.uid, version: state.next, updatedAt: now, updatedBy: actor.uid });


        if (cycleRef && cycleSnapshot?.exists) {
          if (paymentStatus === 'draft' && cycleSnapshot.get('draftPaymentId') === paymentId) {
            transaction.update(cycleRef, { draftPaymentId: null, version: Number(cycleSnapshot.get('version') || 0) + 1, updatedAt: now, updatedBy: actor.uid });
          }
          if (paymentStatus === 'confirmed') {
            const remainingPayments = cyclePaymentsSnapshot!.docs.filter(item => (
              item.id !== paymentId && (str(item.get('status')) || 'confirmed') === 'confirmed'
            ));
            const remainingPaidAmount = remainingPayments.reduce((sum, item) => sum + Number(item.get('amount') || 0), 0);
            const due = Number(cycleSnapshot.get('amountDue') || 0);
            const restoredStatus = str(cycleSnapshot.get('statusBeforePayment')) || 'not_due';
            const cyclePaid = remainingPaidAmount >= due;
            const nextStatus = cyclePaid ? 'paid' : restoredStatus;
            const previousStatus = str(cycleSnapshot.get('status')) || 'paid';
            const previousOutstanding = previousStatus === 'due' || previousStatus === 'overdue'
              ? Math.max(0, due - Number(cycleSnapshot.get('actualPaidAmount') || 0))
              : 0;
            const nextOutstanding = nextStatus === 'due' || nextStatus === 'overdue'
              ? Math.max(0, due - remainingPaidAmount)
              : 0;
            const remainingPaymentIds = remainingPayments.map(item => item.id);
            transaction.update(cycleRef, {
              status: nextStatus,
              paymentId: remainingPaymentIds.at(-1) || null,
              paymentIds: remainingPaymentIds,
              actualPaidAmount: remainingPaidAmount,
              paidAt: cyclePaid ? cycleSnapshot.get('paidAt') || now : null,
              version: Number(cycleSnapshot.get('version') || 0) + 1,
              updatedAt: now,
              updatedBy: actor.uid,
            });
            if (accountSnapshot?.exists) {
              transaction.update(accountRef, {
                outstandingAmount: Math.max(0, Number(accountSnapshot.get('outstandingAmount') || 0) - previousOutstanding + nextOutstanding),
                collectibleCycleCount: Math.max(0, Number(accountSnapshot.get('collectibleCycleCount') || 0) - (previousStatus === 'due' || previousStatus === 'overdue' ? 1 : 0) + (nextStatus === 'due' || nextStatus === 'overdue' ? 1 : 0)),
                paidCycleCount: Math.max(0, Number(accountSnapshot.get('paidCycleCount') || 0) - (previousStatus === 'paid' ? 1 : 0) + (nextStatus === 'paid' ? 1 : 0)),
                status: nextStatus,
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
        const tuitionPeriodId = str(paymentSnapshot.get('tuitionPeriodId'));
        if (tuitionPeriodId) {
          if (adjustmentType !== 'refund') throw new HttpsError('failed-precondition', 'Kỳ học phí tháng điều chỉnh số phải thu tại hồ sơ kỳ; chỉ hoàn tiền từ phiếu thu tại đây.');
          const periodRef = db.doc(`tuitionAccounts/${studentId}/periods/${tuitionPeriodId}`);
          const [periodSnapshot, priorAdjustments] = await Promise.all([
            transaction.get(periodRef),
            transaction.get(db.collection('financeAdjustments').where('paymentId', '==', paymentId)),
          ]);
          if (!periodSnapshot.exists) throw new HttpsError('failed-precondition', 'Không tìm thấy kỳ học phí của phiếu thu.');
          const confirmedAdjustments = priorAdjustments.docs.map(item => ({ id: item.id, data: item.data() as Row }));
          const active = activeAdjustmentChain(confirmedAdjustments);
          const refundTotalForPayment = active.filter(item => item.data.type === 'refund').reduce((sum, item) => sum + Number(item.data.amount || 0), 0);
          const period = periodSnapshot.data() as Row;
          const adjustmentAmount = amount(payload.amount);
          let signedAmount = 0;
          let amountDue = Number(period.amountDue || 0);
          let refundedAmount = Number(period.refundedAmount || 0);
          const paymentAmount = Number(paymentSnapshot.get('amount') || 0);
          if (refundTotalForPayment + adjustmentAmount > paymentAmount) throw new HttpsError('failed-precondition', 'Tổng tiền hoàn không được vượt số tiền phiếu thu.');
          refundedAmount += adjustmentAmount;
          const netBalance = Math.max(0, amountDue - Number(period.amountPaid || 0) + refundedAmount);
          transaction.update(periodRef, {
            refundedAmount, balance: netBalance,
            status: tuitionStatus(period, todayBusinessDate(), amountDue, Number(period.amountPaid || 0) - refundedAmount),
            version: Number(period.version || 0) + 1, updatedAt: now, updatedBy: actor.uid,
          });
          const effectiveDate = date(payload.effectiveDate || payload.date);
          if (effectiveDate > todayBusinessDate()) throw new HttpsError('failed-precondition', 'Ngày hiệu lực không được ở tương lai.');
          const adjustmentDocument = {
            schemaVersion: 1, version: 1,
            adjustmentNumber: str(payload.adjustmentNumber) || adjustmentId,
            type: adjustmentType, paymentId, studentId, sourcePeriodId: tuitionPeriodId,
            sourceCycleId: null, targetCycleId: null, amount: adjustmentAmount, signedAmount,
            effectiveDate, reason: command.reason, status: 'confirmed',
            paymentSnapshot: {
              receiptNumber: str(paymentSnapshot.get('receiptNumber')) || paymentId,
              paidDate: str(paymentSnapshot.get('paidDate')), amount: Number(paymentSnapshot.get('amount') || 0),
              studentId, classId: str(paymentSnapshot.get('classId')), tuitionPeriodId,
            },
            beforeSnapshot: period, afterSnapshot: { ...period, amountDue, refundedAmount },
            createdAt: now, createdBy: actor.uid, confirmedAt: now, confirmedBy: actor.uid,
          };
          transaction.create(adjustmentRef, adjustmentDocument);
          incrementCashSummary(transaction, db, effectiveDate, { expenseCount: 1, expenseTotal: adjustmentAmount, refundCount: 1, refundTotal: adjustmentAmount }, now);
          return {
            entityId: adjustmentId,
            result: { id: adjustmentId, version: 1, status: 'confirmed', type: adjustmentType, paymentId, tuitionPeriodId },
            audit: { changedFields: Object.keys(adjustmentDocument), previousVersion: 0, nextVersion: 1, reason: command.reason, before: period, after: { ...period, amountDue, refundedAmount } },
          };
        }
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
        if (effectiveDate > todayBusinessDate()) throw new HttpsError('failed-precondition', 'Ngày hiệu lực không được ở tương lai.');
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
        if (adjustmentType === 'refund') incrementCashSummary(transaction, db, effectiveDate, { expenseCount: 1, expenseTotal: adjustmentAmount, refundCount: 1, refundTotal: adjustmentAmount }, now);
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
        const reversalEffectiveDate = date(payload.effectiveDate || payload.date);
        if (reversalEffectiveDate > todayBusinessDate()) throw new HttpsError('failed-precondition', 'Ngày hiệu lực không được ở tương lai.');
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
        const [paymentSnapshot, adjustmentQuery] = await Promise.all([
          transaction.get(paymentRef),
          transaction.get(db.collection('financeAdjustments').where('paymentId', '==', paymentId)),
        ]);
        if (!paymentSnapshot.exists || (str(paymentSnapshot.get('status')) || 'confirmed') !== 'confirmed') throw new HttpsError('failed-precondition', 'Phiếu thu gốc không còn ở trạng thái xác nhận.');
        const allAdjustments = adjustmentQuery.docs.map(item => ({ id: item.id, data: item.data() as Row }));
        const activeAdjustments = activeAdjustmentChain(allAdjustments);
        if (activeAdjustments.at(-1)?.id !== adjustmentId) {
          throw new HttpsError('failed-precondition', 'Chỉ được đảo adjustment hiệu lực mới nhất của phiếu thu.');
        }
        const remainingActive = activeAdjustments.filter(item => item.id !== adjustmentId);
        const tuitionPeriodId = str(paymentSnapshot.get('tuitionPeriodId'));
        if (tuitionPeriodId) {
          if (originalType !== 'refund') throw new HttpsError('failed-precondition', 'Chỉ chứng từ hoàn tiền của kỳ tháng được đảo tại đây.');
          const periodRef = db.doc(`tuitionAccounts/${studentId}/periods/${tuitionPeriodId}`);
          const periodSnapshot = await transaction.get(periodRef);
          if (!periodSnapshot.exists) throw new HttpsError('failed-precondition', 'Không tìm thấy kỳ học phí để đảo hoàn tiền.');
          const period = periodSnapshot.data() as Row;
          const refundAmount = Number(adjustmentSnapshot.get('amount') || 0);
          const refundedAmount = Math.max(0, Number(period.refundedAmount || 0) - refundAmount);
          const amountDue = Number(period.amountDue || 0);
          const balance = Math.max(0, amountDue - Number(period.amountPaid || 0) + refundedAmount);
          const after = {
            ...period, refundedAmount, balance,
            status: tuitionStatus(period, todayBusinessDate(), amountDue, Number(period.amountPaid || 0) - refundedAmount),
            version: Number(period.version || 0) + 1, updatedAt: now, updatedBy: actor.uid,
          };
          transaction.update(periodRef, after);
          const reversalDocument = {
            schemaVersion: 1, version: 1,
            adjustmentNumber: str(payload.adjustmentNumber) || reversalId,
            type: 'reversal', originalType, reversesAdjustmentId: adjustmentId,
            paymentId, studentId, sourcePeriodId: tuitionPeriodId,
            sourceCycleId: null, targetCycleId: null,
            amount: refundAmount, signedAmount: -Number(adjustmentSnapshot.get('signedAmount') || 0),
            effectiveDate: reversalEffectiveDate, reason: command.reason,
            status: 'confirmed', paymentSnapshot: adjustmentSnapshot.get('paymentSnapshot') || {},
            beforeSnapshot: period, afterSnapshot: after,
            createdAt: now, createdBy: actor.uid, confirmedAt: now, confirmedBy: actor.uid,
          };
          transaction.create(reversalRef, reversalDocument);
          incrementCashSummary(transaction, db, reversalEffectiveDate, { expenseCount: 1, expenseTotal: -refundAmount, refundReversalCount: 1, refundTotal: -refundAmount }, now);
          return {
            entityId: reversalId,
            result: { id: reversalId, version: 1, status: 'confirmed', type: 'reversal', reversesAdjustmentId: adjustmentId, paymentId, tuitionPeriodId },
            audit: { changedFields: Object.keys(reversalDocument), previousVersion: 0, nextVersion: 1, reason: command.reason, before: period, after },
          };
        }
        // Only legacy reversals recalculate the account from tuition cycles.
        const [accountSnapshot, cycleQuery] = await Promise.all([
          transaction.get(accountRef),
          transaction.get(db.collection(`tuitionAccounts/${studentId}/cycles`)),
        ]);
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
          effectiveDate: reversalEffectiveDate,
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
        if (originalType === 'refund') incrementCashSummary(transaction, db, reversalEffectiveDate, { expenseCount: 1, expenseTotal: -Number(adjustmentSnapshot.get('amount') || 0), refundReversalCount: 1, refundTotal: -Number(adjustmentSnapshot.get('amount') || 0) }, now);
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
        const [existingReconciliation, paymentsSnapshot, adjustmentsSnapshot, cyclesSnapshot, accountsSnapshot, periodsSnapshot, periodAdjustmentsSnapshot] = await Promise.all([
          transaction.get(reconciliationRef),
          transaction.get(db.collection('payments')),
          transaction.get(db.collection('financeAdjustments')),
          transaction.get(db.collectionGroup('cycles')),
          transaction.get(db.collection('tuitionAccounts')),
          transaction.get(db.collectionGroup('periods')),
          transaction.get(db.collectionGroup('adjustments')),
        ]);
        if (existingReconciliation.exists) throw new HttpsError('already-exists', 'Mã lần đối soát đã tồn tại.');
        const issues: Row[] = [];
        const cyclesByStudentAndId = new Map(cyclesSnapshot.docs.map(item => [`${str(item.get('studentId'))}/${item.id}`, item.data() as Row]));
        const periodsByStudentAndId = new Map(periodsSnapshot.docs.map(item => [`${str(item.get('studentId'))}/${item.id}`, item.data() as Row]));
        const periodAdjustmentTotals = new Map<string, number>();
        periodAdjustmentsSnapshot.docs.forEach(item => {
          const path = item.ref.path.split('/');
          if (path.length < 6 || path[0] !== 'tuitionAccounts' || path[2] !== 'periods' || path[4] !== 'adjustments') return;
          const key = `${path[1]}/${path[3]}`;
          periodAdjustmentTotals.set(key, (periodAdjustmentTotals.get(key) || 0) + Number(item.get('amountDelta') || 0));
        });
        const adjustmentsByPayment = new Map<string, Array<{ id: string; data: Row }>>();
        adjustmentsSnapshot.docs.forEach(item => {
          const paymentId = str(item.get('paymentId'));
          const list = adjustmentsByPayment.get(paymentId) || [];
          list.push({ id: item.id, data: item.data() as Row });
          adjustmentsByPayment.set(paymentId, list);
        });
        const cyclePaymentTotals = new Map<string, { paymentIds: string[]; paymentTotal: number; feeTotal: number; refundTotal: number }>();
        const periodPaymentTotals = new Map<string, { paymentIds: string[]; paymentTotal: number; refundTotal: number }>();
        paymentsSnapshot.docs.forEach(paymentDocument => {
          const payment = paymentDocument.data() as Row;
          if ((str(payment.status) || 'confirmed') !== 'confirmed') return;
          const paymentId = paymentDocument.id;
          const studentId = str(payment.studentId);
          const tuitionPeriodId = str(payment.tuitionPeriodId);
          if (tuitionPeriodId) {
            const periodKey = `${studentId}/${tuitionPeriodId}`;
            if (!periodsByStudentAndId.has(periodKey)) {
              issues.push({ code: 'PAYMENT_PERIOD_MISSING', severity: 'critical', paymentId, studentId, tuitionPeriodId });
              return;
            }
            const totals = periodPaymentTotals.get(periodKey) || { paymentIds: [], paymentTotal: 0, refundTotal: 0 };
            totals.paymentIds.push(paymentId);
            totals.paymentTotal += Number(payment.amount || 0);
            const active = activeAdjustmentChain(adjustmentsByPayment.get(paymentId) || []);
            totals.refundTotal += active.filter(item => item.data.type === 'refund').reduce((sum, item) => sum + Number(item.data.amount || 0), 0);
            const paymentAmount = Number(payment.amount || 0);
            const refundTotal = active.filter(item => item.data.type === 'refund').reduce((sum, item) => sum + Number(item.data.amount || 0), 0);
            if (refundTotal > paymentAmount) issues.push({ code: 'PERIOD_REFUND_EXCEEDS_PAYMENT', severity: 'critical', paymentId, refundTotal, paymentAmount });
            periodPaymentTotals.set(periodKey, totals);
            return;
          }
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
          const feeTotal = activeStack.filter(item => item.data.type === 'fee_adjustment').reduce((sum, item) => sum + Number(item.data.signedAmount || 0), 0);
          const refundTotal = activeStack.filter(item => item.data.type === 'refund').reduce((sum, item) => sum + Number(item.data.amount || 0), 0);
          const paymentAmount = Number(payment.amount || 0);
          if (refundTotal > paymentAmount) issues.push({ code: 'REFUND_EXCEEDS_PAYMENT', severity: 'critical', paymentId, refundTotal, paymentAmount });
          const cycleKey = `${studentId}/${effectiveCycleId}`;
          const totals = cyclePaymentTotals.get(cycleKey) || { paymentIds: [], paymentTotal: 0, feeTotal: 0, refundTotal: 0 };
          totals.paymentIds.push(paymentId);
          totals.paymentTotal += paymentAmount;
          totals.feeTotal += feeTotal;
          totals.refundTotal += refundTotal;
          cyclePaymentTotals.set(cycleKey, totals);
        });
        cyclePaymentTotals.forEach((totals, cycleKey) => {
          const cycle = cyclesByStudentAndId.get(cycleKey);
          if (!cycle) return;
          const expectedAdjustedAmount = Number(cycle.amountDue || totals.paymentTotal) + totals.feeTotal;
          const expectedNetApplied = Math.max(0, totals.paymentTotal - totals.refundTotal);
          const cyclePaymentIds = Array.isArray(cycle.paymentIds) ? cycle.paymentIds.map(value => str(value)) : [str(cycle.paymentId)].filter(Boolean);
          const idsMatch = totals.paymentIds.every(paymentId => cyclePaymentIds.includes(paymentId));
          if (!idsMatch) issues.push({ code: 'CYCLE_PAYMENT_MISMATCH', severity: 'critical', effectiveCycleId: cycleKey.split('/').at(-1), paymentIds: totals.paymentIds, cyclePaymentIds });
          if (Number(cycle.adjustedAmountDue ?? cycle.amountDue ?? 0) !== expectedAdjustedAmount) issues.push({ code: 'ADJUSTED_AMOUNT_MISMATCH', severity: 'high', effectiveCycleId: cycleKey.split('/').at(-1), expected: expectedAdjustedAmount, actual: cycle.adjustedAmountDue ?? cycle.amountDue });
          if (Number(cycle.netAppliedAmount ?? cycle.actualPaidAmount ?? 0) !== expectedNetApplied) issues.push({ code: 'NET_APPLIED_MISMATCH', severity: 'high', effectiveCycleId: cycleKey.split('/').at(-1), expected: expectedNetApplied, actual: cycle.netAppliedAmount ?? cycle.actualPaidAmount });
        });
        periodsByStudentAndId.forEach((period, periodKey) => {
          const totals = periodPaymentTotals.get(periodKey) || { paymentIds: [], paymentTotal: 0, refundTotal: 0 };
          const expectedPaid = totals.paymentTotal;
          const expectedRefunded = totals.refundTotal;
          const expectedBalance = Math.max(0, Number(period.amountDue || 0) - expectedPaid + expectedRefunded);
          if (Number(period.amountPaid || 0) !== expectedPaid) issues.push({ code: 'PERIOD_AMOUNT_PAID_MISMATCH', severity: 'high', studentId: str(period.studentId), tuitionPeriodId: periodKey.split('/').at(-1), expected: expectedPaid, actual: period.amountPaid || 0 });
          if (Number(period.refundedAmount || 0) !== expectedRefunded) issues.push({ code: 'PERIOD_REFUND_MISMATCH', severity: 'high', studentId: str(period.studentId), tuitionPeriodId: periodKey.split('/').at(-1), expected: expectedRefunded, actual: period.refundedAmount || 0 });
          if (Number(period.balance || 0) !== expectedBalance) issues.push({ code: 'PERIOD_BALANCE_MISMATCH', severity: 'high', studentId: str(period.studentId), tuitionPeriodId: periodKey.split('/').at(-1), expected: expectedBalance, actual: period.balance || 0 });
          const adjustmentTotal = periodAdjustmentTotals.get(periodKey) || 0;
          const originalAmountDue = Number(period.originalAmountDue);
          if (Number.isFinite(originalAmountDue) && Number(period.amountDue || 0) !== Math.max(0, originalAmountDue + adjustmentTotal)) {
            issues.push({ code: 'PERIOD_ADJUSTMENT_MISMATCH', severity: 'high', studentId: str(period.studentId), tuitionPeriodId: periodKey.split('/').at(-1), expected: Math.max(0, originalAmountDue + adjustmentTotal), actual: period.amountDue || 0 });
          }
          if (expectedPaid - expectedRefunded > Number(period.amountDue || 0)) issues.push({ code: 'PERIOD_OVERPAYMENT', severity: 'warning', studentId: str(period.studentId), tuitionPeriodId: periodKey.split('/').at(-1), amount: expectedPaid - expectedRefunded - Number(period.amountDue || 0) });
        });
        const cyclesByStudent = new Map<string, Array<{ id: string; data: Row }>>();
        for (const item of cyclesSnapshot.docs) {
          const studentId = str(item.get('studentId'));
          const group = cyclesByStudent.get(studentId) || [];
          group.push({ id: item.id, data: item.data() as Row });
          cyclesByStudent.set(studentId, group);
        }
        accountsSnapshot.docs.forEach(accountDocument => {
          const studentId = accountDocument.id;
          const expected = accountFromCycles(cyclesByStudent.get(studentId) || []);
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
          periodCount: periodsSnapshot.size,
          periodAdjustmentCount: periodAdjustmentsSnapshot.size,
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

      if (action === 'updateExpense') {
        requireCapability(actor, 'finance.edit');
        if (command.expectedVersion == null) throw new HttpsError('invalid-argument', 'Sửa phiếu chi phải có expectedVersion.');
        const expenseId = id(payload.id || payload.voucherNumber, 'Mã phiếu chi');
        const ref = db.doc(`expenses/${expenseId}`);
        const state = await versioned(transaction, ref, command.expectedVersion);
        if (!state.snap.exists) throw new HttpsError('not-found', 'Không tìm thấy phiếu chi.');
        const before = state.snap.data() || {};
        const status = str(before.status) || 'confirmed';
        if (status !== 'confirmed') throw new HttpsError('failed-precondition', 'Chỉ phiếu chi đã xác nhận mới dùng thao tác sửa trực tiếp.');
        if (str(before.sourceType) && str(before.sourceType) !== 'expense') throw new HttpsError('failed-precondition', 'Chứng từ hoàn tiền không được sửa như phiếu chi thường.');
        if (str(before.linkedPaymentId)) throw new HttpsError('failed-precondition', 'Phiếu chi đã liên kết nghiệp vụ khác; hãy dùng workflow hoàn tiền/đảo hoàn.');
        if (str(payload.voucherNumber) && str(payload.voucherNumber) !== str(before.voucherNumber || expenseId)) throw new HttpsError('failed-precondition', 'Không đổi mã phiếu chi đã xác nhận.');

        const nextDate = date(payload.expenseDate ?? before.expenseDate);
        const nextAmount = amount(payload.amount ?? before.amount);
        const nextCategory = str(payload.category ?? before.category);
        if (!nextCategory) throw new HttpsError('invalid-argument', 'Nhóm chi là bắt buộc.');
        const nextSpender = str(payload.spenderName ?? before.spenderName ?? before.spender);
        const nextContent = str(payload.content ?? before.content ?? before.description);
        const nextNote = str(payload.note ?? before.note);
        const currentSnapshot = row(before.documentSnapshot);
        const nextMethod = payload.method === undefined ? str(before.method ?? currentSnapshot.method) : str(payload.method) ? paymentMethod(payload.method) : '';
        const nextSnapshot = {
          ...currentSnapshot,
          documentType: 'expense',
          documentNumber: str(before.voucherNumber) || expenseId,
          documentDate: nextDate,
          amount: nextAmount,
          category: nextCategory,
          content: nextContent,
          spenderName: nextSpender,
          status: 'confirmed',
          method: nextMethod,
        };
        const updates: Row = {
          expenseDate: nextDate,
          amount: nextAmount,
          category: nextCategory,
          spenderName: nextSpender,
          content: nextContent,
          ...(Object.hasOwn(before, 'description') ? { description: nextContent } : {}),
          ...(Object.hasOwn(before, 'spender') ? { spender: nextSpender } : {}),
          note: nextNote,
          method: nextMethod,
          documentSnapshot: nextSnapshot,
          version: state.next,
          updatedAt: now,
          updatedBy: actor.uid,
        };
        const changedFields = Object.keys(updates).filter(field => field !== 'version' && field !== 'updatedAt' && field !== 'updatedBy' && JSON.stringify(before[field]) !== JSON.stringify(updates[field]));
        const after = { ...before, ...updates };
        editedCashSummaries(transaction, db, 'expenses', before, after, now);
        transaction.update(ref, updates as FirebaseFirestore.UpdateData<FirebaseFirestore.DocumentData>);
        transaction.create(ref.collection('revisions').doc(String(state.next)), { requestId: command.requestId, actorUid: actor.uid, changedAt: now, previousVersion: state.current, nextVersion: state.next, before, after });
        return {
          entityId: expenseId,
          result: { id: expenseId, version: state.next, status: 'confirmed' },
          audit: { changedFields, previousVersion: state.current, nextVersion: state.next, before, after: { ...before, ...updates } },
        };
      }

      if (action === 'saveExpense') {
        requireCapability(actor, 'finance.create');
        requireCapability(actor, 'finance.confirm');
        const expenseId = id(payload.id || payload.voucherNumber, 'Mã phiếu chi');
        const ref = db.doc(`expenses/${expenseId}`);
        const state = await versioned(transaction, ref, command.expectedVersion);
        await checkDocumentNumber(db, transaction, 'expenses', expenseId, str(payload.voucherNumber) || expenseId);
        const previousStatus = str(state.snap.get('status'));
        if (state.snap.exists && previousStatus !== 'draft' && previousStatus !== 'voided' && previousStatus !== 'confirmed') {
          throw new HttpsError('failed-precondition', 'Mã chứng từ đã tồn tại. Hãy đối chiếu trước khi ghi.');
        }
        if (previousStatus === 'voided') throw new HttpsError('failed-precondition', 'Phiếu chi đã hủy không thể sửa.');
        if (previousStatus === 'confirmed') throw new HttpsError('failed-precondition', 'Phiếu chi đã xác nhận là bất biến; không thể sửa trực tiếp.');
        const category = str(payload.category);
        if (!category) throw new HttpsError('invalid-argument', 'Nhóm chi là bắt buộc.');
        const confirmed = true;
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
        incrementCashSummary(transaction, db, doc.expenseDate, { expenseCount: 1, expenseTotal: doc.amount }, now);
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
      if (expenseStatus === 'confirmed') editedCashSummaries(transaction, db, 'expenses', state.snap.data()!, { ...state.snap.data(), status: 'voided' }, now);
      transaction.update(ref, { status: 'voided', voidReason: command.reason, voidedAt: now, voidedBy: actor.uid, version: state.next, updatedAt: now, updatedBy: actor.uid });
      return {
        entityId: expenseId,
        result: { id: expenseId, version: state.next, status: 'voided' },
        audit: { changedFields: ['status', 'voidReason'], previousVersion: state.current, nextVersion: state.next, reason: command.reason },
      };
    },
  });
}
