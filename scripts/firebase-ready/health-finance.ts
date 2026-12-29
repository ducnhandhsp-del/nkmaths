import periodState from '../../functions/src/finance/tuitionPeriodState';
import { buildFinanceDebtScope, isCollectibleDebt } from '../../src/financeDebtScope';
import { agreementPeriodAt, type TuitionAgreement } from '../../src/monthlyTuition';
import { compare, groupBy, type Data, type Emit, type Row } from './health-data';
import { enrolledOn } from './health-core';

const { tuitionDay, tuitionStatus, tuitionWindow } = periodState;
const confirmed = (row: Row) => !row.status || row.status === 'confirmed';
const periodPath = (student: string, period: string) => 'tuitionAccounts/' + student + '/periods/' + period;
const sum = (rows: Row[], field: string) => rows.reduce((total, row) => total + Number(row[field] ?? 0), 0);

// A reversal cancels one specific refund. A voided receipt may retain both documents.
function auditReceipts(data: Data, today: string, emit: Emit) {
  const payments = new Map(data.payments.map(p => [p.id, p]));
  const periodPaths = new Set(data.periods.map(p => p.path));
  const refunds = data.financeAdjustments.filter(a => a.status === 'confirmed' &&
    (a.type === 'refund' || (a.type === 'reversal' && a.originalType === 'refund')));
  const originals = new Map(refunds.filter(a => a.type === 'refund').map(a => [a.id, a]));
  const reversed = new Set<string>();
  for (const a of refunds) {
    if (!a.effectiveDate || a.effectiveDate > today) continue;
    const payment = payments.get(a.paymentId);
    if (!payment || (a.studentId && a.studentId !== payment.studentId)
      || (a.sourcePeriodId && a.sourcePeriodId !== payment.tuitionPeriodId)) {
      emit('A09-1', 'REFUND_LINK_MISMATCH', a.path, { related: payment?.path });
    }
    if (a.type !== 'reversal') continue;
    const original = originals.get(a.reversesAdjustmentId);
    if (!original || original.paymentId !== a.paymentId || original.amount !== a.amount
      || !original.effectiveDate || original.effectiveDate > today || reversed.has(original.id)) {
      emit('A09-1', 'INVALID_REFUND_REVERSAL', a.path, { related: original?.path });
    } else reversed.add(original.id);
  }
  const active = groupBy([...originals.values()].filter(a => a.effectiveDate && a.effectiveDate <= today
    && !reversed.has(a.id)), a => a.paymentId);
  const totals = new Map<string, { amountPaid: number; refundedAmount: number }>();
  for (const payment of payments.values()) {
    if (!payment.tuitionPeriodId) continue; // A legacy month label alone never settles a period.
    const path = periodPath(payment.studentId, payment.tuitionPeriodId);
    const refund = sum(active.get(payment.id) || [], 'amount');
    if (!confirmed(payment)) {
      if (refund) emit('A09-1', 'INACTIVE_RECEIPT_REFUND', payment.path);
      continue;
    }
    if (!periodPaths.has(path)) emit('A09-1', 'ORPHAN_RECEIPT', payment.path, { related: path });
    if (refund > payment.amount) emit('A09-1', 'REFUND_EXCEEDS_RECEIPT', payment.path);
    if (!payment.paidDate || payment.paidDate > today) continue;
    const total = totals.get(path) || { amountPaid: 0, refundedAmount: 0 };
    total.amountPaid += Number(payment.amount);
    total.refundedAmount += refund;
    totals.set(path, total);
  }
  return { totals, refunds };
}

