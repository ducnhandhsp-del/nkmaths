import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { outputReport, parseOptions, runHealthCheck } from '../../scripts/firebase-ready/health-check';
import { classifyHistory, evidenceHash } from '../../scripts/firebase-ready/health-history';
import { reviewed } from '../../scripts/firebase-ready/health-reviewed-20261229';
import type { Data, Issue, HealthReader } from '../../scripts/firebase-ready/health-data';

type Docs = Record<string, Record<string, any>>;
const today = '2026-10-20';
const path = 'tuitionAccounts/S/periods/P';
const agreement = { studentId: 'S', amount: 500000, anchorDay: 15, effectiveFrom: '2026-06-15', status: 'active', version: 2 };
const period = { studentId: 'S', agreementId: 'RATE-abc', periodStart: '2026-10-15', periodEndExclusive: '2026-11-15',
  amountDue: 500000, originalAmountDue: 500000, amountPaid: 0, refundedAmount: 0, balance: 500000, status: 'unpaid', version: 7 };
const student = { currentClassId: 'C', status: 'active', startDate: '15/06/2026', parentPhone: '0912345678' };
const entry = { studentId: 'S', classId: 'C', startDate: '2026-06-15', status: 'active' };
const base: Docs = {
  'students/S': student, 'classes/C': { status: 'active' }, 'enrollments/E': entry,
  'tuitionAgreements/RATE-abc': agreement, [path]: period,
};
const payment = { studentId: 'S', tuitionPeriodId: 'P', paidDate: '2026-10-16', amount: 500000, status: 'confirmed' };
const refund = { studentId: 'S', paymentId: 'P1', sourcePeriodId: 'P', amount: 500000, status: 'confirmed',
  type: 'refund', effectiveDate: '2026-10-17' };
const reversal = { ...refund, type: 'reversal', originalType: 'refund', reversesAdjustmentId: 'R', effectiveDate: '2026-10-18' };
const cash = { domain: 'finance', monthKey: '2026-10', paymentCount: 1, paymentTotal: 500000, expenseCount: 0,
  expenseTotal: 0, refundCount: 0, refundReversalCount: 0, refundTotal: 0 };
const slot = { startDate: '2026-04-01', endDate: '2026-04-30', unitPrice: 60000, status: 'ended', version: 1 };
const rule = { weekday: 2, startTime: '09:00', endTime: '10:00', activeFrom: '2026-04-01', version: 1 };
const rental: Docs = { 'rentalSlots/A': slot, 'rentalSlots/A/scheduleRules/r': rule };
const may = { monthKey: '2026-05', amountDue: 540000, amountPaid: 0, balance: 540000 };
const mayPeriod = { ...may, slotId: 'A', plannedSessions: 9, billableSessions: 9, status: 'overdue', frozen: false };
const maySummary = { ...may, domain: 'rental', totalSessions: 9 };

// Permit ONLY the API used by the reader. Any write, batch, writable transaction,
// unprojected query or document access fails the test, including on error paths.
function mockFirestore(docs: Docs, failAt = '') {
  const refused: string[] = [], reads: string[] = [];
  const guard = <T extends object>(allowed: T) => new Proxy(allowed, {
    get(target, key) {
      if (!Object.hasOwn(target, key)) {
        refused.push(String(key));
        throw new Error('Forbidden Firestore operation ' + String(key));
      }
      return Reflect.get(target, key);
    },
  });
  const projected = (name: string, group: boolean, domains?: string[]) => ({
    select: (...mask: string[]) => guard({ name, group, mask, domains }),
  });
  const query = (name: string, group: boolean) => guard({
    ...projected(name, group),
    where(field: string, op: string, domains: string[]) {
      assert.deepEqual([name, field, op], ['monthlySummaries', 'domain', 'in']);
      return guard(projected(name, group, domains));
    },
  });
  const db: HealthReader = guard({
    collection: name => query(name, false),
    collectionGroup: name => query(name, true),
    async runTransaction(read, options) {
      assert.deepEqual(options, { readOnly: true });
      return read(guard({
        async get(q: ReturnType<ReturnType<typeof query>['select']>) {
          assert.ok(q.mask.length);
          reads.push(q.name);
          if (q.name === failAt) throw new Error('simulated read failure');
          const items = Object.entries(docs).filter(([key, value]) => {
            if (q.domains && !q.domains.includes(value.domain)) return false;
            const parts = key.split('/');
            return (q.group || parts.length === 2) && parts.at(-2) === q.name;
          }).map(([key, value]) => guard({
            id: key.split('/').at(-1)!, ref: guard({ path: key }),
            data: () => Object.fromEntries(Object.entries(value).filter(([field]) =>
              q.mask.some(m => m.split('.')[0] === field))),
          }));
          return guard({ docs: items, then: undefined }); // Promise resolution probes for a thenable.
        },
      }));
    },
  });
  return { db, reads, refused };
}

