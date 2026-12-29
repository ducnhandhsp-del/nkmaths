import assert from 'node:assert/strict';
import { buildTuitionAsOfReport } from '../src/monthlyTuitionReporting';
import { agreementPeriodAt, getTuitionPeriodStatus, normalizeBusinessDate } from '../src/monthlyTuition';
import { getPaymentTuitionPeriod } from '../src/measures';
import { receiptHistoryTitle } from '../src/receiptHistory';

const result = buildTuitionAsOfReport({
  asOfDate: '2026-07-15',
  students: [
    { id: 'HS1', name: 'An', status: 'active', startDate: '2026-06-15', endDate: '' } as any,
    { id: 'HS2', name: 'Bình', status: 'active', startDate: '2026-06-15', endDate: '' } as any,
  ],
  agreements: [{ id: 'AGR1', studentId: 'HS1', amount: 2_000_000, label: 'Kèm riêng', effectiveFrom: '2026-06-15', anchorDay: 15, status: 'active', version: 1 }],
  periods: [{ id: 'period-2026-06-15', studentId: 'HS1', agreementId: 'AGR1', periodStart: '2026-06-15', periodEndExclusive: '2026-07-15', dueDate: '2026-07-15', originalAmountDue: 2_000_000, amountDue: 2_000_000, amountPaid: 0, refundedAmount: 0, balance: 2_000_000, status: 'overdue', version: 1 }],
  payments: [
    { id: 'p1', studentId: 'HS1', date: '2026-07-15', tuitionPeriodId: 'period-2026-06-15', amount: 1_000_000, status: 'confirmed' } as any,
    { id: 'p2', studentId: 'HS1', date: '2026-07-16', tuitionPeriodId: 'period-2026-06-15', amount: 400_000, status: 'confirmed' } as any,
  ],
  expenses: [],
});

assert.equal(result.totalDue, 2_000_000);
assert.equal(result.totalCollected, 1_000_000, 'cash received after the as-of date is excluded');
assert.equal(result.actualReceived, 1_000_000, 'actual received follows receipt date');
assert.equal(result.totalBalance, 1_000_000);
assert.equal(result.overdueBalance, 1_000_000);
assert.deepEqual(result.studentsWithoutAgreement.map(student => student.id), ['HS2']);

const beforeAdjustment = buildTuitionAsOfReport({
  asOfDate: '2026-07-31', students: [{ id: 'HS3', name: 'Chi', status: 'active', startDate: '2026-06-15', endDate: '' } as any],
  agreements: [{ id: 'AGR3', studentId: 'HS3', amount: 2_000_000, label: 'Kèm riêng', effectiveFrom: '2026-06-15', anchorDay: 15, status: 'active', version: 1 }],
  periods: [{ id: 'period-2026-06-15', studentId: 'HS3', agreementId: 'AGR3', periodStart: '2026-06-15', periodEndExclusive: '2026-07-15', dueDate: '2026-07-15', originalAmountDue: 2_000_000, amountDue: 2_200_000, amountPaid: 0, refundedAmount: 0, balance: 2_200_000, status: 'overdue', version: 2, adjustments: [{ amountDelta: 200_000, effectiveDate: '2026-08-01', status: 'confirmed' }] }],
  payments: [{ id: 'p3', studentId: 'HS3', date: '2026-07-20', tuitionPeriodId: 'period-2026-06-15', amount: 500_000, status: 'confirmed' } as any],
  expenses: [{ id: 'r1', date: '2026-08-01', amount: 100_000, sourceType: 'tuition_refund', linkedPaymentId: 'p3', status: 'confirmed' } as any],
});
assert.equal(beforeAdjustment.totalDue, 2_000_000, 'future adjustments do not rewrite an earlier as-of report');
assert.equal(beforeAdjustment.totalBalance, 1_500_000, 'refunds after as-of date are excluded');