function auditWindow(p: Row, student: Row | undefined, agreements: Row[], enrollments: Row[],
  today: string, balance: number, emit: Emit) {
  const start = p.periodStart;
  const agreement = agreements.find(a => a.id === p.agreementId);
  const inGap = agreements.some(a => a.effectiveUntil && a.effectiveUntil <= start)
    && agreements.some(a => a.effectiveFrom > start)
    && !agreements.some(a => a.effectiveFrom && a.effectiveFrom <= start && (!a.effectiveUntil || a.effectiveUntil > start));
  const betweenEnrollments = enrollments.some(e => e.endDate && e.endDate < start)
    && enrollments.some(e => e.startDate > start) && !enrollments.some(e => enrolledOn(e, start));
  const window = tuitionWindow(p, student, agreement);
  if (start <= today && balance > 0 && (inGap || betweenEnrollments || window.needsReview)) {
    emit('A08-1', inGap || betweenEnrollments ? 'RESUME_GAP_DEBT' : 'OUTSIDE_TUITION_WINDOW', p.path,
      { related: agreement?.path }, p.reviewRequired || p.status === 'reviewRequired' ? 'WARNING' : 'CRITICAL');
  }
  if (!agreement) {
    emit('A08-2', 'AGREEMENT_NOT_FOUND', p.path, { field: 'agreementId' });
    return;
  }
  const snap = p.agreementSnapshot;
  // period.version is the period's own write counter. Older records have no agreement version.
  for (const [field, version] of [['agreementVersion', p.agreementVersion], ['agreementSnapshot.version', snap?.version]] as const) {
    if (version != null && version !== agreement.version) {
      emit('A08-2', 'AGREEMENT_VERSION_MISMATCH', p.path, { related: agreement.path, field,
        expected: agreement.version, actual: version }, version < agreement.version ? 'WARNING' : 'CRITICAL');
    }
  }
  for (const field of ['id', 'amount', 'anchorDay']) {
    if (snap?.[field] != null && snap[field] !== agreement[field]) {
      emit('A08-2', 'AGREEMENT_SNAPSHOT_MISMATCH', p.path, { field, related: agreement.path }, 'WARNING');
    }
  }
  // Closing after a period started does not erase the obligation already incurred.
  const bounds = agreementPeriodAt({ ...agreement as Row & TuitionAgreement, effectiveUntil: undefined }, start);
  if (!bounds || bounds.start !== start || bounds.endExclusive !== p.periodEndExclusive
    || (agreement.effectiveUntil && start >= agreement.effectiveUntil)
    || (agreement.effectiveUntil && p.periodEndExclusive > agreement.effectiveUntil && agreement.status !== 'closed')) {
    emit('A08-2', 'AGREEMENT_BOUNDARY', p.path, { related: agreement.path }, 'WARNING');
  }
}

function auditFeeHistory(p: Row, entries: Row[], original: number, delta: number, net: number, emit: Emit) {
  if (original + delta !== p.amountDue) {
    emit('A09-2', 'FEE_HISTORY_MISMATCH', p.path, { field: 'amountDue', expected: original + delta, actual: p.amountDue });
  } else if (p.adjustmentTotal != null && p.adjustmentTotal !== delta) {
    emit('A09-2', 'FEE_HISTORY_MISMATCH', p.path, { field: 'adjustmentTotal', expected: delta, actual: p.adjustmentTotal });
  } else if (p.adjustmentReason && !entries.length) {
    // A reason alone cannot prove a fee change. Keep the missing evidence visible even at zero net delta.
    const settled = !p.adjustments.length && p.adjustmentTotal === 0 && p.originalAmountDue === p.amountDue
      && p.amountDue > 0 && p.status === 'paid' && p.balance === 0 && net === p.amountDue;
    emit('A09-2', 'MISSING_FEE_HISTORY', p.path, { field: 'adjustments', actual: 0 }, settled ? 'WARNING' : 'CRITICAL');
  }
  for (const entry of entries) {
    if (!entry.effectiveDate) emit('A09-2', 'FEE_HISTORY_MISMATCH', entry.path, { field: 'effectiveDate', actual: null });
  }
}

function auditStatus(p: Row, today: string, due: number, net: number, emit: Emit) {
  const expected = tuitionStatus(p, today, due, net);
  if (p.status === expected) return;
  // The sweep creates current periods only. Crossing the end date is not a Firestore write.
  const aged = expected === 'overdue' && p.status === (net > 0 ? 'partial' : 'unpaid');
  if (aged && typeof p.updatedAt === 'string' && Number.isFinite(Date.parse(p.updatedAt))) {
    const written = tuitionDay(new Date(p.updatedAt));
    if (written >= p.periodStart && written < p.periodEndExclusive && p.balance === due - net
      && p.amountDue === due && tuitionStatus(p, written, due, net) === p.status) return;
  }
  emit('A08-3', 'PERIOD_STATUS_MISMATCH', p.path,
    { field: 'status', expected, actual: p.status }, aged ? 'WARNING' : 'CRITICAL');
}

