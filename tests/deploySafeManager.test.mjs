import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MANAGER_FUNCTIONS, managerFunctionNames } from '../scripts/firebase-ready/deploy-safe.mjs';

const expected = [
  'systemGetCapabilities', 'trainingWrite', 'operationsWrite', 'scoresWrite', 'financeWrite', 'reportsWrite',
  'studentHistory', 'studentAttentionSettings', 'studentAttentionWorkflow', 'studentMonthlyDrafts',
  'studentReportAction', 'studentMonthlyRun', 'tuitionPeriodSweep', 'tuitionMonthEndSnapshot',
];
const source = expected.map(name => 'exports.' + name + ' = (0, ' +
  (name.startsWith('tuition') ? 'scheduler_1.onSchedule' : 'https_1.onCall') + ')({});').join('\n');

test('Manager uses only explicit active targets even when the package has other exports', () => {
  assert.equal(MANAGER_FUNCTIONS, expected.map(name => 'functions:' + name).join(','));
  const other = ['rentalCreateSlot', 'rentalIntegritySweep', 'studentAttentionWeekly', 'studentMonthlyAutoDrafts',
    'getOnlineExamAccess', 'issueOnlineExamTicket', 'foundationHealth', 'futureHandler'];
  const bundle = source + other.map(name => '\nexports.' + name + ' = (0, https_1.onCall)({});').join('');
  assert.deepEqual(managerFunctionNames(bundle), expected);
});

test('Manager fails closed if a selected handler is missing or only declared', () => {
  for (const name of expected) {
    const missing = source.replace('exports.' + name + ' = ', 'exports.' + name + ' = void 0; ');
    assert.throws(() => managerFunctionNames(missing), /14 Functions/);
  }
});
