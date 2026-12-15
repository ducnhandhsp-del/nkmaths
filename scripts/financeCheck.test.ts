import test from 'node:test';
import assert from 'node:assert/strict';
import { groupFinanceIssues, buildDataHealthReport } from '../src/measures';
import type { FinanceReconciliationSummary } from '../src/types';

test('balanced reports can still carry warnings with actionable record links', () => {
  assert.deepEqual(groupFinanceIssues(), []);
  const financeReconciliation: FinanceReconciliationSummary = {
    id: 'R1', status: 'balanced', issueCount: 2, warningCount: 2,
    checkedPaymentCount: 1, checkedCycleCount: 1, checkedAccountCount: 1,
    issues: [
      { code: 'PERIOD_BALANCE_MISMATCH', severity: 'warning', studentId: 'S1', tuitionPeriodId: 'M1' },
      { code: 'PERIOD_BALANCE_MISMATCH', severity: 'warning', studentId: 'S1', paymentId: 'P1' },
    ],
  };
  const groups = groupFinanceIssues(financeReconciliation);
  assert.equal(groups[0].count, 2);
  assert.deepEqual(groups[0].records.map(r => r.target?.type), ['finance-student', 'payment']);
  const health = buildDataHealthReport({
    students: [], classes: [], payments: [], tlogs: [],
    integrity: { financeReconciliation, counts: { duplicateLessonGroups: 0, overlappingEnrollments: 0, inactiveOpenEnrollments: 0 } },
  });
  assert.deepEqual(health.issues.filter(i => i.key.startsWith('finance-')), groups);
});
