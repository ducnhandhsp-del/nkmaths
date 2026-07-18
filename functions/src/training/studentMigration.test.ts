import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import {
  buildStudentDeploymentApprovalHash,
  buildStudentMigrationPlan,
  sanitizedStudentMigrationReport,
  type GasStudentSnapshot,
} from './studentMigration';

const students = [
  {
    id: 'HS053', name: 'Nguyễn An', dob: '14/06/2012', branch: 'Cơ sở 1', grade: '8', school: 'THCS A',
    parentName: 'Phụ huynh A', parentPhone: '0900000001', studentPhone: '0123000000', address: 'Địa chỉ A',
    academicLevel: 'Khá', goal: '8 điểm', supportNeeded: 'Hình học', classId: 'L8-A', startDate: '14/06/2026',
    status: 'active', notes: 'Ghi chú riêng', facebookUrl: 'https://example.test/private',
    createdAt: '2026-06-14T00:00:00.000Z', updatedAt: '2026-07-18T00:00:00.000Z',
  },
  { id: 'HS054', name: 'Trần Bình', startDate: '2026-06-15', endDate: '2026-07-10', status: 'inactive' },
];
const snapshot: GasStudentSnapshot = {
  contractVersion: 'student-gas-snapshot-v1',
  snapshotId: 'students-fixture-001',
  capturedAt: '2026-07-18T00:00:00.000Z',
  sourceChecksum: createHash('sha256').update(JSON.stringify(students)).digest('hex'),
  students,
};

const plan = buildStudentMigrationPlan(snapshot);
assert.equal(plan.reconciliation.canApply, true);
assert.equal(plan.reconciliation.sourceRowCount, 2);
assert.equal(plan.reconciliation.targetDocumentCount, 2);
assert.equal(plan.reconciliation.activeCount, 1);
assert.equal(plan.reconciliation.inactiveCount, 1);
assert.equal(plan.documents[0].path, 'students/HS053');
assert.equal(plan.documents[0].data.startDate, '2026-06-14');
assert.equal(plan.documents[0].data.dob, '2012-06-14');
assert.equal(plan.documents[0].data.parentPhone, '0900000001');
assert.equal(plan.documents[0].data.studentPhone, '0123000000');
assert.equal(plan.documents[0].data.currentClassId, 'L8-A');
assert.match(String(plan.documents[0].data.sourceContentHash), /^[a-f0-9]{64}$/);
assert.match(plan.planHash, /^[a-f0-9]{64}$/);
assert.notEqual(
  buildStudentDeploymentApprovalHash(plan.planHash, 'dev', 'ltnk-dev-20260715'),
  buildStudentDeploymentApprovalHash(plan.planHash, 'staging', 'ltnk-staging-20260715'),
);
const sanitized = JSON.stringify(sanitizedStudentMigrationReport(plan));
for (const pii of ['Nguyễn An', '0900000001', 'Địa chỉ A', 'example.test']) assert.equal(sanitized.includes(pii), false);

const invalid = buildStudentMigrationPlan({
  ...snapshot,
  snapshotId: 'students-invalid',
  students: [
    { id: 'HS001', name: 'A', startDate: '01/06/2026', status: 'active' },
    { id: 'hs001', name: 'B', startDate: '02/06/2026', status: 'active' },
    { id: 'HS002', name: 'C', startDate: '03/06/2026', status: 'inactive' },
  ],
});
assert.equal(invalid.reconciliation.canApply, false);
assert.equal(invalid.issues.some(issue => issue.code === 'DUPLICATE_ID'), true);
assert.equal(invalid.issues.some(issue => issue.code === 'INACTIVE_END_DATE_MISSING'), true);

console.log('firebase student migration plan tests ok');
