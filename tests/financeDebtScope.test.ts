import assert from 'node:assert/strict';
import { buildFinanceDebtScope, isCollectibleDebt, hasActionableFinanceReview } from '../src/financeDebtScope';

const students = [{ id: 'S1', name: 'An', status: 'active', startDate: '2026-08-15' }, { id: 'S2', name: 'Bình', status: 'active', startDate: '2026-08-15' }] as any;
const agreements = [{ id: 'A1', studentId: 'S1', amount: 500000, effectiveFrom: '2026-08-15', status: 'active', anchorDay: 15, version: 1 }] as any;
const periods = [
  { id: 'P9', studentId: 'S1', agreementId: 'A1', periodStart: '2026-09-15', periodEndExclusive: '2026-10-15', originalAmountDue: 500000, amountDue: 500000, status: 'paid', version: 1 },
  { id: 'P10', studentId: 'S1', agreementId: 'A1', periodStart: '2026-10-15', periodEndExclusive: '2026-11-15', originalAmountDue: 500000, amountDue: 500000, status: 'unpaid', version: 1 },
  { id: 'regular', studentId: 'S2', periodStart: '2026-09-15', periodEndExclusive: '2026-10-15', amountDue: 600000, status: 'partial', version: 1 },
] as any;
const payments = [
  { id: 'pay', studentId: 'S1', tuitionPeriodId: 'P9', amount: 500000, date: '2026-10-05', status: 'confirmed', version: 1 },
  { id: 'partial', studentId: 'S2', tuitionPeriodId: 'regular', amount: 500000, date: '2026-09-20', status: 'confirmed', version: 1 },
] as any;
const input = { today: '2026-10-20', students, agreements, periods, payments, expenses: [] };
const september = buildFinanceDebtScope({ ...input, month: '09/2026' });
assert.equal(september.asOfDate, '2026-09-30');
assert.equal(september.rows.length, 2);
assert.equal(september.rowsByStudent.get('S1')?.[0].balance, 500000, 'October receipt cannot close historical September debt');
assert.equal(september.liveByPeriod.get('S1/P9')?.balance, 0, 'live read prevents duplicate collection from historical view');
assert.equal(september.rowsByStudent.get('S2')?.[0].balance, 100000, '500k is partial when frozen obligation is 600k');
const october = buildFinanceDebtScope({ ...input, month: '10/2026' });
assert.equal(october.rows.length, 1);
assert.equal(october.rows[0].amountDue, 500000, 'next personal-rate period stays 500k');
const all = buildFinanceDebtScope({ ...input, month: '' });
assert.equal(all.rows.filter(isCollectibleDebt).length, 2);
assert.equal(all.rows.filter(isCollectibleDebt).reduce((sum, row) => sum + row.balance, 0), 600000);
const changed = buildFinanceDebtScope({ ...input, month: '09/2026', payments: [{ ...payments[0], version: 2, updatedAt: '2026-10-06T12:00:00Z' }, payments[1]] });
assert.equal(changed.rowsByStudent.get('S1')?.[0].status, 'reviewRequired', 'edited documents cannot prove a historical value without revisions');
assert.equal(changed.rowsByStudent.get('S1')?.filter(isCollectibleDebt).length, 0);
const lateBusinessDay = buildFinanceDebtScope({ ...input, month: '09/2026', payments: [{ ...payments[0], version: 2, updatedAt: '2026-09-30T18:00:00Z' }, payments[1]] });
assert.equal(lateBusinessDay.rowsByStudent.get('S1')?.[0].status, 'reviewRequired', 'UTC evening is next business date in Vietnam');
const future = buildFinanceDebtScope({ ...input, month: '', today: '2026-10-03' });
assert.equal(future.rows.some(row => row.periodId === 'P10'), false);
const unconfigured = buildFinanceDebtScope({ ...input, month: '', periods: [] });
assert.equal(unconfigured.rows.length, 0, 'missing periods never create class-rate debt');
assert.deepEqual(unconfigured.report.studentsWithoutAgreement.map(student => student.id), ['S2']);
console.log('finance debt scope tests passed');
const reviewRow = { ...september.rows[0], requiresReview: true, status: 'reviewRequired' as const };
assert.equal(hasActionableFinanceReview([]), false, 'zero periods do not require manual acknowledgment');
assert.equal(hasActionableFinanceReview([{ ...reviewRow, balance: 0 }]), false, 'settled records do not create debt warnings');
assert.equal(hasActionableFinanceReview([{ ...reviewRow, outsideEnrollment: true }]), false, 'unbilled periods outside enrollment are not actionable debt');
assert.equal(hasActionableFinanceReview([{ ...reviewRow, amountDue: 0, balance: 0, status: 'waived' }]), false, 'no-collection period stays quiet');
assert.equal(hasActionableFinanceReview([{ ...reviewRow, status: 'cancelled' }]), false);
assert.equal(hasActionableFinanceReview([reviewRow]), true, 'unresolved positive obligation must stay visible');
assert.equal(hasActionableFinanceReview([{ ...reviewRow, balance: 0, overpayment: 100000 }]), true, 'real excess receipts must stay visible');
assert.equal(isCollectibleDebt({ ...september.rows[1], status: 'overdue' }), true, 'real prior debt remains collectible even when student has left');
const leftStudent = { ...students[1], status: 'inactive', endDate: '2026-10-15' };
const leftInput = { ...input, students: [leftStudent], periods: periods.filter((period: any) => period.studentId === leftStudent.id), payments: payments.filter((payment: any) => payment.studentId === leftStudent.id) };
const leftScope = buildFinanceDebtScope({ ...leftInput, month: '' });
assert.equal(leftScope.rows.filter(isCollectibleDebt).reduce((sum, row) => sum + row.balance, 0), 100000, 'leaving school does not erase an existing unpaid period');
const noEnrollmentScope = buildFinanceDebtScope({ ...leftInput, students: [{ ...leftStudent, endDate: '2026-09-01' }], month: '' });
assert.equal(noEnrollmentScope.rows.filter(isCollectibleDebt).length, 0);
assert.equal(hasActionableFinanceReview(noEnrollmentScope.rows), false, 'period after leaving without excess money does not need acknowledgment');