const run = (docs: Docs, day = today) => runHealthCheck(mockFirestore(docs).db, day);
const withRental = (docs: Docs) => runHealthCheck(mockFirestore(docs).db, today, { includeRental: true });
const codes = (report: Awaited<ReturnType<typeof run>>) => report.issues.map(i => i.code);
const ok = (report: Awaited<ReturnType<typeof run>>) => assert.deepEqual(report.issues, []);

test('Read-only guard on clean, corrupt and failed reads, with no mutation or other collection groups', async () => {
  for (const failAt of ['', 'rentalPayments']) {
    const docs = { ...base, ...rental, 'unrelated/U/periods/P': period, 'users/private/events/E': {} };
    const copy = structuredClone(docs);
    const { db, refused, reads } = mockFirestore(docs, failAt);
    if (failAt) await assert.rejects(runHealthCheck(db, today, { includeRental: true }), /simulated read failure/);
    else ok(await runHealthCheck(db, today, { includeRental: true }));
    assert.deepEqual(refused, []);
    assert.equal(new Set(reads).size, reads.length);
    assert.ok(['periods', 'adjustments', 'scheduleRules', 'enrollments', 'rentalPayments'].every(name => reads.includes(name)));
    assert.deepEqual(docs, copy);
  }
  const dirty = mockFirestore({ ...base, [path]: { ...period, balance: 0 } });
  assert.equal((await runHealthCheck(dirty.db, today)).status, 'CRITICAL');
  assert.deepEqual(dirty.refused, []);
});

test('A08-1 preserves prior debt, ignores a waiver, catches a gap on the exclusive boundary and excludes future debt', async () => {
  const docs = { ...base,
    'tuitionAgreements/RATE-abc': { ...agreement, status: 'closed', effectiveUntil: '2026-08-15' },
    'tuitionAgreements/NEW': { ...agreement, effectiveFrom: '2026-10-15' },
    [path]: { ...period, agreementId: 'NEW' },
    [path + 'old']: { ...period, periodStart: '2026-07-15', periodEndExclusive: '2026-08-15', status: 'overdue', version: 1 },
    [path + 'gap']: { ...period, periodStart: '2026-08-15', periodEndExclusive: '2026-09-15', status: 'overdue' },
    [path + 'waived']: { ...period, periodStart: '2026-09-15', periodEndExclusive: '2026-10-15',
      status: 'waived', amountDue: 0, balance: 0 },
    [path + 'waived/adjustments/waiver']: { status: 'confirmed', amountDelta: -500000, effectiveDate: '2026-09-15' },
    [path + 'future']: { ...period, agreementId: 'NEW', periodStart: '2026-11-15', periodEndExclusive: '2026-12-15', status: 'upcoming' },
  };
  const r = await run(docs);
  assert.deepEqual(r.issues.filter(i => i.group === 'A08-1').map(i => [i.code, i.path]), [['RESUME_GAP_DEBT', path + 'gap']]);
  assert.deepEqual(r.monthlyDebt.map(m => m.totalBalance), [500000, 0, 0, 500000]);
  assert.ok(r.issues.every(i => i.path === path + 'gap'));
});

test('A08-2 different IDs can overlap, agreement version is distinct from period version, IDs are case-sensitive', async () => {
  const correct = { ...period, agreementSnapshot: { id: 'RATE-abc', version: 2, amount: 500000 } };
  ok(await run({ ...base, [path]: correct }));
  const r = await run({ ...base, [path]: { ...correct, agreementVersion: 1 },
    [path + 'other']: { ...period, agreementId: 'RATE-ABC', periodStart: '2026-10-16' } });
  assert.deepEqual(codes(r).sort(), ['AGREEMENT_NOT_FOUND', 'AGREEMENT_VERSION_MISMATCH', 'PERIOD_OVERLAP']);
  assert.ok(codes(await run({ ...base, [path]: { ...period, agreementSnapshot: { version: 4 } } })).includes('AGREEMENT_VERSION_MISMATCH'));
});