const afterRefund = buildTuitionAsOfReport({
  asOfDate: '2026-08-02', students: [{ id: 'HS3', name: 'Chi', status: 'active', startDate: '2026-06-15', endDate: '' } as any],
  agreements: [{ id: 'AGR3', studentId: 'HS3', amount: 2_000_000, label: 'Kèm riêng', effectiveFrom: '2026-06-15', anchorDay: 15, status: 'active', version: 1 }],
  periods: [{ id: 'period-2026-06-15', studentId: 'HS3', agreementId: 'AGR3', periodStart: '2026-06-15', periodEndExclusive: '2026-07-15', dueDate: '2026-07-15', originalAmountDue: 2_000_000, amountDue: 2_200_000, amountPaid: 0, refundedAmount: 0, balance: 2_200_000, status: 'overdue', version: 2, adjustments: [{ amountDelta: 200_000, effectiveDate: '2026-08-01', status: 'confirmed' }] }],
  payments: [{ id: 'p3', studentId: 'HS3', date: '2026-07-20', tuitionPeriodId: 'period-2026-06-15', amount: 500_000, status: 'confirmed' } as any],
  expenses: [{ id: 'r1', date: '2026-08-01', amount: 100_000, sourceType: 'tuition_refund', linkedPaymentId: 'p3', status: 'confirmed' } as any],
});
assert.equal(afterRefund.totalDue, 2_200_000);
assert.equal(afterRefund.totalBalance, 1_800_000, 'effective adjustment and refund enter the later as-of balance');

const unresolvedPeriod = buildTuitionAsOfReport({
  asOfDate: '2026-09-01', students: [{ id: 'HS4', name: 'Dung', status: 'active', startDate: '20/08/2026', endDate: '25/08/2026' } as any],
  agreements: [{ id: 'AGR4', studentId: 'HS4', amount: 2_000_000, label: 'Kèm riêng', effectiveFrom: '2026-08-20', anchorDay: 20, status: 'active', version: 1 }],
  periods: [
    { id: 'before-enrollment', studentId: 'HS4', agreementId: 'AGR4', periodStart: '2026-08-01', periodEndExclusive: '2026-09-01', dueDate: '2026-09-01', amountDue: 2_000_000, amountPaid: 0, refundedAmount: 0, balance: 2_000_000, status: 'unpaid', version: 1 },
    { id: 'review-required', studentId: 'HS4', agreementId: 'AGR4', periodStart: '2026-08-20', periodEndExclusive: '2026-09-20', dueDate: '2026-09-20', amountDue: 2_000_000, amountPaid: 0, refundedAmount: 0, balance: 2_000_000, status: 'reviewRequired', version: 1 },
  ], payments: [], expenses: [],
});
assert.equal(unresolvedPeriod.totalBalance, 0, 'out-of-enrollment and unresolved periods are not counted as collectible debt');
assert.equal(unresolvedPeriod.reviewBalance, 4_000_000);
assert.equal(unresolvedPeriod.reviewPeriodCount, 2);

const repeatedPeriodId = buildTuitionAsOfReport({
  asOfDate: '2026-07-20', students: [
    { id: 'HS-A', name: 'A', status: 'active', startDate: '2026-06-15', endDate: '' } as any,
    { id: 'HS-B', name: 'B', status: 'active', startDate: '2026-06-15', endDate: '' } as any,
  ], agreements: [], periods: [
    { id: 'period-2026-06-15', studentId: 'HS-A', periodStart: '2026-06-15', periodEndExclusive: '2026-07-15', amountDue: 2_000_000, status: 'overdue' } as any,
    { id: 'period-2026-06-15', studentId: 'HS-B', periodStart: '2026-06-15', periodEndExclusive: '2026-07-15', amountDue: 2_000_000, status: 'overdue' } as any,
  ], payments: [
    { id: 'pa', studentId: 'HS-A', date: '2026-07-16', tuitionPeriodId: 'period-2026-06-15', amount: 500_000, status: 'confirmed' } as any,
  ], expenses: [],
});
assert.equal(repeatedPeriodId.rows.find(row => row.studentId === 'HS-A')?.balance, 1_500_000);
assert.equal(repeatedPeriodId.rows.find(row => row.studentId === 'HS-B')?.balance, 2_000_000, 'same period document id for another student must not inherit this receipt');
const legacyPersonalRate = buildTuitionAsOfReport({
  asOfDate: '2026-07-31', students: [{ id: 'HS-OLD', name: 'Old', status: 'active', startDate: '2026-06-03', endDate: '' } as any],
  agreements: [], payments: [{ id: 'old-payment', studentId: 'HS-OLD', date: '2026-07-24', tuitionPeriodId: 'period-old', amount: 500_000, status: 'confirmed' } as any], expenses: [],
  periods: [{ id: 'period-old', studentId: 'HS-OLD', periodStart: '2026-06-03', periodEndExclusive: '2026-07-03', originalAmountDue: 500_000, amountDue: 500_000, amountPaid: 0, refundedAmount: 0, balance: 500_000, status: 'overdue', legacyCycleOverride: { cycleId: 'cycle-001', amount: 600_000, source: 'legacy_manual' } } as any],
});
assert.equal(legacyPersonalRate.rows[0]?.amountDue, 500_000, 'frozen personal rate wins over old cycle metadata');
assert.equal(legacyPersonalRate.rows[0]?.balance, 0, '500000 legacy payment is fully paid, not a 100000 debt');
assert.equal(legacyPersonalRate.rows[0]?.status, 'paid');
const legacyAdjustment = buildTuitionAsOfReport({
  asOfDate: '2026-07-20', students: [{ id: 'HS-C', name: 'C', status: 'active', startDate: '2026-06-15', endDate: '' } as any],
  agreements: [], payments: [], expenses: [],
  periods: [{ id: 'period-2026-06-15', studentId: 'HS-C', periodStart: '2026-06-15', periodEndExclusive: '2026-07-15', amountDue: 2_000_000, adjustmentReason: 'Legacy correction', status: 'overdue' } as any],
});
assert.equal(legacyAdjustment.totalBalance, 0, 'legacy balance with no effective-date adjustment history needs review');
assert.equal(legacyAdjustment.reviewPeriodCount, 1);

