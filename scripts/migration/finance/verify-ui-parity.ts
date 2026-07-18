import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

import type { GasFinanceSnapshot } from '../../../functions/src/finance/migration';
import { getTuitionAccountState } from '../../../src/measures';
import type { ClassRecord, Payment, Student, TeachingLog } from '../../../src/types';

const require = createRequire(import.meta.url);
const { buildFinanceMigrationPlan } = require('../../../functions/lib/finance/migration.js') as typeof import('../../../functions/src/finance/migration');

const argv = process.argv.slice(2); const index = argv.indexOf('--snapshot');
if (index < 0 || !argv[index + 1]) throw new Error('Cần --snapshot <path>.');
const snapshot = JSON.parse(readFileSync(resolve(argv[index + 1]), 'utf8')) as GasFinanceSnapshot;
const plan = buildFinanceMigrationPlan(snapshot);
const uiClasses = snapshot.classes.map(row => ({
  'Mã Lớp': String(row.MaLop || row.classId || ''),
  'Buổi 1': String(row.Buoi1 || row['Buổi 1'] || ''),
  'Buổi 2': String(row.Buoi2 || row['Buổi 2'] || ''),
  'Buổi 3': String(row.Buoi3 || row['Buổi 3'] || ''),
})) as unknown as ClassRecord[];
const accounts = snapshot.students.map(student => getTuitionAccountState({
  student: student as unknown as Student,
  classes: uiClasses,
  payments: snapshot.payments as unknown as Payment[],
  tlogs: snapshot.lessons as unknown as TeachingLog[],
  baseTuition: snapshot.baseTuition,
  asOfTs: new Date(snapshot.capturedAt).getTime(),
}));
const expected = {
  tuitionAccountCount: accounts.length,
  tuitionCycleCount: accounts.reduce((sum, account) => sum + account.cycles.length, 0),
  dueAccountCount: accounts.filter(account => account.status === 'due').length,
  overdueAccountCount: accounts.filter(account => account.status === 'overdue').length,
  needsReviewAccountCount: accounts.filter(account => account.status === 'needs_review').length,
  noScheduleAccountCount: accounts.filter(account => account.status === 'no_schedule').length,
  inactiveAccountCount: accounts.filter(account => account.status === 'inactive').length,
  notStartedAccountCount: accounts.filter(account => account.status === 'not_started').length,
  paidCycleCount: accounts.reduce((sum, account) => sum + account.paidCycleCount, 0),
  collectibleCycleCount: accounts.reduce((sum, account) => sum + account.unpaidCollectibleCycles.length, 0),
  attendanceSessionCount: accounts.reduce((sum, account) => sum + account.attendanceCount, 0),
  outstandingTotal: accounts.reduce((sum, account) => sum + account.totalOutstandingAmount, 0),
};
const actual = Object.fromEntries(Object.keys(expected).map(key => [key, plan.reconciliation[key as keyof typeof expected]]));
if (JSON.stringify(actual) !== JSON.stringify(expected)) {
  const accountDocuments = new Map(plan.documents.filter(item => /^tuitionAccounts\/[^/]+$/.test(item.path)).map(item => [item.path.split('/')[1], item]));
  const cycleDocuments = plan.documents.filter(item => item.path.includes('/cycles/'));
  const deltas = accounts.map(account => {
    const studentId = String(account.student.id || '');
    const migratedAttendance = cycleDocuments.filter(item => item.path.startsWith(`tuitionAccounts/${studentId}/cycles/`)).reduce((sum, item) => sum + Number(item.data.progress || 0), 0);
    return { refHash: createHash('sha256').update(`student:${studentId}`).digest('hex').slice(0, 16), ui: account.attendanceCount, migrated: migratedAttendance, uiStatus: account.status, migratedStatus: String(accountDocuments.get(studentId)?.data.status || '') };
  }).filter(item => item.ui !== item.migrated || item.uiStatus !== item.migratedStatus);
  console.error(JSON.stringify({ parityMismatchCount: deltas.length, deltas }, null, 2));
}
assert.deepEqual(actual, expected);
console.log(`Finance UI parity ok: accounts=${expected.tuitionAccountCount} cycles=${expected.tuitionCycleCount} collectible=${expected.collectibleCycleCount} outstanding=${expected.outstandingTotal}`);