test('A08-3 exclusive period end in Vietnam, reviewRequired and cancellation take precedence', async () => {
  ok(await run(base, '2026-11-14'));
  const r = await run(base, '2026-11-15');
  assert.deepEqual(codes(r), ['PERIOD_STATUS_MISMATCH']);
  assert.equal(r.issues[0].expected, 'overdue');
  for (const status of ['reviewRequired', 'cancelled']) {
    ok(await run({ ...base, [path]: { ...period, status } }, '2026-11-15'));
  }
});

test('A08-3 only accept a stored pre-expiry status that was correct at the last write (VN)', async () => {
  const before = { ...period, updatedAt: '2026-11-14T16:59:59Z' };
  const day = '2026-11-15';
  const live = await run({ ...base, [path]: before }, day);
  ok(live);
  assert.equal(live.monthlyDebt[0].liveBalance, 500000);
  for (const updatedAt of ['2026-11-14T17:00:00Z', 'invalid', '2026-10-14T00:00:00Z']) {
    const r = await run({ ...base, [path]: { ...period, updatedAt } }, day);
    assert.deepEqual(r.issues.map(i => [i.severity, i.expected]), [['WARNING', 'overdue']]);
  }
  const partial = { ...base, 'payments/P1': { ...payment, amount: 100000 },
    'monthlySummaries/2026-10-finance': { ...cash, paymentTotal: 100000 },
    [path]: { ...before, status: 'partial', balance: 400000, amountPaid: 100000 } };
  ok(await run(partial, day));
  for (const status of ['unpaid', 'paid']) {
    const r = await run({ ...partial, [path]: { ...partial[path], status } }, day);
    assert.deepEqual(r.issues.map(i => [i.severity, i.code]), [['CRITICAL', 'PERIOD_STATUS_MISMATCH']]);
  }
});

test('A09-1 a full refund restores unpaid, only a matching reversal can remove it', async () => {
  const docs = { ...base, 'payments/P1': payment, 'financeAdjustments/R': refund,
    'monthlySummaries/2026-10-finance': { ...cash, refundTotal: 500000, expenseTotal: 500000, expenseCount: 1, refundCount: 1 },
    [path]: { ...period, amountPaid: 500000, refundedAmount: 500000 } };
  ok(await run(docs));
  const wrong = await run({ ...docs, [path]: { ...period, status: 'partial', amountPaid: 500000, balance: 0 } });
  assert.deepEqual(codes(wrong).sort(), ['LIVE_MONTHLY_DEBT_MISMATCH', 'PERIOD_BALANCE_MISMATCH', 'PERIOD_STATUS_MISMATCH', 'RECEIPT_TOTAL_MISMATCH']);
  assert.equal(wrong.issues.find(i => i.field === 'status')?.expected, 'unpaid');
  const reversed = { ...docs, 'financeAdjustments/RR': reversal,
    'monthlySummaries/2026-10-finance': { ...cash, expenseCount: 2, refundCount: 1, refundReversalCount: 1 } };
  assert.ok(codes(await run(reversed)).includes('RECEIPT_TOTAL_MISMATCH'));
  ok(await run({ ...reversed, [path]: { ...period, amountPaid: 500000, balance: 0, status: 'paid' } }));
  assert.ok(codes(await run({ ...reversed, 'financeAdjustments/RR2': reversal })).includes('INVALID_REFUND_REVERSAL'));
});

test('A08-3 net receipts remain partial after a refund and a change to the amount due', async () => {
  const docs = { ...base, 'payments/P1': payment, 'financeAdjustments/R': { ...refund, amount: 200000 },
    'monthlySummaries/2026-10-finance': { ...cash, refundTotal: 200000, expenseTotal: 200000, expenseCount: 1, refundCount: 1 },
    [path]: { ...period, amountPaid: 500000, refundedAmount: 200000, amountDue: 400000, adjustmentTotal: -100000,
      balance: 100000, status: 'paid' },
    [path + '/adjustments/change']: { status: 'confirmed', amountDelta: -100000, effectiveDate: '2026-10-18' } };
  const r = await run(docs);
  assert.deepEqual(codes(r), ['PERIOD_STATUS_MISMATCH']);
  assert.equal(r.issues[0].expected, 'partial');
});