const cancelledOnly = buildTuitionAsOfReport({
  asOfDate: '2026-09-01', students: [{ id: 'HS-CANCELLED', name: 'Cancelled', status: 'active', startDate: '2026-06-15', endDate: '' } as any],
  agreements: [], payments: [], expenses: [],
  periods: [{ id: 'period-cancelled', studentId: 'HS-CANCELLED', periodStart: '2026-08-01', periodEndExclusive: '2026-09-01', amountDue: 600_000, balance: 600_000, status: 'cancelled' } as any],
});
assert.equal(cancelledOnly.rows[0]?.status, 'cancelled');
assert.equal(cancelledOnly.totalBalance, 0, 'cancelled-only monthly records do not become legacy debt');

const prepayment = buildTuitionAsOfReport({
  asOfDate: '2026-08-05', students: [{ id: 'HS-PREPAY', name: 'Prepay', status: 'active', startDate: '2026-09-01', endDate: '' } as any],
  agreements: [], payments: [{ id: 'future-payment', studentId: 'HS-PREPAY', date: '2026-08-05', tuitionPeriodId: 'period-future', amount: 600_000, status: 'confirmed' } as any], expenses: [],
  periods: [{ id: 'period-future', studentId: 'HS-PREPAY', periodStart: '2026-09-01', periodEndExclusive: '2026-10-01', amountDue: 600_000, balance: 600_000, status: 'upcoming' } as any],
});
assert.equal(prepayment.rows.length, 0, 'future service is excluded from accrued debt');
assert.equal(prepayment.actualReceived, 600_000, 'prepayment remains actual cash received');

const canonicalPaidDate = buildTuitionAsOfReport({
  asOfDate: '2026-09-01',
  students: [{ id: 'HS-PAID-DATE', name: 'Paid date', status: 'active', startDate: '2026-08-01', endDate: '' } as any],
  agreements: [],
  periods: [{ id: 'period-paid-date', studentId: 'HS-PAID-DATE', periodStart: '2026-08-01', periodEndExclusive: '2026-09-01', amountDue: 600_000, balance: 600_000, status: 'overdue' } as any],
  // Firestore uses paidDate; this must close the period just like the legacy
  // UI `date` alias does.
  payments: [{ id: 'paid-date-receipt', studentId: 'HS-PAID-DATE', paidDate: '2026-08-09', tuitionPeriodId: 'period-paid-date', amount: 600_000, status: 'confirmed' } as any],
  expenses: [],
});
assert.equal(canonicalPaidDate.rows[0]?.balance, 0, 'canonical paidDate closes the monthly period');
assert.equal(canonicalPaidDate.rows[0]?.status, 'paid', 'canonical paidDate produces paid status');
console.log('monthly tuition as-of reporting tests passed');

const noCollection = (asOfDate: string) => buildTuitionAsOfReport({asOfDate,
  students:[{id:'TRIAL',name:'Học thử',status:'inactive',startDate:'2026-07-01',endDate:'2026-07-03'} as any], agreements:[],payments:[],expenses:[],
  periods:[{id:'period-trial',studentId:'TRIAL',agreementId:'AGR',periodStart:'2026-07-01',periodEndExclusive:'2026-08-01',dueDate:'2026-08-01',originalAmountDue:500000,amountDue:0,amountPaid:0,refundedAmount:0,balance:0,status:'waived',version:2,adjustmentReason:'Học thử rồi nghỉ',adjustments:[{amountDelta:-500000,effectiveDate:'2026-10-10',status:'confirmed'}]}]
});
const waived = noCollection('2026-10-10');
assert.equal(waived.rows[0].status,'waived');
assert.equal(waived.rows[0].requiresReview,false);
assert.equal(waived.totalBalance,0);
assert.equal(noCollection('2026-08-01').rows[0].amountDue,500000,'waiver must not rewrite report before its effective date');