function auditPeriods(data: Data, today: string, totals: ReturnType<typeof auditReceipts>['totals'], emit: Emit) {
  const students = new Map(data.students.map(s => [s.id, s]));
  const agreements = groupBy(data.tuitionAgreements, a => a.studentId);
  const roster = groupBy(data.enrollments, e => e.studentId);
  const history = groupBy(data.adjustments, a => a.path.split('/').slice(0, 4).join('/'));
  for (const p of data.periods) {
    const owner = p.path.split('/')[1];
    if (!students.has(owner) || (p.studentId && p.studentId !== owner)) emit('A08-2', 'PERIOD_OWNER_MISMATCH', p.path);
    p.studentId = owner;
    p.adjustments = history.get(p.path) || [];
    history.delete(p.path);
    if (p.status === 'cancelled') {
      const receipts = totals.get(p.path);
      if (receipts && receipts.amountPaid !== receipts.refundedAmount) emit('A09-1', 'CANCELLED_PERIOD_WITH_RECEIPTS', p.path);
      continue;
    }
    const entries = p.adjustments.filter(confirmed) as Row[];
    const delta = sum(entries, 'amountDelta');
    const original = Number(p.originalAmountDue ?? p.amountDue);
    const paid = totals.get(p.path) || { amountPaid: 0, refundedAmount: 0 };
    const net = paid.amountPaid - paid.refundedAmount;
    auditFeeHistory(p, entries, original, delta, net, emit);
    if (!p.periodStart || !p.periodEndExclusive || p.periodEndExclusive <= p.periodStart) {
      emit('A08-2', 'INVALID_PERIOD_RANGE', p.path);
      continue;
    }
    const due = Math.max(0, original + sum(entries.filter(a => a.effectiveDate && a.effectiveDate <= today), 'amountDelta'));
    const balance = Math.max(0, due - net);
    compare(emit, 'A09-1', 'RECEIPT_TOTAL_MISMATCH', p, paid);
    // Future rates may already be stored, but their balance is not collectible yet.
    if (p.periodStart <= today && original + delta === p.amountDue) {
      compare(emit, 'A09-1', 'PERIOD_BALANCE_MISMATCH', p, { balance });
    }
    auditStatus(p, today, p.periodStart > today ? p.amountDue : due, net, emit);
    if (p.amountDue > 0) {
      auditWindow(p, students.get(owner), agreements.get(owner) || [], roster.get(owner) || [], today, balance, emit);
    }
  }
  for (const rows of history.values()) emit('A09-2', 'ORPHAN_FEE_ADJUSTMENT', rows[0].path);
  for (const periods of groupBy(data.periods.filter(p => p.status !== 'cancelled' && p.periodStart && p.periodEndExclusive), p => p.studentId).values()) {
    periods.sort((a, b) => a.periodStart.localeCompare(b.periodStart));
    let latest: Row | undefined;
    for (const p of periods) {
      if (latest && p.periodStart < latest.periodEndExclusive) emit('A08-2', 'PERIOD_OVERLAP', p.path, { related: latest.path });
      if (!latest || p.periodEndExclusive > latest.periodEndExclusive) latest = p;
    }
  }
}

// The finance summary is a cash ledger by transaction date. It never represents monthly debt.
function auditCash(data: Data, refunds: Row[], emit: Emit) {
  const payments = groupBy(data.payments.filter(confirmed), p => p.paidDate.slice(0, 7));
  const expenses = groupBy(data.expenses.filter(confirmed), e => e.expenseDate.slice(0, 7));
  const changes = groupBy(refunds, a => a.effectiveDate.slice(0, 7));
  // reports/migration writes finance_YYYY-MM snapshots with nested metrics. Only the live
  // YYYY-MM-finance document tracks receipts, expenses and reversals by transaction date.
  const summaries = new Map<string, Row>();
  for (const s of data.monthlySummaries) {
    if (s.domain !== 'finance' || s.id === 'finance_' + s.monthKey) continue;
    if (s.id !== s.monthKey + '-finance') {
      emit('A09-2', 'CASH_SUMMARY_KEY_MISMATCH', s.path, { field: 'monthKey' });
    } else summaries.set(s.monthKey, s);
  }
  for (const month of new Set([...payments.keys(), ...expenses.keys(), ...changes.keys(), ...summaries.keys()])) {
    if (!month) continue;
    const summary = summaries.get(month);
    if (!summary) {
      emit('A09-2', 'MISSING_CASH_SUMMARY', 'monthlySummaries/' + month + '-finance', {}, 'WARNING');
      continue;
    }
    const paid = payments.get(month) || [], spent = expenses.get(month) || [], edits = changes.get(month) || [];
    const returned = edits.filter(a => a.type === 'refund'), reversed = edits.filter(a => a.type === 'reversal');
    const refundTotal = sum(returned, 'amount') - sum(reversed, 'amount');
    compare(emit, 'A09-2', 'CASH_SUMMARY_MISMATCH', summary, {
      paymentCount: paid.length, paymentTotal: sum(paid, 'amount'), expenseCount: spent.length + edits.length,
      expenseTotal: sum(spent, 'amount') + refundTotal, refundCount: returned.length,
      refundReversalCount: reversed.length, refundTotal,
    });
  }
}