test('A09-1 void after reversal keeps the second receipt and does not affect another student with the same period ID', async () => {
  const docs = { ...base, 'payments/P1': { ...payment, status: 'voided' }, 'payments/P2': { ...payment, amount: 200000 },
    'financeAdjustments/R': refund, 'financeAdjustments/RR': reversal,
    'students/T': student, 'enrollments/T': { ...entry, studentId: 'T' }, 'tuitionAgreements/B': { ...agreement, studentId: 'T' },
    'tuitionAccounts/T/periods/P': { ...period, studentId: 'T', agreementId: 'B' },
    'monthlySummaries/2026-10-finance': { ...cash, paymentTotal: 200000, expenseCount: 2, refundCount: 1, refundReversalCount: 1 } };
  const wrong = await run(docs);
  assert.equal(wrong.issues.find(i => i.field === 'amountPaid')?.expected, 200000);
  ok(await run({ ...docs, [path]: { ...period, amountPaid: 200000, balance: 300000, status: 'partial' } }));
});

test('A09-2 scope by start, missing adjustment history, snapshot and cash totals are independent', async () => {
  const docs = { ...base, [path + 'Sep']: { ...period, periodStart: '2026-09-15', periodEndExclusive: '2026-10-15',
    status: 'overdue', amountPaid: 400000, balance: 100000, version: 1 }, 'payments/P1': { ...payment, tuitionPeriodId: 'PSep', amount: 400000 },
    'monthlySummaries/2026-10-finance': { ...cash, paymentTotal: 400000 } };
  const healthy = await run(docs);
  ok(healthy);
  assert.deepEqual(healthy.monthlyDebt.map(m => [m.month, m.totalBalance]), [['2026-09', 500000], ['2026-10', 500000]]);
  assert.deepEqual(healthy.monthlyDebt.map(m => m.liveBalance), [100000, 500000]);
  const stale = await run({ ...docs, [path]: { ...period, balance: 600000 } });
  const mismatch = stale.issues.find(i => i.code === 'LIVE_MONTHLY_DEBT_MISMATCH')!;
  assert.deepEqual([mismatch.path, mismatch.expected, mismatch.actual], ['debt/2026-10', 500000, 600000]);
  const unverifiable = await run({ ...docs, [path + 'Sep']: { ...docs[path + 'Sep'], version: 7 } });
  assert.equal(unverifiable.monthlyDebt[0].reviewCount, 1, 'edited historical period without revision evidence');
  const r = await run({ ...docs, [path]: { ...period, amountDue: 400000, adjustmentTotal: -100000 },
    'monthlySummaries/2026-10-finance': cash,
    'tuitionMonthlySnapshots/2026-10': { monthKey: '2026-10', rows: [{ status: 'due', outstandingAmount: 500000 }],
      metrics: { totalOutstandingAmount: 600000, dueAmount: 500000, overdueAmount: 0 } } });
  assert.deepEqual(codes(r).sort(), ['CASH_SUMMARY_MISMATCH', 'FEE_HISTORY_MISMATCH', 'MONTHLY_DEBT_MISMATCH']);
  assert.equal(r.monthlyDebt[1].totalBalance, 0);
  assert.equal(r.monthlyDebt[1].reviewCount, 1);
});

test('A09-2 distinguish a settled reason-only period from missing or inconsistent adjustments', async () => {
  const paid = { ...period, status: 'paid', amountPaid: 500000, balance: 0, adjustmentTotal: 0, adjustmentReason: 'private' };
  const docs = { ...base, [path]: paid, 'payments/P1': payment, 'monthlySummaries/2026-10-finance': cash };
  const r = await run(docs);
  assert.deepEqual(r.issues.map(i => [i.severity, i.code, i.field, i.actual]),
    [['WARNING', 'MISSING_FEE_HISTORY', 'adjustments', 0]]);
  assert.doesNotMatch(JSON.stringify(r), /private/);
  for (const change of [{ adjustmentTotal: 1 }, { originalAmountDue: 400000 }, { originalAmountDue: undefined },
    { adjustmentTotal: undefined }, { balance: 100000 }]) {
    const bad = await run({ ...docs, [path]: { ...paid, ...change } });
    assert.ok(bad.issues.some(i => i.group === 'A09-2' && i.severity === 'CRITICAL' && i.expected !== i.actual));
  }
  const adjustment = { status: 'confirmed', amountDelta: 0, effectiveDate: today };
  ok(await run({ ...docs, [path + '/adjustments/A']: adjustment }));
  const invalid = await run({ ...docs, [path + '/adjustments/A']: { ...adjustment, effectiveDate: '' } });
  assert.ok(invalid.issues.some(i => i.group === 'A09-2' && i.field === 'effectiveDate' && i.severity === 'CRITICAL'));
});

