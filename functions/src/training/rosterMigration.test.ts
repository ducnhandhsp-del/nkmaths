import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import {
  buildRosterDeploymentApprovalHash,
  buildRosterMigrationPlan,
  parseLegacyClassSchedule,
  sanitizedRosterMigrationReport,
  type GasTrainingRosterSnapshot,
} from './rosterMigration';

assert.deepEqual(parseLegacyClassSchedule('T2 17h30'), { weekday: 1, startTime: '17:30', endTime: '19:00' });
assert.deepEqual(parseLegacyClassSchedule('Thứ 7 9h'), { weekday: 6, startTime: '09:00', endTime: '10:30' });
assert.deepEqual(parseLegacyClassSchedule('CN 07:30'), { weekday: 7, startTime: '07:30', endTime: '09:00' });
assert.equal(parseLegacyClassSchedule('không hợp lệ'), null);

const source = {
  students: [{ id: 'HS001', classId: 'L8-A', status: 'active' }],
  teachers: [{ MaGV: 'GV001', HoTen: 'Giáo viên A', SDT: '0900000001', TrangThai: 'active' }],
  classes: [
    { MaLop: 'L7-A', TenLop: 'Lớp 7A', MaGV: 'GV001', TrangThai: 'finished', HocPhiMacDinh: 600000, Buoi1: 'T2 17h30', Buoi2: 'T5 17h30' },
    { MaLop: 'L8-A', TenLop: 'Lớp 8A', MaGV: 'GV001', TrangThai: 'active', HocPhiMacDinh: 600000, Buoi1: 'T3 17h30', Buoi2: 'T6 17h30' },
  ],
  enrollments: [
    { MaDangKy: 'DK001', MaHS: 'HS001', MaLop: 'L7-A', NgayVao: '01/06/2025', NgayRa: '31/05/2026', TrangThai: 'transferred' },
    { MaDangKy: 'DK002', MaHS: 'HS001', MaLop: 'L8-A', NgayVao: '01/06/2026', TrangThai: 'active' },
  ],
};
const snapshot: GasTrainingRosterSnapshot = {
  contractVersion: 'training-roster-gas-snapshot-v1',
  snapshotId: 'training-roster-fixture-001',
  capturedAt: '2026-07-18T00:00:00.000Z',
  sourceChecksum: createHash('sha256').update(JSON.stringify(source)).digest('hex'),
  ...source,
};
const plan = buildRosterMigrationPlan(snapshot);
assert.equal(plan.reconciliation.canApply, true);
assert.equal(plan.reconciliation.sourceTeacherCount, 1);
assert.equal(plan.reconciliation.targetTeacherCount, 1);
assert.equal(plan.reconciliation.targetClassCount, 2);
assert.equal(plan.reconciliation.targetEnrollmentCount, 2);
assert.equal(plan.reconciliation.activeEnrollmentCount, 1);
assert.equal(plan.reconciliation.closedEnrollmentCount, 1);
assert.equal(plan.reconciliation.resolvedTeacherLinks, 2);
assert.equal(plan.reconciliation.resolvedStudentLinks, 2);
assert.equal(plan.reconciliation.resolvedClassLinks, 2);
const activeClass = plan.documents.find(item => item.path === 'classes/L8-A')!;
assert.equal(activeClass.data.teacherId, 'GV001');
assert.equal(activeClass.data.sessionsPerWeek, 2);
assert.equal(activeClass.data.tuitionCycleTarget, 8);
assert.equal((activeClass.data.schedule as Array<Record<string, unknown>>)[0].endTime, '19:00');
const enrollment = plan.documents.find(item => item.path === 'enrollments/DK002')!;
assert.equal(enrollment.data.studentId, 'HS001');
assert.equal(enrollment.data.classId, 'L8-A');
assert.equal(enrollment.data.tuitionAmountSnapshot, 600000);
assert.notEqual(
  buildRosterDeploymentApprovalHash(plan.planHash, 'dev', 'ltnk-dev-20260715'),
  buildRosterDeploymentApprovalHash(plan.planHash, 'staging', 'ltnk-staging-20260715'),
);
const sanitized = JSON.stringify(sanitizedRosterMigrationReport(plan));
for (const pii of ['Giáo viên A', '0900000001']) assert.equal(sanitized.includes(pii), false);

const invalid = buildRosterMigrationPlan({
  ...snapshot,
  snapshotId: 'training-roster-invalid',
  students: [{ id: 'HS001', classId: 'L8-A', status: 'active' }],
  classes: [{ MaLop: 'L8-A', TenLop: 'Lớp 8A', MaGV: 'GV404', TrangThai: 'active', Buoi1: 'sai lịch' }],
  enrollments: [
    { MaDangKy: 'DK001', MaHS: 'HS001', MaLop: 'L8-A', NgayVao: '01/06/2026', TrangThai: 'active' },
    { MaDangKy: 'DK002', MaHS: 'HS001', MaLop: 'L8-A', NgayVao: '02/06/2026', TrangThai: 'active' },
  ],
});
assert.equal(invalid.reconciliation.canApply, false);
assert.equal(invalid.issues.some(issue => issue.code === 'CLASS_TEACHER_ORPHAN'), true);
assert.equal(invalid.issues.some(issue => issue.code === 'CLASS_SCHEDULE_INVALID'), true);
assert.equal(invalid.issues.some(issue => issue.code === 'MULTIPLE_ACTIVE_ENROLLMENTS'), true);

console.log('firebase training roster migration tests ok');
