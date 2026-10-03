import assert from 'node:assert/strict';

import { initialPaymentAmount, selectedPeriodPaymentAmount } from '../src/ModalFinance';
import { toDebtActionStatus } from '../src/FinanceTab';
import { getTuitionPeriodMonth } from '../src/monthlyTuition';
import { mapFirebasePayment } from '../src/data/adapters/firebase/adminDataBridge';
import { txPayments } from '../src/useAppData';
import { getPaymentCollectorName, getPaymentReceiptPeriod, getPaymentTuitionPeriod } from '../src/measures';

const canonical = {
  id: 'TEST-CROSS-MONTH', receiptNumber: 'TEST-CROSS-MONTH', studentId: 'TEST-STUDENT',
  paidDate: '2026-10-03', tuitionMonth: 9, tuitionYear: 2026,
  collectorName: 'Người thu lịch sử', status: 'confirmed', amount: 600000, version: 2,
  documentSnapshot: { collectorName: 'Tên snapshot cũ', tuitionMonth: 9, tuitionYear: 2026 },
};
const mapped = txPayments([mapFirebasePayment(canonical)], [])[0];
assert.equal(mapped.collector, canonical.collectorName, 'canonical collector survives bridge and app transform');
assert.equal(getPaymentCollectorName(mapped), canonical.collectorName, 'confirmed edit initialization preserves collector');
assert.deepEqual(getPaymentTuitionPeriod(mapped), { m: 9, y: 2026 }, 'tuition display uses attributed month');
assert.deepEqual(getPaymentReceiptPeriod(mapped), { m: 10, y: 2026 }, 'cash filtering stays on receipt month');
assert.equal(getPaymentCollectorName(txPayments([mapFirebasePayment({ ...canonical, collectorName: '' })], [])[0]), '', 'explicit empty collector does not revive snapshot');
assert.equal(getPaymentCollectorName(txPayments([mapFirebasePayment({ ...canonical, collectorName: undefined })], [])[0]), 'Tên snapshot cũ', 'missing canonical collector falls back to snapshot');
assert.equal(getPaymentCollectorName({ documentSnapshot: { collectorName: 'Tên cache cũ' } }), 'Tên cache cũ', 'older cached payment supports snapshot fallback');

assert.equal(selectedPeriodPaymentAmount({ balance: 500_000, amountDue: 500_000 }), 500_000, 'personal agreement amount is used for an unpaid period');
assert.equal(initialPaymentAmount({ soTien: 500_000 }, 600_000), 500_000, 'a personal amount is not replaced by the class default');
assert.equal(initialPaymentAmount({ isAdditionalReceipt: true, soTien: 0 }, 600_000), '', 'a fully paid period requires manual amount entry');
assert.equal(initialPaymentAmount({ periodSelectionRequired: true }, 600_000), '', 'a period chooser draft does not receive a class default');
assert.equal(selectedPeriodPaymentAmount({ balance: 0, amountDue: 500_000 }), '', 'a fully paid period is never filled from class tuition');
assert.equal(selectedPeriodPaymentAmount({ balance: 200_000, amountDue: 500_000 }), 200_000, 'a partially paid period defaults to its remaining balance');
assert.equal(toDebtActionStatus('unpaid'), 'due', 'an unpaid monthly period exposes the collect action');
assert.equal(toDebtActionStatus('partial'), 'due', 'a partially paid monthly period exposes the collect action');
assert.equal(toDebtActionStatus('paid'), 'paid', 'a paid monthly period exposes the receipt/additional receipt action');
assert.deepEqual(getTuitionPeriodMonth({ periodEndExclusive: '2026-07-15' }), { m: 7, y: 2026 }, '15/06-14/07 belongs to T7');
assert.deepEqual(getTuitionPeriodMonth({ periodEndExclusive: '2026-09-10' }), { m: 9, y: 2026 }, '10/08-09/09 belongs to T9');
assert.deepEqual(getTuitionPeriodMonth({ periodEndExclusive: '2026-07-15', tuitionMonth: 8, tuitionYear: 2026 }), { m: 8, y: 2026 }, 'explicit period metadata is authoritative after migration');

console.log('finance payment UI amount tests passed');