test('A09-2 live cash summary wins in either order, a historical snapshot cannot replace or mask it', async () => {
  const docs = { ...base, [path]: { ...period, status: 'paid', balance: 0, amountPaid: 500000 }, 'payments/P1': payment };
  const legacy = { 'monthlySummaries/finance_2026-10': { domain: 'finance', monthKey: '2026-10', metrics: { revenue: 1 } } };
  const live = { 'monthlySummaries/2026-10-finance': cash };
  ok(await run({ ...docs, ...live, ...legacy }));
  ok(await run({ ...docs, ...legacy, ...live }));
  assert.deepEqual(codes(await run({ ...docs, ...legacy })), ['MISSING_CASH_SUMMARY']);
  const bad = await run({ ...docs, 'monthlySummaries/2026-10-finance': { ...cash, paymentTotal: null }, ...legacy });
  assert.deepEqual(bad.issues.map(i => [i.code, i.field, i.severity]), [['CASH_SUMMARY_MISMATCH', 'paymentTotal', 'CRITICAL']]);
});

test('Default audit skips rental reads, checks and groups, including shared summaries and slot phones', async () => {
  const docs = { ...base, ...rental, 'rentalSlots/A': { ...slot, phone: 912345678 },
    'rentalSlots/A/scheduleRules/duplicate': rule, 'rentalPeriods/A_2026-05': mayPeriod,
    'monthlySummaries/rental_2026-05': { ...maySummary, monthKey: 'invalid' } };
  const { db, reads, refused } = mockFirestore(docs);
  const report = await runHealthCheck(db, today);
  ok(report);
  assert.deepEqual(refused, []);
  assert.deepEqual(reads.filter(name => /rental|scheduleRules/i.test(name)), []);
  assert.equal(report.counts.monthlySummaries, 0);
  assert.doesNotMatch(JSON.stringify(report.counts), /rental|scheduleRules/i);
  assert.deepEqual(report.groups.map(g => g.group), ['A08-1', 'A08-2', 'A08-3', 'A09-1', 'A09-2', 'CORE']);
  const options = parseOptions(['--emulator', '--include-rental'], {})!;
  assert.equal(options.includeRental, true);
  const full = await runHealthCheck(db, today, options);
  assert.equal(full.groups.length, 8);
  assert.equal(full.counts.monthlySummaries, 1);
  for (const code of ['PHONE_TYPE', 'SCHEDULE_CONFLICT', 'STALE_RENTAL_RECEIVABLE', 'INVALID_MONTH']) {
    assert.ok(codes(full).includes(code), code);
  }
  assert.doesNotMatch(JSON.stringify(full), /912345678/);
});

test('A10-1 exact weekday inside bounded intersection, touching times, same and different slots, no period required', async () => {
  const other = 'rentalSlots/B/scheduleRules/r';
  const docs = { ...rental, 'rentalSlots/B': { ...slot, startDate: '2026-04-22', endDate: '2026-04-27' }, [other]: rule };
  ok(await withRental(docs)); // Wed–Mon, no Tuesday.
  ok(await withRental({ ...docs, 'rentalSlots/B': slot, [other]: { ...rule, startTime: '10:00', endTime: '11:00' } }));
  ok(await withRental({ ...docs, 'rentalSlots/B': { ...slot, startDate: '2026-05-01', endDate: '2026-06-30' } }));
  assert.deepEqual(codes(await withRental({ ...docs, 'rentalSlots/B': { ...docs['rentalSlots/B'], endDate: '2026-04-28' } })), ['SCHEDULE_CONFLICT']);
  assert.deepEqual(codes(await withRental({ ...rental, 'rentalSlots/A/scheduleRules/x': rule })), ['SCHEDULE_CONFLICT']);
});

test('A10-2 shorten to April, detect dangling May and wrong summary, preserve frozen or correctly cleared periods', async () => {
  const docs = { ...rental, 'rentalPeriods/A_2026-05': mayPeriod, 'monthlySummaries/rental_2026-05': maySummary };
  assert.deepEqual(codes(await withRental(docs)), ['STALE_RENTAL_RECEIVABLE']);
  assert.ok(codes(await withRental({ ...docs, 'monthlySummaries/rental_2026-05': { ...maySummary, totalSessions: 8 } })).includes('SUMMARY_MISMATCH'));
  assert.ok(codes(await withRental({ ...rental, 'rentalPeriods/A_2026-05': mayPeriod })).includes('MISSING_SUMMARY'));
  ok(await withRental({ ...docs, 'rentalPeriods/A_2026-05': { ...mayPeriod, frozen: true, amountPaid: 540000, balance: 0, status: 'paid' },
    'rentalPayments/P': { ...may, amount: 540000, status: 'confirmed', periodId: 'A_2026-05' },
    'monthlySummaries/rental_2026-05': { ...maySummary, amountPaid: 540000, balance: 0 } }));
  ok(await withRental({ ...docs, 'rentalPeriods/A_2026-05': { ...mayPeriod, plannedSessions: 0, billableSessions: 0, amountDue: 0, balance: 0, status: 'paid' },
    'monthlySummaries/rental_2026-05': { ...maySummary, totalSessions: 0, amountDue: 0, balance: 0 } }));
});

