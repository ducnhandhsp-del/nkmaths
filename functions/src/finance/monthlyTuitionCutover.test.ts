import assert from 'node:assert/strict';

import { compareFinanceDocumentFingerprints, cutoverDocumentMatches, financeDocumentChecksum, financeDocumentFingerprints, planMonthlyTuitionCutover } from './monthlyTuitionCutover';
import { isAgreementPeriodBoundary } from './monthlyTuition';

const agreements = [
  { id: 'AGR-10', studentId: 'HS10', amount: 2_000_000, label: 'Kèm riêng', effectiveFrom: '2026-08-10', anchorDay: 10, status: 'active' },
  { id: 'AGR-01', studentId: 'HS01', amount: 600_000, label: 'Theo thỏa thuận', effectiveFrom: '2026-06-01', anchorDay: 1, status: 'active' },
];
const students = [{ id: 'HS10', status: 'active' }, { id: 'HS01', status: 'active' }];

const midMonth = planMonthlyTuitionCutover({ cutoverDate: '2026-08-10', asOfDate: '2026-09-15', agreements: agreements.slice(0, 1), students });
assert.deepEqual(midMonth.documents.map(item => item.data.periodStart), ['2026-08-10', '2026-09-10']);
assert.equal(midMonth.documents[0].data.originalAmountDue, 2_000_000);
assert.equal(midMonth.documents[0].data.periodEndExclusive, '2026-09-10');
assert.equal(isAgreementPeriodBoundary('2026-01-31', 31, '2026-02-28'), true);
assert.equal(isAgreementPeriodBoundary('2026-01-31', 31, '2026-03-31'), true);
assert.equal(isAgreementPeriodBoundary('2026-01-31', 31, '2026-02-15'), false);

const anchored = planMonthlyTuitionCutover({ cutoverDate: '2026-08-10', asOfDate: '2026-09-15', agreements: agreements.slice(1), students });
assert.deepEqual(anchored.documents.map(item => item.data.periodStart), ['2026-09-01']);
const rerun = planMonthlyTuitionCutover({ cutoverDate: '2026-08-10', asOfDate: '2026-09-15', agreements: agreements.slice(1), students });
assert.equal(anchored.planHash, rerun.planHash, 'same cutover input creates a stable approval hash');
const reordered = planMonthlyTuitionCutover({ cutoverDate: '2026-08-10', asOfDate: '2026-09-15', agreements: [...agreements].reverse(), students });
const originalOrder = planMonthlyTuitionCutover({ cutoverDate: '2026-08-10', asOfDate: '2026-09-15', agreements, students });
assert.equal(originalOrder.planHash, reordered.planHash, 'Firestore query order does not change the approval hash');
const changedRoster = planMonthlyTuitionCutover({ cutoverDate: '2026-08-10', asOfDate: '2026-09-15', agreements: agreements.slice(1), students: [...students, { id: 'HS-UNREVIEWED', status: 'active' }] });
assert.notEqual(anchored.planHash, changedRoster.planHash, 'new unreviewed students invalidate the previous approval hash');
const enrollmentEnd = planMonthlyTuitionCutover({
  cutoverDate: '2026-08-10', asOfDate: '2026-09-15',
  agreements: [agreements[0]],
  students: [{ id: 'HS10', status: 'active', startDate: '10/08/2026', endDate: '25/08/2026' }],
});
assert.equal(enrollmentEnd.documents.length, 1, 'periods after the enrollment end date are not generated');
assert.equal(enrollmentEnd.documents[0].data.status, 'reviewRequired', 'partial final periods need an explicit owner decision');
const badStart = planMonthlyTuitionCutover({ cutoverDate: '2026-08-10', asOfDate: '2026-09-15', agreements: [agreements[0]], students: [{ id: 'HS10', status: 'active', startDate: '15/08/2026' }] });
assert.equal(badStart.documents.length, 0, 'agreement before enrollment is not auto-billed');
assert.equal(badStart.conflicts[0].code, 'AGREEMENT_PRECEDES_ENROLLMENT');
const changeOfRate = planMonthlyTuitionCutover({
  cutoverDate: '2026-07-01', asOfDate: '2026-09-15',
  agreements: [
    { id: 'AGR-OLD', studentId: 'HS10', amount: 1_500_000, label: 'Mức cũ', effectiveFrom: '2026-06-10', effectiveUntil: '2026-08-10', anchorDay: 10, status: 'closed' },
    { id: 'AGR-NEW', studentId: 'HS10', amount: 2_000_000, label: 'Mức mới', effectiveFrom: '2026-08-10', anchorDay: 10, status: 'active' },
  ], students: [{ id: 'HS10', status: 'active', startDate: '2026-06-10' }],
});
assert.equal(changeOfRate.documents.length, 3, 'closed agreement versions are used to fill periods up to the new rate boundary');
assert.equal(changeOfRate.conflicts.length, 0, 'rate changes on a period boundary do not overlap');
const midPeriodRateChange = planMonthlyTuitionCutover({
  cutoverDate: '2026-08-10', asOfDate: '2026-08-20',
  agreements: [
    { id: 'AGR-OLD', studentId: 'HS10', amount: 1_500_000, label: 'Mức cũ', effectiveFrom: '2026-06-10', effectiveUntil: '2026-08-15', anchorDay: 10, status: 'closed' },
    { id: 'AGR-NEW', studentId: 'HS10', amount: 2_000_000, label: 'Mức mới', effectiveFrom: '2026-08-15', anchorDay: 15, status: 'active' },
  ], students: [{ id: 'HS10', status: 'active', startDate: '2026-06-10' }],
});
assert(midPeriodRateChange.conflicts.some(item => item.code === 'OVERLAPPING_SERVICE_PERIODS'), 'mid-period agreement changes block overlapping generated obligations');
assert.equal(cutoverDocumentMatches(anchored.documents[0].data, { ...anchored.documents[0].data, amountPaid: 100 }), true);
assert.equal(cutoverDocumentMatches(anchored.documents[0].data, { ...anchored.documents[0].data, amountDue: 1 }), false, 'different payable amount blocks idempotent reuse');
assert.notEqual(financeDocumentChecksum([{ path: 'payments/p1', data: { amount: 100 } }]), financeDocumentChecksum([{ path: 'payments/p1', data: { amount: 200 } }]));
assert.deepEqual(compareFinanceDocumentFingerprints(
  financeDocumentFingerprints([{ path: 'payments/p1', data: { amount: 100 } }, { path: 'expenses/e1', data: { amount: 50 } }]),
  financeDocumentFingerprints([{ path: 'payments/p1', data: { amount: 120 } }, { path: 'payments/p2', data: { amount: 90 } }]),
), { missing: ['expenses/e1'], added: ['payments/p2'], changed: ['payments/p1'], matched: 0, expectedCount: 2, actualCount: 2 });

console.log('monthly tuition cutover tests passed');