function auditDebt(data: Data, today: string, refunds: Row[], emit: Emit) {
  // Mirror the bridge's virtual refund expenses, without copying names or notes into the report.
  const input = {
    today, students: data.students, agreements: data.tuitionAgreements, payments: data.payments,
    periods: data.periods.map(p => p.reviewRequired && !['cancelled', 'waived'].includes(p.status)
      ? { ...p, status: 'reviewRequired' } : p),
    expenses: refunds.map(a => ({ ...a, linkedPaymentId: a.paymentId, date: a.effectiveDate,
      sourceType: a.type === 'refund' ? 'tuition_refund' : 'tuition_refund_reversal' })),
  } as unknown as Omit<Parameters<typeof buildFinanceDebtScope>[0], 'month'>;
  const byMonth = groupBy(data.periods.filter(p => p.periodStart && p.periodStart <= today), p => p.periodStart.slice(0, 7));
  const monthlyDebt = [];
  for (const key of [...byMonth.keys()].sort()) {
    const month = key.slice(5) + '/' + key.slice(0, 4);
    const scope = buildFinanceDebtScope({ ...input, month });
    const table = scope.rows.filter(r => r.periodStart.startsWith(key + '-') && isCollectibleDebt(r));
    const totalBalance = table.reduce((s, r) => s + r.balance, 0);
    const overdueBalance = table.reduce((s, r) => s + (r.overdue ? r.balance : 0), 0);
    compare(emit, 'A09-2', 'MONTHLY_DEBT_MISMATCH', { id: key, path: 'debt/' + key, ...scope.report },
      { totalBalance, overdueBalance });
    // A later receipt can legitimately change today's balance without changing month-end debt.
    // Compare Firestore's current balances only to the live rows of this same start month.
    let storedBalance = 0, liveBalance = 0;
    for (const period of byMonth.get(key)!) {
      const row = scope.liveByPeriod.get(period.studentId + '/' + period.id);
      if (!row || row.requiresReview || row.outsideEnrollment || row.status === 'cancelled') continue;
      storedBalance += Number(period.balance);
      liveBalance += row.balance;
    }
    if (storedBalance !== liveBalance) emit('A09-2', 'LIVE_MONTHLY_DEBT_MISMATCH', 'debt/' + key,
      { field: 'balance', expected: liveBalance, actual: storedBalance });
    monthlyDebt.push({ month: key, asOf: scope.asOfDate, totalBalance, overdueBalance,
      reviewCount: scope.report.reviewPeriodCount, storedBalance, liveBalance });
  }
  // Legacy cycle snapshots can only be checked against their own rows, never against live periods.
  for (const snapshot of data.tuitionMonthlySnapshots) {
    if (!Array.isArray(snapshot.rows) || !snapshot.metrics) {
      emit('A09-2', 'INVALID_DEBT_SNAPSHOT', snapshot.path, {}, 'WARNING');
      continue;
    }
    const rows: Row[] = snapshot.rows;
    compare(emit, 'A09-2', 'MONTHLY_DEBT_MISMATCH', { ...snapshot.metrics, id: snapshot.id, path: snapshot.path }, {
      totalOutstandingAmount: sum(rows, 'outstandingAmount'),
      dueAmount: sum(rows.filter(r => r.status === 'due'), 'outstandingAmount'),
      overdueAmount: sum(rows.filter(r => r.status === 'overdue'), 'outstandingAmount'),
    });
  }
  return monthlyDebt;
}

export function auditFinance(data: Data, today: string, emit: Emit) {
  const { totals, refunds } = auditReceipts(data, today, emit);
  auditPeriods(data, today, totals, emit);
  auditCash(data, refunds, emit);
  return auditDebt(data, today, refunds, emit);
}