test('A10-2 shortening within the month changes occurrences and amount due', async () => {
  const partial = { ...rental, 'rentalSlots/A': { ...slot, endDate: '2026-04-14' },
    'rentalPeriods/A_2026-04': { ...mayPeriod, monthKey: '2026-04', unitPrice: 60000, dueDate: '2026-04-28' } };
  const r = await withRental(partial);
  assert.equal(r.issues.find(i => i.field === 'plannedSessions')?.expected, 2);
  assert.equal(r.issues.find(i => i.field === 'amountDue')?.expected, 120000);
});

test('CORE validates raw phones and dates without leaking their values', async () => {
  const r = await run({ ...base, 'students/S': { ...student, dob: '31/02/2008', studentPhone: 912345678, parentPhone: '912345678' } });
  assert.deepEqual(codes(r).sort(), ['INVALID_DATE', 'PHONE_PREFIX', 'PHONE_TYPE']);
  assert.doesNotMatch(JSON.stringify(r), /912345678|31\/02/);
  ok(await run({ ...base, 'teachers/T': { dob: '2000-02-29T00:00:00Z', phone: '+84912345678', startDate: '1704067200000' } }));
  assert.deepEqual(codes(await run({ ...base, 'enrollments/E': { ...entry, startDate: '15/06/2026' } })), ['STUDENT_360_DATE_FORMAT']);
});

test('CORE checks daily enrollments, inactive opens, duplicates and Student 360 events and regular attendance', async () => {
  const lesson = { classId: 'D', businessDate: '2026-09-30', status: 'recorded', startTime: '09:00' };
  const docs = { ...base, 'classes/D': { status: 'active' }, 'enrollments/E': { ...entry, startDate: '2026-10-01' },
    'enrollments/old': { ...entry, classId: 'D', status: 'closed', endDate: '2026-09-30' },
    'studentHistory/S/events/J': { classId: 'D', date: '2026-09-30' }, 'lessonSessions/L': lesson,
    'lessonSessions/L/attendance/S': { studentId: 'S', attendanceType: 'regular' } };
  ok(await run(docs));
  const r = await run({ ...docs, 'students/S': { ...student, currentClassId: 'D' },
    'studentHistory/S/events/J': { classId: 'D', date: '2026-10-01' },
    'lessonSessions/L': { ...lesson, businessDate: '2026-10-01' }, 'lessonSessions/dup': { ...lesson, businessDate: '2026-10-01' } });
  assert.deepEqual(codes(r).sort(), ['DUPLICATE_LESSON', 'ROSTER_MISMATCH', 'STUDENT_360_ROSTER_MISMATCH', 'STUDENT_360_ROSTER_MISMATCH']);
  assert.deepEqual(codes(await run({ ...base, 'students/S': { ...student, status: 'inactive' }, 'enrollments/dup': entry })).sort(),
    ['INACTIVE_OPEN_ENROLLMENT', 'INACTIVE_OPEN_ENROLLMENT', 'OVERLAPPING_ENROLLMENTS']);
});

test('CORE distinguishes imported enrollment edits from regular wrong-class marks and genuine extras', async () => {
  const markPath = 'lessonSessions/L/attendance/S';
  const imported = { migrationBatchId: 'batch', updatedAt: '2026-08-01T00:00:00Z' };
  const lesson = { ...imported, classId: 'D', status: 'recorded', businessDate: '2026-07-01' };
  const mark = { ...imported, studentId: 'S', attendanceType: 'regular', enrollmentId: 'E' };
  const enrollment = { ...entry, source: 'migration', updatedAt: '2026-09-01T00:00:00Z' };
  const docs = { ...base, 'classes/D': {}, 'lessonSessions/L': lesson, [markPath]: mark, 'enrollments/E': enrollment };
  const r = await run(docs);
  assert.deepEqual(r.issues.map(i => [i.code, i.severity]), [['STUDENT_360_HISTORICAL_CLASS_DRIFT', 'WARNING']]);
  for (const change of [{ enrollmentId: 'other' }, { migrationBatchId: 'other' }, { updatedAt: enrollment.updatedAt }]) {
    const bad = await run({ ...docs, [markPath]: { ...mark, ...change } });
    assert.deepEqual(bad.issues.map(i => [i.code, i.severity]), [['STUDENT_360_ROSTER_MISMATCH', 'CRITICAL']]);
  }
  ok(await run({ ...docs, [markPath]: { ...mark, attendanceType: 'extra' } }));
  assert.deepEqual(codes(await run({ ...docs, [markPath]: { ...mark, attendanceType: 'extra', studentId: 'X' } })),
    ['INVALID_ATTENDANCE_LINK']);
});