const december = {
  id: 'period-2025-12-01', studentId: 'A', agreementId: 'CLASS', periodStart: '2025-12-01',
  periodEndExclusive: '2026-01-01', dueDate: '2025-12-01', amountDue: 600000, amountPaid: 300000,
  refundedAmount: 300000, balance: 600000, version: 1, status: 'unpaid' as const, classId: 'OLD',
};
const january = { ...december, id: 'period-2026-01-01', periodStart: '2026-01-01', periodEndExclusive: '2026-02-01',
  dueDate: '2026-02-01', amountDue: 700000, classId: 'NEW', amountPaid: 800000, refundedAmount: 0, balance: 0 };
const receipt = { id: 'D', studentId: 'A', tuitionPeriodId: december.id, date: '03/01/2026',
  thangHP: 12, namHP: 2025, amount: 300000, status: 'confirmed' } as any;
const refund = { id: 'R', date: '2026-01-04', amount: 300000, sourceType: 'tuition_refund', linkedPaymentId: 'D', status: 'confirmed' } as any;
const ledger = {
  students: [{ id: 'A', status: 'active', startDate: '2025-12-01', classId: 'NEW' }] as any, agreements: [],
  periods: [december, january],
  payments: [receipt, { ...receipt, id: 'void', status: 'voided' }, { ...receipt, id: 'draft', status: 'draft' },
    { ...receipt, id: 'J1', tuitionPeriodId: january.id, thangHP: 1, namHP: 2026, amount: 500000 },
    { ...receipt, id: 'J2', tuitionPeriodId: january.id, thangHP: 1, namHP: 2026 }],
  expenses: [refund, { ...refund, id: 'RR', date: '2026-01-05', sourceType: 'tuition_refund_reversal', amount: -300000 }],
};
assert.deepEqual(getPaymentTuitionPeriod(receipt), { m: 12, y: 2025 });
assert.equal(receiptHistoryTitle(receipt, december), 'Học phí kỳ 01/12/2025–31/12/2025');
assert.equal(buildTuitionAsOfReport({ ...ledger, asOfDate: '2025-12-31' }).overdueBalance, 0);
const reversed = buildTuitionAsOfReport({ ...ledger, asOfDate: '2026-01-05' });
assert.deepEqual(reversed.rows.map(r => [r.className, r.tuitionMonth, r.tuitionYear, r.balance, r.overpayment]),
  [['OLD', 12, 2025, 300000, 0], ['NEW', 1, 2026, 0, 100000]]);
assert.equal(reversed.actualReceived, 1100000);
assert.equal(reversed.totalCollected, 1100000);
assert.equal(reversed.totalBalance, 300000, 'excess in January cannot close December');
assert.equal(reversed.totalOverpayment, 100000);
assert.equal(buildTuitionAsOfReport({ ...ledger, asOfDate: '2026-01-04' }).totalBalance, 600000);
assert.equal(getTuitionPeriodStatus(december, new Date('2025-12-20T05:00:00Z')), 'unpaid');
assert.equal(getTuitionPeriodStatus(december, new Date('2025-12-31T17:00:00Z')), 'overdue');
assert.equal(normalizeBusinessDate('31/02/2026'), '');
const oldRate = { id: 'OLD', studentId: 'A', effectiveFrom: '2024-01-31', effectiveUntil: '2024-03-31',
  amount: 600000, anchorDay: 31, status: 'active' as const, version: 1, label: 'Theo lớp' };
assert.deepEqual(agreementPeriodAt(oldRate, '2024-02-29'), { start: '2024-02-29', endExclusive: '2024-03-31', ordinal: 2 });
assert.equal(agreementPeriodAt(oldRate, '2024-03-31'), null, 'old rate stops at the next agreement boundary');
const missingHistory = buildTuitionAsOfReport({ ...ledger, asOfDate: '2026-01-05',
  periods: [{ ...january, originalAmountDue: 900000, amountDue: 700000, adjustments: [] }] });
assert.equal(missingHistory.reviewPeriodCount, 1, 'missing rate adjustment must not recreate 100k of confirmed debt');
assert.equal(missingHistory.totalBalance, 0);