test('CORE a transfer link explains the class but cannot move its effective date or bridge a resume gap', async () => {
  const lesson = { classId: 'C', status: 'recorded', businessDate: '2026-09-29' };
  const docs = { 'students/S': student, 'classes/C': {}, 'classes/D': {}, 'lessonSessions/L': lesson,
    'lessonSessions/L/attendance/S': { studentId: 'S', attendanceType: 'regular' },
    'enrollments/old': { ...entry, classId: 'D', status: 'closed', endDate: '2026-09-30' },
    'enrollments/E': { ...entry, startDate: '2026-10-01', previousEnrollmentId: 'old', source: 'transfer' } };
  for (const session of [lesson, { ...lesson, classId: 'D', businessDate: '2026-10-01' }]) {
    const r = await run({ ...docs, 'lessonSessions/L': session });
    assert.deepEqual(r.issues.map(i => [i.code, i.severity]), [['STUDENT_360_TRANSFER_DATE_MISMATCH', 'CRITICAL']]);
  }
  const gap = { ...docs, 'students/S': { ...student, status: 'inactive', endDate: '2026-10-10' },
    'enrollments/old': { ...entry, status: 'closed', endDate: '2026-08-08' },
    'enrollments/E': { ...docs['enrollments/E'], source: 'resume', status: 'closed', endDate: '2026-10-10' } };
  for (const businessDate of ['2026-08-10', '2026-10-11']) {
    const r = await run({ ...gap, 'lessonSessions/L': { ...lesson, businessDate } });
    assert.deepEqual(r.issues.map(i => [i.code, i.severity]), [['STUDENT_360_ROSTER_MISMATCH', 'CRITICAL']]);
  }
  ok(await run({ ...gap, 'lessonSessions/L': { ...lesson, businessDate: '2026-08-08' } }));
});

test('CLI guard, local JSON, terminal levels and exit codes', async () => {
  assert.throws(() => parseOptions([], {}), /--project/);
  assert.throws(() => parseOptions(['--project', 'production'], { FIRESTORE_EMULATOR_HOST: 'localhost:8080' }));
  assert.throws(() => parseOptions(['--emulator', '--project', 'production'], {}));
  assert.throws(() => parseOptions(['--emulator'], { FIRESTORE_EMULATOR_HOST: 'example.org:8080' }));
  assert.throws(() => parseOptions(['--emulator', '--apply'], {}));
  assert.throws(() => parseOptions(['--emulator', '--out', 'wrong.txt'], {}));
  assert.equal(parseOptions(['--project', 'staging'], {})?.projectId, 'ltnk-staging-20260715');
  const dir = mkdtempSync(join(tmpdir(), 'nk-health-'));
  const out = join(dir, 'report.json');
  try {
    const options = parseOptions(['--emulator', '--out', out], {})!;
    const lines: string[] = [];
    for (const [index, docs] of [base, {}, { ...base, 'students/S': { ...student, parentPhone: 912345678 } }].entries()) {
      const r = await run(docs);
      assert.equal(outputReport(r, options, line => lines.push(line)), index);
      const saved = JSON.parse(readFileSync(out, 'utf8'));
      assert.equal(saved.status, ['OK', 'WARNING', 'CRITICAL'][index]);
      assert.equal(saved.readOnly, true);
      assert.equal(saved.groups.length, 6);
      assert.equal(saved.includeRental, false);
      assert.equal(options.includeRental, false);
      assert.ok(lines.some(line => line.startsWith('[' + saved.status + '] Firestore')));
    }
    assert.doesNotMatch(lines.join('\n'), /912345678/);
  } finally {
    if (existsSync(out)) unlinkSync(out);
    rmdirSync(dir);
  }
});

const production = { projectId: 'ltnk-prod-20260728', emulator: false };
test('review registry is finite and has no duplicates or wildcards', () => {
  const hashes = Object.values(reviewed).flat();
  assert.equal(hashes.length, 65);
  assert.equal(new Set(hashes).size, 65);
  assert.ok(hashes.every(h => /^[0-9a-f]{64}$/.test(h)));
  assert.equal(reviewed.STUDENT_360_TRANSFER_DATE_MISMATCH.length, 28);
  assert.equal(reviewed.STUDENT_360_ROSTER_MISMATCH.length, 24);
  assert.equal(reviewed.STUDENT_360_HISTORICAL_CLASS_DRIFT.length, 7);
});

test('history matches one exact Production occurrence only and strict always exposes it', () => {
  const issue: Issue = { group: 'CORE', severity: 'CRITICAL', code: 'STUDENT_360_ROSTER_MISMATCH',
    path: 'lessonSessions/L/attendance/S', field: 'enrollments', expected: 1, actual: 0 };
  const data = {
    attendance: [{ id: 'S', path: issue.path, studentId: 'S', attendanceType: 'regular', status: 'present' }],
    lessonSessions: [{ id: 'L', path: 'lessonSessions/L', businessDate: '2026-06-14', classId: 'C' }],
    enrollments: [{ ...entry, id: 'E', path: 'enrollments/E' }],
  } as unknown as Data;
  const registry = { [issue.code]: [evidenceHash(issue, data)!] };
  const classify = (options: Parameters<typeof classifyHistory>[2], rows = data) =>
    classifyHistory([issue], rows, options, registry);
  assert.equal(classify(production).exceptions.length, 1);
  const strict = parseOptions(['--project', 'production', '--strict'], {})!;
  for (const options of [strict, {}, { projectId: 'ltnk-staging-20260715' }, { ...production, emulator: true }]) {
    assert.deepEqual(classify(options).pending, [issue]);
  }
  const other = { ...issue, path: 'lessonSessions/N/attendance/S' };
  data.attendance.push({ ...data.attendance[0], path: other.path });
  data.lessonSessions.push({ ...data.lessonSessions[0], id: 'N', path: 'lessonSessions/N' });
  assert.deepEqual(classifyHistory([issue, issue, other], data, production, registry).pending, [issue, other]);
  for (const mutate of [
    (d: Data) => d.attendance[0].status = 'absent',
    (d: Data) => d.lessonSessions[0].businessDate = '2026-06-13',
    (d: Data) => d.lessonSessions[0].classId = 'D',
    (d: Data) => d.enrollments[0].startDate = '2026-06-17',
  ]) {
    const changed = structuredClone(data);
    mutate(changed);
    assert.deepEqual(classify(production, changed).pending, [issue]);
  }
});

test('reviewed fee anomaly does not waive changes to money, agreement, receipts or severity', () => {
  const issue: Issue = { group: 'A09-2', severity: 'WARNING', code: 'MISSING_FEE_HISTORY', path };
  const data = { periods: [{ ...period, id: 'P', path, adjustments: [] }],
    tuitionAgreements: [{ ...agreement, id: 'RATE-abc', path: 'tuitionAgreements/RATE-abc' }],
    payments: [{ ...payment, id: 'P1', path: 'payments/P1' }], financeAdjustments: [] } as unknown as Data;
  const registry = { [issue.code]: [evidenceHash(issue, data)!] };
  const pending = (d: Data, finding = issue) => classifyHistory([finding], d, production, registry).pending.length;
  assert.equal(pending(data), 0);
  assert.equal(pending(data, { ...issue, severity: 'CRITICAL' }), 1);
  for (const mutate of [
    (d: Data) => d.periods[0].balance = 1,
    (d: Data) => d.tuitionAgreements[0].amount = 123,
    (d: Data) => d.payments[0].amount = 456,
    (d: Data) => d.financeAdjustments.push({ ...refund, id: 'R', path: 'financeAdjustments/R' }),
  ]) {
    const changed = structuredClone(data);
    mutate(changed);
    assert.equal(pending(changed), 1);
  }
});

test('new Production issue remains actionable in JSON and exit status', async () => {
  const options = parseOptions(['--project', 'production'], {})!;
  const r = await runHealthCheck(mockFirestore({ ...base,
    'lessonSessions/new': { classId: 'C', status: 'recorded', businessDate: '2026-06-14' },
    'lessonSessions/new/attendance/S': { studentId: 'S', attendanceType: 'regular', status: 'present' },
  }).db, today, options);
  assert.deepEqual(r.exceptions, []);
  assert.equal(r.raw.critical, 1);
  assert.equal(r.critical, 1);
  assert.equal(outputReport(r, options, () => {}), 2);
});
